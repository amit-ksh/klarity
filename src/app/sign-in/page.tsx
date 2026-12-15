import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignInForm } from "@/components/auth/SignInForm";

export const metadata = { title: "Sign in — Klarity" };

export default function SignInPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to open your research workspace.">
      <Suspense fallback={<p className="text-sm text-muted">Loading sign in…</p>}>
        <SignInForm />
      </Suspense>
    </AuthShell>
  );
}
