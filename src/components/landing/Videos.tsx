"use client";

import { useRef, useState } from "react";
import { buttonStyles } from "@/components/ui";

const VIDEOS = {
  launch: {
    src: "/demo/klarity-launch",
    label: "Klarity launch video",
    length: "54 seconds",
    aspect: "aspect-video",
    note: "Real papers and a real quote. The chart is only a drawing.",
  },
  demo: {
    src: "/demo/klarity-demo",
    label: "Klarity product demo",
    length: "2 min 20 s",
    aspect: "aspect-[16/10]",
    note: "Recorded in the real app with a sample project. Waits are sped up.",
  },
} as const;

/** The launch video first, and the full walkthrough one click away in the same place. */
export function Videos() {
  const [current, setCurrent] = useState<keyof typeof VIDEOS>("launch");
  // Only a click starts a video, never the page itself.
  const [play, setPlay] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const video = VIDEOS[current];
  const other = current === "launch" ? "demo" : "launch";

  return (
    <>
      <div className="mt-10 overflow-hidden border border-ink/15 bg-ink shadow-[0_40px_90px_-45px_rgba(10,10,12,0.55)]">
        <video
          key={current}
          ref={player}
          className={`block w-full ${video.aspect}`}
          controls
          playsInline
          autoPlay={play}
          preload="none"
          poster={`${video.src}-poster.jpg`}
          aria-label={video.label}
        >
          <source src={`${video.src}.mp4`} type="video/mp4" />
          {/* The launch video shows its words on screen, so its captions start switched off. */}
          <track kind="captions" src={`${video.src}.vtt`} srcLang="en" label="English" default={current === "demo"} />
        </video>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p className="mono text-ink/65" aria-live="polite">
          {video.label} · {video.length}. {video.note}
        </p>
        <button
          type="button"
          onClick={() => {
            setPlay(true);
            setCurrent(other);
            // The button has moved if the new video is taller; keep the picture in view.
            requestAnimationFrame(() => player.current?.scrollIntoView({ block: "nearest" }));
          }}
          className={buttonStyles({ variant: "secondary", size: "sm", className: "border border-ink/15" })}
        >
          {other === "demo" ? "Watch the full demo" : "Back to the launch video"} · {VIDEOS[other].length}
        </button>
      </div>
    </>
  );
}
