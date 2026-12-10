# How other physics simulators lay out their screens for newcomers

Issue #191. Question: how do interactive physics and optics simulators lay out
their screens for first-time users, how do they change at phone width, and what
does published evidence say? The answer feeds one decision for `app/DESIGN.md`:
keep the one-screen layout and refine it, or change its structure.

Researched 2026-12-10. Each claim names its source. Where no published finding
exists, this note says so.

## Summary

* Every simulator looked at is **one canvas with controls beside it**. None of
  them is a wizard or starts with a question. PhET adds **screens** (tabs such as
  Intro and Lab), each a separate canvas-plus-panel.
* The only substantial usability evidence is PhET's: more than 200 think-aloud
  interviews. It supports a dominant, directly manipulable scene, few and grouped
  controls, help that appears only on request, and little written guidance.
* Wizards, or "staged disclosure", fail when the steps depend on each other
  (NN/g). Trap parameters do: power, NA and radius all move the same
  frequencies.
* On phones there is almost no evidence. PhET scales a fixed tablet-sized layout
  and does not recommend phones. Falstad hides its side panel behind a toggle.
  Desmos stacks the graph above the expression list.
* Implication: **keep the one-screen layout and refine it.** The evidence
  supports levtrap's structure. The open risk is the phone layout, which no one
  has tested with users.

## The structures

| Simulator | Structure | Newcomer entry | Phone width |
|---|---|---|---|
| PhET (HTML5) | Play area left (most of the screen), control panel right; several **screens** per sim (e.g. Intro, Lab) chosen from a home screen | Intro screen with fewer objects; no instructions on screen | Fixed 1024 × 618 layout scaled to fit; phones "not recommended" |
| Falstad CircuitJS | Canvas plus a right-hand sidebar (Reset, Run/Stop, speed sliders, circuit description) and a top menu; editing through right-click menus | A running example circuit from the Circuits menu | Sidebar and top menu collapse behind hamburger toggles; canvas takes the width |
| Desmos graphing | Expression list beside the graph; you start typing in the list | Empty graph, cursor in the list | Graph stacked above the expression list; on-screen keypad always on for touch and can be minimised |
| UB JavaOptics tweezers applet | Trap section on the left (the bead can be dragged, force arrows, net force shown under it); right panel with two tabs, *Experimental settings* and *Force analysis* | The trap drawn with default values | Desktop Java applet; no phone version |
| Optical Tweezers Toolbox (OTT) GUIs | MATLAB launcher, then one window per step (beam, then T-matrix, then force profile), joined by workspace variables | Launcher that lists the apps | Desktop only |

Sources: PhET [layout][phet-ii], [screens][bal-guide], [layout bounds][joist],
[device support][phet-help]; Falstad [UIManager.ts][falstad-ui]; Desmos [API
changelog v1.11.2][desmos-log], [WCAG report][desmos-acr]; [UB
applet][ub-tweezers]; [OTT GUI example][ott-gui].

No usability study of Falstad, Desmos, the UB applet or OTT turned up. For
those, the table describes what they do, not whether it works.

## What the evidence says

### PhET: the only large body of findings

Adams et al., "A Study of Educational Simulations Part II: Interface Design"
([source][phet-ii]): more than 200 think-aloud interviews with 89 students,
mostly non-science majors, across 52 simulations over three years. The findings
that bear on levtrap:

* **The scene comes first.** Students always tried to manipulate objects in the
  play area before using the control panel. In the projectile sim, every student
  clicked the cannon first. A large play area with a separate control panel
  worked. Different background colours kept the two areas apart, and without them
  students tried to drag tools out of the panel.
* **Controls placed in the play area can be overlooked**, and can make students
  overlook the panel: in one early version, students used the play-area controls
  but never found the panel.
* **Few, grouped controls.** Students hesitated at panels with more than about
  three groups of three similar controls. One to three words per label worked
  best, and students did not understand abbreviations.
* **Text in the play area distracted** students from exploring on their own.
* **Tabs.** Fewer than one student in ten clicked standard-looking menus or tabs.
  Large, bright, coloured tabs in the upper left were noticed.
* **Help.** Help that stayed on screen and directed actions limited exploration.
  Help that appeared on request and then got out of the way worked better. Only
  one interviewee in a year used the heaviest help ("Megahelp").
* **Start-up.** A busy, animated start screen overwhelmed students. A simpler
  start with one prompt worked better.
* **Direct manipulation.** Click-and-drag was the most natural motion. A
  mode-switching interface failed.
* **Sliders and typed numbers.** Sliders drew more exploration. Typed numbers
  were preferred for homework and lab tasks.

Part I ([source][phet-i]) adds that the sims engage students and teach well
mainly when the student's own questions drive the interaction.

PhET's later framework, **implicit scaffolding** (Podolefsky, Moore & Perkins,
[arXiv:1306.6544][implicit]), puts the guidance into the design ("affordances,
constraints, cueing, and feedback") rather than into written instructions. Moore,
Herzog & Perkins ([CERP 2013][moore13]) found that students could use such a sim
in class with no usage instructions, without frustration outweighing the value.

**More written guidance means less exploration.** Chamberlain et al. ([CERP
2014][chamberlain]) gave 210 chemistry students the same PhET sim with a
heavily, moderately or lightly guided worksheet. Exploratory interaction fell
from 85 % (light) to 68 % (moderate) to 9 % (heavy), p < 0.0005. Students in
all three conditions stayed engaged. The study measured engagement, not
learning.

PhET's **screens** (Intro, then Lab) are its way of doing progressive
disclosure: the Intro screen has fewer objects. The Balancing Act teacher guide
says the Intro screen "was added to help simplify the investigation"
([source][bal-guide]). No study found compares screens with a single screen.

### Wizards and question-first starts

No simulator in the set uses a wizard. NN/g ([wizards][nng-wiz]) recommends
wizards for novices and for rare tasks such as setup. It warns that wizards cost
more clicks, cannot be interrupted gracefully, and make it hard to compare
information from different steps. On staged disclosure ([progressive
disclosure][nng-pd]), NN/g says: "It is problematic when the steps are
interdependent and users must alternate between them." A trap is exactly that
case: the particle, the beam and the lens all move the same three frequencies,
and the point is to change one and watch the result.

A question-first start ("what do you want to find out?") appears in none of the
tools looked at. The nearest evidence is indirect. PhET Part I says engagement
depends on the student's own questions. Chamberlain et al. show that imposing
the questions cuts exploration. Together they suggest that a question offered as
an optional *way in* (a preset plus things to try) is safer than a gate in front
of the scene.

### Phones

There is no published usability study of any of these simulators at phone width.

* **PhET** lays every screen out at 1024 × 618 ("the usable area of an
  iPad2/3/4 in Safari") and scales it uniformly to fit the window
  (`Math.min` of the two ratios) ([joist ScreenView.ts][joist]). Its help centre
  lists iPad Safari as supported and phones as "not recommended"
  ([source][phet-help]). PhET's answer to phones is to scale down, not to reflow.
* **Falstad** shrinks its sidebar to between 128 and 166 px and, on mobile,
  hides it and the top menu behind "hamburger-style checkbox toggles", giving the
  canvas the full width ([UIManager.ts][falstad-ui]).
* **Desmos** stacks the graph above the expression list when the calculator is
  narrow, and added an option to minimise the keypad there ([changelog
  v1.11.2][desmos-log]). Its WCAG 2.2 report rates target size as only partly
  met because the space between the keypad and the list "may be too narrow on
  small screens such as mobile phones" ([ACR][desmos-acr]).
* NN/g's one line on mobile is that deferring secondary material "is also a key
  guideline for mobile design" ([source][nng-pd]).

All three keep the canvas visible on a phone and move the controls under it or
behind a toggle. None switches to a different structure such as a wizard or a
page per step.

## Implications for levtrap

The choice in #191 is: keep the one-screen layout and refine it, or change its
structure. The evidence favours **keep and refine**.

1. **The structure matches what worked at PhET.** The structure is a dominant
   scene, the parts clickable in it, a separate panel for the selected part
   (the inspector), and controls grouped and few (`app/DESIGN.md` caps the
   inspector at six inputs). The PhET findings support each of these.
2. **No evidence supports a wizard**, and NN/g's warning on interdependent
   steps applies directly. A question-first start should stay an optional way
   in (the preset picker and its "things to try"), not a step in front of the
   scene. Chamberlain et al. show that heavy guidance cuts exploration.
3. **Refinements the evidence points to:**
   * Keep text off the scene. PhET found that text in the play area distracts.
     Check the labels and corner notes against this.
   * Keep the islands visibly apart from the scene. Students missed controls
     placed in the play area and confused the two areas when their backgrounds
     matched.
   * The plots drawer's tabs are a known risk: fewer than one student in ten
     clicked standard-looking tabs. Make the tabs look clickable, or point to
     them from the strip.
   * Keep help on request. The "every number explains itself" rule already
     matches what PhET found.
   * PhET's Intro and Lab screens suggest one refinement: a preset could start
     with fewer parts shown. That is progressive disclosure inside the one
     screen, not a new structure.
4. **Phones are where levtrap is ahead of the evidence, and untested.** levtrap
   reflows: the parts become a row under the results, and the drawer is under
   the strip. Desmos and Falstad do the same kind of thing. PhET does not, and
   does not recommend phones. No study shows which works for newcomers. The
   usability protocol (`docs/usability/README.md`) excludes phones unless a
   sixth session is added. Adding that session is the cheapest way to get
   evidence.

## Sources

* [phet-ii]: Adams et al., *A Study of Educational Simulations Part II: Interface Design*, J. Interactive Learning Research 19 (2008). https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm
* [phet-i]: Adams et al., *Part I: Engagement and Learning*, same journal. https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm
* [implicit]: Podolefsky, Moore & Perkins, *Implicit scaffolding in interactive simulations*. https://arxiv.org/abs/1306.6544
* [moore13]: Moore, Herzog & Perkins, *Interactive simulations as implicit support for guided-inquiry*, CERP 2013. https://pubs.rsc.org/en/content/articlehtml/2013/rp/c3rp20157k
* [chamberlain]: Chamberlain, Lancaster, Parson & Perkins, *How guidance affects student engagement with an interactive simulation*, CERP 15, 628 (2014). https://pubs.rsc.org/en/content/articlelanding/2014/rp/c4rp00009a
* [bal-guide]: PhET, Balancing Act teacher guide. https://phet.colorado.edu/files/teachers-guide/balancing-act-html-guide_en.pdf
* [joist]: PhET joist, `ScreenView.ts`. https://github.com/phetsims/joist/blob/main/js/ScreenView.ts
* [phet-help]: PhET help centre, running sims. https://phet.colorado.edu/en/help-center/running-sims/general
* [falstad-ui]: Falstad CircuitJS1, `ts/UIManager.ts`. https://github.com/pfalstad/circuitjs1/blob/master/ts/UIManager.ts
* [desmos-log]: Desmos API changelog. https://www.desmos.com/api/changelog
* [desmos-acr]: Desmos accessibility conformance report. https://desmos.com/acr
* [ub-tweezers]: Universitat de Barcelona JavaOptics, optical tweezers applet. https://www.ub.edu/javaoptics/docs_applets/Doc_TweezersEn.html
* [ott-gui]: Optical Tweezers Toolbox, GUI example. https://ott.readthedocs.io/en/draft162/Example-Gui.html
* [nng-wiz]: NN/g, *Wizards: Definition and Design Recommendations*. https://www.nngroup.com/articles/wizards/
* [nng-pd]: NN/g, *Progressive Disclosure*. https://www.nngroup.com/articles/progressive-disclosure/

[phet-ii]: https://phet.colorado.edu/publications/archive/PhET%20Interview%20Paper%20Part%20II.htm
[phet-i]: https://phet.colorado.edu/publications/archive/PhET%20interview%20Paper%20Part%20I.htm
[implicit]: https://arxiv.org/abs/1306.6544
[moore13]: https://pubs.rsc.org/en/content/articlehtml/2013/rp/c3rp20157k
[chamberlain]: https://pubs.rsc.org/en/content/articlelanding/2014/rp/c4rp00009a
[bal-guide]: https://phet.colorado.edu/files/teachers-guide/balancing-act-html-guide_en.pdf
[joist]: https://github.com/phetsims/joist/blob/main/js/ScreenView.ts
[phet-help]: https://phet.colorado.edu/en/help-center/running-sims/general
[falstad-ui]: https://github.com/pfalstad/circuitjs1/blob/master/ts/UIManager.ts
[desmos-log]: https://www.desmos.com/api/changelog
[desmos-acr]: https://desmos.com/acr
[ub-tweezers]: https://www.ub.edu/javaoptics/docs_applets/Doc_TweezersEn.html
[ott-gui]: https://ott.readthedocs.io/en/draft162/Example-Gui.html
[nng-wiz]: https://www.nngroup.com/articles/wizards/
[nng-pd]: https://www.nngroup.com/articles/progressive-disclosure/
