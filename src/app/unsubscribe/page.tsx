import { AuthShell } from "@/components/auth/AuthShell";
import { UnsubscribeForm } from "@/components/settings/UnsubscribeForm";

export const metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  return (
    <AuthShell title="Stop emails" subtitle="Turn off every email from Klarity. Notifications stay in the app.">
      <UnsubscribeForm token={typeof t === "string" ? t : ""} />
    </AuthShell>
  );
}
