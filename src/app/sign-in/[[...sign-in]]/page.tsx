import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ink px-6 py-12">
      <Suspense fallback={<p className="text-sm text-muted">Loading sign in…</p>}>
        <SignIn />
      </Suspense>
    </main>
  );
}
