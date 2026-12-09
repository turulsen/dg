// ════════════════════════════════════════════════════════════════
// DELTA GREEN — Character Brief Collector + Agent File
// Google Apps Script backend v97 — Phase 2 + image proxy + Cloud Save
// + A-Cell (Play/Cells/Evidence/Sheet/Music) + Cell groups + Table Radio
// + Cover Identity (find a player's Agents by real name)
// + 24h auto-purge for Recently Deleted
// + AI appearance prompt generation (Face/Outfit Plate, via Claude)
// + AI appearance IMAGE generation (Face/Outfit Plate, via Gemini)
// + Agent File Only listing (A-Cell Admin, for briefs with no sheet)
// + Concurrency hardening: cached spreadsheet lookup + migration checks,
//   short-lived get_now_playing cache, LockService on hot write paths
//   (fixes A-Cell going unresponsive under several simultaneous players)
// + Fixed 24h purge silently never running on a DeletedCharacters/
//   DeletedBriefs sheet that predates that feature (missing header)
// + doLookupCharacter() (Play button / ?load=) now reads a targeted
//   single row instead of every Agent's full Character JSON blob
//   (fixes a reported ~8-10s wait before a character sheet appeared)
// + Player Notes v1 (list_cell_notes/save_note_block/delete_note_block):
//   shared/private note blocks scoped to a Cell, server-side privacy
//   filtering, short-lived per-Cell read cache + write lock -- new
//   notes/ frontend, unlinked from nav until tested
// + Player Notes: per-Agent color/handwriting-font identity
//   (save_agent_identity, bundled into list_cell_notes as
//   `identities`) for attributing contributions in the combined
//   Shared tab; created_at now also returned per block
// + Player Notes editing engine swapped to Editor.js client-side --
//   block_type/text vocabulary changed (Editor.js tool names, text is
//   now a JSON-stringified block data object) but saveNoteBlock()/
//   deleteNoteBlock()/listCellNotes() already treated both columns as
//   opaque strings, so NO backend logic changed for this migration --
//   only this header comment. `shared` deliberately stays a plain
//   top-level column, outside the JSON blob, so the server-side
//   privacy filter below is completely unaffected either.
// + Fixed listCellNotes() never actually returning agent_code on each
//   note object (only as the notes{} dict key) -- broke ink
//   color/font attribution entirely (identityFor(b.agent_code) was
//   always identityFor(undefined)) and made every block in the
//   combined Shared tab uneditable by its own author
// + Backend hardening, stage 1 (standalone fixes ahead of an
//   authentication pass -- see stage 2/3 for that): deleted the dead
//   action=img branch; added respond_()/safeCallback_() as the one
//   place every JSONP/JSON response gets built, replacing ~17 manual
//   `callback + '(' + json + ')'` sites (fixed the unvalidated-callback
//   injection risk and the missing-callback `undefined(...)` bug in the
//   same pass); added asBoolean_() and applied it to shared/paused/loop
//   instead of the old `=== 1` checks; fixed createCell() writing 5
//   values into its 6-column schema (channel was always silently
//   blank); added a duplicate-guard to restoreCharacter() so restoring
//   an already-live Agent can no longer create a second row; moved
//   generateAgentCode() for a brand-new Agent inside the existing
//   withScriptLock() callback in the Brief-submission handler, with a
//   collision retry against the already-scanned rows instead of
//   trusting Math.random() alone
// + Backend hardening, stage 2 (auth infrastructure -- not wired to
//   any existing action yet, that's stage 3): new AgentAuth sheet
//   (agent_code/token/created_at/claimed_at); requireAgentToken_()
//   validates a per-Agent secret token; requireHandlerAuth_() checks a
//   handler_password against a new HANDLER_PASSWORD Script Property
//   (fails closed if unset); new reset_agent_token action +
//   resetAgentToken_(), gated by requireHandlerAuth_() from the moment
//   it exists, for Handler-mediated recovery on a new device/cleared
//   storage (after locating the Agent Code via the existing
//   find_by_player_name search)
// + Backend hardening, stage 3 (the guard rollout + client plumbing):
//   requireAgentToken_()'s lazy-claim revised from stage 2's own
//   description -- it now accepts whatever token the CLIENT already
//   generated and sent, rather than minting one server-side and
//   handing it back, since most writes in this app are fire-and-forget
//   `fetch(...,{mode:'no-cors'})` POSTs whose response can never be
//   read to learn a server-issued token at all. Every client file
//   mints and persists its own per-Agent token locally on first use
//   instead (see agentToken() in dg-agent-portal.html,
//   stats/cloud-sync.js, agent-hub.html, notes/index.html). Every
//   player-owned write (update_medical/update_aar/update_field,
//   save_plate, generate_prompt, generate_plate_image, save_note_block,
//   delete_note_block, save_agent_identity, save_handout_note) and the
//   two requester-spoofable reads (list_cell_notes, list_handout_notes)
//   now call requireAgentToken_(); save_character accepts EITHER the
//   Agent's own token or the Handler password (requireAgentOrHandlerAuth_)
//   since A-Cell's Sheet tab also edits it directly; every Handler/admin
//   write (create/update/delete_cell, update_cell_members,
//   create/update/delete_handout, delete_character, restore_character,
//   set/pause/resume_now_playing, save_playlist, upload_track,
//   delete_track, set_cell_channel, update_character_field) now calls
//   requireHandlerAuth_(). deleteNoteBlock()/saveNoteBlock() also gained
//   a real ownership check against the block's own agent_code -- a
//   valid token only proves who's asking, not that the named block_id
//   is theirs, which mattered once Circulate made every shared block_id
//   visible to the whole Cell. list_handouts/load_character/list_cells/
//   get_now_playing/get_playlist/list_tracks/imgdata/find_by_player_name
//   deliberately stay open, since players legitimately need them
//   unauthenticated (find_by_player_name IS the recovery mechanism).
// + Backend hardening, stage 4 (Handler sessions): list_characters/
//   list_agent_file_only/list_deleted_characters were the one gap left
//   after stage 3 -- full Admin-only data, still readable with no auth
//   at all, but GET/JSONP requests, where the only fix stage 3's
//   requireHandlerAuth_() offered would mean putting the real Handler
//   password in a URL query string (browser history, server logs) --
//   worse than the problem. New handler_login action (POST-only, the
//   one place the real password is still ever sent) exchanges it for
//   an opaque session token cached server-side for up to 6h
//   (CacheService -- self-expiring, no sheet to maintain);
//   requireHandlerSession_() gates the three listing reads on that
//   token instead. a-cell.html logs in once right after its own
//   password gate passes and sends the session on every listing GET
//   from then on.
// + Performance + remaining review items: new headerMap_()/
//   requireColumns_() helpers, replacing repeated headers.indexOf('X')
//   boilerplate and closing several unguarded-missing-column write
//   gaps (saveNoteBlock, saveAgentIdentity, updateHandout,
//   setCellChannel, deleteTrack, listHandoutNotes, saveHandoutNote);
//   appendRow([...]) sites switched to header-length-safe row builds
//   (requireAgentToken_, resetAgentToken_, saveNoteBlock,
//   saveAgentIdentity, createHandout, uploadTrack, saveHandoutNote);
//   multi-cell single-row writes (saveCharacter, setNowPlaying,
//   pauseNowPlaying, resumeNowPlaying, saveNoteBlock, saveAgentIdentity,
//   updateHandout, resetAgentToken_) now mutate the row already in hand
//   from the scan and write it back with one setValues() instead of
//   several setValue() calls; getOrCreateCharactersSheet()/
//   getOrCreateCellsSheet() gained the same migration-check cache-skip
//   guard getOrCreateRadioSheet()/ensureBriefsColumns() already had;
//   getAgentIdentitiesMap() and getPlaylist() gained the short-TTL
//   cache-then-invalidate-on-write pattern their siblings
//   (listCellNotes/getNowPlaying) already used; deleteCharacter()/
//   restoreCharacter() now run their Characters+Briefs pair of
//   operations inside withScriptLock() for atomicity; Handouts.photo
//   now uploads to Drive via a new resolveHandoutPhoto_() instead of
//   storing a raw data URI in the cell, matching every other image
//   path in this file (client-side resolution added to
//   agent-hub.html/a-cell.html, mirroring the existing Face Plate
//   gdrive: pattern). Re-verified two items the original review flagged
//   and found already resolved: findByPlayerName()'s merge logic is
//   deterministic, not ambiguous (one clarifying comment added, no
//   behavior change); DRIVE_API_KEY being hardcoded is safe by design
//   (Drive-API-restricted, see its own comment below) and needed no
//   change. Deliberately not done: a secondary AgentIndex sheet (real
//   full-sheet-scan cost is negligible at this campaign's scale; the
//   actual concurrent-write problem already hit was a locking issue,
//   already fixed) and a full input-sanitization/XSS audit (deserves
//   its own focused pass, not a bolt-on here).
// + Hotfix: requireAgentToken_()/requireHandlerSession_() now route
//   their error responses through respond_() with the request's own
//   callback instead of always returning bare JSON. Both are called
//   from GET/JSONP actions (list_cell_notes/list_handout_notes, and
//   the three Admin listing reads) as well as POST ones -- bare JSON
//   handed to a `<script src=...>` tag is invalid as a JS statement,
//   so on a GET the tag failed to execute, the JSONP callback never
//   fired, and the caller just saw its own generic connection-timeout
//   message after ~7s ("could not load the Agent list... may not be
//   deployed yet") instead of the real reason (most likely: no
//   Handler session yet, e.g. HANDLER_PASSWORD not set in Script
//   Properties). Confirmed live: A-Cell's Play/Admin tabs now surface
//   the actual res.message instead of a generic string.
// + Player Notes: listCells() now also returns a member_names map
//   (Briefs+Characters two-pass name lookup, same precedence as
//   findByPlayerName()) so Notes tabs can show "Jones" instead of
//   "JONE-E7FB".
// + Security/correctness pass (external review, largely confirmed
//   against live code rather than accepted at face value):
//   withScriptLock() no longer silently runs its callback UNLOCKED if
//   the lock couldn't be acquired -- it now fails closed with a "server
//   busy" response, since falling through defeated the entire point of
//   every scan-then-write lock in this file under exactly the
//   concurrent load they exist to guard against; update_field's column
//   name is now a strict allowlist lookup, no fallback deriving an
//   arbitrary column name from whatever `field` a caller sends (a valid
//   Agent token only proves who's asking, not that they should be able
//   to target any column by guessing its header); saveImageToDrive()
//   now throws instead of returning its own error message AS the URL
//   string, which used to let a failed Drive upload save as a
//   "successful" face_plate_url/Handout photo literally containing the
//   error text -- every caller (savePlateImage, createHandout,
//   updateHandout, the brief-submission reference photo) now handles
//   the failure explicitly instead; generate_prompt/generate_plate_image
//   gained a per-Agent CacheService rate limit (10/10min, 3/10min) and
//   generate_plate_image gained basic input-size caps, since both call
//   paid external APIs and a valid-but-leaked token previously had no
//   limit on how many requests it could place. Deliberately NOT done in
//   this pass, and why: the Agent-token lazy-claim race (first token
//   presented for a not-yet-claimed code wins) is real, but every
//   write in this app is a fire-and-forget `no-cors` POST whose
//   response the client can never read -- properly closing this means
//   switching brief submission's transport off no-cors so a
//   server-minted token can actually be returned to it, which touches
//   the single most heavily-used write in the app and deserves its own
//   careful, separately-tested pass rather than bundling a transport
//   change in here. doLookup() (bare ?code=) staying unauthenticated
//   was also reviewed and NOT changed: it's actively used throughout
//   dg-agent-portal.html as this app's whole "code = your key, no
//   accounts" access model already works everywhere else (?load=,
//   Cover Identity, etc.), and the fields it returns are fictional
//   character content (medical log, AAR, appearance), not real PII,
//   with player_name the one field that's already visible to the
//   Handler elsewhere too -- requiring real auth here would break the
//   core "load my Agent by code" flow for a small privacy gain that
//   doesn't match the actual sensitivity of this sheet's contents.
// + Agent-token auth removed (revisited the decision from the prior
//   pass, this time actually removing it rather than deferring): the
//   lazy-claim race was real, but so was the actual stake it protected
//   -- one player editing another's fictional character notes, nothing
//   resembling real personal data. requireAgentToken_() is now a no-op
//   (see its own comment); the AgentAuth sheet, reset_agent_token
//   action, resetAgentToken_(), A-Cell Admin's "Reset Token" button,
//   and agent-hub.html's "Recover Access" box are all gone with it --
//   keeping them around, still LOOKING functional while quietly
//   checking nothing, would have been worse than removing them
//   outright. DRIVE_API_KEY moved to a Script Property instead of
//   hardcoded in this file, matching ANTHROPIC_API_KEY/GEMINI_API_KEY
//   (rotatable without a redeploy, not sitting in this public repo).
// + Sheet+Admin merge + real performance win (the "lazy open taking
//   ages" complaint): listCharacters() now sends a flat per-Agent
//   summary (name/profession/nationality/player_name/hp/wp/san/bp)
//   instead of every Agent's entire character_json blob -- the sheet
//   read cost is about the same, but the response payload sent to the
//   browser shrinks drastically as the roster grows, which is what was
//   actually slow. updateCharacterField() is now a targeted single-
//   column write (find the row, write one cell) instead of a full-
//   sheet scan-and-rewrite, and its allowlist now includes player_name
//   so A-Cell's Sheet tab can rename an Agent without resending their
//   whole character sheet. Client-side: A-Cell's Admin tab is gone,
//   folded into a rebuilt Sheet tab (one table, Characters-backed AND
//   Agent-File-only rows together, a Delete column, Recently Deleted
//   below it) so deletion happens where the data already is instead of
//   a separate tab; Play now fetches each Agent's full sheet on demand
//   via the existing load_character/doLookupCharacter() targeted read
//   (cached client-side per Agent, invalidated on Refresh) instead of
//   needing every Agent's full data up front just to show a name list.
//   Considered narrowing list_cells/list_handouts to a Handler session
//   (like list_characters/list_agent_file_only/list_deleted_characters
//   already are) but rejected it -- see the comments above each in
//   doGet(): both are load-bearing for player-facing, unauthenticated
//   flows (Notes' Cell auto-detection; agent-hub.html's Handouts
//   section), and neither exposes anything more sensitive than Cell/
//   Handler names or in-fiction clue text.
// + Evidence Locker stage 1 (backend foundation): Handouts evolves
//   into a full evidence-management system, backend-only this round
//   (client changes land in later stages). The Handouts sheet is
//   renamed to Evidence in place (existing rows carry over; a legacy
//   deploy's sheet gets renamed automatically, see
//   getOrCreateEvidenceSheet()), gaining operation_id (per-Cell
//   folder), released (Handler toggle -- every pre-existing row starts
//   unreleased by design, needs one manual click each after upgrade),
//   and restricted_to (optional per-Agent allowlist within the Cell).
//   list_handouts/create_handout/update_handout/delete_handout renamed
//   to list_evidence/create_evidence/update_evidence/delete_evidence
//   (no back-compat alias -- client+backend always redeploy together
//   in this app). list_evidence is now two-tier like listCellNotes():
//   a Handler session sees everything including unreleased items and
//   full restricted_to lists; a player (agent_code only) sees only
//   released items scoped to a Cell they're actually in (or
//   campaign-wide) and not restricted away from them, bundled with
//   which evidence_ids they've already seen. New Operations sheet
//   (one Cell per Operation, by design -- no shared/cross-Cell
//   folders) with its own create/update/delete actions. New
//   EvidenceSeen sheet + mark_evidence_seen action tracks per-Agent
//   seen state server-side (synced across devices, per the user's own
//   call) rather than a local-only flag. Evidence remarks (players
//   annotating a piece of evidence, privately or shared, several
//   Agents each leaving several) deliberately reuse the existing
//   CellNotes table via a new evidence_remark block_type instead of a
//   new sheet -- saveNoteBlock()/listCellNotes() already treat
//   block_type/text as opaque, so this needed no backend change at
//   all; the client-side compose/display work lands in a later stage.
//   Pre-existing, unrelated HandoutNotes feature (agent-hub.html's
//   private per-Handout scratch note) intentionally left untouched
//   this round -- flagged to the user as a separate decision (rename
//   for consistency, fold into the new remarks system, or leave as
//   its own thing) rather than assumed.
// + Fixed resolveEvidencePhoto_() always uploading to Drive as
//   "<title>.png" regardless of the real attachment type -- a PDF
//   picked as Evidence's photo already uploaded correctly (Drive's
//   Blob mimeType is derived from the data URI itself, not the
//   filename), just under the wrong extension. New
//   extensionForDataUri_() picks .pdf/.png/.jpg/etc. from the data
//   URI's own mime type.
// + Fixed Evidence unable to create/update AT ALL, confirmed against a
//   real live spreadsheet's header row: legacy.setName('Evidence') in
//   getOrCreateEvidenceSheet() only ever renamed the Handouts sheet
//   TAB, never its own header cells, so the id column stayed literally
//   named "handout_id" -- every create_evidence/update_evidence has
//   been failing closed on requireColumns_() rejecting a header row
//   missing "evidence_id" since this feature's very first deploy, not
//   a timing issue at all (the create/update retry logic added
//   earlier this round is still worth keeping for genuinely slow Drive
//   uploads, it just wasn't the actual cause here). One-time header
//   rename, cache key deliberately renamed to *_v2 so this can't be
//   silently skipped by a stale "already migrated" flag from before
//   this fix existed.
// + v84 -- new log_client_error action (getOrCreateClientErrorsSheet()/
//   logClientError(), 14-day retention): backs the new page-wide
//   assets/js-error-banner.js telemetry added after the 2026-09-10
//   incident, whose actual root cause was never confirmed for lack of
//   any error visibility beyond one on-screen banner on a-cell.html
//   alone. Deliberately unauthenticated (same posture as
//   mark_evidence_seen) and independent of every other action in this
//   file, so it keeps working even if something else here is what's
//   broken. NOTE: "v83" is skipped on purpose -- an earlier, unrelated
//   backend change from the same incident's 141-commit branch called
//   itself v83 but was never actually pasted into this project (that
//   whole branch was rolled back after the incident); reusing v83 here
//   for a completely different change would revive exactly the
//   version-number confusion that already cost real time sorting out
//   which backend was actually live.
// + v85 -- saveCharacter() (runs on every autosave, ~4s debounce, while
//   ANY player has a sheet open and is editing) used to read the ENTIRE
//   Characters sheet -- every other character's full Character JSON
//   blob included -- just to find one row by code, all while holding
//   the shared script-wide lock, then made a synchronous Firestore
//   network call still inside that same lock. Real reports traced to
//   this: "Server is busy" even with only one real player online (that
//   one browser's own concurrent requests colliding with each other),
//   general backend lagginess, and very likely contributing to
//   intermittent NOT_FOUND responses for real, existing characters.
//   Now does a targeted single-column scan for the row (same fix shape
//   as doLookupCharacter()'s own optimization), touches only the
//   changed cells, and moves the Firestore dual-write to after the lock
//   releases. Also removed withScriptLock() from logClientError() --
//   a diagnostic-row append competing for the same lock as every real
//   player write, worst during exactly the repeating-error bursts this
//   telemetry exists to catch, had no correctness reason to be locked
//   at all.
// + v86 -- updateCellMembers() (the only place Cell membership is ever
//   set) now dual-writes the whole cells/{cellId} row to Firestore
//   (name/handler/member_codes/channel), fixing a real live report:
//   "Roll not saved: permission-denied" (dice_rolls) for an Agent who
//   WAS actually assigned to that Cell. firestore.rules' isCellMember()
//   reads membership from cells/{cellId}'s OWN Firestore document --
//   every Cell assignment ever made had only ever landed in the Sheet,
//   so that check silently failed for every real member of every real
//   Cell, project-wide, since dice_rolls first shipped. New one-shot
//   backfillCellsToFirestore_()/runBackfillCellsToFirestoreNow() repairs
//   every EXISTING Cell in one pass (run once, manually, from the Apps
//   Script editor after redeploying) rather than waiting for each
//   Cell's membership to happen to be re-saved again through the
//   now-fixed path.
// + createCell() now dual-writes cells/{cellId} to Firestore on
//   creation, not just on the first membership change -- A-Cell's Play
//   tab reads Cells live from Firestore now (see a-cell.html), and a
//   brand-new empty Cell was invisible to that listener until someone
//   assigned its first member.
// + New backfillTracksToFirestore_()/runBackfillTracksToFirestoreNow()
//   one-shot repair -- a-cell.html's Track Library now reads and writes
//   tracks/{trackId} directly (no more list_tracks/upload_track/
//   delete_track calls from the new client code at all), so every track
//   uploaded before this shipped needs mirroring once. uploadTrack()/
//   deleteTrack() themselves are untouched.
// + Handler auth unification (v90): removed the second, parallel
//   Handler auth backend entirely -- handlerLogin_(), the handler_login
//   POST action, requireHandlerSession_(), HANDLER_SESSION_TTL_SECONDS,
//   and the whole CacheService-backed handler_session_<uuid> opaque
//   token scheme (stage 4 above) are gone. The Firebase custom-token
//   sign-in that already existed client-side for Firestore rules
//   (functions/index.js's handlerLogin Cloud Function, minting
//   uid:'handler'/claim {handler:true}) is now the ONLY Handler
//   credential anywhere: requireHandlerAuth_() and every GET/JSONP
//   listing read that used to call requireHandlerSession_() (list_
//   characters/list_deleted_characters/list_agent_file_only) now call
//   the new verifyHandlerIdToken_(idToken), which posts the token to
//   identitytoolkit.googleapis.com's accounts:lookup REST endpoint
//   (public Web API key -- Apps Script can't run the Admin SDK) and
//   checks its handler:true custom claim. listEvidence()'s own inline,
//   not-shared-helper session check got the same fix -- it was
//   hand-rolling the exact same CacheService lookup requireHandlerAuth_()
//   already did elsewhere, so it silently kept the old scheme alive as
//   a fifth call site otherwise. Client-side single Clearance-then-
//   password gate + the id_token plumbing through a-cell.html's ~30+
//   Handler-auth call sites lands separately.
// + Soundboard per-instance transport off Apps Script/Sheet entirely
//   (v91): pause_ambient_layer/resume_ambient_layer/seek_ambient_layer/
//   set_ambient_layer_loop/pause_stinger/resume_stinger/seek_stinger/
//   set_stinger_loop/stop_stinger actions removed -- a-cell.html's
//   Active Sounds panel now writes these straight to Firestore via its
//   own client-side transaction (same pattern set_ambient_layer/
//   trigger_stinger already used), so a pause/resume/seek/loop/stop
//   click reacts instantly instead of waiting on Apps Script's own
//   dispatch/cold-start latency, and the confirmation step (previously
//   a fresh get_now_playing JSONP poll ~900ms after every action) is
//   just the transaction's own resolved result -- no separate read
//   needed. Their shared updateSoundInstance_/removeSoundInstance_/
//   findSoundInstance_ helpers, now unreferenced, were removed too.
//   The Sheet no longer receives ANY ambient/stinger transport writes
//   at all (only the initial toggle/fire ever did, from an earlier
//   pass) -- one more surface off Code.gs.getOrCreateRadioSheet()'s
//   write path.
// + Main-track transport off Apps Script/Sheet entirely (v92):
//   set_now_playing/pause_now_playing/resume_now_playing/
//   seek_now_playing/set_now_playing_loop/set_track_volume/
//   set_ambient_volume actions removed, along with get_now_playing
//   (already removed in v91's own pass but the function bodies were
//   left behind until now) -- a-cell.html's Now Playing panel reads
//   radio/{channel} via a live onSnapshot listener and writes play/
//   pause/resume/seek/loop/volume straight to that same document via
//   its own client-side transaction, matching the Active Sounds panel's
//   now-identical architecture. getNowPlaying/setNowPlaying/
//   pauseNowPlaying/resumeNowPlaying/setNowPlayingLoop_/
//   seekNowPlaying_/setChannelVolume_ and their now-unreferenced
//   helpers (parseJsonArray_, normalizeAmbientLayer_,
//   findOrCreateRadioRow_) were deleted. getOrCreateRadioSheet() is
//   still called (by getPlaylist/savePlaylist), just no longer on every
//   2-second poll from every open tab -- that was this function's own
//   original reason for existing, and it no longer applies. The Sheet
//   is no longer written to by ANY main-track transport action at all
//   now (set_now_playing included) -- only getPlaylist/savePlaylist (a
//   channel's separate playlist_json field, untouched by this
//   migration) still touch RadioChannels.
// + Player Notes CONTENT off Apps Script/Sheet entirely (v93):
//   save_note_block/delete_note_block actions removed, along with the
//   now-unreachable saveNoteBlock()/deleteNoteBlock() function bodies --
//   notes/notes.js writes note block content (including the paragraph/
//   header/list blocks Editor.js produces, the Circulate/Pin/Tag flags,
//   and evidence_remark blocks) straight to Firestore now
//   (cells/{cellId}/notes/{blockId}, via a client-side transaction that
//   preserves created_at on an edit), gated by firestore.rules' own
//   ownership check (create: the signed-in Agent's own code must match;
//   update/delete: the EXISTING doc's agent_code must match) instead of
//   requireAgentToken_() + a server-side "not your block" check. This
//   was already fully Firestore-dual-written from an earlier pass (see
//   BUGFIXES.md's own "Add Firestore dual-write to Player Notes" entry)
//   and already had a rules-ready ownership model, so this was a pure
//   client-side swap -- no schema or rules change needed. CellNotes
//   itself is unaffected: listCellNotes() (the identities/legacy poll)
//   and migrateSoloNotesToCell_() (a Handler assigning a solo Agent to
//   a real Cell) still read/write it normally.
// + updateCellMembers() no longer silently no-ops for a Cell that has
//   no matching Sheet row (v94): every Cell created via the Firestore-
//   native createCellFirestore_() path (current default) has no Cells
//   sheet row for this function's old Sheet-search-then-write logic to
//   find, so adding/removing members on any such Cell returned
//   {status:'NOT_FOUND'} and wrote nothing -- Firestore's member_codes
//   (the field firestore.rules' isCellMember() actually checks) never
//   updated, so a newly-added member kept hitting permission-denied on
//   rolls/notes/evidence for that Cell until it was fixed by hand. Now
//   falls back to a direct Firestore patch (firestoreDualPatch_) when
//   no Sheet row exists, reading the previous member list first (new
//   firestoreGetCellMemberCodes_() helper, a plain Firestore REST GET)
//   so newly-added members still get their solo notes migrated in and
//   Evidence visibility recomputed, same as the Sheet-backed path.
// + v95 -- createOperation()/updateOperation()/deleteOperation() now
//   dual-write to Firestore's operations/{operationId} (they only ever
//   touched the Operations Sheet before, leaving Firestore with just two
//   stale migration-era docs). Shipped in git without a version bump at
//   first, which made "v94 is live" ambiguous -- labelled v95 here so
//   the deployed version says whether this is in.
// + v96 -- Updating a Profiling brief no longer blanks every column the
//   form doesn't carry (eras, their Plates and prompts, Active Era,
//   medical/AAR logs, Profession); update_field('campaign_era') finds a
//   'Campaign Era' header too; update_field/update_medical/update_aar
//   now mirror to briefs/{code} in Firestore (Plates saved after the
//   last full brief submit never reached Live Play's tracker photo);
//   find_by_player_name returns campaign_era (Hub card era tag).
// + v96 -- generate_plate_image accepts reference_image_url (a Firebase
//   Storage download URL for this project's own agent-plates/ or
//   agent-refs/ object) and fetches it server-side. Storage sends no
//   CORS headers, so the Agent File couldn't read a Storage-hosted Face
//   Plate's bytes itself -- every Outfit Plate generated in a later
//   session went out with no face reference at all.
// + v97 -- THE SHEET IS RETIRED. Every page now reads and writes
//   Firestore directly (assets/dg-store.js, a-cell.html's dgAcellApi);
//   AI generation moved to Cloud Functions (generatePrompt,
//   generatePlateImage). This file stays deployed only for the legacy
//   Drive image proxy (imgdata, for a 'gdrive:' link) and to run the
//   one-time migration below:
//     1. runFullMigrationToFirestoreNow()   -- copies every Sheet to Firestore
//     2. runMigrateDriveFilesToStorageNow() -- moves Drive images/tracks to Storage
//   Also: dates now reach Firestore as ISO strings (they arrived as empty
//   maps); Notes identity, Evidence seen marks, handout notes, playlists
//   and delete/restore mirror to Firestore meanwhile, so nothing written
//   between running the migration and the pages switching over is lost.
//
// This file is NOT deployed from here -- this repo is a static
// GitHub Pages site with no server-side execution. It's kept here as
// the canonical, always-current mirror of the real Google Apps
// Script project (a separate, non-versioned target reachable only
// through the Apps Script web editor), so future backend changes can
// be written and reviewed as a diff against known-good production
// code instead of guessed blind. When this file changes, copy its
// full contents over the live project's Code.gs and redeploy.
// ════════════════════════════════════════════════════════════════

const SHEET_NAME = 'Delta Green Briefs';
const CHARACTERS_SHEET_NAME = 'Characters';

// Optional but recommended: paste your spreadsheet's ID here (from its
// URL, the part between /d/ and /edit) to look it up directly instead
// of by searching Drive for a file named "Delta Green Briefs" --
// removes any chance of that search ever resolving to the wrong file.
// Leave blank to keep the current Drive-search behavior.
const SPREADSHEET_ID = '1Xj386xUgKqFXQxHMKFwRENn11sJtcHHHA_lZPUE0AYo';

const COLUMNS = [
  'agent_code',
  'submitted_at',
  'char_name',
  'codename',
  'age_range',
  'sex',
  'nationality',
  'face_shape',
  'eye_color',
  'eye_shape',
  'nose',
  'lips',
  'skin',
  'facial_hair',
  'face_scars',
  'hair_color',
  'hair_style',
  'hair_texture',
  'build',
  'posture',
  'body_markers',
  'jacket',
  'shirt',
  'trousers',
  'footwear',
  'accessories',
  'jewelry',
  'expression',
  'vibe',
  'reference_person',
  'notes',
  'ref_image_name',
  'ref_image_link',
  'medical_log',
  'aar_log',
  'active_eras',
  'banana_prompt',
  'face_plate_url',
  'outfit_plate_url',
  'mode0_prompt',
  'mode1_prompt',
  // Cover Identity: the player's real name, doubling the existing
  // Biography field on the character sheet as a lookup key. Appended
  // at the END, not inserted among the existing columns -- the "new
  // agent submission" path below (COLUMNS.map(...) -> sheet.appendRow())
  // writes positionally, so this position must match wherever
  // ensureBriefsColumns() puts the actual header on the live sheet
  // (also always the end).
  'player_name',
  // The agent's profession -- typed directly on the Profiling form, or
  // auto-filled by stats/agent-portal-export.js from the character
  // sheet's own profession dropdown. Was collected and sent by both of
  // those clients already but silently dropped here (missing from
  // COLUMNS means COLUMNS.map() below never wrote it to any column), so
  // it never actually reached the Sheet -- same append-at-the-end
  // discipline as player_name above.
  'profession',
  // Per-era Face/Outfit Plate images and prompts. One column per era
  // per field (not a shared JSON blob) to stay consistent with every
  // other flat field here (a single updateAgentField() write to one
  // column), and because savePlateImage()'s "look up the field name,
  // overwrite with a URL" design has no read-modify-write step to
  // merge into a blob safely. The old flat columns
  // (face_plate_url/outfit_plate_url/mode0_prompt/mode1_prompt) are
  // left in place, untouched, as the fallback renderEraStack() already
  // reads for any Agent whose plates were generated before this fix --
  // real bug report: adding a second era silently overwrote the first
  // era's Plates/prompts, since every era shared those same four flat
  // columns with nowhere else for a second era's data to go.
  'era_90s_face_url', 'era_90s_outfit_url', 'era_90s_mode0', 'era_90s_mode1',
  'era_00s_face_url', 'era_00s_outfit_url', 'era_00s_mode0', 'era_00s_mode1',
  'era_10s_face_url', 'era_10s_outfit_url', 'era_10s_mode0', 'era_10s_mode1',
  'era_20s_face_url', 'era_20s_outfit_url', 'era_20s_mode0', 'era_20s_mode1',
  // Which era's Face Plate is the Agent's "preview" photo -- the one
  // shown wherever a single photo represents the whole Agent (the
  // roster tray, the Field ID card), rather than the era stack's own
  // per-era view. Was previously never actually written by anything
  // (rosterGetEraLabel()/eraLabel() only ever read it as an always-empty
  // fallback), even though those two functions already existed --
  // wiring it up to the new preview-era toggle in dg-agent-portal.html
  // also fixes the roster tray's era label, which always showed the
  // OLDEST era on file instead of whichever one is actually current.
  'campaign_era'
];

// Serializes a read-modify-write against a Sheet (scan for an existing
// row, then write) so concurrent requests -- e.g. several players
// importing/saving characters within the same few seconds during a live
// session -- can't race each other's scans and clobber or duplicate a
// row. Used to fall back to running unlocked if the lock couldn't be
// acquired in time -- defeating the entire point under exactly the
// contention this exists to guard against (a miss meant two unlocked
// scan-then-write calls could still race each other). Fails closed
// instead: no lock, no write, just a "busy, retry" response the caller
// already treats as its own final return value. callback is optional --
// pass data.callback (or e.parameter.callback) for a caller reachable
// from a GET/JSONP context so a busy response still reaches the page
// instead of failing a <script> tag silently; omit it for POST-only
// callers, where respond_() already degrades to plain JSON.
function withScriptLock(fn, callback) {
  const lock = LockService.getScriptLock();
  let locked = false;
  try { locked = lock.tryLock(10000); } catch (e) { /* locked stays false, same busy response below */ }
  if (!locked) {
    return respond_({ status: 'ERROR', message: 'Server is busy -- please try again in a moment' }, callback);
  }
  try {
    return fn();
  } finally {
    try { lock.releaseLock(); } catch (e) { /* already released/expired */ }
  }
}

function generateAgentCode(name) {
  const prefix = (name || 'AGNT').replace(/[^A-Za-z]/g, '').substring(0, 4).toUpperCase();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
  return prefix + '-' + suffix;
}

// Only a bare identifier (what every real caller -- our own JSONP
// helpers -- ever sends) is echoed back as a callback wrapper. Anything
// else (missing, or containing characters that could break out of a
// <script> response) falls back to plain JSON instead of being
// concatenated into the response unescaped.
function safeCallback_(callback) {
  const cb = String(callback || '');
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(cb) ? cb : null;
}

// Single place building every JSONP/JSON response. Replaces the old
// per-call-site `callback + '(' + json + ')'` concatenation, which had
// no callback validation (injection risk) and, at most call sites, no
// missing-callback guard either (silently returned invalid `undefined(...)`
// JavaScript when a caller forgot ?callback=).
function respond_(payload, callback) {
  const json = JSON.stringify(payload);
  const cb = safeCallback_(callback);
  if (cb) {
    return ContentService.createTextOutput(cb + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// Normalizes a Sheets cell into a real boolean regardless of whether it
// was ever written as 1, '1', true, or (an untouched/legacy cell) '' --
// the old `=== 1` checks scattered across shared/paused/loop only ever
// matched the exact numeric case.
function asBoolean_(value) {
  return value === 1 || value === '1' || value === true || value === 'true';
}

// ════════════════════════════════════════════════════════════════
// Agent-token auth: REMOVED (was stage 2/3 of the backend hardening
// pass -- an AgentAuth sheet + a per-Agent secret token, checked here
// on every player-owned write). Decided against keeping it, after
// actually weighing what it bought: the only thing it ever protected
// against was one player editing another's notes/medical log/AAR --
// there's no real personal data in this app to leak (player_name, a
// first name, is the one real-world field, and it's already visible to
// the Handler elsewhere regardless -- see doLookup()'s own comment).
// Against that near-zero stake, the token system's own design cost was
// real: the only claim mechanism that could ever work with this app's
// fire-and-forget `no-cors` writes was "whoever presents a token for a
// not-yet-claimed Agent Code first, wins" -- not actually authentication,
// just a race with a confusing recovery flow (a Handler mediated
// "Reset Token" hand-off, since removed) bolted on top. Properly closing
// that race would have meant switching this app's single most-used
// write (brief submission) off `no-cors` so a server-minted token could
// be read back -- a real transport change to a live, working submission
// path, for a security property this app doesn't actually need. Kept
// as a no-op (rather than deleted at every one of its ~10 call sites)
// so re-enabling it later, if the campaign's risk profile ever changes,
// is a one-line revert here instead of re-threading auth through every
// action again.
// ════════════════════════════════════════════════════════════════
function requireAgentToken_(data) {
  return null;
}

// Per-Agent rate limit for the two AI actions (generate_prompt calls
// Anthropic, generate_plate_image calls Gemini -- both paid, external
// APIs). A valid Agent token only proves who's asking, not that they
// haven't leaked/shared it -- without this, a compromised token could
// run up real API costs with unlimited requests. CacheService counter,
// same reasoning as every other short-lived cache in this file: it
// already expires on its own, no sheet or cleanup job to maintain.
// Simple fixed-window counter (not sliding) -- proportionate to this
// campaign's actual scale (a handful of players), not meant to survive
// a determined attacker, just to cap accidental/leaked-token cost.
function checkRateLimit_(agentCode, bucket, maxCalls, windowSeconds) {
  const cache = CacheService.getScriptCache();
  const key = 'rl_' + bucket + '_' + String(agentCode || '').trim().toUpperCase();
  const count = Number(cache.get(key)) || 0;
  if (count >= maxCalls) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Rate limit reached for this Agent -- please wait a few minutes and try again.' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  cache.put(key, String(count + 1), windowSeconds);
  return null;
}

// The Firebase Web API key -- public by design (every client file in
// this app already ships it inline in FIREBASE_CONFIG, same value),
// not a secret needing Script Property setup. Used only to verify a
// Handler ID token via Identity Toolkit's accounts:lookup REST
// endpoint below -- the Apps Script equivalent of what the Admin SDK's
// verifyIdToken() would do, since Apps Script has no way to run the
// Admin SDK itself.
const FIREBASE_WEB_API_KEY_ = 'AIzaSyBiFBvgmrjtacxXvh7FHa9a28BbwV0LnDQ';

// Auth unification (single login, right after Clearance): the Handler
// password itself is now ONLY ever checked by the handlerLogin Cloud
// Function (functions/index.js) -- Code.gs never sees the raw password
// at all anymore, and doesn't need its own HANDLER_PASSWORD Script
// Property. What every remaining Handler-gated Apps Script action gets
// instead is the Firebase ID token that sign-in produces, carrying the
// handler:true custom claim -- the SAME credential Firestore's own
// security rules already check via isHandler(). One login, one
// credential, checked two different ways only because Apps Script and
// Firestore rules are two different runtimes, not because there are
// two systems to keep in sync anymore.
//
// accounts:lookup returns the signed-in user's record (including
// customAttributes, a JSON string of custom claims) for a valid,
// unexpired ID token, or an error for an invalid/expired one -- no
// local JWT/RSA verification needed.
function verifyHandlerIdToken_(idToken) {
  if (!idToken) return false;
  try {
    const resp = UrlFetchApp.fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_API_KEY_,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ idToken: idToken }),
        muteHttpExceptions: true
      }
    );
    if (resp.getResponseCode() !== 200) return false;
    const body = JSON.parse(resp.getContentText());
    const user = body.users && body.users[0];
    if (!user) return false;
    const claims = user.customAttributes ? JSON.parse(user.customAttributes) : {};
    return claims.handler === true;
  } catch (e) {
    return false;
  }
}

// Checks data.id_token (POST body) or params.id_token (GET query
// string, JSONP) against verifyHandlerIdToken_() above -- one function
// for both call shapes, since the only difference is how the error
// needs to be delivered: a GET/JSONP caller needs respond_()'s
// callback wrapping (a bare JSON body handed to a <script src> tag is
// an invalid JS statement and fails silently), a POST caller gets a
// plain ContentService response. Pass the params/data object's own
// .callback through explicitly for the GET path.
function requireHandlerAuth_(paramsOrData) {
  if (verifyHandlerIdToken_(paramsOrData && paramsOrData.id_token)) return null;
  const payload = { status: 'ERROR', message: 'invalid or expired Handler session -- sign in again' };
  const callback = paramsOrData && paramsOrData.callback;
  if (callback) return respond_(payload, callback);
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

// A handful of player-owned writes (e.g. save_character) are ALSO
// legitimately editable directly by the Handler -- A-Cell's Sheet tab
// lets the Handler correct any Agent's Player Name inline, which has
// no way to carry that Agent's own token since the Handler isn't that
// player. Either credential is accepted: the Handler ID token (checked
// first, but only when the caller actually sent one, so a normal
// player request with no id_token field at all goes straight to the
// token check instead of failing on a Handler check it never claimed
// to pass) or the Agent's own token.
function requireAgentOrHandlerAuth_(data) {
  if (data && data.id_token) {
    const handlerErr = requireHandlerAuth_(data);
    if (!handlerErr) return null;
    return handlerErr;
  }
  return requireAgentToken_(data);
}

// ── Shared header-lookup helpers (this round's hygiene pass). Most
// functions below used to repeat `headers.indexOf('X')` per column
// with no consistent guard for a missing one -- headerMap_() builds
// {columnName: index} once, requireColumns_() checks a required set
// against it up front and fails with a clear message instead of a
// write silently targeting column -1 (or, in most cases, getRange()
// just throwing partway through a multi-cell write). Not retrofitted
// onto every function in the file -- only ones touched in this round,
// or that had a real unguarded gap; already-correct read-only listing
// functions are left as they were to avoid churn for no behavior
// change. ──
function headerMap_(headers) {
  const map = {};
  (headers || []).forEach(function (h, i) { if (h) map[h] = i; });
  return map;
}

function requireColumns_(map, names) {
  const missing = names.filter(function (n) { return !(n in map); });
  if (missing.length) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'sheet missing column(s): ' + missing.join(', ') }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return null;
}

// ════════════════════════════════════════════════════════════════
// Firestore dual-write bridge (Firebase migration, Phase 1) --
// ADDITIVE ONLY. Every function below is called from existing write
// paths purely to keep a Firestore mirror live-current alongside the
// Sheet, which stays the write path of record until each collection's
// own cutover phase. Never allowed to affect the Sheet write it's
// piggybacking on: firestoreDualWrite_/firestoreDualPatch_/
// firestoreDualDelete_ all catch and log-but-swallow their own errors,
// so a Firestore/network hiccup can never surface as a failed save to
// a player. No-ops entirely (silently) until both Script Properties
// below are set -- see docs/firebase-migration/README.md for setup.
// ════════════════════════════════════════════════════════════════

const FIRESTORE_PROJECT_ID_PROPERTY = 'FIRESTORE_PROJECT_ID';
const FIRESTORE_SERVICE_ACCOUNT_PROPERTY = 'FIRESTORE_SERVICE_ACCOUNT_JSON';

function firestoreDualWriteEnabled_() {
  const props = PropertiesService.getScriptProperties();
  return !!(props.getProperty(FIRESTORE_PROJECT_ID_PROPERTY) && props.getProperty(FIRESTORE_SERVICE_ACCOUNT_PROPERTY));
}

// Exchanges the service-account key stored in Script Properties for a
// short-lived Firestore OAuth2 access token (self-signed JWT ->
// oauth2.googleapis.com/token, the same flow the Sheets/Firestore
// client libraries do internally) -- Apps Script has no built-in way
// to authenticate to a DIFFERENT GCP project's APIs, since
// ScriptApp.getOAuthToken() only ever covers this script's own
// project. Cached a few minutes under the token's real 1h expiry so
// this round-trip doesn't happen on every single dual-write call.
function getFirestoreAccessToken_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('firestore_access_token');
  if (cached) return cached;

  const saJson = PropertiesService.getScriptProperties().getProperty(FIRESTORE_SERVICE_ACCOUNT_PROPERTY);
  if (!saJson) return null;
  const sa = JSON.parse(saJson);

  const now = Math.floor(Date.now() / 1000);
  const toBase64Url = function (obj) { return Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, ''); };
  const unsigned = toBase64Url({ alg: 'RS256', typ: 'JWT' }) + '.' + toBase64Url({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  });
  const signatureBytes = Utilities.computeRsaSha256Signature(unsigned, sa.private_key);
  const jwt = unsigned + '.' + Utilities.base64EncodeWebSafe(signatureBytes).replace(/=+$/, '');

  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    contentType: 'application/x-www-form-urlencoded',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt },
    muteHttpExceptions: true
  });
  const body = JSON.parse(resp.getContentText());
  if (!body.access_token) throw new Error('Firestore token exchange failed: ' + resp.getContentText());
  cache.put('firestore_access_token', body.access_token, 3000); // just under the real 1h expiry
  return body.access_token;
}

// Converts a plain JS value into the Firestore REST API's typed-value
// wrapper shape ({stringValue:...}, {arrayValue:{values:[...]}}, etc).
function toFirestoreValue_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  // Sheets hands dates back as Date objects (it silently converts an ISO
  // string written into a cell, e.g. Characters' Updated At). A Date has
  // no enumerable own keys, so the object branch below turned every one
  // into an EMPTY map in Firestore. Store it the way every JSON reply
  // from this file already showed it to the pages: an ISO string.
  if (v instanceof Date) return { stringValue: isNaN(v.getTime()) ? '' : v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFirestoreValue_) } };
  if (typeof v === 'object') {
    const fields = {};
    Object.keys(v).forEach(function (k) { fields[k] = toFirestoreValue_(v[k]); });
    return { mapValue: { fields: fields } };
  }
  return { stringValue: String(v) };
}

// docId is normally a single flat id (encoded whole), but a caller
// addressing a subcollection doc (e.g. Notes' cells/{cellId}/notes/{blockId})
// passes one with literal '/' path separators -- encoding the whole
// thing as one blob would turn those into %2F and address the wrong
// (nonexistent) document, so each path segment is encoded on its own.
function firestoreDocUrl_(collectionName, docId) {
  const projectId = PropertiesService.getScriptProperties().getProperty(FIRESTORE_PROJECT_ID_PROPERTY);
  const encodedId = String(docId).split('/').map(encodeURIComponent).join('/');
  return 'https://firestore.googleapis.com/v1/projects/' + projectId +
    '/databases/(default)/documents/' + collectionName + '/' + encodedId;
}

// Full-document upsert (PATCH with no updateMask replaces the whole
// document) -- matches the one-time mirror script's own
// set({merge:false}) semantics. Use this when the caller already has
// every field the document should end up with (saveCharacter, the
// brief-submission upsert, restoreCharacter).
// muteHttpExceptions:true means a non-2xx response (bad field value,
// expired/invalid token, wrong project) never throws -- it just comes
// back as an ordinary response object nothing was reading, so a dual
// write could fail on every single call and nothing would ever say so,
// not even in this project's own Executions log, directly contradicting
// this section's "log-but-swallow" design intent above. Never let a
// Firestore hiccup fail the player's actual save (still true, still the
// whole point of the try/catch), but a bad response code IS worth
// logging same as a thrown exception is.
function logFirestoreDualWriteFailure_(fn, collectionName, docId, resp) {
  const code = resp.getResponseCode();
  if (code >= 200 && code < 300) return;
  console.error(fn + ' failed for ' + collectionName + '/' + docId + ': HTTP ' + code + ' -- ' + resp.getContentText());
}

function firestoreDualWrite_(collectionName, docId, dataObj) {
  if (!firestoreDualWriteEnabled_()) return;
  try {
    const token = getFirestoreAccessToken_();
    if (!token) return;
    const fields = {};
    Object.keys(dataObj).forEach(function (k) { fields[k] = toFirestoreValue_(dataObj[k]); });
    const resp = UrlFetchApp.fetch(firestoreDocUrl_(collectionName, docId), {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ fields: fields }),
      muteHttpExceptions: true
    });
    logFirestoreDualWriteFailure_('firestoreDualWrite_', collectionName, docId, resp);
  } catch (err) {
    console.error('firestoreDualWrite_ failed for ' + collectionName + '/' + docId + ': ' + err.message);
  }
}

// Partial-field update (PATCH with an explicit updateMask touches only
// the named fields, leaving every other field on the document alone).
// Use this when the caller is only changing one or two columns and
// must NOT clobber the rest of the document (updateCharacterField).
function firestoreDualPatch_(collectionName, docId, dataObj) {
  if (!firestoreDualWriteEnabled_()) return;
  try {
    const token = getFirestoreAccessToken_();
    if (!token) return;
    const fields = {};
    const maskParams = Object.keys(dataObj).map(function (k) {
      fields[k] = toFirestoreValue_(dataObj[k]);
      return 'updateMask.fieldPaths=' + encodeURIComponent(k);
    }).join('&');
    const resp = UrlFetchApp.fetch(firestoreDocUrl_(collectionName, docId) + '?' + maskParams, {
      method: 'patch',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ fields: fields }),
      muteHttpExceptions: true
    });
    logFirestoreDualWriteFailure_('firestoreDualPatch_', collectionName, docId, resp);
  } catch (err) {
    console.error('firestoreDualPatch_ failed for ' + collectionName + '/' + docId + ': ' + err.message);
  }
}

function firestoreDualDelete_(collectionName, docId) {
  if (!firestoreDualWriteEnabled_()) return;
  try {
    const token = getFirestoreAccessToken_();
    if (!token) return;
    const resp = UrlFetchApp.fetch(firestoreDocUrl_(collectionName, docId), {
      method: 'delete',
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true
    });
    logFirestoreDualWriteFailure_('firestoreDualDelete_', collectionName, docId, resp);
  } catch (err) {
    console.error('firestoreDualDelete_ failed for ' + collectionName + '/' + docId + ': ' + err.message);
  }
}

// Builds a {normalized_header: value} object from a Sheets header row +
// one data row -- same snake_case normalization tools/firestore-mirror/
// mirror.js uses, so a row read back off Characters/Briefs (e.g. inside
// restoreCharacter()) can be dual-written with the exact same field
// names the mirror script and the rest of this bridge already use.
// Drops a trailing "Deleted At" column (not part of the live schema).
function rowToFirestoreFields_(headers, row) {
  const out = {};
  headers.forEach(function (h, i) {
    if (!h || h === 'Deleted At') return;
    const key = String(h).trim().toLowerCase().replace(/\s+/g, '_');
    out[key] = row[i] !== undefined ? row[i] : '';
  });
  return out;
}

function doGet(e) {
  // e is undefined if this is run manually from the Apps Script editor
  // (the "Run" button) instead of a real web request -- guard so that
  // doesn't show up as a false "Failed" execution.
  e = e || {};
  e.parameter = e.parameter || {};
  const callback = e.parameter && e.parameter.callback;

  // ── Image proxy (data URI approach) ─────────────────────────
  // ?action=imgdata&id=FILE_ID&callback=CALLBACK
  // Returns JSONP with base64 data URI so portal can set img.src
  if (e.parameter && e.parameter.action === 'imgdata' && e.parameter.id) {
    try {
      const file = DriveApp.getFileById(e.parameter.id);
      const blob = file.getBlob();
      const mimeType = blob.getContentType();
      const base64 = Utilities.base64Encode(blob.getBytes());
      const dataUri = 'data:' + mimeType + ';base64,' + base64;
      return respond_({ status: 'OK', dataUri: dataUri }, e.parameter.callback);
    } catch(err) {
      return respond_({ status: 'ERROR', message: err.message }, e.parameter.callback);
    }
  }

  // ── Character cloud load ─────────────────────────────────────
  // ?action=load_character&code=AGENT-CODE&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'load_character' && e.parameter.code) {
    const result = doLookupCharacter(e.parameter.code);
    return respond_(JSON.parse(result.getContent()), e.parameter.callback);
  }

  // ── A-Cell: every saved character, for Play/Cells/Sheet/Admin ──
  // ?action=list_characters&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_characters') {
    const authErr = requireHandlerAuth_(e.parameter);
    if (authErr) return authErr;
    return listCharacters(callback);
  }

  // ── A-Cell: every Cell group, for the Cells tab ───────────────
  // Deliberately unauthenticated, same reasoning as doLookup() above:
  // Notes' cell-membership auto-detection (finding which Cell an Agent
  // belongs to, so it can offer that Cell's shared feed without the
  // player having to pick it manually) depends on this being readable
  // without a Handler session. Narrowing it to Handler-only would break
  // that for every player, to protect data that isn't sensitive in the
  // first place -- Cell names, Handler names, and Agent Codes, no real
  // PII. Considered and rejected; not an oversight.
  // ?action=list_cells&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_cells') {
    return listCells(callback);
  }

  // ── Player Notes: a Cell's shared/private note blocks, filtered for
  // the requesting Agent. agent_code here is the requester (used only
  // to decide what's visible), not a filter on which cell's data is
  // read. Gated by the Agent's own token -- agent_code was otherwise a
  // spoofable requester parameter: sending someone else's code would
  // have returned THEIR private blocks, not just shared ones. ──
  // ?action=list_cell_notes&cell_id=ID&agent_code=CODE&token=TOKEN&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_cell_notes') {
    const authErr = requireAgentToken_(e.parameter);
    if (authErr) return authErr;
    return listCellNotes(e.parameter.cell_id, e.parameter.agent_code, callback);
  }

  // ── A-Cell Admin: every soft-deleted Agent, for Recently Deleted ──
  // ?action=list_deleted_characters&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_deleted_characters') {
    const authErr = requireHandlerAuth_(e.parameter);
    if (authErr) return authErr;
    return listDeletedCharacters(callback);
  }

  // ── A-Cell Admin: every Agent that has an Agent File / Profiling
  // brief but no character sheet yet -- list_characters above only ever
  // sees the Characters sheet, so these were invisible to Admin's
  // delete list (and to Recently Deleted -- see listDeletedCharacters())
  // with no way to clean up a duplicate/test entry short of editing the
  // Delta Green Briefs sheet by hand. ──
  // ?action=list_agent_file_only&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_agent_file_only') {
    const authErr = requireHandlerAuth_(e.parameter);
    if (authErr) return authErr;
    return listAgentFileOnly(callback);
  }

  // ── A-Cell Evidence Locker + the player-facing Agent Hub: every
  // filed evidence item (formerly "Handouts"). Two-tier like
  // listCellNotes(): a valid Handler session sees everything --
  // including still-unreleased items and each item's full
  // restricted_to list -- for the management UI in A-Cell; anyone
  // else (a player, via Notes or agent-hub.html, agent_code only, no
  // session) sees only items that are actually released and visible
  // to that specific Agent Code. Deliberately still reachable with no
  // auth at all when no agent_code is sent either (matches
  // list_cells/doLookup's existing reasoning -- see their own
  // comments), it just then only returns already-released,
  // unrestricted items. ──
  // ?action=list_evidence&agent_code=CODE&id_token=FIREBASE_ID_TOKEN&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_evidence') {
    return listEvidence(e.parameter, callback);
  }

  // ── A-Cell Evidence Locker: every Operation (folder) filed under a
  // Cell. Same openness as list_cells/list_evidence -- Operation names
  // aren't sensitive, and Notes/agent-hub need to show folder names to
  // players without a Handler session. ──
  // ?action=list_operations&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_operations') {
    return listOperations(callback);
  }

  // get_now_playing removed -- a-cell.html's Now Playing panel reads
  // radio/{channel} via a live Firestore listener now (see
  // startNowPlayingListener_ in a-cell.html; table-radio.js's player
  // widget already did). getNowPlaying() went with it.

  // ── Table Radio: saved playlist for a channel ─────────────────
  // ?action=get_playlist&channel=CH&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'get_playlist') {
    return getPlaylist(e.parameter.channel, callback);
  }

  // ── A-Cell Music: every uploaded Track Library mp3 ─────────────
  // ?action=list_tracks&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_tracks') {
    return listTracks(callback);
  }

  // ── Agent Hub: a player's private notes on Handouts. Gated by the
  // Agent's own token -- agent_code was otherwise a spoofable requester
  // parameter, same issue as list_cell_notes above. ──
  // ?action=list_handout_notes&agent_code=CODE&token=TOKEN&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'list_handout_notes') {
    const authErr = requireAgentToken_(e.parameter);
    if (authErr) return authErr;
    return listHandoutNotes(e.parameter.agent_code, callback);
  }

  // ── Cover Identity: find every Agent (character sheet and/or Agent
  // File) belonging to a real-world player by name. Case-insensitive,
  // trimmed exact match -- no auth/PIN, deliberately: a bare name
  // lookup for now, with real access control tracked as its own
  // separate, later piece of work rather than bundled into this. ──
  // ?action=find_by_player_name&name=NAME&callback=CALLBACK
  if (e.parameter && e.parameter.action === 'find_by_player_name') {
    return findByPlayerName(e.parameter.name, callback);
  }

  // ── Agent lookup ─────────────────────────────────────────────
  if (e.parameter && e.parameter.code) {
    const result = doLookup(e.parameter.code);
    return respond_(JSON.parse(result.getContent()), e.parameter.callback);
  }

  return ContentService
    .createTextOutput('Delta Green Brief Collector is running.')
    .setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    let rawData = '';
    if (e.postData && e.postData.contents) rawData = e.postData.contents;
    else if (e.parameter) rawData = JSON.stringify(e.parameter);

    const data = JSON.parse(rawData);

    if (data.action === 'update_medical' || data.action === 'update_aar' || data.action === 'update_field') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      return updateAgentField(data);
    }

    if (data.action === 'save_plate') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      return savePlateImage(data);
    }

    // Agent File: AI-drafted appearance prompt (Face Plate / Outfit Plate /
    // surveillance / post-injury), via Claude on the server so the API key
    // never touches the browser. See generateAppearancePrompt() below.
    if (data.action === 'generate_prompt') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      const rateErr = checkRateLimit_(data.agent_code, 'prompt', 10, 600);
      if (rateErr) return rateErr;
      return generateAppearancePrompt(data);
    }

    // Agent File: actually render a Face/Outfit Plate image from a
    // (previously drafted) prompt, via Gemini on the server. Returns the
    // image back to the client rather than saving it directly, so the
    // client can reuse the existing save_plate action unchanged -- one
    // Drive-upload/Sheet-write code path for both a manual upload and a
    // generated image. See generatePlateImage() below.
    if (data.action === 'generate_plate_image') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      const rateErr = checkRateLimit_(data.agent_code, 'plate_image', 3, 600);
      if (rateErr) return rateErr;
      return generatePlateImage(data);
    }

    // Either credential works here -- the Agent's own token (the normal
    // case, stats/cloud-sync.js saving the player's own sheet) or the
    // Handler password (A-Cell's Sheet tab editing any Agent's Player
    // Name field directly). See requireAgentOrHandlerAuth_().
    if (data.action === 'save_character') {
      const authErr = requireAgentOrHandlerAuth_(data);
      if (authErr) return authErr;
      return saveCharacter(data);
    }

    // A-Cell Sheet tab: a single targeted column write on one Agent's
    // Characters row (Player Name; handler/operation are unused legacy
    // fields kept for backward compatibility -- see updateCharacterField()).
    if (data.action === 'update_character_field') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return updateCharacterField(data.agent_code, data.field, data.value);
    }

    // A-Cell: create a new Cell group.
    if (data.action === 'create_cell') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return createCell(data.name, data.handler);
    }

    // A-Cell: overwrite a Cell's full member list (add/remove).
    if (data.action === 'update_cell_members') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return updateCellMembers(data.cell_id, data.member_codes);
    }

    // A-Cell: delete a Cell grouping (its Agents stay on file).
    if (data.action === 'delete_cell') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return deleteCell(data.cell_id);
    }

    // save_note_block/delete_note_block removed -- notes/notes.js writes
    // note block CONTENT straight to Firestore now (see
    // saveNoteBlockFirestore_()/deleteNoteBlockFirestore_() there),
    // gated by firestore.rules' own ownership check instead of
    // requireAgentToken_() + saveNoteBlock()'s/deleteNoteBlock()'s own
    // "not your block" check. migrateSoloNotesToCell_() (called from
    // updateCellMembers() when a Handler assigns a solo Agent to a real
    // Cell) still writes CellNotes + dual-writes Firestore directly,
    // unaffected -- it's server-side-only and never dispatched here.

    // Player Notes: save an Agent's chosen color/handwriting font.
    if (data.action === 'save_agent_identity') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      const out = saveAgentIdentity(data);
      // v97 interim mirror: pages read agent_identity/{code} once they
      // switch to Firestore; keeps it current until then.
      const idCode = String(data.agent_code || '').trim().toUpperCase();
      if (idCode) firestoreDualWrite_('agent_identity', idCode, { agent_code: idCode, color: data.color || '', font: data.font || '', updated_at: Date.now() });
      return out;
    }

    // A-Cell Music: set a Cell's usual Table Radio channel ("Cue For Cell").
    if (data.action === 'set_cell_channel') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return setCellChannel(data.cell_id, data.channel);
    }

    // A-Cell Evidence Locker: create/edit/delete a filed evidence item
    // (formerly "Handouts" -- create_handout/update_handout/
    // delete_handout renamed to match; this app's client+backend are
    // always redeployed together, so no back-compat alias is needed).
    if (data.action === 'create_evidence') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return createEvidence(data);
    }
    if (data.action === 'update_evidence') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return updateEvidence(data);
    }
    if (data.action === 'delete_evidence') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return deleteEvidence(data.evidence_id);
    }

    // A-Cell Evidence Locker: create/rename/delete an Operation
    // (folder). One Cell per Operation -- see getOrCreateOperationsSheet()'s
    // own comment for why.
    if (data.action === 'create_operation') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return createOperation(data);
    }
    if (data.action === 'update_operation') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return updateOperation(data);
    }
    if (data.action === 'delete_operation') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return deleteOperation(data.operation_id);
    }

    // A-Cell Evidence Locker: an Agent opened a piece of evidence --
    // clears their own "unseen" flag for it. Deliberately unauthenticated,
    // same reasoning as every other player-owned write in this app
    // (Agent-token auth was removed entirely earlier this project --
    // see requireAgentToken_()'s own comment): the only thing at stake
    // is a cosmetic unseen dot, not real data.
    if (data.action === 'mark_evidence_seen') {
      const out = markEvidenceSeen(data.agent_code, data.evidence_id);
      const seenCode = String(data.agent_code || '').trim().toUpperCase();
      const seenEv = String(data.evidence_id || '').trim();
      if (seenCode && seenEv) firestoreDualWrite_('evidence_seen', seenCode + '_' + seenEv, { agent_code: seenCode, evidence_id: seenEv, seen_at: Date.now() });
      return out;
    }

    // Client-side JS-error telemetry (assets/js-error-banner.js on
    // every page) -- deliberately unauthenticated and best-effort,
    // same reasoning as mark_evidence_seen above: nothing sensitive is
    // at stake, and this specifically needs to keep working even when
    // everything ELSE on the page (including Firebase) has failed, so
    // it can't depend on any auth path that might itself be broken.
    if (data.action === 'log_client_error') {
      return logClientError(data);
    }

    // A-Cell Admin: soft-delete an Agent (archives Characters + Briefs
    // rows so they can be restored, rather than removing them).
    if (data.action === 'delete_character') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      const out = deleteCharacter(data.agent_code);
      mirrorDeletedAgent_(data.agent_code);
      return out;
    }

    // A-Cell Admin: undo a soft-delete.
    if (data.action === 'restore_character') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      const out = restoreCharacter(data.agent_code);
      if (data.agent_code) firestoreDualDelete_('deleted_agents', data.agent_code);
      return out;
    }

    // set_now_playing/pause_now_playing/resume_now_playing/
    // seek_now_playing/set_now_playing_loop/set_track_volume/
    // set_ambient_volume (main-track transport + broadcast-wide mix)
    // removed -- a-cell.html's Now Playing panel writes these straight
    // to Firestore now too, same as the ambient/stinger soundboard and
    // its Active Sounds panel above (see BUGFIXES.md's Radio
    // main-track entry). setNowPlaying/pauseNowPlaying/
    // resumeNowPlaying/seekNowPlaying_/setNowPlayingLoop_/
    // setChannelVolume_ went with them, since nothing else called them.

    // Table Radio: Handler saves the playlist for a channel.
    if (data.action === 'save_playlist') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      const out = savePlaylist(data.channel, data.playlist_json);
      const plCh = String(data.channel || '').trim().toLowerCase();
      if (plCh) firestoreDualWrite_('playlists', plCh, { channel: plCh, playlist: migrationParseJsonArray_(data.playlist_json), updated_at: Date.now() });
      return out;
    }

    // A-Cell Music: upload/delete a Track Library mp3.
    if (data.action === 'upload_track') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return uploadTrack(data);
    }
    if (data.action === 'delete_track') {
      const authErr = requireHandlerAuth_(data);
      if (authErr) return authErr;
      return deleteTrack(data.track_id);
    }

    // Agent Hub: save a player's private note on a Handout.
    if (data.action === 'save_handout_note') {
      const authErr = requireAgentToken_(data);
      if (authErr) return authErr;
      const out = saveHandoutNote(data);
      const hnCode = String(data.agent_code || '').trim().toUpperCase();
      if (hnCode && data.handout_id) firestoreDualWrite_('handout_notes', hnCode + '_' + data.handout_id, { agent_code: hnCode, handout_id: String(data.handout_id), note: data.note || '', updated_at: Date.now() });
      return out;
    }

    // New agent submission -- also handles a returning Agent's "Update
    // Brief" resubmission. Upsert by agent_code: an existing row is
    // overwritten in place rather than appended alongside a duplicate.
    // Before this, EVERY resubmission appended a fresh row, and
    // doLookup()/doGet() both return the FIRST row matching a code --
    // so a corrected/completed resubmission was silently invisible,
    // permanently shadowed by whatever row for that code existed first.
    // (This is very likely why "the Agent File still won't open even
    // though Profiling was resubmitted" reports happen: the fix landed
    // in a row nobody ever reads back.)
    const ss = getOrCreateSheet();
    const sheet = ss.getSheetByName(SHEET_NAME);

    // Locked: several players submitting/resubmitting Profiling briefs
    // within the same couple of seconds during a live session is exactly
    // when an unlocked scan-then-write can race.
    return withScriptLock(function () {
      const existingValues = sheet.getDataRange().getValues();
      const existingHeaders = existingValues[0];
      const codeCol = existingHeaders.indexOf('Agent Code');
      const refImageLinkCol = existingHeaders.indexOf('Ref Image Link');

      // Brand-new Agent: generate the code inside the lock, against the
      // same row scan used for the upsert check below, and retry on a
      // collision rather than trusting Math.random() alone -- previously
      // generated entirely outside the lock, so a colliding fresh code
      // would have silently upserted into a stranger's existing row.
      let agentCode = data.agent_code;
      if (!agentCode && codeCol !== -1) {
        const existingCodes = {};
        for (let i = 1; i < existingValues.length; i++) {
          if (existingValues[i][codeCol]) existingCodes[existingValues[i][codeCol]] = true;
        }
        do {
          agentCode = generateAgentCode(data.char_name);
        } while (existingCodes[agentCode]);
      } else if (!agentCode) {
        agentCode = generateAgentCode(data.char_name);
      }

      let existingRowIndex = -1;
      if (codeCol !== -1) {
        for (let i = 1; i < existingValues.length; i++) {
          if (existingValues[i][codeCol] === agentCode) { existingRowIndex = i; break; }
        }
      }

      let imageLink = '';
      if (data.ref_storage_url) {
        // Phase 4 (Firebase Storage): the client already uploaded the
        // photo directly to Storage (see dg-agent-portal.html's
        // ensureAgentSignedIn()) and just needs the resulting URL
        // recorded -- no Drive Blob upload for this path at all.
        imageLink = data.ref_storage_url;
      } else if (data.ref_image_base64 && data.ref_image_name) {
        // This whole submission is a fire-and-forget POST the client
        // never reads a response from -- a failed upload here shouldn't
        // fail the ENTIRE brief (medical log, appearance, everything
        // else typed in) just because the reference photo didn't make
        // it to Drive, so this is caught and simply leaves imageLink
        // blank rather than letting saveImageToDrive()'s exception blow
        // up the whole submission (or, as before, silently store its
        // error message as if it were a real Drive link).
        try {
          imageLink = saveImageToDrive(data.ref_image_base64, data.ref_image_name, data.char_name);
        } catch (err) { imageLink = ''; }
      } else if (existingRowIndex !== -1 && refImageLinkCol !== -1) {
        // Resubmitting without picking a new file (the normal case --
        // <input type=file> can't be pre-filled from a previous session,
        // so it's empty on every resubmit unless the player deliberately
        // re-attaches) keeps whatever reference image was already on file
        // instead of wiping it out.
        imageLink = existingValues[existingRowIndex][refImageLinkCol] || '';
      }

      // Resolved by real column NAME against this sheet's actual current
      // header row (already reconciled by ensureBriefsColumns() inside
      // getOrCreateSheet() above), not by COLUMNS' own array position --
      // see ensureBriefsColumns()'s comment for why a blind positional
      // write silently corrupted whichever field ended up misaligned
      // (Player Name included) the moment this sheet's real column
      // order ever drifted from COLUMNS' declared order.
      const valueFor = col => {
        if (col === 'agent_code') return agentCode;
        if (col === 'ref_image_link') return imageLink;
        if (col === 'ref_image_base64') return '';
        return data[col] || '';
      };

      if (existingRowIndex !== -1) {
        // Starts from the row's own current values so any column this
        // codebase doesn't track (e.g. a Handler's own manually added
        // note column) survives a resubmission untouched, instead of
        // being blanked out just because it isn't in COLUMNS.
        const row = existingValues[existingRowIndex].slice();
        // v96: only the columns this submission actually carries. The
        // Profiling form sends its own fields and nothing else, so
        // writing valueFor(col) -- '' for anything absent -- to EVERY
        // column blanked the Agent's eras, every era's Face/Outfit Plate
        // and prompts, the Active Era, the medical/AAR logs and the
        // Profession the first time a player edited their Profiling
        // ("Update Brief") after building their Agent File.
        const firestoreFields = {};
        COLUMNS.forEach(col => {
          const idx = existingHeaders.indexOf(briefsHeaderNameFor_(col));
          const sent = col === 'agent_code' || col === 'ref_image_link' || col === 'ref_image_base64'
            || Object.prototype.hasOwnProperty.call(data, col);
          if (idx !== -1 && sent) row[idx] = valueFor(col);
          firestoreFields[col] = idx !== -1 ? row[idx] : (sent ? valueFor(col) : '');
        });
        sheet.getRange(existingRowIndex + 1, 1, 1, row.length).setValues([row]);
        // v97: the whole row, keyed the way runFullMigrationToFirestoreNow()
        // keys it (header lowercased), so this full-document write can't
        // drop a field the migration copied (firestoreFields only ever
        // carried COLUMNS).
        firestoreDualWrite_('briefs', agentCode, Object.assign(firestoreFields, briefDocFromRow_(existingHeaders, row)));
      } else {
        const row = new Array(existingHeaders.length).fill('');
        COLUMNS.forEach(col => {
          const idx = existingHeaders.indexOf(briefsHeaderNameFor_(col));
          if (idx !== -1) row[idx] = valueFor(col);
        });
        sheet.appendRow(row);
        const firestoreFields = {};
        COLUMNS.forEach(col => { firestoreFields[col] = valueFor(col); });
        firestoreDualWrite_('briefs', agentCode, Object.assign(firestoreFields, briefDocFromRow_(existingHeaders, row)));
      }

      return ContentService
        .createTextOutput(JSON.stringify({ status: 'OK', agent_code: agentCode }))
        .setMimeType(ContentService.MimeType.JSON);
    });

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function updateAgentField(data) {
  try {
    const ss = getOrCreateSheet();
    const sheet = ss.getSheetByName(SHEET_NAME);
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0];
    const codeCol = headers.indexOf('Agent Code');

    const FIELD_MAP = {
      'medical_log':    'Medical Log',
      'aar_log':        'Aar Log',
      'active_eras':    'Active Eras',
      'banana_prompt':  'Banana Prompt',
      'face_plate_url': 'face_plate_url',
      'outfit_plate_url': 'outfit_plate_url',
      'mode0_prompt':   'mode0_prompt',
      'mode1_prompt':   'mode1_prompt',
      // Per-era Face/Outfit Plate images and prompts -- see COLUMNS'
      // own comment (era Plate/prompt data collision fix). Identity-
      // mapped like the flat columns above; savePlateImage()/
      // saveEraPrompt() send these as data.field verbatim.
      'era_90s_face_url': 'era_90s_face_url', 'era_90s_outfit_url': 'era_90s_outfit_url',
      'era_90s_mode0': 'era_90s_mode0', 'era_90s_mode1': 'era_90s_mode1',
      'era_00s_face_url': 'era_00s_face_url', 'era_00s_outfit_url': 'era_00s_outfit_url',
      'era_00s_mode0': 'era_00s_mode0', 'era_00s_mode1': 'era_00s_mode1',
      'era_10s_face_url': 'era_10s_face_url', 'era_10s_outfit_url': 'era_10s_outfit_url',
      'era_10s_mode0': 'era_10s_mode0', 'era_10s_mode1': 'era_10s_mode1',
      'era_20s_face_url': 'era_20s_face_url', 'era_20s_outfit_url': 'era_20s_outfit_url',
      'era_20s_mode0': 'era_20s_mode0', 'era_20s_mode1': 'era_20s_mode1',
      // Preview era toggle -- see COLUMNS' own comment.
      'campaign_era': 'campaign_era',
      'ref_image_link': 'Ref Image Link',
      // Cover Identity: explicit, even though the generic fallback below
      // (field.split('_').map(capitalize).join(' ')) already produces
      // the same 'Player Name' -- spelled out so it's not relying on
      // that fallback matching by coincidence if this map is ever
      // consulted elsewhere.
      'player_name':    'Player Name'
    };

    let fieldName;
    if (data.action === 'update_medical') fieldName = 'Medical Log';
    else if (data.action === 'update_aar') fieldName = 'Aar Log';
    else if (data.action === 'update_field') {
      // Explicit allowlist ONLY -- no fallback that derives a column
      // name from data.field. A valid Agent token only proves who's
      // asking, not that they should be able to target ANY column by
      // guessing/spelling its header (e.g. field: "submitted_at" or
      // "agent_code" used to resolve and silently overwrite those too).
      fieldName = FIELD_MAP[data.field];
      if (!fieldName) {
        return ContentService
          .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Field not allowed: ' + data.field }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    let fieldCol = headers.indexOf(fieldName);
    // v96: FIELD_MAP says 'campaign_era', but a Briefs sheet built by
    // ensureBriefsColumns()/getOrCreateSheet() names that column the
    // standard Title Case way ('Campaign Era') -- "Make Active Era" failed
    // with "column not found" there (silently: it's a no-cors POST).
    // Fall back to the name this file's own column-creation code uses.
    if (fieldCol === -1 && data.action === 'update_field') fieldCol = headers.indexOf(briefsHeaderNameFor_(data.field));

    if (fieldCol === -1) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: fieldName + ' column not found. Add it to the Sheet.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    for (let i = 1; i < rows.length; i++) {
      if (rows[i][codeCol] === data.agent_code) {
        const value = data.action === 'update_medical' ? data.medical_log
          : data.action === 'update_aar' ? data.aar_log
          : data.value;
        sheet.getRange(i + 1, fieldCol + 1).setValue(value);
        // v96: mirror to briefs/{code} too. Only full brief submissions
        // were ever dual-written, so a Face Plate (face_plate_url, era
        // Plates), Active Era, new era or prompt saved through here never
        // reached Firestore -- and Live Play's tracker photo
        // (stats/lp-tracker-photo.js) reads briefs/{code} from there.
        const fsKey = data.action === 'update_medical' ? 'medical_log'
          : data.action === 'update_aar' ? 'aar_log' : data.field;
        const fsPatch = {};
        fsPatch[fsKey] = value;
        if (fsKey === 'player_name') fsPatch.player_name_lc = String(value || '').trim().toLowerCase();
        firestoreDualPatch_('briefs', data.agent_code, fsPatch);
        return ContentService
          .createTextOutput(JSON.stringify({ status: 'OK' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'NOT_FOUND' }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// Returns the FULL Delta Green Briefs row for an Agent Code -- every
// column, unauthenticated, keyed only by ?code=XXXX-YYYY in the URL.
// Reviewed and left this way deliberately, not an oversight: this is
// the exact same "Agent Code = your key, no accounts" access model
// every other read in this app already uses (?load= on stats/index.html,
// Cover Identity, the whole Notes flow) -- the Agent Code itself is
// already the sole credential everywhere else, so gating this one read
// behind a further token would be inconsistent with the rest of the
// app, not more secure in any way that matters here. It also isn't
// exposing real personal data: every field on this sheet is fictional
// character content the player wrote for a tabletop game (medical log,
// AAR, appearance) -- player_name is the one real-world field, and it's
// already visible to the Handler elsewhere (A-Cell's Sheet/Admin tabs)
// regardless. Requiring auth here would break the core "load my Agent
// by typing/following my own code" flow this whole app is built around,
// for a privacy gain that doesn't match what's actually at stake.
function doLookup(code) {
  try {
    const ss = getOrCreateSheet();
    const sheet = ss.getSheetByName(SHEET_NAME);
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const codeCol = headers.indexOf('Agent Code');

    for (let i = 1; i < data.length; i++) {
      if (data[i][codeCol] === code) {
        const row = {};
        headers.forEach((h, idx) => {
          const key = h.toLowerCase().replace(/\s+/g, '_');
          row[key] = data[i][idx];
        });
        return ContentService
          .createTextOutput(JSON.stringify({ status: 'OK', data: row }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'NOT_FOUND' }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Character cloud save (Characters tab, upserted by agent_code) ──
// NOTE: this sheet's headers are Title Case ('Agent Code', 'Updated
// At', 'Character JSON', 'Player Name') -- the A-Cell functions below
// (listCharacters etc.) look up columns by these exact header strings,
// not by the snake_case keys used elsewhere in this file, so they stay
// in sync with what this function actually writes.

function getOrCreateCharactersSheet() {
  const ss = getOrCreateSheet(); // same spreadsheet file as the Briefs tab
  let sheet = ss.getSheetByName(CHARACTERS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CHARACTERS_SHEET_NAME);
    const headers = ['Agent Code', 'Updated At', 'Character JSON', 'Player Name'];
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#1a1a18');
    headerRange.setFontColor('#e8e2d4');
    headerRange.setFontWeight('bold');
    headerRange.setFontSize(10);
    sheet.setFrozenRows(1);
  } else {
    // Migration-safe: adds Player Name to a Characters sheet that
    // predates Cover Identity, so an existing deployment self-heals
    // instead of needing a manual one-time migration run -- same
    // pattern as getOrCreateCellsSheet()'s 'channel' column and
    // getOrCreateRadioSheet()'s track_kind/paused/paused_at/loop
    // columns further down this file. Gated behind a cache flag, also
    // matching getOrCreateRadioSheet()/ensureBriefsColumns() -- this
    // runs on nearly every request that touches character data, so
    // re-reading the header row and re-running indexOf on every single
    // call (rather than once per however long the cache lives) was an
    // avoidable chunk of load on a live session.
    const cache = CacheService.getScriptCache();
    if (cache.get('characters_columns_ensured') !== '1') {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      if (headers.indexOf('Player Name') === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue('Player Name');
      }
      cache.put('characters_columns_ensured', '1', 21600);
    }
  }
  return sheet;
}

function saveCharacter(data) {
  try {
    if (!data.agent_code) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'agent_code is required.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    const now = new Date().toISOString();
    const characterJson = typeof data.character_json === 'string'
      ? data.character_json
      : JSON.stringify(data.character_json || {});
    const playerName = data.player_name || '';

    // Locked: several players can save/import within the same couple of
    // seconds during a live session, and this is a scan-for-existing-row
    // then write -- without a lock, two concurrent saves for two
    // different (or, worse, the same) codes can interleave their scans
    // against a mid-write sheet.
    //
    // Real report, 2026-09-13: this runs on every single autosave --
    // every ~4s while ANYONE has a sheet open and is actively editing,
    // see stats/cloud-sync.js's SYNC_DEBOUNCE_MS -- and used to read the
    // ENTIRE Characters sheet (every OTHER character's full Character
    // JSON blob included) just to find one row by code, all while
    // holding this same script-wide lock. Any other locked write during
    // that window (another player's save, a delete, an evidence mark,
    // this app's own error telemetry) queued behind it, and enough
    // queueing hits withScriptLock()'s 10s timeout as "Server is busy"
    // -- even with only one real person online, since their own
    // browser's several concurrent requests can collide with each
    // other. Same fix shape as doLookupCharacter()'s own targeted
    // single-column scan below: read only the Agent Code column to find
    // the row, then touch only that row's own cells.
    const lockResult = withScriptLock(function () {
      const sheet = getOrCreateCharactersSheet();
      const lastRow = sheet.getLastRow();
      // Header-based lookups, not hardcoded column positions -- Player
      // Name was added after this sheet already had rows in production,
      // so writes here can't assume a fixed 3-column layout any more.
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const cols = headerMap_(headers);
      const codeCol = cols['Agent Code'];
      const updatedCol = cols['Updated At'];
      const jsonCol = cols['Character JSON'];
      const playerNameCol = cols['Player Name'];

      let rowIndex = -1;
      if (lastRow >= 2) {
        const codes = sheet.getRange(2, codeCol + 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < codes.length; i++) {
          if (codes[i][0] === data.agent_code) { rowIndex = i + 2; break; }
        }
      }

      if (rowIndex !== -1) {
        // Existing row for this code -- overwrite in place (the
        // upsert), touching only the cells that actually changed
        // instead of rewriting the whole row.
        sheet.getRange(rowIndex, updatedCol + 1).setValue(now);
        sheet.getRange(rowIndex, jsonCol + 1).setValue(characterJson);
        if (playerNameCol !== undefined) sheet.getRange(rowIndex, playerNameCol + 1).setValue(playerName);
      } else {
        // No existing row -- first save for this code. Built by header
        // position, not array-literal order, so this stays correct
        // regardless of where Player Name ended up relative to any
        // other future column.
        const newRow = new Array(headers.length).fill('');
        newRow[codeCol] = data.agent_code;
        newRow[updatedCol] = now;
        newRow[jsonCol] = characterJson;
        if (playerNameCol !== undefined) newRow[playerNameCol] = playerName;
        sheet.appendRow(newRow);
      }
      return 'OK';
    });
    if (lockResult !== 'OK') return lockResult; // busy -- nothing was written, so no dual-write either

    // firestoreDualWrite_() is additive-only, independent, and
    // already best-effort (its own try/catch swallows failures) --
    // moved outside the lock above (it used to run inside it) since a
    // real network round trip to Firestore has no business extending
    // how long every other locked write has to wait its turn.
    firestoreDualWrite_('characters', data.agent_code, {
      agent_code: data.agent_code, updated_at: now, character_json: characterJson, player_name: playerName,
      player_name_lc: String(playerName || '').trim().toLowerCase()
    });

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'OK', agent_code: data.agent_code, updated_at: now }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doLookupCharacter(code) {
  try {
    const ss = getOrCreateSheet();
    const sheet = ss.getSheetByName(CHARACTERS_SHEET_NAME);
    if (!sheet) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'NOT_FOUND' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'NOT_FOUND' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    // Read only the Agent Code column first to find the row -- every
    // single "Play" click (agent-hub.html's ?load= flow) used to pull
    // this whole sheet across the wire, including every OTHER agent's
    // full Character JSON blob (usually the single largest thing on
    // this sheet), just to find one row by code. That scales worse the
    // more Agents the campaign accumulates, and was very likely the
    // real cause of a reported ~8-10s wait on the loading screen before
    // a character actually appeared. A targeted single-row read after
    // this only ever transfers the one JSON blob that's actually needed.
    const codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < codes.length; i++) {
      if (codes[i][0] === code) {
        const row = i + 2; // header is row 1; codes[0] is sheet row 2
        const rowValues = sheet.getRange(row, 1, 1, 3).getValues()[0]; // Agent Code, Updated At, Character JSON
        return ContentService
          .createTextOutput(JSON.stringify({
            status: 'OK',
            agent_code: code,
            updated_at: rowValues[1],
            character_json: rowValues[2]
          }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'NOT_FOUND' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Cover Identity: find every Agent belonging to a real-world player
// by name, across BOTH sheets -- a Delta Green Briefs row (Agent File
// only, no character sheet yet) and a Characters row (has a character
// sheet) are merged by agent_code, with the Characters row's fields
// winning where both exist (it's the fuller, more current record).
// Case-insensitive, trimmed exact match; no fuzzy matching, no auth --
// deliberately a bare name lookup for now (see the doGet comment above
// this action). ──
function findByPlayerName(name, callback) {
  const needle = String(name || '').trim().toLowerCase();
  if (!needle) {
    return respond_({ status: 'OK', agents: [] }, callback);
  }

  const byCode = {};

  // Pass 1: Delta Green Briefs (Agent File fields) -- used as a base so
  // an Agent-File-only player (no character sheet yet) is still found.
  const briefsSheet = getOrCreateSheet().getSheetByName(SHEET_NAME);
  if (briefsSheet) {
    const briefRows = briefsSheet.getDataRange().getValues();
    const briefHeaders = briefRows[0];
    const pnCol = briefHeaders.indexOf('Player Name');
    const codeCol = briefHeaders.indexOf('Agent Code');
    const nameCol = briefHeaders.indexOf('Char Name');
    const codenameCol = briefHeaders.indexOf('Codename');
    const sexCol = briefHeaders.indexOf('Sex');
    const ageCol = briefHeaders.indexOf('Age Range');
    const natCol = briefHeaders.indexOf('Nationality');
    // Face Plate (and the eras it was generated for) only ever lives on
    // this sheet -- Characters has no such column -- so this is the only
    // pass that can populate it. Read by header name, not COLUMNS
    // position, same as every other column above.
    const faceCol = briefHeaders.indexOf('face_plate_url');
    const erasCol = briefHeaders.indexOf('Active Eras');
    // v96: the Active Era too -- Agent Hub's era tag prefers it, but it
    // was never sent, so a card always showed the FIRST era instead.
    let campaignEraCol = briefHeaders.indexOf('Campaign Era');
    if (campaignEraCol === -1) campaignEraCol = briefHeaders.indexOf('campaign_era');
    if (pnCol !== -1 && codeCol !== -1) {
      for (let i = 1; i < briefRows.length; i++) {
        const row = briefRows[i];
        if (String(row[pnCol] || '').trim().toLowerCase() !== needle) continue;
        const code = row[codeCol];
        if (!code) continue;
        byCode[code] = {
          code: code,
          char_name: nameCol !== -1 ? (row[nameCol] || '') : '',
          codename: codenameCol !== -1 ? (row[codenameCol] || '') : '',
          sex: sexCol !== -1 ? (row[sexCol] || '') : '',
          age_range: ageCol !== -1 ? (row[ageCol] || '') : '',
          nationality: natCol !== -1 ? (row[natCol] || '') : '',
          face_plate_url: faceCol !== -1 ? (row[faceCol] || '') : '',
          active_eras: erasCol !== -1 ? (row[erasCol] || '') : '',
          campaign_era: campaignEraCol !== -1 ? (row[campaignEraCol] || '') : '',
          saved_at: Date.now(),
        };
      }
    }
  }

  // Pass 2: Characters -- overrides/adds on top of the Briefs pass,
  // since this is the fuller record once a character sheet exists.
  // character_json is parsed only for the handful of display fields
  // agent-hub.html's roster needs, not re-sent whole.
  const charSheet = getOrCreateCharactersSheet();
  const charRows = charSheet.getDataRange().getValues();
  const charHeaders = charRows[0];
  const cPnCol = charHeaders.indexOf('Player Name');
  const cCodeCol = charHeaders.indexOf('Agent Code');
  const cJsonCol = charHeaders.indexOf('Character JSON');
  const cUpdatedCol = charHeaders.indexOf('Updated At');
  if (cCodeCol !== -1) {
    for (let j = 1; j < charRows.length; j++) {
      const row = charRows[j];
      const code = row[cCodeCol];
      if (!code) continue;
      // Two independent places a Character's player name can live: the
      // dedicated Player Name column (what A-Cell Sheet tab's inline
      // edit and updateCharacterField() write to) and the character
      // sheet's own bio.player_name embedded in Character JSON (what
      // that same Sheet tab's own DISPLAY actually reads, and what a
      // player saves just by typing their name into their own sheet).
      // An inline Handler edit only ever touches the column, never the
      // JSON, so the two can genuinely disagree -- matching only one
      // of them is exactly "the Sheet tab clearly shows my name but
      // Cover Identity still can't find me." Treat either as a match.
      const columnName = cPnCol !== -1 ? String(row[cPnCol] || '').trim().toLowerCase() : '';
      let bio = {};
      let jsonParsed = false;
      let matched = !!columnName && columnName === needle;
      if (!matched && !columnName && cJsonCol !== -1) {
        // Only worth parsing this row's full character sheet as a
        // fallback if the dedicated column had nothing to check in the
        // first place -- a populated (even if non-matching) column is
        // trusted on its own. Unconditionally parsing every row's JSON
        // to support the OR above turned this into an O(roster size)
        // JSON.parse of every character's full sheet on every single
        // search, live-reported as Cover Identity search timing out
        // once the campaign's roster grew large enough.
        try { bio = JSON.parse(row[cJsonCol] || '{}').bio || {}; } catch (e) { /* skip unparsable */ }
        jsonParsed = true;
        matched = String(bio.player_name || '').trim().toLowerCase() === needle;
      }
      if (!matched) continue;
      if (!jsonParsed && cJsonCol !== -1) {
        try { bio = JSON.parse(row[cJsonCol] || '{}').bio || {}; } catch (e) { /* skip unparsable */ }
      }
      const existing = byCode[code] || {};
      // Updated At is stored as an ISO string (see saveCharacter()
      // above, new Date().toISOString()), not epoch millis -- parse it
      // properly rather than Number(...), which would just silently
      // produce NaN on a string like that.
      const updatedRaw = cUpdatedCol !== -1 ? row[cUpdatedCol] : null;
      const parsedUpdated = updatedRaw ? new Date(updatedRaw).getTime() : NaN;
      byCode[code] = {
        code: code,
        char_name: bio.name || existing.char_name || '',
        codename: existing.codename || '',
        sex: bio.sex || existing.sex || '',
        age_range: bio.age || existing.age_range || '',
        nationality: bio.nationality || existing.nationality || '',
        // Neither lives on the Characters sheet -- carry forward whatever
        // Pass 1 found on Briefs instead of dropping it here.
        face_plate_url: existing.face_plate_url || '',
        active_eras: existing.active_eras || '',
        campaign_era: existing.campaign_era || '',
        // Real Characters "Updated At" when there's a character sheet to
        // read it from; otherwise (a Briefs-only match, Pass 1's own
        // Date.now() above) this is "found via name lookup just now",
        // NOT that row's actual Submitted At -- a real, if surprising,
        // difference in what saved_at means depending on which sheet
        // matched, not a bug: there's simply no better timestamp
        // available for a Briefs-only Agent that hasn't been re-touched.
        saved_at: isNaN(parsedUpdated) ? Date.now() : parsedUpdated,
      };
    }
  }

  const result = { status: 'OK', agents: Object.keys(byCode).map(function (k) { return byCode[k]; }) };
  return respond_(result, callback);
}

// ── A-Cell: Play/Cells/Sheet/Admin read every saved character. Column
// lookups use the SAME Title Case headers getOrCreateCharactersSheet()
// creates above ('Agent Code', 'Updated At', 'Character JSON', 'Player
// Name'). ──

// A-Cell's Play/Sheet tabs used to get every Agent's ENTIRE character
// sheet here (character_json -- skills, equipment, appearance, all of
// it) just to render a name/vitals list. That's usually the single
// largest thing on the Characters sheet, multiplied by every Agent on
// file, sent on every tab load -- the real cause of Play/Sheet feeling
// slow as the roster grows, not the Apps Script read itself (still one
// cheap getDataRange() call either way). Parsed server-side and reduced
// to exactly what a list/dashboard view needs; the one place that still
// needs a full character sheet (Play's own single-Agent detail view)
// fetches it on demand via the existing, already-fast load_character
// action (doLookupCharacter() below -- a targeted single-row read, not
// a full-sheet scan, same one that already fixed the ?load= 8-10s lag).
// face_plate_url only ever lives on the Briefs sheet (Characters has no
// such column -- see findByPlayerName()'s own comment on this same
// gap) -- built once per listCharacters() call rather than per row, so
// A-Cell's Play tab can show each Agent's actual photo instead of just
// their initial letter without needing its own separate round trip
// per Agent.
function facePlateUrlMap_() {
  const map = {};
  const briefsSheet = getOrCreateSheet().getSheetByName(SHEET_NAME);
  if (!briefsSheet) return map;
  const rows = briefsSheet.getDataRange().getValues();
  const headers = rows[0];
  const codeCol = headers.indexOf('Agent Code');
  const faceCol = headers.indexOf('face_plate_url');
  if (codeCol === -1 || faceCol === -1) return map;
  for (let i = 1; i < rows.length; i++) {
    const code = rows[i][codeCol];
    if (code && rows[i][faceCol]) map[code] = rows[i][faceCol];
  }
  return map;
}

function listCharacters(callback) {
  const sheet = getOrCreateCharactersSheet();
  const result = { status: 'OK', characters: [] };

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const codeCol = headers.indexOf('Agent Code');
  const jsonCol = headers.indexOf('Character JSON');
  const updatedCol = headers.indexOf('Updated At');
  const playerNameCol = headers.indexOf('Player Name');
  const faceMap = facePlateUrlMap_();

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const code = codeCol >= 0 ? row[codeCol] : '';
    if (!code) continue;
    let bio = {}, derived = {};
    try {
      const parsed = JSON.parse((jsonCol >= 0 ? row[jsonCol] : '') || '{}');
      bio = parsed.bio || {};
      derived = parsed.derived || {};
    } catch (e) { /* skip unparsable rows */ }
    if (jsonCol >= 0 && !row[jsonCol]) continue; // no character data at all yet
    result.characters.push({
      agent_code: code,
      updated_at: updatedCol >= 0 ? row[updatedCol] : '',
      name: bio.name || '',
      profession: bio.profession || '',
      nationality: bio.nationality || '',
      // The dedicated Player Name column (kept in sync by saveCharacter())
      // is authoritative -- bio.player_name is only a fallback for a row
      // saved before that column existed.
      player_name: (playerNameCol >= 0 && row[playerNameCol]) || bio.player_name || '',
      hp: derived.hp, wp: derived.wp, san: derived.san, bp: derived.bp,
      face_plate_url: faceMap[code] || ''
    });
  }

  return respond_(result, callback);
}

// ── A-Cell Admin: every Agent File / Profiling brief with no matching
// Characters-sheet row -- listCharacters() above can't see these at
// all, which made them undeletable through Admin (delete_character
// itself already handles a code with no Characters row fine, it just
// had no list to surface one from). ──
function listAgentFileOnly(callback) {
  const result = { status: 'OK', agents: [] };

  const charSheet = getOrCreateCharactersSheet();
  const charValues = charSheet.getDataRange().getValues();
  const charHeaders = charValues[0];
  const charCodeCol = charHeaders.indexOf('Agent Code');
  const charCodes = {};
  if (charCodeCol !== -1) {
    for (let i = 1; i < charValues.length; i++) {
      const code = charValues[i][charCodeCol];
      if (code) charCodes[code] = true;
    }
  }

  const briefsSheet = getOrCreateSheet().getSheetByName(SHEET_NAME);
  const briefsValues = briefsSheet.getDataRange().getValues();
  const briefsHeaders = briefsValues[0];
  const codeCol = briefsHeaders.indexOf('Agent Code');
  const nameCol = briefsHeaders.indexOf('Char Name');
  const codenameCol = briefsHeaders.indexOf('Codename');
  const submittedCol = briefsHeaders.indexOf('Submitted At');

  for (let i = 1; i < briefsValues.length; i++) {
    const row = briefsValues[i];
    const code = codeCol !== -1 ? row[codeCol] : '';
    if (!code || charCodes[code]) continue; // has a character sheet -- listCharacters() already covers it
    result.agents.push({
      agent_code: code,
      char_name: nameCol !== -1 ? (row[nameCol] || '') : '',
      codename: codenameCol !== -1 ? (row[codenameCol] || '') : '',
      submitted_at: submittedCol !== -1 ? (row[submittedCol] || '') : ''
    });
  }

  return respond_(result, callback);
}

// Writes a single column on one Agent's Characters row, without pulling
// the rest of that row (in particular the Character JSON blob, usually
// the biggest thing on the sheet) across the wire at all -- the row is
// found via a targeted single-column read (Agent Code only, same
// pattern as doLookupCharacter()'s own targeted lookup), and only the
// one target cell is ever read or written. Originally a legacy
// handler/operation-tag writer superseded by Cell groups; player_name
// added so the merged Sheet tab can edit that one field inline without
// resending the Agent's entire character_json the way it used to (see
// the Sheet tab's own comment in a-cell.html).
function updateCharacterField(agentCode, field, value) {
  const allowed = { handler: 'Handler', operation: 'Operation', player_name: 'Player Name' };
  const headerName = allowed[field];
  if (!headerName) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Field not allowed: ' + field }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateCharactersSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
  }
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const codeCol = headers.indexOf('Agent Code');
  const fieldCol = headers.indexOf(headerName);
  if (fieldCol === -1) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: headerName + ' column missing' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const codes = sheet.getRange(2, codeCol + 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < codes.length; i++) {
    if (codes[i][0] === agentCode) {
      sheet.getRange(i + 2, fieldCol + 1).setValue(value);
      // Only 'player_name' has a matching Firestore field today (handler/
      // operation are the unused legacy fields updateCharacterField()'s
      // own allowlist comment already notes) -- partial-patch just that
      // one field so this never touches character_json or anything else
      // on the document.
      if (field === 'player_name') {
        firestoreDualPatch_('characters', agentCode, { player_name: value, player_name_lc: String(value || '').trim().toLowerCase() });
      }
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ── A-Cell Admin: soft-delete an Agent -- moves their Characters row
// (character sheet) AND their Delta Green Briefs row (Agent File /
// Field ID submission) to matching "Deleted" archive sheets, instead
// of removing them outright, so a delete is still recoverable via
// Restore in the Admin tab's Recently Deleted list. Gated client-side
// behind the A-Cell password (the page already sits behind that same
// password, so this is one confirmation, not a second one on top)
// before this ever gets called. Recovery isn't indefinite, though --
// see purgeOldDeleted() below. ──
// Migration-safe: a DeletedCharacters/DeletedBriefs sheet that already
// existed before the 24h purge feature was added has no "Deleted At"
// header at all -- deleteCharacter() below still appends the timestamp
// as an extra value past the end of every row regardless of whether a
// header names that column, so the data has been sitting there
// correctly all along. Without the header, though, purgeOldDeleted()'s
// data[0].indexOf('Deleted At') always returns -1 and it silently
// no-ops for that sheet, forever -- this is very likely why "Recently
// Deleted" reportedly never purges even on an up-to-date deploy.
// Labeling the column now (getLastColumn() already reflects where that
// data actually lives, since appendRow extended the sheet out to it)
// unblocks purging immediately, including the already-overdue backlog.
// Called from both getOrCreateDeletedSheet() (a fresh delete) and
// purgeOldDeleted() (viewing Admin's Recently Deleted, or restoring)
// so either path self-heals it, not just whichever happens first.
function ensureDeletedAtColumn(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return;
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  if (headers.indexOf('Deleted At') === -1) {
    sheet.getRange(1, lastCol + 1).setValue('Deleted At');
  }
}

function getOrCreateDeletedSheet(name, liveHeaders) {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(liveHeaders.concat(['Deleted At']));
    return sheet;
  }
  ensureDeletedAtColumn(sheet);
  reconcileDeletedSheetColumns_(sheet, liveHeaders);
  return sheet;
}

// The live sheet this mirrors (Characters/Briefs) has gained new
// columns many times over this campaign's life -- every addition so
// far has been appended at the end (same pattern as every other
// ensure*Column-style helper in this file), never inserted in the
// middle or renamed. Without this, a Deleted sheet created before one
// of those additions keeps its old, shorter header row forever (only
// ensureDeletedAtColumn's own column ever gets added to it) while
// deleteCharacter() below still appends the FULL current-width row
// copied straight from the live sheet -- so "Deleted At" silently
// lands one or more columns to the right of where the header row says
// it is. purgeOldDeleted() then reads whatever real character data
// happens to sit in that stale header position as if it were the
// deletion timestamp, which explains "Recently Deleted never purges"
// even on a deploy that already has the purge logic itself fixed.
// Inserting the missing headers right before "Deleted At" keeps every
// already-deleted row's existing values in their original columns
// (the new columns just come back blank for them, same as if those
// rows had simply never used a field that didn't exist yet) and
// realigns every future appendRow() call to match liveHeaders again.
function reconcileDeletedSheetColumns_(sheet, liveHeaders) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return;
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const deletedAtIdx = headerRow.indexOf('Deleted At');
  const existing = deletedAtIdx === -1 ? headerRow : headerRow.slice(0, deletedAtIdx);
  const missing = liveHeaders.filter(function (h) { return existing.indexOf(h) === -1; });
  if (!missing.length) return;
  const insertBefore = deletedAtIdx === -1 ? lastCol + 1 : deletedAtIdx + 1;
  sheet.insertColumnsBefore(insertBefore, missing.length);
  sheet.getRange(1, insertBefore, 1, missing.length).setValues([missing]);
}

// A soft-deleted Agent older than this is gone for good -- "Recently
// Deleted" is meant as an undo window for an accidental delete, not a
// second permanent archive alongside the live sheets. Purged
// opportunistically (called from listDeletedCharacters() and
// deleteCharacter() below) rather than off a separate time-driven
// Apps Script trigger, which would need a one-time manual setup step
// in the Apps Script UI on top of just pasting this file in -- this
// way the retention policy is self-contained in the code, and
// "Recently Deleted" prunes itself the next time anyone actually
// looks at or touches the Admin tab.
const DELETED_RETENTION_MS = 24 * 60 * 60 * 1000;

// Sheets can hand back a cell written with a plain epoch-ms number as a
// JS Date object instead (inherited column number-formatting, e.g. if
// that column was ever formatted as a date) -- Number(aDateObject)
// still resolves correctly via valueOf(), but JSON.stringify(aDateObject)
// serializes it as an ISO string, which is why the Admin tab was showing
// "deleted Invalid Date" for otherwise-recent deletes (client does
// Number('2026-...T...Z') -> NaN). Centralized here so purge and the
// list endpoint can't disagree about what a cell's value means.
function normalizedDeletedAt_(raw) {
  if (raw instanceof Date) return raw.getTime();
  const n = Number(raw);
  return n || 0;
}

function purgeOldDeleted() {
  const ss = getOrCreateSheet();
  const cutoff = new Date().getTime() - DELETED_RETENTION_MS;
  ['DeletedCharacters', 'DeletedBriefs'].forEach(function (name) {
    const sheet = ss.getSheetByName(name);
    if (!sheet) return;
    ensureDeletedAtColumn(sheet);
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return;
    const deletedAtCol = data[0].indexOf('Deleted At');
    if (deletedAtCol === -1) return;
    // Bottom-up, same as every other in-place row delete in this file --
    // deleting row i shifts every row below it up, so walking forward
    // would skip a row right after deleting its predecessor.
    for (let i = data.length - 1; i >= 1; i--) {
      const row = data[i];
      const deletedAt = normalizedDeletedAt_(row[deletedAtCol]);
      // A row with no parseable Deleted At at all (blank cell) predates
      // this column being added -- there's no way to know its real age,
      // but the only way it could exist without one is if it was deleted
      // before the 24h-purge feature shipped, which makes it older than
      // the retention window by definition. Treating "no timestamp" as
      // "keep forever" (the previous behavior) is exactly why Recently
      // Deleted was accumulating years-old test rows that never left.
      //
      // A row with any real data sitting PAST the Deleted At column is
      // the same problem in a sneakier form: it was appended back when
      // the live sheet had more columns than this Deleted sheet's
      // header row did yet (reconcileDeletedSheetColumns_() closes that
      // gap for every append from here on, but can't fix a row that's
      // already this shape) -- whatever's actually sitting under
      // "Deleted At" for that row is unrelated character data, not a
      // real timestamp, and its true deletion time is unrecoverable.
      // Same "can't know its real age, so treat it as already expired"
      // call as the blank-cell case above.
      const hasStrayTrailingData = row.slice(deletedAtCol + 1).some(function (v) { return v !== '' && v !== null; });
      if (!deletedAt || hasStrayTrailingData || deletedAt < cutoff) sheet.deleteRow(i + 1);
    }
  });
}

function deleteCharacter(agentCode) {
  if (!agentCode) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'agent_code is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  purgeOldDeleted();
  // Locked: this moves a row in Characters AND a row in Briefs as two
  // separate operations -- without a lock around both, a concurrent
  // request touching either sheet mid-move could interleave with it.
  return withScriptLock(function () {
    const deletedAt = new Date().getTime();

    const charSheet = getOrCreateCharactersSheet();
    const charData = charSheet.getDataRange().getValues();
    const charHeaders = charData[0];
    const charCodeCol = charHeaders.indexOf('Agent Code');
    const deletedChars = getOrCreateDeletedSheet('DeletedCharacters', charHeaders);
    for (let i = charData.length - 1; i >= 1; i--) {
      if (charData[i][charCodeCol] === agentCode) {
        deletedChars.appendRow(charData[i].concat([deletedAt]));
        charSheet.deleteRow(i + 1);
        break;
      }
    }

    const briefsSs = getOrCreateSheet();
    const briefsSheet = briefsSs.getSheetByName(SHEET_NAME);
    const briefsData = briefsSheet.getDataRange().getValues();
    const briefsHeaders = briefsData[0];
    const briefsCodeCol = briefsHeaders.indexOf('Agent Code');
    const deletedBriefs = getOrCreateDeletedSheet('DeletedBriefs', briefsHeaders);
    for (let j = briefsData.length - 1; j >= 1; j--) {
      if (briefsData[j][briefsCodeCol] === agentCode) {
        deletedBriefs.appendRow(briefsData[j].concat([deletedAt]));
        briefsSheet.deleteRow(j + 1);
        break;
      }
    }

    firestoreDualDelete_('characters', agentCode);
    firestoreDualDelete_('briefs', agentCode);

    return ContentService.createTextOutput(JSON.stringify({ status: 'OK', agent_code: agentCode }))
      .setMimeType(ContentService.MimeType.JSON);
  });
}

// ── A-Cell Admin: list every soft-deleted Agent, for the Admin tab's
// Recently Deleted section. Reads DeletedCharacters (the character-
// sheet half) same as always, PLUS DeletedBriefs entries that have no
// matching DeletedCharacters row -- an Agent-File-only delete (no
// character sheet, see deleteCharacter()/listAgentFileOnly() above)
// only ever wrote to DeletedBriefs, so it used to be invisible here too
// and the 24h undo window didn't actually cover it. Those entries carry
// char_name directly (there's no character_json to read a name out of).
// Purges anything past retention first, so a stale entry never briefly
// flashes in the list only to fail Restore a moment later. ──
function listDeletedCharacters(callback) {
  purgeOldDeleted();
  const ss = getOrCreateSheet();
  const result = { status: 'OK', characters: [] };
  const seenCodes = {};

  const charSheet = ss.getSheetByName('DeletedCharacters');
  if (charSheet) {
    const data = charSheet.getDataRange().getValues();
    const headers = data[0];
    const codeCol = headers.indexOf('Agent Code');
    const jsonCol = headers.indexOf('Character JSON');
    const deletedAtCol = headers.indexOf('Deleted At');
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const code = codeCol >= 0 ? row[codeCol] : '';
      if (!code) continue;
      seenCodes[code] = true;
      result.characters.push({
        agent_code: code,
        character_json: jsonCol >= 0 ? row[jsonCol] : '',
        deleted_at: deletedAtCol >= 0 ? (normalizedDeletedAt_(row[deletedAtCol]) || '') : ''
      });
    }
  }

  const briefsSheet = ss.getSheetByName('DeletedBriefs');
  if (briefsSheet) {
    const data = briefsSheet.getDataRange().getValues();
    const headers = data[0];
    const codeCol = headers.indexOf('Agent Code');
    const nameCol = headers.indexOf('Char Name');
    const deletedAtCol = headers.indexOf('Deleted At');
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const code = codeCol >= 0 ? row[codeCol] : '';
      if (!code || seenCodes[code]) continue; // already listed via its character sheet half above
      result.characters.push({
        agent_code: code,
        char_name: nameCol >= 0 ? (row[nameCol] || '') : '',
        character_json: '',
        deleted_at: deletedAtCol >= 0 ? (normalizedDeletedAt_(row[deletedAtCol]) || '') : ''
      });
    }
  }

  return respond_(result, callback);
}

// ── A-Cell Admin: undo a soft-delete -- moves the row back from
// DeletedCharacters/DeletedBriefs to the live Characters/Briefs
// sheets. Mirror image of deleteCharacter() above. ──
function restoreCharacter(agentCode) {
  if (!agentCode) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'agent_code is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // Locked, same reasoning as deleteCharacter() above -- this moves a
  // row in Characters AND a row in Briefs as two separate operations.
  return withScriptLock(function () {
    const ss = getOrCreateSheet();

    const deletedChars = ss.getSheetByName('DeletedCharacters');
    if (deletedChars) {
      const charSheet = getOrCreateCharactersSheet();
      const charValues = charSheet.getDataRange().getValues();
      const charCodeCol = charValues[0].indexOf('Agent Code');
      const alreadyLive = charCodeCol !== -1 && charValues.some(function (row, i) {
        return i > 0 && row[charCodeCol] === agentCode;
      });
      // A live row already exists for this code (e.g. the Agent resubmitted
      // a fresh Brief after being deleted, or Restore was clicked twice) --
      // skip appending a duplicate. The archived row stays put rather than
      // being silently discarded.
      if (!alreadyLive) {
        const data = deletedChars.getDataRange().getValues();
        const codeCol = data[0].indexOf('Agent Code');
        for (let i = data.length - 1; i >= 1; i--) {
          if (data[i][codeCol] === agentCode) {
            // Drop the trailing "Deleted At" column when moving back.
            charSheet.appendRow(data[i].slice(0, data[0].length - 1));
            firestoreDualWrite_('characters', agentCode, rowToFirestoreFields_(data[0], data[i]));
            deletedChars.deleteRow(i + 1);
            break;
          }
        }
      }
    }

    const deletedBriefs = ss.getSheetByName('DeletedBriefs');
    if (deletedBriefs) {
      const briefsSheet = ss.getSheetByName(SHEET_NAME);
      const briefsValues = briefsSheet.getDataRange().getValues();
      const briefsCodeCol = briefsValues[0].indexOf('Agent Code');
      const alreadyLive = briefsCodeCol !== -1 && briefsValues.some(function (row, i) {
        return i > 0 && row[briefsCodeCol] === agentCode;
      });
      if (!alreadyLive) {
        const data = deletedBriefs.getDataRange().getValues();
        const codeCol = data[0].indexOf('Agent Code');
        for (let j = data.length - 1; j >= 1; j--) {
          if (data[j][codeCol] === agentCode) {
            briefsSheet.appendRow(data[j].slice(0, data[0].length - 1));
            firestoreDualWrite_('briefs', agentCode, rowToFirestoreFields_(data[0], data[j]));
            deletedBriefs.deleteRow(j + 1);
            break;
          }
        }
      }
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'OK', agent_code: agentCode }))
      .setMimeType(ContentService.MimeType.JSON);
  });
}

// ── A-Cell Cells: real named groups -- a Cell has its own name and
// Handler, and a list of member Agents picked from the full roster.
// One Agent can belong to several Cells at once, or none yet.
// Self-provisions its own "Cells" sheet. ──

function getOrCreateCellsSheet() {
  const ss = getOrCreateSheet(); // same spreadsheet file as the Briefs tab
  let sheet = ss.getSheetByName('Cells');
  if (!sheet) {
    sheet = ss.insertSheet('Cells');
    sheet.getRange(1, 1, 1, 6).setValues([['cell_id', 'name', 'handler', 'member_codes', 'created_at', 'channel']]);
  } else {
    // Migration: a Cells sheet created before "Cue For Cell" (Music tab)
    // won't have this column yet -- add it rather than requiring the
    // sheet be recreated. Gated behind a cache flag (same reasoning as
    // getOrCreateCharactersSheet()'s Player Name check just above) --
    // this runs on nearly every A-Cell request.
    const cache = CacheService.getScriptCache();
    if (cache.get('cells_columns_ensured') !== '1') {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      if (headers.indexOf('channel') === -1) {
        sheet.getRange(1, headers.length + 1).setValue('channel');
      }
      cache.put('cells_columns_ensured', '1', 21600);
    }
  }
  return sheet;
}

// Resolves char_name for a set of Agent Codes -- same two-pass
// Briefs-then-Characters precedence findByPlayerName() uses (Briefs as
// a base so an Agent-File-only player still resolves, Characters' own
// bio.name overriding it once a character sheet exists), just keyed by
// Agent Code directly since the caller already has codes, not a name
// to search by. Used by listCells() so Notes' tab strip can show
// "Jones" instead of "JONE-E7FB" -- Cell membership (and therefore
// these codes) is already visible to every member via member_codes, so
// resolving the same players' own display names alongside it exposes
// nothing new.
function buildCharNameMap_(codes) {
  const wanted = {};
  (codes || []).forEach(function (c) { if (c) wanted[c] = true; });
  const map = {};
  if (Object.keys(wanted).length === 0) return map;

  const briefsSheet = getOrCreateSheet().getSheetByName(SHEET_NAME);
  if (briefsSheet) {
    const rows = briefsSheet.getDataRange().getValues();
    const headers = rows[0];
    const codeCol = headers.indexOf('Agent Code');
    const nameCol = headers.indexOf('Char Name');
    if (codeCol !== -1 && nameCol !== -1) {
      for (let i = 1; i < rows.length; i++) {
        const code = rows[i][codeCol];
        if (code && wanted[code] && rows[i][nameCol]) map[code] = rows[i][nameCol];
      }
    }
  }

  const charSheet = getOrCreateCharactersSheet();
  const charRows = charSheet.getDataRange().getValues();
  const charHeaders = charRows[0];
  const cCodeCol = charHeaders.indexOf('Agent Code');
  const cJsonCol = charHeaders.indexOf('Character JSON');
  if (cCodeCol !== -1 && cJsonCol !== -1) {
    for (let i = 1; i < charRows.length; i++) {
      const code = charRows[i][cCodeCol];
      if (!code || !wanted[code]) continue;
      let bio = {};
      try { bio = JSON.parse(charRows[i][cJsonCol] || '{}').bio || {}; } catch (e) { /* skip unparsable */ }
      if (bio.name) map[code] = bio.name;
    }
  }
  return map;
}

function listCells(callback) {
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('cell_id');
  const nameCol = headers.indexOf('name');
  const handlerCol = headers.indexOf('handler');
  const membersCol = headers.indexOf('member_codes');
  const channelCol = headers.indexOf('channel');

  const cells = [];
  const allCodes = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[idCol]) continue;
    let members = [];
    try { members = JSON.parse(row[membersCol] || '[]'); } catch (e) { members = []; }
    allCodes.push.apply(allCodes, members);
    cells.push({
      cell_id: row[idCol],
      name: row[nameCol] || '',
      handler: row[handlerCol] || '',
      member_codes: members,
      channel: channelCol >= 0 ? String(row[channelCol] || '') : ''
    });
  }

  const nameMap = buildCharNameMap_(allCodes);
  cells.forEach(function (c) {
    const memberNames = {};
    c.member_codes.forEach(function (code) { if (nameMap[code]) memberNames[code] = nameMap[code]; });
    c.member_names = memberNames;
  });

  return respond_({ status: 'OK', cells: cells }, callback);
}

function createCell(name, handler) {
  name = (name || '').trim();
  if (!name) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'name is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateCellsSheet();
  const cellId = 'cell_' + new Date().getTime() + '_' + Math.floor(Math.random() * 100000).toString(36);
  // Explicit 6th value for 'channel' -- appendRow() with fewer values
  // than columns silently leaves the trailing cell blank rather than
  // erroring, so a short array here was an easy, invisible mismatch.
  sheet.appendRow([cellId, name, (handler || '').trim(), '[]', new Date().getTime(), '']);
  // A-Cell's Play tab now reads Cells live from Firestore instead of
  // polling this Sheet (see a-cell.html's startCellsListener()) -- but
  // until now, only updateCellMembers() ever dual-wrote cells/{cellId},
  // so a brand-new Cell with no members assigned yet was invisible to
  // that listener until its first membership change. Mirrored here too
  // so a newly created Cell shows up immediately, same as it always has
  // in the Sheet-backed Cells tab.
  firestoreDualWrite_('cells', cellId, { name: name, handler: (handler || '').trim(), member_codes: [], channel: '' });
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK', cell_id: cellId })).setMimeType(ContentService.MimeType.JSON);
}

// When a Handler assigns an Agent to a real Cell for the first time,
// any Notes that Agent wrote before assignment live under a synthesized
// pseudo cell_id 'solo:<code>' (see notes/index.html's soloCellId() --
// the fallback that lets an unassigned Agent open Notes and write
// today instead of being blocked). Rewrite those rows onto the real
// cell_id so that history carries forward instead of being orphaned --
// purely a cell_id column update, nothing about the blocks themselves
// (privacy, shared flag, content) changes.
function migrateSoloNotesToCell_(agentCode, newCellId) {
  const soloCellId = 'solo:' + agentCode;
  const sheet = getOrCreateCellNotesSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const cols = headerMap_(headers);
  if (cols.cell_id === undefined || cols.agent_code === undefined) return;
  let migrated = false;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][cols.cell_id]).trim() === soloCellId &&
        String(data[i][cols.agent_code]).trim().toUpperCase() === agentCode) {
      sheet.getRange(i + 1, cols.cell_id + 1).setValue(newCellId);
      migrated = true;
      // The Firestore mirror can't just have its cell_id field edited in
      // place, the way the Sheet cell above just was -- cell_id is part
      // of the document's own PATH (cells/{cellId}/notes/{blockId}), so
      // moving Cell means deleting the doc under the old path and
      // recreating it under the new one with the same fields.
      const blockId = data[i][cols.block_id];
      if (blockId) {
        firestoreDualDelete_('cells', soloCellId + '/notes/' + blockId);
        firestoreDualWrite_('cells', newCellId + '/notes/' + blockId, {
          agent_code: agentCode,
          block_type: data[i][cols.block_type] || 'paragraph',
          text: data[i][cols.text] || '',
          shared: asBoolean_(data[i][cols.shared]),
          sort_order: Number(data[i][cols.sort_order]) || 0,
          created_at: data[i][cols.created_at] || 0,
          updated_at: data[i][cols.updated_at] || 0,
          pinned: cols.pinned !== undefined && asBoolean_(data[i][cols.pinned]),
          tags: (cols.tags !== undefined && data[i][cols.tags]) || '[]'
        });
      }
    }
  }
  if (migrated) {
    // listCellNotes()'s raw-row cache is keyed per cell_id -- both the
    // old (now-empty) and new cell_id's cache entries could already be
    // populated from before this migration ran, so both need dropping.
    const cache = CacheService.getScriptCache();
    cache.remove('cell_notes_raw_' + soloCellId);
    cache.remove('cell_notes_raw_' + newCellId);
  }
}

// Overwrites the full member list for a Cell -- the client sends the
// complete new list (after an add or a remove), rather than this
// function doing incremental add/remove itself.
function updateCellMembers(cellId, memberCodes) {
  if (!cellId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'cell_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('cell_id');
  const nameCol = headers.indexOf('name');
  const handlerCol = headers.indexOf('handler');
  const membersCol = headers.indexOf('member_codes');
  const channelCol = headers.indexOf('channel');
  const newMembers = memberCodes || [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][idCol] === cellId) {
      let previousMembers = [];
      try { previousMembers = JSON.parse(data[i][membersCol] || '[]'); } catch (e) { previousMembers = []; }
      sheet.getRange(i + 1, membersCol + 1).setValue(JSON.stringify(newMembers));
      // Real report, 2026-09-11: "Roll not saved: permission-denied"
      // (dice_rolls) for an Agent who WAS actually assigned to this
      // Cell. Root cause: firestore.rules' isCellMember(cellId) checks
      // membership by reading cells/{cellId}'s OWN member_codes field in
      // FIRESTORE -- but this function (the only place Cell membership
      // is ever set) had never once dual-written that document. Every
      // Cell assignment ever made landed only in the Sheet; the
      // Firestore mirror isCellMember() actually reads either didn't
      // exist at all or reflected nobody, so this check silently failed
      // for every real member of every real Cell. Mirrors the whole row
      // (not just member_codes) since firestoreDualWrite_ replaces the
      // full document, and nothing else ever writes to this same
      // cells/{cellId} doc (only its notes/{blockId} subcollection) to
      // race with a partial write.
      firestoreDualWrite_('cells', cellId, {
        name: nameCol >= 0 ? (data[i][nameCol] || '') : '',
        handler: handlerCol >= 0 ? (data[i][handlerCol] || '') : '',
        member_codes: newMembers,
        channel: channelCol >= 0 ? String(data[i][channelCol] || '') : ''
      });
      // Keep cellIdsForAgent_()'s own cache (via cellsMemberMap_()) from
      // serving a stale membership list for up to its own TTL right
      // after the Handler just changed it -- a newly-assigned Agent
      // should see their own Evidence immediately, not after a wait.
      CacheService.getScriptCache().remove('cells_member_map');
      // Any code in the new list that wasn't in the old one is a fresh
      // assignment -- carry forward whatever solo Notes that Agent
      // already wrote before joining a Cell.
      newMembers.forEach(function (code) {
        if (previousMembers.indexOf(code) === -1) {
          migrateSoloNotesToCell_(String(code).trim().toUpperCase(), cellId);
        }
      });
      // Every Evidence item scoped to this Cell has a visible_to that
      // may now be stale -- see recomputeEvidenceVisibleToForCell_()'s
      // own comment. Runs after the cache.remove() above so it reads
      // the membership just written, not whatever was cached before.
      recomputeEvidenceVisibleToForCell_(cellId);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  // No matching Sheet row -- this Cell was created straight in Firestore
  // (a-cell.html's createCellFirestore_(), the Phase 2 Sheets-removal
  // work) and never had one, so the loop above can never find it. The
  // old behavior here was to return NOT_FOUND and write nothing at all,
  // silently dropping every membership change for any such Cell on the
  // floor -- this file's own "Issue #8 shipping plan, step 2" entry
  // already root-caused and fixed this EXACT failure mode once for
  // Sheet-sourced Cells ("Roll not saved: permission-denied" + empty
  // roll history for an Agent who WAS actually in the Cell, because
  // isCellMember() reads cells/{cellId}'s member_codes in Firestore, and
  // nothing had ever written it there). It recurred here because this
  // function's only write path required a Sheet row to already exist --
  // a Firestore-native Cell has no such row, so it silently kept failing
  // the same way as before that fix, just for a newer class of Cell.
  // Firestore itself is this Cell's actual source of truth now (its
  // name/handler/channel already live there, written at creation), so
  // this only ever needs to patch member_codes, not the whole document.
  const previousMembers = firestoreGetCellMemberCodes_(cellId);
  firestoreDualPatch_('cells', cellId, { member_codes: newMembers });
  CacheService.getScriptCache().remove('cells_member_map');
  newMembers.forEach(function (code) {
    if (previousMembers.indexOf(code) === -1) {
      migrateSoloNotesToCell_(String(code).trim().toUpperCase(), cellId);
    }
  });
  recomputeEvidenceVisibleToForCell_(cellId);
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
}

// Reads a Cell's current member_codes straight from Firestore -- used by
// updateCellMembers() above only for a Firestore-native Cell (no Sheet
// row to read the "previous" list off instead), to compute the same
// newly-assigned-vs-already-member diff every Sheet-backed Cell gets.
// Empty array (not an error) on any failure -- worst case, an
// already-a-member Agent's solo Notes get redundantly "migrated" again
// (migrateSoloNotesToCell_ is itself safe to re-run), which is a far
// smaller problem than never writing member_codes at all.
function firestoreGetCellMemberCodes_(cellId) {
  try {
    const token = getFirestoreAccessToken_();
    if (!token) return [];
    const resp = UrlFetchApp.fetch(firestoreDocUrl_('cells', cellId), {
      method: 'get',
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) return [];
    const doc = JSON.parse(resp.getContentText());
    const values = doc.fields && doc.fields.member_codes && doc.fields.member_codes.arrayValue
      && doc.fields.member_codes.arrayValue.values;
    if (!values) return [];
    return values.map(function (v) { return v.stringValue; }).filter(Boolean);
  } catch (err) {
    console.error('firestoreGetCellMemberCodes_ failed for ' + cellId + ': ' + err.message);
    return [];
  }
}

// ONE-SHOT REPAIR (safe to re-run; a no-op for cells already mirrored
// correctly): re-sends every Cell's current row through the same
// firestoreDualWrite_() call updateCellMembers() now makes on every
// membership change -- see that function's own comment for why every
// Cell assignment ever made before this fix landed only in the Sheet,
// never in Firestore, silently breaking every isCellMember() check
// (dice_rolls, and anything else Cell-membership-gated) for every real
// member of every real Cell. This backfills every EXISTING Cell in one
// pass rather than waiting for each one's membership to happen to be
// re-saved again through the now-fixed path. Run via
// runBackfillCellsToFirestoreNow(), NOT this function directly (Apps
// Script's Run dropdown hides anything ending in '_').
function backfillCellsToFirestore_() {
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('cell_id');
  const nameCol = headers.indexOf('name');
  const handlerCol = headers.indexOf('handler');
  const membersCol = headers.indexOf('member_codes');
  const channelCol = headers.indexOf('channel');
  let written = 0;
  for (let i = 1; i < data.length; i++) {
    const cellId = data[i][idCol];
    if (!cellId) continue;
    let members = [];
    try { members = JSON.parse(data[i][membersCol] || '[]'); } catch (e) { members = []; }
    firestoreDualWrite_('cells', cellId, {
      name: nameCol >= 0 ? (data[i][nameCol] || '') : '',
      handler: handlerCol >= 0 ? (data[i][handlerCol] || '') : '',
      member_codes: members,
      channel: channelCol >= 0 ? String(data[i][channelCol] || '') : ''
    });
    written++;
  }
  Logger.log('Re-sent ' + written + ' Cell rows to Firestore.');
}

function runBackfillCellsToFirestoreNow() {
  backfillCellsToFirestore_();
}

// Deletes only the Cell grouping -- the member Agents' own rows in the
// Characters/Briefs sheets are untouched, they just fall back to
// Unassigned (or whatever other Cells they're also in).
function deleteCell(cellId) {
  if (!cellId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'cell_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const idCol = data[0].indexOf('cell_id');
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][idCol] === cellId) {
      sheet.deleteRow(i + 1);
      // Only createCell()/updateCellMembers() ever dual-wrote cells/{cellId}
      // -- this function never mirrored a delete, so a-cell.html's Cells
      // tab (now reading cells/ live from Firestore, same as the Play
      // tab) would keep showing a Cell forever after it was deleted from
      // the Sheet. Mirrored here too so the live listener actually drops it.
      firestoreDualDelete_('cells', cellId);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ── Player Notes: shared/private block notes scoped to a Cell. Each
// block (heading/paragraph/bullet) belongs to one Agent and is either
// private (only that Agent sees it) or shared (every member of the
// Cell sees it). Privacy is enforced HERE, server-side, in the object
// literal that gets serialized in listCellNotes() below -- never by
// omitting fields client-side, since that would mean a private
// block's text already left the server. Self-provisions its own
// "CellNotes" sheet. ──
function getOrCreateCellNotesSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('CellNotes');
  if (!sheet) {
    sheet = ss.insertSheet('CellNotes');
    sheet.getRange(1, 1, 1, 11).setValues([[
      'block_id', 'cell_id', 'agent_code', 'block_type', 'text',
      'shared', 'sort_order', 'created_at', 'updated_at', 'pinned', 'tags'
    ]]);
  } else {
    // Migration-safe: adds pinned/tags to a CellNotes sheet that
    // predates Notes v2's Pin/Tag features, same self-healing pattern
    // getOrCreateCharactersSheet() uses for Player Name -- an existing
    // deployment shouldn't need a manual sheet edit. Cache-gated so
    // this doesn't re-read the header row on every one of the ~5s
    // polls every open Notes panel already makes.
    const cache = CacheService.getScriptCache();
    if (cache.get('cell_notes_columns_ensured') !== '1') {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      ['pinned', 'tags'].forEach(function (col) {
        if (headers.indexOf(col) === -1) {
          sheet.getRange(1, sheet.getLastColumn() + 1).setValue(col);
          headers.push(col);
        }
      });
      cache.put('cell_notes_columns_ensured', '1', 21600);
    }
  }
  return sheet;
}

// Every open notes panel polls this every ~5s. Caches the RAW
// (unfiltered) row set per Cell for a few seconds so a burst of
// simultaneous polls from several players' browsers shares one Sheets
// read -- same reasoning as getPlaylist()'s cache -- then filters on
// every single call, cached or not: the requester's own blocks come
// back in full, every other Agent's blocks are filtered to shared
// blocks only. The raw cache is never itself sent to a browser, so
// caching can never leak a stale filtered view to the wrong requester.
function listCellNotes(cellId, agentCode, callback) {
  cellId = (cellId || '').trim();
  const requester = (agentCode || '').trim().toUpperCase();
  const result = { status: 'OK', notes: {} };
  if (!cellId) {
    return respond_(result, callback);
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = 'cell_notes_raw_' + cellId;
  let rows;
  const cached = cache.get(cacheKey);
  if (cached) {
    rows = JSON.parse(cached);
  } else {
    const sheet = getOrCreateCellNotesSheet();
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const cellCol = headers.indexOf('cell_id');
    const idCol = headers.indexOf('block_id');
    const codeCol = headers.indexOf('agent_code');
    const typeCol = headers.indexOf('block_type');
    const textCol = headers.indexOf('text');
    const sharedCol = headers.indexOf('shared');
    const sortCol = headers.indexOf('sort_order');
    const createdCol = headers.indexOf('created_at');
    const updatedCol = headers.indexOf('updated_at');
    const pinnedCol = headers.indexOf('pinned');
    const tagsCol = headers.indexOf('tags');
    rows = [];
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][cellCol]).trim() !== cellId) continue;
      rows.push({
        block_id: data[i][idCol],
        agent_code: String(data[i][codeCol] || '').trim().toUpperCase(),
        block_type: data[i][typeCol] || 'paragraph',
        text: data[i][textCol] || '',
        shared: asBoolean_(data[i][sharedCol]),
        sort_order: Number(data[i][sortCol]) || 0,
        created_at: (createdCol !== -1 && data[i][createdCol]) || 0,
        updated_at: data[i][updatedCol] || 0,
        pinned: pinnedCol !== -1 && asBoolean_(data[i][pinnedCol]),
        tags: (tagsCol !== -1 && data[i][tagsCol]) || '[]'
      });
    }
    cache.put(cacheKey, JSON.stringify(rows), 3);
  }

  rows.forEach(function (row) {
    if (row.agent_code !== requester && !row.shared) return; // private, not yours -- never included
    const list = result.notes[row.agent_code] || (result.notes[row.agent_code] = []);
    list.push({
      block_id: row.block_id, agent_code: row.agent_code, block_type: row.block_type, text: row.text,
      shared: row.shared, sort_order: row.sort_order, created_at: row.created_at, updated_at: row.updated_at,
      pinned: row.pinned, tags: row.tags
    });
  });

  // Bundled into the same response rather than a separate round trip --
  // the panel needs both together to render the combined Shared tab
  // (every visible block, attributed to its author's chosen color/font).
  result.identities = getAgentIdentitiesMap();

  return respond_(result, callback);
}

// saveNoteBlock()/deleteNoteBlock() removed -- notes/notes.js writes
// note block CONTENT straight to Firestore now (see
// saveNoteBlockFirestore_()/deleteNoteBlockFirestore_() there and the
// doPost dispatch comment above). CellNotes itself is still read here
// (listCellNotes(), for the identities/legacy poll) and written by
// migrateSoloNotesToCell_() when a Handler assigns a solo Agent to a
// real Cell -- only the two player-facing write actions are gone.

// ── Player Notes identity: each Agent picks a color (and a handwriting
// font) once, the first time they open Notes -- used to attribute their
// contributions in the combined Shared tab, and stored server-side
// (not just localStorage) so it's remembered across devices for that
// Agent Code. Self-provisions its own "AgentIdentity" sheet, upserted
// by agent_code. ──
function getOrCreateAgentIdentitySheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('AgentIdentity');
  if (!sheet) {
    sheet = ss.insertSheet('AgentIdentity');
    sheet.getRange(1, 1, 1, 4).setValues([['agent_code', 'color', 'font', 'updated_at']]);
  }
  return sheet;
}

function saveAgentIdentity(data) {
  const agentCode = (data.agent_code || '').trim().toUpperCase();
  if (!agentCode) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'agent_code is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateAgentIdentitySheet();
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const cols = headerMap_(headers);
  const missing = requireColumns_(cols, ['agent_code', 'color', 'font', 'updated_at']);
  if (missing) return missing;
  const now = new Date().getTime();
  // Every list_cell_notes bundles this map in -- keep it in step with
  // any identity change instead of serving a stale color/font for up
  // to the cache's own TTL.
  CacheService.getScriptCache().remove('agent_identities_map');
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][cols.agent_code]).trim().toUpperCase() === agentCode) {
      const row = values[i];
      row[cols.color] = data.color || '';
      row[cols.font] = data.font || '';
      row[cols.updated_at] = now;
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([row]);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  const newRow = new Array(headers.length).fill('');
  newRow[cols.agent_code] = agentCode;
  newRow[cols.color] = data.color || '';
  newRow[cols.font] = data.font || '';
  newRow[cols.updated_at] = now;
  sheet.appendRow(newRow);
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
}

// Bundled into every list_cell_notes response (every open Notes panel
// polls ~5s), so despite being small (one row per Agent who's ever
// opened Notes), a full scan on every single poll adds up -- same
// short-TTL cache-then-invalidate-on-write pattern listCellNotes()
// itself already uses for the raw block rows, invalidated in
// saveAgentIdentity() above.
function getAgentIdentitiesMap() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('agent_identities_map');
  if (cached) return JSON.parse(cached);
  const sheet = getOrCreateAgentIdentitySheet();
  const values = sheet.getDataRange().getValues();
  const cols = headerMap_(values[0]);
  const map = {};
  for (let i = 1; i < values.length; i++) {
    const code = String(values[i][cols.agent_code] || '').trim().toUpperCase();
    if (!code) continue;
    map[code] = { color: values[i][cols.color] || '', font: values[i][cols.font] || '' };
  }
  cache.put('agent_identities_map', JSON.stringify(map), 3);
  return map;
}

// ── A-Cell Evidence Locker (formerly "Handouts"): a shared clue/
// document log the Handler files, now organized into per-Operation
// folders within a Cell, gated by a Released toggle (filed doesn't
// mean visible -- the Handler flips this on when ready) and an
// optional per-Agent restricted_to allowlist (empty = every member of
// cell_id once released). A photo sent as a raw data URI gets
// uploaded to Drive and only the gdrive: link is stored (see
// resolveEvidencePhoto_() below) -- same pattern already used for
// Face/Outfit Plates and Track Library uploads, to stay well clear of
// Sheets' ~50,000-char cell limit.
//
// Self-provisions its sheet by renaming a pre-existing "Handouts"
// sheet to "Evidence" in place (existing rows carry over untouched --
// same self-healing-migration spirit as every column migration in
// this file, just for the sheet's own name) rather than requiring a
// manual re-file of every already-filed handout. Every row created
// before this migration has released left blank (falsy) by design --
// nothing already-filed suddenly becomes visible to players the
// moment this deploys; each needs one manual Release click in the new
// Evidence Locker UI, same as any newly-filed item.
function getOrCreateEvidenceSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('Evidence');
  if (!sheet) {
    const legacy = ss.getSheetByName('Handouts');
    if (legacy) {
      legacy.setName('Evidence');
      sheet = legacy;
    } else {
      sheet = ss.insertSheet('Evidence');
      sheet.getRange(1, 1, 1, 9).setValues([[
        'evidence_id', 'title', 'body', 'photo', 'cell_id', 'created_at',
        'operation_id', 'released', 'restricted_to'
      ]]);
      return sheet;
    }
  }
  // Migration-safe column additions, same cache-gated pattern
  // getOrCreateCellNotesSheet() uses for pinned/tags -- covers both a
  // freshly-renamed legacy Handouts sheet and one from an even older
  // deploy that predates this whole feature.
  //
  // *_v2 cache key (not the original name) is deliberate: a live bug
  // report traced this whole feature down to legacy.setName('Evidence')
  // above only renaming the SHEET TAB, never its own header row --
  // every create/update_evidence has been failing closed on
  // requireColumns_() rejecting a header row that still says
  // handout_id, not evidence_id, since the very first deploy of this
  // feature (a real live spreadsheet's actual header row, confirmed).
  // The old cache key could already be sitting at '1' on some
  // deployments from before this fix existed, which would silently
  // skip the one-time rename below for up to its own TTL -- a new key
  // name guarantees this runs on the very next call after redeploy
  // instead of waiting out a stale flag.
  const cache = CacheService.getScriptCache();
  if (cache.get('evidence_columns_ensured_v2') !== '1') {
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const handoutIdCol = headers.indexOf('handout_id');
    if (handoutIdCol !== -1 && headers.indexOf('evidence_id') === -1) {
      sheet.getRange(1, handoutIdCol + 1).setValue('evidence_id');
      headers[handoutIdCol] = 'evidence_id';
    }
    ['operation_id', 'released', 'restricted_to'].forEach(function (col) {
      if (headers.indexOf(col) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(col);
        headers.push(col);
      }
    });
    cache.put('evidence_columns_ensured_v2', '1', 21600);
  }
  return sheet;
}

// A photo sent as a raw data URI gets uploaded to Drive (via the same
// saveImageToDrive() every other image path in this file already
// uses) and only the gdrive: link is persisted. An already-resolved
// gdrive: link, a pre-migration legacy data URI already on file that
// wasn't touched this save, or an empty string all pass through
// unchanged -- so re-saving an evidence item without picking a new
// photo doesn't re-upload it.
// The evidence photo field can carry a PDF as well as an image now --
// saveImageToDrive() already derives the real Blob mimeType from the data
// URI itself (a PDF uploads and opens correctly regardless of filename),
// but the filename it's given still needs a matching extension rather
// than a hardcoded ".png", or a real PDF ends up named "Case File.png" in
// Drive -- confusing/wrong if a Handler ever downloads it directly.
function extensionForDataUri_(dataUri) {
  var mime = dataUri.split(';')[0].split(':')[1] || '';
  if (mime === 'application/pdf') return '.pdf';
  if (mime.indexOf('image/') === 0) return '.' + mime.slice('image/'.length);
  return '';
}

function resolveEvidencePhoto_(photo, title) {
  photo = photo || '';
  if (!photo || photo.indexOf('data:') !== 0) return photo;
  return saveImageToDrive(photo, (title || 'evidence') + extensionForDataUri_(photo), 'Evidence');
}

// Every Agent Code this Cells sheet lists as a member of at least one
// Cell, mapped to the set of cell_ids they're in. Used by listEvidence()'s
// player-mode filtering below -- an Agent only ever sees evidence
// scoped to a Cell they actually belong to (or campaign-wide,
// cell_id blank).
// Called on every single listEvidence() request for every player (see
// below) -- was a full, uncached Cells sheet scan every time, unlike
// every other hot read path in this file (listCellNotes/getPlaylist/
// getAgentIdentitiesMap all cache their own raw scan for a
// few seconds; this one never did). Live-reported as "Evidence takes a
// while to load" on agent-hub.html. Caches the {cell_id: [member_codes]}
// shape (not the final per-agent boolean map, which would need its own
// cache entry per requester) so a burst of players loading Evidence
// around the same time shares one Cells read instead of each triggering
// its own.
function cellsMemberMap_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('cells_member_map');
  if (cached) return JSON.parse(cached);
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('cell_id');
  const membersCol = headers.indexOf('member_codes');
  const map = {};
  for (let i = 1; i < data.length; i++) {
    const cellId = data[i][idCol];
    if (!cellId) continue;
    let members = [];
    try { members = JSON.parse(data[i][membersCol] || '[]'); } catch (e) { members = []; }
    map[cellId] = members;
  }
  cache.put('cells_member_map', JSON.stringify(map), 3);
  return map;
}

function cellIdsForAgent_(agentCode) {
  const code = String(agentCode || '').trim().toUpperCase();
  const out = {};
  if (!code) return out;
  const map = cellsMemberMap_();
  Object.keys(map).forEach(function (cellId) {
    if (map[cellId].indexOf(code) !== -1) out[cellId] = true;
  });
  return out;
}

// Firestore's list-query security rules can only ever prove a query
// safe when the rule's own condition is a subset check against the
// SAME field the query already filtered on (e.g. an array-contains-any
// query paired with a resource.data.field.hasAny() rule) -- it can't
// evaluate an arbitrary per-document membership lookup the way
// listEvidence()'s own filtering above does (cell_id -> Cells sheet ->
// member_codes, intersected with restricted_to) without rejecting the
// whole query as unprovable. So the *resolved* set of Agent Codes
// allowed to see a given (released) item is denormalized onto the
// Firestore mirror as its own field, recomputed on every write that
// could change it -- this function is the single source of truth for
// that computation, shared by createEvidence/updateEvidence (item
// itself changed) and updateCellMembers (an affected Cell's membership
// changed instead). 'ALL' is a sentinel for "every Agent" (released,
// no cell_id, no restricted_to) -- there's no way to enumerate every
// Agent Code that might ever exist, so the client instead queries
// array-contains-any([myCode, 'ALL']) and this is the other member of
// that pair. An unreleased item resolves to [] (nobody but the
// Handler, who reads via a separate isHandler() rule, not this field).
function evidenceVisibleTo_(released, cellId, restrictedTo) {
  if (!released) return [];
  restrictedTo = restrictedTo || [];
  let allowed = null; // null == "everyone" until a scoping rule narrows it
  if (cellId) {
    allowed = (cellsMemberMap_()[cellId] || []).slice();
  }
  if (restrictedTo.length) {
    allowed = allowed === null ? restrictedTo.slice()
      : allowed.filter(function (code) { return restrictedTo.indexOf(code) !== -1; });
  }
  return allowed === null ? ['ALL'] : allowed;
}

// Called after a Cell's member_codes change (updateCellMembers) --
// every Evidence item scoped to that Cell has a visible_to that may now
// be stale (someone added or removed), regardless of whether that item
// also carries its own restricted_to on top. cellsMemberMap_()'s cache
// must already be cleared by the caller before this runs, or this
// would just recompute the same stale membership.
function recomputeEvidenceVisibleToForCell_(cellId) {
  const sheet = getOrCreateEvidenceSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  if (cols.evidence_id === undefined) return;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (String(row[cols.cell_id] || '').trim() !== cellId) continue;
    const evidenceId = row[cols.evidence_id];
    if (!evidenceId) continue;
    let restrictedTo = [];
    try { restrictedTo = JSON.parse(row[cols.restricted_to] || '[]'); } catch (e) { restrictedTo = []; }
    const visibleTo = evidenceVisibleTo_(asBoolean_(row[cols.released]), cellId, restrictedTo);
    firestoreDualPatch_('evidence', evidenceId, { visible_to: visibleTo });
  }
}

// One-time backfill (Phase 5): Evidence had NO Firestore dual-write at
// all before this phase (createEvidence/updateEvidence only just
// started calling firestoreDualWrite_ today), so every Evidence item
// that already existed before this patch was pasted in has no
// Firestore document at all -- invisible to the new visible_to
// array-contains-any client queries, not just missing that one field.
// Run this ONCE from the Apps Script editor (select it in the function
// dropdown next to the Run button, then Run) after pasting this patch
// in -- it full-document-upserts (firestoreDualWrite_, not a patch)
// every row currently in the Evidence sheet, same field shape
// createEvidence/updateEvidence already write, so a row with no doc
// yet gets one fully created, not a fragment. Safe to re-run any time
// (idempotent -- always recomputes from the Sheet's current state).
function backfillEvidenceVisibleTo_() {
  const sheet = getOrCreateEvidenceSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  let count = 0;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const evidenceId = row[cols.evidence_id];
    if (!evidenceId) continue;
    let restrictedTo = [];
    try { restrictedTo = JSON.parse(row[cols.restricted_to] || '[]'); } catch (e) { restrictedTo = []; }
    const released = asBoolean_(row[cols.released]);
    const cellId = row[cols.cell_id] || '';
    firestoreDualWrite_('evidence', evidenceId, {
      title: row[cols.title] || '', body: row[cols.body] || '', photo: row[cols.photo] || '',
      cell_id: cellId, created_at: row[cols.created_at] || 0, operation_id: row[cols.operation_id] || '',
      released: released, restricted_to: restrictedTo,
      visible_to: evidenceVisibleTo_(released, cellId, restrictedTo)
    });
    count++;
  }
  Logger.log('backfillEvidenceVisibleTo_: wrote ' + count + ' Evidence documents to Firestore.');
}

function listOperations(callback) {
  const sheet = getOrCreateOperationsSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  const operations = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[cols.operation_id]) continue;
    operations.push({
      operation_id: row[cols.operation_id],
      cell_id: row[cols.cell_id] || '',
      name: row[cols.name] || '',
      created_at: row[cols.created_at] || ''
    });
  }
  return respond_({ status: 'OK', operations: operations }, callback);
}

// A-Cell Evidence Locker: two-tier read, same shape listCellNotes()
// established. A valid Handler id_token (verifyHandlerIdToken_) sees
// every item, including still-unreleased ones and each item's full
// restricted_to list -- needed for the management UI to actually let
// the Handler toggle those things. Without one, this filters to
// released items scoped to a Cell the requesting agent_code actually
// belongs to (or campaign-wide) and not restricted away from them --
// or, with no agent_code at all, just released + fully-unrestricted
// items (matches how list_cells/list_handouts already stayed reachable
// with zero identifying info, see this action's own doGet comment).
// Every field listEvidence() below could ever need for ANY requester
// (Handler or player) -- cached raw and unfiltered for a few seconds,
// same "cache the raw scan, filter fresh on every call" pattern
// listCellNotes() already uses for the identical reason (its response
// also differs per requester, so the FINAL filtered JSON can't be the
// cache value the way getPlaylist's can). Was a fresh full-sheet
// scan on every single Evidence read before this -- for every player,
// every load -- live-reported as "Evidence takes a while to load" on
// agent-hub.html.
function evidenceRawRows_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('evidence_raw');
  if (cached) return JSON.parse(cached);
  const sheet = getOrCreateEvidenceSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[cols.evidence_id]) continue;
    let restrictedTo = [];
    try { restrictedTo = JSON.parse(row[cols.restricted_to] || '[]'); } catch (e) { restrictedTo = []; }
    rows.push({
      evidence_id: row[cols.evidence_id],
      title: row[cols.title] || '',
      body: row[cols.body] || '',
      photo: row[cols.photo] || '',
      cell_id: row[cols.cell_id] || '',
      operation_id: row[cols.operation_id] || '',
      created_at: row[cols.created_at] || '',
      released: asBoolean_(row[cols.released]),
      restricted_to: restrictedTo
    });
  }
  cache.put('evidence_raw', JSON.stringify(rows), 3);
  return rows;
}

function listEvidence(params, callback) {
  const rawRows = evidenceRawRows_();

  const isHandler = verifyHandlerIdToken_(params && params.id_token);
  const requesterCode = String((params && params.agent_code) || '').trim().toUpperCase();
  const requesterCells = isHandler ? null : cellIdsForAgent_(requesterCode);

  const evidence = [];
  rawRows.forEach(function (row) {
    const released = row.released;
    const restrictedTo = row.restricted_to;
    const cellId = row.cell_id;

    if (!isHandler) {
      if (!released) return;
      if (cellId && !(requesterCells && requesterCells[cellId])) return;
      if (restrictedTo.length && requesterCode && restrictedTo.indexOf(requesterCode) === -1) return;
      if (restrictedTo.length && !requesterCode) return;
    }

    evidence.push({
      evidence_id: row.evidence_id,
      title: row.title,
      body: row.body,
      photo: row.photo,
      cell_id: cellId,
      operation_id: row.operation_id,
      created_at: row.created_at,
      released: released,
      // Only the Handler view needs the actual allowlist (to edit it);
      // a player already implicitly passed this check above just by
      // being in the response at all.
      restricted_to: isHandler ? restrictedTo : undefined
    });
  });

  const result = { status: 'OK', evidence: evidence };
  if (!isHandler && requesterCode) {
    result.seen = seenEvidenceIdsFor_(requesterCode);
  }
  return respond_(result, callback);
}

// TEMP DIAGNOSTIC (read-only, safe to delete after use): for every row
// in the Evidence sheet, checks whether a matching document actually
// exists in the Firestore evidence/ mirror -- root-causing "I added
// evidence and it saved, but it never shows up in the live Evidence
// Locker." createEvidence()/updateEvidence() dual-write via
// firestoreDualWrite_(), which (before the HTTP-status-logging fix
// alongside this function) silently swallowed a failed write with
// muteHttpExceptions:true and never logged anything -- the Sheet row
// always exists because that write is unconditional, so this is the
// only way to tell a truly-missing mirror doc apart from a real client
// display bug. Run via runDiagnoseEvidenceNow() below, NOT this
// function directly -- the Apps Script editor's function dropdown
// hides anything ending in "_".
function diagnoseEvidenceFirestore_() {
  const out = [];
  const token = getFirestoreAccessToken_();
  if (!token) {
    out.push('Firestore dual-write not configured (no token) -- cannot check the mirror at all.');
    return out.join('\n');
  }
  const rows = evidenceRawRows_();
  out.push('Evidence sheet rows: ' + rows.length);
  out.push('');
  let missing = 0;
  rows.forEach(function (row) {
    const resp = UrlFetchApp.fetch(firestoreDocUrl_('evidence', row.evidence_id), {
      method: 'get',
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const ok = code >= 200 && code < 300;
    if (!ok) missing++;
    out.push((ok ? 'OK  ' : '*** MISSING (HTTP ' + code + ') ') + row.evidence_id +
      ' -- "' + row.title + '" (cell_id: ' + (row.cell_id || '(none)') + ', operation_id: ' + (row.operation_id || '(none)') + ')');
  });
  out.push('');
  out.push(missing === 0
    ? 'All ' + rows.length + ' Evidence rows have a matching Firestore document.'
    : missing + ' of ' + rows.length + ' Evidence rows are MISSING from Firestore -- run runBackfillEvidenceNow() to fix.');
  return out.join('\n');
}

function runDiagnoseEvidenceNow() {
  Logger.log(diagnoseEvidenceFirestore_());
}

// TEMP DIAGNOSTIC (read-only, safe to delete after use): all 16
// Evidence rows already confirmed present in Firestore by
// diagnoseEvidenceFirestore_() above -- ruling out a lost dual-write --
// so "No evidence filed here yet" under a specific Cell + Operation
// most likely means the evidence landed under a DIFFERENT Cell/
// Operation than the one currently selected. cell_id/operation_id are
// opaque generated strings, unreadable on their own; this resolves each
// Evidence row's cell_id and operation_id to their actual Cell/Operation
// NAMES (as they'd appear in the A-Cell dropdowns) side by side, so a
// mismatch against what's on screen (Cell "Impossible" / Operation
// "Dorchester House at Night") is immediately visible. Run via
// runDiagnoseEvidencePlacementNow() below, not this function directly.
function diagnoseEvidencePlacement_() {
  const out = [];

  const cellNames = {};
  getOrCreateCellsSheet().getDataRange().getValues().slice(1).forEach(function (row) {
    if (row[0]) cellNames[row[0]] = row[1] || '(unnamed cell)';
  });

  const opNames = {};
  getOrCreateOperationsSheet().getDataRange().getValues().slice(1).forEach(function (row) {
    if (row[0]) opNames[row[0]] = { name: row[2] || '(unnamed operation)', cell_id: row[1] || '' };
  });

  out.push('=== Cells ===');
  Object.keys(cellNames).forEach(function (id) { out.push(id + ' -> "' + cellNames[id] + '"'); });

  out.push('');
  out.push('=== Operations ===');
  Object.keys(opNames).forEach(function (id) {
    out.push(id + ' -> "' + opNames[id].name + '" (under Cell "' + (cellNames[opNames[id].cell_id] || opNames[id].cell_id) + '")');
  });

  out.push('');
  out.push('=== Evidence, resolved ===');
  evidenceRawRows_().forEach(function (row) {
    const cellName = row.cell_id ? (cellNames[row.cell_id] || '*** UNKNOWN CELL ID: ' + row.cell_id) : '(no cell_id)';
    const opName = row.operation_id ? (opNames[row.operation_id] ? opNames[row.operation_id].name : '*** UNKNOWN OPERATION ID: ' + row.operation_id) : '(no operation_id -- Unfiled)';
    out.push('"' + row.title + '" -- Cell: ' + cellName + ' | Operation: ' + opName + ' | released: ' + row.released);
  });

  return out.join('\n');
}

function runDiagnoseEvidencePlacementNow() {
  Logger.log(diagnoseEvidencePlacement_());
}

// TEMP DIAGNOSTIC (read-only, safe to delete after use): every prior
// Evidence diagnostic above talks to Firestore via this Script
// Property, using a service-account token that bypasses security rules
// entirely -- it says nothing about whether the CLIENT (a-cell.html,
// signed in as Handler through Firebase Auth) is reading from the same
// Firestore project at all. a-cell.html's own client-side Firebase
// config hardcodes projectId 'dg-app-b3447' -- if this Script Property
// was ever set to a different project (a leftover from an early setup
// attempt, a typo, a second project created along the way), every
// dual-write above would keep landing somewhere the live client can
// never see, no matter how correct the client's own sign-in and
// security rules are. Run via runShowFirestoreProjectIdNow().
function runShowFirestoreProjectIdNow() {
  const configured = PropertiesService.getScriptProperties().getProperty(FIRESTORE_PROJECT_ID_PROPERTY);
  Logger.log('FIRESTORE_PROJECT_ID Script Property: ' + configured);
  Logger.log('a-cell.html client config projectId:  dg-app-b3447');
  Logger.log(configured === 'dg-app-b3447' ? 'MATCH -- not the cause.' : '*** MISMATCH -- this is very likely the whole problem. ***');
}

// ONE-SHOT REPAIR (safe to re-run; a no-op for rows already in
// Firestore): re-sends every Evidence sheet row through the exact same
// firestoreDualWrite_() call createEvidence()/updateEvidence() already
// use, so any row that silently failed to reach Firestore before the
// logging fix above gets a second, now-visible attempt. Run via
// runBackfillEvidenceNow(), NOT this function directly (see the
// underscore-hides-from-dropdown note above).
function backfillMissingEvidenceToFirestore_() {
  const rows = evidenceRawRows_();
  let written = 0;
  rows.forEach(function (row) {
    firestoreDualWrite_('evidence', row.evidence_id, {
      title: row.title, body: row.body, photo: row.photo, cell_id: row.cell_id,
      created_at: row.created_at, operation_id: row.operation_id,
      released: row.released, restricted_to: row.restricted_to,
      visible_to: evidenceVisibleTo_(row.released, row.cell_id, row.restricted_to)
    });
    written++;
  });
  Logger.log('Re-sent ' + written + ' Evidence rows to Firestore. Run runDiagnoseEvidenceNow() again to confirm.');
}

function runBackfillEvidenceNow() {
  backfillMissingEvidenceToFirestore_();
}

function createEvidence(data) {
  const title = (data.title || '').trim();
  if (!title) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'title is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateEvidenceSheet();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const cols = headerMap_(headers);
  const missing = requireColumns_(cols, ['evidence_id', 'title', 'body', 'photo', 'cell_id', 'created_at', 'operation_id', 'released', 'restricted_to']);
  if (missing) return missing;
  // Phase 4 (Firebase Storage): when the client is uploading a photo
  // directly to Storage (see a-cell.html's ensureHandlerSignedIn()),
  // it needs to know the evidence_id BEFORE this call so the upload's
  // own path (evidence/{evidence_id}.{ext}) is known -- accepts a
  // client-supplied id for that case, same pattern uploadTrack()'s
  // storage_url branch already uses; falls back to generating one here
  // as before when the caller doesn't send one (a text-only save, or
  // any older client).
  const evidenceId = (data.evidence_id || '').trim() ||
    ('evidence_' + new Date().getTime() + '_' + Math.floor(Math.random() * 100000).toString(36));
  let photo;
  try { photo = resolveEvidencePhoto_(data.photo, title); } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Image upload failed: ' + err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const row = new Array(headers.length).fill('');
  row[cols.evidence_id] = evidenceId;
  row[cols.title] = title;
  row[cols.body] = data.body || '';
  row[cols.photo] = photo;
  row[cols.cell_id] = data.cell_id || '';
  row[cols.created_at] = new Date().getTime();
  row[cols.operation_id] = data.operation_id || '';
  row[cols.released] = data.released ? 1 : 0;
  const restrictedToStr = typeof data.restricted_to === 'string' ? data.restricted_to : '[]';
  row[cols.restricted_to] = restrictedToStr;
  sheet.appendRow(row);
  CacheService.getScriptCache().remove('evidence_raw');
  let restrictedToArr = [];
  try { restrictedToArr = JSON.parse(restrictedToStr); } catch (e) { restrictedToArr = []; }
  firestoreDualWrite_('evidence', evidenceId, {
    title: title, body: data.body || '', photo: photo, cell_id: data.cell_id || '',
    created_at: row[cols.created_at], operation_id: data.operation_id || '',
    released: !!data.released, restricted_to: restrictedToArr,
    visible_to: evidenceVisibleTo_(!!data.released, data.cell_id || '', restrictedToArr)
  });
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK', evidence_id: evidenceId })).setMimeType(ContentService.MimeType.JSON);
}

function updateEvidence(data) {
  if (!data.evidence_id) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'evidence_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateEvidenceSheet();
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const cols = headerMap_(headers);
  const missing = requireColumns_(cols, ['evidence_id', 'title', 'body', 'photo', 'cell_id', 'operation_id', 'released', 'restricted_to']);
  if (missing) return missing;
  for (let i = 1; i < values.length; i++) {
    if (values[i][cols.evidence_id] === data.evidence_id) {
      const row = values[i];
      row[cols.title] = data.title || '';
      row[cols.body] = data.body || '';
      // Only re-resolves through Drive if the client actually sent a
      // fresh raw data URI (a new photo picked this edit) -- an
      // unchanged gdrive: link or empty string passes straight through,
      // see resolveEvidencePhoto_().
      try { row[cols.photo] = resolveEvidencePhoto_(data.photo, data.title); } catch (err) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Image upload failed: ' + err.message }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      row[cols.cell_id] = data.cell_id || '';
      row[cols.operation_id] = data.operation_id || '';
      row[cols.released] = data.released ? 1 : 0;
      const restrictedToStr = typeof data.restricted_to === 'string' ? data.restricted_to : '[]';
      row[cols.restricted_to] = restrictedToStr;
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([row]);
      CacheService.getScriptCache().remove('evidence_raw');
      let restrictedToArr = [];
      try { restrictedToArr = JSON.parse(restrictedToStr); } catch (e) { restrictedToArr = []; }
      firestoreDualWrite_('evidence', data.evidence_id, {
        title: data.title || '', body: data.body || '', photo: row[cols.photo] || '',
        cell_id: data.cell_id || '', created_at: row[cols.created_at] || 0,
        operation_id: data.operation_id || '', released: !!data.released,
        restricted_to: restrictedToArr,
        visible_to: evidenceVisibleTo_(!!data.released, data.cell_id || '', restrictedToArr)
      });
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

function deleteEvidence(evidenceId) {
  if (!evidenceId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'evidence_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateEvidenceSheet();
  const data = sheet.getDataRange().getValues();
  const idCol = data[0].indexOf('evidence_id');
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][idCol] === evidenceId) {
      sheet.deleteRow(i + 1);
      CacheService.getScriptCache().remove('evidence_raw');
      firestoreDualDelete_('evidence', evidenceId);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ── A-Cell Evidence Locker: Operations are the per-Cell folders
// evidence gets filed under. One Cell per Operation, deliberately --
// no shared/cross-Cell Operations, matching the user's own actual
// campaign structure (each Cell runs its own case load). ──
function getOrCreateOperationsSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('Operations');
  if (!sheet) {
    sheet = ss.insertSheet('Operations');
    sheet.getRange(1, 1, 1, 4).setValues([['operation_id', 'cell_id', 'name', 'created_at']]);
  }
  return sheet;
}

function createOperation(data) {
  const name = (data.name || '').trim();
  const cellId = (data.cell_id || '').trim();
  if (!name || !cellId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'name and cell_id are required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateOperationsSheet();
  const operationId = 'operation_' + new Date().getTime() + '_' + Math.floor(Math.random() * 100000).toString(36);
  const createdAt = new Date().getTime();
  sheet.appendRow([operationId, cellId, name, createdAt]);
  firestoreDualWrite_('operations', operationId, { operation_id: operationId, cell_id: cellId, name: name, created_at: createdAt });
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK', operation_id: operationId })).setMimeType(ContentService.MimeType.JSON);
}

// One-time repair: Operations only started mirroring to Firestore on
// 2026-09-19 (createOperation's dual-write), so any Operation made
// before that exists only in this Sheet. A-Cell Evidence, Agent Hub
// and Notes now read Operation names from Firestore first and only ask
// this Sheet when one is missing -- running this once makes that
// fallback unnecessary. Safe to re-run: it rewrites each Operation's
// Firestore doc from its Sheet row (the Sheet is the source of truth)
// and touches nothing else. Run from the Apps Script editor: pick
// runBackfillOperationsToFirestoreNow in the Run dropdown.
function backfillOperationsToFirestore_() {
  const sheet = getOrCreateOperationsSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  let written = 0;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const operationId = row[cols.operation_id];
    if (!operationId) continue;
    firestoreDualWrite_('operations', operationId, {
      operation_id: operationId,
      cell_id: row[cols.cell_id] || '',
      name: row[cols.name] || '',
      created_at: row[cols.created_at] || ''
    });
    written++;
  }
  Logger.log('Re-sent ' + written + ' Operation rows to Firestore.');
}

function runBackfillOperationsToFirestoreNow() {
  backfillOperationsToFirestore_();
}

function updateOperation(data) {
  if (!data.operation_id) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'operation_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateOperationsSheet();
  const values = sheet.getDataRange().getValues();
  const cols = headerMap_(values[0]);
  for (let i = 1; i < values.length; i++) {
    if (values[i][cols.operation_id] === data.operation_id) {
      const name = (data.name || '').trim();
      sheet.getRange(i + 1, cols.name + 1).setValue(name);
      firestoreDualPatch_('operations', data.operation_id, { name: name });
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// Deleting an Operation does NOT delete or hide the evidence filed
// under it -- those rows just keep a now-dangling operation_id, which
// listEvidence()/the A-Cell UI already treat the same as "unfiled"
// (only an exact operation_id match puts an item in a folder; a
// stale/unknown one simply won't match any folder shown). Simpler and
// safer than a cascading delete that could silently take evidence
// down with its folder.
function deleteOperation(operationId) {
  if (!operationId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'operation_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateOperationsSheet();
  const data = sheet.getDataRange().getValues();
  const idCol = data[0].indexOf('operation_id');
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][idCol] === operationId) {
      sheet.deleteRow(i + 1);
      firestoreDualDelete_('operations', operationId);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ── A-Cell Evidence Locker: which evidence each Agent has actually
// opened, so Notes can show an unseen dot only for items they truly
// haven't looked at yet, kept in sync across every device that Agent
// uses (the one place in this feature worth a small server-tracked
// table over a purely local flag, per the user's own call). ──
function getOrCreateEvidenceSeenSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('EvidenceSeen');
  if (!sheet) {
    sheet = ss.insertSheet('EvidenceSeen');
    sheet.getRange(1, 1, 1, 3).setValues([['agent_code', 'evidence_id', 'seen_at']]);
  }
  return sheet;
}

// Every evidence_id one Agent has ever opened, as a lookup map --
// used by listEvidence() to bundle each item's own seen:bool without
// a per-item extra read.
function seenEvidenceIdsFor_(agentCode) {
  const code = String(agentCode || '').trim().toUpperCase();
  const out = {};
  if (!code) return out;
  const sheet = getOrCreateEvidenceSeenSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][cols.agent_code] || '').trim().toUpperCase() === code) {
      out[data[i][cols.evidence_id]] = true;
    }
  }
  return out;
}

function markEvidenceSeen(agentCode, evidenceId) {
  const code = String(agentCode || '').trim().toUpperCase();
  const evId = String(evidenceId || '').trim();
  if (!code || !evId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'agent_code and evidence_id are required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return withScriptLock(function () {
    const sheet = getOrCreateEvidenceSeenSheet();
    const data = sheet.getDataRange().getValues();
    const cols = headerMap_(data[0]);
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][cols.agent_code] || '').trim().toUpperCase() === code && data[i][cols.evidence_id] === evId) {
        // Already marked seen -- a no-op re-post (e.g. reopening it
        // later) shouldn't grow a duplicate row.
        return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
      }
    }
    sheet.appendRow([code, evId, new Date().getTime()]);
    return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
  });
}

// ── Client-side JS-error telemetry (assets/js-error-banner.js): a
// persistent log of every uncaught error/unhandled rejection any page
// throws, alongside the existing on-screen banner. Added after the
// 2026-09-10 incident, where live players reported the app broken in
// several different ways across several different pages at once, but
// nothing recorded any of it anywhere -- the only on-screen error
// visibility that existed was a banner on a-cell.html alone, which
// only helps if someone happens to be watching that exact screen at
// the exact moment. This is a debugging tool, not permanent data --
// purgeOldClientErrors() below keeps it from growing unbounded. ──
function getOrCreateClientErrorsSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('ClientErrors');
  if (!sheet) {
    sheet = ss.insertSheet('ClientErrors');
    sheet.getRange(1, 1, 1, 10).setValues([[
      'logged_at', 'session_id', 'kind', 'message', 'filename', 'lineno',
      'colno', 'stack', 'page', 'agent_code'
    ]]);
  }
  return sheet;
}

const CLIENT_ERROR_RETENTION_MS = 14 * 24 * 60 * 60 * 1000; // 14 days -- a debugging aid, not an archive

function purgeOldClientErrors_(sheet) {
  const cutoff = new Date().getTime() - CLIENT_ERROR_RETENTION_MS;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let firstKeep = -1;
  for (let i = 0; i < values.length; i++) {
    if (new Date(values[i][0]).getTime() >= cutoff) { firstKeep = i; break; }
  }
  // Rows are appended in chronological order, so every expired row is a
  // contiguous block at the top -- one deleteRows() call instead of a
  // per-row scan-and-delete.
  if (firstKeep === -1) { if (values.length) sheet.deleteRows(2, values.length); }
  else if (firstKeep > 0) { sheet.deleteRows(2, firstKeep); }
}

// Per-session_id cap (not per-Agent/IP -- there's no reliable identity
// here beyond what the client sends itself) so one runaway retry loop
// on one device can't fill the sheet -- the client already self-caps
// at 25 reports per page load, this is defense in depth against a
// client that's been tampered with or a future bug in that cap itself.
function logClientError(data) {
  const sessionId = String(data.session_id || 'unknown').slice(0, 64);
  const cache = CacheService.getScriptCache();
  const rateKey = 'client_err_rl_' + sessionId;
  const count = Number(cache.get(rateKey)) || 0;
  if (count >= 40) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
  }
  cache.put(rateKey, String(count + 1), 3600);
  // Real report, 2026-09-13: this used to run inside withScriptLock(),
  // the same script-wide lock every real user write (saveCharacter,
  // deleteCharacter, saveNoteBlock, markEvidenceSeen...) competes for.
  // A diagnostic append -- especially one that fires in bursts of
  // exactly the repeating-error shape this telemetry exists to catch --
  // has no correctness need for exclusive locking, and doing it anyway
  // meant every error report competed with real player writes for the
  // same lock, worst of all during the exact moments the backend was
  // already struggling. appendRow() is safe enough unlocked for a
  // best-effort diagnostic log where a rare interleaved row is a
  // non-issue.
  const sheet = getOrCreateClientErrorsSheet();
  purgeOldClientErrors_(sheet);
  sheet.appendRow([
    new Date().toISOString(),
    sessionId,
    String(data.kind || '').slice(0, 32),
    String(data.message || '').slice(0, 2000),
    String(data.filename || '').slice(0, 500),
    Number(data.lineno) || 0,
    Number(data.colno) || 0,
    String(data.stack || '').slice(0, 4000),
    String(data.page || '').slice(0, 500),
    String(data.agent_code || '').slice(0, 32)
  ]);
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
}

// ── A-Cell Music: a persistent Track Library of mp3s the Handler
// uploads once and can then cue on any channel with one click, instead
// of pasting a link every time. A raw mp3's base64 easily blows past a
// Sheets cell's ~50,000-character limit (fine for the small reference-
// image data URIs elsewhere in this app, not for audio), so tracks are
// stored in Drive instead and served back as a direct download link --
// the browser streams straight from Drive, rather than being fully
// buffered through one Apps Script response first the way the
// gdrive:-prefixed reference images are (saveImageToDrive() below),
// which would mean no playback could start until the whole file had
// round-tripped through a single JSONP call. Self-provisions its own
// "Tracks" sheet. ──
function getOrCreateTracksSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('Tracks');
  if (!sheet) {
    sheet = ss.insertSheet('Tracks');
    sheet.getRange(1, 1, 1, 5).setValues([['track_id', 'title', 'drive_file_id', 'url', 'uploaded_at']]);
  }
  return sheet;
}

// The stable, reliable direct-media link for a public Drive file. Both
// drive.google.com/uc?export=download AND drive.usercontent.google.com/
// download were tried first and both failed in practice (Google serving
// something other than raw bytes for cross-origin hotlinking regardless
// of which legacy URL trick is used -- same class of breakage that
// already forced the imgdata proxy for reference images, just not
// fixable this time by another URL variant). The Drive API v3 media
// endpoint is the actual documented, supported way to serve a public
// file's raw bytes with correct headers and Range support -- it just
// needs an API key. This key is restricted (API restrictions: Google
// Drive API only) in Google Cloud Console, so even once it reaches the
// browser (it's embedded in the audio <src> URL sent to every listener,
// there's no way around that for a direct-media URL) it can't be used
// for anything but reading files this app already made public via
// ANYONE_WITH_LINK sharing. Read from Script Properties, not hardcoded
// here, purely so it isn't sitting in this public repo's source/git
// history forever and can be rotated without a code redeploy -- set
// GOOGLE_DRIVE_API_KEY under Project Settings > Script Properties in
// the Apps Script editor, same as ANTHROPIC_API_KEY/GEMINI_API_KEY below.
function driveDirectAudioUrl(fileId) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GOOGLE_DRIVE_API_KEY');
  if (!apiKey) return '';
  return 'https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media&key=' + apiKey;
}

function listTracks(callback) {
  const sheet = getOrCreateTracksSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('track_id');
  const titleCol = headers.indexOf('title');
  const fileIdCol = headers.indexOf('drive_file_id');
  const urlCol = headers.indexOf('url');
  const uploadedCol = headers.indexOf('uploaded_at');

  const tracks = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[idCol]) continue;
    // Rebuilt from drive_file_id on every read, not read from the stored
    // url column -- so a track uploaded before driveDirectAudioUrl()'s
    // URL format changed self-heals the next time the library loads,
    // with no separate migration step needed.
    const fileId = fileIdCol !== -1 ? row[fileIdCol] : '';
    tracks.push({
      track_id: row[idCol],
      title: row[titleCol] || '',
      url: fileId ? driveDirectAudioUrl(fileId) : (row[urlCol] || ''),
      uploaded_at: row[uploadedCol] || ''
    });
  }
  return respond_({ status: 'OK', tracks: tracks }, callback);
}

// data.mp3_base64 may be a bare base64 string or a full data: URL --
// accepts either so the frontend doesn't need to strip the prefix
// itself.
function uploadTrack(data) {
  const title = (data.title || '').trim();
  if (!title) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'title is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // Phase 4 (Firebase Storage): the client already uploaded the mp3
  // straight to Firebase Storage and just needs this row recorded --
  // no DriveApp Blob/file/folder work at all for this path. drive_file_id
  // stays blank, which both listTracks() (already falls back to the
  // stored url column whenever drive_file_id is empty) and deleteTrack()
  // (already no-ops its DriveApp call whenever drive_file_id is empty)
  // handle correctly with zero changes needed to either of them.
  if (data.storage_url) {
    try {
      const trackId = (data.track_id || '').trim() ||
        ('track_' + new Date().getTime() + '_' + Math.floor(Math.random() * 100000).toString(36));
      const sheet = getOrCreateTracksSheet();
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const cols = headerMap_(headers);
      const missing = requireColumns_(cols, ['track_id', 'title', 'url', 'uploaded_at']);
      if (missing) return missing;
      const row = new Array(headers.length).fill('');
      row[cols.track_id] = trackId;
      row[cols.title] = title;
      row[cols.url] = data.storage_url;
      row[cols.uploaded_at] = new Date().getTime();
      sheet.appendRow(row);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK', track_id: trackId, url: data.storage_url }))
        .setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  if (!data.mp3_base64) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'mp3_base64 or storage_url is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  try {
    const base64 = data.mp3_base64.indexOf(',') !== -1 ? data.mp3_base64.split(',')[1] : data.mp3_base64;
    const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'audio/mpeg', title + '.mp3');

    let folder;
    const folders = DriveApp.getFoldersByName('Delta Green — Table Radio Tracks');
    folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Delta Green — Table Radio Tracks');

    const file = folder.createFile(blob);
    file.setName(title);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    const url = driveDirectAudioUrl(file.getId());
    const trackId = 'track_' + new Date().getTime() + '_' + Math.floor(Math.random() * 100000).toString(36);
    const sheet = getOrCreateTracksSheet();
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const cols = headerMap_(headers);
    const missing = requireColumns_(cols, ['track_id', 'title', 'drive_file_id', 'url', 'uploaded_at']);
    if (missing) return missing;
    const row = new Array(headers.length).fill('');
    row[cols.track_id] = trackId;
    row[cols.title] = title;
    row[cols.drive_file_id] = file.getId();
    row[cols.url] = url;
    row[cols.uploaded_at] = new Date().getTime();
    sheet.appendRow(row);

    return ContentService.createTextOutput(JSON.stringify({ status: 'OK', track_id: trackId, url: url }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function deleteTrack(trackId) {
  if (!trackId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'track_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateTracksSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  const missing = requireColumns_(cols, ['track_id', 'drive_file_id']);
  if (missing) return missing;
  for (let i = data.length - 1; i >= 1; i--) {
    if (data[i][cols.track_id] === trackId) {
      const fileId = data[i][cols.drive_file_id];
      if (fileId) {
        try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* already gone */ }
      }
      sheet.deleteRow(i + 1);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ONE-SHOT REPAIR (safe to re-run; a no-op for tracks already mirrored):
// a-cell.html's Track Library now reads tracks/{trackId} live from
// Firestore instead of polling list_tracks (post-game report: "no
// tracks available" -- same root cause and fix as the Play tab's Agent
// list, see createCell()'s own comment above). uploadTrack()/
// deleteTrack() above are UNCHANGED and still work for any caller still
// using them, but the new client code writes/deletes tracks/{trackId}
// directly from the browser and never calls either action anymore --
// so every track uploaded before this shipped needs mirroring once,
// same as backfillCellsToFirestore_() above. Run via
// runBackfillTracksToFirestoreNow(), NOT this function directly (Apps
// Script's Run dropdown hides anything ending in '_').
function backfillTracksToFirestore_() {
  const sheet = getOrCreateTracksSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const idCol = headers.indexOf('track_id');
  const titleCol = headers.indexOf('title');
  const fileIdCol = headers.indexOf('drive_file_id');
  const urlCol = headers.indexOf('url');
  const uploadedCol = headers.indexOf('uploaded_at');
  let written = 0;
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const trackId = idCol >= 0 ? row[idCol] : '';
    if (!trackId) continue;
    const fileId = fileIdCol !== -1 ? row[fileIdCol] : '';
    firestoreDualWrite_('tracks', trackId, {
      track_id: trackId,
      title: titleCol >= 0 ? (row[titleCol] || '') : '',
      // Same rebuild-from-drive_file_id-on-every-read rule as
      // listTracks() itself, so a legacy row self-heals through this
      // backfill the same way it already does through that action.
      url: fileId ? driveDirectAudioUrl(fileId) : (urlCol >= 0 ? (row[urlCol] || '') : ''),
      uploaded_at: uploadedCol >= 0 ? (row[uploadedCol] || '') : ''
    });
    written++;
  }
  Logger.log('Re-sent ' + written + ' Track rows to Firestore.');
}

function runBackfillTracksToFirestoreNow() {
  backfillTracksToFirestore_();
}

// ── Agent Hub: a player's private notes on a Handout, synced so they
// survive clearing browser data and follow the Agent across devices --
// scoped to (handout_id, agent_code), so two Agents each see only their
// own annotations on the same shared Handout, and the Handler never
// sees them at all (nothing in A-Cell reads this sheet). Self-
// provisions its own "HandoutNotes" sheet. ──
function getOrCreateHandoutNotesSheet() {
  const ss = getOrCreateSheet();
  let sheet = ss.getSheetByName('HandoutNotes');
  if (!sheet) {
    sheet = ss.insertSheet('HandoutNotes');
    sheet.getRange(1, 1, 1, 4).setValues([['handout_id', 'agent_code', 'note', 'updated_at']]);
  }
  return sheet;
}

// Returns every note a given Agent has written, across all Handouts, in
// one call -- the Agent Hub renders one Handouts section per Agent tab,
// so this is fetched once per Agent rather than once per Handout shown.
function listHandoutNotes(agentCode, callback) {
  const sheet = getOrCreateHandoutNotesSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);

  const notes = [];
  const code = (agentCode || '').trim().toUpperCase();
  if (code && cols.agent_code !== undefined) {
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][cols.agent_code]).trim().toUpperCase() === code && data[i][cols.note]) {
        notes.push({ handout_id: data[i][cols.handout_id], note: data[i][cols.note] });
      }
    }
  }
  return respond_({ status: 'OK', notes: notes }, callback);
}

// Upserts by (handout_id, agent_code). An empty note is a valid save
// (clearing a note the Agent had written before), not an error.
function saveHandoutNote(data) {
  const handoutId = data.handout_id;
  const agentCode = (data.agent_code || '').trim().toUpperCase();
  if (!handoutId || !agentCode) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'handout_id and agent_code are required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateHandoutNotesSheet();
  const values = sheet.getDataRange().getValues();
  const headers = values[0];
  const cols = headerMap_(headers);
  const missing = requireColumns_(cols, ['handout_id', 'agent_code', 'note', 'updated_at']);
  if (missing) return missing;
  const now = new Date().getTime();

  for (let i = 1; i < values.length; i++) {
    if (values[i][cols.handout_id] === handoutId && String(values[i][cols.agent_code]).trim().toUpperCase() === agentCode) {
      const row = values[i];
      row[cols.note] = data.note || '';
      row[cols.updated_at] = now;
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([row]);
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  const newRow = new Array(headers.length).fill('');
  newRow[cols.handout_id] = handoutId;
  newRow[cols.agent_code] = agentCode;
  newRow[cols.note] = data.note || '';
  newRow[cols.updated_at] = now;
  sheet.appendRow(newRow);
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
}

// A Cell's usual Table Radio channel -- lets the Music tab's "Cue For
// Cell" tune straight to a Cell's number instead of the Handler
// remembering it. Independent of member_codes; set separately.
function setCellChannel(cellId, channel) {
  if (!cellId) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'cell_id is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = getOrCreateCellsSheet();
  const data = sheet.getDataRange().getValues();
  const cols = headerMap_(data[0]);
  const missing = requireColumns_(cols, ['cell_id', 'channel']);
  if (missing) return missing;
  for (let i = 1; i < data.length; i++) {
    if (data[i][cols.cell_id] === cellId) {
      sheet.getRange(i + 1, cols.channel + 1).setValue(channel || '');
      // Same gap updateCellMembers() already had before it was fixed
      // (see that function's own comment) -- only createCell()/
      // updateCellMembers()/deleteCell() ever touched cells/{cellId} in
      // Firestore, so a channel assigned here stayed invisible to any
      // direct-Firestore reader (a-cell.html's Cue For Cell picker
      // reads the Cells listener's own cached row, not a fresh Sheet
      // read) until the Cell's membership next happened to change.
      firestoreDualPatch_('cells', cellId, { channel: channel || '' });
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ status: 'NOT_FOUND' })).setMimeType(ContentService.MimeType.JSON);
}

// ── Table Radio: A-Cell's Music tab broadcasts a "now playing" track
// (and a saved playlist) per channel; any player tuned to that channel
// (assets/table-radio.js on every Hub page) polls and roughly syncs to
// it. A "channel" is one of five fixed numbers (1-5), picked from a
// dial on both sides rather than typed -- no login system, so whoever
// dials in a channel can read or set it, same trust model as an
// Agent Code. Self-provisions its own "RadioChannels" sheet. ──

function getOrCreateRadioSheet() {
  const ss = getOrCreateSheet(); // same spreadsheet file as the Briefs tab
  let sheet = ss.getSheetByName('RadioChannels');
  if (!sheet) {
    sheet = ss.insertSheet('RadioChannels');
    sheet.getRange(1, 1, 1, 5).setValues([['channel', 'track_url', 'track_title', 'started_at', 'updated_at']]);
  }
  // Was called by getNowPlaying() on every 2-second poll from every open
  // tab before that function moved to a live Firestore listener (see
  // BUGFIXES.md's Radio main-track entry) -- re-verifying migration
  // columns with a fresh read on every one of those ticks was a large,
  // entirely avoidable chunk of the load a live session puts on this
  // backend. Still called (just far less often now) by getPlaylist/
  // savePlaylist, so the cache flag stays: same reasoning as the
  // SPREADSHEET_ID/Briefs-columns caches above.
  const cache = CacheService.getScriptCache();
  if (cache.get('radio_columns_ensured') !== '1') {
    let lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    // track_kind: added for the Track Library (uploaded mp3s) -- Drive
    // download links don't end in .mp3 like a pasted URL would, so the
    // player needs an explicit "this is direct audio" flag instead of
    // sniffing the URL's file extension.
    // paused/paused_at/loop: let the Handler pause, resume, and loop a
    // broadcast in place -- set_now_playing always restarts a track from
    // 0:00, which isn't the right tool for either of those.
    // ambient_layers/stingers: the Table Radio soundboard -- JSON arrays
    // (active layer ids; recent {id, fired_at} stinger fires). Column
    // still lives on this same row for read compatibility, but nothing
    // writes to it from here anymore -- a-cell.html's soundboard writes
    // both fields straight onto the radio/{channel} Firestore doc
    // client-side now (see BUGFIXES.md's soundboard entry).
    // track_volume/ambient_volume: a broadcast-wide mix level (0-100,
    // defaults to 100/unmixed when absent) applied on TOP of each
    // listener's own local volume slider -- lets a Handler fade the main
    // track down under a rising ambient loop (or back up) for every
    // listener at once, not just their own device's preview. Stingers
    // ride ambient_volume too (both are "soundscape" layers, distinct
    // from the one "music" track). See setChannelVolume_.
    ['track_kind', 'paused', 'paused_at', 'loop', 'ambient_layers', 'stingers', 'track_volume', 'ambient_volume'].forEach(function (col) {
      if (headers.indexOf(col) === -1) {
        lastCol++;
        sheet.getRange(1, lastCol).setValue(col);
        headers.push(col);
      }
    });
    cache.put('radio_columns_ensured', '1', 21600);
  }
  return sheet;
}

// getNowPlaying/setNowPlaying/pauseNowPlaying/resumeNowPlaying/
// setNowPlayingLoop_/setChannelVolume_ (the main-track transport +
// broadcast-wide mix) removed -- a-cell.html's Now Playing panel reads
// and writes radio/{channel} directly via Firestore now, same as the
// ambient/stinger soundboard and its Active Sounds panel above (see
// BUGFIXES.md's Radio main-track entry). getNowPlaying()'s two helpers
// that had no other caller (parseJsonArray_, normalizeAmbientLayer_) and
// setChannelVolume_'s own findOrCreateRadioRow_ went with them.

// ════════════════════════════════════════════════════════════════
// Table Radio Soundboard: ambient loops + layered one-shot stingers.
// Real recorded SFX (assets/ambient/*.mp3, assets/stingers/*.mp3),
// replacing an earlier procedurally-synthesized attempt that was built,
// tested, and deliberately abandoned for poor audio quality -- see
// design-graveyard/table-radio-audio-soundscape's RETROSPECTIVE.md.
// Both fields are dual-patched straight onto the same radio/{channel}
// Firestore document Now Playing already lives on, so the existing
// onSnapshot listener in table-radio.js picks up every toggle/trigger
// instantly -- no separate listener, collection, or poll loop needed.
// ════════════════════════════════════════════════════════════════
const AMBIENT_LAYER_IDS = ['alien-lunch', 'any-human-heart', 'haunted', 'howling-city-bells', 'music-box-morning', 'drone-dead', 'drone-low',
  'dark-suspense', 'horror-piano', 'throat-chant-sinister', 'winter-wind', 'blazing-fire', 'crying-baby', 'civil-defense-siren'];
const STINGER_IDS = [
  'scream-01', 'scream-02', 'scream-03', 'manic-laugh-01', 'manic-laugh-02', 'manic-laugh-03',
  'evil-baby-cry', 'evil-baby-sound', 'impact-ghost', 'impact-metal', 'impact-slam',
  'thunder-01', 'thunder-02', 'bells-distant', 'bells-vinyl',
  'hell-drum-loop-01', 'hell-drum-loop-02', 'weird-choir-vinyl-crackle',
  'cat-whimper-01', 'cat-whimper-02', 'dog-whimper', 'child-laugh-01', 'child-laugh-02', 'whispers-dark',
  'police-siren', 'explosion', 'woman-crying', 'gibbon-call', 'dolphin-clicks',
  'witch-incantation-01', 'witch-incantation-02', 'azathoth-calling', 'throat-singing-kargyraa',
  'tribal-ritual-speech', 'cat-meow', 'dog-barking', 'gunshot-pistol', 'gunshot-shotgun', 'shotgun-cock',
  'gunfire-automatic', 'body-torn-apart', 'chains-dragging'
];
// Recent stinger fires kept per channel as an ARRAY, not a single scalar
// (the abandoned branch's design) -- so a second stinger fired shortly
// after the first survives instead of silently clobbering it, letting
// players' clients actually overlap/layer them via separate <audio>
// elements rather than only ever hearing the latest one.
const STINGER_HISTORY_LENGTH = 5;

// parseJsonArray_/normalizeAmbientLayer_ (getNowPlaying()'s own read
// helpers) and findOrCreateRadioRow_ (setChannelVolume_'s row lookup)
// removed alongside the functions that were their only callers -- see
// the comment above where getNowPlaying/setChannelVolume_ used to be.

// set_ambient_layer/trigger_stinger's old implementations
// (setAmbientLayer_/triggerStinger_) removed -- a-cell.html's
// soundboard writes both straight to Firestore client-side now (see
// the soundboard entry in BUGFIXES.md), matching the per-instance
// transport actions removed above. AMBIENT_LAYER_IDS/STINGER_IDS (the
// validation lists these two used) are unused server-side now but kept
// as-is -- table-radio.js and a-cell.html's own AMBIENT_LAYERS/
// STINGER_GROUPS are the client-side source of truth for what's valid
// to write, checked implicitly (an unrecognized id just plays a 404'd
// mp3, same failure mode as a typo in either list ever had).

// seekNowPlaying_ (the Handler-draggable media-player scrubber) removed
// -- a-cell.html's Now Playing panel writes started_at/paused_at straight
// to Firestore for a seek now too, same as the rest of the main-track
// transport above.

// One-time migration -- run this once by hand from the Apps Script
// editor (pick "addPlaylistColumn" from the function dropdown at the
// top, click Run). Adds a playlist_json column to the RadioChannels
// sheet if it's not already there.
function addPlaylistColumn() {
  const sheet = getOrCreateRadioSheet();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.indexOf('playlist_json') === -1) {
    sheet.getRange(1, sheet.getLastColumn() + 1).setValue('playlist_json');
  }
}

// Reads the saved playlist (an array of {url, title}) for a channel.
// Empty array if the channel has no saved tracks yet.
function getPlaylist(channel, callback) {
  const result = { status: 'OK', playlist: [] };
  channel = (channel || '').trim();
  if (channel) {
    // Same short-TTL cache pattern as getNowPlaying()'s own -- every
    // Music tab/channel load hit a full RadioChannels scan with no
    // caching at all before this, unlike its sibling.
    const cache = CacheService.getScriptCache();
    const cacheKey = 'playlist_' + channel.toLowerCase();
    const cached = cache.get(cacheKey);
    if (cached) {
      result.playlist = JSON.parse(cached);
      return respond_(result, callback);
    }
    const sheet = getOrCreateRadioSheet();
    const data = sheet.getDataRange().getValues();
    const headers = data[0];
    const chCol = headers.indexOf('channel');
    const plCol = headers.indexOf('playlist_json');
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][chCol]).trim().toLowerCase() === channel.toLowerCase()) {
        if (plCol >= 0 && data[i][plCol]) {
          try { result.playlist = JSON.parse(data[i][plCol]); } catch (e) { result.playlist = []; }
        }
        break;
      }
    }
    cache.put(cacheKey, JSON.stringify(result.playlist), 3);
  }
  return respond_(result, callback);
}

// Overwrites the saved playlist for a channel with the given JSON
// array. Creates a row for the channel (with no current track yet) if
// one doesn't already exist.
function savePlaylist(channel, playlistJson) {
  channel = (channel || '').trim();
  if (!channel) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'channel is required' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  CacheService.getScriptCache().remove('playlist_' + channel.toLowerCase());
  const sheet = getOrCreateRadioSheet();
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const chCol = headers.indexOf('channel');
  const plCol = headers.indexOf('playlist_json');
  if (plCol === -1) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'ERROR', message: 'playlist_json column missing -- run addPlaylistColumn() first' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][chCol]).trim().toLowerCase() === channel.toLowerCase()) {
      sheet.getRange(i + 1, plCol + 1).setValue(playlistJson || '[]');
      return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  const row = new Array(headers.length).fill('');
  row[chCol] = channel;
  row[plCol] = playlistJson || '[]';
  const updatedCol = headers.indexOf('updated_at');
  if (updatedCol >= 0) row[updatedCol] = new Date().getTime();
  sheet.appendRow(row);
  return ContentService.createTextOutput(JSON.stringify({ status: 'OK' })).setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet() {
  if (SPREADSHEET_ID) {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    ensureBriefsColumns(ss);
    return ss;
  }

  // SPREADSHEET_ID isn't set, so without this cache EVERY single request
  // -- every 2-second radio poll from every open tab, every A-Cell load,
  // every save -- pays for a Drive-wide filename search just to find the
  // spreadsheet, before it can read or write anything. That's the single
  // most expensive thing this backend does, and it compounds badly the
  // moment several people are using the site at once (confirmed: this is
  // very likely what made A-Cell unusable during a live session with 5+
  // players). Caching the resolved ID means only the first request in a
  // cache window pays for the search; everything after opens directly.
  // This is a stopgap, not a substitute for actually setting
  // SPREADSHEET_ID above (paste it in from the Sheet's URL) -- that
  // removes this search entirely instead of just caching around it.
  const cache = CacheService.getScriptCache();
  const cachedId = cache.get('resolved_spreadsheet_id');
  if (cachedId) {
    try {
      const ss = SpreadsheetApp.openById(cachedId);
      ensureBriefsColumns(ss);
      return ss;
    } catch (e) {
      // Cached ID no longer valid (sheet moved/deleted/renamed) -- fall
      // through to the real search below instead of failing outright.
    }
  }

  const files = DriveApp.getFilesByName(SHEET_NAME);
  if (files.hasNext()) {
    const file = files.next();
    cache.put('resolved_spreadsheet_id', file.getId(), 21600);
    const ss = SpreadsheetApp.open(file);
    ensureBriefsColumns(ss);
    return ss;
  }

  const ss = SpreadsheetApp.create(SHEET_NAME);
  cache.put('resolved_spreadsheet_id', ss.getId(), 21600);
  const sheet = ss.getActiveSheet();
  sheet.setName(SHEET_NAME);

  const headers = COLUMNS.map(c =>
    c.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
  );
  sheet.appendRow(headers);

  const headerRange = sheet.getRange(1, 1, 1, COLUMNS.length);
  headerRange.setBackground('#1a1a18');
  headerRange.setFontColor('#e8e2d4');
  headerRange.setFontWeight('bold');
  headerRange.setFontSize(10);
  sheet.setFrozenRows(1);

  return ss;
}

// Delta Green Briefs header migrations -- self-healing, same pattern as
// getOrCreateCellsSheet()'s 'channel' column and getOrCreateRadioSheet()'s
// track_kind/paused/paused_at/loop columns above: adds any column below
// that's missing from a live sheet created before that column existed,
// so an existing deployment doesn't need a manual one-time migration
// run.
//
// Every COLUMNS entry is reconciled here now, not just the two most
// recently added ones -- the previous version only self-healed 'Player
// Name'/'Profession' and left the brief-submission row builder writing
// COLUMNS.map()'s output positionally (column N = COLUMNS[N-1], always,
// regardless of what the live header row actually said was in column
// N). That's only correct if this sheet's real column order has never
// once drifted from COLUMNS' own declared order -- extremely fragile
// for a sheet that's been manually opened and tweaked in the Sheets UI
// over a long campaign, and the exact same "position assumed to match
// a JS constant, doesn't actually get checked against the live header"
// shape as the DeletedCharacters/DeletedBriefs purge bug. A silent
// mismatch here means whatever a player types into a field silently
// lands in the WRONG column (or nowhere useful) on every single brief
// submission -- explains a report of "Player Name" search failing for
// every player checked, not a single mistyped name. Fixed at the root
// by making the row builder in the brief-submission handler resolve
// each field's real column index by name (see briefsHeaderNameFor_())
// instead of trusting position; this function's job is just making
// sure every column in COLUMNS has a home in the header row somewhere,
// appended at the end in COLUMNS' own order if it doesn't yet.
function briefsHeaderNameFor_(col) {
  // Four columns were added keeping their raw snake_case name instead
  // of the standard Title Case transform every other column uses
  // (matches updateAgentField()'s own FIELD_MAP and every existing
  // .indexOf(...) lookup against this sheet elsewhere in this file,
  // e.g. findByPlayerName()'s briefHeaders.indexOf('face_plate_url')).
  if (col === 'face_plate_url' || col === 'outfit_plate_url' || col === 'mode0_prompt' || col === 'mode1_prompt'
    || /^era_(90s|00s|10s|20s)_(face_url|outfit_url|mode0|mode1)$/.test(col)) return col;
  return col.replace(/_/g, ' ').replace(/\b\w/g, function (l) { return l.toUpperCase(); });
}
function ensureBriefsColumns(ss) {
  // This used to re-verify both columns with a fresh read on every single
  // call -- and getOrCreateSheet() calls this on nearly every request --
  // even though the migration only ever needs to actually run once. A
  // cache flag skips the check entirely once it's confirmed clean, same
  // reasoning as the SPREADSHEET_ID cache right above.
  const cache = CacheService.getScriptCache();
  // Key changed (was 'briefs_columns_ensured', then '_v2') so a cache
  // entry set by an older, narrower version of this check can't mask
  // this fuller reconciliation -- most recently the 16 new per-era
  // Plate/prompt columns (era Plate/prompt data collision fix) -- from
  // ever actually running post-redeploy for up to its old 6h TTL.
  if (cache.get('briefs_columns_ensured_v3') === '1') return;
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return; // brand-new spreadsheet -- getOrCreateSheet()'s creation path below already includes every column via COLUMNS
  let lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  COLUMNS.forEach(function (col) {
    const name = briefsHeaderNameFor_(col);
    if (headers.indexOf(name) === -1) {
      lastCol++;
      sheet.getRange(1, lastCol).setValue(name);
      headers.push(name);
    }
  });
  cache.put('briefs_columns_ensured_v3', '1', 21600);
}

// Throws on failure -- used to catch its own error and return the
// message AS THE URL STRING, so a failed upload silently became a
// "successful" save with face_plate_url (or an Evidence item's photo)
// literally set to the text "Image upload failed: ...". Every caller
// already wraps this (or now does, see resolveEvidencePhoto_()/
// createEvidence()/updateEvidence() above) in its own try/catch and
// returns a real ERROR response instead, so a failure can never again
// be mistaken for a valid gdrive: link.
function saveImageToDrive(base64DataUrl, filename, charName) {
  const base64 = base64DataUrl.split(',')[1];
  const mimeType = base64DataUrl.split(';')[0].split(':')[1];

  const blob = Utilities.newBlob(
    Utilities.base64Decode(base64),
    mimeType,
    filename
  );

  let folder;
  const folders = DriveApp.getFoldersByName('Delta Green — Character References');
  if (folders.hasNext()) {
    folder = folders.next();
  } else {
    folder = DriveApp.createFolder('Delta Green — Character References');
  }

  const file = folder.createFile(blob);
  file.setName((charName || 'unknown') + ' — ' + filename);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Store the file ID so the portal can use the image proxy endpoint
  // Format: gdrive:FILE_ID  — portal detects this prefix and calls ?action=imgdata&id=
  return 'gdrive:' + file.getId();
}

function savePlateImage(data) {
  try {
    const url = data.storage_url || saveImageToDrive(data.image_base64, data.image_name, data.char_name);
    return updateAgentField({
      action: 'update_field',
      agent_code: data.agent_code,
      field: data.field,
      value: url
    });
  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'Image upload failed: ' + err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Agent File: AI-drafted appearance prompts (Face Plate / Outfit Plate /
// surveillance / post-injury). Server-side only -- reads the key from
// Script Properties so it's never exposed to the browser (same pattern as
// every other secret in this file, e.g. DRIVE_API_KEY above, which is
// restricted rather than secret for a different reason -- see its own
// comment). Set ANTHROPIC_API_KEY under Project Settings > Script
// Properties in the Apps Script editor; never hardcode a real key here. ──
function generateAppearancePrompt(data) {
  try {
    const apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
    if (!apiKey) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'ANTHROPIC_API_KEY not set in Script Properties.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const char = data.character || {};
    const injuries = data.injuries || [];
    const era = data.era || '';
    const eraLabels = {'90s':'1990s Cold War Aftermath','00s':'2000s War on Terror','10s':'2010s Digital Age','20s':'2020s Present Day'};
    const eraLabel = eraLabels[era] || '';
    const eraOutfitContext = {
      '90s': 'Era is the 1990s. Clothing should reflect early-to-mid 1990s fashion — heavier fabrics, baggier cuts, muted earth tones and neutrals, practical field-ready styling of the Cold War aftermath period.',
      '00s': 'Era is the 2000s. Clothing should reflect early-to-mid 2000s fashion — slightly slimmer cuts than the 90s, tactical-influenced civilian wear, post-9/11 federal agency aesthetic.',
      '10s': 'Era is the 2010s. Clothing should reflect 2010s fashion — fitted contemporary cuts, smart-casual federal professional register, modern tactical civilian crossover.',
      '20s': 'Era is the 2020s. Clothing should reflect current contemporary fashion — clean modern cuts, technical fabrics, present-day federal professional or civilian register.'
    };
    const eraNote = eraOutfitContext[era] || '';

    // An explicit data.mode always wins. injuries.length === 0 is only a
    // fallback for the two older call sites (dg-agent-portal.html's
    // Medical Record/appearance-after-injury flows) that never set mode
    // at all -- for THEM, no injuries really did mean "nothing to draft
    // a post-injury prompt from, fall back to the face lock". But the
    // newer per-era Field Portrait / Field Reference buttons always send
    // mode explicitly AND always send injuries: [] (there's no medical
    // record involved in drafting those at all), so the old `||` short-
    // circuited isBase to true regardless of mode -- every Field
    // Reference (outfit, full-body) request silently got a Mode 0
    // headshot prompt back instead, with isOutfit below never reached.
    const isBase = data.mode === 'base' || (!data.mode && injuries.length === 0);
    const isOutfit = data.mode === 'outfit';
    const isSurveillance = data.mode === 'surveillance';

    const baseDesc = [
      char.age_range, char.sex, char.nationality,
      'Build: ' + char.build,
      'Face: ' + [char.face_shape, char.eye_color + ' ' + char.eye_shape + ' eyes', char.nose, char.lips, char.skin].filter(Boolean).join(', '),
      'Hair: ' + [char.hair_color, char.hair_style, char.hair_texture].filter(Boolean).join(', '),
      char.facial_hair,
      char.face_scars ? 'Scars: ' + char.face_scars : '',
      char.body_markers ? 'Body markers: ' + char.body_markers : '',
      char.posture ? 'Posture: ' + char.posture : ''
    ].filter(Boolean).join('. ');

    const outfitDesc = isBase ? [char.jacket, char.shirt, char.trousers, char.footwear, char.accessories, char.jewelry].filter(Boolean).join(', ') : '';

    // What's actually visible from the chest up in a Mode 0 headshot --
    // the character's own jacket/shirt (outermost layer first, since a
    // jacket collar reads over a shirt collar), not the generic plain
    // black camisole/tank baseline the Banana Pro Director skill
    // defaults to for a brand-new character with no outfit on file yet.
    // Falls back to that same generic baseline only when neither field
    // is set (a character who hasn't filled in Cover Identity's outfit
    // fields at all) -- built as a full "wears ___" phrase rather than
    // a bare noun phrase, since the fallback already carries its own
    // article ("a plain black tank") that a "their own " prefix would
    // otherwise double up on ("their own a plain black tank").
    const topWearItems = [char.jacket, char.shirt].filter(Boolean).join(' over their ');
    const topWearDesc = topWearItems
      ? ('their own ' + topWearItems)
      : ('a plain black ' + (char.sex === 'Female' ? 'thin-strap camisole' : 'ribbed tank'));

    const injuryDesc = injuries.map(function(inj, i) {
      return (i + 1) + '. ' + inj.body_part + ' — ' + inj.injury + (inj.appearance ? '. Appearance impact: ' + inj.appearance : '');
    }).join('\n');

    let userPrompt;
    if (isBase) {
      // Mode 0 — Face lock. Canonical structure from Banana Pro Director 2.0 skill,
      // with the skill's own plain black camisole/tank baseline swapped for the
      // character's actual visible-from-the-chest-up clothing (jacket/shirt) --
      // this app's Agents already have real outfit data on file by this point, so
      // showing them in their own matching clothing here (rather than always
      // resetting to the generic wardrobe-free baseline) reads truer to the
      // character, and keeps the Field Portrait's outfit from looking like an
      // unrelated costume change against this same headshot.
      userPrompt = 'You are a Higgsfield / Banana Pro image prompt writer. '
        + 'Write a Mode 0 FACE LOCK prompt using the canonical Banana Pro Director structure. '
        + 'This is a 3:4 HEADSHOT from forehead to upper chest only. Face fills most of the frame. '
        + 'The character wears ' + topWearDesc + ', visible only from the chest up. '
        + 'Background is mid-gray seamless studio. Soft soft lighting from camera-left. '
        + 'Identity only -- no jewelry, no logos, no additional outfit styling beyond this collar/shoulder line.\n\n'
        + 'CHARACTER SPEC:\n' + baseDesc + '\n'
        + (char.facial_hair ? 'Facial hair: ' + char.facial_hair + '\n' : '')
        + (char.face_scars ? 'Identity markers: ' + char.face_scars + '\n' : '')
        + (char.expression ? 'Expression: ' + char.expression + '\n' : '')
        + (eraNote ? '\nERA CONTEXT: ' + eraNote + '\n' : '')
        + '\nWrite the prompt using this EXACT structure — two paragraphs, no preamble, no labels:\n\n'
        + 'PARAGRAPH 1: Open with "A clean cinema-character-reference 3:4 headshot, framed from forehead to upper chest with the face filling most of the frame." '
        + 'Then: full identity description — heritage/nationality, build, skin tone and finish, hair (color, length, texture), face register (jaw, cheekbones, brow, eye shape and color, nose, lips), all identity markers. '
        + 'Then: wardrobe baseline, describing exactly this collar/shoulder line: "' + topWearDesc + ', no jewelry, no logos, no graphics." '
        + 'Then: "Body squared to camera, head level, neutral relaxed expression, eyes to camera, lips closed and relaxed, subtle controlled energy."\n\n'
        + 'PARAGRAPH 2: Open with "Mid-gray seamless studio background — even neutral mid-gray, no seam line, no gradient, no falloff to black or white." '
        + 'Then lighting: "Relight from scratch overriding any reference lighting: one broad diffused source from camera-left and slightly above, a soft triangle of light on the shadow cheek, gentle wrap onto the face, no hard shadow edges, no rim light, no hair light, no kicker." '
        + 'Then skin: "Skin reads matte and velvety — zero shine on forehead, nose bridge, cheekbones, temples, and chin, no oily T-zone — in a low-contrast milky look. Real peach fuzz at the jaw and hairline, real soft fine even pore texture, subsurface scattering reading as semi-translucent biology, never plastic, never waxy AI render, never glass-skin, never harsh — fine flattering texture that keeps the face looking good, no acne, no blemishes, no rough pores." '
        + 'Close with: "Photographed on a 50mm prime at a wide aperture, natural round bokeh, even sharpness, soft natural film grain. Photographed not generated."';

    } else if (isOutfit) {
      // Mode 1A — Single-image character outfit, Banana Pro path. Canonical structure from Banana Pro Director 2.0 skill.
      userPrompt = 'You are a Higgsfield / Banana Pro image prompt writer. '
        + 'Write a Mode 1A FULL-BODY OUTFIT REFERENCE prompt using the canonical Banana Pro Director structure. '
        + 'THIS IS A FULL-BODY SHOT — the ENTIRE figure must be visible from crown of head to soles of feet. '
        + 'DO NOT write a headshot. DO NOT crop at waist or chest. Feet and shoes must be visible. '
        + 'The character is in a model stance (weight on one hip, body angled 15-30 degrees from camera, eyes to camera). '
        + 'Background is mid-gray seamless studio. Soft soft lighting from camera-left.\n\n'
        + 'CHARACTER:\n' + baseDesc + '\n\n'
        + 'OUTFIT (document every item precisely — this is a wardrobe reference):\n'
        + [char.jacket, char.shirt, char.trousers, char.footwear, char.accessories, char.jewelry].filter(Boolean).join('\n') + '\n\n'
        + (eraNote ? 'ERA CONTEXT: ' + eraNote + '\n\n' : '')
        + (char.expression ? 'Expression/stance: ' + char.expression + '\n\n' : '')
        + 'Write the prompt using this EXACT structure — two paragraphs, no preamble, no labels:\n\n'
        + 'PARAGRAPH 1: Full visual description of the character — hair, face briefly, then COMPLETE OUTFIT head-to-toe in order: '
        + 'jacket/outerwear, shirt/top, trousers/skirt, footwear, accessories, jewelry. '
        + 'Then pose: "Standing in a cocked-hip model stance, body angled [15-30] degrees from camera, weight shifted onto one hip, chin slightly tucked, eyes to camera, [expression]." '
        + 'NEVER mention headshot, portrait, chest-up, or upper body framing in this paragraph.\n\n'
        + 'PARAGRAPH 2: Open with "Mid-gray seamless studio background — even neutral mid-gray, no seam line, no gradient, no falloff to black or white." '
        + 'Lighting: "Relight from scratch overriding any reference lighting: one broad diffused source from camera-left and slightly above, gentle wrap onto the figure, no harsh shadows, no rim light, no hair light, no kicker, only the gentlest lifted shadow on the off-light side." '
        + 'Skin/fabric: "Skin and fabric read matte and velvety in a low-contrast milky look, no shine. Real fine even pore texture, subsurface scattering, real fabric weave and drape, never plastic, never waxy, never harsh." '
        + 'Close with: "Photographed on a 50mm prime at a wide aperture, natural round bokeh, even sharpness, soft natural film grain. Full body visible head to sole. Photographed not generated."';
    } else if (isSurveillance) {
      const scene = data.scene || '';
      const operation = data.operation || '';
      const location = data.location || '';
      const charCtx = data.char_context || '';
      userPrompt = 'You are a Banana Pro / Higgsfield AI cinematic prompt writer specialising in photorealistic surveillance and field photography.\n\n'
        + 'Write a cinematic surveillance photo prompt based on this after-action report scene.\n\n'
        + (operation ? 'OPERATION: ' + operation + '\n' : '')
        + (location ? 'LOCATION: ' + location + '\n' : '')
        + (charCtx ? 'AGENT: ' + charCtx + '\n' : '')
        + '\nSCENE DESCRIPTION:\n' + scene + '\n\n'
        + 'Write only the image prompt. 2-3 paragraphs. '
        + 'Focus on: environment and setting, lighting conditions (time of day, artificial/natural), camera angle and distance, atmospheric mood, grain and film aesthetic. '
        + 'If the agent is in the scene describe their positioning and body language. '
        + 'This should read like a surveillance photo or field documentation still — gritty, real, not staged.';
    } else {
      userPrompt = 'You are a Banana Pro / Higgsfield AI cinematic prompt writer specialising in photorealistic character references.\n\n'
        + 'Write a Mode 3 full-body appearance prompt for this Delta Green agent as they look RIGHT NOW, after their injuries. '
        + 'They are in a hospital or medical facility, wearing plain hospital clothes (hospital gown or scrubs — no tactical gear, no mission outfit). '
        + 'The prompt must incorporate all appearance impact notes from the medical record.\n\n'
        + 'BASE CHARACTER:\n' + baseDesc + '\n\n'
        + 'MEDICAL RECORD — APPEARANCE IMPACTS:\n' + (injuryDesc || 'None on file.') + '\n\n'
        + 'Write only the image prompt. 2-3 paragraphs. Photorealistic, clinical lighting, full body visible. '
        + 'Begin with the physical description, end with lighting and camera notes.';
    }

    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      payload: JSON.stringify({
        model: 'claude-sonnet-5',
        max_tokens: 1000,
        messages: [{ role: 'user', content: userPrompt }]
      }),
      muteHttpExceptions: true
    };

    const response = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', options);
    const result = JSON.parse(response.getContentText());

    if (result.content && result.content[0] && result.content[0].text) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'OK', prompt: result.content[0].text }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Anthropic returns errors as {type:'error', error:{type, message}}
    // with no `content` key -- surface that message instead of a bare
    // "No content returned", since it's almost always the actionable part
    // (bad/retired model id, invalid key, rate limit, etc).
    const errMsg = result.error && result.error.message ? result.error.message : 'No content returned.';
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: errMsg }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── Agent File: actually render a Face/Outfit Plate image from a drafted
// prompt, via Gemini (Nano Banana 2) on the server -- same "key stays in
// Script Properties, never touches the browser" pattern as
// generateAppearancePrompt() above. Set GEMINI_API_KEY under Project
// Settings > Script Properties; never hardcode a real key here.
//
// safetySettings below turn DOWN sensitivity on violence/gore only
// (BLOCK_ONLY_HIGH) -- this is a tabletop-horror game where injury/scar/
// weapon descriptions in a character's own medical record are routine,
// not something that should trip a generic filter tuned for a general
// consumer app. Sexual-content and hate-speech thresholds are left at
// Google's default (BLOCK_MEDIUM_AND_ABOVE) -- there's no legitimate
// reason for this feature to need those loosened, and the API enforces a
// floor on some categories regardless. ──
// Returns {mimeType, data} (base64) for a Firebase Storage download URL
// of this project's own Plate/reference images, or null for anything
// else, a failed fetch, a non-image, or an image over 8MB.
function fetchStorageReferenceImage_(url) {
  const m = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^\/]+)\/o\/(agent-plates|agent-refs)%2F[^?\/]+(\?.*)?$/.exec(String(url || ''));
  if (!m || m[1] !== 'dg-app-b3447.firebasestorage.app') return null;
  try {
    const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return null;
    const blob = resp.getBlob();
    const bytes = blob.getBytes();
    // An object uploaded without contentType metadata comes back as
    // application/octet-stream -- fall back to the file extension.
    let mime = blob.getContentType() || '';
    if (mime.indexOf('image/') !== 0) {
      const ext = (/\.(png|jpe?g|webp|gif)(%3F|\?|$)/i.exec(url) || [])[1] || '';
      mime = ext ? 'image/' + (ext.toLowerCase() === 'jpg' ? 'jpeg' : ext.toLowerCase()) : '';
    }
    if (!mime || bytes.length > 8 * 1024 * 1024) return null;
    return { mimeType: mime, data: Utilities.base64Encode(bytes) };
  } catch (e) {
    return null;
  }
}

function generatePlateImage(data) {
  try {
    const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!apiKey) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'GEMINI_API_KEY not set in Script Properties.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const prompt = (data.prompt || '').trim();
    if (!prompt) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'prompt is required.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    // A malicious/broken caller sending a huge prompt or reference image
    // would still get charged to this account's Gemini quota and burn
    // real Apps Script execution time even on an eventual rejection --
    // reject obviously-oversized input before ever calling out.
    if (prompt.length > 4000) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'prompt is too long.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    if (data.reference_image_base64 && data.reference_image_base64.length > 8 * 1024 * 1024) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ERROR', message: 'reference image is too large.' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const parts = [{ text: prompt }];

    // Outfit Plate generation can optionally pass the existing Face Plate
    // image as a reference, so the same face carries over into the
    // full-body shot instead of Gemini inventing a new one from the text
    // description alone.
    if (data.reference_image_base64 && data.reference_image_base64.indexOf(',') !== -1) {
      const refMime = data.reference_image_base64.split(';')[0].split(':')[1];
      const refData = data.reference_image_base64.split(',')[1];
      parts.push({ inlineData: { mimeType: refMime, data: refData } });
    } else if (data.reference_image_url) {
      // A Face Plate (or Profiling reference photo) uploaded since the
      // Firebase Storage move is an https download URL, and Storage
      // sends no CORS headers -- the browser can show it but can't read
      // its bytes to send as reference_image_base64, so every Outfit
      // Plate generated in a later session silently lost the face
      // likeness. Fetch it here instead. Only this project's own
      // agent-plates/ and agent-refs/ objects -- never an arbitrary URL.
      const ref = fetchStorageReferenceImage_(data.reference_image_url);
      if (ref) parts.push({ inlineData: ref });
    }

    const model = 'gemini-3.1-flash-image';
    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify({
        contents: [{ parts: parts }],
        generationConfig: { responseModalities: ['IMAGE'] },
        safetySettings: [
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }
        ]
      }),
      muteHttpExceptions: true
    };

    const response = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      options
    );
    const result = JSON.parse(response.getContentText());

    const candidate = result.candidates && result.candidates[0];
    const resultParts = candidate && candidate.content && candidate.content.parts;
    const imagePart = resultParts && resultParts.filter(function (p) { return p.inlineData; })[0];

    if (imagePart) {
      const dataUri = 'data:' + imagePart.inlineData.mimeType + ';base64,' + imagePart.inlineData.data;
      return ContentService
        .createTextOutput(JSON.stringify({ status: 'OK', image_base64: dataUri }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // No image back -- almost always a safety block (blockReason on the
    // prompt itself, or finishReason on the one candidate) or a bad/
    // unavailable model id. Surface whichever the response actually gives
    // us instead of a generic failure.
    const blockReason = result.promptFeedback && result.promptFeedback.blockReason;
    const finishReason = candidate && candidate.finishReason;
    const apiError = result.error && result.error.message;
    const message = apiError || (blockReason ? 'Blocked: ' + blockReason
      : finishReason && finishReason !== 'STOP' ? 'Generation stopped: ' + finishReason
      : 'No image returned.');

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: message }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ERROR', message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function backfillCodes() {
  const ss = getOrCreateSheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const codeCol = headers.indexOf('Agent Code');
  const nameCol = headers.indexOf('Char Name');

  if (codeCol < 0) { Logger.log('Agent Code column not found'); return; }

  for (let i = 1; i < data.length; i++) {
    if (!data[i][codeCol]) {
      const code = generateAgentCode(data[i][nameCol]);
      sheet.getRange(i + 1, codeCol + 1).setValue(code);
      Logger.log('Row ' + (i+1) + ': ' + code);
    }
  }
  Logger.log('Backfill complete');
}

// ── Housekeeping: a daily snapshot of the Characters sheet, so a
// destructive mistake (a bad manual edit, a bug -- the kind of thing
// that already happened once with this project) has a same-day
// fallback beyond Google Sheets' own version history.
//
// ONE-TIME SETUP: after pasting this file in and deploying, run
// installDailyBackupTrigger() ONCE from this editor (select it in the
// function dropdown above, then press Run) -- it'll ask you to
// authorize it the first time, then it schedules backupCharactersSheet()
// to run automatically every day after that. You never need to run
// either function manually again.
function installDailyBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'backupCharactersSheet') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('backupCharactersSheet').timeBased().everyDays(1).atHour(4).create();
  Logger.log('Daily backup trigger installed -- runs around 4am your script timezone.');
}

function backupCharactersSheet() {
  const ss = getOrCreateSheet();
  const live = ss.getSheetByName(CHARACTERS_SHEET_NAME);
  if (!live) return;

  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const backupName = 'Backup_Characters_' + stamp;
  const existing = ss.getSheetByName(backupName);
  if (existing) ss.deleteSheet(existing); // re-running same day replaces, doesn't pile up

  const copy = live.copyTo(ss);
  copy.setName(backupName).hideSheet();

  // Keep the last 14 daily backups so the spreadsheet doesn't grow an
  // unbounded number of hidden sheet tabs over a long campaign.
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 14);
  ss.getSheets().forEach(s => {
    const m = s.getName().match(/^Backup_Characters_(\d{4}-\d{2}-\d{2})$/);
    if (m && new Date(m[1]) < cutoff) ss.deleteSheet(s);
  });
}

// ════════════════════════════════════════════════════════════════
// FULL MIGRATION TO FIRESTORE (v97)
//
// The app's pages now read and write Firestore directly; this Sheet
// is being retired. runFullMigrationToFirestoreNow() copies every Sheet
// that is still the source of truth into Firestore, checks every write,
// and logs a report (View > Logs / Execution log). Safe to re-run: each
// document is rewritten from its Sheet row, nothing else is touched.
//
// Copied (Sheet -> Firestore):
//   Characters        -> characters/{code}
//   Delta Green Briefs-> briefs/{code}           (keys = header, lowercased, spaces -> _)
//   DeletedCharacters + DeletedBriefs -> deleted_agents/{code} (last 24h)
//   Operations        -> operations/{id}
//   Evidence          -> evidence/{id}           (visible_to from FIRESTORE Cell membership)
//   EvidenceSeen      -> evidence_seen/{code}_{evidenceId}
//   AgentIdentity     -> agent_identity/{code}
//   HandoutNotes      -> handout_notes/{code}_{handoutId}
//   RadioChannels.playlist_json -> playlists/{channel}
//   Cells             -> cells/{id}              ONLY if Firestore doesn't have it
// Not copied (Firestore is already the source of truth there): Cell
// docs that exist, Notes, Radio Now Playing, Tracks, dice rolls.
//
// Run it from this editor: pick runFullMigrationToFirestoreNow in the
// Run dropdown and press Run. It needs the same two Script Properties
// the dual-write already uses (FIRESTORE_PROJECT_ID,
// FIRESTORE_SERVICE_ACCOUNT_JSON). When it reports 0 failures it also
// writes config/migration in Firestore -- that's the "done" marker.
// ════════════════════════════════════════════════════════════════

function fsProjectId_() {
  return PropertiesService.getScriptProperties().getProperty(FIRESTORE_PROJECT_ID_PROPERTY);
}

function fsDocName_(collectionName, docId) {
  return 'projects/' + fsProjectId_() + '/databases/(default)/documents/' + collectionName + '/' + docId;
}

function fsFields_(obj) {
  const fields = {};
  Object.keys(obj).forEach(function (k) {
    if (obj[k] === undefined) return;
    fields[k] = toFirestoreValue_(obj[k]);
  });
  return fields;
}

function fromFirestoreValue_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFirestoreValue_);
  if ('mapValue' in v) {
    const out = {};
    const f = v.mapValue.fields || {};
    Object.keys(f).forEach(function (k) { out[k] = fromFirestoreValue_(f[k]); });
    return out;
  }
  return null;
}

// Strict batched writes: every write must land, or this throws with the
// server's own message. writes: [{ set: [collection, id, obj] } | { del: [collection, id] }]
function fsCommit_(writes) {
  const token = getFirestoreAccessToken_();
  if (!token) throw new Error('No Firestore access token -- are FIRESTORE_PROJECT_ID and FIRESTORE_SERVICE_ACCOUNT_JSON set in Script Properties?');
  const url = 'https://firestore.googleapis.com/v1/projects/' + fsProjectId_() + '/databases/(default)/documents:commit';
  let done = 0;
  for (let i = 0; i < writes.length; i += 400) {
    const chunk = writes.slice(i, i + 400).map(function (w) {
      if (w.del) return { delete: fsDocName_(w.del[0], w.del[1]) };
      return { update: { name: fsDocName_(w.set[0], w.set[1]), fields: fsFields_(w.set[2]) } };
    });
    const resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + token },
      payload: JSON.stringify({ writes: chunk }),
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) {
      throw new Error('Firestore commit failed (HTTP ' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 500));
    }
    done += chunk.length;
  }
  return done;
}

function fsListCollection_(collectionName) {
  const token = getFirestoreAccessToken_();
  if (!token) throw new Error('No Firestore access token.');
  const out = [];
  let pageToken = '';
  do {
    const url = 'https://firestore.googleapis.com/v1/projects/' + fsProjectId_() + '/databases/(default)/documents/' +
      collectionName + '?pageSize=300' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw new Error('Firestore list ' + collectionName + ' failed (HTTP ' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
    const body = JSON.parse(resp.getContentText() || '{}');
    (body.documents || []).forEach(function (d) {
      const data = {};
      const f = d.fields || {};
      Object.keys(f).forEach(function (k) { data[k] = fromFirestoreValue_(f[k]); });
      out.push({ id: d.name.split('/').pop(), data: data });
    });
    pageToken = body.nextPageToken || '';
  } while (pageToken);
  return out;
}

// { headers: [...], rows: [[...], ...] } or null when the sheet is missing/empty.
function migrationSheetRows_(name) {
  const sheet = getOrCreateSheet().getSheetByName(name);
  if (!sheet || sheet.getLastRow() < 1) return null;
  const data = sheet.getDataRange().getValues();
  return { headers: data[0].map(function (h) { return String(h || '').trim(); }), rows: data.slice(1) };
}

function migrationKey_(header) {
  return String(header).trim().toLowerCase().replace(/\s+/g, '_');
}

function migrationValue_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  return v;
}

function migrationParseJsonArray_(v) {
  if (Array.isArray(v)) return v;
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function characterDocFromRow_(headers, row) {
  const cols = headerMap_(headers);
  const code = String(row[cols['Agent Code']] || '').trim();
  const json = cols['Character JSON'] !== undefined ? String(row[cols['Character JSON']] || '') : '';
  let playerName = cols['Player Name'] !== undefined ? String(row[cols['Player Name']] || '').trim() : '';
  if (!playerName && json) {
    try { playerName = String(((JSON.parse(json) || {}).bio || {}).player_name || '').trim(); } catch (e) { /* unparsable row */ }
  }
  return {
    agent_code: code,
    updated_at: migrationValue_(cols['Updated At'] !== undefined ? row[cols['Updated At']] : ''),
    character_json: json,
    player_name: playerName,
    player_name_lc: playerName.toLowerCase()
  };
}

function briefDocFromRow_(headers, row) {
  const doc = {};
  headers.forEach(function (h, i) {
    if (!h || h === 'Deleted At') return;
    const key = migrationKey_(h);
    let v = migrationValue_(row[i] !== undefined ? row[i] : '');
    // A legacy base64 reference photo can be most of a 1MB Firestore doc
    // on its own; the photo itself lives on (ref_image_link).
    if (key === 'ref_image_base64' && String(v).length > 50000) v = '';
    doc[key] = mapDriveRef_(v);
  });
  doc.agent_code = String(doc.agent_code || '').trim();
  doc.player_name_lc = String(doc.player_name || '').trim().toLowerCase();
  return doc;
}

// config/drive_map.map = { driveFileId: storageUrl } -- written by
// runMigrateDriveFilesToStorageNow(). The Sheet keeps its old gdrive:
// values, so a re-run of the migration after the Drive move maps them
// to the Storage copy instead of putting the Drive link back.
function loadDriveMap_() {
  try {
    const resp = UrlFetchApp.fetch(firestoreDocUrl_('config', 'drive_map'), { headers: { Authorization: 'Bearer ' + getFirestoreAccessToken_() }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return {};
    const body = JSON.parse(resp.getContentText() || '{}');
    return fromFirestoreValue_((body.fields || {}).map) || {};
  } catch (e) { return {}; }
}
let DRIVE_MAP_ = null;
function mapDriveRef_(v) {
  const id = driveIdFromRef_(v);
  if (!id) return v;
  if (DRIVE_MAP_ === null) DRIVE_MAP_ = loadDriveMap_();
  return DRIVE_MAP_[id] || v;
}

function runFullMigrationToFirestoreNow() {
  DRIVE_MAP_ = null;
  const report = { started_at: new Date().toISOString(), counts: {}, failures: [], notes: [] };
  function step(name, fn) {
    try {
      report.counts[name] = fn();
    } catch (e) {
      report.failures.push(name + ': ' + e.message);
    }
  }

  const liveCharCodes = {};
  const liveBriefCodes = {};

  step('characters', function () {
    const t = migrationSheetRows_(CHARACTERS_SHEET_NAME);
    if (!t) return 0;
    const writes = [];
    t.rows.forEach(function (row) {
      const doc = characterDocFromRow_(t.headers, row);
      if (!doc.agent_code || !doc.character_json) return;
      liveCharCodes[doc.agent_code] = true;
      writes.push({ set: ['characters', doc.agent_code, doc] });
    });
    return fsCommit_(writes);
  });

  step('briefs', function () {
    const t = migrationSheetRows_(SHEET_NAME);
    if (!t) return 0;
    const writes = [];
    t.rows.forEach(function (row) {
      const doc = briefDocFromRow_(t.headers, row);
      if (!doc.agent_code) return;
      liveBriefCodes[doc.agent_code] = true;
      writes.push({ set: ['briefs', doc.agent_code, doc] });
    });
    return fsCommit_(writes);
  });

  step('deleted_agents', function () {
    const cutoff = Date.now() - DELETED_RETENTION_MS;
    const byCode = {};
    [['DeletedCharacters', 'character'], ['DeletedBriefs', 'brief']].forEach(function (pair) {
      const t = migrationSheetRows_(pair[0]);
      if (!t) return;
      const delCol = t.headers.indexOf('Deleted At');
      const codeCol = t.headers.indexOf('Agent Code');
      if (delCol === -1 || codeCol === -1) return;
      t.rows.forEach(function (row) {
        const code = String(row[codeCol] || '').trim();
        const deletedAt = normalizedDeletedAt_(row[delCol]);
        if (!code || !deletedAt || deletedAt < cutoff) return;
        const entry = byCode[code] = byCode[code] || { agent_code: code, deleted_at: deletedAt, character: null, brief: null };
        entry.deleted_at = Math.max(entry.deleted_at, deletedAt);
        entry[pair[1]] = pair[1] === 'character' ? characterDocFromRow_(t.headers, row) : briefDocFromRow_(t.headers, row);
      });
    });
    const writes = [];
    Object.keys(byCode).forEach(function (code) {
      // Still live on the Sheet (restored since) -- not deleted.
      if (liveCharCodes[code] || liveBriefCodes[code]) return;
      writes.push({ set: ['deleted_agents', code, byCode[code]] });
    });
    return fsCommit_(writes);
  });

  // Firestore Cell membership is the real one now (Cells are created and
  // edited there); Sheet-only Cells fill in anything Firestore lacks.
  const members = {};
  step('cells_missing_from_firestore', function () {
    const fsCells = fsListCollection_('cells');
    fsCells.forEach(function (c) { members[c.id] = migrationParseJsonArray_(c.data.member_codes); });
    const t = migrationSheetRows_('Cells');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const writes = [];
    t.rows.forEach(function (row) {
      const id = String(row[cols.cell_id] || '').trim();
      if (!id || members[id]) return;
      const m = migrationParseJsonArray_(row[cols.member_codes]);
      members[id] = m;
      writes.push({ set: ['cells', id, {
        name: row[cols.name] || '', handler: row[cols.handler] || '', member_codes: m,
        channel: cols.channel !== undefined ? String(row[cols.channel] || '') : ''
      }] });
    });
    return fsCommit_(writes);
  });

  step('operations', function () {
    const t = migrationSheetRows_('Operations');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const writes = [];
    t.rows.forEach(function (row) {
      const id = String(row[cols.operation_id] || '').trim();
      if (!id) return;
      writes.push({ set: ['operations', id, {
        operation_id: id, cell_id: row[cols.cell_id] || '', name: row[cols.name] || '',
        created_at: migrationValue_(row[cols.created_at] || '')
      }] });
    });
    return fsCommit_(writes);
  });

  step('evidence', function () {
    const t = migrationSheetRows_('Evidence');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const writes = [];
    t.rows.forEach(function (row) {
      const id = String(row[cols.evidence_id] || '').trim();
      if (!id) return;
      const released = asBoolean_(row[cols.released]);
      const cellId = String(row[cols.cell_id] || '').trim();
      const restrictedTo = migrationParseJsonArray_(row[cols.restricted_to]);
      writes.push({ set: ['evidence', id, {
        title: row[cols.title] || '', body: row[cols.body] || '', photo: mapDriveRef_(row[cols.photo] || ''),
        cell_id: cellId, created_at: migrationValue_(row[cols.created_at] || ''),
        operation_id: row[cols.operation_id] || '', released: released, restricted_to: restrictedTo,
        visible_to: evidenceVisibleToFrom_(members, released, cellId, restrictedTo)
      }] });
    });
    return fsCommit_(writes);
  });

  step('evidence_seen', function () {
    const t = migrationSheetRows_('EvidenceSeen');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const writes = [];
    t.rows.forEach(function (row) {
      const code = String(row[cols.agent_code] || '').trim().toUpperCase();
      const ev = String(row[cols.evidence_id] || '').trim();
      if (!code || !ev) return;
      writes.push({ set: ['evidence_seen', code + '_' + ev, { agent_code: code, evidence_id: ev, seen_at: migrationValue_(row[cols.seen_at] || '') }] });
    });
    return fsCommit_(writes);
  });

  step('agent_identity', function () {
    const t = migrationSheetRows_('AgentIdentity');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const byCode = {};
    t.rows.forEach(function (row) {
      const code = String(row[cols.agent_code] || '').trim().toUpperCase();
      if (!code) return;
      byCode[code] = { agent_code: code, color: row[cols.color] || '', font: row[cols.font] || '', updated_at: migrationValue_(row[cols.updated_at] || '') };
    });
    return fsCommit_(Object.keys(byCode).map(function (c) { return { set: ['agent_identity', c, byCode[c]] }; }));
  });

  step('handout_notes', function () {
    const t = migrationSheetRows_('HandoutNotes');
    if (!t) return 0;
    const cols = headerMap_(t.headers);
    const byId = {};
    t.rows.forEach(function (row) {
      const code = String(row[cols.agent_code] || '').trim().toUpperCase();
      const hid = String(row[cols.handout_id] || '').trim();
      if (!code || !hid) return;
      byId[code + '_' + hid] = { agent_code: code, handout_id: hid, note: row[cols.note] || '', updated_at: migrationValue_(row[cols.updated_at] || '') };
    });
    return fsCommit_(Object.keys(byId).map(function (k) { return { set: ['handout_notes', k, byId[k]] }; }));
  });

  step('playlists', function () {
    const t = migrationSheetRows_('RadioChannels');
    if (!t) return 0;
    const chCol = t.headers.indexOf('channel');
    const plCol = t.headers.indexOf('playlist_json');
    if (chCol === -1 || plCol === -1) return 0;
    const byCh = {};
    t.rows.forEach(function (row) {
      const ch = String(row[chCol] || '').trim().toLowerCase();
      if (!ch || !row[plCol]) return;
      byCh[ch] = { channel: ch, playlist: migrationParseJsonArray_(row[plCol]), updated_at: Date.now() };
    });
    return fsCommit_(Object.keys(byCh).map(function (c) { return { set: ['playlists', c, byCh[c]] }; }));
  });

  // Player Notes and Track Library entries are written only to Firestore
  // since v93 / Phase 4 -- including deletes, so the Sheet still holds
  // rows a player or Handler has since deleted. A Sheet row missing from
  // Firestore is therefore EITHER one that was never mirrored OR one that
  // was deleted afterwards, and nothing tells the two apart. Reported,
  // not copied: runCopySheetOnlyNotesAndTracksNow() copies them if the
  // Handler decides they're wanted.
  step('sheet_only_notes_and_tracks_reported', function () {
    const found = sheetOnlyNotesAndTracks_();
    found.notes.forEach(function (n) {
      report.notes.push('Note on the Sheet but not in Firestore: cell ' + n.cellId + ', ' + n.doc.agent_code +
        ', "' + String(n.doc.text || '').slice(0, 60) + '"');
    });
    found.tracks.forEach(function (t) {
      report.notes.push('Track on the Sheet but not in Firestore: "' + (t.doc.title || t.id) + '"');
    });
    return found.notes.length + found.tracks.length;
  });

  // Characters/Briefs docs in Firestore with no live Sheet row: reported,
  // not deleted -- a human should look before anything goes.
  step('orphans_reported', function () {
    let n = 0;
    [['characters', liveCharCodes], ['briefs', liveBriefCodes]].forEach(function (pair) {
      fsListCollection_(pair[0]).forEach(function (d) {
        if (!pair[1][d.id]) { n++; report.notes.push(pair[0] + '/' + d.id + ' is in Firestore but not on the Sheet'); }
      });
    });
    return n;
  });

  report.finished_at = new Date().toISOString();
  if (!report.failures.length) {
    try {
      fsCommit_([{ set: ['config', 'migration', { completed_at: report.finished_at, counts: report.counts, notes: report.notes.slice(0, 50) }] }]);
    } catch (e) { report.failures.push('config/migration: ' + e.message); }
  }
  Logger.log(JSON.stringify(report, null, 2));
  Logger.log(report.failures.length
    ? 'MIGRATION HAD ' + report.failures.length + ' FAILURE(S) -- see "failures" above. Nothing was marked done; fix and run again.'
    : 'MIGRATION COMPLETE -- every Sheet copied to Firestore. config/migration written.');
  return report;
}

function evidenceVisibleToFrom_(membersByCell, released, cellId, restrictedTo) {
  if (!released) return [];
  restrictedTo = restrictedTo || [];
  let allowed = null;
  if (cellId) allowed = (membersByCell[cellId] || []).slice();
  if (restrictedTo.length) {
    allowed = allowed === null ? restrictedTo.slice()
      : allowed.filter(function (code) { return restrictedTo.indexOf(code) !== -1; });
  }
  return allowed === null ? ['ALL'] : allowed;
}

// v97 interim mirror for delete_character: the archived Characters and
// Briefs rows it just moved become one deleted_agents/{code} doc, the
// shape A-Cell's Recently Deleted reads once pages are on Firestore.
function mirrorDeletedAgent_(agentCode) {
  if (!agentCode || !firestoreDualWriteEnabled_()) return;
  try {
    const entry = { agent_code: agentCode, deleted_at: 0, character: null, brief: null };
    [['DeletedCharacters', 'character'], ['DeletedBriefs', 'brief']].forEach(function (pair) {
      const t = migrationSheetRows_(pair[0]);
      if (!t) return;
      const codeCol = t.headers.indexOf('Agent Code');
      const delCol = t.headers.indexOf('Deleted At');
      if (codeCol === -1) return;
      for (let i = t.rows.length - 1; i >= 0; i--) {
        if (t.rows[i][codeCol] !== agentCode) continue;
        entry[pair[1]] = pair[1] === 'character' ? characterDocFromRow_(t.headers, t.rows[i]) : briefDocFromRow_(t.headers, t.rows[i]);
        entry.deleted_at = Math.max(entry.deleted_at, delCol === -1 ? Date.now() : (normalizedDeletedAt_(t.rows[i][delCol]) || Date.now()));
        break;
      }
    });
    if (entry.character || entry.brief) firestoreDualWrite_('deleted_agents', agentCode, entry);
  } catch (e) {
    console.error('mirrorDeletedAgent_ failed for ' + agentCode + ': ' + e.message);
  }
}

// ════════════════════════════════════════════════════════════════
// DRIVE -> FIREBASE STORAGE (v97)
//
// Face/Outfit Plates, reference photos and Evidence photos saved before
// the Storage move are 'gdrive:FILE_ID' links, and legacy Track Library
// tracks point at Drive. Every one of those needs this Apps Script's
// imgdata proxy (or a Drive URL that often stops playing). This copies
// each Drive file into Firebase Storage and rewrites the Firestore field
// to the Storage link. Run runMigrateDriveFilesToStorageNow() AFTER
// runFullMigrationToFirestoreNow(). It stops itself after ~4.5 minutes
// (Apps Script's 6-minute limit); if the log says to, press Run again --
// already-moved files are skipped (their field no longer says gdrive:).
// ════════════════════════════════════════════════════════════════

const FIREBASE_STORAGE_BUCKET_ = 'dg-app-b3447.firebasestorage.app';

function getGoogleAccessToken_(scope, cacheKey) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const saJson = PropertiesService.getScriptProperties().getProperty(FIRESTORE_SERVICE_ACCOUNT_PROPERTY);
  if (!saJson) return null;
  const sa = JSON.parse(saJson);
  const now = Math.floor(Date.now() / 1000);
  const toBase64Url = function (obj) { return Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, ''); };
  const unsigned = toBase64Url({ alg: 'RS256', typ: 'JWT' }) + '.' + toBase64Url({
    iss: sa.client_email, scope: scope, aud: 'https://oauth2.googleapis.com/token', exp: now + 3600, iat: now
  });
  const jwt = unsigned + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, sa.private_key)).replace(/=+$/, '');
  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }, muteHttpExceptions: true
  });
  const body = JSON.parse(resp.getContentText());
  if (!body.access_token) throw new Error('Token exchange failed for ' + scope + ': ' + resp.getContentText());
  cache.put(cacheKey, body.access_token, 3000);
  return body.access_token;
}

// Uploads a blob to Storage at objectPath and returns its public download
// URL (storage.rules make tracks/, evidence/, agent-refs/ and
// agent-plates/ public-read).
function uploadToFirebaseStorage_(objectPath, blob) {
  const token = getGoogleAccessToken_('https://www.googleapis.com/auth/devstorage.read_write', 'storage_access_token');
  if (!token) throw new Error('No Storage access token (service account missing).');
  const resp = UrlFetchApp.fetch('https://storage.googleapis.com/upload/storage/v1/b/' + FIREBASE_STORAGE_BUCKET_ +
    '/o?uploadType=media&name=' + encodeURIComponent(objectPath), {
    method: 'post', contentType: blob.getContentType() || 'application/octet-stream',
    headers: { Authorization: 'Bearer ' + token }, payload: blob.getBytes(), muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) {
    throw new Error('Storage upload failed (HTTP ' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
  }
  return 'https://firebasestorage.googleapis.com/v0/b/' + FIREBASE_STORAGE_BUCKET_ + '/o/' + encodeURIComponent(objectPath) + '?alt=media';
}

// Partial update: only the named fields change.
function fsPatchFields_(collectionName, docId, fieldsObj) {
  const token = getFirestoreAccessToken_();
  const mask = Object.keys(fieldsObj).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
  const resp = UrlFetchApp.fetch(firestoreDocUrl_(collectionName, docId) + '?' + mask, {
    method: 'patch', contentType: 'application/json', headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ fields: fsFields_(fieldsObj) }), muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) throw new Error('Firestore patch ' + collectionName + '/' + docId + ' failed (HTTP ' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
}

function driveIdFromRef_(v) {
  const m = /^gdrive:([A-Za-z0-9_-]+)$/.exec(String(v || '').trim());
  return m ? m[1] : null;
}

// Player Notes (CellNotes) and Track Library (Tracks) rows that are on
// the Sheet but have no Firestore document -- see the migration's own
// sheet_only_notes_and_tracks_reported step for why they aren't copied
// automatically.
function sheetOnlyNotesAndTracks_() {
  const out = { notes: [], tracks: [] };
  const n = migrationSheetRows_('CellNotes');
  if (n) {
    const c = headerMap_(n.headers);
    const byCell = {};
    n.rows.forEach(function (row) {
      const cellId = String(row[c.cell_id] || '').trim();
      const blockId = String(row[c.block_id] || '').trim();
      if (cellId && blockId) (byCell[cellId] = byCell[cellId] || []).push(row);
    });
    Object.keys(byCell).forEach(function (cellId) {
      const have = {};
      fsListCollection_('cells/' + cellId + '/notes').forEach(function (d) { have[d.id] = true; });
      byCell[cellId].forEach(function (row) {
        const blockId = String(row[c.block_id]).trim();
        if (have[blockId]) return;
        out.notes.push({ cellId: cellId, blockId: blockId, doc: {
          agent_code: String(row[c.agent_code] || '').trim().toUpperCase(),
          block_type: row[c.block_type] || 'paragraph', text: row[c.text] || '',
          shared: asBoolean_(row[c.shared]), sort_order: Number(row[c.sort_order]) || 0,
          created_at: migrationValue_(row[c.created_at] || 0), updated_at: migrationValue_(row[c.updated_at] || 0),
          pinned: c.pinned !== undefined && asBoolean_(row[c.pinned]),
          tags: (c.tags !== undefined && row[c.tags]) || '[]'
        } });
      });
    });
  }
  const t = migrationSheetRows_('Tracks');
  if (t) {
    const c = headerMap_(t.headers);
    const have = {};
    fsListCollection_('tracks').forEach(function (d) { have[d.id] = true; });
    t.rows.forEach(function (row) {
      const id = String(row[c.track_id] || '').trim();
      if (!id || have[id]) return;
      const fileId = c.drive_file_id !== undefined ? String(row[c.drive_file_id] || '') : '';
      out.tracks.push({ id: id, doc: {
        track_id: id, title: row[c.title] || '',
        url: fileId ? driveDirectAudioUrl(fileId) : ((c.url !== undefined && row[c.url]) || ''),
        drive_file_id: fileId, uploaded_at: migrationValue_(row[c.uploaded_at] || '')
      } });
    });
  }
  return out;
}

// Copies the Notes and Tracks runFullMigrationToFirestoreNow() listed as
// "on the Sheet but not in Firestore". Run it only if those should come
// back -- some may be ones a player or Handler deleted on purpose. Never
// overwrites a Firestore document. A copied Track still points at Drive;
// run runMigrateDriveFilesToStorageNow() afterwards to move it.
function runCopySheetOnlyNotesAndTracksNow() {
  const found = sheetOnlyNotesAndTracks_();
  const writes = found.notes.map(function (n) { return { set: ['cells', n.cellId + '/notes/' + n.blockId, n.doc] }; })
    .concat(found.tracks.map(function (t) { return { set: ['tracks', t.id, t.doc] }; }));
  const done = fsCommit_(writes);
  Logger.log('Copied ' + found.notes.length + ' note(s) and ' + found.tracks.length + ' track(s) to Firestore (' + done + ' writes).');
}

function runMigrateDriveFilesToStorageNow() {
  const started = Date.now();
  const budgetMs = 270 * 1000;
  const report = { moved: 0, docs_updated: 0, failures: [], remaining_docs: 0 };
  const urlByDriveId = loadDriveMap_(); // already-moved files aren't uploaded again
  const mapSizeBefore = Object.keys(urlByDriveId).length;

  function storageUrlFor(driveId, folder) {
    if (urlByDriveId[driveId]) return urlByDriveId[driveId];
    const blob = DriveApp.getFileById(driveId).getBlob();
    const ext = ((blob.getContentType() || '').split('/')[1] || 'bin').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
    const url = uploadToFirebaseStorage_(folder + '/migrated-' + driveId + '.' + ext, blob);
    urlByDriveId[driveId] = url;
    report.moved++;
    return url;
  }
  function folderFor(field) { return field === 'ref_image_link' ? 'agent-refs' : 'agent-plates'; }
  function patchForFlat(obj) {
    const patch = {};
    Object.keys(obj || {}).forEach(function (k) {
      const id = driveIdFromRef_(obj[k]);
      if (id) patch[k] = storageUrlFor(id, folderFor(k));
    });
    return patch;
  }

  // One unit of work per document: [collection, doc, fn(doc) -> patch|null]
  const units = [];
  fsListCollection_('briefs').forEach(function (d) {
    units.push(['briefs', d, function (doc) {
      const patch = patchForFlat(doc.data);
      return Object.keys(patch).length ? patch : null;
    }]);
  });
  fsListCollection_('evidence').forEach(function (d) {
    units.push(['evidence', d, function (doc) {
      const id = driveIdFromRef_(doc.data.photo);
      return id ? { photo: storageUrlFor(id, 'evidence') } : null;
    }]);
  });
  fsListCollection_('deleted_agents').forEach(function (d) {
    units.push(['deleted_agents', d, function (doc) {
      const brief = doc.data.brief;
      if (!brief) return null;
      const patch = patchForFlat(brief);
      if (!Object.keys(patch).length) return null;
      return { brief: Object.assign({}, brief, patch) };
    }]);
  });
  fsListCollection_('tracks').forEach(function (d) {
    units.push(['tracks', d, function (doc) {
      if (!doc.data.drive_file_id) return null;
      const blob = DriveApp.getFileById(doc.data.drive_file_id).getBlob();
      report.moved++;
      return { url: uploadToFirebaseStorage_('tracks/' + doc.id + '.mp3', blob), drive_file_id: '' };
    }]);
  });

  for (let i = 0; i < units.length; i++) {
    if (Date.now() - started > budgetMs) { report.remaining_docs = units.length - i; break; }
    const u = units[i];
    try {
      const patch = u[2](u[1]);
      if (!patch) continue;
      fsPatchFields_(u[0], u[1].id, patch);
      report.docs_updated++;
    } catch (e) {
      report.failures.push(u[0] + '/' + u[1].id + ': ' + e.message);
    }
  }
  if (Object.keys(urlByDriveId).length !== mapSizeBefore) {
    try { fsCommit_([{ set: ['config', 'drive_map', { map: urlByDriveId, updated_at: new Date().toISOString() }] }]); }
    catch (e) { report.failures.push('config/drive_map: ' + e.message); }
  }
  Logger.log(JSON.stringify(report, null, 2));
  Logger.log(report.remaining_docs
    ? 'Stopped before the time limit -- press Run again to continue.'
    : (report.failures.length
      ? 'Done, with ' + report.failures.length + ' failure(s) listed above.'
      : 'All Drive files are now in Firebase Storage.'));
  return report;
}
