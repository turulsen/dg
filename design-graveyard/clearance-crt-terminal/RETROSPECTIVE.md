# Clearance: A-Cell as a CRT terminal (abandoned)

**Branch:** this one (`design-graveyard/clearance-crt-terminal`), forked
from `main` after v3.39.0 (PR #140).
**Status:** abandoned at the mock-up stage (2026-12-09). Nothing was built.
`main` was never touched.

## What was attempted

On the Clearance screen (`index.html`), the A-Cell choice is a manila
folder stamped EYES ONLY, like the Agent and Friendly ones. The idea was
to swap that folder for an old CRT monitor. The Mors Scientia seal
would sit on its screen, and a blinking terminal would ask for the
Handler password right there. A-Cell's own password gate would be
reached only from direct links.

Two rounds of renders, desktop and phone:

1. **Drawn in CSS** (`mockups/r1-*.html`, `renders/r1-*.jpg`): a beige
   plastic case with a nameplate, vents, knobs and a power LED. The
   screen had green phosphor, scanlines and a vignette. The seal sat
   in the middle with a glow, with "MORS SCIENTIA EST // HANDLER"
   under it and a `> LOG IN` prompt with a blinking block cursor. A
   wrong password showed ACCESS DENIED.
   The Handler's verdict: **it looked like a toy.** Also: no Handler
   text; the cursor should blink small at the top, as on a real
   terminal; and the logo should sit below the prompt, not behind a
   "screen saver" filter.
2. **A real photo** (`mockups/r2-*.html`, `renders/r2-*.jpg`): a DEC
   VT220 terminal from Wikimedia Commons (`File:DEC vt220.jpg`,
   CC0). It was cut out of its room with ImageMagick, keyboard
   included (`mockups/vt220-cutout.png`). The screen was mapped onto
   the angled glass with a `matrix3d` perspective transform worked out
   from the glass's four corners. A small `login:` prompt sat at the
   top left, under a dim `MORS-SCIENTIA (ttyA0)` line. The seal was
   drawn crisp below the prompt lines, with no scanlines over it. A
   wrong password showed `Login incorrect` and a fresh `login:`.
   The Handler's verdict: **not liking it.**

## Why it was dropped

Neither round looked right to the Handler. The drawn monitor read as a
toy. The photo was more real, but next to two flat folders, an angled
terminal with a full keyboard took up a lot of space and didn't sit
with the rest of the page. The folder trio stays.

## If it's revisited

- A straight-on photo would avoid the perspective mapping and the bulky
  keyboard. A CC0 photo of three IBM monitors (`File:IBM 5151, 5153,
  5154 monitors.jpg`) was found but couldn't be downloaded from the
  development environment.
- Keep the terminal the size of a folder, not bigger.
- Typing the password on Clearance needs a change to the hand-off: A-Cell
  reads `sessionStorage.dg_acell_pw` to skip its gate.

The mock-up pages load `../../../assets/...` for the site's own fonts,
textures and seal, so open them from a checkout of this branch.
