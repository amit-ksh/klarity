import { z } from "zod";

/* ───────────────────────── Literature ───────────────────────── */

export const PaperSchema = z.object({
  id: z.string(),
  source: z.enum(["openalex", "arxiv"]),
  title: z.string(),
  abstract: z.string(),
  year: z.number().nullable(),
  authors: z.array(z.string()),
  venue: z.string().nullable(),
  url: z.string().nullable(),
  citations: z.number().default(0),
  topics: z.array(z.string()).default([]),
  pinned: z.boolean().default(false),
  addedAt: z.string(),
  /** set when the paper arrived via the Research Monitor rather than initial discovery */
  fromMonitor: z.boolean().default(false),
});
export type Paper = z.infer<typeof PaperSchema>;

/* ───────────────────────── Paper intelligence ───────────────────────── */

export const ClaimSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** how strongly the paper asserts it */
  strength: z.enum(["strong", "moderate", "tentative"]).default("moderate"),
});
export type Claim = z.infer<typeof ClaimSchema>;

/** What the LLM must return for one paper. */
export const PaperInsightLLMSchema = z.object({
  objective: z.string(),
  methodology: z.string(),
  findings: z.array(z.string()).min(1).max(6),
  limitations: z.array(z.string()).max(5).default([]),
  futureWork: z.array(z.string()).max(4).default([]),
  claims: z
    .array(z.object({ text: z.string(), strength: z.enum(["strong", "moderate", "tentative"]).catch("moderate") }))
    .min(1)
    .max(4),
  studyType: z.string().default("unspecified"),
  sampleSize: z.string().nullable().default(null),
});

export const PaperInsightSchema = PaperInsightLLMSchema.extend({
  paperId: z.string(),
  claims: z.array(ClaimSchema),
  engine: z.enum(["llm", "heuristic"]),
  analyzedAt: z.string(),
});
export type PaperInsight = z.infer<typeof PaperInsightSchema>;

/* ───────────────────────── Evidence graph ───────────────────────── */

export const StanceSchema = z.enum(["supports", "contradicts", "mixed"]);
export type Stance = z.infer<typeof StanceSchema>;

export const EvidenceThemeLLMSchema = z.object({
  themes: z
    .array(
      z.object({
        label: z.string(),
        statement: z.string(),
        links: z
          .array(z.object({ paperId: z.string(), stance: StanceSchema.catch("supports"), evidence: z.string() }))
          .min(1),
      }),
    )
    .min(1)
    .max(8),
});

export const EvidenceGraphSchema = z.object({
  themes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      statement: z.string(),
      consensus: z.number(), // -1 (contested) … 1 (agreed)
      links: z.array(z.object({ paperId: z.string(), stance: StanceSchema, evidence: z.string() })),
    }),
  ),
  engine: z.enum(["llm", "heuristic"]),
  builtAt: z.string(),
});
export type EvidenceGraph = z.infer<typeof EvidenceGraphSchema>;

/* ───────────────────────── Gaps ───────────────────────── */

export const GapKind = z.enum(["methodological", "population", "contradiction", "temporal", "unexplored"]);

export const GapsLLMSchema = z.object({
  gaps: z
    .array(
      z.object({
        title: z.string(),
        kind: GapKind.catch("unexplored"),
        rationale: z.string(),
        question: z.string(),
        paperIds: z.array(z.string()).default([]),
        confidence: z.number().min(0).max(1).catch(0.5),
      }),
    )
    .min(1)
    .max(6),
});
export const GapSchema = GapsLLMSchema.shape.gaps.element.extend({ id: z.string() });
export type Gap = z.infer<typeof GapSchema>;

/* ───────────────────────── Review ───────────────────────── */

export const ReviewSchema = z.object({
  variant: z.string(),
  markdown: z.string(),
  citedPaperIds: z.array(z.string()),
  coverage: z.number(),
  engine: z.enum(["llm", "heuristic"]),
  writtenAt: z.string(),
  rating: z.enum(["helpful", "not-helpful"]).nullable().default(null),
  /** Inngest run that selected the review-style variant, used to score the 👍/👎 later. */
  experimentRunId: z.string().nullable().default(null),
  /** Maps the numeric citations in the markdown to paper ids. */
  references: z
    .array(z.object({ n: z.number(), paperId: z.string() }))
    .default([]),
});
export type Review = z.infer<typeof ReviewSchema>;

/* ───────────────────────── Memory / Monitor ───────────────────────── */

export const NoteSchema = z.object({
  id: z.string(),
  text: z.string().min(1).max(4000),
  kind: z.enum(["note", "hypothesis", "decision"]).default("note"),
  paperId: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type Note = z.infer<typeof NoteSchema>;

export const MemoryDigestSchema = z.object({
  summary: z.string(),
  openQuestions: z.array(z.string()),
  linkedPaperIds: z.array(z.string()),
  noteCount: z.number(),
  engine: z.enum(["llm", "heuristic"]),
  updatedAt: z.string(),
});
export type MemoryDigest = z.infer<typeof MemoryDigestSchema>;

export const MonitorStateSchema = z.object({
  active: z.boolean(),
  interval: z.string(),
  checks: z.number(),
  lastCheckedAt: z.string().nullable(),
  nextCheckAt: z.string().nullable(),
  newPaperIds: z.array(z.string()),
});
export type MonitorState = z.infer<typeof MonitorStateSchema>;

/* ───────────────────────── Project ───────────────────────── */

export const ProjectStatus = z.enum([
  "queued",
  "discovering",
  "analyzing",
  "awaiting-approval",
  "synthesizing",
  "writing",
  "ready",
  "failed",
]);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

export const ProjectSchema = z.object({
  id: z.string(),
  title: z.string(),
  question: z.string(),
  status: ProjectStatus,
  error: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
  runtime: z.enum(["inngest", "inline"]),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectInput = z.object({
  title: z.string().trim().min(3, "Give the project a name").max(120),
  question: z.string().trim().min(12, "Describe the research question in a sentence").max(600),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInput>;

export const CreateNoteInput = NoteSchema.pick({ text: true, kind: true, paperId: true });

export const LogEntrySchema = z.object({
  at: z.string(),
  step: z.string(),
  primitive: z.string().nullable(),
  message: z.string(),
  level: z.enum(["info", "success", "warn", "error"]),
});
export type LogEntry = z.infer<typeof LogEntrySchema>;

/** Everything the workspace UI needs, assembled from individual records. */
export type ProjectBundle = {
  project: Project;
  papers: Paper[];
  insights: Record<string, PaperInsight>;
  progress: { analyzed: number; total: number; batches: number };
  graph: EvidenceGraph | null;
  gaps: Gap[];
  review: Review | null;
  notes: Note[];
  memory: MemoryDigest | null;
  monitor: MonitorState | null;
  log: LogEntry[];
};
