import { addMonths, clampDate, parseISODate, toYearMonth } from "./dates";

export interface InvoiceCycleDates {
  cycleYear: number;
  cycleMonth: number;
  cycleKey: string;
  closingDate: string;
  dueDate: string;
  dueMonth: string;
}

export interface PlannedInstallment {
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  cycleYear: number;
  cycleMonth: number;
  cycleKey: string;
  closingDate: string;
  dueDate: string;
  dueMonth: string;
}

export type InvoiceStatus = "open" | "closed" | "paid" | "overdue";

/**
 * Calcula as datas exatas de fechamento e vencimento para um ciclo (ano/mês de referência do fechamento).
 * O vencimento é sempre o primeiro dia `dueDay` estritamente posterior à data de fechamento.
 */
export function buildCycleDates(
  cycleYear: number,
  cycleMonth: number,
  closingDay: number,
  dueDay: number,
): InvoiceCycleDates {
  const closingDate = clampDate(cycleYear, cycleMonth, closingDay);
  const sameMonthDue = clampDate(cycleYear, cycleMonth, dueDay);

  let dueDate: string;
  if (sameMonthDue > closingDate) {
    dueDate = sameMonthDue;
  } else {
    const next = addMonths(cycleYear, cycleMonth, 1);
    dueDate = clampDate(next.year, next.month, dueDay);
  }

  return {
    cycleYear,
    cycleMonth,
    cycleKey: toYearMonth(cycleYear, cycleMonth),
    closingDate,
    dueDate,
    dueMonth: dueDate.slice(0, 7),
  };
}

/**
 * Encontra a primeira fatura aplicável para uma compra no cartão de crédito.
 * Regra: compra realizada na própria data de fechamento ou antes entra no fechamento do mês.
 * Compra realizada após o fechamento vai para o ciclo seguinte.
 */
export function calculateFirstInvoiceCycle(
  purchaseDate: string,
  closingDay: number,
  dueDay: number,
): InvoiceCycleDates {
  const { year, month } = parseISODate(purchaseDate);
  const closingThisMonth = clampDate(year, month, closingDay);

  if (purchaseDate <= closingThisMonth) {
    return buildCycleDates(year, month, closingDay, dueDay);
  }

  const nextCycle = addMonths(year, month, 1);
  return buildCycleDates(nextCycle.year, nextCycle.month, closingDay, dueDay);
}

/**
 * Divide um valor total em centavos inteiros em N parcelas.
 * Caso haja centavos residuais, ajusta a última parcela para que a soma
 * seja exatamente igual a `totalAmountCents`.
 */
export function splitAmountInCents(totalAmountCents: number, installmentCount: number): number[] {
  if (!Number.isInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new Error("O valor total em centavos deve ser um inteiro positivo.");
  }
  if (!Number.isInteger(installmentCount) || installmentCount < 1 || installmentCount > 72) {
    throw new Error("A quantidade de parcelas deve ser entre 1 e 72.");
  }

  const base = Math.floor(totalAmountCents / installmentCount);
  const remainder = totalAmountCents - base * installmentCount;

  const result: number[] = [];
  for (let i = 0; i < installmentCount; i++) {
    if (i === installmentCount - 1) {
      result.push(base + remainder);
    } else {
      result.push(base);
    }
  }
  return result;
}

/**
 * Gera o plano completo de parcelas para uma compra no cartão de crédito.
 */
export function generateInstallmentPlan(params: {
  purchaseDate: string;
  totalAmountCents: number;
  installmentCount: number;
  closingDay: number;
  dueDay: number;
}): PlannedInstallment[] {
  const { purchaseDate, totalAmountCents, installmentCount, closingDay, dueDay } = params;
  const firstCycle = calculateFirstInvoiceCycle(purchaseDate, closingDay, dueDay);
  const amounts = splitAmountInCents(totalAmountCents, installmentCount);

  return amounts.map((amountCents, index) => {
    const shifted = addMonths(firstCycle.cycleYear, firstCycle.cycleMonth, index);
    const cycle = buildCycleDates(shifted.year, shifted.month, closingDay, dueDay);
    return {
      installmentNumber: index + 1,
      totalInstallments: installmentCount,
      amountCents,
      ...cycle,
    };
  });
}

export function computeInvoiceStatus(params: {
  paidAt: string | null | undefined;
  closingDate: string;
  dueDate: string;
  referenceDate: string;
}): InvoiceStatus {
  const { paidAt, closingDate, dueDate, referenceDate } = params;
  if (paidAt) {
    return "paid";
  }
  if (referenceDate > dueDate) {
    return "overdue";
  }
  if (referenceDate > closingDate) {
    return "closed";
  }
  return "open";
}

export function calculateInvoiceReconciliation(
  calculatedTotalCents: number,
  bankReportedTotalCents: number | null | undefined,
): {
  calculatedTotalCents: number;
  bankReportedTotalCents: number | null;
  differenceCents: number | null;
  matches: boolean | null;
} {
  if (bankReportedTotalCents === null || bankReportedTotalCents === undefined) {
    return {
      calculatedTotalCents,
      bankReportedTotalCents: null,
      differenceCents: null,
      matches: null,
    };
  }
  const differenceCents = calculatedTotalCents - bankReportedTotalCents;
  return {
    calculatedTotalCents,
    bankReportedTotalCents,
    differenceCents,
    matches: differenceCents === 0,
  };
}
