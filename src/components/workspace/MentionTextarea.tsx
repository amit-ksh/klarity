"use client";

import { useId, useRef, useState, type TextareaHTMLAttributes } from "react";
import type { ProjectMember } from "@/lib/schemas";

/** Ids of the members whose @name is in the text. */
export const mentionedIn = (text: string, members: ProjectMember[]) =>
  members.filter((m) => text.includes(`@${m.name}`)).map((m) => m.userId);

/** A textarea that suggests project members after typing @. */
export function MentionTextarea({
  value,
  onValue,
  members,
  ...props
}: {
  value: string;
  onValue: (value: string) => void;
  members: ProjectMember[];
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  const area = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  /** where the @ is, and what was typed after it */
  const [query, setQuery] = useState<{ at: number; text: string } | null>(null);
  const [active, setActive] = useState(0);
  const matches = query
    ? members.filter((m) => m.name.toLowerCase().includes(query.text.toLowerCase())).slice(0, 6)
    : [];

  function track(text: string, caret: number) {
    const typed = text.slice(0, caret).match(/(?:^|\s)@([^\s@][^@\n]{0,30}|)$/);
    setQuery(typed ? { at: caret - typed[1].length - 1, text: typed[1] } : null);
    setActive(0);
  }

  function pick(member: ProjectMember) {
    if (!query) return;
    const caret = query.at + member.name.length + 2;
    onValue(`${value.slice(0, query.at)}@${member.name} ${value.slice(query.at + 1 + query.text.length).replace(/^ /, "")}`);
    setQuery(null);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(caret, caret);
    });
  }

  return (
    <div className="relative">
      <textarea
        {...props}
        ref={area}
        value={value}
        aria-autocomplete="list"
        aria-controls={matches.length ? listId : undefined}
        onChange={(e) => {
          onValue(e.target.value);
          track(e.target.value, e.target.selectionStart);
        }}
        onBlur={() => window.setTimeout(() => setQuery(null), 150)}
        onKeyDown={(e) => {
          if (matches.length) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(matches[active]);
              return;
            }
            if (e.key === "Escape") {
              setQuery(null);
              return;
            }
          }
          props.onKeyDown?.(e);
        }}
      />
      {matches.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute left-0 top-full z-30 mt-1 w-64 max-w-full border border-line bg-panel py-1 shadow-xl"
        >
          {matches.map((m, i) => (
            <li
              key={m.userId}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(m);
              }}
              className={`cursor-pointer px-3 py-1.5 text-xs text-fg ${i === active ? "bg-panel-2" : ""}`}
            >
              {m.name} <span className="text-muted">{m.role}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Comment text with the mentioned members' names picked out. */
export function MentionText({ body, mentions, members }: { body: string; mentions: string[]; members: ProjectMember[] }) {
  const names = members.filter((m) => mentions.includes(m.userId)).map((m) => `@${m.name}`);
  if (!names.length) return <>{body}</>;
  const pattern = new RegExp(`(${names.sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return (
    <>
      {body.split(pattern).map((part, i) =>
        i % 2 ? (
          <span key={i} className="text-pink">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}
