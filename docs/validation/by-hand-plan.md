# Testing levtrap by hand against four papers

This plan tests whether levtrap is useful to us. We build each paper's trap ourselves in the app, compare the numbers it gives with the paper's, and write down every gap and every point of friction. The automated validation in `README.md` was written mostly by agents. This plan replaces it, for our own purposes, with checks a person has run and can defend.

## Ground rules

1. No new features while this runs. We fix bugs and friction only.
2. We build each trap from scratch in the app, without starting from a preset. Building your own trap is the feature under test.
3. We write the prediction down before running levtrap. A gap we expected tells us less than one we did not.
4. We keep the log in our own words.
5. A gap does not get fixed by loosening a tolerance. It gets a reason, or it stays open.

## What counts as good enough

A ballpark estimate is the goal. A frequency of 140 kHz against a measured 120 kHz is useful. A frequency of 200 kHz is not. We therefore use the tolerances already in the validation table: ±20 % on an absolute frequency and ±5 % on a ratio of frequencies.

Ratios are the sharper test because they cancel the power, which most papers state badly. For a harmonic trap, the frequency along axis $i$ is given by:

$$
\Omega_i = \sqrt{\frac{k_i}{m}}, \qquad k_i \propto P,
$$

where $k_i$ is the trap stiffness along axis $i$, $m$ is the particle's mass and $P$ is the power at the focus. Thus $\Omega_i \propto \sqrt{P}$, and a ratio such as $\Omega_y/\Omega_z$ does not depend on $P$. A ratio still depends on how much the beam fills the objective, so a ratio that misses points either to the physics or to the filling, never to the power.

A second trick handles the unknown power. We set the power so that levtrap reproduces one measured transverse frequency, then predict the other two frequencies and the recoil heating from that power. This is close to how the papers calibrate their own traps.

## The papers, in order

The optical papers come first, starting with the plain tweezers. Delić adds a cavity, so it comes after the two feedback papers. Dania waits for the missing inputs from Innsbruck.

| # | Paper | Trap | Main comparisons |
|---|---|---|---|
| 1 | Tebbenjohanns et al., *Nature* 595, 378 (2021), ETH | Tweezer in a cryostat, feedback cooling | Frequencies, ratios, recoil heating, detection efficiency |
| 2 | Magrini et al., *Nature* 595, 373 (2021), Vienna | Tweezer at room temperature, feedback cooling | Frequencies, ratios, recoil heating, detection efficiency |
| 3 | Delić et al., *Science* 367, 892 (2020), Vienna | Tweezer in a cavity, coherent scattering | Frequencies, ratios, recoil heating, cavity coupling at the node |
| 4 | Dania et al., *PRL* 132, 133602 (2024), Innsbruck | Linear Paul trap | Secular frequencies, damping (Q factor) |

The cryostat in paper 1 changes the gas around the particle, so it sets the gas damping and the bath temperature. It does not change the optical forces. At its pressure the gas damping is negligible and photon recoil dominates the heating, which makes paper 1 a clean test of levtrap's recoil.

For paper 4, levtrap models only gas damping. The measured Q in ultra-high vacuum is probably limited by something else, so we expect levtrap to over-predict Q and treat that as a known limit of the model.

## For each paper

1. **Read and fill the input table.** For every input, write the value, where the paper states it (page, figure or table), or "not stated".

   | Input | Value | Where |
   |---|---|---|
   | Wavelength | | |
   | Particle material, radius (papers often give the diameter) | | |
   | Power, and where it was measured (before the objective or at the focus) | | |
   | NA of the objective | | |
   | Beam size at the objective (filling) | | |
   | Polarization | | |
   | Pressure, temperature | | |
   | Cavity: finesse, length, detuning, particle position (paper 3) | | |
   | Paul trap: drive voltage and frequency, electrode geometry, charge (paper 4) | | |

   Do the same for the outputs: the three frequencies, the recoil heating rate, the detection efficiency, the damping.

2. **Predict.** Write down what levtrap will give before running it. One prediction is already available: against Jain et al. 2016 and Zheng et al. 2020, levtrap's axial frequency came out 7 to 10 % too stiff relative to the transverse ones, which `focus.md` traces to the real objective. If papers 1 to 3 show the same gap, the gap is systematic.

3. **Build the trap in the app.** Time it. Write down every point where you hesitated, guessed or got stuck.

4. **Compare**, in this order:
   1. the ratios of the frequencies;
   2. the absolute frequencies with the stated power;
   3. the other two frequencies and the recoil heating, with the power calibrated on one transverse frequency;
   4. the detection efficiency, and the cavity coupling for paper 3.

5. **Log the result.** One entry per paper:

   | Quantity | Paper | levtrap | Ratio | Within tolerance? | Likely reason for the gap |
   |---|---|---|---|---|---|

   Then a few sentences on what you learned, and the friction notes from step 3.

## Paper 4 needs an email first

The paper does not report the drive or the electrode geometry, so levtrap cannot predict its secular frequencies. Anton has already asked us to get these numbers from Innsbruck, so the email to Dmitry follows up on his request. Ask for the drive voltage and frequency, the electrode spacing and the particle's charge.

## Decision after papers 1 to 3

We decide what to do with levtrap after the three optical papers, using rules set now:

* If the ratios miss by more than 5 % in two of the three papers for reasons we cannot trace, the physics needs work before anyone else sees it.
* If building a trap from a paper takes more than 30 minutes, the interface is the problem, and the friction notes say where.
* If both pass, we have a short note in our own words that shows levtrap against three ground-state experiments. That note is the thing worth showing to colleagues.
* If the papers we care about need what levtrap lacks (anisotropic particles, elliptical foci), levtrap is missing what the field does, and we park it.
