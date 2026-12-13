/**
 * The formula sheet: every formula a number on the screen is explained by,
 * as data. Each is TeX (typeset by KaTeX in the popover) and plain text (for
 * the clipboard and screen readers). formulas.test.ts typesets every entry,
 * so a typo fails the build, not the page.
 *
 * The formulas are the engine's own (src/levtrap): the source named is the
 * one its docstring cites.
 */

export interface Formula {
  tex: string;
  /** the same in plain text */
  text: string;
  /** where it comes from, when it is not textbook */
  source?: string;
}

const tex = String.raw;

export const FORMULAS = {
  "optical-frequency": {
    tex: tex`f_i = \frac{1}{2\pi}\sqrt{\frac{k_i}{m}}`,
    text: "f = √(k / m) / 2π",
  },
  "paul-pseudopotential": {
    tex: tex`f_i = \frac{f_\mathrm{RF}}{2}\sqrt{a_i + \frac{q_i^2}{2}}`,
    text: "f = (f_RF / 2) · √(a + q² / 2)",
    source: "Leibfried et al., Rev. Mod. Phys. 75, 281 (2003), Sec. II.A",
  },
  "paul-exact": {
    tex: tex`f_i = \beta_i\,\frac{f_\mathrm{RF}}{2}, \qquad \cos(\pi\beta_i) = \tfrac{1}{2}\operatorname{tr} M(a_i, q_i)`,
    text: "f = β · f_RF / 2, with cos(πβ) = tr M(a, q) / 2",
    source: "Leibfried et al., Rev. Mod. Phys. 75, 281 (2003); M is the Mathieu equation's monodromy over one RF period",
  },
  depth: {
    tex: tex`U = \min_i \left( -\int_{\mathbf{r}_0}^{\mathbf{r}_{\mathrm{b},i}} \mathbf{F}\cdot d\mathbf{s} \right)`,
    text: "U = −∫ F · ds from the equilibrium to the nearest barrier, the smallest over the axes",
  },
  "light-fraction": {
    tex: tex`\frac{I(\mathbf{r}_0)}{I_\mathrm{peak}}`,
    text: "I(r₀) / I_peak: the intensity at the particle over the largest on the three lab planes through it; a dark trap below 10 %",
  },
  equilibrium: {
    tex: tex`\mathbf{F}(\mathbf{r}_0) = \sum_j \mathbf{F}_j(\mathbf{r}_0) = 0`,
    text: "F(r₀) = Σ F_j(r₀) = 0",
  },
  stiffness: {
    tex: tex`\begin{gathered} K_{ij} = -\left.\frac{\partial F_i}{\partial x_j}\right|_{\mathbf{r}_0}, \\ k_n = \operatorname{eig}\,\tfrac{1}{2}\left(K + K^{\mathsf{T}}\right), \qquad a_{ij} = \tfrac{1}{2}\left(K_{ij} - K_{ji}\right) \end{gathered}`,
    text: "k = eigenvalues of −∂F/∂r at the equilibrium (symmetrised); a = the antisymmetric part, the curl, per block",
  },
  dynamics: {
    tex: tex`\begin{gathered} m\ddot{\mathbf{r}} = -K\mathbf{r} - m\gamma\dot{\mathbf{r}}: \; \lambda = \operatorname{eig} \begin{pmatrix} 0 & I \\ -K/m & -\gamma I \end{pmatrix}, \\ \sigma_n = \max \operatorname{Re}\lambda, \qquad \mu = \operatorname{eig}\,K/m, \\ \gamma^{*} = \max_{\mu} \frac{|\operatorname{Im}\mu|}{\sqrt{\operatorname{Re}\mu}}, \qquad \gamma(p^{*}) = \gamma^{*} \end{gathered}`,
    text: "σ = the largest Re λ, λ the eigenvalues of [[0, I], [−K/m, −γ I]] with the full K (curl included); the motion grows when σ > 0, that is when γ is below γ* = max |Im μ| / √(Re μ), μ the eigenvalues of K/m; p* is the pressure where the gas damping γ(p) reaches γ*",
    source: "linear stability of a non-conservative trap (levtrap.solver.dynamics); circular-polarisation orbits: Svak et al., Nat. Commun. 9, 5453 (2018)",
  },
  "frequency-ratio": {
    tex: tex`\frac{f_i}{f_j} = \sqrt{\frac{k_i}{k_j}}`,
    text: "f_i / f_j = √(k_i / k_j): the mass cancels, and in a trap of light alone so do the power and the particle's density",
  },
  mass: {
    tex: tex`m = \tfrac{4}{3}\pi R^3 \rho`,
    text: "m = 4/3 π R³ ρ",
  },
  "scattered-power": {
    tex: tex`P_\mathrm{sca} = \oint \mathbf{S}_\mathrm{sca} \cdot d\mathbf{A}`,
    text: "P_sca = ∮ S_sca · dA (the scattered field's Poynting flux)",
  },
  "multipole-power": {
    tex: tex`\begin{gathered} P_\mathrm{sca} = \sum_{n} \left( P^{\mathrm{E}}_{n} + P^{\mathrm{M}}_{n} \right), \\ P^{\mathrm{E}}_{n} = 4 \sum_{m} |q_{nm}|^2, \quad P^{\mathrm{M}}_{n} = 4 \sum_{m} |p_{nm}|^2 \end{gathered}`,
    text: "P_sca = Σ (P_E,n + P_M,n): each multipole's outgoing wave carries its own power, with no cross terms",
    source: "the scattered beam's coefficients, q on the electric (N) waves and p on the magnetic (M) waves, in OTT's convention (levtrap.derived.multipole_power)",
  },
  "particle-temperature": {
    // four short lines: the explanation box is 282 px wide on a phone (layout-followups.spec.ts)
    tex: tex`\begin{aligned} P_\mathrm{abs} &= G_\mathrm{gas}\,(T - T_\mathrm{gas}) + P_\mathrm{rad} \\ P_\mathrm{rad} &= \varepsilon\sigma\, 4\pi R^2 \left(T^4 - T_\mathrm{gas}^4\right) \\ G_\mathrm{gas}^{-1} &= G_\mathrm{fm}^{-1} + (4\pi R \kappa)^{-1} \\ G_\mathrm{fm} &= \alpha\, \pi R^2 p\, \bar{c}\, \tfrac{\gamma + 1}{2(\gamma - 1)\,T_\mathrm{gas}} \end{aligned}`,
    text: "P_abs = G_gas (T − T_gas) + εσ 4πR² (T⁴ − T_gas⁴), the gas conductance free-molecular and continuum in series",
    source: "free-molecular conduction as Millen et al., Nat. Nanotechnol. 9, 425 (2014); levtrap.thermal",
  },
  "liquid-heating": {
    tex: tex`\Delta T = \frac{P_\mathrm{abs}}{4\pi R \kappa}`,
    text: "ΔT = P_abs / (4πRκ), κ the liquid's thermal conductivity",
  },
  "absorbed-power": {
    tex: tex`P_\mathrm{abs} = -\oint \mathbf{S} \cdot d\mathbf{A}`,
    text: "P_abs = −∮ S · dA (the total field's net inflow)",
  },
  "mathieu-a": {
    tex: tex`a_i = \frac{4 Q c_i}{m \Omega^2}, \qquad \Omega = 2\pi f_\mathrm{RF}`,
    text: "a = 4 Q c / (m Ω²), c the static curvature of the potential",
    source: "Leibfried et al., Rev. Mod. Phys. 75, 281 (2003), Sec. II.A",
  },
  "mathieu-q": {
    tex: tex`q_i = -\frac{2 Q c'_i}{m \Omega^2}, \qquad \Omega = 2\pi f_\mathrm{RF}`,
    text: "q = −2 Q c′ / (m Ω²), c′ the RF curvature of the potential",
    source: "Leibfried et al., Rev. Mod. Phys. 75, 281 (2003), Sec. II.A",
  },
  micromotion: {
    tex: tex`A_i = \tfrac{1}{2}\left| q_i\, x_{0,i} \right|`,
    text: "A = |q x₀| / 2",
    source: "Leibfried et al., Rev. Mod. Phys. 75, 281 (2003), Sec. II.A",
  },
  "gas-damping": {
    tex: tex`\begin{aligned} \gamma &= \frac{6\pi\eta R}{m}\,\frac{0.619}{0.619 + \mathrm{Kn}}\,(1 + c_K) \\ c_K &= \frac{0.31\,\mathrm{Kn}}{0.785 + 1.152\,\mathrm{Kn} + \mathrm{Kn}^2}, \qquad \mathrm{Kn} = \frac{\ell}{R} \end{aligned}`,
    text: "γ = (6πηR / m) · 0.619 / (0.619 + Kn) · (1 + c_K), Kn = ℓ / R",
    source: "Beresnev, Chernyak & Fomyagin, J. Fluid Mech. 219, 405 (1990)",
  },
  reheating: {
    tex: tex`\Gamma_i = \frac{\gamma\, k_\mathrm{B} T}{\hbar \Omega_i} + \Gamma_{\mathrm{recoil},i}`,
    text: "Γ = γ k_B T / (ħ Ω) + Γ_recoil",
  },
  "corner-frequency": {
    tex: tex`f_{c,i} = \frac{\kappa_i}{2\pi\,\gamma_\mathrm{s}}, \qquad \gamma_\mathrm{s} = 6\pi\eta R, \qquad \langle x_i^2 \rangle = \frac{k_\mathrm{B}T}{\kappa_i}`,
    text: "f_c = κ / (2π γ_s), γ_s = 6πηR; ⟨x²⟩ = k_BT / κ",
    source: "Berg-Sørensen & Flyvbjerg, Rev. Sci. Instrum. 75, 594 (2004) (levtrap.rates.liquid_block)",
  },
  "recoil-dipole": {
    tex: tex`\frac{\Gamma_i}{\Omega_i} = \frac{\omega\, P_\mathrm{sca}}{5\, m c^2\, \Omega_i^2}`,
    text: "Γ/Ω = ω P_sca / (5 m c² Ω²): a point dipole's scattered photons",
    source: "Jain et al., Phys. Rev. Lett. 116, 243601 (2016); arXiv:2607.09896 (levtrap.derived.recoil_ratio)",
  },
  recoil: {
    tex: tex`\begin{gathered} \frac{\Gamma_{\mathrm{recoil},i}}{\Omega_i} = \frac{1}{2 m \omega \Omega_i^2} \oint \Big| \frac{\partial \mathbf{F}}{\partial u_i} \Big|^2 d\Omega, \\ \frac{\partial \mathbf{F}}{\partial u_i} = \mathbf{G}_i - i k\, (\hat{u}_i \cdot \hat{n})\, \mathbf{F} \end{gathered}`,
    text: "Γ/Ω = ∮ |∂F/∂u|² dΩ / (2 m ω Ω²), ∂F/∂u = G_u − i k (u·n) F: the position information in the scattered far field F. |k (u·n) F|² gives the scattered photons, |G_u|² the beam photons (what the sphere scatters from the field's gradient), the rest their cross term. A plane wave gives ω P_sca n² / (2 m c² Ω²) · (⟨(u·n)²⟩ + (u·e_in)² − 2 (u·e_in)(u·⟨n⟩))",
    source: "Tebbenjohanns, Frimmer & Novotny, PRA 100, 043821 (2019) (backaction = information); plane-wave limit: Jain et al., PRL 116, 243601 (2016), Seberson & Robicheaux, PRA 102, 033505 (2020) (levtrap.rates)",
  },
  crossover: {
    tex: tex`\frac{\gamma(p)\, k_\mathrm{B} T}{\hbar \Omega_i} = \Gamma_{\mathrm{recoil},i}`,
    text: "the pressure p where gas heating γ(p) k_B T / (ħ Ω) equals recoil heating",
  },
  "lens-focus-shift": {
    tex: tex`\begin{gathered} \Delta\mathbf{r} = \mathbf{P}^{*}_{\text{as set}} - \mathbf{P}^{*}_{\text{aligned}}, \\ \mathbf{P}^{*} = \arg\min_{\mathbf{P}}\, \operatorname{Var}_{I}\, W(\mathbf{u}; \mathbf{P}) \end{gathered}`,
    text: "Δr = P*(as set) − P*(aligned), P* the point that minimises the intensity-weighted variance of the wavefront error W",
    source: "ray trace of the Thorlabs Zemax prescription (levtrap.lens)",
  },
  "lens-clipping": {
    tex: tex`L = 1 - \frac{\sum_{\text{rays through}} I}{\sum_{\text{all rays}} I}`,
    text: "L = 1 − (power of the rays that pass both surfaces) / (power of the beam)",
    source: "ray trace of the Thorlabs Zemax prescription (levtrap.lens)",
  },
  "trap-axis-tilt": {
    tex: tex`\alpha = \arccos \left| \hat{\mathbf{e}}_{\text{axial}} \cdot \hat{\mathbf{d}} \right|`,
    text: "α = arccos |e_axial · d|, between the trap's axial mode and the beam's direction",
  },
  "mirror-reflected": {
    tex: tex`\frac{P_\text{focus}}{P_\text{beam}} = e^{-2\rho_\mathrm{h}^2 / w^2} - e^{-2R^2 / w^2}`,
    text: "P(focus) / P(beam) = exp(−2 ρh² / w²) − exp(−2 R² / w²): the Gaussian beam's power between the hole and the rim",
    source: "geometric optics on the paraboloid (levtrap.mirror; Lieb & Meixner, Opt. Express 8, 458 (2001))",
  },
  "mirror-rim-angle": {
    tex: tex`\alpha_\mathrm{rim} = 2 \arctan \frac{R}{2f}, \qquad \rho = 2f \tan\frac{\alpha}{2}`,
    text: "α_rim = 2 arctan(R / 2f), from ρ = 2f tan(α/2) on the paraboloid; above 90° when R > 2f",
    source: "the paraboloid z = ρ² / 4f − f about its focus (levtrap.mirror)",
  },
  "cavity-coupling": {
    tex: tex`\begin{gathered} \hbar g_i = x_{\mathrm{zpf},i} \left| \hat{u}_i \cdot \nabla G \right| \\ G = -\frac{\operatorname{Re}\alpha}{4} E_c\, f(\mathbf{r})\, \mathbf{E}^{*}(\mathbf{r}) \cdot \hat{\boldsymbol{\epsilon}} \\ E_c = \sqrt{\frac{2\hbar\omega}{\varepsilon_0 V}}, \quad V = \frac{\pi w_c^2 L}{4} \\ x_\mathrm{zpf} = \sqrt{\frac{\hbar}{2 m \Omega}} \end{gathered}`,
    text: "ħg = x_zpf |u · ∇G|, G = −(Re α / 4) E_c f(r) E*(r) · ε: the particle scatters the beam's field E into the cavity's mode f, of field E_c per photon; at a node, ħg = (Re α / 4) E_c k |E| x_zpf",
    source: "Delić et al., PRL 122, 123602 (2019); Gonzalez-Ballestero et al., PRA 100, 013805 (2019) (levtrap.fields.cavity)",
  },
  "cavity-cooling": {
    tex: tex`\Gamma_\mathrm{opt} = A_{-} - A_{+}, \qquad A_{\mp} = \frac{g^2 \kappa}{(\Delta \pm \Omega)^2 + \kappa^2/4}`,
    text: "Γ_opt = A− − A+, A∓ = g² κ / ((Δ ± Ω)² + κ²/4): the cavity scatters phonons out at A− and in at A+",
    source: "Marquardt et al., PRL 99, 093902 (2007); Wilson-Rae et al., PRL 99, 093901 (2007) (levtrap.fields.cavity)",
  },
  "cavity-occupation": {
    tex: tex`\bar{n} = \frac{\Gamma_\mathrm{heat} + A_{+}}{\Gamma_\mathrm{opt} + \gamma}, \qquad \bar{n}_\mathrm{min} = \frac{A_{+}}{\Gamma_\mathrm{opt}}`,
    text: "n = (Γ_heat + A+) / (Γ_opt + γ): the gas's and the light's heating against the cavity's cooling and the gas damping; the cavity alone reaches A+ / Γ_opt",
  },
  "cavity-frequency": {
    tex: tex`\begin{gathered} m\Omega^2 = m\Omega_\mathrm{s}^2 - k(0) + k(\Omega) \\ k(\Omega) = \frac{|\partial G|^2}{\hbar} \left[ \chi(\Delta - \Omega) + \chi(\Delta + \Omega) \right] \\ \chi(x) = \frac{x}{x^2 + \kappa^2/4} \end{gathered}`,
    text: "m Ω² = m Ω_s² − k(0) + k(Ω): the cavity's spring k at the motion's own frequency Ω replaces its static spring k(0); Ω_s is the frequency with the static spring",
    source: "the optical spring: Aspelmeyer, Kippenberg & Marquardt, Rev. Mod. Phys. 86, 1391 (2014) (levtrap.fields.cavity)",
  },
  "cavity-photons": {
    tex: tex`n_\mathrm{c} = \frac{|G|^2 / \hbar^2}{\Delta^2 + \kappa^2/4}`,
    text: "n_c = (|G| / ħ)² / (Δ² + κ²/4): the photons the particle scatters into the cavity",
  },
} satisfies Record<string, Formula>;

export type FormulaId = keyof typeof FORMULAS;
