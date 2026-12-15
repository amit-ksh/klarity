"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { backend } from "@/lib/backend";
import { useAuthUser } from "./AuthProvider";
import { AuthError, authInput } from "./AuthShell";

const safeRedirect = (value: string | null) =>
  value && value.startsWith("/") && !value.startsWith("//") ? value : "/projects";

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useAuthUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const client = backend();
    if (!client) {
      setError("Authentication is not configured on this deployment.");
      return;
    }
    setLoading(true);
    try {
      const { error: signInError } = await client.auth.signIn.email({ email, password });
      if (signInError) {
        setError(
          signInError.code === "INVALID_EMAIL_OR_PASSWORD"
            ? "Incorrect email or password."
            : signInError.message || "Could not sign in. Try again.",
        );
        return;
      }
      await refresh();
      router.replace(safeRedirect(params.get("redirect_url")));
      router.refresh();
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="sign-in-email" className="label mb-1.5 block">
          Email
        </label>
        <input
          id="sign-in-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className={authInput}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="sign-in-password" className="label mb-1.5 block">
          Password
        </label>
        <input
          id="sign-in-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={authInput}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <AuthError message={error} />
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Signing in…" : "Sign in"}
      </Button>
      <div className="flex items-center justify-between text-xs text-muted">
        <Link href="/reset-password" className="hover:text-fg hover:underline">
          Forgot password?
        </Link>
        <Link href="/sign-up" className="hover:text-fg hover:underline">
          Create an account
        </Link>
      </div>
    </form>
  );
}
