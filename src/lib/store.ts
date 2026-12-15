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
} from "@aws-sdk/lib-dynamodb";

/**
 * Tiny pk/sk record store. Production uses a single DynamoDB table (see sst.config.ts);
 * local development falls back to JSON files under .data/ so nothing needs AWS to run.
 *
 * Records are deliberately small and independent (one per paper, insight, log line…)
 * so that parallel Inngest steps never read-modify-write the same item.
 */
interface Backend {
  get<T>(pk: string, sk: string): Promise<T | null>;
  put<T>(pk: string, sk: string, value: T): Promise<void>;
  del(pk: string, sk: string): Promise<void>;
  query<T>(pk: string, skPrefix?: string): Promise<{ sk: string; value: T }[]>;
}

class DynamoBackend implements Backend {
  private doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });
  constructor(private table: string) {}

  async get<T>(pk: string, sk: string) {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk, sk } }));
    return (out.Item?.value as T | undefined) ?? null;
  }
  async put<T>(pk: string, sk: string, value: T) {
    await this.doc.send(new PutCommand({ TableName: this.table, Item: { pk, sk, value } }));
  }
  async del(pk: string, sk: string) {
    await this.doc.send(new DeleteCommand({ TableName: this.table, Key: { pk, sk } }));
  }
  async query<T>(pk: string, skPrefix?: string) {
    const items: { sk: string; value: T }[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const out = await this.doc.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: skPrefix ? "pk = :pk AND begins_with(sk, :p)" : "pk = :pk",
          ExpressionAttributeValues: skPrefix ? { ":pk": pk, ":p": skPrefix } : { ":pk": pk },
          ExclusiveStartKey,
        }),
      );
      for (const it of out.Items ?? []) items.push({ sk: it.sk as string, value: it.value as T });
      ExclusiveStartKey = out.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }
}

class FileBackend implements Backend {
  private root = path.join(process.cwd(), ".data");
  private enc = (s: string) => Buffer.from(s).toString("base64url");
  private dec = (s: string) => Buffer.from(s, "base64url").toString();
  private file = (pk: string, sk: string) => path.join(this.root, this.enc(pk), `${this.enc(sk)}.json`);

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
    const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(value));
    await fs.rename(tmp, f);
  }
  async del(pk: string, sk: string) {
    await fs.rm(this.file(pk, sk), { force: true });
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
