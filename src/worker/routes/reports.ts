import { and, eq, gt, inArray } from "drizzle-orm";
import { Hono } from "hono";
import {
  calculateMonthlySummary,
  computeInvoiceStatus,
  formatBRL,
  formatDateBR,
  formatMonthCompactBR,
  getCurrentYearMonth,
  getTodayInTimezone,
  shiftYearMonth,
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

export const reportsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

reportsRoutes.get("/", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");

  const monthParam = c.req.query("month") || getCurrentYearMonth(timezone);
  const parsedMonth = yearMonthSchema.safeParse(monthParam);
  if (!parsedMonth.success) {
    return c.json({ error: "Mês inválido." }, 400);
  }
  const month = parsedMonth.data;
  const monthsWindow = Math.min(12, Math.max(3, Number(c.req.query("months") || 6)));
  const today = getTodayInTimezone(timezone);

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [
    allIncomes,
    allCash,
    allInstallments,
    allInvoices,
    allAdjustments,
    allPurchases,
    allLoans,
    allRepayments,
    categories,
    peopleRows,
    cards,
  ] = await Promise.all([
    db.select().from(incomes).where(buildScopeFilter(incomes, ctx)).all(),
    db.select().from(cashExpenses).where(buildScopeFilter(cashExpenses, ctx)).all(),
    db.select().from(installments).where(buildScopeFilter(installments, ctx)).all(),
    db.select().from(invoices).where(buildScopeFilter(invoices, ctx)).all(),
    db.select().from(invoiceAdjustments).where(buildScopeFilter(invoiceAdjustments, ctx)).all(),
    db.select().from(creditPurchases).where(buildScopeFilter(creditPurchases, ctx)).all(),
    db.select().from(pixLoans).where(buildScopeFilter(pixLoans, ctx)).all(),
    db.select().from(loanRepayments).where(buildScopeFilter(loanRepayments, ctx)).all(),
    db.select().from(expenseCategories).where(inArray(expenseCategories.userId, memberIds)).all(),
    db.select().from(people).where(inArray(people.userId, memberIds)).all(),
    db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
  ]);

  const catMap = new Map(categories.map((cat) => [cat.id, cat]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p]));
  const purchaseMap = new Map(allPurchases.map((p) => [p.id, p]));
  const cardMap = new Map(cards.map((card) => [card.id, card]));
  const invoiceMap = new Map(allInvoices.map((inv) => [inv.id, inv]));

  const monthIncomes = allIncomes.filter((i) => i.referenceMonth === month);
  const monthCash = allCash.filter((e) => e.purchaseMonth === month);
  const monthInsts = allInstallments.filter((i) => i.dueMonth === month);
  const monthInvoiceIds = new Set(
    allInvoices.filter((inv) => inv.dueMonth === month).map((inv) => inv.id),
  );
  const monthAdjs = allAdjustments.filter((a) => monthInvoiceIds.has(a.invoiceId));
  const monthLoans = allLoans.filter((l) => l.transferMonth === month);
  const monthReps = allRepayments.filter((r) => r.repaymentMonth === month);
  const futureInsts = allInstallments.filter((i) => i.dueMonth > month);

  const summary = calculateMonthlySummary({
    incomesCents: monthIncomes.map((i) => i.amountCents),
    cashExpenses: monthCash.map((e) => ({
      amountCents: e.amountCents,
      paymentMethod: e.paymentMethod === "pix" ? "pix" : "debit",
    })),
    creditInstallmentsDueInMonthCents: monthInsts.map((i) => i.amountCents),
    invoiceAdjustmentsDueInMonthCents: monthAdjs.map((a) => a.amountCents),
    pixLoansOutInMonthCents: monthLoans.map((l) => l.amountCents),
    pixLoanRecoveriesInMonthCents: monthReps.map((r) => r.amountCents),
    futureInstallmentsCents: futureInsts.map((f) => f.amountCents),
  });

  const categoryTotals = new Map<
    string,
    { categoryId: string; name: string; color: string; cashCents: number; creditCents: number; totalCents: number }
  >();
  const ensureCatEntry = (categoryId: string) => {
    const existing = categoryTotals.get(categoryId);
    if (existing) return existing;
    const cat = catMap.get(categoryId);
    const entry = {
      categoryId,
      name: cat?.name || "Outros",
      color: cat?.color || "#64748B",
      cashCents: 0,
      creditCents: 0,
      totalCents: 0,
    };
    categoryTotals.set(categoryId, entry);
    return entry;
  };

  for (const exp of monthCash) {
    const entry = ensureCatEntry(exp.categoryId);
    entry.cashCents += exp.amountCents;
    entry.totalCents += exp.amountCents;
  }
  for (const inst of monthInsts) {
    const purchase = purchaseMap.get(inst.purchaseId);
    if (!purchase) continue;
    const entry = ensureCatEntry(purchase.categoryId);
    entry.creditCents += inst.amountCents;
    entry.totalCents += inst.amountCents;
  }

  const byCategory = Array.from(categoryTotals.values()).sort(
    (a, b) => b.totalCents - a.totalCents,
  );

  const byPersonMap = new Map<
    string,
    { personId: string; name: string; groupType: string; totalCents: number }
  >();
  for (const inst of monthInsts) {
    const purchase = purchaseMap.get(inst.purchaseId);
    if (!purchase) continue;
    const person = personMap.get(purchase.personId);
    const pid = person?.id || "unknown";
    const entry = byPersonMap.get(pid) || {
      personId: pid,
      name: person?.name || "Eu",
      groupType: person?.groupType || "self",
      totalCents: 0,
    };
    entry.totalCents += inst.amountCents;
    byPersonMap.set(pid, entry);
  }
  const creditByPerson = Array.from(byPersonMap.values()).sort(
    (a, b) => b.totalCents - a.totalCents,
  );

  const monthlySeries = [];
  for (let offset = -(monthsWindow - 1); offset <= 0; offset++) {
    const m = shiftYearMonth(month, offset);
    const mInc = allIncomes.filter((i) => i.referenceMonth === m);
    const mCash = allCash.filter((e) => e.purchaseMonth === m);
    const mInst = allInstallments.filter((i) => i.dueMonth === m);
    const mInvIds = new Set(allInvoices.filter((inv) => inv.dueMonth === m).map((inv) => inv.id));
    const mAdj = allAdjustments.filter((a) => mInvIds.has(a.invoiceId));
    const mLoans = allLoans.filter((l) => l.transferMonth === m);
    const mReps = allRepayments.filter((r) => r.repaymentMonth === m);

    const s = calculateMonthlySummary({
      incomesCents: mInc.map((i) => i.amountCents),
      cashExpenses: mCash.map((e) => ({
        amountCents: e.amountCents,
        paymentMethod: e.paymentMethod === "pix" ? "pix" : "debit",
      })),
      creditInstallmentsDueInMonthCents: mInst.map((i) => i.amountCents),
      invoiceAdjustmentsDueInMonthCents: mAdj.map((a) => a.amountCents),
      pixLoansOutInMonthCents: mLoans.map((l) => l.amountCents),
      pixLoanRecoveriesInMonthCents: mReps.map((r) => r.amountCents),
      futureInstallmentsCents: [],
    });

    monthlySeries.push({
      month: m,
      label: formatMonthCompactBR(m),
      incomeCents: s.incomeCents,
      outflowsCents: s.totalOutflowsCents,
      balanceCents: s.projectedBalanceCents,
      creditCardDueCents: s.creditCardDueCents,
    });
  }

  const futureByMonthMap = new Map<string, number>();
  for (const inst of futureInsts) {
    futureByMonthMap.set(
      inst.dueMonth,
      (futureByMonthMap.get(inst.dueMonth) || 0) + inst.amountCents,
    );
  }
  const futureCommitments = Array.from(futureByMonthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 12)
    .map(([m, totalCents]) => ({
      month: m,
      label: formatMonthCompactBR(m),
      totalCents,
    }));

  const monthInvoices = allInvoices
    .filter((inv) => inv.dueMonth === month)
    .map((inv) => {
      const invInsts = allInstallments.filter((i) => i.invoiceId === inv.id);
      const invAdjs = allAdjustments.filter((a) => a.invoiceId === inv.id);
      const calculatedTotalCents =
        invInsts.reduce((s, i) => s + i.amountCents, 0) +
        invAdjs.reduce((s, a) => s + a.amountCents, 0);
      return {
        id: inv.id,
        cardName: cardMap.get(inv.cardId)?.name || "Cartão",
        closingDate: inv.closingDate,
        dueDate: inv.dueDate,
        calculatedTotalCents,
        bankReportedTotalCents: inv.bankReportedTotalCents,
        status: computeInvoiceStatus({
          paidAt: inv.paidAt,
          closingDate: inv.closingDate,
          dueDate: inv.dueDate,
          referenceDate: today,
        }),
      };
    });

  const loansSummary = {
    lentInMonthCents: monthLoans.reduce((s, l) => s + l.amountCents, 0),
    repaidInMonthCents: monthReps.reduce((s, r) => s + r.amountCents, 0),
    totalAllTimeLentCents: allLoans.reduce((s, l) => s + l.amountCents, 0),
    totalAllTimeRepaidCents: allRepayments.reduce((s, r) => s + r.amountCents, 0),
  };

  const upcomingInstallmentRows = await db
    .select()
    .from(installments)
    .where(and(buildScopeFilter(installments, ctx), gt(installments.dueMonth, month)))
    .all();

  const futureInstallmentDetails = upcomingInstallmentRows
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 50)
    .map((inst) => {
      const purchase = purchaseMap.get(inst.purchaseId);
      const inv = invoiceMap.get(inst.invoiceId);
      return {
        id: inst.id,
        description: purchase?.description || "Compra",
        purchaseDate: purchase?.purchaseDate || "",
        installmentLabel: `${inst.installmentNumber}/${inst.totalInstallments}`,
        amountCents: inst.amountCents,
        dueDate: inst.dueDate,
        dueMonth: inst.dueMonth,
        cardName: inv ? cardMap.get(inv.cardId)?.name || "Cartão" : "Cartão",
        personName: purchase ? personMap.get(purchase.personId)?.name || "Eu" : "Eu",
      };
    });

  const vrCardIds = new Set(cards.filter((c) => c.cardType === "vr").map((c) => c.id));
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
      }>;
    }
  >();

  for (const inst of monthInsts) {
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
    });
    debtsByPersonMap.set(person.id, entry);
  }

  const creditDebtsByPerson = Array.from(debtsByPersonMap.values())
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate)),
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  const repaidByLoanId = new Map<string, number>();
  for (const rep of allRepayments) {
    repaidByLoanId.set(rep.loanId, (repaidByLoanId.get(rep.loanId) || 0) + rep.amountCents);
  }

  const loansByPersonMap = new Map<
    string,
    {
      personName: string;
      totalLentCents: number;
      totalRepaidCents: number;
      totalPendingCents: number;
      items: Array<{
        id: string;
        description: string;
        amountCents: number;
        repaidCents: number;
        pendingCents: number;
        transferDate: string;
        status: "pending" | "partial" | "repaid";
      }>;
    }
  >();

  for (const loan of allLoans) {
    const key = loan.personName.trim().toLowerCase();
    const repaidCents = repaidByLoanId.get(loan.id) || 0;
    const pendingCents = Math.max(0, loan.amountCents - repaidCents);
    const status: "pending" | "partial" | "repaid" =
      pendingCents === 0 ? "repaid" : repaidCents > 0 ? "partial" : "pending";

    const entry = loansByPersonMap.get(key) || {
      personName: loan.personName.trim(),
      totalLentCents: 0,
      totalRepaidCents: 0,
      totalPendingCents: 0,
      items: [],
    };
    entry.totalLentCents += loan.amountCents;
    entry.totalRepaidCents += repaidCents;
    entry.totalPendingCents += pendingCents;
    entry.items.push({
      id: loan.id,
      description: loan.description,
      amountCents: loan.amountCents,
      repaidCents,
      pendingCents,
      transferDate: loan.transferDate,
      status,
    });
    loansByPersonMap.set(key, entry);
  }

  const pixLoansByPerson = Array.from(loansByPersonMap.values())
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => b.transferDate.localeCompare(a.transferDate)),
    }))
    .sort((a, b) => b.totalPendingCents - a.totalPendingCents || b.totalLentCents - a.totalLentCents);

  return c.json({
    panel: ctx.panel,
    month,
    summary,
    byCategory,
    creditByPerson,
    creditDebtsByPerson,
    pixLoansByPerson,
    monthlySeries,
    futureCommitments,
    monthInvoices,
    loansSummary,
    futureInstallmentDetails,
  });
});

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

reportsRoutes.get("/export.csv", async (c) => {
  const panelRes = await parseAndResolvePanel(c);
  if (!panelRes.ok) return panelRes.response;
  const ctx = panelRes.ctx;

  const db = c.get("db");
  const timezone = c.get("timezone");

  const monthParam = c.req.query("month") || getCurrentYearMonth(timezone);
  const parsedMonth = yearMonthSchema.safeParse(monthParam);
  if (!parsedMonth.success) {
    return c.json({ error: "Mês inválido." }, 400);
  }
  const month = parsedMonth.data;

  const memberIds = ctx.familyContext
    ? [ctx.familyContext.myMember.userId, ctx.familyContext.partnerMember.userId]
    : [ctx.targetUserId];

  const [monthIncomes, monthCash, monthInsts, monthLoans, monthReps, cats, peopleRows, cards, purchases, invs] =
    await Promise.all([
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
        .select()
        .from(pixLoans)
        .where(and(buildScopeFilter(pixLoans, ctx), eq(pixLoans.transferMonth, month)))
        .all(),
      db
        .select()
        .from(loanRepayments)
        .where(and(buildScopeFilter(loanRepayments, ctx), eq(loanRepayments.repaymentMonth, month)))
        .all(),
      db.select().from(expenseCategories).where(inArray(expenseCategories.userId, memberIds)).all(),
      db.select().from(people).where(inArray(people.userId, memberIds)).all(),
      db.select().from(creditCards).where(buildScopeFilter(creditCards, ctx)).all(),
      db.select().from(creditPurchases).where(buildScopeFilter(creditPurchases, ctx)).all(),
      db.select().from(invoices).where(buildScopeFilter(invoices, ctx)).all(),
    ]);

  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  const personMap = new Map(peopleRows.map((p) => [p.id, p.name]));
  const cardMap = new Map(cards.map((c) => [c.id, c.name]));
  const purchaseMap = new Map(purchases.map((p) => [p.id, p]));
  const invMap = new Map(invs.map((i) => [i.id, i]));

  const lines: string[] = [
    "Tipo;Descrição;Data da Operação;Mês de Impacto;Categoria/Meio;Responsável;Valor (BRL)",
  ];

  for (const inc of monthIncomes) {
    lines.push(
      [
        "Receita",
        csvEscape(inc.description),
        formatDateBR(inc.receivedDate),
        inc.referenceMonth,
        "Entrada",
        "Eu",
        csvEscape(formatBRL(inc.amountCents)),
      ].join(";"),
    );
  }

  for (const exp of monthCash) {
    lines.push(
      [
        exp.paymentMethod === "pix" ? "Despesa Pix" : "Despesa Débito",
        csvEscape(exp.description),
        formatDateBR(exp.purchaseDate),
        exp.purchaseMonth,
        csvEscape(catMap.get(exp.categoryId) || "Outros"),
        "Eu",
        csvEscape(formatBRL(-exp.amountCents)),
      ].join(";"),
    );
  }

  for (const inst of monthInsts) {
    const purchase = purchaseMap.get(inst.purchaseId);
    const inv = invMap.get(inst.invoiceId);
    const cardName = inv ? cardMap.get(inv.cardId) || "Cartão" : "Cartão";
    const desc = purchase
      ? `${purchase.description} (${inst.installmentNumber}/${inst.totalInstallments})`
      : `Parcela ${inst.installmentNumber}/${inst.totalInstallments}`;
    lines.push(
      [
        `Cartão (${cardName})`,
        csvEscape(desc),
        purchase ? formatDateBR(purchase.purchaseDate) : formatDateBR(inst.dueDate),
        inst.dueMonth,
        csvEscape(purchase ? catMap.get(purchase.categoryId) || "Outros" : "Outros"),
        csvEscape(purchase ? personMap.get(purchase.personId) || "Eu" : "Eu"),
        csvEscape(formatBRL(-inst.amountCents)),
      ].join(";"),
    );
  }

  for (const loan of monthLoans) {
    lines.push(
      [
        "Pix Emprestado",
        csvEscape(loan.description),
        formatDateBR(loan.transferDate),
        loan.transferMonth,
        "Empréstimo",
        csvEscape(loan.personName),
        csvEscape(formatBRL(-loan.amountCents)),
      ].join(";"),
    );
  }

  for (const rep of monthReps) {
    lines.push(
      [
        "Devolução Pix",
        csvEscape(rep.notes || "Devolução de empréstimo"),
        formatDateBR(rep.repaymentDate),
        rep.repaymentMonth,
        "Recuperação",
        "—",
        csvEscape(formatBRL(rep.amountCents)),
      ].join(";"),
    );
  }

  const csvBody = "\uFEFF" + lines.join("\n");
  return new Response(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="taimoney-${ctx.panel}-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
