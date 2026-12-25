import "server-only";
import type { z } from "zod";

/**
 * Minimal OpenAI-compatible client. Defaults to Fireworks AI; point LLM_BASE_URL at
 * Nebius Token Factory (or any compatible endpoint) to swap providers.
 */
export const llmEnabled = () => Boolean(process.env.LLM_API_KEY);
export const llmModel = () => process.env.LLM_MODEL ?? "accounts/fireworks/models/deepseek-v4p1-flash-1214";
const llmTimeoutMs = () => Number(process.env.LLM_TIMEOUT_MS ?? 45_000);

/** Rate limits / outages: worth retrying (Inngest retries the step). */
export class LlmTransientError extends Error {
  constructor(
    message: string,
    public retryAfterSec = 10,
  ) {
    super(message);
  }
}

function extractJson(text: string) {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : cleaned;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("no JSON object in model output");
  return JSON.parse(body.slice(start, end + 1));
}

export async function llmJson<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<z.infer<S> | null> {
  if (!llmEnabled()) return null;
  const base = process.env.LLM_BASE_URL ?? "https://api.fireworks.ai/inference/v1";

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
      signal: AbortSignal.timeout(llmTimeoutMs()),
      body: JSON.stringify({
        model: llmModel(),
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 2000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${opts.system}\nRespond with a single JSON object only. No prose, no markdown fences.` },
          { role: "user", content: opts.user },
        ],
      }),
    });
    if (res.status === 429 || res.status >= 500) {
      throw new LlmTransientError(`LLM ${res.status}`, Number(res.headers.get("retry-after")) || 10);
    }
    if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { choices: { message: { content: string } }[] };
    try {
      return opts.schema.parse(extractJson(json.choices[0]?.message?.content ?? ""));
    } catch (e) {
      lastErr = e; // malformed output → one more try
    }
  }
  throw new Error(`LLM returned invalid JSON: ${String(lastErr).slice(0, 200)}`);
}

export async function llmText(opts: { system: string; user: string; maxTokens?: number; temperature?: number }) {
  if (!llmEnabled()) return null;
  const base = process.env.LLM_BASE_URL ?? "https://api.fireworks.ai/inference/v1";
  const res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    signal: AbortSignal.timeout(llmTimeoutMs()),
    body: JSON.stringify({
      model: llmModel(),
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 3000,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
    }),
  });
  if (res.status === 429 || res.status >= 500) throw new LlmTransientError(`LLM ${res.status}`);
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const json = (await res.json()) as { choices: { message: { content: string } }[] };
  return (json.choices[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
