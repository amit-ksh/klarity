"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Logo, buttonStyles } from "@/components/ui";
import { AuthControls } from "@/components/auth/AuthControls";
import { Mascot3D } from "@/components/mascot/Mascot3D";
import { emitDashActivity } from "@/components/mascot/dash";

const NAV = [
  { href: "#workspace", label: "Workspace" },
  { href: "#features", label: "Features" },
  { href: "#journey", label: "How it works" },
  { href: "#dash", label: "Dash" },
  { href: "#pricing", label: "Pricing" },
];

const d = (ms: number, extra: Record<string, string> = {}) => ({ "--d": ms, ...extra }) as CSSProperties;

/** Splits a word into letters that drop in one after another. */
function Letters({ text, start, step = 34 }: { text: string; start: number; step?: number }) {
  return (
    <span aria-hidden className="inline-block whitespace-nowrap">
      {Array.from(text).map((ch, i) => (
        <span key={i} className="hero-letter" style={d(start + i * step)}>
          {ch === " " ? "\u00a0" : ch}
        </span>
      ))}
    </span>
  );
}

/** One evidence card in the fanned stack, dealt in from the top right. */
function StackCard({
  tag,
  tagClass,
  rotate,
  delay,
  className,
  children,
}: {
  tag: string;
  tagClass: string;
  rotate: string;
  delay: number;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`hero-deal absolute border border-ink/12 bg-white/95 p-5 shadow-[0_30px_60px_-30px_rgba(10,10,12,0.35)] backdrop-blur ${className}`}
      style={d(delay, { "--r": rotate })}
    >
      <span className={`absolute -top-3 right-5 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-ink ${tagClass}`}>
        {tag}
      </span>
      {children}
    </div>
  );
}

/**
 * Landing hero: the headline types itself in on the left while three evidence
 * cards are dealt onto a stack on the right, then Dash hops up from behind the
 * stack and waves. Reduced motion shows the finished state at once.
 */
export function LandingHero() {
  const [started, setStarted] = useState(false);
  const [dashReady, setDashReady] = useState(false);
  const [dashUp, setDashUp] = useState(false);

  // Start the reveal once hydrated, so server HTML and the first paint agree.
  useEffect(() => {
    const id = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Dash hops up after the cards land (or as soon as the model is ready, if later).
  useEffect(() => {
    if (!started || !dashReady) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const up = window.setTimeout(() => setDashUp(true), reduce ? 0 : 1100);
    const wave = reduce ? 0 : window.setTimeout(() => emitDashActivity("wave"), 1700);
    return () => {
      window.clearTimeout(up);
      if (wave) window.clearTimeout(wave);
    };
  }, [started, dashReady]);

  return (
    <div
      data-phase={started ? "hero" : "intro"}
      className="relative isolate overflow-hidden border border-ink/15 bg-gradient-to-br from-white via-[#faf9fb] to-[#fdf0f7] lg:h-[min(860px,calc(100svh-2rem))] lg:min-h-[700px]"
    >
      {/* dotted lab grid, fading out towards the bottom */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(10,10,12,0.12)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />
      {/* warm light behind the stack */}
      <div aria-hidden className="pointer-events-none absolute -right-40 top-1/4 h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(255,62,165,0.18),transparent)]" />

      {/* header */}
      <header className="hero-rise relative z-30 flex items-center justify-between gap-3 px-4 py-4 sm:px-8" style={d(80)}>
        <Link href="/" aria-label="Klarity home" className="logo-hover">
          <Logo dark />
        </Link>
        <nav aria-label="Sections" className="hidden items-center border border-ink/10 bg-white/70 backdrop-blur md:flex">
          {NAV.map((item, i) => (
            <a
              key={item.href}
              href={item.href}
              className={`px-4 py-2 text-xs text-ink/65 transition-colors hover:bg-ink hover:text-fg ${i ? "border-l border-ink/10" : ""}`}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <div data-theme="light" className="bg-transparent">
            <AuthControls compact />
          </div>
          <Link href="/projects" className={buttonStyles({ variant: "primary", size: "sm" })}>
            Open workspace
          </Link>
        </div>
      </header>

      <div className="relative z-20 grid gap-12 px-4 pb-10 pt-8 sm:px-8 lg:h-[calc(100%-4.5rem)] lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-6 lg:pb-0 lg:pt-0 xl:px-14">
        {/* copy */}
        <div className="relative">
          <p className="hero-rise label flex items-center gap-2 text-ink/50" style={d(120)}>
            <span className="h-1.5 w-1.5 bg-pink" /> Research workspace for PhD students and their teams
          </p>
          <h1
            aria-label="Read less, cite everything."
            className="mt-6 text-[clamp(3.1rem,7.4vw,6.6rem)] font-semibold leading-[0.9] tracking-[-0.055em] text-ink"
          >
            <span className="block">
              <Letters text="Read less," start={150} />
            </span>
            <span className="flex items-center gap-[0.16em]">
              <span aria-hidden className="flex items-center gap-[0.07em]">
                <span className="hero-pop flex h-[0.66em] w-[0.66em] flex-col justify-center gap-[0.055em] border border-ink/15 bg-white px-[0.11em] shadow-sm" style={d(560, { "--r": "-6deg" })}>
                  <span className="h-[0.04em] w-full bg-ink/25" />
                  <span className="h-[0.04em] w-3/4 bg-pink" />
                  <span className="h-[0.04em] w-full bg-ink/25" />
                </span>
                <span className="hero-pop flex h-[0.66em] w-[0.66em] items-center justify-center bg-pink shadow-sm" style={d(640, { "--r": "4deg" })}>
                  <span className="font-mono text-[0.24em] font-semibold tracking-normal text-ink">[1]</span>
                </span>
                <span className="hero-pop flex h-[0.66em] w-[0.66em] items-center justify-center bg-mint shadow-sm" style={d(720, { "--r": "-3deg" })}>
                  <span className="translate-y-[0.16em] font-serif text-[0.56em] leading-none text-ink">&ldquo;</span>
                </span>
              </span>
              <Letters text="cite" start={520} />
            </span>
            <span className="relative inline-block">
              <span className="hero-highlight absolute inset-x-[-0.06em] bottom-[0.06em] h-[0.28em] bg-pink/30" style={d(1250)} />
              <span className="relative">
                <Letters text="everything." start={700} />
              </span>
            </span>
          </h1>
          <p className="hero-rise mt-8 max-w-md text-base leading-7 text-ink/65" style={d(1000)}>
            Ask one research question. Klarity finds and reads the papers, waits for your approval,
            then drafts a review where{" "}
            <strong className="font-semibold text-ink">every citation leads back to its source</strong>. You and your
            co-authors finish it in the same document.
          </p>
          <div className="hero-rise mt-8 flex flex-wrap items-center gap-3" style={d(1120)}>
            <Link href="/projects" className={buttonStyles({ variant: "primary" })}>
              Start a review
            </Link>
            <a href="#demo" className={buttonStyles({ variant: "secondary", className: "border border-ink/15 bg-white" })}>
              <span aria-hidden className="text-pink">▶</span> Watch the demo
            </a>
          </div>
          <dl className="hero-rise mt-10 flex max-w-md divide-x divide-ink/10 border-y border-ink/10" style={d(1240)}>
            {[
              ["3", "paper indexes"],
              ["8", "citation styles"],
              ["7", "export formats"],
            ].map(([n, label]) => (
              <div key={label} className="flex-1 px-4 py-3 first:pl-0">
                <dt className="sr-only">{label}</dt>
                <dd className="text-xl font-semibold tracking-[-0.03em] text-ink">{n}</dd>
                <dd className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink/45">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* evidence stack + Dash */}
        <div aria-hidden className="relative mx-auto h-[500px] w-full max-w-[520px] sm:h-[600px]">
          {/* stray props */}
          <span className="hero-pop absolute -left-2 top-2 z-30 hidden sm:block" style={d(1500, { "--r": "-8deg" })}>
            <span className="hero-float block bg-ink px-2 py-1 font-mono text-xs text-fg" style={{ "--r": "-8deg" } as CSSProperties}>
              [12]
            </span>
          </span>
          <span className="hero-pop absolute -right-6 bottom-2 z-0 hidden sm:block" style={d(1400, { "--r": "18deg" })}>
            <svg viewBox="15 10 37 37" className="hero-float-slow h-20 w-20 drop-shadow-[0_18px_24px_rgba(255,62,165,0.35)]" style={{ "--r": "18deg" } as CSSProperties}>
              <defs>
                <linearGradient id="hero-petal" x1="16" y1="42" x2="50" y2="12" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#FF8E6E" />
                  <stop offset=".55" stopColor="#FF6E8F" />
                  <stop offset="1" stopColor="#FF3EA5" />
                </linearGradient>
              </defs>
              <path d="M17 37C21 22 33 12 50 12C46 29 35 41 17 45Z" fill="url(#hero-petal)" />
              <path d="M17 37 37 26 22 45Z" fill="#fff" opacity=".3" />
            </svg>
          </span>

          <StackCard tag="REVIEW READY" tagClass="bg-mint" rotate="2.5deg" delay={450} className="right-0 top-6 z-10 w-[88%]">
            <p className="font-mono text-[10px] tracking-[0.16em] text-ink/45">SAMPLE PROJECT</p>
            <p className="mt-2 text-lg font-medium tracking-[-0.02em] text-ink">Chain-of-thought reasoning in LLMs</p>
            <div className="mt-4 grid grid-cols-4 border-t border-ink/10 pt-3">
              {[
                ["24", "Papers"],
                ["4", "Themes"],
                ["5", "Gaps"],
                ["83%", "Coverage"],
              ].map(([n, l]) => (
                <div key={l}>
                  <p className={`text-xl tracking-[-0.03em] ${l === "Coverage" ? "text-pink" : "text-ink"}`}>{n}</p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink/45">{l}</p>
                </div>
              ))}
            </div>
          </StackCard>

          <StackCard tag="CONTRADICTS" tagClass="bg-ember" rotate="-3deg" delay={650} className="left-0 top-[190px] z-20 w-[84%]">
            <p className="text-base font-medium tracking-[-0.02em] text-ink">Gap: benefit is task-dependent</p>
            <p className="mt-1 text-xs text-ink/55">3 studies disagree · methodological gap</p>
            <div className="mt-3 border-l-2 border-pink bg-[#fff4f9] px-3 py-2 text-[13px] leading-snug text-ink/80">
              &ldquo;Gains from chain-of-thought{" "}
              <span className="hero-squiggle" style={d(1700)}>shrink</span> on tasks without multi-step structure.&rdquo;
            </div>
            <p className="mt-2 font-mono text-[10px] text-ink/45">[7] · excerpt · page 7 · OpenAlex</p>
          </StackCard>

          <StackCard tag="WRITING" tagClass="bg-lilac" rotate="1.5deg" delay={850} className="right-0 top-[372px] z-10 hidden w-[70%] sm:block">
            <p className="text-base font-medium tracking-[-0.02em] text-ink">Maya and Leo are editing</p>
            <p className="mt-1 text-xs text-ink/55">2 figures, 1 table and 24 references in place</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="bg-pink px-3 py-1.5 text-xs font-medium text-ink">Export DOCX</span>
              <span className="font-mono text-[10px] text-ink/45">PDF · LaTeX · BibTeX</span>
            </div>
          </StackCard>

          {/* Dash hops up from behind the bottom of the stack */}
          <div className="absolute -bottom-4 -right-4 z-[25] w-[190px] sm:-left-14 sm:right-auto sm:w-[220px] lg:-bottom-6">
            <div
              className="transition-[transform,opacity] duration-700 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)]"
              style={{ transform: dashUp ? "translateY(0)" : "translateY(40%)", opacity: dashUp ? 1 : 0 }}
            >
              <Mascot3D
                onReady={() => setDashReady(true)}
                className="pointer-events-auto w-full drop-shadow-[0_24px_36px_rgba(120,40,90,0.25)]"
              />
            </div>
          </div>
        </div>
      </div>

      <noscript>
        <style>{`.hero-letter,.hero-pop,.hero-rise,.hero-deal{opacity:1!important}`}</style>
      </noscript>
    </div>
  );
}
