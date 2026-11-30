# Licence

Copyright 2026 the levtrap contributors.

**levtrap** is a derivative work of the Optical Tweezers Toolbox (OTT)
version 1, ported from MATLAB to Python.  It is released under the same
licence as OTT v1:

**Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)**
<https://creativecommons.org/licenses/by-nc/4.0/>
(full legal code: <https://creativecommons.org/licenses/by-nc/4.0/legalcode>)

You may share and adapt this work for **non-commercial purposes only**,
provided you give appropriate credit, link to the licence and indicate if
changes were made.

## Original work — notice retained from OTT v1

> Copyright 2007-2018 The University of Queensland.
>
> This package and its component files are copyright 2007-2018 by
> The University of Queensland.  Except where otherwise noted, this
> version is released under the Creative Commons
> Attribution-NonCommercial 4.0 International License.
>
> To view a copy of this license, visit
> http://creativecommons.org/licenses/by-nc/4.0/.

OTT source: <https://github.com/ilent2/ott> (v1.5.x, commit
`e6736643e5f3664783d4301e901c47e81ae62728`).

## How to cite

If you use this software, please cite the OTT paper:

T. A. Nieminen, V. L. Y. Loke, A. B. Stilgoe, G. Knöner, A. M. Brańczyk,
N. R. Heckenberg and H. Rubinsztein-Dunlop, "Optical tweezers computational
toolbox", *J. Opt. A: Pure Appl. Opt.* **9**, S196–S203 (2007).

Please cite levtrap itself too: the README's "How to cite" section and
`CITATION.cff` give the entry.

## Changes relative to OTT

The physics routines listed in `PLAN.md` (progress log) were translated to
Python/NumPy; behaviour follows OTT except where noted with `# OTT:`
comments in the source and in the progress log.

## Third-party components

* NumPy (BSD-3-Clause), used unmodified.
* SciPy (BSD-3-Clause) is used only by the tests, to check the engine's own
  NumPy versions of a few SciPy routines (`src/levtrap/_numeric.py`).
* `levtrap._numeric.brentq` is translated from SciPy's
  `scipy/optimize/Zeros/brentq.c`, under SciPy's licence:

  > Copyright (c) 2001-2002 Enthought, Inc. 2003, SciPy Developers.
  > All rights reserved.
  >
  > Redistribution and use in source and binary forms, with or without
  > modification, are permitted provided that the following conditions
  > are met:
  >
  > 1. Redistributions of source code must retain the above copyright
  >    notice, this list of conditions and the following disclaimer.
  >
  > 2. Redistributions in binary form must reproduce the above
  >    copyright notice, this list of conditions and the following
  >    disclaimer in the documentation and/or other materials provided
  >    with the distribution.
  >
  > 3. Neither the name of the copyright holder nor the names of its
  >    contributors may be used to endorse or promote products derived
  >    from this software without specific prior written permission.
  >
  > THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
  > "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
  > LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
  > A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
  > OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
  > SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
  > LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
  > DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
  > THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
  > (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
  > OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
* The web interface loads Pyodide (MPL-2.0) and Plotly.js (MIT) from a CDN.
