"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Mascot } from "./Mascot";
import {
  DASH_ACTIVITY_MS,
  DASH_ACTIVITY_PRIORITY,
  DASH_AUTONOMOUS_POOL,
  subscribeDashActivity,
  type DashActivity,
} from "./dash";

/** Shared GLB load so every Dash instance (button, header, landing) appears instantly. */
let dashSourcePromise: Promise<any> | null = null;
function loadDashSource(loader: any) {
  if (!dashSourcePromise) {
    dashSourcePromise = loader.loadAsync("/mascot/dash.glb").catch((err: unknown) => {
      dashSourcePromise = null;
      throw err;
    });
  }
  return dashSourcePromise;
}

type Pose = {
  rootY: number;
  rootX: number;
  rootYaw: number;
  rootRoll: number;
  scaleX: number;
  scaleY: number;
  headX: number;
  headY: number;
  headZ: number;
  earLX: number;
  earLZ: number;
  earRX: number;
  earRZ: number;
  eyeOpen: number;
  browRaise: number;
  browTilt: number;
  mouthOpen: number;
  mouthWide: number;
  blush: number;
  cupX: number;
  cupY: number;
  cupZ: number;
  cupRotX: number;
  cupRotY: number;
  cupRotZ: number;
};

const POSE_KEYS: (keyof Pose)[] = [
  "rootY",
  "rootX",
  "rootYaw",
  "rootRoll",
  "scaleX",
  "scaleY",
  "headX",
  "headY",
  "headZ",
  "earLX",
  "earLZ",
  "earRX",
  "earRZ",
  "eyeOpen",
  "browRaise",
  "browTilt",
  "mouthOpen",
  "mouthWide",
  "blush",
  "cupX",
  "cupY",
  "cupZ",
  "cupRotX",
  "cupRotY",
  "cupRotZ",
];

const IDLE_POSE: Pose = {
  rootY: 0,
  rootX: 0,
  rootYaw: 0,
  rootRoll: 0,
  scaleX: 0,
  scaleY: 0,
  headX: 0,
  headY: 0,
  headZ: 0,
  earLX: 0,
  earLZ: 0,
  earRX: 0,
  earRZ: 0,
  eyeOpen: 1,
  browRaise: 0,
  browTilt: 0,
  mouthOpen: 0,
  mouthWide: 0,
  blush: 0,
  cupX: 0,
  cupY: 0,
  cupZ: 0,
  cupRotX: 0,
  cupRotY: 0,
  cupRotZ: 0,
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** 0 → 1 between a and b, clamped. */
const rise = (u: number, a: number, b: number) => smooth((u - a) / (b - a));
/** Smooth bump: rises a→b, holds, falls c→d. */
const bell = (u: number, a: number, b: number, c: number, d: number) =>
  rise(u, a, b) * (1 - rise(u, c, d));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

type ActivityState = {
  name: DashActivity;
  start: number;
  duration: number;
  priority: number;
  source: "mood" | "auto" | "hover" | "interaction" | "workflow";
};

export type Mascot3DProps = {
  className?: string;
  animate?: boolean;
  /** Persistent product mood (project workflow or assistant state). Overrides autonomous activity. */
  mood?: DashActivity;
  /** Run the autonomous activity scheduler (disable for small decorative avatars). */
  autonomous?: boolean;
  /** React to pointer hover, focus and click. */
  interactive?: boolean;
  onActivityChange?: (activity: DashActivity) => void;
};

/**
 * Dash — Klarity's plush research bunny with a boba cup.
 *
 * Loads the GLB sculpted in Blender (`public/mascot/dash.glb`) with three.js and
 * drives the rig (head, ears, eyes, brows, mouth, blush, cup) from a single pose
 * blend: calm idle life (breathing, blinks, ear twitches, gaze shifts), a curated
 * autonomous activity scheduler (boba sip, curious look, stretch, greet, sleepy,
 * tiny celebration), pointer reactions and real workflow moods. Falls back to the
 * SVG mascot if WebGL fails.
 */
export function Mascot3D({
  className,
  animate = true,
  mood,
  autonomous = true,
  interactive = true,
  onActivityChange,
}: Mascot3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const moodRef = useRef<DashActivity>(mood ?? "idle");
  const optionsRef = useRef({ animate, autonomous, interactive });
  const onActivityRef = useRef(onActivityChange);
  const applyMoodRef = useRef<((next: DashActivity) => void) | null>(null);

  useEffect(() => {
    moodRef.current = mood ?? "idle";
  }, [mood]);
  useEffect(() => {
    optionsRef.current = { animate, autonomous, interactive };
    onActivityRef.current = onActivityChange;
  }, [animate, autonomous, interactive, onActivityChange]);

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let disposeFn: (() => void) | null = null;

    (async () => {
      try {
        const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/loaders/GLTFLoader.js"),
          import("three/examples/jsm/environments/RoomEnvironment.js"),
        ]);
        if (disposed) return;
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!canvas || !wrap) return;

        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        // Render small canvases supersampled so the mascot stays crisp on every display.
        renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 2.5), 4));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.02;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.55;

        const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
        camera.position.set(0, 1.92, 8.0);
        camera.lookAt(0, 1.82, 0);

        const hemi = new THREE.HemisphereLight(0xffffff, 0xb9a6ff, 0.6);
        scene.add(hemi);
        const key = new THREE.DirectionalLight(0xffffff, 1.9);
        key.position.set(-2.5, 5.5, 4.5);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xd4c4ff, 0.6);
        fill.position.set(4, 2.5, 3.5);
        scene.add(fill);
        const rim = new THREE.PointLight(0x9a7bff, 14, 16);
        rim.position.set(-2.5, 3.5, -3.5);
        scene.add(rim);

        const gltf = await loadDashSource(new GLTFLoader());
        if (disposed) return;
        const model = gltf.scene.clone(true);
        scene.add(model);

        // Improve imported materials for the plush / glass look.
        model.traverse((obj: any) => {
          if (!obj.isMesh) return;
          obj.frustumCulled = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            m.envMapIntensity = 0.85;
            const n = (m.name ?? "").toLowerCase();
            if (n.includes("glass") || n.includes("dome") || n.includes("ice")) {
              m.transparent = true;
              m.depthWrite = false;
              m.roughness = Math.min(m.roughness ?? 0.1, 0.12);
              m.opacity = n.includes("dome") ? 0.22 : n.includes("ice") ? 0.55 : 0.2;
              m.side = THREE.DoubleSide;
            }
            if (n.includes("liquid")) {
              m.transparent = true;
              m.opacity = 0.78;
              m.roughness = 0.25;
            }
            if (n.includes("white") || n.includes("ear") || n.includes("cheek")) {
              m.roughness = 0.9;
              m.envMapIntensity = 0.32;
              if (m.metalness !== undefined) m.metalness = 0;
              if (m.clearcoat !== undefined) m.clearcoat = 0;
            }
            if (n.includes("eyegloss") || n.includes("highlight")) {
              m.roughness = 0.1;
              m.envMapIntensity = 0.9;
              if (m.clearcoat !== undefined) m.clearcoat = 0.4;
            }
          }
        });

        const find = (name: string) => model.getObjectByName(name) as any;
        const head = find("HeadPivot");
        const earL = find("EarL");
        const earLInner = find("EarLInner");
        const earR = find("EarR");
        const earRInner = find("EarRInner");
        const cup = find("CupPivot");
        const root = find("Dash") ?? model;

        // Rig the ears from their base so they tilt like real ears, not spinning around their centres.
        model.updateMatrixWorld(true);
        const rigEar = (outer: any, inner: any, side: -1 | 1) => {
          if (!outer || !head) return null;
          const pivot = new THREE.Group();
          pivot.name = side < 0 ? "EarPivotL" : "EarPivotR";
          const halfH = outer.scale.y; // unit sphere scaled to the ear half-height
          pivot.position.set(outer.position.x - side * 0.02, outer.position.y - halfH * 0.9, outer.position.z);
          head.add(pivot);
          pivot.updateMatrixWorld(true);
          pivot.attach(outer);
          if (inner) pivot.attach(inner);
          return pivot;
        };
        const earPivotL = rigEar(earL, earLInner, -1);
        const earPivotR = rigEar(earR, earRInner, 1);

        const headBase = head ? { x: head.rotation.x, y: head.rotation.y, z: head.rotation.z } : null;
        const cupBase = cup
          ? { x: cup.position.x, y: cup.position.y, z: cup.position.z }
          : { x: 0, y: 0, z: 0 };
        const rootBase = { y: root.position.y };

        // Eyes, brows, mouth, tongue, blush — capture base transforms once.
        const eyeMeshes = ["EyeL", "EyeR", "EyeRingL", "EyeRingR", "CatchL1", "CatchL2", "CatchR1", "CatchR2"]
          .map((n) => find(n))
          .filter(Boolean)
          .map((m: any) => ({ mesh: m, sy: m.scale.y, posY: m.position.y }));
        const brows = [
          { mesh: find("BrowL"), side: -1 },
          { mesh: find("BrowR"), side: 1 },
        ]
          .filter((b) => b.mesh)
          .map((b) => ({ ...b, baseY: b.mesh.position.y, baseZ: b.mesh.rotation.z }));
        const mouth = find("Mouth");
        const mouthBase = mouth
          ? { sx: mouth.scale.x, sy: mouth.scale.y, y: mouth.position.y }
          : null;
        const tongue = find("Tongue");
        const tongueBase = tongue ? { sy: tongue.scale.y, y: tongue.position.y } : null;
        const blushes = [find("BlushL"), find("BlushR")]
          .filter(Boolean)
          .map((m: any) => ({ mesh: m, sx: m.scale.x, sy: m.scale.y, sz: m.scale.z }));

        // subtle contact shadow plane
        const shadowGeo = new THREE.CircleGeometry(1.25, 40);
        const shadowMat = new THREE.MeshBasicMaterial({
          color: 0x2b2140,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        });
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.01;
        scene.add(shadow);

        const resize = () => {
          const w = wrap.clientWidth;
          const h = wrap.clientHeight;
          if (!w || !h) return;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(wrap);
        resize();

        // ── Behaviour state ────────────────────────────────────────────────
        const reduceQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
        let reduce = reduceQuery?.matches ?? false;

        let visible = true;
        let onScreen = true;
        const computeVisible = () => {
          visible = onScreen && !document.hidden;
        };

        let activity: ActivityState = {
          name: "idle",
          start: performance.now(),
          duration: 0,
          priority: 0,
          source: "auto",
        };
        let activityName: DashActivity = "idle";
        let lastAutonomous: DashActivity | null = null;
        let hovered = false;
        let pointer = { x: 0, y: 0 };
        let autoTimer: ReturnType<typeof setTimeout> | null = null;
        let dirty = true;

        const setActivityName = (name: DashActivity) => {
          if (activityName === name) return;
          activityName = name;
          wrap.dataset.dashActivity = name;
          onActivityRef.current?.(name);
        };

        const clearAutoTimer = () => {
          if (autoTimer) {
            clearTimeout(autoTimer);
            autoTimer = null;
          }
        };

        const canAutoRun = () =>
          optionsRef.current.animate &&
          optionsRef.current.autonomous &&
          !reduce &&
          !hovered &&
          moodRef.current === "idle" &&
          visible &&
          activity.source !== "interaction" &&
          activity.priority <= DASH_ACTIVITY_PRIORITY.autonomous;

        const pickAutonomous = (): DashActivity => {
          const pool = DASH_AUTONOMOUS_POOL.filter((p) => p.activity !== lastAutonomous);
          const total = pool.reduce((sum, p) => sum + p.weight, 0);
          let roll = Math.random() * total;
          for (const p of pool) {
            roll -= p.weight;
            if (roll <= 0) return p.activity;
          }
          return pool[0]?.activity ?? "curious";
        };

        const scheduleAuto = (delay = rand(9000, 18000)) => {
          clearAutoTimer();
          if (!canAutoRun()) return;
          autoTimer = setTimeout(() => {
            autoTimer = null;
            if (!canAutoRun() || !visible || document.hidden) return;
            const next = pickAutonomous();
            lastAutonomous = next;
            play(next, DASH_ACTIVITY_MS[next], DASH_ACTIVITY_PRIORITY.autonomous, "auto");
          }, delay);
        };

        const play = (
          name: DashActivity,
          duration: number,
          priority: number,
          source: ActivityState["source"],
        ) => {
          const now = performance.now();
          if (name !== "idle" && activity.name !== "idle" && activity.priority > priority) return;
          clearAutoTimer();
          activity = {
            name,
            start: now,
            duration: source === "mood" ? 0 : duration,
            priority: name === "idle" ? 0 : priority,
            source,
          };
          setActivityName(name);
          dirty = true;
          if (name === "idle") {
            scheduleAuto();
          }
        };

        const resumeMoodOrIdle = () => {
          const m = moodRef.current;
          if (m && m !== "idle") {
            activity = {
              name: m,
              start: performance.now(),
              duration: 0,
              priority: DASH_ACTIVITY_PRIORITY.mood,
              source: "mood",
            };
            setActivityName(m);
            dirty = true;
          } else {
            play("idle", 0, 0, "auto");
          }
        };

        applyMoodRef.current = (next) => {
          if (next === "idle") {
            if (activity.source === "mood") resumeMoodOrIdle();
            return;
          }
          play(next, 0, DASH_ACTIVITY_PRIORITY.mood, "mood");
        };

        // ── Events ─────────────────────────────────────────────────────────
        const io = new IntersectionObserver(
          (entries) => {
            onScreen = entries[0]?.isIntersecting ?? true;
            computeVisible();
            if (visible) startLoop();
            else clearAutoTimer();
            if (visible) scheduleAuto(rand(2500, 6000));
          },
          { threshold: 0.05 },
        );
        io.observe(wrap);

        const onVis = () => {
          computeVisible();
          if (visible) {
            startLoop();
            scheduleAuto(rand(2500, 6000));
          } else {
            clearAutoTimer();
          }
        };
        document.addEventListener("visibilitychange", onVis);

        const onEnter = () => {
          if (!optionsRef.current.interactive) return;
          hovered = true;
          pointer = { x: 0, y: 0 };
          if (reduce) return;
          if (moodRef.current === "idle" && activity.priority < DASH_ACTIVITY_PRIORITY.mood) {
            play("curious", 2000, DASH_ACTIVITY_PRIORITY.hover, "hover");
          }
        };
        const onLeave = () => {
          hovered = false;
          if (activity.source === "hover") resumeMoodOrIdle();
        };
        const onMove = (e: PointerEvent) => {
          if (!optionsRef.current.interactive) return;
          const rect = wrap.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          pointer = {
            x: clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
            y: clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1),
          };
        };
        const onFocusIn = () => {
          if (!optionsRef.current.interactive || reduce) return;
          if (moodRef.current === "idle" && activity.priority < DASH_ACTIVITY_PRIORITY.mood) {
            play("curious", 1800, DASH_ACTIVITY_PRIORITY.hover, "hover");
          }
        };
        const onFocusOut = () => {
          if (activity.source === "hover") resumeMoodOrIdle();
        };
        const onClick = () => {
          if (!optionsRef.current.interactive) return;
          play("happy", DASH_ACTIVITY_MS.happy, DASH_ACTIVITY_PRIORITY.interaction, "interaction");
        };
        wrap.addEventListener("pointerenter", onEnter);
        wrap.addEventListener("pointerleave", onLeave);
        wrap.addEventListener("pointermove", onMove);
        wrap.addEventListener("focusin", onFocusIn);
        wrap.addEventListener("focusout", onFocusOut);
        wrap.addEventListener("click", onClick);

        const unsubEvents = subscribeDashActivity((detail) => {
          if (!optionsRef.current.animate) return;
          const priority = detail.priority ?? DASH_ACTIVITY_PRIORITY.workflow;
          const duration = detail.duration ?? DASH_ACTIVITY_MS[detail.activity] ?? 2000;
          play(detail.activity, duration, priority, "workflow");
        });

        const onReduceChange = () => {
          reduce = reduceQuery?.matches ?? false;
          if (reduce) {
            clearAutoTimer();
            if (activity.name !== "idle") play("idle", 0, 0, "auto");
          } else {
            scheduleAuto(rand(4000, 8000));
          }
          dirty = true;
        };
        reduceQuery?.addEventListener?.("change", onReduceChange);

        // ── Idle life timers (deterministic per frame from these refs) ──────
        let blinkStart = -1;
        let blinkDouble = false;
        let nextBlink = performance.now() + rand(1600, 4200);
        let gaze = { x: 0, y: 0, tx: 0, ty: 0, next: performance.now() + rand(2200, 5000) };
        let twitchStart = -1;
        let twitchSide: -1 | 1 = 1;
        let nextTwitch = performance.now() + rand(3500, 8000);

        const blinkAt = (now: number) => {
          if (reduce) return 1;
          const t = now - blinkStart;
          if (blinkStart < 0) return 1;
          if (t >= 0 && t < 170) return 1 - Math.sin((Math.PI * t) / 170);
          if (blinkDouble && t >= 230 && t < 400) return 1 - Math.sin((Math.PI * (t - 230)) / 170);
          return 1;
        };

        const earTwitchAt = (now: number, side: -1 | 1) => {
          if (twitchStart < 0 || twitchSide !== side) return 0;
          const t = now - twitchStart;
          if (t < 0 || t > 360) return 0;
          return Math.sin((Math.PI * t) / 180) * 0.14;
        };

        // ── Pose computation ───────────────────────────────────────────────
        const target: Pose = { ...IDLE_POSE };
        const current: Pose = { ...IDLE_POSE };
        const resetTarget = () => {
          for (const k of POSE_KEYS) target[k] = IDLE_POSE[k];
        };

        const computeTarget = (now: number) => {
          resetTarget();
          const t = now / 1000;
          const idleWeight = activity.name === "idle" ? 1 : 0.35;

          // Calm baseline: slow breathing, soft sway, independent ear drift.
          target.rootY += Math.sin(t * 1.35) * 0.032 * idleWeight;
          target.rootYaw += Math.sin(t * 0.42) * 0.07 * idleWeight;
          target.rootX += Math.sin(t * 0.7) * 0.012 * idleWeight;
          target.headZ += Math.sin(t * 0.62) * 0.03 * idleWeight;
          target.headY += Math.sin(t * 0.33) * 0.05 * idleWeight;
          target.headX += Math.sin(t * 0.5 + 1) * 0.02 * idleWeight;
          target.earLZ += Math.sin(t * 1.05) * 0.05 + earTwitchAt(now, -1);
          target.earRZ += -Math.sin(t * 0.95 + 0.7) * 0.05 + earTwitchAt(now, 1);
          target.scaleY += Math.sin(t * 1.35) * 0.006;

          // Occasional gaze shift while resting.
          if (now > gaze.next) {
            gaze.tx = rand(-0.13, 0.13);
            gaze.ty = rand(-0.05, 0.06);
            gaze.next = now + rand(2600, 6500);
          }
          if (activity.name === "idle" && !hovered) {
            gaze.x = lerp(gaze.x, gaze.tx, 0.04);
            gaze.y = lerp(gaze.y, gaze.ty, 0.04);
            target.headY += gaze.x;
            target.headX += gaze.y;
          }

          // Pointer gaze: glance toward the cursor.
          if (hovered && !reduce) {
            target.headY += pointer.x * 0.15;
            target.headX += pointer.y * 0.09;
            target.rootYaw += pointer.x * 0.05;
            target.earLZ += pointer.x * 0.04;
            target.earRZ += pointer.x * 0.04;
          }

          // Blink.
          if (now > nextBlink && blinkStart < 0) {
            blinkStart = now;
            blinkDouble = Math.random() < 0.18;
            nextBlink = now + rand(2200, 6200);
          }
          if (blinkStart >= 0 && now - blinkStart > (blinkDouble ? 420 : 190)) blinkStart = -1;
          target.eyeOpen *= blinkAt(now);

          // Ear twitch.
          if (now > nextTwitch && twitchStart < 0) {
            twitchStart = now;
            twitchSide = Math.random() < 0.5 ? -1 : 1;
            nextTwitch = now + rand(4000, 9500);
          }
          if (twitchStart >= 0 && now - twitchStart > 380) twitchStart = -1;

          // ── Activity overlay ─────────────────────────────────────────────
          const a = activity;
          const elapsed = now - a.start;
          // Reduced motion renders one static frame per reaction, so use the activity's peak pose.
          const u = a.duration > 0 && !reduce ? clamp(elapsed / a.duration, 0, 1) : 0.5;
          const persistent = a.duration === 0;

          switch (a.name) {
            case "curious": {
              const env = persistent ? 1 : bell(u, 0, 0.16, 0.78, 1);
              target.headZ += -0.24 * env + (persistent ? Math.sin(t * 0.9) * 0.02 : 0);
              target.headY += -0.09 * env;
              target.headX += -0.04 * env;
              target.earLZ += 0.2 * env;
              target.earRZ += -0.1 * env;
              target.earLX += -0.08 * env;
              target.earRX += -0.08 * env;
              target.browRaise += 0.06 * env;
              target.browTilt -= 0.05 * env;
              target.eyeOpen *= 1 + 0.06 * env;
              target.rootYaw += -0.06 * env;
              target.mouthWide += 0.08 * env;
              break;
            }
            case "happy": {
              const env = bell(u, 0, 0.12, 0.6, 1);
              const hop = Math.sin(Math.PI * clamp(u / 0.6, 0, 1));
              target.rootY += 0.12 * hop;
              target.scaleY += 0.03 * hop;
              target.scaleX -= 0.015 * hop;
              target.eyeOpen *= 1 - 0.58 * env;
              target.mouthWide += 0.38 * env;
              target.mouthOpen += 0.38 * env;
              target.blush += 0.42 * env;
              target.earLZ += 0.16 * env;
              target.earRZ += -0.16 * env;
              target.headZ += Math.sin(u * Math.PI * 4) * 0.06 * env;
              target.cupY += 0.04 * hop;
              break;
            }
            case "thinking": {
              const env = persistent ? 1 : bell(u, 0, 0.15, 0.8, 1);
              target.headZ += 0.14 * env + Math.sin(t * 0.9) * 0.022 * env;
              target.headY += -0.13 * env;
              target.headX += -0.11 * env + Math.sin(t * 1.1) * 0.016 * env;
              target.browRaise += 0.05 * env;
              target.browTilt -= 0.06 * env;
              target.eyeOpen *= 1 - 0.06 * env;
              target.mouthWide -= 0.08 * env;
              target.earLZ += 0.09 * env;
              target.earRZ += -0.04 * env;
              target.rootY += Math.sin(t * 0.8) * 0.012 * env;
              break;
            }
            case "sleepy": {
              const env = bell(u, 0, 0.2, 0.8, 1);
              const yawn = bell(u, 0.22, 0.36, 0.54, 0.68);
              target.eyeOpen *= 1 - 0.92 * env;
              target.headX += 0.2 * env;
              target.headZ += 0.12 * env;
              target.headY += 0.05 * env;
              target.rootY -= 0.05 * env;
              target.scaleY -= 0.018 * env;
              target.earLZ -= 0.28 * env;
              target.earRZ += 0.28 * env;
              target.mouthOpen += 0.95 * yawn;
              target.mouthWide -= 0.16 * yawn;
              target.browRaise -= 0.03 * env;
              break;
            }
            case "boba": {
              const lift = rise(u, 0, 0.2) * (1 - rise(u, 0.62, 0.84));
              const sip = bell(u, 0.2, 0.28, 0.56, 0.66);
              const joy = bell(u, 0.68, 0.78, 0.9, 1);
              target.cupY += 0.12 * lift;
              target.cupZ += 0.02 * lift;
              target.cupRotX += -0.1 * lift;
              target.cupRotZ += Math.sin(t * 9) * 0.045 * sip;
              target.headX += 0.14 * lift + 0.05 * sip;
              target.headZ += -0.07 * lift;
              target.eyeOpen *= 1 - 0.9 * sip;
              target.mouthOpen += 0.5 * sip;
              target.mouthWide -= 0.2 * sip;
              target.rootY += Math.sin(t * 20) * 0.012 * sip;
              target.blush += 0.55 * joy + 0.16 * sip;
              target.eyeOpen *= 1 - 0.48 * joy;
              target.mouthWide += 0.32 * joy;
              target.mouthOpen += 0.18 * joy;
              target.earLZ += 0.1 * sip;
              target.earRZ -= 0.1 * sip;
              break;
            }
            case "wave": {
              const env = bell(u, 0, 0.12, 0.82, 1);
              target.rootRoll += 0.1 * Math.sin(u * Math.PI * 3) * env;
              target.rootYaw += 0.12 * Math.sin(u * Math.PI * 2) * env;
              target.headZ += 0.14 * Math.sin(u * Math.PI * 3 + 0.4) * env;
              target.earLZ += 0.28 * Math.sin(u * Math.PI * 4) * env;
              target.earRZ -= 0.22 * Math.sin(u * Math.PI * 4 + 0.6) * env;
              target.eyeOpen *= 1 - 0.35 * env;
              target.mouthWide += 0.3 * env;
              target.blush += 0.32 * env;
              target.rootY += 0.03 * Math.abs(Math.sin(u * Math.PI * 2)) * env;
              break;
            }
            case "stretch": {
              const env = bell(u, 0, 0.18, 0.72, 1);
              const hold = rise(u, 0.2, 0.36) * (1 - rise(u, 0.62, 0.8));
              target.scaleY += 0.1 * hold;
              target.scaleX -= 0.04 * hold;
              target.rootY += 0.07 * hold;
              target.headX += -0.18 * hold;
              target.headZ += 0.05 * Math.sin(u * Math.PI * 2) * env;
              target.earLZ += 0.22 * hold;
              target.earRZ -= 0.22 * hold;
              target.earLX += 0.12 * hold;
              target.earRX += 0.12 * hold;
              target.eyeOpen *= 1 - 0.86 * hold;
              target.mouthOpen += 0.55 * bell(u, 0.3, 0.45, 0.55, 0.68);
              target.browRaise += 0.04 * hold;
              break;
            }
            case "celebrate": {
              const env = bell(u, 0, 0.08, 0.86, 1);
              const hop = Math.abs(Math.sin(u * Math.PI * 2));
              target.rootY += 0.15 * hop * env;
              target.scaleY += 0.04 * hop * env;
              target.scaleX -= 0.02 * hop * env;
              target.eyeOpen *= 1 - 0.6 * env;
              target.mouthOpen += 0.5 * env;
              target.mouthWide += 0.36 * env;
              target.blush += 0.45 * env;
              target.earLZ += 0.25 * Math.sin(u * Math.PI * 4) * env;
              target.earRZ -= 0.25 * Math.sin(u * Math.PI * 4 + 1) * env;
              target.headZ += 0.08 * Math.sin(u * Math.PI * 4) * env;
              target.cupY += 0.08 * hop * env;
              break;
            }
            case "concerned": {
              const env = bell(u, 0, 0.15, 0.78, 1);
              target.headZ += 0.1 * env;
              target.headY += 0.05 * env;
              target.browTilt -= 0.17 * env;
              target.browRaise += 0.02 * env;
              target.eyeOpen *= 1 + 0.08 * env;
              target.mouthOpen += 0.24 * env;
              target.mouthWide -= 0.26 * env;
              target.earLZ -= 0.16 * env;
              target.earRZ += 0.16 * env;
              target.rootX -= 0.03 * env;
              break;
            }
            default:
              break;
          }
        };

        const applyPose = (p: Pose) => {
          const pose = reduce
            ? {
                ...IDLE_POSE,
                eyeOpen: p.eyeOpen,
                browRaise: p.browRaise,
                browTilt: p.browTilt,
                mouthOpen: p.mouthOpen,
                mouthWide: p.mouthWide,
                blush: p.blush,
              }
            : p;

          root.position.y = rootBase.y + pose.rootY;
          root.rotation.set(pose.rootX, pose.rootYaw, pose.rootRoll);
          root.scale.set(1 + pose.scaleX, 1 + pose.scaleY, 1 + pose.scaleX);

          if (head && headBase) {
            head.rotation.set(headBase.x + pose.headX, headBase.y + pose.headY, headBase.z + pose.headZ);
          }
          if (earPivotL) earPivotL.rotation.set(pose.earLX, 0, pose.earLZ);
          if (earPivotR) earPivotR.rotation.set(pose.earRX, 0, pose.earRZ);

          const eyeY = Math.max(0.05, pose.eyeOpen);
          for (const e of eyeMeshes) {
            e.mesh.scale.y = e.sy * eyeY;
          }

          for (const b of brows) {
            b.mesh.position.y = b.baseY + pose.browRaise;
            b.mesh.rotation.z = b.baseZ + b.side * -pose.browTilt;
          }

          if (mouth && mouthBase) {
            mouth.scale.x = mouthBase.sx * (1 + pose.mouthWide);
            mouth.scale.y = mouthBase.sy * (1 + pose.mouthOpen * 2.1);
            mouth.position.y = mouthBase.y - pose.mouthOpen * 0.035;
          }
          if (tongue && tongueBase) {
            tongue.scale.y = tongueBase.sy * (1 + pose.mouthOpen * 1.2);
            tongue.position.y = tongueBase.y - pose.mouthOpen * 0.05;
          }
          for (const bl of blushes) {
            const s = 1 + pose.blush * 0.5;
            bl.mesh.scale.set(bl.sx * s, bl.sy * s, bl.sz);
          }

          if (cup) {
            cup.position.set(cupBase.x + pose.cupX, cupBase.y + pose.cupY, cupBase.z + pose.cupZ);
            cup.rotation.set(pose.cupRotX, pose.cupRotY, pose.cupRotZ);
          }

          const lift = Math.max(0, pose.rootY);
          shadow.scale.setScalar(1 - lift * 0.55);
          shadowMat.opacity = 0.16 * (1 - lift * 1.6);
        };

        // ── Loop ───────────────────────────────────────────────────────────
        let lastAt = performance.now();

        const tick = () => {
          raf = 0;
          if (disposed || !visible || document.hidden) return;
          const now = performance.now();
          const dt = Math.min((now - lastAt) / 1000, 0.05);
          lastAt = now;

          // Finish one-shot activities.
          if (activity.name !== "idle" && activity.duration > 0 && now - activity.start >= activity.duration) {
            if (hovered && activity.source === "hover") {
              // Keep the curious tilt while the pointer rests on Dash.
              activity = { ...activity, start: now - activity.duration + 400 };
            } else {
              resumeMoodOrIdle();
            }
          }

          if (optionsRef.current.animate) {
            computeTarget(now);
            if (reduce) {
              // Reduced motion: snap to the static expression instead of easing into it.
              for (const key of POSE_KEYS) current[key] = target[key];
            } else {
              const k = 1 - Math.exp(-dt * 14);
              for (const key of POSE_KEYS) current[key] = lerp(current[key], target[key], k);
            }
          } else {
            for (const key of POSE_KEYS) current[key] = IDLE_POSE[key];
          }

          if (reduce && !dirty) {
            raf = requestAnimationFrame(tick);
            return;
          }
          dirty = false;
          applyPose(current);
          renderer.render(scene, camera);
          raf = requestAnimationFrame(tick);
        };

        const startLoop = () => {
          if (raf || disposed) return;
          lastAt = performance.now();
          raf = requestAnimationFrame(tick);
        };

        // Kick off.
        computeVisible();
        wrap.dataset.dashActivity = "idle";
        if (moodRef.current && moodRef.current !== "idle") {
          resumeMoodOrIdle();
        }
        // Let the landing / launcher show a little life shortly after appearing.
        const bootTimer = setTimeout(() => scheduleAuto(rand(3500, 7000)), 0);
        startLoop();
        setReady(true);

        disposeFn = () => {
          clearTimeout(bootTimer);
          clearAutoTimer();
          applyMoodRef.current = null;
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          unsubEvents();
          ro.disconnect();
          io.disconnect();
          document.removeEventListener("visibilitychange", onVis);
          reduceQuery?.removeEventListener?.("change", onReduceChange);
          wrap.removeEventListener("pointerenter", onEnter);
          wrap.removeEventListener("pointerleave", onLeave);
          wrap.removeEventListener("pointermove", onMove);
          wrap.removeEventListener("focusin", onFocusIn);
          wrap.removeEventListener("focusout", onFocusOut);
          wrap.removeEventListener("click", onClick);
          envRT.dispose();
          pmrem.dispose();
          shadowGeo.dispose();
          shadowMat.dispose();
          renderer.dispose();
        };
      } catch {
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      disposeFn?.();
    };
    // Mount once; live options (mood, paused, animate, interactive) flow through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mood changes are applied imperatively to the running rig.
  useEffect(() => {
    applyMoodRef.current?.(mood ?? "idle");
  }, [mood]);

  return (
    <div
      ref={wrapRef}
      role="img"
      aria-label="Dash, the Klarity research bunny sipping a boba drink"
      data-dash-activity="idle"
      className={clsx(
        "relative aspect-[8/9] select-none",
        interactive && "cursor-pointer",
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        className={clsx("h-full w-full", ready && !failed ? "opacity-100" : "opacity-0")}
      />
      {failed && <Mascot className="absolute inset-0 h-full w-full" animate={animate} />}
    </div>
  );
}
