// TODO(M2–M4): workspace tabs — Library, Evidence Graph, Gaps, Review, Memory, Monitor, Pipeline trace.
export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="p-8">
      <p className="font-mono text-xs text-muted">Project {id}</p>
      <h1 className="mt-2 text-3xl font-medium">Workspace</h1>
    </main>
  );
}
