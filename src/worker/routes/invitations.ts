import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { acceptPlatformInviteSchema } from "../../shared";
import { createAuth, type Env } from "../auth";
import { platformInvitations, user as userTable } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { ensureUserBootstrap } from "../services/bootstrap";
import { hashToken } from "../services/tokens";

export const invitationsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

invitationsRoutes.get("/validate", async (c) => {
  const db = c.get("db");
  const token = c.req.query("token")?.trim();

  if (!token || token.length < 16) {
    return c.json({ valid: false, error: "Token de convite inválido." }, 400);
  }

  const tokenHash = await hashToken(token);
  const invite = await db
    .select()
    .from(platformInvitations)
    .where(eq(platformInvitations.tokenHash, tokenHash))
    .get();

  if (!invite) {
    return c.json({ valid: false, error: "Convite não encontrado." }, 404);
  }

  const now = new Date().toISOString();
  if (invite.status === "PENDING" && invite.expiresAt < now) {
    await db
      .update(platformInvitations)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(eq(platformInvitations.id, invite.id));
    return c.json({ valid: false, status: "EXPIRED", error: "Este convite expirou." }, 410);
  }

  if (invite.status !== "PENDING") {
    return c.json(
      {
        valid: false,
        status: invite.status,
        error:
          invite.status === "ACCEPTED"
            ? "Este convite já foi utilizado."
            : invite.status === "REVOKED"
              ? "Este convite foi revogado pelo administrador."
              : "Este convite não está mais válido.",
      },
      410,
    );
  }

  return c.json({
    valid: true,
    invitedName: invite.invitedName,
    invitedEmail: invite.invitedEmail,
    expiresAt: invite.expiresAt,
  });
});

invitationsRoutes.post("/accept", async (c) => {
  const db = c.get("db");
  const body = await c.req.json().catch(() => null);
  const parsed = acceptPlatformInviteSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para aceitar convite." },
      400,
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const tokenHash = await hashToken(parsed.data.token);

  const invite = await db
    .select()
    .from(platformInvitations)
    .where(eq(platformInvitations.tokenHash, tokenHash))
    .get();

  if (!invite) {
    return c.json({ error: "Convite inválido ou inexistente." }, 404);
  }

  const now = new Date().toISOString();
  if (invite.status === "PENDING" && invite.expiresAt < now) {
    await db
      .update(platformInvitations)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(eq(platformInvitations.id, invite.id));
    return c.json({ error: "Este convite expirou." }, 410);
  }

  if (invite.status !== "PENDING") {
    return c.json({ error: "Este convite já foi utilizado ou revogado." }, 410);
  }

  if (invite.invitedEmail.toLowerCase() !== normalizedEmail) {
    return c.json(
      { error: "Este convite foi emitido para outro endereço de e-mail." },
      403,
    );
  }

  const existingUser = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, normalizedEmail))
    .get();

  if (existingUser) {
    return c.json({ error: "Já existe uma conta cadastrada com este e-mail." }, 409);
  }

  // Consome o convite atomicamente antes de criar a conta para evitar condição de corrida
  const consumeResult = await db
    .update(platformInvitations)
    .set({ status: "ACCEPTED", acceptedAt: now, updatedAt: now })
    .where(and(eq(platformInvitations.id, invite.id), eq(platformInvitations.status, "PENDING")));

  const changes =
    (consumeResult as unknown as { meta?: { changes?: number } }).meta?.changes ?? 1;
  if (changes === 0) {
    return c.json({ error: "Este convite já foi utilizado." }, 409);
  }

  // Cria conta internamente via Better Auth com sign-up habilitado apenas nesta chamada controlada
  const auth = createAuth(c.env, c.req.url, { allowInternalSignUp: true });
  const signUpUrl = new URL("/api/auth/sign-up/email", c.req.url).toString();
  const internalReq = new Request(signUpUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: new URL(c.req.url).origin,
    },
    body: JSON.stringify({
      name: parsed.data.name,
      email: normalizedEmail,
      password: parsed.data.password,
    }),
  });

  const authRes = await auth.handler(internalReq);
  if (!authRes.ok) {
    // Reverte consumo caso o Better Auth rejeite a criação
    await db
      .update(platformInvitations)
      .set({ status: "PENDING", acceptedAt: null, updatedAt: new Date().toISOString() })
      .where(eq(platformInvitations.id, invite.id));

    const errJson = (await authRes.json().catch(() => null)) as { message?: string } | null;
    return c.json(
      { error: errJson?.message || "Não foi possível criar a conta." },
      authRes.status === 422 ? 422 : 400,
    );
  }

  const createdPayload = (await authRes.json()) as {
    user?: { id: string; name: string; email: string };
  };

  if (createdPayload.user?.id) {
    await db
      .update(platformInvitations)
      .set({ acceptedUserId: createdPayload.user.id, updatedAt: new Date().toISOString() })
      .where(eq(platformInvitations.id, invite.id));

    await ensureUserBootstrap(
      db,
      createdPayload.user.id,
      createdPayload.user.name,
      c.env.DEFAULT_TIMEZONE || "America/Bahia",
    );

    await recordAuditLog(db, {
      actorUserId: createdPayload.user.id,
      action: "PLATFORM_INVITE_ACCEPTED",
      targetType: "platform_invitation",
      targetId: invite.id,
      metadata: { email: normalizedEmail },
    });
  }

  // Propaga os cookies de sessão gerados pelo Better Auth
  const headers = new Headers();
  headers.set("Content-Type", "application/json");
  const getSetCookie = (authRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = getSetCookie ? getSetCookie.call(authRes.headers) : [];
  if (cookies.length > 0) {
    for (const cookie of cookies) {
      headers.append("Set-Cookie", cookie);
    }
  } else {
    const single = authRes.headers.get("set-cookie");
    if (single) headers.set("Set-Cookie", single);
  }

  return new Response(
    JSON.stringify({
      accepted: true,
      user: createdPayload.user,
    }),
    { status: 201, headers },
  );
});
