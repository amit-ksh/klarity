import clsx from "clsx";
import type { ReactNode } from "react";

export interface MetaItem {
  label: ReactNode;
  value: ReactNode;
}

export interface MetaRowProps {
  items: MetaItem[];
  className?: string;
}

/** Label/value pairs separated by vertical hairlines — the specimen data row. */
export function MetaRow({ items, className }: MetaRowProps) {
  return (
    <dl className={clsx("flex flex-wrap items-stretch", className)}>
      {items.map((item, i) => (
        <div
          key={typeof item.label === "string" ? item.label : i}
          className={clsx(
            "min-w-0 pr-5",
            i > 0 && "border-l border-line pl-5",
            i === 0 && "pl-0",
          )}
        >
          <dt className="break-words text-[13px] leading-5 text-fg">{item.label}</dt>
          <dd className="break-words text-[13px] leading-5 text-muted">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
