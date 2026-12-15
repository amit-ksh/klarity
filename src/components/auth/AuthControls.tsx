"use client";

import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { buttonStyles } from "@/components/ui";

export function AuthControls({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className={buttonStyles({ variant: "ghost", size: "sm" })}>
            Sign in
          </button>
        </SignInButton>
        {!compact && (
          <SignUpButton mode="modal">
            <button type="button" className={buttonStyles({ variant: "primary", size: "sm" })}>
              Get started
            </button>
          </SignUpButton>
        )}
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  );
}
