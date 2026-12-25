import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata = { title: "Create an account", robots: { index: false, follow: false } };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your workspace"
      subtitle="Klarity connects papers, evidence and gaps so you can write with confidence."
    >
      <Suspense fallback={<p className="text-sm text-muted">Loading sign up…</p>}>
        <SignUpForm />
      </Suspense>
    </AuthShell>
  );
}
