import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

/**
 * Tiny pk/sk record store. Production uses a single DynamoDB table (see sst.config.ts);
 * local development falls back to JSON files under .data/ so nothing needs AWS to run.
 *
 * Records are deliberately small and independent (one per paper, insight, log line…)
 * so that parallel Inngest steps never read-modify-write the same item.
 */
type ReadOptions = {
  /** Also see writes made a moment ago by another request. Costs twice as much to read. */
  consistent?: boolean;
};

interface Backend {
  get<T>(pk: string, sk: string, opts?: ReadOptions): Promise<T | null>;
  /** `expiresAt` (epoch ms) lets DynamoDB TTL remove the item; readers must still check expiry. */
  put<T>(pk: string, sk: string, value: T, opts?: { expiresAt?: number }): Promise<void>;
  del(pk: string, sk: string): Promise<void>;
  /** Put only if nothing is there. Atomic: of several callers, exactly one gets true. */
  create<T>(pk: string, sk: string, value: T): Promise<boolean>;
  /** Delete and return the item in one atomic step, so only one caller can claim it. */
  take<T>(pk: string, sk: string): Promise<T | null>;
  query<T>(pk: string, skPrefix?: string, opts?: ReadOptions): Promise<{ sk: string; value: T }[]>;
  /** Number of items under a prefix, without fetching them. */
  count(pk: string, skPrefix: string): Promise<number>;
  /** Atomic numeric increments on fields inside `value` (used by the progress ledger). */
  incr(pk: string, sk: string, fields: Record<string, number>): Promise<Record<string, number>>;
  /**
   * Add to a counter and return the new count. With `limit`, a count that would go above it
   * is left alone and null is returned; check and change are one atomic step.
   */
  bump(pk: string, sk: string, by: number, opts?: { limit?: number; expiresAt?: number }): Promise<number | null>;
  /** The value of a `bump` counter. */
  counter(pk: string, sk: string): Promise<number>;
}

class DynamoBackend implements Backend {
  private doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  constructor(private table: string) {}

  async get<T>(pk: string, sk: string, opts: ReadOptions = {}) {
    const out = await this.doc.send(
      new GetCommand({ TableName: this.table, Key: { pk, sk }, ConsistentRead: opts.consistent }),
    );
    return (out.Item?.value as T | undefined) ?? null;
  }
  async put<T>(pk: string, sk: string, value: T, opts: { expiresAt?: number } = {}) {
    // TTL attributes must be top-level epoch seconds.
    const ttl = opts.expiresAt ? { expiresAt: Math.floor(opts.expiresAt / 1000) } : {};
    await this.doc.send(new PutCommand({ TableName: this.table, Item: { pk, sk, value, ...ttl } }));
  }
  async del(pk: string, sk: string) {
    await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { pk, sk } }));
  }
  async create<T>(pk: string, sk: string, value: T) {
    try {
      await this.doc.send(
        new PutCommand({ TableName: this.table, Item: { pk, sk, value }, ConditionExpression: "attribute_not_exists(pk)" }),
      );
      return true;
    } catch (e) {
      if ((e as Error).name === "ConditionalCheckFailedException") return false;
      throw e;
    }
  }
  async take<T>(pk: string, sk: string) {
    const out = await this.doc.send(
      new DeleteCommand({ TableName: this.table, Key: { pk, sk }, ReturnValues: "ALL_OLD" }),
    );
    return (out.Attributes?.value as T | undefined) ?? null;
  }
  async query<T>(pk: string, skPrefix?: string, opts: ReadOptions = {}) {
    const items: { sk: string; value: T }[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: skPrefix ? "pk = :pk AND begins_with(sk, :p)" : "pk = :pk",
          ExpressionAttributeValues: skPrefix ? { ":pk": pk, ":p": skPrefix } : { ":pk": pk },
          ConsistentRead: opts.consistent,
          ExclusiveStartKey,
        }),
      );
      for (const it of out.Items ?? []) items.push({ sk: it.sk as string, value: it.value as T });
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  async count(pk: string, skPrefix: string) {
    let total = 0;
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: "pk = :pk AND begins_with(sk, :p)",
          ExpressionAttributeValues: { ":pk": pk, ":p": skPrefix },
          Select: "COUNT",
          ConsistentRead: true, // plan limits count right after writing
          ExclusiveStartKey,
        }),
      );
      total += out.Count ?? 0;
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return total;
  }

  async incr(pk: string, sk: string, fields: Record<string, number>) {
    const names: Record<string, string> = { "#v": "value" };
    const values: Record<string, number> = {};
    const sets: string[] = [];
    Object.entries(fields).forEach(([field, n], i) => {
      names[`#f${i}`] = field;
      values[`:v${i}`] = n;
      sets.push(`#v.#f${i} :v${i}`);
    });
    const out = await this.doc.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { pk, sk },
        UpdateExpression: `ADD ${sets.join(", ")}`,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: "ALL_NEW",
      }),
    );
    return (out.Attributes?.value ?? {}) as Record<string, number>;
  }

  async bump(pk: string, sk: string, by: number, opts: { limit?: number; expiresAt?: number } = {}) {
    const { limit, expiresAt } = opts;
    // On a row that doesn't exist yet the condition below passes whatever the limit is.
    if (limit !== undefined && by > limit) return null;
    try {
      const out = await this.doc.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { pk, sk },
          UpdateExpression: `${expiresAt ? "SET expiresAt = :e " : ""}ADD #n :by`,
          ConditionExpression: limit === undefined ? undefined : "attribute_not_exists(#n) OR #n <= :room",
          // A top-level attribute, because ADD can't create a field inside a map that isn't there yet.
          ExpressionAttributeNames: { "#n": "n" },
          ExpressionAttributeValues: {
            ":by": by,
            ...(expiresAt ? { ":e": Math.floor(expiresAt / 1000) } : {}),
            ...(limit === undefined ? {} : { ":room": limit - by }),
          },
          ReturnValues: "ALL_NEW",
        }),
      );
      return out.Attributes?.n as number;
    } catch (e) {
      if ((e as Error).name === "ConditionalCheckFailedException") return null;
      throw e;
    }
  }

  async counter(pk: string, sk: string) {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk, sk } }));
    return (out.Item?.n as number | undefined) ?? 0;
  }
}

class FileBackend implements Backend {
  private root = path.join(process.cwd(), ".data");
  private enc = (s: string) => Buffer.from(s).toString("base64url");
  private dec = (s: string) => Buffer.from(s, "base64url").toString();
  private file = (pk: string, sk: string) => path.join(this.root, this.enc(pk), `${this.enc(sk)}.json`);
  /** Serialise writes per file so parallel analysis workers never collide on Windows. */
  private queues = new Map<string, Promise<unknown>>();

  private enqueue<T>(file: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(file) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tracked = next.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(file, tracked);
    void tracked.then(() => {
      if (this.queues.get(file) === tracked) this.queues.delete(file);
    });
    return next;
  }

  /** Hold a file across processes: E2E tests run one server per person on the same folder. */
  private async exclusive<T>(file: string, fn: () => Promise<T>): Promise<T> {
    const lock = `${file}.lock`;
    for (let attempt = 0; ; attempt++) {
      try {
        await (await fs.open(lock, "wx")).close();
        break;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? "";
        if (!["EEXIST", "EPERM", "EBUSY"].includes(code)) throw e;
        // A process that was killed leaves its lock behind.
        if (attempt > 300) await fs.rm(lock, { force: true }).catch(() => undefined);
        await new Promise((r) => setTimeout(r, 10));
      }
    }
    try {
      return await fn();
    } finally {
      await fs.rm(lock, { force: true, maxRetries: 10, retryDelay: 10 }).catch(() => undefined);
    }
  }

  private async renameWithRetry(from: string, to: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(from, to);
        return;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (attempt >= 8 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw e;
        await new Promise((r) => setTimeout(r, 10 * (attempt + 1)));
      }
    }
  }

  private async writeJson(file: string, value: unknown) {
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(value));
    try {
      await this.renameWithRetry(tmp, file);
    } catch (e) {
      await fs.rm(tmp, { force: true });
      throw e;
    }
  }

  async get<T>(pk: string, sk: string) {
    try {
      return JSON.parse(await fs.readFile(this.file(pk, sk), "utf8")) as T;
    } catch {
      return null;
    }
  }
  async put<T>(pk: string, sk: string, value: T) {
    const f = this.file(pk, sk);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await this.enqueue(f, () => this.writeJson(f, value));
  }
  async del(pk: string, sk: string) {
    const f = this.file(pk, sk);
    await this.enqueue(f, () => fs.rm(f, { force: true }));
  }
  async create<T>(pk: string, sk: string, value: T) {
    const f = this.file(pk, sk);
    await fs.mkdir(path.dirname(f), { recursive: true });
    // Linking fails if the file exists, also when another process made it.
    const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(value));
    try {
      await fs.link(tmp, f);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  async take<T>(pk: string, sk: string) {
    const f = this.file(pk, sk);
    return this.enqueue(f, async () => {
      const value = await this.get<T>(pk, sk);
      await fs.rm(f, { force: true });
      return value;
    });
  }
  async incr(pk: string, sk: string, fields: Record<string, number>) {
    const f = this.file(pk, sk);
    await fs.mkdir(path.dirname(f), { recursive: true });
    return this.enqueue(f, () => this.exclusive(f, async () => {
      let cur: Record<string, number> = {};
      try {
        cur = JSON.parse(await fs.readFile(f, "utf8")) as Record<string, number>;
      } catch {
        /* first write */
      }
      const next = { ...cur };
      for (const [field, n] of Object.entries(fields)) {
        next[field] = (typeof next[field] === "number" ? next[field] : 0) + n;
      }
      await this.writeJson(f, next);
      return next;
    }));
  }
  async bump(pk: string, sk: string, by: number, opts: { limit?: number } = {}) {
    const f = this.file(pk, sk);
    await fs.mkdir(path.dirname(f), { recursive: true });
    return this.enqueue(f, () =>
      this.exclusive(f, async () => {
        const n = (await this.counter(pk, sk)) + by;
        if (opts.limit !== undefined && n > opts.limit) return null;
        await this.writeJson(f, { n });
        return n;
      }),
    );
  }
  async counter(pk: string, sk: string) {
    return (await this.get<{ n: number }>(pk, sk))?.n ?? 0;
  }
  async count(pk: string, skPrefix: string) {
    const names = await fs.readdir(path.join(this.root, this.enc(pk))).catch(() => []);
    return names.filter((n) => n.endsWith(".json") && this.dec(n.slice(0, -5)).startsWith(skPrefix)).length;
  }
  async query<T>(pk: string, skPrefix = "") {
    const dir = path.join(this.root, this.enc(pk));
    let names: string[] = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }
    const out: { sk: string; value: T }[] = [];
    for (const n of names) {
      if (!n.endsWith(".json")) continue;
      const sk = this.dec(n.slice(0, -5));
      if (!sk.startsWith(skPrefix)) continue;
      try {
        out.push({ sk, value: JSON.parse(await fs.readFile(path.join(dir, n), "utf8")) as T });
      } catch {
        /* partially written file – skip */
      }
    }
    return out.sort((a, b) => a.sk.localeCompare(b.sk));
  }
}

const g = globalThis as unknown as { __klarityStore?: Backend };
export const db: Backend =
  g.__klarityStore ??
  (g.__klarityStore = process.env.KLARITY_TABLE ? new DynamoBackend(process.env.KLARITY_TABLE) : new FileBackend());

export const storageKind = process.env.KLARITY_TABLE ? "dynamodb" : "local-files";
