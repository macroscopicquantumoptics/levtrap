"use client";

/**
 * The trap in 3D (D3): react-three-fiber, an orthographic camera, drawn in
 * micrometres. Drag turns the view, the wheel or a pinch zooms (from the
 * focus to the electrodes and back), right-drag pans. Click a thing to select
 * it; hover names it. Loaded on demand: the SVG drawing stands in until it is.
 */
import { Canvas, useThree } from "@react-three/fiber";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Matrix4, Vector3, type OrthographicCamera } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BeamField, FieldBlock, FieldShare, GravityField, CavityField, LensResult, PaulField, Pattern, SlicePlane, Vec3 } from "../../engine/types.ts";
import { formatSI } from "../../lib/format.ts";
import { environmentOf, gravityOf, partsOf, type Part, type PartId } from "../model.ts";
import { beamRadius, scaleBar, unit } from "../scene/geometry.ts";
import { lightColor } from "../scene/light.ts";
import { LENSES } from "../../engine/lenses.ts";
import { mirrorSag } from "../../engine/mirrors.ts";
import { beamGeometry, electrodeExtent, fitScene, sketchedRods, lensDistance, toWorld, viewDirection, WORLD, type Fit, type LensPlacement, type ViewChoice, VIEWS } from "../scene/space.ts";
import type { SceneProps } from "../Scene.tsx";
import { usePalette } from "./palette.ts";
import { facingPlane, planeName } from "../scene/slice.ts";
import { AsphereLens, Beam, IntensitySlice, Moving, ParabolicMirror, ForceArrows, RadiationLobe, TracedRays, PaulTrap, Cavity, Particle, TrapAxes, type Picking } from "./parts.tsx";
import { magnification, motionPlan } from "../scene/motion.ts";
import { lobe } from "../scene/lobe.ts";
import { wrapNote } from "../scene/notes.ts";
import { labelHalfWidth, staggerLabels } from "../scene/labels.ts";
import { useLabelDrag, within } from "../scene/labelDrag.ts";
import { INSET_PX, ZoomInset } from "./ZoomInset.tsx";
import base from "../Scene.module.css";
import styles from "./Scene3D.module.css";

export interface Overlays {
  /** the light's intensity on the lab plane through the trap that faces the camera */
  slice?: boolean;
  /**
   * draw to scale: the particle at its true size even when that is under a
   * few pixels, the ideal lens's symbol left out (it has no size), and the
   * motion not magnified
   */
  toScale: boolean;
  /** the particle moves as the trap's modes oscillate, with its trail (the Play button) */
  motion?: boolean;
  /** the radiation pattern as a surface about the particle */
  pattern?: boolean;
  /** the trap's eigen-axes through the equilibrium */
  axes: boolean;
  /** each field's force on the particle */
  forces: boolean;
}

/** The intensity slice's data (#48): the engine's field block, or why there is none yet. */
export interface SliceData {
  block: FieldBlock | null;
  /** the shown block belongs to an earlier setup (or none has come yet) */
  pending: boolean;
  /** why the engine has no field for this setup */
  notice: string | null;
}

/** Traced rays (#49): the engine's lens blocks with their rays, or why there are none. */
export interface RayData {
  lenses: LensResult[] | null;
  /** the setup has a beam focused by a real lens */
  realLens: boolean;
  pending: boolean;
}

/** The radiation pattern's data, while it is shown. */
export interface PatternData {
  pattern: Pattern | null;
  pending: boolean;
  /** why the engine has no pattern for this setup */
  notice: string | null;
}

export interface Scene3DProps extends Omit<SceneProps, "thumbnail"> {
  width: number;
  height: number;
  overlays: Overlays;
  /** the first frame is drawn */
  onReady?(): void;
}

/** What the HTML over the canvas needs to know of the camera. */
interface CameraState {
  pxPerMetre: number;
  /** world (scene units) to clip space */
  viewProj: Matrix4;
  /** the camera's right and up, in the lab frame */
  right: Vector3;
  up: Vector3;
}

const MIN_PARTICLE_PX = 4.5;
/** px: the particle's radius after Zoom to particle (#206) */
const ZOOM_PARTICLE_PX = 40;
/** px: the radiation pattern's largest radius, at the fitted scale */
const LOBE_PX = 80;
/** Half the width of the view buttons (Fit, Along, Side), px, as drawn by Scene.module.css .views. */
const VIEW_BUTTONS_HALF = 68;
/** Half the width of Sketch | To scale, px (#206). */
const SCALE_SWITCH_HALF = 62;

/** What the scale bar measures, in a sketch (#222). */
const SCALE_HINT = "Scale of the light: the beam's width and focus. In Sketch the particle is enlarged and the lens is a symbol.";

/** to scale, an ideal lens (it has no size or distance) is drawn this many half-views upstream: out of the view */
const IDEAL_LENS_AWAY = 20;
const FIT: ViewChoice = { name: "fit", tick: 0 };

export default function Scene3D({ setup, result, selected, onSelect, inset, labels, labelOffsets, onLabelMove, grid, width, height, overlays, field, rays, pattern, onScale, view = FIT, cornerViews, onView, onReady }: Scene3DProps) {
  const palette = usePalette();
  const [camera, setCamera] = useState<CameraState | null>(null);
  const [hover, setHover] = useState<{ id: PartId; x: number; y: number } | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const drag = useLabelDrag(labelOffsets, onLabelMove);
  // the moving particle's displacement, frame by frame, for the Play inset (#226)
  const motionSink = useRef<((d: Vec3) => void) | null>(null);

  const room = { width: width - inset.left - inset.right, height: height - inset.top - inset.bottom };
  const centre = { x: inset.left + room.width / 2, y: inset.top + room.height / 2 };
  // the scale and the view are fitted to the stage without the inspector, so selecting a part does not move the camera
  const fit = fitScene(setup, { width: width - inset.left - 14, height: room.height });
  const fitKey = `${fit.mode}:${fit.pxPerMetre.toPrecision(4)}:${fit.target.join(",")}`;

  const n = environmentOf(setup).medium_index;
  const fields = setup.trap.fields;
  const parts = partsOf(setup);
  const firstBeam = fields.find((f): f is BeamField => f.kind === "beam");
  const equilibrium: Vec3 = result?.equilibrium ?? (firstBeam ? (firstBeam.position ?? [0, 0, 0]) : [0, 0, 0]);
  const pxPerMetre = camera?.pxPerMetre ?? fit.pxPerMetre;
  const pxPerUnit = pxPerMetre / WORLD;
  // the intensity slice: on the lab plane that faces the camera (its normal nearest the view direction)
  const viewDir: Vec3 = camera ? (camera.right.clone().cross(camera.up).toArray() as Vec3) : [0, 1, 0];
  const sliceWavelength = fields.find((f): f is BeamField => f.kind === "beam")?.wavelength ?? 1.064e-6;
  const slice: { block: FieldBlock; plane: SlicePlane; wavelength: number } | null =
    overlays.slice && field?.block ? { block: field.block, plane: facingPlane(viewDir), wavelength: sliceWavelength } : null;

  const picking: Picking = {
    selected,
    hover: hover?.id ?? null,
    onHover: (id, at) => setHover(id && at ? { id, ...at } : null),
    onPick: (id) => onSelect(id),
  };

  const beams = fields
    .map((f, index) => ({ f, index }))
    .filter((b): b is { f: BeamField; index: number } => b.f.kind === "beam")
    .map(({ f, index }) => {
      const g = beamGeometry(f, n);
      if (f.focus.kind === "parabolic_mirror") {
        // a parabolic mirror: drawn about the focus at its true size; the light comes from its vertex side
        return { beam: f, index, g, lens: f.focus.focal_length, labelAt: f.focus.focal_length, asphere: null, mirror: { focus: f.focus, at: { direction: g.direction, position: g.focus } } };
      }
      if (f.focus.kind !== "asphere") {
        // an ideal lens has no size or distance: a symbol near the focus, or (to scale) left out, the cone running on
        const symbolic = lensDistance(g.w0, g.theta, fit.halfView, 1.5 * setup.particle.radius);
        return { beam: f, index, g, lens: overlays.toScale ? IDEAL_LENS_AWAY * fit.halfView : symbolic, labelAt: symbolic, asphere: null, mirror: null };
      }
      // a real lens: drawn where it is; the light goes to where it focuses (the result's shift)
      const data = LENSES[f.focus.lens ?? "354330-C"];
      const done = result?.lenses?.find((l) => l.field === index);
      const shift: Vec3 = done?.focus_shift ?? [0, 0, 0];
      const placement: LensPlacement = {
        bfl: done?.back_focal_length ?? data.bfl,
        thickness: data.thickness,
        tilt: f.focus.tilt_deg ?? [0, 0],
        decentre: f.focus.decentre ?? [0, 0],
      };
      const focus: Vec3 = [g.focus[0] + shift[0], g.focus[1] + shift[1], g.focus[2] + shift[2]];
      return {
        beam: f,
        index,
        g: { ...g, focus },
        lens: placement.bfl,
        labelAt: placement.bfl,
        asphere: { data, placement, at: { direction: g.direction, position: g.focus } },
        mirror: null,
      };
    });
  const pauls = fields.map((f, index) => ({ f, index })).filter((p): p is { f: PaulField; index: number } => p.f.kind === "paul");
  const cavities = fields.map((f, index) => ({ f, index })).filter((c): c is { f: CavityField; index: number } => c.f.kind === "cavity");
  // how far from the target anything is drawn [m]: the camera's depth must hold it all (a real lens stands mm away)
  const extent = Math.max(
    fit.halfView,
    ...beams.filter((b) => b.asphere).map((b) => b.asphere!.placement.bfl + b.asphere!.placement.thickness + b.asphere!.data.s1.sd * 1e-3 + Math.hypot(...b.g.focus)),
    ...beams.filter((b) => b.mirror).map((b) => Math.hypot(b.mirror!.focus.rim_radius, b.mirror!.focus.focal_length + Math.abs(mirrorSag(b.mirror!.focus, b.mirror!.focus.rim_radius))) + Math.hypot(...b.g.focus)),
  );

  const trueRadius = setup.particle.radius;
  const enlarged = !overlays.toScale && trueRadius * pxPerMetre < MIN_PARTICLE_PX;
  const drawnRadius = enlarged ? MIN_PARTICLE_PX / pxPerMetre : trueRadius;

  // ---- what is not to scale, for the toggle in the corner ---------------------------------
  const offScale: string[] = [];
  if (beams.some((b) => !b.asphere && !b.mirror) && !overlays.toScale) offScale.push("the lens is a symbol, drawn near the focus");
  if (enlarged) offScale.push("the particle is enlarged");
  if (cavities.length) offScale.push("the cavity's mirrors are drawn at the edge of the view");
  if (!overlays.toScale && pauls.some(({ f }) => sketchedRods(f))) offScale.push("the rods are drawn thin (to scale, round rods that act like ideal hyperbolic electrodes are wider than the gap)");
  // what the sketch changes, for its tooltip while the scene is drawn to scale (#206)
  const sketchOff = [
    ...(beams.some((b) => !b.asphere && !b.mirror) ? ["the lens is drawn as a symbol near the focus"] : []),
    ...(trueRadius * pxPerMetre < MIN_PARTICLE_PX ? ["the particle is enlarged"] : []),
    ...(cavities.length ? ["the cavity's mirrors are drawn at the edge of the view"] : []),
    ...(pauls.some(({ f }) => sketchedRods(f)) ? ["the rods are drawn thin"] : []),
    ...(overlays.motion ? ["the motion is magnified"] : []),
  ];
  const tiny = overlays.toScale && trueRadius * pxPerMetre < MIN_PARTICLE_PX;

  // ---- motion (the Play button): thermal at the gas temperature, slowed down ----------------
  const temperature = environmentOf(setup).temperature;
  const stable = Boolean(result?.equilibrium && result.stable);
  const plan = useMemo(() => (overlays.motion && stable && result ? motionPlan(result.modes, temperature) : null), [overlays.motion, stable, result, temperature]);
  // magnified (not to scale) so the largest motion is at least about the drawn particle's radius; fitted to the
  // setup's scale, not the zoom, so zooming does not restart it
  const fitParticlePx = Math.max(trueRadius * fit.pxPerMetre, overlays.toScale ? 0 : MIN_PARTICLE_PX);
  const gain = plan && !overlays.toScale ? magnification(Math.max(...plan.modes.map((m) => m.sigma)) * fit.pxPerMetre, Math.max(12, 1.2 * fitParticlePx)) : 1;
  if (plan && gain > 1) offScale.push(`the motion is magnified ${gain}×`);

  // ---- the radiation pattern as a surface about the particle --------------------------------
  const shownPattern = overlays.pattern ? (pattern?.pattern ?? null) : null;
  const shape = useMemo(() => (shownPattern ? lobe(shownPattern.grid.theta, shownPattern.grid.phi, shownPattern.scattered) : null), [shownPattern]);
  const lobeSize = Math.max(LOBE_PX / fit.pxPerMetre, 3 * drawnRadius);

  // ---- screen positions -----------------------------------------------------------
  const project = useCallback(
    (p: Vec3): [number, number] => {
      if (!camera) return [centre.x, centre.y];
      const v = new Vector3(...toWorld(p)).applyMatrix4(camera.viewProj);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height];
    },
    [camera, width, height, centre.x, centre.y],
  );

  const shareColor = useCallback(
    (s: FieldShare) => {
      const f = fields[s.fields[0]];
      if (f?.kind === "beam") return palette.color(lightColor(f.wavelength));
      if (f?.kind === "paul") return palette.color("metal-rf");
      return palette.color("scene-ink");
    },
    [fields, palette],
  );

  // ---- labels ----------------------------------------------------------------------
  const part = (id: PartId) => parts.find((p) => p.id === id)!;
  const spots: { part: Part; x: number; y: number; anchor: [number, number]; leader?: [[number, number], [number, number]] }[] = [];
  const top = inset.top;
  const bottom = height - inset.bottom;
  // the corner items sit in the window's corner even when the scene keeps clear of the strip (#220)
  const cornerBottom = height - (inset.cornerBottom ?? inset.bottom);
  const left = inset.left;
  const right = width - inset.right;
  const upScreen = camera?.up ?? new Vector3(0, 1, 0);
  const plus = (p: Vec3, v: Vector3, s: number): Vec3 => [p[0] + v.x * s, p[1] + v.y * s, p[2] + v.z * s];
  for (const { beam, index, g, lens, labelAt } of beams) {
    const lensCentre: Vec3 = plus(g.focus, new Vector3(...g.direction), -lens);
    const lensR = 1.12 * beamRadius(-lens, g.w0, g.theta);
    const [lx, ly] = project(lensCentre);
    const [tx, ty] = project(plus(lensCentre, upScreen, lensR));
    let beamAt = project(plus(g.focus, new Vector3(...g.direction), -Math.min(lens, labelAt) - 0.45 * fit.halfView));
    // looked at along the beam, that point is the focus: put the label on the light's edge instead
    if (Math.hypot(beamAt[0] - lx, beamAt[1] - ly) < 0.3 * lensR * pxPerMetre) beamAt = project(plus(lensCentre, upScreen, -0.8 * lensR));
    spots.push({ part: part(`field:${index}`), x: beamAt[0], y: beamAt[1], anchor: beamAt });
    spots.push({ part: part(`lens:${index}`), x: tx, y: Math.min(ty, ly) - 18, anchor: [lx, ly] });
    void beam;
  }
  for (const { f, index } of cavities) {
    const axis = new Vector3(...(f.direction ?? [1, 0, 0])).normalize();
    const end = plus(f.position ?? [0, 0, 0], axis, 0.9 * fit.halfView);
    const [x, y] = project(plus(end, upScreen, 0.3 * fit.halfView));
    spots.push({ part: part(`field:${index}`), x, y: y - 12, anchor: project(end) });
  }
  for (const { f, index } of pauls) {
    const ext = electrodeExtent(f, overlays.toScale);
    const [x, y] = project(plus([0, 0, 0], upScreen, Math.max(ext[0], ext[1])));
    spots.push({ part: part(`field:${index}`), x, y: y - 20, anchor: project([0, 0, 0]) });
  }
  const P = project(equilibrium);
  const particlePx = drawnRadius * pxPerMetre;
  const below = firstBeam ? Math.max(particlePx, (beams[0]?.g.w0 ?? 0) * pxPerMetre) : particlePx;
  const labelY = Math.min(bottom - 14, P[1] + below + 30);
  spots.push({ part: part("particle"), x: P[0], y: labelY, anchor: P, leader: [[P[0], P[1] + particlePx + 3], [P[0], labelY - 13]] });

  // ---- corner: scale bar, axes, gravity ---------------------------------------------
  const bar = scaleBar(pxPerMetre, Math.min(110, 0.22 * room.width));
  const axesAt: [number, number] = [right - 40, cornerBottom - 30];
  const barRight = axesAt[0] - 44;
  const onScreen = (v: Vec3, length: number): [number, number] => {
    const r = camera?.right ?? new Vector3(0, 0, 1);
    const u = camera?.up ?? new Vector3(0, 1, 0);
    const w = new Vector3(...v);
    return [w.dot(r) * length, -w.dot(u) * length];
  };
  const gravityIndex = fields.findIndex((f) => f.kind === "gravity");
  let gravity: ReactNode = null;
  if (gravityIndex >= 0) {
    const id: PartId = `field:${gravityIndex}`;
    const g = unit(gravityOf(fields[gravityIndex] as GravityField));
    const [gu, gv] = onScreen(g, 1);
    const gl = Math.hypot(gu, gv) || 1;
    const from: [number, number] = [barRight - bar.px - 40, cornerBottom - 44];
    const to: [number, number] = [from[0] + (gu / gl) * 26 * Math.min(1, gl * 1.2), from[1] + (gv / gl) * 26 * Math.min(1, gl * 1.2)];
    const wing = (s: number): [number, number] => [to[0] - (gu / gl) * 7 + s * (gv / gl) * 4.5, to[1] - (gv / gl) * 7 - s * (gu / gl) * 4.5];
    gravity = (
      <g
        className={base.part}
        data-part={id}
        data-selected={selected === id || undefined}
        data-hover={hover?.id === id || undefined}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(id);
        }}
        onPointerEnter={() => setHover({ id, x: from[0], y: from[1] - 20 })}
        onPointerLeave={() => setHover(null)}
      >
        <circle className={base.hit} cx={from[0]} cy={from[1]} r={22} />
        <line className={base.gravity} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
        <path className={base.gravityHead} d={`M${to[0]} ${to[1]}L${wing(1)[0]} ${wing(1)[1]}L${wing(-1)[0]} ${wing(-1)[1]}Z`} />
        <text className={base.cornerText} x={from[0] + 9} y={from[1] + 16}>
          g
        </text>
      </g>
    );
    spots.push({ part: part(id), x: from[0], y: from[1] - 30, anchor: from });
  }

  // ---- where each label goes ------------------------------------------------------------
  // a part out of the room (zoomed or turned away) has no label; but a lens or a beam keeps
  // its label at the room's edge, towards it (a real lens stands millimetres away, and a beam's
  // label sits upstream of its lens: four beams on one axis would otherwise have none to select, #97)
  const laid = spots.flatMap((s) => {
    // the gravity arrow stands in the window's corner, which is below the room when the strip floats over the scene (#220)
    const floor = s.part.kind === "gravity" ? Math.max(bottom, cornerBottom) : bottom;
    const away = s.anchor[0] < left - 8 || s.anchor[0] > right + 8 || s.anchor[1] < top - 8 || s.anchor[1] > floor + 8;
    if (away && s.part.kind !== "lens" && s.part.kind !== "beam") return [];
    let [sx, sy] = [s.x, s.y];
    if (away) {
      const [dx, dy] = [s.anchor[0] - centre.x, s.anchor[1] - centre.y];
      const t = Math.min(dx ? Math.abs((dx > 0 ? right - 70 : left + 70) - centre.x) / Math.abs(dx) : Infinity, dy ? Math.abs((dy > 0 ? bottom - 24 : top + 24) - centre.y) / Math.abs(dy) : Infinity, 1);
      [sx, sy] = [centre.x + dx * t, centre.y + dy * t];
    }
    const text = `${s.part.name} ${s.part.summary}`;
    const half = labelHalfWidth(text);
    const x = Math.min(Math.max(sx, left + half), right - half);
    const y = Math.min(Math.max(sy, top + 14), floor - 14);
    return [{ s, away, text, half, x, y }];
  });
  // beams on one axis put their labels on one spot: stagger them so none covers another (#81)
  // the view buttons (Fit, Along, Side) sit in the room's top right corner: a label moves off them as off another label
  const viewButtons = { x: right - 8 - VIEW_BUTTONS_HALF, y: top + 4 + 13, half: VIEW_BUTTONS_HALF };
  // labels keep clear of the view buttons (on a phone, in the corner) and of Sketch | To scale and the scale bar (#206)
  const scaleSwitch = { x: right - 8 - SCALE_SWITCH_HALF, y: cornerBottom - 66 - 13, half: SCALE_SWITCH_HALF };
  const scaleBarBox = { x: barRight - bar.px / 2, y: cornerBottom - 24, half: bar.px / 2 + 8 };
  const obstacles = [...(cornerViews ? [viewButtons] : []), scaleSwitch, scaleBarBox];
  const staggered = staggerLabels([...obstacles, ...laid], top + 14, Math.max(bottom, cornerBottom) - 14).slice(obstacles.length);
  const shownLabels = laid.map((l, i) => ({ ...l, ...staggered[i] }));

  // ---- the lens, to scale (#225) ----------------------------------------------------------
  // To scale an ideal lens is not drawn (it has no size), and a real lens or mirror stands millimetres away from a focus
  // micrometres across, out of the view: a small arrow at the edge points to it, with its distance when it has one
  const lensArrows = overlays.toScale
    ? spots.flatMap((s) => {
        if (s.part.kind !== "lens") return [];
        const b = beams.find((x) => `lens:${x.index}` === s.part.id);
        if (!b) return [];
        const real = Boolean(b.asphere || b.mirror);
        const off = s.anchor[0] < left - 8 || s.anchor[0] > right + 8 || s.anchor[1] < top - 8 || s.anchor[1] > bottom + 8;
        // a real lens or mirror that is in the view is drawn, and needs no arrow
        if (real && !off) return [];
        let [dx, dy] = [s.anchor[0] - centre.x, s.anchor[1] - centre.y];
        // looked at along the beam the lens is in line with the focus: point upstream, to the left, as the beam runs left to right
        if (Math.hypot(dx, dy) < 2) [dx, dy] = [-1, 0];
        const t = Math.min(dx ? Math.abs((dx > 0 ? right - 70 : left + 70) - centre.x) / Math.abs(dx) : Infinity, dy ? Math.abs((dy > 0 ? bottom - 24 : top + 24) - centre.y) / Math.abs(dy) : Infinity, 1);
        const distance = b.asphere ? b.asphere.placement.bfl : b.mirror ? b.mirror.focus.focal_length : null;
        // with the labels on, the lens's label waits at the same edge: the arrow sits under it
        const under = labels ? 30 : 0;
        return [{ id: s.part.id, name: s.part.name, x: centre.x + dx * t, y: Math.min(centre.y + dy * t + under, bottom - 14), angle: (Math.atan2(dy, dx) * 180) / Math.PI, distance, left: dx < 0 }];
      })
    : [];

  // ---- the notes over the corner, bottom up ---------------------------------------------------
  const notes: { id: string; text: string; data?: Record<string, string | undefined> }[] = [];
  if (field) {
    notes.push({
      id: "slice-note",
      data: { "data-plane": slice?.plane },
      text: slice
        ? `Intensity on the ${planeName(slice.plane)} plane · peak ${formatSI(slice.block.max, "W/m²", 3)}`
        : field.notice
          ? "No intensity slice: " + field.notice.replace(/\.$/, "").toLowerCase()
          : field.pending
            ? "Computing the intensity slice…"
            : "No light to show",
    });
  }
  if (rays) {
    notes.push({
      id: "rays-note",
      text: !rays.realLens
        ? "No real lens to trace: Lens → Type → Asphere"
        : rays.lenses?.some((l) => l.rays)
          ? `${rays.lenses.reduce((n, l) => n + (l.rays?.length ?? 0), 0)} rays traced through the lens, to its best focus`
          : rays.pending
            ? "Tracing the rays…"
            : "No rays traced",
    });
  }
  if (overlays.pattern && pattern) {
    notes.push({
      id: "pattern-note",
      text: shape
        ? `Radiation pattern: scattered power per solid angle, peak ${formatSI(shape.peak, "W/sr", 3)} (an angular plot, not to scale)`
        : pattern.notice
          ? "No radiation pattern: " + pattern.notice.replace(/\.$/, "").toLowerCase()
          : pattern.pending
            ? "Computing the radiation pattern…"
            : "No radiation pattern for this result",
    });
  }
  if (overlays.motion) {
    const slowest = plan ? plan.modes.reduce((a, b) => (a.frequency < b.frequency ? a : b)) : null;
    notes.push({
      id: "motion-note",
      text:
        plan && slowest
          ? `Thermal motion at ${formatSI(temperature, "K", 3)}, slowed down ${slowdownText(plan.slowdown)}×${gain > 1 ? `, magnified ${gain}×` : ""} · trail: the last 10 periods along ${slowest.name}`
          : "No motion to show: there is no stable trap",
    });
  }

  // bottom up, each wrapped to the width of the scene (#113: a phone's is narrower than the motion's note)
  let baseline = cornerBottom - 104;
  const placedNotes = notes.map((n) => {
    const lines = wrapNote(n.text, right - left - 16);
    const y = baseline - 15 * (lines.length - 1);
    baseline = y - 18;
    return { ...n, lines, y };
  });

  const target = project(fit.target);
  const dot = Math.max(18, bar.px / 2);
  const hoverPart = hover ? parts.find((p) => p.id === hover.id) : undefined;

  return (
    <div
      className={styles.stage}
      style={grid ? { backgroundSize: `${dot}px ${dot}px`, backgroundPosition: `${target[0] - dot / 2}px ${target[1] - dot / 2}px` } : undefined}
      data-grid={grid || undefined}
      onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
    >
      <Canvas
        className={styles.canvas}
        orthographic
        flat
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        camera={{ manual: true, position: [0, 0, 100], near: 0.001, far: 1000 }}
        onCreated={() => requestAnimationFrame(() => requestAnimationFrame(() => onReady?.()))}
        onPointerMissed={(e) => {
          const d = down.current;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return; // a drag, not a click
          onSelect(null);
        }}
      >
        <CameraRig setup={setup} fit={fit} fitKey={fitKey} view={view} extent={extent} offset={{ x: centre.x - width / 2, y: centre.y - height / 2 }} onCamera={setCamera} />
        <hemisphereLight args={["#ffffff", "#8090a0", 1.6]} />
        <directionalLight position={[-3, 5, -2]} intensity={2.2} />
        <directionalLight position={[4, -1, 3]} intensity={0.6} />
        {pauls.map(({ f, index }) => (
          <PaulTrap key={index} id={`field:${index}`} paul={f} toScale={overlays.toScale} palette={palette} picking={picking} />
        ))}
        {cavities.map(({ f, index }) => (
          <Cavity key={index} id={`field:${index}`} cavity={f} halfView={fit.halfView} palette={palette} picking={picking} />
        ))}
        {beams.map(({ index, asphere, mirror }) =>
          asphere ? (
            <AsphereLens key={`lens-${index}`} id={`lens:${index}`} data={asphere.data} placement={asphere.placement} beam={asphere.at} palette={palette} picking={picking} />
          ) : mirror ? (
            <ParabolicMirror key={`lens-${index}`} id={`lens:${index}`} focus={mirror.focus} beam={mirror.at} palette={palette} picking={picking} />
          ) : null,
        )}
        {beams.map(({ beam, index, g, lens, asphere, mirror }) => (
          <Beam
            key={index}
            symbol={!asphere && !mirror}
            light={!slice}
            id={`field:${index}`}
            lensId={`lens:${index}`}
            geometry={g}
            wavelength={beam.wavelength}
            lens={lens}
            run={4 * fit.halfView}
            palette={palette}
            picking={picking}
            pxPerUnit={pxPerUnit}
          />
        ))}
        {plan ? (
          <Moving plan={plan} gain={gain} centre={equilibrium} color={palette.color("particle")} onMove={(d) => motionSink.current?.(d)}>
            <Particle centre={equilibrium} radius={drawnRadius} hitRadius={Math.max(drawnRadius, 12 / pxPerMetre)} palette={palette} picking={picking} />
          </Moving>
        ) : (
          <Particle centre={equilibrium} radius={drawnRadius} hitRadius={Math.max(drawnRadius, 12 / pxPerMetre)} palette={palette} picking={picking} />
        )}
        {shape && <RadiationLobe shape={shape} centre={equilibrium} size={lobeSize} palette={palette} />}
        {overlays.axes && result?.equilibrium && result.modes.length > 0 && (
          <TrapAxes centre={result.equilibrium} modes={result.modes} length={70 / pxPerMetre} palette={palette} />
        )}
        {slice && <IntensitySlice field={slice.block} plane={slice.plane} color={palette.color(lightColor(slice.wavelength))} />}
        {rays?.lenses?.map((l) =>
          l.rays ? <TracedRays key={`rays-${l.field}`} rays={l.rays} color={palette.color(lightColor((fields[l.field] as BeamField).wavelength))} /> : null,
        )}
        {/* with one field the force at the equilibrium is zero by definition: arrows only when fields share the load */}
        {overlays.forces && result?.equilibrium && result.breakdown && result.breakdown.length > 1 && (
          <ForceArrows centre={result.equilibrium} shares={result.breakdown} length={90 / pxPerMetre} colorOf={shareColor} />
        )}
      </Canvas>

      <svg className={styles.hud} width={width} height={height} aria-hidden="true">
        {labels &&
          spots.map(
            (s) =>
              s.leader && !labelOffsets?.[s.part.id] && <line key={`leader-${s.part.id}`} className={base.leader} x1={s.leader[0][0]} y1={s.leader[0][1]} x2={s.leader[1][0]} y2={s.leader[1][1]} />,
          )}
        {enlarged && !plan && <circle className={base.enlarged} cx={P[0]} cy={P[1]} r={particlePx + 4} />}
        <g className={base.corner}>
          {placedNotes.map((n) => (
            <text key={n.id} className={base.cornerText} x={right - 8} y={n.y} textAnchor="end" data-testid={n.id} {...n.data}>
              {n.lines.map((line, j) => (
                <tspan key={j} x={right - 8} dy={j ? 15 : 0}>
                  {line}
                </tspan>
              ))}
            </text>
          ))}
          <path d={`M${barRight - bar.px} ${cornerBottom - 22}v6h${bar.px}v-6`} className={base.scaleBar} data-testid="scale-bar-line" />
          <text className={base.cornerText} x={barRight - bar.px / 2} y={cornerBottom - 26} textAnchor="middle" data-testid="scale-bar" data-px-per-metre={pxPerMetre}>
            {bar.label}
          </text>
          {(
            [
              ["x", [1, 0, 0], base.axisX],
              ["y", [0, 1, 0], base.axisY],
              ["z", [0, 0, 1], base.axisZ],
            ] as const
          ).map(([name, v, cls]) => {
            const [u, w] = onScreen([...v], 26);
            const [lu, lw] = onScreen([...v], 38);
            return (
              <g key={name} data-axis={name}>
                <line className={cls} x1={axesAt[0]} y1={axesAt[1]} x2={axesAt[0] + u} y2={axesAt[1] + w} />
                <text className={base.cornerText} x={axesAt[0] + lu} y={axesAt[1] + lw + 4} textAnchor="middle">
                  {name}
                </text>
              </g>
            );
          })}
          {gravity}
        </g>
      </svg>

      {/* what the scale bar measures, as its hover text (#222): the bar is drawn in the SVG, which takes no pointer */}
      <div
        className={styles.barHint}
        data-testid="scale-bar-hint"
        title={overlays.toScale ? "Scale of the drawing: everything is at its true size, as the bar says." : SCALE_HINT}
        style={{ left: barRight - bar.px - 4, top: cornerBottom - 40, width: bar.px + 8, height: 40 }}
      />

      {/* Sketch | To scale (#206): a two-button switch like the views, the current one highlighted */}
      <div className={styles.views} role="group" aria-label="Drawing" data-testid="scale-toggle" data-to-scale={overlays.toScale || undefined} style={{ right: inset.right + 8, bottom: (inset.cornerBottom ?? inset.bottom) + 66 }}>
        <button
          type="button"
          className={styles.view}
          data-testid="scale-sketch"
          aria-pressed={!overlays.toScale}
          title={
            offScale.length || overlays.toScale
              ? `Sketch: ${(overlays.toScale ? sketchOff : offScale).join("; ") || "everything at its true size"}. The beam's waist and cone are at their true size, so the scale bar holds.`
              : "Everything drawn is at its true size."
          }
          onClick={() => overlays.toScale && onScale?.(false)}
        >
          Sketch
        </button>
        <button
          type="button"
          className={styles.view}
          data-testid="scale-true"
          aria-pressed={overlays.toScale}
          title="To scale: the particle, the beam's waist and cone at their true sizes. The ideal lens has no size, so it is left out."
          onClick={() => !overlays.toScale && onScale?.(true)}
        >
          To scale
        </button>
      </div>

      {/* to scale, a particle too small to see: a ring where it is, and a way to zoom to it (#206) */}
      {tiny && camera && (
        <div className={styles.locator} style={{ left: P[0], top: P[1] }} data-testid="particle-locator">
          <span className={styles.locatorRing} aria-hidden="true" />
          <span className={styles.locatorText}>particle, {formatSI(2 * trueRadius, "m", 3, true)} across</span>
          <button type="button" className={styles.view} data-testid="zoom-to-particle" onClick={() => onView?.({ name: view.name, tick: view.tick + 1, focus: { target: equilibrium, pxPerMetre: Math.min(ZOOM_PARTICLE_PX / trueRadius, 2e9) } })}>
            Zoom to particle
          </button>
        </div>
      )}

      {cornerViews && (
        <div className={styles.views} role="group" aria-label="View" style={{ right: inset.right + 8, top: inset.top + 4 }}>
          {VIEWS.map((v) => (
            <button
              key={v.name}
              type="button"
              className={styles.view}
              title={v.title}
              data-testid={`view-${v.name}`}
              aria-pressed={view.name === v.name}
              onClick={() => onView?.({ name: v.name, tick: view.tick + 1 })}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {labels && (
        <div className={base.labels}>
          {shownLabels.map(({ s, away, text, x: laidX, y: laidY }) => {
            // a label dragged by hand stays where it was put, in the room (#222)
            const at = labelOffsets?.[s.part.id];
            const x = at ? within(laidX + at.dx, 8, width - 8) : laidX;
            const y = at ? within(laidY + at.dy, 8, height - 8) : laidY;
            return (
              <button
                key={s.part.id}
                type="button"
                className={base.label}
                style={{ left: x, top: y }}
                data-moved={at ? "" : undefined}
                {...drag(s.part.id)}
                data-part={s.part.id}
                data-kind={s.part.kind}
                data-away={away || undefined}
                title={text}
                data-anchor={`${s.anchor[0].toFixed(1)},${s.anchor[1].toFixed(1)}`}
                data-selected={selected === s.part.id || undefined}
                data-hover={hover?.id === s.part.id || undefined}
                aria-pressed={selected === s.part.id}
                onClick={() => onSelect(selected === s.part.id ? null : s.part.id)}
                onPointerEnter={() => setHover({ id: s.part.id, x, y })}
                onPointerLeave={() => setHover(null)}
              >
                <span className={base.labelName}>{s.part.name}</span>
                <span className={base.labelSummary}>
                  {s.part.summary}
                  {s.part.kind === "particle" && enlarged ? " · enlarged" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {lensArrows.length > 0 && (
        <div className={base.labels}>
          {lensArrows.map((a) => {
            const arrow = (
              <svg className={styles.lensArrowIcon} viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" style={{ transform: `rotate(${a.left ? a.angle - 180 : a.angle}deg)` }}>
                <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            );
            return (
              <button
                key={a.id}
                type="button"
                className={styles.lensArrow}
                style={{ left: a.x, top: a.y }}
                data-testid="lens-arrow"
                data-lens={a.id}
                data-distance={a.distance !== null ? a.distance : undefined}
                title={a.distance !== null ? `${a.name}: ${formatSI(a.distance, "m", 2, true)} from the focus, out of this view. Click for its settings.` : `${a.name}: not drawn to scale (an ideal lens has no size). Click for its settings.`}
                onClick={() => onSelect(selected === a.id ? null : a.id)}
              >
                {a.left && arrow}
                <span>
                  {a.name}
                  {a.distance !== null ? ` ${formatSI(a.distance, "m", 2, true)}` : ""}
                </span>
                {!a.left && arrow}
              </button>
            );
          })}
        </div>
      )}

      {/* Play in To scale: the particle is far too small to see move, so an inset zooms on it (#226) */}
      {plan && overlays.toScale && camera && (
        <ZoomInset
          plan={plan}
          pxPerMetre={pxPerMetre}
          radius={trueRadius}
          right={camera.right.toArray() as Vec3}
          up={camera.up.toArray() as Vec3}
          sink={motionSink}
          // top right: the lower right holds the corner and its notes (the motion's sentence)
          style={{ right: inset.right + 8, top: inset.top + 8, width: INSET_PX }}
        />
      )}

      {/* hover names the thing, when the labels do not */}
      {!labels && hoverPart && (
        <div className={styles.tip} style={{ left: hover!.x, top: hover!.y }} data-testid="scene-tip">
          {hoverPart.name}
        </div>
      )}
      {/* the anchors, for tests and for anyone reading the page without the canvas */}
      <ul className={styles.anchors} data-testid="scene-anchors">
        {spots.map((s) => (
          <li key={s.part.id} data-part={s.part.id} data-x={s.anchor[0].toFixed(1)} data-y={s.anchor[1].toFixed(1)}>
            {s.part.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "150 000": two significant figures, thousands apart */
function slowdownText(x: number): string {
  const d = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
  return (Math.round(x / d) * d).toLocaleString("en-US").replace(/,/g, "\u2009");
}

// --- camera ----------------------------------------------------------------------------

interface RigProps {
  setup: SceneProps["setup"];
  fit: Fit;
  /** the view is fitted again when this changes */
  fitKey: string;
  /** m: the farthest anything drawn is from the target */
  extent: number;
  view: ViewChoice;
  /** px from the canvas centre to where the trap centre is drawn */
  offset: { x: number; y: number };
  onCamera(state: CameraState): void;
}

function CameraRig({ setup, fit, fitKey, view, extent, offset, onCamera }: RigProps) {
  const camera = useThree((s) => s.camera) as OrthographicCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<OrbitControls | null>(null);
  const frame = useRef(0);
  const latest = useRef({ setup, fit, view, extent });
  latest.current = { setup, fit, view, extent };

  const report = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      camera.updateMatrixWorld();
      const viewProj = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      onCamera({ pxPerMetre: camera.zoom * WORLD, viewProj, right, up });
    });
  }, [camera, onCamera]);

  // made before the fit below runs (layout effects run in order), so the fit can set its target
  useLayoutEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = false;
    c.zoomToCursor = true;
    c.screenSpacePanning = true;
    c.zoomSpeed = 1.2;
    const onChange = () => {
      invalidate();
      report();
    };
    c.addEventListener("change", onChange);
    controls.current = c;
    return () => {
      c.removeEventListener("change", onChange);
      c.dispose();
      controls.current = null;
      cancelAnimationFrame(frame.current);
    };
  }, [camera, gl, invalidate, report]);

  // the frustum is the canvas in px; the zoom is px per scene unit
  useLayoutEffect(() => {
    const { width: w, height: h } = size;
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.setViewOffset(w, h, -offset.x, -offset.y, w, h);
    camera.updateProjectionMatrix();
    invalidate();
    report();
  }, [camera, size, offset.x, offset.y, invalidate, report]);

  // fit: on a new setup scale, and on Fit / Along / Side
  useLayoutEffect(() => {
    const { setup: s, fit: f, view: v, extent: e } = latest.current;
    const c0 = controls.current;
    // zoom to a point: keep the direction looked from, move the target, set the scale
    const dir: Vec3 = v.focus && c0 ? (camera.position.clone().sub(c0.target).normalize().toArray() as Vec3) : viewDirection(v.name, s);
    const target = new Vector3(...toWorld(v.focus?.target ?? f.target));
    const distance = 40 * Math.max(f.halfView, e) * WORLD;
    camera.up.set(0, 1, 0);
    camera.position.copy(target).addScaledVector(new Vector3(...dir), distance);
    camera.near = distance * 1e-3;
    camera.far = 2 * distance;
    camera.zoom = (v.focus?.pxPerMetre ?? f.pxPerMetre) / WORLD;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    const c = controls.current;
    if (c) {
      c.target.copy(target);
      // from 2 px per nm (a waist fills the view) to 10 px per mm (a whole vacuum chamber), whatever the trap
      c.minZoom = 1e4 / WORLD;
      c.maxZoom = 2e9 / WORLD;
      c.update();
    }
    invalidate();
    report();
  }, [camera, fitKey, view.tick, invalidate, report]);

  return null;
}
