import "server-only";
import { llmJson, llmText, LlmTransientError } from "./client";
import {
  EvidenceThemeLLMSchema,
  GapsLLMSchema,
  PaperInsightLLMSchema,
  type EvidenceGraph,
  type Gap,
  type MemoryDigest,
  type Note,
  type Paper,
  type PaperInsight,
  type Review,
  type Stance,
} from "@/lib/schemas";
import { z } from "zod";

/**
 * The research "brain". Every capability has an LLM path (Fireworks / any OpenAI-compatible
 * endpoint) and a deterministic heuristic path, so the product works end-to-end without keys
 * and degrades gracefully when the model misbehaves.
 */

const at = () => new Date().toISOString();
const sentences = (t: string) =>
  t
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25);

const has = (s: string, words: string[]) => words.some((w) => s.toLowerCase().includes(w));
const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

async function withFallback<T>(llm: () => Promise<T | null>, heuristic: () => T): Promise<{ value: T; engine: "llm" | "heuristic" }> {
  try {
    const v = await llm();
    if (v !== null) return { value: v, engine: "llm" };
  } catch (e) {
    if (e instanceof LlmTransientError) throw e; // let the workflow retry with backoff
    console.warn("[intelligence] LLM path failed, using heuristic:", (e as Error).message);
  }
  return { value: heuristic(), engine: "heuristic" };
}

/* ───────────────────────── Paper intelligence ───────────────────────── */

export async function analyzePaper(paper: Paper, question: string): Promise<PaperInsight> {
  const { value, engine } = await withFallback(
    () =>
      llmJson({
        schema: PaperInsightLLMSchema,
        maxTokens: 3000,
        system:
          "You are a meticulous research analyst helping a PhD student. Extract a structured, faithful summary of a paper from its abstract. Never invent numbers that are not in the text.",
        user: `Research question of the student: ${question}

Paper: "${paper.title}" (${paper.year ?? "n.d."})
Abstract: ${paper.abstract.slice(0, 3500)}

Return JSON: {"objective": string, "methodology": string, "findings": string[1-5], "limitations": string[0-4], "futureWork": string[0-3], "claims": [{"text": string, "strength": "strong"|"moderate"|"tentative"}] (1-3 atomic, testable claims), "studyType": string (e.g. RCT, meta-analysis, simulation, survey, benchmark), "sampleSize": string|null}`,
      }),
    () => heuristicInsight(paper),
  );
  return {
    ...value,
    paperId: paper.id,
    claims: value.claims.map((c, i) => ({ id: `${paper.id}:c${i}`, text: c.text, strength: c.strength })),
    engine,
    analyzedAt: at(),
  };
}

function heuristicInsight(p: Paper): z.infer<typeof PaperInsightLLMSchema> {
  const ss = sentences(p.abstract);
  const method =
    ss.find((s) => has(s, ["we propose", "we use", "we develop", "method", "using", "we conducted", "participants", "dataset", "we train"])) ??
    ss[1] ??
    ss[0] ??
    p.title;
  const findings = ss.filter((s) =>
    has(s, ["result", "show", "find", "found", "demonstrate", "reveal", "improve", "outperform", "associated", "significant", "suggest"]),
  );
  const limitations = ss.filter((s) => has(s, ["however", "limit", "although", "despite", "remain", "unclear", "small sample", "not "]));
  const future = ss.filter((s) => has(s, ["future", "further research", "should", "warrant", "open question"]));
  const best = (findings.length ? findings : ss.slice(-2)).slice(0, 4);
  const n = p.abstract.match(/\b(n\s*=\s*\d[\d,]*|\d[\d,]{1,8}\s+(participants|patients|subjects|samples|images|students|adults|children))\b/i);
  return {
    objective: clip(ss[0] ?? p.title, 260),
    methodology: clip(method, 260),
    findings: best.map((s) => clip(s)),
    limitations: limitations.slice(0, 3).map((s) => clip(s)),
    futureWork: future.slice(0, 2).map((s) => clip(s)),
    claims: best.slice(0, 2).map((s) => ({
      text: clip(s, 180),
      strength: has(s, ["significant", "demonstrate", "outperform", "robust"]) ? "strong" : has(s, ["may", "suggest", "might", "could"]) ? "tentative" : "moderate",
    })),
    studyType: has(p.abstract, ["meta-analysis"])
      ? "meta-analysis"
      : has(p.abstract, ["randomized", "randomised"])
        ? "RCT"
        : has(p.abstract, ["survey", "questionnaire"])
          ? "survey"
          : has(p.abstract, ["review"])
            ? "review"
            : has(p.abstract, ["simulation", "model"])
              ? "modelling"
              : "empirical study",
    sampleSize: n?.[0] ?? null,
  };
}

/* ───────────────────────── Evidence graph ───────────────────────── */

export async function buildEvidenceGraph(question: string, papers: Paper[], insights: PaperInsight[]): Promise<EvidenceGraph> {
  const byId = new Map(papers.map((p) => [p.id, p]));
  const valid = new Set(papers.map((p) => p.id));
  const { value, engine } = await withFallback(
    async () => {
      const res = await llmJson({
        schema: EvidenceThemeLLMSchema,
        maxTokens: 6000,
        system:
          "You connect evidence across academic papers. Group claims into themes (research claims that several papers speak to) and mark, per paper, whether its findings support, contradict or are mixed toward the theme statement. Only use the paper ids given.",
        user: `Research question: ${question}

Papers and their claims:
${insights
  .map((i) => `- [${i.paperId}] ${byId.get(i.paperId)?.title ?? ""} (${byId.get(i.paperId)?.year ?? ""}): ${i.claims.map((c) => c.text).join(" | ")}`)
  .join("\n")}

Return JSON: {"themes": [{"label": short 2-5 word name, "statement": one-sentence testable claim, "links": [{"paperId": id, "stance": "supports"|"contradicts"|"mixed", "evidence": short quote/paraphrase}]}]} with 3-5 themes and at most 6 links per theme; keep each evidence under 20 words; prefer themes where papers disagree.`,
      });
      return res
        ? res.themes
            .map((t) => ({ ...t, links: t.links.filter((l) => valid.has(l.paperId)) }))
            .filter((t) => t.links.length > 0)
        : null;
    },
    () => heuristicThemes(papers, insights),
  );
  return {
    themes: value.map((t, i) => {
      const s = t.links.reduce((acc, l) => acc + (l.stance === "supports" ? 1 : l.stance === "contradicts" ? -1 : 0), 0);
      return { id: `t${i}`, label: t.label, statement: t.statement, consensus: t.links.length ? s / t.links.length : 0, links: t.links };
    }),
    engine,
    builtAt: at(),
  };
}

function heuristicThemes(papers: Paper[], insights: PaperInsight[]) {
  // cluster by shared topic label, fall back to salient keywords
  const groups = new Map<string, Paper[]>();
  for (const p of papers) {
    const keys = p.topics.length ? p.topics.slice(0, 2) : keywords(`${p.title} ${p.abstract}`).slice(0, 2);
    for (const k of keys) groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const ins = new Map(insights.map((i) => [i.paperId, i]));
  const ranked = [...groups.entries()].filter(([, ps]) => ps.length >= 2).sort((a, b) => b[1].length - a[1].length);
  const themes = (ranked.length ? ranked : [...groups.entries()]).slice(0, 6).map(([label, ps]) => ({
    label: label.length > 40 ? label.slice(0, 40) : label,
    statement: `Work on ${label.toLowerCase()} reports consistent, positive effects relevant to the research question.`,
    links: ps.slice(0, 8).map((p) => {
      const text = `${ins.get(p.id)?.findings.join(" ") ?? ""} ${p.abstract}`.toLowerCase();
      const neg = has(text, ["no significant", "did not", "fail", "contrary", "no evidence", "inconsistent", "worse", "decline"]);
      const mixed = has(text, ["however", "mixed", "partially", "depends on", "only when", "moderated"]);
      const stance: Stance = neg ? "contradicts" : mixed ? "mixed" : "supports";
      return { paperId: p.id, stance, evidence: clip(ins.get(p.id)?.findings[0] ?? sentences(p.abstract)[0] ?? p.title, 160) };
    }),
  }));
  return themes;
}

function keywords(text: string) {
  const stop = new Set(
    "this that with from have been were their which these those using based study paper results approach method methods show shows into than also between across about under over more most such while where when they them there here other some many each only both very much well across within without however".split(
      " ",
    ),
  );
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? []) if (!stop.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w[0].toUpperCase() + w.slice(1));
}

/* ───────────────────────── Gap finder ───────────────────────── */

export async function findGaps(question: string, papers: Paper[], insights: PaperInsight[], graph: EvidenceGraph): Promise<Gap[]> {
  const valid = new Set(papers.map((p) => p.id));
  const { value } = await withFallback(
    async () => {
      const res = await llmJson({
        schema: GapsLLMSchema,
        maxTokens: 4000,
        system:
          "You are a senior academic advisor. Identify genuinely under-explored research gaps from a body of literature: methodological weaknesses, under-studied populations or settings, unresolved contradictions, outdated evidence, and unasked questions. Be specific and cite paper ids.",
        user: `Research question: ${question}

Studies:
${insights
  .map((i) => {
    const p = papers.find((x) => x.id === i.paperId);
    return `- [${i.paperId}] ${p?.year ?? ""} ${i.studyType}${i.sampleSize ? `, ${i.sampleSize}` : ""}. Limitations: ${i.limitations.join("; ") || "n/a"}. Future work: ${i.futureWork.join("; ") || "n/a"}`;
  })
  .join("\n")}

Contested themes: ${graph.themes
          .filter((t) => t.consensus < 0.5)
          .map((t) => `${t.label} (consensus ${t.consensus.toFixed(2)})`)
          .join(", ") || "none"}

Return JSON: {"gaps": [{"title": string, "kind": "methodological"|"population"|"contradiction"|"temporal"|"unexplored", "rationale": string, "question": a concrete research question a PhD could pursue, "paperIds": string[], "confidence": 0..1}]} with 3-5 gaps.`,
      });
      return res ? res.gaps.map((g) => ({ ...g, paperIds: g.paperIds.filter((id) => valid.has(id)) })) : null;
    },
    () => heuristicGaps(question, papers, insights, graph),
  );
  return value.map((g, i) => ({ ...g, id: `g${i}` }));
}

function heuristicGaps(question: string, papers: Paper[], insights: PaperInsight[], graph: EvidenceGraph) {
  const gaps: Omit<Gap, "id">[] = [];
  for (const t of graph.themes.filter((t) => t.links.some((l) => l.stance !== "supports")).slice(0, 2)) {
    gaps.push({
      title: `Unresolved evidence on ${t.label.toLowerCase()}`,
      kind: "contradiction",
      rationale: `${t.links.filter((l) => l.stance === "contradicts").length} studies contradict and ${t.links.filter((l) => l.stance === "mixed").length} report mixed results, against ${t.links.filter((l) => l.stance === "supports").length} supporting.`,
      question: `Under which conditions does ${t.label.toLowerCase()} hold, and which moderators explain the divergent findings?`,
      paperIds: t.links.map((l) => l.paperId),
      confidence: 0.7,
    });
  }
  const types = insights.map((i) => i.studyType.toLowerCase());
  if (!types.some((t) => t.includes("rct") || t.includes("random"))) {
    gaps.push({
      title: "No randomised or causal designs",
      kind: "methodological",
      rationale: "The retrieved studies are observational, modelling or review work; none establish causality experimentally.",
      question: `Can a controlled or quasi-experimental design establish causal evidence for: ${clip(question, 120)}`,
      paperIds: insights.slice(0, 4).map((i) => i.paperId),
      confidence: 0.6,
    });
  }
  const years = papers.map((p) => p.year ?? 0).filter(Boolean);
  const recent = years.filter((y) => y >= new Date().getFullYear() - 3).length;
  if (years.length && recent / years.length < 0.3) {
    gaps.push({
      title: "Evidence base is ageing",
      kind: "temporal",
      rationale: `Only ${recent} of ${years.length} papers were published in the last three years.`,
      question: "Do the central findings replicate with contemporary data, tools and populations?",
      paperIds: papers.filter((p) => (p.year ?? 0) < new Date().getFullYear() - 5).map((p) => p.id).slice(0, 5),
      confidence: 0.55,
    });
  }
  const lim = insights.flatMap((i) => i.limitations.map((l) => ({ l, id: i.paperId })));
  if (lim.length) {
    gaps.push({
      title: "Recurring limitation across studies",
      kind: "population",
      rationale: clip(lim[0].l, 200),
      question: "Can a study with broader, more diverse samples address the limitation the existing literature keeps reporting?",
      paperIds: lim.slice(0, 4).map((x) => x.id),
      confidence: 0.5,
    });
  }
  if (!gaps.length)
    gaps.push({
      title: "Sparse direct evidence",
      kind: "unexplored",
      rationale: "Few retrieved papers address the research question head-on.",
      question: clip(question, 200),
      paperIds: [],
      confidence: 0.4,
    });
  return gaps.slice(0, 5);
}

/* ───────────────────────── Literature review ───────────────────────── */

export type ReviewVariant = "thematic" | "debate";

export async function writeReview(
  variant: ReviewVariant,
  question: string,
  papers: Paper[],
  insights: PaperInsight[],
  graph: EvidenceGraph,
  gaps: Gap[],
): Promise<Review> {
  const ref = new Map(papers.map((p, i) => [p.id, i + 1]));
  const ins = new Map(insights.map((i) => [i.paperId, i]));
  const cite = (id: string) => `[${ref.get(id)}]`;

  const style =
    variant === "thematic"
      ? "Organise the review by theme. Each theme gets a '##' heading, synthesises agreement first then nuance."
      : "Organise the review as a structured debate: for each contested claim present the case for, the case against, and an adjudication of the evidence quality.";

  const system = `You write rigorous, citation-backed literature review drafts for PhD students. Use numeric citations like [3] that refer ONLY to the numbered reference list provided. Never cite a number not in the list. Write in academic register, markdown. ${style}`;
  const user = `Research question: ${question}

Numbered references:
${papers.map((p) => `[${ref.get(p.id)}] ${p.authors[0] ?? "Unknown"}${p.authors.length > 1 ? " et al." : ""} (${p.year ?? "n.d."}). ${p.title}. Key findings: ${ins.get(p.id)?.findings.join(" ") ?? ""}`).join("\n")}

Evidence themes:
${graph.themes.map((t) => `- ${t.label}: ${t.statement} | ${t.links.map((l) => `${cite(l.paperId)} ${l.stance}`).join(", ")}`).join("\n")}

Research gaps:
${gaps.map((g) => `- ${g.title}: ${g.rationale}`).join("\n")}

Write ~600-900 words: '# ' title, short introduction, body, a '## Research gaps and future directions' section, and a brief conclusion. Do not include the reference list; it is appended automatically.`;

  const { value: firstDraft, engine: firstEngine } = await withFallback(
    () => llmText({ maxTokens: 5000, system, user }),
    () => heuristicReview(variant, question, papers, ins, graph, gaps, cite),
  );

  const citedIds = (text: string) => {
    const cited = new Set(
      [...text.matchAll(/\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g)].flatMap((m) =>
        m[1].split(/[,–-]/).map((n) => Number(n.trim())),
      ),
    );
    return papers.filter((p) => cited.has(ref.get(p.id)!)).map((p) => p.id);
  };

  let markdown = firstDraft;
  let engine = firstEngine;
  let citedPaperIds = citedIds(markdown);

  // A review without citations is not a literature review. Ask once more with a
  // stricter instruction, then fall back to the cited heuristic draft.
  if (engine === "llm" && citedPaperIds.length === 0) {
    try {
      const retry = await llmText({
        maxTokens: 5000,
        system: `${system}\nCRITICAL: every paragraph must contain at least one numeric citation in square brackets, e.g. [1] or [2,4]. A draft without citations is invalid.`,
        user,
      });
      if (retry) {
        const retryIds = citedIds(retry);
        if (retryIds.length > 0) {
          markdown = retry;
          citedPaperIds = retryIds;
        }
      }
    } catch (e) {
      console.warn("[intelligence] citation retry failed:", (e as Error).message);
    }
    if (citedPaperIds.length === 0) {
      markdown = heuristicReview(variant, question, papers, ins, graph, gaps, cite);
      citedPaperIds = citedIds(markdown);
      engine = "heuristic";
    }
  }

  const refs = `\n\n## References\n\n${papers
    .map((p) => `${ref.get(p.id)}. ${p.authors.slice(0, 3).join(", ")}${p.authors.length > 3 ? " et al." : ""} (${p.year ?? "n.d."}). *${p.title}*. ${p.venue ?? ""}${p.url ? ` ${p.url}` : ""}`)
    .join("\n")}`;
  return {
    variant,
    markdown: markdown + refs,
    citedPaperIds,
    coverage: papers.length ? citedPaperIds.length / papers.length : 0,
    engine,
    writtenAt: at(),
    rating: null,
    experimentRunId: null,
    references: papers.map((p, i) => ({ n: i + 1, paperId: p.id })),
  };
}

function heuristicReview(
  variant: ReviewVariant,
  question: string,
  papers: Paper[],
  ins: Map<string, PaperInsight>,
  graph: EvidenceGraph,
  gaps: Gap[],
  cite: (id: string) => string,
) {
  const years = papers.map((p) => p.year).filter((y): y is number => !!y);
  const span = years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "recent years";
  const intro = `# Literature review: ${clip(question, 110)}\n\nThis draft synthesises ${papers.length} publications spanning ${span}. Evidence is organised ${variant === "thematic" ? "by theme" : "as a debate between supporting and contradicting findings"}, followed by the gaps that remain open.`;
  const body = graph.themes
    .map((t) => {
      const sup = t.links.filter((l) => l.stance === "supports");
      const con = t.links.filter((l) => l.stance !== "supports");
      const line = (l: (typeof t.links)[number]) => `${clip(ins.get(l.paperId)?.findings[0] ?? l.evidence, 200)} ${cite(l.paperId)}`;
      if (variant === "debate") {
        return `## ${t.label}\n\n**Claim.** ${t.statement}\n\n**The case for.** ${sup.map(line).join(" ") || "No retrieved study directly supports this claim."}\n\n**The case against.** ${con.map(line).join(" ") || "No retrieved study contradicts it, though absence of evidence is not evidence of absence."}\n\n**Adjudication.** With ${sup.length} supporting and ${con.length} contradicting or mixed studies, consensus is ${t.consensus > 0.5 ? "relatively strong" : t.consensus > 0 ? "tentative" : "contested"}.`;
      }
      return `## ${t.label}\n\n${t.statement} ${sup.map(line).join(" ")}${con.length ? `\n\nNot all evidence agrees. ${con.map(line).join(" ")}` : ""}`;
    })
    .join("\n\n");
  const gapText = `## Research gaps and future directions\n\n${gaps.map((g) => `- **${g.title}.** ${g.rationale} *${g.question}*`).join("\n")}`;
  const outro = `## Conclusion\n\nThe literature offers ${graph.themes.filter((t) => t.consensus > 0.5).length} well-supported themes and ${graph.themes.filter((t) => t.consensus <= 0.5).length} contested ones. The gaps above mark the most promising directions for original contribution.`;
  return [intro, body, gapText, outro].join("\n\n");
}

/* ───────────────────────── Research memory ───────────────────────── */

export async function digestMemory(question: string, notes: Note[], papers: Paper[]): Promise<MemoryDigest> {
  const valid = new Set(papers.map((p) => p.id));
  const schema = z.object({ summary: z.string(), openQuestions: z.array(z.string()).max(5), linkedPaperIds: z.array(z.string()) });
  const { value, engine } = await withFallback(
    () =>
      llmJson({
        schema,
        system: "You maintain a PhD student's research memory. Condense their notes, hypotheses and decisions into a living summary, surface open questions, and link relevant papers.",
        user: `Research question: ${question}
Papers: ${papers.map((p) => `[${p.id}] ${p.title}`).join("; ")}
Notes (newest first):
${notes.map((n) => `- (${n.kind}) ${n.text}${n.paperId ? ` [about ${n.paperId}]` : ""}`).join("\n")}

Return JSON: {"summary": 2-4 sentences, "openQuestions": string[], "linkedPaperIds": string[]}`,
      }),
    () => {
      const hyp = notes.filter((n) => n.kind === "hypothesis");
      const dec = notes.filter((n) => n.kind === "decision");
      return {
        summary: `${notes.length} entries recorded: ${hyp.length} hypotheses, ${dec.length} decisions. Latest: “${clip(notes[0]?.text ?? "", 140)}”`,
        openQuestions: [...hyp.map((h) => clip(h.text, 120)), ...notes.filter((n) => n.text.includes("?")).map((n) => clip(n.text, 120))].slice(0, 4),
        linkedPaperIds: [...new Set(notes.map((n) => n.paperId).filter((x): x is string => !!x))],
      };
    },
  );
  return { ...value, linkedPaperIds: value.linkedPaperIds.filter((id) => valid.has(id)), noteCount: notes.length, engine, updatedAt: at() };
}
