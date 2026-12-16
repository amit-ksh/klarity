"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initialsFor, useAuthUser } from "@/components/auth/AuthProvider";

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
            "shrink-0 text-ink/45 transition-colors hover:text-ink",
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
