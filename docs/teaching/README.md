# levtrap in the classroom

Five exercises for high school and the first year of university. Each one asks
the class to **guess first**, then opens levtrap with one link, where the
engine computes the answer. levtrap uses the same engine and the same numbers
for researchers. The questions are simple, but the answers are not simplified.

Each link opens the exercise as a lesson in the app: the question, the choices,
then the result and two sentences on why. The app keeps the class's score in
the browser. **File → Learn: guess, then see** opens the same five lessons.
**Open in the editor** shows every number behind a result: click any number
to see its formula.

The numbers below come from the engine, and two tests check them:
[`lessons.test.ts`](../../app/src/screen/lessons.test.ts) for the app's lessons
and [`test_teaching.py`](../../tests/test_teaching.py) for this page. The
pictures are drawn by
[`examples/teaching_figures.py`](../../examples/teaching_figures.py).

**What the class needs to know first.** Light carries momentum, so it pushes
whatever scatters it. It also pulls a glass bead towards where it is brightest,
as a magnet pulls iron towards where its field is strongest. A laser focused
by a lens has one very bright spot, the focus, so a tiny glass sphere can be
held there in empty space: an *optical tweezer*. Held, the sphere swings back
and forth about its resting place like a mass on a spring.

---

## 1. Twice the power

![Swings along x against the laser power, with a √P curve](1-power.svg)

**Open:** [levtrap, lesson 1](https://macroscopicquantumoptics.github.io/levtrap/?lesson=power)

**Ask.** A 200 nm glass sphere is held by a 200 mW laser and swings
227 000 times a second. Double the power to 400 mW. Will it swing faster or
slower, and by how much?

**Answer.** Faster, by √2: 1.414 times, from 227.5 kHz to 321.7 kHz.

**Why.** Twice the light pulls twice as hard, so the trap is a spring twice as
stiff. A mass on a spring swings at f = (1/2π)√(k/m), so twice the stiffness
gives √2 times the frequency.

**Going further (first year).** From the frequency, work out the spring
constant k = m(2πf)². The sphere's density is 2200 kg/m³. *(m = 9.2·10⁻¹⁸ kg,
k = 1.9·10⁻⁵ N/m: a spring a million times softer than a rubber band.)*

---

## 2. A bigger sphere

![Where the sphere rests, against its radius](2-radius.svg)

**Open:** [levtrap, lesson 2](https://macroscopicquantumoptics.github.io/levtrap/?lesson=radius)

**Ask.** Make the sphere three times bigger, 300 nm in radius instead of
100 nm. Does it rest closer to the focus, or further past it along the beam?

**Answer.** Further: 1.12 µm past the focus instead of 216 nm. Across sizes
(the picture), a 50 nm sphere rests 30 nm past the focus, 150 nm rests 609 nm,
and 200 nm rests 1.08 µm past.

**Why.** The light does two things: it pulls the sphere into the bright focus,
and it pushes it along the beam. A bigger sphere scatters much more light, so
the push grows faster than the pull, and the place where they balance moves
downstream.

**Going further.** For a sphere much smaller than the wavelength, the pull
grows as the volume (r³) and the push as the volume squared (r⁶). What does
that predict for the ratio of push to pull when the radius triples? *(3³ = 27
times larger. The real ratio is smaller, because at 300 nm the sphere is no
longer small compared with the 1064 nm wavelength.)*

---

## 3. A steeper focus

![Swings along x against the lens NA](3-na.svg)

**Open:** [levtrap, lesson 3](https://macroscopicquantumoptics.github.io/levtrap/?lesson=na)

**Ask.** The numerical aperture (NA) says how steeply the lens focuses the
light: NA = sin of the half-angle of the cone of light. Raise it from 0.8 to
0.95. Does the trap get stiffer?

**Answer.** Stiffer: the sphere swings 266 000 times a second instead of
227 000, 1.17 times faster. Over the range of the picture, it swings
115 kHz at NA 0.5 and 266 kHz at NA 0.95.

**Why.** A steeper cone makes a smaller focus, so the brightness falls off over
a shorter distance. The pull towards the focus follows the slope of the
brightness, so a smaller focus pulls harder.

**Going further.** The smallest spot a lens can make is about λ/(2 NA) across.
Work it out for NA 0.5 and 0.95 at λ = 1064 nm. *(1.06 µm and 0.56 µm.)*

---

## 4. A Paul trap that lets go

![Mathieu q against the RF frequency: held in green, lost in red](4-rf.svg)

**Open:** [levtrap, lesson 4](https://macroscopicquantumoptics.github.io/levtrap/?lesson=rf)

**Ask.** A *Paul trap* holds a charged sphere with an electric field that flips
direction thousands of times a second (RF). This one flips at 5 kHz. Halve
the frequency to 2.5 kHz. Does it still hold the sphere?

**Answer.** No: the trap throws it out. The voltage's push (the Mathieu
parameter q) grows four times, from 0.32 to 1.27, past 0.91, the largest q at
which the trap holds. In the picture the sphere is still held at 3 kHz
(q = 0.88) and lost at 2.5 kHz.

**Why.** The trap works because the field flips before the sphere can follow
it, so on average it is pushed back to the centre. If the field flips too
slowly, the sphere swings in step with it, every swing grows, and the sphere
is thrown out.

**Going further.** q grows as 1/f². At 5 kHz q = 0.317. Below which frequency
does q pass 0.908? *(5 kHz × √(0.317/0.908) ≈ 2.95 kHz.)*

---

## 5. Held in the dark

![The light around the WS₂ sphere: it rests in the dark middle](5-dark.svg)

**Open:** [levtrap, lesson 5](https://macroscopicquantumoptics.github.io/levtrap/?lesson=dark)

**Ask.** This sphere of tungsten disulfide (WS₂), 600 nm across, is held by
light, yet it rests where the light is dimmest. Why?
(a) The laser is switched off there. (b) This sphere is pushed out of bright
light, not pulled in. (c) Gravity holds it.

**Answer.** (b). It sits where the light is 1.4 % as bright as the brightest
spot nearby, 92 nm past the dark focus.

**Why.** WS₂ bends light far more than glass does (refractive index 3.8, not
1.45), and this sphere is about as large as the wavelength inside it. Such a
sphere can answer the light out of step, and then the light pushes it from
bright to dark. Two beams, opposite in phase, cancel at the focus and leave
bright walls around it, so the sphere is held in the dark middle.

**Going further.** Why would anyone want a dark trap? The scattered light
kicks the sphere and heats its motion. In the dark it scatters less light, so
it is kicked less. This is the result of Illetschek *et al.*
([tutorial](../tutorials/dark-trap.md)).
