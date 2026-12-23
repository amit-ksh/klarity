import clsx from "clsx";

/** First stop for the keyboard on every page: past the navigation, to the content. */
export function SkipLink({ to = "main", className }: { to?: string; className?: string }) {
  return (
    <a
      href={`#${to}`}
      className={clsx(
        "sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:bg-pink focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink",
        className,
      )}
    >
      Skip to content
    </a>
  );
}
