"""The slides of the teachers' page (docs/teaching/README.md, #142).

    pip install -e .[examples]
    python examples/teaching_figures.py

One slide-sized picture (16:9) per exercise, drawn from the engine's numbers,
into docs/teaching/. It prints the numbers the page quotes; the app's lessons
(app/src/screen/lessons.ts) pin the same numbers in lessons.test.ts.
"""

import copy
import math
import pathlib

from levtrap.solve import solve


class _Pyplot:
    """matplotlib.pyplot, imported when a slide is drawn: tests/test_teaching.py
    imports the setups here without matplotlib, which the tests do not install."""

    def __getattr__(self, name):
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as pyplot

        pyplot.rcParams.update({"font.size": 18, "axes.spines.top": False, "axes.spines.right": False, "svg.hashsalt": "levtrap"})
        return getattr(pyplot, name)


plt = _Pyplot()

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "teaching"

# the app's presets (app/src/screen/presets.ts)
TWEEZER = {
    "version": 1,
    "particle": {"radius": 1e-7, "material": "SiO2"},
    "environment": {"pressure": 1e-4, "temperature": 300, "gas": "N2", "medium_index": 1},
    "trap": {"fields": [{"kind": "beam", "id": "beam1", "wavelength": 1.064e-6, "power": 0.2,
                         "focus": {"kind": "lens", "NA": 0.8}, "mode": {"type": "lg", "indices": [0, 0]},
                         "polarisation": "x"}]},
}
PAUL = {
    "version": 1,
    "particle": {"radius": 1e-7, "material": "SiO2", "charge": 30},
    "environment": {"pressure": 1e-4, "temperature": 300, "gas": "N2", "medium_index": 1},
    "trap": {"fields": [
        {"kind": "paul", "geometry": "linear", "rf_voltage": 300, "rf_frequency": 5000, "dc_voltage": 0,
         "endcap_voltage": 5, "r0": 1e-3, "z0": 2e-3, "geometry_factors": {"radial": 1, "axial": 0.3}},
        {"kind": "gravity", "g": [0, -9.81, 0]},
    ]},
}
BOTTLE = {
    "version": 1,
    "particle": {"radius": 3e-7, "material": "WS2"},
    "environment": {"pressure": 1e-4, "temperature": 300, "gas": "N2", "medium_index": 1},
    "trap": {"fields": [
        {"kind": "beam", "id": "b1", "wavelength": 1.55e-6, "power": 0.2596, "focus": {"kind": "lens", "NA": 0.311},
         "mode": {"type": "lg", "indices": [0, 0]}, "polarisation": "circular+"},
        {"kind": "beam", "id": "b2", "coherent_with": "b1", "wavelength": 1.55e-6, "power": 0.5404,
         "focus": {"kind": "lens", "NA": 0.5703}, "mode": {"type": "lg", "indices": [1, 0]},
         "polarisation": "circular+", "phase": math.pi},
    ]},
}

SLIDE = dict(figsize=(12.8, 7.2), dpi=100)


def changed(setup, edit):
    s = copy.deepcopy(setup)
    edit(s)
    return s


def freq(result, axis="x"):
    return next(m["frequency"] for m in result["modes"] if m["name"] == axis)


def save(fig, name, title):
    fig.suptitle(title, fontsize=24, x=0.06, ha="left")
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    fig.savefig(OUT / f"{name}.svg", metadata={"Date": None})
    plt.close(fig)


def power():
    powers = [0.05, 0.1, 0.2, 0.4, 0.8]
    fs = [freq(solve(changed(TWEEZER, lambda s, p=p: s["trap"]["fields"][0].update(power=p)))) for p in powers]
    print(f"power: f_x {fs[2] / 1e3:.1f} kHz at 200 mW, {fs[3] / 1e3:.1f} kHz at 400 mW: x{fs[3] / fs[2]:.3f}")
    fig, ax = plt.subplots(**SLIDE)
    ax.plot([1e3 * p for p in powers], [f / 1e3 for f in fs], "o", ms=12, color="#c42a3b", label="levtrap")
    ps = [0.04 + 0.01 * i for i in range(78)]
    ax.plot([1e3 * p for p in ps], [fs[2] / 1e3 * math.sqrt(p / 0.2) for p in ps], color="#5a6170", label="√P")
    ax.set(xlabel="Laser power [mW]", ylabel="Swings along x [kHz]")
    ax.legend(frameon=False)
    save(fig, "1-power", "Double the power: the particle swings √2 ≈ 1.41 times faster")


def radius():
    radii = [50e-9, 100e-9, 150e-9, 200e-9, 300e-9]
    zs = [solve(changed(TWEEZER, lambda s, r=r: s["particle"].update(radius=r)))["equilibrium"][2] for r in radii]
    print("radius: rests " + ", ".join(f"{z * 1e9:.0f} nm" for z in zs) + " past the focus for radii " + ", ".join(f"{r * 1e9:.0f}" for r in radii) + " nm")
    fig, ax = plt.subplots(**SLIDE)
    ax.plot([r * 1e9 for r in radii], [z * 1e9 for z in zs], "o-", ms=12, color="#6d28d9")
    ax.axhline(0, color="#5a6170", lw=1)
    ax.text(250, 25, "the focus", color="#5a6170", ha="center")
    ax.set(xlabel="Sphere radius [nm]", ylabel="Rests past the focus [nm]")
    save(fig, "2-radius", "A bigger sphere is pushed further along the beam")


def na():
    nas = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95]
    fs = [freq(solve(changed(TWEEZER, lambda s, a=a: s["trap"]["fields"][0]["focus"].update(NA=a)))) for a in nas]
    print("NA: f_x " + ", ".join(f"{f / 1e3:.0f}" for f in fs) + " kHz at NA " + ", ".join(map(str, nas)))
    fig, ax = plt.subplots(**SLIDE)
    ax.plot(nas, [f / 1e3 for f in fs], "o-", ms=12, color="#2a78d6")
    ax.set(xlabel="Lens NA (how steeply it focuses)", ylabel="Swings along x [kHz]", ylim=(0, None))
    save(fig, "3-na", "A steeper focus makes a stiffer trap")


def rf():
    fr = [10000, 7000, 5000, 4000, 3200, 3000, 2500]
    rows = []
    for f in fr:
        r = solve(changed(PAUL, lambda s, f=f: s["trap"]["fields"][0].update(rf_frequency=f)))
        rows.append((f, abs(r["paul"]["q"]["y"]), r["stable"]))
    print("rf: " + ", ".join(f"{f} Hz q={q:.2f} {'held' if ok else 'lost'}" for f, q, ok in rows))
    fig, ax = plt.subplots(**SLIDE)
    for f, q, ok in rows:
        ax.plot(f / 1e3, q, "o", ms=14, color="#15803d" if ok else "#b91c1c")
    ax.axhline(0.908, color="#b91c1c", ls="--", lw=1.5)
    ax.text(6.5, 0.95, "q = 0.91: thrown out above", color="#b91c1c", ha="center")
    ax.set(xlabel="RF frequency [kHz]", ylabel="Mathieu q (the voltage's push)")
    ax.invert_xaxis()
    save(fig, "4-rf", "Too slow an RF field throws the particle out (green: held)")


def dark():
    r = solve(BOTTLE, want=["field"])
    plane = r["field"]["planes"]["xz"]
    peak = r["light"]["peak"]
    print(f"dark: {100 * r['light']['fraction']:.2f} % of the peak at the particle, z = {r['equilibrium'][2] * 1e9:.0f} nm")
    fig, ax = plt.subplots(**SLIDE)
    u = [x * 1e6 for x in plane["u"]]
    v = [z * 1e6 for z in plane["v"]]
    im = ax.pcolormesh(u, v, [[i / peak for i in row] for row in plane["I"]], cmap="magma", shading="auto")
    im.set_rasterized(True)  # a picture of the map in the SVG, not 10 000 cells
    fig.colorbar(im, ax=ax, label="Brightness / brightest")
    x, _, z = r["equilibrium"]
    ax.add_patch(plt.Circle((x * 1e6, z * 1e6), BOTTLE["particle"]["radius"] * 1e6, fill=False, color="#5fa8c4", lw=3))
    ax.set(xlabel="x [µm]", ylabel="z, along the beams [µm]", aspect="equal")
    save(fig, "5-dark", "The WS₂ sphere is held in the dark, walled in by light")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for make in (power, radius, na, rf, dark):
        make()
