# Versioning, CI, and Rollback

How releases are marked, what CI actually checks, and — the part that
matters most under pressure — how to undo a bad change on each of this
app's two independently-deployed halves. Read this before cutting a tag
or trying to roll anything back; it assumes you've already read
`CLAUDE.md`.

---

## 1. Why two version numbers already existed before this file did

Before any of this, the codebase already had two ad hoc counters:

- `backend/Code.gs`'s own header comment (`// Google Apps Script backend
  v97 — ...` as of this writing), bumped by convention whenever the
  backend changes in a way worth tracking.
- `sw.js`'s `CACHE_NAME` (`dg-hub-shell-v171` as of this writing), bumped
  on every `SHELL_FILES`-listed change so returning visitors don't get
  stuck on stale JS.

These two numbers move constantly (multiple times per session some
days) — treat the specific values above as "as of this writing," not
something to keep byte-for-byte current in this file; check the actual
files for the live number instead of trusting this paragraph's digits.

Neither of those is a *release* marker — they're deployment-unit
counters for two things that version independently of each other and of
the repo as a whole (the backend redeploys on its own schedule, the
shell cache bumps on every relevant frontend commit). The git tags this
file introduces are a third, higher-level number: which commit was
actually live on `main` at a point in time, cross-referencing what the
other two counters read at that same point. All three keep existing
side by side — nothing here replaces `Code.gs`'s version comment or
`CACHE_NAME`.

## 2. Semantic version tags

Format: `vMAJOR.MINOR.PATCH`, as annotated git tags on `main` (never on
`firebase-migration` or a session branch — `main` is the only branch
GitHub Pages actually serves, so it's the only one a version tag means
anything for).

- **PATCH** — a bug fix, performance fix, or doc correction with no new
  user-facing capability. (E.g. this session's Firestore-before-Sheets
  write-latency fix would have been a patch bump.)
- **MINOR** — a new feature or capability, backward compatible. (E.g.
  the Loop toggle, the mixed auto-advance playlist, the broadcast-wide
  mix sliders.)
- **MAJOR** — reserved for a genuinely breaking change: an old client
  (a cached PWA install, a stale tab) would behave wrong or lose data
  against a new backend, or a schema migration retires an old shape
  with no compatibility path. The eventual full Firebase cutover
  (Sheets stops being the write path of record) is the kind of thing
  that would earn a major bump when it happens. Ordinary feature work
  doesn't.

**v1.0.0** marks a deliberate starting line as of 2026-09-06, not a
reconstruction of the 260 commits before it — don't backfill v0.x tags
onto old commits, it's not worth the archaeology and there's no
consumer depending on that history being versioned. v2.0.0 was cut
2026-09-30 — PR #55, the major bump §2
reserved for it: the Google Sheet is retired and every page reads and
writes Firestore directly (Code.gs v97 is left serving only the Drive
image proxy for old `gdrive:` links; going live took the one-time steps
in `docs/firebase-migration/SHEET-RETIREMENT.md`). **v3.2.0**
(2026-10-13) is PR #73: play-test fixes and the second patch pack.
- **Appearance:** takes sex, age range, nationality, a build (from
  STR+CON) and clothes for the profession from the character sheet.
- **SAN 0:** strikes the name through with an INSANE stamp everywhere
  KIA shows.
- **Bonds at 0:** struck through in red.
- **Plates:** Face and Outfit Plates retry a dropped save, and say "Not
  saved" with **Save again** instead of looking saved.
- **Notebook:** the Agent card flips through the player's Agents.
- **Evidence:** sorts by date or title.
- **Notes:** highlight-to-tag (NPC, Location, Clue, Operation), a Tags
  filter, Quick notes waiting for *Add to page*, and ✎ Arrange.
- **Paper wear:** follows SAN point by point.
- **Cover Identity lookup:** keeps only that name's Agents.

Frontend only: no Code.gs or Functions change. The shell cache is
`dg-hub-shell-v221`. **v3.2.1** (2026-10-13) finishes v3.2.0's SAN 0
marking. In the Agent File's Cell list, KIA and INSANE names are now
struck in red with a bordered stamp. The phone's Agents menu shows a
KIA / INSANE stamp beside the struck name. It is frontend only, with
shell cache `dg-hub-shell-v222`. **v3.3.0** (2026-10-16, PR #75) is v2
milestone M4: the old character sheet (`stats/`) is deleted.
- **Kept:** its data tables move to `assets/data/` (with the PolyForm
  licence); its DD Form 315 and xlsx readers move to `assets/sheet-io/`
  as `dgSheetPdf` / `dgSheetXlsx`; its in-page confirm becomes
  `window.dgConfirm` in the notebook.
- **Removed:** the notebook's "Old character sheet" Settings row, and
  every old-sheet hook in the notebook, Dice Roller, Table Radio, Notes,
  shell nav and `sw.js`.
- **Old links:** `404.html` forwards `stats/index.html?load=CODE` to that
  Agent and `?new=1` to New Recruit.
- **Tests:** the old-sheet-only tests are gone; real Kappa Black, xlsx
  and DD Form 315 files go through New Recruit instead. New:
  `test/e2e/`, the real pages against local Firebase emulators, which
  found and fixed two devices undoing each other's saves, offline
  changes being lost, a deleted Agent coming back, the Cell not
  following live, blocked storage, the radio failing to tune in inside
  the Hub shell, half-typed Agent File text wiped by redraws, and rolls
  going unsaved (see `BUGFIXES.md`).

Frontend only; shell cache `dg-hub-shell-v226`. Rollback: revert the
merge, which brings `stats/` back as it was. **v3.4.0** (2026-10-17, PR #76) is
a facelift of the frame around the Agent File, nothing inside it:
- **Clearance:** the three choices are manila folders lying fanned on the
  black page, with sheets sticking out, handwritten tab labels in blue,
  black and red ink, and one mark each (a paper clip and the green
  triangle on Agent, a coffee ring on Friendly, an EYES ONLY stamp on
  A-Cell). Friendly reads "for one night at the opera".
- **Agent Hub:** the flat tabs are a stack of aged manila folders, each
  tab a third of the width (half on a phone) with the name handwritten
  and the code typed, the open Agent's folder at the front. Up to six
  Agents stand in the stack at any width; past six, the strip is + New
  Recruit, **Agents (N) ▾** and the open Agent (the phone-only menu
  before).
- The patina (grain, stains, foxing, stamp mask) is shared as CSS
  tokens in `theme-folder.css`; A-Cell keeps its flat tabs.

Frontend only; shell cache `dg-hub-shell-v227`. Rollback: revert the
merge. **v3.5.0** (2026-10-17, PR #77) redesigns the Friendly picker as open
dossiers on the black page: the inside flap carries the MORS ET SCIENTIA
seal (`assets/mors-scientia-seal.png`, a mask in the group's ink), a
pencilled case number, birth and nationality, and on about one file in
three a pencilled remark drawn from the pregen; the typed sheet leads
with the profession; the group is a tab on the folder's edge; the filter
uses short names; while choosing, the folder frame is hidden, and "Back
to …'s file" returns to the dossier. The dossier itself is unchanged.
Frontend only; shell cache `dg-hub-shell-v228`. **v3.5.1** (2026-10-18, PR #78)
fixes Agent Hub's folder stack splitting in two with + New Recruit open
(see `BUGFIXES.md`); shell cache `dg-hub-shell-v229`. **v3.5.2**
(2026-10-19, PR #79) puts the Friendly dossier, after a pick, in the same
manila folders: "Choose Agent" as the folder behind, the Agent's surname
handwritten on the front folder in the group's ink, a manila body
(shorter folders on a phone, so the rollable sheet still fits the first
screen), and finishes Notes tagging: headings keep their tags, the
Tag button is gone, Quick notes written in the notebook show under
Quick notes at once and are tagged the same way as words on the page
(see `BUGFIXES.md`); shell cache `dg-hub-shell-v231`. **v3.5.3** (2026-10-20, PR #80) stops the
Dice Roller bar being dragged mid-screen on a phone by a scroll that
starts on it (see `BUGFIXES.md`); shell cache `dg-hub-shell-v232`. **v3.6.0** (2026-10-20, PR #81)
is A-Cell's Evidence rework: one item shared with several Cells and
Operations as linked copies, each in its Cell's language (English or
Magyar, with a Translate button through the new `translateEvidence`
Cloud Function), Duplicate, formatting (headings, bold, lists, quotes)
drawn the same for Agents, a body box that grows with the text, and
Edit opening where the card is; shell cache `dg-hub-shell-v233`.
Needs `firebase deploy --only functions` once for Translate. **v3.6.1** (2026-10-21, PR #82) keeps a
numbered step's own number in Evidence text ("2." stayed "1." after a
paragraph; see `BUGFIXES.md`); shell cache `dg-hub-shell-v234`. **v3.7.0** (2026-10-21, PR #82) adds a
Gallery to Evidence: a List | Gallery switch in A-Cell, on Agent Hub,
in the notebook's Evidences (and Split) and in Notes, showing a
pinboard of taped polaroids, and Evidence tags: the Handler's labels
(A-Cell) and each Agent's own private tags, with a Tags filter. **v3.8.0** (2026-10-21, PR #82) adds player tours of the
new features (`assets/tour.js`); shell cache `dg-hub-shell-v237`. **v3.8.1** (2026-10-21, PR #83) makes the
tours work in the Hub shell (`hub.html`), where they did nothing, and
points the Sanity tour's Adaptation post-it at the boxes, with clearer
wording on two steps, and the page tours close the notebook before they
start (see `BUGFIXES.md`); shell cache `dg-hub-shell-v241`. **v3.8.2** (2026-10-24, PR #84) corrects the Taking a photo tour's text (the photo is made from a generated image prompt, not by the Handler); shell cache `dg-hub-shell-v242`. **v3.9.0** (2026-10-24, PR #84) rebuilds the Field ID Fabricator as a forger's terminal with three protocols (mirror the cover employer's credential, spoof a local office on the Handler's evidence-pack stock, fabricate an entity with a drawn logo), a private wallet per Agent flipped ‹ › in the notebook, print in place (the old print tab had no way back), the Employer drop-down, and A-Cell's ID Creator filing NPC IDs as Evidence; new `wallets/` Firestore rule and `id-templates/` Storage rule (deploy both); shell cache `dg-hub-shell-v243`. **v3.9.1** (2026-10-24, PR #85) fixes Print to wallet on the live site (Firestore refused the Fabricator frame's arrays; see `BUGFIXES.md`); shell cache `dg-hub-shell-v244`. **v3.9.2** (2026-10-25, PR #86) makes the notebook follow the Agent opened on Agent Hub, and drop one no longer on the device (see `BUGFIXES.md`); shell cache `dg-hub-shell-v245`. **v3.9.3** (2026-10-25, PR #87) adds a free field next to the preset ranks and titles in the Fabricator's office and entity steps, and makes A-Cell's ID Creator take typed titles too; shell cache `dg-hub-shell-v246`. **v3.9.4** (2026-10-25, PR #87) adds agency ID cards for NASA, NSA, the Coast Guard (under Transportation in the 1990s), DHS (from 2003) and IRS Criminal Investigation, with their seals, to the Employer drop-down and the Fabricator, and makes both agency lists grouped and searchable; shell cache `dg-hub-shell-v247`. **v3.9.5** (2026-10-25, PR #87) adds the intelligence batch: CIA, DIA, NGA (NIMA on the 1990s and 2000s cards), NRO and the Office of Naval Intelligence, with their seals; shell cache `dg-hub-shell-v248`. **v3.9.6** (2026-10-25, PR #87) adds batch 3: FEMA (independent in the 1990s, under DHS after), the National Counterterrorism Center and NNSA (from the 2000s), DARPA and the National Park Service; wordmark logos (NNSA, DARPA) get a wider slot than round seals; shell cache `dg-hub-shell-v249`. **v3.9.7** (2026-10-25, PR #87) repairs two logos from cleaner pieces: the NRO seal gets its globe back and NNSA its second N; shell cache `dg-hub-shell-v250`. **v3.9.8** (2026-10-25, PR #87) adds the Department of Justice card (title Assistant U.S. Attorney; its line-art seal sits on a white disc), with DOJ components such as the FBI and DOJ OIG keeping their own; shell cache `dg-hub-shell-v251`. **v3.9.9** (2026-10-25, PR #87) replaces nine logos with full-size ones: M-EPIC (had none), the Shelby County Sheriff's star (had the Marshals seal), Postal Inspection (had a generic star), ICE and NCIS (were unreadable wordmarks; ICE now shows its DHS seal, NCIS its full logo in a wide slot), ATF, FinCEN, DEA and DOJ OIG; black line-art seals sit on a white disc; shell cache `dg-hub-shell-v252`. **v3.9.10** (2026-10-25, PR #87) replaces the last low-resolution logos (FBI, U.S. Marshals, Secret Service, NYPD) and gives FEMA its full seal; line art whose white parts are transparent gets a white fill inside its own outline, so stars and shields keep their shape on dark headers; shell cache `dg-hub-shell-v253`. **v3.9.11** (2026-10-25, PR #87) completes batch 4: ODNI (from the 2000s; NCTC employers still find NCTC), CDC, NIH (wide slot) and the State Department (code `DOS`, so "State Police" or "State of …" don't match it); shell cache `dg-hub-shell-v254`. **v3.10.0** (2026-10-25, PR #88) adds six kinds to Fabricate an entity — university / college, library / archive, city / town hall, county government, law office, counseling / social work — each with its own drawn insignia (mortarboard, open book, domed hall, clock-tower courthouse, scales, heart), job titles, taglines and invented names, and an e-mail on the domain it would use (`.edu`, `.gov`, `.org`); in the notebook's Fabricator and A-Cell's ID Creator alike; shell cache `dg-hub-shell-v255`. **v3.10.1** (2026-10-25, PR #89) shows profession · employer · Cover under the Agent's name on the Agent File, on Agent Hub and in Field Notes; an Agent whose sheet has neither takes them from the brief; shell cache `dg-hub-shell-v256`. **v3.10.2** (2026-10-25, PR #90): Edit mode's Personal data starts Profession and Employer from what the line under the name shows (the brief's, when the sheet has none), and Save files them on the sheet; shell cache `dg-hub-shell-v257`. **v3.10.3** (2026-10-25, PR #90) adds the military, a new Military group shown after Intelligence: the U.S. Army, Navy, Air Force, Marine Corps and Air Force OSI (matched before the Air Force; no bare "USA" match); shell cache `dg-hub-shell-v258`. **v3.10.4** (2026-10-25, PR #91) shows profession · employer under the name in Agent Hub's folder header too (the paper reports them through a new `onIdentity` callback, so the header follows an Edit-mode save), and Mental Disorder stamps are placed by their tilted outline so none touches a button (see `BUGFIXES.md`); shell cache `dg-hub-shell-v259`. **v3.11.0** (2026-10-27, PR #92) adds A-Cell's **Desk** (`assets/acell-desk.js`, `.css`): the tabs as panels side by side — a session note docked beside Play and Music (the Session layout), Prep (Evidence | Cells), panels moved by their grip, resized by dividers, ⤢ to fill, ✕ to take off, + Add panel, named layouts kept on the device; stacked with tabs on a phone. The real tab panels move onto the Desk (not copies); a tab that's on it says so. Session Notes gain a ▦ Desk button and a docked viewer; the tabs' first-open loads now hang off a `dg-acell-tab` event; shell cache `dg-hub-shell-v260`. **v3.11.1** (2026-10-27, PR #93; tag not made yet): on the Desk, the Session notes list's own language buttons open the page docked (they still went full-screen; see `BUGFIXES.md`), and on a phone the whole Dice Roller bar opens it, taller and clear of the screen's bottom edge (only its tiny arrow did), A-Cell's Music scrubber follows the broadcast when the preview can't play (a phone), the Creatures & Voices stingers are heard and screams no longer stop early (a stinger leaving the channel no longer cuts it on players' devices, only the Handler's Stop does, via `stinger_stops`; a fresh fire plays from its start instead of being skipped ahead by the Handler's clock; three files were mastered quiet), and the Desk rearranges on a phone (drag by the title bar or a tab, a drop swaps the two); a triggered disorder takes hold with projection as the way to repress it (the post-it offered a free SAN roll, from a line on the Rules page that contradicted its own Projection row); distinguishing features the old sheet mis-seeded (the lowest descriptor for every stat, e.g. Bedridden for CON 11) show the one that fits the score; shell cache `dg-hub-shell-v267`. **v3.13.0** (2026-10-30, PR #94; tag not made yet; it also carries the v3.12.0 work, never released on its own) rebuilds A-Cell around sessions: Session prep (Players, Notes, Evidence, Music panels), the Play desk on a grid you arrange, Debrief, and a session's notes for Play as a list of vault notes, Google Docs (embedded read-only) and uploaded HTML pages; the notes vault with phone sync (`vaultSync`), `[[` suggestions, Undo/Redo and Back/Forward; tapes (`tapes/{id}`: a cassette per operation or Cell with tracks, links, loops and pads); the console (the cue list on its screen, Music / Loops / Effects levels with the new `effects_volume`, On air now) lent as one compact brown player to the Play desk and the phone's Pads, with Play on this device (the Hub's radio, pads fired inside the tap); the Sheet's Table/Cards, Filter, Columns and Select; Cells with up to three channels; and the Field kit phone layout (bars, tabs, the + post-its, the dashboard, Initiative, the notebook). Fixes in `BUGFIXES.md` ("A-Cell on a phone, tapes and the player"), among them CSS served `no-cache` and the service worker filling its cache past the HTTP cache. Deploy: Firestore rules (sessions, tapes, vault, vault_meta), Cloud Functions (`vaultSync`), and the Storage CORS config by hand (`storage.cors.json`, now with the Firebase Hosting origins); `backend/Code.gs` unchanged; shell cache `dg-hub-shell-v293`. **v3.14.0** (2026-10-31, PR #95; tag not made yet): note editing has Evidence's formatting bar (plus a checklist and `[[ ]]`), Tab / Shift+Tab indent, Enter carries a list on; numbered lists count in notes and Evidence ("1. 1. 1." reads 1, 2, 3; blank lines and text between steps carry on); the phone keeps its keyboard while a note is written (the save redrew the text box); Waiting on you skips dead Agents and its rows can be dismissed; the Evidence Only for picker inked (see `BUGFIXES.md`, "Notes, the phone keyboard and numbered lists"). Hosting only; shell cache `dg-hub-shell-v297`. **v3.15.0** (2026-11-03, PR #96; tag not made yet), from fixes and wishes during a live session: the Play desk's Initiative is the phone's post-its in place of the dossier folders and the DEX row; the phone's Play tab bar has Evidence where Notes was; a `[[link]]` to a missing note makes it in the operation's folder; Police Siren in a new Street & Sirens group; the Dice Roller hides under a pop-up and its block hugs the roller; the Evidence box readable; the Agent File pop-up's photo small; the notebook scrolls to the end of a long note and an HTML page fills it; each Agent on a device has their own Firebase sign-in for Evidence; opening the current address unregisters the old `/dg-campaign/` service worker (see `BUGFIXES.md`, "Players on an old copy, and the live-session fixes"). Hosting only; `backend/Code.gs` unchanged; shell cache `dg-hub-shell-v308`. **v3.16.0** (2026-11-08, PR #97; tag not made yet): A-Cell writes into the Handler's own vault layout (Cell › operation Index › phases; `SN-` session notes, NPCs in the phase, the operation's properties and a type tag on every note it makes; the Index lists new sessions; a new operation gets its folder and Index in the Cell's); operations on the Cells tab (Rename, Delete, + Operation, Folder…; the vault folder shown, followed when moved in Obsidian, a same-named one used instead of a duplicate); player files are the Handler's own Agent notes, linked once (Players tab, the phone's Agent screen) with A-Cell's copy merged in; Vault activity; the phone sync saves notes as .md (its write list now has `name` and `folder`; the Shortcut's step 7 changed), follows a reorganised vault and never recreates a folder gone from the phone; quick notes typed on the desk survive a redraw; an older session or tape copy no longer overwrites a fresh save; Make NPC keeps a note's properties (see `BUGFIXES.md`, "The vault layout, the phone sync and player files"). Deploy: Cloud Functions (`vaultSync`), done during the work; no rules change; `backend/Code.gs` unchanged; shell cache `dg-hub-shell-v318`. **v3.17.0** (2026-11-08, PR #98; tag not made yet): the Play desk's notebook moves between vault notes (a `[[link]]` opens there and Play stays; Back / Forward, the trail, Back to the session note; a ☰ Notes menu with the session's notes, the operation's folder and the notes visited) and an evidence viewer on the desk (photo with zoom or Open PDF, text, Release / Unrelease, Prev / Next through the box, Edit). Hosting only; shell cache `dg-hub-shell-v319`. **v3.18.0** (2026-11-08, PR #99; tag not made yet): + New phase… in the session form's Phase select (the phase's folder and note, the Index's `phases:`); held vault notes moved into a folder or deleted from the Notes vault settings; the sync lists up to 200 held notes. Deploy: Cloud Functions (`vaultSync`); shell cache `dg-hub-shell-v321`. **v3.19.0** (2026-11-13, PR #100; tag not made yet): the phone sync is incremental (paths and names as lines of text, the text only of notes changed since the `since` the phone keeps), so it no longer times out as an iOS automation; the reply carries a one-line `headline` and a full `report` the Shortcut appends to `DG sync log.txt`; the Notes vault settings list the whole 56-step Shortcut with what each step does; bold in Evidence is real bold everywhere (it inherited a 300 weight); the note editor no longer moves the caret once typing has started (see `BUGFIXES.md`, "Faster phone sync, Evidence bold, the typing test"). Deploy: Cloud Functions (`vaultSync`); `backend/Code.gs` unchanged; shell cache `dg-hub-shell-v324`. **v3.19.1** (2026-11-13, PR #101; tag not made yet): the incremental phone sync made safe and robust while the Handler set it up (see `BUGFIXES.md`, "Setting up the incremental sync on the phone"): changed notes matched to the listed paths in any form iOS writes them, a phone text of "Text" or one sent back different never taken over A-Cell's, no repeat "(A-Cell)" copies, unreadable notes never deleted, same-text runs refused, the report saying why a run changed nothing; the in-app Shortcut steps (an If around `changed`, warnings about typed values and extra filter conditions); `functions/scripts/restore-text-notes.js`. Deploy: Cloud Functions (`vaultSync`), done 2026-11-13; shell cache `dg-hub-shell-v325`. **v3.19.2** (2026-11-17, PR #105; tag not made yet): a tape steps on by the broadcast's clock when A-Cell's preview never plays (issue #103), and a Loop change mid-track reaches the players (issue #104); see `BUGFIXES.md`, "Tapes: no auto-advance, Loop doing nothing". Hosting only; shell cache `dg-hub-shell-v326`. **v3.19.3** (2026-11-17, PR #106; tag not made yet): Play desk layouts (issue #102) -- five presets, the Handler's own saved layouts, Close the gaps and gaps closing by themselves, swap on drop, nearest free place instead of pushing a column down; see `BUGFIXES.md`, "The Play desk grew into a long scroll". Hosting only; shell cache `dg-hub-shell-v327`. **v3.20.0** (2026-11-17, PR #107; tag not made yet): the combat mat (`assets/acell-mat.js`) -- a Play desk object and a Combat layout: dot grid with an editable scale bottom right, marker, shapes, text, built-in SVG tokens, the Agents' photo tokens, a shared ruler, Undo, a background photo set to scale; the Agents' live, read-only Mat tab in the notebook. Also: a player can be added to a Cell on a phone again (a tick list in place of the multi-select whose iPhone picker the panel's redraws closed). Deploy: `firestore:rules` and `storage` (new `mats/`); shell cache `dg-hub-shell-v329`. **v3.20.1** (2026-11-17, PR #108; tag not made yet): the Cell's add list keeps its scroll on a phone (the panel no longer redraws when nothing changed, and keeps the list's scroll and the search's focus when it does); see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v330`. **v3.21.0** (2026-11-17, PR #109; tag not made yet): the combat mat on phones (A-Cell's phone Play gets a Mat tab, Dice under +; phone editor with a tool strip and a tokens sheet; pinch to zoom on both sides; sideways full screen for the Handler and the Agents; a sideways phone stays A-Cell's phone layout); see `BUGFIXES.md`. Also fixes tracks skipping after ~3 s (the tape step trusted another device's clock). Hosting only; shell cache `dg-hub-shell-v332`. **v3.22.0** (2026-11-18, PR #110; tag not made yet): the combat mat's dots Black/White, NPCs from the session's Initiative as tokens (hidden and down follow Initiative), and the Agents dragging their own token in the notebook (`mats/{cell}/moves/{code}`; the Handler's "Agents move their own tokens" switch, on by default); see `BUGFIXES.md`. Deploy: `firestore:rules`; shell cache `dg-hub-shell-v333`. **v3.23.0** (2026-11-18, PR #111; tag not made yet): the combat mat's token library (the Handler's own token art in Storage `tokens/`, listed in `token_library/{id}`, sized in 1.5 m squares from the file name, 45-degree turns, Manage); see `BUGFIXES.md`. Deploy: `firestore:rules` and `storage`; shell cache `dg-hub-shell-v334`. **v3.24.0** (2026-11-18, PR #112; tag not made yet): Appearance and Era photos one drop-down on Agent Hub -- the era as the brief's last question, Submit drafting the prompts and developing both photos on a green Records Division terminal, + Another era and New photos doing the same, a remake tick after an edit; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v335`. **v3.25.0** (2026-11-18, PR #113; tag not made yet): + New Cell… and + New operation… in the New session form (a Cell with no players yet; an operation in it), and a session's evidence suggestions never another operation's; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v337`. **v3.25.1** (2026-11-18, PR #114; tag not made yet): held vault notes have Show and Open; a new note in an operation's folder and a new session note always get their properties; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v338`. **v3.26.0** (2026-11-18, PR #115; tag not made yet): the Appearance brief can start from a reference photo (new `describeReferencePhoto` function; the face, hair and bearing questions fill in, never the clothes, the character sheet's facts kept); the Appearance & photos button fits on a phone; see `BUGFIXES.md`. Deploy: `functions` (from an up-to-date copy, with `npm install` run in `functions/` once); shell cache `dg-hub-shell-v340`. **v3.26.1** (2026-11-18, PR #116; tag not made yet): Start from a photo as one card, plain error messages; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v341`. **v3.26.2** (2026-11-18, PR #117; tag not made yet): the AI functions read the whole reply (a thinking block comes first), explain a declined or cut-off one, and leave room for the thinking; see `BUGFIXES.md`. Deploy: `functions`; no shell change. **v3.27.0** (2026-11-18, PR #118; tag not made yet): KIA as the big stamp across the struck name, on Agent Hub and in the notebook (which didn't strike KIA at all); long Mental Disorder stamps wrap, keep off the tabs and go in a row rather than being dropped; the Face and Outfit Plates as government ID photos (standing, eyes open, no smile, injuries kept; the reference photo for the face only; the prompt writer never narrates a change); one Appearance & photos drop-down in the notebook too; Field ID wallets no longer lose cards (a save merges with the stored wallet); see `BUGFIXES.md`. Deploy: `functions`; shell cache `dg-hub-shell-v345`. **v3.28.0** (2026-11-19, PR #119; tag not made yet): the plate viewer (`assets/dg-plate-viewer.js`): a Face or Outfit Plate opens full size from Agent Hub's Appearance & photos and the notebook's fold, steps through that Agent's plates, downloads as "<Agent> - <Plate> - <era>" (the share sheet on a phone; a new tab when the file can't be read). Hosting only; shell cache `dg-hub-shell-v346`. **v3.29.0** (2026-11-19, PR #120; tag not made yet): the Explore the loss post-it on every SAN loss (SAN −, the SAN loss button), from the Agent's Handbook sidebar of that name in our own words; a long-run line from the second loss in 8 hours; Don't remind me (`dg_explore_loss`) and a Settings switch. Hosting only; shell cache `dg-hub-shell-v347`. **v3.30.0** (2026-12-06, PR #121; tag not made yet): Previous maps on the combat mat -- every map kept on its own as the Handler works (`mats/{cell}/saved/{map_id}`, Handler only), Clear starts a new map, Maps… lists them with a small picture and opens, renames or deletes one; Undo brings back the map before. Deploy: `firestore:rules`; shell cache `dg-hub-shell-v348`. **v3.30.1** (2026-12-06, PR #122; tag not made yet): the phone mat's Tokens sheet moved out of the sideways-scrolling tool strip (pressing Tokens did nothing on an iPhone); see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v349`. **v3.31.0** (2026-12-06, PR #123; tag not made yet): Hand over (`assets/acell-handover.js`, A-Cell only): an Agent to another player from the Sheet, an NPC to a player's new Agent from its sheet in Initiative, a Friendly to a player's new Agent from the Cells tab, each with tick boxes for what goes along; the cover name in Edit → Personal data (saved to `briefs.codename`); the phone's tape editor (`assets/acell-tape-editor.js`); the phone dashboard's In the decks now marks a tape left in from another operation; a tape edited while in the deck updates the deck's cue list (SoundCloud links missing from the player); the classic broadcast desk hidden; evidence suggestions only the session's operation's (finishing v3.25.0); prep's tape rows open the tape instead of playing it; see `BUGFIXES.md`. Deploy: `firestore:rules` (the Handler may delete a handed-over Agent's wallet and Evidence notes); shell cache `dg-hub-shell-v352`. **v3.32.0** (2026-12-06, PR #124; tag not made yet): the mat editor as a floating dock (the Handler's pick, B of five mock-ups): the map edge to edge; name and Maps top left; Shown (a switch) and ⋯ top right, ⋯ holding dots, the Agents' moves, Fit, Clear and the background photo; a dock at the foot with icon tools, Tokens, the pen colour, Undo and Redo; the Tokens panel down the left (a sheet on a phone); the selection's bar floating just above the item. Also: an HTML page uploaded straight from a session's Add a note (phone tab and computer picker), no note checklists on the phone dashboard, the phone Sheet's cards no longer squeezed by Hand over…, the vault list no longer over the phone's Uploaded pages, and [[note#Heading]] / [[note#^block]] / [[#Heading]] links land on that part of the note. Hosting only; shell cache `dg-hub-shell-v355`. **v3.33.0** (2026-12-06, PR #125; tag not made yet; it carries v3.32.1, never released on its own): the mat's Tokens panel simplified from the Handler's mock-up -- the drawn tokens gone (any already on a map still show), the pen's colour and width a pop-up on the dock's pen square, the panel Agents, NPCs, then the Handler's own tokens in groups (chips, + Group, Upload into, a group in Manage; `token_library/{id}.group`), and ◫ on an Agent or NPC giving them one of those tokens as their look on the mat, for the players too (`mats/{cell}.looks`); on a phone the panel's three parts are tabs. Hosting only; shell cache `dg-hub-shell-v357`. **v3.33.1** (2026-12-07, PR #126; tag not made yet): one pen on the mat's dock -- the marker carries the colour and width (a tap when it's on opens them; a dot on it shows the colour) and the separate pen square is gone; + New group… in the group drop-downs (a token's in Manage, Upload into); the Shown switch round like the app's other switches. Hosting only; shell cache `dg-hub-shell-v358`. **v3.34.0** (2026-12-07, PR #127; tag not made yet): the Walnut Terminal look for A-Cell (the Handler's pick from the look lab): on by default, Look in the top bar or the phone's More switches Terminal / Classic / Follow the device (`dg_acell_look`); `assets/acell-terminal.gen.css` (generated by `scripts/gen-terminal-css.py`) and `assets/acell-terminal.css`, `assets/acell-look.js`; props keep their paper. Hosting only; shell cache `dg-hub-shell-v359`. **v3.35.0** (2026-12-07, PR #128; tag not made yet; it carries v3.34.1, never released on its own): v3.34.1, the dark look's leftovers on a phone -- the Agents screen's dossiers dark with readable names, no folder ears, rounded buttons and a visible Released switch on Evidence, a readable ✓ In session; the Hub shell's Dice Roller and radio kept hidden over A-Cell's phone layout (re-hidden on every screen); and every screen audited (55, computer and phone), the colours now made in the page from every style rule including modules' own (`assets/acell-terminal.js`, replacing the generated file), the audit kept as `test_acell_dark_audit`; see `BUGFIXES.md`. Then v3.35.0: A-Cell's colours named (`assets/acell-tokens.css`, the two looks two sets of values for the same names; `assets/acell-terminal.js` removed; `test_acell_colour_tokens` keeps hard-coded colours from creeping back), and the Handler's pick of the new layout, every function kept (`test_acell_function_ledger` walks all 81 on the phone): the computer's five tabs (Session, Agents, Evidence, Library, Cells & ops, parts on a strip under a tab), the phone's Session · Agents · Evidence · Library with More in the bar, one Session screen for the dashboard and the session desk, each Agent's ⋯, New evidence with ID card, Waiting on you gone. Hosting only; shell cache `dg-hub-shell-v361`. **v3.35.1** (2026-12-07, PR #129; tag not made yet): YouTube and SoundCloud silent on the Handler's phone with A-Cell's speaker on -- A-Cell hid the Hub's radio with display:none, which stops embedded players (now visibility); and a YouTube/SoundCloud track an iPhone won't start shows the radio, its player open, for a tap (`html.dg-radio-needs-tap`); see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v362`. **v3.36.0** (2026-12-07, PR #130; tag not made yet): the murder board (the Handler's mock-up) -- Evidence → Board in the notebook and in A-Cell: one corkboard per Cell and operation, released evidence as photos, red threads, notes as shared post-its or private pins, a player changing only their own, the Handler everything (private notes shown, cards hidden, the board locked, evidence released from the tray), live. `assets/evidence-board.js`, `assets/acell-board.js`; Firestore `boards/{cellId}/ops/{opKey}` with cards, threads and notes as their own docs. **Firestore rules changed: deploy them too** (`firebase deploy --only firestore:rules`), or the players get permission errors; checked on the emulator by `test/rules/run.sh`. Shell cache `dg-hub-shell-v363`. **v3.38.2** (2026-12-09, tag not made yet): the Weather sounds (Thunder, Heavy Rain, Winter Wind) are loops now, not effects (the Handler); their files move to `assets/ambient/` and the Weather group goes: 8 loops, 35 effects in 7 groups. A tape that had one as a pad no longer plays it there. Hosting only; shell cache `dg-hub-shell-v376`. **v3.39.0** (2026-12-09, PR #140, tag not made yet): Prep → Library gets a third part, **Mats** (computer and phone): any Cell's combat mat, prepared before the session with the same editor as Play, a Cell and an operation to work in, and the mat set hidden from the Agents when it opens there. Maps are filed under an operation (`op_id` on `mats/{cellId}` and its kept copies in `saved/`); Maps… lists one operation's maps (the one on the mat, else the session's), all of them, or the unfiled, with + New map and File under -- a split party's maps sit together and Open swaps between them. No rules change; hosting only; shell cache `dg-hub-shell-v377`. **v3.40.0** (2026-12-09, tag not made yet): **3D dice** in the Dice Roller's tray (`assets/dice3d.js`, three.js r160 vendored in `assets/vendor/three/`, MIT): real d4, d6 (numbers, not pips), d8, d10 (a tens and a units die for d%), d12 and d20 that tumble and land on the value the roller already chose, in two looks, Glass (green glass, glowing numbers, a dark mat) and Ivory (aged bone, engraved inked numbers, stitched leather), lit like a desk lamp. Chosen in the notebook's Settings → Dice (Glass / Ivory / Flat). Loaded only when the tray first shows; flat dice whenever 3D can't run (no WebGL, reduced motion, Flat, a die with no 3D shape such as a d3, more than 10 dice). Results, history and Live Rolls unchanged. `sw.js` gets `LAZY_FILES` (cached on first fetch, not on install; the cache-bump check reads it too); `dice-roller.js?v=12`. Hosting only; shell cache `dg-hub-shell-v378`. **v3.40.1** (2026-12-09, tag not made yet): the 3D dice are thrown for real -- cannon-es 0.20.0 physics (vendored, minified, MIT, `assets/vendor/cannon/`): thrown in from one side, they bounce off the tray's walls and each other, roll and settle; the throw is simulated first (60 steps a second until all sleep), then each die's numbering is turned by one of its own symmetries so the chosen value is on the face that landed up -- nothing jumps, nothing changes what was rolled. A throw that leaves a die leaning on another is thrown again, unseen. Shell cache `dg-hub-shell-v379`. **v3.41.0** (2026-12-09, tag not made yet): the **result in the middle of the tray** -- once the 3D dice settle they slide apart (`clearMiddle()`), the rolled numbers light up (`highlight()`: amber on ivory, bright green on black glass, a small light over each), and the result shows large in the cleared middle: the number, what it was (the skill and "23 ≤ 55", or the dice added up, "4 + 2 + 3"), and the tier on a d% against a target; gone at the next roll. An **Ivory / Black toggle** on the tray's rim (the Settings choice is now Black glass / Ivory / Flat); the throws keep clear of it. Also fixes a page's first roll showing the flat dice (the 3D dice weren't loaded yet; a roll now waits for them, up to 4 s, see `BUGFIXES.md`). Shell cache `dg-hub-shell-v382`. **v3.38.1** (2026-12-09, PR #138, tag not made yet): the Handler's sound pack -- 24 sounds levelled to about -16 LUFS (true peak -1.5), 192 kbps stereo. Seven loops (Dark Suspense, Horror Piano, Sinister Throat Chant, Winter Wind, Blazing Fire, Crying Baby, Civil Defense Siren) and 17 effects: Explosion; Woman Crying, Gibbon Calling, Dolphin Clicks, Cat Meow, Dog Barking; a Gunfire & Violence group (pistol, shotgun, shotgun racked, automatic fire, body torn apart, chains dragging); a Rites & Chants group (two witch incantations, Azathoth Calling, Kargyraa throat singing, tribal ritual speech). One duplicate of the existing Police Siren skipped. `test_stinger_files_exist` checks the loops too. On the Library's shelf each group has its own colour and the effects stand under their group's name (they were one run of cartridges in colours picked by a hash). Then sorted by the Handler (in a sorting page made for it): 13 sounds removed (two manic laughs, two impacts, the bells, the hell drum loops, the weird choir, a cat whimper, a child laugh, an evil baby sound, a witch incantation), nine loops made effects (their files moved to `assets/stingers/`), many renamed, and the effects in eight groups with the Handler's colours: Weather, Bells & Textures, Entities, Gunfire & Violence, Rites & Chants, Street & Sirens, Animals, Human Sounds; five loops left. A tape whose pads or loops named a removed or moved sound no longer plays it. A group colour gets white or dark lettering on its cartridges, whichever has more contrast. A renamed sound keeps its old name as an alias (`aka`), so a ⚡ cue written in the notes with the old name still fires it. Also removes five test screenshots committed by mistake in PR #137. Hosting only; shell cache `dg-hub-shell-v375`. **v3.38.0** (2026-12-09, PR #137: the Play desk's evidence box (the Handler's mock-up) gets two tabs -- This session (each item released or taken back at a tap, ✕ off the session, + New evidence filed to the session's Cell and operation and put in the session) and All evidence (the Prep tab's evidence locker itself, lent to the box like the Music tab's player: add, edit, release, share, delete, add to session, the filters; given back in Prep). A-Cell's evidence filters gain a Label picker (the evidence's labels, with counts; works with the other filters). Fix: the Dice Roller's block and the roller differed in size (in Arrange its title bar pushed the roller past the block; rows round up): the block hugs the roller in Arrange too and the roller's frame fills the block; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v373`. **v3.37.3** (2026-12-09, PR #136: on the Play desk the notebook's and the combat mat's rows are capped to the window, not only the notebook's frame, so the Effect pads (or anything) can sit right under the notebook on an iPad (they used to swap with it), and the mat's drawing tools stay on screen. Finishes v3.37.1's iPad fix; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v372`. **v3.37.2** (2026-12-09, PR #135: one colour palette, part 3 of 3. The players' notebook (`field-notes.css`), the Notes page (`notes/`) and the New Recruit wizard (`recruit-wizard.css`, missed in part 2) use the guide's names: the notebook's own `--fn-*` colours and the wizard's own copy are gone. The notebook is a Classic island in `design/tokens.json`, so it keeps the guide's values on pages that set their own older ink (Requisition, Rules Reference), and it loads `dg-tokens.css` itself where a page doesn't. Two pager colours joined the guide (`pager-edge`, `pager-text`). The old-name aliases (`--paper`, `--red`, `--green`) are retired: nothing on a guide page reads them. Quiet text in the notebook and the wizard is the readable #6d5f44 too. Hosting only; shell cache `dg-hub-shell-v371`. **v3.37.1** (2026-12-08, PR #133, tag not made yet): one colour palette, part 2 of 3. Agent Hub, Clearance (`index.html`), the Hub shell and Friendly use the guide's names: the old `--paper`/`--red`/`--green`/`--term-green` are gone from them, the Agent File (`agent-file.css`) no longer keeps its own copy of the palette, so its quiet text is the readable #6d5f44 too, and hard-coded colours equal to a guide colour became its name (text, ground or edge by property). What's left are props and local looks. `test_player_colour_tokens` guards it. No visible change beyond the Agent File's quiet text. Also fixes a long note in Play's notebook that couldn't be scrolled to its end on an iPad (the block was taller than the window; finishes the 2026-11-02 fix; see `BUGFIXES.md`). The murder board's card pop-up opens the evidence itself (the notebook's back button returns to the board, not the gallery; A-Cell opens its evidence viewer instead of the Evidence tab's list) and has Open image (the photo full-screen with zoom); and a player's arrangement of the board saves (it was refused, permission-denied, when Agent Hub had signed the page in as another Agent on the roster). New: evidence from another operation can be pinned up on a board ("+ From another operation"; pinning shares it with the Cell, as a copy on the card the rules check). **Firestore rules changed: deploy them too** (`--only hosting,firestore:rules`); checked by `test/rules/run.sh` (39 checks). Shell cache `dg-hub-shell-v370`. **v3.37.0** (2026-12-08, PR #132): one colour palette, part 1 of 3. The colour guide ("Delta Green Hub" design guide) is exported to `design/tokens.json`; `scripts/gen-tokens.py` writes `assets/dg-tokens.css` from it (Classic on `:root`, Walnut Terminal on `body.ac-term`, and Classic islands: the Agent File window and post-its). Every page that loads the folder theme loads it. A-Cell's five name sets for the same colours (`--c-*`, `--ac-*`, `--acm-*`, `--t-*`, and the folder's `--paper`/`--red`/`--green`) are now the guide's names; `assets/acell-tokens.css` is gone. Values settle on the guide's: A-Cell Classic's ink a shade darker, and quiet text (`--ink-3`) raised to #6d5f44 on every page for readability (5.4:1 on paper, was 3.6:1), hint text too; see `BUGFIXES.md`. Agent Hub, Clearance, the Hub shell and Friendly follow in part 2, the notebook in part 3. Hosting only; shell cache `dg-hub-shell-v365`. **v3.36.1** (2026-12-08, PR #131): A-Cell's Agent File window (As the player sees it, Edit sheet) was dark on dark in Walnut Terminal -- it's the player's paper in either look now (the named colours take their Classic values inside it); finishes v3.35.0; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v364`. v3.32.1: the combat mat in a session saved without a Cell uses its operation's (it failed with "doc() cannot be called with an empty path"), or says to choose one; a new session with an operation takes its Cell; the mat's text boxes are 16px on touch screens (iPhone Safari zoomed into them and stayed zoomed); see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v356`. **v3.1.0** **v3.41.1** (2026-12-10): the Dice Roller is set in the notebook's typewriter type -- Courier Prime for its text, Special Elite for the result in the tray, the verdict, the die buttons, the toggle and ROLL -- instead of the device's system mono (JetBrains Mono was asked for but never loaded). Shell cache `dg-hub-shell-v383`. **v3.42.0** (2026-12-10): **hold an effect pad to loop it** -- on the phone's Pads, the Play desk's Effect pads and the Music tab's tape pads, a tap fires once as before; held, a gold ring fills round the pad and, let go, the effect goes on air looping for everyone (the stinger written with `loop: true`, as On air's Loop does), the pad lit with a loop badge until a tap on it stops it. Shell cache `dg-hub-shell-v385`.
(2026-10-10) is PR #72, v2 milestone M3: the Agent File's paper wears as
SAN falls. Stains, a fold, a coffee ring, blood and, from SAN 9, a torn
edge are drawn over the whole page on Agent Hub and in the notebook
(`assets/agent-wear.css`, generated by `scripts/agent-wear/build.py`),
kept light enough to play from even when INSANE. The INSANE stamp sits
on the photo and name, and there is a rubber stamp per Mental Disorder on
the header. The notebook's Settings switch it off per device. Frontend
only, with no backend or Functions change; the shell cache is
`dg-hub-shell-v215`. **v3.0.1**
(2026-10-10) moves Cloud Functions from Node.js 20 to 22
(`functions/package.json` `engines.node`): Google retires Node 20 for
Cloud Functions on 2026-10-30, after which a Node 20 codebase can no
longer be deployed. No code change; it needs `firebase deploy --only
functions` once. The tags v2.2.0–v2.9.0 and v3.0.0 now exist, with
releases (2026-10-10). **v3.0.0**
(2026-10-10) is PR #70, the major bump the v2 plan reserved for retiring
the old character sheet (milestone M2): Agent Hub's **+ New Recruit** is
a twelve-step creation wizard (statistics to the Contract, The Complex's
professions and agency postings, Damaged Veteran, the Bond generator
with an AI description, the profession's kit, Profiling with the play
era) and one drop zone for every import format; Recruit, Friendly's
Make this my Agent and Notes' links open it or the Agent File; the
notebook's Settings export a DD Form 315 and keep the old sheet behind
Open ↗. Also a Cell member as a Bond, Breaking Point crossing off a
Motivation, the Mission & Standing Orders on save, and the play-test
fixes (the age in the Plates' prompts, the terminal on a phone).
Backend: `firebase deploy --only functions` (new
`generateBondDescription`, the prompts' age); no Apps Script change.
Shell cache `dg-hub-shell-v209`. Merge commit `c9a2702`. **v2.9.0**
(2026-10-09) is PR #69: Field Notes' Split mode (desktop) -- the Agent
File on the left page, the brown tabs' pages (Notes as the whole Notes
page, Evidences, Rules, Settings) on the right, remembered per device --
and a fix: one failed read of an Agent's brief left Appearance on "Could
not load" and Era photos on "Finish the brief" until a reload (reported
on an iPhone); it now falls back to a listener, retries and offers Try
again. Frontend only. Shell cache `dg-hub-shell-v203`. No tag yet.
**v2.8.0**
(2026-10-09) is PR #68: the Agent File in five numbered parts
(Statistics, Skills with Find a skill, Psyche, Combat & gear, Record)
with jump buttons; three looks for their headings (Typed form, Folder
tabs, Rubber stamps), picked per device in the notebook's Settings;
Appearance (now with the physical description), Era photos and Cell as
drop-downs beside the photo -- in a row beside the name on a desktop,
under the photo on a phone, and as folds in the notebook, where Era
photos is new. Play-tested on the preview channel before the merge.
Frontend only: no rules, functions or Code.gs change. Shell cache
`dg-hub-shell-v200`. No tag yet: make it from the release page as for
v2.1.0 below. **v2.7.0**
(2026-10-09) is PR #67, v2 milestone M1: the Agent File paper becomes
the character sheet players play from (notebook and Agent Hub alike):
framed HP/WP/SAN/BP with − / +, Roll SAN, SAN loss as the Handler
announces it with full-page post-its (disorder on 2+, temporary insanity
at 5+, Breaking Point, adaptation), failed rolls marking skills for
Roll improvements, Bonds/Motivations/Disorders/incidents/weapons/gear/
wounds added in play, the Cell as DEX initiative, and Edit mode whose
Save asks for a short Oath (Y files, N keeps editing). Agent Hub loses
Play and the duplicate vitals; Appearance drops down from under the
photo; the Rules page opens with The Mission & Standing Orders, and its
Helplessness adaptation now costs POW as in the book. New
`assets/agent-rules.js`, `agent-live.js`, `agent-paper.js`/`.css`. It
was play-tested on a Firebase Hosting preview channel against live data
before the merge (the first time a release went through one). Frontend
only: no Firestore rules, functions or Code.gs change; the old sheet
still works beside it and retires in v3.0.0 (M2). Shell cache
`dg-hub-shell-v195`. **v2.6.0** (2026-10-08) is PR #66: Roll SAN and
Cell member cards (photo, cover, HP/WP/SAN/BP) on the Agent File;
Evidence attachments open full-screen with their own zoom, and PDFs as
links Safari opens (`assets/evidence-viewer.js`); Mental Disorders as
their own list picked from the rules (`assets/disorders.js`), apart
from Motivations. Frontend only; shell cache `dg-hub-shell-v193`.
Neither tag exists yet: make both from the release page as for v2.1.0
below (v2.6.0 on merge commit `8e07176`). **v2.5.0**
(2026-10-08) is PR #65: the Handler's Live Rolls get a filter (one
Handler's Cells, or one Cell; remembered per device), and the Handler's
all-Cells feed now exists on A-Cell alone -- a tab logged into A-Cell
used to turn every player page's Dice Roller into the Handler's, so
players saw other Cells' rolls in their Field Notes. Frontend only
(`assets/dice-roller.js`); no rules, Code.gs or functions change. Shell
cache `dg-hub-shell-v191`. **v2.4.1**
(2026-10-07) is PR #64: six new soundboard stingers in a Creatures &
Voices group (cat and dog whimpers, two child laughs, whispers in the
dark; Ogg converted to MP3 for iOS), and `test_stinger_files_exist`.
No backend change; shell cache `dg-hub-shell-v189`. Its first CI run
hung in "Install Playwright's Chromium" (runner setup, before any test)
and was cancelled; a fresh run passed. **v2.4.0** (2026-10-06) is PR #63: Session Notes takes an uploaded `.html` page per
language and opens it inside A-Cell (sealed frame), with the page's
ticks and notes saved to Firestore so they follow the Handler between
devices. Backend: `firestore.rules` changed (`session_notes/{document=**}`,
needs a rules deploy); Code.gs and functions unchanged. Shell cache
`dg-hub-shell-v188`. **v2.3.0** (2026-10-06) is PR #62:
- A-Cell's Session Notes tab (the Handler's links to each scenario's
  prep pages, Hungarian and/or English, in Firestore `session_notes/`,
  Handler-only);
- Outfit Plates generated as full-body frames (9:16, reference image
  labelled "face only") instead of headshots.
Backend: Code.gs unchanged; `generatePlateImage` and `firestore.rules`
(the `session_notes` rule) were deployed by hand before the merge.
Shell cache `dg-hub-shell-v187`. Tag it from the release page like the
others. **v2.2.0** (2026-10-06, earlier the same day) is PR #61:
- Table Radio on iPhone/iPad: after the first tap on the page, new
  songs and sound effects start by themselves and the volume slider
  works (unlocked `<audio>` elements, taps heard inside the Hub shell's
  frame);
- `+ Add Bond` in Edit mode, Live Play and on the Agent File;
- a second Agent with a name the player already has asks to update the
  existing one;
- A-Cell: Evidence restricted by Agent name, the Sheet tab's Agent
  Code/Created/Last Updated columns (HP/SAN out), KIA Agents left out of
  initiative (there and in Live Play);
- the AI Cloud Functions report errors instead of "internal".
Backend: Code.gs unchanged (v97); `functions/index.js` changed and was
deployed by hand from the branch before the merge, plus a one-time IAM
grant for the functions' service account (`roles/datastore.user`,
`roles/storage.objectAdmin`; see FEATURES.md §12). Shell cache
`dg-hub-shell-v185`. Tagged the same way as v2.1.0, below. **v2.1.0**
(2026-10-02) is PRs #56–#58: the Field Notes notebook on every player
page, each Agent's whole file on one Agent Hub tab (the three-tab Agent
Portal retired), the Appearance and Incursion wizard steps, the
clearance briefing, Cell lists by name with KIA marked, Split View
retired; plus #56 (the main photo follows the Active Era everywhere) and
#57 (a CI test fix). No backend change (Code.gs still v97); the AI Cloud
Functions (`generatePrompt`, `generatePlateImage`, `dailyBackup`) were
deployed by hand on 2026-10-01, having been missed at the Sheet
retirement. Its tag is made from GitHub's release page (Releases →
Draft a new release → new tag `v2.1.0` on `main`), since a Claude
session can push only its own branch, not tags: that makes it a
lightweight tag, with the notes on the Release rather than in the tag. v1.4.0 (2026-09-29) was PRs #41–#50:
the **Friendly** clearance (one-shot players, all 62 Agent Dossiers,
`scripts/pregens/`), the Table Radio main-track volume on iOS (#39,
live once the bucket CORS config in `storage.cors.json` is applied),
the Live Play Cell initiative row, the new-player journey fixes (notes
never saving, Profiling edits wiping the Agent File, roll history in
the Hub, wizard on phones, Cover Identity on a new device, Issue #10),
the Handler session eviction fix, and backend v95/v96 (Operations
Firestore dual-write; partial brief updates). The manual test sheet for
this release lists every check by PR. v1.3.0 (2026-09-18) caught up
the Live Rolls fix, the Firestore migrations of the Track Library,
Play and Cells tabs, the DEX Initiative Tracker, and the first iOS
volume investigation. As always, check `git tag --sort=-v:refname`
for the actual latest before assuming this paragraph is current. Also keeps the effect pads round in the Walnut look.

### When to cut a tag

Tag `main` right after (not before) a push to it — that's already the
point in this repo's existing "cutover" workflow where a change is
confirmed working and promoted from `firebase-migration`/a session
branch onto the live branch. Concretely:

```bash
git checkout main && git pull --ff-only origin main
git tag -a vX.Y.Z -m "$(cat <<'EOF'
One-line summary of what shipped.

Backend: vNN (redeployed: yes/no)
Shell cache: dg-hub-shell-vNN
EOF
)"
git push origin vX.Y.Z
```

The tag message's "Backend redeployed: yes/no" line matters — a git tag
only proves what code *would* be live if the backend had been
redeployed to match. If a `backend/Code.gs` change hasn't been
paste-and-deployed into Apps Script yet (see `CLAUDE.md`), say so in
the tag message, so a future rollback doesn't assume the backend and
the tag agree when they don't.

## 3. CI (`.github/workflows/ci.yml`)

Runs on every push to `main` and `firebase-migration` only, or by hand
(`workflow_dispatch`, on any branch) — not on `claude/new-session-*` or
other short-lived branches, and not on pull requests, so a PR's own
checks show nothing: its work is validated by the session's local run
of the suite, then by CI once it is merged into `main`. That gap is how
#55 merged with a test that then failed on `main` (a hover-colour race,
fixed in #57). To check a branch before merging, start the workflow by
hand on it (a manual run has no previous push to compare, so job 1
checks the branch against its merge-base with `main`). Two jobs:

1. **Shell-cache discipline** (`scripts/check-shell-cache-bump.js`) —
   hard-fails the push if any `SHELL_FILES`-listed file changed without
   `sw.js`'s `CACHE_NAME` also changing in the same push. This is the
   exact bug class `sw.js`'s own header comment documents already
   happening for real (the Aug 27 `stats/dice-roller.js` move breaking
   every install for over a week) — now enforced instead of only
   remembered.
2. **QA harness** (`test/run_tests.py`) — the existing Playwright suite
   (130 test functions, 1,000+ individual checks as of this writing), run
   headless against a local static server. Fails the push on any
   non-zero exit.

**Deliberately not checked:** whether `backend/Code.gs`'s own version
comment was bumped, and whether Apps Script was actually redeployed.
Both are judgment calls (not every `Code.gs` diff deserves a version
bump; redeploy is an out-of-band manual step CI has no way to observe)
that would produce false-positive noise if auto-enforced. They stay a
human/session discipline (§1 of `CLAUDE.md`), not a CI gate.

**No branch protection is configured to block on this** (yet). Work
reached `main` by direct push until v2.0.0; since #55 it lands through
PRs, but CI still only runs after the merge, so it reports and doesn't
gate. Gating would need a `pull_request` trigger in `ci.yml` plus a
required status check on `main`.

## 4. Rollback plan

This app now has **three independently-deployed surfaces that roll
back differently** — the frontend (static site), the Apps Script
backend, and Firebase/Firestore (rules, indexes, Storage rules, Cloud
Functions). Rolling back one does *not* roll back the others. Mixing
this up is the single most likely way a rollback attempt makes things
worse instead of better.

### 4a. Frontend (the static site GitHub Pages serves from `main`)

Pages serves directly from `main`'s root with no build step, so
"rollback" is just git:

1. Find the last good tag (`git tag -l` or check `git log --oneline` on
   `main` for the last commit before the regression).
2. Prefer `git revert` of the specific bad commit(s) over resetting
   `main` backward — keeps history linear-forward and doesn't require a
   force-push (this repo's own git-safety rules already avoid
   `reset --hard`/force-push except by explicit request).
3. If the regression spans many commits and a revert would conflict
   badly, checking out the old tag's tree and committing it forward is
   the fallback: `git checkout vX.Y.Z -- . && git commit -m "Roll back to vX.Y.Z"`.
   Still a forward commit, not a rewrite of history.
4. Push to `main`. Pages redeploys automatically within about a minute
   — no separate deploy step exists to trigger.

**Critical: bump `CACHE_NAME` forward, never backward, even when
rolling back.** If the rollback restores older file contents, it still
needs a *new*, higher `CACHE_NAME` value than whatever was live right
before the rollback — reusing an old value risks a returning visitor's
service worker treating it as "already cached, nothing to do" and
serving whatever it happened to have from before, which may not even be
the version the rollback intended. The rule is about the *value going
forward*, not about matching what a given commit "originally" had.

### 4b. Backend (Google Apps Script + Sheets)

`backend/Code.gs` in this repo is a **mirror only** — git has never
been the deploy path for it, so a frontend-style git revert changes
nothing live. Two ways to actually roll back the backend, in order of
preference:

1. **Apps Script's own deployment history (fastest, preferred).** Every
   "New Version" created via Deploy → Manage Deployments is kept,
   immutable, and re-selectable — it's already a version history that
   predates and doesn't depend on this file. To roll back: Apps Script
   editor → Deploy → Manage Deployments → Edit the active (Head)
   deployment → pick an earlier Version number from the dropdown →
   Deploy. This reverts the live backend in under a minute, with no
   copy-pasting, and works even if the git tag/commit that matches that
   version has been lost track of.
2. **Re-paste an old git-tagged `Code.gs` (fallback).** Only needed if
   Apps Script's own version history has been pruned past the point you
   need, or Script Properties changed in a way that makes an old
   deployment version incompatible on its own. Check out the target
   tag, copy `backend/Code.gs`'s contents, paste into the Apps Script
   editor, and — per the standing rule in `CLAUDE.md` — create a **new
   deployment version** (saving alone does not redeploy).

Either way, a backend rollback is a manual action a human takes in the
Apps Script editor. Nothing in this repo's CI or git history can do it
automatically, and no amount of `git revert` on `main` touches it.

### 4c. Firebase / Firestore (rules, indexes, Storage rules, Cloud Functions)

`storage.cors.json` is the Storage bucket's CORS config (issue #39); it is
applied once by hand with `gcloud storage buckets update
gs://dg-app-b3447.firebasestorage.app --cors-file=storage.cors.json` and
has nothing to do with `firebase deploy`. Rolling it back is
`gcloud storage buckets update gs://dg-app-b3447.firebasestorage.app --clear-cors`;
the Table Radio widget falls back to plain playback on its own.

`firestore.rules`, `firestore.indexes.json`, and `storage.rules` in
this repo are **mirrors only**, exactly like `backend/Code.gs` — a
`git revert`/`git checkout` on `main` changes nothing live. The actual
deploy is a manual `firebase deploy --only firestore:rules` (or
`storage:rules`, `firestore:indexes`, `functions`) run by hand from a
checkout that has the change. There is currently no equivalent of Apps
Script's "Manage Deployments" version history for this side — Firebase
CLI deploys don't keep a browsable rollback list the way Apps Script
does — so the only rollback path is: check out the last-known-good
commit, then re-run the matching `firebase deploy --only ...` command
from that checkout.

**This is a real, previously-hit failure mode, not a hypothetical**:
the Live Rolls collection-group rule was verified live via a direct
REST call once, then broke later with no corresponding change in this
repo's `firestore.rules` — the leading explanation (see `BUGFIXES.md`)
is a later deploy of a stale rules file for an unrelated fix, pushed
from a checkout that predated this rule, silently reverting it live
with nothing in git to show for it. When a Firestore permission error
doesn't match what `firestore.rules` says in this repo, suspect a
missed or stale deploy before suspecting the rule text itself — and
always `firebase deploy --only firestore:rules` from a fresh, current
checkout, not from whatever local state happens to be lying around.

Cloud Functions (`exchangeAgentToken`, `handlerLogin`) roll back the
same way as rules: no version history to pick from, just redeploy an
older checkout's `functions/` source with `firebase deploy --only
functions`.

### 4d. When the three surfaces disagree

A rolled-back frontend talking to a NOT-rolled-back Apps Script backend
(or vice versa) is the actual dangerous state — e.g. a rolled-back
`a-cell.html` sending an old action shape to a backend that only
understands the new one, or the reverse. The same applies to Firestore
rules: a frontend that now reads/writes a collection directly (see the
Firebase/Firestore migration — Play tab, Cells tab, Track Library,
Notes, Evidence, and more all do this today) rolled back to a version
that still expected an Apps Script round trip for that same data, or a
rules deploy that's out of step with what either code path actually
sends. Before considering a rollback finished, check all three surfaces
are actually at versions meant to talk to each other (the tag message's
"Backend: vNN (redeployed: yes/no)" line from §2 covers Apps Script;
there's no equivalent tracked line for Firestore rules/functions yet,
so that side needs an explicit manual check — diff the live rules
against what the rolled-back frontend commit actually expects).

## 5. Bug tracking: Issues vs. `BUGFIXES.md` vs. `FEATURES.md` §13

Three places used to blur together here. The split, going forward:

- **GitHub Issues** (`https://github.com/turulsen/dg/issues`) — the
  *live* board. Anything currently open and unresolved gets filed here,
  not as a `FEATURES.md` bullet. Default labels only (`bug` for actual
  defects, `enhancement` for known gaps/feature work) — no custom label
  taxonomy was worth building for a project this size. Close an issue
  with `Fixes #N` in the commit message that actually fixes it; that
  works fine against this repo's direct-push-to-`main` workflow, no PR
  needed.
- **`BUGFIXES.md`** — the *narrative archive*. Once something ships,
  it gets the same detailed root-cause writeup it always has, whether
  or not it happened to pass through an Issue first. This doesn't
  change — it's still the first thing to read in full before touching
  a reported bug (see `CLAUDE.md` §1).
- **`FEATURES.md` §13** — neither of the above. Just a short pointer to
  the Issues list, plus a permanent record of things that are
  *resolved-but-worth-remembering-the-context-of* (like the Profiling
  gate turning out to be working-as-designed) or *deliberately decided
  not to build*. Not a place to re-list what Issues already tracks.

A session picking up a bug report should still check `BUGFIXES.md` in
full first (recurring symptoms are often an old fix that was real but
partial), then check open Issues for whether it's already tracked,
before doing anything else.

## 6. After every merge to `main`: update the docs

Each merge to `main` gets a docs pass on the next branch (restarted
from the new `main`), in the same PR as the next change or on its own:

- **`README.md`** — page rows and sections for anything players or the
  Handler now see differently; the current release in "Versioning & CI";
  the test count in "QA".
- **`FEATURES.md`** — the section for each changed surface; §12 for any
  Firebase/Cloud Functions change, including one-time manual steps;
  §13's issue list and its "As of" date.
- **`BUGFIXES.md`** — every fix that shipped, with root cause. Finish an
  earlier entry when the same symptom came back rather than starting a
  new one (`CLAUDE.md`).
- **`VERSIONING.md`** — the release paragraph in §2 (what shipped, PR
  numbers, backend state, shell cache), and whether its tag exists yet.

**v3.43.0** (2026-12-11): **dice skins.** Seven new skins for the 3D
dice (Gunmetal, Bakelite, Redacted, Brass, Bloodstone, Amber resin, and
Void obsidian, the Eldritch Horror skin), nine in all; the Ivory | Black
switch on the tray's rim becomes a skin picker (a swatch strip), and
Settings → Dice lists them all. Each skin has its own surface, its own
glow on the rolled numbers and its own colour for the result. Hosting
only; shell cache `dg-hub-shell-v386`.

**v3.43.1** (2026-12-11): **dice tray on iPhones.** The result in the
middle of the tray and the skin button on its rim were drawn under the
3D canvas on iOS Safari; each now has its own layer (see `BUGFIXES.md`).
Hosting only; shell cache `dg-hub-shell-v387`.

**v3.44.0** (2026-12-11): **the result's colour on the number.** On a roll
against a target the big number in the middle of the tray takes the
result's colour, the same as the word under it and the box below the tray:
green for a success, orange for a failure, gold for a critical, red for a
fumble. A roll with no target keeps the skin's colour. Hosting only;
shell cache `dg-hub-shell-v388`.

**v3.44.1** (2026-12-16): **players' notes and the mat, when the Cells
can't be read.** A failed read of the Cells no longer sends a player's
notes and Mat tab to "no Cell": the page says it couldn't look up the
Cell, with Try again, and notes already left under "no Cell" move back
into the Agent's Cell. The empty mat names its Cell. Issues #149 and
#150; see `BUGFIXES.md`. Hosting only; shell cache `dg-hub-shell-v390`.

**v3.44.2** (2026-12-22): **weapons from the catalog.** On the Agent
File a weapon picked from the catalog goes onto the weapons table with
the Agent's skill % and its damage, not into Gear & Armor; Weapons has
its own + From catalog, in play and in Edit; Edit's weapon fields have
headings and placeholders. Hosting only; shell cache `dg-hub-shell-v391`.

**v3.45.0** (2026-12-24): **PX Poker Night's Friendlies and sanity
cards.** The scenario's six Airmen as Friendlies (numbers from their
sheets; the blurbs and descriptions in our own words, the sanity cards as
printed), under a new
**Operations** category in the Friendly picker with a chip per operation,
an "Op." stamp on each card and the blurb on the dossier. Made into an
Agent, such a Friendly brings its three sanity cards to the Agent File,
under Roll SAN and SAN loss, face down until the player turns one. A pencilled note on every Friendly
file, not one in three. A-Cell's add list names the operation. Hosting
only; shell cache `dg-hub-shell-v395`.

**v3.46.0** (2026-12-25): **the Arrival.** For the campaign's finale, a
two-hour countdown to the King in Yellow that the Handler runs on any
Cell from A-Cell (the top bar's Arrival; More on a phone): Start
2:00:00, Pause / Resume, −10m / −1m / +1m / +10m, set an exact time, Turn
off, Preview here; the Yellow Sign and the King's two photos uploaded
there (to Storage, not the repo). The Cell's players see a red clock over
their screen, which they keep using while it slowly goes wrong (yellowing,
red edges, snow, tearing strips, the Yellow Sign in the middle and
glitching in at random); at zero, static and the King's two photos
blinking into each other until it's turned off. Saved on the Cell's
document, so no rules change. Hosting only; shell cache
`dg-hub-shell-v397`.

**v3.46.1** (2026-12-25): **the Yellow Sign uploads.** The Arrival panel
no longer hangs or gives up on the sign: if it can't be lifted off its
paper it goes up as it is, and the panel says what happened (see
`BUGFIXES.md`). Hosting only; shell cache `dg-hub-shell-v398`.

**v3.46.2** (2026-12-25): **a third photo of the King; Agents' photos
download in A-Cell.** The Arrival panel takes up to three photos; at zero
they all blink into one another. In A-Cell, an Agent's photos open full
size with Download from their Agent File (the photo at its head and the
Face and Outfit Plates), the viewer Agent Hub already had. Hosting only;
shell cache `dg-hub-shell-v400`.

**v3.46.3** (2026-12-25): **the photo opens on top; the third King
photo plays.** In A-Cell, an Agent's photo opened behind their file's
window; it opens over it now. The Arrival's pictures are one set for every
Cell, so a photo uploaded with another Cell picked plays everywhere.
Hosting only; shell cache `dg-hub-shell-v402`.

**v3.47.0** (2026-12-30): **Callout Studio's callouts and pictures in
vault notes.** The Notes vault settings import Callout Studio's
`data.json`, a backup or its CSS snapshot (file or paste); every note then
draws its callouts as the vault does: block, heading and inline, the
Terminal look in the dark colours. `![[picture]]` shows the picture
uploaded to A-Cell under that name; a note with missing pictures asks for
them each time it opens, and each missing one has its own Upload. A PDF
in Evidence shows its first page (made once in A-Cell with the vendored
PDF.js, saved beside it) on the cards, the galleries, the board and the
Play desk's box. Deploy
**hosting and Storage rules** (`--only hosting,storage`): the new
`vault-images/` path is Handler-only. Shell cache `dg-hub-shell-v404`.

**v3.47.1** (2027-01-02): **a PDF without its preview says why.** The
box says Preview coming, Making its preview or No preview: why; a failure
is tried once more after half a minute; a Storage PDF is read in one
plain request; Drive-era PDFs (`gdrive:`), skipped before, get theirs. A-Cell's phone top bar is solid in the Terminal
look (it was 94% opaque, so a white page showed through). Hosting only;
shell cache `dg-hub-shell-v405`.

**v3.48.0** (2027-01-02): **the operation clock.** Each operation has an
in-game date and time (`assets/op-clock.js`). Prep: Cells & ops → an
operation's Clock (the start, the clock now, what the Agents see, key
events typed or read from a note's timeline, a month calendar). Play: the
Clock block (Arrange → + Clock; on the phone + → Clock): −30m, +30m, +1h,
+2h, +4h, Next day 08:00, Set…, Run. Field Notes: a chip over every page
and a Calendar tab, only while a clock is on for the Agent's Cell. The
Handler's whole clock is in the new `op_clocks/` (Handler-only); only what
may be seen goes onto `operations/{id}.clock`. Deploy **hosting and
Firestore rules** (`--only hosting,firestore:rules`). Shell cache
`dg-hub-shell-v406`.

**v3.48.1** (2027-01-03): **the clock on A-Cell's phone.** The Cells &
operations row (Rename, Folder…, Clock, Delete) wraps on a phone, so Clock
no longer falls off the screen; More → Clock opens the session's
operation's clock (in Prep its set-up with the calendar, in Play the
moving clock). Hosting only; shell cache `dg-hub-shell-v407`.

**v3.48.2** (2027-01-03): **the players' Calendar tab.** Field Notes
starts watching for the Cell's operation clock as soon as the Agent's
Cell is known, not only when a page is drawn. Hosting only; shell cache
`dg-hub-shell-v408`.

**v3.48.3** (2027-01-03): **pulled-in dates in the campaign's year.**
From my notes… has a Year box (filled with the year found; "no year in the
note" when it came from the clock) and "or the first one on" a date, the
rest following; Key events has Move dates… (into a year, or by days; the
start and the clock now too, ticked by default). Also: a time followed
by a name starting with H ("23:10 Harrow…") lost the H. Hosting only;
shell cache `dg-hub-shell-v409`.

**v3.49.0** (2027-01-03): **the Agents' own events; the clock on paper.**
Agents add events to their operation's calendar: + My event in Field
Notes' Calendar tab, and + Calendar beside Tag on words selected in their
notes (a date, a weekday or a time in the words is read, else the clock's
now); each Only me or My Cell, in the new `cells/{cellId}/clock_events`
(each Agent writes only their own; the Handler reads and writes all). A-Cell's
Clock lists them under From the Agents, in the calendar and the Play
block's Next. The players' clock is a typed index card (white, red ink),
the chip too. Deploy **hosting and Firestore rules**. Shell cache
`dg-hub-shell-v411`.

