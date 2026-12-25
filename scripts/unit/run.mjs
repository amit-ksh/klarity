/* Unit tests for server modules, without a build or a server: npm run test:unit */
import { readdirSync } from "node:fs";
import { run } from "node:test";
import { spec } from "node:test/reporters";

const files = readdirSync(import.meta.dirname)
  .filter((f) => f.endsWith(".test.mjs"))
  .map((f) => `${import.meta.dirname}/${f}`);
run({ files, concurrency: true })
  .on("test:fail", () => (process.exitCode = 1))
  .compose(spec)
  .pipe(process.stdout);
