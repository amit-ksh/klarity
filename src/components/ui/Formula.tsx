"use client";

import { useEffect, useState } from "react";

type Render = (tex: string, display: boolean) => string;
/** Kept after the first use, so later formulas show at once. */
let render: Render | null = null;

/** A LaTeX formula. The typesetter is large and most drafts have no formulas, so it loads on first use. */
export function Formula({ tex, display = false }: { tex: string; display?: boolean }) {
  const [ready, setReady] = useState(render !== null);
  useEffect(() => {
    if (ready) return;
    let active = true;
    import("./formula-render").then(
      (m) => {
        render = m.renderFormula;
        if (active) setReady(true);
      },
      () => undefined, // the source stays readable
    );
    return () => {
      active = false;
    };
  }, [ready]);

  const html = ready && render ? render(tex, display) : null;
  const Tag = display ? "div" : "span";
  return html ? (
    <Tag className={display ? "overflow-x-auto py-1" : undefined} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <Tag className="font-mono text-[0.9em]">{tex}</Tag>
  );
}
