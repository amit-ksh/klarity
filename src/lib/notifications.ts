import "server-only";
import { randomBytes } from "node:crypto";
import type { AuthUser } from "./auth";
import { emailEnabled, sendEmail } from "./email";
import * as repo from "./repo";
import { DEFAULT_NOTIFY_PREFS, type Notification, type NotificationKind, type NotifyPrefs, type Project } from "./schemas";
import { SITE_URL } from "./site";
import { db } from "./store";

const INBOX = (userId: string) => `INBOX#${userId}`;
const USER = (userId: string) => `USER#${userId}`;
const DIGEST = "DIGEST";
const KEEP = 100;
/** Conversations move fast: one email per project in this time, the rest wait in the inbox. */
const QUIET_MS = 10 * 60_000;

/* ── people ── */

type Contact = { email: string | null };
type Settings = NotifyPrefs & { token: string };

/**
 * Remember where to email someone. Only confirmed addresses are kept: anyone can sign up
 * with an address that isn't theirs. Called when the inbox loads.
 */
export async function rememberContact(user: AuthUser) {
  const email = user.emailVerified && user.email ? user.email : null;
  const known = await db.get<Contact>(USER(user.id), "CONTACT");
  if (!known || known.email !== email) await db.put(USER(user.id), "CONTACT", { email });
}

async function settings(userId: string): Promise<Settings> {
  const saved = await db.get<Settings>(USER(userId), "NOTIFY");
  if (saved) return { ...DEFAULT_NOTIFY_PREFS, ...saved };
  const fresh = { ...DEFAULT_NOTIFY_PREFS, token: randomBytes(24).toString("base64url") };
  await db.put(USER(userId), "NOTIFY", fresh);
  await db.put(`UNSUBSCRIBE#${fresh.token}`, "META", { userId });
  return fresh;
}

export async function getPrefs(userId: string): Promise<NotifyPrefs> {
  const { token: _token, ...prefs } = await settings(userId);
  return prefs;
}

export async function savePrefs(userId: string, prefs: NotifyPrefs) {
  const { token } = await settings(userId);
  await db.put(USER(userId), "NOTIFY", { ...prefs, token });
  if (prefs.digest) await db.put(DIGEST, userId, { userId });
  else await db.del(DIGEST, userId);
}

/** Turn every email off. The token stands in for signing in, and can do nothing else. */
export async function unsubscribe(token: string) {
  const owner = token ? await db.get<{ userId: string }>(`UNSUBSCRIBE#${token}`, "META") : null;
  if (!owner) return false;
  await savePrefs(owner.userId, { mention: false, reply: false, comment: false, assigned: false, papers: false, digest: false });
  return true;
}

/* ── inbox ── */

export async function listNotifications(userId: string): Promise<Notification[]> {
  return (await db.query<Notification>(INBOX(userId))).map((r) => r.value).reverse();
}

export async function markRead(userId: string, ids: string[] | "all") {
  const rows = await db.query<Notification>(INBOX(userId));
  const at = new Date().toISOString();
  await Promise.all(
    rows
      .filter((r) => !r.value.readAt && (ids === "all" || ids.includes(r.value.id)))
      .map((r) => db.put(INBOX(userId), r.sk, { ...r.value, readAt: at })),
  );
}

/* ── sending ── */

export type NotifyInput = {
  project: Project;
  kind: NotificationKind;
  /** null for guests and for the research monitor */
  actorId: string | null;
  text: string;
  detail?: string;
  tab: Notification["tab"];
};

const urlOf = (n: Pick<Notification, "projectId" | "tab">) => `${SITE_URL}/projects/${n.projectId}?tab=${n.tab}`;

async function deliver(userId: string, input: NotifyInput) {
  const at = new Date().toISOString();
  const item: Notification = {
    id: repo.uid("n_"),
    kind: input.kind,
    projectId: input.project.id,
    projectTitle: input.project.title,
    text: input.text,
    detail: (input.detail ?? "").slice(0, 300),
    tab: input.tab,
    at,
    readAt: null,
  };
  await db.put(INBOX(userId), `${at}#${item.id}`, item);
  const rows = await db.query(INBOX(userId));
  await Promise.all(rows.slice(0, Math.max(0, rows.length - KEEP)).map((r) => db.del(INBOX(userId), r.sk)));

  if (!emailEnabled()) return;
  const [prefs, contact] = await Promise.all([settings(userId), db.get<Contact>(USER(userId), "CONTACT")]);
  if (!contact?.email || !prefs[input.kind]) return;
  if (input.kind === "reply" || input.kind === "comment") {
    const sk = `MAILED#${input.project.id}`;
    const last = await db.get<{ at: string }>(USER(userId), sk);
    if (last && Date.parse(at) - Date.parse(last.at) < QUIET_MS) return;
    await db.put(USER(userId), sk, { at });
  }
  await sendEmail({
    to: contact.email,
    subject: `${input.text} · ${input.project.title}`,
    items: [{ text: input.text, detail: item.detail, url: urlOf(item) }],
    unsubscribeToken: prefs.token,
  });
}

/**
 * Tell people about something. Only current members are told, and never about their own
 * actions. A delivery problem is logged, so it can't fail the action that caused it.
 */
export async function notify(userIds: Iterable<string | null>, input: NotifyInput) {
  const targets = [...new Set(userIds)].filter((id): id is string => Boolean(id) && id !== input.actorId);
  await Promise.all(
    targets.map(async (userId) => {
      try {
        if (userId !== input.project.ownerId && !(await repo.getMember(input.project.id, userId))) return;
        await deliver(userId, input);
      } catch (e) {
        console.warn(`[notify] ${input.kind} failed:`, (e as Error).message);
      }
    }),
  );
}

/** A new comment: mentioned people first, then the thread, then the owner. Nobody hears twice. */
export async function notifyComment(
  project: Project,
  comment: { authorId: string | null; authorName: string; body: string; parentId: string | null; mentions: string[] },
  thread: { authorId: string | null }[],
) {
  const base = { project, actorId: comment.authorId, detail: comment.body, tab: "share" as const };
  const told = new Set<string | null>(comment.mentions);
  await notify(comment.mentions, { ...base, kind: "mention", text: `${comment.authorName} mentioned you` });
  if (comment.parentId) {
    const participants = thread.map((c) => c.authorId).filter((id) => !told.has(id));
    participants.forEach((id) => told.add(id));
    await notify(participants, { ...base, kind: "reply", text: `${comment.authorName} replied` });
  }
  if (!told.has(project.ownerId)) {
    await notify([project.ownerId], { ...base, kind: "comment", text: `${comment.authorName} commented` });
  }
}

export async function notifyNewPapers(project: Project, titles: string[]) {
  const members = await repo.listMembers(project);
  await notify(members.map((m) => m.userId), {
    project,
    kind: "papers",
    actorId: null,
    text: titles.length === 1 ? "The research monitor found a new paper" : `The research monitor found ${titles.length} new papers`,
    detail: titles.slice(0, 5).join(" · "),
    tab: "monitor",
  });
}

/* ── weekly digest ── */

export const digestRecipients = async () => (await db.query<{ userId: string }>(DIGEST)).map((r) => r.value.userId);

/** Email one person's last seven days. Returns false when there was nothing to send. */
export async function sendDigest(userId: string, now = Date.now()): Promise<boolean> {
  const [prefs, contact, inbox] = await Promise.all([
    settings(userId),
    db.get<Contact>(USER(userId), "CONTACT"),
    listNotifications(userId),
  ]);
  if (!emailEnabled() || !prefs.digest || !contact?.email) return false;
  const week = inbox.filter((n) => now - Date.parse(n.at) < 7 * 86_400_000);
  const open = new Set((await repo.listAccessibleProjects(userId)).map((p) => p.id));
  const projects = new Map<string, Notification[]>();
  for (const n of week) if (open.has(n.projectId)) projects.set(n.projectId, [...(projects.get(n.projectId) ?? []), n]);
  if (!projects.size) return false;
  await sendEmail({
    to: contact.email,
    subject: "Your week in Klarity",
    intro: "Here is what happened in your projects in the last seven days.",
    items: [...projects.values()].map((list) => ({
      text: `${list[0].projectTitle}: ${list.length} update${list.length === 1 ? "" : "s"}`,
      detail: list.slice(0, 4).map((n) => n.text).join(" · "),
      url: urlOf(list[0]),
    })),
    unsubscribeToken: prefs.token,
  });
  return true;
}
