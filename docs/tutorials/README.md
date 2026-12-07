# Tutorials

Worked examples. Each one gives the clicks in the app, the numbers you should
see, and a Python script that computes the same numbers. If your numbers differ,
check the build under Help → About first: the numbers here come from `main`.

| Tutorial | What you learn | Script |
|---|---|---|
| [The dark trap of Illetschek et al.](dark-trap.md) | Reproduce the headline result of arXiv:2607.09896: a WS₂ sphere held just past a dark focus, where photon recoil heats it 7× less than a silica sphere in a tweezer | [`tutorial_dark_trap.py`](../../examples/tutorial_dark_trap.py) |
| [Cooling with a cavity](cavity-cooling.md) | Add a cavity to a tweezer, read the cooling rate and the occupation, and pick the detuning (after Delić et al., Science 2020) | [`tutorial_cavity_cooling.py`](../../examples/tutorial_cavity_cooling.py) |

Run a script from the repository's root:

```bash
pip install -e .
python examples/tutorial_dark_trap.py
```

`tests/test_tutorials.py` runs both scripts' setups and checks the numbers on
these pages, so a page that goes out of date fails CI.

**Where to look in the app.** The strip at the bottom shows the verdict, the
trap frequencies and the depth. Everything else is under **More** at its right
end: damping, heating, recoil, and the cavity's coupling, cooling and
occupation. Click any number to see its formula, its inputs and the model
behind it.
