import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { functions } from "@/inngest/functions";

// Long LLM steps (review, manuscript) can take longer than the platform default.
export const maxDuration = 60;

export const { GET, POST, PUT } = serve({ client: inngest, functions });
