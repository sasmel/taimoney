import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { categorySchema, personSchema, settingsSchema } from "../../shared";
import type { Env } from "../auth";
import {
  cashExpenses,
  creditPurchases,
  expenseCategories,
  financialProfiles,
  financialSettings,
  people,
  user as userTable,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";

export const settingsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

settingsRoutes.get("/", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const [settings, profile, peopleList, categoryList] = await Promise.all([
    db
      .select()
      .from(financialSettings)
      .where(eq(financialSettings.userId, user.id))
      .get(),
    db
      .select()
      .from(financialProfiles)
      .where(eq(financialProfiles.id, profileId))
      .get(),
    db
      .select()
      .from(people)
      .where(eq(people.userId, user.id))
      .orderBy(asc(people.createdAt))
      .all(),
    db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.userId, user.id))
      .orderBy(asc(expenseCategories.name))
      .all(),
  ]);

  return c.json({
    user,
    profile,
    settings,
    people: peopleList,
    categories: categoryList,
  });
});

settingsRoutes.patch("/", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Configurações inválidas." },
      400,
    );
  }

  // Valida se o fuso horário é reconhecido pelo runtime Intl
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: parsed.data.timezone });
  } catch {
    return c.json({ error: "Fuso horário inválido." }, 400);
  }

  const now = new Date().toISOString();
  await db
    .update(financialSettings)
    .set({
      timezone: parsed.data.timezone,
      theme: parsed.data.theme,
      ...(parsed.data.mosaGroupLabel ? { mosaGroupLabel: parsed.data.mosaGroupLabel } : {}),
      updatedAt: now,
    })
    .where(eq(financialSettings.userId, user.id));

  if (parsed.data.profileName) {
    await db
      .update(financialProfiles)
      .set({ name: parsed.data.profileName, updatedAt: now })
      .where(eq(financialProfiles.id, profileId));
  }

  const updated = await db
    .select()
    .from(financialSettings)
    .where(eq(financialSettings.userId, user.id))
    .get();

  return c.json({ settings: updated });
});

settingsRoutes.patch("/profile", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const body = (await c.req.json().catch(() => null)) as {
    name?: unknown;
    image?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return c.json({ error: "Dados de perfil inválidos." }, 400);
  }

  const updates: { name?: string; image?: string | null; updatedAt: Date } = {
    updatedAt: new Date(),
  };

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 120) {
      return c.json({ error: "O nome deve ter entre 2 e 120 caracteres." }, 400);
    }
    updates.name = body.name.trim();
  }

  if (body.image !== undefined) {
    if (body.image === null || body.image === "") {
      updates.image = null;
    } else if (typeof body.image === "string") {
      const trimmed = body.image.trim();
      const isValidDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed);
      const isValidHttps = /^https:\/\//i.test(trimmed);
      if (!isValidDataUrl && !isValidHttps) {
        return c.json({ error: "Formato de imagem inválido." }, 400);
      }
      if (trimmed.length > 600_000) {
        return c.json({ error: "A imagem é muito grande. Escolha uma foto menor." }, 400);
      }
      updates.image = trimmed;
    } else {
      return c.json({ error: "Formato de imagem inválido." }, 400);
    }
  }

  await db
    .update(userTable)
    .set(updates)
    .where(eq(userTable.id, currentUser.id));

  const updated = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      image: userTable.image,
      platformRole: userTable.platformRole,
      isDisabled: userTable.isDisabled,
    })
    .from(userTable)
    .where(eq(userTable.id, currentUser.id))
    .get();

  return c.json({
    user: updated
      ? {
          ...updated,
          platformRole: currentUser.platformRole,
        }
      : currentUser,
  });
});

settingsRoutes.post("/people", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = personSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, 400);
  }

  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    name: parsed.data.name,
    groupType: parsed.data.groupType,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(people).values(row);
  return c.json({ item: row }, 201);
});

settingsRoutes.put("/people/:id", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.userId, user.id)))
    .get();

  if (!existing) return c.json({ error: "Responsável não encontrado." }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = personSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, 400);
  }

  const now = new Date().toISOString();
  await db
    .update(people)
    .set({
      name: parsed.data.name,
      groupType: parsed.data.groupType,
      updatedAt: now,
    })
    .where(and(eq(people.id, id), eq(people.userId, user.id)));

  const updated = await db.select().from(people).where(eq(people.id, id)).get();
  return c.json({ item: updated });
});

settingsRoutes.delete("/people/:id", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(people)
    .where(and(eq(people.id, id), eq(people.userId, user.id)))
    .get();

  if (!existing) return c.json({ error: "Responsável não encontrado." }, 404);

  const linkedPurchase = await db
    .select({ id: creditPurchases.id })
    .from(creditPurchases)
    .where(eq(creditPurchases.personId, id))
    .get();

  if (linkedPurchase) {
    return c.json(
      {
        error:
          "Este responsável possui compras vinculadas. Edite o nome ou altere as compras antes de excluir.",
      },
      400,
    );
  }

  await db.delete(people).where(and(eq(people.id, id), eq(people.userId, user.id)));
  return c.json({ deleted: true });
});

settingsRoutes.post("/categories", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const profileId = c.get("profileId");

  const body = await c.req.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Dados inválidos." }, 400);
  }

  const now = new Date().toISOString();
  const row = {
    id: crypto.randomUUID(),
    userId: user.id,
    profileId,
    name: parsed.data.name,
    color: parsed.data.color,
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(expenseCategories).values(row);
  return c.json({ item: row }, 201);
});

settingsRoutes.delete("/categories/:id", async (c) => {
  const db = c.get("db");
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await db
    .select()
    .from(expenseCategories)
    .where(and(eq(expenseCategories.id, id), eq(expenseCategories.userId, user.id)))
    .get();

  if (!existing) return c.json({ error: "Categoria não encontrada." }, 404);

  const [usedCash, usedCredit] = await Promise.all([
    db
      .select({ id: cashExpenses.id })
      .from(cashExpenses)
      .where(eq(cashExpenses.categoryId, id))
      .get(),
    db
      .select({ id: creditPurchases.id })
      .from(creditPurchases)
      .where(eq(creditPurchases.categoryId, id))
      .get(),
  ]);

  if (usedCash || usedCredit) {
    return c.json(
      { error: "Não é possível excluir uma categoria que já possui lançamentos vinculados." },
      400,
    );
  }

  await db
    .delete(expenseCategories)
    .where(and(eq(expenseCategories.id, id), eq(expenseCategories.userId, user.id)));
  return c.json({ deleted: true });
});
