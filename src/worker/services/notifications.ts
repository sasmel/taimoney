import type { AppDb } from "../db";
import { notifications } from "../db/schema";

export type NotificationType =
  | "FAMILY_INVITE"
  | "APPROVAL_REQUEST_CREATE_INCOME"
  | "APPROVAL_REQUEST_CREATE_EXPENSE"
  | "APPROVAL_REQUEST_CREATE_CREDIT"
  | "APPROVAL_REQUEST_UPDATE"
  | "APPROVAL_REQUEST_DELETE"
  | "APPROVAL_APPROVED"
  | "APPROVAL_REJECTED"
  | "CHAT_MESSAGE";

export async function createNotification(
  db: AppDb,
  params: {
    userId: string;
    familyId?: string | null;
    type: NotificationType;
    title: string;
    body: string;
    referenceId?: string | null;
  },
) {
  await db.insert(notifications).values({
    id: crypto.randomUUID(),
    userId: params.userId,
    familyId: params.familyId ?? null,
    type: params.type,
    title: params.title,
    body: params.body,
    referenceId: params.referenceId ?? null,
    readAt: null,
    createdAt: new Date().toISOString(),
  });
}
