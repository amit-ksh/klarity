import type { Metadata } from "next";
import Link from "next/link";
import { JOURNEY, PRICING_TIERS } from "@/lib/pricing";
import { OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from "@/lib/site";
import { buttonStyles } from "@/components/ui";
import { UpgradeButton } from "@/components/billing/UpgradeButton";
import { Mascot } from "@/components/mascot/Mascot";
import { Features } from "@/components/landing/Features";
import { LandingHero } from "@/components/landing/LandingHero";
import { WorkspaceMock } from "@/components/landing/WorkspaceMock";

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

const DASH_CHAT = [
  { you: "hey Dash, what are the gaps?", dash: "Five. The biggest: benefits shrink on tasks without multi-step structure — 3 studies disagree." },
  { you: "draft the full paper", dash: "Drafting Abstract → References from your approved library. Every claim keeps its citation." },
  { you: "across all projects, who studied prompt wording?", dash: "Three papers in two of your projects. Each one is linked below." },
];

function SectionHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="label text-ink/45">{eyebrow}</p>
      <h2 className="mt-3 text-4xl font-semibold leading-[0.98] tracking-[-0.045em] md:text-6xl">{title}</h2>
      {children && <p className="mt-4 max-w-xl text-sm leading-6 text-ink/60 md:text-base">{children}</p>}
    </div>
  );
}

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-paper text-ink">
      {/* soft pink and lilac light around the hero frame */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] bg-[radial-gradient(60%_50%_at_100%_0%,rgba(255,62,165,0.22),transparent_70%),radial-gradient(50%_45%_at_0%_70%,rgba(226,182,242,0.35),transparent_70%)]" />

      <div className="relative p-2 sm:p-4">
        <LandingHero />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/15 py-5">
          <p className="mono text-ink/50">Discover · Screen · Connect · Write · Monitor</p>
          <p className="mono text-ink/50">Papers from OpenAlex, arXiv and Semantic Scholar</p>
        </div>

        <section id="workspace" className="scroll-mt-6 py-20 md:py-28">
          <SectionHead eyebrow="The workspace" title="From first question to final draft.">
            Reading, screening, evidence and writing share one project, so nothing gets copied between tools.
          </SectionHead>
          <div className="mt-10">
            <WorkspaceMock />
          </div>
        </section>

        <section id="features" className="scroll-mt-6 pb-20 md:pb-28">
          <SectionHead eyebrow="Features" title="Made for work you have to defend." />
          <div className="mt-10">
            <Features />
          </div>
        </section>

        <section id="demo" className="scroll-mt-6 pb-20 md:pb-28">
          <SectionHead eyebrow="Demo" title="Watch one project, start to finish." />
          <div className="mt-10 overflow-hidden border border-ink/15 bg-ink shadow-[0_40px_90px_-45px_rgba(10,10,12,0.55)]">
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
            Recorded in the real app with a sample project. Waits are sped up. Teams, live editing and
            inserted figures are newer than this recording.
          </p>
        </section>

        <section id="dash" className="scroll-mt-6 pb-20 md:pb-28">
          <div className="grid items-center gap-10 overflow-hidden border border-ink/15 bg-gradient-to-br from-[#ffe6f2] via-white to-[#efe8ff] p-6 sm:p-10 lg:grid-cols-[1fr_1fr]">
            <div>
              <p className="label text-ink/45">Meet Dash · your research bunny</p>
              <h2 className="mt-3 max-w-md text-4xl font-semibold leading-[0.98] tracking-[-0.045em] md:text-5xl">
                Ask Dash. It runs the workspace for you.
              </h2>
              <p className="mt-4 max-w-md text-sm leading-6 text-ink/60">
                Type or talk. Dash switches tabs, drafts your paper, approves the library, runs
                integrity checks, creates share links and adds comments. Ask about one project or
                all of them, and it links the papers behind the answer.
              </p>
              <Link href="/projects" className={`${buttonStyles({ variant: "primary" })} mt-6 inline-flex`}>
                Try Dash
              </Link>
            </div>
            <ol className="grid gap-3" aria-label="Example conversation with Dash">
              {DASH_CHAT.map((turn) => (
                <li key={turn.you} className="grid gap-2">
                  <span className="justify-self-end bg-ink px-3 py-2 text-sm text-fg">{turn.you}</span>
                  <span className="flex max-w-[92%] items-start gap-2.5 border border-ink/10 bg-white/90 px-3 py-2.5 text-sm leading-5 text-ink/80">
                    <Mascot className="h-7 w-7 shrink-0" animate={false} />
                    {turn.dash}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="journey" className="scroll-mt-6 pb-20 md:pb-28">
          <SectionHead eyebrow="How it works" title="One question in. A living review out.">
            Klarity does the searching, reading and first drafts. You decide what counts.
          </SectionHead>
          <ol className="mt-10 grid grid-cols-1 border-l border-t border-ink/15 sm:grid-cols-2 lg:grid-cols-4">
            {JOURNEY.map((step, i) => (
              <li key={step.title} className="group border-b border-r border-ink/15 bg-white/50 p-6 transition-colors hover:bg-white">
                <span className="font-mono text-xs text-ink/45 transition-colors group-hover:text-pink">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="mt-10 text-xl font-semibold tracking-[-0.03em]">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-5 text-ink/60">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="pricing" className="scroll-mt-6 pb-20 md:pb-28">
          <SectionHead eyebrow="Pricing" title="Start free. Upgrade when the library grows." />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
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

        <section className="mb-20 flex flex-wrap items-end justify-between gap-8 bg-ink p-8 text-fg sm:p-12 md:mb-28">
          <div>
            <h2 className="max-w-xl text-4xl font-semibold leading-[0.98] tracking-[-0.045em] md:text-5xl">
              Start with the question you&apos;re stuck on.
            </h2>
            <p className="mt-4 text-sm leading-6 text-fg/70">Your first project is free, and so is bringing your team.</p>
          </div>
          <Link href="/projects" className={buttonStyles({ variant: "primary" })}>
            Start a review
          </Link>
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
