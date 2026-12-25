"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, buttonStyles } from "@/components/ui";

type Invite = { projectTitle: string; role: string; invitedBy: string; expiresAt: string };

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const url = `/api/invites/${encodeURIComponent(token)}`;
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await fetch(url).catch(() => null);
      const data = (await res?.json().catch(() => null)) as { invite?: Invite; error?: string } | null;
      if (!active) return;
      if (res?.status === 401) {
        router.replace(`/sign-in?redirect_url=${encodeURIComponent(`/invite/${token}`)}`);
      } else if (data?.invite) setInvite(data.invite);
      else setError(data?.error ?? "Could not load this invite. Try again.");
    })();
    return () => {
      active = false;
    };
  }, [url, token, router]);

  async function accept() {
    setJoining(true);
    setError(null);
    const res = await fetch(url, { method: "POST" }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as { projectId?: string; error?: string } | null;
    if (data?.projectId) {
      router.push(`/projects/${data.projectId}`);
      return;
    }
    setError(data?.error ?? "Could not join the project. Try again.");
    setJoining(false);
  }

  return (
    <div className="space-y-4">
      {!invite && !error && <p className="text-sm text-muted">Loading invite…</p>}
      {invite && (
        <>
          <p className="text-sm leading-6 text-fg">
            {invite.invitedBy} invited you to <span className="font-medium">{invite.projectTitle}</span> as{" "}
            {invite.role === "editor" ? "an" : "a"} {invite.role}.
          </p>
          <Button className="w-full" onClick={accept} loading={joining}>
            Join project
          </Button>
        </>
      )}
      {error && (
        <>
          <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs leading-5 text-ember" role="alert">
            {error}
          </p>
          <Link href="/projects" className={buttonStyles({ variant: "ghost", className: "w-full" })}>
            Go to my projects
          </Link>
        </>
      )}
    </div>
  );
}
