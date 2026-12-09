import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createAuth, type Env } from "./auth";
import { user as userTable } from "./db/schema";
import {
  dbMiddleware,
  requireAuth,
  requirePlatformAdmin,
  type AppVariables,
} from "./middleware/auth";
import { rateLimit } from "./middleware/rate-limit";
import { securityHeaders } from "./middleware/security";
import { accountRoutes } from "./routes/account";
import { adminRoutes } from "./routes/admin";
import { approvalsRoutes } from "./routes/approvals";
import { billingsRoutes, publicBillingsRoutes } from "./routes/billings";
import { cardsRoutes } from "./routes/cards";
import { cashExpensesRoutes } from "./routes/cash-expenses";
import { creditPurchasesRoutes } from "./routes/credit-purchases";
import { dashboardRoutes } from "./routes/dashboard";
import { familyRoutes } from "./routes/family";
import { familyChatRoutes } from "./routes/family-chat";
import { incomesRoutes } from "./routes/incomes";
import { invitationsRoutes } from "./routes/invitations";
import { invoicesRoutes } from "./routes/invoices";
import { notificationsRoutes } from "./routes/notifications";
import { pixLoansRoutes } from "./routes/pix-loans";
import { reportsRoutes } from "./routes/reports";
import { settingsRoutes } from "./routes/settings";

export const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use("*", securityHeaders);
app.use("/api/*", dbMiddleware);

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    service: "taimoney-api",
    timestamp: new Date().toISOString(),
  });
});

// Rate limit nas rotas sensíveis (auth, convites, admin e conta)
app.use(
  "/api/auth/*",
  rateLimit({ windowMs: 60_000, maxRequests: 60, keyPrefix: "auth" }),
);
app.use(
  "/api/invitations/*",
  rateLimit({ windowMs: 60_000, maxRequests: 30, keyPrefix: "invitations" }),
);
app.use(
  "/api/family/invitations/*",
  rateLimit({ windowMs: 60_000, maxRequests: 30, keyPrefix: "family-invitations" }),
);
app.use(
  "/api/admin/*",
  rateLimit({ windowMs: 60_000, maxRequests: 60, keyPrefix: "admin" }),
);
app.use(
  "/api/account/*",
  rateLimit({ windowMs: 60_000, maxRequests: 20, keyPrefix: "account" }),
);
app.use(
  "/api/public/billings/*",
  rateLimit({ windowMs: 60_000, maxRequests: 60, keyPrefix: "public-billings" }),
);

// Bloqueio explícito do cadastro público no Better Auth
app.all("/api/auth/sign-up/*", (c) => {
  return c.json(
    {
      error:
        "Cadastro público desabilitado. O acesso ao Taimoney é exclusivo por convite.",
    },
    403,
  );
});

// Impede login de contas desativadas pelo administrador
app.post("/api/auth/sign-in/*", async (c, next) => {
  const cloned = c.req.raw.clone();
  const payload = (await cloned.json().catch(() => null)) as { email?: string } | null;
  if (payload?.email) {
    const db = c.get("db");
    const dbUser = await db
      .select({ isDisabled: userTable.isDisabled })
      .from(userTable)
      .where(eq(userTable.email, payload.email.trim().toLowerCase()))
      .get();
    if (dbUser?.isDisabled) {
      return c.json(
        { error: "Sua conta foi desativada por um administrador." },
        403,
      );
    }
  }
  await next();
});

// Better Auth handler
app.all("/api/auth/*", (c) => {
  const auth = createAuth(c.env, c.req.url);
  return auth.handler(c.req.raw);
});

// Convites públicos (validação e aceite com token)
app.route("/api/invitations", invitationsRoutes);

// Cobranças públicas (visualização via link compartilhável)
app.route("/api/public/billings", publicBillingsRoutes);

// Rotas familiares (possui rotas públicas /invitations/validate e /invitations/accept + rotas autenticadas internas)
app.route("/api/family", familyRoutes);

// Rotas privadas protegidas
const api = new Hono<{ Bindings: Env; Variables: AppVariables }>();
api.use("*", requireAuth);

api.route("/dashboard", dashboardRoutes);
api.route("/incomes", incomesRoutes);
api.route("/cash-expenses", cashExpensesRoutes);
api.route("/cards", cardsRoutes);
api.route("/credit-purchases", creditPurchasesRoutes);
api.route("/invoices", invoicesRoutes);
api.route("/pix-loans", pixLoansRoutes);
api.route("/billings", billingsRoutes);
api.route("/reports", reportsRoutes);
api.route("/settings", settingsRoutes);
api.route("/account", accountRoutes);
api.route("/notifications", notificationsRoutes);

// Rotas convenientes e módulos do Modo Família
api.route("/family/approval-requests", approvalsRoutes);
api.route("/family/messages", familyChatRoutes);
api.route("/family/notifications", notificationsRoutes);

// Painéis financeiros explícitos (/api/family/panels/me|shared|partner)
api.get("/family/panels/:panel", (c) => {
  const panel = c.req.param("panel");
  const url = new URL(c.req.url);
  url.pathname = "/api/dashboard";
  url.searchParams.set("panel", panel);
  return app.fetch(new Request(url.toString(), { headers: c.req.raw.headers }), c.env);
});

// Painel administrativo da plataforma (somente ADMIN; sem acesso a dados financeiros/chat)
const adminApi = new Hono<{ Bindings: Env; Variables: AppVariables }>();
adminApi.use("*", requireAuth, requirePlatformAdmin);
adminApi.route("/", adminRoutes);
app.route("/api/admin", adminApi);

app.route("/api", api);

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "Endpoint não encontrado." }, 404);
  }
  return c.text("Not Found", 404);
});

app.onError((err, c) => {
  console.error("[Taimoney API Error]", err instanceof Error ? err.message : "Erro interno");
  return c.json(
    {
      error: "Ocorreu um erro interno ao processar sua solicitação.",
    },
    500,
  );
});

export default app;
