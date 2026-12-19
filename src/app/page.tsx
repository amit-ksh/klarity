import type { Metadata } from "next";
import Link from "next/link";
import { JOURNEY, PRICING_TIERS } from "@/lib/pricing";
import { OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from "@/lib/site";
import { Logo, LogoMark, Tag, buttonStyles } from "@/components/ui";
import { AuthControls } from "@/components/auth/AuthControls";
import { UpgradeButton } from "@/components/billing/UpgradeButton";
import { Mascot3D } from "@/components/mascot/Mascot3D";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    url: "/",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE],
  },
};

// Brand moment from the reRelay reference: soft orbs on a pale field, heavy tight wordmark.
export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-paper text-ink">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <LogoMark className="absolute -left-16 top-16 h-64 w-64 -rotate-12 text-ink opacity-10 sm:h-80 sm:w-80" />
        <LogoMark className="absolute right-4 top-8 h-40 w-40 rotate-12 text-ink opacity-10 sm:h-56 sm:w-56" />
        <LogoMark className="absolute -bottom-20 right-1/4 h-56 w-56 rotate-6 text-ink opacity-10 sm:h-72 sm:w-72" />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4 sm:py-5">
          <Link href="/" aria-label="Klarity home">
            <Logo dark />
          </Link>
          <nav className="flex flex-wrap items-center gap-3 sm:gap-5">
            <a href="#demo" className="hidden text-sm text-ink/60 transition-colors hover:text-ink sm:inline">
              Demo
            </a>
            <a href="#journey" className="hidden text-sm text-ink/60 transition-colors hover:text-ink sm:inline">
              How it works
            </a>
            <a href="#pricing" className="hidden text-sm text-ink/60 transition-colors hover:text-ink sm:inline">
              Pricing
            </a>
            <Link href="/projects" className={buttonStyles({ variant: "primary", size: "sm" })}>
              Open workspace
            </Link>
            <AuthControls compact />
          </nav>
        </header>

        <section className="flex flex-col items-center py-14 text-center sm:py-20 md:py-28">
          <Tag tone="acid" className="mb-6">
            Research workspace for PhD students
          </Tag>
          <h1 className="display max-w-4xl text-balance">
            Your research.
            <br />
            Connected. Understood.
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-6 text-ink/65 md:text-base">
            Spend less time organizing research. Spend more time discovering something new — papers,
            evidence, gaps and citation-backed reviews in one continuously updated workspace.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/projects" className={buttonStyles({ variant: "primary" })}>
              Start a research project
            </Link>
            <a href="#journey" className={buttonStyles({ variant: "secondary" })}>
              See how it works
            </a>
          </div>
          <p className="mono mt-10 text-ink/45">Discover · Analyse · Connect · Review · Monitor</p>
        </section>

        <section id="mascot" className="scroll-mt-16 pb-20">
          <div className="grid items-center gap-8 overflow-hidden border border-ink/15 bg-gradient-to-br from-[#e9e4ff] to-[#f7f4ff] p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <p className="label text-ink/45">Meet Dash · your research bunny</p>
              <h2 className="mt-2 max-w-md text-3xl font-medium tracking-[-0.03em] text-ink md:text-4xl">
                Ask Dash. It runs the workspace for you.
              </h2>
              <p className="mt-4 max-w-md text-sm leading-6 text-ink/60">
                Klarity comes with Dash, a boba-sipping bunny in the corner. Ask Dash anything about
                your project, or tell it what to do by typing or talking: it switches tabs, drafts
                your paper, approves the library, runs integrity checks, creates and updates share
                links, adds comments and starts new projects. Dash stays out of your way until you
                call it.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {[
                  "hey Dash, open review",
                  "what are the gaps?",
                  "draft full paper",
                  "create read-only share link",
                ].map((cmd) => (
                  <span
                    key={cmd}
                    className="border border-ink/15 bg-white/70 px-2.5 py-1 font-mono text-[11px] text-ink/70"
                  >
                    “{cmd}”
                  </span>
                ))}
              </div>
              <Link
                href="/projects"
                className={`${buttonStyles({ variant: "primary" })} mt-6 inline-flex`}
              >
                Try Dash
              </Link>
            </div>
            <div className="relative flex items-center justify-center">
              <Mascot3D className="relative w-56 drop-shadow-[0_24px_36px_rgba(64,42,120,0.22)] sm:w-72" />
            </div>
          </div>
        </section>

        <section id="demo" className="scroll-mt-16 pb-20">
          <p className="label text-ink/45">See it work</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-medium tracking-[-0.03em] md:text-4xl">
            One question in. A cited review out.
          </h2>
          <div className="mt-8 overflow-hidden border border-ink/15 bg-ink shadow-[0_30px_80px_-40px_rgba(0,0,0,0.45)]">
            <video
              className="block aspect-[16/10] w-full"
              controls
              playsInline
              preload="none"
              poster="/demo/klarity-demo-poster.jpg"
              aria-label="Klarity product demo"
            >
              <source src="/demo/klarity-demo.mp4" type="video/mp4" />
              <track kind="captions" src="/demo/klarity-demo.vtt" srcLang="en" label="English" default />
            </video>
          </div>
          <p className="mono mt-3 text-ink/45">
            Recorded on a live run with real inference on a durable Inngest workflow. Waits are sped up.
          </p>
        </section>

        <section id="journey" className="scroll-mt-16 pb-20">
          <p className="label text-ink/45">The loop</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-medium tracking-[-0.03em] md:text-4xl">
            One question in. A living review out.
          </h2>
          <ol className="mt-8 grid grid-cols-1 border-l border-t border-ink/15 sm:grid-cols-2 lg:grid-cols-4">
            {JOURNEY.map((step) => (
              <li key={step.n} className="border-b border-r border-ink/15 bg-white/45 p-6">
                <span className="font-mono text-xs text-ink/45">{step.n}</span>
                <h3 className="mt-8 text-lg font-medium tracking-tight">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-5 text-ink/60">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="pricing" className="scroll-mt-16 pb-20">
          <p className="label text-ink/45">Pricing</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-medium tracking-[-0.03em] md:text-4xl">
            Start free. Upgrade when the library grows.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={
                  tier.highlighted
                    ? "flex h-full flex-col gap-5 border border-ink bg-ink p-7 text-fg"
                    : "flex h-full flex-col gap-5 border border-ink/15 bg-white p-7 text-ink"
                }
              >
                <div>
                  <p className={`label ${tier.highlighted ? "text-fg/50" : "text-ink/45"}`}>
                    {tier.name}
                  </p>
                  <p className="mt-3 flex items-baseline gap-1 text-4xl font-medium tracking-[-0.03em]">
                    {tier.price}
                    {tier.cadence && (
                      <span className={`text-sm font-normal ${tier.highlighted ? "text-muted" : "text-ink/50"}`}>
                        {tier.cadence}
                      </span>
                    )}
                  </p>
                  <p className={`mt-1 text-sm ${tier.highlighted ? "text-muted" : "text-ink/60"}`}>
                    {tier.description}
                  </p>
                </div>
                <ul className={`grid gap-2.5 text-sm leading-5 ${tier.highlighted ? "text-muted" : "text-ink/70"}`}>
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <span aria-hidden className="text-pink">
                        —
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
                {tier.name === "Pro" ? (
                  <div className="mt-auto grid gap-2">
                    <UpgradeButton interval="month">Go Pro — $15/month</UpgradeButton>
                    <UpgradeButton interval="year" variant="ghost">
                      Annual — $144/year
                    </UpgradeButton>
                  </div>
                ) : (
                  <Link
                    href={tier.href}
                    className={buttonStyles({
                      variant: tier.highlighted ? "primary" : "secondary",
                      className: `mt-auto ${tier.highlighted ? "" : "border border-ink/15"}`,
                    })}
                  >
                    {tier.cta}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>

        <footer className="flex flex-wrap justify-between gap-3 border-t border-ink/15 py-6 pb-24">
          <span className="mono text-ink/45">Klarity — your research, connected.</span>
          <span className="mono text-ink/45">Built for researchers who read too many PDFs.</span>
          <p className="w-full text-xs leading-5 text-ink/45">
            Paper data from{" "}
            <a href="https://openalex.org" className="underline hover:text-ink" target="_blank" rel="noopener noreferrer">OpenAlex</a>,{" "}
            <a href="https://arxiv.org" className="underline hover:text-ink" target="_blank" rel="noopener noreferrer">arXiv</a> and{" "}
            <a href="https://www.semanticscholar.org/?utm_source=api" className="underline hover:text-ink" target="_blank" rel="noopener noreferrer">Semantic Scholar</a>.
            Thank you to arXiv for use of its open access interoperability.
          </p>
        </footer>
      </div>
    </main>
  );
}
