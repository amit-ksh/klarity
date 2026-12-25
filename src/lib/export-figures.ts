import "server-only";
import { PDFDocument } from "pdf-lib";
import { embeddedIds, needsRendering, numberEmbeds } from "./embeds";
import { readImage as readStoredImage } from "./files";
import * as repo from "./repo";
import { TableSpecSchema, type TableSpec } from "./schemas";

export type ExportImage = { data: Uint8Array; type: "png" | "jpg"; width: number; height: number; file: string };
export type ExportFigure = {
  label: string;
  title: string;
  caption: string;
  table: TableSpec | null;
  image: ExportImage | null;
};
export type ExportFigures = Map<string, ExportFigure>;

const isPng = (d: Uint8Array) => d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47;
const isJpg = (d: Uint8Array) => d[0] === 0xff && d[1] === 0xd8;

/** Read the image with the library that will embed it, so a broken file is caught here. */
async function readImage(data: Uint8Array, name: string): Promise<ExportImage | null> {
  const type = isPng(data) ? "png" : isJpg(data) ? "jpg" : null;
  if (!type) return null;
  try {
    const doc = await PDFDocument.create();
    const { width, height } = type === "png" ? await doc.embedPng(data) : await doc.embedJpg(data);
    return width && height ? { data, type, width, height, file: `figures/${name}.${type}` } : null;
  } catch {
    return null;
  }
}

/**
 * Collect everything the draft embeds. `rendered` holds pictures the browser drew for
 * figures the server can't draw. Only figures of this project that need one are used.
 */
export async function collectFigures(
  projectId: string,
  markdown: string,
  rendered: Map<string, Uint8Array>,
): Promise<ExportFigures> {
  const all = await repo.listFigures(projectId);
  const labels = numberEmbeds(markdown, all);
  const out: ExportFigures = new Map();
  for (const id of embeddedIds(markdown)) {
    const figure = all.find((f) => f.id === id);
    const label = labels.get(id);
    if (!figure || !label) continue;
    let table: TableSpec | null = null;
    let image: ExportImage | null = null;
    if (figure.kind === "table") {
      try {
        table = TableSpecSchema.parse(JSON.parse(figure.source));
      } catch {
        /* exported as a placeholder */
      }
    } else {
      const data = needsRendering(figure)
        ? rendered.get(id)
        : (await readStoredImage(projectId, id))?.buffer;
      if (data) image = await readImage(new Uint8Array(data), label.toLowerCase().replace(/\s+/g, "-"));
    }
    out.set(id, { label, title: figure.title, caption: figure.caption, table, image });
  }
  return out;
}
