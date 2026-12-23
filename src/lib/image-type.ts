/** Work out an image's type from its bytes. The type a browser sends is only a claim. */
export function imageType(bytes: Uint8Array): string | null {
  const starts = (signature: number[], at = 0) => signature.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return startsWithSvg(new TextDecoder().decode(bytes.subarray(0, 4096))) ? "image/svg+xml" : null;
}

/**
 * SVG is text: an XML declaration, comments and a doctype may come before the root element.
 * Steps through them one by one, because a single pattern for all of it can be made to run for ages.
 */
function startsWithSvg(text: string): boolean {
  let at = 0;
  for (;;) {
    while (at < text.length && /[\s\uFEFF]/.test(text[at])) at++;
    let end: number;
    if (text.startsWith("<?", at)) end = text.indexOf("?>", at) + 2;
    else if (text.startsWith("<!--", at)) end = text.indexOf("-->", at) + 3;
    else if (/^<!doctype/i.test(text.slice(at, at + 9))) {
      // Its own declarations stand in square brackets and contain ">" too.
      const close = text.indexOf(">", at);
      const open = text.indexOf("[", at);
      end = open !== -1 && open < close ? text.indexOf(">", text.indexOf("]", open)) + 1 : close + 1;
    } else return /^<svg[\s>]/i.test(text.slice(at, at + 5));
    if (end <= at) return false; // never closed
    at = end;
  }
}
