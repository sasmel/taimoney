import { eq } from "drizzle-orm";
import type { AppDb } from "../db";
import {
  expenseCategories,
  financialProfiles,
  financialSettings,
  people,
} from "../db/schema";

const DEFAULT_CATEGORIES = [
  { name: "Alimentação", color: "#059669" },
  { name: "Mercado", color: "#10B981" },
  { name: "Transporte", color: "#0284C7" },
  { name: "Moradia", color: "#1E3A8A" },
  { name: "Saúde", color: "#DC2626" },
  { name: "Lazer", color: "#7C3AED" },
  { name: "Compras", color: "#D97706" },
  { name: "Serviços", color: "#475569" },
  { name: "Outros", color: "#64748B" },
];

const DEFAULT_PEOPLE = [
  { name: "Eu", groupType: "self" as const },
  { name: "Mozi", groupType: "mosa" as const },
  { name: "Outras pessoas", groupType: "other" as const },
];

export async function ensureUserBootstrap(
  db: AppDb,
  userId: string,
  userName?: string,
  defaultTimezone = "America/Bahia",
): Promise<{ profileId: string; timezone: string; theme: string }> {
  const existingProfile = await db
    .select()
    .from(financialProfiles)
    .where(eq(financialProfiles.ownerUserId, userId))
    .get();

  const now = new Date().toISOString();
  let profileId = existingProfile?.id;

  if (!profileId) {
    profileId = crypto.randomUUID();
    await db.insert(financialProfiles).values({
      id: profileId,
      ownerUserId: userId,
      name: userName ? `Finanças de ${userName}` : "Finanças Pessoais",
      currency: "BRL",
      createdAt: now,
      updatedAt: now,
    });
  }

  let settings = await db
    .select()
    .from(financialSettings)
    .where(eq(financialSettings.userId, userId))
    .get();

  if (!settings) {
    const settingsId = crypto.randomUUID();
    await db.insert(financialSettings).values({
      id: settingsId,
      userId,
      profileId,
      timezone: defaultTimezone,
      theme: "system",
      mosaGroupLabel: "Gastos de Mozi",
      pixKey: null,
      pixReceiverName: null,
      pixBankName: null,
      createdAt: now,
      updatedAt: now,
    });
    settings = {
      id: settingsId,
      userId,
      profileId,
      timezone: defaultTimezone,
      theme: "system",
      mosaGroupLabel: "Gastos de Mozi",
      pixKey: null,
      pixReceiverName: null,
      pixBankName: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  const existingCategories = await db
    .select({ id: expenseCategories.id })
    .from(expenseCategories)
    .where(eq(expenseCategories.userId, userId))
    .all();

  if (existingCategories.length === 0) {
    await db.insert(expenseCategories).values(
      DEFAULT_CATEGORIES.map((cat) => ({
        id: crypto.randomUUID(),
        userId,
        profileId: profileId!,
        name: cat.name,
        color: cat.color,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  const existingPeople = await db
    .select({ id: people.id })
    .from(people)
    .where(eq(people.userId, userId))
    .all();

  if (existingPeople.length === 0) {
    await db.insert(people).values(
      DEFAULT_PEOPLE.map((person) => ({
        id: crypto.randomUUID(),
        userId,
        profileId: profileId!,
        name: person.name,
        groupType: person.groupType,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  return {
    profileId,
    timezone: settings.timezone,
    theme: settings.theme,
  };
}
