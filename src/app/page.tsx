import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

// Placeholder landing page — real hero lives in Milestone 5 (docs/PLAN.md).
export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-6">
      <Logo />
      <h1 className="max-w-3xl text-center text-5xl font-medium tracking-tight md:text-7xl">
        Your research. Connected. Understood.
      </h1>
      <p className="max-w-xl text-center text-muted">
        Spend less time organizing research. Spend more time discovering something new.
      </p>
      <div className="flex gap-2">
        <Link href="/projects" className="bg-pink px-5 py-2.5 text-sm font-medium text-ink">
          Open workspace
        </Link>
        <span className="tag bg-acid">Scaffold</span>
      </div>
    </main>
  );
}
