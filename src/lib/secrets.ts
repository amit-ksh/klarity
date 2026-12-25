import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** Encryption for other services' credentials. Needs KLARITY_SECRET; without it they can't be stored. */
const secret = () => process.env.KLARITY_SECRET ?? "";
export const canStoreSecrets = () => secret().length >= 32;

const key = () => {
  if (!canStoreSecrets()) throw new Error("KLARITY_SECRET must have at least 32 characters");
  return createHash("sha256").update(`klarity-credentials:${secret()}`).digest();
};

/** `context` ties the value to its owner, so a copied row can't be read as someone else's. */
export function encrypt(value: unknown, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

export function decrypt<T>(sealed: string, context: string): T {
  const raw = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12)).setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as T;
}
