# Tutorials

These tutorials are worked examples. Each one lists the clicks in the app, the
numbers you should see and a Python script that prints the same numbers.

The app can also walk you through each one. Open
<https://macroscopicquantumoptics.github.io/levtrap/> and pick a tutorial at the
top of the **Start from a trap** window, which opens on your first visit and
under **≡ → Start from a preset**. The same list is under **Help (?) →
Tutorials**, at the top right. The screen then highlights each control in turn
and moves on as you click it. If your
numbers differ, first check the build under Help → About, since the numbers here
come from `main`.

| Tutorial | What it shows | Script |
|---|---|---|
| [The dark trap of Illetschek et al.](dark-trap.md) | The headline result of arXiv:2607.09896: a WS₂ sphere held just past a dark focus, where photon recoil heats it 7× less than a silica sphere in a tweezer | [`tutorial_dark_trap.py`](../../examples/tutorial_dark_trap.py) |
| [Cooling with a cavity](cavity-cooling.md) | How to add a cavity to a tweezer, read the cooling rate and the occupation, and choose the detuning, compared with Delić *et al.*, Science 2020 | [`tutorial_cavity_cooling.py`](../../examples/tutorial_cavity_cooling.py) |

Run a script from the root of the repository:

```bash
pip install -e .
python examples/tutorial_dark_trap.py
```

The test file `tests/test_tutorials.py` runs the setups of both scripts and
checks every number quoted on these pages. Thus, a page that goes out of date
fails CI.

The app shows the verdict, the trap frequencies and the depth in the strip at
the bottom of the screen. All other numbers are under **More**, at the right end
of that strip. These include the damping, the heating, the photon recoil and the
cavity's coupling, cooling rate and occupation. Clicking any number opens its
formula, its inputs and the model behind it.
