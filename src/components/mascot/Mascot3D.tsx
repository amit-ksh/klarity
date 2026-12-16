"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Mascot } from "./Mascot";

/**
 * Klarity's 3D research bunny, built procedurally with three.js (no model file):
 * soft clay materials, a boba cup with pearls and ice, and gentle idle animation
 * (bob, ear sway, sip, blink). Loads lazily and falls back to the SVG mark if
 * WebGL is unavailable.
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
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let disposeFn: (() => void) | null = null;

    (async () => {
      try {
        const THREE = await import("three");
        if (disposed) return;
        const canvas = canvasRef.current;
        const wrap = wrapRef.current;
        if (!canvas || !wrap) return;

        const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
        camera.position.set(0, 1.55, 8.3);
        camera.lookAt(0, 1.48, 0);

        scene.add(new THREE.HemisphereLight(0xffffff, 0xc3b2ff, 2.0));
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(3, 5, 5);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xd5c8ff, 1.0);
        fill.position.set(-4, 2, 4);
        scene.add(fill);
        const rim = new THREE.PointLight(0x9b7dff, 22, 14);
        rim.position.set(-2.5, 3.5, -3);
        scene.add(rim);

        const white = new THREE.MeshPhysicalMaterial({
          color: 0xfbfaff,
          roughness: 0.58,
          clearcoat: 0.35,
          clearcoatRoughness: 0.45,
          sheen: 0.35,
          sheenColor: new THREE.Color(0xd8ccff),
        });
        const earMat = new THREE.MeshPhysicalMaterial({
          color: 0xa48df5,
          roughness: 0.5,
          sheen: 0.4,
          sheenColor: new THREE.Color(0xd9ccff),
        });
        const dark = new THREE.MeshStandardMaterial({ color: 0x2d2545, roughness: 0.45 });
        const cheekMat = new THREE.MeshStandardMaterial({
          color: 0xc0acff,
          roughness: 0.9,
          transparent: true,
          opacity: 0.62,
        });
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: 0xf1eaff,
          roughness: 0.06,
          metalness: 0,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
          clearcoat: 1,
        });
        const rimMat = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.1,
          transparent: true,
          opacity: 0.45,
        });
        const liquidMat = new THREE.MeshPhysicalMaterial({
          color: 0x8450c9,
          roughness: 0.32,
          transparent: true,
          opacity: 0.78,
          emissive: new THREE.Color(0x3a1b66),
          emissiveIntensity: 0.25,
        });
        const pearlMat = new THREE.MeshStandardMaterial({ color: 0x3a2160, roughness: 0.28 });
        const iceMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.12,
          transparent: true,
          opacity: 0.5,
        });
        const strawMat = new THREE.MeshStandardMaterial({ color: 0xc3aff7, roughness: 0.35 });

        const bunny = new THREE.Group();
        scene.add(bunny);

        type V3 = [number, number, number];
        const add = (
          parent: any,
          geo: any,
          mat: any,
          pos: V3,
          scale: V3 = [1, 1, 1],
          rot: V3 = [0, 0, 0],
        ) => {
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(...pos);
          mesh.scale.set(...scale);
          mesh.rotation.set(...rot);
          parent.add(mesh);
          return mesh;
        };

        const sphere = new THREE.SphereGeometry(1, 40, 28);

        // body, feet, tail
        add(bunny, sphere, white, [0, 0.86, 0], [0.98, 1.02, 0.86]);
        add(bunny, sphere, white, [-0.46, 0.16, 0.26], [0.42, 0.26, 0.5]);
        add(bunny, sphere, white, [0.46, 0.16, 0.26], [0.42, 0.26, 0.5]);
        add(bunny, sphere, white, [0.86, 0.62, -0.42], [0.25, 0.25, 0.25]);

        // head + ears + face
        const head = new THREE.Group();
        bunny.add(head);
        add(head, sphere, white, [0, 2.02, 0], [1.08, 0.98, 0.94]);

        const earGeo = new THREE.CapsuleGeometry(0.21, 0.86, 10, 24);
        const innerEarGeo = new THREE.CapsuleGeometry(0.11, 0.58, 8, 20);
        const earL = new THREE.Group();
        earL.position.set(-0.4, 2.66, -0.04);
        earL.rotation.z = 0.2;
        add(earL, earGeo, white, [0, 0.42, 0]);
        add(earL, innerEarGeo, earMat, [0, 0.44, 0.15]);
        head.add(earL);

        const earR = new THREE.Group();
        earR.position.set(0.4, 2.66, -0.04);
        earR.rotation.z = -0.2;
        add(earR, earGeo, white, [0, 0.42, 0]);
        add(earR, innerEarGeo, earMat, [0, 0.44, 0.15]);
        head.add(earR);

        const eyeGeo = new THREE.TorusGeometry(0.13, 0.036, 12, 24, Math.PI * 0.92);
        const eyeL = add(head, eyeGeo, dark, [-0.38, 2.08, 0.9]);
        const eyeR = add(head, eyeGeo, dark, [0.38, 2.08, 0.9]);
        eyeL.rotation.z = 0.08;
        eyeR.rotation.z = -0.08;
        add(head, new THREE.TorusGeometry(0.085, 0.028, 10, 20, Math.PI), dark, [0, 1.86, 0.94], [1, 1, 1], [0, 0, Math.PI]);
        add(head, sphere, cheekMat, [-0.66, 1.9, 0.74], [0.2, 0.13, 0.06]);
        add(head, sphere, cheekMat, [0.66, 1.9, 0.74], [0.2, 0.13, 0.06]);

        // arms hugging the cup
        const armGeo = new THREE.CapsuleGeometry(0.17, 0.4, 8, 20);
        const armL = add(bunny, armGeo, white, [-0.62, 1.06, 0.62], [1, 1, 1], [0.25, 0, 0.55]);
        const armR = add(bunny, armGeo, white, [0.62, 1.06, 0.62], [1, 1, 1], [0.25, 0, -0.55]);

        // boba cup
        const cup = new THREE.Group();
        cup.position.set(0, 0.82, 0.86);
        bunny.add(cup);
        add(cup, new THREE.CylinderGeometry(0.44, 0.35, 0.98, 40, 1, true), glassMat, [0, 0, 0]);
        add(cup, new THREE.CylinderGeometry(0.37, 0.3, 0.6, 32), liquidMat, [0, -0.17, 0]);
        add(
          cup,
          new THREE.SphereGeometry(0.44, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2),
          glassMat,
          [0, 0.49, 0],
        );
        add(cup, new THREE.TorusGeometry(0.44, 0.022, 10, 40), rimMat, [0, 0.49, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
        add(cup, new THREE.TorusGeometry(0.35, 0.018, 10, 36), rimMat, [0, -0.49, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
        add(cup, new THREE.CylinderGeometry(0.034, 0.034, 1.14, 16), strawMat, [0.03, 0.5, 0.03], [1, 1, 1], [0.05, 0, -0.06]);

        const pearls: any[] = [];
        const pearlGeo = new THREE.SphereGeometry(0.075, 16, 12);
        const pearlPos: V3[] = [
          [-0.16, -0.39, 0.12],
          [0.02, -0.42, 0.16],
          [0.18, -0.39, 0.1],
          [-0.08, -0.33, -0.06],
          [0.12, -0.32, -0.04],
          [0.02, -0.27, 0.06],
        ];
        for (const p of pearlPos) pearls.push(add(cup, pearlGeo, pearlMat, p));

        const iceGeo = new THREE.BoxGeometry(0.17, 0.17, 0.17);
        add(cup, iceGeo, iceMat, [-0.12, 0.04, 0.06], [1, 1, 1], [0.2, 0.3, 0.25]);
        add(cup, iceGeo, iceMat, [0.13, 0.09, 0.04], [1, 1, 1], [-0.25, 0.2, -0.15]);
        add(cup, iceGeo, iceMat, [0.01, 0.16, -0.04], [0.85, 0.85, 0.85], [0.1, 0.4, 0.3]);

        // soft ground shadow
        const shadowMat = new THREE.MeshBasicMaterial({
          color: 0x2b2140,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        });
        const shadow = add(scene, new THREE.CircleGeometry(1.15, 40), shadowMat, [0, 0.01, 0], [1, 1, 0.55], [-Math.PI / 2, 0, 0]);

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

        const reduce =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        const clock = new THREE.Clock();
        const loop = () => {
          raf = requestAnimationFrame(loop);
          if (!visible || document.hidden) return;
          const t = clock.getElapsedTime();
          if (animate && !reduce) {
            bunny.position.y = Math.sin(t * 1.5) * 0.045;
            bunny.rotation.y = Math.sin(t * 0.5) * 0.09;
            head.rotation.z = Math.sin(t * 0.85) * 0.022;
            earL.rotation.z = 0.2 + Math.sin(t * 1.3) * 0.055;
            earR.rotation.z = -0.2 - Math.sin(t * 1.1 + 1) * 0.055;
            const sip = Math.pow(Math.max(0, Math.sin(t * 0.65)), 8);
            cup.position.y = 0.82 + Math.sin(t * 1.1) * 0.012 + sip * 0.07;
            armL.position.y = 1.06 + Math.sin(t * 1.1) * 0.01 + sip * 0.05;
            armR.position.y = 1.06 + Math.sin(t * 1.1) * 0.01 + sip * 0.05;
            pearls.forEach((p, i) => {
              p.position.y = pearlPos[i][1] + Math.sin(t * 1.8 + i) * 0.012;
            });
            const blinkCycle = t % 4.4;
            const blink = blinkCycle > 4.18 ? 0.18 : 1;
            eyeL.scale.y = blink;
            eyeR.scale.y = blink;
            shadow.scale.x = 1 - Math.sin(t * 1.5) * 0.02;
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
          scene.traverse((obj: any) => {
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
      aria-label="Boba, the Klarity research bunny sipping a boba drink"
      className={clsx("relative aspect-[8/9] select-none", className)}
    >
      <canvas
        ref={canvasRef}
        className={clsx("h-full w-full transition-opacity duration-300", ready && !failed ? "opacity-100" : "opacity-0")}
      />
      {(failed || !ready) && (
        <Mascot className="absolute inset-0 h-full w-full" animate={animate && !failed} />
      )}

    </div>
  );
}
