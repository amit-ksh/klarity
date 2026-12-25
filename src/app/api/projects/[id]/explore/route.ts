import { NextResponse, type NextRequest } from "next/server";
import { spendAi } from "@/lib/ai-allowance";
import { getProjectAccess } from "@/lib/access";
import { guard } from "@/lib/security";
import { SourceRateLimited } from "@/lib/sources";
import { searchCached } from "@/lib/sources/cached";
import { titleKey, urlKey } from "@/lib/pipeline";
import { LIBRARY_FULL, paperRoom, QuotaExceededError } from "@/lib/limits";
import { ingestPapers } from "@/lib/runtime";
import * as repo from "@/lib/repo";
import { ExploreIngestInput, type Paper } from "@/lib/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Search the literature on demand and mark papers already in this project's library. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "papers:explore", 30);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "viewer");
  if (access.response) return access.response;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2 || q.length > 300) {
    return NextResponse.json({ error: "Enter a search query (2–300 characters)" }, { status: 400 });
  }
  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? 12);
  const limit = Math.min(20, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 12));

  try {
    const { papers, source } = await searchCached(q, limit);
    const existing = await repo.listPapers(id);
    const titles = new Set(existing.map((p) => titleKey(p.title)));
    const urls = new Set(existing.map((p) => urlKey(p.url)).filter((u): u is string => Boolean(u)));
    const results = papers.map((paper) => {
      const url = urlKey(paper.url);
      return {
        ...paper,
        inLibrary: titles.has(titleKey(paper.title)) || Boolean(url && urls.has(url)),
      };
    });
    return NextResponse.json({ query: q, source, papers: results });
  } catch (e) {
    if (e instanceof SourceRateLimited) {
      return NextResponse.json(
        { error: `${e.message}. Try again shortly.` },
        { status: 429, headers: { "Retry-After": String(e.retryAfterSec) } },
      );
    }
    console.warn("[explore] search failed:", (e as Error).message);
    return NextResponse.json(
      { error: "Literature search failed — try again shortly." },
      { status: 502 },
    );
  }
}

/** Ingest researcher-selected papers into this project's library and analyse them. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "papers:explore:ingest", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = ExploreIngestInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Send { papers: [...] } with 1–20 papers from search results" },
      { status: 400 },
    );
  }

  const room = await paperRoom(access.project);
  if (!room) return NextResponse.json({ error: LIBRARY_FULL, code: "upgrade_required" }, { status: 402 });
  const spent = await spendAi(access.billingId, "paper", Math.min(room, parsed.data.papers.length));
  if (spent) return spent;

  let result;
  try {
    result = await ingestPapers(id, parsed.data.papers as Paper[]);
  } catch (e) {
    if (e instanceof QuotaExceededError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  return NextResponse.json(
    {
      added: result.added.length,
      skipped: result.skipped,
      overLimit: result.overLimit,
      papers: result.added,
      runtime: result.runtime,
    },
    { status: result.added.length ? 201 : 200 },
  );
}
