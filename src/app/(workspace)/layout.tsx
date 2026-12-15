import Link from "next/link";

// Workspace shell: white icon rail + dark canvas (see docs/DESIGN_SYSTEM.md › Layout).
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-12 flex-col items-center gap-5 bg-paper py-4">
        <Link href="/" aria-label="Home" className="orb h-5 w-5" />
        <Link
          href="/projects"
          aria-label="Projects"
          className="flex h-7 w-7 items-center justify-center text-ink/60 transition-colors hover:bg-ink hover:text-paper"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <rect x="2" y="2" width="5" height="5" />
            <rect x="9" y="2" width="5" height="5" />
            <rect x="2" y="9" width="5" height="5" />
            <rect x="9" y="9" width="5" height="5" />
          </svg>
        </Link>
        <Link
          href="/design"
          aria-label="Design system"
          className="flex h-7 w-7 items-center justify-center text-ink/60 transition-colors hover:bg-ink hover:text-paper"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
            <circle cx="8" cy="8" r="6" />
            <path d="M8 2v12M2 8h12" />
          </svg>
        </Link>
        <span
          aria-hidden
          className="mt-auto h-6 w-6 rounded-full"
          style={{
            background: "linear-gradient(135deg, var(--color-ember), var(--color-blood) 55%, var(--color-violet))",
          }}
        />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
