"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { backend } from "@/lib/backend";
import { safeRedirect, withRedirect } from "@/lib/redirect";
import { useAuthUser } from "./AuthProvider";
import { AuthError, authInput } from "./AuthShell";
import { PasswordInput } from "./PasswordInput";

export function SignUpForm() {
  const router = useRouter();
  const redirect = useSearchParams().get("redirect_url");
  const { refresh } = useAuthUser();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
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
      const { data, error: signUpError } = await client.auth.signUp.email({
        email,
        password,
        name: name.trim() || undefined,
        callbackURL: `${window.location.origin}${safeRedirect(redirect)}`,
      });
      if (signUpError) {
        setError(
          signUpError.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
            ? "An account with this email already exists. Sign in instead."
            : signUpError.message || "Could not create the account. Try again.",
        );
        return;
      }
      if (data.session) {
        await refresh();
        router.replace(safeRedirect(redirect));
        router.refresh();
        return;
      }
      setNotice("Check your email and open the link to confirm your address, then sign in. If you already have an account, just sign in.");
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="sign-up-name" className="label mb-1.5 block">
          Name
        </label>
        <input
          id="sign-up-name"
          name="name"
          autoComplete="name"
          className={authInput}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="sign-up-email" className="label mb-1.5 block">
          Email
        </label>
        <input
          id="sign-up-email"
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
        <label htmlFor="sign-up-password" className="label mb-1.5 block">
          Password
        </label>
        <PasswordInput
          id="sign-up-password"
          name="password"
          autoComplete="new-password"
          minLength={12}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="mt-1.5 text-xs text-muted">At least 12 characters. A few words together work well.</p>
      </div>
      <AuthError message={error} />
      {notice ? (
        <p role="status" className="border border-mint/40 bg-mint/10 px-3 py-2 text-xs leading-5 text-mint">
          {notice}
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-xs text-muted">
        Already have an account?{" "}
        <Link href={withRedirect("/sign-in", redirect)} className="text-fg hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
