"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Mascot3D } from "@/components/mascot/Mascot3D";
import { Button } from "@/components/ui";

const KEY = "klarity.onboarding.v1";

type Step = {
  kicker: string;
  title: string;
  body: string;
  bullets: string[];
  tab?: string;
};

const STEPS: Step[] = [
  {
    kicker: "Welcome",
    title: "One question in. A living review out.",
    body: "Klarity turns a research question into a paper library, an evidence graph, research gaps, a cited literature review and a full manuscript draft — and keeps watching for new papers.",
    bullets: [
      "Everything runs on a durable workflow, so long steps survive failures.",
      "You stay in control: approve the library before synthesis, edit any draft.",
    ],
  },
  {
    kicker: "1 · Discover",
    title: "Library & Screening",
    body: "Start a project with a research question. Klarity searches OpenAlex and arXiv, pulls the most relevant papers and analyses each one in parallel.",
    bullets: [
      "Library — every paper with its summary, claims and citations; pin the ones that matter.",
      "Explore — search OpenAlex, arXiv and Semantic Scholar yourself and add papers straight to the library.",
      "Screen — include, exclude or mark uncertain. In a team, everyone decides for themselves and disagreements are flagged.",
      "Approve the library when it looks right so synthesis can begin.",
    ],
    tab: "library",
  },
  {
    kicker: "2 · Synthesise",
    title: "Evidence, Gaps & Review",
    body: "Once approved, the workflow builds an evidence graph, finds open gaps and writes a citation-backed review — with two writing styles A/B tested for coverage.",
    bullets: [
      "Evidence — themes, consensus and supporting/contradicting links.",
      "Gaps — open questions you could build your next study around.",
      "Review — click any [n] citation to verify the source and excerpt.",
    ],
    tab: "evidence",
  },
  {
    kicker: "3 · Write",
    title: "Paper, Figures & Data",
    body: "Draft a complete manuscript, add scientific figures and tables, paste or upload data for descriptive statistics, then export in publication formats.",
    bullets: [
      "Paper — draft, edit (together, if you have a team), insert figures and tables, and export DOCX, PDF, LaTeX, Markdown, JATS XML, BibTeX and RIS.",
      "Figures — describe a diagram or paste data and AI builds diagrams, molecules, charts and tables; upload images too.",
      "Data — paste data or upload a CSV for descriptive stats, correlations and group tests.",
    ],
    tab: "paper",
  },
  {
    kicker: "4 · Check & Share",
    title: "Integrity & Sharing",
    body: "Check references for retractions before submitting, then share the project with collaborators or reviewers.",
    bullets: [
      "Integrity — OpenAlex retraction and parody checks plus local metadata flags.",
      "Share — public links with read-only, comment or edit-draft access; no account needed.",
      "Pre-submission checks live in the Paper tab.",
    ],
    tab: "integrity",
  },
  {
    kicker: "5 · Ongoing",
    title: "Memory, Monitor & Team",
    body: "The Ongoing group in the navigation keeps the project alive after the first review — capture your own thinking, watch the literature for new papers, and work with collaborators.",
    bullets: [
      "Memory — add notes, hypotheses and decisions; Klarity digests them into a living summary with open questions.",
      "Monitor — the night-watchman checks for newly published papers on your question every day; use “Check now” any time.",
      "Team — invite people as viewers, commenters or editors, and mention them in comments with @.",
    ],
    tab: "memory",
  },
  {
    kicker: "6 · Stay in control",
    title: "Logs, settings & Dash",
    body: "Open the gear menu in the project topbar for logs, share and delete. Dash, your boba-sipping research bunny in the corner, can run the workspace for you — by typing or talking.",
    bullets: [
      "Logs — every workflow step, with the Inngest primitive that ran it.",
      "Dash — chat through the project (“what are the gaps?”), select any text or click an image to ask about it, or command it: “hey Dash, draft full paper”, “create read-only share link”, “add comment: looks good”.",
    ],
    tab: "logs",
  },
  {
    kicker: "Done",
    title: "You're ready to research.",
    body: "Open the demo project to explore every screen, or start your own project with a research question. Ask Dash for a tour any time, or replay it from Settings.",
    bullets: [],
  },
];

export function OnboardingTour() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [docked, setDocked] = useState(false);
  const [step, setStep] = useState(0);
  const [demoId, setDemoId] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) !== "1") setVisible(true);
    } catch {
      /* storage unavailable */
    }
    const reopen = () => {
      setStep(0);
      setDocked(false);
      setVisible(true);
    };
    window.addEventListener("klarity-onboarding-open", reopen);
    return () => window.removeEventListener("klarity-onboarding-open", reopen);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/projects");
        if (!res.ok) return;
        const data = (await res.json()) as {
          projects?: { id: string; status: string }[];
        };
        const list = data.projects ?? [];
        const pick = list.find((p) => p.status === "ready") ?? list[0];
        if (!cancelled && pick) setDemoId(pick.id);
      } catch {
        /* tour still works without a demo project */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  function close() {
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
    setDocked(false);
  }

  function openScreen(tab?: string) {
    if (!tab) {
      // Final step: finish the tour and open the project.
      close();
      router.push(demoId ? `/projects/${demoId}` : "/projects");
      return;
    }
    // Keep the tour open as a docked card while showing the screen.
    setDocked(true);
    router.push(demoId ? `/projects/${demoId}?tab=${tab}` : "/projects");
  }

  function goToStep(next: number) {
    setStep(next);
    if (docked) {
      const tab = STEPS[next]?.tab;
      if (tab) router.push(demoId ? `/projects/${demoId}?tab=${tab}` : "/projects");
    }
  }

  if (!visible) return null;
  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  const card = (
    <div
      className={
        docked
          ? "max-h-[60vh] w-full overflow-y-auto border border-line bg-panel p-4 shadow-2xl"
          : "max-h-[90vh] w-full max-w-lg overflow-y-auto border border-line bg-panel p-5 shadow-2xl sm:p-6"
      }
    >
        <div className="flex items-start gap-3">
          <MascotHeader />
          <div className="min-w-0 flex-1">
            <p className="label text-pink">{current.kicker}</p>
            <h2
              id="onboarding-title"
              className="mt-1.5 text-xl font-medium tracking-tight text-fg sm:text-2xl"
            >
              {current.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Skip onboarding"
            className="flex h-7 w-7 shrink-0 items-center justify-center text-muted transition-colors hover:text-fg"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </div>

        <p className="mt-3 text-sm leading-6 text-muted">{current.body}</p>

        {current.bullets.length > 0 && (
          <ul className="mt-4 space-y-2">
            {current.bullets.map((bullet) => (
              <li key={bullet} className="flex gap-2.5 text-xs leading-5 text-fg">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-pink" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex items-center gap-1.5" aria-label="Tour progress">
          {STEPS.map((s, i) => (
            <button
              key={s.kicker}
              type="button"
              aria-label={`Step ${i + 1}: ${s.kicker}`}
              aria-current={i === step ? "step" : undefined}
              onClick={() => goToStep(i)}
              className={`h-1.5 flex-1 transition-colors ${
                i === step ? "bg-pink" : i < step ? "bg-pink/40" : "bg-line"
              }`}
            />
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={close}
            className="text-xs text-muted transition-colors hover:text-fg"
          >
            {docked ? "End tour" : "Skip tour"}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {step > 0 && (
              <Button size="sm" variant="ghost" onClick={() => goToStep(step - 1)}>
                Back
              </Button>
            )}
            {current.tab && (
              <Button size="sm" variant="secondary" onClick={() => openScreen(current.tab)}>
                {docked ? "Open this screen" : "Show this screen"}
              </Button>
            )}
            {isLast ? (
              <Button size="sm" onClick={() => openScreen()}>
                {demoId ? "Open demo project" : "Start a project"}
              </Button>
            ) : (
              <Button size="sm" onClick={() => goToStep(step + 1)}>
                Next
              </Button>
            )}
          </div>
        </div>
    </div>
  );

  if (docked) {
    return (
      <div
        className="fixed bottom-4 left-1/2 z-[60] w-[min(460px,calc(100vw-1.5rem))] -translate-x-1/2"
        role="dialog"
        aria-label="Onboarding tour"
      >
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      {card}
    </div>
  );
}

function MascotHeader() {
  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center">
      <Mascot3D className="w-11" animate autonomous={false} interactive={false} />
    </span>
  );
}
