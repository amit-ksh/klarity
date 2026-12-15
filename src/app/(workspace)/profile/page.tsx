import { UserProfile } from "@clerk/nextjs";
import { Suspense } from "react";

export default function ProfilePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <p className="label">Account</p>
      <h1 className="mt-2 text-4xl font-medium tracking-tight">Your profile</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Manage your name, email, password and connected sign-in methods.
      </p>
      <div className="mt-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading profile…</p>}>
          <UserProfile routing="hash" />
        </Suspense>
      </div>
    </main>
  );
}
