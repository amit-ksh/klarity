import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./setup.mjs";

const { parseBibtex, parseRis } = await app("lib/citations");
const { imageType } = await app("lib/image-type");
const bytes = (text) => new TextEncoder().encode(text);
const fast = (label, fn) => {
  const start = performance.now();
  fn();
  const ms = performance.now() - start;
  // Read again and again, these would take minutes. The margin is for busy computers.
  assert.ok(ms < 6000, `${label} took ${Math.round(ms)} ms`);
};

test("BibTeX: nested braces, quotes, numbers and broken entries", () => {
  const refs = parseBibtex(`% a comment
@string{nat = "Nature"}
@article{one, title = {The {RNA} world, {revisited}}, author = "Doe, Jane and  Van {Dyke}, Al", year = 2020, doi={10.1/x}}
@book{two,
  title = "A {"}quoted{"} title",
  author = {WHO},
  year = {c. 1999},
  publisher = {Press}
}
@article{bad, title = {never closed,
@misc{three,
  Title = {Fine again},
  URL = {https://example.org}
}`);
  assert.deepEqual(refs.map((r) => r.title), ["The RNA world, revisited", 'A "quoted" title', "Fine again"]);
  assert.deepEqual([refs[0].authors, refs[0].year, refs[0].url], [["Jane Doe", "Al Van Dyke"], 2020, "https://doi.org/10.1/x"]);
  assert.deepEqual([refs[1].year, refs[1].venue, refs[2].url], [1999, "Press", "https://example.org"]);
  assert.deepEqual(parseBibtex("name@example.org, no entries"), []);
});

test("RIS, with odd tags", () => {
  const [ref] = parseRis("TY  - JOUR\nTI  - A title\nAU  - Doe, Jane\nAU  - Roe, R\nPY  - 2021/03\nDO  - 10.1/y\nER  - ");
  assert.deepEqual([ref.title, ref.authors, ref.year, ref.url], ["A title", ["Jane Doe", "R Roe"], 2021, "https://doi.org/10.1/y"]);
});

test("input made to be slow is read quickly", () => {
  const n = 500_000;
  const fill = (s) => s.repeat(Math.ceil(n / s.length));
  for (const text of [`@0{{${fill(" ")}`, `@0{{+,${fill("\n")}`, `@a{k, ${fill("0={{a")}`, `@a{k, ${fill("0")}`, fill("@a{k,t={"), fill("\n@a{k,t={"), fill("@"), `@a{k, title={x}, author={${fill(" ")}}}`, `@a{k, author={a${" ".repeat(40_000)}b}, title={x}}`]) {
    fast(JSON.stringify(text.slice(0, 20)), () => parseBibtex(text));
  }
  fast("RIS", () => parseRis(`TI${fill(" ")}`));
  fast("RIS authors", () => parseRis(`TI  - x\n${fill("AU  - a\n")}`));
  fast("SVG", () => imageType(bytes(`<!doctype[${"][".repeat(2000)}`)));
});

test("SVG with a prologue is recognised, other text is not", () => {
  const ok = ["<svg></svg>", "\uFEFF <?xml version='1.0'?>\n<!-- a > b -->\n<svg xmlns=''>", '<!DOCTYPE svg PUBLIC "-//W3C//DTD" "x.dtd"><svg >', '<!DOCTYPE svg [<!ENTITY a "b">]><svg>'];
  for (const text of ok) assert.equal(imageType(bytes(text)), "image/svg+xml", text);
  for (const text of ["", "<html><svg>", "<svgx>", "<!-- open <svg>", "<!doctype svg [ <svg>", "hello <svg>"]) assert.equal(imageType(bytes(text)), null, text);
});
