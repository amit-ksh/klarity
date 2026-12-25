import { db } from "@/lib/store";
import { oneAtATime } from "@/lib/usage";
import { SourceRateLimited } from "./errors";

const ROW = ["SOURCE#arxiv", "LAST"] as const;
/** arXiv's terms: one request every three seconds, over one connection, for all our servers together. */
const GAP_MS = 3_000;
/** How long a search may queue before the person is asked to try again. */
const MAX_WAIT_MS = 9_000;

/** Run `ask` when it is our turn to call arXiv. The turn is kept in the database, so it holds on every server. */
export async function arxivTurn<T>(ask: () => Promise<T>): Promise<T> {
  const done = await oneAtATime("source-arxiv", "ask", async () => {
    const last = await db.get<{ at: number }>(...ROW, { consistent: true });
    // At most one gap, whatever another server's clock says.
    const wait = Math.min(GAP_MS, (last?.at ?? 0) + GAP_MS - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    await db.put(...ROW, { at: Date.now() });
    return { value: await ask() };
  }, MAX_WAIT_MS);
  if (!done) throw new SourceRateLimited(5);
  return done.value;
}
