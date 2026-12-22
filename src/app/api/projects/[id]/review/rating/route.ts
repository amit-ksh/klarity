import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import * as repo from "@/lib/repo";
import { getProjectAccess } from "@/lib/access";
import { reviewRated } from "@/lib/runtime";
import { guard } from "@/lib/security";

export const dynamic = "force-dynamic";

const RatingInput = z.object({ rating: z.enum(["helpful", "not-helpful"]) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(req, "review:rate", 20);
  if (blocked) return blocked;
  const { id } = await params;
  const access = await getProjectAccess(id, "editor");
  if (access.response) return access.response;
  const review = await repo.getReview(id);
  if (!review) return NextResponse.json({ error: "No review to rate yet" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }
  const parsed = RatingInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "rating must be helpful or not-helpful" }, { status: 400 });
  }

  const next = { ...review, rating: parsed.data.rating };
  await repo.saveReview(id, next);
  await repo.log(id, "review-rating", `Review rated ${parsed.data.rating}`, {
    primitive: "step.score",
    level: parsed.data.rating === "helpful" ? "success" : "warn",
  });
  const runtime = await reviewRated(id, parsed.data.rating);
  return NextResponse.json({ review: next, runtime });
}
