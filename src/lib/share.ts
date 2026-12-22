import "server-only";
import * as repo from "./repo";
import type { SharedComment, SharedProject } from "./schemas";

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
    dataset: bundle.dataset,
    comments: bundle.comments.map(stripAuthorId),
    integrity: bundle.integrity,
  };
}
