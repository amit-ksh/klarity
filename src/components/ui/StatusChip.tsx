import clsx from "clsx";
import { Tag, type TagTone } from "./Tag";

const dots: Record<TagTone, string> = {
  acid: "bg-acid",
  mint: "bg-mint",
  lilac: "bg-lilac",
  pink: "bg-pink",
  ember: "bg-ember",
  neutral: "bg-muted",
  outline: "bg-muted",
};

export interface StatusChipProps {
  /** the workflow step, e.g. "Evidence graph" */
  label: string;
  /** the trailing detail, e.g. "Done 1m ago" */
  meta?: string;
  /** the tag shown in the overlapping corner */
  tag?: string;
  tone?: TagTone;
  className?: string;
}

/**
 * Floating status row for the live pipeline trace, e.g.
 * "Discharge simulation · Done 2m ago" with a specimen tag on its corner.
 */
export function StatusChip({ label, meta, tag, tone = "mint", className }: StatusChipProps) {
  return (
    <div className={clsx("panel relative flex items-center gap-3 px-3 py-2 pr-14", className)}>
      <span aria-hidden className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", dots[tone])} />
      <div className="min-w-0">
        <p className="truncate text-xs leading-5 text-fg">{label}</p>
        {meta && <p className="truncate text-[11px] leading-4 text-muted">{meta}</p>}
      </div>
      <Tag tone={tone} className="absolute -top-2 right-2">
        {tag ?? meta ?? label}
      </Tag>
    </div>
  );
}
