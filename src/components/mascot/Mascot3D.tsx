"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { hasGraphicsCard } from "@/lib/graphics";
import { whenIdle } from "@/lib/when-idle";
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

/** Soft radial gradient used for blush and the contact shadow (shared, created once). */
let softDotCanvas: HTMLCanvasElement | null = null;
function softDot() {
  if (!softDotCanvas) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    softDotCanvas = c;
  }
  return softDotCanvas;
}

type Vec3 = [number, number, number];

/**
 * Arm directions (right arm, model space: +x = Dash's left/screen right, +y up,
 * +z toward the viewer). The left arm mirrors x.
 */
const ARM: Record<"down" | "wave" | "cheer" | "stretch" | "chin" | "yawn", Vec3> = {
  down: [0.32, -0.86, 0.4],
  wave: [0.8, 0.56, 0.26],
  cheer: [0.74, 0.66, 0.16],
  stretch: [0.94, 0.3, 0.04],
  chin: [-0.36, 0.42, 0.62],
  yawn: [-0.5, 0.46, 0.66],
};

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
  eyeHappy: number;
  eyeRest: number;
  lookX: number;
  lookY: number;
  mouthOpen: number;
  mouthWide: number;
  blush: number;
  armLHold: number;
  armRHold: number;
  armLX: number;
  armLY: number;
  armLZ: number;
  armRX: number;
  armRY: number;
  armRZ: number;
  cupX: number;
  cupY: number;
  cupZ: number;
  cupRotX: number;
  cupRotZ: number;
  cupAside: number;
  book: number;
};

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
  eyeHappy: 0,
  eyeRest: 0,
  lookX: 0,
  lookY: 0,
  mouthOpen: 0,
  mouthWide: 0,
  blush: 0,
  armLHold: 1,
  armRHold: 1,
  armLX: -ARM.down[0],
  armLY: ARM.down[1],
  armLZ: ARM.down[2],
  armRX: ARM.down[0],
  armRY: ARM.down[1],
  armRZ: ARM.down[2],
  cupX: 0,
  cupY: 0,
  cupZ: 0,
  cupRotX: 0,
  cupRotZ: 0,
  cupAside: 0,
  book: 0,
};

const POSE_KEYS = Object.keys(IDLE_POSE) as (keyof Pose)[];
/** Expression channels that still change under reduced motion (no movement). */
const EXPRESSION_KEYS: (keyof Pose)[] = ["eyeOpen", "eyeHappy", "eyeRest", "mouthOpen", "mouthWide", "blush"];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** 0 → 1 between a and b, clamped. */
const rise = (u: number, a: number, b: number) => smooth((u - a) / (b - a));
/** Smooth bump: rises a→b, holds, falls c→d. */
const bell = (u: number, a: number, b: number, c: number, d: number) => rise(u, a, b) * (1 - rise(u, c, d));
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
  /** Fires once the model is on screen (or the SVG fallback took over). */
  onReady?: () => void;
};

/**
 * Dash — Klarity's plush research bunny with a boba.
 *
 * Loads the rigged GLB (`public/mascot/dash.glb`, built from
 * `scripts/mascot/build_dash.py`) and drives head, ears, arms, eyes (open,
 * happy `^^`, resting `‿`), gaze, mouth, blush, the boba cup and a reading
 * book from one blended pose per frame. Idle life (breathing, blinks, gaze,
 * ear twitches), a curated autonomous activity scheduler, pointer reactions
 * and real workflow moods all write into that pose. Falls back to the SVG
 * mascot if WebGL fails.
 */
export function Mascot3D({
  className,
  animate = true,
  mood,
  autonomous = true,
  interactive = true,
  onActivityChange,
  onReady,
}: Mascot3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const moodRef = useRef<DashActivity>(mood ?? "idle");
  const optionsRef = useRef({ animate, autonomous, interactive });
  const onActivityRef = useRef(onActivityChange);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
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

    // The 3D engine is the heaviest thing on the page and nobody waits for it: a drawing stands in.
    const cancelStart = whenIdle(async () => {
      try {
        if (!hasGraphicsCard()) throw new Error("no graphics card");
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
        renderer.toneMappingExposure = 1.08;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        scene.environmentIntensity = 0.5;

        const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

        // Soft studio light: warm key, lilac fill, pink rim to lift the silhouette.
        scene.add(new THREE.HemisphereLight(0xfff6ef, 0xd6c2f2, 0.85));
        const key = new THREE.DirectionalLight(0xfff0e4, 1.75);
        key.position.set(-3, 6, 5);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xe2d6ff, 0.55);
        fill.position.set(4, 2, 4);
        scene.add(fill);
        const rim = new THREE.DirectionalLight(0xffc4dc, 1.1);
        rim.position.set(2.5, 4, -5);
        scene.add(rim);

        const gltf = await loadDashSource(new GLTFLoader());
        if (disposed) return;
        const model = gltf.scene.clone(true);
        scene.add(model);

        // ── Materials: plush fur with sheen, glossy eyes, clear cup ────────
        const ownedMaterials: any[] = [];
        const upgraded = new Map<any, any>();
        const upgrade = (m: any) => {
          if (upgraded.has(m)) return upgraded.get(m);
          const name = (m.name ?? "") as string;
          let next = m;
          if (name === "Fur" || name === "Scarf") {
            next = new THREE.MeshPhysicalMaterial({
              color: m.color,
              roughness: name === "Fur" ? 0.86 : 0.95,
              sheen: name === "Fur" ? 1 : 0.7,
              sheenRoughness: 0.5,
              sheenColor: new THREE.Color(name === "Fur" ? 0xffe3ec : 0xe6dcff),
              envMapIntensity: 0.45,
            });
          } else if (name === "EyeDark" || name === "EyeIris") {
            next = new THREE.MeshPhysicalMaterial({
              color: m.color,
              roughness: 0.18,
              clearcoat: 1,
              clearcoatRoughness: 0.08,
              envMapIntensity: 1,
            });
          } else if (name === "EyeShine") {
            next = new THREE.MeshBasicMaterial({ color: 0xffffff });
          } else if (name === "CupGlass" || name === "CupRim") {
            next = m.clone();
            next.transparent = true;
            next.depthWrite = false;
            next.opacity = name === "CupGlass" ? 0.24 : 0.6;
            next.roughness = 0.05;
            next.envMapIntensity = 1.2;
          } else if (name === "MilkTea") {
            next = new THREE.MeshPhysicalMaterial({
              color: m.color,
              roughness: 0.32,
              clearcoat: 0.4,
              envMapIntensity: 0.6,
            });
          } else if (name === "EarInner" || name === "PawPad" || name === "Nose") {
            next = new THREE.MeshPhysicalMaterial({
              color: m.color,
              roughness: name === "Nose" ? 0.4 : 0.8,
              sheen: name === "Nose" ? 0 : 0.6,
              sheenColor: new THREE.Color(0xffd6e0),
              envMapIntensity: 0.4,
            });
          }
          if (next !== m) ownedMaterials.push(next);
          upgraded.set(m, next);
          return next;
        };
        model.traverse((obj: any) => {
          if (!obj.isMesh) return;
          obj.frustumCulled = false;
          obj.material = upgrade(obj.material);
          if (obj.material?.name === "CupGlass" || obj.material?.transparent) obj.renderOrder = 2;
        });

        const find = (name: string) => model.getObjectByName(name) as any;
        const root = find("Dash") ?? model;
        const head = find("HeadPivot");
        const earPivotL = find("EarPivotL");
        const earPivotR = find("EarPivotR");
        const armPivotL = find("ArmPivotL");
        const armPivotR = find("ArmPivotR");
        const armL = find("ArmL");
        const armR = find("ArmR");
        const cup = find("CupPivot");
        const book = find("BookPivot");
        const eyeL = find("EyeL");
        const eyeR = find("EyeR");
        const eyeHappy = [find("EyeHappyL"), find("EyeHappyR")].filter(Boolean);
        const eyeRest = [find("EyeRestL"), find("EyeRestR")].filter(Boolean);
        const mouthW = find("MouthW");
        const mouthOpen = find("MouthOpen");

        for (const o of [...eyeHappy, ...eyeRest]) o.visible = false;

        const v3 = (o: any) => (o ? o.position.clone() : new THREE.Vector3());
        const rootBase = v3(root);
        const cupBase = v3(cup);
        const bookBase = v3(book);
        const eyeBase = [v3(eyeL), v3(eyeR)];
        const happyBase = eyeHappy.map((o: any) => o.scale.clone());
        const restBase = eyeRest.map((o: any) => o.scale.clone());
        const mouthWBase = mouthW ? mouthW.scale.clone() : null;
        const mouthOpenBase = mouthOpen ? mouthOpen.scale.clone() : null;
        const shoulderL = v3(armPivotL);
        const shoulderR = v3(armPivotR);
        const restDirL = armL ? armL.position.clone().normalize() : new THREE.Vector3(0, -1, 0);
        const restDirR = armR ? armR.position.clone().normalize() : new THREE.Vector3(0, -1, 0);
        const CUP_ASIDE = new THREE.Vector3(1.0, 0.3, 0.56);

        // Blush: swap the solid discs for soft gradient decals.
        const dotTex = new THREE.CanvasTexture(softDot());
        dotTex.colorSpace = THREE.SRGBColorSpace;
        const blushMat = new THREE.MeshBasicMaterial({
          color: 0xff8aa8,
          map: dotTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.55,
        });
        const blushGeo = new THREE.PlaneGeometry(0.5, 0.32);
        const blushes: any[] = [];
        for (const name of ["BlushL", "BlushR"]) {
          const src = find(name);
          if (!src) continue;
          src.visible = false;
          const decal = new THREE.Mesh(blushGeo, blushMat);
          decal.position.copy(src.position);
          decal.quaternion.copy(src.quaternion);
          decal.translateZ(0.012);
          decal.renderOrder = 3;
          src.parent.add(decal);
          blushes.push(decal);
        }

        // Soft contact shadow.
        const shadowMat = new THREE.MeshBasicMaterial({
          color: 0x2b2140,
          map: dotTex,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        });
        const shadowGeo = new THREE.PlaneGeometry(2.8, 1.5);
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.set(0, 0.005, 0.15);
        scene.add(shadow);

        // Frame the full character (ears to feet) from its rest bounds.
        if (book) book.scale.setScalar(0.0001);
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        // Tight full-body frame with just enough headroom for hops and the set-down cup.
        const frameH = size.y * 1.1;
        const frameW = (size.x + 0.45) * 1.04;

        const resize = () => {
          const w = wrap.clientWidth;
          const h = wrap.clientHeight;
          if (!w || !h) return;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          const dist = Math.max(frameH / 2 / tan, frameW / 2 / (tan * camera.aspect));
          camera.position.set(0, center.y + dist * 0.05, dist);
          camera.lookAt(0, center.y + 0.1, 0);
          camera.updateProjectionMatrix();
          dirty = true;
        };
        const ro = new ResizeObserver(resize);
        ro.observe(wrap);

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
        resize();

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

        const scheduleAuto = (delay = rand(8000, 16000)) => {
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

        const play = (name: DashActivity, duration: number, priority: number, source: ActivityState["source"]) => {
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
          if (name === "idle") scheduleAuto();
        };

        const resumeMoodOrIdle = () => {
          const m = moodRef.current;
          if (m && m !== "idle") {
            // Keep an already-running mood pose continuous (e.g. reading stays reading).
            const start = activity.name === m && activity.source === "mood" ? activity.start : performance.now();
            activity = { name: m, start, duration: 0, priority: DASH_ACTIVITY_PRIORITY.mood, source: "mood" };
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
          if (activity.source === "mood" && activity.name === next) return;
          play(next, 0, DASH_ACTIVITY_PRIORITY.mood, "mood");
        };

        // ── Events ─────────────────────────────────────────────────────────
        const io = new IntersectionObserver(
          (entries) => {
            onScreen = entries[0]?.isIntersecting ?? true;
            computeVisible();
            if (visible) {
              startLoop();
              scheduleAuto(rand(2500, 6000));
            } else clearAutoTimer();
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

        let lastHoverAt = -1e9;
        const onEnter = () => {
          if (!optionsRef.current.interactive) return;
          hovered = true;
          if (reduce) return;
          const now = performance.now();
          // Short cooldown so brushing past Dash repeatedly does not replay the reaction.
          if (now - lastHoverAt < 1500) return;
          lastHoverAt = now;
          if (moodRef.current === "idle" && activity.priority < DASH_ACTIVITY_PRIORITY.mood) {
            play("curious", DASH_ACTIVITY_MS.curious, DASH_ACTIVITY_PRIORITY.hover, "hover");
          }
        };
        const onLeave = () => {
          hovered = false;
          pointer = { x: 0, y: 0 };
          if (activity.source === "hover") resumeMoodOrIdle();
          else scheduleAuto();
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
        let clickCount = 0;
        const onClick = () => {
          if (!optionsRef.current.interactive) return;
          // Vary the acknowledgement: mostly a happy hop, sometimes a little wave.
          clickCount += 1;
          const next: DashActivity = clickCount % 3 === 0 ? "wave" : "happy";
          play(next, DASH_ACTIVITY_MS[next], DASH_ACTIVITY_PRIORITY.interaction, "interaction");
        };
        wrap.addEventListener("pointerenter", onEnter);
        wrap.addEventListener("pointerleave", onLeave);
        wrap.addEventListener("pointermove", onMove);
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
            if (activity.name !== "idle" && activity.source !== "mood") play("idle", 0, 0, "auto");
          } else {
            scheduleAuto(rand(4000, 8000));
          }
          dirty = true;
        };
        reduceQuery?.addEventListener?.("change", onReduceChange);

        // ── Idle life timers ───────────────────────────────────────────────
        let blinkStart = -1;
        let blinkDouble = false;
        let nextBlink = performance.now() + rand(1600, 4200);
        const gaze = { x: 0, y: 0, tx: 0, ty: 0, next: performance.now() + rand(2200, 5000) };
        let twitchStart = -1;
        let twitchSide: -1 | 1 = 1;
        let nextTwitch = performance.now() + rand(3500, 8000);

        const blinkAt = (now: number) => {
          if (reduce || blinkStart < 0) return 1;
          const t = now - blinkStart;
          if (t >= 0 && t < 160) return 1 - Math.sin((Math.PI * t) / 160);
          if (blinkDouble && t >= 220 && t < 380) return 1 - Math.sin((Math.PI * (t - 220)) / 160);
          return 1;
        };
        const earTwitchAt = (now: number, side: -1 | 1) => {
          if (twitchStart < 0 || twitchSide !== side) return 0;
          const t = now - twitchStart;
          if (t < 0 || t > 360) return 0;
          return Math.sin((Math.PI * t) / 180) * 0.16;
        };

        // ── Pose computation ───────────────────────────────────────────────
        const target: Pose = { ...IDLE_POSE };
        const current: Pose = { ...IDLE_POSE };

        /** Blend one arm toward a free direction (releasing whatever it holds). */
        const armTo = (side: "L" | "R", dir: Vec3, w: number) => {
          if (w <= 0) return;
          const sx = side === "L" ? -1 : 1;
          if (side === "L") {
            target.armLHold *= 1 - w;
            target.armLX = lerp(target.armLX, dir[0] * sx, w);
            target.armLY = lerp(target.armLY, dir[1], w);
            target.armLZ = lerp(target.armLZ, dir[2], w);
          } else {
            target.armRHold *= 1 - w;
            target.armRX = lerp(target.armRX, dir[0], w);
            target.armRY = lerp(target.armRY, dir[1], w);
            target.armRZ = lerp(target.armRZ, dir[2], w);
          }
        };

        const computeTarget = (now: number) => {
          for (const k of POSE_KEYS) target[k] = IDLE_POSE[k];
          const t = now / 1000;
          const a = activity;
          const calm = a.name === "idle" ? 1 : 0.4;

          // Calm baseline: breathing, soft sway, independent ear drift.
          const breath = Math.sin(t * 1.5);
          target.rootY += breath * 0.012 * calm;
          target.scaleY += breath * 0.01;
          target.scaleX -= breath * 0.004;
          target.rootYaw += Math.sin(t * 0.4) * 0.06 * calm;
          target.headZ += Math.sin(t * 0.6) * 0.035 * calm;
          target.headY += Math.sin(t * 0.31) * 0.05 * calm;
          target.headX += Math.sin(t * 0.5 + 1) * 0.02 * calm;
          target.earLZ += Math.sin(t * 1.05) * 0.04 + earTwitchAt(now, -1);
          target.earRZ += -Math.sin(t * 0.93 + 0.7) * 0.04 - earTwitchAt(now, 1);
          target.cupRotZ += Math.sin(t * 0.8) * 0.02 * calm;

          // Occasional glance around while resting.
          if (now > gaze.next) {
            gaze.tx = rand(-0.8, 0.8);
            gaze.ty = rand(-0.35, 0.45);
            gaze.next = now + rand(2400, 6000);
            if (Math.random() < 0.35) gaze.tx = gaze.ty = 0;
          }
          gaze.x = lerp(gaze.x, gaze.tx, 0.08);
          gaze.y = lerp(gaze.y, gaze.ty, 0.08);
          if (a.name === "idle" && !hovered) {
            target.lookX += gaze.x;
            target.lookY += gaze.y;
            target.headY += gaze.x * 0.06;
            target.headX -= gaze.y * 0.03;
          }

          // Pointer gaze: eyes lead, head follows a little.
          if (hovered && !reduce) {
            target.lookX += pointer.x * 0.9;
            target.lookY += -pointer.y * 0.7;
            target.headY += pointer.x * 0.16;
            target.headX += pointer.y * 0.07;
            target.rootYaw += pointer.x * 0.05;
          }

          // Blink (skipped while eyes are already closed by an expression).
          if (now > nextBlink && blinkStart < 0) {
            blinkStart = now;
            blinkDouble = Math.random() < 0.2;
            nextBlink = now + rand(2200, 6000);
          }
          if (blinkStart >= 0 && now - blinkStart > (blinkDouble ? 400 : 180)) blinkStart = -1;
          target.eyeOpen *= blinkAt(now);

          // Ear twitch.
          if (now > nextTwitch && twitchStart < 0) {
            twitchStart = now;
            twitchSide = Math.random() < 0.5 ? -1 : 1;
            nextTwitch = now + rand(4000, 9500);
          }
          if (twitchStart >= 0 && now - twitchStart > 380) twitchStart = -1;

          // ── Activity overlay ─────────────────────────────────────────────
          const elapsed = now - a.start;
          const persistent = a.duration === 0;
          // Reduced motion renders one static frame per reaction at the activity's peak.
          const u = reduce ? 0.5 : persistent ? 0.5 : clamp(elapsed / a.duration, 0, 1);
          // Persistent moods still play their entry beat once.
          const entry = reduce ? 1 : persistent ? clamp(elapsed / 1400, 0, 1) : 1;

          switch (a.name) {
            case "curious": {
              const env = persistent ? smooth(entry) : bell(u, 0, 0.14, 0.8, 1);
              target.headZ += -0.22 * env + (persistent ? Math.sin(t * 0.9) * 0.025 : 0);
              target.headY += -0.08 * env;
              target.earLZ += 0.32 * env; // one ear flops out
              target.earRX += -0.12 * env;
              target.eyeOpen *= 1 + 0.08 * env;
              target.lookX += -0.35 * env;
              target.lookY += 0.25 * env;
              target.mouthWide += 0.12 * env;
              target.rootYaw += -0.08 * env;
              // Lean in with wide eyes; the paws keep hold of the cup (paw-to-chin is "thinking").
              target.rootX += 0.07 * env;
              target.headX += -0.04 * env;
              target.eyeOpen *= 1 + 0.06 * env;
              target.cupY += -0.03 * env;
              break;
            }
            case "happy": {
              const env = bell(u, 0, 0.1, 0.66, 1);
              const hop = Math.sin(Math.PI * clamp(u / 0.55, 0, 1));
              target.rootY += 0.13 * hop;
              target.scaleY += 0.035 * hop - 0.03 * bell(u, 0.5, 0.58, 0.62, 0.72);
              target.scaleX -= 0.015 * hop;
              target.eyeHappy = env;
              target.mouthOpen += 0.85 * env;
              target.blush += 0.6 * env;
              target.earLZ += 0.2 * env * Math.sin(u * Math.PI * 3);
              target.earRZ -= 0.2 * env * Math.sin(u * Math.PI * 3 + 0.8);
              target.headZ += Math.sin(u * Math.PI * 2) * 0.07 * env;
              armTo("R", [ARM.wave[0], ARM.wave[1] * 0.7, ARM.wave[2]], 0.65 * env);
              break;
            }
            case "thinking": {
              const env = persistent ? smooth(entry) : bell(u, 0, 0.15, 0.82, 1);
              target.headZ += 0.13 * env + Math.sin(t * 0.9) * 0.02 * env;
              target.headY += 0.1 * env;
              target.headX += -0.06 * env;
              target.lookX += 0.55 * env;
              target.lookY += 0.6 * env + Math.sin(t * 1.3) * 0.05 * env;
              target.mouthWide -= 0.25 * env;
              target.earRZ -= 0.1 * env;
              armTo("R", ARM.chin, env);
              break;
            }
            case "reading": {
              // Set the boba aside → open a book → read with scanning eyes → put it back.
              const p = persistent ? 0.25 + 0.25 * entry : u;
              const out = persistent ? 0 : rise(u, 0.8, 0.9);
              const back = persistent ? 0 : rise(u, 0.86, 0.98);
              const aside = rise(p, 0, 0.16) * (1 - back);
              const bookOn = rise(p, 0.12, 0.24) * (1 - out);
              target.cupAside = aside;
              target.book = bookOn;
              // Left paw lets go while the right carries the cup down, then both take the book.
              armTo("L", ARM.down, bell(p, 0, 0.03, 0.12, 0.2) + (persistent ? 0 : bell(u, 0.82, 0.86, 0.9, 0.96)));
              const read = bookOn * (1 - out);
              target.headX += 0.24 * read;
              target.headZ += Math.sin(t * 0.7) * 0.03 * read;
              const scan = ((t * 0.55) % 1);
              target.lookX += (-0.55 + 1.1 * smooth(scan / 0.85)) * read;
              target.lookY += -0.95 * read;
              target.eyeOpen *= 1 - 0.18 * read;
              target.earLZ += 0.12 * read;
              target.earRZ -= 0.12 * read;
              target.mouthWide -= 0.15 * read;
              target.blush += 0.12 * read;
              break;
            }
            case "sleepy": {
              const env = bell(u, 0, 0.18, 0.8, 1);
              const yawn = bell(u, 0.22, 0.34, 0.52, 0.66);
              target.eyeRest = env > 0.35 ? 1 : 0;
              target.eyeOpen *= 1 - 0.8 * env;
              target.headX += 0.16 * env - 0.12 * yawn;
              target.headZ += 0.12 * env;
              target.rootY -= 0.04 * env;
              target.scaleY -= 0.02 * env;
              target.earLZ += 0.36 * env;
              target.earRZ -= 0.36 * env;
              target.earLX += 0.1 * env;
              target.earRX += 0.1 * env;
              target.mouthOpen += 1.15 * yawn;
              target.mouthWide -= 0.2 * yawn;
              armTo("R", ARM.yawn, yawn * 0.95);
              break;
            }
            case "boba": {
              // Lift → straw to mouth → slurp → lower → satisfied "ahh".
              const lift = rise(u, 0.04, 0.22) * (1 - rise(u, 0.62, 0.8));
              const sip = bell(u, 0.2, 0.26, 0.56, 0.62);
              const slurp = sip * (0.5 + 0.5 * Math.sin(t * 16));
              const joy = bell(u, 0.6, 0.68, 0.9, 1);
              target.cupY += 0.08 * lift + 0.012 * slurp;
              target.cupZ += 0.06 * lift;
              target.cupRotX += -0.06 * lift;
              target.headX += 0.13 * lift;
              target.headZ += -0.05 * lift;
              // Eyes stay contentedly closed from the first sip until the happy "ahh" takes over.
              target.eyeRest = u > 0.22 && u < 0.66 ? 1 : 0;
              target.blush += 0.35 * sip + 0.6 * joy;
              target.scaleX += 0.008 * slurp;
              target.earLZ += 0.08 * sip;
              target.earRZ -= 0.08 * sip;
              target.eyeHappy = joy;
              target.mouthOpen += 0.55 * joy;
              target.rootY += 0.03 * joy * Math.sin(Math.PI * clamp((u - 0.66) / 0.2, 0, 1));
              break;
            }
            case "wave": {
              const env = bell(u, 0, 0.14, 0.8, 1);
              const w = Math.sin(t * 13);
              armTo("R", [ARM.wave[0] + 0.32 * w, ARM.wave[1], ARM.wave[2]], env);
              target.headZ += 0.12 * env;
              target.rootRoll += -0.04 * env;
              target.earRZ -= 0.14 * env;
              target.mouthOpen += 0.6 * env;
              target.blush += 0.4 * env;
              target.eyeOpen *= 1 + 0.05 * env;
              target.lookX += 0.2 * env;
              target.rootY += 0.015 * Math.abs(w) * env;
              break;
            }
            case "stretch": {
              // Put the cup down, reach up tall, settle, pick the cup back up.
              const aside = rise(u, 0, 0.16) * (1 - rise(u, 0.82, 0.96));
              const up = bell(u, 0.18, 0.34, 0.66, 0.8);
              target.cupAside = aside;
              armTo("L", ARM.down, bell(u, 0, 0.04, 0.86, 0.94));
              armTo("L", ARM.stretch, up);
              armTo("R", ARM.stretch, up);
              target.scaleY += 0.07 * up;
              target.scaleX -= 0.03 * up;
              target.rootY += 0.05 * up;
              target.headX += -0.16 * up;
              target.earLZ += -0.1 * up;
              target.earRZ += 0.1 * up;
              target.eyeRest = up > 0.4 ? 1 : 0;
              target.mouthOpen += 0.9 * bell(u, 0.3, 0.42, 0.56, 0.68);
              target.blush += 0.2 * up;
              break;
            }
            case "celebrate": {
              const env = bell(u, 0, 0.08, 0.84, 1);
              const hop = Math.abs(Math.sin(u * Math.PI * 2));
              target.rootY += 0.16 * hop * env;
              target.scaleY += 0.04 * hop * env;
              target.scaleX -= 0.02 * hop * env;
              target.eyeHappy = env;
              target.mouthOpen += 0.95 * env;
              target.blush += 0.7 * env;
              target.earLZ += 0.26 * Math.sin(u * Math.PI * 4) * env;
              target.earRZ -= 0.26 * Math.sin(u * Math.PI * 4 + 1) * env;
              target.headZ += 0.08 * Math.sin(u * Math.PI * 4) * env;
              armTo("R", [ARM.cheer[0], ARM.cheer[1] - 0.25 * (1 - hop), ARM.cheer[2]], env);
              target.cupY += 0.03 * hop * env;
              break;
            }
            case "concerned": {
              // Ears fold back and droop, paws hug the cup to the chest, small "o" mouth.
              const env = bell(u, 0, 0.14, 0.8, 1);
              const shiver = Math.sin(t * 22) * 0.012 * bell(u, 0.1, 0.2, 0.35, 0.45);
              target.headZ += 0.13 * env + shiver;
              target.headX += 0.09 * env;
              target.lookY += -0.45 * env;
              target.lookX += -0.25 * env;
              target.mouthOpen += 0.38 * env;
              target.mouthWide -= 0.5 * env;
              target.earLX += -0.35 * env;
              target.earRX += -0.35 * env;
              target.earLZ += 0.5 * env;
              target.earRZ -= 0.5 * env;
              target.cupZ += -0.1 * env;
              target.cupY += 0.13 * env;
              target.scaleY -= 0.03 * env;
              target.rootY -= 0.03 * env;
              target.blush -= 0.5 * env;
              break;
            }
            default:
              break;
          }
        };

        // Scratch objects (no allocation per frame).
        const tmpA = new THREE.Vector3();
        const tmpB = new THREE.Vector3();
        const tmpC = new THREE.Vector3();
        const tmpQ = new THREE.Quaternion();
        const cupPos = new THREE.Vector3();
        const bookPos = new THREE.Vector3();

        const aimArm = (
          pivot: any,
          shoulder: any,
          restDir: any,
          side: -1 | 1,
          hold: number,
          fx: number,
          fy: number,
          fz: number,
          book: number,
        ) => {
          if (!pivot) return;
          // Held target: paws on the cup sides (or the book edges while reading).
          tmpA.set(cupPos.x + side * 0.27, cupPos.y - 0.04, cupPos.z);
          tmpB.set(bookPos.x + side * 0.4, bookPos.y - 0.2, bookPos.z - 0.05);
          tmpA.lerp(tmpB, book);
          tmpA.sub(shoulder).normalize();
          tmpC.set(fx, fy, fz).normalize();
          tmpC.lerp(tmpA, clamp(hold, 0, 1)).normalize();
          tmpQ.setFromUnitVectors(restDir, tmpC);
          pivot.quaternion.copy(tmpQ);
        };

        const applyPose = (src: Pose) => {
          let p = src;
          if (reduce) {
            const still = { ...IDLE_POSE };
            for (const k of EXPRESSION_KEYS) still[k] = src[k];
            p = still;
          }

          root.position.set(rootBase.x, rootBase.y + p.rootY, rootBase.z);
          root.rotation.set(p.rootX, p.rootYaw, p.rootRoll);
          root.scale.set(1 + p.scaleX, 1 + p.scaleY, 1 + p.scaleX);

          if (head) head.rotation.set(p.headX, p.headY, p.headZ);
          if (earPivotL) earPivotL.rotation.set(p.earLX, 0, p.earLZ);
          if (earPivotR) earPivotR.rotation.set(p.earRX, 0, p.earRZ);

          // Eyes: open eyes squash shut as a closed-eye shape takes over.
          const closed = Math.max(p.eyeHappy, p.eyeRest);
          const squash = 1 - 0.92 * smooth(closed * 1.8);
          const openY = Math.max(0.06, Math.min(1.15, p.eyeOpen) * squash);
          const showHappy = p.eyeHappy > 0.5 && p.eyeHappy >= p.eyeRest;
          const showRest = !showHappy && p.eyeRest > 0.5;
          [eyeL, eyeR].forEach((eye: any, i: number) => {
            if (!eye) return;
            eye.visible = !(showHappy || showRest);
            eye.scale.set(1, openY, 1);
            eye.position.set(eyeBase[i].x + p.lookX * 0.06, eyeBase[i].y + p.lookY * 0.05, eyeBase[i].z);
          });
          eyeHappy.forEach((o: any, i: number) => {
            o.visible = showHappy;
            const k = 0.4 + 0.6 * smooth((p.eyeHappy - 0.5) * 2);
            o.scale.set(happyBase[i].x, happyBase[i].y * k, happyBase[i].z);
          });
          eyeRest.forEach((o: any, i: number) => {
            o.visible = showRest;
            o.scale.copy(restBase[i]);
          });

          if (mouthW && mouthWBase) {
            mouthW.scale.set(mouthWBase.x * (1 + p.mouthWide), mouthWBase.y, mouthWBase.z);
          }
          if (mouthOpen && mouthOpenBase) {
            const m = clamp(p.mouthOpen, 0, 1.2);
            mouthOpen.visible = m > 0.04;
            mouthOpen.scale.set(
              mouthOpenBase.x * (0.55 + 0.45 * m) * (1 + p.mouthWide * 0.5),
              mouthOpenBase.y * m,
              mouthOpenBase.z,
            );
          }

          blushMat.opacity = clamp(0.5 + 0.45 * p.blush, 0, 1);
          for (const b of blushes) b.scale.setScalar(1 + p.blush * 0.18);

          // Cup: held position, or set down beside Dash along a small arc.
          const aside = clamp(p.cupAside, 0, 1);
          cupPos.set(cupBase.x + p.cupX, cupBase.y + p.cupY, cupBase.z + p.cupZ);
          cupPos.lerp(CUP_ASIDE, aside);
          cupPos.y += Math.sin(Math.PI * aside) * 0.22;
          if (cup) {
            cup.position.copy(cupPos);
            cup.rotation.set(p.cupRotX * (1 - aside), 0, p.cupRotZ * (1 - aside) - 0.25 * Math.sin(Math.PI * aside));
          }

          const bk = clamp(p.book, 0, 1);
          bookPos.set(bookBase.x, bookBase.y + 0.07 * bk, bookBase.z + 0.14 * bk);
          if (book) {
            const s = Math.max(0.0001, 1.3 * smooth(bk) * (1 + 0.08 * Math.sin(Math.PI * bk)));
            book.scale.setScalar(s);
            book.position.copy(bookPos);
            // Pages face Dash (the reader), tilted up toward its eyes; the viewer sees the cover.
            book.rotation.set(0.45 * bk, 0, 0);
          }

          aimArm(armPivotL, shoulderL, restDirL, -1, p.armLHold, p.armLX, p.armLY, p.armLZ, bk);
          aimArm(armPivotR, shoulderR, restDirR, 1, p.armRHold, p.armRX, p.armRY, p.armRZ, bk);

          const lift = Math.max(0, p.rootY);
          shadow.scale.setScalar(1 - lift * 0.9);
          shadowMat.opacity = 0.22 * (1 - lift * 2);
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
              activity = { ...activity, start: now - activity.duration * 0.5 };
            } else {
              resumeMoodOrIdle();
            }
          }

          if (optionsRef.current.animate) {
            computeTarget(now);
            if (reduce) {
              for (const key of POSE_KEYS) current[key] = target[key];
            } else {
              const k = 1 - Math.exp(-dt * 12);
              for (const key of POSE_KEYS) current[key] = lerp(current[key], target[key], k);
            }
          } else {
            for (const key of POSE_KEYS) current[key] = IDLE_POSE[key];
          }

          if (reduce || !optionsRef.current.animate) {
            // Render only when something changed (expression swap, resize).
            const sig = POSE_KEYS.reduce((s, k) => s + current[k], 0);
            if (!dirty && sig === lastSig) {
              raf = requestAnimationFrame(tick);
              return;
            }
            lastSig = sig;
          }
          dirty = false;
          applyPose(current);
          renderer.render(scene, camera);
          raf = requestAnimationFrame(tick);
        };
        let lastSig = Number.NaN;

        const startLoop = () => {
          if (raf || disposed) return;
          lastAt = performance.now();
          raf = requestAnimationFrame(tick);
        };

        // Kick off.
        computeVisible();
        wrap.dataset.dashActivity = "idle";
        if (moodRef.current && moodRef.current !== "idle") resumeMoodOrIdle();
        const bootTimer = setTimeout(() => scheduleAuto(rand(3500, 7000)), 0);
        startLoop();
        setReady(true);
        onReadyRef.current?.();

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
          wrap.removeEventListener("click", onClick);
          for (const m of ownedMaterials) m.dispose();
          blushMat.dispose();
          blushGeo.dispose();
          dotTex.dispose();
          envRT.dispose();
          pmrem.dispose();
          shadowGeo.dispose();
          shadowMat.dispose();
          renderer.dispose();
        };
      } catch {
        if (!disposed) {
          setFailed(true);
          onReadyRef.current?.();
        }
      }
    });

    return () => {
      cancelStart();
      disposed = true;
      disposeFn?.();
    };
    // Mount once; live options (mood, animate, interactive) flow through refs.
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
      aria-label="Dash, the Klarity research bunny, holding a boba tea"
      data-dash-activity="idle"
      className={clsx("relative aspect-[8/9] select-none", interactive && "cursor-pointer", className)}
    >
      <canvas ref={canvasRef} className={clsx("h-full w-full", ready && !failed ? "opacity-100" : "opacity-0")} />
      {(failed || !ready) && <Mascot className="absolute inset-0 h-full w-full" animate={animate} />}
    </div>
  );
}
