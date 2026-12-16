import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getOwnedProject } from "@/lib/access";
import * as repo from "@/lib/repo";
import { guard } from "@/lib/security";
import { llmEnabled, llmText } from "@/lib/ai/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AskInput = z.object({
  question: z.string().trim().min(2).max(1000),
  context: z.string().trim().max(4000).optional(),
});

const clip = (s: string | null | undefined, n: number) =>
  !s ? "" : s.length > n ? `${s.slice(0, n)}…` : s;

function heuristicAnswer(
  question: string,
  bundle: NonNullable<Awaited<ReturnType<typeof repo.getBundle>>>,
  context?: string,
) {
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
        .map(({ p, insight }) => `${p.title}${p.year ? ` (${p.year})` : ""}${insight?.findings?.length ? ` — ${clip(insight.findings.join("; "), 180)}` : ""}`)
        .join("; ")}.`,
    );
  }
  if (gaps.length) {
    parts.push(`Gaps: ${gaps.map(({ g }) => `${g.title} — ${clip(g.question, 160)}`).join("; ")}.`);
  }
  if (parts.length) return parts.join("\n\n");

  return `I couldn't find anything specific to that in “${bundle.project.title}”. It has ${bundle.papers.length} papers, ${bundle.gaps.length} gaps and ${bundle.graph?.themes.length ?? 0} themes. Try asking about a topic from the library, or say “status”.`;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "mascot:ask", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getOwnedProject(id);
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = AskInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ask a question about this project" }, { status: 400 });
  }

  const bundle = await repo.getBundle(id);
  if (!bundle) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  if (llmEnabled()) {
    try {
      const context = [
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
        parsed.data.context
          ? `Selected context from the researcher's screen:\n${clip(parsed.data.context, 4000)}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      const answer = await llmText({
        system:
          "You are Dash, Klarity's friendly research bunny assistant. Answer the researcher's question about their project using only the project context provided. Be concise (2-5 sentences), accurate, and cite paper titles when relevant. If the context does not contain the answer, say so and suggest what they can do in the workspace.",
        user: `${context}\n\nQuestion: ${parsed.data.question}`,
        maxTokens: 450,
        temperature: 0.2,
      });
      if (answer) return NextResponse.json({ answer, engine: "llm" });
    } catch (e) {
      console.warn("[ask] LLM failed, using heuristic:", (e as Error).message);
    }
  }

  return NextResponse.json({
    answer: heuristicAnswer(parsed.data.question, bundle, parsed.data.context),
    engine: "heuristic",
  });
}
