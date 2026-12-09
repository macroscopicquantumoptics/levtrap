# Usability test: five people, three tasks

Issue #137. Before changing the layout again, watch real people use levtrap and
write down where they get stuck. Five users find most of the problems. Guessing
finds only the ones we already know.

This folder holds the protocol (this page), the [recording
sheet](recording-sheet.md) and, once the sessions are done, the write-up
(`findings.md`, from [the template](findings-template.md)). **No session has
been run yet.** A person has to run them: this cannot be done in code.

## Who

| # | Who | Why |
|---|---|---|
| P1 | A high-school student | The learning mode and the question-first start (#140, #142) are for them |
| P2 | A student of a subject other than physics | Plain words: does a non-physicist read the verdict? |
| P3 | A physics student who has not seen levtrap | The common user: knows optics, not this screen |
| P4 | A researcher in the group | Knows the physics and the papers, not the app |
| P5 | Someone outside the group | Without our jargon |

Do not recruit anyone who has already used levtrap. Write down each person's
background (no names) on their sheet.

## Before each session

1. Use the deployed site, the current `main` build. Write the build (Help →
   About) on the sheet.
2. Clear the site's storage, or use a private window, so the start window shows
   as it does on a first visit.
3. One laptop, a mouse, a normal window size. Do not use a phone, unless a
   sixth session is added to test it.
4. Ask whether you may record the screen and the voice. Record only if they
   agree. Delete the recordings once the write-up is done.

## What to say

Read this aloud, word for word:

> We are testing the website, not you. Nothing you do is wrong: if something
> is hard, that is the website's fault, and that is what we want to find.
> Please think aloud: say what you are looking for, what you expect to
> happen, and what surprises you. I will read you three tasks. I can't help
> you while you work on them, but you can stop a task whenever you like.
> Afterwards I will answer every question.

## The tasks

Read each task aloud, then hand over a card with the same words. **Do not
help, hint or point.** If they ask, say "What would you try?" Stop a task after
**8 minutes** and mark it not finished.

1. *"Is a glass sphere 200 nm across held by this laser? How firmly?"*
   (The start window's preset is the 200 mW tweezer. "This laser" means the
   one on the screen.) Finished when they say yes and give either a frequency
   or the depth.
2. *"What is the biggest sphere this trap can hold?"* Finished when they name
   a radius or a diameter, by any route (the sweep, the question "Which
   particle sizes work?", or trial and error).
3. *"Is 1550 nm or 1064 nm better for this particle?"* Finished when they
   choose one and give a reason from the screen, such as a deeper trap or a
   higher frequency. Either answer counts if the reason is on screen.

## What to record

For each person and task, use the [recording sheet](recording-sheet.md):

- **finished**: yes or no, and the answer they gave;
- **time**: from the end of reading the task until they give their answer
  or stop;
- **every hesitation**: a pause of more than about 5 s, a hover without a
  click, or a click undone. Write where on the screen it happened;
- **every wrong click**: what they clicked and what they meant to do;
- **what they expected**: quote what they said when the screen surprised
  them;
- **the route they took**: the start window's questions, the editor, the
  search box, the sweep or the lessons.

## After the five sessions: the write-up

Copy [`findings-template.md`](findings-template.md) to `findings.md`. For each
problem, write:

- what happened, with a quote;
- **how many of the five hit it** (this ranks the problems);
- the task and the part of the screen;
- a proposed fix, as small as will do.

Then file each fix as an issue, or add it to the question-first start issue
(#140) if it concerns the start. Link the issues from `findings.md`.

A problem that only one person hit still goes in the list. Rank it below the
problems that several people hit.

## What the protocol does not test

- The engine's numbers. These are checked in [`../validation`](../validation/README.md).
- Phones and tablets. Add a sixth session on a phone if the five show
  layout problems.
- Expert workflows such as calibration (My trap, #143) or the Python export.
  These need a separate test with researchers.
