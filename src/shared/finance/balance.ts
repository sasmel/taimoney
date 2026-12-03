export interface MonthlySummaryInput {
  incomesCents: number[];
  cashExpenses: Array<{ amountCents: number; paymentMethod: "debit" | "pix" }>;
  /**
   * Parcelas associadas a faturas cujo vencimento (`dueMonth`) cai no mês selecionado.
   * ATENÇÃO: Não incluir pagamento de fatura aqui para evitar contagem dupla.
   */
  creditInstallmentsDueInMonthCents: number[];
  /**
   * Ajustes manuais nas faturas cujo vencimento cai no mês selecionado.
   */
  invoiceAdjustmentsDueInMonthCents: number[];
  /**
   * Empréstimos enviados via Pix no mês selecionado.
   */
  pixLoansOutInMonthCents: number[];
  /**
   * Devoluções de empréstimos Pix recebidas no mês selecionado (recuperação de valor).
   */
  pixLoanRecoveriesInMonthCents: number[];
  /**
   * Parcelas futuras com vencimento estritamente posterior ao mês selecionado.
   */
  futureInstallmentsCents: number[];
}

export interface MonthlySummaryResult {
  incomeCents: number;
  debitCents: number;
  pixExpenseCents: number;
  creditCardDueCents: number;
  pixLoansOutCents: number;
  pixLoanRecoveriesCents: number;
  totalOutflowsCents: number;
  projectedBalanceCents: number;
  futureCommittedCents: number;
}

const sum = (items: number[]) => items.reduce((acc, val) => acc + val, 0);

/**
 * Calcula o resumo financeiro do mês selecionado.
 *
 * Regra do saldo projetado:
 *   Receitas do mês
 * + Recuperação de Pix emprestados no mês
 * - Despesas no débito do mês
 * - Despesas via Pix do mês
 * - Valores emprestados via Pix no mês
 * - Parcelas e ajustes de faturas de cartão com vencimento no mês
 *
 * Compras no cartão NÃO reduzem o saldo no mês da compra, somente no mês do vencimento da fatura.
 * Marcar uma fatura como paga NÃO gera uma segunda despesa.
 */
export function calculateMonthlySummary(input: MonthlySummaryInput): MonthlySummaryResult {
  const incomeCents = sum(input.incomesCents);

  let debitCents = 0;
  let pixExpenseCents = 0;
  for (const exp of input.cashExpenses) {
    if (exp.paymentMethod === "debit") {
      debitCents += exp.amountCents;
    } else {
      pixExpenseCents += exp.amountCents;
    }
  }

  const creditCardDueCents =
    sum(input.creditInstallmentsDueInMonthCents) + sum(input.invoiceAdjustmentsDueInMonthCents);
  const pixLoansOutCents = sum(input.pixLoansOutInMonthCents);
  const pixLoanRecoveriesCents = sum(input.pixLoanRecoveriesInMonthCents);

  const totalOutflowsCents =
    debitCents + pixExpenseCents + pixLoansOutCents + creditCardDueCents;

  const projectedBalanceCents =
    incomeCents + pixLoanRecoveriesCents - totalOutflowsCents;

  const futureCommittedCents = sum(input.futureInstallmentsCents);

  return {
    incomeCents,
    debitCents,
    pixExpenseCents,
    creditCardDueCents,
    pixLoansOutCents,
    pixLoanRecoveriesCents,
    totalOutflowsCents,
    projectedBalanceCents,
    futureCommittedCents,
  };
}

export type PixLoanStatus = "pending" | "partially_repaid" | "repaid";

export function calculateLoanSummary(
  loanAmountCents: number,
  repaymentsCents: number[],
): {
  amountCents: number;
  repaidCents: number;
  pendingCents: number;
  status: PixLoanStatus;
} {
  const repaidCents = sum(repaymentsCents);
  const pendingCents = Math.max(0, loanAmountCents - repaidCents);
  let status: PixLoanStatus = "pending";
  if (repaidCents >= loanAmountCents && loanAmountCents > 0) {
    status = "repaid";
  } else if (repaidCents > 0) {
    status = "partially_repaid";
  }
  return {
    amountCents: loanAmountCents,
    repaidCents,
    pendingCents,
    status,
  };
}
