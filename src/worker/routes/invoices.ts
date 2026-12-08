import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import {
  calculateInvoiceReconciliation,
  computeInvoiceStatus,
  getTodayInTimezone,
  invoiceAdjustmentSchema,
  invoiceBankTotalSchema,
  invoicePaySchema,
} from "../../shared";
import type { Env } from "../auth";
import {
  creditCards,
  creditPurchases,
  expenseCategories,
  installments,
  invoiceAdjustments,
  invoices,
  people,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import type { ResolvedPanelContext } from "../services/family-auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const invoicesRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

async function buildInvoiceDetails(
  db: AppVariables["db"],
  ctx: ResolvedPanelContext,
  inv: typeof invoices.$inferSelect,
  today: string,
) {
  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [card, instRows, adjRows, purchases, peopleRows, cats] = await Promise.all([
    db.select().from(creditCards).where(eq(creditCards.id, inv.cardId)).get(),
    db.select().from(installments).where(eq(installments.invoiceId, inv.id)).all(),
    db.select().from(invoiceAdjustments).where(eq(invoiceAdjustments.invoiceId, inv.id)).all(),
    db.select().from(creditPurchases).where(buildScopeFilter(creditPurchases, ctx)).all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
    db.select().from(expenseCategories).where(inArray(expenseCategories.userId, memberIds)).all(),
  ]);

  const purchaseMap = new Map(purchases.map((p) => [p.id, p]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p]));
  const catMap = new Map(cats.map((c) => [c.id, c]));

  const groupTotals = { self: 0, mosa: 0, other: 0 };
  const detailedInstallments = instRows.map((inst) => {
    const purchase = purchaseMap.get(inst.purchaseId);
    const person = purchase ? personMap.get(purchase.personId) : undefined;
    const category = purchase ? catMap.get(purchase.categoryId) : undefined;
    const groupType = (person?.groupType || "self") as "self" | "mosa" | "other";

    groupTotals[groupType] += inst.amountCents;

    return {
      ...inst,
      description: purchase?.description || "Compra",
      purchaseDate: purchase?.purchaseDate || inst.dueDate,
      totalPurchaseCents: purchase?.totalAmountCents || inst.amountCents,
      personId: person?.id || "",
      personName: person?.name || "Eu",
      personGroupType: groupType,
      categoryName: category?.name || "Outros",
      categoryColor: category?.color || "#64748B",
    };
  });

  detailedInstallments.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

  const installmentsTotalCents = detailedInstallments.reduce((s, i) => s + i.amountCents, 0);
  const adjustmentsTotalCents = adjRows.reduce((s, a) => s + a.amountCents, 0);
  const calculatedTotalCents = installmentsTotalCents + adjustmentsTotalCents;

  const reconciliation = calculateInvoiceReconciliation(
    calculatedTotalCents,
    inv.bankReportedTotalCents,
  );

  const status = computeInvoiceStatus({
    paidAt: inv.paidAt,
    closingDate: inv.closingDate,
    dueDate: inv.dueDate,
    referenceDate: today,
  });

  return {
    ...inv,
    cardName: card?.name || "Cartão",
    bankName: card?.bankName || "",
    identifier: card?.identifier || "",
    status,
    groupTotals,
    installmentsTotalCents,
    adjustmentsTotalCents,
    ...reconciliation,
    installments: detailedInstallments,
    adjustments: adjRows,
  };
}

invoicesRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const cardId = c.req.query("cardId");
  const dueMonth = c.req.query("dueMonth");
  const today = getTodayInTimezone(timezone);

  const conditions = [buildScopeFilter(invoices, ctx)];
  if (cardId) conditions.push(eq(invoices.cardId, cardId));
  if (dueMonth) conditions.push(eq(invoices.dueMonth, dueMonth));

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [invRows, cards, instRows, adjRows, purchases, peopleRows] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(and(...conditions))
      .orderBy(desc(invoices.dueDate))
      .all(),
    db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
    db.select().from(installments).where(buildScopeFilter(installments, ctx)).all(),
    db.select().from(invoiceAdjustments).where(buildScopeFilter(invoiceAdjustments, ctx)).all(),
    db.select().from(creditPurchases).where(buildScopeFilter(creditPurchases, ctx)).all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
  ]);

  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const purchaseMap = new Map(purchases.map((p) => [p.id, p]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p]));

  const instByInvoice = new Map<string, typeof instRows>();
  for (const inst of instRows) {
    const arr = instByInvoice.get(inst.invoiceId) || [];
    arr.push(inst);
    instByInvoice.set(inst.invoiceId, arr);
  }

  const adjByInvoice = new Map<string, typeof adjRows>();
  for (const adj of adjRows) {
    const arr = adjByInvoice.get(adj.invoiceId) || [];
    arr.push(adj);
    adjByInvoice.set(adj.invoiceId, arr);
  }

  const items = invRows
    .filter((inv) => cardMap.get(inv.cardId)?.cardType !== "vr")
    .map((inv) => {
    const card = cardMap.get(inv.cardId);
    const invInsts = instByInvoice.get(inv.id) || [];
    const invAdjs = adjByInvoice.get(inv.id) || [];

    const groupTotals = { self: 0, mosa: 0, other: 0 };
    let installmentsTotalCents = 0;
    for (const inst of invInsts) {
      installmentsTotalCents += inst.amountCents;
      const purchase = purchaseMap.get(inst.purchaseId);
      const person = purchase ? personMap.get(purchase.personId) : undefined;
      const g = (person?.groupType || "self") as "self" | "mosa" | "other";
      groupTotals[g] += inst.amountCents;
    }

    const adjustmentsTotalCents = invAdjs.reduce((s, a) => s + a.amountCents, 0);
    const calculatedTotalCents = installmentsTotalCents + adjustmentsTotalCents;
    const reconciliation = calculateInvoiceReconciliation(
      calculatedTotalCents,
      inv.bankReportedTotalCents,
    );

    return {
      ...inv,
      cardName: card?.name || "Cartão",
      bankName: card?.bankName || "",
      identifier: card?.identifier || "",
      status: computeInvoiceStatus({
        paidAt: inv.paidAt,
        closingDate: inv.closingDate,
        dueDate: inv.dueDate,
        referenceDate: today,
      }),
      groupTotals,
      installmentsTotalCents,
      adjustmentsTotalCents,
      installmentCount: invInsts.length,
      ...reconciliation,
    };
  });

  return c.json({ items });
});

invoicesRoutes.get("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const id = c.req.param("id");
  const today = getTodayInTimezone(timezone);

  const inv = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!inv) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  const detail = await buildInvoiceDetails(db, ctx, inv, today);
  return c.json({ item: detail });
});

invoicesRoutes.patch("/:id/bank-total", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = invoiceBankTotalSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Valor informado pelo banco inválido." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(invoices)
    .set({
      bankReportedTotalCents: parsed.data.bankReportedTotalCents,
      updatedAt: now,
    })
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)));

  const updated = await db.select().from(invoices).where(eq(invoices.id, id)).get();
  const detail = await buildInvoiceDetails(db, ctx, updated!, getTodayInTimezone(timezone));
  return c.json({ item: detail });
});

invoicesRoutes.post("/:id/pay", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = invoicePaySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de pagamento da fatura inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(invoices)
    .set({
      paidAt: parsed.data.paidAt,
      paidAmountCents: parsed.data.paidAmountCents,
      paymentNotes: parsed.data.paymentNotes ?? null,
      updatedAt: now,
    })
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)));

  const updated = await db.select().from(invoices).where(eq(invoices.id, id)).get();
  const detail = await buildInvoiceDetails(db, ctx, updated!, getTodayInTimezone(timezone));
  return c.json({ item: detail });
});

invoicesRoutes.post("/:id/unpay", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  const now = new Date().toISOString();
  await db
    .update(invoices)
    .set({
      paidAt: null,
      paidAmountCents: null,
      paymentNotes: null,
      updatedAt: now,
    })
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)));

  const updated = await db.select().from(invoices).where(eq(invoices.id, id)).get();
  const detail = await buildInvoiceDetails(db, ctx, updated!, getTodayInTimezone(timezone));
  return c.json({ item: detail });
});

invoicesRoutes.post("/:id/adjustments", async (c) => {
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
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = invoiceAdjustmentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados do ajuste inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db.insert(invoiceAdjustments).values({
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    createdByUserId: user.id,
    invoiceId: id,
    description: parsed.data.description,
    amountCents: parsed.data.amountCents,
    createdAt: now,
  });

  const detail = await buildInvoiceDetails(db, ctx, existing, getTodayInTimezone(timezone));
  return c.json({ item: detail }, 201);
});

invoicesRoutes.delete("/:id/adjustments/:adjustmentId", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");
  const id = c.req.param("id");
  const adjustmentId = c.req.param("adjustmentId");

  const existingInv = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, id), buildScopeFilter(invoices, ctx)))
    .get();

  if (!existingInv) {
    return c.json({ error: "Fatura não encontrada." }, 404);
  }

  await db
    .delete(invoiceAdjustments)
    .where(
      and(
        eq(invoiceAdjustments.id, adjustmentId),
        eq(invoiceAdjustments.invoiceId, id),
        buildScopeFilter(invoiceAdjustments, ctx),
      ),
    );

  const detail = await buildInvoiceDetails(db, ctx, existingInv, getTodayInTimezone(timezone));
  return c.json({ item: detail });
});
