"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { backend } from "@/lib/backend";
import { AuthError, authInput } from "./AuthShell";
import { PasswordInput } from "./PasswordInput";

export function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function requestReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const client = backend();
    if (!client) {
      setError("Authentication is not configured on this deployment.");
      return;
    }
    setLoading(true);
    try {
      const { error: resetError } = await client.auth.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) {
        setError(resetError.message || "Could not send the reset link.");
        return;
      }
      setNotice("If that address has an account, a reset link is on its way.");
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const client = backend();
    if (!client || !token) return;
    setLoading(true);
    try {
      const { error: resetError } = await client.auth.resetPassword({
        token,
        newPassword: password,
      });
      if (resetError) {
        setError(resetError.message || "Could not reset the password.");
        return;
      }
      router.replace("/sign-in");
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={token ? reset : requestReset} className="space-y-4">
      {token ? (
        <div>
          <label htmlFor="reset-password" className="label mb-1.5 block">
            New password
          </label>
          <PasswordInput
            id="reset-password"
            name="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-muted">At least 12 characters.</p>
        </div>
      ) : (
        <div>
          <label htmlFor="reset-email" className="label mb-1.5 block">
            Email
          </label>
          <input
            id="reset-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className={authInput}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      )}
      <AuthError message={error} />
      {notice ? (
        <p role="status" className="border border-mint/40 bg-mint/10 px-3 py-2 text-xs leading-5 text-mint">
          {notice}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Working…" : token ? "Set new password" : "Send reset link"}
      </Button>
      <p className="text-center text-xs text-muted">
        <Link href="/sign-in" className="text-fg hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
