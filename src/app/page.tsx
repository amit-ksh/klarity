import Link from "next/link";
import { JOURNEY, PRICING_TIERS } from "@/lib/pricing";
import { Logo, Orb, Tag, buttonStyles } from "@/components/ui";
import { AuthControls } from "@/components/auth/AuthControls";
import { UpgradeButton } from "@/components/billing/UpgradeButton";

// Brand moment from the reRelay reference: soft orbs on a pale field, heavy tight wordmark.
export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-paper text-ink">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <Orb size="hero" tone="brand" className="absolute -left-20 top-24 opacity-60" />
        <Orb size="lg" tone="violet" className="absolute right-8 top-10 opacity-50" />
        <Orb size="hero" tone="ember" className="absolute -bottom-32 right-1/4 opacity-40" />
      </div>

      <div className="relative mx-auto max-w-6xl px-6">
        <header className="flex items-center justify-between gap-4 py-5">
          <Link href="/" aria-label="Klarity home">
            <Logo dark />
          </Link>
          <nav className="flex items-center gap-5">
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

        <section className="flex flex-col items-center py-20 text-center md:py-28">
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
        </footer>
      </div>
    </main>
  );
}
