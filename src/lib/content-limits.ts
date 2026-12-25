import "server-only";
import { NextResponse } from "next/server";
import { countRows } from "./repo";

/**
 * Everything in a project is loaded together when it opens, and storage costs money, so
 * each kind of content has a ceiling far above real use.
 */
const MAX = {
  notes: { prefix: "NOTE#", max: 500 },
  comments: { prefix: "COMMENT#", max: 2_000 },
  annotations: { prefix: "ANNOTATION#", max: 2_000 },
  figures: { prefix: "FIGURE#", max: 100 },
} as const;

/** Returns the response to send when a project can't hold more of something. */
export async function contentLimit(projectId: string, kind: keyof typeof MAX): Promise<NextResponse | null> {
  const { prefix, max } = MAX[kind];
  if ((await countRows(projectId, prefix)) < max) return null;
  return NextResponse.json(
    { error: `A project holds up to ${max} ${kind}. Delete some you no longer need.`, code: "content_limit" },
    { status: 409 },
  );
}

/** A thesis fits; a file made to keep the server busy doesn't. */
export const MAX_PDF_PAGES = 600;
/** Characters kept per page. A table item holds 400 KB. */
export const MAX_PAGE_CHARS = 100_000;
