/*
 * Next 16.5.1's image optimizer statically requires three optional wasm32 packages
 * that npm cannot install on x64 (they declare `cpu: wasm32`). OpenNext's esbuild
 * pass fails on those unresolved requires even though the code path is optional.
 *
 * These stubs make the requires resolvable. Their version is 0.0.0, so the real
 * package's version check rejects them and never treats a stub as a wasm binary.
 * The app disables Next image optimization (`images.unoptimized`), so the wasm
 * backend is not used at runtime.
 */
import fs from "node:fs";
import path from "node:path";

const PACKAGES = [
  "@next/safe-image-optimization-freebsd-wasm",
  "@next/safe-image-optimization-webcontainers-wasm",
  "@next/safe-image-optimization-wasm32",
];

const root = process.cwd();
let created = 0;

for (const name of PACKAGES) {
  const dir = path.join(root, "node_modules", ...name.split("/"));
  if (fs.existsSync(path.join(dir, "package.json"))) continue;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name, version: "0.0.0", main: "index.js" }, null, 2) + "\n",
  );
  fs.writeFileSync(path.join(dir, "index.js"), "module.exports = {};\n");
  created++;
}

console.log(
  created
    ? `[patch-next-image-wasm] created ${created} optional-package stub(s)`
    : "[patch-next-image-wasm] stubs already present",
);
