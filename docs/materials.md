# Material presets

Every material the app's picker offers: where it has a refractive index
(n + ik), its value at 1064 nm, its density, the temperature at which it
melts, decomposes or softens (the particle temperature warns against it,
#160) and the exact source of each number. Outside the wavelengths listed
the app asks for n and k, and the engine refuses the preset with the range
it has.

The TMDs (WS₂, MoS₂, WSe₂, MoTe₂, MoSe₂) stay at 1550 nm: their bulk n, k
come from arXiv:2607.09896 (k an upper bound), and at other wavelengths you
type n and k. Not offered, and why: vaterite is birefringent and
spherulitic, so a sphere's single n would mislead; the laser-cooling crystals
(YLF and others) need a sourced data set first.

For any other material, or your own sample, give the index as a table:
`particle.nk`, rows `[wavelength (m), n, k]`, interpolated linearly at each
beam's wavelength. In the app, Particle → "n, k from refractiveindex.info or
a measurement…" searches the refractiveindex.info database (public domain)
or reads a measurement pasted or opened from a file.

Written by `python3 -m levtrap.materials` from `levtrap.materials`;
`tests/test_materials.py` fails when it is out of date.

| Material | n, k at | n at 1064 nm | Density [kg/m³] | Limit | Source |
|---|---|---|---|---|---|
| SiO2 | 0.21-3.71 um | 1.4496 | 2200 | melts at 1986 K | n: Malitson (1965) Sellmeier; density: Brückner (1970), fused silica; k (1550 nm): arXiv:2607.09896 Table I |
| Si | 0.25-1.45 um and 1550 nm | 3.5518 + 8.34e-05i | 2330 | melts at 1687 K | n, k: Green, Sol. Energy Mater. Sol. Cells 92, 1305 (2008), 0.25-1.45 um (300 K); 1550 nm: arXiv:2607.09896 Table I |
| WS2 | 1550 nm only | — | 7500 | — | arXiv:2607.09896 Table I (1550 nm only; k is an upper bound) |
| MoS2 | 1550 nm only | — | 5060 | — | arXiv:2607.09896 Table I (1550 nm only; k is an upper bound) |
| WSe2 | 1550 nm only | — | 9320 | — | arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound) |
| MoTe2 | 1550 nm only | — | 7990 | — | arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound) |
| MoSe2 | 1550 nm only | — | 6990 | — | arXiv:2607.09896 Table S1 (1550 nm only; k is an upper bound) |
| Diamond | 0.23-0.76 um and 1064 nm and 1550 nm | 2.3902 | 3515 | — | n: Peter (1923) Sellmeier, 226-760 nm; Philipp and Taft (1964), 1064 and 1550 nm; k = 0; density from the lattice constant of Stoupin and Shvyd'ko (2011) |
| Polystyrene | 532 nm and 1064 nm and 1550 nm | 1.5694 + 9.23e-07i | 1050 | softens (glass transition) at 373 K | n, k: Zhang et al., Appl. Opt. 59, 2337 (2020), 532, 1064 and 1550 nm; density: Polymer Handbook (1999) |
| Si3N4 | 0.31-5.50 um | 2.0112 | 3170 | decomposes at 2173 K | n: Luke et al., Opt. Lett. 40, 4823 (2015) Sellmeier, 0.31-5.5 um (LPCVD film); k = 0; density: CRC Handbook 105th ed. (bulk) |
| GaP | 1064 nm and 1550 nm | 3.1057 | 4138 | melts at 1730 K | n: Bond, J. Appl. Phys. 36, 1674 (1965), 1064 and 1550 nm; k = 0 (below 5e-6): Khmelevskaia et al., Appl. Phys. Lett. 118, 201101 (2021); density: Ioffe NSM archive |
| TiO2 | 0.43-1.53 um | 2.4789 | 4250 | melts at 2116 K | rutile, ordinary ray (it is birefringent: the sphere takes n_o): Devore, J. Opt. Soc. Am. 41, 416 (1951), 0.43-1.53 um, k = 0; density from the lattice constants of Burdett et al. (1987) |
| PMMA | 0.40-2.00 um | 1.4748 + 1.25e-06i | 1180 | softens (glass transition) at 378 K | n, k: Zhang et al., Appl. Opt. 59, 2337 (2020), 0.4-2 um; density: Polymer Handbook (1999), 1.17-1.20 g/cm^3 |
| Au | 0.19-1.94 um | 0.2585 + 6.97i | 19300 | melts at 1337 K | n, k: Johnson and Christy, Phys. Rev. B 6, 4370 (1972), 0.19-1.94 um; density: CRC Handbook 105th ed.; strongly absorbing: see the particle temperature |
| Ag | 0.19-1.94 um | 0.0400 + 7.61i | 10500 | melts at 1235 K | n, k: Johnson and Christy, Phys. Rev. B 6, 4370 (1972), 0.19-1.94 um; density: CRC Handbook 105th ed.; strongly absorbing: see the particle temperature |
