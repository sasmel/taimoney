import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { creditCardSchema } from "../../shared";
import type { Env } from "../auth";
import { creditCards } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { recalculateCardInvoices } from "../services/invoices";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const cardsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

cardsRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const rows = await db
    .select()
    .from(creditCards)
    .where(buildScopeFilter(creditCards, ctx))
    .orderBy(asc(creditCards.name))
    .all();

  return c.json({ items: rows });
});

cardsRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = creditCardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados do cartão inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  const resolvedName = parsed.data.name?.trim() || parsed.data.bankName;
  const resolvedIdentifier = parsed.data.identifier?.trim() || "";
  const resolvedDueDay = parsed.data.cardType === "vr" ? 1 : parsed.data.dueDay;
  const resolvedClosingDay =
    parsed.data.cardType === "vr"
      ? 31
      : (parsed.data.closingDay ?? (resolvedDueDay > 7 ? resolvedDueDay - 7 : Math.min(28, resolvedDueDay + 21)));

  const row = {
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    createdByUserId: user.id,
    updatedByUserId: user.id,
    name: resolvedName,
    bankName: parsed.data.bankName,
    identifier: resolvedIdentifier,
    cardType: parsed.data.cardType,
    rechargeDay: parsed.data.cardType === "vr" ? (parsed.data.rechargeDay ?? null) : null,
    limitCents: parsed.data.limitCents ?? null,
    closingDay: resolvedClosingDay,
    dueDay: resolvedDueDay,
    isActive: parsed.data.isActive,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(creditCards).values(row);
  return c.json({ item: row }, 201);
});

cardsRoutes.put("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(creditCards)
    .where(and(eq(creditCards.id, id), buildScopeFilter(creditCards, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Cartão não encontrado." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = creditCardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados do cartão inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  const resolvedName = parsed.data.name?.trim() || parsed.data.bankName;
  const resolvedIdentifier = parsed.data.identifier?.trim() || "";
  const resolvedDueDay = parsed.data.cardType === "vr" ? 1 : parsed.data.dueDay;
  const resolvedClosingDay =
    parsed.data.cardType === "vr"
      ? 31
      : (parsed.data.closingDay ?? (resolvedDueDay > 7 ? resolvedDueDay - 7 : Math.min(28, resolvedDueDay + 21)));

  await db
    .update(creditCards)
    .set({
      name: resolvedName,
      bankName: parsed.data.bankName,
      identifier: resolvedIdentifier,
      cardType: parsed.data.cardType,
      rechargeDay: parsed.data.cardType === "vr" ? (parsed.data.rechargeDay ?? null) : null,
      limitCents: parsed.data.limitCents ?? null,
      closingDay: resolvedClosingDay,
      dueDay: resolvedDueDay,
      isActive: parsed.data.isActive,
      updatedByUserId: user.id,
      updatedAt: now,
    })
    .where(and(eq(creditCards.id, id), buildScopeFilter(creditCards, ctx)));

  const updated = await db.select().from(creditCards).where(eq(creditCards.id, id)).get();
  if (
    updated &&
    updated.cardType !== "vr" &&
    (existing.closingDay !== updated.closingDay || existing.dueDay !== updated.dueDay)
  ) {
    await recalculateCardInvoices(db, updated);
  }

  return c.json({ item: updated });
});

cardsRoutes.delete("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(creditCards)
    .where(and(eq(creditCards.id, id), buildScopeFilter(creditCards, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Cartão não encontrado." }, 404);
  }

  await db
    .delete(creditCards)
    .where(and(eq(creditCards.id, id), buildScopeFilter(creditCards, ctx)));
  return c.json({ deleted: true });
});
