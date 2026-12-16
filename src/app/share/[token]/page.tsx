import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSharedProject } from "@/lib/share";
import { SharedProjectView } from "@/components/share/SharedProjectView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared project — Klarity",
  robots: { index: false, follow: false },
};

export default async function SharedProjectPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const project = await getSharedProject(token);
  if (!project) notFound();
  return <SharedProjectView token={token} project={project} />;
}
