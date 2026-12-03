import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  acceptFamilyInviteSchema,
  familyInviteCreateSchema,
  sharingPreferenceSchema,
} from "../../shared";
import { createAuth, type Env } from "../auth";
import {
  familyGroups,
  familyInvitations,
  familyMembers,
  financialApprovalRequests,
  user as userTable,
} from "../db/schema";
import { requireAuth, type AppVariables } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { ensureUserBootstrap } from "../services/bootstrap";
import { sendEmailIfConfigured } from "../services/email";
import { getActiveFamilyContext } from "../services/family-auth";
import { createNotification } from "../services/notifications";
import { addHoursISO, generateSecureToken, hashToken } from "../services/tokens";

export const familyRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function appendAuthCookies(from: Response, to: Headers) {
  const getSetCookie = (from.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const cookies = getSetCookie ? getSetCookie.call(from.headers) : [];
  if (cookies.length > 0) {
    for (const cookie of cookies) {
      to.append("Set-Cookie", cookie);
    }
  } else {
    const single = from.headers.get("set-cookie");
    if (single) to.set("Set-Cookie", single);
  }
}

// ==================== ROTAS PÚBLICAS DE CONVITE FAMILIAR ====================

familyRoutes.get("/invitations/validate", async (c) => {
  const db = c.get("db");
  const token = c.req.query("token")?.trim();

  if (!token || token.length < 16) {
    return c.json({ valid: false, error: "Token de convite familiar inválido." }, 400);
  }

  const tokenHash = await hashToken(token);
  const invite = await db
    .select()
    .from(familyInvitations)
    .where(eq(familyInvitations.tokenHash, tokenHash))
    .get();

  if (!invite) {
    return c.json({ valid: false, error: "Convite familiar não encontrado." }, 404);
  }

  const now = new Date().toISOString();
  if (invite.status === "PENDING" && invite.expiresAt < now) {
    await db
      .update(familyInvitations)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(eq(familyInvitations.id, invite.id));
    return c.json({ valid: false, status: "EXPIRED", error: "Este convite familiar expirou." }, 410);
  }

  if (invite.status !== "PENDING") {
    return c.json(
      {
        valid: false,
        status: invite.status,
        error:
          invite.status === "ACCEPTED"
            ? "Este convite familiar já foi aceito."
            : "Este convite familiar foi revogado ou encerrado.",
      },
      410,
    );
  }

  const [family, inviter, existingUser] = await Promise.all([
    db.select().from(familyGroups).where(eq(familyGroups.id, invite.familyId)).get(),
    db
      .select({ id: userTable.id, name: userTable.name, email: userTable.email })
      .from(userTable)
      .where(eq(userTable.id, invite.inviterUserId))
      .get(),
    db
      .select({ id: userTable.id, name: userTable.name })
      .from(userTable)
      .where(eq(userTable.email, invite.invitedEmail.toLowerCase()))
      .get(),
  ]);

  if (!family || family.status === "CLOSED") {
    return c.json({ valid: false, error: "Esta família já foi encerrada." }, 410);
  }

  return c.json({
    valid: true,
    familyId: family.id,
    familyName: family.name,
    invitedEmail: invite.invitedEmail,
    inviterName: inviter?.name || "Parceiro(a)",
    accountExists: Boolean(existingUser),
    expiresAt: invite.expiresAt,
  });
});

familyRoutes.post("/invitations/accept", async (c) => {
  const db = c.get("db");
  const body = await c.req.json().catch(() => null);
  const parsed = acceptFamilyInviteSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados inválidos para aceitar convite familiar." },
      400,
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const tokenHash = await hashToken(parsed.data.token);

  const invite = await db
    .select()
    .from(familyInvitations)
    .where(eq(familyInvitations.tokenHash, tokenHash))
    .get();

  if (!invite) {
    return c.json({ error: "Convite familiar inválido." }, 404);
  }

  const now = new Date().toISOString();
  if (invite.status === "PENDING" && invite.expiresAt < now) {
    await db
      .update(familyInvitations)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(eq(familyInvitations.id, invite.id));
    return c.json({ error: "Este convite familiar expirou." }, 410);
  }

  if (invite.status !== "PENDING") {
    return c.json({ error: "Este convite familiar não está mais pendente." }, 410);
  }

  if (invite.invitedEmail.toLowerCase() !== normalizedEmail) {
    return c.json(
      { error: "Este convite familiar foi emitido para outro endereço de e-mail." },
      403,
    );
  }

  const family = await db
    .select()
    .from(familyGroups)
    .where(eq(familyGroups.id, invite.familyId))
    .get();

  if (!family || family.status === "CLOSED") {
    return c.json({ error: "Esta família foi encerrada." }, 410);
  }

  const activeMembersInFamily = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.familyId, family.id), eq(familyMembers.status, "ACTIVE")))
    .all();

  if (activeMembersInFamily.length >= 2) {
    return c.json(
      { error: "Esta família já atingiu o limite de 2 membros ativos." },
      409,
    );
  }

  // Verifica se já existe conta com esse e-mail
  const existingUser = await db
    .select({ id: userTable.id, name: userTable.name, email: userTable.email, isDisabled: userTable.isDisabled })
    .from(userTable)
    .where(eq(userTable.email, normalizedEmail))
    .get();

  // Verifica se há sessão autenticada na requisição
  const authRead = createAuth(c.env, c.req.url);
  const currentSession = await authRead.api.getSession({ headers: c.req.raw.headers });

  if (currentSession?.user?.id === invite.inviterUserId) {
    return c.json({ error: "Você não pode aceitar o próprio convite familiar." }, 400);
  }

  let acceptorUserId: string;
  let authResponseWithCookies: Response | null = null;

  if (existingUser) {
    if (existingUser.isDisabled) {
      return c.json({ error: "Esta conta está desativada." }, 403);
    }
    if (existingUser.id === invite.inviterUserId) {
      return c.json({ error: "Não é permitido aceitar o próprio convite." }, 400);
    }

    // Precisa estar autenticado como esse usuário OU autenticar via senha no aceite
    if (currentSession?.user) {
      if (currentSession.user.id !== existingUser.id) {
        return c.json(
          { error: "A sessão atual pertence a outro usuário. Entre com a conta convidada." },
          403,
        );
      }
      acceptorUserId = existingUser.id;
    } else if (parsed.data.password) {
      const signInUrl = new URL("/api/auth/sign-in/email", c.req.url).toString();
      const signInRes = await authRead.handler(
        new Request(signInUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: new URL(c.req.url).origin,
          },
          body: JSON.stringify({
            email: normalizedEmail,
            password: parsed.data.password,
          }),
        }),
      );
      if (!signInRes.ok) {
        return c.json({ error: "Senha incorreta para a conta convidada." }, 401);
      }
      acceptorUserId = existingUser.id;
      authResponseWithCookies = signInRes;
    } else {
      return c.json(
        { error: "Faça login ou informe sua senha atual para aceitar o convite familiar." },
        401,
      );
    }
  } else {
    // Usuário novo autorizado pelo convite familiar (sem privilégio admin)
    if (!parsed.data.name || !parsed.data.password) {
      return c.json(
        { error: "Informe seu nome e senha para criar sua conta e entrar na família." },
        400,
      );
    }

    const authSignUp = createAuth(c.env, c.req.url, { allowInternalSignUp: true });
    const signUpUrl = new URL("/api/auth/sign-up/email", c.req.url).toString();
    const signUpRes = await authSignUp.handler(
      new Request(signUpUrl, {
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
      }),
    );

    if (!signUpRes.ok) {
      const errJson = (await signUpRes.json().catch(() => null)) as { message?: string } | null;
      return c.json(
        { error: errJson?.message || "Não foi possível criar sua conta pelo convite familiar." },
        signUpRes.status === 422 ? 422 : 400,
      );
    }

    const created = (await signUpRes.json()) as {
      user?: { id: string; name: string; email: string };
    };
    if (!created.user?.id) {
      return c.json({ error: "Falha ao criar usuário pelo convite." }, 500);
    }

    acceptorUserId = created.user.id;
    authResponseWithCookies = signUpRes;
    await ensureUserBootstrap(
      db,
      acceptorUserId,
      created.user.name,
      c.env.DEFAULT_TIMEZONE || "America/Bahia",
    );
  }

  // Impede que o usuário participe de duas famílias ativas
  const alreadyMember = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, acceptorUserId), eq(familyMembers.status, "ACTIVE")))
    .get();

  if (alreadyMember) {
    return c.json(
      { error: "Você já participa de uma família ativa. Saia dela antes de aceitar outro convite." },
      409,
    );
  }

  // Consome convite atomicamente
  const consumeRes = await db
    .update(familyInvitations)
    .set({
      status: "ACCEPTED",
      acceptedAt: now,
      acceptedUserId: acceptorUserId,
      updatedAt: now,
    })
    .where(and(eq(familyInvitations.id, invite.id), eq(familyInvitations.status, "PENDING")));

  const changes = (consumeRes as unknown as { meta?: { changes?: number } }).meta?.changes ?? 1;
  if (changes === 0) {
    return c.json({ error: "Este convite já foi utilizado." }, 409);
  }

  await db.insert(familyMembers).values({
    id: crypto.randomUUID(),
    familyId: family.id,
    userId: acceptorUserId,
    role: "MEMBER",
    status: "ACTIVE",
    historicalSharingPreference: parsed.data.historicalSharingPreference,
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(familyGroups)
    .set({
      status: "ACTIVE",
      activatedAt: now,
      updatedAt: now,
    })
    .where(eq(familyGroups.id, family.id));

  await createNotification(db, {
    userId: invite.inviterUserId,
    familyId: family.id,
    type: "FAMILY_INVITE",
    title: "Convite familiar aceito!",
    body: `${normalizedEmail} aceitou seu convite e o Modo Família foi ativado.`,
    referenceId: family.id,
  });

  await recordAuditLog(db, {
    actorUserId: acceptorUserId,
    familyId: family.id,
    action: "FAMILY_INVITE_ACCEPTED",
    targetType: "family_group",
    targetId: family.id,
    metadata: { historicalSharingPreference: parsed.data.historicalSharingPreference },
  });

  const headers = new Headers();
  headers.set("Content-Type", "application/json");
  if (authResponseWithCookies) {
    appendAuthCookies(authResponseWithCookies, headers);
  }

  return new Response(
    JSON.stringify({
      accepted: true,
      familyId: family.id,
      status: "ACTIVE",
    }),
    { status: 200, headers },
  );
});

// ==================== ROTAS AUTENTICADAS DA FAMÍLIA ====================

familyRoutes.use("*", requireAuth);

familyRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const now = new Date().toISOString();

  const activeCtx = await getActiveFamilyContext(db, currentUser.id);

  // Busca convite pendente recebido para o e-mail do usuário autenticado
  const receivedInvitesRaw = await db
    .select()
    .from(familyInvitations)
    .where(
      and(
        eq(familyInvitations.invitedEmail, currentUser.email.toLowerCase()),
        eq(familyInvitations.status, "PENDING"),
      ),
    )
    .orderBy(desc(familyInvitations.createdAt))
    .all();

  const receivedInvites = [];
  for (const inv of receivedInvitesRaw) {
    if (inv.expiresAt < now) {
      await db
        .update(familyInvitations)
        .set({ status: "EXPIRED", updatedAt: now })
        .where(eq(familyInvitations.id, inv.id));
      continue;
    }
    const [fam, inviter] = await Promise.all([
      db.select().from(familyGroups).where(eq(familyGroups.id, inv.familyId)).get(),
      db
        .select({ name: userTable.name, email: userTable.email })
        .from(userTable)
        .where(eq(userTable.id, inv.inviterUserId))
        .get(),
    ]);
    if (fam && fam.status !== "CLOSED") {
      receivedInvites.push({
        id: inv.id,
        familyId: inv.familyId,
        familyName: fam.name,
        inviterName: inviter?.name || "Parceiro(a)",
        inviterEmail: inviter?.email || "",
        expiresAt: inv.expiresAt,
        createdAt: inv.createdAt,
      });
    }
  }

  if (activeCtx) {
    return c.json({
      state: "ACTIVE",
      family: activeCtx.family,
      myMember: activeCtx.myMember,
      partner: {
        memberId: activeCtx.partnerMember.id,
        userId: activeCtx.partnerUser.id,
        name: activeCtx.partnerUser.name,
        email: activeCtx.partnerUser.email,
        historicalSharingPreference: activeCtx.partnerMember.historicalSharingPreference,
        joinedAt: activeCtx.partnerMember.joinedAt,
      },
      sentInvitations: [],
      receivedInvites,
    });
  }

  // Verifica se o usuário tem uma família PENDING aguardando aceite do parceiro
  const myPendingMember = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, currentUser.id), eq(familyMembers.status, "ACTIVE")))
    .get();

  let pendingFamily = null;
  let sentInvitations: Array<{
    id: string;
    invitedEmail: string;
    status: string;
    expiresAt: string;
    createdAt: string;
  }> = [];

  if (myPendingMember) {
    const fam = await db
      .select()
      .from(familyGroups)
      .where(eq(familyGroups.id, myPendingMember.familyId))
      .get();

    if (fam && fam.status === "PENDING") {
      pendingFamily = fam;
      const sentRaw = await db
        .select()
        .from(familyInvitations)
        .where(eq(familyInvitations.familyId, fam.id))
        .orderBy(desc(familyInvitations.createdAt))
        .all();

      for (const s of sentRaw) {
        let status = s.status;
        if (status === "PENDING" && s.expiresAt < now) {
          status = "EXPIRED";
          await db
            .update(familyInvitations)
            .set({ status: "EXPIRED", updatedAt: now })
            .where(eq(familyInvitations.id, s.id));
        }
        sentInvitations.push({
          id: s.id,
          invitedEmail: s.invitedEmail,
          status,
          expiresAt: s.expiresAt,
          createdAt: s.createdAt,
        });
      }
    }
  }

  return c.json({
    state: pendingFamily ? "PENDING" : "NONE",
    family: pendingFamily,
    myMember: myPendingMember || null,
    partner: null,
    sentInvitations,
    receivedInvites,
  });
});

familyRoutes.post("/invitations", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = familyInviteCreateSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Dados de convite familiar inválidos." },
      400,
    );
  }

  const invitedEmail = parsed.data.invitedEmail.toLowerCase();
  if (invitedEmail === currentUser.email.toLowerCase()) {
    return c.json({ error: "Você não pode convidar a si mesmo para uma família." }, 400);
  }

  const activeCtx = await getActiveFamilyContext(db, currentUser.id);
  if (activeCtx) {
    return c.json(
      { error: "Você já possui uma família ativa com 2 membros." },
      409,
    );
  }

  // Verifica se o destinatário já existe e já está em alguma família ativa
  const targetUser = await db
    .select({ id: userTable.id, name: userTable.name, isDisabled: userTable.isDisabled })
    .from(userTable)
    .where(eq(userTable.email, invitedEmail))
    .get();

  if (targetUser?.isDisabled) {
    return c.json({ error: "A conta informada está desativada." }, 400);
  }

  if (targetUser) {
    const targetActiveMember = await db
      .select()
      .from(familyMembers)
      .where(and(eq(familyMembers.userId, targetUser.id), eq(familyMembers.status, "ACTIVE")))
      .get();
    if (targetActiveMember) {
      return c.json(
        { error: "Este usuário já está vinculado a uma família." },
        409,
      );
    }
  }

  const now = new Date().toISOString();

  // Reaproveita família PENDING existente do usuário ou cria uma nova
  let myMembership = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, currentUser.id), eq(familyMembers.status, "ACTIVE")))
    .get();

  let familyId = myMembership?.familyId;

  if (!familyId) {
    familyId = crypto.randomUUID();
    const famName = parsed.data.familyName || `Família de ${currentUser.name}`;
    await db.insert(familyGroups).values({
      id: familyId,
      name: famName,
      createdBy: currentUser.id,
      status: "PENDING",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(familyMembers).values({
      id: crypto.randomUUID(),
      familyId,
      userId: currentUser.id,
      role: "OWNER",
      status: "ACTIVE",
      historicalSharingPreference: "FROM_ACTIVATION",
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    // Garante que a família pendente não atingiu 2 membros
    const members = await db
      .select()
      .from(familyMembers)
      .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.status, "ACTIVE")))
      .all();
    if (members.length >= 2) {
      return c.json({ error: "Esta família já possui 2 membros ativos." }, 409);
    }

    // Revoga convites pendentes anteriores desta família
    await db
      .update(familyInvitations)
      .set({ status: "REVOKED", revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(familyInvitations.familyId, familyId),
          eq(familyInvitations.status, "PENDING"),
        ),
      );
  }

  const rawToken = generateSecureToken();
  const tokenHash = await hashToken(rawToken);
  const expiresAt = addHoursISO(parsed.data.expiresInHours);
  const inviteId = crypto.randomUUID();

  await db.insert(familyInvitations).values({
    id: inviteId,
    familyId,
    inviterUserId: currentUser.id,
    invitedEmail,
    tokenHash,
    expiresAt,
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  });

  const origin = c.env.BETTER_AUTH_URL || new URL(c.req.url).origin;
  const inviteUrl = `${origin}/convite-familia?token=${encodeURIComponent(rawToken)}`;

  const emailResult = await sendEmailIfConfigured(c.env, {
    to: invitedEmail,
    subject: `${currentUser.name} convidou você para o Modo Família no Taimoney`,
    html: `<p>Olá!</p><p><strong>${currentUser.name}</strong> convidou você para compartilhar o Modo Família no <strong>Taimoney</strong>.</p><p><a href="${inviteUrl}">Aceitar convite familiar</a></p><p>Este convite expira em ${parsed.data.expiresInHours} horas.</p>`,
  });

  if (targetUser) {
    await createNotification(db, {
      userId: targetUser.id,
      familyId,
      type: "FAMILY_INVITE",
      title: "Convite para Modo Família",
      body: `${currentUser.name} convidou você para formar uma família no Taimoney.`,
      referenceId: inviteId,
    });
  }

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId,
    action: "FAMILY_INVITE_CREATED",
    targetType: "family_invitation",
    targetId: inviteId,
    metadata: { invitedEmail },
  });

  return c.json(
    {
      item: {
        id: inviteId,
        familyId,
        invitedEmail,
        status: "PENDING",
        expiresAt,
      },
      deliveryMode: emailResult.deliveryMode,
      inviteUrl: emailResult.deliveryMode === "manual_link" ? inviteUrl : undefined,
    },
    201,
  );
});

familyRoutes.post("/invitations/:id/revoke", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const invite = await db
    .select()
    .from(familyInvitations)
    .where(and(eq(familyInvitations.id, id), eq(familyInvitations.inviterUserId, currentUser.id)))
    .get();

  if (!invite) {
    return c.json({ error: "Convite familiar não encontrado." }, 404);
  }
  if (invite.status !== "PENDING") {
    return c.json({ error: "Somente convites pendentes podem ser revogados." }, 400);
  }

  const now = new Date().toISOString();
  await db
    .update(familyInvitations)
    .set({ status: "REVOKED", revokedAt: now, updatedAt: now })
    .where(and(eq(familyInvitations.id, id), eq(familyInvitations.status, "PENDING")));

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: invite.familyId,
    action: "FAMILY_INVITE_REVOKED",
    targetType: "family_invitation",
    targetId: id,
  });

  return c.json({ revoked: true });
});

// Aceite autenticado diretamente pelo ID do convite (ex: usuário já logado clicando em "Aceitar convite" na tela Família)
familyRoutes.post("/invitations/:id/accept-direct", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const body = await c.req.json().catch(() => ({}));
  const prefParsed = sharingPreferenceSchema.safeParse(body);
  const historicalSharingPreference = prefParsed.success
    ? prefParsed.data.historicalSharingPreference
    : "FROM_ACTIVATION";

  const invite = await db
    .select()
    .from(familyInvitations)
    .where(eq(familyInvitations.id, id))
    .get();

  if (!invite) {
    return c.json({ error: "Convite não encontrado." }, 404);
  }
  if (invite.invitedEmail.toLowerCase() !== currentUser.email.toLowerCase()) {
    return c.json({ error: "Este convite não pertence à sua conta." }, 403);
  }
  if (invite.inviterUserId === currentUser.id) {
    return c.json({ error: "Não é possível aceitar o próprio convite." }, 400);
  }

  const now = new Date().toISOString();
  if (invite.status === "PENDING" && invite.expiresAt < now) {
    await db
      .update(familyInvitations)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(eq(familyInvitations.id, invite.id));
    return c.json({ error: "Este convite expirou." }, 410);
  }
  if (invite.status !== "PENDING") {
    return c.json({ error: "Este convite não está mais pendente." }, 410);
  }

  const alreadyMember = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, currentUser.id), eq(familyMembers.status, "ACTIVE")))
    .get();
  if (alreadyMember) {
    return c.json({ error: "Você já participa de uma família ativa." }, 409);
  }

  const activeMembers = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.familyId, invite.familyId), eq(familyMembers.status, "ACTIVE")))
    .all();
  if (activeMembers.length >= 2) {
    return c.json({ error: "Esta família já possui 2 membros ativos." }, 409);
  }

  const consumeRes = await db
    .update(familyInvitations)
    .set({
      status: "ACCEPTED",
      acceptedAt: now,
      acceptedUserId: currentUser.id,
      updatedAt: now,
    })
    .where(and(eq(familyInvitations.id, invite.id), eq(familyInvitations.status, "PENDING")));

  const changes = (consumeRes as unknown as { meta?: { changes?: number } }).meta?.changes ?? 1;
  if (changes === 0) {
    return c.json({ error: "Convite já utilizado." }, 409);
  }

  await db.insert(familyMembers).values({
    id: crypto.randomUUID(),
    familyId: invite.familyId,
    userId: currentUser.id,
    role: "MEMBER",
    status: "ACTIVE",
    historicalSharingPreference,
    joinedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(familyGroups)
    .set({ status: "ACTIVE", activatedAt: now, updatedAt: now })
    .where(eq(familyGroups.id, invite.familyId));

  await createNotification(db, {
    userId: invite.inviterUserId,
    familyId: invite.familyId,
    type: "FAMILY_INVITE",
    title: "Convite familiar aceito!",
    body: `${currentUser.name} aceitou seu convite e o Modo Família foi ativado.`,
    referenceId: invite.familyId,
  });

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: invite.familyId,
    action: "FAMILY_INVITE_ACCEPTED",
    targetType: "family_group",
    targetId: invite.familyId,
    metadata: { historicalSharingPreference },
  });

  return c.json({ accepted: true, familyId: invite.familyId });
});

familyRoutes.patch("/sharing-preference", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const body = await c.req.json().catch(() => null);
  const parsed = sharingPreferenceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Preferência de histórico inválida." }, 400);
  }

  const member = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, currentUser.id), eq(familyMembers.status, "ACTIVE")))
    .get();

  if (!member) {
    return c.json({ error: "Você não pertence a uma família ativa ou pendente." }, 404);
  }

  const now = new Date().toISOString();
  await db
    .update(familyMembers)
    .set({
      historicalSharingPreference: parsed.data.historicalSharingPreference,
      updatedAt: now,
    })
    .where(eq(familyMembers.id, member.id));

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: member.familyId,
    action: "FAMILY_SHARING_PREFERENCE_UPDATED",
    targetType: "family_member",
    targetId: member.id,
    metadata: { historicalSharingPreference: parsed.data.historicalSharingPreference },
  });

  return c.json({
    updated: true,
    historicalSharingPreference: parsed.data.historicalSharingPreference,
  });
});

familyRoutes.post("/leave", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const myMember = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, currentUser.id), eq(familyMembers.status, "ACTIVE")))
    .get();

  if (!myMember) {
    return c.json({ error: "Você não participa de nenhuma família no momento." }, 404);
  }

  const now = new Date().toISOString();
  const familyId = myMember.familyId;

  // Encerra a família (na v1 de 2 membros, saída de um membro encerra o vínculo conjunto)
  await db
    .update(familyMembers)
    .set({ status: "LEFT", leftAt: now, updatedAt: now })
    .where(and(eq(familyMembers.familyId, familyId), eq(familyMembers.status, "ACTIVE")));

  await db
    .update(familyGroups)
    .set({ status: "CLOSED", closedAt: now, updatedAt: now })
    .where(eq(familyGroups.id, familyId));

  // Revoga convites pendentes
  await db
    .update(familyInvitations)
    .set({ status: "REVOKED", revokedAt: now, updatedAt: now })
    .where(and(eq(familyInvitations.familyId, familyId), eq(familyInvitations.status, "PENDING")));

  // Cancela solicitações de aprovação pendentes
  await db
    .update(financialApprovalRequests)
    .set({ status: "CANCELLED", resolvedAt: now, resolvedByUserId: currentUser.id })
    .where(
      and(
        eq(financialApprovalRequests.familyId, familyId),
        eq(financialApprovalRequests.status, "PENDING"),
      ),
    );

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId,
    action: "FAMILY_CLOSED",
    targetType: "family_group",
    targetId: familyId,
  });

  return c.json({ left: true, familyId, status: "CLOSED" });
});
