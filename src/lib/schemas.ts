import { z } from "zod";
import { CITATION_STYLES } from "./citation-style";

/** Links people can click. Imported files can hold anything, such as `javascript:`. */
const webLink = (value: string | null) => (value && /^https?:\/\//i.test(value.trim()) ? value.trim() : null);

/* ───────────────────────── Literature ───────────────────────── */

export const PaperSchema = z.object({
  id: z.string(),
  source: z.enum(["openalex", "arxiv", "semanticscholar", "imported"]),
  title: z.string(),
  abstract: z.string(),
  year: z.number().nullable(),
  authors: z.array(z.string()),
  venue: z.string().nullable(),
  url: z.string().nullable().transform(webLink),
  citations: z.number().default(0),
  topics: z.array(z.string()).default([]),
  pinned: z.boolean().default(false),
  addedAt: z.string(),
  /** set when the paper arrived via the Research Monitor rather than initial discovery */
  fromMonitor: z.boolean().default(false),
  /** true when a PDF has been uploaded and its text stored */
  hasFullText: z.boolean().default(false),
  fullTextPages: z.number().default(0),
});
export type Paper = z.infer<typeof PaperSchema>;

/* ───────────────────────── Paper intelligence ───────────────────────── */

export const ClaimSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** how strongly the paper asserts it */
  strength: z.enum(["strong", "moderate", "tentative"]).default("moderate"),
  /** verbatim excerpt the claim came from, when available */
  sourceExcerpt: z.string().nullable().default(null),
  /** 1-indexed page in the uploaded full text */
  sourcePage: z.number().nullable().default(null),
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
    .array(
      z.object({
        text: z.string(),
        strength: z.enum(["strong", "moderate", "tentative"]).catch("moderate"),
        sourceExcerpt: z.string().nullable().default(null),
        sourcePage: z.number().nullable().default(null),
      }),
    )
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
  fullTextUsed: z.boolean().default(false),
  /** true when the analysis was reused from an earlier run instead of calling the LLM */
  cached: z.boolean().default(false),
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
  editedAt: z.string().optional(),
  editedBy: z.string().optional(),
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

/* ───────────────────────── Dataset analysis ───────────────────────── */

export const DatasetColumnSchema = z.object({
  name: z.string(),
  type: z.enum(["numeric", "text"]),
});

export const NumericSummarySchema = z.object({
  column: z.string(),
  n: z.number(),
  missing: z.number(),
  mean: z.number(),
  median: z.number(),
  std: z.number(),
  min: z.number(),
  max: z.number(),
});
export type NumericSummary = z.infer<typeof NumericSummarySchema>;

export const CorrelationSchema = z.object({
  a: z.string(),
  b: z.string(),
  r: z.number(),
});
export type Correlation = z.infer<typeof CorrelationSchema>;

export const RegressionSchema = z.object({
  x: z.string(),
  y: z.string(),
  slope: z.number(),
  intercept: z.number(),
  r2: z.number(),
  n: z.number(),
  p: z.number().nullable().default(null),
});
export type Regression = z.infer<typeof RegressionSchema>;

export const GroupTestSchema = z.object({
  kind: z.enum(["t-test", "anova"]),
  groupColumn: z.string(),
  valueColumn: z.string(),
  groups: z.array(z.object({ name: z.string(), n: z.number(), mean: z.number() })),
  statistic: z.number(),
  p: z.number().nullable().default(null),
  effectSize: z.number().nullable().default(null),
  effectLabel: z.string().default(""),
});
export type GroupTest = z.infer<typeof GroupTestSchema>;

export const DatasetAnalysisSchema = z.object({
  filename: z.string(),
  rows: z.number(),
  columns: z.array(DatasetColumnSchema),
  numeric: z.array(NumericSummarySchema),
  correlations: z.array(CorrelationSchema),
  preview: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
    .max(5),
  /** Up to 200 rows kept for chart rendering. Optional for older datasets. */
  sample: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
    .max(200)
    .optional(),
  /** Linear regressions between numeric columns. Optional for older datasets. */
  regressions: z.array(RegressionSchema).optional(),
  /** t-tests / ANOVA comparing a numeric column across groups. Optional. */
  tests: z.array(GroupTestSchema).optional(),
  createdAt: z.string(),
});
export type DatasetAnalysis = z.infer<typeof DatasetAnalysisSchema>;

/* ───────────────────────── Screening & annotations ───────────────────────── */

export const ScreeningDecisionSchema = z.object({
  paperId: z.string(),
  decision: z.enum(["include", "exclude", "maybe", "undecided"]),
  reason: z.string().default(""),
  notes: z.string().default(""),
  updatedAt: z.string(),
  /** true while reviewers disagree; the decision stays "undecided" until someone settles it */
  conflict: z.boolean().default(false),
  /** name of whoever settled a disagreement */
  resolvedBy: z.string().nullable().default(null),
});
export type ScreeningDecision = z.infer<typeof ScreeningDecisionSchema>;

/** One reviewer's own decision. ScreeningDecision is the combined result. */
export type ScreeningVote = {
  paperId: string;
  userId: string;
  userName: string;
  decision: ScreeningDecision["decision"];
  reason: string;
  notes: string;
  updatedAt: string;
};

export const ScreeningInput = z.object({
  paperId: z.string().min(1),
  decision: z.enum(["include", "exclude", "maybe", "undecided"]),
  reason: z.string().max(120).default(""),
  notes: z.string().max(1000).default(""),
  /** Settle a disagreement instead of recording your own decision. */
  resolve: z.boolean().default(false),
});
export type ScreeningInput = z.infer<typeof ScreeningInput>;

export const AnnotationSchema = z.object({
  id: z.string(),
  paperId: z.string(),
  page: z.number().int().min(1),
  quote: z.string().max(1000).default(""),
  note: z.string().min(1).max(4000),
  createdAt: z.string(),
  /** null on annotations made before teams existed */
  authorId: z.string().nullable().default(null),
  authorName: z.string().nullable().default(null),
});
export type Annotation = z.infer<typeof AnnotationSchema>;

export const AnnotationInput = z.object({
  paperId: z.string().min(1),
  page: z.number().int().min(1),
  quote: z.string().max(1000).default(""),
  note: z.string().min(1).max(4000),
});
export type AnnotationInput = z.infer<typeof AnnotationInput>;

export const ImportReferencesInput = z.object({
  format: z.enum(["bibtex", "ris"]),
  text: z.string().min(1).max(500_000),
});
export type ImportReferencesInput = z.infer<typeof ImportReferencesInput>;

/** A paper selected from the Explore search results to add to a project library. */
export const ExplorePaperInput = z.object({
  id: z.string().min(1).max(120),
  source: z.enum(["openalex", "arxiv", "semanticscholar", "imported"]),
  title: z.string().min(1).max(600),
  abstract: z.string().max(8000).default(""),
  year: z.number().int().min(1500).max(2100).nullable().default(null),
  authors: z.array(z.string().max(200)).max(20).default([]),
  venue: z.string().max(300).nullable().default(null),
  url: z.string().max(1000).nullable().default(null).transform(webLink),
  citations: z.number().int().min(0).max(10_000_000).default(0),
  topics: z.array(z.string().max(200)).max(10).default([]),
});
export type ExplorePaperInput = z.infer<typeof ExplorePaperInput>;

export const ExploreIngestInput = z.object({
  papers: z.array(ExplorePaperInput).min(1).max(20),
});
export type ExploreIngestInput = z.infer<typeof ExploreIngestInput>;

export const UpdateDraftInput = z.object({
  markdown: z.string().min(1).max(200_000),
  /** Stamp of the draft the edit started from; a newer stored draft returns 409. */
  baseVersion: z.string().max(64).optional(),
});
export type UpdateDraftInput = z.infer<typeof UpdateDraftInput>;

/* ───────────────────────── Draft history ───────────────────────── */

export const DraftKindSchema = z.enum(["review", "manuscript"]);
export type DraftKind = z.infer<typeof DraftKindSchema>;

/** Identifies a draft's current text: when it was last edited, or written if never edited. */
export const draftStamp = (d: { editedAt?: string; createdAt?: string; writtenAt?: string }) =>
  d.editedAt ?? d.createdAt ?? d.writtenAt ?? "";

export type DraftVersion = {
  id: string;
  doc: DraftKind;
  /** edit: a member · live: members together · share: a guest with an edit link · ai: generated · earlier: predates history */
  source: "edit" | "live" | "share" | "ai" | "restore" | "earlier";
  /** null for guests and generated text */
  authorId: string | null;
  authorName: string;
  label: string | null;
  /** id of the version this one brought back */
  restoredFrom: string | null;
  createdAt: string;
  updatedAt: string;
};
/** Someone editing a draft right now. `cursor` is a position that stays put while others type. */
export type LivePeer = { clientId: string; name: string; cursor: string | null };
export const LiveSyncInput = z.object({
  clientId: z.string().regex(/^[\w-]{8,64}$/),
  update: z.string().max(1_500_000).nullable(),
  vector: z.string().max(100_000),
  known: z.number().int().nullable(),
  cursor: z.string().max(500).nullable(),
  leaving: z.boolean().default(false),
});

export const NameVersionInput = z.object({ label: z.string().trim().max(80) });

/* ───────────────────────── Figures & diagrams ───────────────────────── */

export const FigureKindSchema = z.enum(["mermaid", "molecule", "chart", "table", "image"]);
export type FigureKind = z.infer<typeof FigureKindSchema>;

export const FigureSchema = z.object({
  id: z.string(),
  title: z.string(),
  caption: z.string(),
  kind: FigureKindSchema,
  /** Mermaid source, SMILES string, chart spec JSON, or empty for uploaded images. */
  source: z.string(),
  mime: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Figure = z.infer<typeof FigureSchema>;

export const CreateFigureInput = z.object({
  title: z.string().trim().min(1).max(120),
  caption: z.string().trim().max(600).default(""),
  kind: z.enum(["mermaid", "molecule", "chart", "table"]),
  source: z.string().min(1).max(20_000),
});
export type CreateFigureInput = z.infer<typeof CreateFigureInput>;

export const UpdateFigureInput = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  caption: z.string().trim().max(600).optional(),
  source: z.string().min(1).max(20_000).optional(),
});
export type UpdateFigureInput = z.infer<typeof UpdateFigureInput>;

/** One row of a chart built from pasted data, keyed by column name. */
export const ChartRowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));

/** Chart spec stored as JSON in `Figure.source` for kind "chart". */
export const ChartSpecSchema = z.object({
  type: z.enum(["bar", "line", "scatter"]),
  x: z.string(),
  y: z.string(),
  /**
   * Inline rows for charts built from pasted data. When omitted, the chart
   * reads its rows from the project dataset (older figures keep working).
   */
  rows: z.array(ChartRowSchema).max(300).optional(),
});
export type ChartSpec = z.infer<typeof ChartSpecSchema>;

/** Table spec stored as JSON in `Figure.source` for kind "table". */
export const TableSpecSchema = z.object({
  columns: z.array(z.string()).min(1).max(12),
  rows: z
    .array(z.array(z.union([z.string(), z.number(), z.null()])))
    .max(100),
});
export type TableSpec = z.infer<typeof TableSpecSchema>;

/* ───────────────────────── Teams ───────────────────────── */

/** Weakest first. The owner is always `Project.ownerId`; it is never granted by an invite. */
export const PROJECT_ROLES = ["viewer", "commenter", "editor", "owner"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];
export const roleAtLeast = (role: ProjectRole, minimum: ProjectRole) =>
  PROJECT_ROLES.indexOf(role) >= PROJECT_ROLES.indexOf(minimum);

export const MemberRoleSchema = z.enum(["viewer", "commenter", "editor"]);
export type MemberRole = z.infer<typeof MemberRoleSchema>;

export type ProjectMember = {
  userId: string;
  name: string;
  /** only sent to the project owner */
  email: string | null;
  role: ProjectRole;
  addedAt: string;
};

export type ProjectInvite = {
  token: string;
  projectId: string;
  role: MemberRole;
  /** who the owner meant it for; a reminder, not a check */
  label: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
};

export const CreateInviteInput = z.object({
  role: MemberRoleSchema,
  label: z.string().trim().max(120).default(""),
});
export const UpdateMemberInput = z.object({ role: MemberRoleSchema });

export type PaperAssignment = {
  paperId: string;
  userId: string;
  assignedBy: string;
  assignedAt: string;
};
export const AssignPaperInput = z.object({ userId: z.string().min(1).max(200).nullable() });

/* ───────────────────────── Sharing & comments ───────────────────────── */

/** Access granted by a share link: read only, comment, or edit the manuscript draft. */
export const SharePermissionSchema = z.enum(["read", "comment", "edit"]);
export type SharePermission = z.infer<typeof SharePermissionSchema>;

export const ShareLinkSchema = z.object({
  token: z.string(),
  projectId: z.string(),
  permission: SharePermissionSchema.default("comment"),
  /** Kept in sync with permission for older clients: true when comments are allowed. */
  allowComments: z.boolean().default(true),
  createdAt: z.string(),
  /** null for links that never expire, which older ones don't */
  expiresAt: z.string().nullable().default(null),
});
export type ShareLink = z.infer<typeof ShareLinkSchema>;

export const CreateShareInput = z.object({
  allowComments: z.boolean().default(true),
  permission: SharePermissionSchema.optional(),
  /** null: never expires */
  expiresInDays: z.number().int().min(1).max(365).nullable().default(90),
});

export const UpdateShareInput = z.object({
  token: z.string().min(1),
  allowComments: z.boolean().optional(),
  permission: SharePermissionSchema.optional(),
});

export const CommentTargetSchema = z.enum(["general", "review", "manuscript", "figure"]);
export type CommentTarget = z.infer<typeof CommentTargetSchema>;

export const CommentSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  target: CommentTargetSchema.default("general"),
  targetId: z.string().nullable().default(null),
  authorName: z.string().min(1).max(80),
  /** null for comments left by a guest through a share link */
  authorId: z.string().nullable().default(null),
  body: z.string().min(1).max(4000),
  /** Text the commenter selected in the review or manuscript, when the comment is anchored to it. */
  quote: z.string().max(600).nullable().default(null),
  createdAt: z.string(),
  /** the comment this one replies to; threads are one level deep */
  parentId: z.string().nullable().default(null),
  editedAt: z.string().nullable().default(null),
  resolvedAt: z.string().nullable().default(null),
  resolvedBy: z.string().nullable().default(null),
  /** user ids of the members named with @ in the body */
  mentions: z.array(z.string()).default([]),
});
export type Comment = z.infer<typeof CommentSchema>;

export const CommentInput = z.object({
  target: CommentTargetSchema.default("general"),
  targetId: z.string().nullable().default(null),
  body: z.string().trim().min(1).max(4000),
  quote: z
    .string()
    .trim()
    .max(600)
    .nullable()
    .optional()
    .transform((q) => (q ? q : null)),
  parentId: z.string().max(80).nullable().default(null),
  mentions: z.array(z.string().max(200)).max(20).default([]),
});

/** Edit your own text, or resolve / reopen a thread. */
export const UpdateCommentInput = z.union([
  z.object({ body: z.string().trim().min(1).max(4000), mentions: z.array(z.string().max(200)).max(20).default([]) }).strict(),
  z.object({ resolved: z.boolean() }).strict(),
]);

export const GuestCommentInput = CommentInput.omit({ mentions: true }).extend({
  authorName: z.string().trim().min(1).max(80),
});

/** A comment as shown on a public share page (no internal account id). */
export type SharedComment = Omit<Comment, "authorId" | "mentions">;

/** Read-only project view served to anyone holding a share link. */
export type SharedProject = {
  share: { permission: SharePermission; allowComments: boolean; createdAt: string };
  project: Pick<Project, "title" | "question" | "status" | "updatedAt" | "citationStyle">;
  papers: Paper[];
  review: Review | null;
  manuscript: Manuscript | null;
  figures: Figure[];
  graph: EvidenceGraph | null;
  gaps: Gap[];
  dataset: DatasetAnalysis | null;
  comments: SharedComment[];
  integrity: IntegrityResult[];
};

/* ───────────────────────── Reference managers ───────────────────────── */

export const REFERENCE_PROVIDERS = ["zotero", "mendeley"] as const;
export type ReferenceProvider = (typeof REFERENCE_PROVIDERS)[number];
/** The collection a project is kept in step with, through one member's account. */
export type ReferenceLink = {
  provider: ReferenceProvider;
  collectionId: string;
  collectionName: string;
  userId: string;
  userName: string;
  lastSyncAt: string | null;
};
export const ReferenceLinkInput = z.object({
  provider: z.enum(REFERENCE_PROVIDERS),
  collectionId: z.string().min(1).max(100),
});

/* ───────────────────────── Notifications ───────────────────────── */

export const NOTIFICATION_KINDS = ["mention", "reply", "comment", "assigned", "papers"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type Notification = {
  id: string;
  kind: NotificationKind;
  projectId: string;
  projectTitle: string;
  text: string;
  detail: string;
  tab: "share" | "library" | "monitor";
  at: string;
  readAt: string | null;
};

/** Which events are also emailed. Everything always reaches the in-app inbox. */
export const NotifyPrefsSchema = z.object({
  mention: z.boolean(),
  reply: z.boolean(),
  comment: z.boolean(),
  assigned: z.boolean(),
  papers: z.boolean(),
  digest: z.boolean(),
});
export type NotifyPrefs = z.infer<typeof NotifyPrefsSchema>;
export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  mention: true,
  reply: true,
  comment: true,
  assigned: true,
  papers: true,
  digest: false,
};

/* ───────────────────────── Research integrity ───────────────────────── */

export const IntegrityStatusSchema = z.enum(["clear", "retracted", "parody", "error"]);
export type IntegrityStatus = z.infer<typeof IntegrityStatusSchema>;

export const IntegrityResultSchema = z.object({
  paperId: z.string(),
  status: IntegrityStatusSchema,
  retracted: z.boolean().default(false),
  parody: z.boolean().default(false),
  checkedAt: z.string(),
  source: z.enum(["openalex", "fixture"]).default("openalex"),
  matchedTitle: z.string().nullable().default(null),
  matchedDoi: z.string().nullable().default(null),
  /** Local metadata flags, e.g. missing-doi, duplicate, preprint, unverified. */
  flags: z.array(z.string()).default([]),
});
export type IntegrityResult = z.infer<typeof IntegrityResultSchema>;

/* ───────────────────────── Full manuscript ───────────────────────── */

export const ManuscriptSchema = z.object({
  markdown: z.string(),
  engine: z.enum(["llm", "heuristic"]),
  createdAt: z.string(),
  editedAt: z.string().optional(),
  editedBy: z.string().optional(),
  /** which paper each citation number meant when the draft was written */
  references: z.array(z.object({ n: z.number(), paperId: z.string() })).optional(),
});
export type Manuscript = z.infer<typeof ManuscriptSchema>;

/* ───────────────────────── Billing ───────────────────────── */

export const BillingCustomerSchema = z.object({
  accountId: z.string(),
  customerId: z.string(),
  email: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BillingCustomer = z.infer<typeof BillingCustomerSchema>;

export const SubscriptionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  customerId: z.string().nullable().default(null),
  status: z.string(),
  priceId: z.string().nullable().default(null),
  productId: z.string().nullable().default(null),
  currencyCode: z.string().nullable().default(null),
  billingInterval: z.enum(["month", "year"]).nullable().default(null),
  currentPeriodStart: z.string().nullable().default(null),
  currentPeriodEnd: z.string().nullable().default(null),
  cancelAtPeriodEnd: z.boolean().default(false),
  scheduledChange: z.string().nullable().default(null),
  managementUrl: z.string().nullable().default(null),
  cancelUrl: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Subscription = z.infer<typeof SubscriptionSchema>;

export type Plan = "free" | "pro";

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
  ownerId: z.string().nullable().default(null),
  title: z.string(),
  question: z.string(),
  status: ProjectStatus,
  error: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
  runtime: z.enum(["inngest", "inline"]),
  /** null shows citations as [n], the way drafts store them */
  citationStyle: z.enum(CITATION_STYLES).nullable().optional(),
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
  /** who is reading; null outside the workspace API */
  viewer: { userId: string; role: ProjectRole } | null;
  /** the owner first, then everyone else by join date */
  members: ProjectMember[];
  assignments: PaperAssignment[];
  votes: ScreeningVote[];
  referenceLink: ReferenceLink | null;
  papers: Paper[];
  insights: Record<string, PaperInsight>;
  progress: { analyzed: number; total: number; batches: number };
  graph: EvidenceGraph | null;
  gaps: Gap[];
  review: Review | null;
  notes: Note[];
  memory: MemoryDigest | null;
  monitor: MonitorState | null;
  dataset: DatasetAnalysis | null;
  manuscript: Manuscript | null;
  figures: Figure[];
  screening: ScreeningDecision[];
  annotations: Annotation[];
  shareLinks: ShareLink[];
  comments: Comment[];
  integrity: IntegrityResult[];
  log: LogEntry[];
};
