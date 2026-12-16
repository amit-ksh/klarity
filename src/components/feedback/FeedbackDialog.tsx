"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui";

type Kind = "general" | "bug" | "idea";

const KINDS: { value: Kind; label: string }[] = [
  { value: "general", label: "General" },
  { value: "bug", label: "Something's broken" },
  { value: "idea", label: "Idea" },
];

/** Feedback dialog — opened from the sidebar via the `klarity-feedback-open` window event. */
export function FeedbackDialog() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("general");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      setSent(false);
      setError(null);
    };
    window.addEventListener("klarity-feedback-open", onOpen);
    return () => window.removeEventListener("klarity-feedback-open", onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (message.trim().length < 5) {
      setError("Tell us a little more (at least 5 characters).");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, message: message.trim(), path: pathname }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not send feedback");
      setSent(true);
      setMessage("");
      setKind("general");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) setOpen(false);
      }}
    >
      <div className="w-full max-w-md border border-line bg-panel p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="label text-pink">Feedback</p>
            <h2 id="feedback-title" className="mt-1 text-xl font-medium tracking-tight text-fg">
              {sent ? "Thank you!" : "Tell us how Klarity feels"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={busy}
            aria-label="Close feedback"
            className="flex h-7 w-7 shrink-0 items-center justify-center text-muted transition-colors hover:text-fg disabled:opacity-40"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </div>

        {sent ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm leading-6 text-muted">
              Your feedback was sent. It helps us make Klarity better for researchers.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setSent(false)}>
                Send more
              </Button>
              <Button size="sm" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <div>
              <p className="label mb-1.5">What kind of feedback?</p>
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button
                    key={k.value}
                    type="button"
                    onClick={() => setKind(k.value)}
                    aria-pressed={kind === k.value}
                    className={clsx(
                      "h-8 border px-2.5 text-xs transition-colors",
                      kind === k.value
                        ? "border-pink bg-pink text-ink"
                        : "border-line bg-panel-2 text-muted hover:text-fg",
                    )}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="feedback-message" className="label mb-1.5 block">
                Message
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                placeholder="What worked, what was confusing, what should we build next?"
                className="w-full border border-line bg-panel-2 p-3 text-sm leading-6 text-fg placeholder:text-muted focus:border-pink focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-muted">{message.trim().length}/2000</p>
            </div>
            {error && (
              <p className="border border-ember/40 bg-ember/10 px-3 py-2 text-xs text-ember" role="alert">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                Send feedback
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
