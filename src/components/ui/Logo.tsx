import clsx from "clsx";
import { LogoMark } from "./LogoMark";

/** Mark + wordmark. `dark` = dark text, for light backgrounds. */
export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)}>
      <LogoMark className="h-7 w-7" />
      <span
        className={clsx(
          "text-xl font-semibold tracking-[-0.03em]",
          dark ? "text-ink" : "text-fg",
        )}
      >
        Klarity
      </span>
    </span>
  );
}
