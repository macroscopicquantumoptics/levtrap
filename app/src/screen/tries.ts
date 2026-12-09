/**
 * Things to try (#113): two or three one-click changes per preset, each with
 * a line on what to look for. They are on the preset's card in the picker;
 * a click opens the preset with the change made (one undo step) and keeps
 * the line on screen while the setup is that one.
 *
 * Every line was read off the engine's numbers for that change, and
 * tries.test.ts checks each one against the engine again, so a line never
 * promises what the screen does not show.
 */
import type { BeamField, PaulField, Setup } from "../engine/types.ts";
import { removeField, withEnvironment, withField, withParticle } from "./model.ts";
import type { PresetId } from "./presets.ts";

export interface Try {
  /** unique within its preset */
  id: string;
  /** the button: what the click changes */
  label: string;
  /** what to look for afterwards, in plain words */
  look: string;
  apply(setup: Setup): Setup;
}

/** Every beam's power times `factor`. */
function scalePower(setup: Setup, factor: number): Setup {
  return setup.trap.fields.reduce((s, f, i) => (f.kind === "beam" ? withField<BeamField>(s, i, { power: f.power * factor }) : s), setup);
}

/** The Paul trap's settings, changed. */
function paul(setup: Setup, patch: (p: PaulField) => Partial<PaulField>): Setup {
  const i = setup.trap.fields.findIndex((f) => f.kind === "paul");
  return withField<PaulField>(setup, i, patch(setup.trap.fields[i] as PaulField));
}

const radiusTimes = (setup: Setup, factor: number) => withParticle(setup, { radius: setup.particle.radius * factor });
const doubleRf = (setup: Setup) => paul(setup, (p) => ({ rf_voltage: 2 * p.rf_voltage }));
const halveRfFrequency = (setup: Setup) => paul(setup, (p) => ({ rf_frequency: p.rf_frequency / 2 }));

export const TRIES: Record<PresetId, Try[]> = {
  tweezer: [
    {
      id: "power",
      label: "Double the power",
      look: "The particle swings about 1.4 times faster along every axis, and the depth doubles.",
      apply: (s) => scalePower(s, 2),
    },
    {
      id: "radius",
      label: "Triple the radius",
      look: "The light pushes the bigger sphere further along the beam: it rests 1.1 µm past the focus instead of 0.2 µm, and swings about half as fast.",
      apply: (s) => radiusTimes(s, 3),
    },
    {
      id: "pressure",
      label: "Raise the pressure to 1 mbar",
      look: "The frequencies and the depth stay the same, but the gas now slows the motion a million times faster: see Gas damping under More.",
      apply: (s) => withEnvironment(s, { pressure: 100 }),
    },
  ],
  counter: [
    {
      id: "radius",
      label: "Triple the radius",
      look: "The two beams' pushes still cancel: the bigger sphere stays at the focus (one beam alone pushes it 1.1 µm past), and the depth grows about 27 times.",
      apply: (s) => radiusTimes(s, 3),
    },
    {
      id: "second",
      label: "Halve the second beam's power",
      look: "The first beam now pushes harder: the particle rests 72 nm past the focus, along the first beam.",
      apply: (s) => withField<BeamField>(s, 1, { power: (s.trap.fields[1] as BeamField).power / 2 }),
    },
  ],
  "paul-linear": [
    {
      id: "voltage",
      label: "Double the RF voltage",
      look: "The frequencies along x and y more than double, and gravity pulls the particle only a quarter as far below the centre.",
      apply: doubleRf,
    },
    {
      id: "frequency",
      label: "Halve the RF frequency",
      look: "The voltage's push (Mathieu q under More) grows four times, to 1.27, past the 0.91 where it throws the particle out: the verdict says the trap no longer holds.",
      apply: halveRfFrequency,
    },
    {
      id: "gravity",
      label: "Turn gravity off",
      look: "The particle rests at the trap centre, where the oscillating field is zero, so the micromotion under More drops to zero.",
      apply: (s) => removeField(s, s.trap.fields.findIndex((f) => f.kind === "gravity")),
    },
  ],
  "paul-ring": [
    {
      id: "voltage",
      label: "Double the RF voltage",
      look: "The frequencies a little more than double, and the depth grows four times.",
      apply: doubleRf,
    },
    {
      id: "frequency",
      label: "Halve the RF frequency",
      look: "The voltage's push along z (Mathieu q under More) grows four times, to 1.00, past the 0.91 where it throws the particle out: the verdict says the trap no longer holds.",
      apply: halveRfFrequency,
    },
    {
      id: "radius",
      // doubled, not tripled: a sphere 27 times heavier would sag 1.45 mm, past the ring (r0 = 1 mm)
      label: "Double the radius",
      look: "A sphere 8 times heavier sags 127 µm below the centre, an eighth of the way to the ring, and swings at about 44 Hz instead of 354 Hz.",
      apply: (s) => radiusTimes(s, 2),
    },
  ],
  "ws2-bottle": [
    {
      id: "pressure",
      label: "Raise the pressure to 100 mbar",
      look: "The gas now calms the circling motion: the verdict turns to a stable trap, and the frequencies and the depth stay the same.",
      apply: (s) => withEnvironment(s, { pressure: 1e4 }),
    },
    {
      id: "radius",
      label: "Shrink the sphere to 292 nm",
      look: "Near the small end of the stable sizes the trap is stiffer across the beam (21 kHz, 19 along z) and the particle rests further out, 118 nm; it still spirals out.",
      apply: (s) => withParticle(s, { radius: 292e-9 }),
    },
    {
      id: "phase",
      label: "Put the two beams in phase",
      look: "The focus is no longer dark: the light pushes the sphere out along the beam, and the verdict says there is no stable trap.",
      apply: (s) => withField<BeamField>(s, 1, { phase: 0 }),
    },
  ],
  "ws2-counter-bottle": [
    {
      id: "pressure",
      label: "Raise the pressure to 100 mbar",
      look: "The gas now calms the circling motion: the verdict turns to a stable trap, and the frequencies and the depth stay the same.",
      apply: (s) => withEnvironment(s, { pressure: 1e4 }),
    },
    {
      id: "radius",
      label: "Shrink the sphere to 292 nm",
      look: "The smaller sphere is held more stiffly: 30 kHz across the beam and 48 kHz along it, still at the focus; it still spirals out in vacuum.",
      apply: (s) => withParticle(s, { radius: 292e-9 }),
    },
    {
      id: "phase",
      label: "Put the second beam in phase with the first",
      look: "The focus is no longer dark: the light pushes the sphere off sideways, and the verdict says there is no stable trap.",
      apply: (s) => withField<BeamField>(s, 1, { phase: 0 }),
    },
  ],
  "water-bead": [
    {
      id: "power",
      label: "Double the power",
      look: "The trap is twice as stiff, and the bead drifts back twice as fast: the stiffness and the corner frequency double.",
      apply: (s) => scalePower(s, 2),
    },
    {
      id: "temperature",
      label: "Warm the water to 37 °C",
      look: "Warm water is thinner: the stiffness stays the same, but the corner frequencies rise about 1.45 times.",
      apply: (s) => withEnvironment(s, { temperature: 310.15 }),
    },
  ],
};
