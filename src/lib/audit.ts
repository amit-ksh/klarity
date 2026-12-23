import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./store";

/**
 * Who did what to whose access and data. Entries hold ids, roles and counts, never
 * research content, names or addresses, and stay for a year even if the project goes.
 */
export type AuditEvent =
  | "project.created"
  | "project.deleted"
  | "project.exported"
  | "share.created"
  | "share.changed"
  | "share.revoked"
  | "invite.created"
  | "invite.revoked"
  | "member.joined"
  | "member.role"
  | "member.removed"
  | "plan.changed"
  | "account.exported"
  | "account.deleted";

export type AuditEntry = {
  at: string;
  event: AuditEvent;
  /** null for the system, such as a payment update */
  actorId: string | null;
  projectId: string | null;
  detail: Record<string, string | number>;
};

const KEEP_MS = 366 * 86_400_000;
const PK = (accountId: string) => `AUDIT#${accountId}`;

/** Recorded for the account it concerns and for whoever did it. Never fails the action itself. */
export async function audit(
  event: AuditEvent,
  { accountId, actorId, projectId = null, detail = {} }: { accountId: string; actorId: string | null; projectId?: string | null; detail?: AuditEntry["detail"] },
) {
  const entry: AuditEntry = { at: new Date().toISOString(), event, actorId, projectId, detail };
  // A second copy goes to the server log, which people with access to the table can't edit.
  console.info(`[audit] ${JSON.stringify({ accountId, ...entry })}`);
  const sk = `${entry.at}#${randomBytes(4).toString("hex")}`;
  try {
    await Promise.all(
      [...new Set([accountId, actorId ?? accountId])].map((id) => db.put(PK(id), sk, entry, { expiresAt: Date.now() + KEEP_MS })),
    );
  } catch (e) {
    console.error("[audit] could not store an entry:", (e as Error).message);
  }
}

/** Newest first. */
export async function listAudit(accountId: string, limit = 100): Promise<AuditEntry[]> {
  return (await db.query<AuditEntry>(PK(accountId))).map((r) => r.value).reverse().slice(0, limit);
}
