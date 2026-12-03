import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { cashExpenseSchema } from "../../shared";
import type { Env } from "../auth";
import { cashExpenses, expenseCategories } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const cashExpensesRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

cashExpensesRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const month = c.req.query("month");
  const method = c.req.query("method");
  const categoryId = c.req.query("categoryId");
  const q = c.req.query("q")?.trim().toLowerCase();

  const conditions = [buildScopeFilter(cashExpenses, ctx)];
  if (month) conditions.push(eq(cashExpenses.purchaseMonth, month));
  if (method === "debit" || method === "pix") {
    conditions.push(eq(cashExpenses.paymentMethod, method));
  }
  if (categoryId) conditions.push(eq(cashExpenses.categoryId, categoryId));

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [rows, cats] = await Promise.all([
    db
      .select()
      .from(cashExpenses)
      .where(and(...conditions))
      .orderBy(desc(cashExpenses.purchaseDate), desc(cashExpenses.createdAt))
      .all(),
    db
      .select()
      .from(expenseCategories)
      .where(inArray(expenseCategories.userId, memberIds))
      .all(),
  ]);

  const catMap = new Map(cats.map((cat) => [cat.id, cat]));
  const items = rows
    .filter((row) => !q || row.description.toLowerCase().includes(q))
    .map((row) => ({
      ...row,
      categoryName: catMap.get(row.categoryId)?.name || "Outros",
      categoryColor: catMap.get(row.categoryId)?.color || "#64748B",
    }));

  return c.json({ items });
});

cashExpensesRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = cashExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de despesa inválidos." },
      400,
    );
  }

  const category = await db
    .select()
    .from(expenseCategories)
    .where(
      and(
        eq(expenseCategories.id, parsed.data.categoryId),
        eq(expenseCategories.userId, user.id),
      ),
    )
    .get();

  if (!category) {
    return c.json({ error: "Categoria inválida ou não pertence ao usuário." }, 400);
  }

  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    createdByUserId: user.id,
    updatedByUserId: user.id,
    categoryId: parsed.data.categoryId,
    description: parsed.data.description,
    amountCents: parsed.data.amountCents,
    purchaseDate: parsed.data.purchaseDate,
    purchaseMonth: parsed.data.purchaseDate.slice(0, 7),
    paymentMethod: parsed.data.paymentMethod,
    notes: parsed.data.notes ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(cashExpenses).values(row);
  return c.json(
    {
      item: {
        ...row,
        categoryName: category.name,
        categoryColor: category.color,
      },
    },
    201,
  );
});

cashExpensesRoutes.put("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(cashExpenses)
    .where(and(eq(cashExpenses.id, id), buildScopeFilter(cashExpenses, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Despesa não encontrada." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = cashExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para atualizar despesa." },
      400,
    );
  }

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [user.id];

  const category = await db
    .select()
    .from(expenseCategories)
    .where(
      and(
        eq(expenseCategories.id, parsed.data.categoryId),
        inArray(expenseCategories.userId, memberIds),
      ),
    )
    .get();

  if (!category) {
    return c.json({ error: "Categoria inválida." }, 400);
  }

  const now = new Date().toISOString();
  await db
    .update(cashExpenses)
    .set({
      categoryId: parsed.data.categoryId,
      description: parsed.data.description,
      amountCents: parsed.data.amountCents,
      purchaseDate: parsed.data.purchaseDate,
      purchaseMonth: parsed.data.purchaseDate.slice(0, 7),
      paymentMethod: parsed.data.paymentMethod,
      notes: parsed.data.notes ?? null,
      updatedByUserId: user.id,
      updatedAt: now,
    })
    .where(and(eq(cashExpenses.id, id), buildScopeFilter(cashExpenses, ctx)));

  const updated = await db.select().from(cashExpenses).where(eq(cashExpenses.id, id)).get();
  return c.json({
    item: {
      ...updated!,
      categoryName: category.name,
      categoryColor: category.color,
    },
  });
});

cashExpensesRoutes.delete("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(cashExpenses)
    .where(and(eq(cashExpenses.id, id), buildScopeFilter(cashExpenses, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Despesa não encontrada." }, 404);
  }

  await db
    .delete(cashExpenses)
    .where(and(eq(cashExpenses.id, id), buildScopeFilter(cashExpenses, ctx)));
  return c.json({ deleted: true });
});
