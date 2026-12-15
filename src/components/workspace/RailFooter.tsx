"use client";

import { UserButton } from "@clerk/nextjs";
import clsx from "clsx";
import Link from "next/link";

export function RailFooter({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="mt-3 w-full border-t border-ink/10 pt-3">
      <div className="flex items-center gap-2 px-2 py-1.5">
        <UserButton
          appearance={{ elements: { avatarBox: "h-7 w-7", userButtonBox: "gap-2" } }}
        />
        <Link
          href="/profile"
          className={clsx(
            "min-w-0 flex-1 truncate text-xs text-ink/65 transition-colors hover:text-ink",
            collapsed ? "hidden" : "hidden lg:block",
          )}
        >
          Profile
        </Link>
      </div>
      <Link
        href="/settings"
        title="Settings"
        className="flex items-center gap-2 px-2 py-1.5 text-xs text-ink/65 transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <circle cx="8" cy="8" r="2.2" />
            <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" />
          </svg>
        </span>
        <span className={collapsed ? "hidden" : "hidden lg:block"}>Settings</span>
      </Link>
    </div>
  );
}
