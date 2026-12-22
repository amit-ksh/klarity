import "server-only";
import * as repo from "./repo";
import { llmEnabled, llmText } from "./ai/client";

export type AskResult = { answer: string; engine: "llm" | "heuristic" };

const clip = (s: string | null | undefined, n: number) =>
  !s ? "" : s.length > n ? `${s.slice(0, n)}…` : s;

export function heuristicAnswer(
  question: string,
  bundle: NonNullable<Awaited<ReturnType<typeof repo.getBundle>>>,
  context?: string,
): string {
  const words = `${question} ${context ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const score = (text: string) => {
    const lower = text.toLowerCase();
    return words.reduce((n, w) => (lower.includes(w) ? n + 1 : n), 0);
  };

  const papers = bundle.papers
    .map((p) => {
      const insight = bundle.insights[p.id];
      const text = [
        p.title,
        p.venue ?? "",
        ...(p.authors ?? []),
        insight?.objective ?? "",
        ...(insight?.findings ?? []),
        ...(insight?.claims ?? []).map((c) => c.text),
      ].join(" ");
      return { p, insight, s: score(text) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);

  const gaps = bundle.gaps
    .map((g) => ({ g, s: score(`${g.title} ${g.question} ${g.rationale ?? ""}`) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2);

  const themes = (bundle.graph?.themes ?? [])
    .map((t) => ({ t, s: score(`${t.label} ${t.statement}`) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2);

  const parts: string[] = [];
  if (themes.length) {
    parts.push(
      `Themes: ${themes
        .map(({ t }) => `${t.label} — ${clip(t.statement, 180)} (consensus ${t.consensus.toFixed(2)})`)
        .join("; ")}.`,
    );
  }
  if (papers.length) {
    parts.push(
      `Papers: ${papers
        .map(
          ({ p, insight }) =>
            `${p.title}${p.year ? ` (${p.year})` : ""}${insight?.findings?.length ? ` — ${clip(insight.findings.join("; "), 180)}` : ""}`,
        )
        .join("; ")}.`,
    );
  }
  if (gaps.length) {
    parts.push(`Gaps: ${gaps.map(({ g }) => `${g.title} — ${clip(g.question, 160)}`).join("; ")}.`);
  }
  if (parts.length) return parts.join("\n\n");

  return `I couldn't find anything specific to that in “${bundle.project.title}”. It has ${bundle.papers.length} papers, ${bundle.gaps.length} gaps and ${bundle.graph?.themes.length ?? 0} themes. Try asking about a topic from the library, or say “status”.`;
}

/** Answer a question about one project, using the LLM when configured and a heuristic fallback. */
export async function answerForBundle(
  bundle: NonNullable<Awaited<ReturnType<typeof repo.getBundle>>>,
  question: string,
  context?: string,
): Promise<AskResult> {
  if (llmEnabled()) {
    try {
      const ctx = [
        `Project: ${bundle.project.title}`,
        `Research question: ${bundle.project.question}`,
        `Status: ${bundle.project.status}`,
        `Papers (${bundle.papers.length}):`,
        ...bundle.papers.slice(0, 15).map((p) => {
          const insight = bundle.insights[p.id];
          const brief = insight
            ? [insight.objective, ...(insight.findings ?? [])].filter(Boolean).join(" ")
            : "";
          return `- ${p.title}${p.authors?.length ? ` — ${p.authors.slice(0, 3).join(", ")}` : ""}${p.year ? ` (${p.year})` : ""}${p.venue ? `, ${p.venue}` : ""}${brief ? `: ${clip(brief, 400)}` : ""}`;
        }),
        bundle.graph?.themes?.length
          ? `Themes: ${bundle.graph.themes
              .map((t) => `${t.label} (consensus ${t.consensus.toFixed(2)}): ${clip(t.statement, 300)}`)
              .join("; ")}`
          : "",
        bundle.gaps.length
          ? `Gaps: ${bundle.gaps.map((g) => `${g.title}: ${clip(g.question, 200)}`).join("; ")}`
          : "",
        bundle.review ? `Literature review excerpt:\n${clip(bundle.review.markdown, 5000)}` : "",
        bundle.manuscript ? `Manuscript excerpt:\n${clip(bundle.manuscript.markdown, 4000)}` : "",
        context ? `Selected context from the researcher's screen:\n${clip(context, 4000)}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const answer = await llmText({
        system:
          "You are Dash, Klarity's friendly research bunny assistant. Answer the researcher's question using the project context provided. Be concise (2-5 sentences), accurate, and cite paper titles when relevant. If the context does not contain the answer, say so and suggest what they can do in the workspace.",
        user: `${ctx}\n\nQuestion: ${question}`,
        maxTokens: 450,
        temperature: 0.2,
      });
      if (answer) return { answer, engine: "llm" };
    } catch (e) {
      console.warn("[ask] LLM failed, using heuristic:", (e as Error).message);
    }
  }
  return { answer: heuristicAnswer(question, bundle, context), engine: "heuristic" };
}

/**
 * Pick the project most relevant to a question/selection across all of the user's projects.
 * Used when Dash is asked from outside a project workspace (e.g. the projects page).
 */
export async function findBestProjectForQuestion(
  userId: string,
  question: string,
  context?: string,
): Promise<{ bundle: NonNullable<Awaited<ReturnType<typeof repo.getBundle>>>; score: number } | null> {
  const projects = await repo.listAccessibleProjects(userId);
  if (!projects.length) return null;
  const words = `${question} ${context ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);

  const bundles = (
    await Promise.all(projects.map((p) => repo.getBundle(p.id)))
  ).filter((b): b is NonNullable<typeof b> => Boolean(b));
  if (!bundles.length) return null;

  let best = bundles[0];
  let bestScore = -1;
  for (const bundle of bundles) {
    const hay = [
      bundle.project.title,
      bundle.project.question,
      ...bundle.papers.slice(0, 20).map((p) => `${p.title} ${bundle.insights[p.id]?.objective ?? ""}`),
      ...bundle.gaps.map((g) => `${g.title} ${g.question}`),
      ...(bundle.graph?.themes ?? []).map((t) => `${t.label} ${t.statement}`),
    ]
      .join(" ")
      .toLowerCase();
    let score = words.reduce((n, w) => (hay.includes(w) ? n + 1 : n), 0);
    if (bundle.project.status === "ready") score += 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = bundle;
    }
  }
  return { bundle: best, score: bestScore };
}
