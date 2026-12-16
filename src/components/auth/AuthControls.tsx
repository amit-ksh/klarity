"use client";

import Link from "next/link";
import { buttonStyles } from "@/components/ui";
import { initialsFor, useAuthUser } from "./AuthProvider";

export function AuthControls({ compact = false }: { compact?: boolean }) {
  const { user, avatar, loading } = useAuthUser();

  if (loading) {
    return <div className="h-8 w-20 animate-pulse bg-ink/5" aria-hidden />;
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/sign-in"
          className={buttonStyles({ variant: "ghost", size: "sm" })}
        >
          Sign in
        </Link>
        {!compact && (
          <Link
            href="/sign-up"
            className={buttonStyles({ variant: "primary", size: "sm" })}
          >
            Get started
          </Link>
        )}
      </div>
    );
  }

  return (
    <Link
      href="/projects"
      className="flex items-center gap-2 text-sm text-fg transition-opacity hover:opacity-80"
    >
      <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-pink text-xs font-semibold text-ink">
        {avatar ? (
          <img src={avatar} alt="" className="h-full w-full object-cover" />
        ) : (
          initialsFor(user)
        )}
      </span>
      {!compact && (
        <span className="hidden max-w-[10rem] truncate sm:block">
          {user.name || user.email}
        </span>
      )}
    </Link>
  );
}
