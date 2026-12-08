import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  addMonths,
  clampDate,
  incomeInputSchema,
  incomeUpdateSchema,
  parseISODate,
  parseYearMonth,
  toYearMonth,
} from "../../shared";
import type { Env } from "../auth";
import { incomes } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const incomesRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

incomesRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const month = c.req.query("month");

  const baseWhere = buildScopeFilter(incomes, ctx);
  const rows = month
    ? await db
        .select()
        .from(incomes)
        .where(and(baseWhere, eq(incomes.referenceMonth, month)))
        .orderBy(desc(incomes.receivedDate))
        .all()
    : await db
        .select()
        .from(incomes)
        .where(baseWhere)
        .orderBy(desc(incomes.referenceMonth), desc(incomes.receivedDate))
        .all();

  return c.json({ items: rows });
});

incomesRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = incomeInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de receita inválidos." },
      400,
    );
  }

  const data = parsed.data;
  const now = new Date().toISOString();
  const count = data.isRecurring ? data.recurrenceMonths : 1;
  const recurrenceGroupId = data.isRecurring ? crypto.randomUUID() : null;

  const { year: startYear, month: startMonth } = parseYearMonth(data.referenceMonth);
  const { day: receivedDay } = parseISODate(data.receivedDate);

  const created = [];
  for (let i = 0; i < count; i++) {
    const target = addMonths(startYear, startMonth, i);
    const refMonth = toYearMonth(target.year, target.month);
    const recDate = i === 0 ? data.receivedDate : clampDate(target.year, target.month, receivedDay);

    const row = {
      id: crypto.randomUUID(),
      userId: user.id,
      profileId,
      scope: ctx.scope,
      familyId: ctx.familyId,
      createdByUserId: user.id,
      updatedByUserId: user.id,
      description: data.description,
      amountCents: data.amountCents,
      receivedDate: recDate,
      referenceMonth: refMonth,
      incomeType: data.incomeType,
      notes: data.notes ?? null,
      isRecurring: data.isRecurring,
      recurrenceGroupId,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(incomes).values(row);
    created.push(row);
  }

  return c.json({ item: created[0], items: created }, 201);
});

incomesRoutes.put("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(incomes)
    .where(and(eq(incomes.id, id), buildScopeFilter(incomes, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Receita não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = incomeUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para atualizar receita." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(incomes)
    .set({
      description: parsed.data.description,
      amountCents: parsed.data.amountCents,
      receivedDate: parsed.data.receivedDate,
      referenceMonth: parsed.data.referenceMonth,
      incomeType: parsed.data.incomeType,
      notes: parsed.data.notes ?? null,
      updatedByUserId: user.id,
      updatedAt: now,
    })
    .where(and(eq(incomes.id, id), buildScopeFilter(incomes, ctx)));

  const updated = await db.select().from(incomes).where(eq(incomes.id, id)).get();
  return c.json({ item: updated });
});

incomesRoutes.delete("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(incomes)
    .where(and(eq(incomes.id, id), buildScopeFilter(incomes, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Receita não encontrada." }, 404);
  }

  await db.delete(incomes).where(and(eq(incomes.id, id), buildScopeFilter(incomes, ctx)));
  return c.json({ deleted: true });
});
