/*
 * Lets Node run the app's server modules directly: resolves "@/…" and extensionless
 * imports, and swaps the store for an in-memory one that counts what it is asked for.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = fileURLToPath(new URL("../../src/", import.meta.url));

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    if (/^next\/[a-z]+$/.test(specifier)) return next(`${specifier}.js`, context);
    const file = specifier.startsWith("@/")
      ? src + specifier.slice(2)
      : specifier.startsWith(".") && context.parentURL?.startsWith(pathToFileURL(src).href)
        ? fileURLToPath(new URL(specifier, context.parentURL))
        : null;
    for (const end of file ? [".ts", "/index.ts"] : []) {
      if (existsSync(file + end)) return { url: pathToFileURL(file + end).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

export class MemoryStore {
  items = new Map();
  reads = [];
  key = (pk, sk) => `${pk}\u0000${sk}`;
  rows = (pk, prefix = "") =>
    [...this.items.keys()]
      .map((k) => k.split("\u0000"))
      .filter(([p, sk]) => p === pk && sk.startsWith(prefix))
      .map(([, sk]) => sk)
      .sort();
  async get(pk, sk) {
    this.reads.push(`get ${pk} ${sk}`);
    return structuredClone(this.items.get(this.key(pk, sk))) ?? null;
  }
  async put(pk, sk, value) {
    this.items.set(this.key(pk, sk), structuredClone(value));
  }
  async del(pk, sk) {
    this.items.delete(this.key(pk, sk));
  }
  async create(pk, sk, value) {
    if (this.items.has(this.key(pk, sk))) return false;
    await this.put(pk, sk, value);
    return true;
  }
  async take(pk, sk) {
    const value = await this.get(pk, sk);
    await this.del(pk, sk);
    return value;
  }
  async query(pk, prefix) {
    this.reads.push(`query ${pk} ${prefix ?? ""}`);
    return this.rows(pk, prefix).map((sk) => ({ sk, value: structuredClone(this.items.get(this.key(pk, sk))) }));
  }
  async count(pk, prefix) {
    this.reads.push(`count ${pk} ${prefix}`);
    return this.rows(pk, prefix).length;
  }
  async incr(pk, sk, fields) {
    const value = { ...(await this.get(pk, sk)) };
    for (const [k, n] of Object.entries(fields)) value[k] = (value[k] ?? 0) + n;
    await this.put(pk, sk, value);
    return value;
  }
  async bump(pk, sk, by, { limit } = {}) {
    const n = (this.items.get(this.key(pk, sk))?.n ?? 0) + by;
    if (limit !== undefined && n > limit) return null;
    this.items.set(this.key(pk, sk), { n });
    return n;
  }
  async counter(pk, sk) {
    return this.items.get(this.key(pk, sk))?.n ?? 0;
  }
}

export const store = new MemoryStore();
globalThis.__klarityStore = store;
/** Import an app module, e.g. `app("lib/repo")`. */
export const app = (module) => import(pathToFileURL(`${src}${module}.ts`).href);
