import Link from "next/link";

// Workspace shell: white icon rail + dark canvas (see docs/DESIGN_SYSTEM.md › Layout).
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-12 flex-col items-center gap-6 bg-paper py-4">
        <Link href="/" aria-label="Home" className="orb h-5 w-5" />
      </aside>
      <div className="flex-1">{children}</div>
    </div>
  );
}
