import { SourceRateLimited, SourceUnavailable } from "./errors";

/** Sources normally answer in one or two seconds. */
export const SOURCE_TIMEOUT_MS = 10_000;

type AskOptions = {
  headers?: Record<string, string>;
  /** Statuses that mean "slow down". */
  busy?: number[];
  retryAfterSec?: number;
};

/** Fetch text from a literature source, giving up after SOURCE_TIMEOUT_MS. */
export async function askSource(name: string, url: string | URL, opts: AskOptions = {}): Promise<string> {
  const { headers, busy = [429], retryAfterSec = 20 } = opts;
  let status: number;
  let body: string;
  try {
    const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
    status = res.status;
    // Inside the try, because the time limit covers reading the answer too.
    body = await res.text();
  } catch (e) {
    throw new SourceUnavailable(`${name} didn't answer: ${(e as Error).message}`);
  }
  if (busy.includes(status)) throw new SourceRateLimited(retryAfterIn(body) ?? retryAfterSec);
  if (status === 401 || status === 403 || status >= 500) throw new SourceUnavailable(`${name} ${status}`);
  if (status < 200 || status > 299) throw new Error(`${name} ${status}`);
  return body;
}

/** OpenAlex says in the body how long to wait. */
function retryAfterIn(body: string): number | undefined {
  try {
    const { retryAfter } = JSON.parse(body) as { retryAfter?: unknown };
    return typeof retryAfter === "number" ? retryAfter : undefined;
  } catch {
    return undefined;
  }
}
