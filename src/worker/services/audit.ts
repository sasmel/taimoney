import type { AppDb } from "../db";
import { auditLogs } from "../db/schema";

export async function recordAuditLog(
  db: AppDb,
  params: {
    actorUserId?: string | null;
    familyId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown> | null;
  },
) {
  await db.insert(auditLogs).values({
    id: crypto.randomUUID(),
    actorUserId: params.actorUserId ?? null,
    familyId: params.familyId ?? null,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId ?? null,
    metadata: params.metadata ? JSON.stringify(params.metadata) : null,
    createdAt: new Date().toISOString(),
  });
}
