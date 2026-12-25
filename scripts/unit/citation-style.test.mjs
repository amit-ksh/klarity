import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./setup.mjs";

const { formatReference, plainCitations, resolveReferences, styleDraft, readMark, MARK, CITATION_STYLES } = await app("lib/citation-style");
const paper = (id, title, year, authors, venue = "Brain") => ({ id, title, year, authors, venue, url: `https://doi.org/${id}` });
const papers = [
  paper("a", "Zebra studies", 2024, ["Jane Q. Doe", "Sam Lee"]),
  paper("b", "Apple studies", 2024, ["Jane Q. Doe", "Sam Lee"]),
  paper("c", "Plastics in mice", 2020, ["Ludwig van Beethoven", "Ann Kim", "Bo Xu", "Cy Fox"]),
  paper("d", "Global report", 2019, ["World Health Organization"], null),
  paper("e", "Never cited", 2001, ["No Body"]),
];
const refs = papers.map((p, i) => ({ n: i + 1, paperId: p.id }));
const list = papers.map((p, i) => `${i + 1}. ${p.authors[0]} (${p.year}). *${p.title}*.`).join("\n");
const draft = (body) => `# T\n\n${body}\n\n## References\n\n${list}`;
const body = (text, style) => plainCitations(styleDraft(draft(text), refs, papers, style).markdown).split("\n")[2];
const references = (text, style) => plainCitations(styleDraft(draft(text), refs, papers, style).markdown).split("## References")[1].trim();

test("in-text citations", () => {
  assert.equal(body("Seen before [3].", "apa"), "Seen before (van Beethoven et al., 2020).");
  assert.equal(body("Seen [1] and [2].", "apa"), "Seen (Doe & Lee, 2024b) and (Doe & Lee, 2024a).");
  assert.equal(body("Seen [3, 4].", "harvard"), "Seen (van Beethoven et al., 2020; World Health Organization, 2019).");
  assert.equal(body("Seen [3].", "chicago"), "Seen (van Beethoven et al. 2020).");
  assert.equal(body("Seen [1].", "mla"), "Seen (Doe and Lee).");
  assert.equal(body("Seen [1] or [2].", "mla"), "Seen (Doe and Lee, “Zebra studies”) or (Doe and Lee, “Apple studies”).");
  assert.equal(body("As van Beethoven et al. [3] found, yes.", "apa"), "As van Beethoven et al. (2020) found, yes.");
  assert.equal(body("First [4], then [1][2][4].", "ieee"), "First [1], then [1]–[3].");
  assert.equal(body("First [4], then [1, 3].", "vancouver"), "First (1), then (2,3).");
  assert.equal(body("Known [4]. Again [1-3], maybe.", "ama"), "Known.1 Again,2–4 maybe.");
});

test("text that isn't a citation is left alone", () => {
  assert.equal(body("A [1](https://x.y) link and [99].", "apa"), "A [1](https://x.y) link and [99].");
  assert.equal(body("Mixed [3, 99].", "apa"), "Mixed (van Beethoven et al., 2020) [99].");
  assert.equal(body("![x](figure:abc)", "apa"), "![x](figure:abc)");
});

test("reference lists", () => {
  const apa = references("See [1], [2], [3], [4].", "apa").split("\n\n");
  assert.deepEqual(apa.map((l) => l.slice(0, 12)), ["Doe, J. Q., ", "Doe, J. Q., ", "van Beethove", "World Health"]);
  assert.equal(apa[0], "Doe, J. Q., & Lee, S. (2024a). Apple studies. *Brain*. https://doi.org/b");
  const ieee = references("See [4] then [1].", "ieee").split("\n");
  assert.equal(ieee[0], "1. World Health Organization, “Global report,” 2019. [Online]. Available: https://doi.org/d");
  assert.equal(ieee[1], "2. J. Q. Doe and S. Lee, “Zebra studies,” *Brain*, 2024. [Online]. Available: https://doi.org/a");
  assert.ok(!/2024[ab]/.test(references("See [1] and [2].", "nature")), "numbered styles have no year letters");
  assert.ok(!references("See [1].", "apa").includes("Never cited"), "only cited works are listed");
  assert.equal(formatReference(papers[2], "vancouver"), "van Beethoven L, Kim A, Xu B, Fox C. Plastics in mice. Brain. 2020. Available from: https://doi.org/c");
});

test("missing details never leave broken punctuation", () => {
  const bare = { ...paper("x", "Is it true?", null, [], null), url: null };
  for (const style of CITATION_STYLES) {
    const text = formatReference(bare, style);
    assert.ok(!/\.\.|\s[.,]|undefined|null|\(\)|^\W?[.,]/.test(text), `${style}: ${text}`);
    assert.ok(text.includes("Is it true?") && text.includes("n.d."), `${style}: ${text}`);
  }
});

test("the draft's own list decides what a number means", () => {
  const shifted = [papers[4], ...papers.slice(0, 4)]; // the library was re-sorted later
  const found = resolveReferences(draft("x"), undefined, shifted);
  assert.equal(found.find((r) => r.n === 1).paperId, "a");
  assert.deepEqual(resolveReferences("no list", [{ n: 7, paperId: "c" }], papers), [{ n: 7, paperId: "c" }]);
});

test("references outside the library are kept", () => {
  const text = `Seen [1] and [9].\n\n## References\n\n1. X. *Zebra studies*.\n9. Someone (1999). *Lost book*.\n\n## Appendix\n\nMore [1].`;
  const out = plainCitations(styleDraft(text, resolveReferences(text, undefined, papers), papers, "apa").markdown);
  assert.ok(out.includes("[9] Someone (1999). *Lost book*.") && out.includes("and [9].") && out.endsWith("More (Doe & Lee, 2024)."), out);
});

test("marks keep the original number, and no style changes nothing", () => {
  const styled = styleDraft(draft("Seen [4] and [1]."), refs, papers, "nature").markdown;
  const marks = [...styled.matchAll(MARK)].map((m) => readMark(m[0]));
  assert.deepEqual(marks.map((m) => [m.n, m.text, m.superscript]), [[4, "1", true], [1, "2", true]]);
  const text = draft("Seen [1].");
  assert.equal(styleDraft(text, refs, papers, null).markdown, text);
  const { block } = styleDraft(text, refs, papers, "apa");
  assert.equal(plainCitations(block("Seen [1].")), "Seen (Doe & Lee, 2024).");
  assert.ok(block(list).startsWith("Doe, J. Q., & Lee, S. (2024)."), "the list block is replaced as a whole");
});
