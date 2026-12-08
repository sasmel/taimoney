import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { creditPurchaseSchema, installmentOverrideSchema } from "../../shared";
import type { Env } from "../auth";
import {
  creditCards,
  creditPurchases,
  expenseCategories,
  installments,
  people,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import {
  createCreditPurchaseWithInstallments,
  deleteCreditPurchaseAndCleanup,
  overrideInstallmentInvoice,
  updateCreditPurchaseWithInstallments,
} from "../services/invoices";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const creditPurchasesRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

creditPurchasesRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const cardId = c.req.query("cardId");
  const personId = c.req.query("personId");
  const purchaseMonth = c.req.query("purchaseMonth");
  const q = c.req.query("q")?.trim().toLowerCase();

  const conditions = [buildScopeFilter(creditPurchases, ctx)];
  if (cardId) conditions.push(eq(creditPurchases.cardId, cardId));
  if (personId) conditions.push(eq(creditPurchases.personId, personId));

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [purchases, allInstallments, cards, cats, peopleRows] = await Promise.all([
    db
      .select()
      .from(creditPurchases)
      .where(and(...conditions))
      .orderBy(desc(creditPurchases.purchaseDate), desc(creditPurchases.createdAt))
      .all(),
    db.select().from(installments).where(buildScopeFilter(installments, ctx)).all(),
    db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
    db.select().from(expenseCategories).where(inArray(expenseCategories.userId, memberIds)).all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
  ]);

  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p]));

  const instByPurchase = new Map<string, typeof allInstallments>();
  for (const inst of allInstallments) {
    const arr = instByPurchase.get(inst.purchaseId) || [];
    arr.push(inst);
    instByPurchase.set(inst.purchaseId, arr);
  }

  const items = purchases
    .filter((p) => {
      if (purchaseMonth && !p.purchaseDate.startsWith(purchaseMonth)) return false;
      if (q && !p.description.toLowerCase().includes(q)) return false;
      return true;
    })
    .map((p) => {
      const insts = (instByPurchase.get(p.id) || []).sort(
        (a, b) => a.installmentNumber - b.installmentNumber,
      );
      return {
        ...p,
        cardName: cardMap.get(p.cardId)?.name || "Cartão",
        categoryName: catMap.get(p.categoryId)?.name || "Outros",
        categoryColor: catMap.get(p.categoryId)?.color || "#64748B",
        personName: personMap.get(p.personId)?.name || "Eu",
        personGroupType: personMap.get(p.personId)?.groupType || "self",
        installments: insts,
      };
    });

  return c.json({ items });
});

creditPurchasesRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = creditPurchaseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados da compra no cartão inválidos." },
      400,
    );
  }

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [user.id];

  const [card, category, person] = await Promise.all([
    db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, parsed.data.cardId), buildScopeFilter(creditCards, ctx)))
      .get(),
    db
      .select()
      .from(expenseCategories)
      .where(
        and(
          eq(expenseCategories.id, parsed.data.categoryId),
          inArray(expenseCategories.userId, memberIds),
        ),
      )
      .get(),
    db
      .select()
      .from(people)
      .where(and(eq(people.id, parsed.data.personId), inArray(people.userId, memberIds)))
      .get(),
  ]);

  if (!card) return c.json({ error: "Cartão não encontrado neste painel." }, 400);
  if (!category) return c.json({ error: "Categoria inválida." }, 400);
  if (!person) return c.json({ error: "Responsável inválido." }, 400);

  const result = await createCreditPurchaseWithInstallments(db, {
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    actorUserId: user.id,
    card,
    categoryId: category.id,
    personId: person.id,
    description: parsed.data.description,
    totalAmountCents: parsed.data.totalAmountCents,
    purchaseDate: parsed.data.purchaseDate,
    installmentCount: card.cardType === "vr" ? 1 : parsed.data.installmentCount,
    notes: parsed.data.notes ?? null,
  });

  const created = await db
    .select()
    .from(creditPurchases)
    .where(eq(creditPurchases.id, result.purchaseId))
    .get();

  return c.json(
    {
      item: {
        ...created!,
        cardName: card.name,
        categoryName: category.name,
        personName: person.name,
        personGroupType: person.groupType,
        installments: result.installments,
      },
    },
    201,
  );
});

creditPurchasesRoutes.put("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(creditPurchases)
    .where(and(eq(creditPurchases.id, id), buildScopeFilter(creditPurchases, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Compra não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = creditPurchaseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para atualizar compra." },
      400,
    );
  }

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [user.id];

  const [card, category, person] = await Promise.all([
    db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, parsed.data.cardId), buildScopeFilter(creditCards, ctx)))
      .get(),
    db
      .select()
      .from(expenseCategories)
      .where(
        and(
          eq(expenseCategories.id, parsed.data.categoryId),
          inArray(expenseCategories.userId, memberIds),
        ),
      )
      .get(),
    db
      .select()
      .from(people)
      .where(and(eq(people.id, parsed.data.personId), inArray(people.userId, memberIds)))
      .get(),
  ]);

  if (!card) return c.json({ error: "Cartão não encontrado." }, 400);
  if (!category) return c.json({ error: "Categoria inválida." }, 400);
  if (!person) return c.json({ error: "Responsável inválido." }, 400);

  await updateCreditPurchaseWithInstallments(db, {
    userId: existing.userId,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    actorUserId: user.id,
    purchaseId: id,
    card,
    oldCardId: existing.cardId,
    categoryId: category.id,
    personId: person.id,
    description: parsed.data.description,
    totalAmountCents: parsed.data.totalAmountCents,
    purchaseDate: parsed.data.purchaseDate,
    installmentCount: card.cardType === "vr" ? 1 : parsed.data.installmentCount,
    notes: parsed.data.notes ?? null,
  });

  const [updated, updatedInsts] = await Promise.all([
    db.select().from(creditPurchases).where(eq(creditPurchases.id, id)).get(),
    db.select().from(installments).where(eq(installments.purchaseId, id)).all(),
  ]);

  return c.json({
    item: {
      ...updated!,
      cardName: card.name,
      categoryName: category.name,
      personName: person.name,
      personGroupType: person.groupType,
      installments: updatedInsts.sort((a, b) => a.installmentNumber - b.installmentNumber),
    },
  });
});

creditPurchasesRoutes.delete("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(creditPurchases)
    .where(and(eq(creditPurchases.id, id), buildScopeFilter(creditPurchases, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Compra não encontrada." }, 404);
  }

  await deleteCreditPurchaseAndCleanup(db, id, existing.cardId);
  return c.json({ deleted: true });
});

creditPurchasesRoutes.patch("/installments/:id/invoice", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const installmentId = c.req.param("id");

  const body = await c.req.json().catch(() => null);
  const parsed = installmentOverrideSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Ciclo de fatura inválido." },
      400,
    );
  }

  const moved = await overrideInstallmentInvoice(db, {
    installmentId,
    targetCycleYear: parsed.data.targetCycleYear,
    targetCycleMonth: parsed.data.targetCycleMonth,
    authorizedScopeWhere: buildScopeFilter(installments, ctx),
  });

  if (!moved) {
    return c.json({ error: "Parcela não encontrada." }, 404);
  }

  return c.json({ item: moved });
});
