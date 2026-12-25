import type { Figure } from "./schemas";

/**
 * Figures, tables and images inside a draft. An embed is a line of its own:
 *
 *   ![Study flow](figure:fig_abc123)
 *
 * The id is what counts. Title, caption and number always come from the figure and
 * its position, so editing a figure or moving the line never leaves stale text behind.
 */
const EMBED = /^!\[([^\]]*)\]\(figure:([\w-]+)\)$/;

export function parseEmbed(line: string): { title: string; id: string } | null {
  const match = line.trim().match(EMBED);
  return match ? { title: match[1], id: match[2] } : null;
}

export const embedLine = (figure: Pick<Figure, "id" | "title">) =>
  `![${figure.title.replace(/[[\]\s]+/g, " ").trim()}](figure:${figure.id})`;

/** Ids in reading order, each once. */
export function embeddedIds(markdown: string | null | undefined): string[] {
  const ids = (markdown ?? "").split("\n").map((line) => parseEmbed(line)?.id);
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

/** "Figure 1", "Table 1"…: numbered by position, counting tables separately. */
export function numberEmbeds(
  markdown: string | null | undefined,
  figures: Pick<Figure, "id" | "kind">[],
): Map<string, string> {
  const kinds = new Map(figures.map((f) => [f.id, f.kind]));
  const labels = new Map<string, string>();
  let figureCount = 0;
  let tableCount = 0;
  for (const id of embeddedIds(markdown)) {
    const kind = kinds.get(id);
    if (kind) labels.set(id, kind === "table" ? `Table ${++tableCount}` : `Figure ${++figureCount}`);
  }
  return labels;
}

/** "Figure 1. Title", or the title alone for a figure that is not in the text. */
export const figureHeading = (label: string | undefined, title: string) => (label ? `${label}. ${title}` : title);

/** Kinds that only a browser can draw, and image types Word and PDF can't hold. */
export const needsRendering = (figure: Pick<Figure, "kind" | "mime">) =>
  figure.kind === "image"
    ? figure.mime !== "image/png" && figure.mime !== "image/jpeg"
    : figure.kind !== "table";
