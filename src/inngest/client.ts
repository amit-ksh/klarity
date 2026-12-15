import { Inngest } from "inngest";
import { scoreMiddleware } from "inngest/experimental";

// scoreMiddleware enables step.score() for the review-style experiment (primitive #12).
export const inngest = new Inngest({ id: "klarity", middleware: [scoreMiddleware()] });
