"use client";

import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { clearProfile, defaultProfile, useProfile } from "@/lib/profile";
import { Button, Panel, Tag } from "@/components/ui";
import { BillingPanel } from "@/components/billing/BillingPanel";

export default function SettingsPage() {
  const { user } = useUser();
  const [profile, save] = useProfile();
  const [form, setForm] = useState(profile);
  const [saved, setSaved] = useState(false);

  useEffect(() => setForm(profile), [profile]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save(form);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2_000);
  }

  function reset() {
    clearProfile();
    setForm(defaultProfile);
    setSaved(false);
  }

  const input =
    "h-10 w-full border border-line bg-panel-2 px-3 text-sm text-fg placeholder:text-muted focus:border-pink focus:outline-none";

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <p className="label">Settings</p>
      <h1 className="mt-2 text-4xl font-medium tracking-tight">Workspace settings</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        Account and workspace preferences.
      </p>

      <Panel
        title="Workspace"
        subtitle="Stored in this browser"
        className="mt-6"
        action={saved ? <Tag tone="mint">Saved</Tag> : undefined}
      >
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="settings-workspace" className="label mb-1.5 block">
              Workspace name
            </label>
            <input
              id="settings-workspace"
              className={input}
              value={form.workspace}
              onChange={(e) => setForm({ ...form, workspace: e.target.value })}
            />
          </div>
          <Button type="submit">Save workspace</Button>
        </form>
      </Panel>

      <Panel title="Account" subtitle="Managed by Clerk" className="mt-4">
        <p className="text-sm text-fg">{user?.fullName || "Signed-in researcher"}</p>
        <p className="mt-1 text-sm text-muted">
          {user?.primaryEmailAddress?.emailAddress ?? "No primary email"}
        </p>
        <Link
          href="/profile"
          className="mt-4 inline-flex text-xs text-muted underline-offset-2 hover:text-fg hover:underline"
        >
          Edit profile and sign-in methods
        </Link>
      </Panel>

      <div className="mt-4">
        <BillingPanel />
      </div>

      <Panel title="Privacy & data" subtitle="Demo workspace" className="mt-4">
        <p className="text-sm leading-6 text-muted">
          Projects and research data live in the deployed workspace. This local workspace name is
          stored in this browser. PostHog analytics is anonymous and does not capture research text.
        </p>
        <Button variant="danger" size="sm" className="mt-4" onClick={reset}>
          Clear local workspace name
        </Button>
      </Panel>
    </main>
  );
}
