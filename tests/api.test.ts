import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import type { Env } from "../src/worker/auth";
import { createDb } from "../src/worker/db";
import { user as userTable } from "../src/worker/db/schema";
import { clearRateLimitBuckets } from "../src/worker/middleware/rate-limit";
import { createInMemoryD1 } from "./d1-mock";

function createTestEnv(): Env {
  return {
    DB: createInMemoryD1(),
    BETTER_AUTH_SECRET: "test-secret-taimoney-super-seguro-32-caracteres",
    BETTER_AUTH_URL: "http://localhost:5173",
    ADMIN_EMAILS: "admin@taimoney.test",
    DEFAULT_TIMEZONE: "America/Bahia",
  };
}

function extractCookies(res: Response): string {
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList = getSetCookie ? getSetCookie.call(res.headers) : [];
  const headerSingle = res.headers.get("set-cookie");
  const all = rawList.length > 0 ? rawList : headerSingle ? [headerSingle] : [];
  return all.map((c) => c.split(";")[0]).join("; ");
}

async function apiReq(
  env: Env,
  path: string,
  options: { method?: string; body?: unknown; cookie?: string } = {},
) {
  const headers = new Headers();
  headers.set("Origin", "http://localhost:5173");
  if (options.cookie) headers.set("Cookie", options.cookie);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  const req = new Request(`http://localhost:5173${path}`, {
    method: options.method || "GET",
    headers,
    body,
  });
  return app.fetch(req, env);
}

async function ensureAdminCookie(env: Env) {
  const db = createDb(env.DB);
  const existingAdmin = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, "admin@taimoney.test"))
    .get();

  if (!existingAdmin) {
    // Semeia o primeiro admin via Better Auth interno apenas no bootstrap de teste
    const { createAuth } = await import("../src/worker/auth");
    const auth = createAuth(env, "http://localhost:5173", { allowInternalSignUp: true });
    const res = await auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
        body: JSON.stringify({
          name: "Admin",
          email: "admin@taimoney.test",
          password: "AdminPassword123!",
        }),
      }),
    );
    expect(res.status).toBe(200);
    await db
      .update(userTable)
      .set({ platformRole: "ADMIN" })
      .where(eq(userTable.email, "admin@taimoney.test"));
    return extractCookies(res);
  }

  const loginRes = await apiReq(env, "/api/auth/sign-in/email", {
    method: "POST",
    body: { email: "admin@taimoney.test", password: "AdminPassword123!" },
  });
  return extractCookies(loginRes);
}

async function registerAndGetCookie(env: Env, name: string, email: string, password: string) {
  const adminCookie = await ensureAdminCookie(env);
  const invRes = await apiReq(env, "/api/admin/invitations", {
    method: "POST",
    cookie: adminCookie,
    body: { invitedName: name, invitedEmail: email },
  });
  expect(invRes.status).toBe(201);
  const invJson = (await invRes.json()) as { inviteUrl: string };
  const token = new URL(invJson.inviteUrl).searchParams.get("token")!;

  const acceptRes = await apiReq(env, "/api/invitations/accept", {
    method: "POST",
    body: { token, name, email, password },
  });
  expect(acceptRes.status).toBe(201);
  const cookie = extractCookies(acceptRes);
  expect(cookie.length).toBeGreaterThan(5);
  return cookie;
}

describe("Integração API Taimoney — Auth, Isolamento e Regras Financeiras", () => {
  let env: Env;

  beforeEach(() => {
    clearRateLimitBuckets();
    env = createTestEnv();
  });

  it("rejeita acesso não autenticado às rotas financeiras", async () => {
    const health = await apiReq(env, "/api/health");
    expect(health.status).toBe(200);

    const dash = await apiReq(env, "/api/dashboard?month=2027-03");
    expect(dash.status).toBe(401);
  });

  it("isola estritamente os dados financeiros entre Usuário A e Usuário B", async () => {
    const cookieA = await registerAndGetCookie(env, "Alice", "alice@taimoney.test", "SenhaForte123");
    const cookieB = await registerAndGetCookie(env, "Bruno", "bruno@taimoney.test", "SenhaForte123");

    // Usuário A cria um cartão e uma receita
    const cardRes = await apiReq(env, "/api/cards", {
      method: "POST",
      cookie: cookieA,
      body: {
        name: "Cartão Alice",
        bankName: "Nubank",
        identifier: "Final 9999",
        closingDay: 25,
        dueDay: 5,
      },
    });
    expect(cardRes.status).toBe(201);
    const cardA = ((await cardRes.json()) as { item: { id: string } }).item;

    await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie: cookieA,
      body: {
        description: "Salário Alice",
        amountCents: 600000,
        receivedDate: "2027-03-05",
        referenceMonth: "2027-03",
      },
    });

    // Usuário B não vê o cartão nem a receita de Alice
    const cardsB = (await (
      await apiReq(env, "/api/cards", { cookie: cookieB })
    ).json()) as { items: unknown[] };
    expect(cardsB.items).toHaveLength(0);

    const incomesB = (await (
      await apiReq(env, "/api/incomes?month=2027-03", { cookie: cookieB })
    ).json()) as { items: unknown[] };
    expect(incomesB.items).toHaveLength(0);

    // Usuário B não consegue alterar ou excluir o cartão de Alice
    const putB = await apiReq(env, `/api/cards/${cardA.id}`, {
      method: "PUT",
      cookie: cookieB,
      body: {
        name: "Hackeado",
        bankName: "Banco X",
        identifier: "0000",
        closingDay: 10,
        dueDay: 20,
      },
    });
    expect(putB.status).toBe(404);

    const delB = await apiReq(env, `/api/cards/${cardA.id}`, {
      method: "DELETE",
      cookie: cookieB,
    });
    expect(delB.status).toBe(404);
  });

  it("fluxo completo: receitas recorrentes, débito/Pix, cartão parcelado, conferência/pagamento de fatura sem duplicidade e Pix emprestado", async () => {
    const cookie = await registerAndGetCookie(
      env,
      "Maria",
      "maria@taimoney.test",
      "SenhaForte123",
    );

    const settingsRes = await apiReq(env, "/api/settings", { cookie });
    expect(settingsRes.status).toBe(200);
    const settings = (await settingsRes.json()) as {
      people: Array<{ id: string; groupType: string; name: string }>;
      categories: Array<{ id: string; name: string }>;
    };

    const selfPerson = settings.people.find((p) => p.groupType === "self")!;
    const mosaPerson = settings.people.find((p) => p.groupType === "mosa")!;
    const otherPerson = settings.people.find((p) => p.groupType === "other")!;
    const foodCat = settings.categories.find((c) => c.name === "Alimentação")!;

    // 1. Receita recorrente de R$ 5.000,00 por 3 meses (mar, abr, mai 2027)
    const incRes = await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie,
      body: {
        description: "Salário Mensal",
        amountCents: 500000,
        receivedDate: "2027-03-05",
        referenceMonth: "2027-03",
        isRecurring: true,
        recurrenceMonths: 3,
      },
    });
    expect(incRes.status).toBe(201);

    // 2. Despesa Débito R$ 200,00 + Pix R$ 100,00 em março/2027
    await apiReq(env, "/api/cash-expenses", {
      method: "POST",
      cookie,
      body: {
        description: "Mercado Março",
        categoryId: foodCat.id,
        amountCents: 20000,
        purchaseDate: "2027-03-12",
        paymentMethod: "debit",
      },
    });
    await apiReq(env, "/api/cash-expenses", {
      method: "POST",
      cookie,
      body: {
        description: "Lanche Pix",
        categoryId: foodCat.id,
        amountCents: 10000,
        purchaseDate: "2027-03-15",
        paymentMethod: "pix",
      },
    });

    // 3. Cadastra cartão fechamento dia 25, vencimento dia 5
    const cardRes = await apiReq(env, "/api/cards", {
      method: "POST",
      cookie,
      body: {
        name: "Nubank",
        bankName: "Nu Pagamentos",
        identifier: "Final 1234",
        closingDay: 25,
        dueDay: 5,
      },
    });
    const card = ((await cardRes.json()) as { item: { id: string } }).item;

    // 4. Compra parcelada de R$ 1.200,00 em 3x em 20/03/2027 (antes do fechamento -> vence 05/04, 05/05, 05/06)
    const p1Res = await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Notebook",
        totalAmountCents: 120000,
        purchaseDate: "2027-03-20",
        cardId: card.id,
        categoryId: foodCat.id,
        personId: selfPerson.id,
        installmentCount: 3,
      },
    });
    expect(p1Res.status).toBe(201);

    // Compra da Mosa de R$ 250,00 à vista em 21/03/2027 -> entra na fatura de abril
    await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Farmácia Mosa",
        totalAmountCents: 25000,
        purchaseDate: "2027-03-21",
        cardId: card.id,
        categoryId: foodCat.id,
        personId: mosaPerson.id,
        installmentCount: 1,
      },
    });

    // Compra de Outras Pessoas de R$ 150,00 à vista em 25/03/2027 (dia exato do fechamento -> abril)
    await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Presente",
        totalAmountCents: 15000,
        purchaseDate: "2027-03-25",
        cardId: card.id,
        categoryId: foodCat.id,
        personId: otherPerson.id,
        installmentCount: 1,
      },
    });

    // Compra em 28/03/2027 (depois do fechamento -> maio)
    await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Jantar Pós-Fechamento",
        totalAmountCents: 10000,
        purchaseDate: "2027-03-28",
        cardId: card.id,
        categoryId: foodCat.id,
        personId: selfPerson.id,
        installmentCount: 1,
      },
    });

    // 5. Pix emprestado de R$ 500,00 em 18/03/2027 + devolução parcial de R$ 200,00 em 10/04/2027
    const loanRes = await apiReq(env, "/api/pix-loans", {
      method: "POST",
      cookie,
      body: {
        personName: "João",
        amountCents: 50000,
        transferDate: "2027-03-18",
        description: "Empréstimo emergencial",
      },
    });
    const loan = ((await loanRes.json()) as { item: { id: string } }).item;

    const repayRes = await apiReq(env, `/api/pix-loans/${loan.id}/repayments`, {
      method: "POST",
      cookie,
      body: {
        amountCents: 20000,
        repaymentDate: "2027-04-10",
        notes: "Primeira parcela",
      },
    });
    const loanAfterRepay = (
      (await repayRes.json()) as { item: { pendingCents: number; status: string } }
    ).item;
    expect(loanAfterRepay.pendingCents).toBe(30000);
    expect(loanAfterRepay.status).toBe("partially_repaid");

    // 6. Valida Dashboard de MARÇO/2027:
    // Receita: 5000,00 | Débito: 200,00 | Pix: 100,00 | Emprestado: 500,00 | Cartão vencendo em março: 0
    // Saldo projetado março = 500000 - 20000 - 10000 - 50000 = 420000 (R$ 4.200,00)
    const dashMar = (await (
      await apiReq(env, "/api/dashboard?month=2027-03", { cookie })
    ).json()) as {
      summary: {
        incomeCents: number;
        debitCents: number;
        pixExpenseCents: number;
        creditCardDueCents: number;
        pixLoansOutCents: number;
        projectedBalanceCents: number;
        futureCommittedCents: number;
      };
    };
    expect(dashMar.summary.incomeCents).toBe(500000);
    expect(dashMar.summary.debitCents).toBe(20000);
    expect(dashMar.summary.pixExpenseCents).toBe(10000);
    expect(dashMar.summary.creditCardDueCents).toBe(0);
    expect(dashMar.summary.pixLoansOutCents).toBe(50000);
    expect(dashMar.summary.projectedBalanceCents).toBe(420000);
    // Parcelas futuras após março: 400+250+150 (abr) + 400+100 (mai) + 400 (jun) = 170000
    expect(dashMar.summary.futureCommittedCents).toBe(170000);

    // 7. Valida Fatura de ABRIL/2027: Meus (400) + Mosa (250) + Outras (150) = 800,00
    const invListRes = await apiReq(env, "/api/invoices?dueMonth=2027-04", { cookie });
    const invList = (
      (await invListRes.json()) as {
        items: Array<{
          id: string;
          calculatedTotalCents: number;
          groupTotals: { self: number; mosa: number; other: number };
        }>;
      }
    ).items;
    expect(invList).toHaveLength(1);
    const aprilInv = invList[0];
    expect(aprilInv.groupTotals).toEqual({ self: 40000, mosa: 25000, other: 15000 });
    expect(aprilInv.calculatedTotalCents).toBe(80000);

    // Conferência com banco (800,00)
    const bankRes = await apiReq(env, `/api/invoices/${aprilInv.id}/bank-total`, {
      method: "PATCH",
      cookie,
      body: { bankReportedTotalCents: 80000 },
    });
    const bankDetail = (
      (await bankRes.json()) as { item: { differenceCents: number; matches: boolean } }
    ).item;
    expect(bankDetail.differenceCents).toBe(0);
    expect(bankDetail.matches).toBe(true);

    // Dashboard de ABRIL antes de pagar a fatura:
    // Regra de terceiros no cartão: apenas meus gastos (40000) impactam diretamente o saldo;
    // gastos de Mozi (25000) e Outras pessoas (15000) ficam pendentes ao lado (-40000).
    // Receita (500000) + Recuperação Pix (20000) - Meu cartão vencendo (40000) = 480000
    const dashAprBeforePay = (await (
      await apiReq(env, "/api/dashboard?month=2027-04", { cookie })
    ).json()) as {
      summary: { projectedBalanceCents: number; creditCardDueCents: number };
      thirdPartyCardSummary: { pendingCents: number; paidCents: number; assumedCents: number };
    };
    expect(dashAprBeforePay.summary.creditCardDueCents).toBe(40000);
    expect(dashAprBeforePay.summary.projectedBalanceCents).toBe(480000);
    expect(dashAprBeforePay.thirdPartyCardSummary.pendingCents).toBe(40000);

    // Confirma que Mozi pagou a parte dela (25000) -> sai do pendente sem reduzir meu saldo
    const confirmMosaRes = await apiReq(env, "/api/dashboard/third-party-settlement", {
      method: "POST",
      cookie,
      body: { month: "2027-04", personId: mosaPerson.id, status: "PAID" },
    });
    expect(confirmMosaRes.status).toBe(200);

    // Assume a dívida da outra pessoa (15000) -> passa a descontar do meu saldo projetado
    const assumeOtherRes = await apiReq(env, "/api/dashboard/third-party-settlement", {
      method: "POST",
      cookie,
      body: { month: "2027-04", personId: otherPerson.id, status: "ASSUMED" },
    });
    expect(assumeOtherRes.status).toBe(200);

    const dashAprAfterSettle = (await (
      await apiReq(env, "/api/dashboard?month=2027-04", { cookie })
    ).json()) as {
      summary: { projectedBalanceCents: number; creditCardDueCents: number };
      thirdPartyCardSummary: { pendingCents: number; paidCents: number; assumedCents: number };
    };
    expect(dashAprAfterSettle.thirdPartyCardSummary.pendingCents).toBe(0);
    expect(dashAprAfterSettle.thirdPartyCardSummary.paidCents).toBe(25000);
    expect(dashAprAfterSettle.thirdPartyCardSummary.assumedCents).toBe(15000);
    expect(dashAprAfterSettle.summary.creditCardDueCents).toBe(55000);
    expect(dashAprAfterSettle.summary.projectedBalanceCents).toBe(465000);

    // Marca fatura de ABRIL como paga
    const payRes = await apiReq(env, `/api/invoices/${aprilInv.id}/pay`, {
      method: "POST",
      cookie,
      body: { paidAt: "2027-04-05", paidAmountCents: 80000, paymentNotes: "Pago em dia" },
    });
    expect(payRes.status).toBe(200);

    // Dashboard de ABRIL após pagar a fatura deve manter exatamente 465000 (NÃO duplica!)
    const dashAprAfterPay = (await (
      await apiReq(env, "/api/dashboard?month=2027-04", { cookie })
    ).json()) as { summary: { projectedBalanceCents: number; creditCardDueCents: number } };
    expect(dashAprAfterPay.summary.projectedBalanceCents).toBe(465000);

    // 8. Exportação CSV e LGPD JSON funcionam
    const csvRes = await apiReq(env, "/api/reports/export.csv?month=2027-04", { cookie });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("Salário Mensal");
    expect(csvText).toContain("Notebook (1/3)");

    const exportRes = await apiReq(env, "/api/account/export", { cookie });
    expect(exportRes.status).toBe(200);
    const exportJson = (await exportRes.json()) as { application: string; creditCards: unknown[] };
    expect(exportJson.application).toBe("Taimoney");
    expect(exportJson.creditCards).toHaveLength(1);
  });

  it("alteração do dia de fechamento do cartão recalcula faturas em aberto e exclusão de compra parcelada limpa parcelas", async () => {
    const cookie = await registerAndGetCookie(
      env,
      "Carlos",
      "carlos@taimoney.test",
      "SenhaForte123",
    );
    const settings = (await (
      await apiReq(env, "/api/settings", { cookie })
    ).json()) as {
      people: Array<{ id: string }>;
      categories: Array<{ id: string }>;
    };

    const card = (
      (await (
        await apiReq(env, "/api/cards", {
          method: "POST",
          cookie,
          body: {
            name: "Inter",
            bankName: "Banco Inter",
            identifier: "Final 5555",
            closingDay: 25,
            dueDay: 5,
          },
        })
      ).json()) as { item: { id: string } }
    ).item;

    // Compra em 22/03/2027 com fechamento 25 -> vencimento 05/04
    const pRes = await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Tênis",
        totalAmountCents: 60000,
        purchaseDate: "2027-03-22",
        cardId: card.id,
        categoryId: settings.categories[0].id,
        personId: settings.people[0].id,
        installmentCount: 2,
      },
    });
    const purchase = ((await pRes.json()) as { item: { id: string } }).item;

    // Altera fechamento do cartão para dia 15 e vencimento para dia 28
    // Como a compra foi em 22/03 (depois de 15/03), deve passar a fechar em 15/04 e vencer em 28/04!
    await apiReq(env, `/api/cards/${card.id}`, {
      method: "PUT",
      cookie,
      body: {
        name: "Inter",
        bankName: "Banco Inter",
        identifier: "Final 5555",
        closingDay: 15,
        dueDay: 28,
        isActive: true,
      },
    });

    const listAfter = (await (
      await apiReq(env, "/api/credit-purchases", { cookie })
    ).json()) as {
      items: Array<{
        id: string;
        purchaseDate: string;
        installments: Array<{ dueDate: string; dueMonth: string }>;
      }>;
    };

    expect(listAfter.items[0].purchaseDate).toBe("2027-03-22");
    expect(listAfter.items[0].installments[0].dueDate).toBe("2027-04-28");
    expect(listAfter.items[0].installments[1].dueDate).toBe("2027-05-28");

    // Exclui compra parcelada
    const delRes = await apiReq(env, `/api/credit-purchases/${purchase.id}`, {
      method: "DELETE",
      cookie,
    });
    expect(delRes.status).toBe(200);

    const invAfterDel = (await (
      await apiReq(env, "/api/invoices", { cookie })
    ).json()) as { items: unknown[] };
    expect(invAfterDel.items).toHaveLength(0);
  });

  it("ajuste excepcional de parcela, edição de compra parcelada, ajuste manual de fatura e exclusão LGPD de conta", async () => {
    const cookie = await registerAndGetCookie(
      env,
      "Lucas",
      "lucas@taimoney.test",
      "SenhaForte123",
    );
    const settings = (await (
      await apiReq(env, "/api/settings", { cookie })
    ).json()) as {
      people: Array<{ id: string }>;
      categories: Array<{ id: string }>;
    };

    const card = (
      (await (
        await apiReq(env, "/api/cards", {
          method: "POST",
          cookie,
          body: {
            name: "C6",
            bankName: "C6 Bank",
            identifier: "Final 7777",
            closingDay: 25,
            dueDay: 5,
          },
        })
      ).json()) as { item: { id: string } }
    ).item;

    // Compra 2x de R$ 200,00 em 20/03/2027
    const pRes = await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Curso",
        totalAmountCents: 20000,
        purchaseDate: "2027-03-20",
        cardId: card.id,
        categoryId: settings.categories[0].id,
        personId: settings.people[0].id,
        installmentCount: 2,
      },
    });
    const created = ((await pRes.json()) as {
      item: { id: string; installments: Array<{ id: string; invoiceId: string }> };
    }).item;

    // Edita compra para 3x de R$ 300,00
    const editRes = await apiReq(env, `/api/credit-purchases/${created.id}`, {
      method: "PUT",
      cookie,
      body: {
        description: "Curso Completo",
        totalAmountCents: 30000,
        purchaseDate: "2027-03-20",
        cardId: card.id,
        categoryId: settings.categories[0].id,
        personId: settings.people[0].id,
        installmentCount: 3,
      },
    });
    expect(editRes.status).toBe(200);
    const edited = ((await editRes.json()) as {
      item: { installments: Array<{ id: string; invoiceId: string; amountCents: number }> };
    }).item;
    expect(edited.installments).toHaveLength(3);
    expect(edited.installments[0].amountCents).toBe(10000);

    // Ajuste excepcional na 1ª parcela: move para ciclo 2027-07 sem alterar purchaseDate
    const moveRes = await apiReq(
      env,
      `/api/credit-purchases/installments/${edited.installments[0].id}/invoice`,
      {
        method: "PATCH",
        cookie,
        body: { targetCycleYear: 2027, targetCycleMonth: 7 },
      },
    );
    expect(moveRes.status).toBe(200);
    const moved = ((await moveRes.json()) as { item: { dueMonth: string } }).item;
    expect(moved.dueMonth).toBe("2027-08");

    // Adiciona ajuste manual de R$ 15,00 na fatura da 2ª parcela (maio)
    const adjRes = await apiReq(
      env,
      `/api/invoices/${edited.installments[1].invoiceId}/adjustments`,
      {
        method: "POST",
        cookie,
        body: { description: "IOF", amountCents: 1500 },
      },
    );
    expect(adjRes.status).toBe(201);
    const adjDetail = ((await adjRes.json()) as { item: { calculatedTotalCents: number } }).item;
    expect(adjDetail.calculatedTotalCents).toBe(11500);

    // Exclusão definitiva de conta LGPD
    const delAccRes = await apiReq(env, "/api/account", {
      method: "DELETE",
      cookie,
    });
    expect(delAccRes.status).toBe(200);

    const afterDel = await apiReq(env, "/api/dashboard?month=2027-03", { cookie });
    expect(afterDel.status).toBe(401);
  });

  it("cria despesas recorrentes em múltiplos meses e cadastra cartão tipo VR", async () => {
    const cookie = await registerAndGetCookie(
      env,
      "Marina",
      "marina@taimoney.test",
      "SenhaForte123",
    );
    const settings = (await (
      await apiReq(env, "/api/settings", { cookie })
    ).json()) as {
      categories: Array<{ id: string }>;
      people: Array<{ id: string }>;
    };

    const recRes = await apiReq(env, "/api/cash-expenses", {
      method: "POST",
      cookie,
      body: {
        description: "Aluguel Fixo",
        categoryId: settings.categories[0].id,
        amountCents: 180000,
        purchaseDate: "2027-01-31",
        paymentMethod: "pix",
        isRecurring: true,
        recurrenceMonths: 3,
      },
    });
    expect(recRes.status).toBe(201);
    const recJson = (await recRes.json()) as {
      items: Array<{ purchaseMonth: string; purchaseDate: string; isRecurring: boolean }>;
    };
    expect(recJson.items).toHaveLength(3);
    expect(recJson.items.map((i) => i.purchaseMonth)).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(recJson.items[1].purchaseDate).toBe("2027-02-28");
    expect(recJson.items.every((i) => i.isRecurring)).toBe(true);

    const vrRes = await apiReq(env, "/api/cards", {
      method: "POST",
      cookie,
      body: {
        name: "Alelo Refeição",
        bankName: "Alelo",
        identifier: "VR 9090",
        cardType: "vr",
        rechargeDay: 15,
        limitCents: 120000,
      },
    });
    expect(vrRes.status).toBe(201);
    const vrJson = (await vrRes.json()) as {
      item: { id: string; cardType: string; name: string; rechargeDay: number | null };
    };
    expect(vrJson.item.cardType).toBe("vr");
    expect(vrJson.item.name).toBe("Alelo Refeição");
    expect(vrJson.item.rechargeDay).toBe(15);

    // Receita regular (R$ 5.000) + Receita somente VR (R$ 1.000) + Compra no VR (R$ 250)
    await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie,
      body: {
        description: "Salário Marina",
        amountCents: 500000,
        receivedDate: "2027-04-05",
        referenceMonth: "2027-04",
        incomeType: "regular",
      },
    });
    await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie,
      body: {
        description: "Recarga VR",
        amountCents: 100000,
        receivedDate: "2027-04-15",
        referenceMonth: "2027-04",
        incomeType: "vr",
      },
    });
    const vrPurchaseRes = await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Almoço Restaurante",
        totalAmountCents: 25000,
        purchaseDate: "2027-04-16",
        cardId: vrJson.item.id,
        categoryId: settings.categories[0].id,
        personId: settings.people[0].id,
        installmentCount: 3, // deve ser forçado para 1x por ser VR pré-pago
      },
    });
    expect(vrPurchaseRes.status).toBe(201);

    const dashVr = (await (
      await apiReq(env, "/api/dashboard?month=2027-04", { cookie })
    ).json()) as {
      summary: { incomeCents: number; creditCardDueCents: number; projectedBalanceCents: number };
      vrSummary: { incomeCents: number; spentCents: number; balanceCents: number; hasVr: boolean };
    };
    expect(dashVr.summary.incomeCents).toBe(500000);
    expect(dashVr.summary.creditCardDueCents).toBe(0);
    expect(dashVr.summary.projectedBalanceCents).toBe(500000);
    expect(dashVr.vrSummary).toEqual({
      incomeCents: 100000,
      spentCents: 25000,
      balanceCents: 75000,
      hasVr: true,
    });

    // VR não aparece como fatura de cartão de crédito
    const invVr = (await (
      await apiReq(env, "/api/invoices?dueMonth=2027-04", { cookie })
    ).json()) as { items: unknown[] };
    expect(invVr.items).toHaveLength(0);
  });

  it("cadastra chave Pix, gera cobrança com 3 modalidades combinadas como receita pendente e confirma recebimento", async () => {
    const cookie = await registerAndGetCookie(
      env,
      "Lucas",
      "lucas@taimoney.test",
      "SenhaForte123",
    );
    const settings = (await (
      await apiReq(env, "/api/settings", { cookie })
    ).json()) as {
      categories: Array<{ id: string }>;
      people: Array<{ id: string; groupType: string; name: string }>;
    };
    const mozi = settings.people.find((p) => p.groupType === "mosa")!;

    // Cartão + compra de Mozi vencendo em 2027-06
    const cardRes = await apiReq(env, "/api/cards", {
      method: "POST",
      cookie,
      body: {
        name: "Inter",
        bankName: "Inter",
        identifier: "8888",
        closingDay: 25,
        dueDay: 5,
      },
    });
    const cardId = ((await cardRes.json()) as { item: { id: string } }).item.id;

    await apiReq(env, "/api/credit-purchases", {
      method: "POST",
      cookie,
      body: {
        description: "Supermercado Mozi",
        totalAmountCents: 20000,
        purchaseDate: "2027-05-10",
        cardId,
        categoryId: settings.categories[0].id,
        personId: mozi.id,
        installmentCount: 1,
      },
    });

    // Empréstimo Pix para Mozi
    await apiReq(env, "/api/pix-loans", {
      method: "POST",
      cookie,
      body: {
        personName: "Mozi",
        amountCents: 15000,
        transferDate: "2027-05-12",
        description: "Uber e lanche",
      },
    });

    // Configura Pix de recebimento
    const pixCfgRes = await apiReq(env, "/api/billings/pix-config", {
      method: "PATCH",
      cookie,
      body: {
        pixKey: "lucas@pix.com.br",
        pixReceiverName: "Lucas Silva",
        pixBankName: "Nubank",
      },
    });
    expect(pixCfgRes.status).toBe(200);

    const billingLoad = (await (
      await apiReq(env, "/api/billings?month=2027-06", { cookie })
    ).json()) as {
      cardDebtsByPerson: Array<{ name: string; totalCents: number }>;
      pixLoansByPerson: Array<{ personName: string; totalPendingCents: number }>;
    };
    expect(billingLoad.cardDebtsByPerson[0].totalCents).toBe(20000);
    expect(billingLoad.pixLoansByPerson[0].totalPendingCents).toBe(15000);

    // Gera cobrança combinando cartão + empréstimo Pix + cobrança pontual
    const createBilling = await apiReq(env, "/api/billings", {
      method: "POST",
      cookie,
      body: {
        personName: "Mozi",
        referenceMonth: "2027-06",
        items: [
          { modality: "card", description: "Supermercado Mozi", amountCents: 20000 },
          { modality: "pix_loan", description: "Uber e lanche", amountCents: 15000 },
          { modality: "one_off", description: "Racha streaming", amountCents: 5000 },
        ],
      },
    });
    expect(createBilling.status).toBe(201);
    const created = ((await createBilling.json()) as {
      item: { id: string; status: string; totalAmountCents: number; pixKey: string };
    }).item;
    expect(created.status).toBe("PENDING");
    expect(created.totalAmountCents).toBe(40000);
    expect(created.pixKey).toBe("lucas@pix.com.br");

    // Enquanto PENDING, não entra nas receitas confirmadas
    const incomesBefore = (await (
      await apiReq(env, "/api/incomes?month=2027-06", { cookie })
    ).json()) as { items: unknown[] };
    expect(incomesBefore.items).toHaveLength(0);

    // Confirma recebimento -> vira receita automaticamente e bloqueia confirmação duplicada (409)
    const confirmRes = await apiReq(env, `/api/billings/${created.id}/confirm`, {
      method: "POST",
      cookie,
    });
    expect(confirmRes.status).toBe(200);

    const duplicateConfirm = await apiReq(env, `/api/billings/${created.id}/confirm`, {
      method: "POST",
      cookie,
    });
    expect(duplicateConfirm.status).toBe(409);

    const incomesAfter = (await (
      await apiReq(env, "/api/incomes?month=2027-06", { cookie })
    ).json()) as { items: Array<{ amountCents: number; description: string }> };
    expect(incomesAfter.items).toHaveLength(1);
    expect(incomesAfter.items[0].amountCents).toBe(40000);

    // Endpoint público de cobrança: acesso sem cookie, sem campos internos e com no-store
    const publicRes = await apiReq(env, `/api/public/billings/${created.id}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.headers.get("Cache-Control")).toBe("no-store");
    const publicBody = (await publicRes.json()) as { item: Record<string, unknown> };
    expect(publicBody.item.id).toBe(created.id);
    expect(publicBody.item.personName).toBe("Mozi");
    expect(publicBody.item.totalAmountCents).toBe(40000);
    expect(publicBody.item.pixKey).toBe("lucas@pix.com.br");
    expect(publicBody.item.status).toBe("CONFIRMED");
    expect(Array.isArray(publicBody.item.items)).toBe(true);
    expect(publicBody.item.userId).toBeUndefined();
    expect(publicBody.item.profileId).toBeUndefined();
    expect(publicBody.item.familyId).toBeUndefined();
    expect(publicBody.item.confirmedIncomeId).toBeUndefined();

    // ID inválido ou inexistente retorna 404
    const invalidPublicRes = await apiReq(env, "/api/public/billings/invalid-id");
    expect(invalidPublicRes.status).toBe(404);
    const missingPublicRes = await apiReq(
      env,
      "/api/public/billings/00000000-0000-4000-8000-000000000000",
    );
    expect(missingPublicRes.status).toBe(404);
  });
});
