# %% [markdown]
# # Quick start
#
# One solve: a 100 nm silica sphere in a 200 mW, NA 0.8 tweezer at 1064 nm.
# SI units in, SI units out. Then how sure each number is: the inputs a lab
# never knows exactly, each moved alone (#159).

# %%
from levtrap.solve import solve

setup = {
    "version": 1,
    "particle": {"radius": 100e-9, "material": "SiO2"},
    "environment": {"pressure": 1e-4, "gas": "N2"},
    "trap": {"fields": [{"kind": "beam", "id": "beam1", "wavelength": 1064e-9, "power": 0.2,
                         "focus": {"kind": "lens", "NA": 0.8}, "polarisation": "x"}]},
}
r = solve(setup)
print("held:", r["stable"])
for m in r["modes"]:
    print(f"f_{m['name']} = {m['frequency'] / 1e3:.1f} kHz")
print(f"depth = {r['depth']['kT']:.0f} kT, particle at {r['thermal']['temperature']:.0f} K")

# %% [markdown]
# The setup is plain JSON: every key, its unit and default are in
# [the setup reference](../setup.md), and `setup.schema.json` validates it.
# The result's blocks are described in
# [ARCHITECTURE.md](https://github.com/macroscopicquantumoptics/levtrap/blob/main/docs/ARCHITECTURE.md).
#
# ## How sure is each number?
#
# `spread=True` solves again with the radius ±5 %, the density ±3 %, n ±0.01
# and the power ±10 %, each alone, and says which moves each number most.

# %%
r = solve(setup, spread=True)
for key, row in r["spread"]["outputs"].items():
    first = row["by"][0]["input"] if row["by"] else "nothing"
    print(f"{row['label']:22s} {row['low']:.4g} to {row['high']:.4g} {row['unit']:3s}  moved most by {first}")
print(r["spread"]["flips"] or "the verdict holds over every range")
