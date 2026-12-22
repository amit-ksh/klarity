import * as Y from "yjs";
import { diffLines } from "./diff";

/** Shared by the browser and the server: the draft's Markdown as one collaborative text. */
export const textOf = (doc: Y.Doc) => doc.getText("markdown");

export const toBase64 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Replace the one stretch that differs. Right for typing, where a change is in one place. */
export function spliceText(text: Y.Text, next: string) {
  const now = text.toString();
  if (now === next) return;
  let start = 0;
  while (start < now.length && start < next.length && now[start] === next[start]) start++;
  let end = 0;
  while (end < now.length - start && end < next.length - start && now[now.length - 1 - end] === next[next.length - 1 - end]) end++;
  // Never cut an emoji or other surrogate pair in half.
  if (start && /[\uD800-\uDBFF]/.test(now[start - 1])) start--;
  if (end && /[\uDC00-\uDFFF]/.test(now[now.length - end])) end--;
  if (now.length - end > start) text.delete(start, now.length - end - start);
  if (next.length - end > start) text.insert(start, next.slice(start, next.length - end));
}

/** Apply a rewrite line by line, so edits others made elsewhere in the text survive it. */
export function rewriteText(text: Y.Text, next: string) {
  let at = 0;
  for (const part of diffLines(text.toString(), next)) {
    if (part.kind === "removed") text.delete(at, part.text.length);
    else {
      if (part.kind === "added") text.insert(at, part.text);
      at += part.text.length;
    }
  }
}
