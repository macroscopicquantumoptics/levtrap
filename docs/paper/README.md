# Reproducing arXiv:2607.09896 with levtrap

P. Illetschek *et al.*, "Dark optical trapping of resonant transition-metal
dichalcogenide particles", arXiv:2607.09896 (2026).

Regenerate everything with

```bash
pip install -e . matplotlib
python examples/paper_2607_09896.py      # ~25 min, writes docs/paper/*.png + paper_figures.json
```

The script computes every trap with `levtrap.solve.solve` (equilibrium,
frequencies, depths, scattered and absorbed power). The force map over the
intensity (Fig. 1a/S1) is not part of a Result; the script computes it from
the same beam and T-matrix (`levtrap.beams.coherent_beam`,
`levtrap.particle.particle_tmatrix`), and
the MQ-only case with the engine's multipole mask, which the app does not
offer. The scattered power per multipole (Figs. 1b, 2c) is in a Result at the
equilibrium (`optical.P_sca_multipoles`, #80) and under More in the app;
the script computes it itself so that a wavelength with no equilibrium is
taken at the focus, and `tests/test_multipoles.py` checks that the two agree
for the 300 nm sphere. The power split that darkens the focus is the
engine's (`levtrap.optics.dark_split`, #79; the script's `dark_split` calls
it): a Result reports it for every coherent pair (`coherent`), and the
app's "Darken the focus" button in a coherent beam's inspector sets it.
`tests/test_dark_split.py` checks it against OTT's split.

**The beam is the authors'** (#108). The paper gives waists but not the
power split; the authors' OTT code (`macroscopicquantumoptics/OTT_data`,
`buildTrapBeam.m`) builds an LG₀₀ of NA 0.311 minus an LG₁₀ of NA 0.5703, at
OTT powers 1 and 2.082, the sum scaled to 0.8 W. The script uses that beam;
`setup(..., beam="waists")` gives the one levtrap assumed before (the waists
mapped to angles and the split that darkens the focus). Q_sca and Γ/Ω are
given in the paper's convention, P·Σ(|p|²+|q|²) with no factor 4, beside the
physical ones.

The trap itself can be built in the app (two coherent LG beams, circular
polarisation, phase π), and it is the preset "WS₂ bottle beam (dark trap)"
(#52), with the authors' beam. It is a verified reference
(`docs/validation/references.json`, `illetschek2026_ws2_dark_trap`): the
beam comes from the authors' code, the numbers it is checked against from
the paper's Fig. 2.

| Paper figure | levtrap output | In scope? |
|---|---|---|
| 1(a) intensity + force arrows | `fig1a_S1.png` (left); in the app later (#48) | yes |
| 1(b) multipole amplitudes vs λ | `fig1b.png` (scattered **power** per multipole, not signed Im amplitudes) | yes |
| 2(a–d) z_eq, Ω, Q_sca by multipole, depth vs radius | `fig2.png` | yes |
| 3 Γ/Ω_z vs radius (WS₂) | `fig3.png` (WS₂ only) | partly — the SiO₂ bright-trap comparison needs its beam parameters; the electrostatic compensating force is out of scope |
| 4(a) equilibrium temperature | — | no (internal temperature is v2) |
| 4(b) absorbed power | `fig4b.png` | yes |
| S1 total vs MQ-only force | `fig1a_S1.png` | yes |
| S2 other TMDs: z_eq, Ω | `figS2.png` | yes |
| S3 Γ/Ω for TMDs | data in `paper_figures.json` | yes |
| S4, S5 spectra / temperatures | — | no (needs dispersive k(λ) data and thermal model) |

## How close is it?

**levtrap and OTT give the same trap.** Run in OTT itself (MATLAB, OTT v1 @
e6736643) with the same inputs, the beam coefficients and the axial and radial
forces agree with levtrap to about 1e-14, and the solver's z_eq sits on OTT's
force zero (`tests/test_ott_dark_trap.py`). The differences from the paper listed
below are therefore not in levtrap's code: they come from the inputs or conventions
the paper doesn't state, or from the paper. The result-by-result audit is in
[`CHECKLIST.md`](CHECKLIST.md).

The values below are approximate readings from the published figures, not
numbers stated in the text.

* **Same structure.** A finite window of radii gives a 3D-stable dark trap
  above the focus. The window sits on the blue side of the MQ resonance, and
  z_eq traces a U-shape across it. The MQ term leads the scattering on the smaller spheres, and
  radial depths are several thousand k_BT.
* **With the authors' beam (#108)** levtrap gives the paper's Figs. 2 and 3
  (details in [`CHECKLIST.md`](CHECKLIST.md)):
  * **Stable window:** levtrap 289–307 nm; paper ≈ 289–307.5 nm.
  * **z_eq:** levtrap minimum 0.053 λ₀; paper ≈ 0.047 λ₀.
  * **Frequencies (0.8 W), at 298 nm:** levtrap 15.8 kHz axial, 12.3 radial;
    paper ≈ 16 and ≈ 13. Axial exceeds radial from 294 nm, as in Fig. 2b.
  * **Q_sca per multipole at 298 nm:** within 10 % of Fig. 2c; MQ > MD up to 295 nm.
  * **Γ/Ω_z at R = 298 nm:** levtrap 0.026; paper 0.025.
  * **Depths:** radial 7430 → 2260 k_BT across the window, axial peak 800 k_BT
    at 295 nm; the paper ≈ 7300 → 2200 and ≈ 800.
  * **MQ alone** traps too (S1b), at 0.108 λ₀; the paper ≈ 0.1 λ₀.
  * **Other TMDs (S2):** windows within 1 nm and axial frequencies within
    3 %; Γ/Ω_z minima (S3) are still apart for all but WS₂.
* With the beam levtrap assumed before, the window was 292–305 nm, z_eq 3× the paper's and
  Γ/Ω_z 0.24, ten times the paper's.

## Open questions for the authors

Answered by the authors' code (#108): 1 (the split, and 0.8 W is the
combined beam), 2 (NA, not waists), 3 (no factor 4) and 5 (yes). Question 4
is still open.

1. **Power split** between the LG₀₀ (w = 1.59 µm) and LG₁₀ (w = 0.866 µm)
   beams, and what "0.8 W" refers to. levtrap chooses the split that nulls
   the field at the focus (component ratio P₁ : P₂ ≈ 0.37 : 0.63 with OTT's
   non-paraxial beams). It takes 0.8 W as the power of the combined coherent
   beam; the two beams are not orthogonal, so this differs from P₁ + P₂. Was
   the split 50/50, the paraxial dark-focus ratio (w₁/w₂)² ≈ 3.37, or
   something else? And is 0.8 W the power of the combined beam, or P₁ + P₂?
2. **How the waists entered OTT.** Was it `BscPmGauss` with `angle` from
   tan θ = λ w_p/(π w₀) (levtrap's mapping, w_p = `paraxial_beam_waist`), or
   with NA? Was the plain LG waist used for the p = 1 mode?
3. **Q_sca normalisation.** In Fig. 2(c), is Q_sca = Σ(|p|²+|q|²) taken
   directly from OTT's 'scattered' coefficients? OTT's physical outgoing
   amplitude is 2p, so the scattered power is 4Σ|p|². This factor feeds
   into P_sca and Γ.
4. **Axial depth.** The paper describes "a local harmonic approximation based
   on the axial stiffness". Over what distance? levtrap integrates the force
   along z up to the barrier.
5. **Γ convention.** Is Γ/Ω = ωP_sca/(5mc²Ω²)? That is Γ = ωP_sca/(5mc²Ω)
   from the text, divided by Ω.
