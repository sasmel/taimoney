import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { calculateLoanSummary, loanRepaymentSchema, pixLoanSchema } from "../../shared";
import type { Env } from "../auth";
import { loanRepayments, pixLoans } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const pixLoansRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

pixLoansRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const month = c.req.query("month");
  const statusFilter = c.req.query("status");

  const conditions = [buildScopeFilter(pixLoans, ctx)];
  if (month) {
    conditions.push(eq(pixLoans.transferMonth, month));
  }

  const [loans, repayments] = await Promise.all([
    db
      .select()
      .from(pixLoans)
      .where(and(...conditions))
      .orderBy(desc(pixLoans.transferDate), desc(pixLoans.createdAt))
      .all(),
    db
      .select()
      .from(loanRepayments)
      .where(buildScopeFilter(loanRepayments, ctx))
      .orderBy(desc(loanRepayments.repaymentDate))
      .all(),
  ]);

  const repByLoan = new Map<string, typeof repayments>();
  for (const rep of repayments) {
    const arr = repByLoan.get(rep.loanId) || [];
    arr.push(rep);
    repByLoan.set(rep.loanId, arr);
  }

  const items = loans
    .map((loan) => {
      const loanReps = repByLoan.get(loan.id) || [];
      const summary = calculateLoanSummary(
        loan.amountCents,
        loanReps.map((r) => r.amountCents),
      );
      return {
        ...loan,
        ...summary,
        repayments: loanReps,
      };
    })
    .filter((item) => !statusFilter || item.status === statusFilter);

  return c.json({ items });
});

pixLoansRoutes.post("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = pixLoanSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados do empréstimo Pix inválidos." },
      400,
    );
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
    direction: "lent",
    personName: parsed.data.personName,
    amountCents: parsed.data.amountCents,
    transferDate: parsed.data.transferDate,
    transferMonth: parsed.data.transferDate.slice(0, 7),
    description: parsed.data.description,
    notes: parsed.data.notes ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(pixLoans).values(row);

  return c.json(
    {
      item: {
        ...row,
        repaidCents: 0,
        pendingCents: row.amountCents,
        status: "pending" as const,
        repayments: [],
      },
    },
    201,
  );
});

pixLoansRoutes.put("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(pixLoans)
    .where(and(eq(pixLoans.id, id), buildScopeFilter(pixLoans, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Empréstimo Pix não encontrado." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = pixLoanSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados do empréstimo inválidos." },
      400,
    );
  }

  const now = new Date().toISOString();
  await db
    .update(pixLoans)
    .set({
      personName: parsed.data.personName,
      amountCents: parsed.data.amountCents,
      transferDate: parsed.data.transferDate,
      transferMonth: parsed.data.transferDate.slice(0, 7),
      description: parsed.data.description,
      notes: parsed.data.notes ?? null,
      updatedByUserId: user.id,
      updatedAt: now,
    })
    .where(and(eq(pixLoans.id, id), buildScopeFilter(pixLoans, ctx)));

  const [updated, reps] = await Promise.all([
    db.select().from(pixLoans).where(eq(pixLoans.id, id)).get(),
    db.select().from(loanRepayments).where(eq(loanRepayments.loanId, id)).all(),
  ]);

  const summary = calculateLoanSummary(
    updated!.amountCents,
    reps.map((r) => r.amountCents),
  );

  return c.json({
    item: {
      ...updated!,
      ...summary,
      repayments: reps,
    },
  });
});

pixLoansRoutes.delete("/:id", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(pixLoans)
    .where(and(eq(pixLoans.id, id), buildScopeFilter(pixLoans, ctx)))
    .get();

  if (!existing) {
    return c.json({ error: "Empréstimo Pix não encontrado." }, 404);
  }

  await db
    .delete(pixLoans)
    .where(and(eq(pixLoans.id, id), buildScopeFilter(pixLoans, ctx)));
  return c.json({ deleted: true });
});

pixLoansRoutes.post("/:id/repayments", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");
  const loanId = c.req.param("id");

  const loan = await db
    .select()
    .from(pixLoans)
    .where(and(eq(pixLoans.id, loanId), buildScopeFilter(pixLoans, ctx)))
    .get();

  if (!loan) {
    return c.json({ error: "Empréstimo Pix não encontrado." }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = loanRepaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados da devolução inválidos." },
      400,
    );
  }

  const existingReps = await db
    .select()
    .from(loanRepayments)
    .where(eq(loanRepayments.loanId, loanId))
    .all();

  const currentSummary = calculateLoanSummary(
    loan.amountCents,
    existingReps.map((r) => r.amountCents),
  );

  if (parsed.data.amountCents > currentSummary.pendingCents) {
    return c.json(
      {
        error:
          "O valor da devolução não pode ser maior que o saldo pendente do empréstimo.",
      },
      400,
    );
  }

  const now = new Date().toISOString();
  await db.insert(loanRepayments).values({
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    scope: ctx.scope,
    familyId: ctx.familyId,
    createdByUserId: user.id,
    loanId,
    amountCents: parsed.data.amountCents,
    repaymentDate: parsed.data.repaymentDate,
    repaymentMonth: parsed.data.repaymentDate.slice(0, 7),
    notes: parsed.data.notes ?? null,
    createdAt: now,
  });

  const allReps = await db
    .select()
    .from(loanRepayments)
    .where(eq(loanRepayments.loanId, loanId))
    .orderBy(desc(loanRepayments.repaymentDate))
    .all();

  const updatedSummary = calculateLoanSummary(
    loan.amountCents,
    allReps.map((r) => r.amountCents),
  );

  return c.json(
    {
      item: {
        ...loan,
        ...updatedSummary,
        repayments: allReps,
      },
    },
    201,
  );
});

pixLoansRoutes.delete("/:id/repayments/:repaymentId", async (c) => {
  const panelRes = await parseAndResolvePanel(c, { requireWrite: true });
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const loanId = c.req.param("id");
  const repaymentId = c.req.param("repaymentId");

  const loan = await db
    .select()
    .from(pixLoans)
    .where(and(eq(pixLoans.id, loanId), buildScopeFilter(pixLoans, ctx)))
    .get();

  if (!loan) {
    return c.json({ error: "Empréstimo Pix não encontrado." }, 404);
  }

  await db
    .delete(loanRepayments)
    .where(
      and(
        eq(loanRepayments.id, repaymentId),
        eq(loanRepayments.loanId, loanId),
        buildScopeFilter(loanRepayments, ctx),
      ),
    );

  const allReps = await db
    .select()
    .from(loanRepayments)
    .where(eq(loanRepayments.loanId, loanId))
    .orderBy(desc(loanRepayments.repaymentDate))
    .all();

  const updatedSummary = calculateLoanSummary(
    loan.amountCents,
    allReps.map((r) => r.amountCents),
  );

  return c.json({
    item: {
      ...loan,
      ...updatedSummary,
      repayments: allReps,
    },
  });
});
