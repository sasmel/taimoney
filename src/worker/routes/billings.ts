import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import {
  billingCreateSchema,
  getCurrentYearMonth,
  getTodayInTimezone,
  pixConfigSchema,
  yearMonthSchema,
} from "../../shared";
import type { Env } from "../auth";
import {
  billings,
  creditCards,
  creditPurchases,
  financialSettings,
  incomes,
  installments,
  loanRepayments,
  people,
  pixLoans,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const billingsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();
export const publicBillingsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function parseItemsJson(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

publicBillingsRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  if (!id || !UUID_RE.test(id)) {
    return c.json({ error: "Cobrança não encontrada." }, 404);
  }

  const db = c.get("db");
  const row = await db
    .select({
      id: billings.id,
      personName: billings.personName,
      referenceMonth: billings.referenceMonth,
      itemsJson: billings.itemsJson,
      totalAmountCents: billings.totalAmountCents,
      pixKey: billings.pixKey,
      pixReceiverName: billings.pixReceiverName,
      pixBankName: billings.pixBankName,
      status: billings.status,
      notes: billings.notes,
      createdAt: billings.createdAt,
    })
    .from(billings)
    .where(eq(billings.id, id))
    .get();
  if (!row) {
    return c.json({ error: "Cobrança não encontrada." }, 404);
  }

  c.header("Cache-Control", "no-store");
  return c.json({
    item: {
      id: row.id,
      personName: row.personName,
      referenceMonth: row.referenceMonth,
      items: parseItemsJson(row.itemsJson),
      totalAmountCents: row.totalAmountCents,
      pixKey: row.pixKey,
      pixReceiverName: row.pixReceiverName,
      pixBankName: row.pixBankName,
      status: row.status,
      notes: row.notes,
      createdAt: row.createdAt,
    },
  });
});

billingsRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const timezone = c.get("timezone");

  const monthParam = c.req.query("month") || getCurrentYearMonth(timezone);
  const parsedMonth = yearMonthSchema.safeParse(monthParam);
  if (!parsedMonth.success) {
    return c.json({ error: "Mês inválido." }, 400);
  }
  const month = parsedMonth.data;
  const cardScope = c.req.query("cardScope") === "month" ? "month" : "all";

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [
    settingsRow,
    billingRows,
    scopedInsts,
    allPurchases,
    cards,
    peopleRows,
    allLoans,
    allRepayments,
  ] = await Promise.all([
    db.select().from(financialSettings).where(eq(financialSettings.userId, user.id)).get(),
    db
      .select()
      .from(billings)
      .where(and(eq(billings.userId, user.id), buildScopeFilter(billings, ctx)))
      .orderBy(desc(billings.createdAt))
      .all(),
    cardScope === "month"
      ? db
          .select()
          .from(installments)
          .where(
            and(
              buildScopeFilter(installments, ctx),
              eq(installments.dueMonth, month),
              ne(installments.thirdPartyStatus, "PAID"),
            ),
          )
          .all()
      : db
          .select()
          .from(installments)
          .where(
            and(
              buildScopeFilter(installments, ctx),
              gte(installments.dueMonth, month),
              ne(installments.thirdPartyStatus, "PAID"),
            ),
          )
          .all(),
    db.select().from(creditPurchases).where(buildScopeFilter(creditPurchases, ctx)).all(),
    db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
    db.select().from(pixLoans).where(buildScopeFilter(pixLoans, ctx)).all(),
    db.select().from(loanRepayments).where(buildScopeFilter(loanRepayments, ctx)).all(),
  ]);

  const vrCardIds = new Set(cards.filter((card) => card.cardType === "vr").map((card) => card.id));
  const cardMap = new Map(cards.map((card) => [card.id, card]));
  const purchaseMap = new Map(allPurchases.map((p) => [p.id, p]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p]));

  const registeredPeople = peopleRows
    .filter((p) => p.groupType !== "self")
    .map((p) => ({ id: p.id, name: p.name, groupType: p.groupType }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  // Agrupamento de dívidas no cartão por responsável (todas em aberto ou só do mês selecionado)
  const debtsByPersonMap = new Map<
    string,
    {
      personId: string;
      name: string;
      groupType: string;
      totalCents: number;
      items: Array<{
        installmentId: string;
        description: string;
        amountCents: number;
        installmentNumber: number;
        totalInstallments: number;
        cardName: string;
        purchaseDate: string;
        dueDate: string;
        dueMonth: string;
      }>;
    }
  >();

  for (const inst of scopedInsts) {
    const purchase = purchaseMap.get(inst.purchaseId);
    if (!purchase || vrCardIds.has(purchase.cardId)) continue;
    const person = personMap.get(purchase.personId);
    if (!person || person.groupType === "self") continue;

    const entry = debtsByPersonMap.get(person.id) || {
      personId: person.id,
      name: person.name,
      groupType: person.groupType,
      totalCents: 0,
      items: [],
    };
    entry.totalCents += inst.amountCents;
    entry.items.push({
      installmentId: inst.id,
      description: purchase.description,
      amountCents: inst.amountCents,
      installmentNumber: inst.installmentNumber,
      totalInstallments: inst.totalInstallments,
      cardName: cardMap.get(purchase.cardId)?.name || "Cartão",
      purchaseDate: purchase.purchaseDate,
      dueDate: inst.dueDate,
      dueMonth: inst.dueMonth,
    });
    debtsByPersonMap.set(person.id, entry);
  }

  const cardDebtsByPerson = Array.from(debtsByPersonMap.values())
    .map((group) => ({
      ...group,
      items: group.items.sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) || a.purchaseDate.localeCompare(b.purchaseDate),
      ),
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  // Empréstimos Pix pendentes agrupados por pessoa
  const repaidByLoanId = new Map<string, number>();
  for (const rep of allRepayments) {
    repaidByLoanId.set(rep.loanId, (repaidByLoanId.get(rep.loanId) || 0) + rep.amountCents);
  }

  const loansByPersonMap = new Map<
    string,
    {
      personName: string;
      totalPendingCents: number;
      items: Array<{
        id: string;
        description: string;
        amountCents: number;
        repaidCents: number;
        pendingCents: number;
        transferDate: string;
      }>;
    }
  >();

  for (const loan of allLoans) {
    const repaidCents = repaidByLoanId.get(loan.id) || 0;
    const pendingCents = Math.max(0, loan.amountCents - repaidCents);
    if (pendingCents <= 0) continue;

    const key = loan.personName.trim().toLowerCase();
    const entry = loansByPersonMap.get(key) || {
      personName: loan.personName.trim(),
      totalPendingCents: 0,
      items: [],
    };
    entry.totalPendingCents += pendingCents;
    entry.items.push({
      id: loan.id,
      description: loan.description,
      amountCents: loan.amountCents,
      repaidCents,
      pendingCents,
      transferDate: loan.transferDate,
    });
    loansByPersonMap.set(key, entry);
  }

  const pixLoansByPerson = Array.from(loansByPersonMap.values()).sort(
    (a, b) => b.totalPendingCents - a.totalPendingCents,
  );

  const items = billingRows.map((row) => ({
    ...row,
    items: parseItemsJson(row.itemsJson),
  }));

  const pendingTotalCents = items
    .filter((b) => b.status === "PENDING")
    .reduce((sum, b) => sum + b.totalAmountCents, 0);

  return c.json({
    month,
    cardScope,
    pixConfig: {
      pixKey: settingsRow?.pixKey || "",
      pixReceiverName: settingsRow?.pixReceiverName || "",
      pixBankName: settingsRow?.pixBankName || "",
    },
    pendingTotalCents,
    items,
    registeredPeople,
    cardDebtsByPerson,
    pixLoansByPerson,
  });
});

billingsRoutes.patch("/pix-config", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = pixConfigSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de Pix inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(financialSettings)
    .set({
      pixKey: parsed.data.pixKey,
      pixReceiverName: parsed.data.pixReceiverName,
      pixBankName: parsed.data.pixBankName || null,
      updatedAt: now,
    })
    .where(eq(financialSettings.userId, user.id));

  return c.json({
    pixConfig: {
      pixKey: parsed.data.pixKey,
      pixReceiverName: parsed.data.pixReceiverName,
      pixBankName: parsed.data.pixBankName || "",
    },
  });
});

billingsRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = billingCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de cobrança inválidos." },
      400,
    );
  }

  const settingsRow = await db
    .select()
    .from(financialSettings)
    .where(eq(financialSettings.userId, user.id))
    .get();

  if (!settingsRow?.pixKey || !settingsRow?.pixReceiverName) {
    return c.json(
      { error: "Cadastre sua chave Pix de recebimento antes de gerar a cobrança." },
      400,
    );
  }

  const totalAmountCents = parsed.data.items.reduce((sum, item) => sum + item.amountCents, 0);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  const row = {
    id,
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    personName: parsed.data.personName,
    referenceMonth: parsed.data.referenceMonth,
    itemsJson: JSON.stringify(parsed.data.items),
    totalAmountCents,
    pixKey: settingsRow.pixKey,
    pixReceiverName: settingsRow.pixReceiverName,
    pixBankName: settingsRow.pixBankName || null,
    status: "PENDING",
    confirmedAt: null,
    confirmedIncomeId: null,
    notes: parsed.data.notes ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(billings).values(row);

  return c.json(
    {
      item: {
        ...row,
        items: parsed.data.items,
      },
    },
    201,
  );
});

billingsRoutes.post("/:id/confirm", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");
  const timezone = c.get("timezone");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(billings)
    .where(and(eq(billings.id, id), eq(billings.userId, user.id)))
    .get();

  if (!existing) {
    return c.json({ error: "Cobrança não encontrada." }, 404);
  }

  const now = new Date().toISOString();
  const incomeId = crypto.randomUUID();

  // Transição atômica PENDING -> CONFIRMED
  const updateRes = (await db
    .update(billings)
    .set({
      status: "CONFIRMED",
      confirmedAt: now,
      updatedAt: now,
    })
    .where(and(eq(billings.id, id), eq(billings.userId, user.id), eq(billings.status, "PENDING")))
    .run()) as { meta?: { changes?: number } };

  if ((updateRes?.meta?.changes ?? 0) === 0) {
    return c.json({ error: "Esta cobrança já foi confirmada anteriormente." }, 409);
  }

  const today = getTodayInTimezone(timezone);
  const incomeRow = {
    id: incomeId,
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    createdByUserId: user.id,
    updatedByUserId: user.id,
    description: `Cobrança recebida — ${existing.personName}`,
    amountCents: existing.totalAmountCents,
    receivedDate: today,
    referenceMonth: existing.referenceMonth,
    incomeType: "regular",
    notes: existing.notes || `Recebimento confirmado via cobrança (${existing.pixKey})`,
    isRecurring: false,
    recurrenceGroupId: null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(incomes).values(incomeRow);
  await db
    .update(billings)
    .set({ confirmedIncomeId: incomeId, updatedAt: now })
    .where(eq(billings.id, id));

  const updated = await db.select().from(billings).where(eq(billings.id, id)).get();

  return c.json({
    item: updated
      ? {
          ...updated,
          items: parseItemsJson(updated.itemsJson),
        }
      : null,
    income: incomeRow,
  });
});

billingsRoutes.delete("/:id", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(billings)
    .where(and(eq(billings.id, id), eq(billings.userId, user.id)))
    .get();

  if (!existing) {
    return c.json({ error: "Cobrança não encontrada." }, 404);
  }

  await db.delete(billings).where(and(eq(billings.id, id), eq(billings.userId, user.id)));
  return c.json({ deleted: true });
});
