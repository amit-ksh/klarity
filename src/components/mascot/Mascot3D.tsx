"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Mascot } from "./Mascot";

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

/**
 * Dash — Klarity's plush research bunny with a boba cup.
 * Loads the GLB sculpted in Blender (`public/mascot/dash.glb`) with three.js,
 * studio lighting from a procedural room environment, and gentle idle +
 * hover-reactive animation. Falls back to the SVG mascot if WebGL fails.
 */
export function Mascot3D({
  className,
  animate = true,
}: {
  className?: string;
  animate?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoveredRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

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
        const earR = find("EarR");
        const cup = find("CupPivot");
        const root = find("Dash") ?? model;

        const headBase = head ? { x: head.rotation.x, y: head.rotation.y, z: head.rotation.z } : null;
        const earLBase = earL ? earL.rotation.clone() : null;
        const earRBase = earR ? earR.rotation.clone() : null;
        const cupBaseY = cup ? cup.position.y : 0;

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

        let visible = true;
        const io = new IntersectionObserver(
          (entries) => {
            visible = entries[0]?.isIntersecting ?? true;
          },
          { threshold: 0.05 },
        );
        io.observe(wrap);
        const onVis = () => {
          if (document.hidden) visible = false;
        };
        document.addEventListener("visibilitychange", onVis);

        let leaveTimer = 0;
        const onEnter = () => {
          window.clearTimeout(leaveTimer);
          hoveredRef.current = true;
        };
        const onLeave = () => {
          // Small hysteresis avoids hover flicker when the pointer sits on the edge.
          window.clearTimeout(leaveTimer);
          leaveTimer = window.setTimeout(() => {
            hoveredRef.current = false;
          }, 180);
        };
        wrap.addEventListener("pointerenter", onEnter);
        wrap.addEventListener("pointerleave", onLeave);

        const reduce =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        const startedAt = performance.now();
        let lastAt = startedAt;
        let hoverMix = 0;

        const loop = () => {
          raf = requestAnimationFrame(loop);
          if (!visible || document.hidden) return;
          const now = performance.now();
          const dt = Math.min((now - lastAt) / 1000, 0.05);
          lastAt = now;
          const t = (now - startedAt) / 1000;
          if (animate && !reduce) {
            hoverMix += ((hoveredRef.current ? 1 : 0) - hoverMix) * Math.min(1, dt * 5);
            const idleBob = Math.sin(t * 1.5) * 0.045;
            // One slow, smooth hop on hover (no mixed frequencies that read as vibration).
            const hop = Math.abs(Math.sin(t * 2.4)) * 0.11;
            const y = idleBob * (1 - hoverMix) + hop * hoverMix;
            root.position.y = y;
            root.rotation.y = Math.sin(t * 0.5) * 0.09 + hoverMix * Math.sin(t * 1.6) * 0.06;
            if (head && headBase) {
              head.rotation.z = headBase.z + Math.sin(t * 0.85) * 0.025 + hoverMix * Math.sin(t * 1.8) * 0.03;
            }
            if (earL && earLBase) {
              earL.rotation.z = earLBase.z + Math.sin(t * 1.3) * 0.07 + hoverMix * Math.sin(t * 2.0) * 0.08;
            }
            if (earR && earRBase) {
              earR.rotation.z = earRBase.z - Math.sin(t * 1.1 + 1) * 0.07 - hoverMix * Math.sin(t * 1.9) * 0.08;
            }
            if (cup) {
              const sip = Math.pow(Math.max(0, Math.sin(t * 0.65)), 8);
              cup.position.y = cupBaseY + Math.sin(t * 1.1) * 0.012 + sip * 0.07;
            }
            shadow.scale.setScalar(1 - y * 0.25);
          }
          renderer.render(scene, camera);
        };
        loop();
        setReady(true);

        disposeFn = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          document.removeEventListener("visibilitychange", onVis);
          window.clearTimeout(leaveTimer);
          wrap.removeEventListener("pointerenter", onEnter);
          wrap.removeEventListener("pointerleave", onLeave);
          envRT.dispose();
          pmrem.dispose();
          shadowGeo.dispose();
          shadowMat.dispose();
          model.traverse((obj: any) => {
            if (obj.isMesh) {
              obj.geometry?.dispose?.();
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) m?.dispose?.();
            }
          });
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
  }, [animate]);

  return (
    <div
      ref={wrapRef}
      role="img"
      aria-label="Dash, the Klarity research bunny sipping a boba drink"
      className={clsx("relative aspect-[8/9] select-none", className)}
    >
      <canvas
        ref={canvasRef}
        className={clsx("h-full w-full", ready && !failed ? "opacity-100" : "opacity-0")}
      />
      {failed && <Mascot className="absolute inset-0 h-full w-full" animate={animate} />}
    </div>
  );
}
