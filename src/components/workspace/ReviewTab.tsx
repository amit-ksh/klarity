"use client";

import { useState } from "react";
import type { ProjectBundle } from "@/lib/schemas";
import { track } from "@/lib/analytics";
import { Button, EmptyState, Markdown, MetaRow, Panel, Tag } from "@/components/ui";
import { statusLabel } from "./status";

export function ReviewTab({
  bundle,
  onRate,
  rating,
}: {
  bundle: ProjectBundle;
  onRate: (rating: "helpful" | "not-helpful") => void;
  rating: boolean;
}) {
  const { review, project } = bundle;
  const [copied, setCopied] = useState(false);

  if (!review) {
    return (
      <EmptyState
        title="No review draft yet"
        description={
          project.status === "awaiting-approval"
            ? "Approve the library to write the citation-backed review."
            : `The review is written after the evidence graph and gaps. Current status: ${statusLabel[project.status]}.`
        }
      />
    );
  }

  async function copy() {
    if (!review) return;
    try {
      await navigator.clipboard.writeText(review.markdown);
      track("review_copied", { variant: review.variant });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tag tone={review.variant === "thematic" ? "mint" : "pink"}>{review.variant}</Tag>
          <Tag tone="outline">{review.engine}</Tag>
          <Tag tone={review.coverage >= 0.6 ? "mint" : review.coverage >= 0.3 ? "acid" : "ember"}>
            coverage {(review.coverage * 100).toFixed(0)}%
          </Tag>
          {review.rating && (
            <Tag tone={review.rating === "helpful" ? "mint" : "ember"}>{review.rating}</Tag>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={review.rating === "helpful" ? "primary" : "secondary"}
            onClick={() => onRate("helpful")}
            loading={rating}
          >
            Helpful
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onRate("not-helpful")}
            loading={rating}
          >
            Not helpful
          </Button>
          <Button size="sm" variant="ghost" onClick={copy}>
            {copied ? "Copied" : "Copy markdown"}
          </Button>
        </div>
      </div>

      <MetaRow
        items={[
          { label: "Variant", value: review.variant },
          { label: "Citations", value: `${review.citedPaperIds.length} papers` },
          { label: "Written", value: new Date(review.writtenAt).toLocaleTimeString() },
          { label: "Engine", value: review.engine },
        ]}
      />

      <Panel title="Draft review" subtitle="Citation-backed · markdown export">
        <article className="max-w-3xl">
          <Markdown markdown={review.markdown} />
        </article>
      </Panel>
    </div>
  );
}
