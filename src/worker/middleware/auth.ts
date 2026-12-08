import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { createAuth, type Env } from "../auth";
import { createDb, type AppDb } from "../db";
import { user as userTable } from "../db/schema";
import { ensureUserBootstrap } from "../services/bootstrap";

export interface AppVariables {
  db: AppDb;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
    platformRole: "USER" | "ADMIN";
    isDisabled: boolean;
  };
  profileId: string;
  timezone: string;
}

export const dbMiddleware = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const db = createDb(c.env.DB);
    c.set("db", db);
    await next();
  },
);

export const requireAuth = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const auth = createAuth(c.env, c.req.url);
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!session || !session.user) {
      return c.json(
        { error: "Sessão expirada ou não autenticada. Faça login para continuar." },
        401,
      );
    }

    const db = c.get("db") || createDb(c.env.DB);
    const dbUser = await db
      .select({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        image: userTable.image,
        platformRole: userTable.platformRole,
        isDisabled: userTable.isDisabled,
      })
      .from(userTable)
      .where(eq(userTable.id, session.user.id))
      .get();

    if (!dbUser) {
      return c.json({ error: "Conta não encontrada." }, 401);
    }

    if (dbUser.isDisabled) {
      return c.json(
        { error: "Sua conta está desativada. Entre em contato com a administração." },
        403,
      );
    }

    const adminEmails = new Set(
      (c.env.ADMIN_EMAILS || "")
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
    const effectiveRole: "USER" | "ADMIN" =
      dbUser.platformRole === "ADMIN" || adminEmails.has(dbUser.email.toLowerCase())
        ? "ADMIN"
        : "USER";

    const bootstrap = await ensureUserBootstrap(
      db,
      session.user.id,
      session.user.name,
      c.env.DEFAULT_TIMEZONE || "America/Bahia",
    );

    c.set("db", db);
    c.set("user", {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      image: dbUser.image ?? null,
      platformRole: effectiveRole,
      isDisabled: dbUser.isDisabled,
    });
    c.set("profileId", bootstrap.profileId);
    c.set("timezone", bootstrap.timezone);

    await next();
  },
);

export const requirePlatformAdmin = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const currentUser = c.get("user");
    if (!currentUser || currentUser.platformRole !== "ADMIN") {
      return c.json(
        { error: "Acesso restrito a administradores da plataforma." },
        403,
      );
    }
    await next();
  },
);
