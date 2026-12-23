import "server-only";
import { NextResponse } from "next/server";
import * as repo from "./repo";
import { ChartSpecSchema, type DatasetAnalysis, type Figure, type SharedComment, type SharedProject } from "./schemas";
import { periodEnd, use } from "./usage";

export const stripAuthorId = (comment: SharedComment): SharedComment => ({
  id: comment.id,
  projectId: comment.projectId,
  target: comment.target,
  targetId: comment.targetId,
  authorName: comment.authorName,
  body: comment.body,
  quote: comment.quote ?? null,
  createdAt: comment.createdAt,
  parentId: comment.parentId,
  editedAt: comment.editedAt,
  resolvedAt: comment.resolvedAt,
  resolvedBy: null, // a name here can be a member's email address
});

/** Editor names can be email addresses, so they stay inside the workspace. */
export const publicDraft = <T extends { editedBy?: string }>({ editedBy: _private, ...draft }: T) => draft;

/**
 * A link shows charts, not the data behind them: only the columns that shared charts draw
 * are sent, and nothing at all when no chart reads the dataset.
 */
export function sharedDataset(dataset: DatasetAnalysis | null, figures: Figure[]): DatasetAnalysis | null {
  if (!dataset) return null;
  const drawn = new Set<string>();
  for (const figure of figures) {
    if (figure.kind !== "chart") continue;
    try {
      const spec = ChartSpecSchema.safeParse(JSON.parse(figure.source));
      if (spec.success && !spec.data.rows?.length) drawn.add(spec.data.x).add(spec.data.y);
    } catch {
      /* a chart that can't be read can't be drawn either */
    }
  }
  if (!drawn.size) return null;
  const rows = (dataset.sample ?? dataset.preview).map((row) =>
    Object.fromEntries(Object.entries(row).filter(([column]) => drawn.has(column))),
  );
  return { filename: "", rows: rows.length, columns: [], numeric: [], correlations: [], preview: [], sample: rows, createdAt: "" };
}

/**
 * Build the read-only public view for a share token.
 * Deliberately excludes private workspace data: notes, memory, monitor state,
 * screening trail, pipeline log, insights and account ids.
 */
export async function getSharedProject(token: string): Promise<SharedProject | null> {
  if (!token || token.length < 16) return null;
  const share = await repo.getShareLink(token);
  if (!share) return null;
  const bundle = await repo.getBundle(share.projectId);
  if (!bundle) return null;

  return {
    share: {
      permission: share.permission,
      allowComments: share.allowComments,
      createdAt: share.createdAt,
    },
    project: {
      title: bundle.project.title,
      question: bundle.project.question,
      status: bundle.project.status,
      updatedAt: bundle.project.updatedAt,
      citationStyle: bundle.project.citationStyle ?? null,
    },
    papers: bundle.papers,
    review: bundle.review && publicDraft(bundle.review),
    manuscript: bundle.manuscript && publicDraft(bundle.manuscript),
    figures: bundle.figures,
    graph: bundle.graph,
    gaps: bundle.gaps,
    dataset: sharedDataset(bundle.dataset, bundle.figures),
    comments: bundle.comments.map(stripAuthorId),
    integrity: bundle.integrity,
  };
}

/** Guests have no account, so what they write is limited per link. Bursts are limited per address elsewhere. */
const GUEST_DAILY = { comments: 100, edits: 300 } as const;

/** Count one guest action. Returns the response to send when the link has had enough for today. */
export async function guestLimit(token: string, what: keyof typeof GUEST_DAILY): Promise<NextResponse | null> {
  if (await use(`share-${token}`, what, "day", GUEST_DAILY[what])) return null;
  return NextResponse.json(
    { error: `This link has reached today's limit of ${GUEST_DAILY[what]} ${what}. Try again tomorrow.` },
    { status: 429, headers: { "Retry-After": String(Math.ceil((periodEnd("day").getTime() - Date.now()) / 1000)) } },
  );
}
