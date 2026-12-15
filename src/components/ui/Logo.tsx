import clsx from "clsx";

/** Three blurred orbs + wordmark (inspired by the reRelay mark). */
export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-3", className)}>
      <span className="relative inline-block h-7 w-7" aria-hidden>
        <span className="orb absolute left-0 top-0 h-3.5 w-3 rounded-[40%]" />
        <span className="orb absolute right-0 top-0 h-3.5 w-3.5" />
        <span
          className="absolute bottom-0 right-0.5 h-3 w-3.5 rounded-full blur-[3px]"
          style={{ background: "linear-gradient(135deg, var(--color-ember), var(--color-blood) 55%, var(--color-violet))" }}
        />
      </span>
      <span className={clsx("text-xl font-semibold tracking-tight", dark ? "text-ink" : "text-fg")}>Klarity</span>
    </span>
  );
}
