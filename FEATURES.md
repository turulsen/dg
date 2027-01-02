# Features & Architecture Reference

A system-level reference for this project: what's built, what each
piece is actually *for*, how it works under the hood, and what's still
open. Written so someone without this project's history — a fresh
session working on the `firebase-migration` branch, say — can
understand what a bug report is actually describing without having to
reverse-engineer it from the code alone. Pairs with `BUGFIXES.md`
(every bug ever fixed, chronologically) and `README.md` (the shorter
player/Handler-facing overview).

**Branch note:** most of this document describes the architecture as it
stood on `claude/delta-green-agent-hub-sn79d4` — Google Sheets (via Apps
Script) as the backend, Google Drive for images/audio. **That backend is
retired as of v2.0.0 (2026-09-30, Code.gs v97):** every page now reads
and writes Firestore and Firebase Storage directly (see §12). The page
and feature descriptions (§1–§8) still hold; §9–§11 (Apps Script
actions, the Sheets data model) are history now — useful for old
records and the one-time migration, not for how a live call works.
Check the current code before trusting a specific function name.

---

## 1. Pages and what they're for

| Page | Who uses it | Purpose |
|---|---|---|
| `index.html` | Everyone | Boot-splash animation, then a three-folder chooser: **Agent** (player), **Friendly** (one-shot player, pregen) or **A-Cell** (Handler, password-gated). Entry point for the whole site. Since v3.4.0 the folders lie fanned on the black page: tilted, a sheet sticking out of each, a taped-on handwritten label (`data-hand` on `.cc-tab`, drawn by `::after`; the tab's own text stays for screen readers), and one mark each in CSS (paper clip and `delta-green-triangle.png` on Agent, a coffee ring clipped to the Friendly folder, an EYES ONLY stamp on A-Cell). |
| `friendly.html` | One-shot players | Pick a pregenerated Agent (`friendly/pregens.json`, built by `scripts/pregens/`) and play. The picker (v3.5.0) shows each pregen as an open folder, `fileHtml()`: the flap's seal is `assets/mors-scientia-seal.png` used as a CSS mask so it takes the group's ink (`GROUP_LOOK`: short label, tab colour, ink), tilted by `hashOf(id)`, which also gives the case number and which line `remark()` pencils on the flap (since v3.45.0 on every file, an operation's pregen with its own `remark`; else from the first Bond, a weapon, the best skill or a Motivation); `body.fr-picking` hides the folder frame while choosing, and "Back to …'s file" returns to the dossier. The dossier itself (v3.5.2) stands in Agent Hub's manila folders (`#fr-tab-strip` CSS): "Choose Agent" behind, the Agent's surname handwritten on the front tab in the group's ink (`--tw-ink`, set in `pick()`). Then: read-only dossier, every stat/skill/weapon rolls via the Dice Roller, HP/WP/SAN kept on paper. No Firebase sign-in unless the pregen is in a Cell (then its id — a valid Agent Code shape, e.g. `FR-USSS-PPD` — signs in through `exchangeAgentToken` like any Agent and rolls into that Cell's `dice_rolls` feed; no backend or rules change was needed). The Dice Roller takes its identity from the page (`dgDice.setIdentity`), never from the device's own roster. Since v3.45.0 the group **Operations** holds a published scenario's own pregens (`p.operation`; `scripts/pregens/operations.js`): under its chip a second row (`#fr-ops`) has one chip per operation, each card carries an "Op." stamp (`.fc-op`), and the dossier opens with the pregen's `quote` (`.fr-quote`, two lines on a phone, a tap shows it all). `p.san_cards` goes with the Agent made from it (`dgAgentSheet.pregenToState` → `sanCards`), shown on the Agent File under Roll SAN / SAN loss as three cards face down (`sanCardsHtml`, `data-a=scard`; their lines as printed on the scenario's handouts), each turned (saved in `sanCards.turned`) or turned back with a tap. |
| `agent-hub.html` | Players | A player's own hub and each Agent's whole file: one folder per Agent in this browser's roster, plus "+ New Recruit" (the creation wizard since v3.0.0, §5). Since v3.4.0 the folders stand as a stack (`#tab-strip` CSS in the page; A-Cell keeps the shared flat tabs): `layoutStack()` gives each shown folder's tab the next position (thirds, halves under 560px) in standing order, the open one last at the front (`order:99`); the name is handwritten in the ink from `data-ink` (by roster position), the code typed from `data-no`. Each `.tw` spans the stack but takes taps only on its tab and visible strip (`pointer-events` on the pseudo-elements). Past `STACK_MAX` (6) Agents, `ah-switching` shows only + New Recruit, the **Agents (N) ▾** menu folder and the open one, at any width. An Agent's tab has the Agent File paper, which since v2.7.0 is the character sheet (§5; the rest lives in the Field Notes notebook), and **Appearance & photos ▾ / Cell ▾** drop-downs beside the photo (§5; one Appearance & photos drop-down since v3.24.0), Evidence, and (if unassigned) a Cover Identity search box. `?code=CODE[#appearance|#photos]` opens one Agent. |
| `dg-agent-portal.html` | -- | Retired (the three-tab Agent Portal); forwards old addresses to Agent Hub / the Fabricator. See §5. |
| `404.html` | -- | The not-found page; forwards old `stats/index.html?load=CODE` links (the original character sheet, removed in v3.3.0, §2) to that Agent on Agent Hub, and `?new=1` to New Recruit. |
| `a-cell.html` | Handler | The Handler's dashboard, password-gated. Tabs: **Play** (every Agent, simplified, for running the table), **Cells** (group Agents under a Handler), **Evidence** (file documents/photos, scoped to a Cell or campaign-wide), **Sheet** (dense Excel-style roster), **Music** (Table Radio broadcast controls), **Admin** (delete/restore Agents, including Agent-File-only entries). |
| `dg-id-creator.html` | Players | A standalone, older fake-ID-card generator. Superseded by the Field IDs tab's own Fabricator; kept in the repo, not linked from anywhere, no code system of its own left. |
| `notes/index.html` | Players & Handler | Player Notes — a shared/private notebook scoped to a Cell. See §3. |
| `field-id.html` | Players | The Field ID Fabricator (was the Agent Portal's Field IDs tab): agency/era credential cards from `assets/field-id-cards.js`. Lives in the Field Notes notebook; opened directly it forwards there. |
| `the-incursion.html` | Players | The Incursion tables (what first brought the Agent to Delta Green): read them, roll them, or pick lines with the shared picker (`assets/incursion.js`). Linked from Agent Hub. See §2. |

**Field Notes notebook (live since v2.1.0):** a leather notebook (`assets/field-notes.js`/`.css`)
on every player page, replacing the floating Table Radio pill and Dice
Roller panel and folding Agent File, Field ID, Requisition, Radio, Dice,
Notes, Evidence, Rules and Settings into one place. Not on A-Cell. Full
design and the record of each feedback round:
`docs/field-notes-widget/SPEC.md`.

**Split mode (v2.9.0, PR #69; desktop only).** The **Split** brown tab
(`data-fn="split"`, under Settings) puts the Agent File on the left page
(`[data-fn-slot=split-left]`, in place of `.fn-holder`) and the brown
tabs' pages on the right. `state.split` and `state.splitView` are kept in
`localStorage` as `dg_fn_split` / `dg_fn_split_view`; Evidences is the
default.
- **Notes** shows the whole Notes page (`notes/index.html?embed=notebook`,
  `[data-fn-slot=embed-notes]`) instead of the two-page spread.
- `show('agentfile')` lands on the right-page view, since the file is
  already on the left.
- A roll from the left page turns the right one to the Dice Roller
  (`onRollStart`).
- `renderSplitLeft()` redraws the left paper only when the Agent or their
  loaded record changes.
- The Field ID Fabricator's two-page spread still takes over both pages.
- While Split is on, the card holder's pockets and the radio pager are
  out of reach.
- A phone (≤759px) never splits, and the tab is hidden there.

Pages are HTML files with inline CSS/JS plus the shared scripts in
`assets/` (data tables in `assets/data/`, the DD Form 315 / spreadsheet
readers in `assets/sheet-io/`); `notes/` has its own small file set. No
build step, anywhere.

**3D dice (v3.40.0).** The Dice Roller (`assets/dice-roller.js`) decides
every result as before; `assets/dice3d.js` (an ES module on the vendored
three.js r160, `assets/vendor/three/`, MIT) only shows it. The roller puts
a `#dr-tray` in its face area and `import()`s the module the first time
an `IntersectionObserver` sees that area on screen (the notebook's Dice
page, or the floating panel opened). `createTray(host, { style })` returns
`roll([{ die, value }], style)` (v3.40.1: a real throw on cannon-es
physics, `assets/vendor/cannon/` -- the tray's floor and four walls are
what the camera frames, inset; the dice start apart on a grid by the
throwing side and are thrown across with spin; `simulate()` steps at 60
a second until every body sleeps and records each frame; then each die's
`core` (the numbering, inside the body's group) is turned by one of the
die's own symmetries (`symmetry()`: a turn mapping its corners onto its
corners) so `value` sits on the face that landed up, and the frames play
back in real time -- a die left leaning is thrown again, unseen, up to 12
times, the best kept; numbers are turned by their face's symmetry to read
from the viewer), `show()` (at rest),
`setStyle()`, `resize()`, `destroy()`; it draws only while dice move. The
dice are data, `DICE[id] = { shape, labels, read, size }` (`d4` read at
the top corner; `d10t` is the tens die, 00-90; opposite faces add up as on
real dice), and the looks too, `STYLES[id]` (Glass: transmission glass,
additive glowing numerals, a rubber mat with a printed grid, a cool lamp
and a green back light; Ivory: procedural bone texture, engraved inked
numerals, pebbled leather with a stitched rim, a warm lamp); every
corner is softened (the hull of small spheres at the corners), shadows
are soft (VSM) with a contact shadow under each die. `registerDie()` /
`registerStyle()` add custom ones. Choice: `localStorage.dg_dice_style`
(`glass`, the default, `ivory` or `flat`), set in the notebook's Settings
→ Dice, which fires `dg-dice-style`. Flat dice whenever 3D can't run (no
WebGL, `prefers-reduced-motion`, Flat, the import failing) and for a roll
with no 3D die (a d3, d100, more than 10 dice); the flat faces get the
numbers every time, hidden behind the tray (`#dr-face-area.dr-3d`).
`dgDice._last3d()` is a test hook. A-Cell's own panel only shows Live
Rolls, so it has no tray.
v3.41.0: **the result in the tray.** When a 3D throw lands, the roller's
`showReadout()` calls the tray's `highlight(true)` (the value's numeral on
each die gets a lit material -- each look's own `lit` colour, see v3.43.0 below -- and, up to four dice, a small point light over it) and
`clearMiddle(.45)` (the settled dice slide apart, half to each side,
kept inside the tray), then puts `.dr-readout` in the middle: the big
number, a line (the skill or die, then `23 ≤ 55` / `> 55` on a d%
against a target, or the dice added up with the modifier), and the
tier in its colour. `clearReadout()` takes it away at the next roll, a
die pick or a flat roll; a look change keeps it. **The skin picker**
(v3.43.0, replacing v3.41.0's Ivory | Black switch): `.dr-look` on the
tray's rim, bottom right, shows the skin's swatch and name; it opens
`.dr-skins`, a strip of nine round swatches (a radiogroup; arrows move,
Escape closes without closing the notebook, a tap outside closes). A
swatch sets `dg_dice_style` and fires `dg-dice-style`;
the physics floor's front edge is inset (`floorBounds` z1) so dice don't
settle under it. A throw now waits for the tray to load (up to 4 s) --
see `BUGFIXES.md`, "The first roll was always flat". `dgDice._tray3d()`
is a test hook.
v3.41.1: **typewriter type.** The roller asked for JetBrains Mono, which
no page loads, so it fell back to the device's system mono. `#dr-panel`
now sets `--dg-widget-font` to Courier Prime (on the panel only, so
Table Radio's widget keeps its own) and `--dr-type` to Special Elite for
the tray's number, line and tier, the rim toggle, the die buttons, the
result label, Recent Rolls and ROLL. Every page with the roller already
loads both fonts.
v3.43.0: **nine skins.** `SKINS` in `dice-roller.js` lists them in the
picker's order, each with its swatch, the readout's colour and glow
(`--dr-ro`, `--dr-ro-glow` on the tray) and the rim (`--dr-rim`,
`--dr-rim2`); `paintTray()` applies them. `STYLES` in `dice3d.js` has a
look for each: `glass`, `ivory`, `gunmetal` (blued steel on felt),
`bakelite` (oxblood phenolic on walnut), `redacted` (matte black, red
glowing numbers, steel table), `brass` (on baize; `flat: true` numbers
without the engraved highlight, which read pale on metal), `bloodstone`
(on slate), `amber` (smoky glass, gold glow) and `void`, the Eldritch
Horror skin (black glass with glowing violet veins, on an original
ritual circle: rings, a seven-pointed star, made-up marks). Every look
has `lit` (the rolled number's ink and halo, `solid` to paint it on a
light body, and the small lamp's colour), so `highlight()` no longer
special-cases ivory. Numbers in Special Elite (Redacted, Void) aren't
cached until the font has loaded. Settings → Dice lists all nine and Flat.
v3.44.0: on a roll against a target, `showReadout()` sets `--dr-ro` and
`--dr-ro-glow` on the number itself from the tier's colour (the same one
the tier word and the result box use), so the number reads green, orange,
gold or red; with no target the skin's values on the tray apply.

---

## 2. The original character sheet (`stats/`, removed in v3.3.0)

**What it was:** the app's first character sheet and creator, a direct
multi-file port of **[pigeon-labs-stack's DELTA-GREEN-STATS](https://github.com/pigeon-labs-stack/DELTA-GREEN-STATS)**
("Pigeon" in this project's history): point-buy or dice-roll stats, the
professions, bonus skills, Bonds, equipment, themes, Live Play's tracker
bar, a wizard, five import formats and a background Cloud Save. The
Agent File replaced it as the sheet players play from (v2.7.0, §5),
Agent Hub's New Recruit replaced its creation and imports (v3.0.0), and
v3.3.0 (v2 plan milestone M4) deleted the folder. Saved characters kept
its format (`characters/{code}.character_json`, the v1 state), so
nothing needed migrating.

**What lives on:**
- Its data tables, in `assets/data/`: `professions.js` (`professions`),
  `bonds.js` (`bonds`), `bio.js` (`bioData`, `motivationsData`) and
  `equipment-data.js` (`DG_EQUIPMENT_CATALOG`), loaded on first use by
  New Recruit and the Agent File. PolyForm Noncommercial 1.0.0, notice
  in each file and `assets/data/LICENSE-UPSTREAM.md`.
- Its DD Form 315 reader/writer and Google Sheets reader, in
  `assets/sheet-io/`: `window.dgSheetPdf = { build(state), download(state),
  read(file) }` (the fillable template sits next to it; pdf-lib loads
  from a CDN on first use) and `window.dgSheetXlsx = { read(file) }`
  (JSZip from a CDN). The notebook's Settings → Export → PDF calls
  `download`; New Recruit's import calls the readers
  (`assets/agent-import.js`).
- The bonus skill packages, now `dgRecruitData.BONUS_PACKAGES`
  (`assets/recruit-data.js`), which `scripts/pregens/build.js` also reads.
- Its in-page yes/no, now `window.dgConfirm(message, {ok, cancel})` in
  `assets/field-notes.js` (on every player page), because `confirm()`
  shows nothing in an iOS home-screen app.
- Old links: `404.html` forwards `stats/index.html?load=CODE` to
  `agent-hub.html?code=CODE` and `?new=1` to New Recruit.

**Motivations and Mental Disorders, apart (v2.6.0, PR #66).** Motivations
are `bio.motivations` (text), Mental Disorders `bio.disorders` (an
array of names). `assets/disorders.js` (`window.dgDisorders`) holds the
18 disorders from `rules-reference.html`'s Violence / Helplessness /
Unnatural tables, each with its kinds, trigger and effect; a name not on
the list is the player's or Handler's own words. An older save with no
`bio.disorders` is read apart by `splitText()` (lines marked `Disorder:
…`, or starting with a known disorder's name or alias); the Agent File
does this through `dgRules.disorders()` / `normalizeBio()`. The printed
DD Form 315 has one box 12 for both: `combine()` writes Motivations,
then one `Disorder: …` line per disorder, so a re-import splits them
again. A-Cell's dossier lists them under their own heading with each
one's trigger.

**The Incursion.** What first brought the Agent to Delta Green, part
of the Agent the way Motivations are. One module, `assets/incursion.js`
(`window.dgIncursion`), holds the five tables (Environment D4, Vector
D6, Cover Story D8, Complication D10, Incursion D12) and a picker: roll
all, roll or choose any one line (mix and match), and/or write it
freehand. The text follows the picks until the player writes their own;
"Rewrite from the lines above" hands it back. Value shape: `{ picks:
{environment, vector, cover, complication, incursion}, text, custom }`
(picks are 1-based rows, 0 = not chosen). Where it lives:
- New Recruit's Incursion step, saved in the character as
  `bio.incursion`;
- the Agent's record, `characters/{code}.incursion`, with `by`
  (`player`/`handler`) and `updated_at`, written by
  `dgStore.saveIncursion()` (merge, so the Agent File's saves never wipe
  it). The record's copy wins over the one inside the character;
- the Agent File shows it, via `dgAgentSheet.incursionText()`, and the
  Contract opens with it (`>incident_on_file:`);
- A-Cell's dossier shows it, and the Handler can edit it there
  (`set_incursion`), using the same picker;
- `the-incursion.html` uses the same picker.

---

## 3. Player Notes (`notes/`)

**What it's for:** a shared/private notebook scoped to a Cell — the
place players actually jot down clues, NPC names, theories, and
in-character journal entries during and between sessions, with a
Handler-visible Shared feed alongside each Agent's own private tab.

**How it's built:** [Editor.js](https://editorjs.io/) as the block
editing engine (migrated from a hand-rolled contenteditable version
early on — see `BUGFIXES.md`'s Player Notes section for the editing-
instability bugs that motivated the switch). Blocks save individually
via `save_note_block`, polled every ~5s (`list_cell_notes`) so
Cell-mates see updates without a manual refresh.

**Circulate**: a per-block toggle a player can flip to make one of
their own notes visible to the whole Cell without moving it out of
their own tab — the note stays "theirs" but becomes readable by
everyone in the shared feed.

**Tags, the Tags filter, Quick notes and Arrange (v3.2.0, PR #73).**
- **Tagging:** highlight words on your own page and a "Tag as" bar
  (`.dg-notes-tagbar`) offers NPC, Location, Clue and Operation. A tap
  wraps the words in `<span class="dg-tag dg-tag-TYPE" data-tag>`.
  `DgTagInline`, a small Editor.js inline tool, keeps those spans
  through the sanitizer on save, and its "#" in the selection toolbar
  removes a tag.
- **Stored tags:** the block's `tags` list carries the inline tags,
  marked `inline:true`, next to whole-block tags from the Tag popover
  (which also gained Operation). `persistBlockFromSaved` rebuilds the
  inline ones from the HTML on every save.
- **Tags list and search:** the sidebar's Tags list counts names per
  type. A tap sets `tagFilter`: on your page the other blocks get
  `.dg-notes-filtered-out` (hidden, not changed), and the Shared feed
  filters too. `matchesSearch` also matches a tag's name, or its type
  ("npc", "#location").
- **Before this:** the 2026-10-12 play-test found tagging "doesn't
  work". The popover saved a tag, but it was shown nowhere.
- **Quick notes:** the notebook's Quick notes now write `quick:true`.
  Such a block stays off the page and waits in the sidebar's Quick
  notes until "Add to page" inserts it at the cursor (same block id).
  Every page save writes `quick:false`.
- **✎ Arrange:** shows, hides and orders the sidebar's lists (Index,
  Tags, Quick notes, Evidence), in `localStorage` `dg_notes_sidebar`.
- Test: `test_notes_tags_quick_and_arrange`.
- **v3.5.2 finish (2026-10-19):**
  - Headings keep their tags. `DgHeader` extends the vendor Header tool
    so its sanitizer lets the `dg-tag` span through.
  - The toolbar's Tag button (whole-block tag popover) is gone;
    highlighting is the only way to tag.
  - The Tags list counts Quick notes still waiting too. A tag that's
    only its type (older Quick notes) is named by the note's words
    (`namedTag`, also used by the filter).
  - A Quick note written in the notebook while the page is open shows
    under Quick notes at once (`rebuildNotesAndRender_` adds new
    `quick` blocks from the listener without re-rendering the editor).
  - The notebook's Quick notes tag like the page: the text is wrapped
    in the `dg-tag` span and the tag is `{type, label: text, inline:true}`,
    so it keeps the same name after "Add to page".
  - Test: `test_notes_tags_headings_and_quick`.

**Player tours (v3.8.0).** `assets/tour.js` (`window.dgTour`), loaded by
`assets/field-notes.js` on every player page. Nine tours, a few
post-its each: New Recruit (the tab only), Taking a photo, A Friendly as
your Agent, Playing from the Agent File, Sanity, Switching Agents,
Notes, Evidence, Settings. A post-it is the SAN-loss post-it's look over
the dimmed page; the target is lit inside a dashed frame with a red
hand-drawn arrow. Rules:
- **Leave at any moment:** ✕ Exit tour on every post-it, Esc, or a tap
  on the dimmed page. Left or finished, a tour is seen
  (`localStorage` `dg_tours_seen`) and doesn't start by itself again.
- **Starts by itself** the first time its place is on screen
  (`when()` + its steps found), one tour a page load, never over
  another window (SAN post-its, the Oath terminal, the Evidence viewer,
  Notes' "Pick your ink", the boot splash). Not where storage can't
  remember (private mode), nor with `dg_tours_off` = 1 (the test
  suites set it; `new_page(tours=True)` keeps them on).
- **Steps** are skipped when their target isn't on this screen (Split
  on a phone, a label not given). A target inside the notebook's Notes
  page (`iframe[data-dg-embed="notes"]`) is framed through the frame,
  scale included. The frame follows its target (every 200 ms); if the
  target goes away mid-tour the post-it stays centred without a frame.
- **"New · N tours"** stamp beside the notebook (desktop and phone) and
  **Settings → Tours** open the list; a tour from it opens its notebook
  page, or another page with `?tour=ID` (a pending mark in
  `sessionStorage` starts it there).
- **Hub shell (v3.8.1):** in `hub.html` the pages are in the
  `#dg-shell-content` frame; `page()` is that frame's page and targets
  are found (and framed) inside it, as for the Notes frame.
- **Page tours (v3.8.1):** New Recruit, Taking a photo and A Friendly
  as your Agent close the notebook before they start (`toPage()`); on
  their page with nothing to explain yet (no dossier open), a post-it
  says what to open, and the tour stays pending until it is.
- Test: `test_player_tours`.

**Solo mode**: an Agent not yet assigned to any Cell still gets a
fully live, editable Notes panel — keyed to a synthesized
`solo:<agentCode>` pseudo-cell-id instead of blocking them entirely
with a wall of "ask your Handler." The Shared tab is hidden (nothing
to share with yet). The first time a Handler assigns that Agent to a
real Cell, `updateCellMembers()`'s `migrateSoloNotesToCell_()` carries
the solo notes forward onto the real cell_id automatically.
Since v3.44.1 solo mode is only for an Agent who really is in no Cell:
if the Cells can't be read (`dgStore.getCells()`, retried while the
connection comes up), the Notes page, Quick notes, the Mat tab and the
murder board say "Couldn't look up your Cell" with Try again instead of
falling back to `solo:`. And whenever the Notes page or Quick notes open
in the Agent's Cell, `dgStore.adoptSoloNotes()` moves any of the
Agent's own notes still under `solo:` into it. The Mat tab names the
Cell when there's no map, and tells an Agent in no Cell to ask the
Handler.

**Split View / Agent File buttons:** on the standalone Notes page,
**Split View** opens the Field Notes notebook's Split mode (the Agent
File beside Notes) and **Agent File** opens the Agent on Agent Hub.
Split View's button is hidden inside the notebook (its own Split does
that) and below 900px.

**Identity color/font**: each Agent picks (and the backend remembers,
via `save_agent_identity`) an ink color and handwriting-style font, so
Notes visually distinguishes who wrote what without needing names on
every line.

---

## 4. Evidence Locker (formerly "Handouts")

**What it's for:** the Handler's way to hand out in-fiction documents
— case files, photos, clippings — either campaign-wide or scoped to a
specific Cell/Operation, with each item mirrored read-only into every
relevant Agent's own hub view.

**Backend model:** an `Evidence` sheet (one row per item — title,
description, photo, restricted_to a Cell/Operation or blank for
everyone), an `Operations` sheet (folders under a Cell — one Operation
per Cell, see the sheet's own comment for why), and an `EvidenceSeen`
sheet tracking which Agent has opened which item (a purely cosmetic
"unseen" dot, no auth gate).

**Where it shows up:** A-Cell's Evidence tab (create/edit/delete,
full management), `agent-hub.html`'s read-only mirror per Agent
(fetches with that Agent's own code so the backend's Cell-membership
filter can correctly include Cell/Operation-restricted items), and
surfaced inside Player Notes too (Evidence Locker Stage 3). **[Updated
— verified against current code]** Photos upload directly to Firebase
Storage now (Phase 4, same as Face/Outfit Plates below) — the client
uploads the file itself and POSTs back the resulting URL;
`resolveEvidencePhoto_()` in `Code.gs` only still falls back to Google
Drive for a raw `data:` URI, i.e. an older client that never made this
switch. Also now dual-written to Firestore and read live via
`onSnapshot` on A-Cell's Evidence tab and `agent-hub.html`'s mirror —
see §12.

**Restricting an item to Agents** (A-Cell): the checklist and the
"Restricted to:" line show Agent names, not Agent Codes (Agent File
name first, then the sheet's, Friendlies as "Friendly: name"); the
stored value is still the codes.

**Opening an attachment (players; v2.6.0, PR #66):** a
filed photo opens full-screen in `assets/evidence-viewer.js`
(`window.dgEvidenceViewer.open(src, title)`) wherever a player sees
Evidence: the notebook's Evidence page ("Tap to enlarge" under the
photo), Agent Hub's Evidence (the thumbnail) and Notes' evidence modal.
The viewer zooms the photo itself -- pinch, drag to pan, double-tap or
double-click, mouse wheel, `+`/`−`/Fit buttons, Escape or Close -- with
`touch-action:none` on its stage, because pinching the notebook (a
fixed, scaled overlay) zoomed the whole page around a thumbnail on iOS
Safari. Framed in the notebook (Notes), it opens on the top page. A PDF
is never put in an `<img>`: it's an **Open PDF** link (`pdfHref()`: a
Storage URL as is, a `data:` PDF as a `blob:` URL) that Safari's own PDF
viewer opens and zooms in a new tab.

**Terminology note:** the UI-visible label is "Evidence," but this
started life as "Handouts" and some internal names (`HandoutNotes`, a
per-Agent-private-note-on-an-item feature, `save_handout_note`) still
use the old name. Not a bug, just an unrenamed internal detail.

---


**Sharing, languages and formatting (v3.6.0).**
- **Share with:** the form's Share-with rows (Cell, Operation, Language,
  and which of its Agents). Each row is its own `evidence/` document,
  a linked copy: they share a `share_group` id, the file (uploaded once,
  under the first copy's id) and the text; each has its own Operation,
  `restricted_to`, `visible_to` and Released box. Editing any copy saves
  the text and file to all of them; removing a row deletes that copy.
  Every reader is unchanged: a copy is an ordinary item.
- **Language per Cell:** a copy has `lang` (`en` / `hu`) and `texts`
  (`{en:{title,body}, hu:{title,body}}`); its `title`/`body` are the
  ones in its language, so an Agent sees one language and no switch.
  The form's language tabs edit each text; **Translate** calls the
  `translateEvidence` Cloud Function (Handler only; Claude Sonnet 5.5,
  low effort, structured output, Markdown kept). A Cell's last-used
  language is remembered on the device (`localStorage`
  `dg_acell_cell_lang`) for new rows. Items from before v3.6.0 count as
  English.
- **Duplicate** opens a new item filled in from a card; **Share…**
  opens it with a new row added.
- **Formatting:** a toolbar (H1, H2, bold, italic, lists, quote, rule)
  writes a small Markdown subset; `assets/evidence-md.js`
  (`window.dgEvidenceMd.render`, escapes first) draws it in A-Cell, the
  notebook's Evidences (loaded on demand), Agent Hub and Notes. Plain
  older text keeps its lines.
- **Editing:** the body box grows with the text; Edit opens the form
  where the card was (`inlineEdit`, put back after every live redraw).
- Test: `test_acell_evidence_share_languages_format`.

**Gallery (v3.7.0).** A **List | Gallery** switch (`dg-gv-switch`) on
A-Cell's Evidence toolbar, Agent Hub's Evidence filter row, the
notebook's Evidences (also in Split) and Notes' Evidence heading. The
gallery is a pinboard of taped polaroids drawn by
`window.dgEvidenceGallery.html()` (in `assets/evidence-md.js`): a photo
shows the picture, a PDF a stamp, a text-only item its first lines on
lined paper (`plain()` strips the formatting marks); the tilt comes from
the item's id. The choice is kept per device: `dg_evidence_view` on the
players' pages (shared by the notebook, Agent Hub and Notes),
`dg_acell_evidence_view` in A-Cell.
- **A-Cell:** unreleased tiles are faded and stamped; a tap switches to
  List at that card (flashed), where Edit, Duplicate, Share and
  Released are. An open edit form keeps the list up until it closes.
- **Players:** a tap opens that one Evidence (photo or PDF, formatted
  text, private remarks / Your Notes) with **← Back to the gallery**;
  in Notes the small tiles open the usual Evidence window.
- Test: `test_evidence_gallery`.

**Tags (v3.7.0).** Two kinds on each Evidence item, drawn by
`window.dgEvidenceTags` (in `assets/evidence-md.js`):
- **The Handler's labels:** A-Cell's form has a comma-separated
  **Labels** field, stored as `evidence.htags` on every linked copy (the
  Released toggle keeps them). Shown as red stamps on A-Cell's cards
  and for the Agents, who can't remove them.
- **An Agent's own tags:** private, in `handout_notes/{code}_{id}.tags`
  beside the remark (`dgStore.saveHandoutTags`; both saves now merge, so
  neither wipes the other; `listHandoutNotes` returns `tags`). Added in
  the tag row on each card (notebook, Agent Hub, Notes' Evidence window)
  with Enter or a comma, suggestions from the tags already in use, ×
  to remove.
- **Tags filter** beside Operation (notebook, Agent Hub, Notes' Evidence
  list): every label and own tag on the visible items; the gallery
  follows it too.
- Not done: suggestions from the Agent's Notes tags.
- Test: `test_evidence_tags`.

## 5. Agent Portal / Profiling / Agent File

**Now one page, on Agent Hub (unreleased, on `claude/new-session-thjzt6`
with the Field Notes notebook).** The three-tab Agent Portal is retired:
each Agent's Agent Hub tab is their whole file -- the hub's header (photo,
name, line, stamps, Play), the Agent File paper (`agent-sheet.js`: Cell,
Operations, the sheet), **Appearance** (the Profiling brief below) and the
**era photos** (the Agent File's era stack below), then Evidence. The
Profiling and Agent File code moved as it was into `assets/agent-file.js`
(+ `.css`, scoped under `.af-root`): same functions, element ids and
Firestore writes, ONE instance that Agent Hub moves into whichever tab is
open (`dgAgentFile.mount(slot, code)`; `park()` while the hub rebuilds;
`focus('appearance'|'photos')`; `dg-agent-file-saved` /
`dg-agent-file-state` events back to the hub). The form always saves under
the open Agent's code, so renaming renames (the portal guessed the code
from the name or roster). The gate below still holds, as presentation:
Appearance stays open with "N of 22 still to fill in" (and a callout under
Play) until complete, then folds with Edit; the era photos wait until
then. New Recruit's **Profiling** step mounts this same brief, so a new
Agent arrives with a complete Agent File, and since v3.2.0 the brief
fills its empty fields from the character sheet (`afCarryFromCharacter_`). The random generator's tables are shared,
`assets/appearance-gen.js`. The Field IDs tab became `field-id.html`,
embedded in the notebook's Field ID page. `dg-agent-portal.html` only
forwards old addresses (`?code=` -> the Agent's tab, `#cover` -> their
photos, `#ids` -> the Fabricator). What follows describes the pieces as
they were built on the portal; they work the same in their new place.

**The Agent File paper's vitals and Cell (v2.6.0, PR #66).**
The same paper is the notebook's Agent File page and Agent Hub's tab, so
both get these. Next to HP/WP/SAN/BP sits **Roll SAN**: a d100 Sanity
roll against current SAN through the Dice Roller (in the notebook it turns
to the Dice page, as every roll on that page does). Each Cell member
shows with their photo (`dgStore.mainPhoto` of their brief, else its
`face_plate_url`). Tapping a member opens a card under the list: a
larger polaroid, name (KIA stamped), cover name, and their current
HP/WP/SAN/BP from `characters/{code}` `derived`; tap again to close.
`AS.cellMember` returns `photo` and `derived`; `AS.wireMembers(el,
members, loadPhoto)` fills the thumbnails and opens the card, each page
passing its own photo loader (the notebook's `setImage`, Agent Hub's
`loadFacePlate`, or the URL as is for `https:`/`data:`). The listener is
wired once per element and reads the latest members on each tap, since a
page can redraw the paper as more data arrives.

**The paper wears as SAN falls (v3.1.0, PR #72; v2 milestone M3).**
- **Stages:** `assets/agent-paper.js` sets `data-sanity-tier` on the
  Agent File (`wearTier`: 0 at SAN 50+, 1–4 by tens, 5 at 9–1, 6 at 0).
  `assets/agent-wear.css` is generated by `scripts/agent-wear/build.py`;
  edit the script, not the CSS. It draws the wear with `:has()` on the
  whole page the file sits on: Agent Hub's `.paper` (its `::before`,
  z-index 6, above `.paper-content`) and the notebook's `.fn-paper` (its
  `::after`, which replaces the dog-ear while worn). So the stains belong
  to the real sheet, and the wear clears when the notebook turns to
  another page. Every texture is an inline SVG (fractal-noise grain,
  mottling, foxing, a fold, a broken coffee ring, a stain with a tide
  line, ragged blood), defined once as a `--w-*` custom property. Stages:
  grain and faint yellowing; + a fold and foxing; + a coffee ring; + a
  water stain; + the first blood, with the torn edge; + spatter at 0. The
  layer draws at 90% (`WEAR_OPACITY`), and the last stages stay light on
  purpose, so the sheet is playable when INSANE. The ink colour darkens
  a step per stage.
- **Torn edge (stages 5–6):** a mask on the page itself, inside its
  padding so no data is cut. It is 14px deep at the top and bottom (10px
  below 560px, where Agent Hub's page pads 12px) and a gentler 8px (6px)
  on the sides. It lifts while the Appearance reference-image viewer
  (`#aar-detail-overlay`, fixed inside the page) is open, so that viewer
  isn't clipped.
- **INSANE stamp:** from SAN 9 it is placed on the header name: Agent
  Hub's `#ah-title-CODE` via the mount's `stampHost`, or the paper's own
  `.as-name` (`data-wear-stamp`, with `--insane` / `--fill` set by
  `wearVars`). It is worn and patchy from 9 to 6 (about 35%→70%), and
  from 5 the gaps fill in until it is solid at 0. On phones it is smaller
  and starts at the name's left edge.
- **Disorder stamps:** `placeDisorders` scatters one 9px stamp per
  Mental Disorder over the header. On Agent Hub that is `.paper-header`
  and the 34px below its rule (the mount's `disorderArea`); in the
  notebook it is `.as-head`. It rejection-samples positions clear of
  buttons, inputs, the name, the meta lines, the vitals, the INSANE stamp
  and each other. A crowded header lets a stamp spill 36px lower before
  dropping it. The seed is `code|name`, so every spot is the same on each
  drawing and earlier stamps don't move when one is added. The inks go
  red, violet, blue-black in turn. A new one gets `.ap-dis-new` (a
  thump). Stamps are re-placed on resize and once the fonts load.
- **Motion and the off switch:** a new stage fades in
  (`.ap-wear-change`); there is no motion with `prefers-reduced-motion`.
  The notebook's Settings → "Paper wears as SAN falls" (`localStorage`
  `dg_paper_wear`) sets `html.dg-no-wear`, which turns off the wear, the
  tear and both kinds of stamp. The CSS is loaded on Agent Hub and in the
  notebook only, so A-Cell stays clean.
- **SAN 0 marked like KIA:** an Agent at SAN 0 (and with a SAN to lose)
  is struck through with a small INSANE stamp, wherever KIA is shown:
  Agent Hub's tab, header and stamp row (`checkAgentFate` /
  `setAgentFate`, kept live by the paper's `onFate`), the Agent File's
  Cell list and member cards (`fateStamps`), the read-only paper's
  members, A-Cell's Cell cards, dossier and Sheet, and (since v3.2.1)
  the Agents menu, which shows a KIA / INSANE stamp beside the
  struck name. In the Cell list the name is struck in red. The disorder
  stamps keep off Agent Hub's stamp row and are re-placed when it
  changes.
- **Explore the loss (v3.29.0):** every time SAN goes down on the Agent
  File (SAN −, or the SAN loss button's roll), a yellow post-it on top
  of any others: "Lost N SAN (kind)", take a second to describe it, how
  it looks to the people around you (a jump, a cry, a shocked stare, a
  step back). From the second loss in 8 hours (`dg_san_losses_CODE`) it
  adds which belief or Motivation is wearing away. SAN − tapped again
  while it's up counts on the same post-it. Paraphrases the Agent's
  Handbook sidebar "Explore the Loss" (no zero-loss case: a loss roll
  never comes to 0). "Don't remind me" sets `dg_explore_loss` off on
  the device; Field Notes' Settings → Explore the loss turns it back on
  (`exploreOn` / `setExplore` in `agent-paper.js`).
- **KIA like the INSANE stamp (v3.27.0):** at HP 0 the name is struck
  in red with a big KIA stamp across it (`[data-kia-stamp]` in
  `agent-wear.css`, the INSANE stamp's look at full ink, shown with
  wear off too), on Agent Hub's header (`setAgentFate`) and in the
  notebook's Agent File (`placeStamp`, which strikes for KIA as well as
  SAN 0 now). Dead outranks mad: only KIA is stamped then. The small KIA
  tag in Agent Hub's stamp row is gone; the Cell lists keep their small
  tags. Mental Disorder stamps wrap at about 70% of the header's width,
  keep off buttons just outside it (the notebook's part tabs), and one
  with no free spot goes in a row at the foot of the header
  (`.ap-dis-row`) instead of being dropped.
- **Opacity by SAN (v3.2.0):** `wearOpacity` in `agent-paper.js` sets
  `--w-op` on the page, rising point by point with SAN: 49–40 1–5%,
  39–30 6–10%, 29–20 11–25%, 19–10 26–50%, 9–0 51–100%, and 100% at 0.
- **A Bond at 0 (v3.2.0)** is struck through in red: `.ap-bond-broken`
  on the Agent File, `.as-bond-broken` on the read-only paper, and
  `kia-name` on A-Cell's dossier rows.
- **Notebook, v3.2.0:**
  - **Flip through Agents:** the Agent File card flips through this
    player's Agents (`flipAgent`, `myAgents`, sorted by name), with
    ‹ n of N › on the pocket, a card peeking behind, a swipe, and the
    phone header's arrows. A flip sets `dg_stats_cloud_code`, the key
    the Dice Roller follows, then calls `refresh()`.
  - **Evidence sort:** Newest first, Oldest first, A→Z or Z→A, on the
    notebook's Evidence page and on Agent Hub's list, both reading
    `localStorage` `dg_evidence_sort`.
- **Cover Identity lookup (v3.2.0):** on Agent Hub and in the notebook's
  Settings, a lookup now keeps only that name's Agents. Agents with no
  Player Name are no longer kept: on a home-screen app, every Agent ever
  opened by a link or by another player's lookup piled up. An unnamed
  Agent comes back with Load by Code.
- Tests: `test_agent_file_wear`, `test_agent_file_disorder_stamps`,
  `test_insane_struck_like_kia`, `test_bond_at_zero_struck`,
  `test_notebook_flip_agents`, `test_evidence_sort`,
  `test_agent_hub_cover_identity`.

**The Agent File as the character sheet (v2.7.0, PR #67; v2 milestone
M1).** The paper is now the sheet an Agent plays from, in the notebook
and on Agent Hub. Plan and milestones: M1 (this), M2 the New Recruit
wizard, imports and PDF export, with the old sheet only behind Settings
(v3.0.0), M3 the sanity meter's look (v3.1.0), M4 deleting `stats/`
(v3.3.0, §2).
- **`assets/agent-rules.js`** (`window.dgRules`): the rules as pure
  functions on the saved state, no page code. Max values (HP = ⌈(STR+CON)/2⌉,
  WP = POW, SAN = POW×5 capped at 99 − Unnatural), clamped `adjust`,
  `stepBp` (± POW), the skills list with specialties, marks
  (`lpCheckedSkills`; never Unnatural, only at 1%+), `improve` (+1D4 per
  mark), `sanLoss(state, amount, kind)` returning the events it sets off
  (`disorder` | `insanity` | `breaking` | `zero` | `incident`), `adapt`,
  `addBond` (score = CHA), Motivations (`bio.motivations`, rolled from
  `assets/data/bio.js`'s `motivationsData`) and Mental Disorders (`bio.disorders`;
  a disorder triggers on a loss of 2+ when `dgDisorders` says its trigger
  is losing 2+ SAN; the disorder then takes hold, and its post-it offers
  projection onto a Bond to repress it, not a free SAN roll).
  `normalizeBio` splits an older combined text.
- **`assets/agent-live.js`** (`window.dgAgentLive.session(code, char)`):
  one session per Agent Code shared by every paper on the page. `update`
  applies a change and saves 700ms later; an `onSnapshot` on that
  document takes another device's change unless a save of its own is
  pending. Since v3.3.0 a save goes through `dgStore.saveCharacterMerged`:
  a transaction that reads the latest copy and lays this device's
  changes since the last saved state (`base`) over it, numbers both
  sides moved getting both moves; a failed save retries (2/5/10/20/30 s,
  and on `online`); a document the Handler deleted is never recreated. Edit mode is
  a copy (`beginEdit` / `cancelEdit` / `commitEdit`); leaving with unsaved
  edits asks first.
- **`assets/agent-paper.js`** (`window.dgAgentPaper.mount(el, ctx)`) draws
  play and Edit modes with delegated `data-a` actions; post-its go in a
  full-page `#ap-posts`. Rolls go through the Dice Roller, which now
  dispatches `dg-dice-result` (and posts it into child frames); the paper
  falls back to a local roll after 6 s. Since v3.44.2 a catalog weapon
  (`DG_EQUIPMENT_CATALOG`, `type: 'weapon'`) becomes an `lpWeapons` row
  via `catWeaponRow()` (the Agent's % in `system.skill`, damage or
  lethality, range, ammo, `fromEquip: true`), from Weapons' own
  + From catalog (play and Edit) or from Gear & Armor's; Edit's rows have
  headings and placeholders.
- **New fields** in `character_json`: `sanLog` (incidents and episodes),
  `adapted{violence,helplessness}`. Everything else uses the old sheet's
  fields (`derived`, `sanity`, `lpCheckedSkills`, `lpWeapons`, `lpNotes`,
  `equipment`, `bonds`, `bio`), so no migration.
- **Photos full size (since v3.46.2 in A-Cell too):** `assets/dg-plate-viewer.js`, loaded by Agent Hub and `a-cell.html`, opens a tapped Face or Outfit Plate (`.ap-plate-img`) and, in A-Cell's Agent File, the photo at its head (`.ac-paperpic`), with ‹ › through the file's photos and Download named "<Agent> - <plate> - <era>".
- **Save from Edit** calls `dgFieldNotes.oath({code, name, changes})`: the
  changes and the five lines, then `CAN WE CALL ON YOU? [Y/N]`, resolving
  true on Y and false on N/Escape.
- **Agent Hub:** Play, the DEX post-it and `#af-vitals-section` are gone;
  `dgAgentFile`'s instance moves into the drop-down under the photo
  (`focus('appearance')` and an incomplete brief open it). The notebook's
  Rules page opens with `missionHtml()` instead of the Oath.
- Not changed: Firestore rules, Cloud Functions, Code.gs. The old sheet
  (`stats/`) still worked next to it, until v3.3.0 removed it.

**The Agent File in parts, and its drop-downs (v2.8.0, PR #68).** Play-
testing found the one long paper hard to read, so it's grouped:
- **Five numbered parts** (`part()` in `agent-paper.js`, `data-part`):
  `stats`, `skills`, `psyche` (Bonds, Motivations | Mental Disorders,
  Sanity adaptation), `kit` (Weapons, Wounds | Gear & Armor), `record`
  (Incursion, Operations; not in Edit). Edit adds part 0, `personal`
  (Personal data and the physical description). A jump index
  (`data-a=jump`) scrolls to each. **Find a skill…** (`data-u=skill-find`)
  hides the rest and is re-applied after every redraw.
- **Looks:** the parts' headings are styled by a class on the paper,
  `ap-look-form` (default) / `ap-look-folder` / `ap-look-stamp`, from
  `localStorage` `dg_paper_look`. The notebook's Settings → Agent File look
  sets it (`dgAgentPaper.setLook`); every paper on the page switches at once,
  other frames through the `storage` event.
- **Drop-downs beside the photo.** On Agent Hub, `.ah-drop-btns` holds
  Appearance ▾ (the drop now opens with the physical description,
  `#ah-desc-CODE`, above the Profiling form), Era photos ▾ (`#af-photos`
  moved into `#ah-era-CODE` as the form is into `#ah-appear-CODE`, and sent
  home before `park()`; `focus('photos')` opens it) and Cell ▾ (drawn by
  the paper: `api.toggleCell()`, the open state kept on the element across
  redraws). A CSS grid puts them in a row beside the name on a desktop and
  in a column under the photo at 560px and below. The paper is mounted with
  `appearanceOutside: true` there. In the notebook the paper draws its own
  folds under the photo: Appearance (the description), Era photos (each
  active era's Face and Outfit Plates from `ctx.brief`, and a link to make
  them on Agent Hub) and Cell.
  **v3.24.0: Appearance & photos.** The Era photos button and drop-down
  (`#ah-era-CODE`) are gone: `placeAppearance()` puts `#af-photos` first
  in `#ah-appear-CODE`, above the description and the form, and hides it
  while the brief is incomplete (`.af-photos-wait`); `focus('photos')`
  opens the same drop-down. The brief ends with the era question
  (`#af-era-q`, radios `af_photo_era`, kept out of the saved brief; starts
  on `campaign_era`, else the first era, else the 2020s), shown until the
  Agent has a photo; then the remake tick (`#af-remake`) instead. Submit
  (labelled "Submit brief & make photos" while the question shows) saves
  the picked era as `active_eras`/`campaign_era` and runs `afDarkroom_()`:
  the era's prompts (`autoGenerateEraPrompts`, now one promise per era),
  the Face Plate, then the Outfit Plate (`generatePlateImage`, now a
  promise resolving once saved), each step a line on `#af-darkroom`, an
  all-green Records Division terminal ("PROFILE TRANSMITTED TO RECORDS
  ... FILED", "SURVEILLANCE DESCRIPTION, 2020s ... DRAFTED", "DEVELOPING
  FACE PLATE ... IN THE TRAY", "PRINTS FILED. DARKROOM CLEAR."). A failure
  says why in the same voice (the 3-images-per-10-minutes limit:
  "DARKROOM AT CAPACITY"), with Try again (skips what's done). **+ Another
  era** (`initEra`) and each era's **New photos** run the darkroom too;
  the era page's prompts are folded under Prompts. The remake tick
  redrafts the first era's prompts and develops new photos after an edit;
  Edit re-enables Submit within the same visit.
  **v3.26.0: Start from a photo.** The Reference Image box moved to the
  top of Appearance (outside `#dg-form`, same ids, still the Face Plate's
  likeness reference). Choosing a photo, or **Fill in from this photo**,
  runs `afReadPhoto_()`: the photo shrunk to 1024px JPEG, sent to the new
  `describeReferencePhoto` function (`dgStore.describeReferencePhoto`;
  Claude; the prompts' 10-per-10-minutes limit; never who the person is),
  which returns only `AF_PHOTO_FIELDS` (age_range and sex from fixed
  lists, the face, hair, posture, marks and expression as short phrases).
  `afFillFromPhoto_()` fills them (class `af-from-photo`, green); never
  the clothes, name, nationality or build; sex and age only when blank,
  the character sheet's locked ones marked `af-from-sheet` (blue); a mark
  goes when the field is edited. The green terminal shows the read, a
  summary line what was filled and kept; a failure changes nothing.
  v3.26.1: it's one card (`#af-pcard`, the whole card picks a photo;
  `afPhotoState_()` sets its words for empty / photo / reading / done /
  fail); the longer explanation behind an **i**; a saved reference photo
  (`ref_image_link`) shows in the slot and can be read again
  (`afPhotoData_()` fetches it); an unreachable function (Firebase's
  "internal") says the photo reader may not be set up on the server yet.
  v3.26.2: the Claude calls in `functions/index.js` (generatePrompt,
  describeReferencePhoto, generateBondDescription) read the reply with
  `replyText_()` (every text block, joined) and explain an empty one with
  `replyProblem_()` (a refusal, max_tokens, an API error); they run with
  `SHORT_JOB` (`max_tokens` 16000, effort low), leaving room for the
  model's thinking. translateEvidence already worked this way.
  v3.27.0: the plate prompts (`functions/ai-prompts.js`) treat the Face
  and Outfit Plates as government ID photos -- always standing upright,
  eyes open to camera, a neutral closed mouth, never a smile; the brief's
  expression shows only in the eyes and brow, its posture is bearing,
  never the pose; every scar, wound, bruise and blood is kept. The
  reference photo is used for the face only (never its clothes or
  lighting), and the photo reader ignores a film still's moment (pose,
  expression, closed eyes) but keeps its injuries. The prompt writer is
  told to describe only the final photograph (never "originally slumped
  ... reframed") and not to use the moment's words (unconscious,
  slack-jawed, eyes closed) unless an injury needs them.
  v3.27.0: the notebook's Agent File has one **Appearance & photos**
  drop-down too (the era photos first, then the physical description),
  in place of its separate Appearance and Era photos buttons.
  v3.27.0, the Field ID wallet: `saveWallet` merges with the stored
  wallet (cards the page didn't burn are kept; burns go as `removed`),
  and the notebook's ‹ › flip writes only `carried`.
  v3.28.0, the plate viewer (`assets/dg-plate-viewer.js`, loaded on
  Agent Hub): a tap on a Face or Outfit Plate (Agent Hub's
  `img-face-ERA` / `img-outfit-ERA`, the notebook's `.ap-plate-img`)
  opens it full size over the page with the plate, the Agent and the
  era; ‹ ›, arrow keys or a swipe step through that drop-down's plates;
  a double tap or click zooms to 2x; Esc, ✕ or a tap outside closes.
  Download saves "<Agent> - <Plate> - <era>.png" (on a phone the share
  sheet, whose Save Image puts it in Photos; a file without CORS opens
  in a new tab instead). A magnifier (`.dgpv-can`) marks plates that open.
- A narrow paper (the notebook page) stacks the two-column parts and puts
  the statistics in rows of three (a container query on `.as-paper.ap`).

**The brief read recovers (v2.9.0, PR #69).** A failed read of
`briefs/{code}` no longer leaves "Could not load" and locked Era photos
until a reload (`BUGFIXES.md`).
- `dgStore.getDoc` tries a get() that failed for lack of a connection
  (offline, `unavailable` or the timeout) once more through `onSnapshot`,
  within 12s.
- `agent-file.js`'s `afLoad_` shows "Still loading" with the reason and
  **Try again**, and Era photos waits. It retries after 3s, 8s, 20s, then
  every 30s, and on `online` or `visibilitychange`.

**New Recruit: the creation wizard (v3.0.0, PR #70; v2 milestone
M2).** Agent Hub's **+ New Recruit** tab is a twelve-step wizard
(`assets/recruit-wizard.js` / `.css`, data in `assets/recruit-data.js`).
It replaced the old sheet's creator (the old sheet stayed behind the
notebook's Settings until v3.3.0 deleted it, §2).
- **Steps:**
  - **0 Start:** build one, or bring one in through a single drop zone,
    a Friendly pregen, or Load by Agent Code; a draft found on the device
    can be resumed or discarded.
  - **1 Statistics:** point buy (72, each 3–18), 4D6 drop lowest (tap two
    values to swap them) or fully random. Each statistic has an explainer
    in our own words and a distinguishing feature suggested from its
    score (`STAT_INFO`, `suggestFeature`), editable.
  - **2 Profession:** the Agent's Handbook's 18 (`assets/data/professions.js`),
    The Complex's 20 grouped by agency (`COMPLEX`), an Agency postings
    filter (~60 `POSTINGS`: a Handbook profession with agency, employer,
    suggested bonus skills and kit), or Build your own (10 skills, 400
    points ± 50 per Bond, 60% cap). The chosen one's detail opens under
    its own group: every skill at its value, profession skills red bold,
    suggested bonus skills black bold, Bonds, employer, kit.
  - **3 Bonus skills:** 8 × +20%, 80% cap, not Unnatural; the
    profession's suggestions are pre-placed; packages (`BONUS_PACKAGES`,
    carried over from the old sheet); specialties added by name.
  - **4 Damaged Veteran** (Agent's Handbook p.39, `VETERAN`): Extreme
    Violence, Captivity, Hard Experience (four skills +10%, may pass 80%;
    one Bond fewer), Things Man Was Not Meant to Know (a disorder from the
    Unnatural list). The changes are applied and listed.
  - **5 Personal data:** name, codename, past employer, Random Bio
    (`assets/data/bio.js`). Going on makes the Agent Code
    (`dgStore.submitBrief`, filed under the device's Cover Identity) or
    updates that brief.
  - **6 Bonds:** count from the profession; the generator's categories
    (Family, Friends, Delta Green, Other Governments, Underworld;
    `BOND_CATS`/`bondList` regroup `assets/data/bonds.js`, LGBTQ dropped), ⚄
    Another, and **Generate** for a description
    (`generateBondDescription`, §12).
  - **7 Motivations & Mental Disorders**, **8 Incursion**
    (`dgIncursion.mount`), **9 Equipment:** the profession's kit
    (`KITS`/`kitFor`, matched to `assets/data/equipment-data.js`; catalog
    weapons go on the weapons table with their skill %).
  - **10 Profiling:** the play era (written to the brief as
    `active_eras`/`campaign_era`), then the Agent File's own Appearance
    brief and era page (`dgAgentFile.reload` into the wizard's slot).
  - **11 Review & Contract:** **Sign the Contract** opens the full
    clearance briefing (`dgFieldNotes.contract`: `oath()` with
    `contract:true`). Y files the Agent (character `creationCommitted:
    true`, `standing_orders_ack_at` on the brief, the Incursion via
    `saveIncursion`, the roster, `dg_stats_cloud_code`) and opens their
    tab (`dg-recruit-filed`); N goes back with nothing lost.
- **The saved character** is rebuilt from the wizard's choices each time
  (`dgRecruit.build(W)`), in the sheet's own v1 shape: `skills`,
  `specialtyInstances`, `bonds` at CHA, `sanity`/`adapted` for a Veteran,
  `bio` (with `codename`, `pastEmployer`, `posting`, Complex keys as
  `profession`), `lpFeat`, `equipment`, `lpWeapons`, plus a `recruit`
  note of how it was made.
- **The draft** (`W`) is kept in `localStorage` (`dg_recruit_draft`);
  once there's a code it is also saved to `characters/{code}` with
  `creationCommitted:false` on each step. Discard sends a coded draft to
  Recently Deleted (`deleteOwnAgent`).
- **Imports** (`assets/agent-import.js`, `dgAgentImport.read(file)`):
  Foundry VTT actor, Kappa Black `.toml` (or its Foundry `.json`), this
  site's v1 save, the printable sheet's embedded state, the DD Form 315
  PDF and the Sheets `.xlsx` (the last two through `dgSheetPdf.read` /
  `dgSheetXlsx.read`, `assets/sheet-io/`, since v3.3.0). An import starts
  at Personal data; statistics, skills and profession come from the file.
- **Deep links:** `agent-hub.html?recruit=CODE#new` (an Agent with no
  sheet: Agent Hub's and the notebook's **Recruit**), `?recruit=friendly
  &pregen=ID` (Friendly's **Make this my Agent**), `?recruit=resume`.
- **Elsewhere:** a Cell member can be picked as a new Bond in play
  (relationship "Delta Green"); Breaking Point crosses off a Motivation
  (`bio.motivationsCrossed`); saving an edit shows the Mission & Standing
  Orders, priorities in capitals. Notes' Split View opens the notebook's
  Split and "Character Sheet" is now "Agent File". The notebook's Settings
  export a DD Form 315 from the saved character (`dgSheetPdf.download`,
  `assets/sheet-io/pdf-export.js`, its template next to the script). On a phone the terminal
  (Contract, Standing Orders, saving an edit) scrolls and has big Y / N
  buttons. Profiling's Random Agent Generator lists The Complex's
  professions (own clothing over the nearest Handbook look,
  `COMPLEX_LOOKS`) grouped by agency, starting on the Agent's own; era
  prompts have **Redraft**.

**What it's for:** the actual in-fiction "dossier" for an Agent — a
physical description brief (Profiling), an AI-assisted portrait-prompt
generator, and the assembled read-only Agent File view a player
returns to across sessions.

**Profiling → Agent File gate:** the Agent File tab only renders once
`isProfilingComplete()` considers every `[required]` field on the
Profiling form filled in — 22 fields total. This is a deliberate
design choice (a half-finished record isn't worth showing as if it
were done). Any character sheet export (§2, Kappa Black or otherwise)
only ever fills 9 of those 22 (`char_name`, `age_range`, `sex`,
`nationality`, `build`, and the four outfit fields) — never the 13
pure-appearance fields like eye color, hair, posture, or vibe, since a
character sheet has no source for those. **This is intentional, not a
bug:** appearance can't be derived from stats, so the remaining fields
are always meant to be completed by the player by hand or via the
Random Agent Generator, regardless of import source. A player landing
on Profiling right after an export previously had no explanation for
why the form still looked incomplete — fixed by a one-time banner
(`2f39fe9`, Sep 3) that explains the carryover without relaxing the
gate itself. No further fix is needed here.

**Per-era Field Portrait/Reference:** an Agent can have multiple
"eras" (decades) active — `active_eras` — each with its own Face
Plate/Outfit Plate images and AI-drafted portrait prompts, stored in
16 dedicated per-era sheet columns (`era_<era>_face_url`/`outfit_url`/
`mode0`/`mode1` for each of 90s/00s/10s/20s). This was a real, now-
fixed bug: for a long time, all eras silently shared 4 flat columns
and each new era overwrote the previous one's Plates/prompts.

**AI portrait generation:** `generate_prompt` drafts the actual
portrait description text via **Claude** (server-side, so the API key
never touches the browser), and `generate_plate_image` renders it into
an actual image via **Gemini**. Both are rate-limited per Agent
(10/10min and 3/10min respectively) since they call paid external
APIs. The generated image is then saved through the same `save_plate`
action a manual upload uses — one Drive-upload/Sheet-write path either
way.

**Field ID Fabricator (v3.9.0: a forger's terminal, `field-id.html`):**
the notebook's Field ID page → Make Field ID opens it, inside the
notebook. A start screen (boot lines, then SELECT FORGERY PROTOCOL)
offers three paths, each a few taps, each card carrying the Agent's
Face Plate as its ID photo:
- **[1] Mirror credential** (1 step): the cover employer's agency card
  from `assets/field-id-cards.js`, name/title/ID/expiry filled in, era
  chips, ⚄ for an ID number.
- **[2] Spoof a local office** (2 steps): pick a design from the
  Handler's evidence-pack stock (two sheriffs, City of Oak Grove, Fire /
  EMS, Park Service, FBI business card, towing, railway, podcast,
  ministry, Titan Forensics, five forensics-lab badges), then its words:
  chips for ranks and titles with a free field beside them for your
  own (v3.9.3), ⚄ for county, park, phone, badge no.
- **[3] Fabricate an entity** (4 steps): name it (⚄ invents one) and
  pick a kind (energy, trade, finance, church, clinic, media, transport,
  security; since v3.10.0 also university, library / archive, city /
  town hall, county government, law office and counseling, each with
  its own insignia, titles, names, and an e-mail on `.edu`, `.gov` or
  `.org` where that's what it would use), pick one of six drawn insignia (⟳ six more, ◐ other
  colours, or upload a PNG/SVG), one of six drawn layouts (Rule & logo,
  Colour band, Letterhead, Seal & title, Stripes, Diamond plate; ⚄
  Shuffle), then job title (chips from the kind), phone, e-mail, tagline.
- **Print to wallet** files it; the done screen offers ★ Carry this
  one, ⎙ Print, ✎ Rework, ✕ Burn, ＋ Forge another. The terminal's
  footer is the wallet: ‹ n of N ›, eyes only.
- **The wallet** is `wallets/{code}` (`{cards, carried}`), readable and
  writable only by that Agent's own session — not the Handler, by the
  user's choice. Card 1 is always the employer's own credential
  (`auto`). The notebook's Field ID pocket and page show the carried
  card, with ‹ n of N › on both (a swipe on the page too) and the other
  cards' corners behind; the card on top is the one carried.
- **Print** opens over the page (`dgForge.print`, on the top page when
  framed) at real size with Print and Done; the PROP line is on the
  printed copy only. It used to open a blank new tab with no way back
  on a phone.
- **The evidence-pack stock** is paid material (Arc Dream evidence
  packs), so the pictures are never in this public repo: the Handler
  uploads them once in A-Cell → ID Creator to Storage `id-templates/`
  (`faces/` for the NPC photos), signed-in read, Handler write
  (`storage.rules`). `assets/forge-cards.js` holds only where the words
  and the photo go on each design (`REFS`), the logo maker, the six
  layouts and the renderer. Without the stock, [2] says so and stays
  off.
- Employer (`assets/agencies.js`, v3.9.0) is a drop-down of the
  agencies with a card on file + Other… (v3.10.3: 39, grouped — Federal
  law enforcement, Intelligence, Military (v3.10.3: Army, Navy, Air Force,
  Marine Corps, AFOSI), Homeland security & response, Science &
  civil, State & local, Fictional — with a search box; v3.9.4 added
  NASA, NSA, Coast Guard, DHS and IRS-CI, v3.9.5 CIA, DIA, NGA (NIMA on
  the 90s/00s cards), NRO and ONI, v3.9.6 FEMA, NCTC, NNSA, DARPA and
  the National Park Service (wordmarks get a wider slot; a template's
  optional `footer_bg` keeps a white-header card's footer visible),
  v3.9.8 the Department of Justice (listed after its components so
  "DOJ OIG" or the FBI still find their own card), v3.9.11 ODNI, CDC,
  NIH and the State Department (code `DOS`: a bare "state" would catch
  "State Police"); v3.9.9–v3.9.10 replaced every low-resolution or wrong
  seal (line art gets a white disc or a white fill inside its own
  outline), more in batches as their seals
  arrive), with an Office / unit box, in
  New Recruit's Personal data and the Agent File's Edit mode; an old
  free-text employer opens on its agency (the rest as the unit) or as
  Other with its words.
- Tests: `test_field_id_forgery`, `test_employer_dropdown`,
  `test_cover_ids_tab`, `test_field_id_fabricator_in_notebook`.

**Agent Roster:** a persistent, multi-agent list in this browser's
`localStorage` (`dg_agent_roster`) — every Agent submitted, loaded by
code, or played in this browser, independent of the backend. Lets a
Handler or a multi-character player switch between several Agents
without re-entering a code each time. `agent-hub.html` renders this as
folder tabs directly.

**Cover Identity:** a real-name lookup (`find_by_player_name`) that
replaces this browser's *claimed* roster with every Agent tied to that
`player_name`, so a fresh device or a cleared browser can find a
player's existing Agents without knowing every Agent Code by heart. A
bare name match, deliberately — no PIN/auth (tracked as a real, later
roadmap item, not yet built). An Agent with no `player_name` at all
yet is preserved regardless of what's searched, rather than vanishing
the moment someone else's name is looked up on the same device.

---

## 6. A-Cell (Handler tools)

**Play tab:** every Agent on file, simplified, for running the table —
the Handler's primary in-session view.

**Cells tab:** named groups of Agents with an assigned Handler — the
organizing unit almost everything else (Evidence scoping, Notes'
Shared feed, Table Radio's "Cue For Cell") hangs off of. An Agent can
belong to multiple Cells. **"Unassigned Agents"** are surfaced here
too, with a click-to-assign popup (added alongside the Notes solo-mode
fix — previously these were shown but inert).

**Hand over (v3.31.0, `assets/acell-handover.js`, A-Cell only):** for
when an Agent dies and the player carries on with someone already in the
game. **Hand over…** on a Sheet row gives the Agent to another player
(picked from the player names on file, or typed): `characters/{code}`,
`briefs/{code}` and the sheet's own `bio.player_name` change together, so
only the new player finds the Agent. Tick boxes: photos (the brief's
plates and reference photo), Appearance and cover name, Evidence given
only to them (off: taken off them; an item only for them is unreleased),
their private Evidence notes (`handout_notes`, off by default: deleted),
Field IDs (`wallets/{code}`). **Make a player's Agent…** on an NPC's
sheet (Initiative) makes a new Agent code with the NPC's name, photo (as
its Face Plate) and vault note (into the Agent File's notes), in the
session's Cell if ticked; the player builds the sheet with Recruit.
**Hand to a player…** on a Friendly in a Cell (Cells tab) makes a new
Agent from its pregen sheet (`pregenToState`), Bonds/Motivations and
weapons as ticked, taking the Friendly's place in the Cell. New
Agents carry `from_npc` / `from_friendly` on the brief. The players'
own cover name is in the Agent File's Edit → Personal data (v3.31.0),
saved to `briefs.codename` with the sheet.

**The phone's tape editor (v3.31.0, `assets/acell-tape-editor.js`):** on
the phone a tape (the session's, Waiting on you's Open, + Tape) opens on
its own screen: name, colour, the tracks with ↑ ↓ and ✕, **+ Add tracks
or links** (a sheet: Library ticked on and off, Link -- says whether it
found SoundCloud, YouTube or an audio file -- and Upload, an .mp3 into the
library and onto the tape), loops and effect pads as chips with + Loop /
+ Pad. Every change is `dgTapes.update` at once (a tape in the deck
updates the deck); Delete tape asks first. No Play in it.

**Sheet tab:** a dense, Excel-style table across every Agent: Cell,
Handler, Agent Name, Agent Code, Player Name, Created, Last Updated,
Online. Player Name is directly editable, useful for a Handler
backfilling identity info a player hasn't set themselves yet (this is
what lets Cover Identity eventually find that Agent). Created and Last
Updated come from Firestore's own document times (earliest
`createTime`, latest `updateTime` across the Agent's `characters/` and
`briefs/` docs, read through the REST API, which the web SDK doesn't
expose). HP and SAN left this table in v2.2.0; they're on the Play tab.

**Play tab's Initiative Tracker** leaves out KIA Agents (derived HP 0
or below), the same rule as the Agent File's Cell list.

**Admin tab:** soft-delete/restore an Agent (`delete_character`/
`restore_character` — archives rather than destroys, with a 24h auto-
purge of anything left in Recently Deleted), plus a separate listing
for Agent-File-only entries (a Profiling brief with no character sheet
yet) that the main delete list can't see.

**Handler's Live Rolls** (the dice panel on A-Cell only -- including A-Cell
inside the Hub shell; on every other page the roller is the current
Agent's, even in a tab logged into A-Cell): every Cell's rolls, via a
`collectionGroup('rolls')` listener. A filter at the top narrows it to
one Handler's Cells (the Cell's `handler` field) or a single Cell,
filtered on the device and remembered there (`dg_dice_cell_filter`).
The Handler password is shared, so this is a view filter, not access
control: any Handler can still pick "all Cells". Players' own feeds
read only their Cell's `dice_rolls/{cellId}/rolls`.

**Music tab:** see §7.

**Session Notes tab (v2.3.0; uploaded pages v2.4.0):** the Handler's own prep pages for each
scenario, a Hungarian and/or English version, plus an optional note.
Each version is either an uploaded `.html` page or a link (opened in a
new tab; a claude.ai page can't be framed).
- **Uploaded pages** open inside A-Cell, full-screen, in an `<iframe
  srcdoc>` sandboxed *without* `allow-same-origin`, so the page can't
  reach A-Cell's storage, Handler sign-in or Firestore. Dice Roller and
  Tune In are hidden while it's open, in the Hub shell too.
- **Remembered edits:** pages like the claude.ai Handler notes keep their
  ticks, counters and notes in `localStorage`, which throws in such a
  frame. So a small script injected ahead of the page swaps in a
  `localStorage` that starts from the saved state and posts every change
  to A-Cell. A-Cell saves it to Firestore (debounced, and on close), so
  ticks follow the Handler between devices.
- **Firestore**, Handler-only (`match /session_notes/{document=**}`):
  `session_notes/{id}` (title, description, `url_hu`/`url_en`,
  `file_hu`/`file_en` {name, size, uploaded_at}), `…/files/{lang}`
  (the page's HTML, up to ~900 KB, a Firestore document's limit) and
  `…/state/{lang}` ({items, updated_at}). Nothing is in this public repo.
  Only `https://` links are accepted. Loaded the first time the tab is
  opened. The rule needs `firebase deploy --only firestore:rules`.
- **▦ Desk** (v3.11.0) beside each uploaded page opens it docked on the
  Desk instead of full-screen (`dgSessionNotes.open(id, lang, host)`);
  the docked bar switches language, goes full-screen (⤢) or closes.
  One page is open at a time.

**Desk tab (v3.11.0, `assets/acell-desk.js` + `.css`):** the other tabs
as panels side by side, so a session note can be read with the Agents
beside it.
- The panels are the real tab panels (`#panel-play`, `#panel-music`, …)
  moved onto the Desk, not copies: music keeps playing, Evidence files
  as usual. A tab that's on the Desk shows "… is on the Desk" with Open
  the Desk / Take it back. A tab's first-open load (Notes, Evidence,
  Sheet, ID Creator) hangs off a `dg-acell-tab` event that the tab strip
  and the Desk both fire.
- Layout `{cols: [{w, panes: [{id, h}]}]}` in per cent; panes are placed
  absolutely and never moved in the DOM once down (moving an iframe
  reloads it). Drag a pane by its grip onto another's edge (beside it in
  a new column, or above/below in its column); drag the dividers to
  resize; ⤢ fills the Desk, ✕ takes a pane off. + Add panel lists every
  tab, greying out those already there.
- Layouts: **Session** (Session notes | Play over Music) and **Prep**
  (Evidence | Cells), plus the Handler's own (+ Save as…), kept with the
  current layout in `localStorage` `dg_desk_v1` (this device only).
- The page widens to the window while the Desk is open. On a phone
  (≤ 720 px) the panes stack: the first on top, the rest under it behind
  little tabs, with a divider between. Since v3.11.1 a pane moves by its
  whole title bar (or, on a phone, its little tab); on a phone a drop
  swaps the two panes, in the saved layout too. Drop targets are found
  by their boxes, since the Radio pill and the Dice Roller float over the
  Desk. The Session notes list's own language buttons open a page
  docked.
- Test: `test_acell_desk` (the phone part by real touch).

**Auth:** the whole page is gated behind a shared Handler password
(`HANDLER_PASSWORD`, an Apps Script Script Property) — see §9 for how
that's actually enforced per-action.

---

**ID Creator (A-Cell tab, v3.9.0, `assets/acell-ids.js`):** the
Handler makes an ID for an NPC: an Office card or badge from the
evidence-pack stock, an Agency ID, or an Invented company (logo maker
and layouts); a stock face (clipped from the packs, `faces/`) or an
uploaded photo; Random look; Print. **File as Evidence** draws it to a
PNG (html2canvas 1.4.1 from cdnjs), uploads it to `evidence/{id}.png`
and files an unreleased Evidence item to the chosen Cell and Operation,
so release, tags, sharing and the Gallery work as for any Evidence. The
same tab lists and uploads the stock (file names as in the pack:
`sheriff.jpg`, `badge-oregon.png`, `face-01.jpg`…). Test:
`test_acell_id_creator`.

**A-Cell rebuilt around sessions (v3.12.0 work, released in v3.13.0,
PR #94).** The tabs above still exist, but A-Cell now works in three
modes: **Prep** (a folder with index tabs, *Session prep* first),
**Play** (a desk you arrange on a 12-column grid) and **Debrief**.
- **The combat mat** (`assets/acell-mat.js`/`.css`, since v3.20.0): a
  Play desk object (`mat`, put away by default; the **Combat** layout
  brings it out). One mat per Cell, Firestore `mats/{cellId}` (read by
  anyone like `radio/`, written by the Handler): `title`, `scale`
  (metres per dot, edited in the board's bottom-right corner and shown
  there to the Agents), `shown`, `items` (in dots: `path` marker lines,
  `rect`, `circle`, `text`, `token` with `tok` from the built-in set
  drawn in SVG -- sedan, van, police car, motorbike, person, enemy,
  civilian, door, crate, tree, lamp post -- placed at real size, and
  `agent` with the Agent's code, name and main photo in a circle), `bg`
  (a photo uploaded to Storage `mats/{cell}/`, its place and size in
  dots, fade, locked) and `ruler` (the Handler's ruler while held).
  **Set the scale** resizes the photo from a line drawn over something
  of known length. Undo/Redo are per tab. The Agents' side is the
  notebook's **Mat** tab (`pageMat()` in `assets/field-notes.js`, both
  pages on a desktop): live and read-only, the Cell's mat when it's
  Shown, zoom, pan, Fit and a ruler of their own; their own token ringed.
  On phones (v3.21.0): A-Cell's phone Play has a **Mat** tab (Dice moved
  under +) with the editor in phone mode (`editor(host, { phone: true })`:
  Shown, Undo and ⋯ on top, a tool strip, Tokens as a sheet, the
  selection's actions from the bottom); two fingers pinch to zoom and pan
  on both sides (placing, erasing and text act on the lift, so a pinch
  never adds or deletes); sideways (`(orientation: landscape) and
  (max-height: 520px) and (pointer: coarse)`) the mat takes the whole
  screen -- the Handler's with the tools as a rail, the Agents' moved out
  of the notebook to `document.body` -- and Exit gives the screen back.
  A phone on its side now stays A-Cell's phone layout (its media query
  also matches a short touch screen).
  v3.22.0: **Dots** Black/White (`dots` on the mat doc, chosen by the
  Handler, black by default). **NPCs from Initiative**: the Tokens sheet
  lists the session's NPCs (`dgMat.npcsOf(session)`, keyed by name in
  lower case); placed as `npc` items (red, initials or photo) whose `hid`
  (hidden in Initiative: dashed for the Handler, not drawn for the
  Agents) and `out` (down at HP 0, or out of the order: greyed) follow
  Initiative whenever the desk redraws with the mat open. **The Agents
  move their own token**: dragged in the notebook's Mat tab, written to
  `mats/{cellId}/moves/{code}` (`{x, y, at}`, a few times a second while
  dragging, then on the nearest half-dot); both sides draw the token
  there, the Handler's bar says who moved, and the Handler moving or
  removing that token deletes the move. The Handler's **Agents move their
  own tokens** (`agents_move`, on by default) stops it; the rules let only
  that Agent's own session, a member of the Cell, write while it's on.
  v3.23.0: the **token library** -- the Handler's own token art (PNGs
  with a see-through background), uploaded several at once from the
  Tokens sheet to Storage `tokens/` and listed in `token_library/{id}`
  (`name`, `url`, `path`, `sw`, `sh`; Handler-only). `tidyName()` makes
  the name and size from the file name ("PP_Modern_Vehicle_Car_01_Sedan_
  Police_4x4.png" -> Sedan Police, 4 x 4); a square is `SQ` = 1.5 m (5 ft,
  the grid such packs are drawn for). Placed as `img` items carrying their
  own `url` (so the Agents never read the library), sized in squares and
  kept in metres when the dot size changes; turned by 45 or 90 degrees;
  resized in squares on the mat. **Manage** renames, resizes or removes
  one (Storage file too); a token already on a mat stays.
  v3.30.0: **Previous maps** -- every map the Cell's mat has held is kept
  on its own as the Handler works, with no Save button: the mat doc
  carries a `map_id`, and 1.5 s after the last change its map is written
  to `mats/{cellId}/saved/{map_id}` (`title`, `scale`, `items`, `bg`,
  `dots`, `n`, `toks`, `created_at`, `updated_at`; Handler-only; an empty
  mat isn't kept). Clear starts a new map (new id, no name, the photo
  stays); the old one stays in the list. **Maps…** on the bar (a sheet
  from the bottom on a phone) lists the Cell's maps newest first with a
  small picture (`thumbSvg`), marks the one on the mat, and opens one
  onto the mat (the Agents' own moves reset), renames or deletes it.
  Undo carries the map id, name, scale and dots, so it brings back the
  map before a Clear or an Open.
  v3.39.0: **maps by operation, and Prep's Mats** -- a map is filed under
  an operation: `op_id` on the mat doc and its kept copy (`''`: not
  filed; a new map takes the editor's `opts.opId()`, the session's
  operation in Play). Maps… has an Operation filter (the map on the
  mat's operation, else the session's; All operations; Not filed),
  **+ New map** (the one on the mat is kept, a blank one filed under the
  operation shown takes its place, Undo brings the old one back) and,
  under a map's ⋯, **File under** (writes `op_id` on the kept copy, and
  on the mat if it's the one on it). A split party: each group's map in
  the operation, Open swaps between them. Prep → Library → **Mats**
  (`#panel-mats`, phone Library · Mats) is `dgMat.prep()`: a Cell and an
  operation to work in (the session's to begin with), the same editor
  (`opts.prep`: the first load sets `shown` off, so the Agents don't see
  a map being drawn; it comes back on in Play), the Cell's Agents and the
  session's NPCs when the session is that Cell's. Mounted while the part
  is shown, let go when it isn't. No rules change (`saved/` was already
  Handler-only).
  v3.32.0: **the floating dock** (variant B of five mock-ups): the editor
  is the map edge to edge (`.mt-ed.mt-dock`), everything else floats over
  it -- top left the name and Maps (`.mt-cl`), top right Shown as a switch
  and ⋯ (`.mt-cr`; ⋯ toggles `.mt-more`, the `.mt-morep` panel with Dots,
  Agents move their own tokens, Fit, Clear and the background photo), a
  dock at the foot (`.mt-tools`: icon tools, Tokens, the pen colour,
  Undo, Redo), the Tokens panel (`.mt-kit`, now always on the editor's
  root) down the left side on a computer and as a sheet on a phone, the
  status as a toast, and the selection's bar placed just above the item
  (`placeSel`, following pans and zooms). A tap on the map closes ⋯.
- **Arranging Play** (`assets/acell-play.js`, since v3.19.3): the
  Arrange bar has five layouts (Session, Investigation, Action, Music,
  Compact; what one doesn't use is put away), "Mine" (layouts saved
  under a name, `dg_acell_desk_mine` on the device), **Close the gaps**
  and a switch to close them after each move (on by default,
  `autoClose` in `dg_acell_desk_v3`). An object dropped mostly onto one
  of about its size trades places with it; otherwise what it covers goes
  to the nearest free place.
- **Sessions** (`assets/acell-sessions.js`, Firestore `sessions/{id}`,
  Handler-only): Cell, operation, date, the evidence and NPCs for the
  night, quick notes, the Agents' vitals when Play began, the debrief.
  A session's **notes for Play** are a list (`notes: [{kind: 'vault',
  path} | {kind: 'gdoc', url, title} | {kind: 'html', id, lang}]`),
  in order; `note_path`/`html_note` mirror the first entry for older
  readers. Play shows a tab per note: a vault note with its scene tabs,
  an HTML page docked, a Google Doc embedded read-only (`/preview`)
  with Open in Google Docs.
- **Notes vault** (`assets/acell-vault.js`): Obsidian notes synced from
  the phone by the `vaultSync` Cloud Function; `[[` suggests notes as
  you type, Undo/Redo while editing (the editor's own history), Back /
  Forward on the Notes tab, bold/italic/strike/highlight and a few plain
  HTML tags. Since v3.14.0 editing has Evidence's formatting bar (H1,
  H2, B, I, lists, quote, rule) plus a checklist and `[[ ]]`, Tab /
  Shift+Tab indent, and Enter carries a list on; numbered lists count
  from the first item ("1. 1. 1." reads 1, 2, 3), in Evidence too. On
  a phone the screen doesn't redraw while a note has the keyboard.
- **The Play desk's notebook and evidence viewer** (v3.17.0,
  `assets/acell-play.js`): a `[[link]]` opens its note in the notebook
  (`goNote`; Play stays), ‹ Back / Forward › walk `st.trail`, the crumb
  shows it, Back to the session note returns; ☰ Notes lists the
  session's notes, the operation's folder (its Index's folder, by
  subfolder) and the notes visited. An Evidence box item opens in a
  viewer (`evView`): the photo (zoom with `assets/evidence-viewer.js`,
  now loaded by `a-cell.html`) or Open PDF, where it's filed, its text,
  Release / Unrelease, ‹ Prev / Next › through the box, Edit (the item's
  form; `dgAcellEvidence.edit`, `photoSrc`, `isPdf`).
- **The Handler's vault layout** (v3.16.0, `dgAcm.layout` in
  `assets/acell-mobile.js`): Cell folder (`Cell-Index.md`) › operation
  folder (`Index - <Operation>.md`, found by its `operation:` property or
  its name, wherever it is; its properties are every note's) › phase
  folders (`NPCs/`, `Locations/`, `Investigation/`). A session has a
  `phase` (a Phase select in the session form). A new session note is
  `SN- <Operation> - pt.N` (the next N) with the Index's properties, its
  date as `dat` and the `session` tag, and is added to the Index's
  `sessions:`; a new NPC goes in the phase's `NPCs/` (tag `npc`, DEX/HP/
  WP/SAN, which later change in place); a `[[link]]` note in the phase
  it's linked from; a new operation gets its folder beside the
  Cell-Index with an Index note, linked there. Operations without an
  Index keep the older layout. Since v3.18.0 the Phase select ends with
  **+ New phase…** (`makePhase`): a name, then the phase's folder with
  its note (the operation's properties, tag `phase`), a link in the
  Index's `phases:`, and the new phase selected. Since v3.25.0 the session
  forms' Cell and Operation selects end with **+ New Cell…** and **+ New
  operation…** (`dgAcm.newOpts(form)`, shared by the computer's form in
  `acell-shell.js` and the phone's New session screen): a name and Add
  make a Cell with no Agents (`makeCell`, `cells/{id}` with the most used
  Handler name) or an operation in the Cell picked above
  (`createOperation`; with no Cell picked it asks for one), and select it;
  `dgAcm.newVal(select)` reads the selects on submit. Session prep's
  Evidence suggestions (and the phone's prep tab and Release evidence)
  leave out items filed under another operation. Since v3.25.1 the note picker's
  **+ New note** starts a note inside an operation's folder with its
  properties (`dgAcm.layout.newNoteText(path)`, the folder from its
  Index note or `vault_folder`), a new session note gets at least the
  Cell and operation even without an Index note (`baseFm`), waiting for
  a just-made operation (`opSoon`), and the vault settings' Held list has
  **Show** (the note's text in the list) and **Open**. **Following the vault**: an operation's
  folder follows its Index note, or (emptied) the folder now holding its
  notes; session note, NPC and debrief paths that are gone point to the
  note's new place; a new operation uses a same-named folder instead of
  making another. A-Cell never moves files: folders are renamed and
  merged in Obsidian. **Vault activity** (`vault_meta/activity`, the
  last 300) lists every note A-Cell made, changed or deleted, with why.
- **Player files** (v3.16.0): the Handler's own note on an Agent is
  suggested by name (Players tab and the phone's Agent screen); Use it
  adds `agent code:` to its properties and makes it the player file
  (`A.playerPath` finds it by that); A-Cell's `Players/<name>.md` is
  merged in under the same headings.
- **Cells tab operations** (v3.16.0): each Cell card lists its
  operations with Rename, Delete, + Operation and Folder… (point it at
  any vault folder), its vault folder and note count, and a same-named
  folder elsewhere.
- **The phone sync** (`functions/vault-sync.js`, v3.16.0): the write list
  carries each note's `name` and `folder`; the Shortcut needs a Text step
  before Set Name and Save File's Subpath = the whole path (on a phone
  Subpath names the file). A note moved on the phone after A-Cell changed
  it gets the change at its new path; notes moved elsewhere don't trip
  the mass-delete guard (`movedAway`); a folder gone from the phone is
  never recreated (A-Cell's version beside a same-named note as
  "(A-Cell)", or held and listed as Held). Since v3.18.0 the Notes
  vault settings list the held notes (up to 200) with **Move to…** (into
  a folder the vault has, beside a same-named note as "(A-Cell)") and
  **Delete**.
  Since v3.19.0 the sync is incremental: the Shortcut sends every
  note's path and name as `paths` / `names` (lines of text) and the text
  only of notes modified since its `dg-sync-since.txt` (`changed`); a
  path A-Cell can't resolve without text (`resolvePartial`) changes
  nothing and returns `since` 2000-01-01 so the next run is a full one.
  The reply has `write`, `since` (now minus 10 minutes), `stats`, a
  one-line `headline` and a readable `report` (`report()` in
  `vault-sync.js`) the Shortcut appends to `DG sync log.txt`. The
  Notes vault settings list all 56 Shortcut steps by part, each with
  what it does (59 since v3.19.1: an If around `changed`, which is
  empty when nothing changed).
  Since v3.19.1 the quick sync's two lists are merged by `mergeChanged`
  (same path; one path ending the other; a file name only one note has;
  for a path iOS cut short, the note of that name in the folder it still
  names; file URLs decoded). A changed note matching no listed path
  changes nothing. "The phone saved what it was sent" tolerates a BOM,
  spaces at line ends and blank lines; a note A-Cell made and sent that
  comes back different is sent again without a copy (never taken over
  A-Cell's text); a phone text of just "Text" counts as unreadable
  (`resolveUnreadable`: what A-Cell sent or last agreed, and never a
  deletion); a run in which every changed note has the same short text
  is refused. When a run changes nothing, the report says why (counts,
  unmatched paths with an example of each form, where two texts
  differ). `functions/scripts/restore-text-notes.js` restores notes
  whose text became "Text" from a nightly backup.
- **Tapes** (`assets/acell-tapes.js`, Firestore `tapes/{id}`): a
  cassette per operation or Cell with its tracks (library tracks and
  links), the loops under them and its effect pads. Putting one in a
  channel's deck makes its tracks the cue list (auto-advance on, back
  to track 1 after the last) -- since v3.19.2 it steps by the broadcast's clock too (the track's
  length from the preview, the tape's `dur` or a metadata probe), so it
  moves on when A-Cell's own preview isn't playing and names it on `radio/{ch}.tape`. A
  finished track steps the tape once, by transaction from that exact
  broadcast.
- **The console** (`assets/acell-console.js`): channels, on air, the
  cue list on its green screen (tap a track to play it), seek and
  transport, the mixer (Music, Loops, Effects: `track_volume`,
  `ambient_volume`, the new `effects_volume`) and On air now. It is
  *lent* (`dgAcConsole.attach/detach`) as one compact brown player to
  the Play desk and the phone's Pads, under the session's tapes as
  small cassettes. Its speaker button (**Play on this device**) tunes
  the Hub's radio (`window.parent.dgRadio`) to its channel unmuted and
  follows it; pads fired then start on that device inside the tap
  (`dgRadio.playStinger`). Links are added on a tape, not in the player.
- **Hold a pad to loop it** (v3.42.0, `acell-console.js`, CSS in
  `acell-shell.css`): every effect pad -- the phone's `.acm-pad`, the
  Play desk's `.pd-fx`, the Music tab's `.cc-pad` -- fires once on a
  tap, as before. Held 550 ms, a gold ring fills round it (following the
  pad's shape; pads are round in both looks, since v3.42.0 the Walnut
  look no longer squares them); on the release (iOS only starts sound from a tap's own
  event) `fire(id, true)` writes the stinger to `radio/{ch}.stingers`
  with `loop: true` from the start -- the same flag On air's Loop sets,
  which every player's radio already honours. A looping pad stays lit
  with a loop badge ("LOOPING"); a tap on it sends `stop_stinger` for
  every looping fire of that effect. A press that moves more than 14 px
  (a scroll) is not a hold. One set of capture-phase listeners on the
  document does it all, so each screen's own click handler never sees a
  hold or a stop; `markPads()` lights pads from the broadcast on each
  redraw. `dgAcConsole.loopsOf(id)` lists an effect's running loops.
- **Sheet**: Table or Cards, Filter (name, Handler, Cell, online),
  Columns shown and ordered (kept on the device), Select → Move to Cell
  / Delete. **Cells**: up to three channels each (`channels`).
- **On a phone** (`assets/acell-mobile*.js`, `acell-mobile.css`, the
  Field kit layout, under 760 px unless the device chose the computer
  layout): top bar, tabs, the + button's post-its (Prep: Evidence,
  Cell, Operation, Agent notes, Session notes, NPC, Tape, New session;
  Play: Quick note, Add / Release evidence, NPC, Agent, Tape, End the
  game), a dashboard of blocks you choose and order (including Tapes in
  the decks, every channel's tape), the session desk (Notes, NPCs,
  Evidence, Music), Agents by DEX, Pads, Initiative (the round and whose
  turn it is, NPC vitals, hide, Upcoming), the notebook and the
  computer's panels fitted to the phone. Since v3.15.0 Play's tab bar is
  Pads · Initiative · Evidence · Dice; the notes are + → Session notes.
- **The Play desk's Initiative** (v3.15.0, `drawDossiers` in
  `assets/acell-play.js`): the phone's post-its in the old dossiers'
  slot (one list by DEX; the separate DEX row is gone). Agents show
  vitals, BP, warnings, quick notes and **File** (the Agent File
  pop-up); NPCs − / + HP, WP, SAN, hide and out to Upcoming. The order,
  turn and NPC changes are the phone's (`window.dgAcmInit`,
  `dgAcm.actions`); the phone's sheets and toast show off the phone
  layout in `#acm-loose`, so + NPC opens the same New NPC sheet. An
  uploaded HTML note fills the notebook; the Dice Roller's block is as
  tall as the roller (`hugDice`, in Arrange too since v3.38.0) and the
  roller's frame fills it. The notebook and the combat mat take no more
  rows than the window fits (`maxRows`, v3.37.3). **The evidence box**
  (v3.38.0, the Handler's mock-up) has two tabs: This session (each item
  released or taken back at a tap, ✕ off the session, + New evidence filed
  to the session's Cell and operation and put in the session via
  `newItem({ onSaved })`) and All evidence: the Prep tab's evidence locker
  itself, lent to the box by `window.dgEvidenceLocker` (`lend(host)`,
  `back()`, `lent()`, in `assets/acell-library.js`) like the Music tab's
  player, and given back on leaving Play or rebuilding the desk.
  Evidence's filters also have a Label picker (the evidence's `htags`,
  with counts; works with the other filters). A `[[link]]` to a note not written
  yet creates it in the same operation's folder.
Tests: `test_acell_mobile_*`, `test_acell_tape_steps_once`,
`test_acell_session_notes_desk`, `test_acell_desk_player`,
`test_acell_play_evidence_box`, `test_acell_evidence_label_filter`,
`test_acell_link_suggest`, `test_acell_vault_format`,
`test_acell_hear_here`, `test_acell_cell_operations`,
`test_acell_operation_folders`, `test_acell_vault_layout`,
`test_acell_players_own_file`, `test_acell_mobile_own_file`,
`test_vault_sync_rules`, `test_acell_play_notes_nav`,
`test_acell_play_evidence_viewer`, `test_acell_vault_held_move`.

  Also in v3.32.0: **an HTML page uploaded where it is added** -- the
  phone's Add a note → HTML page tab has a file input, a title (from the
  file name), English/Magyar and Upload and add; the computer's note picker
  (+ From the vault or uploaded pages…) has ⇪ Upload an HTML page. Both go
  through `dgSessionNotes.upload(file, title, lang)` in `a-cell.html`,
  which writes `session_notes/{id}` and `files/<lang>` exactly as the Notes
  tab's form does and resolves the new id. The phone's Uploaded pages
  screen no longer has the vault list over it. The phone's dashboard
  shows the session's summary row only (no checklists from its note).
  **Heading and block links** (`assets/acell-vault.js`): `[[note#Heading]]`
  (`#A#B`: the last heading counts), `[[note#^id]]` (a line ending
  ` ^id`, or a line that is only `^id` after a list, quote or table) and
  `[[#Heading]]` scroll to that part and flash it. Headings carry
  `data-vhead` (lower case, markdown stripped), blocks `data-vblock` (the
  `^id` isn't shown). Another note's anchor is held in `pendingAnchor` and
  used by that note's editor on its first read-mode draw (within 10 s),
  so every caller's `onLink` works unchanged; a same-note link in one
  scene's view that isn't in that scene shows the whole note. Labels read
  `note › Heading`. Tests `test_acell_vault_anchor_links`,
  `test_acell_html_upload_here`.

  v3.32.1: the mat's Cell is `dgMat.cellOf(session)` -- the session's
  `cell_id`, else its operation's; with neither the editor shows a
  message and never reads or writes `mats/`. Mat text boxes are 16px on
  `pointer:coarse` screens (iPhone Safari's zoom on focus).

  v3.33.0 (the Handler's mock-up, option A): the drawn `TOKENS` are no
  longer offered (kept only so `tok:` items already on a map still draw).
  The dock's pen square opens `.mt-penp` (colour, width; `mt-pen-open`,
  closed by a tap on the map); Tokens opens `.mt-kit` with three
  `.mt-ks` parts, Agents, NPCs, Your tokens (on a phone, tabs: the
  editor's `data-kt`). The library has groups: `token_library/{id}.group`,
  chips (All, each group with its count, Ungrouped, + Group; a group made
  with + Group lives in the editor until a token is put in it), Upload
  into, and a group drop-down per token in Manage. ◫ beside an Agent or
  NPC opens `.mt-look`: one of the library's tokens becomes their look,
  `mats/{cell}.looks['ag:CODE' | 'npc:name'] = url`, kept with the Cell
  (not the map, so Clear and Maps… keep it). `Board.draw` applies it
  (`withLook`), so the Agents' view shows it too; the token art is drawn
  in a thin ring of the side's colour. Panels sit above the selection's
  bar. Test `test_acell_mat_tokens_panel`; the mat tests now place
  library tokens (`_mt_seed_lib`).

  v3.33.1: the dock's separate pen square is gone; the marker tool
  (`.mt-penb`, a `.mt-cur` dot in the pen's colour) opens `.mt-penp`
  just above it when chosen, and a tap on it while it's on shuts or
  opens it (`penOpen`). The group drop-downs (a token's in Manage, Upload
  into) end with + New group… (`__new`, `askGroup`). `.mt-tg` is round.

- **The Walnut Terminal look** (v3.34.0, A-Cell only; reworked in
  v3.34.1): the Handler's pick from the look lab (Glass Over Wood and
  Field Terminal mocked on sample screens; Field Terminal, Walnut
  warmth). `body.ac-term` turns it on; `assets/acell-look.js` sets it
  before the page paints from `dg_acell_look` (`terminal` by default,
  `classic`, `auto` = follow the device's dark mode) and owns the top
  bar's Look button and the phone's More row (`@look`).
  **Colours are named** (v3.35.0; the colour guide's names since
  v3.37.0): the colour guide ("Delta Green Hub" design guide) is the
  source. Its export is `design/tokens.json`; `scripts/gen-tokens.py`
  writes `assets/dg-tokens.css` from it (`--check` fails when the CSS is
  stale; `test_acell_colour_tokens` runs it). Every page that loads
  `theme-folder.css` loads `dg-tokens.css` first. Names: surfaces
  `--surface-card/paper/sheet/well/deep`, text `--ink`, `--ink-2`,
  `--ink-3`, `--ink-placeholder`, edges `--edge-hairline/line/strong`,
  `--rule`, `--rule-strong`, `--inverse-surface`/`--inverse-ink`, coloured
  inks (`--red-ink`, `--red-action`, `--green-ink`, `--blue-ink`, ...),
  `--tint-*`, `--highlight`, `--gold`, and fixed prop colours (walnut,
  leather, manila, terminal green, post-its, cork, thread). Classic is on
  `:root`, Walnut Terminal on `body.ac-term`; Classic islands keep paper
  values in either look or host page (the Agent File window, post-its,
  and since v3.37.2 the players' notebook, which also loads
  `dg-tokens.css` itself on pages that don't). The old-name aliases
  (`--paper`, `--red`, `--green`) were retired in v3.37.2. To change a colour: change it in the guide,
  export `tokens.json` to `design/`, run the script, commit both. Every
  A-Cell style uses these names (A-Cell's v3.35.0 `--c-*` set and the
  older `--ac-*`, `--acm-*`, `--t-*` sets are gone; the test fails if one
  comes back). A new style uses a name, not a hex code. Props keep literal colours on
  purpose (post-its, cassettes and the console, the radio, the mat's map,
  stamps, the ID card, and dark frames the same in both looks).
  `test_acell_colour_tokens` holds a per-file ceiling on hard-coded
  colours. This replaced v3.34.1's in-page recolouring
  (`assets/acell-terminal.js`, which re-emitted every rule's colours at
  load), itself a fix for v3.34.0's generated file. The hand-made
  `assets/acell-terminal.css` (the desk, bars, tabs, sheet, buttons,
  rounded corners) still comes after and wins. The Agent File's window
  (As the player sees it, Edit sheet) is the player's paper in either look
  (v3.36.1: the names take their Classic values inside it; a Classic island in `design/tokens.json` since v3.37.0). Props keep their paper:
  Initiative's post-its, the mat's map, marks, uploaded pages, the ID
  Creator's card, the evidence viewer, the Dice Roller's and radio's own
  looks. Agent
  Hub, Field Notes and Friendly keep their own looks (since v3.37.0 they read the guide's `--ink-3` and `--ink-placeholder`; since v3.37.1 Agent Hub, Clearance, the Hub shell and Friendly use only the guide's names, and since v3.37.2 the notebook, the Notes page and the New Recruit wizard; guarded by `test_player_colour_tokens`). Tests
  `test_acell_look_terminal` and `test_acell_dark_audit` (every audited
  screen on the computer and a phone measured: WCAG AA contrast against
  what's really behind the text, no leftover paper, no folder ears, no
  overflow).

- **The new layout** (v3.35.0, 2026-12-07; the Handler's pick from an
  interactive mock-up with a function ledger, "I don't want
  functionalities to get lost"). The computer's index is five tabs, each
  a group of the panels (`GROUPS` in the tab-strip script of
  `a-cell.html`): Session (`session`), Agents (`play` Players · `sheet`
  Sheet), Evidence (`evidence` · `ids` ID card), Library (`notes` Notes &
  pages · `music` Tapes) and Cells & ops (`cells`); `#ac-sub` is the strip
  of a group's parts, a tab returns to the part last used, and
  `window.dgAcellTab(id)` still opens any panel (`dgAcellGroupOf`). The
  phone (`assets/acell-mobile.js`): Prep's tabs Session · Agents ·
  Evidence · Library, More under the bar's ⋯ (Cells & operations,
  Customise, Look, Tune in, Computer layout, Clearance). Session is one
  screen: a header (Switch, Prep · Play · Debrief, Play, Edit) and blocks
  -- the Cell, Notes for Play, NPCs, Evidence for this session, Tape;
  optional Next session, Live rolls, Recent notes, Quick notes
  (`dg_acm_dash2`). The session desk's four parts are those blocks;
  `go('desk', {seg})` scrolls to them. Library and Agents are strips
  (`def.segs`, `.acm-subseg`) over the screens they were: Notes · Tapes ·
  Pages (`vault`, `music`, `htmlpages`, the last kept in `dg_acm_lib`)
  and Dossiers · Sheet. Each Agent's ⋯ (`agent-menu`): as the player sees
  it, player file, Agent note, player's name, hand over, delete -- the
  last two open the Sheet on that Agent with its own editor or password
  gate (`window.dgAcellSheet.focus`). New evidence asks photo, file, text
  or ID card. A This session filter chip on Evidence (computer and
  phone). Dropped: Waiting on you (the Handler doesn't use it) and the
  dashboard's shortcuts. `FUNCTION_LEDGER` and `test_acell_function_ledger`
  walk all 81 functions to their homes on the phone;
  `test_acell_mobile_layout`, `test_acell_computer_layout`.

- **The murder board** (v3.36.0, 2026-12-07; the Handler's mock-up,
  then: shared notes as post-its, private as pins; a player removes only
  their own; one board per operation, old ones open). A Cell's corkboard
  for one operation, drawn and synced by `assets/evidence-board.js`
  (`dgBoard.mount(el, opts)`), shown in the notebook's Evidences as
  **Board** beside List and Gallery (`assets/field-notes.js`, across both
  pages on a computer; the Operation drop-down picks the board) and in
  A-Cell as Evidence → **Board** (`assets/acell-board.js`, panel
  `board`; on the phone Evidence · Board). Cards are released evidence
  pinned up from the tray; a thread ties two cards and can carry a label;
  a note is a post-it (shared with the Cell) or, switched Private, a pin
  only its author and the Handler see. A player moves any card but
  changes or removes only their own threads and notes. The Handler sees
  every note (a switch hides the private ones), changes or removes
  anything, hides a card from the players, locks the board, and releases
  unreleased evidence from the tray. A card's pop-up has **Open evidence**
  (the notebook shows that one evidence, its back button returning to the
  board; A-Cell opens it in the Play desk's evidence viewer,
  `dgAcPlay.openEvidence`) and **Open image** (the photo full-screen with
  zoom, `assets/evidence-viewer.js`; a PDF in the browser's viewer), since
  v3.37.1. **Evidence from another operation** (v3.37.1, the Handler's
  call: pinning shares it): the tray's "+ From another operation" lists a
  player's evidence from their other operations (the Handler's: the
  Cell's), and Pin up puts it on this board as a card carrying a copy
  (`share { title, body, photo, op }`), marked "from <operation>", so
  everyone in the Cell sees it; the original stays filed where it was. The
  rules check the copy against the evidence and that the one pinning it
  was given it; moving the card keeps the copy. Firestore:
  `boards/{cellId}/ops/{opKey}` (`locked`, `hidden`) with `cards/{evId}`,
  `threads/{id}`, `notes/{id}` each their own doc (people working at once
  never overwrite each other); moves show locally at once and are written
  about every 150 ms while dragging. The rules
  (`firestore.rules`, `boards/...`) check Cell membership from the path,
  the author on every player write, and the lock (so every board write
  signs in as the viewer first, `opts.auth`, since v3.37.1: Agent Hub
  signs the page in as each Agent on the roster); a player's notes come
  from two queries (`priv == false`, `by == me`) the rules can prove.
  Tests: `test_murder_board_player`, `test_murder_board_handler`,
  `test_murder_board_open_evidence`, `test_murder_board_saves_as_this_agent`,
  `test_murder_board_from_other_op`, and
  `test/rules/run.sh` (39 rule checks on the Firestore emulator).

## 7. Table Radio (shared music widget)

**What it's for:** keeps every player "tuned in" to whatever the
Handler is broadcasting from A-Cell's Music tab, staying loosely in
sync across page navigations via a server-stamped `started_at`
timestamp every device reads. A small persistent widget
(`assets/table-radio.js`) included on every player-reachable page.

**Layers:**
- **A YouTube/SoundCloud track waiting for a tap** (v3.35.1): an iPhone
  won't start an embedded player without a tap inside it. When one should
  be sounding on this device (not paused, not muted) and isn't four
  seconds on, the radio shows itself over the page -- even a page hiding
  it, like A-Cell's phone layout -- with its player open and a line saying
  to tap ▶ (`html.dg-radio-needs-tap`; `dgRadio.state().needsTap`, and
  `resumeNeeded` so A-Cell's speaker pulses). Pages that hide the radio
  use `visibility`, never `display:none`, which stops embedded players.
- **Main track** — the current YouTube/SoundCloud embed or uploaded
  mp3 the Handler set as Now Playing for a channel. Pause/Resume
  (freezes in place, doesn't restart) and Restart are separate from
  Set Now Playing (always restarts from 0:00).
- **Track Library** — mp3s uploaded once (to Drive), then cued on any
  channel without re-uploading; a per-channel **playlist** persists
  across reloads. Uploaded tracks and pasted YouTube/SoundCloud/direct
  URLs share the SAME Cue List (a "+ Queue" button on every Track
  Library row adds it in, tagged `kind: 'audio'`, alongside whatever
  "+ Add to Playlist" already queued) — one mixed queue, e.g. a YouTube
  video, then an uploaded track, then another YouTube video, in whatever
  order they're added.
- **Auto-advance** — a Handler-local checkbox (Cue List header,
  persisted to `localStorage`, not per-channel broadcast state, since
  A-Cell itself is what drives Now Playing forward — there's no
  separate server-side "radio station" process) that steps to the next
  Cue List entry when the current one finishes. Detecting "finished"
  differs by kind: an uploaded/direct track's real headless `<audio>`
  engine already fires a native `ended` event; YouTube/SoundCloud have
  no such signal visible to A-Cell (which has never embedded a real,
  audible player for those — only the manual fallback seek slider), so
  a hidden, always-muted detector player (a real `YT.Player` or
  `SC.Widget`, loaded on demand the same chain-safe way
  `assets/table-radio.js` already loads those APIs) is spun up purely to
  catch `ENDED`/`FINISH` and never otherwise heard. A generic URL
  (neither audio, YouTube, nor SoundCloud) has no detectable "finished"
  signal, so Auto-advance simply doesn't fire for it — the Handler still
  moves on manually, same as before this feature existed. A track with
  Loop on is exempt (advancing away from a loop the Handler explicitly
  asked for would defeat the point).

- **Ambient loops** — 7 real recorded loops (`assets/ambient/*.mp3`,
  GowlerMusic Halloween pack), toggled on/off per channel from A-Cell's
  Music tab soundboard and layered *under* the main track (or under
  silence — independent of whether a track is even set). Each active
  loop is a full instance object (`id, started_at, paused, paused_at,
  loop`), not a bare id — diffed against what's already looping rather
  than restarted wholesale on every Firestore snapshot, so an
  already-playing loop keeps its own position when some other layer or
  the main track changes, and can be paused, seeked, or un-looped
  independently via A-Cell's Active Sounds panel (below) without
  turning it fully off.
- **Stingers** — 24 one-shot sounds (`assets/stingers/*.mp3`, same
  pack, plus six added 2026-10-07: cat and dog whimpers, two child
  laughs and whispers in the dark), grouped in the soundboard as
  Screams & Laughter, Impacts & Weather, Bells/Rhythm/Texture, and
  Creatures & Voices. A new one needs its file in `assets/stingers/`
  (MP3: iOS doesn't reliably play Ogg) and an entry in A-Cell's
  `STINGER_GROUPS` (seven groups since v3.38.1: Screams & Laughter, Impacts & Weather, Bells, Rhythm & Texture, Creatures & Voices, Gunfire & Violence, Rites & Chants, Street & Sirens; new sounds are levelled to about -16 LUFS with ffmpeg's loudnorm, 192 kbps stereo); `test_stinger_files_exist` checks the two match, and the loops (`assets/ambient/`, `AMBIENT_LAYERS`) likewise. On the Library's shelf each group has its own colour (`STINGER_GROUPS[].color`, `AMBIENT_COLOR` for the loops' spines): the cartridges stand under their group's name, since v3.38.1. Firing one appends a fresh
  instance (`id, fired_at, started_at, paused, paused_at, loop`) to an
  array of recent fires (non-looping ones trimmed to the last 5; a
  stinger a Handler turns into a loop is exempt from that trim and
  stays until explicitly stopped) rather than a single scalar, so two
  stingers fired close together both survive to play as separate,
  genuinely overlapping `<audio>` elements instead of the second
  clobbering the first. `fired_at` is a stable identity that never
  changes; `started_at` is a separate field pause/resume/seek actions
  are free to shift without disturbing that identity or a client's
  own "have I already played this one" bookkeeping. A one-shot that
  leaves the array plays out on players' devices (A-Cell tidies a
  finished one away after 8 s, and the trim can drop one mid-sound);
  only the Handler's Stop cuts it, by also listing its `fired_at` in
  `stinger_stops` (the last 10). A fire a device watched arrive plays
  from its start; changing channel or leaving the radio cuts them all.
- **Active Sounds panel** — lives directly under the main track's own
  scrubber, inside the Now Playing panel itself (not a separate section
  below the ambient/stinger catalog grids) — one glance at the top of
  the Music tab shows the main track and everything layered under it.
  Lists every currently active ambient loop and stinger as its own row
  (real scrubber, Play/Pause, an unambiguous Stop, and a Loop toggle —
  all inline SVG, same reasoning as the Now Playing panel's icons
  below), each backed by its own headless preview `<audio>` for
  accurate duration/position. Every control calls a dedicated Code.gs
  action addressed at that one instance (`pause_ambient_layer`/
  `resume_ambient_layer`/`seek_ambient_layer`/`set_ambient_layer_loop`,
  and the stinger equivalents keyed by `fired_at`), so stopping or
  pausing one loop or SFX never touches any other sound playing at the
  same time — the real fix for "toggled a loop on and couldn't tell how
  to turn it off," where a plain on/off toggle button was the only
  affordance and easy to lose track of.
- **Now Playing control panel** — A-Cell's Music tab has a dedicated
  panel (the wide column, above the Cue List) showing whatever's live
  on the dialed channel: a "Table Radio — CH. N" header, the track
  title, a scrubber with elapsed/duration labels, one shared Restart /
  Pause-Resume / Stop / Loop transport row (Pause-Resume is the bigger,
  highlighted center button — the one actually used mid-broadcast —
  with Restart/Stop/Loop smaller on either side), and a volume slider
  with a speaker icon, muted by default. The Loop toggle flips the
  CURRENT track's loop flag in place via a dedicated
  `set_now_playing_loop` action — no restart, no jump back to 0:00,
  unlike the separate "Loop this track" checkbox in the Broadcast form
  above (which only takes effect on the next Set Now Playing); it lights
  up the same green on/off ring the Active Sounds rows' own Loop button
  uses. Every icon (transport row, speaker) is inline SVG
  (`fill="currentColor"`, same approach as
  `assets/dice-roller.js`'s own die-face icons) rather than Unicode
  media-control glyphs or an emoji speaker — those render as full-color
  platform emoji on some devices, entirely font-dependent; the speaker
  icon itself swaps between a "volume" and a "muted" glyph depending on
  the slider's position. For an uploaded Track Library pick or any
  direct mp3/wav/ogg/m4a URL, the scrubber and volume are driven by a
  real headless `<audio>` element (no `controls` attribute — the
  browser's own native media-player chrome doesn't match this app's
  look) for accurate duration/position, not an estimate; it swaps to a
  fresh track automatically the moment a different one starts playing.
  Dragging the scrubber or hitting Pause/Resume sends the same
  `seek_now_playing`/`pause_now_playing`/`resume_now_playing` actions
  either way. A pasted YouTube/SoundCloud/generic URL has no cheap way
  to get a real embed+duration here, so its scrubber falls back to an
  elapsed-seconds-only draggable slider (no volume row, since there's
  no local audio engine to control). Players only ever see a
  **read-only** progress bar in the widget's own expanded panel
  (`assets/table-radio.js`), so nobody can scrub their own copy out of
  sync with the actual broadcast.
- **Mix (broadcast-wide)** — two sliders in A-Cell's Music tab (`04 //
  Mix`), separate from the Now Playing panel's own volume slider (which
  is explicitly a Handler-local preview control, muted by default).
  These change what every listener at the table actually hears: a
  `track_volume`/`ambient_volume` mix level (0-100, default 100 when
  never set) stored on the channel's `radio/{channel}` document
  (`set_track_volume`/`set_ambient_volume` in Code.gs, same
  Firestore-first dual-patch pattern as every other live control) and
  applied by every listener's `table-radio.js` ON TOP of their own local
  volume slider — final volume is `localVolume × (mix / 100)`, never a
  replacement for the listener's own control. `ambient_volume` covers
  both ambient loops AND stingers (both are "soundscape" layers,
  distinct from the one "music" track), so a Handler can fade the music
  down while bringing SFX/ambience up, or the reverse, for the whole
  table at once — lets e.g. a tense stinger read as louder than the
  background music without the Handler needing everyone to touch their
  own device.

Both the soundboard and the scrubber dual-write straight onto the same
`radio/{channel}` Firestore document Now Playing already lives on
(`set_ambient_layer`/`trigger_stinger`/`seek_now_playing` in
`backend/Code.gs`), so the existing `onSnapshot` listener in
`assets/table-radio.js` picks up every toggle/fire/seek instantly with
no new listener, collection, or poll loop.

Real recorded SFX, replacing an earlier procedurally-synthesized
attempt (rain/wind/static ambient loops, a 13-sound stinger soundboard)
that was built, tested (399/399 Playwright checks passing), and
deliberately abandoned before merging to `main` -- that audio wasn't
convincing enough (only 4 gunshot variants were usable; explosions,
vocals, knock/creak weren't), so the branch was archived rather than
iterated on further. See `design-graveyard/table-radio-audio-soundscape`'s
own `RETROSPECTIVE.md` for the full account, including its own
recommendation (followed here) to use real recordings instead of
synthesis if revisited.

**Channel model:** 5 fixed channels, selected via a rotary-dial UI on
both the Handler and player sides (not free text — avoids the
typo/mismatch class of bug a text field invited).

**iPhone/iPad playback (v2.2.0).** Safari plays nothing before the
page's first tap, and lets an `<audio>` element start on its own only
once that same element was played or loaded inside a tap. So every tap
(in the outer page *and* in same-origin frames, e.g. the Hub shell's
`#dg-shell-content`, where most taps land) wakes the AudioContext,
unlocks a few spare elements (a muted 10 ms silent clip played inside
the tap), and retries anything the browser refused. Tracks, ambient
loops and stingers take a spare element and hand it back when done
(`takeAudioEl_`/`releaseAudioEl_`), so after the first tap a song change
or a stinger starts with no Resume. The main track asks for
`crossorigin` whenever the CORS probe says yes, so the next tap can wire
the *playing* track into the gain node (the only volume control iOS
honours) instead of waiting for the next track. Background:
`BUGFIXES.md`, "Table Radio silent after the Storage CORS config".

---

## 8. PWA / Offline support

`manifest.json` + `sw.js` make the whole hub installable to a phone's
home screen and usable with no signal. `sw.js` runs a **stale-while-
revalidate** strategy over the static app shell (every page, script,
stylesheet, icon listed in `SHELL_FILES`) — instant load from cache,
refreshed in the background for next time — while deliberately never
touching any `script.google.com` (backend) call, so it can never serve
stale campaign data offline and call it a feature. `CACHE_NAME` gets
bumped on every shell-file change; a dismissible "update available"
banner (`assets/sw-update.js`) tells an already-open tab when a new
deploy has taken over.

**`LAZY_FILES`** (v3.40.0): files cached the first time they're fetched
rather than on install -- the 3D dice (`assets/dice3d.js` and the vendored
three.js in `assets/vendor/three/`, about 0.7 MB most visits never load).
Same stale-while-revalidate after that, and the same `CACHE_NAME` rule:
`scripts/check-shell-cache-bump.js` reads `LAZY_FILES` along with
`SHELL_FILES`.

**iOS standalone-PWA constraint worth knowing:** `window.alert()`/
`confirm()`/`prompt()` are silently disabled entirely inside a home-
screen-installed (standalone) PWA — they do nothing and return
immediately, which is exactly this app's primary intended use mode.
Every confirmation/prompt in this codebase uses real in-page UI
instead (inline text inputs, `window.dgConfirm()` in `assets/field-notes.js`, or
a plain browser `confirm()` only on pages/flows confirmed not to need
standalone support) — if a fix ever reaches for a native dialog,
check whether the page it's on needs to work standalone first.

---

## 9. Backend architecture (`backend/Code.gs`)

**What it is:** a single Google Apps Script project (`Code.gs`, ~4000
lines) backing every `script.google.com` call across the whole site.
It lives outside this repo natively — Apps Script has no git
integration — so `backend/Code.gs` is a **checked-in mirror**, kept in
sync by hand: edit here, then paste the whole file over the live
project's `Code.gs` in the Apps Script web editor and create a new
deployment. **Pushing to GitHub alone never touches the live
backend** — this is the single most important thing to remember when
a "fix" doesn't seem to take effect.

Every page degrades gracefully when a given action isn't live on the
deployed backend yet — JSONP calls just fail silently — so this repo's
frontend can ship ahead of the deployed backend without visibly
breaking anything (until that action's own feature is used).

**Transport:** GET requests use JSONP (`?action=...&callback=...`,
literally a `<script src>` tag, since Apps Script's response can't set
CORS headers for a real cross-origin `fetch`); most writes are POST
requests with `mode: 'no-cors'`, which means **the client can never
read the response** — every write of this kind is fire-and-forget,
which shapes a lot of this codebase's design (see the note on
Agent-token auth below, and why brief submission just silently
upserts rather than confirming success back to the caller in a way the
UI can react to beyond an optimistic assumption).

**Auth model — read this before assuming a token check does
anything:**
- `requireHandlerAuth_()` checks a real password (`HANDLER_PASSWORD`
  Script Property) — this is real and enforced, gating every
  Handler/admin write.
- `requireHandlerSession_()` gates the three full-roster-dump GET/JSONP
  reads (`list_characters`, `list_agent_file_only`,
  `list_deleted_characters`) behind a short-lived opaque session token
  (`handler_login`, 6h TTL via `CacheService`) instead of the raw
  password, since a GET can't safely carry a real secret in a URL.
- **`requireAgentToken_()` is a permanent no-op — it always returns
  null (no error), on every call site.** A real per-Agent token system
  was built (an `AgentAuth` sheet, token minting, a Handler-mediated
  recovery flow) and then deliberately **removed** after weighing what
  it actually protected against: this app has essentially no real PII
  to leak, and the only workable claim mechanism for a fire-and-forget
  `no-cors` write is "whoever presents a token first, wins" — not real
  authentication, just a confusing race. The removal is a one-line
  revert (not deleted at each of its ~10 call sites) if the campaign's
  risk profile ever changes and this needs re-enabling for real. **Do
  not assume player-owned writes (Notes, medical log, AAR, Profiling)
  have any access control today — they don't, by design.**
- `doLookup()` (Agent lookup by code) and `find_by_player_name` are
  both intentionally unauthenticated — this app's whole access model
  is "the code is your key," and the fields exposed are fictional
  character content, not real personal data.
- **[Added — missing from this doc entirely]** A second, separate auth
  layer exists purely to gate live Firestore reads (Table Radio, Dice
  Roller, Player Notes, Evidence — see §12): `functions/index.js`'s
  `handlerLogin` and `exchangeAgentToken` Cloud Functions mint a
  Firebase custom token (uid `'handler'` with a `handler: true` claim,
  or the Agent Code itself with an `agentCode` claim), checked against
  `HANDLER_PASSWORD`'s own Firebase Secret Manager copy (independently
  of the Apps Script Script Property of the same name — the two are not
  automatically kept in sync). Firestore's own security rules
  (`firestore.rules`) then gate reads per-document off those claims,
  entirely separately from anything in `Code.gs` above. This is not
  the same system as `requireAgentToken_()`/`requireHandlerAuth_()` and
  has its own class of bugs — see `BUGFIXES.md`'s stale-Firebase-
  identity and Evidence-error-visibility entries.

**Performance patterns worth knowing before "optimizing" further:**
`CacheService` is used everywhere for short-TTL response caching
(`get_now_playing`, `list_cell_notes`, `getPlaylist`, migration-check
flags like `*_columns_ensured`) so a burst of simultaneous polls from
several open tabs shares one real Sheets read instead of one each.
`LockService` (`withScriptLock()`) wraps every scan-then-write path
that could plausibly collide under concurrent multi-player load
(character saves, Briefs upserts, delete/restore) — and **fails
closed** (a "server busy" response) rather than silently running
unlocked if the lock can't be acquired, which used to defeat its
entire purpose.

**Column resolution:** every sheet-writing function resolves a
field's target column by **name**, against that sheet's actual current
header row — never by a fixed array position — specifically because
this campaign's live spreadsheet has drifted from its originally-
declared column order more than once (a column manually reordered or
added directly in the Sheets UI), and a positional write silently
corrupts whichever field lands in the wrong cell when that happens.
`ensureBriefsColumns()`/`getOrCreateCharactersSheet()`/etc. self-heal
a sheet missing an expected column by appending it, gated behind a
cache flag so this doesn't re-scan on every single request.

---

## 10. Backend action reference

Every `action` this backend accepts, by area. `AGENT` = requires
`requireAgentToken_()` (currently a no-op — see §9), `HANDLER` =
requires the real Handler password, `SESSION` = requires a Handler
session token, `EITHER` = Agent-or-Handler, blank = unauthenticated by
design.

**Agent lookup & identity**
| Action | Auth | Purpose |
|---|---|---|
| *(bare `?code=`)* | — | `doLookup()` — fetch one Agent's full Briefs row by code. |
| `load_character` | — | Fetch one Agent's saved character sheet JSON by code. |
| `find_by_player_name` | — | Cover Identity: every Agent tied to a real player name. |
| `save_character` | EITHER | Upsert a character sheet JSON (Cloud Save, or Handler editing Player Name). |
| *(no `action` field)* | — | New Profiling brief submission / "Update Brief" resubmission — upserts the Briefs row by agent_code. |
| `update_field` / `update_medical` / `update_aar` | AGENT | Single-field write via a strict column allowlist (`FIELD_MAP`). |
| `save_plate` | AGENT | Save a Face/Outfit Plate image URL to its (era-specific) column. |
| `generate_prompt` | AGENT + rate-limited | Draft a portrait prompt via Claude. |
| `generate_plate_image` | AGENT + rate-limited | Render a Plate image via Gemini. |
| `save_agent_identity` | AGENT | Save an Agent's Notes ink color/font. |
| `reset_agent_token` | — | Vestigial — part of the removed Agent-token system (§9); should be dead code, verify before relying on it. |

**A-Cell / Handler**
| Action | Auth | Purpose |
|---|---|---|
| `handler_login` | HANDLER | Exchange the real password for a session token. |
| `list_characters` / `list_agent_file_only` / `list_deleted_characters` | SESSION | Full-roster reads for Admin/Play/Sheet. |
| `delete_character` / `restore_character` | HANDLER | Soft-delete / undo, Characters+Briefs together, atomically. |
| `update_character_field` | HANDLER | A-Cell Sheet tab's inline single-column edit. |
| `create_cell` / `update_cell_members` / `delete_cell` | HANDLER | Cell group management. |
| `list_cells` | — | Every Cell (names/handlers/members) — deliberately open, Notes' Cell-detection needs it unauthenticated. |

**Evidence Locker**
| Action | Auth | Purpose |
|---|---|---|
| `create_evidence` / `update_evidence` / `delete_evidence` | HANDLER | Manage one Evidence item. |
| `list_evidence` | — | Read (self-filters by Cell/Operation/restriction when given an agent_code). |
| `create_operation` / `update_operation` / `delete_operation` | HANDLER | Manage Operation folders. |
| `list_operations` | — | Every Operation. |
| `mark_evidence_seen` | — | Clear one Agent's "unseen" dot on one item — cosmetic only. |
| `save_handout_note` / `list_handout_notes` | AGENT | An Agent's private note on one Evidence item (legacy "handout" naming). |

**Player Notes**
| Action | Auth | Purpose |
|---|---|---|
| `save_note_block` / `delete_note_block` | AGENT | Create/edit/delete one note block. |
| `list_cell_notes` | AGENT | Every note block visible to the requesting Agent in a Cell. |

**Table Radio**
| Action | Auth | Purpose |
|---|---|---|
| `set_now_playing` / `pause_now_playing` / `resume_now_playing` | HANDLER | Control the current track for a channel. |
| `get_now_playing` | — | Read the current track — cached 2s. |
| `save_playlist` / `get_playlist` | HANDLER / — | Per-channel saved playlist. |
| `upload_track` / `delete_track` | HANDLER | Track Library management. |
| `list_tracks` | — | Every uploaded track. |
| `set_cell_channel` | HANDLER | "Cue For Cell" default channel. |

**Misc**
| Action | Auth | Purpose |
|---|---|---|
| `imgdata` | — | Proxies a Drive file as a base64 data URI (Drive's own hotlink URLs don't work cross-origin for images or audio). |

---

## 11. Data model (Google Sheets, one spreadsheet)

| Sheet | Purpose |
|---|---|
| `Delta Green Briefs` | One row per Agent's Profiling brief — the original/primary sheet (`SHEET_NAME`). Columns declared in the `COLUMNS` array; header names resolved dynamically (§9). |
| `Characters` | One row per Agent Code — the full character sheet JSON blob (`character_json`), upserted by Cloud Save. |
| `Cells` | Named Cell groups: handler, member codes, usual radio channel. |
| `CellNotes` | Player Notes blocks — cell_id, agent_code, content, Circulate flag, sort_order, tags/pins (Notes v2). |
| `AgentIdentity` | Per-Agent ink color/handwriting font for Notes. |
| `Evidence` | Filed documents/photos — title, description, photo (a Drive link), restricted_to. |
| `Operations` | Evidence folders, one per Cell. |
| `EvidenceSeen` | Which Agent has opened which Evidence item (cosmetic). |
| `HandoutNotes` | Per-Agent private notes on an Evidence item (legacy name). |
| `Tracks` | Track Library — uploaded mp3s (Drive file IDs), title/kind. |
| `RadioChannels` | Now Playing state per channel — track, paused/paused_at, loop, playlist_json. |
| `DeletedCharacters` / `DeletedBriefs` | Soft-deleted rows, purged 24h after `Deleted At` — column set kept reconciled against the live sheets' current width (a real, fixed bug — see `BUGFIXES.md`). |

No `AgentAuth` sheet exists despite being referenced in old comments —
it was part of the removed Agent-token system (§9) and was never
actually kept around once that was reverted to a no-op.

---

## 12. Firebase migration status (done: the Sheet is retired in v2.0.0)

A `firebase-migration` branch (with some of its work already merged
directly to `main`, ahead of this branch) is layering Firestore and
Firebase Storage onto specific surfaces, without yet replacing the
Sheets/Drive backend wholesale:

- **Phase 1** — a Firestore *dual-write bridge*: every existing Sheets
  write also mirrors into Firestore (best-effort, swallows its own
  errors so it can never break the real Sheets write), gated entirely
  off until two Script Properties are set. The Sheet stays the write
  path of record.
- **Phase 2/3** — Table Radio's Now Playing cut over to a live
  Firestore `onSnapshot` listener (replacing polling for that one
  surface), and a cross-page Dice Roller widget with live Firestore
  roll history.
- **Phase 4** — Face/Outfit Plate images, Evidence photos, Track
  Library mp3s, and Brief reference photos all cut over from
  base64-over-POST to a direct Firebase Storage upload (the client
  uploads straight to Storage, then POSTs the resulting URL rather
  than the image bytes).
- **Phase 5 [Added — missing from this doc, confirmed live]** — Player
  Notes and the Evidence Locker are both fully cut over to live
  `onSnapshot` reads (A-Cell's Evidence tab, `agent-hub.html`'s Evidence
  mirror, `notes/notes.js`) — not just dual-write. The Sheet is still
  the write path of record (every write still lands there first, then
  mirrors to Firestore), but for these two surfaces the read path has
  fully moved off Sheets/polling.

- **Status, 2026-09-30: the Sheet is retired (Code.gs v97).** Every
  page reads and writes Firestore directly: characters, Agent Files,
  Cells, Operations, Evidence, Notes, identities, seen marks, handout
  notes, playlists, Recently Deleted, dice rolls, Radio and the error
  log. Shared player-side calls are in `assets/dg-store.js`; A-Cell's
  Handler actions are in its own `window.dgAcellApi`. AI prompt and
  image generation are Cloud Functions (`generatePrompt`,
  `generatePlateImage`), with the keys in Secret Manager. They were
  only deployed on 2026-10-01. Since v2.2.0 they return any failure as a
  readable message, logged to `functions:log`, instead of the SDK's
  bare "internal". Their rate-limit counter (`rate_limits/`) is the
  functions' only Firestore use; the runtime service account needs
  `roles/datastore.user` for it, and `roles/storage.objectAdmin` for
  reference photos and `dailyBackup` (it had neither: `PERMISSION_DENIED`
  in the logs, 2026-10-05). A failing counter now lets the call through. The only
  Apps Script call left is the Drive image proxy (`imgdata`), for old
  `gdrive:` links the one-time Drive → Storage move couldn't carry.
  Going live needs the one-time steps in
  `docs/firebase-migration/SHEET-RETIREMENT.md` (deploy rules and
  functions, run the copy); see BUGFIXES.md "The Sheet is retired".

**[Corrected — verified against current code, this claim was wrong]**
This previously said Phase 4's Plate-image cutover changed the upload
transport only, without fixing the era-collision bug from §5. Checked
`dg-agent-portal.html`'s `saveGeneratedPlate()` (the function used by
both the file-picker and Gemini-generated paths under Phase 4's direct
Storage upload) directly: it builds `fieldKey = 'era_' + era + '_' +
(type === 'face' ? 'face_url' : 'outfit_url')` and saves through that
field unconditionally — the era-specific columns from §5 *are* in use
on the current Storage-upload path. No known era-collision bug remains
open as of this check.

**[Corrected — this shipped]** The longer-term goal discussed here was
a single-page "iframe shell" — one outer page (`hub.html`) owning
persistent Table Radio/Dice Roller widgets, with an inner iframe
swapping between the existing pages, so music/dice state survives
page-to-page navigation instead of resetting on every load. This went
live `c1219e1` (Aug 29, "app shell live, linked from index.html"),
followed by a series of `Cut over:` fix commits through early
September addressing bugs the shell surfaced (Dice Roller state going
stale, Split View, Notes block picker, back-navigation, duplicate
widgets). Live and current — no longer just planned.

**v3.13.0 (PR #94).** New Handler-only collections `sessions/`,
`tapes/`, `vault/` and `vault_meta/` (deploy `firestore:rules`); `radio/{ch}` gains `tape` and
`effects_volume`; the `vaultSync` Cloud Function changed (`firebase
deploy --only functions`). Hosting: `firebase.json` sends `no-cache`
for `assets/*.css` too (before, a browser could keep a stylesheet an
hour and the service worker cached it; see `BUGFIXES.md`).
`storage.cors.json` now lists the Firebase Hosting origins
(`dg-app-b3447.web.app`, `.firebaseapp.com`) besides GitHub Pages; it
is applied by hand (`gcloud storage buckets update
gs://dg-app-b3447.firebasestorage.app --cors-file=storage.cors.json`),
with a preview channel's origin added at that time.

**v3.20.0 (PR #107).** New collection `mats/{cellId}` (the combat mat;
`firestore.rules`: read by anyone, written by the Handler) and Storage
path `mats/` (background photos; `storage.rules`: read by anyone,
Handler upload). Deploy both: `firebase deploy --only
firestore:rules,storage`.

**v3.19.1 (PR #101).** `vaultSync` changed again (the matching and
safety rules above; `firebase deploy --only functions:vaultSync`, done
on 2026-11-13). New one-time tool `functions/scripts/restore-text-notes.js`
(Admin SDK, run from Cloud Shell; not needed in the end).

**v3.19.0 (PR #100).** The `vaultSync` Cloud Function changed (the
incremental sync and the report; `firebase deploy --only
functions:vaultSync`). It still takes the old full upload, so the
deploy can go before the Shortcut changes.

**Node.js 22 (v3.0.1).** `functions/package.json` asks for Node 22: Google
retires Node 20 for Cloud Functions on 2026-10-30, and deploys of a Node
20 codebase stop working then.

**Cloud Functions in v3.0.0 (PR #70).** New `generateBondDescription`
(the New Recruit wizard's Bond **Generate**: same sign-in and Anthropic
key as `generatePrompt`, 20 calls per 10 minutes per Agent, an emulator
canned reply). `functions/ai-prompts.js` now labels the Agent's age in
the character spec and requires it in every mode's instructions; before,
the prompts usually dropped it. Both need `firebase deploy --only
functions` once; an era prompt written before it can be written again
with **Redraft**.

---

## 13. Open / known-incomplete work

**Currently-open items live in GitHub Issues, not here** —
`https://github.com/turulsen/dg/issues`. This section used to carry the
live list directly, which meant two places could say different things
about whether something was still open; see `VERSIONING.md` for the
full reasoning on the split (Issues = live status board, `BUGFIXES.md`
= narrative archive of what shipped, this section = closed/decided
matters worth a permanent note).

As of 2026-11-13 (v3.19.0; checked against GitHub that day), four open tracked issues (#5, #8, #9, #39) (#10 is closed; see
`BUGFIXES.md`'s "Issue #10's actual root cause"): #5 (Handler-facing access
control — shared A-Cell password, dossiers reachable by Agent Code, no
per-player identity), #8 (Agent Hub: long load screen then empty
character sheet — a regression from four commits already reverted off
`main`, root cause not yet confirmed), #9 (app feels laggy/unresponsive
overall on phone, incl. a "backend is busy" error with only one real
user online), #39 (Table Radio's main-track volume/mix control on iOS
Safari and Brave — the code side is finished, see `BUGFIXES.md`'s
"Issue #39, finished"; the bucket CORS config is applied, and v2.2.0
fixed the two things that still kept iOS volume and autoplay from
working in the Hub shell -- see §7, "iPhone/iPad playback". The issue
stays open until it's confirmed on a real device).

**Resolved, kept here as a permanent record (not re-opened as issues):**

- ~~Agent File not prefilling fully after character-sheet export~~ —
  face and hair can't be derived from a stat block, by design; players
  complete them by hand or with the Random Agent Generator. The
  confusing bounce-with-no-explanation was fixed with a banner
  (`2f39fe9`). What the sheet *does* know (sex, age range, nationality,
  a build from STR+CON, clothes for the profession) is carried into
  every Agent's Appearance since v3.1.1, wherever the Agent was made
  (`afCarryFromCharacter_`; see `BUGFIXES.md`, "the character sheet's
  sex, age, build and profession didn't carry over"). See §5.
- ~~The Firebase "one-page iframe shell" idea~~ — shipped, see §12.
- ~~`stats/`'s (removed in v3.3.0) Share URL is a fourth save mechanism untracked by the
  backend/Cover Identity/Handler lookup~~ (issue #6) — not actually
  true of the current code. `applyState()` in `stats/save-load.js`
  (which `loadFromURL()`'s share-link path already routes through, same
  as every other importer) mints a real Agent Code and pushes to the
  backend via `ensureCloudCode()`/`pushToCloud()` the moment a named
  character loads — verified live: a built share link produced a real
  Agent Code and the exact same `save_character` payload (including the
  `player_name` field Cover Identity/Handler lookup key off) any other
  import produces. A share-linked character with a name is fully
  tracked like any other; an unnamed one isn't trackable via any import
  path, which is consistent, not share-link-specific.

**Deliberately decided *not* to build** (not open work — a closed
decision, kept here rather than as a "wontfix" issue since there's
nothing left to track): two items the original external security
review flagged, with the actual reasoning kept in `Code.gs`'s own
comments — a secondary `AgentIndex` sheet for O(1) lookups (this
campaign's real scan cost is negligible at its actual scale), and a
full XSS/input-sanitization audit (flagged as a real, separate
follow-up, not bundled into the performance/security pass already
done).

## The Arrival (v3.46.0)

A two-hour countdown to the King in Yellow for a finale, run by the
Handler on any Cell (so it can be tried on a test Cell first).

- **Handler:** `assets/acell-arrival.js`, opened by A-Cell's top-bar
  **Arrival** button (`#ac-arrival`) or More → The Arrival on a phone.
  Cell picker; Start 2:00:00, Pause / Resume, −10m / −1m / +1m / +10m,
  Set (h:mm, h:mm:ss or minutes; setting a time while it's off turns it
  on, paused; 0 brings the King now), Turn off, Preview here (the overlay
  on A-Cell itself). Uploads go to Storage `mats/{cellId}/arrival-*`
  (existing rules: Handler writes, anyone reads). The Yellow Sign is lifted
  off its paper in the browser as it's uploaded (`liftSign`: darker,
  inside strokes become gold on transparent, cropped). A Cell without its
  own pictures borrows another Cell's.
- **State:** `cells/{cellId}.arrival = { on, paused, ends_at (ms),
  left (s), total (7200), sign, kings: [url, url], updated_at }`, written
  with `update()`. Players already read `cells`; only the Handler writes.
  Every screen computes the time left from `ends_at`, so they agree and a
  reload picks up mid-countdown.
- **Players:** `assets/arrival.js`, loaded by the Field Notes notebook's
  host (`dgArrival.watch(currentAgent, fb)`), listens to `cells` and shows
  the overlay when the Agent's Cell (or a Friendly's) has `arrival.on`.
  Layers, all `pointer-events: none` until zero: a `backdrop-filter`
  wash (sepia, saturation, contrast, blur), a yellow colour layer, a red
  vignette, scanlines, an overlay snow canvas, tearing strips, the sign
  in the middle (from a quarter of the way, pulsing) and glitch signs at
  random places every few seconds to half a minute, and the red clock.
  Effects follow c = p² (p = how far through). At zero (`.ar-zero`, taps
  blocked): full static, and the King's photos (up to three) blinking into each other, each filling the screen (`object-fit: cover`, the top of the photo kept).
  No sound.
- Test: `test_arrival_countdown`.

## Vault callouts and pictures (v3.47.0)

The Handler's Obsidian notes in A-Cell draw two things Obsidian draws from
outside the note: Callout Studio's callouts and pictures.
`assets/acell-vault-media.js` (`window.dgVaultMedia`), called by
`assets/acell-vault.js`'s `render`/`inline`/`editor`/`settings`.

- **Callouts.** Notes vault settings → Callouts (Callout Studio): Import
  file or Paste takes the plugin's `data.json`
  (`.obsidian/plugins/callout-studio/`), a backup exported from it, or its
  CSS snapshot (written to `.obsidian/snippets/`). Both folders are hidden;
  the section's "Can't find the file?" gives a two-step Shortcut (Get File
  from Folder, Copy to Clipboard) and the Mac / Windows way. JSON: each
  callout's `id`, `aliases`, `displayName`, light/dark colour, background
  (or gradient, or transparent), text colour, `hideIcon` and icon (the
  artwork from `iconSvgCache` or `settings.userImages`, an emoji, or a
  Lucide icon: Callout Studio writes only its name, e.g. `lucide-swords`,
  so Obsidian's built-ins' and the Handler's are bundled from
  lucide-static 1.84.0 and any other is fetched from jsDelivr once, at
  import, and saved with the callouts), plus the frames (`globalStyle`'s
  `borderSides` / `borderWidth` / `borderRadius` for the block, and its
  `heading` and `inline` for the bar and the pill). CSS: the browser reads the
  snippet on a hidden sample of each callout (light and `.theme-dark`) and
  keeps what it draws. Stored in `vault_meta/callouts` (Handler-only, under
  1 MB: large picture icons are dropped first). Rendered: `> [!id]` (fold
  marks `+`/`-` give an open or closed `<details>`), `## [!id] Title` as a
  coloured heading bar, `[!id]` and `[!id]{text}` as inline pills; the
  Terminal look takes the dark colours. An id not imported keeps A-Cell's
  own callout look. Forget them goes back to that.
- **Pictures.** `![[name.png]]` (also `folder/name.png`, `|300` width) shows
  the picture A-Cell has under that file name (any case), from Storage
  `vault-images/` (Handler-only rules, images under 25 MB), listed in
  `vault_meta/images` `{files: {lowercase name: {name, url, path, size,
  at}}}`. One missing is a box with its own Upload (the file picked is saved
  under the name the note asks for). Each time a note with missing pictures
  opens, a bar asks for them (Upload them: several at once, matched by
  name; Not now hides it until the note opens again). Notes vault settings
  → Pictures in notes: how many, how much, still missing (with the notes,
  under Show all), Upload pictures, remove one. A note embed (`![[Note]]`)
  stays a link.
- Deploy: hosting and Storage rules. Test:
  `test_acell_vault_callouts_pictures`.

## The operation clock (v3.48.0)

An operation's in-game date and time, `assets/op-clock.js` (`dgOpClock`).

- **Data.** `op_clocks/{operationId}` (Handler-only, `firestore.rules`):
  `{ start, now, running, run_from, show, events: [{ id, title, at,
  allDay, who: 'me' | 'shown' | 'passed' }] }`. Times are UTC
  timestamps read as the scenario's local time; while `running` the clock
  reads `now + (Date.now() - run_from)`. Every save also writes the
  Agents' copy, `operations/{id}.clock` (`project()`): `{ on, now, running,
  run_from, show, events }`, with only Shown events and Once it's passed
  ones already passed. While it runs, an open Clock block re-copies it
  when one of those passes (checked every 15 s).
- **Switches (`show`).** clock, date, weekday, time (`exact` | `part` of day
  | `off`), moon, events, calendar.
- **Prep.** Cells & ops → an operation's **Clock** (`prep()`, in the vault's
  sheet): Starts at (Day 1; a new clock starts there), The clock now (Set,
  Back to the start), the switches, key events (+ Event, Edit, ✕, who sees
  each), **From my notes…** (`parseTimeline()`: lines or table rows
  starting with a date or a time -- `12. Jan. 1990. 21:40`, `12 Jan
  1990`, `Jan 12, 1990`, `1990-01-12`, `1990. 01. 12.`, `12.01.1990`,
  `21:40` on the last date seen, `Day 2` / `2. nap` from the start; month
  names in English, Hungarian and Danish; ticked ones added as Only me,
  Shown or Once it's passed), and the month calendar. Since v3.48.3 the
  list read from a note has a **Year** box (filled with the year found;
  a line with no year takes the clock's, said as "no year in the note")
  and **or the first one on** a date (the rest follow, the days between
  kept); **Move dates…** moves events already added into a year or by a
  number of days, and the start and the clock now with them (a tick box,
  on by default).
- **Play.** The desk's **Clock** block (put away at first: Arrange → +
  Clock) and the phone's + → Clock (`block()`): the face (time, date,
  moon, % lit), −30m / +30m / +1h / +2h / +4h / Next day 08:00 (that
  morning if it's before 05:00) / Set… / Run, the next event and what the
  Agents see. It follows the session's operation.
- **On A-Cell's phone** (v3.48.1): More → **Clock** (Prep: `prep()` for the
  session's operation; Play: the Clock screen), besides Cells &
  operations → Clock and Play's + → Clock.
- **Field Notes.** `field-notes.js` watches `operations` where `cell_id` is
  the Agent's Cell; the one whose clock is on (the latest moved) shows as a
  chip over every page (`.fn-clock`) and in a Calendar tab, hidden while no
  clock is on: the face, Coming up / Earlier, and the month when allowed.
- **The Agents' own events** (v3.49.0). `cells/{cellId}/clock_events/{id}`
  `{ op, by, name, title, at, allDay, priv, created_at }`; rules: a Cell
  member reads the shared ones (`priv == false`) and their own, writes only
  their own (those eight fields, a title of 1-200 characters); the Handler
  all. Checked on the emulator: `test/rules/clock_rules_test.mjs`. Field
  Notes reads them with two queries the rules allow (op + priv == false,
  op + by == the Agent) after `signInAgent`; the Calendar tab lists them
  with the Handler's (tags Handler / Name · Cell / Only me; ✎ on the
  Agent's own), **+ My event** opens `askEvent()` at the clock's now. The
  Notes page's tag bar has **+ Calendar** (`notes.js addToCalendar`): the
  selected words, with `readWhen()` reading a date, a weekday (the next one
  after the clock's now, English, Hungarian, Danish; "tomorrow"/"holnap")
  or a time, else the clock's now; Only me by default. A-Cell's Clock lists
  them under **From the Agents** (private ones too, ✕ to delete), in the
  month calendar, and the Play block's Next line.
- **Look.** The Agents' clock (the Calendar face and the chip) is a typed
  index card, `.oc-paper`: white, the time in red ink, a faint red top
  line (v3.49.0). A-Cell keeps the dark face.
- **Moon.** Days since a known new moon over the synodic month (within
  about half a day, any year); drawn as an SVG with its terminator.
- Test: `test_operation_clock`.

## PDF evidence shows its first page (v3.47.0)

- `assets/pdf-thumb.js` (`dgPdfThumb.make(src)`, A-Cell only) draws page 1
  with PDF.js 3.11.174 (`assets/vendor/pdfjs`, lazy, `isEvalSupported:
  false`) as a 480 px JPEG and gives the page count.
- `pdfThumbs_()` in `a-cell.html` runs after each Evidence snapshot: one
  PDF at a time without a picture (a Storage URL, an old `data:` PDF, or
  since v3.47.1 a `gdrive:` one, from the PDF its card read through the
  Drive proxy, `pdfThumbData`) is drawn, uploaded to `evidence/thumbs/{hash}.jpg` and
  written with a batch to every item with that PDF: `thumb`, `pages`,
  `thumb_of` (the PDF it was made from; a new upload changes the URL, so it
  is drawn again). One that fails keeps the PDF stamp until A-Cell opens
  again; since v3.47.1 the box says so (`pdfThumbNote_`: Preview coming…,
  Making its preview…, No preview: why) and a failure is tried once more
  after 30 s. `_saveEvidence` keeps the three fields while the PDF stays.
- Shown by `dgEvidenceGallery.pdfTile(thumb, pages)` (`evidence-md.js`: the
  page, a red "PDF · 3 pp" mark): A-Cell's evidence card and gallery, the
  notebook's gallery and list (above Open PDF), the murder board's cards
  and its From another operation list, the Play desk's evidence box and
  viewer. Players load only the picture. Test: `test_acell_evidence_pdf_thumb`.

