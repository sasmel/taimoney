import { and, eq, ne } from "drizzle-orm";
import type { MovementScope, PanelType } from "../../shared";
import type { AppDb } from "../db";
import { familyGroups, familyMembers, user as userTable } from "../db/schema";

export interface ActiveFamilyContext {
  family: typeof familyGroups.$inferSelect;
  myMember: typeof familyMembers.$inferSelect;
  partnerMember: typeof familyMembers.$inferSelect;
  partnerUser: {
    id: string;
    name: string;
    email: string;
  };
}

export interface ResolvedPanelContext {
  panel: PanelType;
  scope: MovementScope;
  targetUserId: string;
  familyId: string | null;
  canWriteDirectly: boolean;
  historicalMinCreatedAt: string | null;
  familyContext: ActiveFamilyContext | null;
}

export async function getActiveFamilyContext(
  db: AppDb,
  userId: string,
): Promise<ActiveFamilyContext | null> {
  const myMember = await db
    .select()
    .from(familyMembers)
    .where(and(eq(familyMembers.userId, userId), eq(familyMembers.status, "ACTIVE")))
    .get();

  if (!myMember) return null;

  const family = await db
    .select()
    .from(familyGroups)
    .where(and(eq(familyGroups.id, myMember.familyId), eq(familyGroups.status, "ACTIVE")))
    .get();

  if (!family) return null;

  const partnerMember = await db
    .select()
    .from(familyMembers)
    .where(
      and(
        eq(familyMembers.familyId, family.id),
        eq(familyMembers.status, "ACTIVE"),
        ne(familyMembers.userId, userId),
      ),
    )
    .get();

  if (!partnerMember) return null;

  const partnerUser = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
    })
    .from(userTable)
    .where(eq(userTable.id, partnerMember.userId))
    .get();

  if (!partnerUser) return null;

  return {
    family,
    myMember,
    partnerMember,
    partnerUser,
  };
}

export async function resolvePanelContext(
  db: AppDb,
  userId: string,
  panel: PanelType = "me",
): Promise<{ ok: true; ctx: ResolvedPanelContext } | { ok: false; status: 403; error: string }> {
  const familyContext = await getActiveFamilyContext(db, userId);

  if (panel === "me") {
    return {
      ok: true,
      ctx: {
        panel: "me",
        scope: "PERSONAL",
        targetUserId: userId,
        familyId: null,
        canWriteDirectly: true,
        historicalMinCreatedAt: null,
        familyContext,
      },
    };
  }

  if (!familyContext) {
    return {
      ok: false,
      status: 403,
      error: "Modo Família não está ativo para a sua conta.",
    };
  }

  const partnerPref = familyContext.partnerMember.historicalSharingPreference;
  const partnerHistoricalMinCreatedAt =
    partnerPref === "FROM_ACTIVATION"
      ? familyContext.family.activatedAt || familyContext.family.createdAt
      : null;

  if (panel === "shared") {
    return {
      ok: true,
      ctx: {
        panel: "shared",
        scope: "SHARED",
        targetUserId: userId,
        familyId: familyContext.family.id,
        canWriteDirectly: false,
        historicalMinCreatedAt: partnerHistoricalMinCreatedAt,
        familyContext,
      },
    };
  }

  // panel === "partner"
  return {
    ok: true,
    ctx: {
      panel: "partner",
      scope: "PERSONAL",
      targetUserId: familyContext.partnerMember.userId,
      familyId: null,
      canWriteDirectly: false,
      historicalMinCreatedAt: partnerHistoricalMinCreatedAt,
      familyContext,
    },
  };
}
