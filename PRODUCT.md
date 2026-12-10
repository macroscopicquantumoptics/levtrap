# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary:** experimentalists in levitated-optomechanics labs (optical tweezers in vacuum, Paul traps, hybrid traps). They know the physics but not the T-matrix method. They come to predict their own trap: will this particle be held, how firmly, at what frequencies, and what changes if they swap the laser, the lens or the particle.

**Secondary:** students and newcomers learning what a trap does (the public-release audience), and theorists checking levtrap's numbers against their own.

## Product Purpose

levtrap is a trap simulator that an experimentalist can use without a tutorial and a theorist can trust. You pick a trap and a particle and read the numbers: the equilibrium position, the trap frequencies, the depth, the damping and heating rates, and whether the trap is stable. Success means a lab researcher gets a prediction for their setup that they believe, without converting units or learning the method behind it.

## Positioning

A full Mie / T-matrix trap simulator (a port of the Optical Tweezers Toolbox) that runs entirely in the browser with no install. Every number explains itself: click it to see a plain sentence, its formula, the values that went in, its model and the limits of that model. Every number also traces to a model, a formula and a test. Optical, Paul and hybrid traps share one particle, one environment and one set of outputs.

## Operating Context

- Used alongside a real lab setup. Inputs are in lab units as typed (`200 mW`, `1e-6 mbar`), never converted to dimensionless quantities.
- Setups travel as a `.json` file (the engine's own format), a share link, or a Copy as Python script that reproduces the numbers with the `levtrap` package.
- Presets are named setups with a literature citation; a session starts from one.
- Validated against published papers; see `docs/validation/` and the "How levtrap is checked" page.

## Capabilities and Constraints

- **Binding: a static site with no server, ever.** It is hosted on GitHub Pages. The engine runs in the browser in a Web Worker (Pyodide plus the levtrap wheel); nothing is sent anywhere.
- The engine knows nothing about the UI, and the UI does no physics. The only contract between them is Setup JSON in and Result JSON out, both in SI.
- Vocabulary (`docs/ARCHITECTURE.md` §2, `app/DESIGN.md` §2): setup, particle, trap, field, beam, environment, result, model, preset; on screen: part, lens, label, verdict.
- **Current design, not binding:** a one-screen layout (scene, inspector, always-visible results strip, plots drawer) that starts from a preset, plus click-to-explain numbers and WCAG work from #164. These are the incumbent choices and may be revisited.
- **Open:** phone layout (deferred); whether to change the screen's structure (the research in #191 favours keeping one canvas).

## Brand Commitments

- Name: **levtrap**, lower case.
- Voice: plain words first, the term second; one name per thing; British spelling; a space before units.

## Evidence on Hand

- Paper reproduction: arXiv:2607.09896 v1, plus validation against published theory papers (`docs/validation/`).
- No user testimonials, usage numbers or lab results may be shown: unpublished group results stay out of the repository.

## Product Principles

1. **Correct first.** A wrong number is worse than a missing one; every number is traceable.
2. **Obvious next.** A lab researcher finds the answer without a tutorial.
3. **Broad last.** New trap kinds share the same particle, environment and outputs rather than getting their own screens.
4. **Lab units in, lab units out.**
