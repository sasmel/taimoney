import { and, asc, eq, gt, ne } from "drizzle-orm";
import { Hono } from "hono";
import { familyMessageSchema } from "../../shared";
import type { Env } from "../auth";
import { familyMessageReads, familyMessages } from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { getActiveFamilyContext } from "../services/family-auth";
import { createNotification } from "../services/notifications";

export const familyChatRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

familyChatRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json(
      { error: "Recadinhos está disponível apenas quando o Modo Família está ativo." },
      403,
    );
  }

  const [messages, readCursor] = await Promise.all([
    db
      .select()
      .from(familyMessages)
      .where(eq(familyMessages.familyId, familyCtx.family.id))
      .orderBy(asc(familyMessages.createdAt))
      .limit(200)
      .all(),
    db
      .select()
      .from(familyMessageReads)
      .where(
        and(
          eq(familyMessageReads.familyId, familyCtx.family.id),
          eq(familyMessageReads.userId, currentUser.id),
        ),
      )
      .get(),
  ]);

  const lastReadAt = readCursor?.lastReadAt || "";
  const unreadCount = messages.filter(
    (m) => m.senderUserId !== currentUser.id && (!lastReadAt || m.createdAt > lastReadAt),
  ).length;

  return c.json({
    familyId: familyCtx.family.id,
    partner: familyCtx.partnerUser,
    unreadCount,
    items: messages.map((m) => ({
      ...m,
      isMine: m.senderUserId === currentUser.id,
      senderName:
        m.senderUserId === currentUser.id ? currentUser.name : familyCtx.partnerUser.name,
    })),
  });
});

familyChatRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json(
      { error: "Recadinhos está disponível apenas quando o Modo Família está ativo." },
      403,
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = familyMessageSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Mensagem inválida." },
      400,
    );
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const row = {
    id,
    familyId: familyCtx.family.id,
    senderUserId: currentUser.id, // Sempre derivado da sessão autenticada
    message: parsed.data.message,
    createdAt: now,
  };

  await db.insert(familyMessages).values(row);

  // Atualiza cursor de leitura do próprio remetente
  const existingRead = await db
    .select()
    .from(familyMessageReads)
    .where(
      and(
        eq(familyMessageReads.familyId, familyCtx.family.id),
        eq(familyMessageReads.userId, currentUser.id),
      ),
    )
    .get();

  if (existingRead) {
    await db
      .update(familyMessageReads)
      .set({ lastReadAt: now, updatedAt: now })
      .where(eq(familyMessageReads.id, existingRead.id));
  } else {
    await db.insert(familyMessageReads).values({
      id: crypto.randomUUID(),
      familyId: familyCtx.family.id,
      userId: currentUser.id,
      lastReadAt: now,
      updatedAt: now,
    });
  }

  await createNotification(db, {
    userId: familyCtx.partnerUser.id,
    familyId: familyCtx.family.id,
    type: "CHAT_MESSAGE",
    title: `Novo recadinho de ${currentUser.name}`,
    body:
      parsed.data.message.length > 90
        ? `${parsed.data.message.slice(0, 87)}...`
        : parsed.data.message,
    referenceId: id,
  });

  return c.json(
    {
      item: {
        ...row,
        isMine: true,
        senderName: currentUser.name,
      },
    },
    201,
  );
});

familyChatRoutes.post("/read", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json(
      { error: "Recadinhos está disponível apenas quando o Modo Família está ativo." },
      403,
    );
  }

  const now = new Date().toISOString();
  const existingRead = await db
    .select()
    .from(familyMessageReads)
    .where(
      and(
        eq(familyMessageReads.familyId, familyCtx.family.id),
        eq(familyMessageReads.userId, currentUser.id),
      ),
    )
    .get();

  if (existingRead) {
    await db
      .update(familyMessageReads)
      .set({ lastReadAt: now, updatedAt: now })
      .where(eq(familyMessageReads.id, existingRead.id));
  } else {
    await db.insert(familyMessageReads).values({
      id: crypto.randomUUID(),
      familyId: familyCtx.family.id,
      userId: currentUser.id,
      lastReadAt: now,
      updatedAt: now,
    });
  }

  // Conta quantas mensagens ainda não foram lidas (0 após leitura)
  const remaining = await db
    .select({ id: familyMessages.id })
    .from(familyMessages)
    .where(
      and(
        eq(familyMessages.familyId, familyCtx.family.id),
        ne(familyMessages.senderUserId, currentUser.id),
        gt(familyMessages.createdAt, now),
      ),
    )
    .all();

  return c.json({ read: true, unreadCount: remaining.length });
});
