import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { Env } from "../auth";
import { notifications } from "../db/schema";
import type { AppVariables } from "../middleware/auth";

export const notificationsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

notificationsRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, currentUser.id))
    .orderBy(desc(notifications.createdAt))
    .limit(60)
    .all();

  const unreadCount = rows.filter((r) => !r.readAt).length;

  return c.json({ items: rows, unreadCount });
});

notificationsRoutes.patch("/:id/read", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.userId, currentUser.id)))
    .get();

  if (!existing) {
    return c.json({ error: "Notificação não encontrada." }, 404);
  }

  const now = new Date().toISOString();
  await db
    .update(notifications)
    .set({ readAt: existing.readAt || now })
    .where(and(eq(notifications.id, id), eq(notifications.userId, currentUser.id)));

  return c.json({ read: true });
});

notificationsRoutes.post("/read-all", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const now = new Date().toISOString();

  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.userId, currentUser.id), isNull(notifications.readAt)));

  return c.json({ readAll: true });
});
