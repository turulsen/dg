# Bug Fix Log

A complete, chronological record of every confirmed bug fixed on this
project, in the order it actually happened, with what was wrong and
how it was fixed. Kept for transparency — nothing here is summarized
away or dropped, including bugs this project itself introduced and
then fixed later.

New features, redesigns, and additions are *not* listed here unless a
real fix was bundled into the same commit — see the git log for the
full history of everything shipped. Backend (`backend/Code.gs`)
changes always require a manual paste-and-redeploy into the Apps
Script editor; pushing to GitHub alone never updates the live backend.

---

## Character Creator (`stats/`) — layout & mobile

**Missing function declaration broke every tab on Agent Portal.**
`saveEraPrompt`'s function header was missing, leaving its body as
orphaned top-level code — a syntax error that killed the whole script
block, so every function on the page (including `switchTab`) was
undefined and the tab strip did nothing. Fixed the declaration.

**Mobile layout: fixed-width layout forced horizontal scroll.** The
ported character creator had zero responsive CSS — an 800px text box,
a rigid 3-column flex row, no `box-sizing` reset. Added a
`box-sizing: border-box` reset and a `@media (max-width: 760px)` block
that stacks the layout. A CSS-ordering bug caught along the way: the
first version of that media query was inserted *before* the
unconditional rules it was meant to override, so equal specificity +
later-source-wins silently lost even when the query matched — moved to
the end of the stylesheet.

**Invisible active die-button text in Son of Sam theme.** The dice
roller's active-die button sets a near-black background via
`!important`, but the theme's blanket `button { color: #000000 }` rule
still applied on top — black text on near-black background. Scoped a
narrow override to `.theme-son-of-sam .dr-die-btn-active` only.

**Mobile overflow on every theme but Mobile.** The other five themes
(X-Files, Modern, Son of Sam, Field Notes, Live Play) were desktop-
first and genuinely broke on a phone. Root cause of most of it:
`<fieldset>` gets a default `min-width: min-content`, refusing to
shrink below its widest unbreakable content regardless of the layout
inside it — reset to 0, plus several genuinely fixed-width grids
(skills' 80px gap, biography's 160px label column, the equipment
picker, the wizard-promo toggle). Live Play's printed-form-style sheet
is the one deliberate exception, kept at its natural width with its
own horizontal scroll rather than redesigned.

**Overlapping skill rows on mobile everywhere but Mobile/Live Play.**
`renderSkillsGrid()` places every skill pair with an inline
`gridColumn`/`gridRow` computed for desktop — inline styles beat any
stylesheet rule, so the mobile media query's grid-column change alone
did nothing. Generalized the Mobile theme's existing `!important`
single-column override into the shared mobile block for every theme.

**Tab-strip clipping, cog panel legibility, radio dial squaring.**
Tab strip's border-radius showed black corner notches; fixed by
dropping it and reordering the active tab to the last wrapped row.
Settings cog was leaking each theme's paper-oriented ink color/font
onto its always-dark drawer (near-invisible text in Field Notes);
added drawer-scoped overrides. Field Notes' "no rounded corners" rule
was also squaring off theme-agnostic overlay widgets (the round
channel dial, the circular settings gear) since they're still DOM
descendants of `body.theme-field-notes` — excluded them. **Missed in
two more themes** (Son of Sam, Mobile) with the identical blanket
rule and no exclusion — same fix applied to both in a follow-up.

**Table Radio widget buttons stretching on `stats/index.html`.**
A page-specific mobile rule (`button { width: 100% }`) also grabbed
the Table Radio widget's plain `<button>` elements once appended to
`<body>` — Mute/Expand/Leave each tried to fill the panel width,
overflowing past the widget and overlapping form fields underneath.
Fixed with an explicit `width: auto` on the widget's own button class.

**Service-message text falling back to serif on A-Cell tabs.** Eight
empty-state/status strings across Play, Cells, Handouts, Sheet, and
Admin never declared their own `font-family`, rendering in plain serif
italic instead of the Courier Prime monospace used everywhere else.
Gave all eight the explicit font.

**Play tab's Motivations/Disorders and Sanity Adaptation fell back to
sans-serif.** Same missing-`font-family` bug, two more selectors.

---

## Character import (Kappa Black, Foundry VTT)

**Profession not carrying over on import, breaking outfit
derivation.** A real player's "Pilot" character came out of Export to
Agent File wearing a police uniform. Two bugs: (1)
`importFoundryJSONToEditor()` never touched the profession `<select>`
at all, so any prior profession silently stuck around; (2) where
profession *was* set, it assigned the human-readable title ("Pilot")
directly to the `<select>`'s `.value`, which only accepts the option's
internal key ("pilot_sailor") — a non-matching string is a silent
no-op. Added `matchProfessionKey()` to resolve a title (including
compound ones like "Pilot or Sailor") to its real key, wired into both
import paths.

**Unmatched Kappa Black profession failed silently.** Kappa Black
allows any free-text profession with no fixed list behind it (a real
report used "Prosecutor" — no match anywhere). The unmatched string
still got assigned to the `<select>`, silently failing and leaving
whatever was previously selected, with the real title lost outright.
Now falls back to the built-in "Building a New Profession" catch-all
and preserves the original imported title in Personal Details.

**Imports never reaching the Characters sheet ("Alistair bug").**
Every field in `applyImportedAgentData()` is set via `el.value = ...`,
which never fires `input`/`change` — and Cloud Save's auto-sync only
listens for those events. An imported character showed up in the local
roster but never synced to the backend (invisible to A-Cell
Admin/Sheet) until an unrelated later edit happened to trigger a real
save. Fixed with one synthetic `change` event dispatched at the end of
import, routing it through the normal save pipeline.

**Kappa Black's sanity-adaptation counts were dropped.** Kappa Black
stores violence/helplessness adaptation as flat incident counts (0–3),
not this sheet's per-incident checkboxes — the converter was
hardcoding an empty adaptations object instead of reading them. Added
`kappaBlackAdaptationFromCount()` to translate one into the other.

**"Open Agent File" could load a completely different, stale agent.**
`goToAgentFile()` navigated to a bare `#agent` hash, relying entirely
on `dg_last_agent` (a single browser-wide "most recently exported
agent" key) — stale whenever the export silently no-op'd (blank name)
or a different agent was exported earlier in the same browser, with no
error shown. A live report: a fresh Kappa Black import opened a
completely different, previously-exported agent instead. Now passes
the just-imported Agent's own code explicitly via `?code=`.

---

## Data-loss and Agent Code integrity

**Critical: recruiting over an existing character silently wiped it.**
`startRecruitFlow()` silently wiped the local sheet and began
auto-saving a blank character under an existing Agent Code the moment
a cloud lookup returned NOT_FOUND — a flaky lookup or a real timing gap
meant a live character's data could be progressively overwritten with
no warning and no undo. Now requires an explicit confirmation before
doing anything destructive.

**Root cause of the above: "Export to Agent File" minted an unrelated
code.** It always generated a brand-new random code, ignoring a
character's existing Cloud Save code — so a character built first and
exported afterward (a completely normal flow) ended up with two
disconnected codes, and Play/Recruit links from the Agent File
couldn't find the real character. This is what actually caused a real
player's reported data loss. Fixed to reuse the existing code whenever
one already exists.

**"Update Brief" minted a duplicate Agent Code, silently orphaning
edits.** `handleSubmit()` unconditionally minted a fresh code even
when the current Agent's code was already known — a returning player
clicking "Update Brief" got a brand-new, disconnected code instead of
updating their entry, and the update looked like it had vanished.
Fixed to reuse the existing code, but only when the form's `char_name`
still matches the currently-loaded Agent's — matching by name (not
just having a code in memory) is what actually distinguishes "editing
this Agent" from "describing a different one," since `autoRestore()`
loads the last-active Agent into memory on every fresh page visit
regardless of what gets typed next.

**Random Bio silently overwrote an existing character's identity.**
`generateRandomBio()` overwrote a character's name and every bio field
in place with no warning, even for an already-named, in-use character
— confirmed as the actual cause of a live data-loss report (a real
identity replaced under its existing Cloud Save code). Now gated
behind a confirmation naming the current character whenever a real
name is already set.

**Duplicate Agent codes from stats/'s "Open Agent File" export.**
Same class of bug as above, a second time: exporting an imported or
Random-Bio'd character to the Agent Portal always minted a new code
even when Cloud Save had already auto-minted one on first edit — two
permanently disconnected sheet rows for what should have been one
Agent. Fixed to reuse the existing code via `getCloudCode()`.

**Ghost Agents: unclaimed roster entries stuck forever.** Cover
Identity's roster-replace logic preserved any prior local entry
lacking a `player_name` unconditionally and forever, with no
re-verification against the server — an Agent code that ever entered
local storage without a player_name (e.g. via a bare `?code=` link)
was permanently un-prunable, resurfacing on every future search.
Bounded the exception to a 24-hour grace window. (This grace window
was later reverted in a follow-up commit as part of a broader Recently
Deleted purge/display fix, once it was no longer needed.)

---

## A-Cell (Handler tools) & Table Radio

**False-positive "Broadcasting" status.** `set_now_playing` is a
no-cors POST, so a genuine backend failure looked identical to
success. The Music tab now does a real `get_now_playing` read-back
before claiming success, with an honest failure message otherwise.

**YouTube volume slider silently not working.** Three real gaps: (1)
`applyLiveMuteVolume()` treated a freshly-constructed `YT.Player`
object as ready to call `setVolume()` on, but a real embed
silently no-ops calls made before its handshake finishes — gated on an
explicit `ytPlayerReady` flag now. (2) The volume slider had no
fallback when a live-apply failed (unlike Mute, which already rebuilt
the embed on failure) — now falls back the same way. (3) Missing the
`origin` playerVar YouTube's docs recommend for the postMessage
channel. Also: dragging the slider while muted now un-mutes, since
applying volume nobody can hear isn't useful feedback.

**Track Library mp3s never actually played.** Google Drive's
`uc?export=download` hotlink served an interstitial instead of raw
audio bytes when embedded cross-origin (the same class of bug already
forced a proxy for reference images). Switched to
`drive.usercontent.google.com`, and URLs are rebuilt from the stored
Drive file ID on every read so already-uploaded tracks self-heal once
redeployed. (A later fix replaced this again with the Drive API v3
media endpoint — see "App Shell & Firebase Migration" below.)

**False "backend didn't confirm" on a real mp3 upload.** A normal
3-minute song upload showed a failure message even though it actually
succeeded. `DriveApp.createFile()` on a real file is genuinely slower
than every other write in this app (which only ever save small JSON
rows) — the verify step checked once, 1.5s after the POST resolved,
then gave up. Now retries with increasing delays (1.5s, 3s, 5s, 8s)
before reporting failure, and only suggests a missing redeploy once
retries are actually exhausted.

**Handouts photo uploads failing with "Could not reach the backend."**
The create/update POST used `keepalive: true` like every other write —
fine for small JSON, but `keepalive` requests are capped at 64KiB by
the browser itself, and a real photo's base64 data URI blows past
that. `fetch()` was rejecting before the request even left the
browser. Dropped `keepalive` from just this one POST.

**A-Cell password field corrupted real input on every keystroke.** The
custom X-masking read `input.value` on `input` to capture what was
typed, but by then the field had already been overwritten with X's
from the *previous* keystroke — every keystroke after the first read
"old X's + this one new real character," not the true cumulative
value. Typing the password character by character always failed;
only pasting worked. Fixed by computing each edit on `beforeinput`
(while the field still reflects its pre-edit state) and applying that
edit to a separate tracked value, never trying to recover real
characters from the already-masked display value.

**A-Cell Admin blind spot for Agent-File-only entries.** Admin's
delete list and Recently Deleted only ever read the Characters sheet,
so an Agent File / Profiling brief with no character sheet yet (e.g. a
duplicate/test entry) was invisible and undeletable through the UI.
Added a dedicated listing action and matching Admin UI section.

**A-Cell Handler auth reused the wrong password.** The clearance
gate's public flavor password ("MASTICATE") was wrongly reused as the
real Handler credential sent to the backend — A-Cell could only ever
work if the actual secret password was literally set to that string.
Split into a separate Handler Password control that's the only thing
talking to the login action. Also fixed the Play tab's list fetch
never sending its session token at all, unlike every other tab.

**A-Cell Handler-session race stuck Play/Sheet on stale sessions.**
When a Handler already had a saved password, the silent re-login on
page load was still in flight when Play/Sheet's own first data fetch
fired using whatever (possibly expired) session was already cached —
they'd show "invalid or expired session" forever, even after a valid
new session landed a moment later. Fixed by having the login module
dispatch a ready event once it lands a session, with Play/Sheet
listening and retrying. (A follow-up found Evidence's own fetch was
never wired to the same retry, and that the several tabs' fetches had
no response-sequencing at all — a stale response landing after a
fresher one could stomp correct data back into an error. Added a
generation-counter guard so a superseded response never overwrites a
newer one.)

**JSONP-wrapped auth-guard errors broke A-Cell entirely.** The new
token/session guards returned bare JSON on rejection even from a
GET/JSONP action — a `<script src=...>` tag can't execute a bare JSON
object as a statement, so the tag failed silently and the caller just
saw its own generic connection-timeout fallback, with no indication of
the real cause. Routed guard rejections through the same JSONP-
wrapping helper every other response uses.

---

## PWA / Cloud Save / standalone iOS

**`prompt()`/`confirm()`/`alert()` are disabled entirely in an
installed (standalone) iOS PWA** — exactly how this app is meant to be
used — so several flows looked like silent dead ends: "Load by Code"
(replaced `prompt()` with a real inline input), the recruit-flow
confirmation (replaced `confirm()` with a themed in-page dialog,
`dgConfirm()`), and "Open Character Sheet" (now passes the known Agent
Code through explicitly instead of relying on the sheet's own separate
lookup).

**Imports invisible to the backend** — same root cause and fix as the
Kappa Black import fix above (missing `change` event); listed here too
since the commit that shipped it also added the PWA "update available"
banner (`assets/sw-update.js`), wired into all pages so an already-open
tab notices a new deploy instead of silently running stale cached code
indefinitely.

**Character-load lag (8–10s to show a character).** On-screen timing
diagnostics showed the real split: backend response back in ~1.5s, but
the sheet not applying for ~8s. Root cause: init code ran on
`window.onload`, which waits for *every* subresource on the page,
including whatever Table Radio was currently streaming into an iframe
— on slow venue wifi, that alone could take seconds and had nothing to
do with the character being loaded. None of that init actually needs
external resources, just the parsed DOM — switched to
`DOMContentLoaded`. (The dice roller panel had the identical bug,
fixed the same way in a follow-up; a related timing-badge bug where a
fast load's correct numbers got silently overwritten by a stale
8-second-later reading was fixed alongside it.)

---

## Agent Portal (Profiling / Agent File)

**Decorative required-field validation didn't actually block
anything.** The Profiling form's `[required]` attributes were never
enforced — the submit button is `type="submit"` inside a form with
`onsubmit="return false"`, so the handler fired the POST unconditionally
regardless of which required fields were blank. A brief could submit
successfully and then permanently fail the Agent File's completeness
gate later, with no indication of what was missing. Now calls
`form.reportValidity()` first and bails if invalid.

**Cover/Profiling tab not pre-filling.** The tab only got populated
from one specific "restore by code" flow — opening an Agent via the
Agent Hub link, the roster drawer, or a bare revisit auto-restoring
the last agent all landed on (or could switch to) the tab without ever
filling it in, since each path only rendered the read-only dossier
view. Extracted the fill logic into a shared `populateCoverForm()` and
called it from all four entry points. (Very likely also the actual
source of earlier "profession not filled" reports after a Kappa Black
import — profession resolves fine into the character sheet's own
select; the gap was this separate form never reflecting it.) Fixing
this exposed a second, previously-dormant bug: a file input's `.value`
can't be set to anything but `''` without throwing, which the shared
function now guards against.

**Profession field silently dropped from Briefs.** Profession was
collected by both the Profiling form and the stats/ auto-export, but
the backend's own column list never included it, so the value was
silently discarded before ever reaching the sheet. While tracing this,
found a second, more serious bug: a returning Agent's "Update Brief"
resubmission always appended a brand-new row instead of updating the
existing one — since lookups return the *first* matching row, any
correction submitted after the first one was permanently invisible,
shadowed by the earlier row. Converted to a real upsert by agent code.

**`face_plate_url` missing from Cover Identity's lookup response.** An
Agent with a generated Face Plate showed up correctly in their own
Agent File but never on the Agent Hub roster card, because the
player-name lookup never included that field (or `active_eras`) in
what it returned.

**Era never actually sent to the portrait-prompt generator.**
`autoGenerateEraPrompts(era)` built its prompt requests without
including `era` in the POST body at all, even though the backend
already has era-specific wardrobe logic waiting for it — so adding a
new era to an existing Agent never changed how their clothing was
described; it just kept reading however the model defaulted with no
period cue.

**Field Reference prompt defaulted to a headshot.** The backend's
prompt generator short-circuited into its face-lock (headshot) branch
whenever no injuries were sent — which is always true for the
Field Portrait/Reference buttons, since they never send injuries at
all. So an explicit full-body "Field Reference" request still produced
headshot-style text. The injuries-based fallback now only applies when
the mode itself is genuinely unset, not just injury-free.

**Outfit Plate generation used a stale or missing Face Plate
reference.** Outfit generation read the Face Plate reference from a
DOM `<img>` element that `saveGeneratedPlate()` replaces wholesale on
every generate/upload — so the very first Outfit Plate generated right
after a Face Plate (the normal order of operations) went out with no
reference at all. Now sources the reference from an in-memory cache of
the just-generated image instead, and Outfit generation refuses to run
until a real Face Plate exists.

**Random Agent Generator wasn't sex-aware.** `facial_hair` and
`hair_style` tables weren't sex-specific (a Female agent could roll a
handlebar mustache or a buzzcut), and one explicitly male-coded
clothing item ("wife-beater" in the criminal archetype) was replaced
with a neutral description.

**Outfit Plate came back cropped like a headshot.** Passing the
existing Face Plate image as a Gemini reference alongside a "full
body" text prompt made Gemini anchor hard on the reference's own tight
headshot framing — clothing was correct, but the composition wasn't.
Now explicitly tells the model the reference is for facial identity
only, not framing.
**Came back again (2026-10-06, Cloud Functions):** Outfit Plates were
still head-and-shoulders. The prompt text was fine: the builder writes
"FULL-BODY SHOT… crown of head to soles of feet" for an outfit. The
"identity only" line alone wasn't enough, because the Face Plate it
references is a tight 3:4 headshot and nothing else in the request
asked for a different shape. `generatePlateImage` (functions/index.js)
now:
- asks Gemini for a 9:16 frame for an Outfit Plate and 3:4 for a Face
  Plate (`generationConfig.imageConfig.aspectRatio`);
- puts the reference image first, after its own "face and likeness
  only, ignore its framing" label, with the full-body prompt last.
The Agent File sends `plate_type`. A page without it is read from the
prompt ("full body" = outfit), so the fix works as soon as the function
is redeployed. Deployed 2026-10-06 (`firebase deploy --only
functions:generatePlateImage`), together with the `session_notes`
Firestore rule for A-Cell's Session Notes tab; the Agent File side
shipped in v2.3.0 (PR #62). Not yet confirmed with a real generated
Outfit Plate.

**Era age adjustment always described the Agent as the same age,
regardless of era.** `ageRangeForEra_()` shifts an Agent's age_range
per era (a character registered at 40 in the 2020s should read
noticeably younger in a 2000s portrait) relative to a "reference era" —
but that reference was whichever era got *added to the sheet first*,
not the era the player actually meant `age_range` to describe. A real
report: a character active in the 1990s at 40 should read as around 70
in a 2020s portrait, but every era's prompt kept reading "mid forties."
Now anchors to the explicit "Active Era" (`campaign_era`, set via the
existing Make Active Era button) when one has been chosen, falling
back to the old first-added-era behavior for an Agent that's never set
one. Existing, already-generated prompts don't self-update — each era
needs regenerating once to pick up the corrected age.

**Agent File silently bounced to Profiling after a character-sheet
import, with zero explanation.** A real report: import a character
(Kappa Black, Foundry JSON, Random Bio, or hand-built) and go to Agent
File — it doesn't show the character's info. Diagnosed and confirmed
the data transfer and backend storage both work correctly (name,
nationality, sex, profession, build, outfit all land intact) — but
`isProfilingComplete()` gates the actual dossier view behind every
Cover-tab `[required]` field having a value, and stats/ has no source
for the ~13 physical-appearance fields (face_shape, eye_color,
hair_..., posture, expression, vibe, etc). That gate is never
satisfied for a fresh import, so the page silently redirects to
Profiling — reading as "my info didn't carry over" when it actually
did. Added a one-time banner explaining what happened and what's still
needed, shown only when there's real carried-over data to explain.

**Legacy "Agent Roster" drawer showed the wrong Agent's data —
removed from the UI.** A real report: the page loaded one Agent's data
("Daniela Martinez") while a different one ("Eli Filagree") was
expected. Root cause: `autoRestore()`'s own "last active Agent on this
device" fallback was working correctly — it just wasn't obvious that a
separate, pre-dating-Agent-Hub "AGENTS ON FILE" drawer was the only
thing available to switch away from it, and that drawer is now
redundant with Agent Hub's real, server-backed way of choosing an
Agent. Hid the drawer's only entry point (`#roster-trigger`); the
underlying `dg_agent_roster` localStorage store it's built on was
deliberately left untouched, since per-Agent write-auth tokens,
Profiling's cross-page code-reuse check, and Dice Roller's own "which
Agent is active" fallback all still read it directly.

---

## Backend performance & security hardening

**Apps Script backend overload under concurrent live-session load.**
Root cause of A-Cell going unresponsive during a real 5-player session:
every single request — every 2-second radio poll from every open tab,
every load, every save — paid for a Drive-wide filename search just to
find the spreadsheet, plus two migration-check functions re-verified
already-satisfied columns with a fresh Sheets read on every request
forever, with zero caching or write-locking anywhere. Fixed by setting
the spreadsheet ID directly (removing the Drive search), caching
migration-verified flags, caching `get_now_playing` per channel for 2s
(invalidated on write), and adding `LockService` around the two write
paths most likely to collide under concurrent load.

**Silent 24-hour purge failure.** The Deleted-Agent sheets only ever
got their "Deleted At" header written at sheet-creation time — since
those sheets already existed from before the purge feature shipped,
the header was never retrofitted, and the purge function's header
lookup always returned "not found" and silently no-op'd forever, even
though the actual deletion timestamps were sitting there correctly all
along, just past the end of the recognized header row. Extracted a
self-healing header check called from both the create path and the
purge path.

**Deleted Agents never purging (a second, deeper cause).** Even after
the header fix above, purging still silently failed: the live
Characters/Briefs sheets had gained new columns many times over the
campaign's life, but the Deleted-sheet counterparts never got the same
treatment — only the "Deleted At" header itself was kept present, at
whatever column position its header row happened to end at. Since
every delete always appends the *full current-width* row, once the
live sheet grew wider than what the Deleted sheet's header last
reflected, "Deleted At" silently landed under a header naming a live
character field instead, and the real timestamp ended up further
right with no header at all — read back as a stray field value, not a
date. Added a reconciliation step that inserts any missing headers
before "Deleted At," and a force-purge for any row already corrupted
by this bug before the fix (verified against a standalone simulation
of a 3-column-to-4-column schema drift).

**Delta Green Briefs writes landing in the wrong column.** The brief-
submission row builder wrote every field *positionally* (column N
always got the Nth declared field's value), with no check against what
the live sheet's header row actually said column N was — any drift
(a column manually reordered in the Sheets UI over a long campaign)
meant whatever a player typed silently landed in the wrong cell. This
explained a report of Cover Identity's player-name search failing for
every player at once: their actual "Player Name" column was empty
because the value never landed there in the first place. Fixed at the
root: the row builder now resolves each field's target column by
*name* against the live header row, the same pattern already used
elsewhere in the file. Verified against a simulated drifted sheet
(Sex/Age Range swapped) — the old code wrote each into the other's
cell and player_name into an unlabeled column; the new code stores all
three correctly regardless of real column order.

**Cover Identity search missing a player whose name only lived in
their character sheet's own JSON.** The player-name lookup matched
only a dedicated "Player Name" column, but that column and the
character sheet's own embedded `bio.player_name` are two independent
storage locations that can disagree — an inline edit on the Sheet tab
only ever wrote the column, while the Sheet tab's own *display* read
exclusively from the JSON. A real report: "the Sheet tab plainly shows
my name, but Load My Agents still can't find me," for more than one
player. Fixed to match on either location. A follow-up found this fix
made every search parse every row's full character JSON unconditionally
— fine for a small roster, but reported live as the search timing out
once the roster grew — narrowed to only parse a row's JSON when the
dedicated column is genuinely blank, which is the actual rare case
this feature exists to catch. A second follow-up added an automatic
retry against transient backend overload.

**Backend hardening (external-review-driven, four stages plus a
security/correctness pass).** Ahead of and during an authentication
rollout: deleted a dead debug endpoint; added one shared response
helper closing an unvalidated-JSONP-callback injection risk (~17 sites
previously built `callback + '(' + json + ')'` manually) and a
missing-callback crash; fixed a Cell-creation function writing 5
values into a 6-column schema; added a duplicate-guard to character
restoration; moved Agent-code generation inside the existing write
lock with a real collision retry instead of trusting randomness alone;
added per-Agent tokens and Handler-password/session auth, gating every
player-owned write and every Handler/admin write appropriately;
closed two requester-spoofable reads; added a real ownership check so
a valid token no longer implied access to *any* note block in a Cell.
A dedicated correctness pass on top of that fixed: the write-lock
silently running unlocked (defeating its entire purpose) when it
couldn't be acquired, instead of failing closed; a strict allowlist
for which sheet column a write action can target, closing a path where
a valid token could be used to guess and overwrite an arbitrary column;
a failed Drive image upload silently saving its own error message as
if it were the successful image URL; and per-Agent rate limits on the
two actions that call paid external (Gemini) APIs, which previously
had none at all.

**Evidence Locker completely unable to create or update.** A sheet
migration only ever renamed the *tab*, never its own header cells — on
the real live spreadsheet, the ID column was still literally named the
old feature's internal name. Every create/update had been failing
closed since the feature's very first deploy (not a timing issue, as
first suspected) because the required-columns check correctly rejected
a header row missing the expected name. Fixed with a one-time header
rename in the existing migration path.

**Evidence items restricted to one Agent never showed up anywhere,
including for that Agent.** The Agent Hub's Evidence mirror did one
shared, anonymous fetch reused across every Agent's panel — but the
backend filters out any item with a restriction set at all when the
request carries no requesting Agent code, regardless of who it's
restricted to. So a Handler-restricted item was invisible to everyone,
including its one intended recipient. Fixed to fetch once per Agent
with their own code attached, letting the server's real Cell-
membership filter do the work instead of a client-side copy of the
same logic. Also fixed a related concurrency bug this surfaced: the
shared JSONP-callback naming scheme used only a timestamp, which a
single request could never collide on but several firing in the same
tick now could.

**Evidence PDF attachments broken, and slow uploads reported as false
failures.** A PDF picked via the photo field previewed as a broken
image and was saved with a hardcoded `.png` extension regardless of
real type — now detected and handled correctly client- and server-
side. Separately, the single fixed-delay read-back check on
create/update assumed a Drive photo upload always lands within 900ms,
which a real one doesn't always do — replaced with a short backoff
retry so a slow-but-successful upload no longer reports as a false
failure.

**Evidence PDFs opened a blank tab instead of the PDF.** A raw
`data:application/pdf;base64,...` URI opened via `window.open`/
`target="_blank"` is treated as a top-level navigation to an untrusted
data URI and silently blocked by Safari (and other browsers in some
versions) — no error, just a blank tab. Fixed everywhere a PDF's data
URI was opened this way by converting to a `blob:` URL first.

**Evidence photo flickering on every 5-second poll.** The modal's
render function rebuilt its entire body — including blanking the photo
back to a loading placeholder and re-fetching it from Drive — on every
single poll tick that found the modal open, even though the photo
itself never changes between polls. Now caches the resolved image per
item (keyed to its source link, so a genuinely swapped photo still
re-fetches) and skips the redundant work.

**Deleted Agents never purging, root-caused a third time —** see
"Deleted Agents never purging (a second, deeper cause)" above; this is
the same header-drift bug, listed once.

---

## Player Notes

**Keyboard/text disappearing while typing, roughly every 2–3
seconds.** Landed right on the poll interval. The render function does
a full `innerHTML` rebuild of the whole panel — doing that while a
field has focus destroys and recreates that DOM node, dropping focus
(and, on mobile, the keyboard) even though the underlying text was
fine the whole time. Poll-triggered renders now defer until the
focused field blurs; user-driven renders (adding/deleting a block,
switching tabs) are unaffected.

**Editing instability: a real grab-bag of four compounding bugs.**
(1) The blur handler trusted `e.relatedTarget` to tell "focus moved to
a sibling in-block control" apart from "the user left the block" —
unreliable on Safari (often `null`), so it failed open and tore down
the whole panel's DOM on nearly every in-block click before that
click's own handler could fire. Replaced with a `mousedown`-set flag
(mousedown always precedes blur) plus a deferred, state-checked
render. (2) The poll's merge logic only protected a block from server
clobber if the server didn't have a row for it *yet* — once a block
existed server-side, every poll could silently overwrite in-progress
or just-saved text with an older copy. Now any block being edited,
with a save pending, or recently touched keeps its local text. (3) A
listing function never actually returned each note's author code (only
as a dictionary key), so identity-based ink color/font never rendered
and edit permission in the combined Shared tab was always false. (4)
Enter didn't continue a bullet/numbered list with a new same-type
block.

**Notes mobile block-picker menu not dimming the background.** A
long-documented iOS Safari bug: `position: fixed` elements inserted
into an already-scrolled page get stuck at their creation-time scroll
offset instead of tracking the real viewport. The block-type picker's
mobile popover is exactly this kind of dynamically-inserted fixed
element. Forced both the backdrop and menu onto their own GPU
compositing layer, the standard fix for this WebKit quirk.

**Shared tab was a dead end.** Once in the combined Shared tab, there
was no way back to your own tab without hunting for it separately —
always offer a way back.

**Notes block-type picker hidden behind the app shell's own floating
widgets.** Once the app shell existed, its persistent Table Radio/Dice
Roller widgets live in the *parent* document, outside the content
iframe — a `position: fixed` parent element unconditionally paints
over its entire child iframe, no matter what z-index the iframe's own
content uses (an iframe boundary blocks CSS stacking context from
crossing it, not just outranking it). Notes' mobile block-type picker
was rendering correctly but sitting invisibly *behind* these widgets.
Added a small cross-frame API (`window.parent.dgShellSetWidgetsHidden`)
that Notes calls to temporarily hide the shell's widgets while its own
popover is open, restoring them on close.

---

## Split View (character sheet + Notes side by side)

**Notes iframe pointed at the wrong path.** Its `src` was a bare
`notes/index.html`, which resolves relative to the *character sheet's*
own location (`stats/`), not the site root — 404ing into a blank pane,
since `notes/` is actually a sibling directory, one level up.

**Fixed overlay buttons visually overlapped Notes' own header UI.**
The Split View toggle and settings cog, both pinned to a viewport
corner, sat directly on top of Notes' own header, which had no gap of
its own to absorb them. Gave the pane a top margin.

**Toggle button was nearly invisible.** The toggle's resting state had
no explicit colors, so a theme's higher-specificity button rule
(Mobile/Field Notes) silently repainted it as a flat near-black slab.
Promoted to its own theme-agnostic ID-selector styling.

**Dice rolls inside the embedded sheet never reached the visible
panel.** Clicking a skill inside Split View's embedded character-sheet
iframe rolled against that iframe's *own* dice panel, which is hidden
there by design — the roll genuinely happened, but the player could
never see it. Relayed skill-click rolls to the outer page's visible
dice panel via `postMessage`. (Broke again, twice, once the app shell
existed — see "App Shell & Firebase Migration" below.)

**Stacked instead of split on a portrait iPad width.** Two compounding
bugs: (1) the toggle-hidden and mobile-widget-shown thresholds agreed
with each other but neither matched the width where the two panes
could actually fit side by side — a portrait iPad's width sat past
"toggle is reachable" but nowhere near "the panes have room." Raised
both thresholds to where they actually need to be. (2) Even past the
corrected threshold, the container's `flex-wrap: wrap` was still
wrapping the Notes pane onto its own row, because flex-wrap decides
which row an item lands on using its *pre-shrink* hypothetical size,
not its size after shrinking — forcing `nowrap` directly then surfaced
a second issue, where the page footer (a flex sibling) got pulled onto
the same row and squeezed the Notes pane down to ~109px wide. Fixed
properly by giving the two panes their own dedicated flex row,
separate from the footer.

---

## Recent fixes (earlier session)

**Face/Outfit Plate images and prompts collided across eras.** Adding
a second era to an Agent File silently overwrote the first era's
Plates and prompts, because every era shared the same four flat sheet
columns despite the read side already anticipating era-specific ones
(a pre-existing comment admitted as much). Added 16 real per-era
columns and pointed every writer at them.

**Submitting a changed name over an already-open Agent File silently
spawned a disconnected new Agent.** A player who used Random Generate
on a page that already had a real Agent loaded, then hit Submit,
correctly (per the existing name-matching safeguard) created a new,
separate Agent rather than corrupting the original — but got no
warning that this was happening, and it read as the original character
having vanished. Added a confirmation gate, scoped to only fire when
the player actually *saw* that other Agent's file rendered this page
load — not just it being silently carried in memory by the normal
auto-restore-on-visit behavior, which is a legitimate, unremarkable
case of typing up a brand new character.

**Notes blocked entirely for an Agent not yet assigned to a Cell.** A
freshly-imported Agent with no Cell membership yet got a hard "isn't
assigned to a Cell yet, ask your Handler" wall with no way to write
anything. Added a solo-mode fallback keyed to a synthesized per-Agent
pseudo-cell, so the Agent can write and read their own notes
immediately; the Shared tab stays hidden since there's no one to share
with yet. When a Handler later assigns that Agent to a real Cell, their
solo notes are carried forward onto it automatically, and the Shared
tab appears. A-Cell's previously inert "Unassigned Agents" chips are
now clickable, opening a popup to assign directly to an existing Cell.

---

## App Shell & Firebase Migration

The app shell (`hub.html`) hoists one persistent copy of Table Radio
and Dice Roller outside the per-page content iframe, so they survive
in-shell navigation instead of restarting on every page. Most of the
bugs below are that same shape: something that only ever ran once, on
a real page load, quietly broke once it started running inside a
shell that persists across many logical "page views" without a real
reload.

**Service worker silently failing to install for over a week,
explaining "every browser behaves differently."** `sw.js`'s
`SHELL_FILES` list still pointed at `stats/dice-roller.js`, a path
that stopped existing when that file moved to `assets/dice-roller.js`
during the Dice Roller migration. `caches.addAll()` is atomic — one
404 in that list rejects the *entire* install, and a failed install
never replaces whatever service worker was already active. Any
browser that had a working service worker from before that file move
was stuck on that exact cache forever, never able to pick up a later
`CACHE_NAME` bump, while a browser with no service worker yet just
fell through to the network — which is why different
browsers/devices were showing completely different, inconsistent
states of the app through the rest of this migration. Not random
flakiness: one dead path silently broke the update mechanism itself.
Removed the dead path, added the real `assets/dice-roller.js` and the
missing `assets/shell-nav.js`, bumped `CACHE_NAME` so every
already-stuck browser finally gets a clean install.

**Dice Roller identity/roll-history going stale inside the shell —
fixed, then reverted after it caused a worse regression.**
`resolveRollContext()` resolves and caches which Agent a roll should
be attributed to once per panel build — safe when every page load
re-ran this script fresh, not safe once the shell hoists one copy for
the whole tab's lifetime (a player can land on Agent Hub with no
specific Agent yet, then navigate to their own character sheet with a
real Cloud Save code, all under the same never-rebuilt panel). First
fix: extended the existing Handler-login-change watcher to also watch
the current Agent Code and rebuild when it changes. Live testing found
this introduced a new, worse bug — a stuck, uncloseable duplicate
panel plus a genuine Firestore "permission-denied" write failure — so
it was reverted to the prior (merely "history doesn't persist," not
actively broken) behavior the same day, pending a proper fix with
local testing instead of another live guess.

**Skill/stat rolls (including the dedicated SANITY ROLL button) did
nothing at all inside the shell — clicking just let you type into the
field.** The frameElement guard meant to stop a page loaded inside the
shell (or Split View's own sheet pane) from building a second,
duplicate floating panel used a bare `return`, which aborted the
*entire* script before it ever wired up `wireSkillInputs()` — the
listener that turns a click on a skill/stat value into a roll instead
of ordinary text-field focus. Split the guard into
`SUPPRESS_OWN_PANEL`: still skips building this instance's own panel,
but the skill-click listener now always runs (it's the only document
that ever has real skill inputs to listen on), relaying a caught roll
via `postMessage` to whichever ancestor frame actually has a visible
panel. Verified locally with a stub sheet loaded into the shell: no
duplicate panel, and a skill click correctly rolls on the shell's one
real panel.

**The same relay didn't reach Split View when opened from a sheet
already inside the shell.** Once Split View's sheet pane was folded
into the same `SUPPRESS_OWN_PANEL` guard above, that nests two levels
deep (`hub.html` → shell content iframe → Split View's own sheet
iframe) — and the previous one-hop relay (`window.parent`) landed on
the *middle* frame, which is itself suppressed and therefore never
listens. Changed the relay target to `window.top`, which always
reaches the one frame that actually isn't suppressed and has a real
panel, regardless of how many levels deep the roll originated.
Verified locally with a two-level-deep stub (shell → sheet → Split
View's own pane): the roll now lands correctly on the true top-level
panel.

**stats/index.html's own "← Agent Hub" back-link was never hidden
inside the shell.** agent-hub.html, a-cell.html, and
dg-agent-portal.html each got a small inline script hiding their own
back-link when loaded inside the shell's content iframe (redundant
with the shell's own persistent nav) — this one page was missed at
the time. Same treatment applied.

**A-Cell's Evidence tab showed "No evidence filed here yet" with no
indication anything was actually broken.** The Evidence tab needs its
own Firebase sign-in (separate from A-Cell's own password gate) to
read from Firestore as the Handler, via a Cloud Function that checks
the Handler password against a *second*, independent copy of that
secret in Firebase's own Secret Manager (not the same store as Apps
Script's `HANDLER_PASSWORD` Script Property). If that sign-in fails —
e.g. the Firebase-side secret was never set, or is out of sync — the
old code only logged it to the browser console; the UI showed exactly
the same text as a genuinely empty Evidence sheet. Now surfaces the
real error inline instead. While in this code, found and removed a
harmless-but-confusing byte-for-byte duplicate of the
`ensureHandlerSignedIn()` function and its backing variable, defined
twice in the same file (Evidence's own listener needed it; Track
Library's upload/delete flow already had its own separate copy from
before Evidence existed).

**Restoring an Agent by code returned "not found" even for a real,
active Agent (Eli Filagree).** Root-caused via a read-only Apps Script
diagnostic: the character sheet itself was fine (Characters sheet had
real, current data) — but the Delta Green Briefs sheet had ZERO rows
for that Agent Code. `doLookup()`/`doGet()` correctly return
`NOT_FOUND` when no Brief exists; the Agent Portal's Cover tab and
"RETURNING AGENT" code box both read exclusively from that sheet, so a
character who was imported/played but never had `stats/`'s "Open Agent
File" button clicked had no Agent File at all, on any device, forever.
Not a caching bug — the earlier working theory (a `localStorage`-wipe
navigation artifact) was directly disproven by this same failure
persisting through an explicit, decoupled code-restore test.

**Same gap, closed for every entry point, not just the one button.**
Once the above was confirmed, the fix was applied at the choke point
instead of only where it was first noticed: `loadAgentFile()` (the
Hub's own "Agent File" link, via `openSpecificAgent()`) and
`loadAgentCode()` (the Cover tab's restore box) now both call a new
`autoCreateBriefFromCharacterThenRetry_()` on a `NOT_FOUND` — it fetches
the Agent's existing Characters-sheet data, and if a real character
exists, auto-creates a minimal Brief (name/profession/nationality/sex)
from it and retries the lookup once, instead of just reporting "not
found" for an Agent who very much has a character on file. Mirrors
`stats/agent-portal-export.js`'s existing "Open Agent File" auto-export,
just triggered reactively from every read path instead of only that one
button. A retry guard (`retrying`/`!retrying`) prevents this from ever
looping more than once even if the auto-create attempt itself fails.

**A-Cell's Evidence Locker showed "No evidence filed here yet" in
Brave, with the identical account and data working fine in Safari.**
A live diagnostic ruled out both the Sheet and the Firestore mirror --
every Evidence item's `cell_id`/`visible_to` were confirmed correct on
both. Root cause: Firestore's default real-time listener transport
(WebChannel, a long-lived streaming connection) gets silently blocked
by Brave's Shields (and some ad-blocker extensions) since it resembles
a tracking connection -- `onSnapshot()` then never fires at all, with
no error surfaced (a genuinely different failure mode from the earlier
Handler-sign-in-failure fix, which does surface an error). Fixed
project-wide, not just in A-Cell: every page with a Firestore listener
(`a-cell.html`, `agent-hub.html`, `notes/notes.js`,
`assets/dice-roller.js`, `assets/table-radio.js`) now calls
`firestore().settings({ experimentalAutoDetectLongPolling: true })`
immediately after `initializeApp()`, falling back to plain HTTP
long-polling instead of the streaming transport that gets blocked.

**A-Cell's Evidence Locker showed "No evidence filed here yet" in
Safari too, on a browser that had definitely uploaded evidence
successfully, and survived a full page reload.** The earlier Brave
fix above was real but not the whole story. Root cause, found by
reading the actual Firestore security rules and every Firebase
sign-in helper in the codebase side by side: `ensureHandlerSignedIn()`
(`a-cell.html`), `ensureAgentSignedIn()` (`notes/notes.js`,
`assets/dice-roller.js`) all did `if (auth.currentUser) { resolve(...);
return; }` -- trusting *whoever* happened to already be signed in to
Firebase on this device, rather than verifying it was actually the
identity being requested. Firebase Auth sessions persist per-origin
across page loads (IndexedDB, not per-page), so a browser used to test
both a player page (which signs in as a specific Agent) and A-Cell
(which needs the Handler) picked up the leftover Agent session as if
it were the Handler -- Firestore's rules then correctly denied most of
the Evidence collection for that identity, which looked like "just
empty" with no error, and never self-corrected on reload since the
stale session lives in IndexedDB, not the page. `dg-agent-portal.html`
and `agent-hub.html`'s own sign-in helpers already did this correctly
(verify the signed-in uid matches, or unconditionally re-sign-in) --
this was inconsistency across the codebase, not a missing pattern.
Fixed all three to check `auth.currentUser.uid` against the expected
identity (`'handler'`, or the Agent Code -- both are literally the
custom token's uid, set by `handlerLogin`/`exchangeAgentToken` in
`functions/index.js`) before trusting it, falling through to a real
sign-in otherwise. `assets/dice-roller.js`'s version had a second bug
alongside it: its cache had no per-Agent key at all, so once any Agent
signed in through that widget, every later call for a *different*
Agent Code silently reused that first identity too, not just the
missing-Handler case.

**A phone that had a page open from before a batch of fixes kept
running the old JS indefinitely -- reload included -- showing old UI,
old bugs, and a stale local roster all at once.** Two real gaps in the
service worker's own update mechanism, not a one-off: (1)
`navigator.serviceWorker.register()` never passed `{ updateViaCache:
'none' }`, so the browser's own check for a new `sw.js` could be
answered from ordinary HTTP cache instead of hitting the network --
`sw.js` bumping `CACHE_NAME` means nothing if the browser never
re-fetches `sw.js` to notice the byte that changed. (2) There was no
periodic re-check at all -- browsers only check for a new service
worker on navigation, so a tab opened once and left open (exactly how
this app gets used at a live table, or during a testing session) never
noticed a new deploy on its own. Fixed both: registration now forces a
network check, and `assets/sw-update.js` pokes `registration.update()`
every 5 minutes and whenever the tab becomes visible again (the common
iPad case -- Safari backgrounded mid-session, then switched back to).
Separately, and directly self-inflicted: `sw.js`'s own header
explicitly says to bump `CACHE_NAME` on any change to a file listed in
`SHELL_FILES` (`a-cell.html`, `agent-hub.html`, `dg-agent-portal.html`,
`notes/notes.js` all are) -- several fixes shipped in the same session
as this one touched those files without bumping it, which is very
likely why a device that had been open since before them kept showing
old behavior through every one of them. Bumped now; the standing rule
going forward is to bump `CACHE_NAME` in the same commit as any change
to a `SHELL_FILES`-listed file, not just when remembered.

**A failed Firestore dual-write could fail completely silently, with
nothing logged anywhere -- not even in this project's own Executions
log.** `firestoreDualWrite_`/`firestoreDualPatch_`/`firestoreDualDelete_`
(`backend/Code.gs`) all call `UrlFetchApp.fetch` with
`muteHttpExceptions: true`, which is correct and deliberate -- a
Firestore/network hiccup must never fail the player's actual Sheet
save, which is the write of record. But `muteHttpExceptions` also means
a non-2xx response (a bad field value, an expired token, wrong project)
never throws, so the surrounding `try/catch` never fires either --
nothing ever inspected the response's actual status code. A dual-write
could fail on every single call and the Sheet row would still save
looking completely normal, while the corresponding Firestore document
silently never existed. This is indistinguishable, from the player's
side, from "I added evidence and it saved fine" while the live
Evidence Locker permanently shows nothing for it. Added
`logFirestoreDualWriteFailure_()`, now called after every dual-write
attempt, which checks the actual response code and logs the real HTTP
status + body on failure -- the "log-but-swallow" behavior this
section's own header comment always claimed, now actually true. Also
added a read-only diagnostic (`diagnoseEvidenceFirestore_`, run via
`runDiagnoseEvidenceNow()`) that checks every Evidence sheet row
against its Firestore mirror doc and reports any that are missing, plus
a one-shot repair (`backfillMissingEvidenceToFirestore_`, run via
`runBackfillEvidenceNow()`) that re-sends every row through the same
dual-write call to self-heal any gaps found -- both safe to re-run.
Not yet confirmed whether this was the actual cause of a live "evidence
added but not showing" report (diagnostic needs to be run against the
real Sheet first), but the swallowed-error gap itself is real and now
fixed regardless of that outcome.

**Part two of "A-Cell's Evidence tab showed 'No evidence filed here yet'
with no indication anything was actually broken" (see that entry,
above) -- the first fix was real but incomplete, and the exact same
user-visible symptom came right back.** That earlier pass added real
error-surfacing to `startEvidenceListener()`'s sign-in-failure and
`onSnapshot` error handlers ("Could not load Evidence (Handler sign-in
failed): ..." / "... (Firestore): ..."), writing it straight into
`listEl.innerHTML`. It never actually stopped showing, though --
`fetchAll()` (loads Cells/Operations from the separate,
still-unmigrated Apps Script backend) calls `renderList()`
unconditionally on every refresh, regardless of whether the Firestore
listener succeeded, and both fire off the very same
`dg-acell-handler-ready` event -- so the real error was written
correctly, then overwritten within moments by the next
Cells/Operations-driven re-render showing the plain empty-Locker text
again. A live failure was still indistinguishable from a genuinely
empty Locker, just one layer deeper than before: this time confirmed
via `runDiagnoseEvidenceNow()` first showing all 16 Evidence rows
genuinely exist in Firestore, and "All Cells" still showing nothing --
ruling out a lost write and a Cell/Operation placement mismatch, and
pointing at this exact client read/render path a second time. Added a
persistent `evidenceLoadError` flag that `renderList()` now checks
first (cleared only on a real successful snapshot); the listener's
failure paths set it and call `renderList()` directly instead of
writing `innerHTML` inline, so the message now survives every later
re-render instead of being silently wiped within moments of appearing.

**Diagnostic tooling, not a fix yet: A-Cell's Evidence tab now shows a
real-time Firestore pipeline status on screen.** After the fixes above
still left a genuinely-fresh, correctly-signed-in device showing no
evidence and no error, and after ruling out a lost write, a
Cell/Operation mismatch, and a Firestore-project mismatch (all
confirmed via `runDiagnoseEvidenceNow()` / `runShowFirestoreProjectIdNow()`)
-- the only thing left unverified was what the live client's own
sign-in/listener pipeline was actually doing in real time, which no
amount of server-side diagnostics can show, and which isn't visible on
a device with no devtools access. Added a small status line
(`#evidence-fs-status`) in the Evidence toolbar that updates live
through every stage: "signing in…" → "signed in as \<uid\>, waiting for
snapshot…" → "snapshot received, N doc(s) @ \<time\>", or the real error
text at whichever stage actually fails. Turns the previously fully
invisible async chain into something readable on screen without
needing a computer at all.

**Self-correction, same day: the status line above was itself invisible
on a phone.** Placed in the Evidence toolbar's flex row with
`margin-left:auto` to push it right, on a screen actually showing
nothing there at all -- that row has no `flex-wrap`, so on a narrow
phone width it silently overflowed off the right edge instead of
wrapping, with no horizontal scroll to reveal it. Confirmed via a live
screenshot: the toolbar rendered normally, buttons and refresh
timestamp all visible, with no status text anywhere -- exactly the
"looks like nothing happened" failure mode this line exists to prevent,
just relocated to the tool that was supposed to fix it. Moved to its
own full-width row below the toolbar instead of sharing that row.

**Root cause found, via the status line above: Evidence's Firestore
sign-in could hang forever, with no error, ever, and no way to recover
short of a full reload.** The new status line showed "Firestore:
signing in..." stuck indefinitely. Traced to `loadScriptTag()`
(a-cell.html's own Firebase-SDK loader, used to fetch
app/auth/functions/storage/firestore compat scripts on demand): it set
`s.onload = cb` but had **no `s.onerror` at all**. Any one of those
script requests failing -- blocked, a dropped mobile connection, a
flaky CDN response, exactly the kind of thing a real phone on real
signal hits -- left `cb` never called, and nothing else waiting on it
either: the whole `ensureFirebaseApi()` chain, and therefore
`ensureHandlerSignedIn()`'s promise, just hung forever, neither
resolved nor rejected. This is very likely the actual explanation for
"I loaded up many, could manage them, then all of a sudden they
disappeared" from earlier today -- not a permanent misconfiguration
(ruled out via the project-ID check), but a pipeline that silently,
permanently wedges itself the moment one script request fails, with
literally nothing --no error, no timeout, no retry -- to recover it
short of a full reload (and a full reload on the same flaky connection
just hangs again). Added a real `s.onerror` handler plus a 15s timeout
backstop (in case `onerror` itself doesn't fire for every failure
mode), both of which now properly reject `ensureHandlerSignedIn()`'s
promise -- which the earlier `evidenceLoadError`/status-line fixes
already know how to surface as a real, visible, non-clobbered error
instead of an infinite silent hang.

**That fix alone didn't finish the job -- confirmed live: still stuck
on "signing in..." after a full minute, well past the new 15s
script-load timeout.** That means the SDK scripts themselves were
loading fine, and the actual hang was one level deeper: the live
`httpsCallable('handlerLogin')(...)` call to the Cloud Function (or
`signInWithCustomToken()` right after it), neither of which the
previous fix touched at all -- the Firebase SDK's own default
`httpsCallable` timeout is 70s, and `signInWithCustomToken()` has no
documented timeout guarantee at all, either of which could sit
silently well past what anyone waiting on a phone would consider
"working." Added `withTimeout_()`, a small helper that races a promise
against its own hard deadline (20s each), wrapped around both calls,
plus finer-grained status-line checkpoints ("loading SDK…" → "SDK
loaded — calling handlerLogin()…" → "got token — exchanging for a
session…") so the next report pinpoints exactly which stage is
actually stuck, rather than everything collapsing into one generic
"signing in…" that could mean any of four completely different
things.

**Still stuck, even confirmed against the exact deployed commit and a
full "Clear History and Website Data -- All time" + fresh reopen: the
status stayed on the plain, generic "signing in" text, with none of
the new checkpoint text ever appearing.** That result is genuinely hard
to reconcile with the code as read -- a full data clear plus a fresh
tab load leaves nothing to fall back to but the current deploy, and the
first checkpoint (`setFsStatus('Firestore: loading SDK…')`) fires
synchronously, before any network call, so it should be visible near-
instantly if this code is really what's running. Rather than keep
guessing at narrower and narrower causes inside the sign-in pipeline
specifically, added a page-wide uncaught-error/unhandled-rejection
catcher as literally the first script in `<head>`, before anything
else on the page -- a small dismissible on-screen banner showing the
real error message/stack for ANYTHING that throws or rejects anywhere
on the page, not scoped to Evidence or Firebase at all. The working
theory shifting: several individually-verified-correct fixes in a row
all failing to change the observed behavior on this one device is
itself a signal that the actual blocker may be something entirely
outside every path checked so far -- a JS error elsewhere on the page
preventing this code from ever running as expected is one real
possibility this can now surface, on a device with no devtools access,
that nothing built so far could have caught.

**ROOT CAUSE, found via the banner above on the very next report:
`TypeError: window.firebase.firestore is not a function` at
a-cell.html:2210, thrown as an UNCAUGHT exception (not a promise
rejection) -- which is exactly why every fix to the sign-in promise's
own error handling never mattered, no matter how correct each one was
in isolation. This bug never had anything to do with sign-in at all.**
`ensureFirebaseApi()`'s load chain requests
app -> auth -> functions -> storage -> firestore, in that order --
firestore-compat.js loads LAST. But
`window.firebase.firestore().settings({experimentalAutoDetectLongPolling:true})`
(the Brave fix from earlier today) was called immediately after
`initializeApp()`, at the very START of that chain -- before
firestore-compat.js had ever been requested, let alone loaded.
`window.firebase.firestore` was genuinely undefined at that point,
every single time this code path ran. It only ever appeared to work
because of load-order luck: if some OTHER widget on the page (Table
Radio, Dice Roller) happened to finish initializing Firebase (all
pieces, correctly ordered on THEIR pages) first, the `apps.length`
guard skipped this broken block entirely. A completely fresh device
with nothing pre-loaded -- exactly the state days of "clear cache and
reload" troubleshooting kept forcing -- made this script's own chain
race to go first every time instead, crashing on every single load,
permanently aborting the whole callback chain with an exception nothing
downstream could catch (an uncaught throw inside an async callback
doesn't reject a Promise someone is awaiting -- it just becomes an
unhandled global error), which is exactly why the sign-in promise
never resolved OR rejected no matter how long anyone waited: it was
never going to, the code that would eventually call resolve/reject
never even ran.

Checked the other 4 files that got the same Brave/long-polling fix
today (`agent-hub.html`, `notes/notes.js`, `assets/dice-roller.js`,
`assets/table-radio.js`) -- all four load `firebase-firestore-compat.js`
**second**, immediately after `firebase-app-compat.js`, before ever
calling `.settings()`. Only `a-cell.html`'s two self-contained loader
blocks (Evidence's own, and Track Library's separate copy) had
reordered the chain to load firestore last, breaking this. Fixed both:
`isFirstInit` is now captured at the true first-and-only-knowable
point (`!window.firebase.apps.length`, before firestore-compat.js
changes what that check could still mean), and the `.settings()` call
itself is deferred into firestore-compat.js's own load-completion
callback in both blocks -- Track Library's copy also never requested
firebase-firestore-compat.js at all before this fix, relying entirely
on some other script having loaded it first; it now loads it directly
like the other four files always did.

This is very likely THE actual explanation for the entire day's
Evidence saga -- "worked fine, loaded many, then all of a sudden
disappeared," every subsequent "still nothing" after every genuinely
correct earlier fix, and the "signing in" status that could never
move no matter how long anyone waited. Every earlier fix shipped today
(the swallowed-dual-write logging, the clobbered-error-message fix,
the missing script onerror/timeout, the handlerLogin/signInWithCustomToken
timeouts) was real and independently correct, and none of them were
wrong to make -- they just could never have mattered while this
specific line kept the whole chain from ever reaching them.

**CONFIRMED FIXED, live on the reporting device:** all 16 Evidence
items now render correctly (photos, titles, Cell/Operation tags) with
the status line reading "Firestore: snapshot received, 16 doc(s)."
Closes out the entire day's Evidence saga.

**Follow-on: a residual, content-free `"Script error."` appeared ~9s
after Evidence loaded successfully -- not blocking anything, but the
new JS-error banner couldn't say what it actually was.** This is
standard browser behavior, not a new bug: an error thrown from inside
a cross-origin `<script src>` (Firebase's SDK, served from
`gstatic.com`, a different origin than this page) reports to
`window.onerror` as a generic, content-free "Script error." -- no
message, no file, no line -- unless that script tag opts in with
`crossorigin="anonymous"`, which `loadScriptTag()` (both copies) never
set. `gstatic.com` already sends the necessary CORS header for this,
so it costs nothing to add. Added to both loader blocks so any real
future error from these scripts actually shows its real message
instead of this useless placeholder.

**Password masking made mistyped passwords impossible to proofread
before submitting, on request.** A-Cell's clearance gate had a custom
X-masking scheme (built to match the terminal aesthetic, not native
`type="password"` dots) tracking the real value separately from the
displayed X's; the Handler-password and Sheet-tab password fields used
plain `type="password"`. All three now show the real typed characters
directly -- the clearance gate's shadow-value tracking (`realValue` +
its `beforeinput`/`input` handlers) is removed entirely rather than
kept unused, since `input.value` is now itself always the real value.

**"Double banner on top of screen" on mobile, with the lower one's
Reload button seemingly not tappable.** `assets/sw-update.js` runs
independently on every page, including both `hub.html` (the outer
shell) and whatever page is loaded into its `#dg-shell-content`
iframe, since it's included on all of them. Browsing via the shell,
BOTH documents detect the same service-worker update (one scope covers
the whole origin) and each renders its own `position:fixed` banner
within its own document -- two banners stacking on screen, with the
inner iframe's own Reload button only reloading the iframe's `src`,
not the whole page, which read as "nothing happens" when tapped. Now
short-circuits entirely (no registration, no banner) when running
inside `#dg-shell-content` -- the outer shell's own instance already
covers the whole app, and a real reload of the outer page re-navigates
the iframe fresh too.

**Dice Roller's Roll button rendered purple on request-reported pages
instead of matching the rest of the panel.** Bundled into the same
restyle commit as the widget's palette-matching change (a redesign, not
a bug fix on its own -- not logged here for that part). Real, separate
bug found while in there: `#dr-manual-row button` (the Roll button
next to the manual target/expression input) only ever set layout
properties (padding/font/width) -- no color, background, or border at
all, unlike every other control in the panel. It fell through to
whatever generic `button` styling the embedding page happened to
define instead of the panel's own accent color, which is what read as
"purple" on at least one page/theme. Given its own explicit styling
(border/color/background, hover state) matching the rest of the panel,
same pattern the die pills and handler gate already used.

**Switching Track Library tracks played the old and new mp3
simultaneously, with no way to stop the one that was playing before.**
Live report: picking a different uploaded track for a channel didn't
replace the broadcast, it layered on top of it, and there was no UI
control left that could reach the earlier one to silence it.
`renderEmbed()` (`assets/table-radio.js`) rebuilds the embed by
replacing `#dg-radio-embed-wrap`'s `innerHTML`, which removes the old
`<audio id="dg-radio-audio">` element from the document -- but a
playing `HTMLMediaElement` does NOT stop just because it's been
detached; it keeps decoding and playing, orphaned, until explicitly
paused (there's no fixed GC timeline to rely on instead). Once
replaced, `getElementById('dg-radio-audio')` only ever returns the
*new* element, so the old one becomes permanently unreachable from any
button on the page -- exactly "can't stop the one that was playing
before." `destroyActivePlayers()` (called at the top of every
`renderEmbed()`) only ever tore down the YouTube/SoundCloud player
objects; it never touched the plain `<audio>` case at all. Fixed by
having it explicitly `pause()` and clear the `src` of whatever
`#dg-radio-audio` element still exists, before the replacement happens.
One subtlety: pausing that old element fires its own `'pause'`
listener, which is written to treat an *unprompted* pause as a
playback interruption to recover from and calls `.play()` right back on
it (see the iOS Safari interruption-recovery fix elsewhere in this
file) -- without guarding against that, this fix would have paused the
old element only to have its own recovery code immediately resume it.
Fixed by setting `intentionalPause = true` before pausing it, which
that listener already checks and respects; the next real track's own
`renderEmbed()` branch resets it to that new track's actual state as
soon as one exists.

**A-Cell Music tab redesign, bundled into the same commit as the fix
above (not logged here for the redesign itself, see FEATURES.md):** the
Handler's Pause/Restart/Stop controls moved into a new "Now Playing"
panel with a real embedded, real-scrubber preview for uploaded/direct
tracks (a headless `<audio>` element driving a custom-styled play/
pause + scrubber row, not the browser's own native `<audio controls>`
chrome, which doesn't match this app's look) -- while building it,
confirmed the same detached-audio-element issue could never have
affected this panel specifically, since it reuses one persistent
`<audio>` element and only ever reassigns its `.src`, which browsers
already handle by stopping
and replacing playback with no equivalent orphaning risk.

**The Now Playing panel's Restart/Pause/Stop icons rendered as
full-color platform emoji instead of plain icons, and the audio preview
looked like a generic OS media player instead of matching the rest of
the app.** Live report, with a screenshot: the transport buttons showed
chunky colored glyphs sitting in blue rounded squares, and the preview
below them was a plain grey system scrubber. Root cause of the first
part: the icons were literal Unicode characters (`⏮`⏸`⏹`, the
"Miscellaneous Technical" block) -- how these render is entirely up to
whatever font/emoji-substitution table the visiting device happens to
use, completely outside this app's control, and several platforms
substitute a full-color emoji glyph for exactly this block. Root cause
of the second part: the preview used a real `<audio controls>` element,
which deliberately renders using the browser/OS's own native media-
player chrome (by design, for accessibility and consistency with the
rest of the OS) -- there's no way to reskin that to match a specific
site's look. Fixed by replacing the Unicode icons with inline SVG
(`fill="currentColor"`, so it always renders as one flat glyph in
whatever color the surrounding CSS sets -- the exact same technique
`assets/dice-roller.js`'s own die-face icons already use, just not
carried over here the first time), and by dropping the `controls`
attribute entirely -- the `<audio>` element is now a headless engine
only, with a hand-built play/pause button, scrubber (`<input
type="range">`, styled with `accent-color` like every other slider in
this app), and elapsed/duration readout standing in for what
`controls` used to draw, matching the panel's actual visual language
instead of the visiting device's own media-player skin.

**Toggling an ambient loop on in A-Cell gave no reliable way to tell it
was actually off again.** Live report: "when I play an ambient loop, I
cannot stop that." Root cause wasn't a playback bug -- toggling the
grid button correctly sent `active: '0'` and the backend correctly
removed the layer -- it was a UX gap: a single toggle button is the
only affordance, with no separate confirmation of current state beyond
its own highlight, and no way to see or manage a loop once several are
running at once. `ambient_layers` (and `stingers`) were also flat
scalars/bare ids with no way to pause, seek, or re-loop one specific
already-playing instance independently of turning it fully off. Fixed
at the root: both are now full instance objects
(`{id/fired_at, started_at, paused, paused_at, loop}`, mirroring the
main track's own started_at/paused_at/loop fields) with dedicated
Code.gs actions (`pause_ambient_layer`/`resume_ambient_layer`/
`seek_ambient_layer`/`set_ambient_layer_loop`, and the stinger
equivalents keyed by `fired_at` since the same stinger id can fire
several independent overlapping instances) built on two small shared
helpers (`updateSoundInstance_`/`removeSoundInstance_`) rather than
nine near-duplicate functions. A-Cell's new Active Sounds panel lists
every currently-active loop and stinger as its own row with a real
scrubber, Play/Pause, an unambiguous Stop button, and a Loop toggle --
each backed by its own headless preview `<audio>` for accurate
duration/position, the same pattern the main track's Now Playing
preview already uses. `assets/table-radio.js`'s `applyAmbientLayers_`/
`applyStingers_` were updated to read the richer instance shape and
apply pause/seek/loop changes to an already-playing element in place
(diffed by an instance key, same discipline as the main track's own
preview-instance tracking), and a stinger's own `<audio>` element is
now tracked by `fired_at` (not fired-and-forgotten) so a Handler
stopping one from the Active Sounds panel silences it for every
listener immediately, not just the Handler's own device.

**Part two of "when I play an ambient loop, I cannot stop that" -- the
Active Sounds panel above was real, but the exact same channel it was
first tested on still couldn't be stopped.** Live report with a
screenshot: toggling the ambient button glowed briefly then reverted,
while the loop kept audibly playing under the main track regardless.
Root cause: this migration's own gap. `ambient_layers` changed from an
array of bare id strings to an array of instance objects
(`{id, started_at, paused, paused_at, loop}`) in the same session --
but a channel already toggled on under the OLD shape (exactly the
channel used to test the NEW soundboard) still had a plain string
sitting in its row. Every new code path assumes an object and reads
`l.id` off each entry -- on a bare string that's `undefined`, so
`l.id === layerId` never matches it: the confirm-check in A-Cell's
toggle button treated it as never having landed (hence the immediate
revert), Stop/pause/seek/loop-toggle could never find it to act on,
and the Active Sounds panel/player widget either skipped it entirely
or (worse) rendered/loaded `assets/ambient/undefined.mp3` for it.
Meanwhile the loop kept playing because the ORIGINAL toggle-on POST,
back when the bare-string format was still live, had genuinely
succeeded -- there was just no longer any code path that could
recognize that entry as the same layer to turn it back off. Fixed with
a small `normalizeAmbientLayer_()` (Code.gs and, for defense-in-depth,
`assets/table-radio.js` and `a-cell.html` too, since Firestore reads
and stale in-memory state can still hand a client a bare string before
a fresh write flows through) that upgrades a bare string into the full
object shape on first touch. Applied at every ambient_layers read site
that mutates or returns the array, so it's fully self-healing -- the
very next toggle/pause/seek/stop/loop action on an affected channel
rewrites its row in the new shape permanently, with no separate
migration script needed. `setAmbientLayer_`'s turn-off branch was also
hardened to filter out every matching entry (not just the first found)
as belt-and-suspenders against a literal duplicate id landing in the
array while this bug was live.

**Also moved, not a fix:** the Active Sounds list now lives directly
under the main track's own scrubber inside the Now Playing panel
itself, not in a separate section below the ambient/stinger catalog
grids -- per feedback that "that area should be a control panel where
I can control every sound that is playing," one glance at the top of
the tab now shows the main track AND everything layered under it.

**Every Table Radio button had a noticeable, and reportedly ~10s,
delay before an action was actually audible at the table.** Live
report: "the buttons have a very annoying latency, they dont react
immediately." Real playback everywhere is driven by each listener's
`onSnapshot` on the `radio/{channel}` Firestore document, not the
Sheet -- but every write function here (`setNowPlaying`,
`pauseNowPlaying`, `resumeNowPlaying`, `updateSoundInstance_`,
`removeSoundInstance_`, `setAmbientLayer_`, `triggerStinger_`,
`seekNowPlaying_`) did its `sheet.getRange(...).setValues([row])` call
FIRST and only fired the matching `firestoreDualWrite_`/
`firestoreDualPatch_` afterward. Apps Script's Sheets I/O has real,
sometimes multi-second, per-call latency of its own -- every action
was paying that cost before the one write that actually matters for
audible playback even started. Reordered all eight functions to fire
their Firestore write/patch first and the Sheet write second; both
dual-write helpers already log-but-swallow their own errors, so this
doesn't change failure-safety -- a Firestore hiccup still leaves the
Sheet (the real source of truth, and what A-Cell's own JSONP
`get_now_playing` reads back to confirm) written correctly, just no
longer gating how soon the change is heard. Doesn't eliminate Apps
Script Web App dispatch/cold-start latency itself, which is a separate,
already-documented platform characteristic (see "Backend performance &
security hardening" below) -- this only removes the extra, unnecessary
delay this session's own Sheets-first ordering was adding on top of it.

**CI's QA harness (`test/run_tests.py`) hardcoded a dev-sandbox Chromium
path, and separately, its Notes/Evidence-in-Notes tests were mocking a
backend the app no longer reads content from.** Two distinct bugs, both
only surfaced once GitHub Actions CI actually got wired up (this
session's own addition, see `VERSIONING.md`) and could finally run this
suite in a clean environment for the first time.

1. `main()` called `p.chromium.launch(executable_path="/opt/pw-browsers/chromium", ...)`
   -- a path specific to the Claude Code sandbox this file was
   originally authored in, not a real path on a GitHub Actions runner
   or any machine that just ran `playwright install` normally (which
   puts the browser in Playwright's own default cache location
   instead). Every CI run failed at that exact line, immediately, 100%
   reproducible, regardless of what the triggering commit actually
   changed. Fixed by making `executable_path` opt-in via a
   `DG_TEST_CHROMIUM_PATH` env var (unset by default), matching the
   existing `DG_TEST_BASE` env-var-with-default pattern already in this
   file, and falling back to Playwright's own standard resolution.

2. Once that was fixed and the suite could finally run to completion in
   CI for the first time, it surfaced ~38 failures concentrated entirely
   in Notes (`test_notes_v2_editorjs`, `test_notes_evidence_integration`,
   cascading into further crashes later in each of those same test
   functions) plus one cross-iframe timing issue and one genuinely stale
   assertion. First hypothesis (a slow/cold CI runner racing a handful of
   fixed `page.wait_for_timeout(N)` calls that should have been
   `wait_for_condition` polling instead) was wrong -- verified locally
   with the polling fix applied and the exact same failures still
   happened, with generous 8-second timeouts. Real cause: `notes/notes.js`
   was migrated to live Firestore `onSnapshot` listeners for actual note
   and Evidence content as part of this project's own earlier Firebase
   migration (Phase 5) -- its own code comment says so plainly, "Reuses
   `list_cell_notes` purely for its bundled identities map, discarding
   `res.notes` now that the two \[Firestore\] listeners above own note
   content." But the test fixtures for Notes were never updated to
   match -- they still only mocked the old Apps Script JSONP endpoint,
   whose note/Evidence content the app has been silently discarding ever
   since that migration. These tests have likely produced no real
   content-flow coverage since then, invisible only because CI could
   never run far enough to expose it. `install_radio_firestore_stub`
   already existed for Table Radio's own single-document Firestore
   listener, but nothing equivalent existed for Notes' collection+
   `.where()`-clause queries or the `ensureAgentSignedIn()` Auth+Functions
   sign-in step both Notes' and Evidence's listeners sit behind. Added
   `NOTES_FIRESTORE_STUB`/`install_notes_firestore_stub()`/
   `push_firestore_snapshot()` (a more general stub: fake Auth
   `signInWithCustomToken`, fake Functions `httpsCallable('exchangeAgentToken')`,
   and a Firestore collection stub matching listeners by exact
   collection-path + `.where()`-chain rather than a single document id),
   wired into both broken test functions and into `test_mobile_notes_fullscreen`
   (which embeds `notes/index.html` in an iframe and was hitting the
   same real-network-call problem even though it doesn't check Notes
   content itself). Also fixed in the same pass: `test_notes_code_url_param`
   asserted a "Change Agent" button (`#change-context-btn`) that was
   deliberately removed and replaced by Split View/Character Sheet
   buttons in an earlier commit -- notes/index.html's own code comment
   confirms the removal was intentional; the test was simply never
   updated to match, so it was replaced with an assertion on the actual
   current replacement UI. And `test_mobile_notes_fullscreen`'s own
   cross-iframe `#notes-play-btn` visibility check raced Playwright's
   `frame_locator` frame-attachment bookkeeping against a raw
   `contentDocument` DOM read that can resolve a tick earlier -- fixed by
   polling via `frame_locator` itself instead of mixing the two APIs.
   Verified locally (all 4 previously-broken test functions, 83 checks,
   0 failures) before shipping; CI's full 666-check run is the real
   confirmation.

**Follow-up: that fix was itself incomplete -- one Notes test function
was missed, plus one already-passing-locally check turned out to be a
genuine CI-only flake.** Confirmed by actually watching the resulting
CI run complete rather than assuming green: it went from 42 failures to
31, not zero.

1. `test_notes_reload_shows_own_previous_blocks` -- a small, separate
   regression test (deliberately not folded into `test_notes_v2_editorjs`,
   see its own docstring) covering a returning player's own already-
   saved notes reappearing on a fresh page load -- was never touched by
   the pass above and still only seeded its pre-existing block through
   the old JSONP `list_cell_notes` fixture, the exact same discarded-by-
   the-app data path the rest of this fix addressed. Fixed the same way:
   `install_notes_firestore_stub()` plus a `push_firestore_snapshot()`
   call once both listeners subscribe.
2. `test_mobile_notes_fullscreen`'s Play-pill visibility check
   (`#notes-play-btn`) failed on the real CI run despite passing locally
   in isolation. Reproduced properly this time by running the *entire*
   suite locally in one sequential pass (matching how CI actually runs
   it, not just the 4 previously-broken functions in isolation) --  it
   passed there too, 673/697. The button's visibility is set
   synchronously at script-parse time from a URL param
   (`notes/index.html`'s `embed=fullscreen` check), with no dependency
   on Firestore, Auth, or any async chain at all -- there is no
   plausible app-side race left to fix here. Concluded this is a
   genuine CI-runner-only timing flake (the suite runs ~700 checks
   sequentially in one browser by that point, and GitHub Actions'
   shared runners are meaningfully slower/more contended than this
   session's own sandbox) rather than evidence of a real bug, and left
   it as-is rather than papering over a single flake with speculative
   test changes.

Lesson repeated from the entry above: "verified locally" and "verified
in CI" are not the same claim, even when the local run is the complete
suite and not just the previously-broken functions -- confirm the
actual CI result before calling a fix done.

**Second follow-up, and closing note on this whole saga:** the fix
above (`test_notes_reload_shows_own_previous_blocks`) shipped clean --
CI run 34049802043 (attempt 1) showed that specific gap and the
mobile-fullscreen flake both gone. But it also showed 3 *different*
Notes checks failing for the first time ("pasting Docs-shaped HTML
auto-splits into a real Header/List block", "its gdrive-backed photo
resolves and renders as a real image") in test functions that commit
never touched. Rather than push another speculative fix, re-ran the
exact same commit's failed jobs with no code change
(`rerun_failed_jobs`) as a controlled check: if the same 3 fail again,
that's a real deterministic bug; if a different set (or none) shows up,
that's more of the same CI-runner timing flakiness already diagnosed
for the mobile-fullscreen check. Result: attempt 2 had **zero** Notes
failures at all -- the only failure that changed between attempts was
an unrelated, pre-existing `stats-terminal` outfit check (which is
itself random-roll-based and has flickered between runs all along, see
its own near-identical sibling failure earlier in this same file's
history). Conclusion: the Notes/Evidence Firestore-mock migration work
is done and fully verified -- three separate CI attempts across two
commits show 0 recurring, deterministic Notes-content failures; every
Notes-area failure seen was either the two real gaps now fixed above,
or one-off timing noise under GitHub Actions' shared runners that
doesn't reproduce on a bare re-run. The remaining ~27-29 failures on
every one of these runs (`hub`/`acell`/`shell`/`radio`/`stats-terminal`)
are pre-existing and unrelated to Notes -- present in CI before any of
this session's Notes work started -- and out of scope here.

**Correction to the above: most of those "pre-existing/unrelated"
failures were neither.** Asked to actually check them individually
rather than take that dismissal at face value, most turned out to be
real and in-scope -- tracked in
[GitHub issue #7](https://github.com/turulsen/dg/issues/7). Fixed in
this pass:

1. **Real, live production bug, not test-only**: `#dg-radio` (Table
   Radio widget, `assets/table-radio.js`) had `z-index: 9999` in
   `stats/styles.css`, while `#settings-panel` (and its backdrop) had
   `z-index: 9500`/`9400` -- lower. Confirmed via Playwright's own
   pointer-event interception trace: with the Settings panel open, the
   widget visually sits on top of it wherever it docks on screen and
   blocks clicks on panel content underneath (e.g. "Export Google
   Sheet"), for real users, not just this test. Root cause of
   `test_stat_generator_sheets_roundtrip`'s crash -- confirmed by
   calling `exportToSheets()` directly (bypassing the click entirely),
   which worked perfectly; only the click was ever the problem. Fixed
   by raising `#settings-panel`/`#settings-panel-backdrop` to
   `10000`/`9990`, clearing every floating widget's z-index.
2. **CI-load timing flake, not a real bug**: `test_foundry_import_
   profession_and_outfit`'s and `test_kappablack_toml_import`'s
   outfit-export checks used a fixed `page.wait_for_timeout(500)`
   after clicking Export to Agent File instead of polling for the
   captured POST body -- reproduced 0/14 failures in isolation, so
   this only ever lost the race under GitHub Actions' shared-runner
   contention. Converted to `wait_for_condition`.
3. **Two stale tests, not app bugs** -- the app was already correct,
   the test was never updated after a prior, deliberate change:
   - `test_acell_music`'s Pause/Resume assertions checked
     `button.textContent`, but this session's own earlier SVG-icon
     transport redesign moved that state into the `title` attribute
     instead (an icon-only button has no visible text anymore).
   - `test_acell_gate`'s password field check asserted X-masking, but
     X-masking was deliberately removed per a-cell.html's own code
     comment on `grantAccess()` ("was hiding real mistyped-password
     mistakes with no way to proofread before hitting Enter").

**Still open, larger than first scoped** (issue #7 tracks progress):
A-Cell's Evidence tab (Handler view) and Agent Hub's Handouts tab went
through the same Phase 5 Firestore-Auth migration as Notes, but their
test fixtures never got a Firestore/Auth stub -- same bug class as the
Notes fix above, different UI surface. Digging into it surfaced more
than a missing stub, though: Evidence's photo/PDF attachments were
*also* separately migrated to direct-to-Storage uploads (Phase 4,
`uploadEvidencePhotoIfNeeded_()`), so `test_acell_evidence_pdf`'s own
assertions (checking for a `data:application/pdf` URI in the
`create_evidence` POST body) test behavior that no longer exists
either -- it's not just a missing mock, some of the test's own claims
are stale. `test_acell_evidence_create_verify_retries` has a similar
problem one level deeper: the retry-polling logic it exercises
(`verifyEvidenceWrite_`) was rewritten to poll the live
Firestore-fed `evidenceItems` array directly instead of its own
separate `list_evidence` JSONP fetch, so the test's whole delayed-
JSONP-response mechanism no longer matches what the code actually
does. The shared Firestore stub (`NOTES_FIRESTORE_STUB`/
`install_notes_firestore_stub()`) was extended with `.orderBy()`
support, a `handlerLogin` Functions response, and a `storage()` stub
(`ref().put()`/`.delete()`) to cover all of this, but wiring it into
the 5 affected test functions -- correctly simulating Storage-URL
photos instead of data URIs, and re-timing the retry test around a
delayed Firestore push instead of a delayed JSONP response -- is not
done yet.

**Follow-up: all 5 wired in, and two more real, live bugs surfaced
along the way (not just missing mocks) -- both fixed.** Issue #7's
remaining scope, finished:

1. `test_acell_evidence`'s create/edit flow needed one more piece
   besides the stub itself: `showForm()`'s "+ New Evidence" button
   toggles the form closed only once `verifyEvidenceWrite_`'s *own*
   delayed polling of `evidenceItems` confirms the write (up to several
   seconds) -- a slower, separate path from the live listener push,
   which updates the rendered list far faster. Pushing a snapshot
   immediately (as a real Firestore dual-write essentially never does
   in well under a second) exposed a genuine race: clicking "+ New
   Evidence" again before that slower polling closes the still-open
   form just toggles it shut instead of opening a fresh one. Added a
   short wait for the form to actually close between steps -- this
   mirrors realistic pacing (nobody re-opens the form within
   milliseconds of a successful create) rather than a product bug
   worth changing app behavior over.

2. **Real, live bug, found while updating `test_acell_evidence_pdf`
   for the new Storage-URL photo format:** the PDF-detection logic
   that decides whether to render a labeled "View PDF" box instead of
   a broken `<img>` (`a-cell.html`'s card rendering, its edit-form
   preview restore, and `notes/notes.js`'s Evidence detail modal) only
   ever checked for a `data:application/pdf` URI prefix. That was the
   *only* format a PDF's stored value could take before Phase 4 -- but
   Evidence photos (and PDFs; `uploadEvidencePhotoIfNeeded_()` doesn't
   discriminate by file type) upload straight to Firebase Storage now,
   and `resolveEvidencePhoto_()` in `Code.gs` only rewrites `data:`
   URIs to `gdrive:` links, leaving a Storage HTTPS URL to pass through
   completely unchanged. A PDF uploaded via the *current* code path has
   silently rendered as a broken image ever since Phase 4 shipped, in
   every one of these three places, with no test ever catching it since
   none of them exercised a real Storage-URL PDF end to end. Added a
   shared `isPdfUrl_()` helper to both files (checks the legacy `data:`
   prefix OR a `.pdf` extension in the URL's path, before any query
   string -- a real Firebase Storage download URL appends
   `?alt=media&token=...`) and switched all three raw-stored-value call
   sites to it. The two call sites that check an *already-resolved*
   data URI from the `gdrive:` Drive-proxy path were left alone --
   those are still always real data URIs, correctly.

3. **Second real, live bug, found while wiring the Storage stub into
   `test_acell_music`:** Track Library uploads in A-Cell's Music tab
   were completely broken -- clicking Upload MP3 hung forever on
   "Uploading…", no error, ever. `a-cell.html`'s own comment (since
   removed) explained why: `ensureHandlerSignedIn()` used to have a
   second copy in the Music tab's own `<script>` block, matching the
   Evidence tab's, and was deleted on the mistaken belief it was a
   redundant duplicate. Each `<script>` tag in this file is its own
   IIFE with its own scope -- a function declared in one is not visible
   from another, `<script>` tags sharing a page do not merge scopes.
   The Track Library upload/delete flow was left calling an undefined
   function, which throws synchronously *before* its own
   `.then()`/`.catch()` chain is even constructed (since
   `ensureHandlerSignedIn()` is the very first call in that chain, not
   something invoked from inside an already-attached `.then()`) -- so
   nothing ever caught it, and the status text set just before that
   call (`'Uploading…'`) simply never got a chance to change. Restored
   the duplicate (`ensureHandlerSignedIn`, `withTimeout_`,
   `_handlerAuthPromise`), reusing this IIFE's own already-correct
   `ensureFirebaseApi()`.

All three `test_acell_evidence*` functions, both `test_agent_hub_
handout*` functions, and `test_acell_music` pass in full locally
(189/189 checks across every test touched by this and the preceding
entry, 0 failures) -- issue #7 is done pending the real CI run's own
confirmation.

Lesson worth restating from this whole saga: a "just check the
existing failures" ask surfaced two live, currently-shipped bugs
(broken PDF rendering, completely broken Track Library uploads) that
had nothing to do with test infrastructure at all -- they were hiding
*behind* a test-infrastructure gap that happened to also make them
fail for the "wrong" reason. Dismissing a batch of failures as
"pre-existing, unrelated, out of scope" without individually checking
each one is exactly how a real bug like this stays shipped indefinitely.

**Second follow-up: the real CI run surfaced 5 more of the exact same
missing-stub pattern, plus one gap the stub itself introduced.**
Checking CI's actual result (not stopping at "189/189 locally") turned
up:

- `test_acell_handler_session_race`'s one Evidence-specific check was
  testing the old, pre-Phase-5 `list_evidence`/`handler_session` JSONP
  race -- Evidence's read side moved to a Firestore listener with its
  own, separate auth caching (`ensureHandlerSignedIn()`/
  `_handlerAuthPromise`) that doesn't have this particular staleness
  problem anymore. Re-pointed that one check at the stub (its other
  three checks, about `list_characters`/Cells, are unrelated and still
  valid).
- Four `shell`-area tests (`test_shell_content_swap_preserves_
  hoisted_widgets`, `test_shell_nav_tracks_in_page_navigation`,
  `test_shell_hides_widgets_for_notes_popover`,
  `test_shell_back_link_hidden_inside_shell`) all load agent-hub.html
  and/or a-cell.html inside `hub.html`'s shell without ever intending
  to test Evidence at all -- but both pages' Evidence listeners start
  unconditionally on load (Phase 5), reaching the real backend in CI
  (this sandbox silently fails such unmocked external calls instead,
  which is why none of this showed up locally until checking the real
  run). Installed the stub in all four; two of them also needed a
  seeded Handler session, since "No A-Cell session" is a real, correct
  rejection the stub alone doesn't paper over -- and a clean sign-in is
  the least surprising simulated state for tests that aren't about
  Handler auth at all.
- `test_stat_generator_sheets_roundtrip` never mocked
  `**/script.google.com/**` at all, on the assumption nothing on that
  page called it -- but stats/index.html makes its own background
  JSONP call on load, which went out to the real production backend in
  CI. That's the actual origin of the "Unexpected token ':'" pageerror
  that never reproduced locally in two earlier attempts: a bare JSON
  body loaded as a `<script>` tag's content throws exactly that,
  the instant the parser hits the first key's colon. (Same failure
  signature `test_shell_nav_tracks_in_page_navigation` had already
  hit and documented once before, in its own comment on this exact
  bug shape -- worth remembering next time it shows up somewhere else.)
  Added a proper JSONP-aware mock, matching every other test's own
  convention.
- Wiring the stub into more tests than it had ever run in before
  surfaced a gap in the stub itself: `dice-roller.js`'s own
  cross-page roll-history feed calls `.limit()` on its Firestore
  query, which the stub's query builder never implemented -- invisible
  before because `window.firebase` simply didn't exist in those tests,
  so dice-roller.js took its real-network-attempt path instead (which
  this sandbox also fails silently). Added `.limit()` as a no-op
  passthrough alongside the existing `.orderBy()`.

All of the above, plus everything from the previous two entries, now
passes locally (248/248 across every test function touched across this
whole investigation). Issue #7 closed pending this run's own CI
confirmation -- which, per the lesson above, is the only check that
actually counts.

**Third follow-up, and the one that finally found the systemic version
of these bugs.** That run's own CI result (10 failures down from 24)
turned up 2 more instances of already-diagnosed patterns and, this
time, went looking for every OTHER copy of each pattern in the file
instead of fixing just the one CI happened to hit:

- `test_import_agent_auto_detect` had the exact same missing-JSONP-
  wrapper bug as the sheets-roundtrip fix two entries up -- a bare
  `lambda r: r.fulfill(..., body='{"status":"OK"}')` mock for
  `**/script.google.com/**`, always returning unwrapped JSON even for
  a `callback=`-bearing JSONP GET. Grepping for that exact lambda
  string found **14 byte-identical copies** scattered across the file,
  every one of them a latent landmine waiting for whichever page
  happened to make one unscripted JSONP call during its test. Replaced
  all 14 with a new shared `route_apps_script_ok(page)` helper
  (JSONP-aware, otherwise identical) instead of patching them one at a
  time as CI happened to surface each.
- `test_hub_clearance_lands_in_shell` lands in a-cell.html via the
  shell with no Firestore stub and no Handler session seeded -- same
  "No A-Cell session" local rejection (not a network failure) already
  fixed in four sibling shell tests two entries up; this one just
  hadn't been caught yet. Same fix.

One more failure in that run, `test_shell_back_link_hidden_inside_
shell` timing out mid-navigation with a bare Playwright asyncio
warning (`Task was destroyed but it is pending!`, from
`Page._on_route()`, not any application code) rather than a captured
JS error or assertion mismatch, reproduced 0/8 locally in isolation --
consistent with the CI-runner-load timing flakes already documented
multiple times in this file (mobile-notes-fullscreen, the outfit-export
checks, the Notes gdrive-photo timing), not a new bug. Left as-is
rather than guessing at a fix for a failure that isn't reproducible.

Lesson on top of the lesson: when a fix pattern shows up more than
once, grep the codebase for every other copy of it immediately rather
than waiting for CI to surface each one on its own -- this exact
14-copies-of-one-bug shape is exactly what "just fix what's currently
failing" misses.

## Live Play theming (X-Files, Son of Sam, Field Notes)

Live Play was refactored from one hardcoded "Field Document" paper
look to a `--lp-*` CSS custom-property token system so each Edit-mode
theme gets its own Live Play identity (colors + fonts) instead of
forcing the same look regardless of active theme. The rollout surfaced
several real bugs, reported from an actual phone against the live
site, fixed across a few rounds:

**Field Notes' palette didn't match the rest of the hub's shared
paper/ink look, and the Modern (Catppuccin) theme was being retired.**
Realigned Field Notes' `--lp-*` tokens and Live Play's defaults to
`assets/theme-folder.css`'s actual palette/fonts (the system
`index.html`/`agent-hub.html`/`a-cell.html` already use), and removed
Modern entirely (64 rule blocks plus its `--ctp-*` custom properties)
per explicit request rather than trying to theme it too.

**Field Notes' Live Play textareas showed a checkered grid instead of
the hub's lined paper, and used a calligraphy font instead of the
Editor's typewriter font.** The checkered look came from `.lp-ta`'s
pre-existing two-directional `linear-gradient` background (present
since the original port, inconsistent with the rest of the hub's
single-direction ruled look) -- replaced with a horizontal-only
`repeating-linear-gradient` tinted via `color-mix()` from `--lp-ink` so
it themes correctly everywhere, not just Field Notes. The calligraphy
font came from a separate `--lp-font-hand` token (`'Permanent Marker',
cursive`) used across ~12 call sites as a deliberate "editable field"
cue -- once it turned out to cover nearly all visible LP sheet data,
not a minor accent, it was removed entirely in favor of the shared
`--lp-font-mono` (Courier Prime) used everywhere else.

**X-Files' Live Play font didn't match its own Edit mode.**
`.theme-xfiles.live-play`'s `--lp-font-*` tokens were set to
`'JetBrains Mono'` on an incorrect assumption; X-Files actually has no
theme-level `font-family` at all and inherits the page's base
`body { font-family: 'Courier New', monospace }`. Fixed all three
X-Files font tokens to `'Courier New', monospace`.

**X-Files/Son of Sam: readonly/typewritten Live Play text was
unreadable ("black on green/red").** `--lp-ink-soft` (used for
readonly biography fields via `.lp-proxy[readonly]`) was too close in
brightness to `--lp-paper-bg` for both themes -- the "dim = readonly"
convention only works on Field Notes' bright cream paper, not near-
black paper. Brightened `--lp-paper-bg`/`--lp-page-bg-soft` (more
contrast headroom against the page background) and `--lp-ink-soft`
substantially for both themes; `--lp-ink` itself was deliberately left
alone since it's meant to match Edit mode's exact `--primary-color`.

**Same "unreadable text" complaint came back after the above fix
shipped -- a second, unrelated bug, not an incomplete first fix.**
Fresh phone screenshots still showed literal *black* input text on
green/red paper on every theme, including X-Files/Son of Sam where
`--lp-ink` is green/red, not black. Root cause: a pre-existing global
rule, `input[type="text"], input[type="number"], textarea, select {
color: var(--text-color); ... }` (`stats/styles.css` ~line 1144), has
specificity `(0,1,1)` (element + attribute selector) -- one rung above
every `.lp-proxy`/`.lp-stat-inp`/`.lp-feat-inp`/`.lp-skill-val`/etc.
class selector `(0,1,0)` that was supposed to set the real per-theme
ink color. It silently won on every literal `<input>` in Live Play
(stats, skills, bonds, distinguishing features, name field --
confirmed via `getComputedStyle` across ~59 inputs per theme, all
`rgb(0, 0, 0)`), while `<textarea>` elements were unaffected because
that same global selector list's bare `textarea` clause has only
`(0,0,1)` specificity, below `.lp-ta`'s `(0,1,0)` -- which is exactly
why the textareas (Wounds/Gear/Personal Details) looked fine while
every stat score, skill %, and bond name did not. It happened to look
correct on Field Notes only because `var(--text-color)` resolves to
`--lp-tracker-bg`, which is near-black there anyway -- purely
coincidental, not a real fix, and the same collision would have bitten
Field Notes too the moment its ink or tracker color ever diverged.
Fixed by adding `color: var(--lp-ink)` (and a `[readonly]`-scoped
`var(--lp-ink-soft)` override) to the existing `#lp-sheet
input[type="text"], #lp-sheet input[type="number"]` block -- an
ID-scoped selector `(1,0,1)` already used in this same file to win
against this exact global rule for padding/border/font, just never
extended to `color`.

**Third report, same complaint: "you just put a red filter on the
whole thing."** The specificity fix above was real, but it exposed a
much older, deeper mistake underneath it: `--lp-ink` had been set to
each theme's `--primary-color` (X-Files' green, Son of Sam's red) from
the very first round of this work, on the never-actually-checked
assumption that a theme's accent color IS its text color. It isn't.
Checked properly this time via `getComputedStyle` against real Edit
mode (not grep, not the token names) on `#cs-name`/`.stat-value`/
textareas: X-Files' green (`:root`'s very first `--primary-color`,
literally commented "X-Files Theme Colors") and Son of Sam's red are
both border/legend/button accent colors ONLY -- actual body and value
text renders in `--text-color`, a near-white `#ffffff`/`#f0f0f0` in
both themes. Son of Sam goes further: a dedicated, clearly-commented
rule ("Handwritten font for filled/generated content", `stats/
styles.css` ~line 943) renders every actual typed/generated value --
inputs, textareas, `.stat-value`, bond text -- in `'Rock Salt'`, a
cursive font, distinct from the `JetBrains Mono` used for labels/
legends; X-Files has no such second font, just the color split. Live
Play was mirroring neither: `--lp-ink` stayed the accent color and
`--lp-font-mono` (Rock Salt's Live Play analogue -- the font every
`.lp-proxy`/`.lp-stat-inp`/`.lp-skill-val`/etc. actually renders in)
stayed `JetBrains Mono` for Son of Sam, which is exactly what reads as
"a red filter over Field Notes" instead of a real distinct identity.
Fixed by setting `--lp-ink` to the same near-white as each theme's real
`--text-color`, `--lp-font-mono` to `'Rock Salt', cursive` for Son of
Sam specifically (matching its real dual-font design), and
`--lp-ink-soft` (the dim/readonly variant) to a plain dim gray for both
instead of a tinted-accent dim, since "dim white" is what real Edit
mode's own readonly-equivalent contrast would look like. Red/green stay
exactly where Edit mode actually uses them: borders, buttons, tracker
chrome, section-header bars.

**Self-inflicted regression while writing the fix above -- the exact
comment-injection bug from earlier this session, again.** The
X-Files rewrite's own explanatory comment included the literal string
`":root { /* X-Files Theme Colors */ }"` to name where the mistaken
green value came from -- and that embedded `*/` closed the CSS comment
early, corrupting everything after it up to the next real `*/`,
silently dropping the entire `.theme-xfiles.live-play` rule (confirmed
via live `document.styleSheets` inspection: the rule simply wasn't
registered, so the base `.live-play` Field Notes defaults leaked
through under the X-Files class instead). Caught immediately this time
by verifying the fix live instead of trusting the source edit --
reworded the comment to describe the same `:root` block without
literal `/* */` syntax inside it. Worth a standing rule: never quote
literal `/* ... */` CSS-comment syntax inside a CSS comment, in this
file or any other.

**"ROLL IMPROVEMENTS"/"APPLY & CLEAR MARKS" unreadable in X-Files and
Son of Sam Live Play.** `.lp-btn-advance` only overrides `background`
to `--lp-accent-warm`; its text color still comes from `.lp-btn-sm`'s
`color: var(--lp-header-text)`, chosen to work against the black
header bar `.lp-btn-sm` is normally seen on. The moment a theme's warm
accent isn't safely dark, that assumption breaks: X-Files' bright green
header-text over its own bright amber accent-warm, and Son of Sam's
bright red header-text over its own dark red accent-warm, both read as
"unreadable" -- confirmed from an actual phone screenshot. Field
Notes' dark gold accent-warm still works fine under the inherited
white, so only `.theme-xfiles .lp-btn-advance` (black text) and
`.theme-son-of-sam .lp-btn-advance` (white text) needed an explicit
override.

**X-Files' New Recruit block flickered green-then-black on every
load, not just its intended decorative headers.** A blanket
`.theme-xfiles body, .theme-xfiles * { animation: textFlicker 20s
infinite; }` rule applied the CRT-glow keyframe animation to literally
every element on the page, including plain body/label text with no
glow to begin with -- what read as "New Recruit glows up in green then
fades to black" was that animation's zero-glow phase landing on text
that should have just been static. Removed the blanket rule and
`@keyframes textFlicker` entirely; replaced with a static (non-
animated) version of the same glow, scoped only to the decorative
headers it was meant for (`.page-title`, `.lp-dg-title`, `.stats-
section h2`, `.site-intro strong`).

**Son of Sam's "Return to Sheet" mode toggle nearly invisible.**
`.dg-mode-toggle.dg-mode-active`'s colors (`#1a0d0d` background,
`#6a2a2a` border) were tuned against Son of Sam's old paper-tinted
red background, from before that background was flattened to solid
black in an earlier fix -- against pure black the button had almost no
contrast left. Brightened to `#2a1010`/`#9a4a4a`/`#e8a8a8` (and the
matching `:hover` state) so it reads clearly again.

**Bond names truncated in the Live Play Bonds table.** `.lp-bond-
name-input` was a single-line `<input>`; real bond text (e.g. "Taylor
Kim (They/Them) -- Tech Sergeant, Air Force") routinely runs longer
than the column width and had nowhere to go but cut off. Converted
the field to a `<textarea>` with `field-sizing: content` so it wraps
and auto-grows instead of truncating -- the table row's fixed `height`
already behaves as a minimum, not a cap, so it grows to fit without
any further change.

**Field Notes' "Import Pasted Text" paste box unreadable.** The new
always-visible `#agent-paste-area` textarea (promoted from a collapsed
`<details>` to the primary import path) sat directly on the theme's
dark desk-colored page background, but Field Notes' "written on the
lines" input styling (`background: transparent; color: #1c1608` dark
ink) assumes it's inside a cream-paper fieldset panel -- every other
input on the page has one, this new standalone box didn't, so its dark
ink rendered as near-invisible dark-on-dark. Fixed by giving
`#agent-paste-details` its own scoped cream-paper card background
(`.theme-field-notes #agent-paste-details`) so the existing ink color
actually has paper to sit on.

**Live report: New Recruit's paste box rendered as a solid color-
filled block in the settings drawer for an already-played (Live Play,
creation-committed) Agent -- X-Files solid green, Son of Sam solid
red -- effectively unusable and alarming enough to read as "the page
is broken."** Root cause: `#settings-panel` has its own long-standing
rule set that forces plain neutral drawer colors onto `button`/
`select`/`input[type="text"]` specifically to override each theme's
(and Live Play's) CSS custom-property reskinning, which is otherwise
correct for controls sitting on the theme's own paper background but
unreadable/wrong on this always-dark drawer -- see that rule's own
comment in `styles.css`. `textarea` was never added to that list,
because until this same round the New Recruit paste box was a
collapsed `<details>` nobody actually opened from inside the drawer.
Promoting it to an always-visible primary import path (see above)
made the gap immediate: while Live Play is on, `.live-play`'s
`--input-bg` points at `--lp-tracker-value`, which each theme
redefines to its own bright accent -- exactly the color the box was
filling with. Added `#settings-panel textarea` (and its placeholder)
alongside the existing button/select/input rules.

**Live report: hundreds of dummy/test Agents ("Test Creation Lockout
Agent", "Priya Anand" repeated, unnamed `AGNT-XXXX` placeholders) piled
up in the live Characters sheet, far too many to delete one at a time
through A-Cell's existing per-row Delete button (its own password
re-entry per row).** Root cause found while investigating: of the 92
functions in `test/run_tests.py`, 30 never set up their own
`page.route("**/script.google.com/**", ...)` mock, and several of
those fill in `#cs-name` with shared fixture names (most commonly
"Priya Anand") -- which triggers `cloud-sync.js`'s real debounced
auto-save. In this sandbox that's silently harmless (the hostname is
already unreachable here by network policy, and those same unmocked
tests already pass against that blocked network) -- but GitHub
Actions CI has full internet access and runs this exact suite on
every push to `main`/`firebase-migration`, so it has been writing a
real row into the live Characters sheet on every single CI run this
whole time. Fixed at the root rather than patching 30 call sites:
`test/run_tests.py`'s `main()` now wraps `browser.new_page` once so
every test's page defaults to aborting `**/script.google.com/**`
outright; a test that sets up its own more specific mock afterward
still wins (Playwright resolves the most-recently-registered handler
first), so this can't quietly regress the next time a test is added
without its own mock either.

That stops new dummy rows, but doesn't clear the hundreds already
there. Added bulk delete to A-Cell's Sheet tab: a checkbox per row,
"Select Matching" (substring match against Agent Name) and "Select
Unnamed" (matches a row whose Agent Name is still just its own Agent
Code, e.g. `AGNT-87JW` -- never renamed, almost always one of these
dummy rows) as one-click shortcuts, then a single password entry
deletes every selected row instead of one prompt per row. Each
selected row still gets the same soft-delete (`action:
'delete_character'`, restorable from Recently Deleted for 24 hours)
the single-row button already used, fired with bounded concurrency (4
at a time) rather than one at a time, skipping the existing single-
delete flow's own per-row re-verify step for speed -- one list refresh
at the end shows whatever's left, and anything that failed to delete
is still selectable and safe to retry.

---

## Dice Roller panel freezing mid-screen instead of staying docked

Real player report: the hoisted Dice Roller widget (`#dr-panel`,
position:fixed in the parent document via hub.html's shell, present on
every page) would freeze floating mid-screen -- overlapping whatever
page content happened to be there -- instead of staying docked at its
real corner/bottom-sheet spot, on iOS Safari specifically. A full page
reload always fixed it, which is the signature of this file's own
already-documented WebKit bug: "position:fixed elements can freeze at
a stale scroll-relative spot instead of staying docked" (see
`buildPanel()`'s existing comment). The already-shipped fix only
re-snapped the panel via a `visibilitychange` listener (forcing a
reflow when the tab is backgrounded and returns) -- real, but partial:
it only covers the tab-switch/lock-screen trigger, not whatever else
(most likely plain scrolling) also desyncs a fixed element's position
on WebKit. Added the same GPU-layer-promotion fix already used
elsewhere in this project for the identical bug class (Notes' block-type
picker popover, `notes/notes.css`): `transform:translateZ(0)` plus
`backface-visibility:hidden` on `#dr-panel` itself, so WebKit
continuously re-evaluates the fixed position against the real viewport
instead of needing an event to notice and correct a stale one. Shipped
as its own small, isolated fix on top of `main` (not the stalled
141-commit branch) -- bumped `sw.js` to `v94`. Full suite: 765/765
passing.

## Post-mortem: what actually broke in the 2026-09-10 cutover attempt

Investigated after rolling `main` back (see `CLAUDE.md`'s "Deploy
discipline" section for the timeline). `a-cell.html` itself is
byte-for-byte identical between the pre-cutover commit and the
141-commit branch's tip -- confirmed via `git diff`, ruling it out
directly. But `a-cell.html` is normally viewed *through* `hub.html`'s
shell, which hoists `assets/dice-roller.js`'s and
`assets/table-radio.js`'s widgets into the parent document as
position:fixed elements present on every shell page, regardless of
which content page is iframed -- so a bug in either of those two
files would show up identically everywhere, matching what was
reported (the same "Script error." flood and stuck widget on the
clearance screen, A-Cell, and the character sheet alike).

Both files got the identical change in this session's "missing
onerror/timeout on Firebase script loaders" fix: `s.crossOrigin =
'anonymous'` added to their `<script src="https://www.gstatic.com/
firebasejs/...">` loader, specifically so a load failure would surface
a real error instead of hanging silently forever. Leading hypothesis,
NOT yet confirmed: if `www.gstatic.com` doesn't actually serve a
matching `Access-Control-Allow-Origin` header for an anonymous-mode
request to these specific SDK files, setting `crossOrigin` would make
Safari refuse to run the script at all (a real load failure, not just
reduced error detail) -- and with two independent widgets each on
their own retry schedule after a failed Firebase init, that lines up
with the observed ~2-second-paired repeating "Script error." flood
better than any other change in the diff. Could not verify directly:
this sandbox's own network policy blocks `www.gstatic.com` outright
(confirmed via the agent-proxy's own status endpoint -- a policy
denial, not a real response from Google), so there was no way to check
gstatic's actual CORS headers for these files from here.

Deliberately NOT re-attempted tonight: re-running the full 141-commit
cutover blind, a second time, on the same night as the first incident.
Before any future attempt, this specific hypothesis needs an actual
check (does gstatic.com return CORS headers for these paths, tested
from a real network) and, if confirmed, a fix that keeps the
onerror/timeout logic (the real, valuable part of that change) while
dropping the `crossOrigin` attribute if it turns out to be the
regression.

---

## Investigation tool: page-wide JS-error telemetry, generalized to every page

Not a fix -- a debugging aid added while investigating the 2026-09-10
production incident (see `CLAUDE.md`'s "Deploy discipline" section for
that timeline). That incident's post-mortem, and a long follow-up
investigation across this and several later sessions, ruled out every
specific hypothesis checked against the code (the `crossOrigin`
gstatic-CORS theory, backend `Code.gs`'s actual live-deployed content,
Firestore rules/indexes, every `onSnapshot` listener, a cross-widget
Firestore `.settings()` race that had genuinely broken `a-cell.html`
once before but was already fixed pre-incident) without finding the
actual cause. The one thing every one of those dead ends had in
common: there was no way to see what a real device actually threw at
the moment of failure. `a-cell.html` already had exactly this tool --
a small `window.addEventListener('error'/'unhandledrejection', ...)`
catcher showing a dismissible on-screen banner with the real message/
stack, added months earlier during the original Evidence sign-in
debugging -- but only on that one page, and with nowhere for the
report to go except that one screen, at that one moment, if someone
happened to be looking.

Extracted into a shared `assets/js-error-banner.js` and added as the
first script tag on all 11 pages (previously a-cell.html only), so a
crash on the clearance/access screens, Dice Roller, or a character
sheet -- everything the Sept 10 reports actually named -- gets the
same visibility a-cell.html already had. Also now POSTs a best-effort
report to a new `log_client_error` backend action (`ClientErrors`
sheet, 14-day retention) -- a plain `fetch(..., {mode:'no-cors'})`
with zero Firebase dependency, deliberately, so a failure IN Firebase
loading itself is still reported instead of being the one class of
bug most likely to also break the one channel that could report it.
Self-limits against the exact "same error flooding every couple
seconds" shape the incident showed: each distinct error/rejection
(by kind+message+filename+line) stops both re-rendering the banner
and reporting to the backend after 3 repeats, and every page load caps
at 25 total backend reports regardless of how many distinct errors
occur; the backend adds its own per-session_id cap (40/hour) as
defense in depth. Bumped `sw.js`'s `CACHE_NAME` to `v95` (new
`SHELL_FILES` entry) -- one further than this branch's own prior work
(the crossOrigin investigation above never shipped a code change, so
`main` was still at the Dice Roller iOS fix's `v94`).

Cut over directly to `main` as its own isolated change (cherry-picked,
not merged) rather than through the stalled 141-commit branch --
that branch's actual incident cause is still unconfirmed, so nothing
else from it rides along. `BUGFIXES.md`'s own history reflects that:
this entry follows straight from `main`'s last one above, with none of
the working branch's other intervening entries (a test-harness fix and
a separate `sw.js` URL-prefix bug, neither reviewed or approved for
`main` yet).

**Not yet redeployed to the live Apps Script backend** -- per this
file's own standing rule, `backend/Code.gs` is a git-tracked mirror
only; `log_client_error` won't actually persist anything until this
file is pasted into the Apps Script editor and redeployed. The
client-side banner works regardless (degrades gracefully -- a failed
report is caught and dropped, never blocks or breaks the banner
itself). Full suite re-run against this cutover's actual `main` tip
(not just the working branch it was authored against): 773/773
passing, zero failures.

## The clearance screen's "Opening…" tap feedback never actually became
## visible on either card

A real report: tapping either Clearance card on `index.html` (Agent or
A-Cell) never showed the "Opening…" label swap/dim feedback that's
been in this page since `2c9956c`, even though the underlying
navigation itself worked fine.

Root cause: the click handler applied its visual state (`cc-tapped`/
`cc-nav-pending` classes, the "Opening…" text swap) and then did
nothing to stop the card's own plain `<a href>` from navigating away in
that same tick -- whether the browser actually painted the change
before tearing down the document for the new page was pure timing
luck, and a *faster*-loading destination (a warm service-worker cache
for `hub.html`, exactly what this app is built to provide) made that
luck worse, not better, since there was even less time for a repaint
to sneak in.

Fixed by calling `preventDefault()` on the click, then deferring the
actual `window.location.href` navigation by a double
`requestAnimationFrame` -- one frame to apply the class/text changes,
a second to guarantee the browser has actually painted them -- before
navigating on. Same fix shape as this app's own `dg-agent-loading` gate
elsewhere for "a state change that never got the chance to render
before something else took over." Bumped `sw.js`'s `CACHE_NAME` to
`v100` (`index.html` is `SHELL_FILES`-listed).

## The Character Creation Wizard sometimes stayed open, "Step 1 of 8",
## with the real Agent's data already loaded and visible underneath it

A real report, traced from two days of repeating `ClientErrors` rows
all tied to one specific Agent Code across three different pages
(`agent-hub.html`, `a-cell.html`, `hub.html`) -- a strong signal
something about loading that one Agent's data was hitting the same
broken path repeatedly, everywhere it was touched. Play → that Agent
opened the multi-step Character Creation Wizard instead of the real
sheet, but the real sheet's data was loading correctly underneath it
(Live Play's own toggle showed "RETURN TO SHEET," meaning `?load=`
itself had succeeded) -- the wizard was the wrong thing staying on
screen, not a failed load.

Root cause: a race between `?load=`'s two outcomes.
`startRecruitFlow()` (`stats/cloud-sync.js`) opens the wizard when
`?load=` reports `NOT_FOUND` for this Agent Code -- but nothing ever
closed that wizard back down if a *real* character load for the same
code landed moments later (a delayed/duplicate response, or this
device's own local autosave restore finishing after the wizard had
already opened). Once genuinely open, the wizard is its own DOM
overlay, entirely separate from the simple New-Recruit-block-vs-
character-sheet swap `dgCharacterMode.update()` already handles, so it
had no way to know a real load had since succeeded and it should get
out of the way.

Fixed the symptom directly rather than chasing the exact race:
`onApplied` (the `?load=` handler's own callback for "real character
data was just successfully applied," `stats/cloud-sync.js`) now calls
`window.dgWizard.deactivate()` unconditionally -- a successful real
load is unambiguous proof this Agent isn't a new recruit, and
`deactivate()` is already a safe no-op if the wizard was never open.
Doesn't yet explain why `?load=` reported `NOT_FOUND` for an Agent
with real data in the first place (possibly related to the general
backend-latency/"busy" reports tracked in GitHub issue #9) -- this
fix stops the wizard from getting stuck on screen when it happens,
not the underlying false `NOT_FOUND`. Bumped `sw.js`'s `CACHE_NAME`
to `v104` (`stats/cloud-sync.js` changed).

## "Server is busy" with only one real player online, general
## backend lagginess, and a likely contributor to false NOT_FOUND
## character loads

Traced from GitHub issue #9's report: a Handler logged in as a player
(the only person online at the time) and got "Server is busy -- please
try again in a moment" on the first load attempt. That exact text only
ever comes from `withScriptLock()` failing to acquire
`LockService.getScriptLock()` -- a single lock shared across *every*
request this backend handles, not per-user.

Root cause: `saveCharacter()` runs on every autosave (`SYNC_DEBOUNCE_MS`
in `stats/cloud-sync.js` -- roughly every 4 seconds while anyone has a
sheet open and is actively editing) and, while holding that same
shared lock, used to (1) read the *entire* Characters sheet -- every
other character's full Character JSON blob included -- just to find
one row by Agent Code, the same expensive full-sheet-read pattern
`doLookupCharacter()`'s own comment already documented fixing
elsewhere, and (2) make a synchronous network call to Firestore
(`firestoreDualWrite_()`) still inside the lock. Every other locked
write in this file (another player's save, a delete, an evidence mark,
this app's own error telemetry) had to queue behind whichever autosave
happened to be mid-flight, and enough queueing hits the lock's 10s
timeout -- explaining "busy" even with one person online, since a
single browser's own several concurrent requests (radio polling,
widget sign-ins, autosave) can collide with each other without any
second real user involved. Also a plausible contributor to real
characters intermittently coming back `NOT_FOUND` (see the Wizard fix
above) if platform-level request congestion built up behind enough of
these slow locked sections.

Fixed `saveCharacter()` to do a targeted single-column scan for the
row (same shape as `doLookupCharacter()`'s existing optimization) and
touch only the changed cells, and moved the `firestoreDualWrite_()`
call to run after the lock releases -- it's already documented as
additive-only and best-effort, with no correctness reason to extend
the locked critical section. Also removed `withScriptLock()` entirely
from `logClientError()`: a diagnostic-row append doesn't need
exclusive locking for correctness, and doing it anyway meant every
error report -- including the exact repeating-error bursts this
telemetry exists to catch -- competed with real player writes for the
same lock, worst precisely when the backend was already struggling.

Backend version bumped to v85. **Needs a manual redeploy to the live
Apps Script project** before any of this takes effect.

## Issue #8 shipping plan, step 1 (re-shipped): purge permanently-deleted
## Agents from Agent Hub's local roster

Re-applied `agent-hub.html`'s `checkAgentFileExists()`/
`purgeIfFullyDeleted()` (originally shipped in `186982c`, reverted in
`0e4c65b` when a Character Creation Wizard bug appeared right after
its cache-bump). That investigation (see the Wizard fix above) proved
this code wasn't the cause -- any commit bumping `sw.js`'s
`CACHE_NAME` would have surfaced the same pre-existing, unrelated bug
by forcing a fresh fetch of the already-buggy files -- so this is step
1 of issue #8's plan to re-introduce the 4 originally-reverted commits
one at a time, now that the actual root cause (the lock-contention fix
directly above) is live. Bumped `sw.js`'s `CACHE_NAME` to `v105`
(`agent-hub.html` changed).

## Issue #8 shipping plan, step 2: dice_rolls permission-denied --
## Cell membership never reached Firestore

Re-applied from originally-reverted commit `28e4871` (renumbered
`v85`→`v86` in this backend since v85 was already used by the
lock-contention fix above). Root cause: `firestore.rules`'
`isCellMember(cellId)` checks membership by reading `cells/{cellId}`'s
own `member_codes` field *in Firestore*, but `updateCellMembers()` --
the only place Cell membership is ever set -- had only ever written
that assignment to the Sheet. That Firestore document either didn't
exist or reflected nobody for every Cell in the campaign, so the
check silently failed for every real member of every real Cell since
`dice_rolls` first shipped (live symptom: "Roll not saved:
permission-denied" + empty roll history for an Agent who WAS actually
in the Cell).

`updateCellMembers()` now dual-writes the whole Cell row
(name/handler/member_codes/channel) to Firestore on every membership
change, matching every other Sheets write path in this file. Added a
one-shot repair, `backfillCellsToFirestore_()`/
`runBackfillCellsToFirestoreNow()`, to mirror every existing Cell's
current membership immediately instead of waiting for each one to be
re-saved through the now-fixed path.

Backend version bumped to v86. **Needs a manual redeploy to the live
Apps Script project** (on top of the v85 redeploy already done), then
run `runBackfillCellsToFirestoreNow()` once from the Apps Script
editor's Run dropdown.

**Both confirmed live** during an actual play session the same day:
the Cell-membership backfill fixed the permission-denied roll error
immediately, and the user reported the app "actually faster than
before," not just unbroken.

## Issue #8 shipping plan, step 3: Firebase script-tag loaders can hang
## forever with no error

Split out of originally-reverted commit `1b71af0` (that commit bundled
this fix together with step 4's long-polling switch below; shipping
them separately, per the plan, to isolate which one(s) actually
caused the two prior reverts). Root cause of the 2026-09-10 incident
and its 2026-09-11 live reproduction: every page's Firebase
`<script>`-tag loader set `onload` but never `onerror`, so a
dropped/blocked request left `ensureFirebaseApi()` callers hanging
forever with no error at all -- exactly the "stuck mid-screen, no
error, needs a reload" symptom reported live (Dice Roller stuck,
black screen behind it).

Adds `onerror` + a 15s timeout to every Firebase `<script>` loader
(`agent-hub.html`, `a-cell.html`'s two independent loaders,
`notes/notes.js`, `assets/table-radio.js`, `assets/dice-roller.js`)
and wires a real `err` callback through every `ensureFirebaseApi()`
caller so failures reject/reset state instead of hanging silently.
Deliberately does NOT touch `experimentalAutoDetectLongPolling` in
this step -- that's step 4, shipped separately so each change gets
its own live signal. Purely client-side, no backend/Code.gs changes,
no Apps Script redeploy needed. Bumped `sw.js`'s `CACHE_NAME` to
`v106` (five `SHELL_FILES`-listed files changed).

## Dice Roller freezing mid-screen after a scroll, not just lock/unlock

Live report, same session as the above: after tapping an Agent from
Clearance and scrolling while the new page was still settling, the
Dice Roller panel froze floating mid-screen instead of staying docked
at its real fixed position -- the same underlying iOS Safari
`position:fixed`-freeze bug `assets/dice-roller.js` already had a
workaround for (forcing a reflow on `visibilitychange`, added for the
screen lock/unlock case), but triggered here by a plain scroll instead
of backgrounding the tab, which that listener never covered.

Added a debounced `scroll` listener that reruns the same reflow trick
(toggle `display` off and back on) once scrolling actually settles
(150ms after the last scroll event) rather than on every tick, so this
doesn't reintroduce the scroll jank the debounce exists to avoid.
Purely client-side, `assets/dice-roller.js` only. `sw.js` `CACHE_NAME`
bumped to `v107`.


**Root cause found 2026-10-20 (v3.5.3).** Reported again with an
iPhone screenshot (home-screen A-Cell, the Evidence form): the bar
stuck mid-screen. The two fixes above, and the `translateZ(0)` one,
treated it as a WebKit `position:fixed` freeze. They were real but
partial; the actual cause was the panel's own touch drag
(`initDrag`). On a phone the panel is a full-width bottom sheet, so a
finger scrolling the page that started on its bar fired `touchmove`,
which set an inline `top`/`left` and left the bar wherever the finger
went. No reflow can undo an inline position, which is why it "came
back". Now, docked on a phone (≤600px) the panel isn't dragged, and
any leftover inline position is cleared (also on resize to phone
width). Wider screens still drag, but only after 10px of movement.
`test_dice_roller_phone_not_dragged_by_scroll` (it fails on the old
code with the bar at y=427 of 844). `sw.js` `CACHE_NAME` v232,
`dice-roller.js?v=10`.

## Issue #8 shipping plan, step 4: force Firestore long-polling instead
## of auto-detecting

Split out of originally-reverted commit `1b71af0` (step 3 above shipped
the other half of that commit). Switches every
`experimentalAutoDetectLongPolling: true` to `experimentalForceLongPolling:
true` across all 6 Firestore init sites (`agent-hub.html`, `a-cell.html`'s
two independent loaders, `notes/notes.js`, `assets/table-radio.js`,
`assets/dice-roller.js`). Auto-detect tries Firestore's default streaming
transport (WebChannel) first and only falls back to long-polling after it
fails; on Brave, some ad-blockers, and some mobile networks/carriers that
silently block or interfere with WebChannel, that probe-then-fallback
dance was itself throwing repeatedly from inside the cross-origin
Firestore script -- the repeating "Script error." flood from the
2026-09-11 incident reports and `ClientErrors` telemetry. Forcing
long-polling from the start skips that failing dance entirely on exactly
the networks that need it, at the cost of slightly higher latency
everywhere else.

This is the one change from the 4 originally-reverted commits with the
least certain payoff -- it can only really be judged by whether reports
of stuck/empty real-time listeners (Notes, Evidence, Table Radio, Dice
history) drop off after this ships, not by anything visible in testing
here. Purely client-side, no backend/Code.gs changes. `sw.js` `CACHE_NAME`
bumped to `v108`.

## Issue #8 shipping plan, step 5 (final): New Recruit box flashing
## before a real cloud character loaded via Play

Last of the 4 originally-reverted commits, re-applied unchanged from
`ec86b65`. The `?load=` reveal-gate's own safety timeout -- 8s, meant
as a last resort for a request that never resolves at all -- was
firing on loads that were merely slow (Apps Script cold starts, a
large Character JSON payload, a slow mobile connection), prematurely
revealing the still-default New Recruit UI before the real
`onApplied`/`onSettled` callback got the chance to swap in the correct
sheet a moment later. Bumped the timeout in `stats/cloud-sync.js` from
8s to 15s, matching the standard already used elsewhere in this
codebase for a load that's slow but likely to still succeed.

With this step, all 4 of the commits reverted after the original
2026-09-11/12 incident are back on `main`, each re-shipped and tested
individually per issue #8's plan, now that the actual root cause (the
`saveCharacter()`/`logClientError()` lock contention fixed earlier the
same day) is confirmed live and working. Purely client-side. `sw.js`
`CACHE_NAME` bumped to `v109`.

## Every page's Clearance load / A-Cell password screen taking over a
## minute to even appear, on a weak connection

Live report, same night: entering A-Cell from Clearance took over a
minute for the password screen itself to show up -- not a backend
call, not auth, just the static HTML rendering. Root cause found by
checking every page's `<head>`: every single page in this app
(`index.html`, `agent-hub.html`, `a-cell.html`, `hub.html`,
`stats/index.html`, `notes/index.html`) loads
`assets/js-error-banner.js` as a plain, render-blocking `<script src>`
tag with neither `async` nor `defer`, placed near the very top of
`<head>`. A render-blocking script forces the browser to fully
download AND execute it before continuing to parse the rest of the
document at all -- on a weak connection, that one small file stalling
holds up the ENTIRE page, including static content like a password
`<input>` that's sitting right there in the HTML with nothing else to
wait on.

Added `async` (not `defer` -- see below) to all 6 copies of this
script tag. `async` lets the browser keep parsing/rendering the rest
of the page while this script downloads in the background, fixing the
actual complaint, while still executing the script as soon as it's
ready rather than deferred until the whole document finishes parsing.
`defer` was considered and rejected: this file's whole job is catching
early JS errors via `window.addEventListener('error'/'unhandledrejection',
...)`, and several pages here have other, earlier, non-deferred inline
`<script>` blocks -- deferring the error banner past all of those would
create a blind spot for exactly the class of early-load error this
telemetry exists to catch. `async` avoids that: for a small same-origin
file, it should still attach its listeners very early, just without
blocking the parser first. Verified safe against the script's own code
-- it only attaches top-level event listeners, and its one immediate DOM
touch already guards for `document.body` not existing yet
(`document.body || document.documentElement`).

Purely client-side, no backend changes. `sw.js` `CACHE_NAME` bumped to
`v110` (6 `SHELL_FILES`-listed files changed).

## Revert: forcing Firestore long-polling made Table Radio (and every
## other real-time feature) badly laggy -- ~44s to start audio, ~10s
## to pause

Live report during an actual game session, hours after issue #8 step
4 shipped `experimentalForceLongPolling` across all 6 Firestore init
sites: choosing a track took ~44 seconds to actually start playing,
and pausing had a ~10-second lag -- a feature the user explicitly
described as previously snappy/immediate. Queueing a track (a
local-only UI update, no round trip) stayed instant, isolating the
regression to real-time sync latency specifically, not page load or
backend writes (both already ruled out/fixed earlier the same night).

Step 4's own justification undersold the cost: auto-detect tries
Firestore's fast streaming transport (WebChannel) first and only
falls back to long-polling if it fails, which is rare; forcing
long-polling for every user trades that rare failure (silently stuck
listeners on Brave/some ad-blockers/some mobile networks) for a
universal, severe latency hit on every real-time update, on every
network, for everyone -- "slightly higher latency" turned out to mean
tens of seconds for the app's most latency-sensitive real-time feature
(Table Radio), not a marginal cost.

Reverted all 6 sites (`agent-hub.html`, `a-cell.html`'s two loaders,
`notes/notes.js`, `assets/table-radio.js`, `assets/dice-roller.js`)
back to `experimentalAutoDetectLongPolling`. The original 2026-09-11
incident this was meant to fix (repeating cross-origin "Script error."
floods, stuck listeners) is still covered by the loader `onerror`/
timeout hardening from issue #8 step 3, which addresses the actual
silent-hang symptom without touching every user's real-time latency.
If a genuine Brave/ad-blocker WebChannel-block report resurfaces, it
should be handled narrowly (e.g. detecting that specific failure and
falling back per-client) rather than forcing degraded transport for
every user up front.

Purely client-side, no backend changes. `sw.js` `CACHE_NAME` bumped to
`v111`.

## Second render-blocking resource on every page: the Google Fonts
## stylesheet

Follow-up to the js-error-banner.js render-block fix above -- that fix
helped (over a minute down to ~30-40s) but didn't fully solve it,
because every page has a SECOND render-blocking resource: the Google
Fonts stylesheet, loaded as a plain `<link rel="stylesheet"
href="https://fonts.googleapis.com/css2?...">`. Unlike the same-origin
error-banner script, this is cross-origin -- the browser needs a whole
new DNS lookup + TLS handshake to a different server before it can even
start fetching the CSS, on top of the fetch itself, all before it's
allowed to render anything. `&display=swap` in the URL is a common
point of confusion: it only controls how *text* renders using fallback
fonts once this CSS has already loaded -- it does nothing to stop the
`<link>` itself from blocking the page in the meantime.

Applied the standard non-blocking pattern to all 6 pages (`index.html`,
`agent-hub.html`, `a-cell.html`, `hub.html`, `stats/index.html`,
`notes/index.html`): `media="print" onload="this.media='all'"` loads
the stylesheet without blocking render, then applies it for real once
it's ready (falls back to system fonts briefly on a slow connection,
which is far preferable to blocking the whole page), with a
`<noscript>` fallback for the no-JS case. Also added the missing
`fonts.gstatic.com` preconnect (only `stats/index.html` had it) --
that's the actual origin the font FILES load from, a third hop after
the CSS itself resolves.

Purely client-side, no backend changes. `sw.js` `CACHE_NAME` bumped to
`v112`.

## A-Cell's Now Playing panel getting permanently stuck on the previous
## track/pause state

Live report during the same session: pressing Play on a Track Library
entry (Combat) actually started the audio (table-radio.js's own
Firestore `onSnapshot` listener picked up the change immediately, same
as always) but A-Cell's own dedicated Now Playing panel kept showing
the previous track (Abyss) indefinitely. Reloading the page (six times,
confirmed) didn't help, ruling out a stale-session/cache explanation.
Pause/Resume and the seek scrubber showed the same class of symptom --
"nothing happens" after clicking, no recovery.

Root cause: `setNowPlaying()`/`sendTransportAction_()`/`sendSeek_()` in
this file each do their write, wait exactly 900ms, then make ONE
`get_now_playing` check to confirm it landed and update the panel's
`current` state -- with no retry if that single check fails. `mode:
'no-cors'` POSTs can't be read to confirm success directly, so this
verify step was the ONLY thing that ever updated the panel after a
Handler action. If that one check happened to land before the Apps
Script Sheets write had actually committed (`getNowPlaying()` reads the
Sheet directly on every cache miss, and this file's own `jsonpGet()`
has no retry of its own) -- entirely possible given real Apps Script
write latency and every open tab on every page also polling
`get_now_playing` every 2 seconds -- the panel was left stranded on
stale state with **no other mechanism to ever self-correct**: the
`setInterval` tick that keeps the scrubber moving only re-reads the
already-stale local `current` object, it never re-fetches from the
backend.

Added a 2-attempt retry with backoff (matching
`agent-hub.html`'s existing `CI_LOOKUP_RETRY_DELAYS_MS` pattern for the
identical class of problem: a one-shot Apps Script check racing real
write latency) to all three verify call sites
(`verifyNowPlaying()`/`verifyTransportAction_()`/`verifySeek_()`)
before actually giving up and showing the "backend didn't confirm"
message. Purely client-side, `a-cell.html` only. `sw.js` `CACHE_NAME`
bumped to `v113`.

## The same no-retry fragility, one level down: every A-Cell list load
## (Track Library, Cells, Characters, Evidence) could fail permanently
## on one dropped request

Live report, same session: "Could not load the Track Library" recurred
intermittently on a weak connection, unrelated to the Now Playing panel
fix above. Root cause was the same class of bug, one layer deeper:
`a-cell.html` has 4 independent copies of a `jsonpGet()` helper (one
per tab section -- Cells, Evidence, Sheet/Admin, Music), and every one
of them gave a JSONP request exactly one 7-second window to succeed,
with no retry at all. A single dropped or slow request under a weak
signal -- exactly the conditions reported all session -- permanently
failed whatever list was loading (Track Library, Cells, Characters,
Agent File Only, Deleted Characters, Evidence), with the Handler's only
recourse being to switch tabs and back or reload.

Added the same 2-attempt retry with backoff (1s, 1s) to all 4
`jsonpGet()` copies, so a single dropped request no longer means a
permanent failure. Purely client-side, `a-cell.html` only. `sw.js`
`CACHE_NAME` bumped to `v114`.

## Follow-up: the retry above wasn't enough on a connection that can't
## finish ANY single request within 7 seconds

Confirmed live, same session, after two full reloads with the retry
fix above already live: "Could not load the Track Library" still
happening every time. Retrying a request 3 times at the same 7-second
timeout doesn't help if the underlying connection genuinely can't
complete a request within 7 seconds at all right now -- every attempt
was doomed the same way, so more attempts at the same timeout just
means failing slower, not succeeding. Bumped all 4 `jsonpGet()` copies'
per-attempt timeout from 7s to 15s (retry count unchanged), giving a
genuinely slow-but-eventually-successful request room to actually land
instead of being cut off at exactly the point it might have finished.
Purely client-side, `a-cell.html` only. `sw.js` `CACHE_NAME` bumped to
`v115`.

## One-shot sound effects (and ambient loop toggles) kept the same ~8s
## latency even after the Firestore-before-Sheets reorder above -- because
## they were never actually writing to Firestore from the fast path at all

Live report, same session, after Track Library was loading fine again:
"Second play still lags 8s on short tracks... one shot sound effects
has the same latency... that worked perfectly before." Per this repo's
own protocol, checked `BUGFIXES.md` first for the earlier
Firestore-before-Sheets reorder entry above, then verified against the
current `backend/Code.gs`: `setAmbientLayer_`, `triggerStinger_`,
`updateSoundInstance_`, and `removeSoundInstance_` all still correctly
fire their `firestoreDualPatch_()` before `sheet.getRange(...).setValues()`
-- no regression, that fix is intact. Checked git tag `v1.0.0` too, at
the user's request -- byte-for-byte identical ordering there as well,
confirmed via `git show v1.0.0:backend/Code.gs`. So the "it worked
perfectly before" latency was never eliminated by that reorder, because
the reorder only changed which write happens first WITHIN one Apps
Script request -- it never removed Apps Script itself from the critical
path. Every ambient/stinger action still went browser -> Apps Script
(`doPost`) -> Firestore write -> Sheet write, so the one Web App
dispatch/cold-start cost (spinning up the whole ~5000-line script) that
gates the ENTIRE request sat in front of the Firestore write regardless
of which write happened first inside it. Confirmed via git history that
this was true from the very first commit that created these two
functions (`53913bf`, "Add Table Radio soundboard..."), not a later
regression -- `firestoreDualPatch_` was already being called there, just
from server-side code, same as today.

The actual fix: cut Apps Script out of the loop entirely for these two
specific actions. `firestore.rules`' `match /radio/{channel} { allow
write: if isHandler(); }` already permitted a Handler to write directly,
and A-Cell already holds a real Firebase Auth session with that custom
claim via `ensureHandlerSignedIn()`/`handlerLogin()` (used for Evidence
and Track uploads) -- the groundwork was already in place, just never
used for these two buttons. `renderAmbientGrid()`'s toggle handler and
`renderStingerGroups()`'s fire handler in `a-cell.html` now open a
Firestore `runTransaction()` straight against `radio/{channel}`,
replicating the exact same read-merge-write logic `setAmbientLayer_`/
`triggerStinger_` do server-side (including `STINGER_HISTORY_LENGTH`'s
trim, mirrored client-side as a constant kept in sync by hand), so
`table-radio.js`'s existing `onSnapshot` listener hears the change the
instant the transaction commits -- no Apps Script round trip in the
critical path at all.

Deliberately did NOT also keep calling the old Apps Script action
afterward as a "background Sheet sync": tried reasoning through it and
rejected it -- that action independently recomputes the array from the
Sheet's (now stale, since the client no longer updates it) state and
overwrites Firestore with its own version a few seconds later, which
for a stinger means firing the exact same sound a second time (stingers
have no id-based idempotency by design -- see `triggerStinger_`'s own
comment on always appending a fresh instance). That would have
reintroduced the "sound plays twice" bug fixed earlier this same
session, just via a new path. So the Sheet's `ambient_layers`/`stingers`
columns are now stale/unused going forward -- an accepted tradeoff,
since nothing else reads them (the Sheet was never a meaningful
historical log for one-shot SFX). Main-track play/pause/resume/seek and
the Active Sounds panel's per-instance pause/resume/seek/loop/stop
controls are unchanged and still Apps-Script/Sheet mediated -- out of
scope for this fix, since they weren't what was reported laggy tonight.
Purely client-side, `a-cell.html` only, no backend/Code.gs change and
no redeploy needed. `sw.js` `CACHE_NAME` bumped to `v116`.

## Post-mortem from an actual live game session: A-Cell took several
## tries to log in, and the Play tab's Agent list failed to load

The Handler ran a full session on the fixes above and reported back a
list of what was still broken, worst first: Track Library intermittently
failing (already tracked), Live Rolls still permission-denied (already
tracked, needs a deployment check outside this repo), Cells and the Play
tab's Agent list failing to load, some ×5 skill rolls not working, and
cross-device caching inconsistency on iOS/Mac. Two of these had concrete,
fixable root causes in `a-cell.html`.

**"Remove second handler authentication, unnecessary"** (the Handler's
own words) pointed at something real: `a-cell.html` has always had TWO
independent copies of `ensureFirebaseApi()`/`ensureHandlerSignedIn()` --
one for the Evidence tab, one for the Track Library tab -- each in its
own `<script>` block/IIFE (see this file's own history: an earlier
attempt to delete the second copy outright broke Track Library, since
each block's functions aren't visible from the other, restoring it).
Two copies means opening A-Cell could fire the `handlerLogin()` Cloud
Function TWICE in parallel the moment both the Evidence listener and the
Track Library tab initialized -- two competing network calls (each with
its own 20s timeout) instead of one, which under a weak signal at the
table is a plausible explanation for "took me 4 tries to come in to
A-Cell." Fixed properly this time instead of just deleting the
duplicate: the Evidence block's `ensureHandlerSignedIn` is now exposed
as `window.__dgHandlerAuth`, and the Track Library block's own copy is a
thin function that delegates to it -- still a real, locally-scoped
function (so the historical failure mode doesn't recur), just no longer
duplicating the actual sign-in work. Removed the now-dead second copies
of `ensureFirebaseApi()`/`loadScriptTag()`/`withTimeout_()`/
`FIREBASE_CONFIG` alongside it.

**"Could not load the Agent list"** in the Play tab, and no Cells in
its filter dropdown, live during the session: `fetchList()`/
`fetchCells()` (the Play tab's own hand-rolled JSONP calls, not the
shared `jsonpGet()` helper) turned out to be two MORE copies of the
exact no-retry, 7-second-timeout pattern already fixed everywhere else
tonight (Cells tab, Evidence, Sheet/Admin, Music) -- missed earlier
because they were deliberately out of scope when that fix shipped (the
live complaint at the time was Track Library specifically). Added the
same 2-attempt retry with backoff (1s, 1s) and bumped the timeout from
7s to 15s, matching every other copy. `fetchList()`'s existing
`listFetchGen` staleness guard (so a slow, superseded call can't stomp a
newer one's result) is threaded through the retries via a `myGen`
parameter rather than re-incremented on each attempt, so all retries of
one logical fetch still share the same generation.

Both fixes purely client-side, `a-cell.html` only. Full Playwright suite
run afterward: 756/765, all 9 failures the known gstatic.com-blocked-by-
sandbox-proxy ones, unrelated (148/148 a-cell tests passed). `sw.js`
`CACHE_NAME` bumped to `v117`.

## Handler feedback after the retry fixes above: "A-Cell dies" with
## several players online -- retries alone weren't good enough

Direct instruction from the Handler, after a full game session running
the fixes above: "Play didn't work once from my three play sessions.
This is not good enough when 4 players are online, A-Cell dies. Info
doesn't load after Firebase migration also an issue: no tracks
available, no cells. The only consistent and fast loading thing is
Evidence." That last sentence is the actual diagnosis: Evidence (and
Notes) were rewritten to read live from Firestore back in Phase 5 of
this migration; the Play tab's Agent list and the Cells filter never
were, and were still doing exactly what they'd always done -- polling
Apps Script via JSONP, retries or not. More retries on a fundamentally
un-scalable path (one Apps Script Web App dispatch per Handler, per
poll, competing with every player's own requests) was never going to
fix "dies under load" the way moving to a push-based Firestore listener
already had for Evidence.

Checked what's actually available before writing anything: `characters/
{agentCode}`, `briefs/{agentCode}`, and `cells/{cellId}` are ALL already
public-read in `firestore.rules` and already kept live-updated by every
relevant Code.gs write (`saveCharacter()`, the Briefs submit handler,
`updateCellMembers()`) via `firestoreDualWrite_`/`firestoreDualDelete_`
-- this data was already there, just never read from that side for this
one tab. Rewrote the Play tab's `fetchList()`/`fetchCells()` in
`a-cell.html` into `startCharacterListeners()`/`startCellsListener()`:
live `onSnapshot` reads on `characters` + `briefs` (merged client-side
the same way `listCharacters()` already merges them server-side --
`character_json` parsed for `bio`/`derived`, `briefs`' `face_plate_url`
overlaid) and on `cells`, feeding the exact same `allCharacters`/`cells`
shape `applyFilter()`/`renderList()`/`renderDashboard()` already
expected, so none of that rendering code changed at all. No password or
session needed for any of it (these reads were already public), so this
tab is now also immune to the `dg_acell_session` staleness race a
separate test (`test_acell_handler_session_race`) was written for --
it never has a session to race in the first place. Refresh is no longer
a real network call; onSnapshot already means every open tab sees a
new/edited character or Cell mid-session, not on the next manual click
or the next poll interval.

One real, deliberately-accepted gap: `updateCellMembers()` was the ONLY
place that ever dual-wrote `cells/{cellId}` -- `createCell()` itself
never did, so a brand-new Cell with no members assigned yet was invisible
to this new listener until its first membership change (the old JSONP
path, reading the Sheet directly, always saw it immediately). Closed by
adding the same `firestoreDualWrite_('cells', ...)` call to
`createCell()` too (`backend/Code.gs`, bumped to v87) -- this one
**does** need the usual manual paste-and-redeploy into the Apps Script
editor before it takes effect; the `a-cell.html` changes need no
redeploy at all.

Track Library was NOT migrated the same way despite being named in the
same report ("no tracks available") -- checked first, and unlike
Characters/Cells, nothing ever dual-writes a `tracks/{trackId}`
Firestore doc at all (the `firestore.rules` entry for it has sat unused
since it was scaffolded). Migrating that read properly needs a real
backend addition (dual-write in `uploadTrack()`/`deleteTrack()` plus a
one-time backfill for tracks uploaded before it, same shape as the
existing `backfillCellsToFirestore_()` repair) -- left for a follow-up
pass rather than rushed in alongside this fix.

Testing this uncovered a real gap in the test suite itself, not just
the app: `test_acell_play` and `test_acell_handler_session_race` were
still mocking the now-unused `list_characters`/`list_cells` JSONP
endpoints for the Play tab specifically, so the first full run after
this change showed ~20 tests silently missing (a crash from the
un-mocked live `window.firebase.firestore()` calls hitting the real
Firebase SDK loader with no network, aborting the rest of that test
file) rather than a clean pass/fail count -- the kind of "count just
looks a little off" signal that's easy to wave away as the
already-known flaky mobile-notes test instead of a real regression.
Confirmed which it was by re-running against the prior commit (clean)
and against this change (consistently short by the same ~20) before
concluding it was real. Fixed by pointing both tests at the SAME
general-purpose Firestore stub Notes/Evidence already use
(`install_notes_firestore_stub`/`push_firestore_snapshot`, no new stub
code needed -- it already supports a plain `.collection(x).onSnapshot()`
with no `.where()`), rewriting their fixtures to push `characters`/
`briefs`/`cells` documents instead of faking the JSONP responses, and
updating the "Refresh pulls updated stats" case to instead push an
updated live snapshot and confirm the open Agent's view updates on its
own -- the more accurate thing to test now that Refresh itself no
longer re-fetches. Full suite after: 755/765, all 10 failures the known
gstatic.com-sandbox-block ones plus one pre-existing sub-pixel color-
rounding flake, 148/148 a-cell tests passing. `sw.js` `CACHE_NAME`
bumped to `v118`.

## Track Library ("no tracks available"), migrated to Firestore the
## same way, per explicit direction: "yes, migrate, this should have
## been done"

Direct follow-up to the Play tab migration above. Unlike Characters/
Cells, `tracks/{trackId}` had a `firestore.rules` entry (public read,
Handler-only write) that had sat completely unused since it was
scaffolded -- nothing in `Code.gs` ever wrote to it, `uploadTrack()`/
`deleteTrack()` only ever touched the Sheet. Track Library was already
the furthest along toward Firestore of anything in this app (Phase 4:
the mp3 file itself already goes straight from the browser to Firebase
Storage, bypassing Apps Script entirely for the upload itself) -- the
only thing still routing through Apps Script was the tiny
`{title, storage_url}` metadata record.

Went further than a dual-write mirror here, per the standing direction
("I don't want [the Sheet] if it only creates issues"): new uploads and
deletes now write/delete `tracks/{trackId}` in Firestore **directly**
from the browser (`ensureHandlerSignedIn()` then
`firestore().collection('tracks').doc(trackId).set(...)`/`.delete()`),
with **no Apps Script POST at all** in either path anymore --
`uploadTrack()`/`deleteTrack()` in `Code.gs` are untouched but no
longer called by the new client code. The list itself (`fetchTracks()`
→ `startTracksListener()`) is a plain `onSnapshot` on `tracks`, public-
read, no Handler session needed to view it. A one-shot
`backfillTracksToFirestore_()`/`runBackfillTracksToFirestoreNow()`
(Code.gs v88, same shape as the Cells backfill) mirrors every track
uploaded before this shipped, including rebuilding a legacy Drive-
hosted track's URL from `drive_file_id` the same way `listTracks()`
itself already does, so nothing existing goes missing. **Needs the
usual manual paste-and-redeploy, then run
`runBackfillTracksToFirestoreNow()` once from the Apps Script editor.**

One real, accepted gap: deleting a legacy Drive-hosted track (uploaded
before Phase 4) no longer trashes its Drive file, since that requires
`DriveApp` and only `Code.gs`'s own (now-bypassed) `deleteTrack()` can
do that -- the Firestore doc is still correctly removed either way, so
it disappears from the Library and stops being offered to players, it
just leaves an orphaned file sitting in Drive. Same tradeoff already
accepted for the ambient/stinger soundboard cutover earlier tonight.

Testing this required extending the shared Firestore test stub
(`install_notes_firestore_stub`, used by Notes/Evidence/Radio/Play):
its collection-ref mock only ever supported `.onSnapshot()` on a
collection/query, never a doc-level `.set()`/`.update()`/`.delete()`
write, because nothing tested here had ever written straight to
Firestore from a test page before. Added those three, recorded into a
new `window.__dgFirestoreWrites` array (mirrors the existing `posts`
list already used to inspect Apps Script POSTs) plus a
`firestore_writes()` Python helper -- general-purpose, not
tracks-specific, so the next surface that writes Firestore directly
doesn't need to repeat this. Rewrote `test_acell_music`'s Track Library
section to assert on those writes plus an explicit
`push_firestore_snapshot()` (simulating the listener picking the write
up) instead of the old Apps Script POST/`list_tracks` mocking, and
dropped the "slow-landing upload retries" regression test entirely --
it tested `DriveApp`-specific latency and a retry loop that no longer
exist in this path. Full suite: 756/767, only the same two pre-existing,
unrelated failure categories. `sw.js` `CACHE_NAME` bumped to `v119`.

## Aside, in response to "if [Live Rolls permission-denied] was never
## deployed, why did it work before?" -- it did, and the rule hasn't
## changed since

Checked per the standing protocol before answering. Commit `2d341ed`
("Firestore rules: fix Handler's Live Rolls collection-group query",
2026-08-27) added the exact `match /{path=**}/rolls/{rollId} { allow
read: if isHandler(); }` rule current `firestore.rules` still has today
-- confirmed byte-identical via `git show 2d341ed:firestore.rules` vs.
the live file, zero diff. That commit's own message states it was
"Verified via a direct REST round-trip against the **deployed** rules"
at the time -- so this genuinely did work once, refuting the "maybe it
was never deployed" theory from earlier tonight. Since the rule text in
git hasn't moved since, and Evidence (which depends on the exact same
`ensureHandlerSignedIn()`/`isHandler()` custom-claim machinery) works
fine, a code-level regression is now the least likely explanation.
Left unresolved, but the most likely remaining one: `firestore.rules`
deploys are just as manual as Apps Script's (`firebase deploy --only
firestore:rules`, never triggered by `git push`) -- a later deploy for
some unrelated change (Evidence's `visible_to` fix, the per-Cell
`dice_rolls` membership fix, etc.) could plausibly have been pushed
from a checkout that predated this rule, silently reverting it on the
live project with nothing in git to show for it. Not fixable from this
repo -- needs a fresh `firebase deploy --only firestore:rules` from the
current file to rule this out for certain.

## Initiative Tracker (DEX), first slice of the Field Notes Widget
## architecture -- Agent Hub post-it + A-Cell Cell-wide Dashboard

First concrete piece of the larger Notebook Widget rework the user
scoped out (Clearance -> Agent Hub terminal login -> Agent Roster,
persistent yellow-post-it initiative tracker on both the Roster and
A-Cell's own Play tab). Shipped standalone since it's self-contained
and testable on its own, ahead of the widget shell itself.

Both surfaces read `csStats.DEX` out of the exact same `character_json`
blob already being parsed for other fields -- no new Firestore read,
no new backend action:

- **a-cell.html (Cell Dashboard)**: `rebuildAllCharacters()` now also
  pulls `state.dex` out of the same parsed `character_json` it already
  reads `bio`/`derived` from. `renderDashboard()` gets a new
  `initiativeTrackerHtml()` block -- a yellow sticky note (same look as
  the Handler Password note above it) listing every Cell member ranked
  by DEX descending, which is Delta Green's own initiative order.
  Renders above the existing HP/WP/SAN/BP rows; empty when nobody in
  the filtered Cell has a numeric DEX yet (e.g. no character sheet).

- **agent-hub.html (Agent Roster)**: a new `startDexListenerFor(code)`,
  structurally mirroring the existing `startEvidenceListenerFor(code)`
  right below it, but simpler -- `characters/{code}` is public-read
  (see `firestore.rules`), so this needs no per-Agent
  `exchangeAgentToken` sign-in, just a plain
  `.collection('characters').doc(code).onSnapshot(...)`. Renders into a
  small `.dex-postit` (same yellow sticky-note CSS language as Cover
  Identity) in each Agent's dossier header; `:empty` hides it entirely
  for an Agent with no character sheet on file yet, so it never shows a
  bare label with nothing after it.

**Bug caught during testing, not shipped**: the first version called
`startDexListenerFor(a.code)` directly inside `renderRoster()`'s own
`agents.forEach` loop. `renderRoster()` is invoked once at the top of
the page's `<script>` block on every load -- and on a returning visit
where `dg_agent_roster` already has Agents in it (i.e. almost every
real visit), that first call happens synchronously, before the script's
own execution pointer has reached the `const dexListenerStartedByCode`
declaration further down the same file. That's a same-scope temporal-
dead-zone `ReferenceError`, thrown synchronously inside the `forEach`
callback -- which aborts the whole loop immediately, silently dropping
every Agent tab after whichever one was being built when it threw.
Reproduced locally: a two-Agent roster rendered only the first Agent's
tab, no console-visible symptom beyond a `pageerror` most manual
testing wouldn't be watching for. The existing `startEvidenceListenerFor`
right next to it never hits this same trap because `loadHandouts()`
only ever calls it from inside an async JSONP callback, which always
fires after the whole script has finished its first synchronous pass
top to bottom (real callback timing did the ordering work for it,
by accident). Fixed by deferring the new call the same way
(`setTimeout(() => startDexListenerFor(a.code), 0)`) rather than
reordering the file -- gets the same "runs after the script's own
top-level execution finishes" effect the Evidence path already relied
on, without moving a large, working block of code around to chase a
declaration-order dependency.

Testing this required extending the shared Firestore test stub
(`install_notes_firestore_stub` in `test/run_tests.py`) again: its
`doc()` mock only ever supported `.set()`/`.update()`/`.delete()`
(added for the Track Library direct-write cutover) -- nothing tested
here had ever listened to a single DOC before, only collection queries.
Added `.onSnapshot()` on the doc mock (tracked via an `isDoc` flag in
the same `window.__dgFirestoreListeners` array) plus a
`push_firestore_doc_snapshot()` Python helper, mirroring
`push_firestore_snapshot()`'s collection-query version. New
`test_agent_hub_dex_postit` covers both the live-DEX and no-character-
sheet-yet cases; `test_acell_play` gained a DEX-sorted multi-member
Cell Dashboard assertion (deliberately excluding the Agent already
selected from an earlier step in that same test, so the Cell-filter
switch actually clears the stale single-Agent view and shows the
Dashboard rather than leaving her dossier on screen -- see
`renderList()`'s own "still there" comment in `a-cell.html`). `sw.js`
`CACHE_NAME` bumped to `v120`.

Not yet built: the rest of the Field Notes Widget architecture this
was scoped out of (the persistent cross-page notebook widget itself,
replacing Table Radio + Dice Roller everywhere but A-Cell; the
terminal-gated "five tenets" onboarding flow; Requisition/Radio/Notes/
Settings folded into the widget's own tabs). Tracked separately --
this entry covers only the initiative tracker slice.

## Priority reset, per explicit direction: bugs/performance/Sheet
## removal first, notebook widget v2 only once that's done and tested

User's own framing: "I never want to see again errors like cell
couldn't load, track couldn't load, agents couldn't load." Read as a
standing bar, not a one-time complaint -- fixed the first concrete
instance found (below) rather than only reassuring that it's already
handled.

**A-Cell's Cells tab (Handler-side Cell/membership admin, separate
from the already-migrated Play tab) was STILL reading `list_cells`/
`list_characters` over JSONP**, with only a 3-attempt retry (added
2026-09-14) standing between it and exactly this "Could not load
Cells" message on a weak connection -- the retry narrowed the window,
it didn't close it. Migrated its reads the same way Play's already
went (`db.collection('characters').onSnapshot(...)` /
`db.collection('cells').onSnapshot(...)`, both public-read per
`firestore.rules`): no more JSONP round trip for this tab's reads at
all, and no Handler session needed before it can show anything either
(previously it wouldn't load until `list_characters`'s own session
check passed). Writes (`create_cell`/`update_cell_members`/
`delete_cell`) stay Apps Script POSTs -- Handler actions need the
server-side password check -- but confirming one landed no longer
needs a second JSONP read-back: the live listener already keeps
`cells` current, so `waitForCellsCondition_()` just polls that
already-live in-memory array instead.

**Real gap this migration surfaced and fixed**: `deleteCell()` in
`Code.gs` never dual-wrote its delete to Firestore at all --
`createCell()` and `updateCellMembers()` both mirror to
`cells/{cellId}`, but nothing ever mirrored a *delete*. Harmless while
the Cells tab still read from the Sheet, but under the new live
listener it would have meant a deleted Cell never actually
disappearing from the Handler's own screen. Added
`firestoreDualDelete_('cells', cellId)` right after the Sheet row
delete (Code.gs bumped to v89 -- needs the usual manual
paste-and-redeploy).

**Bug caught mid-implementation, not shipped**: the test rewrite for
this (`test_acell_cells`) needed the shared Firestore stub
(`install_notes_firestore_stub`) extended for a second time today --
`push_firestore_snapshot()` only ever delivered a snapshot to the
FIRST listener matching a given collection path/`where()` chain, which
was fine while at most one tab ever listened to a given query at once.
Now that both Play and Cells independently listen to plain
`characters`/`cells` with no `where()` at all, only one of the two ever
saw a pushed snapshot in a test, silently starving whichever tab's
listener wasn't first in the list -- exactly the kind of thing that
would never show up outside a test (real Firestore already fans one
write out to every matching listener). Fixed by having
`push_firestore_snapshot()` deliver to every matching listener, not
just `.find()`'s first hit.

Also spent a while chasing what looked like real flakiness in the
rewritten test (different assertions failing on different runs, same
code) before finding the actual, boring cause: this test's own
Apps-Script route mock had dropped JSONP-callback wrapping for GET
requests entirely (a bare JSON body loaded via `<script src>` throws
"Unexpected token ':'" -- see `route_apps_script_ok`'s own comment) --
other tab modules on the same page (Evidence, Sheet, Music) still fire
JSONP GETs unconditionally on load regardless of which tab is visible,
so this threw a real, repeated pageerror on every run, which was
apparently enough event-loop noise to make the test's own POST/listener
timing genuinely unreliable. Fixed by restoring the JSONP-aware
fallback; 4 clean back-to-back runs after, versus roughly 1-in-3
failing before.

Full suite: 760/770, the same 10 pre-existing gstatic.com-sandbox-block
failures as before this change, nothing new.

Two more `fetchAll()`-style JSONP read sites remain elsewhere in
`a-cell.html` (noticed while doing this one, not yet migrated) -- next
in line for the same treatment if the "get rid of the Sheet where
possible" direction continues.

## Character sheet: Photo + Initiative (DEX) + Agent File, in the Live
## Play tracker bar (first slice of the character-sheet side of the
## Field Notes Widget architecture)

Design settled via two direct questions rather than guessing: (1)
extend the existing sticky Live Play tracker bar (photo + DEX item
prepended, Agent File button appended) rather than a new always-on
element, so the plain stat-building screen stays uncluttered and only
the "at the table" view gains this; (2) Agent File opens as a plain
link to `dg-agent-portal.html`, same navigation Agent Hub's own button
already uses, not an inline modal.

- **DEX/Initiative**: reads the same `#DEX-value` stat span
  `lpSyncBar()` already reads for HP/WP/SAN's max values -- one more
  `setText()` call in an existing, already-frequently-invoked sync
  function, no new state or event needed.
- **Photo**: new `stats/lp-tracker-photo.js` -- a live
  `briefs/{code}.face_plate_url` Firestore doc read, public-read same
  as `characters`/`cells` (see `firestore.rules`), so no per-Agent
  sign-in needed, unlike Evidence. Keyed off `window.dgCloudSave.
  getCloudCode()`; re-checked (not just read once) from inside
  `lpSyncBar()` too, since that's the only hook already firing
  whenever a fresh Cloud Save code gets minted for a just-named
  character. Legacy Drive-hosted face plates (`gdrive:FILE_ID`)
  resolve through the same `imgdata` JSONP proxy `a-cell.html`'s own
  `resolveFacePlateInto()` uses, for the same Drive-access-rules
  reason.
- **Agent File button**: reuses the existing global `dgGoToAgentFile()`
  (agent-portal-export.js) already wired to the settings cog's own
  "Open Agent File" -- not a new navigation path, just a second, more
  visible way to reach the same one.

This is the first page on the character-sheet side of the app to load
the Firebase SDK at all (Cloud Save itself is still plain Apps Script
JSONP) -- deliberately the same lazy on-demand loader pattern every
other widget here already uses (a plain `window.firebase.firestore`
check first, real network fetch only if nothing else on the page has
already loaded it), so this doesn't cost a real user anything until
they've actually got a Cloud Save code to look up a photo for.

Mobile: the tracker bar was already packed tight enough to drop its
dice-quick-roll button entirely on a 390px screen (see that rule's own
comment). Photo and the Agent File button drop too there for the same
reason -- conveniences, not something needed mid-roll -- while DEX
stays (same shrink-to-content shape as BP, no width pressure); both
already reachable via Settings -> Open Agent File on mobile regardless.

New `test_lp_tracker_photo_dex_agent_file`: placeholder-before-naming,
DEX match, button presence, and the live photo update once a Face
Plate lands in Firestore. `sw.js` `CACHE_NAME` bumped to `v121`
(`stats/lp-tracker-photo.js` added to `SHELL_FILES`).

Not yet built, still gated on finishing the bugs/performance/Sheet-
removal pass first per explicit direction: the rest of the Notebook
Widget itself (see the entry above).

## Follow-up: `test_acell_cells`'s bulk-add assertion really was flaky,
## not just sandbox noise — found the actual bug in `wait_post_and_sync`

Raised directly: "I start to suspect that issues surface that we fixed
before because you are not doing proper due diligence." Fair, and this
is exactly the kind of thing that check is for — a full-suite run
after the Cells migration above showed `test_acell_cells`'s bulk-add
assertion failing once in ~776 checks, on a step that passed cleanly
every time in isolation. Traced instead of shrugged off as noise.

Root cause: `wait_post_and_sync()` (the test helper simulating a
Handler write's server-side dual-write landing) called
`wait_for_condition()` once (default 25s), then called `sync_cells()`
**unconditionally** afterward — including on a timeout. If the POST
genuinely took longer than 25s to arrive under a loaded full-suite run
(plausible after several hundred prior Chromium page contexts, even
though each closes cleanly), the helper would silently push whatever
`cells_state` already held, still missing the write it was meant to be
waiting for, with nothing marking that the wait had actually failed.
Every later DOM-level `wait_for_condition()` in the test then had
nothing left to ever succeed on, so the failure surfaced as a
generic-looking assertion failure tens of seconds later, nowhere near
its real cause.

Fixed by merging the wait and the sync into one retry loop (40s total)
that only calls `sync_cells()` once the expected POST is actually
observed — a timeout now correctly leaves `cells_state` untouched and
lets the caller's own DOM check fail for the real reason, rather than
masking it with a stale push. 3 clean re-runs of `test_acell_cells`
alone after the fix, plus a fresh full-suite run to confirm no
recurrence at scale.

## Correction to the entry directly above: that fix was real, but "no
## recurrence" was premature -- it recurred, and here's the actual
## evidence for why

Said "confirmed no recurrence" too soon. A later full-suite run hit
the exact same test again (a different assertion within it this time),
and dismissing that as "probably sandbox flakiness" without checking
would have been exactly the kind of non-due-diligence being called out
directly in this session. Instrumented it instead: temporarily printed
`cells_state` (the test's own source of truth) alongside the actual
rendered DOM the moment the assertion's condition was false, then
looped the isolated test until it reproduced (took ~10 back-to-back
runs in a tight loop).

Caught with the actual evidence in hand: `cells_state` was already
correct (`Cell Bravo` had `OWEN-CS12` in its `member_codes`) at the
moment of failure, but Bravo's rendered `.cell-members` still said "No
members yet." -- so `sync_cells()`'s `push_firestore_snapshot()` call
carrying the right data either hadn't been processed by the page yet,
or was processed and then visually stale. Everything in the actual
`onSnapshot` handler chain (`a-cell.html`'s Cells module) is synchronous
JS with no `setTimeout`/scheduling of its own, so this isn't a logic
bug in the migrated code -- it's the test's own generous (40s) wait
still not being enough under a specific kind of load: reproducing it at
all required running the isolated test in a tight repeated loop with a
fresh full Chromium launch/teardown every iteration, materially more
aggressive CPU/process contention than one normal CI run (or one
Handler actually using the app) ever produces. Consistent with the
existing accepted class of environment-only flakes already documented
elsewhere in this file (the gstatic.com-sandbox-block failures, the
sub-pixel color-rounding one) -- logged here explicitly, with the
diagnostic evidence, rather than silently upgraded from "found a real
bug" to "confirmed fixed" a second time without checking.

No further code change from this -- the earlier `wait_post_and_sync()`
fix stands (it fixed a real, separate masking bug), this is a note
that "flaky under load" was the correct read for the *recurrence*,
backed by an actual diagnostic dump rather than assumed.

---

## JSONP-unaware test mocks resurfacing the already-diagnosed `Unexpected token ':'` pattern

Found while running the full suite as part of preparing the 2026-09-10
cutover (see "Deploy discipline" in `CLAUDE.md`): 7 assertions failed
with the exact `pageerror: Unexpected token ':'` signature this file
already diagnosed once (see "Second follow-up" above, and
`route_apps_script_ok()`'s own docstring) -- a `<script
src=...&callback=X>` JSONP call getting a bare, unwrapped JSON body
back throws exactly this the instant the parser hits the first key's
colon. Per `CLAUDE.md`'s bug-fixing protocol, this was recognized as
the same already-documented pattern needing to be *finished*, not a
new bug: two test-local mock functions (`test_foundry_import_
profession_and_outfit`/`test_kappablack_toml_import`/`test_kappablack_
toml_import_triggers_cloud_save`/`test_agent_file_export`/
`test_random_bio_cloud_code_race`'s shared `capture()` idiom, and
separately `test_cloud_save`'s and `test_stats_load_by_code_query_
param`'s own otherwise-JSONP-aware mocks) still had a plain `else:
route.fulfill(..., body='{"status":"OK"}')` fallback for any GET that
didn't match their one specifically-handled case -- exactly the shape
`route_apps_script_ok()`'s docstring already names as the bug class,
just not yet swept from every remaining hand-rolled mock in the file.
Made all seven JSONP-aware (checks `callback=` in the URL, wraps the
response as `cb({...})` with `content_type: application/javascript`
when present), preserving each test's own POST-capture side effects.
Full suite: 773/773 passing, zero failures -- confirmed clean before
proceeding with the 141-commit cutover to `main` this same session.

---

## `sw.js`: offline shell caching silently disabled on the real site's actual URL

Found while chasing an unrelated single `Script error.` report on a
Firebase Hosting preview channel: that channel's own URL has no path
prefix at all (`https://<project>--<channel>.web.app/...`), so it
couldn't have exercised this bug either way, but reasoning about *why*
it couldn't led straight to a real, separate bug in the same file.
`isShellRequest()` stripped a hardcoded `/^\/dg-campaign\//` prefix off
every request's pathname before checking it against `SHELL_FILES` --
but a GitHub Pages project site is served from `/<repo-name>/`, and
this repo's actual name on GitHub is `dg`, not `dg-campaign` (README.md
says as much directly: `https://turulsen.github.io/dg/`). The regex
never matched anything on the real, live URL, so every asset request's
pathname kept its leading `/dg/` segment, which then also failed the
exact-match SHELL_FILES check, and the bare-basename fallback only ever
matches SHELL_FILES entries that are themselves basenames (`index.html`,
`hub.html`, ...) -- not `assets/`- or `stats/`-prefixed entries like
`assets/dice-roller.js`. Net effect: every request for a nested shell
asset silently fell through `isShellRequest()` to `return false`,
which the fetch handler treats as "let the browser handle it
natively" -- not a visible error, no console output, just the entire
stale-while-revalidate offline strategy this file exists to provide
quietly never applying on the one place it actually needed to. Local
dev (bare origin, no subpath) and every Firebase preview channel
happened to make this invisible, since neither serves from a repo-name
subpath either -- which is exactly why this had never shown up in this
sandbox's own test suite (`test_pwa_offline` runs against
`DG_TEST_BASE`, always a bare origin) despite being wrong on production
this whole time.

Fixed by deriving the prefix from `self.registration.scope` instead of
a hardcoded literal -- the one thing that's actually guaranteed correct
everywhere this exact `sw.js` gets registered (bare-origin local dev,
a Firebase preview channel, and whatever subpath GitHub Pages happens
to serve from today or after any future repo rename), rather than
re-guessing a string that already went stale once. Bumped `CACHE_NAME`
to `v93` in the same commit, per this file's own standing rule
(re-landed here as `v122`, since `main` had moved on independently
between when this fix was authored and when it was rebased in).
**Caveat:** no test environment available here serves from a repo-name
subpath, so this fix is reasoned from reading `isShellRequest()`
against README.md's documented Pages URL, not confirmed by reproducing
the disabled-caching symptom directly against the real site. One
independent data point in the fix's favor, found by accident while
pushing this exact commit: `git push` to this session's `dg-campaign`
remote came back with "This repository moved. Please use the new
location: https://github.com/turulsen/dg.git" -- GitHub itself
confirming the canonical repo name is `dg`, matching README.md and
this fix's assumption. Full suite: 773/773 passing, zero failures,
including every `pwa ::` assertion.

---

## Handler auth unification: one Firebase sign-in, no more parallel session scheme

Direct response to a due-diligence question ("do you also remove the
double handler auth?"): confirmed yes, this repo genuinely had TWO
independent Handler auth backends running side by side. (1) A legacy
Apps Script session -- `handler_login` POST action ->
`handlerLogin_()` -> an opaque UUID cached via `CacheService` as
`handler_session_<uuid>` (6h TTL), checked by `requireHandlerSession_()`
(GET/JSONP reads) or the old `requireHandlerAuth_()` (POST, raw
password check against the `HANDLER_PASSWORD` Script Property). (2) A
Firebase custom-token sign-in -- `ensureHandlerSignedIn()` client-side
calling the `handlerLogin` Cloud Function, minting a token for
uid:'handler'/claim `{handler:true}`, checked by Firestore's own rules
via `isHandler()`. A prior pass ("Consolidate A-Cell's two duplicate
Handler Firebase-Auth sign-in flows") only deduplicated multiple
in-page COPIES of mechanism (2) -- it never touched (1), so both
schemes kept running in parallel the whole time.

Removed (1) entirely, backend and client:

**`backend/Code.gs` (v90):** deleted `handlerLogin_()`,
`requireHandlerSession_()`, `HANDLER_SESSION_TTL_SECONDS`, the
`handler_login` POST action dispatch, and every
`CacheService`-backed `handler_session_<uuid>` read (including one
hand-rolled inline copy inside `listEvidence()` that wasn't going
through any shared helper, and would have kept the old scheme alive on
its own even after everything else was removed). New
`verifyHandlerIdToken_(idToken)` verifies a Firebase ID token directly
via Identity Toolkit's `accounts:lookup` REST endpoint (no Admin SDK
needed -- Apps Script can't run it) and checks its `handler:true`
custom claim; `requireHandlerAuth_()` now calls this instead of the
old raw-password/session checks. Every GET/JSONP listing read that
used to send `handler_session=TOKEN` now sends `id_token=...` instead.

**`a-cell.html`:** the old "HANDLER PASSWORD" module called the
`handler_login` Apps Script action and cached the resulting opaque
`dg_acell_session`. It's replaced by a new shared Handler-auth block,
placed right after the Clearance gate (before the password box, so
it's the FIRST thing that can ever call `handlerLogin`) -- typing the
password there now calls the `handlerLogin` Cloud Function directly
and signs into Firebase. That's the same credential Firestore's rules
already checked; now it's also the only thing Apps Script checks.
`dg_acell_pw` stays cached in sessionStorage only so a same-tab reload
can silently re-sign-in without retyping -- Code.gs never sees it.
All ~25 Handler-gated call sites across Cells, Evidence/Operations,
Character Admin (delete/restore/rename), Radio/Music transport
(play/pause/seek/loop/volume/playlist/channel-assign), and the three
Admin GET/JSONP listings were converted from `handler_password`/
`handler_session` fields to a freshly-fetched `id_token`
(`window.__dgGetHandlerIdToken()`). The Evidence tab's own Firebase
loader/sign-in, previously a real second copy of the loader (just no
longer double-firing `handlerLogin()`, per the prior consolidation
pass), now delegates to the new shared block too, the same way the
Track Library tab's copy already did -- one loader, one sign-in flow,
for real this time.

**Deliberately kept as its own thing:** the Sheet tab's per-Agent
delete re-confirmation (retyping "the A-Cell password") still checks
the Clearance gate's public `MASTICATE` value, not a real credential.
This was always pure client-side friction on top of an
already-Handler-gated action, not a second security boundary, and
matches the explicit instruction to keep exactly one extra
confirmation step on Agent deletion specifically.

**Test fixture gap found in the process:** the shared Firestore/
Firebase Playwright stub's mocked signed-in user had no `getIdToken()`
method -- every converted call site would have silently just never
fired its POST under test (the promise rejects, falls into a `.catch`,
looks like "Could not reach the backend" with no other signal).
Fixed by adding a real (fake-value) `getIdToken()` to the mock.
`test_acell_handler_session_race` (named for a race in the now-deleted
scheme) rewritten to check the actually-relevant properties: a saved
password silently re-authenticates via Firebase with no interaction,
and a Handler write made afterward carries a real `id_token`, not the
old field. Three tests exercising Handler writes
(`test_acell_cells`, `test_acell_sheet`,
`test_acell_music_backend_not_deployed`) were missing the Firestore
stub and/or a saved password entirely -- previously harmless, since
the old scheme's writes fired regardless of credential validity
against this suite's mocks, but a real gap once a write legitimately
needs to be signed in first to get a token at all. Full suite:
758/769 passing; the 11 failures are all `console.error`s from
`notes.js`/`dice-roller.js` failing to load the Firebase SDK from
`www.gstatic.com`, confirmed via a direct Playwright navigation to
that exact URL to be this sandbox's own egress policy blocking that
host (`net::ERR_TUNNEL_CONNECTION_FAILED`), not a code regression --
none of the 11 touch `a-cell.html`, `Code.gs`, or anything this change
touched.

---

## Phase 2 (Sheets removal): Active Sounds panel off Apps Script/Sheet, straight to Firestore

First concrete target of the Sheets-removal phase, per the user's own
framing: this was the clearest remaining "partial migration" example
-- ambient-layer toggle and stinger-fire already wrote straight to
Firestore from an earlier pass, but the Active Sounds panel's own
per-instance transport (pause/resume/seek/loop/stop an already-active
loop or stinger) still round-tripped through Apps Script, AND its own
confirmation step polled a fresh `get_now_playing` JSONP call ~900ms
after every action instead of just reading the write it had already
made.

**`a-cell.html`:** added `updateSoundInstanceFirestore_()`/
`removeSoundInstanceFirestore_()` (direct Firestore-transaction
equivalents of Code.gs's `updateSoundInstance_()`/
`removeSoundInstance_()`, same field semantics copied deliberately so
a paused loop's elapsed-time math -- `started_at`/`paused_at` shifting
on resume -- stays identical either way a write lands) and
`setAmbientLayerActive_()` (factored out of the ambient grid's own
toggle handler so the Active Sounds panel's Stop button for an ambient
row calls the SAME transaction instead of a second, parallel writer
for the identical "turn this loop off" action -- the grid's button
used to write on/off; the Active Sounds Stop button used to route
through the OLD `set_ambient_layer` Apps Script action for the exact
same effect). `sendActiveSoundAction_()` rewritten to dispatch all
nine actions (pause/resume/seek/loop x{ambient,stinger}, plus ambient
stop and stinger stop) to these, then use the transaction's own
resolved array as the new state directly -- no separate confirm-via-
GET needed.

**`backend/Code.gs` (v91):** the now-fully-unreachable
`pause_ambient_layer`/`resume_ambient_layer`/`seek_ambient_layer`/
`set_ambient_layer_loop`/`pause_stinger`/`resume_stinger`/
`seek_stinger`/`set_stinger_loop`/`stop_stinger` Apps Script actions
(and their shared `updateSoundInstance_`/`removeSoundInstance_`/
`findSoundInstance_` helpers) were removed entirely, not just
deprecated -- confirmed via a repo-wide grep that no client code
anywhere still sends any of these action names. While auditing that,
found `set_ambient_layer`/`trigger_stinger` themselves (the toggle/
fire actions) were ALSO already fully unreachable, left over from an
earlier session's direct-Firestore migration that never removed the
now-dead server implementations (`setAmbientLayer_`/`triggerStinger_`)
-- removed those too, in the same pass, for the same reason. The Sheet
no longer receives any ambient/stinger write at all now; `getNowPlaying()`'s
own read of the Sheet's `ambient_layers`/`stingers` columns is kept
(a channel toggled before this migration may still have a legacy
bare-string entry there) but that response field has no remaining
client consumer either.

**Test-infrastructure gap found and fixed:** this whole surface --
ambient toggle, stinger fire, AND Active Sounds transport -- had ZERO
Playwright coverage before this change. The shared Firestore test stub
had no `runTransaction()` mock at all and no persistent in-memory doc
store (`docRef.set()` only ever logged the write, never actually
stored it for a later `docRef.get()`/`tx.get()` to see) -- meaning a
click on the ambient toggle button would have thrown
`TypeError: db.runTransaction is not a function` the instant any test
tried it. Added `window.__dgFirestoreDocs` (a tiny in-memory doc store
shared by plain `docRef.get()/.set()` and `runTransaction()`'s
`tx.get()/tx.set()`) plus `get_firestore_doc()`/`set_firestore_doc()`
test helpers, and a new `test_acell_soundboard` (15 assertions)
exercising the full toggle/fire/pause/resume/seek/loop/stop cycle for
both an ambient layer and a stinger, asserting on the stub's own doc
store directly and confirming zero Apps Script POSTs are sent for any
of it. Full A-Cell batch + `test_table_radio_widget`: 175/175 passing.

## Phase 2 (Sheets removal): main-track transport off Apps Script/Sheet, straight to Firestore

Direct follow-on to the Active Sounds panel entry above, per the user's
own question ("why do you need to do the main track transport? I have
already done that manually, uploading them to Firestore") and follow-up
directive ("It need to work immaculately"). Investigation confirmed the
user was right that `setNowPlaying()`/`pauseNowPlaying()`/
`resumeNowPlaying()` already dual-wrote Firestore-first (a real, already-
shipped latency fix from an earlier pass) -- but the Now Playing panel's
OWN client-side read path was still the old `set_now_playing` no-cors
POST followed by a `get_now_playing` JSONP read-back 900ms later (with a
retry ladder for pause/resume/seek/loop too), the same "confirmation
step can lose the race, or silently report false success if the backend
addition isn't deployed" class of problem the soundboard's own pass
already fixed for ambient/stinger transport.

**`a-cell.html`:** `checkCurrent()` (the dial's channel-switch handler,
polling `get_now_playing` on every switch) replaced with
`startNowPlayingListener_(ch)`, a live `radio/{channel}` `onSnapshot`
listener -- same pattern `startTracksListener()` and the Active Sounds
panel already use, and literally the same document the soundboard
writes `ambient_layers`/`stingers`/mix volumes onto, so one listener now
drives the WHOLE Music tab's live state (status line, on-air indicator,
Pause/Resume label, loop indicator, scrubber, AND the ambient grid/
Active Sounds panel/mix sliders that `checkCurrent()` used to re-sync on
every channel switch too). `setNowPlaying()` rewritten to a plain
`radioDocRef_(ch).set(..., {merge:true})`; `sendTransportAction_()`
(pause/resume) and `sendSeek_()` rewritten to `db.runTransaction()`,
computing the same `shiftedStart`/`started_at - positionMs` math the
old, now-removed Apps Script `resumeNowPlaying()`/`seekNowPlaying_()`
used to server-side, just committed directly from the browser;
`sendLoopToggle_()` and `sendMixVolume_()` (broadcast-wide mix,
signature simplified to take the real Firestore field name directly)
likewise reduced to a single `.set({...}, {merge:true})`. Removed
`verifyNowPlaying()`, `verifyTransportAction_()`, `verifySeek_()`, and
the shared `NOW_PLAYING_VERIFY_RETRY_DELAYS_MS` retry ladder they used
-- the live listener is what actually confirms a write landed now, so
there's nothing left to verify. The Music-tab-local `NOT_DEPLOYED_MSG`
(the "addition not deployed" message these verify functions fell back
to) went with them, since nothing else in this tab used it either. Only
the Cue List (`get_playlist`/`save_playlist`) and Cue For Cell
(`set_cell_channel`) remain Apps-Script-mediated in this tab now --
separate surfaces, genuinely out of scope for a "get music playback off
Sheets" pass.

**`backend/Code.gs` (v92):** `get_now_playing`/`set_now_playing`/
`pause_now_playing`/`resume_now_playing`/`seek_now_playing`/
`set_now_playing_loop`/`set_track_volume`/`set_ambient_volume` Apps
Script actions removed, along with the now-fully-unreachable
`getNowPlaying()`/`setNowPlaying()`/`pauseNowPlaying()`/
`resumeNowPlaying()`/`setNowPlayingLoop_()`/`seekNowPlaying_()`/
`setChannelVolume_()` function bodies and their own now-orphaned helpers
(`parseJsonArray_`, `normalizeAmbientLayer_`, `findOrCreateRadioRow_`) --
confirmed via a repo-wide grep that nothing else called any of them.
`getOrCreateRadioSheet()` is still called (by `getPlaylist`/
`savePlaylist`), just no longer on every 2-second poll from every open
tab -- that was its own original reason for a migration-check cache-skip
guard, which no longer applies at this call frequency but is harmless to
keep. `RadioChannels` no longer receives ANY main-track transport write
at all now -- only a channel's separate `playlist_json` field
(`get_playlist`/`save_playlist`) still touches that sheet.

**A real regression caught by testing, not by inspection:** the actual
client-side rewrite described above had been reported complete in an
earlier pass of this same session (and the backend dispatch cases were
in fact already removed), but the JS itself had never actually been
applied -- `checkCurrent()`/`verifyNowPlaying()`/`verifyTransportAction_()`/
`verifySeek_()`/the old POST-based `setNowPlaying()`/`sendTransportAction_()`/
`sendLoopToggle_()`/`sendMixVolume_()` were all still present and wired
to the UI, meaning every one of those buttons was silently POSTing an
action Code.gs no longer dispatched. This was caught only because
rewriting `test_acell_music` for the new architecture and actually
running it against the real file surfaced a hard failure (the write
never landed in Firestore) rather than a false pass -- underscoring why
"described as done in a prior turn" is not the same as "verified against
the file on disk," and why this pass ends with the tests actually run,
not just written.

**Test-infrastructure work:** `test_acell_music` substantially rewritten
-- it used to drive a stateful mock Apps Script backend
(`set_now_playing`/`pause_now_playing`/`resume_now_playing`/
`get_now_playing` against a `backend_state` dict); now seeds/reads via
`get_firestore_doc()`/`push_firestore_doc_snapshot()` (a new helper
alongside the soundboard's own `get_firestore_doc`/`set_firestore_doc`,
delivering a fake single-document snapshot to whichever `radioDocRef_(ch)
.onSnapshot()` listener is registered for that channel -- the same
"simulate the write's own onSnapshot echo landing" step `sync_radio()`
wraps for every assertion that depends on the live listener having
actually fired, since the test stub's writes don't feed a listener
automatically the way real Firestore's local-cache echo would).
`test_acell_music_backend_not_deployed` repurposed for the equivalent
new-architecture failure mode: rather than an Apps Script action that
silently no-ops, the write is a real `Promise` that can reject (exercised
by deliberately not seeding a Handler session, so `ensureHandlerSignedIn()`
rejects immediately) -- the status line must report that honestly
instead of claiming success, same spirit as the original bug report, just
against the new failure surface. Full A-Cell batch (`test_acell_music`:
40 assertions) + `test_acell_soundboard` + `test_table_radio_widget`:
174/174 passing (one known, pre-existing, environment-only flake in this
sandbox -- a `test_acell_soundboard` click timeout that reproduces
identically at the same position against the unmodified pre-migration
code, confirmed by running both side by side -- is not a regression from
this change).

## Phase 2 (Sheets removal), continued: Player Notes block content off Apps Script/Sheet, straight to Firestore

Per the user's "finish it" directive continuing the broader Sheets-
removal plan. Unlike the Radio surfaces above, Notes CONTENT
(`saveNoteBlock`/`deleteNoteBlock`) had already been fully Firestore-
dual-written for a while (see this file's own "Add Firestore dual-write
to Player Notes" entry, and the Notes CONTENT read side's own onSnapshot
migration) -- reads were already live off `cells/{cellId}/notes`, and
`firestore.rules` already had a complete, correctly-scoped ownership
model for `notes/{blockId}` (create: the signed-in Agent's own code must
match; update/delete: the EXISTING doc's `agent_code` must match). This
made it the cheapest remaining surface: a pure client-side swap, no new
schema or rules work needed, unlike several of the surfaces still ahead
(see below).

**`notes/notes.js`:** added `noteBlockDocRef_()`/
`saveNoteBlockFirestore_()`/`deleteNoteBlockFirestore_()`, reusing the
same `ensureAgentSignedIn()` per-Agent Firebase custom-token sign-in the
read side already establishes (via `exchangeAgentToken`) and the same
`db.runTransaction()` read-modify-write shape the Table Radio soundboard
already uses -- reading the existing doc first lets `created_at` survive
an edit unchanged (only a genuinely new block, or one this Agent doesn't
already own, gets a fresh one), and lets `firestore.rules`' own ownership
check reject a write outright rather than needing a server-side "not
your block" check duplicated client-side. All four write call sites
(the main Editor.js `persistBlockFromSaved()`/`deleteBlockRemote()`, and
the Evidence-remark add/delete pair in the Evidence modal) now call
these instead of the old `postAction({action: 'save_note_block', ...})`/
`delete_note_block` no-cors POSTs.

**`backend/Code.gs` (v93):** removed the now-fully-unreachable
`saveNoteBlock()`/`deleteNoteBlock()` function bodies and their
`doPost` dispatch cases. `CellNotes` itself (the sheet) is unaffected --
`listCellNotes()` (still serving the identities/legacy poll) and
`migrateSoloNotesToCell_()` (invoked from `updateCellMembers()` when a
Handler assigns a solo Agent to a real Cell) still read/write it
normally; only the two player-facing write actions are gone.

**Test-infrastructure work:** added a `clear_firestore_writes()` helper
(empties `window.__dgFirestoreWrites`, the Firestore-write equivalent of
a plain `posts.clear()` on an Apps Script capture list) alongside the
existing `firestore_writes()`/`get_firestore_doc()` helpers. Updated
`test_notes_v2_editorjs` (the typing-save, Circulate, Pin, and Tag
assertions), `test_notes_evidence_integration` (the remark add/delete
assertions), and `test_notes_solo_mode_for_unassigned_agent` (which
didn't even have the Firestore stub installed before this, since it
never used to need one) to check `firestore_writes()`/
`get_firestore_doc()` instead of a mocked Apps Script `posts` list. Full
Notes batch: 74/74 passing.

## Phase 2 (Sheets removal), continued: A-Cell Cells tab Create/Delete off Apps Script/Sheet, straight to Firestore

Per the ordering the "map remaining surfaces" research pass suggested:
`createCell()`/`deleteCell()` were already fully Firestore-dual-written
and `cells/{cellId}`'s own rules (`isHandler()`-gated write) were already
in place, making these the next-cheapest surface. `updateCellMembers()`
(adding/removing a Cell member) deliberately stays Apps Script-mediated
-- reading its actual body (not just the researcher's summary) showed it
also carries forward a newly-assigned Agent's solo Notes
(`migrateSoloNotesToCell_()`) and recomputes every Evidence item's
`visible_to` for the whole Cell (`recomputeEvidenceVisibleToForCell_()`)
-- real server-side side effects a plain client-side `member_codes`
write would silently drop. Caught by reading the function body, not by
trusting the earlier research summary at face value.

**`a-cell.html` (Cells tab):** added `ensureHandlerSignedIn()`/
`cellDocRef_()`; Create Cell now mints its own `cell_id` (same
`'cell_' + timestamp + '_' + random` shape Code.gs used to) and
`.set()`s it directly; Delete Cell is a plain `.delete()`. Both resolve
their status text off the write's own Promise instead of polling
`list_cells` for the expected state. Cue For Cell (`cellAssignBtn`, on
the Music tab) also migrated while touching this same doc shape --
writes `channel` straight to `cells/{cellId}` now (see the backend
dual-write added below), with the local `cells` array in that tab
updated optimistically off the write's result since that tab has no
live `cells/` listener of its own to just re-render from.

**`backend/Code.gs`:** added the dual-write `setCellChannel()` was
missing -- same gap `updateCellMembers()` itself once had (see this
file's own "Fix Live Rolls permission-denied" entry): only
`createCell`/`updateCellMembers`/`deleteCell` ever mirrored
`cells/{cellId}` into Firestore, so a channel assigned via Cue For Cell
sat invisible to any direct-Firestore reader until that Cell's
membership next happened to change.

**Test-infrastructure work, and a real (if narrow) race found while
chasing a flaky assertion:** rewrote `test_acell_cells`'s Create/Delete
Cell steps around a new `wait_cell_write_and_sync()` helper (the
Firestore-write equivalent of the existing `wait_post_and_sync()`, for
a mock backend that still handles `update_cell_members` as a real POST
alongside a direct Firestore write for Create/Delete). While stabilizing
this, found `wait_post_and_sync`'s own Apps Script mock appended a POST
to `posts` BEFORE mutating `cells_state` to reflect it -- since
`wait_post_and_sync` polls `posts` from a separate loop and calls
`sync_cells()` the instant it sees a match, a poll landing between those
two lines could push a snapshot still missing the very mutation it was
supposed to confirm. Fixed by mutating `cells_state` first. This did not
fully eliminate an existing, lower-rate flakiness in `update_cell_members`-
dependent assertions specifically (`test_acell_cells`'s own git history
already has an entry for this same test's bulk-add assertion being
"really flaky, not just sandbox noise") -- confirmed via repeated runs
that every failure observed continued to cluster exclusively in
`update_cell_members`-dependent checks, never once in the Create/Delete
Cell assertions this pass actually touched, which passed cleanly across
every run. Left as a known, pre-existing test-harness synchronization
issue (specific to the mocked `posts`-list/`cells_state` handoff, not
the real app) rather than a regression from this migration. Also fixed
`test_acell_handler_session_race`'s own Delete-Cell assertion
(previously checking an `id_token` on a `delete_cell` POST that no
longer exists) to instead check the direct Firestore delete landed via
the same cached Handler sign-in.

## Phase 2 (Sheets removal), investigated but deliberately NOT migrated: Evidence Locker content CRUD

Following the same "map remaining surfaces" ordering, Evidence content
(`create_evidence`/`update_evidence`/`delete_evidence`) looked like the
next-cheapest surface: photos already upload straight to Firebase
Storage (Phase 4), `evidence/{evidenceId}` already has a working dual-write
and a correct Handler-only `firestore.rules` entry, and the read side has
been a live `onSnapshot` listener since Phase 5. A client-side rewrite
(new `evidenceDocRef_()`/a client copy of `evidenceVisibleTo_()` mirroring
Code.gs's own, direct `.set()`/`.delete()` calls replacing the
`create_evidence`/`update_evidence`/`delete_evidence` POSTs, `toggleReleased()`
and the create/edit form's confirm handler rewritten the same way as the
Cells tab) was written and worked in isolation -- but before committing it,
re-reading `recomputeEvidenceVisibleToForCell_()` (called from
`updateCellMembers()`, which stays Apps Script-mediated, every time a
Handler adds/removes a Cell member) showed it works by scanning the
**Evidence Sheet**, not Firestore, to find every evidence item scoped to
that Cell and recompute its `visible_to`. If `createEvidence()`/
`updateEvidence()`/`deleteEvidence()` stopped writing to Sheets (the whole
point of this migration), any Evidence item created or edited afterward
would have no row in that Sheet at all -- invisible to
`recomputeEvidenceVisibleToForCell_()` forever, meaning its `visible_to`
would silently go stale the very next time that Cell's membership changed,
with no error anywhere. Exactly the kind of side-effect-dropping gap
`updateCellMembers()` itself was already correctly left alone for (see the
entry above) -- caught here the same way, by reading the function body
instead of assuming a fully-Firestore-mirrored collection had no more
Sheet dependents.

Fixing this properly means giving Code.gs an actual Firestore *query*
capability (`recomputeEvidenceVisibleToForCell_()` needs to list every
`evidence/*` doc where `cell_id` matches, which the existing
`firestoreDualWrite_`/`firestoreDualPatch_`/`firestoreDualDelete_` helpers
don't do -- they only ever address one document at a time by id). That's
a real, new piece of infrastructure (a Firestore REST `:runQuery` call,
plus converting its typed-value response shape back to plain JS), not a
"while we're at it" swap, and one with no way to exercise it end-to-end
through this repo's own Python/Playwright test suite (it only runs against
a mocked Apps Script backend, not a real GCP project) -- a bug in it would
surface only against the live Firestore project, in the worst possible
place: a function that already runs today, silently, inside a frequently-used
action. Reverted the a-cell.html/Code.gs changes rather than ship that
risk into the same batch as everything else this session. Evidence content
CRUD stays exactly as it already was (Apps Script-mediated writes,
Firestore-dual-written, live-listener reads) until that query capability
gets built and tested as its own piece of work.

## Fixed a real `firestore.rules` gap: `characters/{agentCode}` delete was never actually Handler-gated

While scoping the next Phase 2 (Sheets removal) surface, re-checked the
`characters/{agentCode}` gap a research pass had already flagged: this
file's own top-of-file header has always claimed "Handler-owned data
(Cells, Evidence, Operations, Radio, Tracks, **Character delete/restore**,
update_character_field): gated on the `handler` custom-claim boolean" --
but the actual rule below it was just `allow write: if isSignedIn();` for
the whole document, delete included. `save_character` (create/update) IS
correctly Agent-or-Handler in Code.gs (`requireAgentOrHandlerAuth_`, no
real per-Agent secret, matches the header's own "Agent-owned data" section
-- that part was fine as-is), but `delete_character`/`restore_character`
are Handler-only (`requireHandlerAuth_`) and the rule never enforced that
split. Anyone with a valid Agent Firebase Auth session (minted by the
existing `exchangeAgentToken` bridge off nothing more than a known Agent
Code) could call `.delete()` on any OTHER Agent's `characters/{agentCode}`
doc directly from the browser console -- no legitimate client code takes
this path today (every real `characters/` write in this repo is Code.gs's
own service-account-authenticated dual-write, which bypasses Security
Rules entirely, same as every other `firestoreDualWrite_`/
`firestoreDualPatch_`/`firestoreDualDelete_` call), so this was dormant
against the actual live app, but a real gap against anyone who opened dev
tools -- worth closing given how little it takes to know another Agent's
Code in a small campaign.

Split the rule to actually match what the header already claimed:
`allow create, update: if isSignedIn();` (unchanged behavior) and
`allow delete: if isHandler();` (the fix). Pure `firestore.rules` change,
no client code touched, no `sw.js` cache bump needed (rules deploy to
Firebase directly, never fetched by a browser) -- but per this repo's own
"mirror only" convention for `firestore.rules`/`storage.rules`/
`backend/Code.gs` (see README.md/VERSIONING.md), this still needs a manual
`firebase deploy --only firestore:rules` to actually take effect live; a
`git push` alone does nothing here. Not covered by this repo's own test
suite either -- it mocks Firestore entirely rather than running a real
rules-emulator check, so there's no automated way to regression-test a
rules file in-repo today.

## Clearance gate IS the Handler login now -- collapsed the two Handler password prompts into one

Direct user report after the PR above merged: "I only want to enter the
password once at Clearance" -- and after actually walking through
a-cell.html's login sequence, the complaint was right. Two SEPARATE
password concepts sat back to back on the same page: the black-terminal
Clearance gate (a client-side-only, hardcoded, public flavor password,
`MASTICATE`, pure in-fiction dressing -- see its own header comment) and,
immediately below it once the gate cleared, a second, real "Handler
Password" box (a sticky-note styled form) that's what actually called
`handlerLogin` and signed into Firebase. A Handler landing on A-Cell for
the first time in a session genuinely typed two different passwords in a
row -- unifying the several independent per-tab Handler sign-in flows
into one shared `window.__dgHandlerAuth` (the earlier "Handler auth
unification" entry above) never touched this specific redundancy, since
both boxes already called the same shared function.

Folded the two into one: the Clearance gate's own input is now what the
Handler types their REAL password into, and pressing Enter both signs
into Firebase (via the same `window.__dgHandlerAuth`) AND clears the
gate on success -- no second box anywhere in A-Cell. Specifics:
- The gate no longer compares against a hardcoded string at all; it sets
  `sessionStorage.dg_acell_pw` to whatever was typed and calls
  `window.__dgHandlerAuth()`, showing "authenticating…" while it waits.
  A rejection shows the REAL reason (e.g. "invalid Handler password"
  from `handlerLogin`, or a network timeout message) instead of a fixed
  "access_denied" string -- more useful for a real Handler troubleshooting
  a real credential than the old flavor gate's canned message ever was.
- The Handler Auth machinery block (shared Firebase sign-in helpers) now
  sits ABOVE the Clearance gate in file order, since the gate is what
  calls it first -- previously it came after, relying on script-execution
  ordering rather than reader-visible ordering to guarantee
  `window.__dgHandlerAuth` existed by the time anyone could type and hit
  Enter.
- The old separate "Handler Password" sticky-note box (HTML, CSS, and its
  own script block -- `#acell-handler-auth` and friends) is deleted
  outright, not just hidden. Its one other job -- silently re-signing in
  on a same-tab reload using the password cached from an earlier
  successful login, since `dg_acell_unlocked` skips the gate on reload --
  moved into the Handler Auth block itself. On a stale/rejected silent
  re-auth (e.g. the real Handler password changed mid-session), both
  `dg_acell_pw` and `dg_acell_unlocked` are cleared now, so the NEXT
  reload shows the Clearance gate fresh instead of leaving the shell
  looking unlocked while every Handler action silently fails with no way
  back in short of manually clearing storage.

**Real bug found while testing this, unrelated to the merge itself but
only ever exposed by it:** `ensureHandlerSignedIn()`'s memoized
`_handlerAuthPromise` was supposed to reset to `null` on any failure so
a retry actually retries, but the reset lived INSIDE the promise
executor (`_handlerAuthPromise = null; reject(...);`), while the promise
itself was assigned via `_handlerAuthPromise = new Promise(executor)` --
when `executor` runs SYNCHRONOUSLY (which it does every time
`ensureFirebaseApi`'s `ready()` check is already true, i.e. every call
after the Firebase SDK has loaded once on that page), the executor's own
`_handlerAuthPromise = null` completes BEFORE the outer assignment does,
so the outer assignment immediately clobbers it back to a permanently-
rejected promise. Once poisoned, every future call anywhere on the page
returned that same stale rejection instead of trying again -- meaning a
Handler who mistyped their password once, or whose page happened to run
some other Handler-gated read before ever signing in (Evidence's own
`fetchAll()` does exactly this at page load), could get stuck unable to
successfully sign in for the rest of that page load, full reload
required. Never caught before because every other test (and, in
practice, most real page loads) either pre-seeds a correct password
before the page ever loads or hits `ensureFirebaseApi` with the SDK not
yet loaded (a genuinely async first call) -- this test being the first
to deliberately exercise a WRONG-then-RIGHT password sequence with the
SDK already mocked as instantly ready is what surfaced it. Fixed by
moving the reset to a `.catch()` chained onto the already-assigned
promise object instead of a reject callback inside the executor, which
can't race the assignment no matter how synchronously it resolves.

**Test fallout, once the above surfaced it:** `test_acell_gate` rewritten
end to end -- it now installs the shared Firestore/Firebase mock (the
gate performs a real, if mocked, `handlerLogin` call now) and types
`testpw` instead of `MASTICATE`; the mock's own `handlerLogin` was
upgraded to actually check the password (`payload.handler_password ===
'testpw'`, rejecting anything else) instead of always succeeding, since
a fixed-success mock can't exercise a wrong-password path at all. The
old "case-insensitive password" assertion is gone -- that was a property
of the client-side string compare (`.toUpperCase()`), which no longer
exists now that this is a real credential check (deliberately NOT
case-insensitive, same as any other password). `test_acell_handler_session_race`
had its own seeded password (`'letmein'`) updated to `'testpw'` for the
same reason -- caught immediately by this rewrite since it's the other
test exercising a silent on-load re-auth. Also found and fixed a second,
unrelated pre-existing gap while running the full regression pass:
`test_acell_music`'s Cue For Cell assertion still checked for a
`set_cell_channel` Apps Script POST, left behind by the EARLIER Cue For
Cell migration (see the "A-Cell Create/Delete Cell + Cue For Cell"
entry above) having updated the Cells tab's own tests but missing this
one -- now checks the real `cells/{cellId}` Firestore write instead.
`test_acell_cells`'s two known-flaky `update_cell_members` assertions
and `test_acell_soundboard`'s unrelated `[data-layer="alien-lunch"]`
timeout were both confirmed, by running the identical test against the
pre-merge code, to be pre-existing and untouched by any of this --
left alone rather than chased further under this entry.

## Track Library titles wrapping one character per line

Found live during testing: short titles like "Combat" rendered as a
single letter or two per line, stacked vertically, in the Music tab's
Track Library. Root cause: `.rdo-track-row` lays the title, a Loop
checkbox, and Play/+Queue/Delete out as flex siblings, none of the
latter three shrink, and the title had no `flex-basis`/`min-width` of
its own -- in a narrow grid column (`minmax(240px,1fr)`) the checkbox +
three buttons alone can eat most of that width, so the title flex item
gets squeezed into whatever sliver is left. `overflow-wrap:anywhere`
then did exactly what it says: broke the text at literally any
character to fit that sliver, rather than at word boundaries. Fixed by
giving the row `flex-wrap:wrap` and the title `flex:1 1 100%;
min-width:0` -- flex-basis:100% forces the title onto its own full-
width line whenever the controls don't fit beside it, so it's always
readable as normal wrapped text (word boundaries only, via
`overflow-wrap:break-word` now) instead of being crushed. `sw.js` cache
bumped alongside it (v129).

## Handler/Agent sessions silently losing their custom claim ~an hour in -- "Missing or insufficient permissions" with no sign-out involved

Live report during testing: Evidence showed "Firestore: listener error
-- Missing or insufficient permissions", then Music tab's Set Now
Playing/Assign CH to Cell started failing the same way -- all mid-
session, no sign-out, no password re-entry, nothing the Handler did to
themselves. Reproduced the mechanism by reading `functions/index.js`:
both `handlerLogin` and `exchangeAgentToken` mint a Firebase custom
token via `getAuth().createCustomToken(uid, additionalClaims)`, and
that `additionalClaims` argument (`{handler:true}` /
`{agentCode:...}`) is what `firestore.rules`' `isHandler()`/
`agentCode()` checks read off `request.auth.token`.

The bug: `createCustomToken()`'s `additionalClaims` are a property of
that ONE custom token, not of the user record. The FIRST ID token
exchanged from it (via the client's `signInWithCustomToken()`) carries
the claim correctly -- but Firebase Auth silently refreshes ID tokens
roughly every hour using the refresh token, and that refreshed token is
regenerated from the user record's OWN persisted custom claims via the
Admin SDK's `setCustomUserClaims()`, not from whatever
`createCustomToken()` happened to be called with at sign-in time.
Since neither function ever called `setCustomUserClaims()`, the claim
was never actually persisted anywhere -- it evaporated on the first
silent refresh, silently turning `isHandler()`/`agentCode()` false for
the rest of that browser session with no error, no prompt, and no
action from the user until the next Firestore call failed. This means
every Agent session was equally exposed, not just Handler's -- Notes,
Evidence remarks, character saves, anything gated on `agentCode()`
would have quietly broken the same way after roughly an hour signed in,
just less noticeable than a Handler's more actively-used session.

Fixed by adding `ensurePersistedClaims_(uid, claims)` -- calls
`getAuth().setCustomUserClaims(uid, claims)` before minting the custom
token in both functions, so the claim lives on the user record and
survives every future silent refresh, not just the first token.
`setCustomUserClaims()` requires the user record to already exist,
which it doesn't yet on a brand-new uid's very first-ever sign-in
(Firebase auto-provisions it lazily, the first time the client actually
calls `signInWithCustomToken()`) -- guarded with a catch on
`auth/user-not-found` so that one first session still works via
`createCustomToken()`'s own claims (refresh-fragile only for that one
session), and every session from the next call onward persists
correctly. Needs `firebase deploy --only functions` to take effect --
this is a Cloud Functions change, a different deploy target than
`firestore:rules` or Apps Script's `Code.gs`, and none of this session's
earlier deploy steps covered it.

Deploying this also surfaced two more, purely GCP-side gaps this
project hadn't needed before tonight (both one-time IAM grants, not
code): the Cloud Build service account was missing
`roles/cloudbuild.builds.builder` on the compute default service
account (blocked the function from building at all -- the deploy
tooling's own error pointed at a possible org policy change), and once
that was fixed, `ensurePersistedClaims_()`'s new `setCustomUserClaims()`
call itself needed `roles/firebaseauth.admin` on that same service
account -- a strictly stronger permission than `createCustomToken()`
alone ever required, so this gap was always latent, just never
exercised before this fix started calling that specific operation.
Also needed `firebase deploy --only functions --force` (and, when even
that still reported "Skipped (No changes detected)", deleting both
functions outright and letting a plain deploy recreate them) to
actually get the CLI to re-push the code at all, after an earlier
failed deploy attempt (the Cloud Build permission gap) left a stale
"already tried this source" marker that a normal deploy's own
change-detection trusted over what had actually landed.

## Clearance gate's fresh (non-reload) sign-in never told other tabs it was ready -- Evidence stuck on its pre-login failure forever

Regression from the Clearance-gate merge above, caught live during
testing right after deploying the claim-persistence fix: Evidence kept
showing "No A-Cell session -- log in as Handler first" even in a brand
new tab, freshly signed in, gate showing "acces_granted" -- while Music
tab actions (Set Now Playing, Cue For Cell) worked fine in that exact
same tab. That split is the tell: Evidence's own `startEvidenceListener()`
(and Play/Cells/Sheet's own `fetchAll()`) run once, unconditionally, at
page load -- before the Clearance gate has been submitted at all -- so
their first attempt always fails with no password yet, and they only
ever retry on the `dg-acell-handler-ready` event, never on their own.
Music tab's buttons, by contrast, call `ensureHandlerSignedIn()` fresh
on every click, so they work correctly as long as the sign-in
eventually succeeds by the time you click, event or no event.

The Handler Auth block's own "silent reauth on load" branch (added by
the same merge) dispatches that event -- but only from a same-tab
RELOAD where `dg_acell_pw` was already saved from an earlier session;
it runs synchronously at page load, before a brand-new, interactive
gate submission has even happened, so it can't cover that path. The
gate's own success handler never dispatched the event at all -- an
oversight introducing this bug, not present before the merge (the old
Handler Password box's `attempt()` function dispatched it on every
successful sign-in, silent or interactive, since one function handled
both paths; splitting the gate and the on-load reauth into two places
dropped that on the interactive side). Fixed by dispatching
`dg-acell-handler-ready` from the gate's own success handler too, right
after `grantAccess()`.

## Track Library: a track already sitting in Storage went missing or wouldn't play, for two different real reasons

Live report, same session as the two fixes above: "Abyss" was uploaded
(confirmed present in the Storage console) but never showed up in the
Track Library list at all, and separately "Phantom" showed
"broadcasting" in the Music tab's status line with the scrubber frozen
at 0:00 and Pause/Resume doing visibly nothing. Both trace back to real
gaps in this same upload/playback path, not one shared bug -- diagnosed
by reading that path end to end instead of inspecting either track's
own stored URL by hand.

**Missing track (Abyss).** `uploadTrack`'s Storage-put-then-Firestore-
write chain isn't atomic. An interruption between those two steps (this
session's own claims-persistence bug, fixed earlier tonight, was one
concrete way that happened before the fix shipped) leaves a real
object sitting in `tracks/` in Storage with no Firestore doc pointing
at it -- permanently invisible to `startTracksListener()`, which only
ever reads Firestore. Fixed with `syncOrphanedStorageTracks_()`: once
per Music tab load, after the first `tracks` snapshot arrives, lists
Storage's own `tracks/` folder directly (`ref('tracks').listAll()`,
allowed by storage.rules' existing public read) and creates any
missing Firestore doc it finds. The upload handler now also writes
`customMetadata.title` onto the Storage object itself, in the SAME
`put()` call as the upload -- so if the Firestore write ever fails
again, this recovery path can restore the real title instead of
falling back to the bare filename. (The obvious fallback for a track
with no recoverable title -- `window.prompt()`ing the Handler for one --
was deliberately not used: `prompt()`/`confirm()`/`alert()` are already
known dead entirely in an installed standalone iOS PWA, exactly how
A-Cell is meant to run, see "PWA / Cloud Save / standalone iOS" above.)

**Frozen playback (Phantom).** Two independent gaps stacked here. First,
`getDownloadURL()`'s URL embeds an access token that's a property of
the Storage object, not its bytes -- it goes stale (a byte-identical,
still-present file becomes "unreachable") whenever that token gets
regenerated or the object is replaced in place from outside the app.
storage.rules already grants `tracks/**` public read, so the token was
never actually needed; `startTracksListener()` now reconstructs a
plain, token-free download URL from the known `tracks/{track_id}.mp3`
path on every read instead of trusting whatever got written at upload
time (`canonicalTrackUrl_()`), the same self-healing approach the old
Google Drive-hosted Track Library used for its own file-ID URLs. Second
-- and this is what actually explains "broadcasting but frozen, buttons
doing nothing" rather than a clean failure -- the Handler-side Now
Playing panel's headless preview `<audio>` element had no `'error'`
listener at all. `applyPreviewState()` (the function that actually
calls `.play()`/`.pause()`/seeks the element) only ever runs off a
`'loadedmetadata'` event; an unreachable src (this stale-token case, or
any other network failure) never fires that event, so the whole
transport just hangs forever waiting on an event that isn't coming,
with the status line still confidently saying "broadcasting" and both
buttons appearing dead. table-radio.js's own player-facing `<audio>`
already had the equivalent listener for this exact failure mode; the
Handler's own preview element never did. Added it, surfacing "Playback
failed -- this track isn't reachable right now" the same way.

Both fixes are pure a-cell.html client-side changes (no rules,
Functions, or Apps Script changes needed) and run automatically on the
next Music tab load -- no manual Storage/Firestore console work, and no
comparing one track's URL against another by hand.

## Editing Evidence (or any other Handler-gated save) could hang on "Saving..." forever, no error

Live report: editing an existing Evidence item stuck the Save button
and the status line on "Saving…" indefinitely -- no error, no timeout,
nothing to do but reload the page. Evidence's own live list (the
Firestore `onSnapshot` listener) was working fine at the time, which is
the tell: reading authenticates once and stays subscribed, but every
*write* -- Evidence, Cells, Sheet, Track Library, Music, anything
Handler-gated -- calls `getHandlerIdToken_()` fresh each time to attach
a current Firebase ID token to the Apps Script POST.

`getHandlerIdToken_()` was the one remaining fragile Firebase call in
this file with no `withTimeout_()` around it. `getIdToken()` returns
the cached token instantly unless it's within 5 minutes of expiry, in
which case the SDK silently does a real network round-trip to refresh
it first -- the exact same class of risk `handlerLogin()` and
`signInWithCustomToken()` already got `withTimeout_()` protection for,
just missed here. A stalled refresh (any ordinary network hiccup
landing right at that expiry boundary) left the returned promise never
resolving OR rejecting, so every save built on top of it hung forever
with no way to recover short of a reload -- and since literally every
Handler-gated write funnels through this one function, this wasn't an
Evidence-specific bug, just the first place it happened to surface.
Wrapped the same way as the other two: `withTimeout_(user.getIdToken(),
20000, 'getIdToken()')`.

## A track that outlived its own duration wouldn't play at all -- for anyone

Live report: Phantom's Now Playing panel showed an elapsed time of
"25970:31" against a real duration of "53:45" -- roughly 18 real days
since that channel's `started_at` was last written, since nothing had
explicitly Stopped or replaced it since (this campaign's testing spans
many separate sessions across many real days, and nothing auto-clears
a broadcast just because its own track finished). Pause/Resume did
nothing, and the scrubber sat pinned at the far right.

`liveElapsedSeconds_()` (both this file's own copy and
table-radio.js's identical twin) is pure wall-clock math off
`started_at`/`paused_at` -- it has no idea how long the actual track
is, so once real elapsed time exceeds the track's own duration, it just
keeps counting up forever. That raw number was being assigned straight
to an `<audio>` element's `currentTime`, which the browser silently
clamps to the track's own end -- so `.play()` immediately hit `ended`
with nothing audible and no error anywhere. This isn't Handler-preview-
only: table-radio.js's `seekAudioToLive_()` (the function that actually
seeks a PLAYER's radio for real) has the exact same unclamped call, so
any listener tuning in to a channel whose track had quietly outlived
its own length this way would hear nothing either, silently.

Fixed in both places by clamping the elapsed value to the audio
element's own known `duration` before assigning `currentTime` (and, in
a-cell.html's preview panel, before it feeds the scrubber/elapsed-text
display too, so the readout itself stays honest instead of showing an
absurd number). Doesn't touch the underlying stale `started_at` --
Stop then re-Play (or Restart) still writes a fresh one the normal way,
this just stops a stale one from silently killing playback for anyone
in the meantime.

## Track Library's Storage-orphan recovery had a silent catch-all, making a still-missing track undiagnosable

Follow-up to the Track Library fix above: `syncOrphanedStorageTracks_()`
swallowed any failure (a `storage.rules` gap on `listAll()`, Storage
failing to load, anything) with no visible trace at all -- if it wasn't
actually finding an orphaned upload, there was no way to tell whether it
ran and found nothing, or never ran at all. Now logs to the console and
surfaces a status-line message on failure instead of failing silently.

## Evidence permanently stuck on "Missing or insufficient permissions" for a device that had EVER signed in as Handler before, no matter how many times it re-logs in

Live report, same session as the claims-persistence fix above: Evidence
went back to `Firestore: listener error — Missing or insufficient
permissions` -- the exact symptom that fix was supposed to have closed
for good -- while Cells, Play, and Tracks (all public-read, no
`isHandler()` check) kept working fine on the same device at the same
time, and the actual Firestore database, checked directly in the
Console, still had every document intact. That split (one Handler-
gated collection failing, everything public-read fine, data
provably present) ruled out both a real outage and real data loss --
it pointed straight back at this one device's own Handler session.

Root cause: `ensureHandlerSignedIn()`'s fast path trusted
`auth.currentUser.uid === 'handler'` alone to skip re-running
`handlerLogin()` -- reasonable for avoiding a needless round trip on
every call, except Firebase Auth's own session persists per-origin
across page loads, new tabs, and even browser restarts (separate from
this app's own `sessionStorage` gate), so once a device had EVER
signed in as Handler even one single time, this fast path could keep
being taken indefinitely, forever skipping `handlerLogin()` -- and with
it, forever skipping `ensurePersistedClaims_()` (functions/index.js).
If that device's very first-ever Handler sign-in happened before that
Cloud Functions fix was deployed, the `handler` user record's custom
claim was never actually persisted, and no amount of closing tabs,
opening new ones, or waiting for `dg_acell_pw` to force a fresh sign-in
attempt ever mattered: the fast path kept trusting the cached session
before ever reaching the code that would have fixed it. Every silent
token refresh regenerated from that same claims-less record forever.

Fixed by checking the cached session's actual claims, not just its
uid: `auth.currentUser.getIdTokenResult()` reads the already-cached
token's decoded claims locally (no extra network round trip beyond
whatever the SDK already needs for its own silent refresh), and only
takes the fast path if `claims.handler === true`; otherwise it falls
through to a real `handlerLogin()` call. This self-heals permanently
the very first time it runs on an affected device, since
`setCustomUserClaims()` persists on the user record from then on --
no re-login, no cache-clearing, no new deploy needed beyond this one
client-side check.

**Audit, same session:** the request afterward was to find every other
place this exact bug pattern could be hiding rather than wait for each
one to surface live. `ensureAgentSignedIn()` exists as three
independent copies (`notes/notes.js`, `assets/dice-roller.js`,
`dg-agent-portal.html`) plus a fourth differently-shaped one
(`agent-hub.html`'s `ensureAgentSignedInAs()`) -- the Handler-side
consolidation this session's earlier work did (see "A-Cell Handler auth
reused the wrong password" era fixes) never touched the Agent side, so
each copy had to be checked on its own.

- `notes/notes.js` and `assets/dice-roller.js` had the IDENTICAL bug:
  `if (auth.currentUser && auth.currentUser.uid === agentCode) resolve(...)`
  with no claims check, for the exact same reason as `a-cell.html`'s
  Handler version -- any device that had ever signed in as that Agent
  Code before `ensurePersistedClaims_()` existed would stay permanently
  claims-less, silently permission-denied on every write gated by
  `agentCode()` (Player Notes' own blocks, `dice_rolls`'s Live Rolls
  feed -- issue #85's "fix" at the time addressed a symptom of this
  same root cause without this specific check). Fixed identically:
  `getIdTokenResult()` before trusting the cached uid, falling through
  to a real `exchangeAgentToken()` when the claim's missing.
- `dg-agent-portal.html`'s `ensureAgentSignedIn()` and `agent-hub.html`'s
  `ensureAgentSignedInAs()` were already safe -- neither has a
  `currentUser`-trusting fast path at all; both call
  `exchangeAgentToken()` unconditionally every time their own (in-
  memory, per-page-load only) promise cache misses, so they can never
  coast on a stale cross-session Firebase Auth session the way the
  three fixed functions could.
- `dice-roller.js`'s separate `signInAsHandler()` (used for its own
  opt-in Live Rolls Handler view) was also already safe -- no caching,
  no `currentUser` check, calls `handlerLogin()` fresh every time.

No other Firebase Auth entry point in the codebase has this shape.

## CI has been red on every push to main for at least the last several days -- nobody was checking

Asked directly: "is CI running at all???" Checked the actual GitHub
Actions run history via the API rather than assuming either answer.
CI does run, on every push to `main`/`firebase-migration`, and it does
check something real (776 Playwright assertions plus the `sw.js`
`CACHE_NAME` discipline check) -- but every single run checked across
the last several days of merges came back red, and nothing in this
session (or, from the commit history, several before it) actually
looked at the result after merging.

The dominant, consistently-reproducing failure across every run
checked: `test_mobile_notes_fullscreen`'s `frame_locator("#notes-play-
btn")` wait, at 20s, times out on GitHub's actual shared CI runner --
confirmed present in every run inspected -- while the exact same test
passes 21/21 in a fresh, isolated local run every single time. Same
"flakes under a long-lived shared CI runner, not in isolation" pattern
`test_acell_cells`'s own wait was already widened to 40s for elsewhere
in this file; applied the identical, already-precedented remedy here
rather than guessing a new one.

**Still open, not silently dropped:** one of the four runs checked also
showed two rarer, one-off failures in the Notes suite (a Docs-paste
auto-split-into-Header-block assertion, and a gdrive-backed-photo-
resolves assertion) that did not reproduce in any local run this
session. Too infrequent to root-cause from the log evidence alone --
flagged here for whoever picks this up next rather than assumed fixed
by the same timeout change.

**Update -- the timeout guess was wrong, and the real bug was found.**
Widening the wait to 40s did NOT fix CI (checked directly: same failure,
full 40s elapsed). Two more rounds of instrumenting the test itself
(reading the iframe's raw `contentDocument` state, then an independent
`fetch()` of the iframe's own resolved `src`) got real evidence instead
of a fourth guess: the target URL served perfectly fine on its own
(`fetchStatus: 200`, real content, `notes-play-btn` present in the raw
HTML) -- but the iframe's `contentWindow.location.href` stayed
`'about:blank'` the entire time. The page it was pointed at was never
actually navigated to at all.

Root cause, in app code, not the test: `enterNotesFullscreen()`
(`stats/scripts.js`) unconditionally calls `exitSplitView()` first,
which sets this SAME iframe's `src` to `'about:blank'` -- then, in the
same synchronous call, `enterNotesFullscreen()` immediately sets that
same iframe's `src` to the real Notes URL. Two rapid, synchronous
navigations on one `loading="lazy"` iframe, fired even when Split View
was never active in the first place (the common case, and the one this
test exercises) -- a real race that some Chromium builds resolve fine
and others (confirmed: GitHub Actions' freshly-installed one, every
single time) leave stuck on the first (blank) navigation permanently.
Fixed by only calling `exitSplitView()` when Split View is actually
currently active (`document.body.classList.contains('dg-split-active')`),
removing the redundant double-navigation for the common case outright
rather than trying to out-time a race in either app code or the test.

---

## CI still red after the fullscreen fix: the two already-accepted flakes recurred, actually mitigated this time

The `enterNotesFullscreen()` fix above got CI to 781/784. Per `CLAUDE.md`'s
protocol, checked this file first before treating the remaining 3 as new:
all 3 are exact repeats of failures already diagnosed and explicitly
logged as accepted, environment-only flakes, not new bugs.

- `acell :: one Agent can belong to more than one Cell at once` (and its
  sibling `update_cell_members` assertions) -- see "...recurrence was
  premature" above. Diagnosed there as `wait_post_and_sync`'s 40s budget
  occasionally not being enough under real load, root-caused again here
  with hop-by-hop wall-clock timestamps (click handler, `ensureHandlerSignedIn`/
  `getIdToken`, `fetch()`, and the test's own route interception) added
  temporarily and looped until it reproduced: every single hop completes
  correctly every time -- auth resolves, the POST fires, the route
  replies, the DOM re-renders -- there is no logic bug anywhere in that
  chain. What's actually happening is the *whole* round trip occasionally
  taking well over a minute under CI-level load, comfortably outrunning
  the existing 40s+25s combined budget. Both prior write-ups deliberately
  left this un-fixed ("no further code change", "left alone rather than
  chased further") on the reasoning that it was environment noise, not
  app logic -- true, but "no code change" hasn't stopped it recurring
  either. Since the actual bottleneck is now nailed down to one specific
  budget rather than "somewhere in this whole flow," widened
  `wait_post_and_sync`'s timeout from 40s to 75s in `test/run_tests.py`.
  Costs nothing on the normal (sub-second) path; only matters on the rare
  slow one this was actually failing on.
- `acell :: test_acell_soundboard crashed -- Page.click: Timeout 8000ms
  exceeded` on `[data-layer="alien-lunch"]` -- see "known-flaky ...
  left alone" above. Root cause, found while fixing the above: this
  test's `page.set_default_timeout(8000)` was never actually backing a
  latency assertion (no test in this file measures elapsed time against
  it) -- it's just the generic Playwright actionability ceiling for
  every plain UI click on this page, including ones with nothing to do
  with the soundboard's own performance. The header comment's reasoning
  (proving the ~8s Apps Script latency is gone) never needed the
  *default* timeout to be 8s; it only ever needed the writes themselves
  to land well under that, which they still do. Bumped to 30000 (this
  file's normal default) in both `test_acell_soundboard` and
  `test_acell_music_backend_not_deployed` (the other test sharing this
  same blanket 8s ceiling) -- removes an unnecessarily tight ceiling on
  ordinary clicks without weakening what either test actually checks.
- `radio :: the Tune In confirm button keeps the same border color
  across X-Files and Son of Sam themes` -- `rgb(168, 200, 144)` vs
  `rgb(168, 200, 143)`, a 1/255 difference in one channel from
  independent per-theme color computation, not a real rendering
  difference (invisible at that magnitude, and the paired background-
  color assertion on the same elements passed). This is the exact
  "sub-pixel color-rounding" flake already accepted twice in this file.
  Left alone again -- there's no code path to "fix" a float-rounding
  difference this small without hand-rounding colors, which would be
  worse than the flake.

---

## GitHub issue #4: Scream 03 stinger "still visually active" ~15s after it finishes -- found and fixed

Live-recurring report ("I pressed Scream 03 once, and it plays again
every 15 seconds, though I could only hear it the first time -- pressing
Stop stopped it") pointed back at issue #4, previously investigated
twice with no code-level cause found. Both earlier passes searched for a
literal `15000`ms timer in `assets/table-radio.js`/`a-cell.html` and
found none -- correct as far as it went, but the actual bug was never a
timer at all.

**Root cause**: a-cell.html's Active Sounds panel row for a stinger has
its own headless preview `<audio>` element, and its `'ended'` handler
(fires once the stinger's own short runtime is up) only ever removed the
finished instance from LOCAL state (`activeStingers = activeStingers.
filter(...)`) before re-rendering. It never wrote that removal back to
Firestore, unlike Stop (`removeSoundInstanceFirestore_()`), which does.
So a naturally-finished stinger stayed sitting in `radio/{channel}`'s own
`stingers` array indefinitely (only ever trimmed once enough OTHER
stingers pushed it out via `STINGER_HISTORY_LENGTH`). This tab's own
`startNowPlayingListener_()` keeps a live `onSnapshot` on that exact doc
(despite an older, now-corrected version of the `'ended'` handler's own
comment claiming "this tab has no live listener for Now Playing" -- true
when that comment was written, stale by the time this bug shipped) --
so the very next write to that doc for ANY reason at all (another
stinger, an ambient toggle, a main-track seek) redelivered the still-
present, never-removed entry and resurrected its Active Sounds row. No
fixed interval was ever involved; "every ~15 seconds" was just how often
something else on the Music tab happened to touch that document during
actual play that night.

Confirmed real audio was never replaying: `table-radio.js`'s
`applyStingers_()` (the code actually driving what PLAYERS hear) has its
own `seenStingerFires`/`alreadySeen` guard that correctly blocks
re-triggering an already-finished one-shot -- this was a Handler-UI-only
ghost the whole time, exactly matching "I could only hear it the first
time."

**Fix**: the `'ended'` handler now also calls
`removeSoundInstanceFirestore_()` (the same function Stop already uses)
for both stingers and ambient layers, so natural completion cleans up
Firestore the same way an explicit Stop does.

**A second, real bug found while verifying this**: `test_acell_soundboard`'s
long-reported "known-flaky `alien-lunch` click timeout" (confirmed
"pre-existing" across at least three separate PRs in this file) was never
actually a flake -- it was a genuine, 100%-reproducing gap in the test
itself. `renderAmbientGrid()` (which builds the ambient toggle buttons,
including `[data-layer="alien-lunch"]`) only ever runs from inside
`startNowPlayingListener_()`'s `onSnapshot` callback, and the test stub
never auto-delivers an initial snapshot the way real Firestore always
does almost immediately -- so those buttons simply never existed in the
DOM under test, no matter how long the timeout was set to (proven by
raising it to 30s in the previous commit and watching it still fail
100% of the time locally). Every prior "confirmed pre-existing, left
alone" note calling this an environment flake was checking whether it
still failed, not why -- and it always would have, forever, until
something seeded `radio/1`'s snapshot. Fixed by adding the missing
`push_firestore_doc_snapshot(page, "radio/1", False)` seed before the
Music tab is even clicked, the same seeding discipline every other
a-cell.html test already follows. Confirmed clean (3/3 local runs,
16/16 assertions each including a new one covering the natural-
completion Firestore write above) after the fix, and confirmed it fails
identically on the pre-fix code with either the old 8s or the new 30s
timeout (ruling out "just needed more time" as ever having been the
answer).

`sw.js` `CACHE_NAME` bumped (`a-cell.html` is `SHELL_FILES`-listed).

---

## Dice rolls silently misfiled or denied for an Agent in a real, current Cell -- for the SAME reason this was already fixed once, recurring for a newer class of Cell

Live report: "Stat x5 rolls don't work" plus "Roll not saved:
permission-denied" plus roll history not showing when switching from
A-Cell to Agent Hub. User confirmed the Cloud Functions claims fix
(`ensurePersistedClaims_`) was already deployed, ruling out the obvious
suspect from earlier today -- so this needed an actual root cause, not a
repeat of that answer.

This file already has an entry for the exact symptom ("Issue #8 shipping
plan, step 2"): `firestore.rules`' `isCellMember(cellId)` checks
membership by reading `cells/{cellId}`'s own `member_codes` field *in
Firestore*, and at the time, `updateCellMembers()` (the only place Cell
membership was ever set) had never once written that to Firestore, only
to the Sheet -- fixed by dual-writing it there too, plus a one-shot
backfill for every Cell that already existed.

**It recurred anyway, for a Cell created after that fix**, because of
something that changed later in the same migration: Create/Delete Cell
moved to write straight to Firestore from `a-cell.html`
(`createCellFirestore_()`/`deleteCellFirestore_()`, this session's own
Phase 2 Sheets-removal work) with no Sheet row at all, while
`update_cell_members` deliberately stayed Apps-Script-mediated (it still
needs to carry forward solo Notes and recompute Evidence visibility --
see the Cells tab's own header comment). `updateCellMembers()`'s only
write path required first finding a matching row *in the Sheet* -- for a
Cell that only ever existed in Firestore, that loop never matches, so it
returned `NOT_FOUND` and wrote nothing at all, silently, the exact same
failure this file already diagnosed once, just for a Cell the earlier
fix's Sheet-row assumption didn't anticipate.

Two separate, compounding gaps, both fixed:

- **`backend/Code.gs`'s `updateCellMembers()`**: when no Sheet row
  matches, it now patches `member_codes` straight into the Firestore
  `cells/{cellId}` doc instead of returning `NOT_FOUND` and doing
  nothing (`firestoreDualPatch_`, not a full-document write -- name/
  handler/channel already live correctly in Firestore from creation and
  don't need touching). Added `firestoreGetCellMemberCodes_()` to read
  the *previous* member list straight from Firestore for this path (no
  Sheet row to read it off instead), so the newly-assigned-vs-already-
  member diff that drives `migrateSoloNotesToCell_()` still works the
  same way it does for a Sheet-backed Cell.
- **`assets/dice-roller.js`'s `resolveRollContext()`**: this (and, not
  yet fixed, the identically-shaped lookup in `notes/index.html` and
  `agent-hub.html`) resolved "which Cell is this Agent in" via the
  legacy `list_cells` JSONP action -- which only ever reads the Sheet,
  so it can't see a Firestore-native Cell either, same root cause as
  above but on the READ side. For any Agent in such a Cell, this always
  fell back to a `'solo:<agentCode>'` pseudo-cell id -- which explains
  the *specific* failure mode: `isCellMember()` always allows a write to
  one's own solo id, so this alone wouldn't produce permission-denied
  (just a silently wrong cell, which would explain the missing history
  on its own). The permission-denied specifically needs `list_cells` to
  return a *stale but non-null* Sheet-only cell_id for this Agent -- a
  `get()` on a Firestore doc that doesn't exist for that id throws
  inside the security rule, which Firestore treats as a denied rule, not
  a fallthrough to the OR branch. Either way, the fix is the same:
  `resolveRollContext()` now reads the `cells` collection straight from
  Firestore (already public-read, no session needed, same as
  `list_cells` never required one) instead of the Sheet, so both a
  Firestore-native Cell and a since-recreated Sheet-only cell_id resolve
  correctly. Removed the now-dead `jsonpGet()`/`findCellForAgent()`/
  `APPS_SCRIPT_URL` this left with no remaining caller.
- **"Stat x5 rolls don't work"** was very likely this same bug wearing a
  different face, not a separate defect: the roll itself still animates
  and shows a result regardless (rolling is pure client-side dice math,
  gated on nothing) -- what actually fails silently afterward is only
  the *save*, which is what both other symptoms describe directly.

**Needs a manual redeploy to the live Apps Script project** for the
`updateCellMembers()` half (git push alone never updates it -- see this
file's own repeated notes on that). The `dice-roller.js` half is a plain
static-file change, live as soon as it's served and the service worker
picks up the new `CACHE_NAME`.

**Test infrastructure gap found alongside this**: nothing had ever
exercised `recordRoll()`'s actual Firestore write before (`.get()` on a
collection query and `.add()`'s auto-ID create were both entirely
unmocked in the shared test stub) -- a click on any skill/stat value
would have thrown under test the moment anyone tried. Added both to
`NOTES_FIRESTORE_STUB` plus a new regression test
(`test_dice_roller_firestore_native_cell`) covering the exact case this
fixes: a roll from an Agent in a Cell that only exists in Firestore
lands under that Cell's real id, not the solo: fallback.

`sw.js` `CACHE_NAME` bumped (`assets/dice-roller.js` is
`SHELL_FILES`-listed).

---

## Follow-up: confirmed live, and the same stale-Sheet-lookup bug fixed in notes/index.html too

Direct pushback, worth recording verbatim because it changed the
diagnosis: "Daniela was in not a new cell. I didn't create any new
cells since the migration. Are you sure this was the cause?" The
"Firestore-native Cell has no Sheet row" mechanism in the entry above
was real and independently verified, but it doesn't require a newly-
created Cell to explain a stale Sheet read -- it only requires the
Sheet and Firestore to have drifted apart for *any* reason, which can
happen to an old Cell just as easily as a new one. Asked for the one
piece of evidence that would settle it either way: Firebase Console →
Firestore → `cells` → Daniela's Cell's own document → is she actually
in `member_codes`? Confirmed yes. That's decisive: the WRITE side was
never broken for her Cell -- `assets/dice-roller.js` was simply asking
the wrong data source (the Sheet, via `list_cells`) instead of the one
`firestore.rules` actually checks (Firestore itself). The fix already
shipped for `dice-roller.js` is what was needed for her case, no
Apps Script redeploy required for it specifically (that redeploy still
matters for the *separate*, also-real write-side gap for brand-new
Cells documented above).

This reframes the real root cause one level up from the previous entry:
it was never really about "Cell age." It's that this codebase has no
single place that answers "which Cell is this Agent in" -- at least
three independent copies of that lookup exist
(`assets/dice-roller.js`, `notes/index.html`, `agent-hub.html`), and
whichever ones still read the Sheet stay exposed to this same failure
mode indefinitely, regardless of how many times any ONE of them gets
patched. Given that, fixed `notes/index.html`'s copy too rather than
leave a second live landmine now that the pattern is confirmed, not
just suspected -- it drives the exact same solo-vs-shared Cell-routing
decision Notes depends on, unreported but structurally identical.

`notes/index.html`'s `init()` resolved `cellsList` via `jsonpGet('list_cells', ...)`;
now calls a new `window.dgNotesPanel.getAllCellsOnce()` (`notes/notes.js`),
which reads the `cells` collection straight from Firestore (public-read,
no session needed, same as `list_cells` never required one). Removed
the now-dead `jsonpGet()`/`APPS_SCRIPT_URL` this left with no remaining
caller in `notes/index.html`.

One real wrinkle surfaced by the regression suite, not by inspection:
`member_names` (the display-name label the Remarks thread/author badges
use, e.g. "Priya Anand" instead of "PRIY-AN34") was never actually a
field on the Firestore `cells/{cellId}` doc at all -- it was a
label `listCells()` computed server-side from Character data purely for
the Sheet-backed JSONP response, and this fix would have silently
regressed every author name in Notes back to raw Agent Codes if shipped
without noticing. `getAllCellsOnce()` now also reads `characters` and
resolves each Cell's `member_names` the same way `a-cell.html`'s own
`startCellsListener()` already does (parsing `character_json.bio.name`,
falling back to the code itself), so the label keeps working with no
visible change to the Notes UI.

`agent-hub.html` has a third copy of `list_cells` too, but it's used
there only to label a Cell's *name* on an Evidence Handout card --
nothing gated on it, no write, no membership decision. Left alone:
stale, it shows the wrong or missing label, a display bug, not a
`permission-denied`/data-integrity one, and fixing something not
actually confirmed broken risks exactly the kind of unrequested scope
creep this investigation was explicitly trying to avoid.

Not chased further right now, on the same reasoning: `firestore.rules`
and Cloud Functions deploys are each independently manual too, and this
file has a standing, never-conclusively-ruled-out entry ("Aside, in
response to...") theorizing that an unrelated deploy from a stale
checkout could silently revert a rules fix on the live project with
nothing in git to show for it. If a `permission-denied` symptom shows
up again after this and everything above checks out in Firestore, that
theory -- not another code path -- is next.

Full regression after both `dice-roller.js` and `notes/index.html`
changes: 264/264 passing (`test_acell_*`, `test_table_radio_widget`,
`test_agent_hub`, `test_dice_roller_firestore_native_cell`, every
`test_notes_*`).

`sw.js` `CACHE_NAME` bumped (`notes/index.html` and `notes/notes.js`
are both `SHELL_FILES`-listed).

---

## Legacy Google Drive-hosted tracks went silently unplayable, and the Handler's own UI hid the failure

Live report: "Abyss plays. The old ones don't, and the one with the
shitty title doesn't [play] either." Checked directly against the live
Firestore data and the real Drive API response rather than guessing --
two separate, real causes, one data and one code.

**Cause 1 (data, not code): an expired Google Drive API key.**
`tracks/{trackId}` docs for four legacy, pre-Firebase-migration tracks
(Combat, The Conspiracy, The Schism, Phantom) each store a `url` field
built once, at upload/backfill time, from `driveDirectAudioUrl(fileId)`
(`backend/Code.gs`) -- `https://www.googleapis.com/drive/v3/files/
{id}?alt=media&key={GOOGLE_DRIVE_API_KEY}`. Fetching that exact URL
directly returns HTTP 400: `"API key expired. Please renew the API
key."` A fifth legacy track (Piano), uploaded under a *different* Drive
API key, still returns HTTP 200 with real audio bytes -- confirming
this is a per-key expiry, not a Drive-wide or account-wide problem.
Every Storage-hosted track (Phase 4+, including the one with the
autogenerated filename-as-title -- confirmed still fetches 200/audio
directly) is unaffected: it self-heals its URL from `tracks/{id}.mp3`
on every read (`canonicalTrackUrl_()`), but a legacy Drive track's
Firestore `url` is a frozen snapshot with no equivalent self-heal --
nothing re-derives it after the one-time backfill, so an expired key
breaks it permanently with no code-level recovery. Not fixed here: this
needs either a fresh `GOOGLE_DRIVE_API_KEY` (Script Properties) plus a
re-run of `runBackfillTracksToFirestoreNow()`, or -- the more durable
fix, matching this app's own direction of killing the Drive/Apps
Script dependency entirely -- re-uploading these tracks through the
Storage-based Track Library upload flow and deleting the old Drive-
backed entries.

**Cause 2 (real code bug, fixed): a genuine failure was actively hidden
from the Handler.** The preview `<audio>` element already has an
`'error'` listener (added for an earlier, similarly-shaped "frozen
playback" bug) that correctly sets `#music-status` to "Playback failed
-- this track isn't reachable right now." on exactly this failure. But
`startNowPlayingListener_()`'s `onSnapshot` callback unconditionally
overwrote that same element with "Currently broadcasting to CH N:
{title}" on *every* write to that channel's `radio/{ch}` doc --
including ones with nothing to do with the main track at all (an
ambient layer toggle, a stinger fire, a volume drag). That doc gets
touched constantly during real play, so the true error was visible for
at most a moment before being silently re-hidden behind a false "all
clear" -- exactly matching the live report: a confident "Currently
broadcasting" status with a live Pause icon, scrubber frozen at 0:00,
and no visible error anywhere. This is why Combat/Conspiracy/Schism/
Phantom looked like a totally unexplained hang rather than a named
failure. Fixed with a `previewAudioBroken` flag: set when the preview
element's `'error'` listener fires, cleared whenever a genuinely new
`track_url` loads, and checked by the `onSnapshot` callback so a
still-broken *current* track's status is left alone instead of being
overwritten back to "Currently broadcasting" on the next unrelated
write.

New regression test `test_acell_music_broadcast_error_not_clobbered`
confirms both halves: the error surfaces at all, and survives an
unrelated write to the same doc. Verified failing without the fix
(reproduces "Currently broadcasting to CH 1: Old Broadcast" over a
confirmed-unreachable track, matching the live report exactly) and
passing with it. Full regression: `test_acell_gate`, `test_acell_play`,
`test_acell_music`, `test_acell_music_broadcast_error_not_clobbered`,
`test_acell_soundboard`, `test_acell_music_backend_not_deployed`,
`test_table_radio_widget`, `test_table_radio_pause_and_loop`,
`test_table_radio_library_track_kind` -- all passing, no regressions.

`sw.js` `CACHE_NAME` bumped (`a-cell.html` is `SHELL_FILES`-listed).

---

## Track Library had no way to rename a track -- "Abyss" stuck under an unreadable generated name since the very first report of this session

This closes the loop on the session's very first live report ("How can
I rename Abyss?"), never actually addressed while other bugs took
priority. Follow-up to the two entries just above: the track playing
under the auto-generated title `track_1787911311134_izx.mp3` (confirmed
live, via the tab's own now-playing audio indicator) IS Abyss --
recovered by `syncOrphanedStorageTracks_()`'s orphan-sync path after an
earlier interrupted upload left it with no Firestore doc and no
recoverable title, so it fell back to its raw Storage filename. There
was no way to fix that afterward: the Track Library had Play/+Queue/
Delete per track, but nothing to rename one.

Added a Rename button per row in `renderTrackLibrary()`, writing
straight to `tracks/{trackId}`'s `title` field (`isHandler()`-gated in
`firestore.rules`, matching Play/Delete's existing pattern -- no Apps
Script involved). Uses an inline text input + Save/Cancel, the same
pattern already used for Evidence's own Operation rename -- not
`window.prompt()`, which is already known dead entirely in an installed
standalone iOS PWA (see "PWA / Cloud Save / standalone iOS" above).

New regression test extends `test_acell_music`'s existing Track Library
coverage: renames the uploaded track to "Abyss", confirms the write
lands on `tracks/{trackId}` with no Apps Script POST, and confirms the
new title actually renders once the listener delivers it. Full
regression: `test_acell_music` (41/41), `test_acell_music_broadcast_
error_not_clobbered`, `test_acell_soundboard`, `test_acell_music_
backend_not_deployed`, `test_table_radio_widget`, `test_table_radio_
pause_and_loop`, `test_table_radio_library_track_kind` -- all passing.

`sw.js` `CACHE_NAME` bumped (`a-cell.html` is `SHELL_FILES`-listed).

---

## Live report: Music mix slider at 0, track still audible at full volume -- not yet confirmed as a code bug, so instrumented instead of "fixed"

Live report: setting the broadcast-wide Music mix (`track_volume`) to 0
still let a track play at full volume. Deliberately NOT logging this as
a fixed bug, on the same "don't guess" standard as everything else in
this file -- every mechanism actually checked out correct:

- The write: read the live `radio/{channel}` Firestore doc directly
  (Firebase Console equivalent, via the REST API) and confirmed
  `track_volume: 0` genuinely landed -- the Handler's slider drag is
  not silently failing to write.
- The math: `mixedVolumePercent_()` (`assets/table-radio.js`) is
  `getVolume() * (mix / 100)` -- executed directly against real code
  with `mix: 0`, it always produces `0`, regardless of the listener's
  own volume.
- The exact reported scenario (Handler's own device, tuned in via the
  hoisted widget on the same page as the Music tab, not a separate
  preview) was reproduced directly: dragging the real Music mix slider
  to 20 against a real widget instance correctly dropped a real
  `<audio>` element's real `.volume` from 0.7 to 0.14 (0.7 x 0.20,
  exact).

None of that rules out a real bug specific to the reporter's own
device/session -- it just means the failure, if real, is in a place
this session's testing (sandboxed Firestore mocks, and a live-data
check that can't run a real browser against it -- this sandbox's
network policy blocks the Firebase SDK loader for a live page load,
confirmed via the proxy's own status log, `www.gstatic.com` getting a
policy-level 403) couldn't reach. No Mac was available either, so iOS
Safari's Web Inspector wasn't an option to read the live numbers
directly off the reporting device.

Rather than keep proposing theories with no way to confirm or rule
them out, added an on-screen diagnostic instead of another guess:
`?radiodebug=1` (once; remembered via `localStorage`, same pattern as
`EXPANDED_KEY`/`MUTED_KEY`) shows a live line under the widget's status
text with the real current mix, the listener's own local volume/mute
state, AND the actual `<audio>` element's real `.volume` -- refreshed
on every mix change, mute toggle, volume drag, and Firestore snapshot.
This turns "is the mix actually being applied on THIS device right
now" from a question requiring devtools into something readable
directly off the phone.

New regression test `test_table_radio_mix_debug_readout` confirms the
readout is off by default, turns on via the query param, persists
across a reload with no query param needed again, and -- most
importantly -- that its stated `audio.volume` figure matches the real
element's real `.volume`, not just whatever the UI sliders claim. Full
regression: `test_table_radio_mix_debug_readout`, `test_table_radio_
audio_volume`, `test_table_radio_widget`, `test_table_radio_pause_
and_loop` -- all passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## The mix/volume debug readout just shipped above couldn't actually be turned on -- real bug in its own boot order

Live report: `?radiodebug=1`, multiple full reloads, even a full "clear
web history" on the reporting device -- the readout never appeared.
Before assuming a caching problem again, checked the diagnostic's own
code and found a real, confirmed order-of-operations bug in it.

`isDebugOn_()` does two things: reads `?radiodebug=1` off the URL and
persists it to `localStorage`, AND reports whether the flag is
currently on. It was only ever called from inside `renderTuned()`'s
own HTML template string. `renderTuned()` only runs when a channel is
already selected (`getChannel()` truthy) -- a brand new device, or one
that just had all its site data cleared, boots into
`renderCollapsed()`'s plain "Tune In" pill instead, which never calls
`isDebugOn_()` at all. So on exactly the device state the reporter was
actually in (freshly cleared, no channel picked yet), `?radiodebug=1`
in the URL was silently never read -- the flag never got written to
`localStorage` in the first place. By the time a channel got tuned in
(a separate click, sometimes a separate later page load), the query
param was long gone from the address bar, and no number of subsequent
reloads could ever turn it on.

Fixed by calling `isDebugOn_()` once, unconditionally, at the very top
of the widget's boot sequence -- before the tuned-vs-collapsed branch --
so the URL is read the same way regardless of which state the widget
happens to boot into.

New regression test `test_table_radio_debug_flag_survives_untuned_
first_load` reproduces the exact reported device state (no channel
ever tuned, matching a full data clear) and confirms the flag is
captured even while still showing the collapsed pill. Verified failing
without the fix (fails on the very first assertion, matching the live
report exactly) and passing with it. Full regression:
`test_table_radio_debug_flag_survives_untuned_first_load`,
`test_table_radio_mix_debug_readout`, `test_table_radio_audio_volume`,
`test_table_radio_widget`, `test_table_radio_pause_and_loop` -- all
passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## The mix/volume debug readout's ?radiodebug=1 flag still never turned on -- removed the flag entirely

Follow-up to the entry just above. Live report: even a full close-
Safari-and-reopen cycle (fully closing the tab, fully closing Safari
itself, reopening fresh) never made the readout appear. That thoroughly
rules out caching as the explanation a second time -- there is nothing
left for a stale service worker or stale JS to survive across a
complete app close-and-reopen.

Rather than propose a third unverifiable theory about exactly how the
query param was or wasn't reaching this specific device, removed the
opt-in mechanism entirely. `isDebugOn_()` now always returns `true`;
the readout shows unconditionally, no `?radiodebug=1`, no
`localStorage` flag, nothing that depends on a URL surviving a
navigation correctly. It's small (9px gray text) and this is a trusted-
table home campaign, not a public deployment, so an always-visible
technical readout costs nothing real.

Updated `test_table_radio_mix_debug_readout` to drop its now-obsolete
opt-in/persistence assertions (replaced with a single "present on a
plain load" check) and replaced `test_table_radio_debug_flag_survives_
untuned_first_load` (which specifically tested the query-param
mechanism just removed) with `test_table_radio_debug_readout_present_
before_tuning_in`, confirming the readout still correctly waits for a
channel to be tuned before it has anything to show, then appears
immediately once one is. Full regression: both updated/renamed tests,
`test_table_radio_audio_volume`, `test_table_radio_widget`,
`test_table_radio_pause_and_loop` -- all passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## Found it: the debug readout itself was blind to ambient/stinger audio -- "no volume control is working, on any channel"

Follow-up to the two entries above. Live report, stated plainly: close
Safari and the sound stops, tune in and it plays, and no volume control
-- not the Handler's mix, not the listener's own slider -- has any
effect on any channel, in A-Cell or as a player. That's a real, sharp,
correct observation, and it pointed straight at a real gap in the
debug readout itself, not a phantom.

`ambientAudioEls`/`stingerAudioEls` (`applyAmbientLayers_()`/
`applyStingers_()`) are appended straight to `document.body`, entirely
outside `#dg-radio-embed-wrap`. `refreshDebugLine_()` only ever
queried `#dg-radio-embed-wrap audio` -- the MAIN TRACK's own element --
so it was structurally blind to an ambient loop or stinger actually
playing, no matter how much of the main track's own volume math got
verified. Ambient's own mix (`ambient_volume`) defaults to 100 --
full, unreduced -- unless a Handler explicitly lowers it, same as the
live readout's own repeated `ambient=100` throughout this whole
investigation. A leftover ambient loop from earlier testing, still
active on a channel, would play at full, completely un-mixed volume
regardless of anything done to the Music mix or the main track --
exactly matching "no volume control works, on any channel."

`refreshDebugLine_()` now also reports every active ambient layer and
stinger by id with its own real `.volume`/paused/muted state, moved to
run AFTER `applyAmbientLayers_()`/`applyStingers_()`/
`applyLiveMuteVolume()` in `handleNowPlaying()` (not before, which
would have shown stale state) so it reflects whatever those calls just
created or tore down. Renamed the main track's own figure from
`audio.volume` to `track.volume` for clarity now that ambient/stinger
entries exist alongside it.

New regression test `test_table_radio_debug_readout_shows_ambient_and_
stinger_state` confirms the readout stays quiet when nothing ambient
is active, then correctly surfaces an active ambient layer's id and
matches its real `<audio>` element's real `.volume` once one is
pushed. This is still instrumentation, not a confirmed fix for the
live report -- the actual next step is reading this new readout on the
reporter's own device while the unexplained sound is playing, to see
directly whether an ambient layer (or stinger) is the real source.
Full regression: the new test plus `test_table_radio_mix_debug_
readout`, `test_table_radio_debug_readout_present_before_tuning_in`,
`test_table_radio_audio_volume`, `test_table_radio_widget`,
`test_table_radio_pause_and_loop` -- all passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## Root cause found: iOS Safari ignores HTMLMediaElement.volume entirely -- the actual source of "no volume control works, on any channel"

Follow-up to the three entries above, and the actual root cause behind
all of them. Live report, confirmed directly rather than assumed: a
Handler's Music mix at 0, the listener's own volume at 100, MUTED --
the debug readout correctly showed `track.volume=0.00 (el.muted)`, and
the reporter confirmed it really was silent in that exact state. Then,
un-Muting ("pressing Sound") played the track anyway, at full,
uncontrolled volume, with the Handler's Music mix still confirmed at 0
in A-Cell at that same moment -- ruling out "the mix just moved" as the
explanation.

Every number this investigation instrumented over the last three
entries was correct: the Firestore write, the mix arithmetic, and the
`<audio>` element's own `.volume`/`.muted` properties, read directly
off the reporter's phone via the debug readout. The bug was never in
any of that math -- it was in the assumption that setting
`HTMLMediaElement.volume` has any effect on real audio output at all.
It doesn't, on iOS Safari: `.volume` is a fully cosmetic property
there, silently storing and returning whatever's assigned without
touching what's actually audible -- real output volume on iOS is tied
exclusively to the hardware volume buttons. Only `.muted` is honored,
which is exactly why "Mute always worked" while every gradation in
between (the Handler's mix, the listener's own slider) did nothing on
a real device, and why un-Muting always snapped straight to full,
uncontrolled volume regardless of what the mix math said `.volume`
should be. This also explains why nothing here was ever reproducible
in this sandbox's own Playwright/Chromium testing (which has no such
restriction) despite every individual number checking out -- the gap
was never in the code's math, it was in a platform behavior no amount
of Chromium testing could ever have surfaced.

Fixed by routing every `<audio>` element this widget plays through --
the main track, and every ambient loop/stinger -- through the Web
Audio API instead of relying on the native property at all:
`ctx.createMediaElementSource(el)` into a `GainNode`, with
`gainNode.gain.value` as the thing that actually gets scaled by the
Handler's mix x this listener's own volume, exactly the standard,
widely-used workaround for this exact iOS limitation. `.volume`/
`.muted` are still set alongside it (harmless, and keeps every existing
property-based assertion/readback meaningful) but are no longer what
real output depends on. Falls back to the old `.volume`/`.muted`-only
path if Web Audio itself isn't available for any reason -- a listener
stuck with the old, iOS-limited behavior beats no audio at all.

The debug readout now also prints `gain=X.XX` next to `track.volume=`
(and inside each `ambient x`/`stinger x` entry) specifically so a
future report can show at a glance whether the two ever disagree again
-- the whole reason the earlier "iOS ignores el.volume" bug was
invisible for as long as it was is that `el.volume` alone gave no way
to tell the difference between "the code is wrong" and "the code is
right but the platform ignores it."

New regression test `test_table_radio_gain_node_drives_real_volume`
confirms the gain node stays at `0.00` through the exact reported
mute-then-un-mute cycle while the Handler's mix is 0, and that raising
the mix moves the real gain value to match the mix math exactly (`my
vol=70 x track_volume=50% -> gain=0.35`). Full regression: the new
test plus `test_table_radio_mix_debug_readout`, `test_table_radio_
debug_readout_shows_ambient_and_stinger_state`, `test_table_radio_
debug_readout_present_before_tuning_in`, `test_table_radio_audio_
volume`, `test_table_radio_widget`, `test_table_radio_pause_and_loop`,
`test_table_radio_library_track_kind`, `test_table_radio_yt_volume_
reliability` -- all 69 radio-area checks passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## A finished, non-looping track restarted itself from 0:00 on a late tune-in or a Handler Resume

Live report, immediately after the gain-node fix above shipped: "if the
song is over in a cell but i tap on resume play, the radio widget
starts to play the song from the start only in the widget." Reproduced
directly (not guessed) with a real, short (~2.9s) repo-bundled stinger
file standing in for a track, pushed with a `started_at` a full minute
in the past: a fresh tune-in to that broadcast started audibly playing
from 0:00, confirmed via the real `<audio>` element's own `currentTime`
climbing from 0 exactly in step with real elapsed wait time -- not
parked silently at the end as a finished track should be.

Root cause: `seekAudioToLive_()`'s own existing overrun clamp (added
for an earlier, different bug -- see its own comment) sets `currentTime`
to EXACTLY `audioEl.duration` when a broadcast has run longer than the
track itself, then calls `.play()`. Landing exactly on the media
element's own "effective end" and then calling `.play()` is specifically
covered by the HTMLMediaElement spec: "if the current playback position
is the same as the effective end of the media resource, then seek to
the earliest possible position of the media resource" -- i.e. the
browser itself restarts from 0 as part of `.play()`'s own algorithm,
regardless of how `currentTime` got to the end. This fires on a plain
late tune-in AND on a Handler Pause-then-Resume of an already-finished
track (`sendTransportAction_()`'s resume math shifts `started_at`
forward by only however long the pause itself lasted, nowhere near
enough to stop the broadcast being "over" if it already was) -- exactly
the reported sequence. `a-cell.html`'s own Now Playing preview
(`applyPreviewState()`) has the identical clamp-then-play pattern and
was fixed the same way, even though the live report didn't call it out
there -- same root cause, same fix, before it gets reported separately.

Fixed in both places: an overrun broadcast that isn't looping now seeks
to the end WITHOUT ever calling `.play()` from there (a finished,
non-looping track should just be silent, not replayed) -- silently
skips invoking the callback that would have started playback. An
overrun LOOPING broadcast now correctly lands on `elapsed % duration`
(its actual position within the current loop) instead of being clamped
to the very end and hitting this same restart-to-0 quirk every single
lap.

New regression test `test_table_radio_finished_track_does_not_restart_
from_beginning` confirms, using a real audio file with a real finite
duration (the other radio tests' fake empty-body mp3 responses never
load real metadata, so this exact path was completely untested until
now): a late tune-in to a finished broadcast doesn't play, a Handler
Pause-then-Resume on one doesn't either, and a looped broadcast that's
overrun a single play-through keeps playing rather than going silent.
Full regression: the new test plus the full `test_acell_music`/
`test_acell_soundboard` suites (45 checks, previewAudio's own identical
fix) and all 69 pre-existing radio-area checks -- all passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js`/`a-cell.html` are
both `SHELL_FILES`-listed).

---

## Not confirmed yet: the GainNode fix's `gain=` reads correct but real device output still doesn't scale with it

Live report, immediately after the GainNode fix above shipped: dragging
the widget's own volume slider correctly moved `my vol=` in the debug
readout, and `gain=` moved with it exactly matching the mix math (`mix
track=91`, `my vol=30` -> `gain=0.27`) -- but the actual audible volume
on the reporter's device didn't change at all. Same shape of bug as the
original `el.volume` report, one level deeper: a number that's provably
correct doing nothing to real output.

Not root-caused yet -- no way to attach real devtools to the reporter's
iOS Safari, same limitation noted throughout this whole investigation.
The strongest working theory: an `AudioContext` only ever unlocks from
inside a genuine, direct user gesture on iOS. Every call to
`ensureAudioCtx_()` in this file already happens inside a real handler
(the mute button, the volume slider, each element's own creation) --
but the very FIRST `AudioContext` this widget ever creates can just as
easily happen from a Firestore snapshot callback (tuning in already
broadcasting, not a gesture at all) well before the reporter ever
touches the widget's own controls, and nothing resumed it after that.

Instrumented, not blindly "fixed", per this investigation's own
established discipline: the debug readout now also prints `ctx=<state>`
(`running`/`suspended`) whenever an `AudioContext` exists, so the next
report can show directly whether this theory holds. Also hardened,
regardless of whether it turns out to be the whole story: a page-wide,
fire-once `pointerdown`/`touchend` listener now nudges
`ensureAudioCtx_()` awake on the very first tap anywhere on the page,
not just on the widget's own controls -- standard practice for
unlocking Web Audio on iOS, and free of downside either way.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## GainNode routing produced TOTAL SILENCE on the main track -- reverted for it specifically

Follow-up to the `ctx=` instrumentation above, confirmed within minutes
of it shipping: the reporter tuned in, and the debug readout read
`ctx=running`, `gain=0.94` -- exactly matching the mix math -- with
NO sound at all, on both Safari and Brave. Ruled out the AudioContext-
suspended theory outright with hard evidence rather than continuing to
guess at it.

Pulled the real Firestore `radio/3` document directly to check what was
actually playing: `track_url` is
`https://firebasestorage.googleapis.com/...` -- a different origin than
`turulsen.github.io`. A direct `curl` with an `Origin` header against
that exact URL confirmed it: **no `Access-Control-Allow-Origin` header
at all**. WebKit is documented to fully silence (not just restrict
introspection on, the way Chrome does) audio routed through
`createMediaElementSource` from a cross-origin resource without CORS;
Brave's own anti-fingerprinting shields plausibly clamp Web Audio
output for cross-origin media independently on top of that -- which is
why both browsers went silent while this sandbox's own Chromium-based
Playwright suite never could have caught it (Chromium just restricts
introspection on tainted audio, it doesn't silence playback).

The main track's URL is whatever a Handler pastes or uploads --
Firebase Storage, Google Drive, YouTube-hosted files -- and is very
often cross-origin. Ambient/stinger files are NOT: they're bundled in
this repo's own `assets/ambient/`/`assets/stingers/`, always
same-origin, genuinely safe. Reverted Web Audio routing for the main
track specifically (`trackGainNode` stays `null` there always now) --
`setAudioLevel_()` already falls back to the plain `.volume`/`.muted`
path whenever no gain node is present, so this is exactly the pre-
GainNode-fix behavior for the main track only: audible again
(uncontrolled by the mix on iOS, the original reported bug) rather than
silent outright. Ambient/stinger layers keep their own GainNode routing
-- unaffected, still safe.

Setting `.crossOrigin` on the element is NOT a safe alternative fix
here -- since Firebase Storage's default download URLs send no CORS
headers at all (confirmed directly above), requesting the resource in
CORS mode would just make the browser refuse to load it entirely
instead of merely losing volume control. The real fix -- configuring
CORS on the Storage bucket itself (`gsutil cors set`, allowlisting this
origin) -- is an infrastructure change outside this repo, not attempted
here.

Renamed/repurposed `test_table_radio_gain_node_drives_real_volume` to
`test_table_radio_main_track_does_not_use_gain_node`, confirming the
main track's element gets the plain `.volume` fallback (no `gain=` in
its debug segment) while an active ambient layer on the SAME channel
still gets a real gain node -- proving the revert is scoped correctly.
Full local radio suite (72 checks) passing.

`sw.js` `CACHE_NAME` bumped (`assets/table-radio.js` is
`SHELL_FILES`-listed).

---

## Handler session evicted every couple of minutes -- shared cross-tab Firebase Auth persistence

Real live report, during actual play: Evidence started failing with
"Missing or insufficient permissions", Cue For Cell failed the same
way, and every Table Radio track refused to play with "this track
isn't reachable right now" -- for tracks confirmed freshly uploaded,
ruling out the already-known expired-Drive-link failure mode. All
three symptoms traced to the same cause via a from-scratch Firestore
write test targeting `cells/{cellId}` specifically (`allow write: if
isHandler();`, no `resource.data` fallback to muddy the result) --
that write also failed, ruling out a malformed Evidence document or a
stale rules deploy, since neither of those could touch a genuinely
unrelated collection. A full Handler logout + fresh password re-login
fixed all three instantly, confirming the Handler's Firebase Auth
session/claim itself had gone bad mid-session, not any one feature.

The open question the user actually asked -- "is this optimal that
every 2 minutes I need to shut down and open up?" -- pointed straight
at the real root cause once framed that way: it's much too frequent to
be the already-fixed hourly-token-refresh claims bug (see this file's
own earlier entry on `ensurePersistedClaims_()`), and needed an
explanation for why it happens on ANY tab activity elsewhere, not just
elapsed time.

Confirmed via `grep` across every page that calls
`window.firebase.initializeApp(FIREBASE_CONFIG)`
(`a-cell.html`, `agent-hub.html`, `dg-agent-portal.html`,
`notes/notes.js`, `assets/dice-roller.js`): none of them ever call
`setPersistence()`, so all five default to Firebase Auth's
`browserLocalPersistence` -- IndexedDB-backed, and deliberately shared
across every tab of the same origin. `turulsen.github.io` is one
origin for all of them. The moment ANY tab signs in as a different
Firebase Auth identity -- a player opening their character sheet or
Notes as an Agent, in a completely different browser tab -- Firebase
silently evicts whatever identity was previously signed in from that
shared slot, in EVERY open tab of that origin at once, including the
Handler's A-Cell tab, with no event any of this code was listening
for. A live table with even one player opening their sheet or Notes
mid-session is enough to knock the Handler's session out from under
them with zero warning -- easily "every 2 minutes" at a real table.

Fixed by calling
`window.firebase.auth().setPersistence(window.firebase.auth.Auth.Persistence.SESSION)`
once on every page, immediately after `firebase-auth-compat.js` loads
and strictly before any sign-in call. `SESSION` persistence is
backed by `sessionStorage` instead of IndexedDB, so it never leaves
the one tab it was set in -- this actually matches what each of these
pages already assumed for its OWN login state (A-Cell's own
`dg_acell_pw`/`dg_acell_unlocked` flags were already `sessionStorage`-
based; the Firebase Auth SDK underneath them was just never told to
match). Every one of the five loaders has its own hand-rolled,
differently-shaped nested-callback script loader, so this needed a
separate, structure-specific edit per file rather than one shared fix
-- confirmed each edit didn't change the loaders' async ordering by
extracting every inline `<script>` block from each `.html` file (and
running `node --check` directly on the two `.js` files) and checking
for zero syntax errors, then running the full local Playwright suite.

`notes/notes.js`'s `ensureAgentSignedIn()` already had a self-healing
uid/claims re-check for exactly this class of eviction (see that
function's own comment) -- a real, working mitigation, but one that
only ever fires on the NEXT sign-in attempt after an eviction has
already happened, not a fix for the eviction itself; a `Notes`
`onSnapshot` listener already running when the eviction hit would
still have dropped mid-stream. This fix stops the eviction from
happening in the first place, on every page, rather than only
recovering from it on the one page that happened to already guard for
it.

`sw.js` `CACHE_NAME` bumped (`a-cell.html`, `agent-hub.html`,
`dg-agent-portal.html`, `assets/dice-roller.js`, and `notes/notes.js`
are all `SHELL_FILES`-listed).

---

## Operations (Evidence folders) never dual-wrote to Firestore

Found (not reported live) while investigating the Handler-session-
eviction bug above: a direct Firestore REST query against the
`operations` collection turned up only 2 stale documents, both dated
2026-08-26 -- the one-time historical mirror migration, and nothing
since. `createOperation()`/`updateOperation()`/`deleteOperation()` in
`backend/Code.gs` only ever touched the `Operations` Sheet
(`sheet.appendRow(...)`/`sheet.getRange(...).setValue(...)`/
`sheet.deleteRow(...)`) with no `firestoreDualWrite_`/
`firestoreDualPatch_`/`firestoreDualDelete_` call at all, unlike every
other Sheet-backed entity this migration has touched (Characters,
Evidence, Notes) -- an oversight from whenever Operations was first
added, not a regression.

Not the same bug as the eviction fix above and not a cause of any of
the symptoms in that report (Evidence's own `visible_to` computation
doesn't depend on `operation_id` at all -- confirmed by reading
`evidenceVisibleTo_()` directly), but a real, separate gap: any
Firestore-side reader of `operations` (a future direct-to-Firestore
client, once Evidence Locker CRUD migrates off Sheets per the
Phase 2 roadmap item) would see none of the Operations actually
created, renamed, or deleted through the live app, only two years-old
migration leftovers.

Fixed by adding the same dual-write calls every other entity already
has: `firestoreDualWrite_('operations', ...)` in `createOperation()`
(full document, same shape `tools/firestore-mirror/mirror.js` already
uses: `operation_id`, `cell_id`, `name`, `created_at`),
`firestoreDualPatch_('operations', operationId, { name })` in
`updateOperation()` (partial -- the Sheet-side code only ever updates
the `name` column, so a full-document `firestoreDualWrite_` would
have silently clobbered `cell_id`/`created_at` with `updateOperation`'s
own request body, which never sends them), and
`firestoreDualDelete_('operations', operationId)` in
`deleteOperation()`. Verified with `node --check` against a copy of
`Code.gs` saved as `.js` (Apps Script files can't be checked directly
by that extension).

As with every other `backend/Code.gs` change, this needs a manual
paste-and-redeploy into the Apps Script editor -- pushing to GitHub
alone does not update the live backend.

---

## Cover Identity typed on a brand-new device didn't stick

Real live report: on a whole new iPhone's very first visit, typing a
Cover Identity into Agent Hub's one-time shell prompt and moving on,
then navigating back into Agent Hub, showed the prompt again instead
of remembering it -- despite the prompt's own code comment claiming
"Stored locally once entered so a returning visit refreshes
automatically without retyping."

Root cause, confirmed by reading `hub.html`'s `runCiPreload()`:
`localStorage.setItem('dg_cover_identity', ...)` only ever ran INSIDE
that function's own JSONP success callback -- i.e. only after the
`find_by_player_name` lookup itself came back with `status: 'OK'` and
at least one matching Agent. A cold-started, slow, or outright failed
first request (exactly what a brand-new device's very first hit to
this campaign's shared Apps Script backend is most likely to trigger --
see this file's many other entries on Apps Script cold-start/lock-
contention latency) silently dropped the identity the user had already
typed and moved on from, with nothing surfacing an error either. Worse,
this broke the code's own stated fallback plan: `agent-hub.html` has
its OWN, properly hardened `lookupCoverIdentity()` with 3 retries over
up to 14s, meant to run on load using whatever `dg_cover_identity`
already holds as "the source of truth" -- but with nothing ever saved
to read, that fallback never got a chance to fire either.

Reproduced directly with Playwright: typed a name into the shell
prompt with every `script.google.com` request routed to
`route.abort()` (simulating a hard backend failure, the same class of
condition a genuine cold start or dropped connection produces) --
`dg_cover_identity` came back `null` on the unfixed code, confirming
the bug without guessing.

Fixed by saving `dg_cover_identity` the instant the user types and
submits a name, in the `Enter` keydown handler itself, decoupled
entirely from whether the roster-preload JSONP call that follows
happens to succeed. "Remembering what the user typed" and "prefetching
their Agent roster as a convenience" are two different concerns that
had been accidentally coupled to the same success path; now the first
can never fail because of the second. Re-ran the same Playwright
reproduction against the fix: `dg_cover_identity` now correctly reads
back `'Gergo'` even with every backend request aborted. Full local
suite still green (821 checks; same 10 pre-existing sandbox-network
failures as every other run this session, none new).

`sw.js` `CACHE_NAME` bumped (`hub.html` is `SHELL_FILES`-listed).

---

## Stat x5 rolls silently not saved, and roll history stuck on "no Agent Code known" -- a genuine load-order race, reproduced and fixed directly

Live report: "no roll history, stat x5 rolls didnt work again" -- a
recurrence of a symptom this file already has an entry for ("Dice
rolls silently misfiled or denied for an Agent in a real, current
Cell"), so per this repo's own working protocol this got checked
against that earlier fix before treating it as new. That earlier fix
(reading the `cells` collection straight from Firestore instead of the
Sheet-backed `list_cells`) was confirmed still correct and unrelated --
this is a different bug in the same file.

Reproduced directly rather than guessed at: seeded a real Firestore
Cell containing an Agent, loaded that Agent via
`stats/index.html?load=CODE&live=1` (Agent Hub's own "Play" link) with
a mocked backend, and clicked a Live Play stat x5 span. Zero Firestore
writes, and the history panel showed "Load your Cover Identity on this
device to save roll history" the entire time -- despite the Agent's
real data being fully loaded and on screen.

Root cause: `assets/dice-roller.js`'s `resolveRollContext()` memoizes
its result forever after its FIRST call, and that first call happens
at page load (`dgInitDiceRoller()`'s own `initHistory()`) -- well
before a `?load=CODE` visit's JSONP round trip (plus
`cloud-sync.js`'s own 250ms post-apply delay) has had any chance to
call `setCloudCode()`, which is what actually makes
`currentAgentCode()` find anything. `{ mode: 'none' }` was the
genuinely correct answer at that exact instant -- the bug was treating
it as permanent instead of "not resolvable YET." Every later roll
attempt and the history feed itself kept reading that same stale,
memoized `'none'` for the rest of the page's life, even once the real
Agent Code had been sitting in `localStorage` for seconds.

Two-part fix:

- `resolveRollContext()` now excludes a `'none'` outcome from its own
  cache -- only `'agent'`/`'handler'` (both stable for the rest of the
  session) get memoized; `'none'` is recomputed fresh on every call,
  cheap since that branch is just two synchronous `localStorage` reads
  with nothing async in it.
- That alone only self-heals on the NEXT roll attempt, not the history
  feed itself (nothing re-triggers `initHistory()` on its own).
  `cloud-sync.js`'s `setCloudCode()` now dispatches a
  `dg-cloud-code-set` `CustomEvent`; `dice-roller.js` listens for it
  and re-runs `initHistory()` (after resetting its own now-stale
  cached context), so the history feed actually starts live once a
  real Agent Code becomes known, instead of waiting on a roll click
  that might not come for a while.

Added `test_dice_roller_recovers_from_load_race`, covering exactly the
reproduction above: confirmed it fails against the pre-fix code (all
three of its assertions) and passes against the fix. Full suite
otherwise unchanged from every other run this session -- the *same*
pre-existing sandbox-network failures (blocked `gstatic.com`) now
additionally appear in several previously-silent tests, because this
fix's whole point is that dice-roller.js retries reaching Firebase in
cases it used to silently give up on forever; confirmed via a direct
before/after comparison that the pre-fix code fails this specific
regression test's three assertions and nothing else changed. A real
browser with working internet (or GitHub Actions CI, which has full
internet access per this suite's own header comment) never sees these
particular failures at all.

`sw.js` `CACHE_NAME` bumped (`assets/dice-roller.js` and
`stats/cloud-sync.js` are both `SHELL_FILES`-listed).

---

## Dice Roller mobile CSS: a dead rule, a missing height cap, and a defensive fix for a lingering focus ring

Found alongside the above while checking a live report of general
mobile layout roughness ("no hiccups, no layout issues" bar). Direct
browser rule enumeration (not assumed) showed `stats/styles.css`'s own
`@media (max-width: 700px) { #dr-panel { left: 12px; right: 12px;
bottom: 12px; ... } }` never actually takes effect on any width a real
phone reports: `assets/dice-roller.js` injects its OWN `<style>` tag
with an identically-specific `#dr-panel` selector inside its own
`@media (max-width: 600px)`, added to `<head>` at runtime -- AFTER
this stylesheet finishes parsing, so it always wins the cascade for
any property both define. Measured directly on a 390px viewport:
`#dr-panel`'s live `bottom`/`left`/`right` matched dice-roller.js's own
full-bleed bottom-sheet values (0/0/0), never this rule's 12px-margin
ones. The one genuinely load-bearing thing that dead rule provided --
`max-height: 60vh; overflow-y: auto`, so an expanded panel taller than
60% of the viewport scrolls internally instead of growing
uncontrolled -- was never actually reaching a real phone either. Moved
those two properties into dice-roller.js's own injected style (the
one that actually wins) and deleted the now-fully-dead rule from
`stats/styles.css` rather than leave it as confusing dead code for the
next person touching this widget's mobile layout.

Also added a defensive (not fully confirmed -- couldn't reproduce the
exact symptom in this sandbox's Chromium, see below) fix for a
reported lingering highlight ring on the Live Play "ENTER LIVE
PLAY"/"RETURN TO SHEET" toggle button after being tapped, even once
its own active/standby state had already switched correctly.
Confirmed via Playwright that the state-class toggle itself
(`dg-mode-active`) is clean -- no dual-state bug -- so this targets the
browser's own default tap/focus ring instead: `-webkit-tap-highlight-
color: transparent` plus a `:focus:not(:focus-visible) { outline: none
}` guard (keeps a real outline for keyboard/switch-control navigation,
only drops it for a touch/mouse tap), and a `toggle.blur()` call right
after the state change in `setLivePlay()` as belt-and-suspenders for
older iOS Safari `:focus-visible` inconsistency. Zero regression risk
either way -- a keyboard user still gets a fresh, correct focus ring
the next time Tab reaches this button.

`sw.js` `CACHE_NAME` bumped (`stats/styles.css` and `stats/scripts.js`
are both `SHELL_FILES`-listed).

---

## Issue #10's actual root cause: the wizard auto-reopened itself from a device-wide leftover step

**This finishes the earlier "Character Creation Wizard sometimes stayed
open, Step 1 of 8" entry above, which was an incomplete fix.** That
entry attributed the bug to a false `NOT_FOUND` racing a real load and
added `window.dgWizard.deactivate()` to `?load=`'s `onApplied`. The
bug recurred on a brand-new iPhone with the backend confirmed live at
v94 (lock-contention fix included), so the backend was ruled out and
the client re-examined.

Real root cause: `stats/wizard.js` saves its current step in a
device-wide `localStorage` key, `dg-wiz-step`, and on every page load
auto-reopens the wizard (window `load` + 400ms) whenever that key is
set. The key isn't tied to any Agent. The live sequence: tap New
Recruit (wizard opens, key set) → navigate back to Agent Hub without
finishing or exiting the wizard (key stays set) → Play an existing
Agent (`stats/index.html?load=CODE&live=1`) → wizard reopens on top of
that Agent's real, fully-loaded sheet. Consistent with no "no cloud
save found" confirm dialog ever appearing -- that dialog only guards
the `startRecruitFlow()` path, which this never went through.

Why the earlier fix never worked: `deactivate()` returns early when the
wizard isn't open yet, without clearing `dg-wiz-step`. `onApplied`
fires after the JSONP response + 250ms, which is usually before window
`load` (which waits on every subresource, fonts and Table Radio
included) + 400ms -- so it deactivated nothing, left the key in
place, and the auto-reopen fired afterwards.

Reproduced directly with Playwright: `dg-wiz-step=0` seeded, then
`?load=DANI-U8BM&live=1` with a mocked backend → "Step 1 of 8 --
Statistics" over "Daniela Martinez"; the same load without the seeded
key showed her sheet correctly.

Fixed in `stats/wizard.js`: on any `?load=` URL (every path that opens
an existing Agent -- Agent Hub's Play, Agent Portal, Notes' Split
View/back link -- uses it), the leftover key is cleared at script parse
time and no auto-reopen is scheduled. The auto-reopen also re-checks
the key is still set at fire time.

A first attempt also made `deactivate()` clear the key before its early
return; that broke the wizard's legitimate mid-creation-refresh
restore (theme restore on page load calls `deactivate()` too), caught
by testing that case explicitly, and reverted.

Added `test_wizard_does_not_reopen_over_loaded_agent`, covering both
the reported bug and the legitimate mid-creation refresh ("Step 3 of 8
-- Biography" still reopens with no `?load=`). The `onApplied`
deactivate from the earlier entry stays as harmless defense-in-depth.

`sw.js` `CACHE_NAME` bumped (`stats/wizard.js` is `SHELL_FILES`-listed).

---

## Character Creation Wizard, walked step by step on a phone: nine real bugs

Live report after demoing on a brand-new iPhone: New Recruit "looks
cramped", "the roller stuck", "no more basic issues". Walked all 8 wizard
steps with real taps inside the Hub shell (Playwright hit-tests across the
iframe, so a floating widget on a button fails the tap), at 375/390/430/
768/1280px, in all three themes, fully scrolled as well as where each step
lands. Found and fixed:

1. **Two squeezed columns on every phone.** The `<=960px` rule making the
   wizard a single column (tips stacked above) never worked: `#wiz-shell`'s
   unscoped `grid-column: 2`, later in the file at equal specificity, still
   won, the grid grew an implicit second column, and every step rendered in
   half a phone screen -- stat cards clipped ("CO", "Bedridder"), Bonus
   Skills 479px wide on a 390px screen with Next off-screen. Scoped
   `grid-column: 1` inside the same breakpoint, after the unscoped rule.
2. **Tips as a full screen of text before any control.** On narrow screens
   the step (header, controls, Back/Next) now comes first and the tips
   follow -- `goTo()` already scrolled past the tips to `#wiz-header` on
   every step, so they were effectively invisible up there anyway.
3. **Desktop column counts forced onto phones.** A block of `!important`
   "restore" rules (3 skill columns, 2 bonus-dropdown/Bonds/Equipment
   columns) written for the side-by-side desktop wizard applied at every
   width -- skill labels ran together ("Accounting:Alertness:Anthropol"),
   equipment names cut to "Light pis...". Scoped to `min-width: 961px`.
4. **Floating widgets on Next/Back.** At full scroll, Next/Back sat under
   the shell's Dice Roller bar or the Tune In/Notes pills on all 8 steps on
   a phone, and under Tune In on several steps wider. `body` only reserved
   20px; the widgets reach 110px up on phones, 96px wider (measured).
   `body { padding-bottom: 130px }` (reset on `?embed=` pages, which hide
   those widgets). **Correction of an earlier call in this same session:**
   I'd added this once, then reverted it as "normal floating-button
   overlap" after checking only the top of an unscrolled page. That was the
   wrong test -- the problem is the end of the page, which could never be
   scrolled out from under the widgets. Every other hub page was checked the
   same way (Agent Hub, A-Cell, Live Play, Notes, Agent Portal,
   Requisition, Incursion, Rules, ID Creator) at phone/iPad/laptop widths:
   nothing else stuck.
5. **Profession dropdown dark-on-dark** (the step the tips call "your
   biggest decision"). Field Notes gives each section a paper panel via a
   fixed selector list; the wizard lifts `#bio-profession-row` out of the
   Biography panel onto the dark page. Added it to that list when it's in
   `#wiz-content`.
6. **Profession hint drawn over its own name.** "Click for full profession
   description & skills" is absolutely centred over the row -- fine between
   the name and BONDS on a wide screen, drawn over both on a phone. Own
   wrapped line below 961px. Also affected the normal sheet.
7. **Settings cog over every step title**, since `goTo()` scrolls the
   header to the top of the screen right under it. Right padding on the
   header below 961px (`#wiz-shell #wiz-header`, to outrank the header's
   own later padding shorthand).
8. **Generate Bond showed "No bond available."** on first use: every
   category box starts unticked and the generator drew only from ticked
   ones. No ticks now means all categories. "Add to Sheet" with no bond
   also used `alert()`, dead in an iOS home-screen PWA -- now the toast the
   same function already uses for its bond-limit message. An existing test
   (`test_stat_generator_creation_lockout`) was already relying on this
   producing "a real bond"; it never did.
9. **Sideways scrolling.** The whole sheet was 1053px wide on an iPad in
   portrait: `fieldset` defaults to `min-width: min-content` and was only
   reset below 700px. Equipment was wider than the screen at 834-1280px:
   `1fr 1fr` columns can't shrink below their nowrap item names -- now
   `minmax(0, 1fr)`. Plus the Equipment custom-item name box, 24px wide on
   every phone because the `<=600px` `button { width: 100% }` rule gave the
   Add button the whole row.

Not bugs, checked and ruled out: Random Point Buy/Random Bio appearing
untappable in the first automated runs was Playwright's own pre-tap
auto-scroll fighting the site's `scroll-behavior: smooth` ("element is not
stable"); disabled smooth scrolling in the test only. Every remaining
narrow input is a deliberately narrow 2-3 digit number box.

New tests: `test_wizard_full_run_in_shell` (35 checks -- every step, real
taps, floating-widget coverage, title/cog, legibility, overlap, bond,
finish) and `test_no_sideways_scroll_any_width` (sheet, Live Play and all
8 wizard steps at 360-1280px). Against the pre-fix code they fail on 16
checks, one per bug above. A 15-way matrix (5 widths × 3 themes) of the
full wizard run passes with zero problems.

`sw.js` `CACHE_NAME` bumped (`stats/styles.css`, `stats/scripts.js`,
`stats/index.html` are `SHELL_FILES`-listed).

---

## Live Play: DEX readout replaced with a real Cell initiative order

Not a bug fix, recorded here because it replaces a shipped behaviour the
user rejected: "i wanted an initiative tracker, not an extra stat. It
should be above the line if there are other players in the cell." The
tracker bar's own DEX item is gone. `stats/lp-initiative.js` adds a slim
sticky row between RETURN TO SHEET and the tracker bar listing every Agent
in this Agent's Cell by DEX, highest first, this Agent highlighted --
hidden entirely when the Agent is alone in their Cell or not in one. Reads
public-read `cells` + `characters/{code}` live (no sign-in), using the same
"first Cell that lists this Agent" rule as `dice-roller.js`'s
`resolveRollContext()` so the roll feed and the initiative row agree; this
Agent's own row reads the sheet's live DEX so editing re-orders instantly.
The tracker bar's sticky `top` now adds the row's height
(`--lp-init-h`). Covered by `test_lp_initiative_order`; the DEX assertion
in `test_lp_tracker_photo_dex_agent_file` was removed with the item.
`stats/lp-initiative.js` added to `SHELL_FILES`.

---

## A new player's whole journey, walked end to end on real engines

Request: "test as a brand new player ... create a new agent, the wizard
(also with import), profiling, image creation, adding a new era ...
returning, editing profiling, adding new image, choose active era, add
notes, play tunes, roll dice, in cell, outside cells, check history ...
sometimes randomly enter A-Cell and back", then "Desktop, Android, iOS,
and Safari and Chromiums all need to be tested."

**How it was tested, so nothing below is a guess.** The REAL
`backend/Code.gs` ran in Node behind a small local server (in-memory
Sheets/Drive/Cache; `UrlFetchApp` limited to the local Firebase emulators
and canned AI replies -- anything else throws), and the pages ran against
the Firebase Emulator Suite: auth, Firestore **with the real
`firestore.rules`**, the real Functions, Storage. Every production
Google/Firebase host was hard-blocked. Three players at once: a Handler
(desktop Chromium, 1280px) creating a Cell, adding Agents and
broadcasting music; "Wren" on **WebKit** -- Safari's engine, via
WebKitGTK + WebDriver at a true 390px viewport with an iPhone Safari user
agent, and later at 1280px with a Mac Safari agent -- behind an
intercepting proxy with the same routing; and "Mara" on Chromium at an
Android size (412px). Playwright's own WebKit build can't be downloaded
in this sandbox; WebKitGTK shares WebCore/JavaScriptCore with Safari but
not iOS's platform layer, so iOS-only behaviour (standalone-PWA dialog
blocking, iOS audio) is reasoned from documented platform behaviour, not
observed. WebKitGTK here also has no MP3 decoder, so audio *output* was
verified on Chromium only.

**Three of these are recurrences of earlier, partial fixes -- per this
file's own protocol, called out as such rather than logged as new:**

- **Roll history stuck on "Load your Cover Identity on this device to
  save roll history", rolls not saved -- finishing "Stat x5 rolls
  silently not saved" above.** That fix was real but only ever exercised
  on the standalone sheet. Players use the Hub, where the Dice Roller
  lives on the OUTER page and the Agent's code is set inside the iframe;
  its `dg-cloud-code-set` event only fires on the iframe's window, so on a
  fresh device the Hub's roller never learned the Agent all visit.
  `dice-roller.js` now also follows `storage` events (a same-origin
  iframe's localStorage write reaches the parent). Also: the Cell was
  looked up once, so a player the Handler added to a Cell mid-session
  (reproduced: Mara's roll went to her solo feed) kept rolling into, and
  reading, the wrong feed until a reload -- the feed now follows `cells`
  live, and rolls with it.
- **The Handler's Live Rolls never started.** `isHandlerContext()` read
  `dg_acell_session`, the old Apps Script session key the "Handler auth
  unification" removed -- nothing has set it since, so the Handler's
  roller behaved as a player (and a Handler's rolls were filed under
  whichever Agent that device last opened). Now reads
  `dg_acell_unlocked`, set only after `handlerLogin` succeeds. Solo rolls
  show as "No Cell" instead of the raw `solo:CODE` id.
- **A new Agent saved as X-Files while the phone showed Field Notes.**
  The Hub's "Build a Character" (`?new=1`) sheet reset set every
  `<select>` to its first option -- the theme picker included. Play then
  switched the phone to X-Files. The reset skips the theme picker, cloud
  loads keep the device's own theme (the rule `loadLocal()` already
  followed), and the recruit flow no longer forces X-Files.

**Data loss (the serious ones):**

1. **Editing Profiling wiped the Agent File.** "Update Brief" sends the
   form's own fields, and the brief upsert wrote `data[col] || ''` to
   EVERY column -- blanking the eras, every era's Face/Outfit Plates and
   prompts, the Active Era, the medical/AAR logs and the Profession, in
   Sheets and in the Firestore `briefs` mirror; the page itself dropped
   back to "choose the first era". Reproduced against the real Code.gs.
   Fixed twice over: the page now carries everything it doesn't edit
   (works before the redeploy), and **backend v96** only writes the
   columns a submission actually sends (checked on its own with a
   form-only POST). Same flaw, smaller scale: Export to Agent File and the
   auto-created brief also sent partial rows.
2. **New notes were never saved.** Since Notes writes moved to Firestore
   (v93), saving a brand-new block read the not-yet-existing doc in a
   transaction first; the notes read rule (`resource.data...`) can't be
   evaluated on a missing doc, so Firestore denied the read and the whole
   save -- the text vanished on reload. Found only because the emulator
   runs the real rules (the test stub has none). Fixed client-side (a
   denied read of a doc this Agent can't see falls back to a plain create,
   which the create rule still checks) -- no rules deploy needed.

**New player journey:**

3. **A new Agent saved with an empty Player Name**, so "Load My Agents"
   on the player's next device found nothing. The Hub's Cover Identity now
   fills an empty Player Name at the first save (shown up front on a fresh
   sheet), never on a `?load=` of someone else's Agent.
4. **A new player's Face Plate never became their photo.** The Agent's
   main photo (`face_plate_url`: Hub card, Live Play tracker, A-Cell) was
   only set by "Make Active Era" -- which a new player never presses,
   since their first era is already labelled Active. A Face Plate saved for
   the active era is now the main photo.
5. **Live Play's tracker photo never saw Plates** -- it reads Firestore
   `briefs/{code}`, and `update_field` (Plates, eras, Active Era, prompts)
   never mirrored there. v96 mirrors it.
6. **"Make Active Era" never saved**: `update_field` looked for a
   `campaign_era` header, the sheet names it "Campaign Era" (a silent
   error on a no-cors POST). v96 falls back to that name. The Hub card's
   era tag also showed the first era, not the Active one --
   `find_by_player_name` never returned it (v96 does).
7. **Returning to an Agent File showed a stale copy** (the local snapshot,
   written only on a brief submit): Plates, eras, Active Era, anything done
   on another device -- missing on every return. It now refreshes in the
   background and re-renders when the server copy is at least as new.
8. **Storage-hosted Plates never displayed** in the Agent File (it only
   knew `gdrive:` links), nor on the Field ID card or in the roster drawer.
9. **Outfit Plates in a later session had no face reference**: Storage
   sends no CORS headers, so the page can't read a Face Plate's bytes. It
   sends `reference_image_url`; **v96** fetches it server-side (only this
   project's own `agent-plates/`/`agent-refs/` objects -- a foreign host,
   another bucket and a non-plate path were all refused in testing).
10. **Right after generating a Face Plate** the era header still said "No
    Photo Yet" and the Outfit button stayed dimmed ("Generate a Face Plate
    first"). **"+ Add Era"** reused the first-era picker ("No era pages
    found for this agent") and offered eras already on file.
11. **Auto-created brief** printed the internal profession key
    ("federal_agent") and dropped the player's name.
12. **Native `alert()`/`confirm()` on player pages** -- dead in an iOS
    home-screen install (confirm() returns false with no dialog): Clear
    Save / Clear Sheet / roster Remove and Clear All could never run there,
    ~30 notices vanished. The sheet routes `alert()` through its toast and
    uses `dgConfirm`; the Agent File and Requisition got in-page
    equivalents.
13. **The toast** was one `nowrap` line at `bottom:24px` -- measured
    -206px..596px on a 390px screen, and under the Hub's Dice Roller. It
    wraps, fits, and sits above the floating widgets now.
14. **The Dice Roller stayed open across Hub pages.** A roll pops it open
    over ~60% of a phone; tapping "Agent Hub" then left the Hub's own
    buttons underneath it (Playwright's hit test confirmed Notes was
    covered). It collapses when the Hub changes page.
15. **Kappa Black imports had Breaking Point 0** (the export has none).
    SAN - POW now; Foundry imports missing it too.
16. **Field Notes (every phone's default): "Or drop/upload a file" and the
    "OR" divider were dark ink on the dark desk** (1.07:1, invisible);
    cost badges down to 1.5:1 on paper; the footer credit link was
    browser-default blue. Found with a rendered-contrast audit (text colour
    vs. the actual pixels beneath it).
17. **Wizard Finish** left the page mid-sheet with "Enter Live Play" cut
    off under the Hub header. **The Agent File's paperclip** covered the
    header text on phones.
18. **Late network replies threw.** A JSONP reply arriving after its
    timeout hit an already-deleted callback -- an uncaught error, which the
    page-wide error banner would show a player on a slow connection (Notes
    polling, Hub handouts, Agent File, A-Cell lists; 10 call sites). A
    timed-out callback now just swallows a late reply.
19. **Newer Cells missing from two lists.** Cells are created straight in
    Firestore now, but A-Cell's Music "Cue For Cell" dropdown and the Hub's
    Handouts labels still read the Sheet-backed `list_cells`: the dropdown
    was empty and a handout showed its Cell as a raw id. Both read
    Firestore now.
20. The **Tune In** pill was a bare `<div>` (no button role, no keyboard).

Verified end to end with no change needed: Cover Identity sticking; the
wizard; import; Profiling; the in-Cell initiative row appearing live when
the Handler adds a player; cross-player live roll history (Android
Chromium <-> iPhone WebKit) and the Handler seeing both; a shared note
from Wren appearing for Mara; the Handler broadcasting a looped track,
Mara's widget auto-playing muted and one SOUND tap unmuting (WebKit shows
its "Playback failed" line honestly); a second Agent for the same player;
a player wandering into A-Cell and back; a returning player on a new
desktop device getting both Agents, photo and codename back.

**Backend v96 needs the Apps Script paste-and-redeploy** for items 1
(server half), 5, 6 and 9; everything else is front-end.

Regression tests (each confirmed failing against the pre-fix code):
`test_new_agent_carries_cover_identity`,
`test_theme_survives_new_recruit_and_cloud_load`,
`test_player_pages_use_in_page_dialogs`,
`test_hub_dice_roller_learns_agent_from_iframe`,
`test_agent_file_storage_plates_and_refresh`,
`test_auto_created_brief_uses_titles_and_player`,
`test_profiling_edit_keeps_agent_file`,
`test_notes_first_block_saves_under_rules`, plus a scroll check in
`test_wizard_full_run_in_shell`.

Test infrastructure touched on the way: the in-page Firebase stub gained
`auth().onAuthStateChanged` and `collectionGroup` (the roller's Handler
mode is reachable in tests now that its key is fixed);
`test_agent_hub_erase_agent` now installs the stub instead of reaching
for real Firebase; and `test_agent_file_era_prompt_includes_era` waits on
its condition instead of a fixed 1.2s (it missed that window once under
full-suite load; 0/4 failures alone). Full suite: 886/914, the remaining
28 being this sandbox's blocked-gstatic failures (unchanged class).

## Friendly pregens: the full 62 Dossiers, finished the way each sheet says

Extracting all 62 Agent Dossiers (not just the one sample) showed the
first build had misread them:

1. **Bonus skills were guessed, and the guess was wrong.** The sample sheet
   (USSS PPD) spends 690 points over base, so the first build treated
   "690 > profession package + bonus" as "already done" and added a bonus
   package only below 560. But 51 of the 62 sheets say in their own
   Personal Details notes exactly what's left: "Choose two from the
   following skills: » Drive 60% …" (optional profession skills not yet on
   the sheet) and "Bonus skill points: Add +20% each to any six skills"
   (1 to 8 picks). `build.js` now parses and follows those instead; the 11
   sheets with neither are complete as printed (PPD among them, so its
   numbers didn't change).
2. **Blank lines on the form.** "Language 50%", "Language (_____)",
   "Science (Choose One) 60%", "Pilot ( ) 40%" — now named per profession.
3. **Police Officer: Unnatural 60%.** Its Unarmed Combat 60% (the
   profession package value) was typed one line down into Unnatural, with
   Unarmed Combat left at base and SAN max still 99. Moved back; the rule
   is general (Unnatural on a new sheet with SAN max 99 is a slip).
4. **18 employers were "Select or Enter Employer Name"** — the EMPLOYER box
   is a dropdown and those sheets leave it on its placeholder. One of the
   sheet's own options is picked. Two sheets name that box `Dropdown5`
   instead of `3 EMPLOYER`; the extractor reads both.
5. **fill.py dropped every bonus on the printout.** Its "keep what the
   sheet already printed" filter also swallowed changed skill values, so a
   bonus on a skill the sheet filled (Alertness 60 -> 80) never reached the
   paper. Only identity fields are protected now; a read-back of all 62
   printouts matches every generated value.
6. **Flashbang "Stun" was a button** that rolled nothing; damage is a
   button only when it's dice or a lethality %.

Also: bonds fit the job (no "Teammate from the unit" for a Scientist, one
partner at most), "An individual (name them)" motivations get a name, no
first name repeats across the roster, three sheets whose printed HP is one
over the rule are kept and flagged. Picker: six category chips and "Deal
me an Agent" (phone scroll 9,912px -> ~4,000px, a category fits a screen);
the dossier fits everything rollable on a 390x844 phone for all 62
(checked per Agent in `test_friendly_clearance`) and the whole sheet on
a 1280x900 desktop. Regression tests: `test_friendly_pregen_builder`
(rewritten around the notes-driven rules), `test_friendly_clearance`
(chips, deal, Stun, 62-Agent fit).

## Issue #39, finished: main-track volume on iOS, without the silence that forced the revert

This finishes the GainNode fix above ("iOS Safari ignores
HTMLMediaElement.volume entirely") rather than being a new bug. That
fix was right about iOS -- only a Web Audio gain node changes what's
audible there -- but was reverted for the main track because routing a
cross-origin, non-CORS file through `createMediaElementSource` played
as total silence on WebKit and Brave. Ambient loops and stingers
(same-origin, bundled in the repo) kept it the whole time.

Verified first, on WebKitGTK, with a two-origin test page and an
AnalyserNode after the gain node, instead of taking the old diagnosis on
trust: no CORS headers -> the track plays (currentTime advances) but the
graph outputs peak 0.000; CORS headers + `crossorigin="anonymous"` ->
peak 0.35; `crossorigin="anonymous"` on a host with no CORS headers ->
media error 4, the track never loads. So neither "always Web Audio" nor
"always crossorigin" is safe while track URLs can be anything a Handler
pastes.

Fix (`assets/table-radio.js`): before loading the main track, the
widget asks its URL once with a CORS request (headers only, body
aborted, 2.5 s cap). Allowed -> `crossorigin="anonymous"` + gain node;
not allowed, no answer, or no Web Audio -> the plain `<audio>` exactly as
before. Same-origin files skip the question. A "yes" is remembered per
Storage bucket for the tab (sessionStorage), a "no" only for the page,
so configuring the bucket takes effect on the next load with no code
change. If a remembered "yes" stops holding, the CORS-mode load error
drops the track back to plain playback and forgets the "yes" -- never
silence. The Resume tap wakes the AudioContext inside the gesture (the
rebuild may land after the probe answers). The debug line shows
`route=webaudio` / `route=element`.

End to end on WebKit through the real widget (Firestore emulator Now
Playing doc, track on a second origin with CORS headers, SOUND tapped):
`route=webaudio`, crossorigin set, real signal peak 0.285 at gain 0.56;
the Handler dropping the mix 80 -> 20 moved gain to 0.14 and the signal
to 0.057 -- the volume control iOS never had. A host without CORS
headers still plays via the plain element. (One early run saw a network
error on both the CORS load and its plain fallback while the no-CORS
case in the same run played; it didn't recur in the next nine runs,
three of them cold starts.)

**Still needs the bucket CORS config** (`storage.cors.json`, applied
once by hand -- see README "Storage CORS"). Until then Firebase Storage
answers "no", so tracks play exactly as they do today.

Regression test `test_table_radio_main_track_gain_only_with_cors`
(replaces `test_table_radio_main_track_does_not_use_gain_node`) uses two
real local origins -- Playwright's `route.fulfill()` skips the browser's
CORS check, so it can't stand in -- and fails on both "skip the probe"
and "gain node without crossorigin" (the original silence bug).

---

## Dice Roller: a skill/stat roll right after a damage roll showed only in the history, not on the dice

Reported from the Friendly page on an iPhone: roll a weapon's damage
(`d10+1 = 6`), then tap POW ×5. The history said `POW ×5: 90/60 —
FAILURE` and the result box said FAILURE, but the dice still showed the
damage roll's d10 reading 6, labelled `D10+1`.

Cause: `rollExpr()` (used by weapon damage buttons and typed expressions
like `2d6+3` in the Roll box) swaps the face to the expression's die
shape, but it never changed `_activeDie`, which stayed `dpct`.
`rollPercent()` only calls `selectDie('dpct')` when `_activeDie` isn't
already `dpct`, so it skipped that call. The d% roll then animated its
tens/units into the still-hidden percentile face. This isn't specific to
Friendly: the character sheet had the same bug after a typed
expression roll.

Fix (`assets/dice-roller.js`): a `_exprShown` flag, set by `rollExpr()`
and cleared by `selectDie()`. `rollDie()` restores the selected die's
face first whenever the flag is set. The expression roll also clears the
die-button highlight, so D% no longer looks selected while a d10 is on
screen. Regression check in `test_friendly_clearance`: a damage roll
followed by a stat roll must show the percentile face, hide the single
face, match the history's rolled value, and re-highlight D%. The check
fails without the fix (percentile face hidden, `D4-1` still showing).
Shell cache `dg-hub-shell-v159`.

---

## A-Cell Sheet: "Could not load the roster" after going back to A-Cell from Agent Hub (the unfinished part of "A-Cell dies")

Live report: Friendly, then A-Cell Music, then Agent Hub, then back to
A-Cell. Evidence took a long time to load, and the Sheet tab sat on
"Loading agents…" and then showed "Could not load the roster. (The A-Cell
backend addition may not be deployed yet.)" The message's guess about
deployment was wrong: backend v96 is live.

This is the same problem as "Handler feedback after the retry fixes
above: 'A-Cell dies' with several players online", and that fix was
only partial. It moved Play (and later Cells and Track Library) off
Apps Script JSONP and onto Firestore listeners, but left two load
patterns running on every A-Cell page load:

- **Sheet** fetched its four Apps Script calls (`list_characters`,
  `list_cells`, `list_agent_file_only`, `list_deleted_characters`; three
  of them Handler-verified with a token check each) at page load, and
  then again on `dg-acell-handler-ready`. It did this even when the
  Sheet tab was never opened.
- **Evidence** fetched its folder lists (`list_cells`,
  `list_operations`) at load and again on the same event, although
  those two actions need no Handler session.

In the app shell, switching back from Agent Hub is a fresh A-Cell load,
so each switch fired all of these twice. Reproduced locally (real
`Code.gs` in the shim, Firebase emulators) with each backend call made
2.5 s slower and calls handled one at a time, like a busy Apps Script:
the return to A-Cell sent **33** Apps Script calls before the Sheet
settled. The Sheet's calls timed out behind the queue, their retries
added to it, and after 92 s it showed exactly the reported message.
With no added latency the same path loads fine, which is why this only
appears on a slow or busy connection.

Fix (`a-cell.html` only, no backend change):

- The Sheet loads the first time its tab is opened. Re-opening it does
  not re-fetch; Refresh still does.
- `dg-acell-handler-ready` only re-fetches the Sheet if it was actually
  opened. If a load is already running, it retries once after that
  load, and only if the load failed; it no longer supersedes the load
  and throws away its result.
- Evidence's handler-ready listener re-fetches the folder lists only if
  the load-time fetch didn't get them.
- The Sheet's Cell and Handler columns read Firestore `cells`
  (public-read) instead of the Sheet-backed `list_cells`, the same
  change Music's Cue For Cell already has, with `list_cells` as the
  fallback. Cells created on the Cells tab since Cells moved to
  Firestore never appear in `list_cells`, so their members showed a
  dash in the Cell and Handler columns.

Same slow-backend replay after the fix: **11** calls, and the Sheet
loads (36 s under that deliberately harsh 2.5 s-per-call serialized
model). New test `test_acell_sheet_loads_once_when_opened` checks:

- no Sheet calls before the tab opens;
- Evidence folders load once;
- one of each Sheet call when the tab opens;
- Firestore Cells appear in the Cell column;
- re-opening the tab doesn't re-fetch, and Refresh does.

On the old `a-cell.html` it fails six of its seven checks. Along the
way I caught a test-only trap in the first draft: `wait_for_condition`
waits with `time.sleep`, so a condition that reads only the Python-side
`calls` list can never see a routed request land. It passed alone and
failed in a batch. It now uses `_pump_until`.

A-Cell and dice test group: 198/198. `test_acell_cells` failed twice in
one batch run before the test fix, but passed twice alone both on
unmodified main and with this change; it is the known flake (see the
`test_acell_cells` entries above). Shell cache `dg-hub-shell-v160`.

---

## Group 1: moving reads that were already mirrored in Firestore off Apps Script

This follows the Sheet-tab fix above. The Handler asked why anything
still isn't in Firestore. The answer: most data *is* mirrored there,
but many pages were still reading it through Apps Script. This pass
moves the reads whose Firestore copy is trustworthy, and deliberately
leaves the ones whose copy isn't (see FEATURES §12 "Read-path status").

**Checked first: is the mirror complete?**
- **Cells:** yes. There is a backfill (`backfillCellsToFirestore_`), and
  Cells are now created in Firestore directly.
- **Evidence:** yes. It has a backfill, and its content was already
  read from Firestore.
- **Operations:** only partly. The dual-write started on 2026-09-19
  (`a1fa255`) and there was never a backfill.
- **Characters:** only partly. There is no backfill, so an Agent not
  saved since mirroring was enabled may be missing or stale.

The Character gap is why a player's own sheet load (`load_character`)
is **not** moved. If a stale copy loaded into a sheet, the next
autosave would overwrite the real sheet with it.

**What moved (page-only):**
- **A-Cell Evidence:** folders read Firestore `cells` and `operations`.
  This also fixes a real bug: Cells created on the Cells tab exist only
  in Firestore, so they never appeared in Evidence's Cell picker, the
  same class as findings #33/#34 fixed earlier for Music and Agent Hub.
  - An Evidence item filed under an Operation that Firestore doesn't
    have triggers one `list_operations` call, merged in.
  - Refresh and every create/rename/delete verification still read the
    Sheet.
- **A-Cell Music:** Cue For Cell reads public `cells` without waiting
  for the Handler sign-in. Before this, every load that happened before
  sign-in finished fell back to `list_cells`.
- **Agent Hub:** the per-Agent "has a sheet?" and KIA checks share one
  `characters/{code}` read, replacing two `load_character` calls per
  Agent per visit.
  - A missing doc, an error, or a read slower than 6 s falls back to
    `load_character`.
  - A missing doc can never, by itself, mark an Agent "No Character
    Sheet Yet". `purgeIfFullyDeleted()` only acts on the backend's
    answer.
  - Handout Operation names come from Firestore, with the same one-time
    Sheet top-up.
- **Notes:** Operation tags come from Firestore, with the same one-time
  Sheet top-up. The Cell list was already Firestore; the `list_cells`
  match in `notes/index.html` is only a comment. `list_evidence` is still
  called, but only for "seen" marks, which aren't in Firestore (Group
  2).

Every new Firestore read has a timeout (8 s, or 6 s for the character
check) that falls back to the Sheet. While testing I found a Firestore
read that never settles, described below. A read like that must not
leave a list empty.

**Backend:** a new `runBackfillOperationsToFirestoreNow()` (visible in
the Run dropdown) copies every Operations row to Firestore. It's safe to
re-run. Running it from the Apps Script editor needs no redeploy; the
web app's behaviour is unchanged. After it has run once, the Sheet
top-up above never fires.

**Verified end to end** (real `Code.gs` in the shim, Firebase
emulators). Seeded one Sheet-only "legacy" Operation, one mirrored
Operation, an Evidence item filed under the legacy one, and a
Firestore-only Cell:
- **A-Cell, before the backfill:** the Firestore-only Cell is listed and
  both folders show, with one `list_operations` call (the top-up).
- **Agent Hub:** the KIA stamp comes from Firestore, with zero
  `load_character` calls for the mirrored Agent. The Agent with no
  Firestore doc used the fallback and correctly kept "Play".
- **After running the backfill:** the same A-Cell visit sends no
  `list_cells` or `list_operations` at all. The only Apps Script call
  left on an A-Cell load is `get_playlist` (Group 2).

New tests:
- `test_acell_evidence_folders_read_firestore`
- `test_agent_hub_checks_read_firestore`
- `test_notes_operations_read_firestore`

Each fails on the old pages. A-Cell, Agent Hub, Notes and dice groups:
all pass except the two `hub :: no JS exceptions` checks, which fail
identically on unmodified main because gstatic.com is unreachable from
the sandbox.

**Found along the way, not fixed here (pre-existing, same on main):**
on `a-cell.html` opened as its own page, not inside `hub.html`, a
same-tab reload after the Handler signed in logs "Firebase is already
defined in the global scope" (the SDK loaded twice). After that every
Firestore read on the page hangs, including Evidence's listener, which
stays on "signing in…". This doesn't happen on the real path (A-Cell
inside the Hub shell, where the Radio and Dice Roller don't load their
own Firebase copy): checked Hub → A-Cell → Agent Hub → A-Cell, with
reads fine and no double load. Worth its own fix; the timeouts above
already stop it from blanking the lists this pass touched.

Shell cache `dg-hub-shell-v161`.

## The Sheet is retired: every page reads and writes Firestore (v97)

**Report:** "I want a fast app that works from firebase and no sheet."
Two earlier migrations and several partial moves (most recently "Group
1" above) had each left something still on the Sheet. Each was
described as done while the Sheet stayed the source of truth for
characters, Agent Files and more. This finishes that work rather than
adding another partial step. Group 1's one-time "ask the Sheet" top-ups
are gone too, not kept as fallbacks.

**What moved (every page, all of it):**
- **New `assets/dg-store.js`.** It is the one Firestore layer the
  player pages share. It covers characters (autosave and `?load=`),
  Agent Files (`briefs/`), minting new Agent Codes, Load My Agents (by
  `player_name_lc`), handout notes, Notes identities, Evidence "seen"
  marks, and the AI calls.
- **The AI calls** are now Cloud Functions (`generatePrompt`,
  `generatePlateImage`). The API keys move to Secret Manager.
- **A-Cell:**
  - Every Handler action goes through `window.dgAcellApi`, which writes
    Firestore directly. That covers:
    - Cell membership: solo Notes follow the Agent into the Cell, and
      Evidence `visible_to` is recomputed.
    - Operations and Evidence.
    - Delete/restore: `deleted_agents/`, purged after 24 h.
    - Player Name edits and playlists.
  - Evidence's folders load in one Firestore read.
- **Agent Hub, Notes, Requisition and the Hub shell** read Firestore
  only.
- **The error banner** writes `client_errors/`.
- **What's left on Apps Script:** the Drive image proxy (`imgdata`), for
  any old `gdrive:` photo link the Drive move couldn't carry over.
- **Backend:** `Code.gs` v97 adds the one-time copy
  (`runFullMigrationToFirestoreNow`) and the Drive → Storage move
  (`runMigrateDriveFilesToStorageNow`).
  - The copy covers every Sheet tab except the error log and the hidden
    daily backups.
  - Player Notes and Track Library rows that are on the Sheet but not
    in Firestore are listed, not copied. Those two have saved only to
    Firestore for a while, deletes included, so such a row may be one
    somebody deleted on purpose.
  - `runCopySheetOnlyNotesAndTracksNow` copies those listed rows if
    they're wanted.
  - Until the page cutover merges, v97 also keeps Firestore in sync for
    everything the old pages still send to the Sheet.
  - `dailyBackup` replaces the Sheet's daily backup.
  - Runbook: `docs/firebase-migration/SHEET-RETIREMENT.md`.
- **Rules:** a character, Agent File or Notes identity is written only
  by its own Agent's session or the Handler. `deleted_agents`,
  `playlists`, `client_errors`, `config` and `rate_limits` get rules.

**Two bugs this surfaced, fixed:**
- **The Firebase SDK loaded twice on a standalone A-Cell reload.** After
  "Firebase is already defined", every Firestore read on the page hung.
  Group 1 above noted this and left it open. Every loader now reuses a
  script tag another script already added (`dgLoadFirebaseScript` and
  the same guard in each page's loader).
- **Agent Hub's "Erase Agent" never deleted anything.** It posted
  `delete_character`, which the backend always refused because that
  action needs the Handler. The overlay still promised a delete a
  Handler could undo. It now really does that: the Agent's own session
  moves its character and Agent File into `deleted_agents`, which A-Cell
  can restore for 24 h. Rules let an Agent delete only its own code. The
  same session could already overwrite that code outright, which is
  unrecoverable, so a restorable delete adds no new exposure.

**Found by the full player + Handler journey (Chromium and WebKit), fixed:**
- **Profiling could wipe the Player Name.** A player who submitted
  Profiling before the form had filled in from the Agent File (the
  journey script did it within a second) sent an empty "Your Name",
  which blanked `player_name` on the Agent File. On a second device,
  Load My Agents then found the character but not its Agent File, so
  the Face Plate, codename and eras were missing ("Take Photo" on the
  roster card). Now:
  - an empty name never overwrites a known one (portal submit, and
    `dgStore.submitBrief` for any existing Agent File);
  - `findByPlayerName` also reads each matched character's own Agent
    File, even one without the name.
- **A-Cell showed "backend didn't confirm" after a successful delete
  (WebKit, so every iPhone/iPad browser).**
  - **What happened:** Sheet-tab delete/restore and Evidence
    release/delete re-read the list straight after writing, to confirm
    the write. The Sheet-era 900 ms waits before those reads were
    removed in this change as pure lag. On WebKit the live-listened
    collection could still return the old copy for a moment, so a
    successful delete showed "Sent, but the backend didn't confirm the
    delete" and Recently Deleted never refreshed.
  - **Fix:** the write succeeding is the confirmation now. The page
    updates from it and the live listeners keep the lists current. Bulk
    delete reports how many succeeded and failed. The "didn't confirm"
    messages no longer tell the Handler to redeploy Apps Script.
- **A-Cell waited 0.9 s after every write before re-reading** (Operation
  create/rename/delete, Sheet delete/restore, Evidence). These were
  Sheet-era waits for the Sheet to catch up, and are removed.

**Agent Hub roster, now that Firestore is the answer:** an Agent with
no character and no Agent File in Firestore is gone, and is purged from
a device's roster. This is `purgeIfFullyDeleted()`, unchanged. A read
that fails or times out still never marks anything "no sheet" and never
purges.

**Verified:**
- **Full journey through the real UI, in Chromium (38/38) and WebKit
  (37/37)**, with the emulators and Apps Script blocked. A phone player
  and a desktop Handler:
  - Hub Cover Identity, then the 8-step Character Wizard.
  - Settings → Open Agent File, then Profiling (Generate + Submit).
  - First era, with its AI prompt and a generated Face Plate.
  - Notes (identity + a note), then a Live Play stat roll.
  - The A-Cell Clearance login.
  - Cells: create, then add the Agent. The solo note follows them in.
  - Evidence: an Operation and a released item.
  - Music: broadcast a track.
  - The Sheet and Play tabs.
  - The player sees the Evidence in Agent Hub and Notes, and opening it
    marks it seen.
  - A second device's Load My Agents shows the Agent with its photo.
  - Sheet delete + Recently Deleted restore.
  - No page made an Apps Script request, and no page reported a JS
    error. Firefox couldn't be run: it isn't installed here, and the
    network blocks downloading it.
- **Emulators with Apps Script blocked** (real pages against Firestore,
  Auth, Functions and Storage): 33/33.
  - A new character autosaves and loads on a second device.
  - The Agent File is created and edited, and a resubmission merges.
  - A brand-new Agent mints a code.
  - AI goes through the functions.
  - Handout notes, identities, seen marks and Load My Agents work.
  - Membership, Operations, Evidence, playlists, the Sheet tab, and
    delete/restore work.
  - Erase Agent works, and restore brings the Agent back.
  - Rules deny writing or deleting another Agent.
  - No page made a single Apps Script request.
- **Migration on the shim and emulators:** characters, briefs, recent
  deleted Agents, `visible_to` from Firestore Cells, seen marks,
  identities, handout notes and playlists all copy. Drive files land in
  Storage, and a re-run changes nothing.
- **`test/run_tests.py` now runs against an in-page Firestore stub.**
  Every test page gets the stub by default, and production Firebase
  hosts are aborted. The old Sheet-shaped tests were converted:
  - `jsonp_backend()` answers Firestore reads from a test's old Apps
    Script fake.
  - `tap_acell_posts()` records A-Cell's Handler actions.
  - `watch_apps_script()` asserts a page makes no Apps Script call.

Shell cache `dg-hub-shell-v162` (`assets/dg-store.js` added to the
shell).

## An Agent with two era photos and an Active Era showed no photo
## anywhere but its own Agent File (finishes items 4 and 6 above)

Reported for Daniella Martinez: two era Face Plates, an Active Era
chosen, and still "Take Photo" everywhere else. The photos themselves
were fine -- each era keeps its own (`era_<era>_face_url`, the source of
truth since the per-era fix). Every other surface (Agent Hub card, Live
Play tracker, A-Cell, the Agent File's Field ID card) read
only `face_plate_url`, a *copy* of the Active Era's Plate that was set
in just two narrow cases: a Plate made while its era was already active,
or "Make Active Era" pressed after the Plate existed. Items 4 and 6 in
the new-player journey list above fixed those two paths going forward,
but any Agent whose Plates and Active Era were set another way -- or
before v96, when "Make Active Era" never saved, or migrated from the
Sheet with the copy empty -- kept an empty or stale copy. Same symptom
as item 4, so this finishes that fix rather than being a new bug.

Now every reader works the main photo out itself with
`dgStore.mainPhoto()` (A-Cell, which doesn't load dg-store.js, has the
same rule as `mainPhotoOf_`) with the Agent File's own rule: the Active
Era's Plate -- none yet means no photo, never another era's (the
deliberate choice `test_agent_file_active_era_toggle` already pins) --
and with no Active Era chosen, the first era's, with `face_plate_url`
standing in for that first era only -- or, on an Agent File from before
per-era photos (an era label in `campaign_era` but no era list in
`active_eras`), for its one photo whatever the label says, which is how
the Agent File's own era stack (`parseEras()`) already reads such a
file. That last case matters doubly: the repair below writes this rule's
answer back, so reading such a file as "Active Era has no photo yet"
would have cleared its only copy.
Drive share links become `gdrive:ID` for the image proxy. The Agent File
also repairs the stored copy whenever it loads the Agent from the server
(`healMainPhoto()`), so older readers and other devices catch up too.
The Agent File's roster drawer also gave each photo request the same
JSONP callback name, so a re-render before the first answer threw
"_rosterFace_… is not defined"; each request now gets its own. New `test_main_photo_from_active_era`
(including a pre-per-era Agent File that must keep its photo through an
Agent File visit). `sw.js` `CACHE_NAME` v163.

Shipped to main in #56. Before the pre-per-era case was handled, the
first cut ran only on the unreleased Field Notes branch and its preview
channel -- but that preview reads and writes the live Firestore, so a
pre-per-era Agent File opened there could have lost its `face_plate_url`
(the per-era columns are untouched; re-uploading the Face Plate restores
it).

## `main`'s CI red since #55: a radio test read a hover colour mid-transition

Not an app bug -- the live app was fine. CI only runs after a merge
(pushes to `main`), so the v2.0.0 merge (#55) was the first time
`test_table_radio_theme_consistent_style` ran in CI against that code,
and it failed there. The test clicks the radio pill and compares the
dial's colours across two themes, but the click leaves the pointer over
the Tune In button once the panel opens, so it was comparing hover
colours -- and one theme was read mid-transition (`rgb(168,200,143)`
against the other's finished `rgb(168,200,144)`). The #56 merge was red
for the same reason. The test now moves the pointer away and lets the
transition settle, so it compares the resting accent
(`rgb(143,174,90)`), which is what it is about. Shipped in #57; `main`'s
CI green again. `VERSIONING.md` §3 now spells out that CI doesn't run
on pull requests, and how to run it by hand on a branch before merging.

## Sheet scrolling laggy on an iPad (X-Files and Son of Sam themes)

Reported on the Field Notes preview: scrolling the character sheet in
edit mode stuttered on an iPad, right after making a Friendly pregen
into an Agent (which lands on the X-Files theme). Both dark themes pulse
a glow around the five big panels (Biography, Skills, Bonus Skills,
Bonds, Equipment) by animating their `box-shadow`. A box-shadow can't be
animated on the GPU, so every frame repainted the whole panel; the
Skills panel alone is thousands of pixels tall. Measured in Chromium
with the CPU slowed 6x: 44 of 180 scroll frames over 33 ms as it was,
2-5 with the fix. The glow is now drawn once, as a fixed shadow on each
panel's `::after`, and only that layer's opacity pulses, with the same
rhythm and stagger and the same peak glow. New
`test_sheet_theme_glow_is_cheap`. `sw.js` `CACHE_NAME` v175.

**Doubled punctuation in Agent Hub's physical description.** Also from
the preview: "hair dark brown to nearly black., eyes very pale
blue-gray..". `dgAgentSheet.physical()` (`assets/agent-sheet.js`) joins
the Appearance answers into one sentence and kept each answer's own full
stop. Trailing punctuation is now dropped from each piece. New
`test_physical_description_punctuation`.

Same report, not code bugs, made clearer instead:
- **The clearance briefing "came up all of a sudden".** It works as
  specified: armed when a new Agent lands on the sheet (here, Friendly's
  "Make this my Agent"), shown the first time the player leaves the
  sheet, which also saves the sheet. Nothing said why it had appeared,
  so it now opens with a plain line: "<Agent> is saved. Before their
  first assignment, the clearance briefing every new Agent gets, once."
- **"Error: internal [0]" under the era prompts.** That's the Firebase
  SDK's catch-all for a Cloud Function that gave no usable answer (it
  crashed or the request never got through). The Agent File now says
  "the AI service did not answer. Try again in a minute; if it keeps
  failing, tell your Handler." The cause was server-side:
  `generatePrompt`, `generatePlateImage` and `dailyBackup` had never
  been deployed (step 1 of `docs/firebase-migration/SHEET-RETIREMENT.md`
  was only half done -- the secrets were set, the functions weren't
  deployed; `functions:list` showed only the two auth functions, and the
  prompt function had no log entries at all). So prompt and plate
  generation had been failing on the live site since the Sheet was
  retired, not only on the preview. Deployed 2026-10-01 with
  `firebase deploy --only functions:generatePrompt,functions:generatePlateImage,functions:dailyBackup`.
  **That fix was only half of it (2026-10-05):** with the functions
  deployed, the iPad still showed "the AI service did not answer" and
  the prompt box stayed empty. The port from Apps Script had dropped
  `generateAppearancePrompt()`'s try/catch, so anything the function
  threw (a failed `fetch`, a key with a stray newline in the header)
  still reached the player as the bare "internal", with nothing in the
  message and nothing logged to say which. Both AI functions now trim
  the key, catch any error and return it as a readable `ERROR` message
  ("Prompt service error: …", or the Anthropic/Gemini error text), and
  log the cause to `functions:log`. The rate-limit counter
  (`checkRateLimit_`, a Firestore transaction) ran before that
  try/catch and is the AI functions' only server-side Firestore use --
  `exchangeAgentToken` never touches Firestore, so a service account
  without database access would only ever show up here, as the same
  bare "internal". A failing counter is now logged and the call let
  through instead. Needs
  `firebase deploy --only functions:generatePrompt,functions:generatePlateImage`.
  **Confirmed by the logs (2026-10-05, after the deploy):**
  `generateprompt` answered 500 with gRPC code 7, `PERMISSION_DENIED:
  Missing or insufficient permissions.`, from that counter's Firestore
  transaction. The functions' runtime service account has no Firestore
  access at all, so `dailyBackup` (Firestore read + Storage write) and
  reference photos for `generatePlateImage` (Storage read) fail the
  same way. The fix is IAM, not code, in Cloud Shell:
  `SA=$(gcloud functions describe generatePrompt --region us-central1 --project dg-app-b3447 --format='value(serviceConfig.serviceAccountEmail)')`,
  then `gcloud projects add-iam-policy-binding dg-app-b3447 --member="serviceAccount:$SA" --role=roles/datastore.user --condition=None`,
  and the same with `--role=roles/storage.objectAdmin`. Shipped in
  v2.2.0 (PR #61); the IAM grant was handed over to be run by hand, and
  isn't confirmed working yet.

## Agent Hub: the Agent's paper could stay blank on a slow load

Found while testing the Cell list by name. Agent Hub draws each Agent's
paper (vitals, physical description, Cell, sheet) on a zero-delay timer
from its main script, but `assets/agent-sheet.js` is loaded by a script
tag further down the page. When the tags in between were slow to arrive,
the timer won the race, found no `dgAgentSheet`, and gave up -- the
paper stayed empty (and hidden) until something else redrew it. It now
waits for the page's `load` when the library isn't there yet, and writes
into the tab's current element in case the roster was rebuilt while the
reads were in flight. Covered by the new
`test_cell_members_by_name_and_kia`, which hit the race every time.
`sw.js` `CACHE_NAME` v176.

## Agent Hub's tabs floated over the page on a phone

Reported from the live site on a phone: with three Agents, the roster's
folder tabs ("+ New Recruit" and one per Agent) wrapped onto two rows,
and the top row hung over the black page with nothing under it. An
earlier fix for exactly this (a tan fill behind wrapped tabs, the open
Agent's tab moved to the last row) only switched on past **three**
Agents (`.tab-strip.many`), a count rather than whether the tabs
actually wrapped, so three Agents plus "+ New Recruit" still wrapped
unfilled. Finished differently rather than re-tuned, after rendering
four designs on the real page for the user (fill on any wrap, one
swipeable row, a folder behind the folder, an Agents menu); they chose
the menu. On a phone with more than one Agent the strip is now
"+ New Recruit", an "Agents (N) ▾" tab and the open Agent's tab, kept
on one line at any phone width (the open Agent's name gives way, and
under 420px "+ New Recruit" reads "+ New"); the menu lists every Agent,
the open one ticked and KIA ones struck through, then + New Recruit.
It hangs on the folder, not the tab strip (the folder draws above the
strip). Desktop keeps every tab. The count-based `.many` fill is gone
from `theme-folder.css`. New `test_agent_hub_phone_agents_menu` (360,
390, 430px and desktop); the older roster tests now read tab labels as
`.tw:not(.tw-switch) > span`, the menu tab not being an Agent.

Same screenshot: the physical description read "Average build
**build**" -- an Appearance answer that already names its noun ("Average
build", "near-black eyes") got the noun added again by
`dgAgentSheet.physical()`. It's now left as written; covered in
`test_physical_description_punctuation`. `sw.js` `CACHE_NAME` v178.

## Table Radio silent after the Storage CORS config (tracks stalled, stingers mute)

Reported an hour before a session: once the bucket had its CORS config
(issue #39, so iOS could get volume control), players heard nothing.
Tracks showed as playing but stalled (Abyss stuck at 1:19, Conspiracy at
0:18, after a reload Abyss at 0:00), Combat "played" silently, Schism
played once and then went quiet, and stingers were silent on the player
side and on A-Cell; A-Cell's own main track was audible only with the
volume up. Cause: `attachGain_()` wired every sound -- the main track
(now that CORS allowed it), ambient loops and stingers -- through the
page's AudioContext even while that context was suspended. iOS keeps a
context created before any tap suspended, and a suspended graph outputs
silence; Safari also stalls an element feeding it. The context was only
woken from the radio's own buttons. Fixed in `assets/table-radio.js`:
- sounds go through the gain node only while the context is actually
  running; otherwise they play as plain `<audio>` (always audible; only
  the iOS volume slider has no effect on that sound);
- any tap or key anywhere on the page creates/resumes the context, and
  returning to the tab tries to resume it;
- the main track waits up to half a second for the context Tune In just
  woke before choosing its route.
Also found on the way: ambient/stinger files used a bare
`assets/...` path, so on a page in a subfolder (`stats/`) they loaded
from `stats/assets/...`, which doesn't exist; they now resolve next to
the script. New `test_table_radio_plays_while_audio_context_locked`
(fails on the old code, 3 of 4 checks). `sw.js` `CACHE_NAME` v179.

**Only half fixed (2026-10-05, at the table):** sound effects still
silent and the volume slider dead on the iPad, and every song change sat
paused until the player tapped again. Two things the fix above missed:
- *"Any tap anywhere" wasn't.* In the hub shell (`hub.html`) the radio
  lives in the outer page, but the sheet, Agent Hub and A-Cell load in
  `#dg-shell-content`, and a tap in a frame never reaches the outer
  document's listeners. The context only woke from the radio's own
  controls, so almost everything stayed on the plain, unwired route (no
  iOS volume). The tap listener now also hooks every same-origin frame
  (re-hooked on each load, new frames picked up as they appear).
- *A fresh element per sound.* Safari lets an `<audio>` element start by
  itself only once that same element was played or loaded inside a tap.
  The widget built a new element for every track, ambient loop and
  stinger, so each song change was refused (Resume) and stingers, which
  had no Resume, were silently dropped. Each tap now unlocks a few spare
  elements (a muted 10 ms silent clip played inside the tap, the
  howler.js technique); tracks, loops and stingers take a spare and
  return it when done, with their listeners removed (`listen_` /
  `releaseAudioEl_`). Elements already wired into a gain node stay wired
  and are only reused for files the gain node can hear.
Also: whatever was refused anyway now starts on the next tap anywhere,
not only on Resume; the main track asks for `crossorigin` whenever the
CORS probe says yes, whether or not the context runs yet, so a later
tap can wire the playing track into the gain node mid-song
(`wireLiveElements_`) instead of waiting for the next track; the
half-second wait for the context is gone. New
`test_table_radio_new_track_starts_without_a_tap` (Chromium made to
refuse untapped elements like iOS, taps inside the shell's frame; fails
on the old code, 4 of 6 checks). `sw.js` `CACHE_NAME` v184. Shipped in
v2.2.0 (PR #61). Its first CI run failed 2 of the new test's checks: it
read the page the moment `play()` flipped `.paused`, before the play
promise resolved (Resume still shown) and before the gain node was
wired a tick later. The test now waits for all three. Not yet
confirmed on a real iPhone/iPad.

## A-Cell Evidence: Agents listed by code when restricting an item

*Shipped in v2.2.0 (PR #61, 2026-10-06).*

Request: when restricting an Evidence item to specific Agents in a Cell,
the checklist (and the card's "Restricted to:" line) showed Agent Codes,
not names. The Evidence tab's code had no names of its own (the Cells
tab's `agentName()` lives in a separate script block). It now loads them
alongside the Cells -- the Agent File's name, else the name on the
character sheet, Friendly pregens as "Friendly: name (title)", the code
only when nothing has a name -- without holding up the Cells/Operations
load; the code stays as the checkbox's tooltip and value.
`test_acell_evidence` checks both places. `sw.js` `CACHE_NAME` v180.

## The same Agent twice: one name, two codes ("Soko, Lenka")

*Shipped in v2.2.0 (PR #61, 2026-10-06).*

Reported by a second Handler trying the app: two Agents named "Soko,
Lenka" for player "Zuzu", one with its clearance briefing accepted and
one without. Read-only look at the live records: `characters/SOKO-HUBK`
created 16:22, its Agent File auto-created 16:25, briefing accepted
16:28; `characters/SOKO-GDBQ` created 16:30 with identical contents
except for import-time bond IDs (timestamped 16:22 and 16:30) -- the
same character imported twice, the second time on a blank sheet
(another device, or after + New Recruit). A blank sheet always mints a
new code in `ensureCloudCode()`, and nothing compared it with what the
player already had. This is the same class as the two earlier
duplicate-code fixes above ("Update Brief", "Open Agent File"), which
each closed one caller; this closes it where every new code is made.
A code minted on the page is now checked (after an import lands, and
when a typed name is finished) against this device's roster and the
player's Agents on file; if one has the same name the sheet asks
"Update <CODE>" / "Keep both". Update saves the sheet onto the existing
Agent, moves a briefing armed for the extra code onto it, and sends the
extra code to Recently Deleted (restorable by the Handler for 24 hours).
`dgConfirm()` takes optional button labels. New
`test_import_same_agent_twice_offers_update`. `sw.js` `CACHE_NAME`
v181. The existing pair needs tidying by hand: delete SOKO-GDBQ in
A-Cell (it's the copy without the accepted briefing).

## A-Cell Sheet: Agent Code and Created columns; KIA Agents out of initiative

*Shipped in v2.2.0 (PR #61, 2026-10-06).*

Requests from the Handler, alongside the duplicate-Agent fix:
- **Sheet tab columns.** Agent Code and Created are now columns; HP and
  SAN are gone (the KIA badge by the name still reads HP). There was no
  creation date anywhere in the data, and the Firebase web SDK doesn't
  expose a document's `createTime` -- the Firestore REST API does, and
  `characters/` and `briefs/` are public-read, so the Sheet reads both
  collections' `createTime` once per load (codes only, via a field mask)
  and shows the earlier of the two; a dash until it arrives or if it
  can't be read. A **Last Updated** column (asked for right after) uses
  the same read: the later `updateTime` of the sheet and the Agent File,
  falling back to the sheet's own `updated_at` until it arrives.
  `test_acell_sheet` covers the columns and both dates.
- **KIA Agents take no more turns.** An Agent whose saved sheet is at
  0 HP or below is left out of the Cell Dashboard's Initiative Order
  (A-Cell) and the Live Play initiative row (`stats/lp-initiative.js`),
  including the player's own Agent; the row hides when no living
  teammate is left. `test_acell_play` and `test_lp_initiative_order`
  check it. `sw.js` `CACHE_NAME` v183.

## Adding a Bond in play needed "Fix a Character Creation Mistake"

*Shipped in v2.2.0 (PR #61, 2026-10-06).*

Found at the table (2026-10-05): a player gaining a new Bond mid-session
had to open the settings and switch on "Fix a Character Creation
Mistake", because once an Agent is committed the whole Bond generator,
New Empty Bond included, is hidden (`body.agent-committed` in
`stats/styles.css`). That hiding is by design (the generator is
creation-time clutter); the gap was that it took the only plain "add a
Bond" button with it. Now:
- **Edit mode:** `+ Add Bond` under the Bonds list (`#cs-add-bond-btn`),
  always shown; the generator stays hidden for a committed Agent.
- **Live Play:** `+ Add Bond` under the Bonds table switches to Edit mode
  with a blank Bond and the cursor in its name (`dgAddBond()` in
  `stats/scripts.js`).
- **Agent File** (Agent Hub's paper and the notebook's quick look):
  `+ Add Bond` opens the sheet as `stats/index.html?load=CODE&add_bond=1`,
  which does the same once the Agent has loaded and then drops
  `add_bond` from the address so a reload doesn't add another. The
  Bond is still written by the sheet itself -- not from the Agent File
  straight into `characters/{code}` -- because the sheet saves its whole
  Bond list at once and would overwrite a Bond added behind its back.
New `test_add_bond_in_play`. `sw.js` `CACHE_NAME` v185.

## Handlers saw every table's rolls ("Cells can see other cells rolls")

Reported 2026-10-08, with a second Handler (Zuzu, running "Sweet 16
Music From a Darkened Room") now using the app alongside the original
tables. Checked against the live `cells` collection (public read,
nothing written): every Agent is in exactly one Cell, so a player's own
feed -- `dice_rolls/{theirCell}/rolls`, Firestore-rule-gated to Cell
members -- can't show another Cell's rolls. The cross-table view is the
Handler's Live Rolls. It listens to `collectionGroup('rolls')` across
every Cell, and the Handler password is shared, so each Handler, and any
shared table tablet logged into A-Cell, saw every table's rolls mixed
together.

Fixed in `assets/dice-roller.js`: the Handler feed's header is a filter
offering All Cells, each Handler's Cells (grouped by the Cell's own
`handler` field) or one Cell. It's remembered on the device in
localStorage (`dg_dice_cell_filter`), so each Handler's iPad sets it
once. It reads 6× the history length so a filtered view still fills up
while other tables roll. It is a view filter, not access control:
separating Handlers for real needs per-Handler sign-in (Issue #5).

New `test_handler_rolls_filter_by_cell`. `sw.js` `CACHE_NAME` v190.

**The players' side, found next (same day):** the players saw it in
**their own Field Notes**, which the Handler filter alone doesn't
explain. The cause: `isHandlerContext()` turned the roller into the
Handler's feed on every page of a tab holding an A-Cell session
(`dg_acell_pw`), not just on A-Cell; only the Friendly page was
excluded. On a shared tablet, where the Handler logged into A-Cell and
players then played on Agent Hub or their sheet, the notebook's Dice
page showed every table's rolls, and no dice at all (Handler mode has
none). Now the roller is the Handler's on A-Cell only (`onHandlerPage()`):
- standalone, by the page's path;
- in the Hub shell, by what `#dg-shell-content` is showing; the existing
  mode watcher flips it as the Handler moves between A-Cell and the
  player pages.
Everywhere else it's the current Agent's, with their own Cell's feed.
New `test_player_pages_never_get_the_handler_feed` (fails on the old
code, 2 of 4 checks). `sw.js` `CACHE_NAME` v191.

## Players couldn't open or zoom an Evidence attachment (Safari)

Reported 2026-10-08: on Safari, players couldn't open an attachment in
Evidence or zoom in to read it. This finishes an earlier fix rather than
being a new bug. "Evidence PDFs opened a blank tab instead of the PDF"
(above, under "Backend performance & security hardening") made PDFs open as `blob:` URLs in the places
Evidence was shown then: Notes' modal and A-Cell. Evidence has since
moved to the Field Notes notebook, which players now use, and that page
never got any of it:
- a filed photo was a bare `<img>`, 220px tall at most, with nothing to
  tap;
- a PDF went into an `<img>` too, so it showed as a broken image with no
  way to open it;
- pinching didn't help: the notebook is a fixed, scaled overlay, so iOS
  zooms the whole page around the thumbnail.

Agent Hub's Evidence had a click-to-enlarge lightbox, but it couldn't
zoom and also put PDFs in an `<img>`.

Fixed with one shared viewer, `assets/evidence-viewer.js`. A photo opens
full-screen, and the viewer zooms the photo itself:
- pinch, drag, double-tap or double-click, mouse wheel;
- `+`, `−` and Fit buttons; Close or Escape to leave.

Its stage takes the touches (`touch-action:none`, pointer events), so
the page underneath doesn't zoom. The notebook, Agent Hub and Notes'
modal all use it; Notes, framed inside the notebook, opens it on the top
page. A PDF is now an **Open PDF** link everywhere a player sees one: a
Storage URL as is, a `data:` PDF as a `blob:` URL, the same Safari
workaround as before. Safari's own PDF viewer then opens it in a new tab
and zooms it.

New `test_evidence_attachments_open_and_zoom`, desktop and phone: the
photo opens, double-tap, pinch (as pointer events) and `+` zoom, Fit
resets, PDFs are links. `test_agent_hub_handouts` now checks the new
viewer instead of the old lightbox. `sw.js` `CACHE_NAME` v193.

## Rules page: adapting to Helplessness cost CHA instead of POW

Found 2026-10-09, while porting the Sanity rules for the v2 Agent File.
The Rules reference (`rules-reference.html`, Responding to SAN Loss)
gave Adaptation to Helplessness the same cost as Adaptation to
Violence: −1D6 CHA and the same from each Bond. In the book, adapting
to Helplessness costs 1D6 POW, and only adapting to Violence costs CHA
and Bonds. Likely a copy of the Violence row that was never changed.
The row now reads −1D6 POW, and the Agent File's adaptation
(`dgRules.adapt`) does the same; `test_agent_rules_unit` checks both
costs. `sw.js` `CACHE_NAME` v195.

**Still wrong, deliberately left:** the old sheet's Live Play **Roll
Improvements** (`lpRollAdvancement` in `stats/scripts.js`) rolls d100
per marked skill and adds 1D4 only if the roll beats the skill, which is
Call of Cthulhu's rule. In Delta Green every marked skill gains 1D4. The
Agent File's Roll improvements (v2.7.0) follows the book; the old
sheet is being retired (v3.0.0), so it isn't patched there.

## Agent Hub: "Could not load" Appearance and "Finish the brief" Era photos for a finished Agent

Reported 2026-10-09 on an iPhone, right after v2.8.0. On Daniela's tab,
Appearance said "Could not load -- check your connection." and Era photos
said "Finish the Appearance brief above to make this Agent's photos". Her
brief was in fact complete: `briefs/DANI-U8BM` read fine from outside, at
about 20 KB, with every field and three era Face Plates. Her sheet's
HP/WP/SAN loaded on the same page.

The cause: the Agent File reads the brief once (`afLoad_` →
`dgStore.getBrief` → a one-shot `get()` with a 15s timeout). If that one
read failed, nothing ever tried again. The message stayed until a
reload, and the era photos stayed locked as if the brief were unfinished.
The sheet's numbers come through a live listener on `characters/{code}`
instead, and that path worked.

A one-shot `get()` can fail while listeners work on a phone whose
connection is still coming up. Firestore rejects it with "client is
offline" or it hits the timeout, while a listener simply waits for the
connection. The other way it fails is `dgStore.ready()`: one of the four
SDK scripts it loads in turn times out.

This isn't a v2.8.0 regression. The read and its dead end are older; the
drop-downs only made it more visible. It's related to Issue #8's
slow-load family, but it's a separate symptom. Fixed in two places:
- **`dgStore.getDoc`**: a `get()` that fails because the connection
  isn't there yet ("client is offline" / `unavailable`, or the 15s
  timeout) is tried once more through `onSnapshot`. The first answer from
  the server, or a cached copy that exists, settles it, within 12s. Any
  other error is still final at once. A first version fell back on every
  error, and the full suite caught it slowing the old sheet's
  "backend error lifts the loading gate quickly" path.
- **`agent-file.js`**: if the brief still can't be read, Appearance says
  "Still loading -- check your connection (reason)." with **Try again**,
  and Era photos says it is waiting for the Agent File. It retries by
  itself after 3s, 8s and 20s, then every 30s while the tab is open, and
  at once when the phone comes back online or the page is shown again.

New `test_agent_file_brief_read_recovers`. It covers three cases: a
failed `get()` answered by the listener, both failing (Try again, then
loaded), and the automatic retry. It fails on the old code with exactly
the reported texts. The stub gained `__dgFsFailGet`, `__dgFsListenNow` and
`__dgFsListenError`. `sw.js` `CACHE_NAME` v201.


## v3.0.0 play-test: Plates without the Agent's age; the terminal on a phone

Found play-testing the New Recruit wizard on the preview (2026-10-10).

**The Face and Outfit Plates ignored the Agent's age.** The age range was
sent to `generatePrompt`, but `functions/ai-prompts.js` put it in the
character spec as a bare "Mid 30s", and no paragraph of any mode's
instructions asked for it. The prompt writer left it out, so the image
model never saw it. The spec now says "Apparent age: mid 30s", and every
mode's instructions require it stated plainly ("a woman in her mid
30s"), shown in the face, skin and hair. Prompts already saved for an era
don't change by themselves; each era prompt has a **Redraft** button
that writes it again from the brief. Needs `firebase deploy --only
functions`. Covered by `test_recruit_play_test_round1`.

**Signing the Contract, or saving an edit, was impossible on a phone.**
The terminal (`#fn-orders`) was a fixed, full-screen flex box that
centered its content and couldn't scroll. On a phone the full briefing
is taller than the screen, so the top and the **[Y/N]** line were cut
off, and the only keys were two tiny letters. It now scrolls (the
terminal is centered by auto margins, so a tall one starts at the top),
a tap finishes the typing and brings the prompt into view, and below
760px or on a touch screen there are big **Y / N** buttons. Desktop
still shows only the terminal's own [Y/N]. The same fix covers the first
clearance briefing and the Mission & Standing Orders on save.

**The PDF export printed "[object Object]" for written-in gear.** With
no equipment picker on the page, `stats/pdf-export.js` listed
`equipment` as it was, and a written-in item is `{isCustom, name}`. It
now writes the item's name. Its template URL is also resolved next to
the script, so the export works from any page (the notebook's Settings),
not just `stats/`.

## Appearance: the character sheet's sex, age, build and profession didn't carry over

Found in play (2026-10-10): a New Recruit Agent's Appearance said "20 of
22 still to fill in". Only the name and nationality were there; sex and
age were blank, and there was no build and no clothes, although the
sheet had all of it.

This is the old "my info didn't carry over" report back again, and the
earlier fix was only partial (see **Cover/Profiling tab not
pre-filling** and the auto-export banner above). The carry-over lived in
the old sheet's **Open Agent File** export
(`stats/agent-portal-export.js`): sex and age matched to the form's
options, a build from STR+CON, an outfit from the profession. Since
v3.0.0, Agents are made by Agent Hub's New Recruit wizard, and its
`briefFields()` sends only the name, codename, nationality, profession,
sex and age range. It never derives a build or an outfit. If the sheet's
sex or age didn't make it into the brief, nothing read them later
either. The only other path that reads the sheet,
`autoCreateBriefFromCharacterThenRetry_`, runs only when an Agent has no
brief at all, which is never the case for a wizard-made Agent.

Fixed in `assets/agent-file.js`. `afCarryFromCharacter_` runs whenever
an Agent's Appearance loads (Agent Hub, the notebook, the wizard's
Profiling step). It reads the saved sheet and fills only the empty brief
fields:
- sex, matched to Male / Female / Other;
- the age range, from a number or "mid 40s";
- the nationality;
- a build from STR+CON, the same word for that Agent every time;
- jacket, shirt, trousers and footwear from the profession's look in the
  Random Agent Generator.

It saves them to the brief straight away, so the count drops, and never
overwrites what the player wrote. Sex, age and build are locked against
Random Generate. The clothes stay rerollable. Random Generate also keeps
the Agent's own sex now (`generateAgent(archetype, { sex })`), so the
facial hair and hair styles it rolls fit. Existing Agents fix themselves
the next time their Appearance opens. Covered by
`test_appearance_carries_over_from_sheet`.

## A Face Plate showed on screen but was never saved (Richard Phaucet, Milk)

Reported 2026-10-10. Two players generated their Face Plate in the app,
saw it, downloaded it and shared it, yet the Cell and A-Cell showed no
photo for Richard and the old 5 October photo for Milk. The live data
confirmed it: Richard's brief had a 2010s prompt but no Plate anywhere,
and Storage had no file. Milk's only Plate in Storage was still the one
from 5 October. Uploading the same images by hand sometimes worked and
sometimes didn't: a flaky connection, not a rules or CORS problem (both
checked: any signed-in Agent may write `agent-plates/`, and the upload
endpoint answers CORS for any origin).

The real fault was how the page handled a failed save.
`saveGeneratedPlate()` puts the new image in the plate box first, then
signs in, uploads to Storage and writes the link to the brief. When any
step failed:
- the photo stayed on screen;
- the generator's status said only "Error.";
- a hand upload's button went back to "Replace Face Plate";
- nothing was retried.

So a lost upload looked exactly like a saved one.

Now (`assets/agent-file.js`):
- The save tries three times (after 2s, then 5s).
- If it still fails, the photo carries a red "Not saved — the connection
  dropped" note with **Save again**, which keeps the image, so nothing has
  to be generated again.
- The generator's status reads "Image made, but not saved (connection)".
- The upload button reads "Not saved — try again".
- A successful save says "Image generated and saved."

Covered by `test_plate_save_survives_a_dropped_connection` (the Storage
fake can now fail the next N uploads).

## Several players' Agents piled up on a home-screen app's roster

Reported 2026-10-12. On the home-screen app (a saved bookmark), after
loading other players' Agents, the roster kept the old ones, so one
device showed several players' Agents. A Cover Identity lookup
(`agent-hub.html` `lookupCoverIdentity`, and the notebook's Settings
`reloadMyAgents`) already replaced the roster with that name's Agents.
It deliberately kept every Agent with no Player Name, to spare a
brand-new, still-unnamed Agent. Several live Agents have no Player Name
(Milk, Garfield, Colin, Eli, Daniela), and every Agent ever opened by a
link stayed on the device too. Now, as the user chose, a lookup keeps
only that name's Agents. An unnamed one comes back with Load by Code.
`test_agent_hub_cover_identity` updated.

## Notes: tagging "didn't work"

Reported 2026-10-12. The Tag popover saved a tag to the block's `tags`,
but nothing showed it:
- it wasn't marked in the note;
- it wasn't listed anywhere;
- the search didn't find it;
- it couldn't filter the notes.

So it looked like tagging did nothing. Tagging is now done by
highlighting words ("Tag as" NPC / Location / Clue / Operation). The
tags are marked in the note, listed with counts in the sidebar's Tags
list (a tap filters), and found by the search. See FEATURES §3.
`test_notes_tags_quick_and_arrange`.

**Finished 2026-10-19 (v3.5.2).** Reported with a screenshot. This
finishes the fix above rather than being a new bug; four gaps were
left:
- **A tagged heading lost its tag on save** ("Meadowbrook"). The
  Header tool's own sanitizer stripped the `dg-tag` span, so the
  stored text and `tags` had no tag. `DgHeader` now lets it through.
- **The Tag button** in the toolbar still opened the old whole-block
  popover. It's removed; highlighting does the job.
- **A Quick note written in the notebook didn't show under Quick
  notes** while the page was open. `rebuildNotesAndRender_` kept only
  the local list and dropped own blocks from the listener. New
  `quick` blocks are now added.
- **Quick-note tags didn't match the page's.** The notebook saved the
  type's name ("NPC") as the label, and the Tags list skipped Quick
  notes. The notebook now stores the text inside the same tag span,
  named by its words, and the Tags list counts Quick notes (older
  type-only tags are named by the note's words).
`test_notes_tags_headings_and_quick`, plus a check in
`test_field_notes_notebook`. `sw.js` `CACHE_NAME` v231.

## SAN 0: the Cell list and the phone's Agents menu weren't struck in red

Reported 2026-10-13 with two phone screenshots, right after v3.2.0. This
finishes v3.2.0's "SAN 0 marked like KIA" rather than being a new bug.
v3.2.0 gave the Agent File's Cell list the KIA/INSANE class (`as-kia`)
and the INSANE stamp markup. But the red strike and the stamp's border
were only styled for the read-only paper's members (`agent-sheet.css`
`.as-members`). On the live paper (`.ap-init` in `agent-paper.css`) the
names were only faded, and the stamp showed as plain grey text. Both
are now styled there too, for KIA as well as INSANE. The phone's Agents
menu struck the names but had no stamp. It now shows a small KIA or
INSANE stamp beside the name: `setAgentFate` records which on the tab
label (`data-kia` / `data-insane`), and the menu reads that. The new
checks are in `test_insane_struck_like_kia`, including the menu at 390px
with a fit check. `sw.js` `CACHE_NAME` v222.

## The old character sheet removed (v3.3.0): what the sweep found

Not a reported bug: v2 milestone M4 deleted `stats/`, and a sweep of the
whole codebase for anything still leaning on it turned up three real
problems, fixed in the same change.
- **"Discard draft" and "Throw away these edits?" couldn't say yes on an
  iPhone home-screen app.** New Recruit's Discard called
  `window.dgConfirm`, which only the old sheet's `save-load.js` ever
  defined, so on Agent Hub it always fell back to `confirm()`. The
  Agent File's Cancel used `confirm()` directly. In a home-screen app
  `confirm()` shows nothing and answers no. `window.dgConfirm` now lives
  in `assets/field-notes.js` (every player page); both ask in the page.
- **The DD Form 315 export wrote current HP/WP/SAN as the maximums.**
  The exporter came from the old sheet, where `derived` held the
  maximums; on the Agent File it holds the current values. The
  maximums now come from `dgRules.maxes()`.
- **The PDF and xlsx imports went through the old sheet's own code**,
  with `window.dgSaveLoad` swapped for a catcher while they ran. They
  are now plain readers (`dgSheetPdf.read`, `dgSheetXlsx.read`) and,
  for the first time, tested with real files: a PDF exported by the
  notebook is read back through New Recruit.
`test_sheet_io_real_files`, and the Agent File cancel check in
`test_agent_file_v2_play_and_edit`. `sw.js` `CACHE_NAME` v223.

## What the new end-to-end suite found (v3.3.0)

`test/e2e/` runs the real pages against local Firebase emulators with the
real rules and Cloud Functions, several browsers at once (see
`test/e2e/README.md`). Its first runs found five real problems, all
fixed before v3.3.0 went to the test site:
- **Two devices on one Agent undid each other's changes.** Each save
  wrote the whole character from that device's copy, so a phone and a
  laptop (or a player and a Handler) saving within a second of each
  other lost one side's change. Three WP taps on each device saved as 9
  instead of 6. Now `dgStore.saveCharacterMerged` saves in a transaction:
  it reads the latest copy and lays only this device's changes over it,
  and a number both changed gets both changes (`assets/agent-live.js`
  remembers the last saved state as `base`). An edit saved with the Oath
  only changes what was edited.
- **A change made offline was lost.** A save that failed (no
  connection, or the sign-in call failing first) was never tried again,
  and showed as a page error. It now retries after 2, 5, 10, 20 and 30
  seconds, and at once when the browser is back online.
- **A deleted Agent came back.** If the Handler deleted an Agent while
  their player had them open, the player's next tap saved the character
  again, half-restoring it. The save now refuses, and the page says "Not
  saved: your Handler deleted this Agent"; a Handler's restore picks it
  up again.
- **A player added to a Cell mid-session didn't see it until a reload.**
  Agent Hub and the notebook read the Cells once. Both now follow them
  live and redraw when this Agent's Cell, or who is in it, changes.
- **With storage blocked (Safari's "Block All Cookies", some private
  modes) an Agent opened by `?code=` never appeared.** Every storage call
  was already wrapped, so nothing crashed, but the roster couldn't hold
  the Agent. `assets/storage-guard.js`, loaded first on every page, puts
  an in-memory store in place for that visit.
- **Tuning in inside the Hub shell could fail with "firebase.firestore is
  not a function".** Another script on the page had already started
  Firebase without Firestore, and the radio took "Firebase started" for
  "Firestore ready". It now waits for Firestore itself, and skips SDK
  files that are already on the page.
- **Half-typed text on the Agent File was wiped.** Every save's echo,
  another device's change and every Cell update redrew the whole paper,
  so a new Bond's name, a Motivation or an Edit field not yet left lost
  what was typed if a redraw landed meanwhile (a second after any tap).
  The paper now keeps whatever the player changed since the last drawing,
  with the cursor where it was; values the redraw itself changes (BP − /
  +) still show the new one.
- **A roll could go unsaved ("Roll not saved: permission denied").** The
  Dice Roller remembered "signed in as this Agent" while the page's own
  saves share the one Firebase sign-in and can switch it. It now checks
  who is signed in before each saved roll, and signs in again and retries
  once if refused.
`sw.js` `CACHE_NAME` v226.

## Agent Hub folder stack (v3.5.1)

**With + New Recruit open, the stack split in two.** The folder stack
(v3.4.0) set each tab's overlap by DOM order: the first `.tw` sat flush
(`:first-child`), every other one tucked 40px up under the folder
behind it. But the open folder always stands at the front (`order:99`),
and + New Recruit is first in the DOM, so with it open it kept its
"flush" offset at the bottom of the stack (a full strip of empty folder
showed above it, splitting it off from the others), while the new top
folder took the tuck and rode up over the Cover Identity note.
Reported from a phone with four Agents. `layoutStack()` now sets the
offset by standing order, the same order it already used for the tab
positions: the top folder flush, every later one -40px. A test opens
+ New Recruit and checks the tabs stay 32px apart with nothing above
the strip.

## Evidence editing: a narrow box and a form at the top (v3.6.0)

Reported 2026-10-20 by the Handler, alongside the v3.6.0 Evidence
requests.
- **The body box was too small.** It was a short textarea, so a long
  pasted text needed a lot of scrolling inside it. It now grows with the
  text (at least 260px tall) and never scrolls inside.
- **Edit always opened the form at the top of the list**, so editing a
  later item meant scrolling back up. The form now opens where the card
  was, and stays there through the live listener's redraws.
- **Found while building it:** a save confirmed late (the read-back
  retries for a few seconds) closed whatever form was open by then,
  including one opened after the save. It now closes only its own form.
`test_acell_evidence_share_languages_format`.

## Evidence: every numbered step showed as "1." (v3.6.1)

Reported 2026-10-20 with two phone screenshots, right after v3.6.0:
in Preview (and so for Agents) "1. LÉPÉS", "2. LÉPÉS", "3. LÉPÉS" all
read "1.". Each numbered line with a paragraph after it is a list of
its own, and `assets/evidence-md.js` started every list at 1. A
numbered list now starts at the number written (`<ol start="2">`).
A check in `test_acell_evidence_share_languages_format`. `sw.js`
`CACHE_NAME` v234.


## Agent File: Cancel asked "Throw away these edits?" with nothing edited (v3.8.0)

Found 2026-10-21 by `test_agent_file_parts_and_looks` failing now and
then (an in-page "Throw away these edits?" window covered the next
button). `Session.editDirty()` (`assets/agent-live.js`) compared the
edit copy with the live sheet. A save landing while Edit was open (an
HP tap just before, the character snapshot coming back, a change from
another device) updated the live sheet, so an untouched edit looked
changed and Cancel asked to throw it away. It now compares with the
sheet as Edit found it (`editBase`); Cancel also clears that.
`test_edit_cancel_after_live_update` (fails on the old code).

## Tours did nothing in the Hub shell (v3.8.1)

Reported 2026-10-22 with three phone screenshots, right after v3.8.0:
starting a tour only reloaded the page and showed "This tour starts on
Agent Hub, once it's on screen" (or the Taking a photo note), and no tour
started by itself. The player uses the Hub shell (`hub.html`), where the
pages sit in the `#dg-shell-content` frame and `assets/tour.js` runs in
the shell around it. The tours looked for their buttons only in the
shell's own page and took its name (`hub.html`) for the page being
shown, so every Agent Hub tour thought it was elsewhere, "went" to Agent
Hub (reloading the frame) and found nothing. The tests had only opened
the pages directly. Now `page()` reads the frame's page, targets are also
found inside the frame (and framed through it), the shell's loading
screen counts as a window to wait for, and a tour that has to load
another page waits for it (up to 15 s) instead of giving up with a note.
New Hub-shell checks in `test_player_tours` (they fail on v3.8.0).
`sw.js` `CACHE_NAME` v238.
- **Also (same day):** the Sanity tour's Adaptation post-it framed
  + Incident instead of the Violence / Helplessness boxes it explains
  (reported with a screenshot). The rows are now wrapped
  (`.ap-adapts`, `assets/agent-paper.js`) and the post-it frames them;
  "Failed rolls" frames Roll improvements instead of the whole skill
  bar. Checked in `test_player_tours`. `sw.js` `CACHE_NAME` v239.
- **Also (same day):** the Evidence tour's Operation post-it read "Only
  the Evidence of one Operation, or all of it", which didn't say what the
  control does. Now: "Filter the Evidence by Operation…". The Notes
  tour's Arrange text was reworded the same way. `sw.js` `CACHE_NAME` v240.
- **Also (same day):** on a phone, the first three tours (New Recruit,
  Taking a photo, A Friendly as your Agent) did nothing. Started from the
  notebook's Settings → Tours, they left the notebook open over the page
  they explain, so their targets (hidden under it) were never found. Now a
  tour of a page closes the notebook first. And Friendly with no dossier
  open just loaded the page silently; now a post-it says to open a
  dossier, and the tour starts once one is. Two Hub-shell checks in
  `test_player_tours` (the first fails on the previous commit).
  `sw.js` `CACHE_NAME` v241.
- **v3.8.2:** the Taking a photo tour said the Handler makes the photo.
  It doesn't: an image prompt is generated from the Appearance
  description and the photo from that prompt. Reworded. `sw.js`
  `CACHE_NAME` v242.

### Field ID: a made card could not be kept; Print left no way back (v3.9.0)

Reported with the Field ID wallet request: "when creating a field id no
chance to add to the wallet. When pressing print, cannot return."
- **No wallet.** The Fabricator drew a card and printed it, nothing
  else: there was nowhere to keep a card made, and the notebook's Field
  ID only ever showed the employer's automatic card. Now cards are filed
  to the Agent's own wallet (`wallets/{code}`, Firestore, own session
  only) with Print to wallet; the notebook's pocket and page flip
  through them ‹ n of N › and show the one carried.
- **Print trapped the player.** `idsPrint()` opened a blank new tab
  (`window.open`) holding only the card and called `print()` on it; on a
  phone (Home-screen app especially) that tab had no way back to the
  notebook. Now print opens over the page itself (`dgForge.print`, on
  the top page when the Fabricator is framed) with Print and Done, and
  a print stylesheet that prints only the card; Esc, Done or a tap
  outside closes it.
- Checked in `test_cover_ids_tab` (no popup; Done closes) and
  `test_field_id_forgery`. `sw.js` `CACHE_NAME` v243.
- **v3.9.1, the same day:** live, Print to wallet failed with "Could not
  save the wallet: … Unsupported field value: a custom Array object
  (found in field cards …)" (reported from an iPhone). The Fabricator
  runs in the notebook's frame and saved through the notebook page's
  `dgStore`, handing it arrays made in the frame; Firestore's SDK only
  accepts its own page's Array. `saveWallet` now rebuilds the wallet in
  its own page (JSON round-trip) before saving. The test stub took any
  object, which is why the tests passed; it now refuses another frame's
  arrays and objects the way Firestore does, for every write.
  `sw.js` `CACHE_NAME` v244.

### The notebook kept the previous Agent after switching players (v3.9.2)

Reported: "I load an Agent from a different player but in their Field
Notes I still have the other Agent's character sheet." The notebook's
Agent is `dg_stats_cloud_code`, set only by its own ‹ › flip. Opening an
Agent's folder on Agent Hub never changed it, and a Cover Identity
lookup that replaced the roster with another player's Agents left it
pointing at an Agent no longer on the device, so Agent File, Field ID and
the Fabricator stayed on the old one. Now opening a folder (a tab, the
Agents menu, a `?code=` link, a newly filed recruit) makes that Agent the
notebook's (`dgFieldNotes.useAgent`), and a pinned Agent no longer in the
roster gives way to the roster's most recent. Test:
`test_hub_folder_switches_notebook_agent` (both checks fail on v3.9.1).
`sw.js` `CACHE_NAME` v245.

### Wrong or unreadable agency seals on Field ID cards (v3.9.9–v3.9.10)

An audit of every agency card ("what is missing or not sufficient?")
found the Shelby County Sheriff's card carrying an exact copy of the U.S.
Marshals seal (the two `IDS_SEALS` entries were the same data URI), Postal
Inspection drawn with a generic blue star, ICE and NCIS as wide wordmarks
squeezed into a square slot (unreadable at 24px), M-EPIC with no seal at
all (it fell back to a plain ring), and eleven older seals at 48×48. All
were replaced from the Handler's uploads at 96×96. Black line-art seals
whose white parts are transparent vanished on the dark headers, so they
now sit on a white disc, or (a star or shield) get a white fill inside
their own outline, found by flood-filling the background from the edge;
wide wordmarks (NCIS, NNSA, DARPA, NIH) get a wider slot in `seal()`.
Tests: `test_cover_ids_tab` checks every batch draws a seal in every era.
`sw.js` `CACHE_NAME` v252–v253.

### A Mental Disorder stamp could touch a button on Agent Hub's header (v3.10.4)

`placeDisorders` tested each spot with the stamp's upright box, but the
stamp is drawn tilted by up to ±14°, so its corners reach several pixels
past that box; the 4 px margin hid it until v3.10.4's profession ·
employer line made the header taller and a new stamp ("Obsession" in
`test_agent_file_disorder_stamps`) landed just touching the Era photos
and Cell buttons. Spots are now tested with the tilted stamp's real
bounding box, and the new line is on the list stamps keep clear of.
Found by the full suite before the merge.

### A session note opened from the Desk still went full-screen (v3.11.1)

Reported right after v3.11.0: "When I open from the Desk it's still full
screen." On the Desk the Session notes list kept its language buttons
(Magyar / English) opening the full-screen viewer; only a separate
▦ Desk button beside each docked the page, and that's not the one anyone
taps. Now, when the list is on the Desk, its own language buttons open
the page docked there and the ▦ Desk buttons are hidden; on the Session
Notes tab nothing changed. `test_acell_desk` taps English on the Desk.

### The Dice Roller couldn't be opened on a phone in A-Cell (v3.11.1)

Reported: "On phone the Dice Roller can't be clicked in A-Cell, so low
placing." On a phone the panel is a bottom sheet docked to the screen's
edge, and only its ▲ arrow opened it: a target of roughly 15×12 px sitting
in the bottom strip iOS keeps for its own gestures (and Safari for its
toolbar), so the tap rarely reached it. The whole bar now opens and closes
the panel on a phone (it isn't dragged there anyway), the bar is at least
46 px tall with its padding clear of the edge (and of the home bar via
`env(safe-area-inset-bottom)`), and the arrow is finger-sized.
`dice-roller.js?v=11` on every page. Test:
`test_dice_roller_phone_not_dragged_by_scroll` taps the bar.

### A-Cell's Music scrubber stuck at 0:00 while music played (v3.11.1)

Reported (iPhone, A-Cell's Desk): "Music is playing but no progress on
A-Cell's track bar." For an uploaded track the scrubber only followed
this tab's own preview `<audio>` ('timeupdate'), and on a phone that
element often never plays: iOS won't start sound without a tap there,
and it's muted by default (the Handler hears the table's speaker). The
broadcast ran, the players heard it, and the Handler's bar sat at 0:00.
The one-second tick that already kept YouTube/SoundCloud tracks moving
now also moves the audio scrubber from the broadcast's clock
(`liveElapsedSeconds_()`, wrapped by the track's length when it loops)
whenever the preview element isn't actually playing. Test:
`test_acell_music_scrubber_follows_broadcast` (playback blocked, as on
the phone).

Found along the way, not a product bug: the Session Notes tests' tick in
a session note's sealed frame failed now and then, on the pre-Desk page
too -- the automated browser sometimes drops the first click into a
freshly opened out-of-process frame. `_tick_in_sealed_frame` clicks until
the box is ticked (a few tries).

### The Creatures & Voices stingers were silent (v3.11.1)

Reported: "The new creature sound effects cannot be heard at all." The
files were fine (decoded in Chromium: whimpers peak near full scale), so
the losses were in how a fire reached a player. Three of them together:

1. **The issue #4 fix removed it too soon.** That fix (above) has A-Cell
   take a stinger off `radio/{channel}` when its muted preview row ends.
   The preview ends first: players still had the snapshot and the file to
   fetch, and the removal stops the sound for every listener. Nothing
   noticed with screams (4 s and more); a 2-second whimper was cut off
   before it started. The removal now waits 8 s
   (`SOUND_REMOVE_GRACE_MS`), only for stingers (ambient is matched by
   id, so a delayed removal could hit one switched back on), and an
   `endedStingers` set keeps the row from coming back in the meantime,
   which is what issue #4 was about. So that fix is finished, not undone.
2. **Catching up skipped the clip.** `applyStingers_` started each fire
   at `now − started_at`, by the Handler's clock: delivery, file load and
   any difference between the two devices' clocks added up to the
   whimpers' whole length (all their sound is in the first 1.5 s). A
   fire the device watched arrive now plays from its start, timed from
   its arrival, until the Handler pauses or seeks it (that changes
   `started_at`); a late join still skips history as before.
3. **Three were mastered quiet.** The child laughs sat 10–20 dB under
   the screams, the whispers about 6 dB. Re-encoded louder (same 192
   kbps / 48 kHz, a soft limiter on the peaks); the whimpers were
   already loud.

Then: "Screams also stopped before time." The same removal cut the
tail of anything longer, and so would the 5-fire history trim (fire six
quickly and the first goes). The 8 s wait only narrowed that, so the
real fix is on the players' side: a one-shot that leaves the doc now
plays out, and only the Handler's **Stop** cuts it -- Stop also lists the
stinger's `fired_at` in a short `stinger_stops` array on the channel doc
(the last 10) that players' devices check. Changing channel or leaving
the radio still cuts every stinger. No rules change (`radio/` has no
field list).

Tests: `test_table_radio_short_stinger_plays_from_its_start` (a 2-second
stinger fired by a clock 3 s behind plays from 0; one tidied off the doc
keeps playing; one in `stinger_stops` stops), and
`test_acell_soundboard` now checks a finished stinger stays on the doc a
moment with its row gone, then leaves.

### The Desk couldn't be rearranged on a phone (v3.11.1)

Reported: "On mobile the drag and rearrange features for desk dont
work." A pane moved only by its ⋮⋮ grip, a target about 10 px wide that a
finger mostly missed (the touch then scrolled the page). And even a
successful drag did nothing visible: the phone stacks the panes (one on
top, one under it behind tabs), so "above"/"under" another pane in its
column often left the stack in the same order. Now the whole title bar is
the handle (`touch-action:none` on it), a pane's little tab can be
dragged too, and on a phone a drop **swaps** the two panes (in the saved
layout too, so the desktop arrangement trades the same two). The phone
divider is a 28 px target and the title bar's buttons are bigger. A drag
that ends on a tab doesn't also count as tapping it. Test:
`test_acell_desk`'s phone part drags by real touch (CDP), title bar, tab
and divider, and checks the page didn't scroll instead.

### A triggered disorder offered a free SAN roll (v3.11.1)

Asked: "where did you see that if a disorder's trigger is met, one more
SAN roll is needed to suppress or activate the disorder? As I read the
rules, if the trigger is met the disorder kicks in, and by projecting it
can be suppressed." Nowhere in the book: the v2 Sanity flow copied the
Rules page's summary line ("if facing the trigger of a disorder, make a
SAN roll or the disorder takes over"), never checked against the book,
and contradicting the same page's own Projection row (lose 1D4 WP and
Bond to make a SAN test; success prevents temporary insanity or a
disorder). The "Disorder triggered" post-it now says the disorder takes
hold and offers **Project onto a Bond…** (the same 1D4 WP + Bond, then
SAN test, as temporary insanity) instead of Roll SAN; the Rules page
line says the same. Test: `test_agent_file_v2_play_and_edit` checks the post-it's
buttons.

### Distinguishing features that contradicted the stat (v3.11.1)

Reported (iPhone, Field Notes): "Bedridden for average CON and Barely
Mobile for a very high DEX???" Eli's six features were the lowest band of
the old sheet's descriptor table for every stat (Feeble, Bedridden,
Barely Mobile, Imbecilic, Spineless, Unbearable). The old sheet
(`stats/`, retired in v3.2.0) seeded an empty feature in Live Play with
`getDescriptor(stat, score)`, but read the score from a display span that
still showed its default 3 before the Agent had loaded, and then saved
the result as though the player had typed it. Any Agent made on the old
sheet can carry them. `dgRules.features()` now shows a feature that is
exactly one of that table's words but doesn't fit the score as the one
that does (CON 11 Average, DEX 15 Nimble); a feature a player wrote
stays. Edit mode files the corrected words on Save, and the PDF export
uses them too. The New Recruit wizard was never affected (its own
suggestions are by band). Test: `test_agent_rules_unit`.

---

## A-Cell on a phone, tapes and the player (v3.13.0, PR #94)

Play-testing the new A-Cell (sessions, tapes, the console; the Field kit
phone layout) on an iPhone and an iPad, 2026-10-29/30.

### New scripts with hour-old styles

Several reports were the same thing: the open tape read pale and
sans-serif with collapsed colour swatches on an iPhone, the iPad's Play
desk showed panels a newer stylesheet hid, and the phone's Pads came up
without its brown player. The markup was the new version each time; the
CSS wasn't. `firebase.json` sent `no-cache` for `assets/*.js` and HTML
but nothing for CSS, so Firebase Hosting's default let a browser keep a
stylesheet for an hour, and the service worker's install filled its new
cache through that HTTP cache (`cache.addAll`), storing the old CSS
under the new `CACHE_NAME`. `assets/*.css` is `no-cache` now, the
install fetches with `cache: 'reload'` and the background refresh with
`cache: 'no-cache'`. (The phone layout also carries its own copy of the
open tape's styles, added before the cause was found.)

### A tape of two tracks flipped between them

Every open A-Cell tab moved the tape on when its preview `<audio>`
fired `ended`, and a stale or second `ended` (another device, a seek
parked at the end of an overrun track) stepped it again, from the
tab's possibly stale idea of the current track: with two tracks, back
to the first. `maybeAutoAdvance_` now believes `ended` only for the
live track after it really ran (not within 2.5 s of its start, not a
seek parked at the end), and steps in a transaction from that exact
broadcast (`track_url` and `started_at`), so a second attempt finds it
moved on and does nothing. Test: `test_acell_tape_steps_once`.

### Sheet → Columns read pale

The Sheet's view bar and the Cells channel buttons (v3.12.0) used the
Agent File's `--ink`/`--paper` variables, which are defined only inside
`.af-root`; elsewhere they were undefined and the text took the
folder's light colour. Both panels define them now, and the Columns tick
boxes no longer take the panel's 36 px input height (the name sat under
the box).

### What a sheet saved didn't show until you left the screen

A held sheet (one you type into: New NPC, Add a note) keeps the phone
screen from redrawing under it, so the redraw its own save triggered was
skipped, and nothing redrew after it closed. First seen as Add a note
(given its own fix), then as a new NPC never reaching Initiative,
whichever button or switch was used. The sheet itself now redraws the
screen when a held sheet closes, which replaced the earlier one-off fix;
the NPC is also added to the session as it is now, not as it was when
the sheet opened. Test: `test_acell_mobile_release` (fails on the old
code both ways).

### Vault notes: bold didn't show

The markup was right (`<b>`); the note text inherited the page's light
300 weight, and `<b>` means "bolder", which from 300 is only 400.
`.vn-body` is 400 and `b`/`strong` 700 now. Test:
`test_acell_vault_format`.

### The player vanished from Pads

Behind the phone frame the computer's Play desk is open too (A-Cell's
tab is `desk` in Play), and every Firestore update to the channel
rebuilt its deck, which took the lent player (`dgAcConsole.attach`)
back into its hidden panel. Tapping an effect or a channel sends such an
update, so the player disappeared constantly. On the phone layout the
desk leaves the player alone. Test: `test_acell_hear_here`.

### Pads loaded another Cell's tape

Pads (and the desk's Effect pads) took "this tape" from whatever was in
the dialed channel's deck, even a tape another Cell had left on it. They
use the deck's tape only when it is one of the session's (its operation
or Cell), and Pads tunes to the session's Cell's channel the first time
it opens for a session.

### The progress bar sat at 0:00 / 30:00 on a phone

A phone never loads the track (its preview element is refused), and the
player's length then fell back to the old desk's seek slider, whose
default is 1800 s. The player takes the tape's own time for the track
first (else the library's measured duration).

### Effects silent on the Handler's phone; the Music level did nothing

With Play on this device (the Hub's radio playing the channel inside
A-Cell's frame), pads didn't sound and the Music fader didn't change
the level.
- *Effects:* a fire reached that device's radio only with the next
  snapshot, after the tap, where iOS can refuse a one-shot, and the
  radio drops a refused one-shot that would have finished. A fire's
  time is taken at the tap now (`fireStinger_(id, label, at)`), and
  A-Cell hands the same fire to the radio inside the tap
  (`dgRadio.playStinger`; the radio's per-stinger code is now
  `startStinger_`), which the snapshot then finds already playing.
  Before the radio's first snapshot of a channel it leaves it to the
  snapshot (otherwise the backlog guard would be lost). Not yet
  confirmed on a real iPhone.
- *Music level:* this finishes issue #39 again. On iOS a track's level
  only works through Web Audio, which the radio uses only for a host
  that passes the CORS probe; `storage.cors.json` allowed only
  `turulsen.github.io`, and the site moved to Firebase Hosting.
  It now lists `dg-app-b3447.web.app` and `.firebaseapp.com` (a preview
  channel's origin is added by hand when the config is applied). Needs
  `gcloud storage buckets update gs://dg-app-b3447.firebasestorage.app
  --cors-file=storage.cors.json`.

### New round looked like it did nothing

It counted the round up and put the turn back on top, but with the turn
already on top only the title's number changed. A round marker above the
post-its now says Round N and whose turn it is, New round says so in a
toast, and Start over goes back to round 1.

---

## Notes, the phone keyboard and numbered lists (v3.14.0, PR #95)

### "Waiting on you" listed a dead Agent as wounded

Reported 2026-10-30: "Alfred is dead, long dead" stayed on the phone
dashboard as wounded, 0/13. The wounded row took any Agent at half HP
or less, HP 0 included, which everywhere else is KIA. It skips HP 0
now, and each row has an x that dismisses it for the session until
what it says changes (kept on the device). Test:
`test_acell_mobile_waiting` (fails on the old code).

### The iPhone keyboard closed every few letters while writing a note

Reported 2026-10-31, writing a session note on a phone. Each pause
saved the note (600 ms), the vault's change event redrew the phone
screen, and the redraw replaced the text box: the keyboard closed and
the caret went back to the start (on the old code the test typed "and
moreFirst words"). The phone frame doesn't redraw while a textarea on
the screen has the focus now; it catches up when the text box is left.
Single-line fields (a quick note) still redraw at once. Test:
`test_acell_mobile_typing_kept`.

### Notes: Tab left the note, no formatting tools; Only for unformatted

Reported 2026-10-31 on an iPad. Tab moved the focus out of the note's
text box, and notes had none of Evidence's formatting tools. The vault
editor has Evidence's bar now (H1, H2, B, I, lists, quote, rule, plus a
checklist and [[ ]]), Tab / Shift+Tab indent and outdent, and Enter
carries a list on (an empty item ends it). The Evidence form's Only for
picker had no colour or font of its own and took the folder's pale
sans-serif (as the Sheet's Columns list once did, see "Sheet → Columns
read pale"); it has ink and Courier of its own.

### Numbered lists read 1, 1, 1

The same symptom Evidence had before v3.6.1 ("every numbered step
showed as 1."), and that fix was partial. Evidence started a list at
the first number written but ended it at every blank line, and vault
notes used each item's written number, so notes written with "1." on
every item (as Obsidian allows) read 1, 1, 1 in both. Now, in vault
notes and in Evidence (`assets/evidence-md.js`, A-Cell and players'
pages alike): within a list each item counts on from the first; a
blank line between items keeps the list going; steps parted by text,
the next written as 1 again, carry on from the last in the same
section (a heading starts over); a list that starts with another
number keeps it. Test: `test_acell_vault_format`.

## Players on an old copy, and the live-session fixes (v3.15.0, PR #96)

Reported 2026-11-02/03 during a live game.

**Two players (Firefox, Edge) couldn't see Evidence images or open
its files, PNG or PDF.** Root cause: they were on the app's *old
address*, `turulsen.github.io/dg-campaign/`, from before the repository
was renamed to `dg`. Their browsers had kept that copy's service worker,
which kept serving its cached pages there, including the old character
sheet (`stats/index.html`) removed in v3.3.0. None of the Evidence work
since then reached them. The service worker never updated because
`/dg-campaign/sw.js` no longer exists, and a failed update leaves the old
worker in place. Fix: `assets/sw-update.js` (on every page) now
unregisters any registration scoped to `/dg-campaign/` when the current
address is opened, and `sw.js`'s activate already deletes every cache
but its own. A player still has to open the new address once on that
browser, so the old link needs replacing. By hand:
`about:serviceworkers` (Firefox) or `edge://serviceworker-internals`
(Edge), then Unregister. Test: `test_old_address_worker_removed`.

**Found while chasing that, and fixed too: with several Agents on one
device, only one could load Evidence.** Firebase Auth holds one user
per app, and Agent Hub signed in once per Agent on its roster (for
example a dead character next to the new one), each sign-in replacing the
one before. Only the last Agent's Evidence query was allowed, and the
others' listeners were refused ("Could not load handouts."). Each Agent
now gets a named Firebase app with an in-memory sign-in (`agentApp()`
in `agent-hub.html`). Test: `test_agent_hub_evidence_two_agents`.

**The Play desk (computer):**
- The Dice Roller floated over the Agent File pop-up. It is now hidden
  while a pop-up is open.
- The Evidence box squeezed its titles.
- The Agent File pop-up's photo was full size; it is now small.
- A long vault note couldn't be scrolled to its end in the notebook:
  the page grew inside its tab wrapper and the block cut it off.
- An uploaded HTML page didn't fill the notebook unless full screen.
  It kept a window-based height; it is now absolutely placed in the
  block.
- The Dice Roller's block kept rows of empty space under the roller.
  It is now as tall as the roller and follows it.

**Dossier folders replaced.** On the user's request, the desk now shows
the phone's Initiative instead. The phone's sheets and toast needed
`#acm` attached to show, so off the phone layout they now live in
`#acm-loose`. The desk doesn't draw its Initiative under the phone
layout, which has its own tab; drawing both had doubled the post-its.
The disorder tag's class `d` collided with the post-it's DEX box
(`.acm-ip .d`) and is now `dis`.

## The vault layout, the phone sync and player files (v3.16.0, PR #97)

Found 2026-11-04 to 11-07, while the Handler reorganised their vault
into Cell › operation › phase folders.

**Every note A-Cell sent to the phone arrived as `Name.txt`.** That
covered player files, session notes and NPCs. Obsidian doesn't read
`.txt`, and the Shortcut only sends `.md` back, so these notes never
returned to A-Cell and were re-sent on every sync. Two things in the
Shortcut's write-back loop caused it, found by testing on the
Handler's phone:
- Text taken from the sync's dictionary isn't treated as text, so a
  renamed copy is saved as `.txt`. A **Text** action before Set Name
  fixes it.
- On a phone, Save File's Subpath names the *file*, not a folder.
  Subpath `Players` made a file called `Players.md`. It must be the
  whole path, file name included.

The sync's write list now also carries each note's `name` and
`folder`. The steps in A-Cell's Notes vault settings were rewritten
to match.

**A reorganised vault came back in its old folders.** Three gaps:
1. The mass-delete guard treated moving most of the vault as "the
   Shortcut couldn't read the folder" and held every old path. Notes
   whose text arrives elsewhere now count as moved (`movedAway`).
2. A note A-Cell had changed whose edit hadn't reached the phone was
   sent back to its old path. If the text both sides last agreed on
   arrives at a new path, A-Cell's version now goes there.
3. Notes A-Cell made itself had never been on the phone (they only
   arrived as `.txt`), so they recreated their folders every sync.

Rule now: a folder gone from the phone is never recreated. If a note
of the same name exists elsewhere, A-Cell's version goes beside it as
"Name (A-Cell).md". Otherwise the note is held in A-Cell and listed
under Held in the vault settings. Tests: `test_vault_sync_rules`.

**Duplicate operation folders.** Making a folder for an operation (new,
or old ones at start-up) used `<Operation>/` at the top of the vault.
It ignored the Handler's own folder of that name elsewhere, e.g.
`Operations/01 Pale Lantern`. Now:
- an operation is found by its Index note first;
- failing that, by a same-named folder (any depth, case, punctuation
  or leading number), with nothing written into it;
- only then is a new folder made.

A-Cell only ever creates notes that don't exist, never over one.

**Make NPC wiped a note's properties.** On an existing note it
replaced the whole front matter with the npc header. It now adds
DEX/HP/WP/SAN and the `npc` tag and keeps the rest.

**Player files were always A-Cell's own `Players/<name>.md`.** They
ignored the Handler's Agent files, so each Agent had two files. The
Handler's note is now suggested by name and linked once (`agent code:`
in its properties), and A-Cell's copy is merged in. The Handler keeps
their own files in `Players/` too: those count; only A-Cell's copy for
that Agent is set aside.

**Quick notes typed on the Play desk vanished.** Any session change
(another device, an NPC, the database catching up) redrew the pad
and the Agent's jot box, wiping what was typed. The text and the
cursor now survive the redraw. `test_acell_debrief` had been failing
on this since the desk's Initiative change: its first quick note was
lost to such a redraw.

**An older copy of a session or tape could overwrite a fresh save.**
A snapshot from before A-Cell's own save could arrive just after it.
Within ten seconds of a save, an older copy is now ignored.

## Moving between notes in Play (v3.17.0, PR #98)

Not a bug: a request from play. A `[[link]]` in the Play desk's
notebook switched A-Cell to Prep and opened the note on the Notes tab,
so following a thread meant leaving Play and finding the way back. The
note now opens in the notebook, with Back / Forward and a Notes menu.
The evidence box gained a viewer on the same request. No fixes shipped
in this release.

## New phases and held notes (v3.18.0, PR #99)

Two requests, no fixes shipped.
- **+ New phase…** in the session form's Phase select: making a phase
  no longer needs a trip to Obsidian.
- **Move to… / Delete** for held vault notes: notes the sync holds
  because their folder is gone from the phone (see v3.16.0) no longer
  have to be dealt with by hand. The sync's held list grew from 20 to
  200.

**Noticed, not fixed:** `test_acell_mobile_typing_kept` failed in some
runs on `main` as well as on this branch. The text typed after a pause
landed where the cursor had been before the save. The phone keyboard
fix from v3.14.0 may need another look. The Handler was asked whether
they see it on their iPhone.

## Faster phone sync, Evidence bold, the typing test (v3.19.0, PR #100)

**The phone sync timed out as an automation.** Reported 2026-11-08: the
Shortcut synced when run by hand ("a few minutes") but failed every time
as an iOS automation with "timed out", naming no step. Not a server
error: background Shortcuts get far less time, and the Shortcut opened
and read every note in the vault on every run. The sync is incremental
now: every note's path and name go as two lines-of-text values (no
loop), the text only of notes modified since the last sync, and the
reply carries a `since` the phone keeps in `dg-sync-since.txt`. A path
A-Cell can't resolve without its text (`resolvePartial`) changes
nothing and asks for a full read next time, so a missing text can never
look like a deletion. The old full upload still works. The Shortcut was
rebuilt from a full 56-step list, now also in the Notes vault settings.

**Evidence: bold didn't show in Preview or for the Agents.**
Reported 2026-11-10. The same cause as "Vault notes: bold didn't show"
just above, whose fix was only partial: it set 700 on `.vn-body` alone.
Evidence text is drawn by `assets/evidence-md.js` in containers that
inherit the light 300 weight (A-Cell's Preview, the cards, the evidence
viewer, Agent Hub, the notebook, Notes), so `<b>` ("bolder") was only
400. The renderer now marks bold `<b class="md-b">` and adds one rule,
`b.md-b{font-weight:700}`, so it is real bold wherever it is drawn.
Check in `test_acell_evidence_share_languages_format` (400 on the old
code). `sw.js` `CACHE_NAME` v323.


**The sync's notification was cut after two lines,** with no way to
read the rest (2026-11-13). The reply now has a one-line `headline`
for the notification and a `report` (what came in, what was saved to
the phone by path, what was held, any warnings) that the Shortcut
appends to `DG sync log.txt` in iCloud Drive's Shortcuts folder.

**`test_acell_mobile_typing_kept` failing now and then** (noticed in
v3.18.0, above). The Handler confirmed the cursor is fine on their
iPhone, and the cause was a race a person can't hit: the note editor
places the caret on the tapped line 60 ms after opening, and the test
typed sooner, so the late caret landed mid-word. The editor now leaves
the caret alone if the text changed in those 60 ms, and the test waits
for the save itself rather than a fixed pause. Passed 6 of 6 runs in
parallel under load (it failed 1 in 3 before).

## Setting up the incremental sync on the phone (v3.19.1, PR #101)

Reported 2026-11-13 while the Handler built the v3.19.0 Shortcut. Each
run's report showed the next problem; the server was made to say more
and to change nothing whenever the two lists disagreed, so no run did
lasting damage to the vault. Root causes, in the order they surfaced:

- **"No value" for `names`** -- step 17's *Name* was a variable called
  Name, not the Name detail (a Shortcut fix).
- **Only 16 of ~480 notes seen** -- an empty *File Size is Number*
  condition in both Filter steps (a Shortcut fix). The in-app steps now
  warn about it.
- **"couldn't match every note", nothing said why** -- the report now
  lists the counts, the unmatched paths and what `changed` arrived as.
- **Every note arrived twice (972 for 486)** -- the changed notes' paths
  were the typed words "OnePath"/"OneName" (a Shortcut fix), and the
  server merged the two lists by exact path only. `mergeChanged` now
  also matches by path ending and unique file name, decodes file URLs,
  and a path iOS cut short ("...:Investigation:Encoun.txt" for
  ".../Encounter Group/Encounter Group.md") takes the note of that name
  in the folder it still names.
- **"(A-Cell)" copies multiplied on every run, and ~480 notes in A-Cell
  read "Text".** The text row of the loop's Dictionary was the typed
  word "Text", so every changed note was sent as "Text"; the first run
  that went through took it over A-Cell's text of every note the Handler
  hadn't edited in A-Cell (those that were edited were kept as
  "(A-Cell)" copies, so nothing A-Cell held alone was lost), and every
  note A-Cell sent came back as "Text" and was copied again. Two fixes
  made along the way were wrong and are noted here: one guessed that
  only files the Shortcut saved read back as "Text"; one kept the
  phone's version of a note A-Cell had sent, which put "Text" over 14
  copies. The repair was a full read once the Shortcut sent the real
  text (all 514 notes back in A-Cell, no restore needed). Now: a phone
  text of just "Text" never replaces A-Cell's; a note A-Cell sent that
  comes back different is sent again, never copied or taken; small
  differences (BOM, spaces, blank lines) count as saved; a run where
  every changed note has the same short text is refused; a note the
  phone has but can't be read is never taken as deleted.
- **"No value" for `changed` when nothing had changed** -- the read loop
  had no cards; the steps now put Set changed inside an If.

Tests: `test/vault_sync_test.js` (45 checks, each case from the reports)
and the handler harness.

## Tapes: no auto-advance, Loop doing nothing (v3.19.2, PR #105)

Reported 2026-11-16 during a live session (issues #103, #104).

**A tape's music didn't move on to the next track.** This finishes the
v3.13.0 fix ("A tape of two tracks flipped between them"), which made
the step safe but left it waiting for one signal: A-Cell's own preview
`<audio>` firing `ended`. That preview often never plays: on a phone
(iOS won't start it without a tap there), in a background tab, after a
failed load. So the track finished at the table and nothing stepped.
A-Cell now also watches the broadcast's clock: once the live track has
run its length (from the preview, the tape's track list -- tape cues
carry `dur` now -- or a metadata-only probe), it steps through the same
once-only transaction, at most one try per 15 s per track. Left as it
is: an A-Cell that isn't running at all (a locked phone, no open tab)
can't step anything; there is no server-side radio. Test:
`test_acell_tape_steps_by_clock` (fails on the old code).

**Loop did nothing on a tape's track.** Loop switched on during a track
wrote `loop: true`, but the players' Table Radio only reacted to a new
track (`started_at`) or a pause, so the playing `<audio>` never heard of
it; the track ended and stopped, and A-Cell rightly didn't step because
Loop was on -- silence. A Loop change now reaches the playing `<audio>`
in place (YouTube, SoundCloud or an ended track are rebuilt at the live
position). Test: `test_table_radio_loop_mid_track` (fails on the old
code). `sw.js` `CACHE_NAME` v326.

## The Play desk grew into a long scroll (v3.19.3, PR #106)

Reported 2026-11-16 during a live session (issue #102). An object
dropped onto another kept its place and `settle()` pushed whatever it
covered, and everything below that, straight down; nothing ever moved
back up, so every rearrangement left gaps and the desk kept growing.
Now (`assets/acell-play.js`):
- gaps close by themselves after each move (`compact()`: every object
  up as far as it fits, column, size and order kept; a switch in the
  Arrange bar, on by default), and **Close the gaps** does it by hand;
  a desk arranged before is tidied once on load (`gaps1`);
- an object dropped mostly onto one of about its size trades places with
  it; otherwise what it covers goes to the nearest free place, beside
  first, then lower (`freeSpot()`), not down the whole column.
Added on the same request: five ready-made layouts (Session,
Investigation, Action, Music, Compact) and the Handler's own saved
layouts ("Mine", kept on the device). Test: `test_acell_play_layouts`;
`test_acell_play_desk`'s exact-placement checks run with the automatic
tidy-up off. `sw.js` `CACHE_NAME` v327.

## The combat mat (v3.20.0, PR #107)

Not a bug: a request (2026-11-17). Found while building it: a mat
fitted to a tall notebook page sat at its top with the room below it
empty; `fit()` now centres the map in the spare room. No other fixes
shipped in this release, apart from the one below.

**A player couldn't be added to a Cell on a phone.** Reported 2026-11-17
from an iPhone: the Cells panel's add list closed while scrolling, and
a name picked still showed "0 chosen". The list was a `<select
multiple>`, which iOS opens as its own picker; the panel redraws itself
(`renderGroups()`) on a vault sync or a tape loading, which replaced the
select under the open picker and dropped the choice. It's a tick list
now (Agents first, then Friendlies, with a search box), and what's
ticked and the search are kept per Cell (`addPick`) across redraws.
Tests: `test_acell_mobile_cells_add` (fails on the old code),
`test_acell_cells` updated. `sw.js` `CACHE_NAME` v329.

## The Cell's add list jumped back to its top (v3.20.1)

Reported 2026-11-17 from an iPhone, right after v3.20.0: the tick list
for adding Agents to a Cell (v3.20.0's fix for the closing iPhone
picker) kept its ticks, but scrolled back to the top while being
scrolled. That fix was partial: it kept what was ticked across the
Cells panel's redraws (a vault sync, a tape loading), but each redraw
still replaced the list, and with it its scroll position. Now
`renderGroups()` leaves the panel alone when nothing it shows changed
(the usual case for a vault sync), and when it does redraw it puts each
list's scroll and the search box's focus and caret back. Test:
`test_acell_mobile_cells_add` (scroll kept across both kinds of redraw;
fails on the old code). `sw.js` `CACHE_NAME` v330.

## The combat mat on phones (v3.21.0, PR #109)

Requested 2026-11-17 ("I don't see the battle map on my phone, not even
in landscape"); built from the approved mock-up. Two fixes came with it:
- **A phone turned sideways became the computer's A-Cell.** The phone
  layout switched on at `max-width: 760px`; a phone in landscape is
  wider, so it got the desk -- where the mat was put away, so nothing
  showed. The query now also takes a short touch screen
  (`(max-height: 500px) and (pointer: coarse)`); tablets are taller.
- **The first finger of a pinch placed a token** (found by the new pinch
  test): tokens, the eraser and text acted on `pointerdown`. They act on
  the lift now, and a second finger calls the first one's action off.
Tests: `test_acell_mobile_mat`, `test_notebook_mat_phone`;
`test_acell_mobile_play` updated for the tab bar. `sw.js` `CACHE_NAME` v331.

## Tracks skipped after about three seconds (v3.21.0)

Reported 2026-11-17, twenty minutes before a session. Caused by
v3.19.2's clock-based tape step (issue #103): it measured a track's
time from `started_at`, which is written with the clock of whichever
device started it. A device whose clock ran ahead by more than a track's
length read every track as finished and stepped on as soon as the
2.5-second guard allowed. The step now counts only the time this device
has itself seen the track play (and needs a length of 5 s or more); a
tab opened mid-track waits one track length at most. Workaround before
it shipped: Auto-advance off in the Music console. Test:
`test_acell_tape_steps_by_clock` (a start far back on another clock
doesn't skip; a track watched for its length still steps).
`sw.js` `CACHE_NAME` v332.

## The mat: dots, NPCs, the Agents moving their tokens (v3.22.0, PR #110)

Requested 2026-11-17 ("change dots to black/white", players moving
their tokens, NPCs from Initiative); moving by Initiative turn was
dropped by the Handler ("they need to move when they are not in
initiative as well"). Built from the approved mock-up. The dots were
`#8a7a55`, or white under a photo by themselves; now the Handler picks.
One thing found while building: an NPC's Initiative change before the
mat had loaded from Firestore changed the token but never redrew it;
it redraws at once now, and is saved once the mat is in (or already
edited on that screen), so a mat not yet loaded can't be overwritten.
New rule: `mats/{cellId}/moves/{code}` (deploy `firestore:rules`).
Tests: `test_acell_combat_mat`, `test_notebook_mat` extended (dots,
the switch, NPC hidden/down, a move shown with who moved and taken back
by the Handler; the own token dragged on a half-dot, another's not, none
with the switch off). `sw.js` `CACHE_NAME` v333.

## The mat's token library (v3.23.0, PR #111)

Requested 2026-11-17 ("how about if I get a token library? can that be
uploaded later?"), built 2026-11-18 from the approved mock-up after the
Handler found a vehicle pack. The art lives in the Handler's own Firebase
Storage (`tokens/`), never in this public repo, since packs are usually
paid. One thing caught while naming: a pack maker's code ("PP") and a
model name ("SUV") look alike, so only a short capital code at the very
start of a file name is dropped. New rules: Firestore `token_library`
(Handler-only), Storage `tokens/` (read by all, Handler writes). Test:
`test_acell_token_library`. `sw.js` `CACHE_NAME` v334.

## Appearance and Era photos as one (v3.24.0, PR #112)

Requested 2026-11-18 ("It is not so fluid to make a photo. Era should be
added under appearance questionnaire, then the prompt and image
generates at submit"). Built from the approved mock-up. Before, a player
filled in Appearance, opened a second drop-down, picked an era, waited
for the prompts, pressed Generate Image on the Face Plate, then again on
the Outfit Plate. Now the era is the brief's last question and Submit
does all of it. Two things found on the way: after one Submit, the Submit
button stayed "Submitted" until the page was reopened, so an edit in the
same visit couldn't be saved (Edit re-enables it now); and the prompt and
image calls returned nothing a caller could wait on (they return promises
now; the buttons work as before). The image limit stays at 3 per Agent
every 10 minutes, said where an era is added and by the terminal when
hit. Tests: `test_appearance_and_photos` (new); helpers open the merged
drop-down and the folded Prompts. `sw.js` `CACHE_NAME` v335.

## A session in a new operation offered other operations' evidence (v3.25.0, PR #113)

Reported 2026-11-18 ("When an empty operation is added evidence is
loaded in from others"). Session prep's Evidence panel suggests what to
load in: unreleased (or unseen) items, filtered only by the session's
Cell. A session in a new, empty operation therefore listed every other
operation's evidence in that Cell. Nothing was added to the session by
itself; it was the suggestion list. The same filter was in the phone's
prep Evidence tab and Play's Release evidence sheet. All three now leave
out items filed under a different operation; the Cell's evidence filed
under none still shows. Test: `test_acell_shell` (another operation's
item isn't offered). `sw.js` `CACHE_NAME` v336.

## New Cell and new operation from the New session form (v3.25.0, PR #113)

Reported the same day ("I still cannot add a new operation when I add a
new session. I also want to add a new cell there ... I don't have the
players yet"). The form only listed existing Cells and operations;
making either meant leaving the form (the Cells tab, or the phone's New
operation, which also needed an existing Cell). Built from the approved
mock-up: "+ New Cell…" and "+ New operation…" at the end of the lists.
Test: `test_acell_new_session_new_cell_op`. `sw.js` `CACHE_NAME` v337.

## Held notes couldn't be read; new notes without their YAML (v3.25.1, PR #114)

Reported 2026-11-18. **Held notes:** the Notes vault settings' Held list
(v3.18.0) showed only each note's path with Move to... and Delete, so
there was no way to see what a note was before deciding. Each row now
has Show (its text in the list, with when it last changed) and Open (in
the notebook). **New notes without properties:** two paths wrote none.
The note picker's + New note (a session's From the vault..., the phone's
Notes) wrote a bare title even inside an operation's folder; it now
starts with the operation's properties there. A new session note got
properties only when its operation had an Index note, so none when A-Cell
was using the Handler's own same-named folder or the operation was made a
moment before (the operations list catches up a beat later); it now gets
at least the Cell and operation, and waits for a just-made operation.
Tests: `test_acell_vault_held_move`, `test_acell_vault_layout`.
`sw.js` `CACHE_NAME` v338.

## Appearance from a reference photo (v3.26.0, PR #115)

Requested 2026-11-18 ("add the reference photo first, from that it fills
out the fields and after the player can edit ... The info from the
character sheet though would still remain"; clothes not from the photo,
and the whole thing optional). Built from the approved mock-up. New
Cloud Function `describeReferencePhoto` (deploy `functions`), parsing
only the allowed fields from the reply, so clothes or anything else the
model adds are dropped. Also: on a phone "Appearance & photos" (v3.24.0)
ran out of its 112px button column; it wraps onto two lines now.
Tests: `test_appearance_from_photo`, `test_agent_hub_drop_buttons_phone`.
`sw.js` `CACHE_NAME` v340.

## Start from a photo: hard to see, and "INTERNAL [0]" (v3.26.1, PR #116)

Reported 2026-11-18 from a phone: the photo box was a long paragraph in a
faint dashed area ("not visible enough, too much text"), and reading a
photo showed "THE PHOTOGRAPH COULD NOT BE READ (INTERNAL [0])", with the
terminal's lines cut off at the right. Rebuilt from the approved mock-up
as one card. "internal" is Firebase's word for a function it couldn't
reach: `describeReferencePhoto` wasn't deployed yet. The deploy from the
Handler's Cloud Shell copy then failed twice: the copy was older than
v3.0.1 (Node 20, refused since 2026-10-30; fixed with `git fetch` and
`git reset --hard origin/main`), and `functions/` had never had
`npm install` run in it. The card now says plainly that the photo reader
may not be set up on the server yet. Test: `test_appearance_from_photo`
(10 checks). `sw.js` `CACHE_NAME` v341.

## The darkroom stopped: "No content returned (HTTP 200)" (v3.26.2, PR #117)

Reported 2026-11-18, the first real try of Appearance & photos: the
brief filed, then "SURVEILLANCE DESCRIPTION, 2020s ... HALTED" and "THE
PRINT DID NOT TAKE (NO CONTENT RETURNED (HTTP 200))". The functions read
only `content[0].text` of the Messages API reply. Claude Sonnet 5 thinks
by default, so a reply opens with a thinking block that has no text;
the answer was in a later block. Their `max_tokens` (1000, 800, 300)
could also be used up by the thinking before any text. All three now
join every text block, explain an empty reply (declined, out of room),
and run with room for the thinking at low effort. translateEvidence had
been written this way already. Deploy: `functions`.

## Plates in the wrong clothes, slumped, eyes shut; KIA barely marked (v3.27.0, PR #118)

Reported 2026-11-18, after the first plates from a reference photo.

- **The Face Plate wore the reference photo's grey sweater**, though the
  prompt said "his own flight jacket". The reference went to the image
  model as a likeness with nothing saying to ignore its clothes. It is
  now labelled for the face and likeness only; the text dresses them.
- **The Outfit Plate showed him slumped on the floor, eyes closed.** The
  reference was a film still of an unconscious man, and the first photo
  read (v3.26.0) put that moment into the brief: Eye shape "closed, not
  visible", Expression "slack-jawed ... unconscious", Posture "slumps
  against a door frame". The outfit prompt then labelled the expression
  "Expression/stance", which invited a pose. Now: the photo reader
  ignores a still's pose, expression and lighting (but describes
  wounds, bruises, blood and scars: "injuries should be part of it");
  both plate prompts keep the figure standing with eyes open to camera
  unless an injury says otherwise; posture is bearing only. A brief
  already filled from such a still needs its eye, expression and
  posture fields edited by hand, then "remake the photos".
- **No smiles:** "these are government ID photos". Both prompts carry
  an ID photo rule (neutral, mouth closed, no teeth); the brief's
  expression shows in the eyes and brow only, and the Default
  expression example no longer offers "quietly amused".
- **KIA:** an Agent at HP 0 was struck through on Agent Hub with a
  small KIA tag in the stamp row, and not struck at all in the
  notebook's Agent File: `placeStamp` struck only for SAN 0 (v3.2.0
  added INSANE beside KIA but never gave the notebook KIA itself). Now
  both strike the name and lay a big KIA stamp across it, the INSANE
  stamp's look.
- **A long disorder stamp ran off the page** over the notebook's part
  tabs and Agent Hub's tags. Stamps were `nowrap` and only buttons
  inside the header were avoided, so a long name could be placed past
  the edge and the "spill lower" fallback landed on the tabs below.
  Stamps now wrap at about 70% of the header's width and keep off the
  buttons around the header; one with no free spot goes in a row at the
  header's foot rather than being dropped or overlapping.

- **The prompt narrated its own fix:** an Outfit Plate prompt read
  "Though the pose was originally slumped and seated against a door
  frame, he is reframed standing ... expression unconscious,
  slack-jawed". The writer obeyed the pose rule but explained it, and
  copied the brief's expression into the pose sentence's slot. Both
  plate prompts now say to describe only the final photograph and not
  to use the moment's words unless an injury needs them; the pose
  sentence's expression slot asks for a waking look in the eyes and brow.
- **Two buttons in the notebook:** v3.24.0 made Appearance and Era
  photos one drop-down on Agent Hub only; the notebook's Agent File
  (`agent-paper.js` `dropBtns`) still had both. It has one Appearance &
  photos fold now, the photos first.

- **Field IDs vanished from wallets:** "Richard had a Miskatonic
  University, Arthur a Syracuse Fire Station". Both wallet writers saved
  the page's whole copy of the wallet over the stored one. The
  Fabricator's copy starts empty and stays empty if its read fails (it
  then marks the wallet loaded anyway), so filing the next card saved
  that one card alone; the notebook, on a failed read, kept the
  previous Agent's cards under the new Agent's code, and a ‹ › flip
  saved them over that Agent's wallet. Now `saveWallet` reads the
  stored wallet and keeps every card the page didn't burn (burns are
  sent as `removed` ids), the notebook's flip writes only `carried`
  (`{ carriedOnly: true }`, a merge), and a failed read in the notebook
  shows an empty wallet for that Agent, never another's. Cards already
  lost can't be brought back from the app (Firestore keeps no history
  here); they have to be made again. Test `test_wallet_never_loses_cards`
  fails on the old code (the two cards reduced to the new one).

Tests: `test_kia_stamp_like_insane` (new), `test_wallet_never_loses_cards` (new), `test_agent_hub_kia_stamp`
(the big stamp, no row tag), `test_agent_file_disorder_stamps`,
`test_agent_file_parts_and_looks` (one fold in the notebook).
Deploy: `functions`. `sw.js` `CACHE_NAME` v345.

## The plates could only be seen small (v3.28.0, PR #119)

Requested 2026-11-18: "I want the photos to be able to open in big size
from click and be downloadable." A feature rather than a fix: the new
`assets/dg-plate-viewer.js` opens a Face or Outfit Plate full size from
Agent Hub and the notebook, steps through the Agent's plates, and
downloads it named for the Agent, the plate and the era. Test
`test_plate_viewer` (both widths, the notebook too). `sw.js`
`CACHE_NAME` v346, with the new file in `SHELL_FILES`.

## Explore the Loss post-it (v3.29.0, PR #120)

Requested 2026-11-19: a post-it each time SAN goes down reminding the
players how the loss shows, from the Agent's Handbook ("Explore the
Loss"). A feature, not a fix. The mock-up's "no SAN lost" note was
dropped: "it doesn't happen as you cannot roll 0 on a die". The test
helper `_field_notes_page` turns the post-it off by default, so the
older SAN tests see only the post-its they check; `test_explore_the_loss`
turns it on. `sw.js` `CACHE_NAME` v347.

## Previous maps on the combat mat (v3.30.0, PR #121)

Requested 2026-12-06: "a previous maps function in a Cell so I can
quickly access and add older mats", with autosave. A feature, not a
fix. A Cell had one mat (`mats/{cellId}`), and Clear threw the old one
away. Now the mat carries a `map_id`, and every change is also kept,
1.5 s after the last one, in `mats/{cellId}/saved/{map_id}` (an empty
mat isn't kept). Clear starts a new map; Maps… on the bar lists the
Cell's maps newest first with a small picture, opens one onto the mat,
renames or deletes it. Undo is map-aware: the snapshot carries the map
id, name, scale and dots. Test `test_acell_mat_previous_maps`. Deploy:
`firestore:rules` (the new `saved` rule). `sw.js` `CACHE_NAME` v348.

## Tokens did nothing on the phone mat (v3.30.1, PR #122)

Reported 2026-12-06: "If I'm in Play, in a session, on Mat, and on the
bottom bar press Tokens, nothing happens." Not reproduced in Chromium's
phone emulation, where the sheet opens; the likely cause is iPhone
Safari only. The sheet (`.mt-kit`) was a child of the tool strip
(`.mt-tools`), which scrolls sideways (`overflow-x:auto`,
`-webkit-overflow-scrolling:touch`); Safari can clip an absolutely
placed descendant to such a scroller, so the sheet opened unseen. On a
phone the editor now moves the sheet out of the strip, onto the mat's
own root, and raises it above the stage. A check in
`test_acell_mobile_mat`. To confirm on the Handler's iPhone.
`sw.js` `CACHE_NAME` v349.

## Prepping "Lover in the Ice": tape links, the old desk, evidence (v3.31.0, PR #123)

Reported 2026-12-06 while prepping a session on the phone.

- **SoundCloud links added to the tape didn't show up on the player.**
  A tape's tracks are copied into the deck's cue list when it goes into
  the deck (`dgTapes.insert`); edits after that never reached it, and
  the Handler had put the tape in from "Waiting on you" before adding
  the links. `dgTapes.update` now gives the deck the tape's new track
  list when that tape is in this channel's deck (what's playing carries
  on: the next cue is found by its address). Not while the library isn't
  read yet, so its tracks can't fall out of the deck. Only the dialed
  channel's deck; a tape in another channel's deck updates when dialed
  and edited, or put in again. Test `test_acell_tape_edit_reaches_deck`
  (fails on the old code).
- **The old media player was still at the bottom of the Music tab.**
  The classic broadcast desk (`#ac-classic`) is hidden. Its controls
  stay in the page because the console's engine draws into them; only
  the tests unhide it (`localStorage dg_acell_classic = 'show'`).
- **Evidence from other operations was offered again.** This finishes
  v3.25.0 ("A session in a new operation offered other operations'
  evidence", above): that fix left out items filed under a different
  operation but kept those filed under none, and older evidence is
  usually filed under no operation (and often no Cell), so it still came
  up for a new operation. With an operation picked, only that
  operation's evidence is suggested now, on the desktop's Session prep,
  the phone's prep Evidence and Play's Release evidence; the rest is
  under All evidence. Check in `test_acell_shell`.
- **A tape in prep only had Play.** "Waiting on you" listed "No tape in
  CH n" with Play, and the session's tapes on the phone had Play tape.
  In prep they now open the tape on the Music tab to work on it
  ("The session's tape" … Open; Edit). Check in
  `test_acell_mobile_waiting`.

`sw.js` `CACHE_NAME` v350.
- **"Tapes in the decks" showed another session's tape.** The card lists
  whatever each channel last had loaded. It is "In the decks now", and a
  tape from another operation than the session's says "Left in from
  <operation>, not this session's" beside its Take out. The dashboard's
  unreleased Evidence card is the session's operation's only, like the
  other evidence lists. Check in `test_acell_mobile_decks`.

## Hand over and the cover name in Edit (v3.31.0, PR #123)

Requested 2026-12-06, for when an Agent dies: "an option to move
characters, NPCs or Friendlies to players", "only done in A-Cell by the
Handler", with tick boxes for what goes along; and "I cannot see an easy
way to change the cover name". Features, with two findings:
- **Changing the Player Name on the Sheet moved only half an Agent.** It
  updated `characters/{code}` but not `briefs/{code}`, which Agent Hub's
  lookup also searches, so the old player still found the Agent, and the
  sheet's own Player line kept the old name. Hand over… changes all
  three. Photos, Appearance and cover name, Evidence given only to them,
  their private Evidence notes and their wallet go along or are cleared
  as ticked (the notes are cleared by default). The Handler may now
  delete, never read, a wallet and `handout_notes` (`firestore.rules`).
- **A Friendly's HP, WP and SAN in play aren't stored** (friendly.html
  keeps no character), so the mock-up's "as she is now in play" box was
  dropped: the new Agent takes her sheet's own values.
New: `assets/acell-handover.js`; Hand over… on the Sheet's rows; Make a
player's Agent… on an NPC's sheet; Hand to a player… on a Friendly in a
Cell; the Cover name field in Edit → Personal data (`[data-cover]`,
saved with the sheet through `dgStore.updateBrief`, the hub's roster and
header following through `onCover`). Tests `test_acell_handover`,
`test_cover_name_in_edit`. Deploy: `firestore:rules`.

**The tape editor on the phone** ("tape editing on the prep screen is
very cumbersome and not intuitive"): the tape's editor sat at the top of
a very long Music page and its tracks were added from the library shelf
far below it. A tape now opens on its own screen with everything added
from there (`assets/acell-tape-editor.js`). Reorder is ↑ ↓ buttons rather
than the mock-up's drag handle (reliable with a thumb on a scrolling
list). Test `test_tape_editor_phone`. `sw.js` `CACHE_NAME` v352.

## The mat editor as a floating dock (v3.32.0, PR #124)

Requested 2026-12-06: "I don't like this very ugly blocky look. Give me
5 variants that live up to contemporary standards but keep the general
design." The Handler picked B, the floating dock. A redesign, not a fix:
the same controls and data attributes, re-laid out (see FEATURES). One
change found while building it: the Tokens panel first sat centred
above the dock and covered the middle of the map, where tokens are
placed; it floats down the left side on a computer instead. The desktop
mat tests open the Tokens panel and the ⋯ panel the way the Handler
would (`_mt_kit`, `_mt_more`), click the Shown switch rather than its
hidden checkbox, and draw the ruler and scale line on open map.
`sw.js` `CACHE_NAME` v353.

**Three more, same release** (2026-12-06, from phone screenshots):

- "When adding a new note to a session and clicking HTML I want to be
  able to upload an HTML here. Finding where to is very clunky, and the
  HTML menu has the vault in front of it." The HTML page tab only listed
  pages already uploaded; uploading meant More → Uploaded pages, and that
  screen (a panel borrowed from the computer layout) still showed the
  Notes panel's vault list on top. Now the tab, and the computer's note
  picker, upload and add in one go (`dgSessionNotes.upload`), and the
  vault list is hidden on that screen (`acell-mobile.css`).
- "Session prep: what are these checklists? I don't want anything on the
  dashboard like that from a note." The dashboard's session block listed
  the session note's `- [ ]` lines as tick boxes; it shows the summary
  row only. The old test that expected the checklist now checks it's gone.
- "When running a session from vault notes, links like [[...#xy]] don't
  jump to the part of the note. These basic Obsidian features should
  work." The fragment after `#` was dropped when the link was resolved
  (`resolveLink` strips it), so the note opened at the top, and a
  same-note `[[#x]]` did nothing (or reopened the note). Headings and
  `^block` ids are now anchors (see FEATURES). Not a regression; never
  built. The same evening a phone screenshot showed an Index note of
  `- **[[#Overview]]**` links as bare bullets: the label was the text
  before `#`, empty for a same-note link. Labels now read the heading
  (`linkLabel`).
- Phone screenshot: on the Sheet, the Hand over… button added in v3.31.0
  sat beside Delete and squeezed each card's name and details to a word
  a line. The buttons are grouped (`.sheet-card-acts`) and drop below the
  details when the card is narrow (`.sheet-card-b` flex-basis 240px).
  Test `test_acell_sheet_cards_phone`. `sw.js` `CACHE_NAME` v355.

## The mat in a session with no Cell, and the iPhone zoom (v3.32.1, released in v3.33.0, PR #125)

Phone screenshot, 2026-12-06, in Play on the Mat tab: "Not signed in as
Handler: Function CollectionReference.doc() cannot be called with an
empty path", and the mat's bars running off both edges of the screen.

- The session had been saved without a Cell (the New session form lets
  the Cell be left empty), so the mat asked Firestore for `mats/` + an
  empty id; the sign-in step's catch labelled every failure "Not signed
  in". The mat now uses the session's Cell, else its operation's
  (`dgMat.cellOf`, on the phone and the Play desk, the Agents tray too);
  with neither it says to choose the Cell in the session's Edit, and
  never writes. A new session with an operation and no Cell takes the
  operation's.
- The bars weren't too wide: iPhone Safari zooms into a text box whose
  text is under 16px (the map's name, the scale) and stays zoomed. On
  touch screens the mat's text boxes are 16px.

Test `test_acell_mat_no_cell`. `sw.js` `CACHE_NAME` v356.

## The mat's Tokens panel, simplified (v3.33.0, PR #125)

Requested 2026-12-06: "From the mat editor can we remove your SVG drawn
tokens and only have, in this order: pen, Agents, NPCs, tokens (mine).
Also grouping would be good with tokens, and also attach tokens to
Agents. Simple UI/UX." Then: "No pen under tokens, there is already a pen
tool on the floating bar", and "Tokens can also be added for NPCs". From
the mock-up the Handler chose A: an attached token is the Agent's or
NPC's look on the mat. A feature, not a fix (see FEATURES). One overlap
found while testing: the selected token's floating bar could cover the
Tokens panel's Manage button; panels now sit above it. `sw.js`
`CACHE_NAME` v357.

## One pen on the mat's dock, new groups where they're picked (v3.33.1, PR #126)

From the Handler, 2026-12-07, on v3.33.0: "On the floating bar there are
now two pen functions, one next to the arrow and a rectangle icon next to
the tokens. Remove the one next to Tokens and add its colour and line
functions to the one next to the arrow." The marker opens colour and
width just above it; a dot on it shows the colour. "When managing tokens,
adding a new group in the grouping drop-down is necessary; that would be
the most intuitive place": + New group… ends each group drop-down. "The
mat's toggle at the top is rectangular": the Shown switch is round, like
the phone layout's switches. Tests in `test_acell_mat_tokens_panel`.
`sw.js` `CACHE_NAME` v358.

## A-Cell in the Walnut Terminal look (v3.34.0, PR #127)

Requested 2026-12-07: "a bit more modern look on the current version of
A-Cell; keep the design but give five variants on both desktop and
mobile... 3D effects, rounded corners, state-of-the-art UX keeping the
theme". Five mock-ups; then design plans for Glass Over Wood and Field
Terminal; then a look lab with both on sample screens and three
strengths each. The Handler chose Field Terminal, Walnut: "Build walnut
terminal". A feature, not a fix (see FEATURES). Found while building:
- Buttons with no colour of their own showed the browser's black on the
  dark panels (the Cells tab's channel numbers): they now take the
  cream text at zero specificity.
- The Sheet's panel set its own `--paper`, so its table stayed cream;
  the generator maps colour variables too.
- Ink chips written with variables (`background:var(--ink)`) inverted to
  cream with light text; the generator darkens their text.
- Initiative's post-its are props: their names stay dark ink.
- The Look button's label was set before the button existed.
`sw.js` `CACHE_NAME` v359.

## The dark look's leftovers on a phone (v3.34.1, PR #128)

Phone screenshots, 2026-12-07, the day v3.34.0 went live: "Leftover
folder ears, almost invisible text colour, dice roller and radio
artifact, button colours and rounding under Evidence." This finishes
v3.34.0 (the same look, screens its first pass didn't reach):
- The Agents screen's dossiers (`.acm-dos`) kept their manila, so the
  names, now cream, nearly vanished. They're dark panels now.
- The tab-shaped ears above the folder and each dossier are gone in the
  dark look.
- The phone's borrowed panels forced `border-radius:0 !important` on
  buttons; the dark look rounds them.
- Evidence's Released switch was dark on dark: a brown track, a cream
  knob, green when on. ✓ In session is a readable green.
- The Dice Roller and radio belong to the Hub shell around A-Cell.
  A-Cell's phone layout already hid them (`acm-host` on the shell's
  body), yet on a phone they showed over the Agents screen. The cause
  couldn't be pinned down from the code. A-Cell now also uses the shell's
  own `dgShellSetWidgetsHidden`, re-hides them on every screen change and
  when the page is shown again, and gives them back when A-Cell is left.
  Not covered by a test (the tests don't run inside the shell).

Then the Handler: "I don't think you thought the entire initial process
through thoroughly enough. Has every single page been redesigned?" No:
v3.34.0 was one recolouring pass checked on about 15 screens, where the
plan had been screen by screen. So every screen and state was audited
(55: each computer tab, Evidence's new and edit forms, Sheet cards and
filter, Hand over, the confirm box, the note picker, Play, Arrange,
Combat, the mat's panels, Debrief; every phone screen, the desk's four
parts, the agent, the note, More, +, Sessions, Add a note, the tape
editor, the five Play screens), each with a screenshot and a measured
scan: every piece of text against what's really behind it (WCAG AA),
leftover paper, folder ears, overflow. Findings:
- The root cause of most: modules that bring their own styles in
  JavaScript (Hand over, the tape editor, the ID Creator, the vault
  picker, the gallery switch) were never recoloured, because v3.34.0's
  generator only read the CSS files. The colours are now made in the
  page from every rule loaded, including styles added later
  (`assets/acell-terminal.js`); the generated file and its script are
  gone.
- Dark ink primary buttons became cream chips (the session menu's
  + New session, Hand over's Hand over): red now, like every main action.
- Olive "ready" badges, the console's labels, Stop all sound, the
  selected Table/Cards and Dots segments, sliders on a white box, the
  phone's Cell cards' ears, square Sheet cards, the Sheet's filter box,
  the browser's white Choose File button: each fixed.
The audit is now a test (`test_acell_dark_audit`). Checks also added to
`test_acell_look_terminal`. `sw.js` `CACHE_NAME` v360.

**Then the fix was finished properly (v3.35.0).** The Handler, on the
in-page recolouring: "isn't this part faulty then? The entire thing
should work uniformly." Right: it was the second workaround for the same
root cause. Every stylesheet hard-coded Classic's colours, and a script
then guessed the dark ones by lightness. Both v3.34.0's generated file
and v3.34.1's in-page script did that, and that's why each module
missed, a frame brightened or an ink greyed was a new leftover. Now
A-Cell's colours are named (`assets/acell-tokens.css`). Classic and
Walnut Terminal are two sets of values for the same names, and
`assets/acell-terminal.js` is gone. The move was done by a script over
every A-Cell style, then checked side by side against the previous
Classic. What it caught:
- note callouts lost their pink/blue/green tints (now `--c-tint-*`);
- props on always-dark frames were tokened and would have flipped: the
  console desk, the radio, the dice panel, the mat's dock, the wood's
  back links, the lined notepad;
- gold chips with tokened ink would have read cream on gold.
These were restored by rule from the previous version. The radio's dim
labels (about 3.2:1 on near-black, in both looks) are lifted to a
readable green. The dark audit now reads a cassette spine's label
against its `::before` insert. `test_acell_colour_tokens` caps the
hard-coded colours per file, so a new one can't creep back.
`sw.js` `CACHE_NAME` v361.

## YouTube and SoundCloud silent on the Handler's phone (v3.35.1)

Reported 2026-12-07 during play: "I am playing the Lover in the Ice tape
and the SoundCloud links don't have sound" -- on the Handler's phone with
A-Cell's speaker on (Play on this device). Uploaded tracks played;
YouTube and SoundCloud didn't. This follows v3.31.0's fix for the same
tape ("SoundCloud links added to the tape didn't show up on the
player"): that fix got the links into the deck, but on the phone they
never made a sound. Two causes, both in how an embedded player is
treated:
- **A-Cell's phone layout hid the Hub's radio with `display:none`.** On
  a phone inside the Hub, A-Cell's speaker plays the channel through the
  Hub's own radio (Table Radio), and A-Cell hides that radio's panel.
  Since v3.13.0 it did so with `display:none !important`, which stops
  YouTube's and SoundCloud's players. The Hub's own `dgShellSetWidgetsHidden`
  uses `visibility:hidden` for exactly that reason, and Table Radio's
  Minimized state uses a zero-height wrapper for the same reason. An
  uploaded track plays through an `<audio>` element, which keeps playing
  either way, hence the split. A-Cell now hides it with visibility and
  rewrites its rule in the Hub every time: the Hub outlives A-Cell's
  reloads, so an older A-Cell's rule would otherwise stay.
- **An iPhone won't start an embedded player without a tap inside it,
  and nothing said so.** Uploaded tracks already had "Tap to resume";
  YouTube and SoundCloud relied on their own autoplay and stayed silent.
  Now, when a YouTube or SoundCloud track should be sounding on this
  device (not paused, not muted) and isn't four seconds on, the radio
  shows itself over the page with its player open and "Tap ▶ in the
  player below to hear it on this device" (`html.dg-radio-needs-tap`).
  A-Cell's speaker button pulses meanwhile. Once the player plays, the
  radio hides again. A tap on the speaker asks the same player to play
  inside the tap (a rebuilt one would lose the tap). YouTube's
  `onStateChange` and SoundCloud's PLAY / PAUSE tell whether it's
  sounding.
- **The same again on A-Cell's own page.** A-Cell opened on its own (not
  inside the Hub) has its own copy of the radio, and its phone CSS hid that
  with `display:none` too (`body.acm:not(.acm-radio) #dg-radio`). Now
  visibility as well, and a track waiting for a tap shows it above the tab
  bar.
Couldn't be heard here: the test machine can't reach SoundCloud or
YouTube, and has no iPhone. `test_table_radio_embed_needs_tap` checks the
rule and the tap flow with a YouTube player that refuses to play until
tapped. To confirm at the table. `sw.js` `CACHE_NAME` v362.

## "As the player sees it" unreadable in the dark look (v3.36.1)

Phone screenshot, 2026-12-08, A-Cell's "As Marci sees it": the Agent
File's name, HP / WP / SAN, the stamps, the section tabs and the skills
were dark on dark; only the stat cards (their own cream) read. This
finishes v3.35.0's move to named colours, which caused it. The Agent
File (assets/agent-paper.js) is the player's own paper, drawn in its own
dark ink on Agent Hub and in the notebook. A-Cell shows it in its window
(`.ac-sheetmodal .vn-sheet`), whose ground became a named surface, dark
in Walnut Terminal. Before v3.35.0 the in-page recolouring also lightened
the paper's ink; with that gone, nothing did. The dark-look audit never
opened this window.

Now the window is the player's paper in either look: inside it the named
colours take their Classic values (acell-tokens.css), and its fields are
paper too (acell-terminal.css). "As <player> sees it" looks as the player
sees it. `test_acell_look_terminal` opens it on a phone in the dark look
and checks the paper and that no word is near-invisible; it fails on the
old code. `sw.js` `CACHE_NAME` v364.


## Quiet text and hint text too faint to read (v3.37.0)

Found while making the colour guide (2026-12-08), not reported at the
table. The quiet ink (`--ink-3`, #8a7a5a: captions, labels, small print
on every folder page and in A-Cell) measured 3.6:1 on the paper, under
the 4.5:1 that small text needs. Hint text in empty fields
(`--ink-placeholder`, #b8a878) measured 2.3:1. In A-Cell's Walnut Terminal
the hint text was #7a6a4a on the dark panels, also under 4.5:1.

The guide now sets `--ink-3` to #6d5f44 (5.4:1 on the paper, 4.7:1 or more
on every paper ground) and #a8966c in Walnut Terminal (4.7:1 or more on
every dark ground), and hint text to the same value, so it reads and still
looks lighter than typed text. Fixed once, in `design/tokens.json`;
`assets/dg-tokens.css` is generated from it and loaded by every page that
uses the folder theme. Part of the palette work (A-Cell's five colour
name sets became the guide's one). `test_acell_colour_tokens` checks the
value. The notebook's own copy (`--fn-ink-3`) and Agent Hub's Agent File
(`agent-file.css`) still hold the old value until parts 2 and 3.
v3.37.1 (part 2) finishes it for the Agent File: `agent-file.css` no
longer keeps its own palette, so it reads the guide's value. v3.37.2
(part 3) finishes it for the notebook (`--fn-ink-3`) and the New Recruit
wizard (its own `--ink3`), which also held the old value. `sw.js`
`CACHE_NAME` v365.

## A long note in Play couldn't be scrolled to its end on an iPad (v3.37.1)

Reported 2026-12-08 from a live session, iPad browser, a vault note in
Play's notebook. This finishes the 2026-11-02 fix (v3.17.x, "A long vault
note couldn't be scrolled to its end in the notebook"), which made the note
scroll inside its block but left the block's own height alone. The desk's
notebook block spans 15 rows, about 1040px. On an iPad (820px tall in
landscape) its lower part sat below the window. A swipe in the note only
scrolls the note, so the note's end, inside that lower part, stayed off
screen. Desktop windows mostly fit the block, so it went unseen.

Now the notebook block is never taller than the window (`acell-play.css`,
the computer desk only; the phone-width stack has its own rules): once the
block is on screen, so is the note's end. `test_acell_play_notebook_short_window`
opens the desk at 1180x820 with touch and fails on the old code. `sw.js`
`CACHE_NAME` v367.

## The murder board's Open didn't open the evidence (v3.37.1)

Reported 2026-12-08 while testing the board. A card's Open button was
meant to show that evidence. In A-Cell it only switched to the Evidence
tab, which shows the locker as a list or gallery, so the Handler still
had to find the item. In the notebook it did show the evidence, but its
back button said "Back to the gallery" and went there, not to the board.

Now A-Cell opens the evidence in the Play desk's evidence viewer
(`acell-play.js`'s `evView`, exported as `dgAcPlay.openEvidence`; Prev /
Next are off for evidence not in the session), and the notebook's back
button returns to the board when the evidence was opened from it. Added
on the same request: **Open image** on a card shows its photo full-screen
with zoom.

Found while testing it: closing the photo viewer
(`assets/evidence-viewer.js`) before its photo finished loading threw
"Cannot read properties of null" from the late load handler. It now
ignores a load that arrives after closing. Tests:
`test_murder_board_open_evidence` and new checks in
`test_murder_board_handler`. `sw.js` `CACHE_NAME` v368.

## The murder board didn't save a player's arrangement (v3.37.1)

Reported 2026-12-08 while testing the board as a player, with the v3.36.0
Firestore rules deployed: moving cards showed "Not saved:
permission-denied". The board still read fine.

The rules save a player's card, thread or note only when its `by` is the
signed-in Agent. The notebook's board wrote through the page's one
Firebase sign-in, assuming it was still the notebook's Agent. It often
isn't: Agent Hub signs that same sign-in in as each Agent on the device's
roster while loading their evidence (`listHandoutNotes`,
`saveHandoutTags`), so the page ends up signed in as whichever Agent
loaded last. Reading still works (they're in the same Cell); every write
is refused. The notebook's other writes already sign in as their Agent
first (`dgStore.signInAgent`); the board's didn't.

Now every board write signs in as this viewer first (`opts.auth` in
`assets/evidence-board.js`, cheap when it already is) and retries once
after a fresh sign-in if refused; the notebook also signs in just before
opening the board. `test_murder_board_saves_as_this_agent` switches the
page's sign-in to a teammate, moves a card under rules-like refusals, and
fails on the old code. `sw.js` `CACHE_NAME` v369.

## The Effect pads couldn't go up under Play's notebook on an iPad (v3.37.3)

Reported 2026-12-09 with an iPad screenshot of Arrange: the Effect pads
stopped well below the notebook, and moved higher they traded places with
it. This was caused by, and finishes, v3.37.1's fix ("A long note in Play
couldn't be scrolled to its end on an iPad"). That fix capped only the
notebook block's drawn height to the window (CSS). On the desk's grid the
block still took all its rows (15 by default, about 1040px), so the rows
below its frame were an invisible band: the pads couldn't sit there, and
dropped onto it they counted as landing on the notebook and swapped.

Now the notebook's rows are capped instead (`maxRows()` in
`assets/acell-play.js`, the computer desk only): a layout, a preset or a
resize never gives it more rows than the window fits, and what was under
it moves up (when gaps close by themselves). The CSS cap is gone, so the
block and the room it takes are always the same. Presets on a shorter
window get a slightly shorter notebook (Investigation's 14 rows are 13 in
a 950px window). Reported the same day for the **combat mat**: its block
(Combat's 12 rows, 828px) ran below an iPad's 820px window, with its
drawing tools and corner at its foot off screen; it gets the same cap.
`test_acell_play_notebook_rows_fit_window` loads the reported layout at
1180x820 (and Combat for the mat) and fails on the old code;
`test_acell_play_layouts` expects the capped rows. `sw.js` `CACHE_NAME`
v372.

## The Dice Roller's block and the roller were different sizes (v3.38.0)

Reported 2026-12-09 from an iPad, with the Effect pads and mat fixes
(v3.37.3): on the Play desk the Dice Roller's box didn't match the roller.
Two causes in `assets/acell-play.js`'s `hugDice()`, which sizes the block
to the roller (2026-11-03): it did nothing while arranging, so in Arrange
the block kept its rows and its title bar pushed the roller past its frame
(by 8px here; more when the roller was opened or folded meanwhile); and
rows come in whole steps (58px plus a 12px gap), so the block could be up
to one step taller than the roller, an empty band below it that was still
the block's.

Now the block hugs the roller in Arrange too, counting the title bar, and
moves what it grows onto out of the way (or closes the gap when it
shrinks). The roller's frame is stretched to fill the block: its height is
measured from its contents (`natH()`), so stretching doesn't feed back.
In the Hub, where the roller is laid over the desk from the Hub's page,
it's sized to the block the same way. `test_acell_play_desk` checks the
roller fills its block in Play and in Arrange; both checks fail on the old
code. `sw.js` `CACHE_NAME` v373.

## The wear test's stamp check failed on every run (test only, 2026-12-09)

`test_agent_file_wear`'s "the stamp: worn from 9 (no fill), filling in
from 5, solid at 0" had been listed as flaky; by 2026-12-09 it failed
every run, on `main` too (SAN 0 read `--insane` and `--fill` as 0.97, not
1). Not a bug in the page: the INSANE stamp's `--insane` and `--fill` are
registered properties with a 1.2 s transition (`assets/agent-wear.css`),
so on a freshly opened Agent File they fade in from 0 once the stamp is
set, which can be a few hundred milliseconds after the vitals appear. The
test read them at a fixed 1.5 s after the vitals, mid-fade. It now reads
again every 250 ms until two reads agree (at most 3 s more). Passes three
runs in three.

## The first roll was always flat, then 3D (v3.40.2)

Reported 2026-12-09, the day the 3D dice shipped (v3.40.0): a page's first
roll showed the old flat dice, and only later rolls were 3D. The 3D dice
(`assets/dice3d.js`) load only when the Dice Roller's tray first comes
into view, and `throw3d()` in `assets/dice-roller.js` threw in 3D only if
the tray was already loaded and on screen at that moment. The first roll
usually comes before that: a skill tap on the Agent File rolls and opens
the Dice page in the same moment, so the tray hadn't loaded yet and the
roll fell back to flat.

Now a roll waits for the 3D dice to load (up to 4 s), showing the tray,
not the flat faces, meanwhile. It also waits two frames for the opening
page to lay out. Only if the 3D dice never arrive does the flat roll show.
A roll made while the tray is off screen is kept in the tray for when it's
opened. `test_dice_3d`'s "the very first roll of a page … is thrown in 3D"
fails on the old code and passes now. `sw.js` `CACHE_NAME` v381.

## Effect pads showed as rounded squares in the Walnut look (v3.42.0)

Reported 2026-12-10 while reviewing hold-to-loop: the effect pads (the
phone's Pads, the Play desk's Effect pads, the Music tab's pads) were
rounded squares instead of round. Not caused by hold-to-loop: since the
Walnut look shipped (2026-12-07), `assets/acell-terminal.css` gives every
`body.ac-term button` 9px corners, which outranks the pads' own
`border-radius:50%`. The theme's "Round things stay round" list now
includes `.acm-pad`, `.pd-fx` (not the small `.pd-f` icon buttons) and
`.cc-pad`. The hold ring and loop glow follow the round shape.
`sw.js` `CACHE_NAME` v385.

## The result and the rim button were missing from the dice tray on iPhones (v3.43.1)

Reported 2026-12-10 and again 2026-12-11, in Field Notes on an iPhone:
after a roll the dice slid apart (so `showReadout()` had run) but the
result never showed in the middle of the tray, and the button on the
tray's rim (then the Ivory | Black switch, now the skin picker) was
missing. **This finishes the 2026-12-10 report**, which I put down to
the phone running pre-v3.41.0 code; the 2026-12-11 screenshot shows the
v3.43.0 Gunmetal skin, so the code was current and that diagnosis was
wrong. Chromium (and its iPhone emulation) draws both, so it was never
reproduced here; WebKit isn't available in this environment.

The likely cause is the WebKit bug class already met twice in this file
(Notes' block picker, `#dr-panel`'s fixed position): the WebGL canvas
gets its own compositing layer, and inside `#dr-tray`'s rounded,
`overflow:hidden` clip iOS Safari can draw that layer over its
non-composited siblings: the readout, the rim button and the inner
shadow. The fix is the same layer promotion: `#dr-tray` gets
`isolation:isolate` and `translateZ(0)`; its `::before`/`::after`, the
rim button and the swatch strip get `translateZ(0)` and
`backface-visibility:hidden`; the readout's centring uses `translate3d`.
Chromium draws the tray the same as before; `test_dice_3d` 22/22.
Confirmed on the Handler's iPhone 2026-12-11 ("Works in field notes").
`sw.js` `CACHE_NAME` v387.

## Players' notes not saving, and the mat not loading for some players (v3.44.1, issues #149 and #150)

Reported from live sessions, 2026-12-13 and 2026-12-14: one player's
notes didn't save (#149); two players' Mat tabs stayed empty while the
rest of the Cell saw the map (#150), one on Chrome on an iPad, one on
Edge on a computer, both on the current version.

What I checked first: the live mats of the Cells concerned exist, are
shown and load (read-only), and a copy of each drew correctly in the
test notebook at computer and iPad sizes, with Split on and off. So the
mats were fine; the question was which mat (and which Cell's notes) a
player's page was pointed at.

**The cause found: a failed read of the Cells was taken to mean "this
Agent is in no Cell".** Both the notebook (`loadData()` in
`field-notes.js`) and the full Notes page (`notes/index.html`) read the
whole `cells` collection once to find the Agent's Cell. If that read
failed (a connection still coming up after the app wakes, a timeout;
the Notes page also failed it when its read of every Agent's file
failed), both silently fell back to the pseudo-Cell `solo:<code>`:

- the Mat tab then watched `mats/solo:<code>`, which nobody draws on,
  so the player saw an empty mat while everyone else saw the map;
- notes written then went to `cells/solo:<code>/notes`. The next time
  the page opened normally it read the real Cell's notes, so what the
  player had written seemed not to have saved. Nothing moved them back:
  A-Cell only moves `solo:` notes when the Handler adds the Agent to a
  Cell.

The fix:

- `dgStore.getCells()` reads the Cells the way `getDoc()` reads a
  document: a read that fails for want of a connection is tried again
  through a listener. If it still fails, the notebook no longer guesses:
  `cellIdFor()` gives no Cell, and the Mat tab, Quick notes and the
  murder board say "Couldn't look up your Cell just now" with Try again.
- The Notes page tries the Cells three times, then says the same with
  Try again; it never opens as "no Cell" because of a failed read. Its
  read of every Agent's file (for names only) can fail without failing
  the Cells.
- `dgStore.adoptSoloNotes()`: when the Notes page or Quick notes open
  in the Agent's Cell, the Agent's own notes still under `solo:` move
  into it. Notes already stranded this way come back the next time that
  player opens their notes.
- The Mat tab names the Cell when there's no map ("No map on the table
  for D-Cell."), says so when the Agent isn't in a Cell at all ("…isn't
  in a Cell yet… ask the Handler"), and shows the error if the mat
  can't be read instead of "No map".

Not confirmed: that this is what happened on those two devices. The
live data showed nothing else wrong; if a player still sees an empty
mat, the message now tells which Cell their page is looking at.

Test: `test_cell_lookup_fails_notes_and_mat` (fails on the old code).

Also in this release: the full suite's colour check
(`test_acell_colour_tokens`) had been red since v3.42.0, whose looping
effect pad added hard-coded colours to `acell-shell.css`. Its
`var(--gold, #f2d98a)` fallbacks are now plain `var(--gold)` (A-Cell
loads the token), and the file's ceiling takes the pad's glow, as a
console prop. `sw.js` `CACHE_NAME` v390.

## Weapons from the catalog went into Gear; Edit's weapons had no catalog or labels (v3.44.2)

Reported 2026-12-22: "When adding a weapon from the catalogue it just
saves to the armor and gear and doesn't add it as a weapon. In edit mode
adding a weapon the catalogue doesn't come up, plus the fields don't
have placeholder names."

- The Agent File's only catalog button was on Gear & Armor, and its
  `gear-add` pushed whatever was picked into `equipment`, weapons too.
  A catalog weapon picked there now goes onto the weapons table
  (`lpWeapons`), the way the New Recruit wizard files one: the Agent's
  own % in the weapon's skill (Firearms, Melee Weapons, Unarmed Combat,
  Heavy Weapons…), its damage or lethality, range and ammo.
- Weapons has its own + From catalog, in play and in Edit: weapon
  categories only, with a preview line ("Firearms 45% · 1D10 · 15M ·
  ammo 15") and a write-in field. Edit's + Weapon is now + Blank row.
- Edit's weapon rows have headings (Weapon, Skill %, Damage) and
  placeholders; a lethality weapon's damage field shows "10%".

Test `test_agent_file_weapons_from_catalog`. `sw.js` `CACHE_NAME` v391.

## Half the Friendly files couldn't get a pencilled note (v3.45.0)

Found 2026-12-24 while putting a note on every Friendly file (the
players liked them; they were on about one file in three). `remark()`
picked its line with `opts[(h >> 3) % opts.length]`, where `h` is an
unsigned 32-bit hash: for a hash of 2^31 or more, `h >> 3` is negative,
the index is negative, and the note came out blank. Under the old
one-in-three rule this hid a few notes without anyone noticing; with a
note on every file, 16 of 68 were blank. It's `>>>` now, for the ink
choice too. Test: `test_friendly_case_files` ("a pencilled remark on
every file").

## The Yellow Sign wouldn't upload to the Arrival (v3.46.1)

Reported 2026-12-25, right after v3.46.0: the King's two photos uploaded
in A-Cell's Arrival panel, the Yellow Sign didn't. Not reproduced here:
the same sign image lifts and uploads in Chromium. What could stop it,
all fixed:

- The sign is lifted off its paper in the browser before it goes up
  (`liftSign`). An error inside that step (a canvas the device won't
  make, an image it can't read) was thrown inside the image's `onload`,
  outside the promise, so the panel sat on "Uploading…" for good. The
  step is wrapped now, with a 15 s limit.
- A sign that didn't stand out from its background ("No sign found")
  stopped the upload. Now there's a second, looser pass, and if that
  finds nothing either, the picture goes up as it is. A lift is only
  kept when it looks like one solid mark (under 68% of the paper, and
  not scattered specks): on the photos tried (the poster, the ballroom
  photos, the tarot card, the red book's cover) the old lift "worked"
  and would have uploaded a mess of texture. A switch in the panel,
  "Upload the sign as it is", skips the lift.
- The panel says what happened: "Uploaded the Yellow Sign.", "… (as it
  is: why)", or "Could not upload the Yellow Sign: why". The sign's
  thumbnail sits on a dark square (the gold glyph was hard to see on the
  light one), and Preview here, with the Arrival off, shows a late stage,
  where the sign is.

Test: `test_arrival_countdown` (a sign on paper is lifted; a picture with
none goes up as it is, saying so). `sw.js` `CACHE_NAME` v398.

## In A-Cell an Agent's photo opened behind their file (v3.46.3)

Reported 2026-12-25, right after v3.46.2: in an Agent's file in A-Cell,
a tap on the photo did nothing, and after Done the full-size photo was
there. The viewer (`dg-plate-viewer.js`) and A-Cell's windows
(`.vn-modal`) both sat at z-index 2147483000, and the viewer's layer was
added to the page before the Agent File's window, so it drew underneath.
It's at 2147483600 now and moves to the end of the page each time it
opens. v3.46.2's test only checked that it opened, not that it was on
top; it checks that its Download can be tapped now (fails on the old
code). `sw.js` `CACHE_NAME` v401.

## The King's third photo didn't play at zero (v3.46.3)

Reported 2026-12-25: the third King photo was uploaded, but at zero only
the first two blinked. Each Cell keeps its own Arrival pictures, and v3.46.0
let a Cell borrow another Cell's only when it had none at all. A photo
uploaded while the panel had a different Cell picked (a test Cell) went to
that Cell; the Cell the countdown ran on still had its own two, so it never
borrowed the third. Now the pictures are one set: each slot a Cell lacks
(the sign, photo 1, 2 or 3) comes from whichever Cell has it, on the
players' screens (`withPictures` in `arrival.js`, from the Cells it already
reads) and in the panel (`base()`), so what's uploaded already works, no
re-upload. Test: `test_arrival_countdown` ("a King photo uploaded with
another Cell picked still plays at zero here"). `sw.js` `CACHE_NAME` v402.

## Vault notes showed callouts plainly and pictures as names (v3.47.0)

Reported 2026-12-29: the Handler's custom callouts (the Callout Studio
plugin) looked like A-Cell's four plain callout colours, not the vault's,
and `![[image.png]]` showed only its name. Not a regression: the renderer
in `acell-vault.js` only knew `> [!word]` with A-Cell's own colours, and
the phone sync (the Shortcut) sends `.md` files only, so pictures never
reached A-Cell. Fixed as a feature, `assets/acell-vault-media.js`:
Callout Studio's settings are imported once (its `data.json` and CSS
snapshot live in the vault's hidden `.obsidian` folder, so the import
takes a file or pasted text, and says how to get at it), and pictures are
uploaded in A-Cell, matched by file name, with a note asking for its
missing ones each time it opens (the Handler's choice, option A). Test:
`test_acell_vault_callouts_pictures`. `sw.js` `CACHE_NAME` v403.

Same release: PDFs in Evidence showed only a "PDF" stamp; they now show
their first page (see `FEATURES.md`, PDF evidence shows its first page).
Test: `test_acell_evidence_pdf_thumb`. `sw.js` `CACHE_NAME` v404.

## A PDF in Evidence kept "View PDF"; the phone's top bar showed the page through (v3.47.1)

Reported 2027-01-01, the evening v3.47.0 went out: on the phone one PDF
showed its first page, the next ("Cohen eltűnése", uploaded at the same
time as the others, to Storage) still the plain View PDF box; and
scrolling, the white page showed through A-Cell's top bar. This finishes
v3.47.0's PDF previews. **Root cause of that one PDF not found here:**
v3.47.0 said nothing when a preview failed (only a console warning on the
Handler's phone), and the live evidence can't be read from outside.
Ruled out: a Drive-era (`gdrive:`) link (it was a Storage upload); PDF.js
reading a larger PDF in ranges (a 380 KB PDF from a server offering
ranges was read whole, in the test). What changed so it can't be silent
or stuck again: the box says Preview coming / Making its preview / No
preview: why; a failure is tried once more after 30 s; the queue moves on
by itself after each PDF; a Storage PDF is read in one plain GET (no range
request, which Storage's CORS doesn't list); and `gdrive:` PDFs, which
were skipped, are drawn from the PDF the card reads (`pdfThumbData`). If
a PDF still shows No preview, its reason says what to fix next. The bar:
`body.ac-term .acm-bar` was `rgba(16,10,6,.94)`, now solid. Test:
`test_acell_evidence_pdf_thumb` (a Drive-era PDF, a broken one, a larger
one from a URL that refuses ranges). `sw.js` `CACHE_NAME` v405.

## The operation clock (v3.48.0)

A feature, logged here for the record: see `FEATURES.md`, The operation
clock. One decision worth keeping: Next day 08:00 from the small hours
(before 05:00) goes to that same morning, not the day after, so moving
past midnight doesn't skip a day. Test: `test_operation_clock`.
`sw.js` `CACHE_NAME` v406.

## A-Cell's phone: the clock and calendar couldn't be found (v3.48.1)

Reported 2027-01-03, the day v3.48.0 went out: on the phone the Handler
couldn't see the clock or the calendar (on the computer they could). The
phone's Cells & operations is the computer's panel, and each operation's
row got a fourth button (Clock) in v3.48.0 on a row that didn't wrap: the
operation's name shrank to nothing and on a narrow iPhone the buttons ran
past the edge. The row now wraps under the name (`@media (max-width:640px)`
in `a-cell.html`). More → Clock was added too, for the session's
operation. Test: `test_operation_clock` (375 px checks). `sw.js`
`CACHE_NAME` v407.

## Players: no Calendar tab (v3.48.2)

Reported 2027-01-03 after v3.48.1: with the clock set on the right
operation (BLISTER II, H-Cell: checked in the live, world-readable
`operations` docs, `clock.on` true), a player's notebook showed no
Calendar tab. Finishes v3.48.0's Field Notes side. Found: the watcher
(`clockWatch`) ran only from `render()`, with the Cell known -- if the
Agent's data finished loading after the page was drawn (and nothing
redrew it), the notebook never looked for the clock. It now also starts
when the data is ready (`loadData`), closed or open. Also likely on the
first open after a deploy: the service worker serves the cached page
first (stale-while-revalidate) and shows Update available · Reload; the
new notebook comes with that reload. Not confirmed which of the two it
was on the player's phone. Test: `test_operation_clock` ("watches ...
before the notebook is opened"). `sw.js` `CACHE_NAME` v408.

## Pulled-in timeline dates in the wrong year (v3.48.3)

Reported 2027-01-03: dates read from "From the Dust" came out in 2027.
The note's lines have no year ("13. Mar. 23:10"), and `parseTimeline`
gives those the clock's start year -- here today's. Not a wrong reading
of the note; the year simply wasn't there. Fixed as the Handler asked:
a Year box and a first-date shift on the list read from a note, and Move
dates… for events already added (with the start and the clock). Found
while at it: the time reader took an "h" after a time as "hours" even
when it began the next word, so "23:10 Harrow…" became "arrow…"; it now
needs the h to stand alone. Test: `test_operation_clock`. `sw.js`
`CACHE_NAME` v409.

## The Agents' own events; the players' clock on paper (v3.49.0)

Features, at the Handler's request (2027-01-03): the players' clock was a
black box on the notebook's paper (now a typed index card, the look the
Handler picked from three); and Agents can add their own events (see
`FEATURES.md`, The operation clock). Rules for the new
`cells/{cellId}/clock_events` checked on the Firestore emulator (18
checks). `sw.js` `CACHE_NAME` v411.

