import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import {
  calculateLoanSummary,
  calculateMonthlySummary,
  computeInvoiceStatus,
  getCurrentYearMonth,
  getTodayInTimezone,
  yearMonthSchema,
} from "../../shared";
import type { Env } from "../auth";
import {
  cashExpenses,
  creditCards,
  creditPurchases,
  expenseCategories,
  incomes,
  installments,
  invoiceAdjustments,
  invoices,
  loanRepayments,
  people,
  pixLoans,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { buildScopeFilter, parseAndResolvePanel } from "../services/panel-query";

export const dashboardRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

dashboardRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");

  const monthParam = c.req.query("month") || getCurrentYearMonth(timezone);
  const parsedMonth = yearMonthSchema.safeParse(monthParam);
  if (!parsedMonth.success) {
    return c.json({ error: "Mês inválido. Use o formato AAAA-MM." }, 400);
  }
  const month = parsedMonth.data;
  const today = getTodayInTimezone(timezone);

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [
    monthIncomes,
    monthCashExpenses,
    monthInstallments,
    futureInstallments,
    monthInvoices,
    monthPixLoans,
    monthLoanRepayments,
    allLoans,
    allRepayments,
    scopedCards,
    scopedPurchases,
    unpaidInvoices,
    memberPeople,
    memberCategories,
  ] = await Promise.all([
    db
      .select()
      .from(incomes)
      .where(and(buildScopeFilter(incomes, ctx), eq(incomes.referenceMonth, month)))
      .all(),
    db
      .select()
      .from(cashExpenses)
      .where(and(buildScopeFilter(cashExpenses, ctx), eq(cashExpenses.purchaseMonth, month)))
      .all(),
    db
      .select()
      .from(installments)
      .where(and(buildScopeFilter(installments, ctx), eq(installments.dueMonth, month)))
      .all(),
    db
      .select({ amountCents: installments.amountCents, purchaseId: installments.purchaseId })
      .from(installments)
      .where(and(buildScopeFilter(installments, ctx), gt(installments.dueMonth, month)))
      .all(),
    db
      .select()
      .from(invoices)
      .where(and(buildScopeFilter(invoices, ctx), eq(invoices.dueMonth, month)))
      .all(),
    db
      .select()
      .from(pixLoans)
      .where(and(buildScopeFilter(pixLoans, ctx), eq(pixLoans.transferMonth, month)))
      .all(),
    db
      .select()
      .from(loanRepayments)
      .where(and(buildScopeFilter(loanRepayments, ctx), eq(loanRepayments.repaymentMonth, month)))
      .all(),
    db.select().from(pixLoans).where(buildScopeFilter(pixLoans, ctx)).all(),
    db.select().from(loanRepayments).where(buildScopeFilter(loanRepayments, ctx)).all(),
    db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
    db
      .select()
      .from(creditPurchases)
      .where(buildScopeFilter(creditPurchases, ctx))
      .orderBy(desc(creditPurchases.purchaseDate))
      .all(),
    db
      .select()
      .from(invoices)
      .where(and(buildScopeFilter(invoices, ctx), isNull(invoices.paidAt)))
      .orderBy(invoices.dueDate)
      .all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
    db.select().from(expenseCategories).where(inArray(expenseCategories.userId, memberIds)).all(),
  ]);

  const cardMap = new Map(scopedCards.map((card) => [card.id, card]));
  const vrCardIds = new Set(scopedCards.filter((c) => c.cardType === "vr").map((c) => c.id));
  const purchaseMap = new Map(scopedPurchases.map((p) => [p.id, p]));

  const regularMonthIncomes = monthIncomes.filter((i) => i.incomeType !== "vr");
  const vrMonthIncomes = monthIncomes.filter((i) => i.incomeType === "vr");

  const creditMonthInvoices = monthInvoices.filter((inv) => !vrCardIds.has(inv.cardId));
  const creditMonthInstallments = monthInstallments.filter((inst) => {
    const p = purchaseMap.get(inst.purchaseId);
    return !p || !vrCardIds.has(p.cardId);
  });
  const creditFutureInstallments = futureInstallments.filter((inst) => {
    const p = purchaseMap.get(inst.purchaseId);
    return !p || !vrCardIds.has(p.cardId);
  });

  const monthInvoiceIds = creditMonthInvoices.map((i) => i.id);
  const monthAdjustments =
    monthInvoiceIds.length > 0
      ? await db
          .select()
          .from(invoiceAdjustments)
          .where(inArray(invoiceAdjustments.invoiceId, monthInvoiceIds))
          .all()
      : [];

  const summary = calculateMonthlySummary({
    incomesCents: regularMonthIncomes.map((i) => i.amountCents),
    cashExpenses: monthCashExpenses.map((e) => ({
      amountCents: e.amountCents,
      paymentMethod: e.paymentMethod === "pix" ? "pix" : "debit",
    })),
    creditInstallmentsDueInMonthCents: creditMonthInstallments.map((i) => i.amountCents),
    invoiceAdjustmentsDueInMonthCents: monthAdjustments.map((a) => a.amountCents),
    pixLoansOutInMonthCents: monthPixLoans.map((l) => l.amountCents),
    pixLoanRecoveriesInMonthCents: monthLoanRepayments.map((r) => r.amountCents),
    futureInstallmentsCents: creditFutureInstallments.map((f) => f.amountCents),
  });

  const vrIncomeCents = vrMonthIncomes.reduce((s, i) => s + i.amountCents, 0);
  const vrSpentCents = scopedPurchases
    .filter((p) => vrCardIds.has(p.cardId) && p.purchaseDate.startsWith(month))
    .reduce((s, p) => s + p.totalAmountCents, 0);
  const vrSummary = {
    incomeCents: vrIncomeCents,
    spentCents: vrSpentCents,
    balanceCents: vrIncomeCents - vrSpentCents,
    hasVr: vrCardIds.size > 0 || vrIncomeCents > 0 || vrSpentCents > 0,
  };

  const personMap = new Map(memberPeople.map((p) => [p.id, p]));
  const categoryMap = new Map(memberCategories.map((cat) => [cat.id, cat]));

  const creditByGroup = { self: 0, mosa: 0, other: 0 };
  for (const inst of creditMonthInstallments) {
    const purchase = purchaseMap.get(inst.purchaseId);
    const person = purchase ? personMap.get(purchase.personId) : undefined;
    const group = person?.groupType;
    if (group === "mosa") {
      creditByGroup.mosa += inst.amountCents;
    } else if (group === "other") {
      creditByGroup.other += inst.amountCents;
    } else {
      creditByGroup.self += inst.amountCents;
    }
  }

  let nextInvoice = null;
  const creditUnpaidInvoices = unpaidInvoices.filter((inv) => !vrCardIds.has(inv.cardId));
  const upcomingCandidate =
    creditUnpaidInvoices.find((inv) => inv.dueDate >= today) || creditUnpaidInvoices[0];

  if (upcomingCandidate) {
    const [invInsts, invAdjs] = await Promise.all([
      db
        .select({ amountCents: installments.amountCents })
        .from(installments)
        .where(eq(installments.invoiceId, upcomingCandidate.id))
        .all(),
      db
        .select({ amountCents: invoiceAdjustments.amountCents })
        .from(invoiceAdjustments)
        .where(eq(invoiceAdjustments.invoiceId, upcomingCandidate.id))
        .all(),
    ]);
    const totalCents =
      invInsts.reduce((s, x) => s + x.amountCents, 0) +
      invAdjs.reduce((s, x) => s + x.amountCents, 0);
    const card = cardMap.get(upcomingCandidate.cardId);

    nextInvoice = {
      id: upcomingCandidate.id,
      cardId: upcomingCandidate.cardId,
      cardName: card?.name || "Cartão",
      bankName: card?.bankName || "",
      closingDate: upcomingCandidate.closingDate,
      dueDate: upcomingCandidate.dueDate,
      dueMonth: upcomingCandidate.dueMonth,
      totalCents,
      status: computeInvoiceStatus({
        paidAt: upcomingCandidate.paidAt,
        closingDate: upcomingCandidate.closingDate,
        dueDate: upcomingCandidate.dueDate,
        referenceDate: today,
      }),
    };
  }

  const repaymentsByLoan = new Map<string, number[]>();
  for (const rep of allRepayments) {
    const arr = repaymentsByLoan.get(rep.loanId) || [];
    arr.push(rep.amountCents);
    repaymentsByLoan.set(rep.loanId, arr);
  }
  let pendingLoansTotalCents = 0;
  for (const loan of allLoans) {
    const loanSummary = calculateLoanSummary(
      loan.amountCents,
      repaymentsByLoan.get(loan.id) || [],
    );
    pendingLoansTotalCents += loanSummary.pendingCents;
  }

  const recentCash = [...monthCashExpenses]
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      kind: e.paymentMethod as "debit" | "pix",
      description: e.description,
      amountCents: e.amountCents,
      date: e.purchaseDate,
      categoryName: categoryMap.get(e.categoryId)?.name || "Outros",
    }));

  const recentCredit = scopedPurchases.slice(0, 5).map((p) => ({
    id: p.id,
    kind: "credit" as const,
    description: p.description,
    amountCents: p.totalAmountCents,
    date: p.purchaseDate,
    installmentCount: p.installmentCount,
    cardName: cardMap.get(p.cardId)?.name || "Cartão",
    personName: personMap.get(p.personId)?.name || "Eu",
  }));

  return c.json({
    panel: ctx.panel,
    scope: ctx.scope,
    canWriteDirectly: ctx.canWriteDirectly,
    partnerName: ctx.familyContext?.partnerUser.name || null,
    month,
    today,
    summary,
    vrSummary,
    creditByGroup,
    nextInvoice,
    pendingLoansTotalCents,
    recentCash,
    recentCredit,
  });
});
