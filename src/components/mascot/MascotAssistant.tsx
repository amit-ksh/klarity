"use client";

import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mascot3D } from "./Mascot3D";
import { DASH_ACTIVITY_PRIORITY, emitDashActivity, moodForStatus, type DashActivity } from "./dash";
import type { ProjectBundle } from "@/lib/schemas";
import type { AskSource } from "@/lib/ask-all";
import Link from "next/link";

type Msg = { id: string; role: "user" | "assistant"; text: string; sources?: AskSource[] };
type AskContext = { kind: "text" | "image"; label: string; text: string };
type SelectionPopup = { x: number; y: number; text: string };
type ImagePopup = { x: number; y: number; text: string; label: string };

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const TAB_WORDS: Record<string, string> = {
  library: "library",
  literature: "library",
  papers: "library",
  screen: "screen",
  screening: "screen",
  evidence: "evidence",
  graph: "evidence",
  gaps: "gaps",
  gap: "gaps",
  review: "review",
  memory: "memory",
  notes: "memory",
  monitor: "monitor",
  data: "data",
  dataset: "data",
  figures: "figures",
  figure: "figures",
  paper: "paper",
  manuscript: "paper",
  integrity: "integrity",
  retractions: "integrity",
  retraction: "integrity",
  share: "share",
  sharing: "share",
  comments: "share",
  logs: "logs",
  log: "logs",
  pipeline: "logs",
};

const HELP =
  "I'm Dash, your research bunny. I can control the workspace and chat through your project. Try:\n• Ask anything: \"what are the gaps?\", \"summarise the review\", \"find papers about sleep\"\n• Select text or click an image to ask about it, add it as a note or comment\n• Navigate: \"open review\", \"open figures\", \"open settings\", \"go to projects\"\n• Act: \"approve library\", \"draft full paper\", \"run integrity checks\", \"check monitor\", \"add note check sample size\"\n• Update & share: \"rename project to …\", \"create read-only share link\", \"set share access to comment\", \"revoke share links\", \"comment on manuscript: looks good\", \"list comments\"\n• Projects: \"list projects\", \"open <project>\", \"create project Title | question\", \"tour\".";

const permissionLabel = (permission: string) =>
  permission === "read" ? "read-only" : permission === "edit" ? "can edit draft" : "can comment";

const uid = () => Math.random().toString(36).slice(2, 9);

const DASH_HISTORY_KEY = "klarity.dash.messages.v1";
const DASH_HISTORY_LIMIT = 40;

async function callApi<T>(url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export function MascotAssistant() {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [voiceMode, setVoiceMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [context, setContext] = useState<AskContext | null>(null);
  const [selPopup, setSelPopup] = useState<SelectionPopup | null>(null);
  const [imgPopup, setImgPopup] = useState<ImagePopup | null>(null);
  const [panelMounted, setPanelMounted] = useState(false);
  const [workflowMood, setWorkflowMood] = useState<DashActivity>("idle");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const projectId = pathname.match(/^\/projects\/([^/]+)/)?.[1] ?? null;

  // Research-workflow awareness: mirror real project state into Dash's mood and
  // react once to genuine transitions (never to fabricated progress).
  const workflowRef = useRef<{ status: string | null; papers: number; gaps: number; mounted: boolean }>({
    status: null,
    papers: 0,
    gaps: 0,
    mounted: false,
  });
  useEffect(() => {
    if (!projectId) {
      workflowRef.current = { status: null, papers: 0, gaps: 0, mounted: false };
      setWorkflowMood("idle");
      return;
    }
    const read = () => {
      const data = qc.getQueryData<ProjectBundle>(["project", projectId]);
      if (!data) return;
      const status = data.project.status;
      const papers = data.papers.length;
      const gaps = data.gaps.length;
      const prev = workflowRef.current;
      setWorkflowMood(moodForStatus(status));
      if (prev.mounted) {
        if (prev.status && prev.status !== status) {
          if (status === "ready" && prev.status !== "ready") {
            emitDashActivity("celebrate");
          } else if (status === "failed") {
            emitDashActivity("concerned");
          } else if (prev.status === "awaiting-approval" && moodForStatus(status) === "reading") {
            // The library was approved and synthesis started.
            emitDashActivity("happy");
          } else if (status === "awaiting-approval" && prev.status === "analyzing") {
            emitDashActivity("curious");
          }
        }
        // New papers or gaps while the project is already ready (monitor / Explore).
        // Only when the status itself did not just change, so a completion
        // celebration is never overwritten by a secondary reaction.
        if (prev.status === "ready" && status === "ready") {
          if (papers > prev.papers) emitDashActivity("wave");
          else if (gaps > prev.gaps) emitDashActivity("curious");
        }
      }
      workflowRef.current = { status, papers, gaps, mounted: true };
    };
    read();
    const unsub = qc.getQueryCache().subscribe((event) => {
      if (event.type !== "updated") return;
      const key = event.query.queryKey;
      if (key[0] === "project" && key[1] === projectId) read();
    });
    return () => unsub();
  }, [projectId, qc]);

  useEffect(() => {
    if (open) {
      setPanelMounted(true);
      inputRef.current?.focus();
    }
  }, [open]);

  // Warm the hidden panel's 3D canvas after load so the first open is instant (no pop-in).
  useEffect(() => {
    const t = window.setTimeout(() => setPanelMounted(true), 1200);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    setVoiceMode(window.localStorage.getItem("klarity.mascot.voice") === "1");
  }, []);

  // Keep the Dash conversation across page loads (last 40 messages).
  const historyRestoredRef = useRef(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DASH_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (m): m is Msg =>
              Boolean(m) &&
              typeof (m as Msg).text === "string" &&
              typeof (m as Msg).id === "string" &&
              ((m as Msg).role === "user" || (m as Msg).role === "assistant"),
          );
          if (valid.length) setMessages(valid.slice(-DASH_HISTORY_LIMIT));
        }
      }
    } catch {
      /* ignore corrupt or unavailable storage */
    }
    historyRestoredRef.current = true;
  }, []);

  useEffect(() => {
    if (!historyRestoredRef.current) return;
    try {
      if (messages.length === 0) window.localStorage.removeItem(DASH_HISTORY_KEY);
      else window.localStorage.setItem(DASH_HISTORY_KEY, JSON.stringify(messages.slice(-DASH_HISTORY_LIMIT)));
    } catch {
      /* ignore quota or unavailable storage */
    }
  }, [messages]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  // Select text or click an image anywhere in the workspace to ask Dash about it.
  useEffect(() => {
    const inDashUi = (node: Node | Element | null) => {
      const el = node instanceof Element ? node : node?.parentElement ?? null;
      return Boolean(el?.closest('[data-dash-ui="1"]'));
    };
    const clampX = (center: number, width: number) =>
      Math.min(Math.max(8, center - width / 2), Math.max(8, window.innerWidth - width - 8));

    const onMouseUp = (e: MouseEvent) => {
      if (inDashUi(e.target as Element | null)) return;
      window.setTimeout(() => {
        const sel = window.getSelection();
        const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
        if (
          !sel ||
          sel.isCollapsed ||
          sel.rangeCount === 0 ||
          text.length < 3 ||
          text.length > 4000 ||
          inDashUi(sel.anchorNode)
        ) {
          setSelPopup(null);
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (!rect.width && !rect.height) return;
        const x = clampX(rect.left + rect.width / 2, 190);
        const y = rect.top > 64 ? rect.top - 42 : rect.bottom + 10;
        setImgPopup(null);
        setSelPopup({ x, y, text });
      }, 10);
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || inDashUi(target)) return;
      const img = target.closest("img") as HTMLImageElement | null;
      if (!img || img.closest("a, button") || img.naturalWidth < 80) return;
      const fig = img.closest("figure");
      const caption = fig?.querySelector("figcaption")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
      const alt = img.alt?.trim() ?? "";
      const label = caption || alt || "Image";
      const rect = img.getBoundingClientRect();
      const x = clampX(rect.left + rect.width / 2, 230);
      const y = rect.top > 64 ? rect.top - 42 : rect.bottom + 10;
      setSelPopup(null);
      setImgPopup({
        x,
        y,
        label,
        text: `Image${alt ? ` (${alt})` : ""}${caption ? ` — ${caption}` : ""}`,
      });
    };

    const dismiss = (e: MouseEvent) => {
      if (inDashUi(e.target as Element | null)) return;
      setSelPopup(null);
      setImgPopup(null);
    };
    const onScroll = () => {
      setSelPopup(null);
      setImgPopup(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelPopup(null);
        setImgPopup(null);
      }
    };

    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("click", onClick);
    document.addEventListener("mousedown", dismiss);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("click", onClick);
      document.removeEventListener("mousedown", dismiss);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function askWithContext(ctx: AskContext, prompt?: string) {
    setContext(ctx);
    setSelPopup(null);
    setImgPopup(null);
    setOpen(true);
    if (prompt) {
      void handleText(prompt, ctx);
    } else {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }

  function toggleVoiceMode() {
    setVoiceMode((v) => {
      const next = !v;
      window.localStorage.setItem("klarity.mascot.voice", next ? "1" : "0");
      if (!next) window.speechSynthesis?.cancel();
      return next;
    });
  }

  function speak(text: string) {
    if (!voiceMode || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-US";
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      /* speech is optional */
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }

  function startListening() {
    if (listening) {
      stopListening();
      return;
    }
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      say("Voice input isn't supported in this browser — try Chrome, Edge or Safari.");
      return;
    }
    try {
      const rec = new Ctor();
      recognitionRef.current = rec;
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
        setListening(false);
        if (transcript) void handleText(transcript);
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          say("Microphone permission was denied. Allow it in your browser to use voice mode.");
        } else if (event.error === "no-speech") {
          say("I didn't hear anything — tap the mic and try again.");
        }
      };
      rec.onend = () => setListening(false);
      rec.start();
      setListening(true);
      window.speechSynthesis?.cancel();
    } catch {
      setListening(false);
      say("Couldn't start the microphone. Try again.");
    }
  }

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  /** Sources of the answer that is about to be shown. */
  const pendingSources = useRef<AskSource[]>([]);

  function say(text: string) {
    const sources = pendingSources.current;
    pendingSources.current = [];
    setMessages((prev) => [
      ...prev,
      { id: uid(), role: "assistant", text, ...(sources.length ? { sources } : {}) },
    ]);
  }

  async function askProject(pid: string | null, question: string, context?: string) {
    const data = await callApi<{ answer: string; sources?: AskSource[] }>(
      pid ? `/api/projects/${pid}/ask` : "/api/ask",
      {
        method: "POST",
        body: JSON.stringify({ question, context }),
      },
    );
    pendingSources.current = data.sources ?? [];
    return data.answer;
  }

  async function summarizeProject(id: string) {
    const bundle = await callApi<{
      project: { title: string; status: string };
      papers: unknown[];
      progress: { analyzed: number; total: number };
      graph: { themes: unknown[] } | null;
      review: unknown | null;
      manuscript: unknown | null;
    }>(`/api/projects/${id}`);
    const themes = bundle.graph?.themes.length ?? 0;
    return `“${bundle.project.title}” is ${bundle.project.status}: ${bundle.papers.length} papers (${bundle.progress.analyzed}/${bundle.progress.total || bundle.papers.length} analysed), ${themes} themes, review ${bundle.review ? "ready" : "not written"}, manuscript ${bundle.manuscript ? "drafted" : "not drafted"}.`;
  }

  async function run(raw: string, ctx?: AskContext | null): Promise<string> {
    const trimmed = raw.trim();
    const text = trimmed
      .replace(/^(?:(?:hey|hi|hello|yo|ok|okay)\s+)?dash[\s,!:.-]*/i, "")
      .trim();
    const lower = text.toLowerCase();
    const pid = projectId;

    if (!text) {
      return "Hi, I'm Dash, your research bunny! Ask me anything about your project, or tell me what to do — say “help” to see everything I can do.";
    }
    if (/\b(tour|onboarding|walkthrough|show me around|guide me)\b/.test(lower)) {
      window.dispatchEvent(new Event("klarity-onboarding-open"));
      setOpen(false);
      return "";
    }
    if (/^(help|what can you do|commands|how do you work|what do you do)/.test(lower)) return HELP;

    // Navigation
    if (/^(open|go to|show)\s+settings/.test(lower) || lower === "settings") {
      router.push("/settings");
      return "Opening settings.";
    }
    if (/^(open|go to|show)\s+profile/.test(lower) || lower === "profile") {
      router.push("/profile");
      return "Opening your profile.";
    }
    if (/^(go to |open )?(my )?projects$/.test(lower) || lower === "home" || lower === "go home") {
      router.push("/projects");
      return "Opening your projects.";
    }

    const tabMatch = lower.match(
      /^(?:open|go to|show|switch to|take me to)\s+(?:the\s+)?([a-z]+)/,
    );
    if (tabMatch && TAB_WORDS[tabMatch[1]]) {
      const tab = TAB_WORDS[tabMatch[1]];
      if (!pid) return "Open a project first, then I can switch tabs for you.";
      router.push(`/projects/${pid}?tab=${tab}`);
      return `Opening ${tab === "logs" ? "logs" : tab}.`;
    }

    // Status
    if (/\b(status|summary|progress|how is (it|the project)|how's the project)\b/.test(lower)) {
      if (pid) return await summarizeProject(pid);
      const { projects } = await callApi<{ projects: { title: string; status: string }[] }>(
        "/api/projects",
      );
      if (!projects.length) return "You have no projects yet. Try: create project My title | my question.";
      return `You have ${projects.length} project(s): ${projects
        .slice(0, 5)
        .map((p) => `${p.title} (${p.status})`)
        .join("; ")}.`;
    }

    if (/\b(list|show|what are)\b.*\bprojects\b/.test(lower)) {
      const { projects } = await callApi<{ projects: { id: string; title: string; status: string }[] }>(
        "/api/projects",
      );
      if (!projects.length) return "You have no projects yet.";
      return projects
        .slice(0, 8)
        .map((p, i) => `${i + 1}. ${p.title} — ${p.status}`)
        .join("\n");
    }

    // Create project
    const createMatch = text.match(/(?:create|new|start)\s+(?:a\s+)?project[:\s]+(.+)/i);
    if (createMatch) {
      const body = createMatch[1].trim();
      let title = body;
      let question = body;
      if (body.includes("|")) {
        const [t, ...rest] = body.split("|");
        title = t.trim();
        question = rest.join("|").trim();
      }
      if (question.length < 12) question = `${question} — literature review and evidence synthesis`;
      if (title.length < 3) title = question.slice(0, 60);
      const { project } = await callApi<{ project: { id: string; title: string } }>(
        "/api/projects",
        {
          method: "POST",
          body: JSON.stringify({ title: title.slice(0, 120), question: question.slice(0, 600) }),
        },
      );
      qc.invalidateQueries();
      router.push(`/projects/${project.id}`);
      return `Started “${project.title}” — discovering literature now.`;
    }

    // Open project by name: "open Microplastics project", "go to the RAG project", "switch to Sleep"
    const openProject = text.match(/^(?:open|go to|switch to|show)\s+(?:the\s+)?(?:project\s+)?(.+)$/i);
    if (openProject) {
      const rawQuery = openProject[1].trim();
      const wanted = rawQuery
        .toLowerCase()
        .replace(/\b(the|project|workspace|please)\b/g, " ")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const isTabQuery =
        !wanted || (TAB_WORDS[wanted] && wanted === rawQuery.toLowerCase().replace(/\b(the|please)\b/g, "").trim());
      if (!isTabQuery && wanted) {
        const { projects } = await callApi<{
          projects: { id: string; title: string; question?: string; status: string }[];
        }>("/api/projects");
        const tokens = wanted.split(" ").filter(Boolean);
        const scored = projects
          .map((p) => {
            const hay = `${p.title} ${p.question ?? ""}`.toLowerCase();
            let score = 0;
            if (hay.includes(wanted)) score += 10;
            for (const token of tokens) {
              if (hay.includes(token)) score += token.length > 3 ? 2 : 1;
            }
            return { p, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score);
        const found = scored[0]?.p;
        if (found) {
          if (found.id === pid) return `You're already in “${found.title}”.`;
          router.push(`/projects/${found.id}`);
          return `Opening “${found.title}”.`;
        }
        if (projects.length) {
          return `I couldn't find a project matching “${rawQuery}”. Your projects: ${projects
            .slice(0, 6)
            .map((p) => p.title)
            .join("; ")}.`;
        }
      }
    }

    if (!pid) {
      if (ctx?.text && /^(?:add|save|put)\b.*\bnote\b|^comment/i.test(lower)) {
        return "Open a project first, then I can save the selection as a note or comment.";
      }
      // No project open: answer questions/selection prompts across all projects.
      const questionLike =
        Boolean(ctx?.text) ||
        /\?\s*$/.test(lower) ||
        /^(what|which|how|why|who|when|where|explain|explan|explain|tell me|describe|summarise|summarize|does|do|is|are|can|should|could|give me|find related)\b/.test(
          lower,
        );
      if (questionLike) {
        try {
          return await askProject(null, trimmed, ctx?.text);
        } catch (e) {
          return (e as Error).message || "I couldn't answer that right now.";
        }
      }
      if (/share link|approve|draft|manuscript|integrity|monitor|note/.test(lower)) {
        return "Open a project first, then I can act on it.";
      }
      return "I couldn't match that. " + HELP;
    }

    if (/\b(all|across|other|every)\b.{0,12}\bprojects?\b/.test(lower)) {
      try {
        return await askProject(null, trimmed, ctx?.text);
      } catch (e) {
        return (e as Error).message || "I couldn't answer that right now.";
      }
    }

    // Project actions
    if (/\bapprove\b/.test(lower)) {
      await callApi(`/api/projects/${pid}/approve`, { method: "POST" });
      qc.invalidateQueries();
      return "Library approved — synthesis is running.";
    }

    const renameMatch = text.match(/^rename(?:\s+(?:the\s+)?project)?\s+(?:to\s+)?(.+)$/i);
    if (renameMatch) {
      const title = renameMatch[1].trim().replace(/^["“”']|["“”']$/g, "");
      await callApi(`/api/projects/${pid}`, {
        method: "PATCH",
        body: JSON.stringify({ title }),
      });
      qc.invalidateQueries();
      return `Renamed the project to “${title}”.`;
    }

    const gapsMatch = /\b(list|show|what are|what's|whats)\b.*\bgaps?\b/.test(lower) || lower === "gaps";
    if (gapsMatch) {
      const bundle = await callApi<{ gaps: { title: string; question: string }[] }>(
        `/api/projects/${pid}`,
      );
      if (!bundle.gaps.length) return "No research gaps have been identified yet.";
      return bundle.gaps
        .slice(0, 6)
        .map((g, i) => `${i + 1}. ${g.title} — ${g.question}`)
        .join("\n");
    }

    if (/\b(summarize|summarise|show|read)\b.*\b(review|literature review)\b/.test(lower)) {
      const bundle = await callApi<{ review: { markdown: string } | null }>(`/api/projects/${pid}`);
      if (!bundle.review) return "No literature review yet — approve the library first.";
      const plain = bundle.review.markdown
        .replace(/[#>*_`]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return plain.slice(0, 600) + (plain.length > 600 ? "…" : "");
    }

    const paperSearch = text.match(/^(?:find|search|show)\s+(?:papers?|studies)\s+(?:about|on|for)?\s*(.+)$/i);
    if (paperSearch) {
      const q = paperSearch[1].trim().toLowerCase();
      const bundle = await callApi<{ papers: { title: string; year?: number | null; venue?: string | null }[] }>(
        `/api/projects/${pid}`,
      );
      const hits = bundle.papers.filter((p) =>
        `${p.title} ${p.venue ?? ""}`.toLowerCase().includes(q),
      );
      if (!hits.length) return `No papers in the library match “${q}”.`;
      return hits
        .slice(0, 6)
        .map((p, i) => `${i + 1}. ${p.title}${p.year ? ` (${p.year})` : ""}${p.venue ? ` — ${p.venue}` : ""}`)
        .join("\n");
    }

    if (/\b(list|show)\b.*\bshare links?\b/.test(lower)) {
      const bundle = await callApi<{ shareLinks: { token: string; permission: string }[] }>(
        `/api/projects/${pid}`,
      );
      if (!bundle.shareLinks.length) return "No share links yet. Say “create share link”.";
      return bundle.shareLinks
        .map((l) => `${l.permission}: ${window.location.origin}/share/${l.token}`)
        .join("\n");
    }

    const setAccess = lower.match(/\b(?:set|make|change)\s+(?:the\s+)?share(?: link)?(?:\s+access)?\s+to\s+(read[\s-]?only|read|comment(?:ing)?|edit(?:ing)?|edit draft)\b/);
    if (setAccess) {
      const permission = /read/.test(setAccess[1]) ? "read" : /edit/.test(setAccess[1]) ? "edit" : "comment";
      const bundle = await callApi<{ shareLinks: { token: string }[] }>(`/api/projects/${pid}`);
      if (!bundle.shareLinks.length) return "There are no share links yet — say “create share link” first.";
      for (const link of bundle.shareLinks) {
        await callApi(`/api/projects/${pid}/share`, {
          method: "PATCH",
          body: JSON.stringify({ token: link.token, permission }),
        });
      }
      qc.invalidateQueries();
      return `Updated ${bundle.shareLinks.length} share link(s) to ${permissionLabel(permission)}.`;
    }

    if (/\b(revoke|delete|remove)\b.*\bshare links?\b/.test(lower)) {
      const bundle = await callApi<{ shareLinks: { token: string }[] }>(`/api/projects/${pid}`);
      if (!bundle.shareLinks.length) return "There are no share links to revoke.";
      for (const link of bundle.shareLinks) {
        await callApi(`/api/projects/${pid}/share?token=${encodeURIComponent(link.token)}`, {
          method: "DELETE",
        });
      }
      qc.invalidateQueries();
      return `Revoked ${bundle.shareLinks.length} share link(s).`;
    }

    if (/\b(list|show)\b.*\bcomments?\b/.test(lower)) {
      const bundle = await callApi<{ comments: { authorName: string; body: string }[] }>(
        `/api/projects/${pid}`,
      );
      if (!bundle.comments.length) return "No comments yet.";
      return bundle.comments
        .slice(-6)
        .map((c) => `${c.authorName}: ${c.body.slice(0, 160)}`)
        .join("\n");
    }

    const commentMatch = text.match(
      /^(?:add\s+)?comment(?:\s+on\s+(general|review|manuscript|figure))?[:\s]+(.+)$/i,
    );
    if (commentMatch) {
      const target = (commentMatch[1]?.toLowerCase() ?? "general") as
        | "general"
        | "review"
        | "manuscript"
        | "figure";
      await callApi(`/api/projects/${pid}/comments`, {
        method: "POST",
        body: JSON.stringify({ target, targetId: null, body: commentMatch[2].trim() }),
      });
      qc.invalidateQueries();
      return `Comment added on ${target}.`;
    }

    if (/\b(draft|write|generate|regenerate)\b.*\b(paper|manuscript)\b/.test(lower) || lower === "draft paper") {
      await callApi(`/api/projects/${pid}/paper`, { method: "POST" });
      qc.invalidateQueries();
      router.push(`/projects/${pid}?tab=paper`);
      return "Drafting the full paper now. I'll open the Paper tab — it will appear shortly.";
    }

    if (/\b(integrity|retraction|retractions|check references)\b/.test(lower)) {
      await callApi(`/api/projects/${pid}/integrity`, {
        method: "POST",
        body: JSON.stringify({ force: true }),
      });
      qc.invalidateQueries();
      router.push(`/projects/${pid}?tab=integrity`);
      return "Running integrity checks against OpenAlex and local metadata.";
    }

    if (/\b(create|make|new|generate)\b.*\bshare\b/.test(lower) || lower === "share link") {
      const perm = lower.match(/\b(read[\s-]?only|read|comment(?:ing)?|edit(?:ing)?|edit draft)\b/);
      const permission = perm
        ? /read/.test(perm[1])
          ? "read"
          : /edit/.test(perm[1])
            ? "edit"
            : "comment"
        : "comment";
      const { shareLink } = await callApi<{ shareLink: { token: string } }>(
        `/api/projects/${pid}/share`,
        { method: "POST", body: JSON.stringify({ permission }) },
      );
      qc.invalidateQueries();
      const url = `${window.location.origin}/share/${shareLink.token}`;
      try {
        await navigator.clipboard.writeText(url);
        return `Created a ${permissionLabel(permission)} share link and copied it: ${url}`;
      } catch {
        return `Created a ${permissionLabel(permission)} share link: ${url}`;
      }
    }

    if (
      /^(?:add|save|put)\b.*\b(?:as\s+)?(?:a\s+)?note$/i.test(text) ||
      /^(?:add|save)\s+(?:this|that|selection|it)\s+(?:to|in)\s+(?:research\s+)?memory$/i.test(text)
    ) {
      if (!ctx?.text) return "Select some text (or click an image) first, then say “add as note”.";
      await callApi(`/api/projects/${pid}/notes`, {
        method: "POST",
        body: JSON.stringify({
          text: `${ctx.kind === "text" ? "From selection" : "From image"}: ${ctx.text}`.slice(0, 4000),
          kind: "note",
          paperId: null,
        }),
      });
      qc.invalidateQueries();
      return ctx.kind === "text"
        ? "Saved the selected text to research memory."
        : "Saved a note about this image to research memory.";
    }

    if (
      ctx?.text &&
      /^(?:add\s+)?comment(?:\s+on\s+this)?$/i.test(text)
    ) {
      await callApi(`/api/projects/${pid}/comments`, {
        method: "POST",
        body: JSON.stringify({
          target: ctx.kind === "image" ? "figure" : "general",
          targetId: null,
          body: ctx.text.slice(0, 4000),
        }),
      });
      qc.invalidateQueries();
      return "Added a comment from the selected content.";
    }

    const noteMatch = text.match(/^(?:add\s+)?note[:\s]+(.+)$/i);
    if (noteMatch) {
      await callApi(`/api/projects/${pid}/notes`, {
        method: "POST",
        body: JSON.stringify({ text: noteMatch[1].trim(), kind: "note", paperId: null }),
      });
      qc.invalidateQueries();
      return "Note added to research memory.";
    }

    if (/\b(check|run|refresh)\b.*\bmonitor\b|\bmonitor check\b/.test(lower)) {
      await callApi(`/api/projects/${pid}/monitor/check`, { method: "POST" });
      qc.invalidateQueries();
      return "Monitor check complete — new papers will show in the Monitor tab.";
    }

    if (/\bdelete\b.*\bproject\b/.test(lower)) {
      if (!window.confirm("Delete this project? This cannot be undone.")) {
        return "Okay, I left the project alone.";
      }
      await callApi(`/api/projects/${pid}`, { method: "DELETE" });
      qc.invalidateQueries();
      router.push("/projects");
      return "Project deleted.";
    }

    if (/\b(summar|status)\b/.test(lower)) return await summarizeProject(pid);

    if (/\bscroll (to )?(the )?top\b/.test(lower)) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return "Scrolled to the top.";
    }

    // Free-form questions: chat through the project data (LLM when configured).
    const askQuestion = async (question: string) => askProject(pid, question, ctx?.text);

    if (ctx?.text && /\b(related|similar)\b.*\bpapers?\b|\bfind papers?\b.*\b(this|it|that)\b/i.test(lower)) {
      return await askQuestion(
        "Find papers in the library most related to the selected content and explain how they connect.",
      );
    }

    if (
      /\?\s*$/.test(lower) ||
      /^(what|which|how|why|who|when|where|explain|tell me|describe|summarise|summarize|does|do|is|are|can|should|could|give me)\b/.test(
        lower,
      )
    ) {
      return await askQuestion(trimmed);
    }

    if (ctx?.text) {
      return await askQuestion(trimmed);
    }

    return "I couldn't match that command. " + HELP;
  }

  async function handleText(raw: string, ctxArg?: AskContext | null) {
    const text = raw.trim();
    if (!text || busy) return;
    const ctx = ctxArg === undefined ? context : ctxArg;
    setMessages((prev) => [...prev, { id: uid(), role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      const reply = await run(text, ctx);
      if (reply) {
        say(reply);
        speak(reply);
        emitDashActivity("happy", { duration: 1000 });
      }
    } catch (err) {
      const message = (err as Error).message || "Something went wrong.";
      say(message);
      speak(message);
      emitDashActivity("concerned");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await handleText(input);
  }

  const assistantMood: DashActivity | undefined = busy
    ? "thinking"
    : listening
      ? "curious"
      : workflowMood !== "idle"
        ? workflowMood
        : undefined;

  const suggestions = context
    ? context.kind === "text"
      ? ["Explain this", "Summarise this", "Find related papers", "Add as note"]
      : ["Describe this figure", "What does this show?", "Add as note"]
    : projectId
      ? ["What are the gaps?", "Summarise the review", "Open review", "Draft full paper", "Create share link"]
      : ["List projects", "Create project My title | my question", "Open settings"];

  return (
    <>
    <div
      className="pointer-events-none fixed right-3 z-40 flex flex-col items-end gap-2 sm:right-4"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 4rem)" }}
    >
      {panelMounted && (
        <section
          aria-label="Dash assistant"
          data-dash-ui="1"
          style={{ maxHeight: "min(560px, calc(100dvh - 11rem))" }}
          className={clsx(
            "pointer-events-auto w-[min(360px,calc(100vw-1.5rem))] flex-col overflow-hidden border border-line bg-panel shadow-2xl",
            open ? "flex" : "hidden",
          )}
        >
          <header className="flex shrink-0 items-center gap-2 border-b border-line px-2.5 py-1.5">
            <Mascot3D
              className="w-14 shrink-0"
              mood={busy ? "thinking" : listening ? "curious" : undefined}
              autonomous={false}
              interactive={false}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium leading-4 text-fg">Dash</p>
              <p className="text-[10px] leading-3 text-muted">
                {listening
                  ? "Listening…"
                  : voiceMode
                    ? "Voice mode on"
                    : "Your research bunny · ask or command"}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleVoiceMode}
              aria-label={voiceMode ? "Turn voice replies off" : "Turn voice mode on"}
              aria-pressed={voiceMode}
              title={voiceMode ? "Voice mode on" : "Voice mode off"}
              className={clsx(
                "flex h-6 w-6 items-center justify-center transition-colors",
                voiceMode ? "text-pink" : "text-muted hover:text-fg",
              )}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                {voiceMode ? (
                  <>
                    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                  </>
                ) : (
                  <path d="M16 9l6 6M22 9l-6 6" />
                )}
              </svg>
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                aria-label="Clear Dash conversation"
                title="Clear conversation"
                onClick={() => {
                  stopListening();
                  window.speechSynthesis?.cancel();
                  setMessages([]);
                }}
                className="flex h-6 w-6 items-center justify-center text-muted transition-colors hover:text-fg"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
                </svg>
              </button>
            )}
            <button
              type="button"
              aria-label="Close Dash assistant"
              onClick={() => {
                stopListening();
                window.speechSynthesis?.cancel();
                setOpen(false);
              }}
              className="flex h-6 w-6 items-center justify-center text-muted transition-colors hover:text-fg"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>
          </header>

          <div ref={listRef} className="min-h-24 flex-1 space-y-2 overflow-y-auto p-2.5">
            {messages.length === 0 && (
              <p className="text-xs leading-5 text-muted">
                Hi, I&apos;m Dash, your research bunny! Ask me anything about this project — or tell
                me what to do: switch tabs, draft the paper, approve the library, run integrity
                checks, update share links, add comments and more. Say “help” for the full list.
              </p>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={clsx(
                  "max-w-[90%] whitespace-pre-wrap px-3 py-2 text-xs leading-5",
                  m.role === "user"
                    ? "ml-auto bg-pink text-ink"
                    : "border border-line bg-panel-2 text-fg",
                )}
              >
                {m.text}
                {m.sources && (
                  <ul className="mt-2 space-y-1 border-t border-line pt-2" aria-label="Sources">
                    {m.sources.map((s) => (
                      <li key={s.n}>
                        <Link
                          href={`/projects/${encodeURIComponent(s.projectId)}?tab=${s.tab}`}
                          className="block text-[11px] leading-4 text-muted hover:text-pink"
                        >
                          [{s.n}] {s.title} · {s.projectTitle}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
            {busy && (
              <div className="inline-flex items-center gap-1.5 border border-line bg-panel-2 px-3 py-2 text-xs text-muted">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-lilac" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-lilac [animation-delay:120ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-lilac [animation-delay:240ms]" />
              </div>
            )}
          </div>

          {messages.length === 0 && (
            <div className="flex shrink-0 flex-wrap gap-1.5 px-3 pb-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void handleText(s)}
                  className="border border-line bg-panel-2 px-2 py-1 text-[11px] text-muted transition-colors hover:border-pink hover:text-fg"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {context && (
            <div className="flex shrink-0 items-start gap-2 border-t border-line bg-panel-2/60 px-2.5 py-1.5 text-[11px] leading-4">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-fg">
                  {context.kind === "text" ? "Selected text" : "Image"}
                </span>
                <span className="text-muted"> · {context.text.slice(0, 140)}</span>
              </span>
              <button
                type="button"
                aria-label="Remove selected context"
                onClick={() => setContext(null)}
                className="shrink-0 text-muted transition-colors hover:text-fg"
              >
                ×
              </button>
            </div>
          )}

          <form onSubmit={submit} className="flex shrink-0 items-center gap-2 border-t border-line p-2">
            <button
              type="button"
              onClick={startListening}
              aria-label={listening ? "Stop voice input" : "Start voice input"}
              aria-pressed={listening}
              title={listening ? "Stop listening" : "Talk to Klarity"}
              className={clsx(
                "flex h-9 w-9 shrink-0 items-center justify-center border transition-colors",
                listening
                  ? "animate-pulse border-pink bg-pink text-ink"
                  : "border-line bg-panel-2 text-muted hover:border-pink hover:text-fg",
              )}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0" />
                <path d="M12 17v4M8 21h8" />
              </svg>
            </button>
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Message Dash"
              placeholder={listening ? "Listening… speak now" : "Ask Dash or give a command…"}
              className="h-9 min-w-0 flex-1 border border-line bg-panel-2 px-2.5 text-xs text-fg placeholder:text-muted focus:border-pink focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center bg-pink text-ink transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M22 2 11 13" />
                <path d="M22 2 15 22l-4-9-9-4Z" />
              </svg>
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onFocus={() =>
          emitDashActivity("curious", {
            priority: DASH_ACTIVITY_PRIORITY.hover,
            duration: 1800,
          })
        }
        aria-label={open ? "Hide Dash assistant" : "Open Dash assistant"}
        aria-expanded={open}
        title="Dash — your research bunny"
        className="pointer-events-auto flex h-20 w-20 items-center justify-center transition-transform duration-150 ease-out drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] active:scale-95 sm:h-24 sm:w-24"
      >
        <Mascot3D
          className="w-16 sm:w-20"
          animate
          mood={assistantMood}
          autonomous={!open}
        />
      </button>
    </div>

    {selPopup && (
      <div
        data-dash-ui="1"
        role="toolbar"
        aria-label="Ask Dash about selection"
        onMouseDown={(e) => e.preventDefault()}
        style={{ left: selPopup.x, top: selPopup.y }}
        className="fixed z-[55] flex items-center gap-0.5 border border-line bg-panel p-1 shadow-xl"
      >
        <button
          type="button"
          onClick={() => askWithContext({ kind: "text", label: "Selected text", text: selPopup.text })}
          className="flex h-7 items-center gap-1.5 bg-pink px-2 text-[11px] font-medium text-ink transition-opacity hover:opacity-90"
        >
          Ask Dash
        </button>
        <button
          type="button"
          onClick={() =>
            askWithContext({ kind: "text", label: "Selected text", text: selPopup.text }, "Explain this clearly.")
          }
          className="flex h-7 items-center px-2 text-[11px] text-muted transition-colors hover:text-fg"
        >
          Explain
        </button>
      </div>
    )}

    {imgPopup && (
      <div
        data-dash-ui="1"
        role="toolbar"
        aria-label="Ask Dash about image"
        onMouseDown={(e) => e.preventDefault()}
        style={{ left: imgPopup.x, top: imgPopup.y }}
        className="fixed z-[55] flex items-center gap-0.5 border border-line bg-panel p-1 shadow-xl"
      >
        <button
          type="button"
          onClick={() => askWithContext({ kind: "image", label: imgPopup.label, text: imgPopup.text })}
          className="flex h-7 items-center gap-1.5 bg-pink px-2 text-[11px] font-medium text-ink transition-opacity hover:opacity-90"
        >
          Ask Dash
        </button>
        <button
          type="button"
          onClick={() =>
            askWithContext(
              { kind: "image", label: imgPopup.label, text: imgPopup.text },
              "Describe this figure and explain what it shows.",
            )
          }
          className="flex h-7 items-center px-2 text-[11px] text-muted transition-colors hover:text-fg"
        >
          Describe
        </button>
      </div>
    )}
    </>
  );
}
