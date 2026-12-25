"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type PanelItem = { id: string; tab: ReactNode; panel: ReactNode };

/** Tabs for content rendered on the server: arrow keys, Home and End move between them. */
export function Panels({
  label,
  items,
  listClassName,
  tabClassName,
  panelClassName,
}: {
  label: string;
  items: PanelItem[];
  listClassName?: string;
  tabClassName?: string;
  panelClassName?: string;
}) {
  const uid = useId();
  const [active, setActive] = useState(items[0].id);
  const list = useRef<HTMLDivElement>(null);

  function onKeyDown(e: KeyboardEvent) {
    const at = items.findIndex((i) => i.id === active);
    const last = items.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setActive(items[to].id);
    list.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[to]?.focus();
  }

  return (
    <>
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className={listClassName}>
        {items.map(({ id, tab }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${uid}-tab-${id}`}
            aria-controls={`${uid}-${id}`}
            aria-selected={id === active}
            tabIndex={id === active ? 0 : -1}
            onClick={() => setActive(id)}
            className={tabClassName}
          >
            {tab}
          </button>
        ))}
      </div>
      {items.map(({ id, panel }) => (
        <div
          key={id}
          role="tabpanel"
          id={`${uid}-${id}`}
          aria-labelledby={`${uid}-tab-${id}`}
          hidden={id !== active}
          className={panelClassName}
        >
          {panel}
        </div>
      ))}
    </>
  );
}
