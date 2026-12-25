"use client";

import { createRoot } from "react-dom/client";
import { embeddedIds, needsRendering } from "@/lib/embeds";
import type { DatasetAnalysis, Figure } from "@/lib/schemas";
import { FigureView } from "./FigureView";

const WIDTH = 720;
const SCALE = 2; // sharp at print size
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The picture could not be read"));
    img.src = src;
  });
}

type Piece = { img: HTMLImageElement; width: number; height: number };

function naturalSize(svg: SVGSVGElement) {
  const box = svg.viewBox.baseVal;
  const rect = svg.getBoundingClientRect();
  return { width: box?.width || rect.width || 640, height: box?.height || rect.height || 400 };
}

/** An SVG at the given scale, detached from page styles it can't use. */
async function svgPiece(svg: SVGSVGElement, scale: number): Promise<Piece> {
  const natural = naturalSize(svg);
  const width = natural.width * scale;
  const height = natural.height * scale;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  copy.removeAttribute("style");
  copy.removeAttribute("class");
  const text = new XMLSerializer().serializeToString(copy);
  return { img: await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`), width, height };
}

function paint(pieces: Piece[], arrowAfter: number | null): Promise<Blob> {
  const gap = 24;
  const arrow = 56;
  const pad = 12;
  const width =
    pieces.reduce((sum, p) => sum + p.width, 0) + gap * (pieces.length - 1) + (arrowAfter ? arrow : 0) + pad * 2;
  const height = Math.max(...pieces.map((p) => p.height)) + pad * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the figure");
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  let x = pad;
  pieces.forEach((piece, i) => {
    ctx.drawImage(piece.img, x, (height - piece.height) / 2, piece.width, piece.height);
    x += piece.width + gap;
    if (i + 1 === arrowAfter) {
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - gap / 2, height / 2);
      ctx.lineTo(x + arrow - gap, height / 2);
      ctx.lineTo(x + arrow - gap - 8, height / 2 - 5);
      ctx.moveTo(x + arrow - gap, height / 2);
      ctx.lineTo(x + arrow - gap - 8, height / 2 + 5);
      ctx.stroke();
      x += arrow;
    }
  });
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not draw the figure"))), "image/png"),
  );
}

/** Draw a figure on white, in print colours, as a PNG. */
export async function renderFigurePng(
  figure: Figure,
  projectId: string,
  dataset: DatasetAnalysis | null,
): Promise<Blob> {
  if (figure.kind === "image") {
    const img = await loadImage(`/api/projects/${projectId}/figures/${figure.id}/image`);
    const natural = img.naturalWidth || WIDTH;
    const width = Math.min(WIDTH, Math.max(natural, figure.mime === "image/svg+xml" ? WIDTH : 0));
    return paint([{ img, width, height: (width * (img.naturalHeight || natural)) / natural }], null);
  }

  // Off screen but laid out, because the drawing libraries measure text.
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDTH}px`;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    root.render(<FigureView figure={figure} projectId={projectId} dataset={dataset} print />);
    let previous = "";
    for (let i = 0; i < 100; i++) {
      await wait(100);
      if (host.querySelector('[role="alert"]')) throw new Error(host.textContent ?? "Could not draw the figure");
      const svgs = [...host.querySelectorAll("svg")];
      const now = svgs.map((s) => s.childElementCount && s.innerHTML.length).join();
      // Done when every drawing has content and has stopped changing.
      if (svgs.length && svgs.every((s) => s.childElementCount) && now === previous) break;
      previous = now;
    }
    const svgs = [...host.querySelectorAll("svg")];
    if (!svgs.length) throw new Error("There is nothing to draw yet");
    // One scale for every part, so bonds and letters match across a reaction. Small
    // drawings grow a little; blowing them up to the page width looks crude.
    const total = svgs.reduce((sum, s) => sum + naturalSize(s).width, 0);
    const scale = Math.min(1.25, (WIDTH - 24 * svgs.length) / total);
    const pieces = await Promise.all(svgs.map((s) => svgPiece(s, scale)));
    const reaction = figure.kind === "molecule" && figure.source.includes(">>");
    const reactants = reaction ? figure.source.split(">>")[0].split(">")[0].split(".").filter(Boolean).length : null;
    return await paint(pieces, reactants);
  } finally {
    root.unmount();
    host.remove();
  }
}

export type ExportFormat = "docx" | "pdf" | "tex" | "md" | "jats";

/** Export the draft with its figures. Returns the titles of any that could not be drawn. */
export async function exportDraft({
  projectId,
  format,
  markdown,
  figures,
  dataset,
}: {
  projectId: string;
  format: ExportFormat;
  markdown: string;
  figures: Figure[];
  dataset: DatasetAnalysis | null;
}): Promise<string[]> {
  const failed: string[] = [];
  const form = new FormData();
  form.set("format", format); // keeps the form valid when there is nothing to draw
  for (const id of embeddedIds(markdown)) {
    const figure = figures.find((f) => f.id === id);
    if (!figure || !needsRendering(figure)) continue;
    try {
      form.set(id, await renderFigurePng(figure, projectId, dataset), `${id}.png`);
    } catch {
      failed.push(figure.title);
    }
  }
  const res = await fetch(`/api/projects/${projectId}/export?format=${format}`, { method: "POST", body: form });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "The export failed. Try again.");
  }
  const name = res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `draft.${format}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
  return failed;
}
