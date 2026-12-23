"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initialsFor, useAuthUser } from "@/components/auth/AuthProvider";
import { Notifications } from "./Notifications";

export function RailFooter({ collapsed = false }: { collapsed?: boolean }) {
  const router = useRouter();
  const { user, avatar, signOut } = useAuthUser();

  async function endSession() {
    await signOut();
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="mt-3 w-full border-t border-ink/10 pt-3 pb-0">
      <Notifications collapsed={collapsed} />
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("klarity-feedback-open"))}
        title="Give feedback"
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-ink/65 transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a8 8 0 0 1-8 8H4l2.2-3.2A8 8 0 1 1 21 12Z" />
            <path d="M8.5 11.5h7M8.5 8.5h4.5" />
          </svg>
        </span>
        <span className={collapsed ? "hidden" : "hidden lg:block"}>Feedback</span>
      </button>
      <Link
        href="/settings"
        title="Settings"
        className="flex items-center gap-2 px-2 py-1.5 text-xs text-ink/65 transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
        </span>
        <span className={collapsed ? "hidden" : "hidden lg:block"}>Settings</span>
      </Link>

      <div className="mt-1 flex items-center gap-2 border-t border-ink/10 px-2 pb-1 pt-2">
        <Link
          href="/profile"
          title="Profile"
          aria-label="Profile"
          className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-ink text-[11px] font-semibold text-paper transition-opacity hover:opacity-80"
        >
          {avatar ? (
            <img src={avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            initialsFor(user)
          )}
        </Link>
        <Link
          href="/profile"
          className={clsx(
            "min-w-0 flex-1 truncate text-xs text-ink/65 transition-colors hover:text-ink",
            collapsed ? "hidden" : "hidden lg:block",
          )}
        >
          {user?.name || user?.email || "Profile"}
        </Link>
        <button
          type="button"
          onClick={endSession}
          title="Sign out"
          aria-label="Sign out"
          className={clsx(
            "shrink-0 text-ink/65 transition-colors hover:text-ink",
            collapsed ? "hidden" : "hidden lg:block",
          )}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M6 2H3v12h3" />
            <path d="M10.5 5 14 8l-3.5 3M14 8H6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
