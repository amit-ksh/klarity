import "server-only";
import { createHash } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { displayName } from "./access";
import { audit, listAudit } from "./audit";
import { authBypass, type AuthUser } from "./auth";
import { getEntitlement } from "./billing";
import { readImage } from "./files";
import { getVersion, listVersions } from "./history";
import { listNotifications } from "./notifications";
import * as repo from "./repo";
import { projectDeleted } from "./runtime";
import type { Project } from "./schemas";
import { db } from "./store";
import { periodEnd, periodKey, use, used } from "./usage";

/** Download and erasure of everything Klarity holds about one person. */

const USER = (id: string) => `USER#${id}`;
const FORMER = "Former member";

/* ── download ── */

/** Projects someone takes part in now, or did before leaving. */
async function sharedProjects(userId: string): Promise<Project[]> {
  const rows = [...(await db.query<{ projectId: string }>(USER(userId), "PROJECT#")), ...(await db.query<{ projectId: string }>(USER(userId), "LEFT#"))];
  const ids = [...new Set(rows.map((r) => r.value.projectId))];
  return (await Promise.all(ids.map((id) => repo.getProject(id)))).filter((p): p is Project => p !== null && p.ownerId !== userId);
}

async function exportProject(project: Project) {
  const bundle = await repo.getBundle(project.id);
  if (!bundle) return null;
  const { shareLinks: _tokens, viewer: _viewer, ...rest } = bundle;
  const [versions, texts, images] = await Promise.all([
    listVersions(project.id).then((list) => Promise.all(list.map((v) => getVersion(project.id, v.id)))),
    Promise.all(bundle.papers.filter((p) => p.hasFullText).map(async (p) => ({ paperId: p.id, pages: await repo.getFullText(project.id, p.id) }))),
    Promise.all(
      bundle.figures
        .filter((f) => f.kind === "image")
        .map(async (f) => {
          const image = await readImage(project.id, f.id);
          return image && { figureId: f.id, mime: image.mime, base64: image.buffer.toString("base64") };
        }),
    ),
  ]);
  return { ...rest, versions, texts, images };
}

/** JSON in pieces, one project at a time, so a large account doesn't have to fit in memory. */
export async function* exportAccount(user: AuthUser): AsyncGenerator<string> {
  const [owned, shared, notifications, activity, customer, subscriptions, avatar, settings] = await Promise.all([
    repo.listOwnedProjects(user.id),
    sharedProjects(user.id),
    listNotifications(user.id),
    listAudit(user.id, 10_000),
    repo.getBillingCustomer(user.id),
    repo.listSubscriptions(user.id),
    db.get(USER(user.id), "AVATAR"),
    db.get<{ token?: string }>(USER(user.id), "NOTIFY"),
  ]);
  const { token: _token, ...notificationSettings } = settings ?? {};
  const about = {
    exportedAt: new Date().toISOString(),
    account: { id: user.id, email: user.email ?? null, name: user.name ?? null },
    avatar,
    notificationSettings,
    notifications,
    billing: { customer, subscriptions },
    activity,
  };
  yield `${JSON.stringify(about).slice(0, -1)},"projects":[`;
  let first = true;
  for (const project of owned) {
    const data = await exportProject(project);
    if (!data) continue;
    yield `${first ? "" : ","}${JSON.stringify(data)}`;
    first = false;
  }
  yield `],"contributions":[`;
  first = true;
  for (const project of shared) {
    const bundle = await repo.getBundle(project.id);
    if (!bundle) continue;
    const mine = {
      project: project.title,
      comments: bundle.comments.filter((c) => c.authorId === user.id),
      annotations: bundle.annotations.filter((a) => a.authorId === user.id),
      screening: bundle.votes.filter((v) => v.userId === user.id),
    };
    yield `${first ? "" : ","}${JSON.stringify(mine)}`;
    first = false;
  }
  yield "]}";
}

/* ── erasure ── */

const NAME_FIELDS = new Set(["editedBy", "resolvedBy", "assignedBy", "invitedBy"]);

/** Take one person out of a stored value, by id where there is one and otherwise by name. */
export function withoutPerson(value: unknown, person: { id: string; names: string[] }): unknown {
  const named = (s: string) => person.names.includes(s);
  const list = (s: string) => named(s) ? FORMER : s.split(", ").map((n) => (named(n) ? FORMER : n)).join(", ");
  if (Array.isArray(value)) return value.filter((v) => v !== person.id).map((v) => withoutPerson(v, person));
  if (!value || typeof value !== "object") return value;
  const source = value as Record<string, unknown>;
  const mine = source.authorId === person.id;
  const mentioned = Array.isArray(source.mentions) && source.mentions.includes(person.id);
  return Object.fromEntries(
    Object.entries(source).map(([key, v]) => {
      if (key === "authorId" && mine) return [key, null];
      // A version written together names several people and has no single author id.
      if (key === "authorName" && typeof v === "string") {
        const together = source.source === "live" && v.includes(", ");
        return [key, together ? list(v) : mine || (source.source === "live" && named(v)) ? FORMER : v];
      }
      if (NAME_FIELDS.has(key) && typeof v === "string") return [key, list(v)];
      if (key === "body" && mentioned && typeof v === "string") {
        return [key, person.names.reduce((text, name) => text.replaceAll(`@${name}`, `@${FORMER}`), v)];
      }
      return [key, withoutPerson(v, person)];
    }),
  );
}

/** Their comments and decisions stay, because others built on them, but no longer say whose they were. */
async function anonymise(project: Project, user: AuthUser) {
  const members = await repo.listMembers(project);
  const names = [...new Set([displayName(user), members.find((m) => m.userId === user.id)?.name ?? ""])].filter(
    // A name someone else on the project also has must stay with them.
    (name) => name && !members.some((m) => m.userId !== user.id && m.name === name),
  );
  const person = { id: user.id, names };
  const alias = `former-${createHash("sha256").update(user.id).digest("hex").slice(0, 10)}`;
  await repo.removeMember(project.id, user.id);
  for (const pk of [`P#${project.id}`, `HISTORY#${project.id}`]) {
    for (const { sk, value } of await db.query<Record<string, unknown>>(pk)) {
      if (sk.startsWith("BODY#")) continue;
      if (sk === "REFLINK") {
        if (value.userId === user.id) await db.del(pk, sk);
        continue;
      }
      if (sk.startsWith("VOTE#") && value.userId === user.id) {
        await db.put(pk, sk.replace(user.id, alias), { ...value, userId: alias, userName: FORMER });
        await db.del(pk, sk);
        continue;
      }
      const next = sk.startsWith("LOG#")
        ? { ...value, message: names.reduce((m, name) => m.replaceAll(name, FORMER), String(value.message)) }
        : withoutPerson(value, person);
      if (JSON.stringify(next) !== JSON.stringify(value)) await db.put(pk, sk, next);
    }
  }
  for (const doc of ["review", "manuscript"]) {
    const pk = `LIVE#${project.id}#${doc}`;
    await db.del(pk, `WHO#${user.id}`);
    const peers = await db.query<{ userId: string }>(pk, "PEER#");
    await Promise.all(peers.filter((p) => p.value.userId === user.id).map((p) => db.del(pk, p.sk)));
  }
}

export class AccountError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

/* A deleted account's use of this month's Free projects follows the address, or deleting
   the account and signing up again would start the count over. Only a hash is kept, and
   only until the month ends. */
const CARRY = (email: string) => `CARRY#${createHash("sha256").update(email.trim().toLowerCase()).digest("hex")}`;
const STARTS = "project-starts";

async function rememberUse(user: AuthUser) {
  const count = await used(user.id, STARTS, "month");
  if (!user.email || !count) return;
  await db.put(CARRY(user.email), "META", { month: periodKey("month"), count }, { expiresAt: periodEnd("month").getTime() });
}

/** Call before counting a new project start. */
export async function carryOverUse(user: AuthUser) {
  if (!user.email) return;
  const before = await db.take<{ month: string; count: number }>(CARRY(user.email), "META");
  if (before?.month === periodKey("month")) await use(user.id, STARTS, "month", Number.MAX_SAFE_INTEGER, before.count);
}

/**
 * Delete the account: owned projects with everything in them, personal records, and the
 * sign-in. Can be repeated if it stops halfway, because the sign-in goes last. Invoices
 * and the subscription record stay, as tax law asks.
 */
export async function deleteAccount(user: AuthUser) {
  const { subscription } = await getEntitlement(user.id);
  if (subscription && !subscription.cancelAtPeriodEnd) {
    throw new AccountError("Cancel your subscription first, under Billing. Otherwise it would keep charging you.", 409);
  }
  const owned = await repo.listOwnedProjects(user.id, { consistent: true });
  await rememberUse(user);
  for (const project of owned) {
    await repo.deleteProject(project.id);
    await projectDeleted(project.id);
  }
  const shared = await sharedProjects(user.id);
  for (const project of shared) await anonymise(project, user);

  const settings = await db.get<{ token?: string }>(USER(user.id), "NOTIFY");
  if (settings?.token) await db.del(`UNSUBSCRIBE#${settings.token}`, "META");
  await db.del("DIGEST", user.id);
  for (const { sk, value } of await db.query<{ userId: string | null }>("FEEDBACK")) {
    if (value.userId === user.id) await db.put("FEEDBACK", sk, { ...value, userId: null, email: null });
  }
  for (const pk of [`INBOX#${user.id}`, `USAGE#${user.id}`, USER(user.id)]) {
    await Promise.all((await db.query(pk)).map((r) => db.del(pk, r.sk)));
  }
  await audit("account.deleted", { accountId: user.id, actorId: user.id, detail: { projects: owned.length, left: shared.length } });

  if (authBypass()) return;
  const { error } = await createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL}/auth` }).deleteUser({ userId: user.id });
  if (error) {
    console.error("[account] sign-in not deleted:", error.message);
    throw new AccountError("Your data is deleted, but the sign-in could not be removed. Try again in a minute.", 502);
  }
}
