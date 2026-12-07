# A-Cell restyle: Glass Over Wood — the plan

Chosen 2026-12-07 from five mock-ups (A–E): **B, Glass Over Wood**. This
is the plan to take it through all of A-Cell, on the computer and the
phone. Nothing is built yet.

## 1. What the look is

- **The desk** stays wood. A warm light falls from the top left, as if a
  desk lamp were on, and fades to dark at the bottom right.
- **The frame is glass.** The bars, the side tabs, the big sheet, sheets
  that slide up on a phone and pop-ups are frosted glass over the wood:
  see-through, blurred, with a thin light edge.
- **The papers stay paper.** Everything you read or write is solid cream
  paper on top of the glass, so text never sits on a busy background:
  panels, notes, the Agent rows, Evidence, forms and lists.
- **Gold means active.** The mode you're in, the open tab and the
  selected chip are gold and glow softly.
- **Red means act.** Play this session, + and Delete keep the red, with a
  soft glow on the main action only.
- **Rounded corners**: glass 18px, paper 14px, buttons and fields 10px,
  chips fully round. This replaces the "square corners" rule for A-Cell
  only.
- **Kept as they are**: the typewriter fonts, the red, the dossier
  wording, the layout and every control in its place. The black-and-green
  Clearance gate also stays as it is: it's the "before you're let in"
  moment, not the working app.

## 2. What it covers

A-Cell only (`a-cell.html` and its `assets/acell-*.css`). Agent Hub,
Field Notes (the players' notebook), Friendly and the Hub share
`theme-folder.css` and are **not** changed. Things A-Cell sends to the
players also stay as they are, because those are props: handouts,
Evidence pages, the mat as the Agents see it, and uploaded HTML pages.

### Computer

| Area | Now | Glass Over Wood |
|---|---|---|
| Top bar (logo, session pill, Prep/Play/Debrief) | flat on the wood | floating glass bar; the session pill is glass; the modes are three glass buttons, the active one gold and glowing |
| Side tabs (Session prep, Players, … ID Creator) | manila ear-tabs | glass tabs; the open one brighter, with a gold edge |
| The sheet (each tab's page) | manila paper | a large glass sheet; the panels on it are paper cards |
| Session prep panels (Players, Notes, Evidence, Music) | paper boxes | paper cards, rounded, soft shadow; the grip (⋮⋮) and ⤢ as small glass buttons |
| Play desk (notebook, Initiative, mat, player, dice) | panels on a grid | the same grid; each panel a paper card with a glass title strip; the drawer for arranging it is glass |
| Debrief | paper | paper cards on the glass sheet |
| Players, Evidence, Music, Notes, Sheet, Cells, ID Creator tabs | paper pages | glass sheet with paper cards; tables (the Sheet) on one paper card, rows separated by hairlines |
| Fields (selects, inputs) | flat | dark glass on the glass, cream on paper; rounded, a gold ring on focus |
| Buttons | flat paper buttons | three kinds: **main** (red, glow), **normal** (paper or glass, raised), **quiet** (text only) |
| Pop-ups (ask, Hand over, Maps…, the tape editor) | paper boxes | a paper card on a dimmed, blurred page |
| Toasts / status | dark boxes | small glass capsules |
| Dice Roller, Tune In | dark tabs | glass capsules, bottom right |
| The combat mat | its dock and chips | already a floating dock: it becomes glass to match; the map stays paper |

### Phone

| Area | Now | Glass Over Wood |
|---|---|---|
| App bar | dark strip | glass bar over the wood, the title on one line |
| Prep / Play / Debrief | three boxes | one glass switch, the active part gold |
| Dashboard blocks (Waiting on you, the Cell, this session, shortcuts) | paper on a manila card | paper cards on a glass card; shortcuts as glass buttons |
| Tab bar and + | dark bar, red round + | glass bar; + stays red and round, with a glow |
| Sheets (Add a note, Sessions, More, the post-its under +) | paper sheets | glass sheets with a handle; their rows are paper |
| Screens (Agents, Evidence, Notes vault, Pads, Initiative, Notebook, Music, Sheet, Cells, Uploaded pages) | paper panels | the same, paper cards on glass |
| Post-its (Initiative, Explore the loss) | yellow notes | stay post-its, with a little lift and shadow |
| The mat | floating dock | the dock and chips as glass |

## 3. How it's built

1. **A new stylesheet, `assets/acell-glass.css`**, loaded last and
   switched on by `class="ac-glass"` on `<body>`. Everything new lives
   there, so the old look is one switch away and nothing is rewritten.
2. **Design tokens** at the top of that file, so the whole look is set in
   one place:
   - glass (tint, blur, edge, shadow);
   - paper (cream, line, card shadow);
   - gold, red and glows;
   - the corner sizes;
   - the desk light.
3. **A switch in Settings**: "Look: Glass / Classic", stored on the
   device (`dg_acell_look`), Glass by default. If something looks wrong
   mid-session, Classic brings back today's look at once.
4. **Fallbacks:**
   - Where blur isn't supported, or the device asks for less
     transparency (`prefers-reduced-transparency`), glass turns into
     solid dark brown, with the same layout.
   - Glows and motion respect `prefers-reduced-motion`.
5. **Phone performance:** blur is costly on a phone. At most three
   blurred layers are on screen at once (the bar, the tab bar, one
   sheet), and lists never blur row by row. Scrolling is checked on a
   phone-sized screen with the Play tab's live player running.
6. **Contrast:** text on glass is always light and large (titles and
   labels). Anything you read for long is on paper. I'll check
   contrast to WCAG AA on each screen.
7. **The cache:** `sw.js` `CACHE_NAME` is bumped in each release.
   `acell-glass.css` is added to `SHELL_FILES`.

## 4. In what order (one release each, a mock-up before each)

Following the standing rules: a mock-up of the real screens before each
build, screenshots after, and a merge only when you say "merge".

1. **v3.34.0 — The frame.** The look's tokens, the desk light, the glass
   top bar, mode switch, side tabs and sheet on the computer; the app
   bar, Prep/Play/Debrief switch and tab bar on the phone; the Settings
   switch and fallbacks. The pages inside are unchanged at this point.
2. **v3.35.0 — Session prep and the dashboard.** Paper cards for Prep's
   four panels and the phone's dashboard blocks; the three button kinds;
   fields; pop-ups and toasts.
3. **v3.36.0 — Play and Debrief.** The Play desk's panels and drawer, the
   Initiative post-its' lift, the dice and Tune In capsules, the mat's
   dock and chips in glass; Debrief; the phone's Play screens (Pads,
   Initiative, Notebook, Mat, Evidence).
4. **v3.37.0 — The other tabs.** Players, Evidence, Music, Notes vault,
   Sheet, Cells, ID Creator, Uploaded pages; the phone's sheets
   (Sessions, More, Add a note, + post-its) and remaining screens.
5. **v3.38.0 — Polish.** A pass over every screen on both layouts, in
   light and dim rooms: spacing, contrast, the reduced-transparency look,
   speed on a phone. Fixes from your play-testing.

## 5. How it's tested

- **The existing tests keep passing.** About 1,800 checks, run in full
  before each merge. The restyle changes looks, not controls or data, so
  no test should need a new selector.
- **New checks for each release:**
  - the Settings switch (Glass ↔ Classic, remembered on the device);
  - the fallback when blur is off;
  - no page scrolling sideways on a 390px phone;
  - rounded corners on the new surfaces;
  - text contrast on the glass bar and tabs.
- **Screenshots** of each screen, computer and phone, before and after,
  sent with each release.

## 6. Rolling back

- **During a session:** Settings → Look → Classic, on that device.
- **For everyone:** revert the release's merge on `main` and deploy
  hosting. The look lives in one file and one body class, and no data or
  backend changes, so a rollback is clean.

## 7. What I need from you

- Say go on this plan (or change it).
- Before the frame is built, a quick choice in the mock-up of step 1:
  how strong the blur and the desk light are (soft, medium or strong).
