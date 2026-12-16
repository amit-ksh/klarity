import clsx from "clsx";
import { LogoMark } from "./LogoMark";

/** Mark + bold geometric wordmark with a pink full stop. `dark` = dark text, for light backgrounds. */
export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <LogoMark className={dark ? "text-ink" : "text-white"} />
      <span
        className={clsx(
          "text-xl font-bold tracking-[-0.04em]",
          dark ? "text-ink" : "text-fg",
        )}
      >
        Klarity<span className="text-pink">.</span>
      </span>
    </span>
  );
}
