import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { adminUserStatusSchema, platformInviteCreateSchema } from "../../shared";
import type { Env } from "../auth";
import { platformInvitations, session as sessionTable, user as userTable } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { sendEmailIfConfigured } from "../services/email";
import { addHoursISO, generateSecureToken, hashToken } from "../services/tokens";

export const adminRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

adminRoutes.get("/invitations", async (c) => {
  const db = c.get("db");
  const now = new Date().toISOString();

  const rows = await db
    .select({
      id: platformInvitations.id,
      invitedName: platformInvitations.invitedName,
      invitedEmail: platformInvitations.invitedEmail,
      invitedByAdminId: platformInvitations.invitedByAdminId,
      expiresAt: platformInvitations.expiresAt,
      acceptedAt: platformInvitations.acceptedAt,
      revokedAt: platformInvitations.revokedAt,
      status: platformInvitations.status,
      createdAt: platformInvitations.createdAt,
    })
    .from(platformInvitations)
    .orderBy(desc(platformInvitations.createdAt))
    .all();

  const items = [];
  for (const row of rows) {
    let status = row.status;
    if (status === "PENDING" && row.expiresAt < now) {
      status = "EXPIRED";
      await db
        .update(platformInvitations)
        .set({ status: "EXPIRED", updatedAt: now })
        .where(and(eq(platformInvitations.id, row.id), eq(platformInvitations.status, "PENDING")));
    }
    items.push({ ...row, status });
  }

  return c.json({ items });
});

adminRoutes.post("/invitations", async (c) => {
  const db = c.get("db");
  const admin = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = platformInviteCreateSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de convite inválidos." },
      400,
    );
  }

  const normalizedEmail = parsed.data.invitedEmail.toLowerCase();
  const existingUser = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, normalizedEmail))
    .get();

  if (existingUser) {
    return c.json({ error: "Este e-mail já possui uma conta cadastrada no Taimoney." }, 409);
  }

  const now = new Date().toISOString();
  // Revoga eventuais convites pendentes anteriores para o mesmo e-mail
  await db
    .update(platformInvitations)
    .set({ status: "REVOKED", revokedAt: now, updatedAt: now })
    .where(
      and(
        eq(platformInvitations.invitedEmail, normalizedEmail),
        eq(platformInvitations.status, "PENDING"),
      ),
    );

  const rawToken = generateSecureToken();
  const tokenHash = await hashToken(rawToken);
  const expiresAt = addHoursISO(parsed.data.expiresInHours);
  const inviteId = crypto.randomUUID();

  await db.insert(platformInvitations).values({
    id: inviteId,
    invitedName: parsed.data.invitedName,
    invitedEmail: normalizedEmail,
    invitedByAdminId: admin.id,
    tokenHash,
    expiresAt,
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  });

  const origin = c.env.BETTER_AUTH_URL || new URL(c.req.url).origin;
  const inviteUrl = `${origin}/convite?token=${encodeURIComponent(rawToken)}`;

  const emailResult = await sendEmailIfConfigured(c.env, {
    to: normalizedEmail,
    subject: "Convite exclusivo para o Taimoney",
    html: `<p>Olá, ${parsed.data.invitedName}!</p><p>Você recebeu um convite exclusivo para criar sua conta no <strong>Taimoney</strong>.</p><p><a href="${inviteUrl}">Aceitar convite e criar minha conta</a></p><p>Este convite é pessoal, de uso único e válido por ${parsed.data.expiresInHours} horas.</p>`,
  });

  await recordAuditLog(db, {
    actorUserId: admin.id,
    action: "PLATFORM_INVITE_CREATED",
    targetType: "platform_invitation",
    targetId: inviteId,
    metadata: { invitedEmail: normalizedEmail, deliveryMode: emailResult.deliveryMode },
  });

  return c.json(
    {
      item: {
        id: inviteId,
        invitedName: parsed.data.invitedName,
        invitedEmail: normalizedEmail,
        expiresAt,
        status: "PENDING",
        createdAt: now,
      },
      deliveryMode: emailResult.deliveryMode,
      inviteUrl: emailResult.deliveryMode === "manual_link" ? inviteUrl : undefined,
    },
    201,
  );
});

adminRoutes.post("/invitations/:id/revoke", async (c) => {
  const db = c.get("db");
  const admin = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(platformInvitations)
    .where(eq(platformInvitations.id, id))
    .get();

  if (!existing) {
    return c.json({ error: "Convite não encontrado." }, 404);
  }
  if (existing.status !== "PENDING") {
    return c.json({ error: "Somente convites pendentes podem ser revogados." }, 400);
  }

  const now = new Date().toISOString();
  await db
    .update(platformInvitations)
    .set({ status: "REVOKED", revokedAt: now, updatedAt: now })
    .where(and(eq(platformInvitations.id, id), eq(platformInvitations.status, "PENDING")));

  await recordAuditLog(db, {
    actorUserId: admin.id,
    action: "PLATFORM_INVITE_REVOKED",
    targetType: "platform_invitation",
    targetId: id,
  });

  return c.json({ revoked: true });
});

adminRoutes.post("/invitations/:id/resend", async (c) => {
  const db = c.get("db");
  const admin = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(platformInvitations)
    .where(eq(platformInvitations.id, id))
    .get();

  if (!existing) {
    return c.json({ error: "Convite não encontrado." }, 404);
  }
  if (existing.status === "ACCEPTED") {
    return c.json({ error: "Este convite já foi aceito." }, 400);
  }

  const now = new Date().toISOString();
  const rawToken = generateSecureToken();
  const tokenHash = await hashToken(rawToken);
  const expiresAt = addHoursISO(72);

  await db
    .update(platformInvitations)
    .set({
      tokenHash,
      expiresAt,
      status: "PENDING",
      revokedAt: null,
      updatedAt: now,
    })
    .where(eq(platformInvitations.id, id));

  const origin = c.env.BETTER_AUTH_URL || new URL(c.req.url).origin;
  const inviteUrl = `${origin}/convite?token=${encodeURIComponent(rawToken)}`;

  const emailResult = await sendEmailIfConfigured(c.env, {
    to: existing.invitedEmail,
    subject: "Reenvio de convite para o Taimoney",
    html: `<p>Olá, ${existing.invitedName}!</p><p>Reenviamos seu convite exclusivo para criar sua conta no <strong>Taimoney</strong>.</p><p><a href="${inviteUrl}">Aceitar convite</a></p>`,
  });

  await recordAuditLog(db, {
    actorUserId: admin.id,
    action: "PLATFORM_INVITE_RESENT",
    targetType: "platform_invitation",
    targetId: id,
  });

  return c.json({
    resent: true,
    expiresAt,
    deliveryMode: emailResult.deliveryMode,
    inviteUrl: emailResult.deliveryMode === "manual_link" ? inviteUrl : undefined,
  });
});

adminRoutes.get("/users", async (c) => {
  const db = c.get("db");
  // Administrador consulta apenas identidade/status da conta; nunca dados financeiros ou mensagens.
  const users = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      platformRole: userTable.platformRole,
      isDisabled: userTable.isDisabled,
      createdAt: userTable.createdAt,
    })
    .from(userTable)
    .orderBy(desc(userTable.createdAt))
    .all();

  return c.json({ items: users });
});

adminRoutes.patch("/users/:id/status", async (c) => {
  const db = c.get("db");
  const admin = c.get("user");
  const targetUserId = c.req.param("id");

  if (targetUserId === admin.id) {
    return c.json({ error: "Você não pode desativar sua própria conta administrativa." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = adminUserStatusSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Dados inválidos." }, 400);
  }

  const target = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.id, targetUserId))
    .get();

  if (!target) {
    return c.json({ error: "Usuário não encontrado." }, 404);
  }

  await db
    .update(userTable)
    .set({ isDisabled: parsed.data.isDisabled, updatedAt: new Date() })
    .where(eq(userTable.id, targetUserId));

  if (parsed.data.isDisabled) {
    await db.delete(sessionTable).where(eq(sessionTable.userId, targetUserId));
  }

  await recordAuditLog(db, {
    actorUserId: admin.id,
    action: parsed.data.isDisabled ? "USER_DISABLED" : "USER_ENABLED",
    targetType: "user",
    targetId: targetUserId,
  });

  return c.json({ updated: true, isDisabled: parsed.data.isDisabled });
});
