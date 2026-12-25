export type DiffPart = { kind: "same" | "added" | "removed"; text: string };

/** Longest-common-subsequence diff. Inputs past `limit` cells are reported as fully replaced. */
function diffTokens(before: string[], after: string[], limit = 4_000_000): DiffPart[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  const a = before.slice(start, before.length - end);
  const b = after.slice(start, after.length - end);
  const part = (kind: DiffPart["kind"]) => (text: string) => ({ kind, text });
  const middle: DiffPart[] = [];
  if (a.length * b.length > limit) {
    middle.push(...a.map(part("removed")), ...b.map(part("added")));
  } else {
    const w = b.length + 1;
    const lcs = new Uint32Array((a.length + 1) * w);
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        lcs[i * w + j] =
          a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        middle.push({ kind: "same", text: a[i++] });
        j++;
      } else if (i < a.length && (j >= b.length || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) {
        middle.push({ kind: "removed", text: a[i++] });
      } else middle.push({ kind: "added", text: b[j++] });
    }
  }
  return [
    ...before.slice(0, start).map(part("same")),
    ...middle,
    ...before.slice(before.length - end).map(part("same")),
  ];
}

/** Line by line, keeping line breaks, so that joining the parts rebuilds either text exactly. */
export const diffLines = (before: string, after: string): DiffPart[] =>
  diffTokens(before.match(/[^\n]*\n|[^\n]+$/g) ?? [], after.match(/[^\n]*\n|[^\n]+$/g) ?? []);

const paragraphs = (markdown: string) =>
  markdown
    .replace(/\r\n/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export const diffWords = (before: string, after: string): DiffPart[] =>
  diffTokens(before.split(/(\s+)/), after.split(/(\s+)/));

/** A changed paragraph, with word-level parts when one paragraph replaced another. */
export type DiffBlock = { kind: DiffPart["kind"] | "changed"; parts: DiffPart[] };

/** Compare two drafts paragraph by paragraph. */
export function diffDrafts(before: string, after: string): DiffBlock[] {
  const parts = diffTokens(paragraphs(before), paragraphs(after));
  const out: DiffBlock[] = [];
  for (let i = 0; i < parts.length; ) {
    if (parts[i].kind === "same") {
      out.push({ kind: "same", parts: [parts[i++]] });
      continue;
    }
    const removed: string[] = [];
    const added: string[] = [];
    for (; i < parts.length && parts[i].kind !== "same"; i++)
      (parts[i].kind === "removed" ? removed : added).push(parts[i].text);
    for (let k = 0; k < Math.max(removed.length, added.length); k++) {
      if (k < removed.length && k < added.length)
        out.push({ kind: "changed", parts: diffWords(removed[k], added[k]) });
      else if (k < removed.length) out.push({ kind: "removed", parts: [{ kind: "removed", text: removed[k] }] });
      else out.push({ kind: "added", parts: [{ kind: "added", text: added[k] }] });
    }
  }
  return out;
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Whether a passage quoted from the rendered draft is gone from its markdown. Math renders
 * to different characters than its source, so a miss there proves nothing: report false.
 * `shown` holds other renderings the quote may come from, such as each citation style.
 */
export function quoteIsGone(markdown: string, quote: string, shown: string[] = []) {
  const holds = (text: string) => letters(text.replace(/\]\([^)]*\)/g, "]")).includes(letters(quote));
  return ![markdown, ...shown].some(holds) && !markdown.includes("$");
}
