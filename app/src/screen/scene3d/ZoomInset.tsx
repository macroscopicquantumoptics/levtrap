"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { Vec3 } from "../../engine/types.ts";
import { insetMagnification, type MotionPlan } from "../scene/motion.ts";
import styles from "./Scene3D.module.css";

/** px: the inset's side */
export const INSET_PX = 200;
/** trail samples kept */
const TRAIL = 180;

/** Where each displacement [m, lab] is sent, frame by frame, from the 3D scene's moving particle. */
export type MotionSink = MutableRefObject<((d: Vec3) => void) | null>;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Play in the To scale drawing (#226): the particle is far too small to see
 * move, so a small square zooms on it, with the trap's axes and the trail. A
 * 2D drawing fed by the 3D scene's own motion (no second canvas, no solve);
 * the main drawing stays as it is.
 */
export function ZoomInset({ plan, pxPerMetre, radius, right, up, sink, style }: { plan: MotionPlan; pxPerMetre: number; radius: number; right: Vec3; up: Vec3; sink: MotionSink; style: React.CSSProperties }) {
  const gain = insetMagnification(plan, pxPerMetre);
  const scale = pxPerMetre * gain; // px per metre in the inset
  const c = INSET_PX / 2;
  const particle = useRef<SVGCircleElement>(null);
  const outline = useRef<SVGCircleElement>(null);
  const trail = useRef<SVGPolylineElement>(null);
  const toScreen = (d: Vec3): [number, number] => [c + dot(d, right) * scale, c - dot(d, up) * scale];

  useEffect(() => {
    const points: string[] = [];
    sink.current = (d) => {
      const [x, y] = toScreen(d);
      particle.current?.setAttribute("cx", x.toFixed(1));
      particle.current?.setAttribute("cy", y.toFixed(1));
      outline.current?.setAttribute("cx", x.toFixed(1));
      outline.current?.setAttribute("cy", y.toFixed(1));
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      if (points.length > TRAIL) points.shift();
      trail.current?.setAttribute("points", points.join(" "));
    };
    return () => {
      sink.current = null;
    };
  });

  // the particle at its size in the inset is often larger than its motion: its outline is a faint ring,
  // and its centre a dot, so the motion stays in sight
  const r = radius * scale;
  return (
    <div className={styles.zoomInset} style={style} data-testid="zoom-inset" data-magnification={gain} aria-label={`The particle's motion, magnified ${gain} times`} role="img">
      <svg width={INSET_PX} height={INSET_PX} aria-hidden="true">
        {plan.modes.map((m) => {
          const n = Math.hypot(...m.axis) || 1;
          const a: Vec3 = [m.axis[0] / n, m.axis[1] / n, m.axis[2] / n];
          const half = 2.5 * m.sigma;
          const [x1, y1] = toScreen([-a[0] * half, -a[1] * half, -a[2] * half]);
          const [x2, y2] = toScreen([a[0] * half, a[1] * half, a[2] * half]);
          if (Math.hypot(x2 - x1, y2 - y1) < 6) return null;
          return (
            <g key={m.name}>
              <line className={styles.zoomAxis} x1={x1} y1={y1} x2={x2} y2={y2} />
              <text className={styles.zoomAxisName} x={x2 + (x2 - c) * 0.08} y={y2 + (y2 - c) * 0.08} textAnchor="middle" dominantBaseline="middle">
                {m.name}
              </text>
            </g>
          );
        })}
        <polyline ref={trail} className={styles.zoomTrail} points="" />
        {r > 6 && r < INSET_PX && <circle ref={outline} className={styles.zoomOutline} cx={c} cy={c} r={r} />}
        <circle ref={particle} className={styles.zoomParticle} data-testid="zoom-particle" cx={c} cy={c} r={r > 6 ? 4 : Math.max(r, 3)} />
      </svg>
      <span className={styles.zoomLabel}>×{gain.toLocaleString("en-US").replace(/,/g, " ")}</span>
    </div>
  );
}
