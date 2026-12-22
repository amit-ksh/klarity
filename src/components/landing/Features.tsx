import type { ReactNode } from "react";
import { buttonStyles } from "@/components/ui";
import { CITATION_STYLES, MARK, STYLES, readMark, styleDraft, type CitationStyle } from "@/lib/citation-style";
import { Panels } from "./Panels";
import { SAMPLE } from "./sample";

/** A feature: what it does in a sentence, above a small picture of it in the app's light theme. */
function Feature({ title, body, className = "", children }: { title: string; body: string; className?: string; children: ReactNode }) {
  return (
    <article className={`flex min-w-0 flex-col border border-ink/15 bg-white ${className}`}>
      <div className="p-6 sm:p-8 sm:pb-6">
        <h3 className="text-2xl font-semibold leading-tight tracking-[-0.035em]">{title}</h3>
        <p className="mt-2 max-w-lg text-sm leading-6 text-ink/65">{body}</p>
      </div>
      <div data-theme="light" className="mt-auto min-w-0 bg-transparent px-6 pb-6 text-fg sm:px-8 sm:pb-8">
        {children}
      </div>
    </article>
  );
}

const Cite = ({ children }: { children: ReactNode }) => <span className="font-medium text-[#c4146f]">{children}</span>;

/* ── citation styles: the app's own formatter, run at build time ── */

const DRAFT = `Prompting for intermediate steps improves arithmetic reasoning [1], even without examples [2].

## References

1. Wei
2. Kojima`;

/** Citation marks and *italics*, the only formatting these lines use. */
function inline(text: string) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(new RegExp(`${MARK.source}|\\*([^*]+)\\*`, "g"))) {
    out.push(text.slice(last, m.index));
    if (m[3]) out.push(<em key={m.index}>{m[3]}</em>);
    else {
      const { text: label, superscript } = readMark(m[0]);
      out.push(<Cite key={m.index}>{superscript ? <sup>{label}</sup> : label}</Cite>);
    }
    last = m.index + m[0].length;
  }
  return [...out, text.slice(last)];
}

function StyledSample({ style }: { style: CitationStyle }) {
  const styled = styleDraft(
    DRAFT,
    [{ n: 1, paperId: "wei" }, { n: 2, paperId: "kojima" }],
    [SAMPLE.wei, SAMPLE.kojima],
    style,
  ).markdown;
  const [text, list] = styled.split(/\n+## References\n+/);
  return (
    <>
      <p className="text-[15px] leading-7">{inline(text)}</p>
      <p className="mt-4 text-sm font-semibold">References</p>
      <ul className="mt-1.5 grid gap-2 text-xs leading-5 text-muted [overflow-wrap:anywhere]">
        {list.split(/\n+/).filter(Boolean).map((line) => (
          <li key={line}>{inline(line)}</li>
        ))}
      </ul>
    </>
  );
}

const SMALL = [
  {
    title: "Bring your library",
    body: "Link a Zotero or Mendeley collection and copy papers both ways. Nothing is deleted on either side. BibTeX and RIS work too.",
  },
  {
    title: "Get told when it matters",
    body: "Mention someone with @. Replies, assigned papers and new studies land in an inbox, and by email if you want.",
  },
  {
    title: "Keep up after the review",
    body: "With Pro, the research monitor looks for new papers on your question and adds them to the library for you to judge.",
  },
  {
    title: "Check before you submit",
    body: "References are checked for retractions, missing DOIs and duplicates, and the draft for missing sections and captions.",
  },
];

export function Features() {
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Feature
        className="lg:col-span-7"
        title="Every citation leads back to its source"
        body="Click a number in the review to see the passage it rests on, then open the paper itself. With Pro, upload the PDF and you get the page number too."
      >
        <div className="border border-line bg-panel">
          <p className="px-5 py-4 text-[15px] leading-7">
            Asking a model to reason step by step helps even without worked examples{" "}
            <span className="bg-pink px-1 font-medium text-ink">[2]</span>, though the size of the gain depends on the task{" "}
            <Cite>[4]</Cite>.
          </p>
          <div className="border-t border-line bg-panel-2 px-5 py-4 text-sm">
            <p className="font-medium">{SAMPLE.kojima.title}</p>
            <p className="mono mt-1">Kojima et al. · 2022 · arXiv 2205.11916</p>
            <p className="mt-3 border-l-2 border-pink pl-3 text-[13px] leading-5 text-muted">
              &ldquo;…we show that LLMs are decent zero-shot reasoners by simply adding &lsquo;Let&apos;s think step by
              step&rsquo; before each answer.&rdquo;
            </p>
            <a
              href={SAMPLE.kojima.url ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-xs font-medium text-[#c4146f] underline underline-offset-4"
            >
              Open source
            </a>
          </div>
        </div>
      </Feature>

      <Feature
        className="lg:col-span-5"
        title="Figures and tables, right in the text"
        body="Insert a chart, diagram, table or image where you are writing. Numbers update themselves, and Word and PDF files get the real thing."
      >
        <div className="border border-line bg-panel p-4 text-sm">
          <p className="flex flex-wrap gap-1.5 text-xs">
            <span className={buttonStyles({ size: "sm" })}>+ Insert</span>
            {["Chart", "Diagram", "Table", "Image"].map((k) => (
              <span key={k} className="border border-line px-2.5 py-1.5 text-muted">{k}</span>
            ))}
          </p>
          <p className="mt-5 text-xs"><strong>Table 1.</strong> Included papers by task.</p>
          <table className="mt-2 w-full border-y border-fg text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-line">
                <th className="py-2 font-semibold">Task</th>
                <th className="py-2 text-right font-semibold">Papers</th>
                <th className="py-2 text-right font-semibold">Support</th>
              </tr>
            </thead>
            <tbody>
              {[["Arithmetic", 9, 8], ["Symbolic", 6, 5], ["Everyday", 4, 1]].map(([task, n, s]) => (
                <tr key={task}>
                  <td className="py-1.5">{task}</td>
                  <td className="py-1.5 text-right">{n}</td>
                  <td className="py-1.5 text-right">{s}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Feature>

      <Feature
        className="lg:col-span-5"
        title="Write together, lose nothing"
        body="Everyone types in the same draft. Each version records who changed what, and you can compare, name or restore any of them."
      >
        <div className="border border-line bg-panel text-sm">
          <p className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-xs">
            <span><strong>Leo</strong> <span className="text-muted">edited Results</span></span>
            <span className={buttonStyles({ size: "sm", variant: "ghost", className: "h-6! px-0! underline underline-offset-4" })}>Restore</span>
          </p>
          <p className="px-4 py-4 leading-7">
            Step-by-step prompting helps{" "}
            <del className="bg-ember/20 text-[#a32a10]">on every kind of task</del>{" "}
            <ins className="bg-mint/50 no-underline">mainly on maths and logic</ins> <Cite>[4]</Cite>.
          </p>
          <ul className="divide-y divide-line border-t border-line text-xs text-muted">
            <li className="px-4 py-3"><strong className="text-fg">Before supervisor feedback</strong> · Maya</li>
            <li className="px-4 py-3">First draft · Klarity</li>
          </ul>
        </div>
      </Feature>

      <Feature
        className="lg:col-span-7"
        title="Change citation style in one click"
        body="The draft stays the same and the citations follow. Try it: this is the app's own formatter."
      >
        <div className="border border-line bg-panel">
          <Panels
            label="Citation style"
            items={CITATION_STYLES.map((s) => ({ id: s, tab: STYLES[s].label, panel: <StyledSample style={s} /> }))}
            listClassName="flex flex-wrap border-b border-line"
            tabClassName="px-3 py-3 text-xs text-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pink aria-selected:bg-fg aria-selected:font-medium aria-selected:text-white"
            panelClassName="px-5 py-5 sm:min-h-[270px]"
          />
        </div>
      </Feature>

      <ul className="grid border-l border-t border-ink/15 sm:grid-cols-2 lg:col-span-12 lg:grid-cols-4">
        {SMALL.map((f) => (
          <li key={f.title} className="border-b border-r border-ink/15 bg-white p-6">
            <h3 className="text-lg font-semibold tracking-[-0.03em]">{f.title}</h3>
            <p className="mt-2 text-sm leading-6 text-ink/65">{f.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
