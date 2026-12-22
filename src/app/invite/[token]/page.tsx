import { AuthShell } from "@/components/auth/AuthShell";
import { AcceptInvite } from "@/components/share/AcceptInvite";

// The token is a secret: keep it out of search indexes and Referer headers.
export const metadata = {
  title: "Project invite",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <AuthShell title="Join a project" subtitle="You've been invited to work on a Klarity project.">
      <AcceptInvite token={token} />
    </AuthShell>
  );
}
