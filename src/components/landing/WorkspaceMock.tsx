import type { ReactNode } from "react";
import { ConsensusRing, LogoMark, Tag, buttonStyles } from "@/components/ui";
import { Mascot } from "@/components/mascot/Mascot";
import { Panels } from "./Panels";
import { SAMPLE } from "./sample";

/*
 * A picture of the workspace made of real markup. Labels, stages and colours follow
 * WorkspaceClient and its tabs, so update this when those change.
 */

const STAGES = [
  { stage: "Discover", tabs: ["Library", "Explore", "Screen"] },
  { stage: "Synthesise", tabs: ["Evidence", "Gaps", "Review"] },
  { stage: "Write", tabs: ["Data", "Figures", "Paper", "Integrity"] },
  { stage: "Ongoing", tabs: ["Memory", "Monitor", "Team", "Share"] },
];
const COUNTS: Record<string, number> = { Library: 24, Screen: 24, Evidence: 4, Gaps: 5, Review: 1, Figures: 3, Paper: 1, Team: 3 };
const PROJECTS = [
  { title: "Chain-of-thought reasoning", dot: "bg-mint" },
  { title: "Prompt sensitivity", dot: "bg-acid" },
  { title: "Tool use in agents", dot: "bg-lilac" },
];

/** Looks like a button but is only part of the picture. */
const Fake = ({ children, primary }: { children: ReactNode; primary?: boolean }) => (
  <span className={buttonStyles({ size: "sm", variant: primary ? "primary" : "ghost", className: "h-7! px-2.5!" })}>{children}</span>
);

const Box = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <div className="panel min-w-0 p-4">
    <div className="mb-3 flex items-start justify-between gap-3">
      <p className="text-sm font-medium text-fg">{title}</p>
      {action}
    </div>
    {children}
  </div>
);

const Person = ({ name, tone }: { name: string; tone: string }) => (
  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-ink ring-2 ring-ink ${tone}`}>
    {name[0]}
  </span>
);

function Frame({ tab, children }: { tab: string; children: ReactNode }) {
  return (
    <div className="flex bg-ink text-fg lg:min-h-[640px] xl:h-[640px]">
      <div className="hidden w-52 shrink-0 flex-col bg-paper p-4 md:flex">
        <p className="flex items-center gap-2 text-sm font-bold tracking-[-0.03em] text-ink">
          <LogoMark className="h-6! w-6! text-ink" />
          <span>
            Klarity<span className="text-pink">.</span>
          </span>
        </p>
        <p className="label mt-7 text-[10px] text-ink/60">Projects</p>
        <ul className="-mx-2 mt-2 grid grid-cols-[minmax(0,1fr)] gap-0.5 text-xs">
          {PROJECTS.map((p, i) => (
            <li key={p.title} className={`flex min-w-0 items-center gap-2 px-2 py-2 ${i ? "text-ink/60" : "bg-ink/10 font-medium text-ink"}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${p.dot}`} />
              <span className="truncate">{p.title}</span>
            </li>
          ))}
        </ul>
        <p className="mt-auto flex items-center justify-between border-t border-ink/10 pt-3 text-xs text-ink/70">
          Notifications <span className="bg-pink px-1.5 font-mono text-[11px] text-ink">2</span>
        </p>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="mono min-w-0 truncate">
            Projects / <span className="text-fg">Chain-of-thought reasoning</span>
          </p>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden -space-x-1.5 sm:flex">
              <Person name="Maya" tone="bg-lilac" />
              <Person name="Leo" tone="bg-mint" />
              <Person name="Sana" tone="bg-acid" />
            </span>
            <Tag tone="mint">Ready</Tag>
          </div>
        </div>
        <div className="hidden justify-between overflow-hidden border-b border-line px-4 py-2 xl:flex">
          {STAGES.map((s) => (
            <div key={s.stage} className="shrink-0 border-l border-line pl-3 first:border-0 first:pl-0">
              <p className="label text-[10px] leading-none">{s.stage}</p>
              <div className="-ml-1.5 mt-1 flex">
                {s.tabs.map((t) => (
                  <span key={t} className={`flex items-center gap-1 px-1.5 py-1.5 text-xs ${t === tab ? "bg-panel-2 text-fg" : "text-muted"}`}>
                    {t}
                    {COUNTS[t] && <span className="font-mono text-[10px] text-muted">{COUNTS[t]}</span>}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5">{children}</div>
      </div>
    </div>
  );
}

const byline = (p: (typeof SAMPLE)[keyof typeof SAMPLE]) => `${p.authors[0]} et al. · ${p.year}`;

function LibraryScene() {
  return (
    <Frame tab="Library">
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Box title="Library" action={<span className="mono">24 papers · 24 analysed</span>}>
          <div className="border-t border-line py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm leading-5">{SAMPLE.wei.title}</p>
              <Tag tone="outline" className="shrink-0">Leo</Tag>
            </div>
            <p className="mono mt-1">{byline(SAMPLE.wei)}</p>
            <p className="label mt-4 text-[10px]">Atomic claims</p>
            <ul className="mt-2 grid gap-2 text-[13px] leading-5">
              {[
                ["strong", "mint", "Worked examples with steps improve arithmetic reasoning in large models."],
                ["moderate", "acid", "Small models gain little or nothing from the same prompts."],
              ].map(([strength, tone, text]) => (
                <li key={text} className="flex items-start gap-2">
                  <Tag tone={tone as "mint" | "acid"}>{strength}</Tag>
                  <span className="min-w-0 flex-1">{text}</span>
                  <span className="hidden text-xs text-muted sm:block">Verify</span>
                </li>
              ))}
            </ul>
          </div>
          {[SAMPLE.kojima, SAMPLE.sprague].map((p) => (
            <div key={p.id} className="border-t border-line py-3">
              <p className="text-sm leading-5">{p.title}</p>
              <p className="mono mt-1">{byline(p)}</p>
            </div>
          ))}
        </Box>
        <div className="grid content-start gap-4">
          <Box title="Zotero and Mendeley" action={<Tag tone="mint">Connected</Tag>}>
            <p className="text-[13px] leading-5 text-muted">
              Linked to <span className="text-fg">Thesis, chapter 2</span> in Zotero. Last sync: 6 papers in, 3 out.
            </p>
            <div className="mt-3">
              <Fake primary>Sync now</Fake>
            </div>
          </Box>
          <Box title="Add full text">
            <p className="text-[13px] leading-5 text-muted">Upload a PDF and claims come back with page numbers.</p>
          </Box>
        </div>
      </div>
    </Frame>
  );
}

function EvidenceScene() {
  const links = [
    { p: SAMPLE.wei, tone: "mint", stance: "Supports", note: "Clear gains on arithmetic and symbolic problems." },
    { p: SAMPLE.kojima, tone: "mint", stance: "Supports", note: "One added sentence helps, with no examples." },
    { p: SAMPLE.sprague, tone: "ember", stance: "Contradicts", note: "Gains are small outside maths and logic." },
  ] as const;
  return (
    <Frame tab="Evidence">
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Box title="Step-by-step prompting improves reasoning" action={<Tag tone="acid" className="shrink-0">consensus 0.33</Tag>}>
          <div className="flex flex-wrap items-start gap-6">
            <ConsensusRing support={2} contradict={1} size={112} legend />
            <div className="min-w-[220px] flex-1 space-y-4">
              {links.map((l) => (
                <div key={l.p.id} className="border-l border-line pl-3">
                  <p className="flex items-center gap-2">
                    <Tag tone={l.tone}>{l.stance}</Tag>
                    <span className="mono">{l.p.year}</span>
                  </p>
                  <p className="mt-1 text-xs font-medium leading-5">{l.p.title}</p>
                  <p className="text-xs leading-5 text-muted">{l.note}</p>
                </div>
              ))}
            </div>
          </div>
        </Box>
        <Box title="Gaps" action={<span className="mono">5</span>}>
          <ul className="grid gap-4 text-[13px] leading-5">
            <li>
              <Tag tone="ember">Contradiction</Tag>
              <p className="mt-1.5">Does the benefit hold on everyday tasks, or only on maths and logic?</p>
            </li>
            <li>
              <Tag tone="lilac">Population</Tag>
              <p className="mt-1.5">Few studies test languages other than English.</p>
            </li>
            <li>
              <Tag tone="acid">Methodological</Tag>
              <p className="mt-1.5">Prompts differ between studies, so results are hard to compare.</p>
            </li>
          </ul>
        </Box>
      </div>
    </Frame>
  );
}

function ScreenScene() {
  return (
    <Frame tab="Screen">
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid content-start gap-4">
          <div className="flex flex-wrap gap-2">
            <Tag tone="outline">Identified 24</Tag>
            <Tag tone="mint">Included 17</Tag>
            <Tag tone="ember">Excluded 4</Tag>
            <Tag tone="acid">Maybe 2</Tag>
            <Tag tone="ember">Conflicts 1</Tag>
          </div>
          <Box title={SAMPLE.sprague.title} action={<Tag tone="ember">Conflict</Tag>}>
            <ul className="grid gap-1 text-[13px] text-muted">
              <li><span className="text-fg">Maya</span>: include</li>
              <li><span className="text-fg">Leo</span>: exclude · No relevant outcome</li>
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-2 border border-ember/40 bg-ember/10 px-3 py-2 text-xs">
              <span className="min-w-[180px] flex-1">Reviewers disagree. After discussing it, settle on:</span>
              <Fake>Include</Fake>
              <Fake>Exclude</Fake>
              <Fake>Maybe</Fake>
            </div>
          </Box>
          <Box title={SAMPLE.kojima.title} action={<Tag tone="mint">Included</Tag>}>
            <p className="text-[13px] text-muted"><span className="text-fg">Maya</span>: include · <span className="text-fg">Leo</span>: include</p>
          </Box>
        </div>
        <Box title="Team" action={<Tag tone="outline">3</Tag>}>
          <ul className="divide-y divide-line">
            {[
              ["Maya", "owner", "9 papers assigned"],
              ["Leo", "editor", "15 papers assigned"],
              ["Sana", "commenter", "Reads and comments"],
            ].map(([name, role, note]) => (
              <li key={name} className="flex items-center justify-between gap-3 py-3">
                <span>
                  <span className="block text-sm">{name}</span>
                  <span className="block text-xs text-muted">{note}</span>
                </span>
                <Tag tone={role === "owner" ? "pink" : "outline"}>{role}</Tag>
              </li>
            ))}
          </ul>
        </Box>
      </div>
    </Frame>
  );
}

const TASKS = [
  ["Arithmetic", 9],
  ["Symbolic", 6],
  ["Commonsense", 5],
  ["Everyday", 4],
] as const;

function PaperScene() {
  return (
    <Frame tab="Paper">
      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border border-line bg-panel-2/40 px-3 py-2 text-xs">
            <p className="text-muted">
              <span className="text-mint">●</span> Saved <span className="ml-2 text-fg">Leo is here</span>
            </p>
            <span className="flex gap-1">
              <Fake>+ Insert</Fake>
              <Fake primary>Done</Fake>
            </span>
          </div>
          <div className="border border-t-0 border-line bg-panel px-5 py-5 text-[13px] leading-6 sm:px-7">
            <p className="text-lg font-medium tracking-[-0.02em]">3. Results</p>
            <p className="mt-2">
              Prompting for intermediate steps improves arithmetic reasoning <span className="text-pink">[1]</span>, even
              without examples <span className="text-pink">[2]</span>.
            </p>
            <div className="mt-4 border border-line p-3">
              <div className="grid gap-1.5" role="img" aria-label="Bar chart: arithmetic 9, symbolic 6, commonsense 5, everyday 4 papers">
                {TASKS.map(([task, n]) => (
                  <div key={task} className="grid grid-cols-[84px_1fr_20px] items-center gap-2 text-[11px] leading-4 text-muted">
                    <span>{task}</span>
                    <span className="h-3.5 bg-lilac" style={{ width: `${(n / 9) * 100}%` }} />
                    <span className="text-fg">{n}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-muted"><strong className="font-medium text-fg">Figure 1.</strong> Included papers by task.</p>
            </div>
            <p className="relative mt-5 border-l-2 border-mint pl-3">
              <span className="absolute -top-3 left-0 bg-mint px-1.5 text-[10px] font-medium leading-4 text-ink">Leo</span>
              Outside maths and logic the gains are small <span className="text-pink">[4]</span>, so the task should be reported
              <span aria-hidden className="ml-0.5 inline-block h-4 w-px translate-y-0.5 bg-mint motion-safe:animate-pulse" />
            </p>
          </div>
        </div>
        <div className="hidden content-start gap-4 sm:grid">
          <Box title="Comments">
            <p className="text-[13px] leading-5">
              <span className="font-medium">Sana</span>{" "}
              <span className="text-muted">
                <span className="text-pink">@Maya</span> can we add the 2024 study here?
              </span>
            </p>
            <p className="mt-2 border-l border-line pl-3 text-[13px] leading-5">
              <span className="font-medium">Maya</span> <span className="text-muted">Added, see the last paragraph.</span>
            </p>
          </Box>
          <Box title="History">
            <ul className="grid gap-2 text-[13px] text-muted">
              <li><span className="text-fg">Leo</span> · edited just now</li>
              <li><span className="text-fg">Maya</span> · Before supervisor feedback</li>
              <li><span className="text-fg">Klarity</span> · first draft</li>
            </ul>
          </Box>
        </div>
      </div>
    </Frame>
  );
}

function AskScene() {
  return (
    <Frame tab="">
      <div className="mx-auto grid max-w-2xl gap-4 pt-2 lg:pt-8">
        <p className="ml-auto max-w-[85%] bg-paper px-4 py-3 text-sm text-ink">
          Across all projects, what do we know about prompt wording?
        </p>
        <div className="flex items-start gap-3">
          <Mascot className="h-12 w-12 shrink-0" animate={false} />
          <div className="panel min-w-0 flex-1 p-4 text-sm leading-6">
            <p>Two of your projects cover it. Wording changes results in both, and one lists it as an open gap.</p>
            <p className="label mt-4 text-[10px]">Sources</p>
            <ul className="mt-2 grid gap-2 text-[13px] leading-5">
              {[
                ["Paper", SAMPLE.kojima.title, "Chain-of-thought reasoning"],
                ["Theme", "Small wording changes, large differences", "Prompt sensitivity"],
                ["Gap", "Prompts differ between studies", "Chain-of-thought reasoning"],
              ].map(([kind, title, project]) => (
                <li key={title} className="flex items-start gap-2 border border-line px-3 py-2">
                  <Tag tone="outline">{kind}</Tag>
                  <span className="min-w-0">
                    {title}
                    <span className="block text-xs text-muted">{project}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Frame>
  );
}

const SCENES = [
  { id: "read", title: "Read", body: "Each paper becomes claims you can check", panel: <LibraryScene /> },
  { id: "connect", title: "Connect", body: "See who agrees, who doesn't, what's missing", panel: <EvidenceScene /> },
  { id: "screen", title: "Screen", body: "Decide separately, settle conflicts together", panel: <ScreenScene /> },
  { id: "write", title: "Write", body: "Edit one draft at the same time", panel: <PaperScene /> },
  { id: "ask", title: "Ask", body: "One question across all your projects", panel: <AskScene /> },
];

export function WorkspaceMock() {
  return (
    <>
      <div className="border border-ink bg-ink shadow-[0_40px_90px_-45px_rgba(10,10,12,0.55)]">
        <Panels
          label="Parts of the workspace"
          items={SCENES.map(({ id, title, body, panel }) => ({
            id,
            panel,
            tab: (
              <>
                <span className="block text-sm font-semibold tracking-[-0.02em]">{title}</span>
                <span className="mt-1 hidden text-xs leading-4 opacity-70 lg:block">{body}</span>
              </>
            ),
          }))}
          listClassName="grid grid-cols-5 border-b border-line bg-white"
          tabClassName="flex flex-col items-center justify-start border-l border-ink/10 px-1 py-3 text-center text-ink transition-colors first:border-l-0 hover:bg-ink/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pink aria-selected:bg-ink aria-selected:text-fg lg:items-start lg:px-4 lg:py-4 lg:text-left"
        />
      </div>
      <p className="mt-3 text-xs leading-5 text-ink/60">
        A sample project with made-up people and numbers. The papers are real, and the summaries are ours.
      </p>
    </>
  );
}
