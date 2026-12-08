import { describe, expect, it } from "vitest";
import {
  buildPixBrCode,
  calculateFirstInvoiceCycle,
  calculateInvoiceReconciliation,
  calculateLoanSummary,
  calculateMonthlySummary,
  computeInvoiceStatus,
  crc16Ccitt,
  formatBRL,
  formatDateBR,
  generateInstallmentPlan,
  normalizePixKeyForBrCode,
  parseBRLToCents,
  splitAmountInCents,
} from "../src/shared";

describe("Regras de Cartão de Crédito — Fechamento, Vencimento e Parcelamento", () => {
  it("1. Compra antes do fechamento entra na fatura do mês (Exemplo A: fechamento 25, vencimento 5)", () => {
    const cycle = calculateFirstInvoiceCycle("2027-03-20", 25, 5);
    expect(cycle.closingDate).toBe("2027-03-25");
    expect(cycle.dueDate).toBe("2027-04-05");
    expect(cycle.dueMonth).toBe("2027-04");
  });

  it("2. Compra na data exata do fechamento pertence à fatura que está fechando naquele dia", () => {
    const cycle = calculateFirstInvoiceCycle("2027-03-25", 25, 5);
    expect(cycle.closingDate).toBe("2027-03-25");
    expect(cycle.dueDate).toBe("2027-04-05");
    expect(cycle.dueMonth).toBe("2027-04");
  });

  it("3. Compra depois do fechamento vai para o ciclo seguinte (Exemplo B: 28/03 -> fecha 25/04 -> vence 05/05)", () => {
    const cycle = calculateFirstInvoiceCycle("2027-03-28", 25, 5);
    expect(cycle.closingDate).toBe("2027-04-25");
    expect(cycle.dueDate).toBe("2027-05-05");
    expect(cycle.dueMonth).toBe("2027-05");
  });

  it("4. Compra parcelada em 2, 3, 6 e 12 vezes garante soma exata em centavos inteiros", () => {
    const counts = [2, 3, 6, 12];
    for (const count of counts) {
      const totalCents = 10000; // R$ 100,00 (divisão por 3 e 6 gera resto)
      const parts = splitAmountInCents(totalCents, count);
      expect(parts).toHaveLength(count);
      const sum = parts.reduce((a, b) => a + b, 0);
      expect(sum).toBe(totalCents);
    }

    const plan3x = generateInstallmentPlan({
      purchaseDate: "2027-03-20",
      totalAmountCents: 120000, // R$ 1.200,00
      installmentCount: 3,
      closingDay: 25,
      dueDay: 5,
    });
    expect(plan3x.map((p) => p.amountCents)).toEqual([40000, 40000, 40000]);
    expect(plan3x.map((p) => p.dueMonth)).toEqual(["2027-04", "2027-05", "2027-06"]);

    // R$ 100,00 em 3x -> 3333, 3333, 3334
    expect(splitAmountInCents(10000, 3)).toEqual([3333, 3333, 3334]);
  });

  it("5. Parcelamento em 12x atravessando dezembro e janeiro calcula os anos corretamente", () => {
    const plan = generateInstallmentPlan({
      purchaseDate: "2027-10-10",
      totalAmountCents: 120000,
      installmentCount: 12,
      closingDay: 20,
      dueDay: 5,
    });
    expect(plan[0].dueDate).toBe("2027-11-05");
    expect(plan[1].dueDate).toBe("2027-12-05");
    expect(plan[2].dueDate).toBe("2028-01-05");
    expect(plan[11].dueDate).toBe("2028-10-05");
  });

  it("6. Cartão com fechamento no dia 31 ajusta para o último dia válido em meses de 30, 28 e 29 dias", () => {
    const plan = generateInstallmentPlan({
      purchaseDate: "2027-11-30", // Novembro tem 30 dias -> fecha em 30/11
      totalAmountCents: 40000,
      installmentCount: 4,
      closingDay: 31,
      dueDay: 10,
    });
    expect(plan[0].closingDate).toBe("2027-11-30");
    expect(plan[0].dueDate).toBe("2027-12-10");
    expect(plan[1].closingDate).toBe("2027-12-31");
    expect(plan[1].dueDate).toBe("2028-01-10");
    expect(plan[2].closingDate).toBe("2028-01-31");
    expect(plan[2].dueDate).toBe("2028-02-10");
    expect(plan[3].closingDate).toBe("2028-02-29"); // 2028 é bissexto
    expect(plan[3].dueDate).toBe("2028-03-10");
  });

  it("7. Cartão com dia de vencimento posterior ao fechamento no mesmo mês vs anterior ao fechamento", () => {
    // Fechamento dia 10, vencimento dia 20 -> vence no mesmo mês do fechamento
    const sameMonth = calculateFirstInvoiceCycle("2027-03-08", 10, 20);
    expect(sameMonth.closingDate).toBe("2027-03-10");
    expect(sameMonth.dueDate).toBe("2027-03-20");
    expect(sameMonth.dueMonth).toBe("2027-03");

    // Fechamento dia 25, vencimento dia 5 -> vence no mês seguinte
    const nextMonth = calculateFirstInvoiceCycle("2027-03-08", 25, 5);
    expect(nextMonth.closingDate).toBe("2027-03-25");
    expect(nextMonth.dueDate).toBe("2027-04-05");
    expect(nextMonth.dueMonth).toBe("2027-04");
  });

  it("8. Fevereiro em ano comum (2027) limita ao dia 28", () => {
    const cycle = calculateFirstInvoiceCycle("2027-02-28", 30, 5);
    expect(cycle.closingDate).toBe("2027-02-28");
    expect(cycle.dueDate).toBe("2027-03-05");
  });

  it("9. Fevereiro em ano bissexto (2028) permite fechamento no dia 29", () => {
    const cycleOn29 = calculateFirstInvoiceCycle("2028-02-29", 29, 7);
    expect(cycleOn29.closingDate).toBe("2028-02-29");
    expect(cycleOn29.dueDate).toBe("2028-03-07");

    const cycleClosing31 = calculateFirstInvoiceCycle("2028-02-15", 31, 10);
    expect(cycleClosing31.closingDate).toBe("2028-02-29");
    expect(cycleClosing31.dueDate).toBe("2028-03-10");
  });

  it("10. Conferência entre fatura calculada pelo Taimoney e valor informado pelo banco", () => {
    const match = calculateInvoiceReconciliation(80000, 80000);
    expect(match.differenceCents).toBe(0);
    expect(match.matches).toBe(true);

    const diff = calculateInvoiceReconciliation(80000, 82550);
    expect(diff.differenceCents).toBe(-2550);
    expect(diff.matches).toBe(false);

    const notInformed = calculateInvoiceReconciliation(80000, null);
    expect(notInformed.differenceCents).toBeNull();
    expect(notInformed.matches).toBeNull();
  });

  it("11. Status da fatura reflete aberta, fechada, vencida e paga", () => {
    expect(
      computeInvoiceStatus({
        paidAt: null,
        closingDate: "2027-03-25",
        dueDate: "2027-04-05",
        referenceDate: "2027-03-20",
      }),
    ).toBe("open");

    expect(
      computeInvoiceStatus({
        paidAt: null,
        closingDate: "2027-03-25",
        dueDate: "2027-04-05",
        referenceDate: "2027-03-28",
      }),
    ).toBe("closed");

    expect(
      computeInvoiceStatus({
        paidAt: null,
        closingDate: "2027-03-25",
        dueDate: "2027-04-05",
        referenceDate: "2027-04-06",
      }),
    ).toBe("overdue");

    expect(
      computeInvoiceStatus({
        paidAt: "2027-04-04",
        closingDate: "2027-03-25",
        dueDate: "2027-04-05",
        referenceDate: "2027-04-20",
      }),
    ).toBe("paid");
  });
});

describe("Regras de Saldo Mensal, Débito/Pix, Crédito e Pix Emprestados", () => {
  it("1. Compra no débito e no Pix afetam imediatamente o mês da compra", () => {
    const summary = calculateMonthlySummary({
      incomesCents: [500000], // R$ 5.000,00
      cashExpenses: [
        { amountCents: 35000, paymentMethod: "debit" }, // R$ 350,00
        { amountCents: 15000, paymentMethod: "pix" }, // R$ 150,00
      ],
      creditInstallmentsDueInMonthCents: [],
      invoiceAdjustmentsDueInMonthCents: [],
      pixLoansOutInMonthCents: [],
      pixLoanRecoveriesInMonthCents: [],
      futureInstallmentsCents: [],
    });

    expect(summary.debitCents).toBe(35000);
    expect(summary.pixExpenseCents).toBe(15000);
    expect(summary.projectedBalanceCents).toBe(450000); // R$ 4.500,00
  });

  it("2. Compra no crédito não reduz saldo no mês da compra, e sim no mês de vencimento", () => {
    // Março: compra de R$ 1.200,00 em 3x no dia 20/03 (fecha 25/03, 1ª vence 05/04)
    const march = calculateMonthlySummary({
      incomesCents: [300000],
      cashExpenses: [],
      creditInstallmentsDueInMonthCents: [],
      invoiceAdjustmentsDueInMonthCents: [],
      pixLoansOutInMonthCents: [],
      pixLoanRecoveriesInMonthCents: [],
      futureInstallmentsCents: [40000, 40000, 40000],
    });
    expect(march.creditCardDueCents).toBe(0);
    expect(march.projectedBalanceCents).toBe(300000);
    expect(march.futureCommittedCents).toBe(120000);

    // Abril: vence 1ª parcela de R$ 400,00
    const april = calculateMonthlySummary({
      incomesCents: [300000],
      cashExpenses: [],
      creditInstallmentsDueInMonthCents: [40000],
      invoiceAdjustmentsDueInMonthCents: [],
      pixLoansOutInMonthCents: [],
      pixLoanRecoveriesInMonthCents: [],
      futureInstallmentsCents: [40000, 40000],
    });
    expect(april.creditCardDueCents).toBe(40000);
    expect(april.projectedBalanceCents).toBe(260000);
    expect(april.futureCommittedCents).toBe(80000);
  });

  it("3. Pix emprestado reduz saldo no mês da transferência e devolução parcial atualiza saldo pendente", () => {
    const loan = calculateLoanSummary(50000, [20000]);
    expect(loan.repaidCents).toBe(20000);
    expect(loan.pendingCents).toBe(30000);
    expect(loan.status).toBe("partially_repaid");

    const fullLoan = calculateLoanSummary(50000, [20000, 30000]);
    expect(fullLoan.pendingCents).toBe(0);
    expect(fullLoan.status).toBe("repaid");

    // Impacto no mês da transferência vs mês da devolução
    const transferMonth = calculateMonthlySummary({
      incomesCents: [200000],
      cashExpenses: [],
      creditInstallmentsDueInMonthCents: [],
      invoiceAdjustmentsDueInMonthCents: [],
      pixLoansOutInMonthCents: [50000],
      pixLoanRecoveriesInMonthCents: [],
      futureInstallmentsCents: [],
    });
    expect(transferMonth.projectedBalanceCents).toBe(150000);

    const recoveryMonth = calculateMonthlySummary({
      incomesCents: [200000],
      cashExpenses: [],
      creditInstallmentsDueInMonthCents: [],
      invoiceAdjustmentsDueInMonthCents: [],
      pixLoansOutInMonthCents: [],
      pixLoanRecoveriesInMonthCents: [20000],
      futureInstallmentsCents: [],
    });
    expect(recoveryMonth.projectedBalanceCents).toBe(220000);
  });

  it("4. Formatação BRL e datas DD/MM/AAAA funcionam corretamente", () => {
    expect(formatBRL(123456).replace(/\u00a0/g, " ")).toBe("R$ 1.234,56");
    expect(parseBRLToCents("R$ 1.234,56")).toBe(123456);
    expect(formatDateBR("2027-03-20")).toBe("20/03/2027");
  });
});

describe("Gerador de Pix Copia e Cola (BR Code EMV)", () => {
  it("normaliza telefone sem +55 para formato E.164 e preserva e-mail/CPF válido", () => {
    expect(normalizePixKeyForBrCode("71986693979")).toBe("+5571986693979");
    expect(normalizePixKeyForBrCode("(71) 98669-3979")).toBe("+5571986693979");
    expect(normalizePixKeyForBrCode("Teste@Exemplo.com")).toBe("teste@exemplo.com");
    expect(normalizePixKeyForBrCode("529.982.247-25")).toBe("52998224725");
  });

  it("gera payload BR Code com valor exato e checksum CRC16 válido", () => {
    const code = buildPixBrCode({
      pixKey: "71986693979",
      receiverName: "Samuel Soares Oliveira da Silva",
      amountCents: 1000,
      txid: "TAIMONEY",
    });

    expect(code.startsWith("000201")).toBe(true);
    expect(code).toContain("br.gov.bcb.pix");
    expect(code).toContain("+5571986693979");
    expect(code).toContain("5303986");
    expect(code).toContain("540510.00");
    expect(code).toContain("5802BR");

    const withoutCrc = code.slice(0, -4);
    const crc = code.slice(-4);
    expect(crc).toBe(crc16Ccitt(withoutCrc));
  });
});
