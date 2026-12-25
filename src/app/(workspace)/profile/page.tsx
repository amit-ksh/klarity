"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Panel, Tag } from "@/components/ui";
import { useAuthUser } from "@/components/auth/AuthProvider";
import { backend } from "@/lib/backend";

const input =
  "h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading, refresh, signOut } = useAuthUser();
  const [name, setName] = useState("");
  const [nameNotice, setNameNotice] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(user?.name ?? "");
  }, [user?.name]);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setNameError(null);
    setNameNotice(null);
    const client = backend();
    if (!client) return;
    setBusy(true);
    try {
      const { error } = await client.auth.updateUser({ name: name.trim() });
      if (error) {
        setNameError(error.message || "Could not update your name.");
        return;
      }
      await refresh();
      setNameNotice("Name updated.");
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    const client = backend();
    if (!client) return;
    setBusy(true);
    try {
      const { error } = await client.auth.changePassword({ currentPassword, newPassword });
      if (error) {
        setPasswordError(
          error.code === "INVALID_PASSWORD"
            ? "Your current password is incorrect."
            : error.message || "Could not change the password.",
        );
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setPasswordNotice("Password changed.");
    } finally {
      setBusy(false);
    }
  }

  async function endSession() {
    await signOut();
    router.replace("/");
    router.refresh();
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10 focus:outline-none">
      <p className="label">Account</p>
      <h1 className="mt-2 text-4xl font-medium tracking-tight">Your profile</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Manage your name, email and password for the Klarity workspace.
      </p>

      {loading ? (
        <p className="mt-6 text-sm text-muted">Loading your account…</p>
      ) : !user ? (
        <Panel title="Not signed in" className="mt-6">
          <p className="text-sm text-muted">
            <Link href="/sign-in" className="text-fg underline">
              Sign in
            </Link>{" "}
            to manage your profile.
          </p>
        </Panel>
      ) : (
        <>
          <Panel
            title="Identity"
            subtitle="Managed by Amplify Auth"
            className="mt-6"
            action={<Tag tone="mint">Signed in</Tag>}
          >
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Email</dt>
                <dd className="truncate text-fg">{user.email ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Account ID</dt>
                <dd className="truncate font-mono text-xs text-fg">{user.id}</dd>
              </div>
            </dl>
          </Panel>

          <Panel
            title="Display name"
            subtitle="Shown in the workspace"
            className="mt-4"
            action={nameNotice ? <Tag tone="mint">{nameNotice}</Tag> : undefined}
          >
            <form onSubmit={saveName} className="space-y-3">
              <input
                aria-label="Display name"
                className={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
              {nameError ? <p className="text-xs text-ember">{nameError}</p> : null}
              <Button type="submit" disabled={busy}>
                Save name
              </Button>
            </form>
          </Panel>

          <Panel
            title="Password"
            subtitle="Change your sign-in password"
            className="mt-4"
            action={passwordNotice ? <Tag tone="mint">{passwordNotice}</Tag> : undefined}
          >
            <form onSubmit={changePassword} className="space-y-3">
              <input
                aria-label="Current password"
                type="password"
                autoComplete="current-password"
                className={input}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                required
              />
              <input
                aria-label="New password"
                type="password"
                autoComplete="new-password"
                className={input}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (8+ characters)"
                required
              />
              {passwordError ? <p className="text-xs text-ember">{passwordError}</p> : null}
              <Button type="submit" disabled={busy}>
                Change password
              </Button>
            </form>
          </Panel>

          <Panel title="Session" subtitle="This browser" className="mt-4">
            <Button variant="danger" size="sm" onClick={endSession}>
              Sign out
            </Button>
          </Panel>
        </>
      )}
    </main>
  );
}
