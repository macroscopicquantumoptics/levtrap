"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import type { Engine } from "../engine/client.ts";
import { alignedSetup, compare, misaligned } from "./aligned.ts";
import { darkened, darkFocus, type DarkFocus } from "./darken.ts";
import { coherentGroups, groupPower, withGroupPower } from "./plots/sweep.ts";
import { useAnswer } from "./hooks.ts";
import type { Aberration, AsphereFocus, BeamField, CavityField, MirrorFocus, Field, Gas, GravityField, PaulField, Polarisation, Result, Setup, Vec3 } from "../engine/types.ts";
import { ABERRATION_MAX, MAX_ROD_RATIO } from "../engine/validate.ts";
import { asphereHalfAngle, LENSES } from "../engine/lenses.ts";
import { mirrorAngles, mirrorHalfAngle, mirrorReflected } from "../engine/mirrors.ts";
import { formatNumber, formatSI } from "../lib/format.ts";
import type { Notice } from "./answer.ts";
import {
  directionOf,
  environmentOf,
  gravityOf,
  cavityLinewidth,
  cavityPlace,
  hasKind,
  modeLabel,
  partsOf,
  paulAxisOf,
  positionOf,
  removeField,
  subscript,
  wavelengthText,
  mediumPatch,
  withEnvironment,
  type Medium,
  withField,
  withParticle,
  type Part,
  type PartId,
} from "./model.ts";
import { getMaterial, MATERIAL_NAMES, MATERIALS } from "../engine/materials.ts";
import { angleFromNA, angleFromWaist, modeOrder, naFromAngle, radiusFromMass, sphereMass, waistFromAngle } from "../lib/linked.ts";
import { DERIVED_DIGITS, NumberField, SelectField } from "./ui/fields.tsx";
import { Icon, type IconName } from "./ui/Icon.tsx";
import { InfoTip } from "./ui/InfoTip.tsx";
import { WhyButton } from "./ui/Why.tsx";
import ui from "./ui/ui.module.css";
import type { ShowOptions } from "./TopBar.tsx";
import type { TabId } from "./Dock.tsx";
import styles from "./Inspector.module.css";
import { NkImport } from "./NkImport.tsx";
import { nkAt, rangeText } from "./nk.ts";

const KIND_NOTE: Record<Part["kind"], string> = {
  particle: "A homogeneous sphere",
  beam: "A focused laser beam",
  lens: "The optic that focuses the beam",
  paul: "RF electrodes for a charged particle",
  gravity: "The particle's weight",
  cavity: "An optical cavity the particle scatters light into",
  environment: "The gas or liquid around the particle",
};

export interface InspectorProps {
  setup: Setup;
  part: Part;
  /** the latest result, for values the engine resolved (n, k, density) */
  result: Result | null;
  /** what is wrong with the setup, when this part is the one to fix */
  notice: Notice | null;
  /** one edit: one undo step */
  onEdit(setup: Setup, select?: PartId | null): void;
  onClose(): void;
  /** the engine, for a comparison the inspector asks for (a real lens against the aligned one) */
  engine?: (() => Engine) | null;
  recorded?: boolean;
  /** what the scene shows: the particle's inspector can turn on what is drawn about it */
  show?: ShowOptions;
  onShow?(show: ShowOptions): void;
  /** there is a stable trap, so the motion can play */
  movable?: boolean;
  /** open a tab of the plots drawer */
  onTab?(tab: TabId): void;
  /** open Sweep set to one input, to find where the trap stops working (#200); the sweep's input id */
  onSweep?(param: string): void;
}

/** The selected thing's inputs: at most six, the rest under one Advanced fold. */
export function Inspector({ setup, part, result, notice, onEdit, onClose, engine = null, recorded = true, show, onShow, movable = false, onTab, onSweep }: InspectorProps) {
  const field = part.index === undefined ? undefined : setup.trap.fields[part.index];
  const removable = part.kind === "beam" || part.kind === "paul" || part.kind === "gravity" || part.kind === "cavity";
  const prefix = `${part.kind}${part.index ?? ""}`;
  return (
    <aside className={`${ui.island} ${styles.inspector}`} aria-label={`${part.name} settings`} data-testid="inspector" data-part={part.id}>
      <header className={styles.head}>
        <span className={styles.kindIcon} data-kind={part.kind}>
          <Icon name={part.kind} />
        </span>
        <div className={styles.titles}>
          <h2 className={styles.title}>{part.name}</h2>
          <p className={styles.kind}>{KIND_NOTE[part.kind]}</p>
        </div>
        <button type="button" className={ui.iconButton} aria-label="Close settings" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      {notice?.kind === "invalid" && notice.part === part.id && (
        <p className={styles.problem} role="alert">
          {notice.text}
        </p>
      )}

      {part.kind === "particle" && <ParticleEditor key={part.id} setup={setup} result={result} prefix={prefix} onEdit={onEdit} onSweep={onSweep} />}
      {part.kind === "particle" && show && onShow && <ParticleViews show={show} onShow={onShow} movable={movable} onTab={onTab} />}
      {part.kind === "environment" && <EnvironmentEditor key={part.id} setup={setup} prefix={prefix} onEdit={onEdit} />}
      {part.kind === "beam" && field?.kind === "beam" && <BeamEditor key={part.id} setup={setup} beam={field} index={part.index!} prefix={prefix} onEdit={onEdit} result={result} onSweep={onSweep} />}
      {part.kind === "lens" && field?.kind === "beam" && <LensEditor key={part.id} setup={setup} beam={field} index={part.index!} prefix={prefix} onEdit={onEdit} result={result} engine={engine} recorded={recorded} />}
      {part.kind === "paul" && field?.kind === "paul" && <PaulEditor key={part.id} setup={setup} paul={field} index={part.index!} prefix={prefix} onEdit={onEdit} />}
      {part.kind === "cavity" && field?.kind === "cavity" && <CavityEditor key={part.id} setup={setup} cavity={field} index={part.index!} prefix={prefix} onEdit={onEdit} />}
      {part.kind === "gravity" && field?.kind === "gravity" && <GravityEditor key={part.id} setup={setup} gravity={field} index={part.index!} prefix={prefix} onEdit={onEdit} />}

      {removable && (
        <footer className={styles.foot}>
          <button type="button" className={`${ui.button} ${ui.danger}`} data-testid="remove-field" onClick={() => onEdit(removeField(setup, part.index!), null)}>
            <Icon name="trash" />
            Remove {part.name.toLowerCase()}
          </button>
        </footer>
      )}
    </aside>
  );
}

/**
 * Find the limit (#200): opens Sweep set to this input, so "the biggest
 * sphere that stays trapped" is read off a plot rather than found by trial.
 */
function FindLimit({ what, testId, onClick }: { what: string; testId: string; onClick(): void }) {
  return (
    <button type="button" className={styles.findLimit} aria-label={`Find the limit: sweep the ${what}`} title={`Find the limit: sweep the ${what} and see where the trap stops working`} data-testid={`sweep-${testId}`} onClick={onClick}>
      <Icon name="sweep" size={14} />
    </button>
  );
}

// ---------------------------------------------------------------------------

interface EditorProps {
  setup: Setup;
  prefix: string;
  onEdit(setup: Setup, select?: PartId | null): void;
}

function Fields({ children }: { children: ReactNode }) {
  return <div className={styles.fields}>{children}</div>;
}

/** The one fold for everything that is rarely changed. Its summary names what differs from the default. */
function Advanced({ changed, children }: { changed: string[]; children: ReactNode }) {
  return (
    <details className={styles.advanced} data-testid="advanced">
      <summary className={styles.advancedSummary}>
        <span className={styles.chevron}>
          <Icon name="chevron" />
        </span>
        <span>Advanced</span>
        {changed.length > 0 && <span className={styles.changed}>{changed.join(" · ")}</span>}
      </summary>
      <Fields>{children}</Fields>
    </details>
  );
}

const positive = (v: number) => (v > 0 ? null : "Must be greater than 0.");
const notNegative = (v: number) => (v >= 0 ? null : "Must not be negative.");
const whole = (v: number) => (Number.isInteger(v) ? null : "Must be a whole number.");

// ---- particle -----------------------------------------------------------------

/** Where a material preset has n and k, in words: "1550 nm only", "0.21–3.71 µm" (#162). */
export function rangeWords(name: string): string {
  return (MATERIALS[name]?.range_text ?? "").replaceAll(" um", " µm").replace(/(\d)-(\d)/g, "$1–$2");
}

function ParticleEditor({ setup, prefix, onEdit, onSweep }: EditorProps & { result: Result | null; onSweep?(param: string): void }) {
  const p = setup.particle;
  const beam = setup.trap.fields.find((f): f is BeamField => f.kind === "beam");
  const wavelength = beam?.wavelength ?? 1.064e-6;
  const custom = !p.material;
  const charged = hasKind(setup, "paul") || Boolean(p.charge);
  // the material's values at the beam's wavelength, as the engine will take them
  const mat = p.material ? getMaterial(p.material, wavelength) : null;
  // a measured or refractiveindex.info table overrides the material's index (n and k typed override it)
  const table = p.nk ?? null;
  const fromTable = table ? nkAt(table, wavelength) : null;
  const [importing, setImporting] = useState(false);
  const n = p.n ?? fromTable?.n ?? (mat?.valid ? mat.n : 1.45);
  const k = p.k ?? fromTable?.k ?? (mat?.valid ? mat.k : 0);
  const density = p.density ?? mat?.density ?? 2200;
  const edit = (patch: Partial<typeof p>) => onEdit(withParticle(setup, patch));
  // why n, k and density are greyed out, behind an (i) on each (#223)
  const locked = table
    ? `n and k follow the table${custom ? "" : "; the density follows the material"}. Remove the table to type them.`
    : !custom
      ? "n, k and density follow the material. Choose Custom to type them."
      : undefined;
  const charge = (
    <NumberField id={`${prefix}-charge`} label="Charge" value={p.charge ?? 0} quantity="charge" unit="e" check={whole} onCommit={(v) => edit({ charge: v })} />
  );
  // the values and their source behind an ⓘ (#203); a problem stays in sight
  const tableNote = table && (
    <span data-testid="particle-nk">
      {!fromTable && <span data-testid="particle-nk-out">The n, k table covers {rangeText(table)}, not {wavelengthText(wavelength)}: change it or remove it. </span>}
      <InfoTip label="The table's n, k and its source" text={fromTable ? "n, k from a table" : undefined} testId="particle-source">
        {fromTable && (
          <>
            n = {formatNumber(fromTable.n, 4)}, k = {formatNumber(fromTable.k, 2)} at {wavelengthText(wavelength)}, from a table ({rangeText(table)}).{" "}
          </>
        )}
        <span className={styles.source}>Source: {p.nk_source || "a table"}.</span>
      </InfoTip>
    </span>
  );
  const note = table ? tableNote : !mat ? null : mat.valid ? (
    <InfoTip label="The material's n, k, density and their sources" text="Values and sources" testId="particle-source">
      n = {formatNumber(mat.n, 4)}, k = {formatNumber(mat.k, 2)}, {formatNumber(mat.density, 4, true)} kg/m³ at {wavelengthText(wavelength)}.{" "}
      <span className={styles.source}>
        Data: {rangeWords(p.material!)}. Source: {mat.source}.
      </span>
    </InfoTip>
  ) : (
    <span data-testid="material-out-of-range">
      {subscript(p.material!)} has data at {rangeWords(p.material!)}, not at {wavelengthText(wavelength)}: choose Custom and type n and k, or change the
      wavelength.{" "}
      <InfoTip label="The material's sources" testId="particle-source">
        <span className={styles.source}>Source: {mat.source}.</span>
      </InfoTip>
    </span>
  );
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-material`}
          label="Material"
          value={p.material ?? "custom"}
          options={[...MATERIAL_NAMES.map((m) => ({ value: m, label: subscript(m) })), { value: "custom", label: "Custom" }]}
          onChange={(m) =>
            edit(m === "custom" ? { material: null, n: table ? undefined : n, k: table ? undefined : k, density } : { material: m, n: undefined, k: undefined, density: undefined })
          }
          status={note}
        />
        <div className={styles.nkActions}>
          <button type="button" className={ui.button} onClick={() => setImporting(true)} data-testid="particle-nk-import">
            {table ? "Change the n, k table…" : "n, k from refractiveindex.info or a measurement…"}
          </button>
          {table && (
            <button type="button" className={ui.button} onClick={() => edit({ nk: undefined, nk_source: undefined })} data-testid="particle-nk-remove">
              Remove the table
            </button>
          )}
        </div>
        <NkImport
          open={importing}
          setup={setup}
          onClose={() => setImporting(false)}
          onApply={(t) => {
            setImporting(false);
            // the table's index, not one typed before; a particle with no material keeps its density
            edit({ nk: t.nk, nk_source: t.nk_source, n: undefined, k: undefined, ...(custom ? { density } : {}) });
          }}
        />
        <NumberField id={`${prefix}-radius`} label="Radius" value={p.radius} quantity="length" unit="nm" check={positive} onCommit={(v) => edit({ radius: v })} />
        {/* linked to the radius: one sphere. Beside it, since spheres are sold by their diameter (#119) */}
        <NumberField
          id={`${prefix}-diameter`}
          label="Diameter"
          value={2 * p.radius}
          quantity="length"
          unit="nm"
          check={positive}
          onCommit={(v) => edit({ radius: v / 2 })}
          action={onSweep && <FindLimit what="size" testId={`${prefix}-diameter`} onClick={() => onSweep("particle-radius")} />}
        />
        {charged && charge}
      </Fields>
      <Advanced changed={[...(custom ? [`n ${formatNumber(n, 3, true)}`] : []), ...(!charged && p.charge ? [`${p.charge} e`] : [])]}>
        <NumberField
          id={`${prefix}-mass`}
          label="Mass"
          value={sphereMass(p.radius, density) * 1e3}
          quantity="mass"
          unit="fg"
          digits={DERIVED_DIGITS}
          check={positive}
          onCommit={(v) => edit({ radius: radiusFromMass(v / 1e3, density) })}
        />
        {/* the material's n and k, read from its data, show four figures as the line under Material does (#119) */}
        <NumberField
          id={`${prefix}-n`}
          label="Refractive index n"
          value={n}
          quantity="number"
          digits={custom && !table ? undefined : DERIVED_DIGITS}
          check={positive}
          disabled={!custom || Boolean(table)}
          why={locked}
          whyLabel="Why n cannot be typed"
          onCommit={(v) => edit({ n: v })}
        />
        <NumberField
          id={`${prefix}-k`}
          label="Absorption k"
          value={k}
          quantity="number"
          digits={custom && !table ? undefined : DERIVED_DIGITS}
          check={notNegative}
          disabled={!custom || Boolean(table)}
          why={locked}
          whyLabel="Why k cannot be typed"
          onCommit={(v) => edit({ k: v })}
        />
        <NumberField
          id={`${prefix}-density`}
          label="Density"
          value={density}
          quantity="density"
          unit="kg/m³"
          check={positive}
          disabled={!custom}
          why={custom ? undefined : locked}
          whyLabel="Why the density cannot be typed"
          onCommit={(v) => edit({ density: v })}
        />
        {!charged && charge}
      </Advanced>
    </>
  );
}

/**
 * What to see about the particle, in the scene: its radiation pattern, its
 * motion, the trap's axes; and the Radiation tab for the numbers. The same
 * switches as the Show menu and the Play button.
 */
function ParticleViews({ show, onShow, movable, onTab }: { show: ShowOptions; onShow(show: ShowOptions): void; movable: boolean; onTab?(tab: TabId): void }) {
  // icon toggles with a short label; the sentence is the tooltip and the description (#203)
  const items: { key: "pattern" | "motion" | "axes"; icon: IconName; title: string; note: string; disabled?: boolean }[] = [
    { key: "pattern", icon: "pattern", title: "Pattern", note: "Radiation pattern: where it scatters the light, as a surface about it; follows every edit." },
    {
      key: "motion",
      icon: "motion",
      title: "Motion",
      note: movable ? "Motion: its thermal motion in the trap, slowed down, with a trail." : "Motion: no stable trap, nothing to play.",
      disabled: !movable && !show.motion,
    },
    { key: "axes", icon: "axes", title: "Axes", note: "Trap axes: the eigen-axes of the trap through it." },
  ];
  // greyed out with no trap to play: the sentence says why, behind an (i) a tap opens (#223)
  const [why, setWhy] = useState(false);
  const stuck = !movable && !show.motion;
  const whyId = useId();
  return (
    <section className={`${styles.views} ${styles.whyHost}`} aria-label="Show in the scene" data-testid="particle-views">
      <h3 className={styles.viewsTitle}>Show in the scene</h3>
      <div className={styles.toggles}>
        {items.map((it) => (
          <span key={it.key} className={styles.toggleRow}>
            <button
              type="button"
              role="switch"
              className={ui.toggle}
              aria-checked={show[it.key]}
              title={it.note}
              disabled={it.disabled}
              onClick={() => onShow({ ...show, [it.key]: !show[it.key] })}
              data-testid={`particle-show-${it.key}`}
              aria-describedby={it.key === "motion" && stuck ? whyId : undefined}
            >
              <Icon name={it.icon} />
              {it.title}
            </button>
            {it.key === "motion" && stuck && (
              <WhyButton label="Why Motion is greyed out" open={why} onToggle={() => setWhy((o) => !o)} controls={whyId} testId="particle-show-motion-why" />
            )}
          </span>
        ))}
      </div>
      {stuck && (
        <p className={`${ui.why} ${styles.whyNote}`} id={whyId} data-open={why || undefined} data-testid="particle-show-motion-why-note">
          There is no stable trap here, so there is no motion to play.
        </p>
      )}
      {onTab && (
        <button type="button" className={`${ui.button} ${styles.viewsLink}`} onClick={() => onTab("radiation")} data-testid="particle-radiation-tab">
          Radiation plots and collection efficiency
        </button>
      )}
    </section>
  );
}

// ---- environment ----------------------------------------------------------------

const MEDIA: { value: Medium; label: string }[] = [
  { value: "gas", label: "Gas or vacuum" },
  { value: "water", label: "Water" },
  { value: "glycerol", label: "Glycerol" },
  { value: "other", label: "Another liquid" },
];

function EnvironmentEditor({ setup, prefix, onEdit }: EditorProps) {
  const env = environmentOf(setup);
  const edit = (patch: Partial<typeof env>) => onEdit(withEnvironment(setup, patch));
  const medium: Medium = env.liquid ?? "gas";
  // lenses and mirrors computed in a gas only, Paul traps and cavities too: a liquid is not offered with them
  const noLiquid = setup.trap.fields.some((f) => f.kind === "paul" || f.kind === "cavity" || (f.kind === "beam" && f.focus.kind !== "lens"));
  if (env.liquid)
    return (
      <Fields>
        <SelectField<Medium>
          id={`${prefix}-medium`}
          label="Medium"
          value={medium}
          options={MEDIA}
          onChange={(m) => edit(mediumPatch(m, env))}
          note="In a liquid the motion is overdamped: the stiffness and the corner frequency, not the trap frequency, are what is measured."
        />
        {env.liquid === "other" && (
          <NumberField
            id={`${prefix}-viscosity`}
            label="Viscosity"
            value={(env.viscosity ?? 1e-3) * 1e3}
            quantity="number"
            unit=""
            check={positive}
            onCommit={(v) => edit({ viscosity: v / 1e3 })}
            note="In mPa s (water: 1.00 at 20 °C)."
          />
        )}
        {env.liquid === "other" && (
          <NumberField
            id={`${prefix}-liquid_density`}
            label="Liquid density"
            value={env.liquid_density ?? 1000}
            quantity="density"
            unit="kg/m³"
            check={positive}
            onCommit={(v) => edit({ liquid_density: v })}
            note="Buoys the particle under gravity (water: 998 kg/m³ at 20 °C)."
          />
        )}
        <NumberField
          id={`${prefix}-medium_index`}
          label="Medium index"
          value={env.medium_index}
          quantity="number"
          check={(v) => (v > 1 ? null : "A liquid's index is above 1.")}
          onCommit={(v) => edit({ medium_index: v })}
        />
        <NumberField id={`${prefix}-temperature`} label="Temperature" value={env.temperature} quantity="temperature" unit="K" check={positive} onCommit={(v) => edit({ temperature: v })} />
      </Fields>
    );
  return (
    <>
      <Fields>
        <SelectField<Medium>
          id={`${prefix}-medium`}
          label="Medium"
          value={medium}
          options={MEDIA.map((m) => ({ ...m, disabled: m.value !== "gas" && noLiquid }))}
          onChange={(m) => edit(mediumPatch(m, env))}
          why={noLiquid ? "A liquid is computed for ideal lenses alone, without a Paul trap or a cavity." : undefined}
          whyLabel="Why a liquid cannot be chosen"
        />
        <NumberField id={`${prefix}-pressure`} label="Pressure" value={env.pressure} quantity="pressure" unit="mbar" check={notNegative} onCommit={(v) => edit({ pressure: v })} />
        <SelectField
          id={`${prefix}-gas`}
          label="Gas"
          value={env.gas}
          options={(["N2", "He", "air", "H2"] as Gas[]).map((g) => ({ value: g, label: g === "air" ? "Air" : subscript(g) }))}
          onChange={(gas) => edit({ gas })}
        />
        <NumberField id={`${prefix}-temperature`} label="Temperature" value={env.temperature} quantity="temperature" unit="K" check={positive} onCommit={(v) => edit({ temperature: v })} />
      </Fields>
      <Advanced changed={env.medium_index !== 1 ? [`medium index ${formatNumber(env.medium_index, 4, true)}`] : []}>
        <NumberField
          id={`${prefix}-medium_index`}
          label="Medium index"
          value={env.medium_index}
          quantity="number"
          check={(v) => (v >= 1 ? null : "Must be at least 1.")}
          onCommit={(v) => edit({ medium_index: v })}
          note="1 for vacuum or a dilute gas. For a liquid, choose it as the medium: its drag replaces the gas's."
        />
      </Advanced>
    </>
  );
}

// ---- beam -------------------------------------------------------------------------

const POLARISATIONS: { value: string; label: string }[] = [
  { value: "x", label: "Linear x" },
  { value: "y", label: "Linear y" },
  { value: "circular+", label: "Circular +" },
  { value: "circular-", label: "Circular −" },
];

const same = (a: Vec3, b: Vec3) => a.every((c, i) => Math.abs(c - b[i]) < 1e-12);
const opposite = (a: Vec3, b: Vec3) => a.every((c, i) => Math.abs(c + b[i]) < 1e-12);
const flip = (v: Vec3): Vec3 => [v[0] ? -v[0] : 0, v[1] ? -v[1] : 0, v[2] ? -v[2] : 0];

function BeamEditor({ setup, beam, index, prefix, onEdit, result, onSweep }: EditorProps & { beam: BeamField; index: number; result: Result | null; onSweep?(param: string): void }) {
  const edit = (patch: Partial<BeamField>) => onEdit(withField<BeamField>(setup, index, patch));
  const parts = partsOf(setup);
  const beams = setup.trap.fields.map((f, i) => ({ f, i })).filter((b): b is { f: BeamField; i: number } => b.f.kind === "beam");
  const first = beams[0];
  const others = beams.filter((b) => b.i !== index);
  const nameOf = (i: number) => parts.find((p) => p.id === `field:${i}`)?.name ?? "Beam";

  const pol = typeof (beam.polarisation ?? "x") === "string" ? ((beam.polarisation ?? "x") as string) : "custom";
  const direction = directionOf(beam);
  const relation = index === first.i ? "first" : same(direction, directionOf(first.f)) ? "with" : opposite(direction, directionOf(first.f)) ? "against" : "custom";
  // interference is one link between two beams, whichever of them holds it
  const partner = others.find((o) => (beam.coherent_with && o.f.id === beam.coherent_with) || (o.f.coherent_with && o.f.coherent_with === beam.id));
  const setPartner = (value: string) => {
    let next = setup;
    for (const o of others) if (o.f.coherent_with === beam.id) next = withField<BeamField>(next, o.i, { coherent_with: null });
    const target = others.find((o) => String(o.i) === value);
    onEdit(withField<BeamField>(next, index, { coherent_with: target?.f.id ?? null }));
  };
  // the split of a coherent pair that darkens the focus (#79): the engine's, from the latest result
  const dark = partner ? darkFocus(setup, result, index) : null;
  // the whole coherent group's power (#97): editing it scales every beam of the group, keeping their split
  const group = coherentGroups(setup).find((g) => g.includes(index)) ?? [index];
  const groupNames = group.map(nameOf);
  const together = `${groupNames.slice(0, -1).join(", ")} and ${groupNames[groupNames.length - 1]}`;

  const mode = beam.mode ?? {};
  const family = modeLabel(beam) === "Gaussian" ? "gaussian" : (mode.type ?? "lg");
  const [i0, i1] = mode.indices ?? [0, 0];
  const position = positionOf(beam);
  const setPosition = (axis: number, v: number) => edit({ position: position.map((c, i) => (i === axis ? v : c)) as Vec3 });
  const changed = [
    ...(family !== "gaussian" ? [modeLabel(beam)] : []),
    ...(position.some((c) => c !== 0) ? [`focus moved ${formatSI(Math.hypot(...position), "m", 2, true)}`] : []),
    ...(relation === "custom" ? ["own direction"] : []),
  ];

  return (
    <>
      <Fields>
        <NumberField
          id={`${prefix}-power`}
          label="Power"
          value={beam.power}
          quantity="power"
          unit="mW"
          check={notNegative}
          onCommit={(v) => edit({ power: v })}
          action={onSweep && <FindLimit what="power" testId={`${prefix}-power`} onClick={() => onSweep(`beam${index}-power`)} />}
        />
        <NumberField
          id={`${prefix}-wavelength`}
          label="Wavelength"
          value={beam.wavelength}
          quantity="length"
          unit="nm"
          check={positive}
          onCommit={(v) => edit({ wavelength: v })}
          action={onSweep && <FindLimit what="wavelength" testId={`${prefix}-wavelength`} onClick={() => onSweep(`beam${index}-wavelength`)} />}
        />
        <SelectField
          id={`${prefix}-polarisation`}
          label="Polarisation"
          value={pol}
          options={pol === "custom" ? [...POLARISATIONS, { value: "custom", label: "Custom (Jones vector)" }] : POLARISATIONS}
          onChange={(v) => v !== "custom" && edit({ polarisation: v as Polarisation })}
          note={
            // polarisation is in each beam's own frame and carried by its rotation (#71)
            relation === "against"
              ? `In this beam's own frame: its x is the lab's x, its y the lab's −y. So Circular + here turns the other way in the lab from Circular + on ${nameOf(first.i).toLowerCase()}.`
              : relation === "custom"
                ? "In this beam's own frame, turned the shortest way from the lab's z to this beam's direction."
                : null
          }
        />
        {relation !== "first" && (
          <SelectField
            id={`${prefix}-direction`}
            label="Direction"
            value={relation}
            options={[
              { value: "against", label: `Against ${nameOf(first.i).toLowerCase()}` },
              { value: "with", label: `With ${nameOf(first.i).toLowerCase()}` },
              ...(relation === "custom" ? [{ value: "custom" as const, label: "Custom" }] : []),
            ]}
            onChange={(v) => v !== "custom" && edit({ direction: v === "against" ? flip(directionOf(first.f)) : directionOf(first.f) })}
          />
        )}
        {others.length > 0 && (
          <SelectField
            id={`${prefix}-coherent`}
            label="Interferes with"
            value={partner ? String(partner.i) : "none"}
            options={[{ value: "none", label: "Nothing" }, ...others.map((o) => ({ value: String(o.i), label: nameOf(o.i), disabled: !o.f.id }))]}
            onChange={setPartner}
            note={partner ? null : "Beams that do not interfere add their forces."}
          />
        )}
        {partner && (
          <NumberField
            id={`${prefix}-phase`}
            label="Phase"
            value={beam.phase ?? 0}
            quantity="phase"
            unit="π rad"
            onCommit={(v) => edit({ phase: v })}
            // the phase reference (#71): a factor on the beam's own coefficients (optics._group_beam)
            note={
              <>
                Multiplies this beam&apos;s field by e<sup>iφ</sup> at its own focus, in its own frame.
              </>
            }
          />
        )}
        {group.length > 1 && (
          <NumberField
            id={`${prefix}-group-power`}
            label="Coherent power"
            value={groupPower(setup, group)}
            quantity="power"
            unit="mW"
            check={notNegative}
            onCommit={(v) => onEdit(withGroupPower(setup, group, v))}
            note={`${together} together. A new total scales each beam's power, keeping their split.`}
          />
        )}
      </Fields>
      {dark && <DarkenFocus setup={setup} dark={dark} prefix={prefix} onEdit={onEdit} nameOf={nameOf} />}
      <Advanced changed={changed}>
        <SelectField
          id={`${prefix}-mode`}
          label="Mode"
          value={family}
          options={[
            { value: "gaussian", label: "Gaussian" },
            { value: "lg", label: "Laguerre–Gauss" },
            { value: "hg", label: "Hermite–Gauss" },
          ]}
          onChange={(v) => edit({ mode: v === "gaussian" ? { type: "lg", indices: [0, 0] } : { type: v as "lg" | "hg", indices: v === family ? [i0, i1] : [0, 1] } })}
        />
        {family !== "gaussian" && (
          <>
            <NumberField
              id={`${prefix}-mode0`}
              label={family === "lg" ? "Radial index p" : "Index m (x)"}
              value={i0}
              quantity="number"
              check={(v) => whole(v) ?? notNegative(v)}
              onCommit={(v) => edit({ mode: { type: family as "lg" | "hg", indices: [v, i1] } })}
            />
            <NumberField
              id={`${prefix}-mode1`}
              label={family === "lg" ? "Azimuthal index ℓ" : "Index n (y)"}
              value={i1}
              quantity="number"
              check={(v) => whole(v) ?? (family === "hg" ? notNegative(v) : null)}
              onCommit={(v) => edit({ mode: { type: family as "lg" | "hg", indices: [i0, v] } })}
            />
          </>
        )}
        {(["x", "y", "z"] as const).map((axis, a) => (
          <NumberField key={axis} id={`${prefix}-position-${axis}`} label={`Focus ${axis}`} value={position[a]} quantity="length" unit="µm" onCommit={(v) => setPosition(a, v)} />
        ))}
      </Advanced>
    </>
  );
}

/**
 * "Darken the focus" (#79): split a coherent pair's power, at the same total,
 * so the two beams are equally bright at the first beam's focus; where their
 * fields there are antiparallel (a bottle beam) that leaves no light.
 */
function DarkenFocus({ setup, dark, prefix, onEdit, nameOf }: EditorProps & { dark: DarkFocus; nameOf(i: number): string }) {
  const second = nameOf(dark.pair[1]);
  const share = `${formatNumber(100 * dark.split, 4)} % of the pair's power in ${second.toLowerCase()}`;
  const already = Math.abs(dark.now - dark.split) < 5e-4;
  const cancels = dark.residual < 0.01;
  // greyed out once the split is set: the sentence says why, behind an (i) a tap opens (#223)
  const [why, setWhy] = useState(false);
  const noteId = `${prefix}-darken-note`;
  return (
    <div className={styles.darken}>
      <span className={styles.darkenRow}>
        <button
          type="button"
          className={ui.button}
          disabled={already}
          aria-describedby={noteId}
          onClick={() => onEdit(darkened(setup, dark))}
          data-testid={`${prefix}-darken`}
          title="Split the pair's power, at the same total, so the two beams are equally bright at the focus"
        >
          Darken the focus
        </button>
        {already && <WhyButton label="Why Darken the focus is greyed out" open={why} onToggle={() => setWhy((o) => !o)} controls={noteId} testId={`${prefix}-darken-why`} />}
      </span>
      <p className={already ? ui.why : styles.aside} id={noteId} data-open={(already && why) || undefined} data-testid={`${prefix}-darken-note`}>
        {already
          ? cancels
            ? `The focus is dark: ${share}.`
            : `The two beams are equally bright at the focus: ${share}.`
          : cancels
            ? `Sets ${share}, at the same total: the two beams then cancel at the focus.`
            : `Sets ${share}, at the same total, so the two beams are equally bright at the focus.`}
        {!cancels &&
          ` With these phases and polarisations they do not cancel there: the focus keeps ${formatNumber(100 * dark.residual, 3)} % of their two intensities added. Opposite phases and one circular polarisation cancel.`}
      </p>
    </div>
  );
}

// ---- lens ---------------------------------------------------------------------------

/** The aligned asphere a lens becomes: a 5 mm beam fills it (an NA of about 0.63), enough to hold the default sphere. */
export const NEW_ASPHERE: AsphereFocus = { kind: "asphere", lens: "354330-C", beam_diameter: 5e-3, tilt_deg: [0, 0], decentre: [0, 0] };

/**
 * The parabolic mirror a lens becomes: f 3 mm, 18 mm across, its rim above the
 * focus (light from up to 113°), filled by a 10 mm beam; no hole.
 */
export const NEW_MIRROR: MirrorFocus = { kind: "parabolic_mirror", focal_length: 3e-3, rim_radius: 9e-3, hole_radius: 0, beam_diameter: 1e-2 };

/** The focus a beam gets when its optic changes kind; back to an ideal lens keeps about the same cone. */
function switchFocus(kind: string, theta: number): BeamField["focus"] | null {
  if (kind === "asphere") return { ...NEW_ASPHERE };
  if (kind === "parabolic_mirror") return { ...NEW_MIRROR };
  if (kind === "lens") return { kind: "lens", NA: Number(Math.sin(theta).toPrecision(3)) };
  return null;
}

/** A filled objective's Zernike terms (#83), spherical first: the one a tweezer objective has most. */
const ABERRATION_TERMS: { key: keyof Aberration; label: string; short: string }[] = [
  { key: "spherical", label: "Spherical aberration", short: "spherical" },
  { key: "astigmatism_0", label: "Astigmatism 0°", short: "astigmatism 0°" },
  { key: "astigmatism_45", label: "Astigmatism 45°", short: "astigmatism 45°" },
  { key: "coma_x", label: "Coma x", short: "coma x" },
  { key: "coma_y", label: "Coma y", short: "coma y" },
];

type EngineProps = { engine: (() => Engine) | null; recorded: boolean };

function LensEditor({ setup, beam, index, prefix, onEdit, result, engine, recorded }: EditorProps & EngineProps & { beam: BeamField; index: number; result: Result | null }) {
  if (beam.focus.kind === "parabolic_mirror") return <MirrorEditor setup={setup} beam={beam} focus={beam.focus} index={index} prefix={prefix} onEdit={onEdit} result={result} />;
  if (beam.focus.kind === "asphere")
    return <AsphereEditor setup={setup} beam={beam} focus={beam.focus} index={index} prefix={prefix} onEdit={onEdit} result={result} engine={engine} recorded={recorded} />;
  const focus = beam.focus;
  const n = environmentOf(setup).medium_index;
  const order = modeOrder(beam.mode?.type ?? "lg", beam.mode?.indices ?? [0, 0]);
  const edit = (next: BeamField["focus"]) => onEdit(withField<BeamField>(setup, index, { focus: next }));
  // how the paraxial beam meets the far field (#64): OTT's tan θ (default) or the textbook sine
  const mapping = focus.mapping === "sine" ? "sine" : "ott";
  const mapped = mapping === "sine" ? { mapping: "sine" as const } : {};
  // NA, waist and half-angle are one focus (the engine's relation); the setup keeps the one last typed
  const angle =
    focus.NA != null
      ? angleFromNA(focus.NA, n)
      : focus.angle_deg != null
        ? (focus.angle_deg * Math.PI) / 180
        : angleFromWaist(focus.waist!, beam.wavelength, n, order, mapping);
  const na = naFromAngle(angle, n);
  const waist = waistFromAngle(angle, beam.wavelength, n, order, mapping);
  const given = focus.NA != null ? "NA" : focus.waist != null ? "waist" : "half-angle";
  // an objective with its back aperture filled (#61): NA is then the aperture, and the filling sets the focus
  const filling = focus.NA != null ? (focus.filling ?? null) : null;
  // its wavefront error, if any (#83): kept through edits of the NA and the filling
  const aberration = filling != null ? (focus.aberration ?? {}) : {};
  const aberrated = Object.keys(aberration).length ? { aberration } : {};
  const aberrationSummary = ABERRATION_TERMS.filter((t) => aberration[t.key]).map(
    (t) => `${t.short} ${formatNumber(aberration[t.key]!, 3, true)} λ`,
  );
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-kind`}
          label="Type"
          value="lens"
          options={lensKinds(setup, beam)}
          onChange={(kind) => {
            const next = kind !== "lens" && switchFocus(kind, angle);
            if (next) edit(next);
          }}
        />
        <NumberField
          id={`${prefix}-NA`}
          label="NA"
          value={na}
          quantity="number"
          digits={given === "NA" ? undefined : DERIVED_DIGITS}
          check={(v) => (v > 0 && v < n ? null : `Must be between 0 and the medium index (${formatNumber(n, 4, true)}).`)}
          onCommit={(v) => edit(filling != null ? { kind: "lens", NA: v, filling, ...aberrated } : { kind: "lens", NA: v, ...mapped })}
        />
        {filling != null ? (
          <NumberField
            id={`${prefix}-filling`}
            label="Filling"
            value={filling}
            quantity="number"
            check={(v) => (v > 0 && v <= 10 ? null : "Must be between 0 and 10.")}
            onCommit={(v) => edit({ kind: "lens", NA: na, filling: v, ...aberrated })}
            note="The beam's 1/e² radius on the back aperture, over the aperture's radius: below 1 underfilled, above 1 overfilled."
          />
        ) : (
          <NumberField
            id={`${prefix}-waist`}
            label={<>Waist w₀</>}
            value={waist}
            quantity="length"
            unit="µm"
            digits={given === "waist" ? undefined : DERIVED_DIGITS}
            check={positive}
            onCommit={(v) => edit({ kind: "lens", waist: v, ...mapped })}
            note={`Linked to the NA${order ? ` for this mode (order ${order})` : ""}. The setup keeps the ${given}.`}
          />
        )}
      </Fields>
      <Advanced
        changed={[
          ...(given === "half-angle" ? [`half-angle ${formatNumber((angle * 180) / Math.PI, 3, true)}°`] : []),
          ...(filling != null ? [`objective, filling ${formatNumber(filling, 3, true)}`] : []),
          ...(filling == null && mapping === "sine" ? ["sine mapping"] : []),
          ...aberrationSummary,
        ]}
      >
        <SelectField
          id={`${prefix}-model`}
          label="Focus model"
          value={filling != null ? "objective" : mapping === "sine" ? "sine" : "gaussian"}
          options={[
            { value: "gaussian", label: "Gaussian (OTT)" },
            { value: "sine", label: "Gaussian (sine)" },
            { value: "objective", label: "Filled objective" },
          ]}
          onChange={(m) =>
            edit(m === "objective" ? { kind: "lens", NA: na, filling: 1 } : m === "sine" ? { kind: "lens", NA: na, mapping: "sine" } : { kind: "lens", NA: na })
          }
          note={
            filling != null
              ? "An aplanatic objective of this NA, its back aperture filled by the beam; the power is what passes the aperture."
              : mapping === "sine"
                ? "The Gaussian whose angular spectrum reaches 1/e² at this NA, mapped by sin θ as an aplanatic lens does: at small NA its waist is λ / (π NA)."
                : "OTT's Gaussian of this NA (far field mapped by tan θ), as OTT-based papers use it: a little wider than the textbook waist λ / (π NA)."
          }
        />
        {filling == null && (
          // a filling known from the bench, typed in one step (#243): it makes the lens a filled objective of this NA
          <NumberField
            id={`${prefix}-filling`}
            label="Filling"
            value={0}
            quantity="number"
            check={(v) => (v >= 0 && v <= 10 ? null : "Must be between 0 and 10.")}
            onCommit={(v) => edit(v > 0 ? { kind: "lens", NA: na, filling: v } : { kind: "lens", NA: na, ...mapped })}
            note="0: no aperture, a Gaussian of this NA. Type how much the beam fills the objective's back aperture (its 1/e² radius over the aperture's) to make this a filled objective."
          />
        )}
        {filling != null &&
          ABERRATION_TERMS.map((term, i) => (
            <NumberField
              key={term.key}
              id={`${prefix}-aberration-${term.key}`}
              label={term.label}
              value={aberration[term.key] ?? 0}
              quantity="number"
              check={(v) => (Math.abs(v) <= ABERRATION_MAX ? null : `Must be between −${ABERRATION_MAX} and ${ABERRATION_MAX} waves.`)}
              onCommit={(v) => {
                const next = { ...aberration, [term.key]: v };
                if (!v) delete next[term.key];
                edit({ kind: "lens", NA: na, filling, ...(Object.keys(next).length ? { aberration: next } : {}) });
              }}
              note={
                i === 0
                  ? "The objective's wavefront error over its pupil, each term in waves rms (Zernike). 0.07 is the Maréchal limit of a diffraction-limited objective; spherical aberration softens the trap most along the beam (docs/validation/focus.md)."
                  : undefined
              }
            />
          ))}
        <NumberField
          id={`${prefix}-angle`}
          label="Half-angle"
          value={(angle * 180) / Math.PI}
          quantity="angle"
          unit="°"
          digits={given === "half-angle" ? undefined : DERIVED_DIGITS}
          check={(v) => (v > 0 && v <= 90 ? null : "Must be between 0° and 90°.")}
          onCommit={(v) => edit({ kind: "lens", angle_deg: v, ...mapped })}
        />
      </Advanced>
      <p className={styles.aside}>Drawn with its true cone angle. Its distance from the focus is not to scale.</p>
    </>
  );
}

/** The focusing optics; the asphere and the mirror are computed in a gas or vacuum, for a Gaussian beam. */
function lensKinds(setup: Setup, beam: BeamField) {
  const gaussian = (beam.mode?.type ?? "lg") === "lg" && (beam.mode?.indices ?? [0, 0]).every((i) => i === 0);
  const air = environmentOf(setup).medium_index === 1;
  const why = !air ? " (in a gas or vacuum)" : !gaussian ? " (for a Gaussian beam)" : "";
  return [
    { value: "lens", label: "Ideal lens" },
    { value: "asphere", label: `Asphere ${LENSES["354330-C"].name.replace("Thorlabs ", "")}${why}`, disabled: Boolean(why) },
    { value: "parabolic_mirror", label: `Parabolic mirror${why}`, disabled: Boolean(why) },
  ];
}

/** A real lens, ray traced: the beam on it, its tilt and decentre; and what it does to the focus. */
function AsphereEditor({ setup, beam, focus, index, prefix, onEdit, result, engine, recorded }: EditorProps & EngineProps & { beam: BeamField; focus: AsphereFocus; index: number; result: Result | null }) {
  // compare with the aligned lens (#51): the same setup solved with no tilt and no decentre, on its own channel
  const [comparing, setComparing] = useState(false);
  const [why, setWhy] = useState(false);
  const off = misaligned(setup, index);
  // the aligned lens solved from the particle's equilibrium as set, so both describe the same trap (continuation)
  const aligned = useAnswer(alignedSetup(setup, index), engine, recorded, [], comparing && off, "aligned", result?.stable ? result.equilibrium : null);
  const comparison = comparing && off && result && aligned.answer.result ? compare(result, aligned.answer.result) : null;
  const followed = aligned.answer.result?.followed;
  const edit = (patch: Partial<AsphereFocus>) => onEdit(withField<BeamField>(setup, index, { focus: { ...focus, ...patch } }));
  const lens = LENSES[focus.lens ?? "354330-C"];
  const [tx, ty] = focus.tilt_deg ?? [0, 0];
  const [dx, dy] = focus.decentre ?? [0, 0];
  const tilt = (v: number) => (Math.abs(v) <= 20 ? null : "At most 20° either way.");
  const decentre = (v: number) => (Math.abs(v) <= 2.5e-3 ? null : "At most 2.5 mm either way.");
  const theta = asphereHalfAngle(lens, focus.beam_diameter);
  const done = result?.lenses?.find((l) => l.field === index);
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-kind`}
          label="Type"
          value="asphere"
          options={lensKinds(setup, beam)}
          onChange={(kind) => {
            const next = kind !== "asphere" && switchFocus(kind, theta);
            if (next) onEdit(withField<BeamField>(setup, index, { focus: next }));
          }}
          note={`Ray traced: f ${formatSI(lens.efl, "m", 3, true)}, NA ${lens.NA}. The beam's position is where the aligned lens focuses.`}
        />
        <NumberField
          id={`${prefix}-beam_diameter`}
          label="Beam diameter"
          value={focus.beam_diameter}
          quantity="length"
          unit="mm"
          check={(v) => (v > 0 && v <= 0.02 ? null : "Between 0 and 20 mm (1/e² intensity, on the lens).")}
          onCommit={(v) => edit({ beam_diameter: v })}
        />
        <NumberField id={`${prefix}-tilt_x`} label="Tilt about x" value={tx} quantity="angle" unit="°" check={tilt} onCommit={(v) => edit({ tilt_deg: [v, ty] })} />
        <NumberField id={`${prefix}-tilt_y`} label="Tilt about y" value={ty} quantity="angle" unit="°" check={tilt} onCommit={(v) => edit({ tilt_deg: [tx, v] })} />
      </Fields>
      <Advanced changed={dx || dy ? [`decentred ${formatSI(Math.hypot(dx, dy), "m", 3, true)}`] : []}>
        <NumberField id={`${prefix}-decentre_x`} label="Decentre x" value={dx} quantity="length" unit="µm" check={decentre} onCommit={(v) => edit({ decentre: [v, dy] })} />
        <NumberField id={`${prefix}-decentre_y`} label="Decentre y" value={dy} quantity="length" unit="µm" check={decentre} onCommit={(v) => edit({ decentre: [dx, v] })} />
      </Advanced>
      {done && (
        <dl className={styles.readout} data-testid={`${prefix}-readout`}>
          <dt>Focus moved</dt>
          <dd>{formatSI(Math.hypot(...done.focus_shift), "m")}</dd>
          <dt>Clipped by the lens</dt>
          <dd>{formatNumber(100 * done.clipping_loss, 3)} %</dd>
          <dt>Trap axis tilted</dt>
          <dd>{done.trap_axis_tilt_mrad == null ? "—" : `${formatNumber(done.trap_axis_tilt_mrad, 3)} mrad`}</dd>
          <dt>Wavefront error</dt>
          <dd>{formatNumber(done.rms_waves, 3)} waves rms</dd>
        </dl>
      )}
      <div className={`${styles.compare} ${styles.whyHost}`}>
        <span className={styles.toggleRow}>
          <button
            type="button"
            className={ui.button}
            aria-pressed={comparing}
            disabled={!off || !engine}
            aria-describedby={off ? undefined : `${prefix}-compare-why`}
            title={off ? "Solve the same setup with the lens aligned, and show what the tilt and decentre do" : undefined}
            onClick={() => setComparing((c) => !c)}
            data-testid={`${prefix}-compare`}
          >
            {comparing ? "Hide the comparison" : "Compare with the aligned lens"}
          </button>
          {!off && (
            <WhyButton
              label="Why Compare with the aligned lens is greyed out"
              open={why}
              onToggle={() => setWhy((o) => !o)}
              controls={`${prefix}-compare-why`}
              testId={`${prefix}-compare-why`}
            />
          )}
        </span>
        {!off && (
          <p className={`${ui.why} ${styles.whyNote}`} id={`${prefix}-compare-why`} data-open={why || undefined} data-testid={`${prefix}-compare-why-note`}>
            The lens is aligned, with no tilt or decentre: there is nothing to compare it with.
          </p>
        )}
      </div>
      {comparing && off && (
        <dl className={styles.readout} data-testid={`${prefix}-comparison`} data-pending={aligned.pending || undefined}>
          {comparison ? (
            <>
              <dt>Particle moved</dt>
              <dd>{formatSI(Math.hypot(...comparison.shift), "m")}</dd>
              {followed?.jumped && (
                <>
                  <dt>Note</dt>
                  <dd>the trap vanishes as the lens aligns: another trap is compared</dd>
                </>
              )}
              <dt>by x, y, z</dt>
              <dd>{comparison.shift.map((v) => formatSI(v, "m", 2)).join(", ")}</dd>
              {comparison.modes.map((m) => (
                <Fragment key={m.name}>
                  <dt>f{m.name} against aligned</dt>
                  <dd>
                    {m.change == null ? "—" : `${m.change >= 0 ? "+" : "−"}${formatNumber(Math.abs(100 * m.change), 3)} %`}
                    {m.aligned != null && ` (${formatSI(m.aligned, "Hz", 3)})`}
                  </dd>
                </Fragment>
              ))}
            </>
          ) : (
            <>
              <dt>Aligned lens</dt>
              <dd>
                {!result?.stable ? "the lens as set holds no stable trap" : aligned.pending || !aligned.answer.result ? "solving…" : "the aligned lens holds no stable trap"}
              </dd>
            </>
          )}
        </dl>
      )}
      <p className={styles.aside}>Drawn at its true size and distance, with its tilt and decentre.</p>
    </>
  );
}

/** A parabolic mirror: its focal length, rim and hole, the beam on it; and how much of the beam it reflects. */
function MirrorEditor({ setup, beam, focus, index, prefix, onEdit, result }: EditorProps & { beam: BeamField; focus: MirrorFocus; index: number; result: Result | null }) {
  const edit = (patch: Partial<MirrorFocus>) => onEdit(withField<BeamField>(setup, index, { focus: { ...focus, ...patch } }));
  const [aHole, aRim] = mirrorAngles(focus);
  const deg = (a: number) => `${formatNumber((a * 180) / Math.PI, 4, true)}°`;
  const hole = focus.hole_radius ?? 0;
  const done = result?.mirrors?.find((m) => m.field === index);
  const upTo100mm = (v: number) => (v > 0 && v <= 0.1 ? null : "Between 0 and 100 mm.");
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-kind`}
          label="Type"
          value="parabolic_mirror"
          options={lensKinds(setup, beam)}
          onChange={(kind) => {
            const next = kind !== "parabolic_mirror" && switchFocus(kind, mirrorHalfAngle(focus));
            if (next) onEdit(withField<BeamField>(setup, index, { focus: next }));
          }}
          note="The collimated beam comes down around the focus and the mirror sends it back up to it. The beam's position is the focus."
        />
        <NumberField id={`${prefix}-focal_length`} label="Focal length" value={focus.focal_length} quantity="length" unit="mm" check={upTo100mm} onCommit={(v) => edit({ focal_length: v })} />
        <NumberField
          id={`${prefix}-rim_radius`}
          label="Rim radius"
          value={focus.rim_radius}
          quantity="length"
          unit="mm"
          check={(v) => upTo100mm(v) ?? (v > hole ? null : "Must be larger than the hole.")}
          onCommit={(v) => edit({ rim_radius: v })}
          note={`Light from up to ${deg(aRim)} off the axis${aRim > Math.PI / 2 ? ": the rim is above the focus (a deep mirror)" : ""}.`}
        />
        <NumberField
          id={`${prefix}-beam_diameter`}
          label="Beam diameter"
          value={focus.beam_diameter}
          quantity="length"
          unit="mm"
          check={(v) => (v > 0 && v <= 0.1 ? null : "Between 0 and 100 mm (1/e² intensity).")}
          onCommit={(v) => edit({ beam_diameter: v })}
        />
      </Fields>
      <Advanced changed={hole ? [`hole ${formatSI(hole, "m", 3, true)}`] : []}>
        <NumberField
          id={`${prefix}-hole_radius`}
          label="Hole radius"
          value={hole}
          quantity="length"
          unit="mm"
          check={(v) => (v >= 0 && v < focus.rim_radius ? null : "From 0 up to the rim radius.")}
          onCommit={(v) => edit({ hole_radius: v })}
          note={hole ? `No light from within ${deg(aHole)} of the axis.` : "A central hole, for the light to leave or the particle to be loaded."}
        />
      </Advanced>
      <dl className={styles.readout} data-testid={`${prefix}-readout`}>
        <dt>Reflected to the focus</dt>
        <dd>{formatNumber(100 * (done?.reflected ?? mirrorReflected(focus)), 3)} %</dd>
        <dt>Light from</dt>
        <dd>
          {hole ? `${deg(aHole)} to ` : "the axis to "}
          {deg(aRim)}
        </dd>
      </dl>
      <p className={styles.aside}>Drawn at its true size, around the focus. Geometric optics on the mirror: no diffraction at its rim or hole.</p>
    </>
  );
}

// ---- Paul trap ------------------------------------------------------------------------

function PaulEditor({ setup, paul, index, prefix, onEdit }: EditorProps & { paul: PaulField; index: number }) {
  const edit = (patch: Partial<PaulField>) => onEdit(withField<PaulField>(setup, index, patch));
  const factors = { radial: 1, axial: 1, ...paul.geometry_factors };
  const linear = paul.geometry === "linear";
  // a linear trap's radial factor: worked out by the engine from its rods, or entered
  const rods = linear && paul.rod_radius != null;
  const changed = [
    ...(paulAxisOf(paul) !== "z" ? [`along ${paulAxisOf(paul)}`] : []),
    ...(paul.dc_voltage ? [`DC ${formatSI(paul.dc_voltage, "V", 3, true)}`] : []),
    ...(rods ? [`rods ${formatSI(paul.rod_radius!, "m", 3, true)}`] : factors.radial !== 1 ? [`radial factor ${formatNumber(factors.radial, 3, true)}`] : []),
    ...(linear && factors.axial !== 1 ? [`axial factor ${formatNumber(factors.axial, 3, true)}`] : []),
  ];
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-geometry`}
          label="Geometry"
          value={paul.geometry}
          options={[
            { value: "linear", label: "Linear (four rods)" },
            { value: "ring", label: "Ring" },
          ]}
          onChange={(geometry) => edit({ geometry })}
        />
        <NumberField id={`${prefix}-rf_voltage`} label="RF voltage" value={paul.rf_voltage} quantity="voltage" unit="V" check={notNegative} onCommit={(v) => edit({ rf_voltage: v })} />
        <NumberField id={`${prefix}-rf_frequency`} label="RF frequency" value={paul.rf_frequency} quantity="frequency" unit="kHz" check={positive} onCommit={(v) => edit({ rf_frequency: v })} />
        <NumberField id={`${prefix}-r0`} label={<>Radius r₀</>} value={paul.r0} quantity="length" unit="mm" check={positive} onCommit={(v) => edit({ r0: v })} />
        <NumberField id={`${prefix}-z0`} label={<>Half-length z₀{paulAxisOf(paul) === "z" ? "" : ` (along ${paulAxisOf(paul)})`}</>} value={paul.z0} quantity="length" unit="mm" check={positive} onCommit={(v) => edit({ z0: v })} />
        {linear && <NumberField id={`${prefix}-endcap_voltage`} label="End-cap voltage" value={paul.endcap_voltage ?? 0} quantity="voltage" unit="V" onCommit={(v) => edit({ endcap_voltage: v })} />}
      </Fields>
      <Advanced changed={changed}>
        <SelectField
          id={`${prefix}-axis`}
          label="Trap axis"
          value={paulAxisOf(paul)}
          options={[
            { value: "z", label: "Along z (the beam)" },
            { value: "y", label: "Along y (vertical)" },
            { value: "x", label: "Along x" },
          ]}
          onChange={(axis) => edit({ axis })}
          note={linear ? "The rods and end caps lie along this axis; the RF pair is on x, or on z when the axis is x." : "The ring's axis and its end caps lie along this axis."}
        />
        <NumberField id={`${prefix}-dc_voltage`} label="DC voltage" value={paul.dc_voltage ?? 0} quantity="voltage" unit="V" onCommit={(v) => edit({ dc_voltage: v })} />
        {linear && (
          <SelectField
            id={`${prefix}-radial-from`}
            label="Radial factor"
            value={rods ? "rods" : "input"}
            options={[
              { value: "rods", label: "From the rods' radius" },
              { value: "input", label: "A number" },
            ]}
            // rods the size the drawing shows (0.3 r0) to start with
            onChange={(from) =>
              // the rods' factor replaces an entered one: back to 1, so the engine has none to ignore
              edit(from === "rods" ? { rod_radius: 0.3 * paul.r0, geometry_factors: { ...factors, radial: 1 } } : { rod_radius: null })
            }
          />
        )}
        {rods ? (
          // keyed: the two fields share a place, and each keeps its own unit
          <NumberField
            key="rod_radius"
            id={`${prefix}-rod_radius`}
            label="Rod radius"
            value={paul.rod_radius!}
            quantity="length"
            unit="mm"
            check={(v) => (v <= 0 ? "Must be greater than 0." : v > MAX_ROD_RATIO * paul.r0 ? `At most ${MAX_ROD_RATIO} r₀: larger rods all but touch.` : null)}
            onCommit={(v) => edit({ rod_radius: v })}
            note="Round rods, their surfaces r₀ from the axis. The engine works out the radial factor η from them: 1 for ideal hyperbolic electrodes, less for thin rods. Mathieu q shows it."
          />
        ) : (
          <NumberField
            key="factor-radial"
            id={`${prefix}-factor-radial`}
            label="Geometry factor, radial"
            value={factors.radial}
            quantity="number"
            check={positive}
            onCommit={(v) => edit({ geometry_factors: { ...factors, radial: v } })}
          />
        )}
        {linear && (
          <NumberField
            id={`${prefix}-factor-axial`}
            label="Geometry factor, axial"
            value={factors.axial}
            quantity="number"
            check={positive}
            onCommit={(v) => edit({ geometry_factors: { ...factors, axial: v } })}
          />
        )}
      </Advanced>
    </>
  );
}

// ---- cavity (#120) --------------------------------------------------------------------

const CAVITY_AXES: { value: string; label: string; unit: Vec3 }[] = [
  { value: "x", label: "Along x", unit: [1, 0, 0] },
  { value: "y", label: "Along y (vertical)", unit: [0, 1, 0] },
  { value: "z", label: "Along z", unit: [0, 0, 1] },
];

function CavityEditor({ setup, cavity, index, prefix, onEdit }: EditorProps & { cavity: CavityField; index: number }) {
  const edit = (patch: Partial<CavityField>) => onEdit(withField<CavityField>(setup, index, patch));
  const beams = partsOf(setup).filter((p) => p.kind === "beam" && (setup.trap.fields[p.index!] as BeamField).id);
  const direction = cavity.direction ?? [1, 0, 0];
  const size = Math.hypot(...direction);
  const axis = CAVITY_AXES.find((a) => a.unit.every((c, i) => Math.abs(c - direction[i] / size) < 1e-9));
  const place = cavityPlace(cavity);
  const phase = cavity.phase ?? Math.PI / 2;
  const byLinewidth = cavity.linewidth != null;
  const kappa = cavityLinewidth(cavity);
  const changed = [
    ...(axis?.value !== "x" ? [axis ? `along ${axis.value}` : "tilted axis"] : []),
    ...(place === "between" ? [`phase ${formatNumber(phase, 3, true)} rad`] : []),
    ...(byLinewidth ? ["by linewidth"] : []),
  ];
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-driven_by`}
          label="Driven by"
          value={cavity.driven_by}
          options={beams.map((p) => ({ value: (setup.trap.fields[p.index!] as BeamField).id!, label: p.name }))}
          onChange={(driven_by) => edit({ driven_by })}
          note="The beam whose light the particle scatters into the cavity."
        />
        <NumberField
          id={`${prefix}-detuning`}
          label="Detuning Δ/2π"
          value={cavity.detuning}
          quantity="frequency"
          unit="kHz"
          onCommit={(v) => edit({ detuning: v })}
          note="The laser less the cavity's resonance: below it (negative) cools the motion, above it heats."
        />
        <SelectField
          id={`${prefix}-place`}
          label="Particle at"
          value={place}
          options={[
            { value: "node", label: "A node (couples motion along the cavity)" },
            { value: "antinode", label: "An antinode (couples motion along the beam)" },
            ...(place === "between" ? [{ value: "between", label: "Between (set the phase)" }] : []),
          ]}
          onChange={(v) => edit({ phase: v === "antinode" ? 0 : Math.PI / 2 })}
        />
        {byLinewidth ? (
          <NumberField id={`${prefix}-linewidth`} label="Linewidth κ/2π" value={cavity.linewidth!} quantity="frequency" unit="kHz" check={positive} onCommit={(v) => edit({ linewidth: v })} />
        ) : (
          <NumberField
            id={`${prefix}-finesse`}
            label="Finesse"
            value={cavity.finesse ?? 1}
            quantity="number"
            check={(v) => (v >= 1 ? null : "Must be at least 1.")}
            onCommit={(v) => edit({ finesse: v })}
            note={`Linewidth κ/2π = ${formatSI(kappa, "Hz", 3, true)}.`}
          />
        )}
        <NumberField id={`${prefix}-length`} label="Length" value={cavity.length} quantity="length" unit="mm" check={positive} onCommit={(v) => edit({ length: v })} />
        <NumberField id={`${prefix}-waist`} label="Mode waist" value={cavity.waist} quantity="length" unit="µm" check={positive} onCommit={(v) => edit({ waist: v })} />
      </Fields>
      <Advanced changed={changed}>
        <SelectField
          id={`${prefix}-axis`}
          label="Cavity axis"
          value={axis?.value ?? "custom"}
          options={[...CAVITY_AXES.map(({ value, label }) => ({ value, label })), ...(axis ? [] : [{ value: "custom", label: "Tilted" }])]}
          onChange={(v) => {
            const a = CAVITY_AXES.find((o) => o.value === v);
            if (a) edit({ direction: [...a.unit] });
          }}
          note="Across the beam: along the beam, the beam would drive the cavity itself."
        />
        <SelectField
          id={`${prefix}-width-by`}
          label="Width given by"
          value={byLinewidth ? "linewidth" : "finesse"}
          options={[
            { value: "finesse", label: "Finesse" },
            { value: "linewidth", label: "Linewidth" },
          ]}
          onChange={(v) => edit(v === "linewidth" ? { linewidth: kappa, finesse: null } : { finesse: 299792458 / (2 * cavity.length) / kappa, linewidth: null })}
        />
        <NumberField
          id={`${prefix}-phase`}
          label="Phase at the particle"
          value={phase}
          quantity="phase"
          unit="π rad"
          onCommit={(v) => edit({ phase: v })}
          note="The standing wave is cos(k s + phase) along the axis: π/2 puts a node at the cavity's position, 0 an antinode."
        />
      </Advanced>
    </>
  );
}

// ---- gravity --------------------------------------------------------------------------

const DIRECTIONS: { value: string; label: string; unit: Vec3 }[] = [
  { value: "down", label: "Down (−y)", unit: [0, -1, 0] },
  { value: "+z", label: "Along the beam (+z)", unit: [0, 0, 1] },
  { value: "-z", label: "Against the beam (−z)", unit: [0, 0, -1] },
];

function GravityEditor({ setup, gravity, index, prefix, onEdit }: EditorProps & { gravity: GravityField; index: number }) {
  const g = gravityOf(gravity);
  const size = Math.hypot(...g);
  const along = DIRECTIONS.find((d) => size > 0 && d.unit.every((c, i) => Math.abs(c - g[i] / size) < 1e-9));
  const edit = (next: Vec3) => onEdit(withField<Field>(setup, index, { g: next } as Partial<GravityField>));
  const scaled = (unit: Vec3, s: number): Vec3 => [unit[0] * s || 0, unit[1] * s || 0, unit[2] * s || 0];
  return (
    <>
      <Fields>
        <SelectField
          id={`${prefix}-direction`}
          label="Direction"
          value={along?.value ?? "custom"}
          options={[...DIRECTIONS.map(({ value, label }) => ({ value, label })), ...(along ? [] : [{ value: "custom", label: "Custom" }])]}
          onChange={(v) => {
            const d = DIRECTIONS.find((o) => o.value === v);
            if (d) edit(scaled(d.unit, size || 9.81));
          }}
          note="y is up; z is the first beam's axis."
        />
      </Fields>
      <Advanced changed={Math.abs(size - 9.81) > 1e-9 ? [`${formatNumber(size, 3, true)} m/s²`] : []}>
        <NumberField
          id={`${prefix}-g`}
          label="Acceleration"
          value={size}
          quantity="acceleration"
          unit="m/s²"
          check={notNegative}
          onCommit={(v) => edit(scaled(along?.unit ?? (size > 0 ? (g.map((c) => c / size) as Vec3) : [0, -1, 0]), v))}
        />
      </Advanced>
    </>
  );
}
