"use client";

import clsx from "clsx";
import { useId } from "react";

/**
 * Klarity's research bunny — a lightweight 3D-look SVG mascot sipping a boba drink.
 * Soft clay gradients and gentle CSS motion keep it cheap enough to sit in a corner.
 */
export function Mascot({
  className,
  animate = true,
}: {
  className?: string;
  animate?: boolean;
}) {
  const id = useId();
  const g = (name: string) => `${id}-${name}`;
  return (
    <svg
      viewBox="0 0 320 360"
      role="img"
      aria-label="Dash, the Klarity research bunny sipping a boba drink"
      className={clsx("select-none", animate && "animate-mascot-bob", className)}
    >
      <defs>
        <radialGradient id={g("body")} cx="38%" cy="28%" r="82%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".62" stopColor="#fff3eb" />
          <stop offset="1" stopColor="#e8dce6" />
        </radialGradient>
        <radialGradient id={g("bodyShade")} cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".7" stopColor="#fbf0ea" />
          <stop offset="1" stopColor="#e3d6e2" />
        </radialGradient>
        <linearGradient id={g("ear")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbc6d2" />
          <stop offset="1" stopColor="#f29cb0" />
        </linearGradient>
        <linearGradient id={g("liquid")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f0cc9c" />
          <stop offset=".55" stopColor="#dca66b" />
          <stop offset="1" stopColor="#c48a4e" />
        </linearGradient>
        <linearGradient id={g("glass")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#e6dcff" stopOpacity=".18" />
          <stop offset="1" stopColor="#ffffff" stopOpacity=".42" />
        </linearGradient>
        <linearGradient id={g("straw")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3742" />
          <stop offset="1" stopColor="#1d1b22" />
        </linearGradient>
        <radialGradient id={g("cheek")} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ff8fab" stopOpacity=".7" />
          <stop offset="1" stopColor="#ff8fab" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={g("pearl")} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#5a3a2c" />
          <stop offset="1" stopColor="#21130e" />
        </radialGradient>
        <filter id={g("blur")} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id={g("soft")} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#2b2140" floodOpacity=".18" />
        </filter>
      </defs>

      {/* ground shadow */}
      <ellipse cx="160" cy="336" rx="96" ry="13" fill="#2b2140" opacity=".16" filter={`url(#${g("blur")})`} />

      <g filter={`url(#${g("soft")})`}>
        {/* tail */}
        <ellipse cx="238" cy="292" rx="18" ry="16" fill={`url(#${g("bodyShade")})`} />

        {/* body */}
        <ellipse cx="160" cy="286" rx="74" ry="62" fill={`url(#${g("body")})`} />
        {/* feet */}
        <ellipse cx="116" cy="329" rx="36" ry="19" fill={`url(#${g("body")})`} />
        <ellipse cx="204" cy="329" rx="36" ry="19" fill={`url(#${g("body")})`} />
        <ellipse cx="108" cy="325" rx="14" ry="6" fill="#ffffff" opacity=".75" />
        <ellipse cx="196" cy="325" rx="14" ry="6" fill="#ffffff" opacity=".75" />

        {/* ears */}
        <g className={animate ? "mascot-ear-left" : undefined}>
          <ellipse cx="108" cy="54" rx="23" ry="60" transform="rotate(-14 108 54)" fill={`url(#${g("body")})`} />
          <ellipse cx="110" cy="58" rx="12" ry="39" transform="rotate(-14 110 58)" fill={`url(#${g("ear")})`} />
        </g>
        <g className={animate ? "mascot-ear-right" : undefined}>
          <ellipse cx="212" cy="50" rx="23" ry="60" transform="rotate(12 212 50)" fill={`url(#${g("body")})`} />
          <ellipse cx="210" cy="54" rx="12" ry="39" transform="rotate(12 210 54)" fill={`url(#${g("ear")})`} />
        </g>

        {/* head */}
        <ellipse cx="160" cy="146" rx="88" ry="76" fill={`url(#${g("body")})`} />
        <ellipse cx="132" cy="106" rx="38" ry="24" fill="#ffffff" opacity=".55" />

        {/* cheeks */}
        <circle cx="104" cy="176" r="22" fill={`url(#${g("cheek")})`} />
        <circle cx="216" cy="176" r="22" fill={`url(#${g("cheek")})`} />

        {/* glossy eyes */}
        <ellipse cx="124" cy="150" rx="17" ry="20" fill="#1b1212" />
        <ellipse cx="196" cy="150" rx="17" ry="20" fill="#1b1212" />
        <ellipse cx="124" cy="158" rx="11" ry="8" fill="#4a2a22" />
        <ellipse cx="196" cy="158" rx="11" ry="8" fill="#4a2a22" />
        <circle cx="129" cy="143" r="6" fill="#ffffff" />
        <circle cx="201" cy="143" r="6" fill="#ffffff" />
        <circle cx="118" cy="158" r="2.6" fill="#ffffff" />
        <circle cx="190" cy="158" r="2.6" fill="#ffffff" />

        {/* nose + cat mouth */}
        <ellipse cx="160" cy="166" rx="6" ry="4.5" fill="#f08fa6" />
        <path d="M160 170 v5 M151 175 q4.5 5 9 0 q4.5 5 9 0" fill="none" stroke="#3b2326" strokeWidth="2.6" strokeLinecap="round" />

        {/* lavender scarf */}
        <path d="M92 214 Q160 236 228 214 Q232 226 226 232 Q160 252 94 232 Q88 226 92 214 Z" fill="#a99bea" />
        <circle cx="200" cy="232" r="10" fill="#a99bea" />
      </g>

      {/* boba cup held in front */}
      <g className={animate ? "mascot-sip" : undefined}>
        {/* straw */}
        <rect x="154" y="156" width="10" height="70" rx="5" fill={`url(#${g("straw")})`} />
        <rect x="155.5" y="158" width="3" height="64" rx="1.5" fill="#ffffff" opacity=".45" />

        {/* dome lid */}
        <path d="M124 212 Q160 170 196 212 Z" fill="#ffffff" fillOpacity=".22" stroke="#ffffff" strokeOpacity=".65" strokeWidth="2.5" />

        {/* glass */}
        <path d="M124 212 L196 212 L190 318 Q160 332 130 318 Z" fill={`url(#${g("glass")})`} stroke="#ffffff" strokeOpacity=".78" strokeWidth="3" strokeLinejoin="round" />

        {/* liquid */}
        <path d="M131 246 L189 246 L185 312 Q160 324 135 312 Z" fill={`url(#${g("liquid")})`} />

        {/* pearls */}
        <circle cx="146" cy="302" r="7" fill={`url(#${g("pearl")})`} />
        <circle cx="161" cy="309" r="7" fill={`url(#${g("pearl")})`} />
        <circle cx="176" cy="302" r="7" fill={`url(#${g("pearl")})`} />
        <circle cx="153" cy="292" r="6" fill={`url(#${g("pearl")})`} />
        <circle cx="170" cy="292" r="6" fill={`url(#${g("pearl")})`} />
        <circle cx="163" cy="280" r="5" fill={`url(#${g("pearl")})`} opacity=".85" />

        {/* ice cubes */}
        <rect x="142" y="232" width="17" height="17" rx="3" transform="rotate(-12 150 240)" fill="#ffffff" opacity=".72" />
        <rect x="168" y="228" width="18" height="18" rx="3" transform="rotate(10 177 237)" fill="#ffffff" opacity=".65" />
        <rect x="154" y="250" width="15" height="15" rx="3" transform="rotate(6 161 257)" fill="#ffffff" opacity=".6" />

        {/* glass highlights */}
        <path d="M134 220 L141 306" stroke="#ffffff" strokeOpacity=".55" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="160" cy="212" rx="36" ry="8" fill="#ffffff" fillOpacity=".3" stroke="#ffffff" strokeOpacity=".65" strokeWidth="2" />
      </g>

      {/* paws hugging the cup */}
      <ellipse cx="118" cy="244" rx="21" ry="33" transform="rotate(-22 118 244)" fill={`url(#${g("body")})`} />
      <ellipse cx="202" cy="244" rx="21" ry="33" transform="rotate(22 202 244)" fill={`url(#${g("body")})`} />
      <ellipse cx="124" cy="250" rx="12" ry="17" transform="rotate(-22 124 250)" fill="#ffffff" opacity=".55" />
      <ellipse cx="196" cy="250" rx="12" ry="17" transform="rotate(22 196 250)" fill="#ffffff" opacity=".55" />
    </svg>
  );
}
