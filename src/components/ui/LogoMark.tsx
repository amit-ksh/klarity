import clsx from "clsx";

/** Crisp sidebar/app mark: dark tile with the Klarity pink orb. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-ink",
        className,
      )}
    >
      <span className="h-3.5 w-3.5 rounded-full bg-pink" />
      <span className="absolute left-[8px] top-[6px] h-1 w-1 rounded-full bg-white/80" />
    </span>
  );
}
