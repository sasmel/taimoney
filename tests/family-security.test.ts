import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/worker/index";
import { createAuth, type Env } from "../src/worker/auth";
import { createDb } from "../src/worker/db";
import {
  familyInvitations,
  platformInvitations,
  user as userTable,
} from "../src/worker/db/schema";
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

async function bootstrapAdmin(env: Env): Promise<string> {
  const db = createDb(env.DB);
  const existing = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, "admin@taimoney.test"))
    .get();
  if (!existing) {
    const auth = createAuth(env, "http://localhost:5173", { allowInternalSignUp: true });
    const res = await auth.handler(
      new Request("http://localhost:5173/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
        body: JSON.stringify({
          name: "Admin Taimoney",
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
  const res = await apiReq(env, "/api/auth/sign-in/email", {
    method: "POST",
    body: { email: "admin@taimoney.test", password: "AdminPassword123!" },
  });
  return extractCookies(res);
}

async function inviteAndRegisterUser(
  env: Env,
  adminCookie: string,
  name: string,
  email: string,
  password = "SenhaForte123!",
) {
  const invRes = await apiReq(env, "/api/admin/invitations", {
    method: "POST",
    cookie: adminCookie,
    body: { invitedName: name, invitedEmail: email },
  });
  expect(invRes.status).toBe(201);
  const { inviteUrl } = (await invRes.json()) as { inviteUrl: string };
  const token = new URL(inviteUrl).searchParams.get("token")!;

  const acceptRes = await apiReq(env, "/api/invitations/accept", {
    method: "POST",
    body: { token, name, email, password },
  });
  expect(acceptRes.status).toBe(201);
  return extractCookies(acceptRes);
}

describe("Convites Administrativos, Segurança e Permissões", () => {
  let env: Env;
  let adminCookie: string;

  beforeEach(async () => {
    clearRateLimitBuckets();
    env = createTestEnv();
    adminCookie = await bootstrapAdmin(env);
  });

  it("bloqueia cadastro público no Better Auth e aceita cadastro somente via convite válido", async () => {
    const publicSignup = await apiReq(env, "/api/auth/sign-up/email", {
      method: "POST",
      body: { name: "Intruso", email: "intruso@taimoney.test", password: "SenhaForte123!" },
    });
    expect(publicSignup.status).toBe(403);

    // Usuário convidado aceita e entra
    const userCookie = await inviteAndRegisterUser(
      env,
      adminCookie,
      "Ana",
      "ana@taimoney.test",
    );

    // Usuário comum não acessa rotas administrativas
    const adminCheck = await apiReq(env, "/api/admin/users", { cookie: userCookie });
    expect(adminCheck.status).toBe(403);
  });

  it("rejeita convite com e-mail diferente, reutilizado, revogado e expirado", async () => {
    const invRes = await apiReq(env, "/api/admin/invitations", {
      method: "POST",
      cookie: adminCookie,
      body: { invitedName: "Pedro", invitedEmail: "pedro@taimoney.test" },
    });
    const invJson = (await invRes.json()) as { item: { id: string }; inviteUrl: string };
    const token = new URL(invJson.inviteUrl).searchParams.get("token")!;

    // E-mail diferente rejeitado
    const wrongEmail = await apiReq(env, "/api/invitations/accept", {
      method: "POST",
      body: {
        token,
        name: "Outro",
        email: "outro@taimoney.test",
        password: "SenhaForte123!",
      },
    });
    expect(wrongEmail.status).toBe(403);

    // Aceita com e-mail correto
    const ok = await apiReq(env, "/api/invitations/accept", {
      method: "POST",
      body: {
        token,
        name: "Pedro",
        email: "pedro@taimoney.test",
        password: "SenhaForte123!",
      },
    });
    expect(ok.status).toBe(201);

    // Reutilização rejeitada
    const reused = await apiReq(env, "/api/invitations/accept", {
      method: "POST",
      body: {
        token,
        name: "Pedro",
        email: "pedro@taimoney.test",
        password: "SenhaForte123!",
      },
    });
    expect(reused.status).toBe(410);

    // Convite revogado rejeitado
    const inv2 = (await (
      await apiReq(env, "/api/admin/invitations", {
        method: "POST",
        cookie: adminCookie,
        body: { invitedName: "Carla", invitedEmail: "carla@taimoney.test" },
      })
    ).json()) as { item: { id: string }; inviteUrl: string };
    await apiReq(env, `/api/admin/invitations/${inv2.item.id}/revoke`, {
      method: "POST",
      cookie: adminCookie,
    });
    const token2 = new URL(inv2.inviteUrl).searchParams.get("token")!;
    const revokedRes = await apiReq(env, "/api/invitations/accept", {
      method: "POST",
      body: { token: token2, name: "Carla", email: "carla@taimoney.test", password: "SenhaForte123!" },
    });
    expect(revokedRes.status).toBe(410);

    // Convite expirado rejeitado
    const inv3 = (await (
      await apiReq(env, "/api/admin/invitations", {
        method: "POST",
        cookie: adminCookie,
        body: { invitedName: "Davi", invitedEmail: "davi@taimoney.test" },
      })
    ).json()) as { item: { id: string }; inviteUrl: string };
    const db = createDb(env.DB);
    await db
      .update(platformInvitations)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" })
      .where(eq(platformInvitations.id, inv3.item.id));
    const token3 = new URL(inv3.inviteUrl).searchParams.get("token")!;
    const expiredRes = await apiReq(env, "/api/invitations/accept", {
      method: "POST",
      body: { token: token3, name: "Davi", email: "davi@taimoney.test", password: "SenhaForte123!" },
    });
    expect(expiredRes.status).toBe(410);
  });

  it("permite admin desativar conta sem expor dados financeiros de clientes", async () => {
    const aliceCookie = await inviteAndRegisterUser(
      env,
      adminCookie,
      "Alice",
      "alice@taimoney.test",
    );
    await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie: aliceCookie,
      body: {
        description: "Salário Secreto",
        amountCents: 900000,
        receivedDate: "2027-03-05",
        referenceMonth: "2027-03",
      },
    });

    // Admin lista usuários, mas não vê dados financeiros de Alice no seu próprio dashboard
    const usersRes = (await (
      await apiReq(env, "/api/admin/users", { cookie: adminCookie })
    ).json()) as { items: Array<{ id: string; email: string }> };
    const aliceRow = usersRes.items.find((u) => u.email === "alice@taimoney.test")!;
    expect(aliceRow).toBeTruthy();

    const adminDash = (await (
      await apiReq(env, "/api/dashboard?month=2027-03", { cookie: adminCookie })
    ).json()) as { summary: { incomeCents: number } };
    expect(adminDash.summary.incomeCents).toBe(0);

    // Admin desativa Alice -> Alice perde acesso imediato
    const disableRes = await apiReq(env, `/api/admin/users/${aliceRow.id}/status`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { isDisabled: true },
    });
    expect(disableRes.status).toBe(200);

    const aliceBlocked = await apiReq(env, "/api/dashboard?month=2027-03", {
      cookie: aliceCookie,
    });
    expect(aliceBlocked.status).toBe(401);

    const aliceSignInBlocked = await apiReq(env, "/api/auth/sign-in/email", {
      method: "POST",
      body: { email: "alice@taimoney.test", password: "SenhaForte123!" },
    });
    expect(aliceSignInBlocked.status).toBe(403);
  });
});

describe("Modo Família, 3 Painéis, Isolamento, Aprovações e Chat (Recadinhos)", () => {
  let env: Env;
  let adminCookie: string;
  let cookieA: string;
  let cookieB: string;
  let cookieC: string;
  let cookieD: string;
  let cookieE: string;

  async function formFamily(
    ownerCookie: string,
    partnerCookie: string,
    partnerEmail: string,
    familyName: string,
    partnerSharingPref: "SHARE_ALL" | "FROM_ACTIVATION" = "FROM_ACTIVATION",
  ) {
    const invRes = await apiReq(env, "/api/family/invitations", {
      method: "POST",
      cookie: ownerCookie,
      body: { familyName, invitedEmail: partnerEmail },
    });
    expect(invRes.status).toBe(201);
    const { item } = (await invRes.json()) as { item: { id: string } };

    const acceptRes = await apiReq(env, `/api/family/invitations/${item.id}/accept-direct`, {
      method: "POST",
      cookie: partnerCookie,
      body: { historicalSharingPreference: partnerSharingPref },
    });
    expect(acceptRes.status).toBe(200);
  }

  beforeEach(async () => {
    clearRateLimitBuckets();
    env = createTestEnv();
    adminCookie = await bootstrapAdmin(env);

    cookieA = await inviteAndRegisterUser(env, adminCookie, "Alice", "a@taimoney.test");
    cookieB = await inviteAndRegisterUser(env, adminCookie, "Beto", "b@taimoney.test");
    cookieC = await inviteAndRegisterUser(env, adminCookie, "Clara", "c@taimoney.test");
    cookieD = await inviteAndRegisterUser(env, adminCookie, "Daniel", "d@taimoney.test");
    cookieE = await inviteAndRegisterUser(env, adminCookie, "Eva", "e@taimoney.test");
  });

  it("permite convite familiar para usuário novo, bloqueia autoaceitação, revogação, expiração e impede 2 famílias ou >2 membros", async () => {
    // Autoaceitação / autoconvite bloqueado
    const selfInv = await apiReq(env, "/api/family/invitations", {
      method: "POST",
      cookie: cookieA,
      body: { invitedEmail: "a@taimoney.test" },
    });
    expect(selfInv.status).toBe(400);

    // Convite familiar para novo usuário (que ainda não tinha conta)
    const invNew = await apiReq(env, "/api/family/invitations", {
      method: "POST",
      cookie: cookieA,
      body: { familyName: "Família A+Novo", invitedEmail: "novo@taimoney.test" },
    });
    expect(invNew.status).toBe(201);
    const invNewJson = (await invNew.json()) as { item: { id: string }; inviteUrl: string };
    const famToken = new URL(invNewJson.inviteUrl).searchParams.get("token")!;

    // Revoga convite e verifica bloqueio
    await apiReq(env, `/api/family/invitations/${invNewJson.item.id}/revoke`, {
      method: "POST",
      cookie: cookieA,
    });
    const acceptRevoked = await apiReq(env, "/api/family/invitations/accept", {
      method: "POST",
      body: {
        token: famToken,
        email: "novo@taimoney.test",
        name: "Novo",
        password: "SenhaForte123!",
      },
    });
    expect(acceptRevoked.status).toBe(410);

    // Reenvia convite e testa expiração
    const invExp = (await (
      await apiReq(env, "/api/family/invitations", {
        method: "POST",
        cookie: cookieA,
        body: { invitedEmail: "novo@taimoney.test" },
      })
    ).json()) as { item: { id: string }; inviteUrl: string };
    const db = createDb(env.DB);
    await db
      .update(familyInvitations)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" })
      .where(eq(familyInvitations.id, invExp.item.id));
    const tokenExp = new URL(invExp.inviteUrl).searchParams.get("token")!;
    const acceptExp = await apiReq(env, "/api/family/invitations/accept", {
      method: "POST",
      body: {
        token: tokenExp,
        email: "novo@taimoney.test",
        name: "Novo",
        password: "SenhaForte123!",
      },
    });
    expect(acceptExp.status).toBe(410);

    // Novo convite válido para usuário novo -> cria conta sem privilégio admin e ativa família
    const invValid = (await (
      await apiReq(env, "/api/family/invitations", {
        method: "POST",
        cookie: cookieA,
        body: { invitedEmail: "novo@taimoney.test" },
      })
    ).json()) as { inviteUrl: string };
    const tokenValid = new URL(invValid.inviteUrl).searchParams.get("token")!;
    const acceptValid = await apiReq(env, "/api/family/invitations/accept", {
      method: "POST",
      body: {
        token: tokenValid,
        email: "novo@taimoney.test",
        name: "Novo Parceiro",
        password: "SenhaForte123!",
        historicalSharingPreference: "FROM_ACTIVATION",
      },
    });
    expect(acceptValid.status).toBe(200);
    const novoCookie = extractCookies(acceptValid);

    // Usuário novo não ganha privilégio admin
    const adminAttempt = await apiReq(env, "/api/admin/users", { cookie: novoCookie });
    expect(adminAttempt.status).toBe(403);

    // Não permite convidar quem já está em família ativa (A já tem família)
    const invCtoA = await apiReq(env, "/api/family/invitations", {
      method: "POST",
      cookie: cookieC,
      body: { invitedEmail: "a@taimoney.test" },
    });
    expect(invCtoA.status).toBe(409);

    // Não permite A convidar um 3º membro
    const invThird = await apiReq(env, "/api/family/invitations", {
      method: "POST",
      cookie: cookieA,
      body: { invitedEmail: "e@taimoney.test" },
    });
    expect(invThird.status).toBe(409);
  });

  it("respeita consentimento de histórico anterior (FROM_ACTIVATION vs SHARE_ALL) e separa 3 painéis sem duplicidade", async () => {
    // Beto lança uma receita ANTES de entrar na família
    await apiReq(env, "/api/incomes", {
      method: "POST",
      cookie: cookieB,
      body: {
        description: "Receita Antiga Beto",
        amountCents: 300000,
        receivedDate: "2027-03-01",
        referenceMonth: "2027-03",
      },
    });

    await formFamily(cookieA, cookieB, "b@taimoney.test", "Família 1", "FROM_ACTIVATION");

    // Como Beto escolheu FROM_ACTIVATION, Alice NÃO vê a receita antiga de Beto
    const partnerDashHidden = (await (
      await apiReq(env, "/api/dashboard?month=2027-03&panel=partner", { cookie: cookieA })
    ).json()) as { summary: { incomeCents: number } };
    expect(partnerDashHidden.summary.incomeCents).toBe(0);

    // Beto altera sua preferência para SHARE_ALL -> Alice passa a ver
    await apiReq(env, "/api/family/sharing-preference", {
      method: "PATCH",
      cookie: cookieB,
      body: { historicalSharingPreference: "SHARE_ALL" },
    });
    const partnerDashVisible = (await (
      await apiReq(env, "/api/dashboard?month=2027-03&panel=partner", { cookie: cookieA })
    ).json()) as { summary: { incomeCents: number } };
    expect(partnerDashVisible.summary.incomeCents).toBe(300000);

    // Painel Conjunto soma automaticamente receitas de A e B (e bloqueia lançamento separado no shared)
    const blockedSharedWrite = await apiReq(env, "/api/incomes?panel=shared", {
      method: "POST",
      cookie: cookieA,
      body: {
        description: "Renda Conjunta Separada",
        amountCents: 400000,
        receivedDate: "2027-03-05",
        referenceMonth: "2027-03",
      },
    });
    expect(blockedSharedWrite.status).toBe(403);

    // Alice lança sua receita pessoal -> painel Conjunto passa a somar Alice (400000) + Beto (300000) = 700000
    await apiReq(env, "/api/incomes?panel=me", {
      method: "POST",
      cookie: cookieA,
      body: {
        description: "Salário Alice",
        amountCents: 400000,
        receivedDate: "2027-03-05",
        referenceMonth: "2027-03",
      },
    });

    const dashSharedA = (await (
      await apiReq(env, "/api/dashboard?month=2027-03&panel=shared", { cookie: cookieA })
    ).json()) as { summary: { incomeCents: number } };
    const dashSharedB = (await (
      await apiReq(env, "/api/dashboard?month=2027-03&panel=shared", { cookie: cookieB })
    ).json()) as { summary: { incomeCents: number } };
    const dashMeA = (await (
      await apiReq(env, "/api/dashboard?month=2027-03&panel=me", { cookie: cookieA })
    ).json()) as { summary: { incomeCents: number } };

    expect(dashSharedA.summary.incomeCents).toBe(700000);
    expect(dashSharedB.summary.incomeCents).toBe(700000);
    expect(dashMeA.summary.incomeCents).toBe(400000);
  });

  it("garante isolamento total entre Família 1 (A+B), Família 2 (C+D) e Individual (E) + fluxo completo de aprovações + chat", async () => {
    await formFamily(cookieA, cookieB, "b@taimoney.test", "Família 1", "SHARE_ALL");
    await formFamily(cookieC, cookieD, "d@taimoney.test", "Família 2", "SHARE_ALL");

    // E (individual) não pode acessar painéis familiares, solicitações nem chat
    expect((await apiReq(env, "/api/dashboard?month=2027-03&panel=shared", { cookie: cookieE })).status).toBe(403);
    expect((await apiReq(env, "/api/dashboard?month=2027-03&panel=partner", { cookie: cookieE })).status).toBe(403);
    expect((await apiReq(env, "/api/family/messages", { cookie: cookieE })).status).toBe(403);
    expect((await apiReq(env, "/api/family/approval-requests", { cookie: cookieE })).status).toBe(403);

    // Tentativa de escrita direta no painel do parceiro é bloqueada
    const directPartnerWrite = await apiReq(env, "/api/incomes?panel=partner", {
      method: "POST",
      cookie: cookieA,
      body: {
        description: "Direto bloqueado",
        amountCents: 10000,
        receivedDate: "2027-03-10",
        referenceMonth: "2027-03",
      },
    });
    expect(directPartnerWrite.status).toBe(403);

    // Beto (B) tem cartão e categoria
    const settingsB = (await (
      await apiReq(env, "/api/settings", { cookie: cookieB })
    ).json()) as {
      people: Array<{ id: string }>;
      categories: Array<{ id: string }>;
    };
    const cardB = (
      (await (
        await apiReq(env, "/api/cards", {
          method: "POST",
          cookie: cookieB,
          body: {
            name: "Cartão Beto",
            bankName: "Nubank",
            identifier: "Final 2222",
            closingDay: 25,
            dueDay: 5,
          },
        })
      ).json()) as { item: { id: string } }
    ).item;

    // 1. Alice solicita despesa Pix de R$ 150,00 no painel de Beto
    const reqCash = await apiReq(env, "/api/family/approval-requests", {
      method: "POST",
      cookie: cookieA,
      body: {
        operationType: "CREATE_CASH_EXPENSE",
        proposedData: {
          description: "Farmácia para Beto",
          categoryId: settingsB.categories[0].id,
          amountCents: 15000,
          purchaseDate: "2027-03-12",
          paymentMethod: "pix",
        },
      },
    });
    expect(reqCash.status).toBe(201);
    const reqCashId = ((await reqCash.json()) as { item: { id: string } }).item.id;

    // Autoaprovação por Alice deve ser bloqueada (403)
    expect(
      (await apiReq(env, `/api/family/approval-requests/${reqCashId}/approve`, {
        method: "POST",
        cookie: cookieA,
      })).status,
    ).toBe(403);

    // Clara (Família 2) não consegue aprovar solicitação da Família 1
    expect(
      (await apiReq(env, `/api/family/approval-requests/${reqCashId}/approve`, {
        method: "POST",
        cookie: cookieC,
      })).status,
    ).toBe(404);

    // Antes de aprovar, despesa não existe no painel de Beto
    const beforeApprove = (await (
      await apiReq(env, "/api/cash-expenses?month=2027-03", { cookie: cookieB })
    ).json()) as { items: unknown[] };
    expect(beforeApprove.items).toHaveLength(0);

    // Beto aprova
    const approve1 = await apiReq(
      env,
      `/api/family/approval-requests/${reqCashId}/approve`,
      { method: "POST", cookie: cookieB },
    );
    expect(approve1.status).toBe(200);

    // Proteção contra aprovação duplicada -> 409
    const approveDup = await apiReq(
      env,
      `/api/family/approval-requests/${reqCashId}/approve`,
      { method: "POST", cookie: cookieB },
    );
    expect(approveDup.status).toBe(409);

    // Despesa agora existe no painel de Beto e impactou o saldo
    const afterApprove = (await (
      await apiReq(env, "/api/cash-expenses?month=2027-03", { cookie: cookieB })
    ).json()) as { items: Array<{ id: string; amountCents: number }> };
    expect(afterApprove.items).toHaveLength(1);
    expect(afterApprove.items[0].amountCents).toBe(15000);
    const createdExpenseId = afterApprove.items[0].id;

    // 2. Alice solicita edição dessa despesa, mas Beto altera antes -> conflito 409 ao tentar aprovar
    const reqEdit = await apiReq(env, "/api/family/approval-requests", {
      method: "POST",
      cookie: cookieA,
      body: {
        operationType: "UPDATE_CASH_EXPENSE",
        financialRecordId: createdExpenseId,
        proposedData: {
          description: "Farmácia editada",
          categoryId: settingsB.categories[0].id,
          amountCents: 18000,
          purchaseDate: "2027-03-12",
          paymentMethod: "pix",
        },
      },
    });
    const reqEditId = ((await reqEdit.json()) as { item: { id: string } }).item.id;

    // Beto edita diretamente antes de decidir (garantindo novo updatedAt)
    await new Promise((r) => setTimeout(r, 15));
    await apiReq(env, `/api/cash-expenses/${createdExpenseId}`, {
      method: "PUT",
      cookie: cookieB,
      body: {
        description: "Farmácia alterada pelo dono",
        categoryId: settingsB.categories[0].id,
        amountCents: 16000,
        purchaseDate: "2027-03-12",
        paymentMethod: "pix",
      },
    });
    const conflictApprove = await apiReq(
      env,
      `/api/family/approval-requests/${reqEditId}/approve`,
      { method: "POST", cookie: cookieB },
    );
    expect(conflictApprove.status).toBe(409);

    // 3. Alice solicita compra parcelada 3x de R$ 600,00 no cartão de Beto -> Beto aprova
    const reqCredit = await apiReq(env, "/api/family/approval-requests", {
      method: "POST",
      cookie: cookieA,
      body: {
        operationType: "CREATE_CREDIT_PURCHASE",
        proposedData: {
          description: "Liquidificador",
          totalAmountCents: 60000,
          purchaseDate: "2027-03-20",
          cardId: cardB.id,
          categoryId: settingsB.categories[0].id,
          personId: settingsB.people[0].id,
          installmentCount: 3,
        },
      },
    });
    expect(reqCredit.status).toBe(201);
    const reqCreditId = ((await reqCredit.json()) as { item: { id: string } }).item.id;

    expect(
      (await apiReq(env, `/api/family/approval-requests/${reqCreditId}/approve`, {
        method: "POST",
        cookie: cookieB,
      })).status,
    ).toBe(200);

    const purchasesB = (await (
      await apiReq(env, "/api/credit-purchases", { cookie: cookieB })
    ).json()) as { items: Array<{ installments: Array<{ dueMonth: string; amountCents: number }> }> };
    expect(purchasesB.items).toHaveLength(1);
    expect(purchasesB.items[0].installments.map((i) => i.dueMonth)).toEqual([
      "2027-04",
      "2027-05",
      "2027-06",
    ]);

    // 4. Alice solicita receita e Beto rejeita -> nenhuma receita criada
    const reqReject = await apiReq(env, "/api/family/approval-requests", {
      method: "POST",
      cookie: cookieA,
      body: {
        operationType: "CREATE_INCOME",
        proposedData: {
          description: "Bônus incorreto",
          amountCents: 50000,
          receivedDate: "2027-03-20",
          referenceMonth: "2027-03",
        },
      },
    });
    const reqRejectId = ((await reqReject.json()) as { item: { id: string } }).item.id;
    await apiReq(env, `/api/family/approval-requests/${reqRejectId}/reject`, {
      method: "POST",
      cookie: cookieB,
      body: { rejectionReason: "Valor incorreto" },
    });
    const incomesB = (await (
      await apiReq(env, "/api/incomes?month=2027-03", { cookie: cookieB })
    ).json()) as { items: unknown[] };
    expect(incomesB.items).toHaveLength(0);

    // 5. Chat Recadinhos entre A e B, isolado de C/D
    const sendMsg = await apiReq(env, "/api/family/messages", {
      method: "POST",
      cookie: cookieA,
      body: { message: "Amor, enviei a compra do liquidificador!" },
    });
    expect(sendMsg.status).toBe(201);

    const chatB = (await (
      await apiReq(env, "/api/family/messages", { cookie: cookieB })
    ).json()) as { unreadCount: number; items: Array<{ message: string; isMine: boolean }> };
    expect(chatB.unreadCount).toBe(1);
    expect(chatB.items[0].message).toBe("Amor, enviei a compra do liquidificador!");
    expect(chatB.items[0].isMine).toBe(false);

    // Beto marca como lida
    await apiReq(env, "/api/family/messages/read", { method: "POST", cookie: cookieB });
    const chatBAfterRead = (await (
      await apiReq(env, "/api/family/messages", { cookie: cookieB })
    ).json()) as { unreadCount: number };
    expect(chatBAfterRead.unreadCount).toBe(0);

    // Família 2 (C) não vê mensagens da Família 1
    const chatC = (await (
      await apiReq(env, "/api/family/messages", { cookie: cookieC })
    ).json()) as { items: unknown[] };
    expect(chatC.items).toHaveLength(0);

    // 6. Sair da família revoga imediatamente acesso ao parceiro e ao chat
    await apiReq(env, "/api/family/leave", { method: "POST", cookie: cookieA });
    expect((await apiReq(env, "/api/dashboard?month=2027-03&panel=partner", { cookie: cookieA })).status).toBe(403);
    expect((await apiReq(env, "/api/family/messages", { cookie: cookieB })).status).toBe(403);
  });
});
