import clsx from "clsx";
import katex from "katex";
import "katex/dist/katex.min.css";
import type { ReactNode } from "react";
import { MARK, readMark } from "@/lib/citation-style";
import { parseEmbed } from "@/lib/embeds";

/**
 * Tiny, safe markdown renderer for the review draft.
 * Supports headings, bold/italic/code, bullet and ordered lists, blockquotes,
 * paragraphs, embedded figures and clickable numeric citations — no HTML injection.
 */
export function Markdown({
  markdown,
  className,
  onCitation,
  renderFigure,
}: {
  markdown: string;
  className?: string;
  onCitation?: (n: number) => void;
  /** Draws an embedded figure; without it the figure's title is shown instead. */
  renderFigure?: (id: string, title: string) => ReactNode;
}) {
  return <div className={clsx("space-y-4", className)}>{renderBlocks(markdown, onCitation, renderFigure)}</div>;
}

function renderMath(tex: string, displayMode: boolean) {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode, strict: false });
  } catch {
    return null;
  }
}

function inline(text: string, key: string, onCitation?: (n: number) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = new RegExp(`(${MARK.source}|\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|\`[^\`]+\`|\\[\\d+\\]|\\$[^$\\n]+\\$)`, "g");
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const k = `${key}-i${i++}`;
    if (match[3] !== undefined) {
      // A citation in the project's style; it still opens the source it stands for.
      const { n, text: label, superscript } = readMark(token);
      const node =
        n && onCitation ? (
          <button
            type="button"
            onClick={() => onCitation(n)}
            aria-label={`Open source ${label}`}
            className="text-pink underline-offset-2 hover:underline"
          >
            {label}
          </button>
        ) : (
          label
        );
      out.push(superscript ? <sup key={k}>{node}</sup> : <span key={k}>{node}</span>);
    } else if (token.startsWith("$") && token.endsWith("$") && token.length > 2) {
      const html = renderMath(token.slice(1, -1), false);
      out.push(
        html ? (
          <span key={k} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          token
        ),
      );
    } else if (/^\[\d+\]$/.test(token)) {
      const n = Number(token.slice(1, -1));
      out.push(
        onCitation ? (
          <button
            key={k}
            type="button"
            onClick={() => onCitation(n)}
            aria-label={`Open source ${n}`}
            className="mx-0.5 inline-flex h-5 items-center border border-line bg-panel-2 px-1 font-mono text-[0.75em] text-pink transition-colors hover:border-pink"
          >
            {token}
          </button>
        ) : (
          token
        ),
      );
    } else if (token.startsWith("**"))
      out.push(
        <strong key={k} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>,
      );
    else if (token.startsWith("`"))
      out.push(
        <code key={k} className="bg-panel-2 px-1 py-0.5 font-mono text-[0.9em] text-fg">
          {token.slice(1, -1)}
        </code>,
      );
    else
      out.push(
        <em key={k} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function renderBlocks(
  markdown: string,
  onCitation?: (n: number) => void,
  renderFigure?: (id: string, title: string) => ReactNode,
): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];
  let paragraph: string[] = [];
  let key = 0;

  const flushBullets = () => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={`ul-${key++}`} className="ml-5 list-disc space-y-1.5 text-sm leading-6 text-muted">
        {bullets.map((item, i) => (
          <li key={i}>{inline(item, `b${key}-${i}`, onCitation)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  const flushOrdered = () => {
    if (!ordered.length) return;
    blocks.push(
      <ol key={`ol-${key++}`} className="ml-5 list-decimal space-y-1 text-sm leading-6 text-muted">
        {ordered.map((item, i) => (
          <li key={i}>{inline(item, `o${key}-${i}`, onCitation)}</li>
        ))}
      </ol>,
    );
    ordered = [];
  };
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(
      <p key={`p-${key++}`} className="text-sm leading-7 text-muted">
        {inline(paragraph.join(" "), `p${key}`, onCitation)}
      </p>,
    );
    paragraph = [];
  };
  const flushAll = () => {
    flushBullets();
    flushOrdered();
    flushParagraph();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushAll();
      continue;
    }

    const embed = parseEmbed(line);
    if (embed) {
      flushAll();
      blocks.push(
        <div key={`fig-${key++}`}>
          {renderFigure ? (
            renderFigure(embed.id, embed.title)
          ) : (
            <p className="text-xs text-muted">[{embed.title || "Figure"}]</p>
          )}
        </div>,
      );
      continue;
    }

    // Display math: $$ ... $$ (single line or multi-line block).
    const displayMath = line.match(/^\$\$\s*(.+?)\s*\$\$$/);
    if (displayMath) {
      flushAll();
      const html = renderMath(displayMath[1], true);
      if (html) {
        blocks.push(
          <div
            key={`math-${key++}`}
            className="overflow-x-auto py-1"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
        continue;
      }
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      flushAll();
      const level = heading[1].length;
      const text = inline(heading[2], `h${key}`, onCitation);
      if (level === 1)
        blocks.push(
          <h1 key={`h-${key++}`} className="text-3xl font-medium tracking-tight text-fg">
            {text}
          </h1>,
        );
      else if (level === 2)
        blocks.push(
          <h2
            key={`h-${key++}`}
            className="mt-8 border-t border-line pt-6 text-xl font-medium tracking-tight text-fg"
          >
            {text}
          </h2>,
        );
      else
        blocks.push(
          <h3 key={`h-${key++}`} className="text-base font-medium text-fg">
            {text}
          </h3>,
        );
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      flushOrdered();
      bullets.push(bullet[1]);
      continue;
    }

    const num = line.match(/^\s*\d+\.\s+(.*)$/);
    if (num) {
      flushParagraph();
      flushBullets();
      ordered.push(num[1]);
      continue;
    }

    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      flushAll();
      blocks.push(
        <blockquote
          key={`q-${key++}`}
          className="border-l-2 border-pink pl-4 text-sm italic leading-6 text-muted"
        >
          {inline(quote[1], `q${key}`, onCitation)}
        </blockquote>,
      );
      continue;
    }

    paragraph.push(line);
  }
  flushAll();
  return blocks;
}
