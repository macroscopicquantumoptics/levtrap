/**
 * The Sweep tab's model: which inputs of a setup can be swept, which numbers
 * can be read off each result, and the values to try. Pure; sweep.test.ts.
 */
import type { BeamField, PaulField, Result, Setup, Vec3, Want } from "../../engine/types.ts";
import type { Quantity } from "../../lib/units.ts";
import { angleFromWaist, modeOrder, naFromAngle } from "../../lib/linked.ts";
import { formatNumber } from "../../lib/format.ts";
import { getMaterial } from "../../engine/materials.ts";
import { shownFrequency } from "../answer.ts";
import { directionOf, environmentOf, partsOf, positionOf, withEnvironment, withField, withParticle } from "../model.ts";
import { atTrapNA, informationAgainstNA, LENS_DIRECTIONS, type LensDirection } from "./data.ts";

export interface SweepParam {
  id: string;
  /** "Beam 1 · power" */
  label: string;
  quantity: Quantity;
  /** the unit its fields start in */
  unit: string;
  /** SI */
  get(setup: Setup): number;
  set(setup: Setup, value: number): Setup;
  /** its default range spans decades (×1/10 to ×10); log spacing then starts on (logByDefault, #72) */
  log: boolean;
  /** a sentence when a value cannot be used */
  check(value: number): string | null;
  /**
   * The same as `set`, in Python, for "Copy as Python" (#120): statements that
   * put the value `v` into `s`, a copy of the setup as a dict.
   * files/sweepPython.test.ts runs each against `set`.
   */
  python: string[];
}

/** The Python that names a field of the setup: s["trap"]["fields"][2]. */
export const pyField = (index: number) => `s["trap"]["fields"][${index}]`;

const positive = (v: number) => (v > 0 ? null : "Must be greater than 0.");

/**
 * The beams that interfere, grouped, as indices into trap.fields: beams
 * joined by `coherent_with`, directly or through others
 * (`levtrap.optics.coherent_groups`); groups in setup order.
 */
export function coherentGroups(setup: Setup): number[][] {
  const index = setup.trap.fields.flatMap((f, i) => (f.kind === "beam" ? [i] : []));
  const beams = index.map((i) => setup.trap.fields[i] as BeamField);
  const parent = beams.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const ids = new Map(beams.flatMap((b, i) => (b.id != null ? [[b.id, i] as const] : [])));
  beams.forEach((b, i) => {
    const other = b.coherent_with != null ? ids.get(b.coherent_with) : undefined;
    if (other !== undefined) {
      const [a, c] = [root(i), root(other)];
      parent[Math.max(a, c)] = Math.min(a, c);
    }
  });
  const groups = new Map<number, number[]>();
  beams.forEach((_, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), index[i]]));
  return [...groups.values()];
}

/** The power of a coherent pair, split at a fixed total: `fraction` of it in the second beam (#79). */
export function withSplit(setup: Setup, [first, second]: readonly [number, number], fraction: number): Setup {
  const power = (i: number) => (setup.trap.fields[i] as BeamField).power;
  const total = power(first) + power(second);
  const s = withField<BeamField>(setup, first, { power: (1 - fraction) * total });
  return withField<BeamField>(s, second, { power: fraction * total });
}

/** The total power of a group of beams (indices into trap.fields), e.g. a coherent group [W] (#97). */
export function groupPower(setup: Setup, group: readonly number[]): number {
  return group.reduce((sum, i) => sum + (setup.trap.fields[i] as BeamField).power, 0);
}

/**
 * A group's beams scaled to a new total power, keeping their split (#97).
 * A group with no power yet gets the total split evenly.
 */
export function withGroupPower(setup: Setup, group: readonly number[], total: number): Setup {
  const now = groupPower(setup, group);
  return group.reduce(
    (s, i) => withField<BeamField>(s, i, { power: now > 0 ? (total * (setup.trap.fields[i] as BeamField).power) / now : total / group.length }),
    setup,
  );
}

/** The fraction of a coherent pair's power in its second beam; NaN when the pair has none. */
export function splitOf(setup: Setup, [first, second]: readonly [number, number]): number {
  const [a, b] = [first, second].map((i) => (setup.trap.fields[i] as BeamField).power);
  return a + b > 0 ? b / (a + b) : Number.NaN;
}

/**
 * The particle's refractive index as the engine takes it (#120): the n typed,
 * or its material's at the first beam's wavelength (levtrap.solve
 * resolve_particle). NaN without a beam, or where the material has no data.
 */
export function particleIndex(setup: Setup): number {
  const p = setup.particle;
  if (p.n != null) return p.n;
  const beam = setup.trap.fields.find((f): f is BeamField => f.kind === "beam");
  if (!beam || !p.material) return Number.NaN;
  const m = getMaterial(p.material, beam.wavelength);
  return m.valid ? m.n : Number.NaN;
}

/** The particle's density [kg/m³]: the one typed, or its material's. */
export function particleDensity(setup: Setup): number {
  const p = setup.particle;
  return p.density ?? (p.material ? getMaterial(p.material, 1.064e-6).density : Number.NaN);
}

/** The inputs of this setup worth sweeping, in the order of its parts. */
export function sweepParams(setup: Setup): SweepParam[] {
  const out: SweepParam[] = [];
  const parts = partsOf(setup);
  const name = (id: string) => parts.find((p) => p.id === id)?.name ?? id;
  const n = environmentOf(setup).medium_index;
  setup.trap.fields.forEach((f, index) => {
    if (f.kind === "beam") {
      const beam = name(`field:${index}`);
      const at = (patch: Partial<BeamField>) => (s: Setup) => withField<BeamField>(s, index, patch);
      out.push({
        id: `beam${index}-power`,
        label: `${beam} · power`,
        quantity: "power",
        unit: "mW",
        get: (s) => (s.trap.fields[index] as BeamField).power,
        set: (s, v) => at({ power: v })(s),
        log: false,
        check: positive,
        python: [`${pyField(index)}["power"] = v`],
      });
      out.push({
        id: `beam${index}-wavelength`,
        label: `${beam} · wavelength`,
        quantity: "length",
        unit: "nm",
        get: (s) => (s.trap.fields[index] as BeamField).wavelength,
        set: (s, v) => at({ wavelength: v })(s),
        log: false,
        check: positive,
        python: [`${pyField(index)}["wavelength"] = v`],
      });
      const focus = f.focus;
      if (focus.kind === "parabolic_mirror") {
        // a parabolic mirror (E3): its size, its hole and the beam on it
        const mirrorName = name(`lens:${index}`);
        type M = typeof focus;
        const of = (s: Setup) => (s.trap.fields[index] as BeamField).focus as M;
        const mirror = (key: "beam_diameter" | "focal_length" | "rim_radius" | "hole_radius", label: string): SweepParam => ({
          id: `lens${index}-${key}`,
          label: `${mirrorName} · ${label}`,
          quantity: "length",
          unit: "mm",
          get: (s) => of(s)[key] ?? 0,
          set: (s, v) => withField<BeamField>(s, index, { focus: { ...of(s), [key]: v } }),
          log: false,
          check: key === "hole_radius" ? (v) => (v >= 0 ? null : "Must be 0 or more.") : (v) => (v > 0 && v <= 0.1 ? null : "Between 0 and 100 mm."),
          python: [`${pyField(index)}["focus"]["${key}"] = v`],
        });
        out.push(mirror("beam_diameter", "beam diameter"), mirror("focal_length", "focal length"), mirror("rim_radius", "rim radius"), mirror("hole_radius", "hole radius"));
        return;
      }
      if (focus.kind === "asphere") {
        // a real lens: its beam diameter and its tilts (E1)
        const lensName = name(`lens:${index}`);
        const asphere = (patch: Record<string, unknown>) => (s: Setup) => {
          const b = s.trap.fields[index] as BeamField;
          return withField<BeamField>(s, index, { focus: { ...(b.focus as typeof focus), ...patch } });
        };
        const tilt = (s: Setup) => ((s.trap.fields[index] as BeamField).focus as typeof focus).tilt_deg ?? [0, 0];
        const within20 = (v: number) => (Math.abs(v) <= 20 ? null : "At most 20° either way.");
        out.push({
          id: `lens${index}-beam_diameter`,
          label: `${lensName} · beam diameter`,
          quantity: "length",
          unit: "mm",
          get: (s) => ((s.trap.fields[index] as BeamField).focus as typeof focus).beam_diameter,
          set: (s, v) => asphere({ beam_diameter: v })(s),
          log: false,
          check: (v) => (v > 0 && v <= 0.02 ? null : "Between 0 and 20 mm."),
          python: [`${pyField(index)}["focus"]["beam_diameter"] = v`],
        });
        const pyTilt = (axis: 0 | 1) => [
          `focus = ${pyField(index)}["focus"]`,
          `tilt = focus.get("tilt_deg", [0, 0])`,
          axis === 0 ? `focus["tilt_deg"] = [v, tilt[1]]` : `focus["tilt_deg"] = [tilt[0], v]`,
        ];
        out.push({ id: `lens${index}-tilt_x`, label: `${lensName} · tilt about x`, quantity: "angle", unit: "°", get: (s) => tilt(s)[0], set: (s, v) => asphere({ tilt_deg: [v, tilt(s)[1]] })(s), log: false, check: within20, python: pyTilt(0) });
        out.push({ id: `lens${index}-tilt_y`, label: `${lensName} · tilt about y`, quantity: "angle", unit: "°", get: (s) => tilt(s)[1], set: (s, v) => asphere({ tilt_deg: [tilt(s)[0], v] })(s), log: false, check: within20, python: pyTilt(1) });
        return;
      }
      // an ideal lens (#72): the sweep varies its NA and keeps the rest of the lens model
      // (its mapping, #64, and its filling, #61); a lens given by waist or half-angle
      // starts from the NA of that same focus and becomes an NA lens
      out.push({
        id: `lens${index}-NA`,
        label: `${name(`lens:${index}`)} · NA`,
        quantity: "number",
        unit: "",
        get: (s) => idealNA(s.trap.fields[index] as BeamField, environmentOf(s).medium_index),
        set: (s, v) => {
          // drop only the other ways of giving the focus (one of NA, waist, angle_deg)
          const given = new Set(["NA", "waist", "angle_deg"]);
          const rest = Object.fromEntries(Object.entries((s.trap.fields[index] as BeamField).focus).filter(([k]) => !given.has(k)));
          return at({ focus: { ...rest, kind: "lens", NA: v } as BeamField["focus"] })(s);
        },
        log: false,
        check: (v) => (v > 0 && v < n ? null : `Must be between 0 and the medium index (${n}).`),
        python: [
          `focus = ${pyField(index)}["focus"]`,
          "# an NA lens: drop the other ways of giving the focus, keep its mapping and filling",
          `for key in ("NA", "waist", "angle_deg"):`,
          "    focus.pop(key, None)",
          `focus["kind"] = "lens"`,
          `focus["NA"] = v`,
        ],
      });
    } else if (f.kind === "paul") {
      const trap = name(`field:${index}`);
      const at = (patch: Partial<PaulField>) => (s: Setup) => withField<PaulField>(s, index, patch);
      const get = (key: "rf_voltage" | "rf_frequency" | "endcap_voltage" | "dc_voltage") => (s: Setup) => (s.trap.fields[index] as PaulField)[key] ?? 0;
      const py = (key: string) => [`${pyField(index)}["${key}"] = v`];
      out.push({ id: `paul${index}-rf_voltage`, label: `${trap} · RF voltage`, quantity: "voltage", unit: "V", get: get("rf_voltage"), set: (s, v) => at({ rf_voltage: v })(s), python: py("rf_voltage"), log: false, check: positive });
      out.push({ id: `paul${index}-rf_frequency`, label: `${trap} · RF frequency`, quantity: "frequency", unit: "kHz", get: get("rf_frequency"), set: (s, v) => at({ rf_frequency: v })(s), python: py("rf_frequency"), log: true, check: positive });
      if (f.geometry === "linear") {
        out.push({ id: `paul${index}-endcap_voltage`, label: `${trap} · end-cap voltage`, quantity: "voltage", unit: "V", get: get("endcap_voltage"), set: (s, v) => at({ endcap_voltage: v })(s), python: py("endcap_voltage"), log: false, check: () => null });
      }
      out.push({ id: `paul${index}-dc_voltage`, label: `${trap} · DC voltage`, quantity: "voltage", unit: "V", get: get("dc_voltage"), set: (s, v) => at({ dc_voltage: v })(s), python: py("dc_voltage"), log: false, check: () => null });
    }
  });
  // what decides how two coherent beams interfere (#79): the phase of each beam of a group but its
  // first (only differences of phase matter), and the split of a pair at a fixed total power
  for (const group of coherentGroups(setup)) {
    if (group.length < 2) continue;
    for (const index of group.slice(1)) {
      out.push({
        id: `beam${index}-phase`,
        label: `${name(`field:${index}`)} · phase`,
        quantity: "phase",
        unit: "π rad",
        get: (s) => (s.trap.fields[index] as BeamField).phase ?? 0,
        set: (s, v) => withField<BeamField>(s, index, { phase: v }),
        log: false,
        check: (v) => (Number.isFinite(v) ? null : "Must be a number."),
        python: [`${pyField(index)}["phase"] = v`],
      });
    }
    if (group.length === 2) {
      const pair = [group[0], group[1]] as const;
      out.push({
        id: `pair${pair[0]}-${pair[1]}-split`,
        label: `${name(`field:${pair[1]}`)} · share of the pair's power`,
        quantity: "number",
        unit: "",
        get: (s) => splitOf(s, pair),
        set: (s, v) => withSplit(s, pair, v),
        log: false,
        check: (v) => (v >= 0 && v <= 1 ? null : "A fraction from 0 to 1."),
        python: [
          `first, second = ${pyField(pair[0])}, ${pyField(pair[1])}`,
          `total = first["power"] + second["power"]`,
          "# the same total, a share v of it in the second beam",
          `first["power"], second["power"] = (1 - v) * total, v * total`,
        ],
      });
    }
  }
  out.push({
    id: "particle-radius",
    label: "Particle · radius",
    quantity: "length",
    unit: "nm",
    get: (s) => s.particle.radius,
    set: (s, v) => withParticle(s, { radius: v }),
    log: true,
    check: positive,
    python: [`s["particle"]["radius"] = v`],
  });
  // the particle's index, where light acts on it (#120): a material's n at the beam's wavelength,
  // swept as a typed n that keeps the material's k and density. Offered only where the material
  // has data there (without it the setup has no n to start from), and, for a material, where all
  // beams have one wavelength: one typed n would replace its n at each of two colours
  const colours = new Set(setup.trap.fields.flatMap((f) => (f.kind === "beam" ? [f.wavelength] : [])));
  if (!Number.isNaN(particleIndex(setup)) && colours.size > 0 && (setup.particle.n != null || colours.size === 1)) {
    out.push({
      id: "particle-n",
      label: "Particle · refractive index",
      quantity: "number",
      unit: "",
      get: particleIndex,
      set: (s, v) => withParticle(s, { n: v }),
      log: false,
      check: positive,
      python: [`s["particle"]["n"] = v`],
    });
  }
  // its density, for any trap: the mass it gives sets every frequency (#120)
  out.push({
    id: "particle-density",
    label: "Particle · density",
    quantity: "density",
    unit: "kg/m³",
    get: particleDensity,
    set: (s, v) => withParticle(s, { density: v }),
    log: false,
    check: positive,
    python: [`s["particle"]["density"] = v`],
  });
  if (setup.trap.fields.some((f) => f.kind === "paul")) {
    out.push({
      id: "particle-charge",
      label: "Particle · charge",
      quantity: "charge",
      unit: "e",
      get: (s) => s.particle.charge ?? 0,
      set: (s, v) => withParticle(s, { charge: Math.round(v) }),
      log: false,
      check: positive,
      // a whole number of charges, rounded half up as the page does (Python's round() rounds half to even)
      python: [`s["particle"]["charge"] = math.floor(v + 0.5)`],
    });
  }
  // no gas pressure in a liquid (#144)
  if (!environmentOf(setup).liquid)
    out.push({
    id: "environment-pressure",
    label: "Environment · pressure",
    quantity: "pressure",
    unit: "mbar",
    get: (s) => environmentOf(s).pressure,
    set: (s, v) => withEnvironment(s, { pressure: v }),
    log: true,
    check: positive,
    python: [`s.setdefault("environment", {})["pressure"] = v`],
  });
  out.push({
    id: "environment-temperature",
    label: "Environment · temperature",
    quantity: "temperature",
    unit: "K",
    get: (s) => environmentOf(s).temperature,
    set: (s, v) => withEnvironment(s, { temperature: v }),
    log: false,
    check: positive,
    python: [`s.setdefault("environment", {})["temperature"] = v`],
  });
  return out;
}

export interface SweepOutput {
  id: string;
  label: string;
  /** SI unit of the values, "" for a pure number */
  unit: string;
  /** a pure number's unit, written k_{B}T (lib/notation.ts): the axis, the title and the CSV's column say it (#119) */
  display?: string;
  /** one value per series (by name); null where there is none */
  read(result: Result, setup: Setup): { name: string; value: number | null }[];
  /** the blocks each solve must compute for it (beyond the headline numbers) */
  want?: Want[];
  /**
   * The same as `read`, in Python, for "Copy as Python" (#120): the body of
   * `read(result, s)`, which returns [(name, value or None), ...].
   */
  python: string[];
}

export type InfoAxis = "x" | "y" | "z" | "all";

/**
 * Where an information sweep reads: a lens's direction, the axis, and its NA
 * (null: the trapping lens's own). The side lenses (#97) look along the lab's
 * x and y axes, as on the Radiation tab; the engine gives them on the NA
 * ladder only, so a side lens always has an NA of the ladder.
 */
export interface InfoChoice {
  direction: LensDirection;
  axis: InfoAxis;
  NA: number | null;
}

/** The lenses of the information output: the Radiation tab's, in its order (#97). */
export const INFO_DIRECTIONS: { value: LensDirection; label: string }[] = LENS_DIRECTIONS.map(({ value, label }) => ({ value, label }));

/** A side lens: the engine gives no value at the trapping lens's NA for it, only on the ladder. */
export const isSideLens = (direction: LensDirection) => direction === "side_x" || direction === "side_y";

/** The NA a side lens starts at when the lens is switched from the trapping lens's NA (#97). */
export const SIDE_LENS_NA = 0.5;

/**
 * The choice with another lens (#97). A side lens has no value at the
 * trapping lens's NA, so choosing one while that is chosen moves the NA to
 * the ladder's value nearest SIDE_LENS_NA; an NA of the ladder stays.
 */
export function withLens(choice: InfoChoice, direction: LensDirection, nMedium: number): InfoChoice {
  if (!isSideLens(direction) || choice.NA !== null) return { ...choice, direction };
  const ladder = naLadder(nMedium);
  const NA = ladder.reduce((best, na) => (Math.abs(na - SIDE_LENS_NA) < Math.abs(best - SIDE_LENS_NA) ? na : best), ladder[0]);
  return { ...choice, direction, NA };
}

/**
 * The NAs at which the engine gives the collected information
 * (levtrap.pattern._na_ladder): 0.05 to just below the medium index in steps
 * of 0.05, and the medium index itself.
 */
export function naLadder(nMedium: number): number[] {
  const out: number[] = [];
  for (let k = 1; 0.05 * k < nMedium - 1e-9; k += 1) out.push(Math.round(5 * k) / 100);
  return [...out, nMedium];
}

/**
 * The fraction of the position information a lens collects (Tebbenjohanns et
 * al., PRA 100, 043821), at each swept value (#79): read from the pattern
 * block as the Radiation tab does, at the trapping lens's NA (`at_trap_NA`,
 * which follows an NA sweep of the widest beam going the first beam's way)
 * or at one NA of the engine's ladder; both
 * are the engine's own numbers, not interpolated. "Forward + backward" adds
 * the two lenses (their cones do not overlap, #75). The side lenses (#97)
 * read the ladder only: at the trapping lens's NA they have no value.
 */
export function informationOutput(choice: InfoChoice): SweepOutput {
  const axes = choice.axis === "all" ? (["x", "y", "z"] as const) : ([choice.axis] as const);
  return {
    id: "information",
    label: "Information collected",
    unit: "",
    want: ["pattern"],
    read: (r) => {
      const pattern = r.pattern;
      return axes.map((ax) => {
        // no trap, no particle to detect: the engine's pattern is then about the search's fallback point
        if (!pattern || !r.stable) return { name: ax, value: null };
        if (choice.NA === null) return { name: ax, value: atTrapNA(pattern, choice.direction)?.information[ax] ?? null };
        const i = pattern.NA.findIndex((na) => Math.abs(na - choice.NA!) < 1e-6);
        return { name: ax, value: i < 0 ? null : (informationAgainstNA(pattern, choice.direction, ax)?.[i] ?? null) };
      });
    },
    python: informationPython(choice),
  };
}

/** informationOutput's `read`, in Python: the pattern block read as the Radiation tab reads it. */
function informationPython({ direction, axis, NA }: InfoChoice): string[] {
  const axes = axis === "all" ? ["x", "y", "z"] : [axis];
  const pair = direction === "both" ? ["forward", "backward"] : [direction];
  const lines = [
    `pattern = result.get("pattern")`,
    "# no trap, no particle to detect",
    `if not pattern or not result["stable"]:`,
    `    return [(axis, None) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`,
  ];
  if (NA === null) {
    // what lenses of the trapping lens's NA collect; the side lenses have none there
    if (direction === "side_x" || direction === "side_y") return [...lines, `return [(axis, None) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`];
    return [
      ...lines,
      `at = pattern.get("at_trap_NA") or {}`,
      `cones = [at.get(lens) for lens in ${JSON.stringify(pair).replace(/,/g, ", ")}]`,
      `if not pattern.get("trap_NA") or None in cones:`,
      `    return [(axis, None) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`,
      `return [(axis, sum(cone["information"][axis] for cone in cones)) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`,
    ];
  }
  return [
    ...lines,
    `# the engine's NAs; the lens of NA ${NA}`,
    `i = next((i for i, na in enumerate(pattern["NA"]) if abs(na - ${NA}) < 1e-6), None)`,
    `lenses = [pattern["information_efficiency"].get(lens) for lens in ${JSON.stringify(pair).replace(/,/g, ", ")}]`,
    `if i is None or None in lenses:`,
    `    return [(axis, None) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`,
    `return [(axis, sum(lens[axis][i] for lens in lenses)) for axis in ${JSON.stringify(axes).replace(/,/g, ", ")}]`,
  ];
}

/** Who collects, in the plot's title: "Fraction of the position information <this> collects". */
export function infoCollector({ direction, NA }: InfoChoice): string {
  if (NA === null) {
    // at the trapping lens's NA, backward is the trapping lens itself, looking back at the particle (#75)
    return {
      backward: "the trapping lens",
      forward: "a forward lens of the trapping lens's NA",
      both: "the trapping lens and a forward lens of its NA",
      side_x: "a side lens on the x axis of the trapping lens's NA",
      side_y: "a side lens on the y axis of the trapping lens's NA",
    }[direction];
  }
  const na = `NA ${formatNumber(NA, 3, true)}`;
  return {
    backward: `a backward lens of ${na}`,
    forward: `a forward lens of ${na}`,
    both: `a forward and a backward lens of ${na}`,
    side_x: `a side lens on the x axis of ${na}`,
    side_y: `a side lens on the y axis of ${na}`,
  }[direction];
}

/** The information output's place in the Plot menu; its lens is chosen beside it. */
export const INFORMATION = { id: "information", label: "Information collected (a lens)" };

export const OUTPUTS: SweepOutput[] = [
  {
    id: "frequencies",
    label: "Trap frequencies",
    unit: "Hz",
    read: (r) => r.modes.map((m) => ({ name: m.name, value: r.stable ? shownFrequency(r, m) : null })),
    python: [
      `secular = (result.get("paul") or {}).get("secular") or {}`,
      `exact = secular.get("with_light")`,
      "if exact is None:",
      `    exact = secular.get("exact") or {}`,
      "# none where there is no stable trap, or where a Paul trap's exact secular motion is unstable",
      `return [(m["name"], m["frequency"] if result["stable"] and exact.get(m["name"], 0) is not None else None) for m in result["modes"]]`,
    ],
  },
  {
    id: "depth",
    // in k_BT, which the plot's axis and title say with its subscript, and the CSV in plain text: a menu's option cannot set one (#119)
    label: "Depth",
    unit: "",
    display: "k_{B}T",
    read: (r) => [{ name: "depth", value: r.stable ? r.depth.kT : null }],
    python: [`return [("depth", result["depth"]["kT"] if result["stable"] else None)]`],
  },
  {
    id: "position",
    label: "Equilibrium along the beam",
    unit: "m",
    read: (r, s) => {
      const beam = s.trap.fields.find((f): f is BeamField => f.kind === "beam");
      if (!r.equilibrium || !beam) return [{ name: "position", value: r.equilibrium ? r.equilibrium[1] : null }];
      const d = directionOf(beam);
      const p = positionOf(beam);
      const len = Math.hypot(...d) || 1;
      return [{ name: "position", value: r.equilibrium.reduce((sum, c, i) => sum + ((c - p[i]) * d[i]) / len, 0) }];
    },
    python: [
      `beam = next((f for f in s["trap"]["fields"] if f["kind"] == "beam"), None)`,
      `eq = result["equilibrium"]`,
      "if eq is None or beam is None:",
      `    return [("position", eq[1] if eq else None)]`,
      "# from the first beam's focus, along its direction",
      `d, p = beam.get("direction", [0, 0, 1]), beam.get("position", [0, 0, 0])`,
      "length = math.hypot(*d) or 1",
      `return [("position", sum((eq[i] - p[i]) * d[i] / length for i in range(3)))]`,
    ],
  },
  {
    id: "scattered",
    label: "Scattered power",
    unit: "W",
    read: (r) => [{ name: "scattered", value: r.optical?.P_sca ?? null }],
    python: [`return [("scattered", (result.get("optical") or {}).get("P_sca"))]`],
  },
  {
    id: "absorbed",
    label: "Absorbed power",
    unit: "W",
    read: (r) => [{ name: "absorbed", value: r.optical?.P_abs ?? null }],
    python: [`return [("absorbed", (result.get("optical") or {}).get("P_abs"))]`],
  },
  {
    // in a gas (#160): at least this hot, from the light it absorbs; sweep the power to find where it melts
    id: "temperature",
    label: "Particle temperature",
    unit: "K",
    read: (r) => [{ name: "temperature", value: r.thermal?.temperature ?? null }],
    python: [`return [("temperature", (result.get("thermal") or {}).get("temperature"))]`],
  },
  {
    // the particle's own temperature (#160): at least this, in a gas; in a liquid the bead's surface
    id: "temperature",
    label: "Particle temperature (K)",
    unit: "",
    read: (r) => [
      {
        name: "temperature",
        value: r.thermal?.temperature ?? null,
      },
    ],
    python: [`return [("temperature", (result.get("thermal") or {}).get("temperature"))]`],
  },
  {
    id: "recoil",
    label: "Recoil heating (phonons/s)",
    unit: "",
    read: (r) => (r.rates?.modes ?? []).map((m) => ({ name: m.name, value: r.stable ? m.recoil_heating : null })),
    python: [`return [(m["name"], m["recoil_heating"] if result["stable"] else None) for m in (result.get("rates") or {}).get("modes", [])]`],
  },
  {
    // in a liquid (#144): the stiffness and the corner frequency are what a tweezer is read by
    id: "stiffness",
    label: "Stiffness (pN/nm)",
    unit: "",
    read: (r) => r.modes.map((m) => ({ name: m.name, value: r.stable && m.stiffness != null ? m.stiffness * 1e3 : null })),
    python: [`return [(m["name"], m["stiffness"] * 1e3 if result["stable"] and m["stiffness"] is not None else None) for m in result["modes"]]`],
  },
  {
    id: "corner",
    label: "Corner frequency (in a liquid)",
    unit: "Hz",
    read: (r) => (r.liquid?.modes ?? []).map((m) => ({ name: m.name, value: r.stable ? m.corner_frequency : null })),
    python: [`return [(m["name"], m["corner_frequency"] if result["stable"] else None) for m in (result.get("liquid") or {}).get("modes", [])]`],
  },
  {
    // the recoil heating rate over the trap frequency (#139), levtrap's own
    id: "recoil-ratio",
    label: "Recoil Γ/Ω",
    unit: "",
    read: (r) => (r.recoil_ratio?.modes ?? []).map((m) => ({ name: m.name, value: r.stable ? m.levtrap : null })),
    python: [`return [(m["name"], m["levtrap"] if result["stable"] else None) for m in (result.get("recoil_ratio") or {}).get("modes", [])]`],
  },
  {
    // where the particle sits in the light (#139): below 0.1 is a dark trap
    id: "light",
    label: "Light at the particle (over its peak)",
    unit: "",
    read: (r) => [{ name: "light", value: r.stable ? (r.light?.fraction ?? null) : null }],
    python: [`return [("light", (result.get("light") or {}).get("fraction") if result["stable"] else None)]`],
  },
];

/** Where the next solve of a sweep starts (continuation): the last stable equilibrium so far, or null. */
export function followFrom(results: readonly (Result | null)[]): Vec3 | null {
  for (let i = results.length - 1; i >= 0; i -= 1) {
    const r = results[i];
    if (r?.stable && r.equilibrium) return r.equilibrium;
  }
  return null;
}

/** m: two equilibria closer than this are the same trap (#138). */
export const SAME_TRAP = 5e-8;

/** The most points a sweep runs (#138): more are cut to it. */
export const MAX_POINTS = 60;

/** A typed number of points, as the sweep runs it: whole, from 2 to MAX_POINTS (#138). */
export function pointsOf(n: number): number {
  return Math.min(MAX_POINTS, Math.max(2, Math.round(n)));
}

/**
 * Whether a fresh search found another stable trap than the followed one
 * (#138): both stable, their equilibria further apart than SAME_TRAP.
 */
export function anotherTrap(followed: Result | null, fresh: Result | null | undefined): boolean {
  const [a, b] = [followed?.stable ? followed.equilibrium : null, fresh?.stable ? fresh.equilibrium : null];
  if (!a || !b) return false;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > SAME_TRAP;
}

/** The swept values where a fresh search found another trap than the followed one (#138). */
export function twoTrapsAt(xs: readonly number[], results: readonly (Result | null)[], fresh: readonly (Result | null | undefined)[]): number[] {
  return results.flatMap((r, i) => (anotherTrap(r, fresh[i]) ? [xs[i]] : []));
}

/** Ranges of x around the values in `at` (a subset of `xs`), halfway to their neighbours: where two traps exist (#138). */
export function runsAt(xs: readonly number[], at: readonly number[]): [number, number][] {
  const marked = new Set(at);
  return unstableRuns([...xs], xs.map((x) => !marked.has(x)));
}

/** One row of the sweep's table (#138): which trap each point is, and the plotted values. */
export interface SweepRow {
  x: number;
  stable: boolean;
  equilibrium: Vec3 | null;
  /** the followed trap vanished here and the engine searched afresh; null when not following */
  jumped: boolean | null;
  /** a fresh search found another trap: its equilibrium; null if not, or not searched */
  other: Vec3 | null;
  /** the output's values, by series name */
  values: Record<string, number | null>;
  /** the output's values at the other trap */
  otherValues: Record<string, number | null>;
}

/** The sweep's rows, one per computed value (#138). */
export function sweepRows(
  xs: readonly number[],
  results: readonly (Result | null)[],
  fresh: readonly (Result | null | undefined)[],
  read: (r: Result, x: number) => { name: string; value: number | null }[],
): SweepRow[] {
  return results.map((r, i) => {
    const values: Record<string, number | null> = {};
    const otherValues: Record<string, number | null> = {};
    if (r) for (const { name, value } of read(r, xs[i])) values[name] = value;
    const two = anotherTrap(r, fresh[i]);
    if (two) for (const { name, value } of read(fresh[i]!, xs[i])) otherValues[name] = value;
    return {
      x: xs[i],
      stable: Boolean(r?.stable),
      equilibrium: r?.equilibrium ?? null,
      jumped: r?.followed ? r.followed.jumped : null,
      other: two ? fresh[i]!.equilibrium : null,
      values,
      otherValues,
    };
  });
}

/** The swept values where the followed trap vanished (the engine searched afresh). */
export function jumpsAt(xs: readonly number[], results: readonly (Result | null)[]): number[] {
  return results.flatMap((r, i) => (r?.followed?.jumped ? [xs[i]] : []));
}

/** `n` values from `from` to `to`, evenly or in log. */
export function sweepValues(from: number, to: number, n: number, log: boolean): number[] {
  const count = Math.max(2, Math.round(n));
  if (log && from > 0 && to > 0) {
    const [a, b] = [Math.log10(from), Math.log10(to)];
    return Array.from({ length: count }, (_, i) => 10 ** (a + ((b - a) * i) / (count - 1)));
  }
  return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));
}

/** A starting range around the current value: ×½ to ×2 (×1/10 to ×10 in log). */
export function defaultRange(param: SweepParam, setup: Setup): [number, number] {
  const v = param.get(setup);
  if (/-tilt_[xy]$/.test(param.id)) return [-1, 1];
  // a full turn of the phase; the whole split, all in the first beam to all in the second (#79)
  if (param.id.endsWith("-phase")) return [0, 2 * Math.PI];
  if (param.id.endsWith("-split")) return [0, 1];
  if (param.id.endsWith("-hole_radius")) {
    const focus = (setup.trap.fields[Number(/^lens(\d+)/.exec(param.id)![1])] as BeamField).focus;
    return [0, focus.kind === "parabolic_mirror" ? focus.rim_radius / 2 : 1e-3];
  }
  if (param.id.endsWith("-NA")) return [Math.max(0.1, v - 0.5), Math.min(0.95 * environmentOf(setup).medium_index, v + 0.15)];
  // an index ±0.5 about its own, from no lower than vacuum's (#120): ×½ to ×2 would run below 1
  if (param.id === "particle-n") return [Math.max(1, v - 0.5), v + 0.5];
  if (v === 0) return [0, 10];
  return param.log ? [v / 10, v * 10] : [v / 2, v * 2];
}

/**
 * The NA of an ideal lens however it is given (#72): NA itself, or n sin θ of
 * its half-angle, or of the half-angle its waist implies with its mapping and
 * the beam's mode order (the engine's relation, as the Inspector shows it;
 * lib/linked.ts). NaN for a real lens or a mirror, which have no NA input.
 */
export function idealNA(beam: BeamField, nMedium: number): number {
  const focus = beam.focus;
  if (focus.kind === "asphere" || focus.kind === "parabolic_mirror") return Number.NaN;
  if (focus.NA != null) return focus.NA;
  const mapping = focus.mapping === "sine" ? "sine" : "ott";
  const order = modeOrder(beam.mode?.type ?? "lg", beam.mode?.indices ?? [0, 0]);
  const angle = focus.angle_deg != null ? (focus.angle_deg * Math.PI) / 180 : angleFromWaist(focus.waist!, beam.wavelength, nMedium, order, mapping);
  return naFromAngle(angle, nMedium);
}

/**
 * Log spacing starts on only for a range that spans a decade or more (#72): a
 * pressure or RF-frequency scan over decades, not a resonance scan of
 * 290–310 nm, whose points should fall on even steps.
 */
export function logByDefault(from: number, to: number): boolean {
  if (!(from > 0 && to > 0)) return false;
  return Math.max(from, to) / Math.min(from, to) >= 10;
}

/**
 * Where the trap starts or stops being stable along a sweep (#199): one edge
 * between each stable point and an unstable neighbour, at the midpoint the
 * shaded band also starts at (geometric on a log sweep reads the same as the
 * band only on a linear axis, so the midpoint is kept: the edge is known only
 * to within half a step either way). `holds` is the side the trap holds on:
 * "below" for "stable up to x", "above" for "stable from x". A value the engine
 * refused (null) has no edge beside it.
 */
export function stabilityEdges(xs: number[], stable: (boolean | null)[]): { x: number; holds: "below" | "above" }[] {
  const edges: { x: number; holds: "below" | "above" }[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    // a value the engine refused (null) is a gap, not an unstable trap: no edge beside it
    if (stable[i] === null || stable[i + 1] === null || stable[i] === stable[i + 1]) continue;
    edges.push({ x: (xs[i] + xs[i + 1]) / 2, holds: stable[i] === xs[i] < xs[i + 1] ? "below" : "above" });
  }
  return edges;
}

/** Contiguous runs of points where the trap is not stable, as [from, to] in the swept value. */
export function unstableRuns(xs: number[], stable: boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  let start: number | null = null;
  xs.forEach((x, i) => {
    // a run reaches halfway to its stable neighbours
    const lo = i > 0 ? (xs[i - 1] + x) / 2 : x;
    const hi = i < xs.length - 1 ? (xs[i + 1] + x) / 2 : x;
    if (!stable[i]) {
      if (start === null) start = lo;
      if (i === xs.length - 1 || stable[i + 1]) {
        runs.push([start, hi]);
        start = null;
      }
    }
  });
  return runs;
}
