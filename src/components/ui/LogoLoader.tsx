import clsx from "clsx";
import { LogoMark } from "./LogoMark";

/** Brand loading state: the mark turns into place over a pulse ring. */
export function LogoLoader({
  label = "Loading",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={clsx("flex flex-col items-center justify-center gap-4", className)}
    >
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span
          aria-hidden
          className="animate-logo-ring absolute inset-0 rounded-full border border-pink/50"
        />
        <LogoMark className="logo-animated h-10 w-10 text-fg" />
      </div>
      <div className="text-center">
        <p className="animate-logo-word text-sm font-semibold tracking-tight text-fg">Klarity</p>
        <p className="mono mt-1.5 text-xs text-muted">{label}…</p>
      </div>
    </div>
  );
}
