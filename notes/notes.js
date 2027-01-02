/* ══════════════════════════════════════════════
   PLAYER NOTES -- shared/private block notes scoped to a Cell, plus a
   combined Shared feed any Cell member can contribute to (by writing
   in their own tab and toggling Circulate on a block).

   v2: the editing surface is Editor.js (vendored under notes/vendor/,
   no bundler -- see that directory's files) instead of a hand-rolled
   textarea + custom markup syntax. Real WYSIWYG (native contenteditable
   Bold/Italic/Highlight, real Header/List/Paragraph/Delimiter blocks)
   and Editor.js's own paste handling, which auto-splits rich clipboard
   content (Google Docs, Notion) into proper blocks -- the actual
   motivation for this migration was "easy import from other note
   apps," and this is genuinely good at that (verified against
   representative Docs/Notion/Apple-Notes-shaped paste content before
   this was built, not assumed).

   Built as a self-mounting module (window.dgNotesPanel.init(el, opts))
   rather than a page-specific script, so any page (the Field Notes
   notebook, the standalone Notes page) can mount it.

   opts = {
     cellId: string,
     agentCode: string,        -- the viewer's own Agent Code (identity)
     memberNames: {code: name} -- optional, for nicer author-badge labels
     soloMode: boolean         -- true when cellId is a synthesized
                                  per-Agent pseudo-cell (this Agent isn't
                                  in a real Cell yet -- see notes/index.html's
                                  openFor()), not a real Cell nobody else
                                  has joined. Hides the Shared tab, since
                                  there is nobody else who could ever see
                                  or contribute to it; blocks marked
                                  shared here just sit dormant until a
                                  Handler assigns a real Cell, at which
                                  point the same rows (migrated server-
                                  side, see updateCellMembers() in
                                  Code.gs) become visible to real Cell
                                  mates with no further action needed.
   }

   Architecture note (the central decision of this rewrite): Editor.js
   is fundamentally ONE EDITABLE DOCUMENT per instance -- it has no
   supported way to mix "my own editable blocks" with "someone else's
   read-only blocks" in the same instance. So only YOUR OWN tab ever
   mounts a live Editor.js instance; every other view (another member's
   tab, the combined Shared feed) is a small hand-rendered read-only
   HTML feed built directly from the same stored block data. This also
   means privacy/Circulate is now per-BLOCK, and a whole bulleted/
   numbered list counts as one block (Editor.js's List tool groups every
   item into one block -- there's no per-line privacy flag anymore, a
   confirmed, accepted trade-off for native lists + paste-splitting).

   The Circulate flag is deliberately never stored inside Editor.js's
   own block `data` or persisted through its Tunes save mechanism --
   it's tracked in this module's own `sharedByBlockId` map and synced
   through the exact same saveNoteBlockFirestore_() write as everything
   else, as a plain top-level field. That's what keeps the backend's
   server-side privacy filter (listCellNotes() in Code.gs, still used by
   the identities/legacy poll -- see startNotesListeners()'s own
   comment) completely unaffected by this migration -- it was never
   reading anything out
   of the block's own data to begin with.

   Every CSS class here (including the ones for Editor.js's own chrome,
   reskinned in notes.css) is authored/overridden under the
   #dg-notes-panel prefix -- same defensive-specificity trick
   assets/table-radio.js uses.
   ══════════════════════════════════════════════ */
(function () {
  "use strict";

  const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxF32nCIUfXDcTaKntKkt8az_7mwy8aOAKPD0mtaEZHcUEKmq0AF2b2k4V6FJNEzbIJZQ/exec';
  // Note content, Evidence and Operations are live Firestore listeners
  // / reads (see startNotesListeners() and the Evidence block below).
  // This slow, jittered timer only re-reads the Cell's colour/font
  // identities and this Agent's Evidence "seen" marks from Firestore,
  // both of which change rarely.
  const POLL_MS = 30000;
  const POLL_JITTER_MS = 4000;
  const SAVE_DEBOUNCE_MS = 1200; // matches agent-hub.html's scheduleNoteSave() convention
  const SHARED_TAB = '__shared__'; // pseudo agent_code, never a real one -- selects the combined tab
  const HEADER_LEVELS = [1, 2]; // keeps the existing H1/H2-only vocabulary rather than Editor.js's default 1-6

  const FIREBASE_SDK_VERSION = '12.18.0';
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBiFBvgmrjtacxXvh7FHa9a28BbwV0LnDQ',
    authDomain: 'dg-app-b3447.firebaseapp.com',
    projectId: 'dg-app-b3447',
    storageBucket: 'dg-app-b3447.firebasestorage.app',
    messagingSenderId: '464997490443',
    appId: '1:464997490443:web:dad47a347ae7a64a9e4c0e'
  };
  // Same on-demand loader shape as assets/dice-roller.js -- Notes lives
  // on its own standalone page (notes/index.html) with no other widget
  // to share an already-loaded SDK with, but auth+firestore only (no
  // functions needed beyond exchangeAgentToken's own httpsCallable,
  // which functions-compat provides).
  let firebaseApiLoading = false;
  let firebaseApiCallbacks = []; // { ok, err } pairs
  // s.onload with no s.onerror at all meant a script that failed to load
  // -- blocked, a dropped mobile connection, a flaky CDN response -- left
  // this whole chain hung forever, neither resolved nor rejected: Notes
  // just never loaded, no error, no retry. Real live report, 2026-09-11:
  // repeating cross-origin-obscured "Script error." on a mobile
  // connection, elsewhere in this same app. Same fix as a-cell.html's
  // own loadScriptTag(). crossOrigin is set so a real future throw from
  // inside this script shows its actual message instead of the generic
  // one that report saw.
  function loadFirebaseScript_(src, cb, onerror) {
    const s = document.createElement('script');
    s.crossOrigin = 'anonymous';
    s.src = src;
    let done = false;
    const timer = setTimeout(() => {
      if (done) return; done = true;
      onerror(new Error('Timed out loading ' + src + ' (15s) -- check network connection.'));
    }, 15000);
    s.onload = () => { if (done) return; done = true; clearTimeout(timer); cb(); };
    s.onerror = () => { if (done) return; done = true; clearTimeout(timer); onerror(new Error('Failed to load ' + src + ' -- check network connection.')); };
    // One copy of each Firebase SDK file per page: reuse a tag another
    // widget already added (loaded, or still loading) instead of adding
    // a second -- two copies of firebase-app-compat.js left every
    // Firestore call on the page hanging (BUGFIXES.md, Sheet retired).
    var dgPrev = Array.prototype.filter.call(document.scripts, function (x) { return x !== s && x.src === s.src && x.dataset.dgFailed !== '1'; })[0];
    if (dgPrev) {
      if (dgPrev.dataset.dgLoaded === '1') { if (s.onload) s.onload(); return; }
      dgPrev.addEventListener('load', function () { if (s.onload) s.onload(); }, { once: true });
      dgPrev.addEventListener('error', function () { if (s.onerror) s.onerror(); }, { once: true });
      return;
    }
    s.addEventListener('load', function () { s.dataset.dgLoaded = '1'; });
    s.addEventListener('error', function () { s.dataset.dgFailed = '1'; });
    document.head.appendChild(s);
  }
  function ensureFirebaseApi(cb, onerror) {
    const ready = () => window.firebase && window.firebase.firestore && window.firebase.auth && window.firebase.functions;
    if (ready()) { cb(); return; }
    firebaseApiCallbacks.push({ ok: cb, err: onerror || (() => {}) });
    if (firebaseApiLoading) return;
    firebaseApiLoading = true;
    const base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_SDK_VERSION + '/';
    function fail(err) {
      firebaseApiLoading = false; // lets a later call actually retry once the network recovers
      const cbs = firebaseApiCallbacks; firebaseApiCallbacks = [];
      cbs.forEach(pair => pair.err(err));
    }
    loadFirebaseScript_(base + 'firebase-app-compat.js', () => {
      loadFirebaseScript_(base + 'firebase-firestore-compat.js', () => {
        if (!window.firebase.apps.length) {
          window.firebase.initializeApp(FIREBASE_CONFIG);
          // Brave (and some ad-blocker extensions) silently blocks
          // Firestore's default streaming transport (WebChannel) --
          // it looks like a long-lived tracking connection -- which
          // leaves every onSnapshot() listener permanently stuck with
          // zero data and no error at all. Falls back to plain HTTP
          // long-polling, which isn't blocked. See a-cell.html's own
          // copy of this comment for the full report that traced this
          // down (worked in Safari, silently empty in Brave).
          //
          // REVERTED 2026-09-14, mid-live-session: see table-radio.js's
          // matching comment -- forcing long-polling for everyone caused
          // ~44s to start audio and ~10s to pause on Table Radio,
          // outweighing the rarer Brave/ad-blocker case it was for.
          window.firebase.firestore().settings({ experimentalAutoDetectLongPolling: true });
        }
        loadFirebaseScript_(base + 'firebase-auth-compat.js', () => {
          // Real live report: Handler-gated reads/writes started failing
          // with "Missing or insufficient permissions" mid-session, as
          // often as every couple of minutes -- root cause: Firebase
          // Auth's DEFAULT persistence (browserLocalPersistence) is
          // shared across every open tab of this origin via IndexedDB,
          // so any tab signing in as an Agent (this page) silently
          // evicts a Handler session signed in from a-cell.html in
          // another tab, and vice versa. SESSION persistence keeps each
          // tab's sign-in local to that tab. Must be set before any
          // sign-in call -- see a-cell.html's own copy of this comment
          // for the full mechanism. The uid/claims re-check in
          // ensureAgentSignedIn() above already self-heals from an
          // eviction that already happened; this stops it from
          // happening in the first place.
          window.firebase.auth().setPersistence(window.firebase.auth.Auth.Persistence.SESSION).catch(err => {
            console.error('notes: could not set SESSION auth persistence (falling back to default, cross-tab-shared behavior)', err);
          }).then(() => {
            loadFirebaseScript_(base + 'firebase-functions-compat.js', () => {
              const cbs = firebaseApiCallbacks; firebaseApiCallbacks = [];
              cbs.forEach(pair => pair.ok());
            }, fail);
          });
        }, fail);
      }, fail);
    }, fail);
  }
  // Mints a Firebase sign-in from just the Agent Code (exchangeAgentToken
  // -- no real per-Agent secret, see that function's own comment) --
  // same shape as dice-roller.js's ensureAgentSignedIn(), duplicated
  // rather than shared since these are two entirely separate page
  // contexts with no existing shared-state convention between them.
  let _authPromise = null;
  let _authedCode = null;
  function ensureAgentSignedIn(agentCode) {
    if (_authPromise && _authedCode === agentCode) return _authPromise;
    _authedCode = agentCode;
    _authPromise = new Promise((resolve, reject) => {
      ensureFirebaseApi(() => {
        const auth = window.firebase.auth();
        function reauth() {
          window.firebase.functions().httpsCallable('exchangeAgentToken')({ agent_code: agentCode })
            .then(result => auth.signInWithCustomToken(result.data.token))
            .then(cred => resolve(cred.user))
            .catch(err => { _authPromise = null; reject(err); });
        }
        // Firebase Auth sessions persist per-origin across page loads
        // (IndexedDB, not per-page) -- a bare `if (auth.currentUser)`
        // trusted WHOEVER happened to already be signed in, including a
        // different Agent's leftover session, or the Handler's, from
        // this same browser having viewed a-cell.html or another
        // Agent's Notes earlier. exchangeAgentToken sets the token's
        // uid to the Agent Code itself, so checking it costs nothing
        // (already on the cached user object) and catches exactly this
        // case instead of silently reading/writing as the wrong Agent.
        //
        // uid alone isn't enough, though -- same root cause as
        // a-cell.html's ensureHandlerSignedIn() (see that function's own
        // comment): this fast path can keep being taken indefinitely
        // once a device has ever signed in as this Agent Code even one
        // time, since Firebase Auth's own session persists across page
        // loads independent of anything this app tracks. If that first
        // sign-in happened before functions/index.js's
        // ensurePersistedClaims_() existed, the agentCode claim was
        // never actually persisted on the record, and every silent
        // token refresh since then regenerates from that same
        // claims-less record -- permission-denied on every claim-gated
        // write, with no reload or re-login ever reaching the code that
        // would fix it. getIdTokenResult() reads the already-cached
        // token's decoded claims locally (no extra network round trip)
        // so checking it here is nearly free, and self-heals
        // permanently the first time it forces one real
        // exchangeAgentToken() call.
        if (auth.currentUser && auth.currentUser.uid === agentCode) {
          auth.currentUser.getIdTokenResult().then(result => {
            if (result.claims && result.claims.agentCode === agentCode) { resolve(auth.currentUser); return; }
            reauth();
          }).catch(reauth);
          return;
        }
        reauth();
      }, err => { _authPromise = null; reject(err); });
    });
    return _authPromise;
  }

  // Direct Firestore writes for a note block -- replaces the old
  // save_note_block/delete_note_block Apps Script actions (which
  // already dual-wrote into this exact cells/{cellId}/notes/{blockId}
  // doc server-side; see saveNoteBlock()/deleteNoteBlock() in Code.gs).
  // firestore.rules' own ownership check (create: request.resource.data
  // .agent_code == the signed-in Agent; update/delete: the EXISTING
  // resource.data.agent_code must match) is what the old requireAgentToken_()
  // + "not your block" checks did server-side -- reading the doc inside
  // a transaction before writing means Firestore itself refuses the
  // write if this Agent doesn't already own an existing block, same
  // protection, no extra client-side check needed.
  function noteBlockDocRef_(cellId, blockId) {
    return window.firebase.firestore().collection('cells').doc(cellId).collection('notes').doc(blockId);
  }
  function saveNoteBlockFirestore_(cellId, agentCode, blockId, blockType, text, shared, pinned, tags, sortOrder) {
    return ensureAgentSignedIn(agentCode).then(() => {
      const db = window.firebase.firestore();
      const docRef = noteBlockDocRef_(cellId, blockId);
      const fields = (createdAt, now) => ({
        agent_code: agentCode, block_type: blockType, text: text || '',
        shared: !!shared, sort_order: sortOrder, created_at: createdAt,
        updated_at: now, pinned: !!pinned, tags: tags,
        // Saved from the page itself: no longer waiting in Quick notes.
        quick: false,
      });
      return db.runTransaction(tx => tx.get(docRef).then(snap => {
        const now = Date.now();
        // Preserve the original created_at on an edit -- only a brand
        // new block (or one this Agent doesn't already own, which the
        // rule will reject anyway) gets a fresh one.
        const createdAt = (snap.exists && snap.data().created_at) || now;
        tx.set(docRef, fields(createdAt, now), { merge: true });
      })).catch(err => {
        // A BRAND-NEW block never saved: the read above is of a doc that
        // doesn't exist yet, and the notes read rule (resource.data.shared
        // / resource.data.agent_code) can't be evaluated on a missing doc,
        // so Firestore denies the read and the whole transaction before
        // the write is even tried. Every new note since the move to
        // Firestore hit this (only a rules-less test stub ever saw it
        // "work"). A doc this Agent can't read is either missing or
        // someone else's; create it directly -- the create/update rules
        // still refuse the second case.
        if (!err || err.code !== 'permission-denied') throw err;
        const now = Date.now();
        return docRef.set(fields(now, now), { merge: true });
      });
    });
  }
  function deleteNoteBlockFirestore_(cellId, agentCode, blockId) {
    return ensureAgentSignedIn(agentCode).then(() => noteBlockDocRef_(cellId, blockId).delete());
  }

  // Each Agent picks one of these once -- their "ink" -- to mark their
  // contributions in the combined Shared feed and on their own tab.
  const AGENT_COLORS = ['#2b6cb0', '#2f855a', '#b7791f', '#805ad5', '#c53030', '#d53f8c', '#2c7a7b', '#4a5568'];
  const AGENT_FONTS = [
    { id: 'nycd', label: 'Nothing You Could Do', family: "'Nothing You Could Do', cursive" },
    { id: 'shadows', label: 'Shadows Into Light', family: "'Shadows Into Light', cursive" },
    { id: 'reenie', label: 'Reenie Beanie', family: "'Reenie Beanie', cursive" },
  ];
  function fontFamilyFor(fontId) {
    const f = AGENT_FONTS.find(x => x.id === fontId);
    return f ? f.family : 'inherit';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function stripTags(html) {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return d.textContent || '';
  }
  // @editorjs/list items are {content, meta, items} objects (nested
  // sublists live in .items) -- content is the one thing TOC/search
  // and the read-only renderer below actually need.
  function listItemContent(it) {
    return (it && typeof it === 'object') ? (it.content || '') : String(it || '');
  }

  // A flat, matchable text label for one stored block -- used by
  // search and the TOC (which only needs heading text). Deliberately
  // ignorant of block-specific meaning beyond "what text is in here."
  function plainTextOf(type, data) {
    data = data || {};
    if (type === 'header' || type === 'paragraph') return stripTags(data.text || '');
    if (type === 'list') return (data.items || []).map(it => stripTags(listItemContent(it))).join(' ');
    return '';
  }

  // Renders one stored block (type+data) as read-only HTML -- used for
  // a member's tab other than your own (never editable by you) and the
  // combined Shared feed. Editor.js's own tools sanitize `data.text`/
  // item content on save, so trusting it as HTML here is the same
  // trust level Editor.js itself gives its own saved data on reload.
  function renderReadOnlyBlock(type, data) {
    data = data || {};
    if (type === 'header') {
      const lvl = Number(data.level) === 2 ? 'h2' : 'h1';
      return '<' + lvl + '>' + (data.text || '') + '</' + lvl + '>';
    }
    if (type === 'paragraph') {
      return '<p>' + (data.text || '<span class="dg-notes-block-placeholder">(empty)</span>') + '</p>';
    }
    if (type === 'list') {
      const tag = data.style === 'ordered' ? 'ol' : 'ul';
      const items = (data.items || []).map(it => '<li>' + listItemContent(it) + '</li>').join('');
      return '<' + tag + '>' + items + '</' + tag + '>';
    }
    if (type === 'delimiter') return '<hr class="dg-notes-divider-rule">';
    // Unknown tool (or a future one this build doesn't have wired up
    // yet) -- show something rather than silently eating the block.
    return '<p class="dg-notes-block-placeholder">(' + escapeHtml(type) + ' block)</p>';
  }

  // Parses a CellNotes row's raw `text` column back into {type, data}.
  // `text` is a JSON string of the block's own Editor.js `data` object
  // as of this v2 rewrite -- a row whose text ISN'T valid JSON is a
  // leftover from before this migration (the old custom-markup plain
  // string), rendered as a plain paragraph with that raw text rather
  // than silently dropped.
  function parseStoredBlock(blockType, rawText) {
    try {
      return { type: blockType, data: JSON.parse(rawText) };
    } catch (e) {
      return { type: 'paragraph', data: { text: escapeHtml(rawText || '') } };
    }
  }

  /* ── Tags: highlight words, tag them (NPC / Location / Clue /
     Operation). A tag is a <span class="dg-tag dg-tag-TYPE" data-tag> in
     the block's own HTML, so it stays where it was written; the block's
     `tags` list carries them too (marked inline:true) for the sidebar,
     search, the notebook's Quick notes and older readers. ── */
  function tagKey(t) { return String(t.type || '') + '|' + String(t.label || '').trim().toLowerCase(); }
  function mergeTags(a, b) {
    const seen = {}, out = [];
    (a || []).concat(b || []).forEach(t => { if (!t || !t.type || !String(t.label || '').trim()) return; const k = tagKey(t); if (seen[k]) return; seen[k] = 1; out.push(t); });
    return out;
  }
  function inlineTagsOf(type, data) {
    data = data || {};
    const htmls = type === 'list' ? (data.items || []).map(listItemContent) : [data.text || ''];
    const out = [];
    htmls.forEach(h => {
      if (String(h).indexOf('dg-tag') === -1) return;
      const d = document.createElement('div');
      d.innerHTML = h;
      d.querySelectorAll('span.dg-tag[data-tag]').forEach(el => {
        const label = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (label) out.push({ type: el.getAttribute('data-tag'), label: label, inline: true });
      });
    });
    return mergeTags([], out);
  }
  // Editor.js inline tool: lets the tag <span>s through the sanitizer on
  // save, and shows as "#" in the selection toolbar inside a tag, to remove it.
  class DgTagInline {
    static get isInline() { return true; }
    static get title() { return 'Remove tag'; }
    static get sanitize() { return { span: { class: true, 'data-tag': true } }; }
    constructor({ api }) { this.api = api; }
    render() {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ce-inline-tool dg-tag-untag'; b.textContent = '#'; b.title = 'Remove this tag';
      this.button = b;
      return b;
    }
    surround() {
      const t = this.api.selection.findParentTag('SPAN', 'dg-tag');
      if (!t) return;
      const p = t.parentNode;
      while (t.firstChild) p.insertBefore(t.firstChild, t);
      p.removeChild(t);
    }
    checkState() {
      const t = this.api.selection.findParentTag('SPAN', 'dg-tag');
      if (this.button) { this.button.classList.toggle('ce-inline-tool--active', !!t); this.button.style.display = t ? '' : 'none'; }
      return !!t;
    }
  }
  // Header's own sanitizer keeps no inline markup (text: {}), so a tag
  // (or a highlight) on a heading was dropped on save: the heading showed
  // its tag until reload, but the Tags list never had it. This lets the
  // same inline markup through as on a paragraph.
  const DgHeader = typeof Header === 'function' ? class extends Header {
    static get sanitize() {
      return { level: false, text: { span: { class: true, 'data-tag': true }, mark: { class: true }, b: true, i: true, br: true } };
    }
  } : null;
  // The sidebar's lists, their order and which show (✎ Arrange), per device.
  const SIDEBAR_KEY = 'dg_notes_sidebar';
  const SIDEBAR_SECTIONS = [['index', 'Index'], ['tags', 'Tags'], ['quick', 'Quick notes'], ['evidence', 'Evidence']];
  function sidebarLayout() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(SIDEBAR_KEY) || '[]'); } catch (e) { saved = []; }
    const ids = SIDEBAR_SECTIONS.map(x => x[0]);
    const out = (Array.isArray(saved) ? saved : []).filter(x => x && ids.indexOf(x.id) !== -1);
    ids.forEach(id => { if (!out.some(x => x.id === id)) out.push({ id: id, on: true }); });
    return out;
  }
  function saveSidebarLayout(l) { try { localStorage.setItem(SIDEBAR_KEY, JSON.stringify(l)); } catch (e) { /* private mode */ } }

  function init(container, opts) {
    opts = opts || {};
    const cellId = opts.cellId;
    const soloMode = !!opts.soloMode;
    const agentCode = (opts.agentCode || '').trim().toUpperCase();
    // Backend hardening: list_cell_notes/save_agent_identity (still Apps
    // Script-mediated) need this Agent's own secret token (see
    // requireAgentToken_() in Code.gs) -- save/delete of note block
    // CONTENT write straight to Firestore now instead (see
    // saveNoteBlockFirestore_()/deleteNoteBlockFirestore_() above),
    // gated by ensureAgentSignedIn()'s Firebase custom-token identity,
    // not this token. Sourced from
    // opts rather than minted in here -- notes/index.html already reads
    // the same dg_agent_roster entry to auto-load the Cover Identity in
    // the first place, so it mints/persists the token there and just
    // passes it through, one place per browser tab that owns the
    // roster instead of two.
    const agentToken = (opts.agentToken || '').trim();
    const memberNames = opts.memberNames || {};
    const IDENTITY_KEY = 'dg_notes_identity_' + agentCode;

    // agent_code -> [{block_id, agent_code, type, data, shared, sort_order, created_at, updated_at}]
    let notesByCode = {};
    let identities = {}; // agent_code -> {color, font}, from the server
    let myIdentity = null;
    let identityPromptShown = false;
    let activeCode = agentCode; // an Agent Code, or SHARED_TAB
    let searchTerm = '';
    // Regroups the Shared tab's normally-flat chronological feed into
    // date-headed sections, so a Handler/player can reconstruct what
    // happened when across the whole Cell without hunting through each
    // member's own tab -- same data as the flat view (shared blocks
    // only), just a different grouping. Only meaningful on SHARED_TAB;
    // left on when switching away and back is fine, matches how a
    // Cell filter or search term would persist too.
    let timelineMode = false;
    // A per-viewer reading preference (not per-Agent identity, so it's
    // keyed by browser/localStorage only, no server round trip): when
    // on, every author's chosen cursive "ink" font is ignored in favor
    // of the site's own plain Special Elite (headers) / Courier Prime
    // (body) look, everywhere ink normally shows -- your own tab, every
    // read-only feed, the combined Shared feed. Author COLOR still
    // applies either way; only the handwriting font toggles off, for
    // anyone who finds the cursive fonts harder to read.
    const PLAIN_FONTS_KEY = 'dg_notes_plain_fonts';
    let plainFonts = false;
    try { plainFonts = localStorage.getItem(PLAIN_FONTS_KEY) === '1'; } catch (e) { /* best effort */ }
    // Cross-tab search: normally the search box only filters whichever
    // tab is currently active (own tab jumps to the first live match;
    // a read-only feed hides non-matches). This widens the sidebar
    // Index into a combined Search Results list across every block
    // actually visible to you (your own, any privacy, plus everyone
    // else's shared blocks) -- not a second search mode, the same
    // searchTerm, just a wider net.
    let searchEverywhere = false;
    let pollTimer = null;
    // The one live, editable Editor.js instance -- only ever mounted
    // while activeCode === agentCode (your own tab). A background poll
    // NEVER touches this instance or re-renders its container: Editor.js
    // owns its own DOM incrementally, so there's nothing left to defend
    // against here the way v1 had to (no destroy-mid-typing risk,
    // because nothing ever calls container.innerHTML on the mount point
    // while it's live).
    let editorInstance = null;
    // Circulate/Pin state per block, deliberately tracked here rather
    // than through Editor.js's own Tunes persistence -- see the file
    // header comment for why. Tags follows the same pattern (an array
    // of {type, label} per block_id, not stored in Editor.js's own
    // block `data`).
    const sharedByBlockId = {};
    const pinnedByBlockId = {};
    const tagsByBlockId = {};
    const saveTimers = {}; // block_id -> debounce handle

    // Evidence, surfaced inside Notes: a per-Cell-member view of
    // whatever the Handler has filed and released (or restricted
    // specifically to this Agent) via A-Cell's Evidence Locker,
    // fetched independently of the notes themselves (see fetchEvidence()
    // below). evidenceSeenMap comes bundled in that same response
    // (server-side EvidenceSeen sheet, synced across devices rather
    // than a local-only flag). Remarks (players annotating a piece of
    // evidence, privately or shared) reuse the existing CellNotes table
    // via a plain evidence_remark block_type -- see mountEditor()'s own
    // comment for why those never enter the live editor or the general
    // Shared feed.
    let evidenceItems = [];
    let evidenceSeenMap = {};
    let evidenceModalEl = null;
    // Operation names -- Firestore operations/ is public-read (players
    // need folder names without a Handler session), fetched once at
    // mount rather than every poll tick since Operations change rarely. opFilter narrows the
    // sidebar to one Operation at a time; '' shows everything.
    let operations = [];
    let opFilter = '';
    // Evidence tags (v3.7.0): the Agent's own (private, beside the
    // remarks record) and the Tags filter.
    let evidenceOwnTags = {};
    let evTagFilter = '';
    let evidenceTagsFetched = false;
    // Every 5s poll tick re-renders an already-open modal (see
    // fetchEvidence() below) so a Cell-mate's new remark shows up live --
    // but a Drive-backed photo doesn't change between polls, so without
    // this cache each tick would blank it back to the loading placeholder
    // and re-fetch it from Drive, flickering the image on and off in
    // lockstep with the poll interval.
    const evidencePhotoCache_ = {};

    const TAG_TYPES = [
      { id: 'npc', label: 'NPC' },
      { id: 'location', label: 'Location' },
      { id: 'clue', label: 'Clue' },
      { id: 'operation', label: 'Operation' },
    ];
    // The sidebar's tag filter ("type|label", lower-cased) and its lists.
    let tagFilter = '';
    let tagBarSelHandler = null;
    let tagPopoverOpen = false;
    let tagPopoverType = TAG_TYPES[0].id;

    function memberLabel(code) {
      const base = memberNames[code] || code;
      return code === agentCode ? base + ' (You)' : base;
    }
    function identityFor(code) {
      if (code === agentCode && myIdentity) return myIdentity;
      return identities[code] || null;
    }
    function inkStyleFor(code) {
      const id = identityFor(code);
      if (!id) return '';
      // Plain-fonts mode keeps the author's color (still a useful
      // at-a-glance cue) but drops their cursive font, falling back to
      // this panel's own default type -- Special Elite for headers,
      // Courier Prime for everything else. --ink-font is a CSS custom
      // property, not a plain font-family, so headers/body/lists can
      // each keep their OWN default when it's unset -- see the matching
      // comment in notes.css above .dg-notes-ro-block h1 for why a
      // plain inherited font-family can't do that.
      return plainFonts ? 'color:' + id.color + ';' : 'color:' + id.color + ';--ink-font:' + fontFamilyFor(id.font) + ';';
    }

    /* ── Identity: pick once, remembered per Agent Code both locally and
       server-side (so it follows the same Agent to another device).
       Unchanged from v1. ── */
    function loadLocalIdentity() {
      try { return JSON.parse(localStorage.getItem(IDENTITY_KEY) || 'null'); } catch (e) { return null; }
    }
    function saveLocalIdentity(id) {
      try { localStorage.setItem(IDENTITY_KEY, JSON.stringify(id)); } catch (e) { /* best effort */ }
    }
    function ensureIdentity() {
      if (myIdentity) return;
      const local = loadLocalIdentity();
      if (local && local.color) { myIdentity = local; return; }
      if (identities[agentCode] && identities[agentCode].color) {
        myIdentity = identities[agentCode];
        saveLocalIdentity(myIdentity);
        return;
      }
      if (!identityPromptShown) {
        identityPromptShown = true;
        showIdentityPicker();
      }
    }
    // Appended to document.body (not `container`) and removed
    // explicitly on confirm -- render() replaces container's entire
    // innerHTML on tab switches, which would otherwise wipe this out
    // mid-choice.
    function showIdentityPicker() {
      const modal = document.createElement('div');
      modal.className = 'dg-notes-identity-modal';
      modal.innerHTML =
        '<div class="dg-notes-identity-card">' +
        '<div class="dg-notes-identity-title">Pick your ink</div>' +
        '<p class="dg-notes-identity-sub">Your color and handwriting mark your own contributions in the Shared notebook, for every Cell member to see.</p>' +
        '<div class="dg-notes-identity-colors">' +
        AGENT_COLORS.map(c => '<button type="button" class="dg-notes-color-swatch" data-color="' + c + '" style="background:' + c + '" aria-label="' + c + '"></button>').join('') +
        '</div>' +
        '<div class="dg-notes-identity-fonts">' +
        AGENT_FONTS.map((f, i) => '<button type="button" class="dg-notes-font-choice' + (i === 0 ? ' selected' : '') + '" data-font="' + f.id + '" style="font-family:' + f.family + '">' + f.label + '</button>').join('') +
        '</div>' +
        '<button type="button" class="dg-notes-identity-confirm" disabled>Start Writing</button>' +
        '</div>';
      document.body.appendChild(modal);
      let chosenColor = null, chosenFont = AGENT_FONTS[0].id;
      const confirmBtn = modal.querySelector('.dg-notes-identity-confirm');
      modal.querySelectorAll('[data-color]').forEach(btn => {
        btn.addEventListener('click', () => {
          modal.querySelectorAll('[data-color]').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
          chosenColor = btn.dataset.color;
          confirmBtn.disabled = !chosenColor;
        });
      });
      modal.querySelectorAll('[data-font]').forEach(btn => {
        btn.addEventListener('click', () => {
          modal.querySelectorAll('[data-font]').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
          chosenFont = btn.dataset.font;
        });
      });
      confirmBtn.addEventListener('click', () => {
        if (!chosenColor) return;
        myIdentity = { color: chosenColor, font: chosenFont };
        saveLocalIdentity(myIdentity);
        window.dgStore.saveIdentity(agentCode, chosenColor, chosenFont).catch(err => console.error('notes: could not save identity', err));
        modal.remove();
        applyOwnInkStyle();
        refreshChrome();
      });
    }

    /* ── Evidence, surfaced in the sidebar + a detail modal. Fetched
       independently of the notes themselves (own list_evidence call,
       own poll-adjacent refresh) since it's a different data source
       entirely -- A-Cell's Evidence Locker, not CellNotes -- that just
       happens to share this same per-Cell, per-Agent visibility model.
       Remarks are the one piece that genuinely lives in CellNotes (see
       the evidenceItems/evidenceSeenMap declaration above for why). ── */

    function extractDriveId_(url) {
      if (!url) return null;
      const m = String(url).match(/^gdrive:(.+)$/);
      return m ? m[1] : null;
    }

    // Flavor text for the imgdata proxy round-trip -- see the
    // .dg-notes-evidence-loading CSS comment for why this exists.
    // Picked once per render rather than cycling, so it doesn't feel
    // twitchy on a fast connection where it's only up for a moment.
    const EVIDENCE_LOADING_LINES_ = [
      'Requesting item from the Evidence Locker…',
      'Signing out the file from custody…',
      'Pulling the folder from the archive…',
      'Verifying chain of custody…',
    ];
    function evidenceLoadingHtml_() {
      const line = EVIDENCE_LOADING_LINES_[Math.floor(Math.random() * EVIDENCE_LOADING_LINES_.length)];
      return '<div class="dg-notes-evidence-loading"><span class="dg-notes-evidence-loading-spinner"></span>' + escapeHtml(line) + '</div>';
    }

    // A raw data: URI (pre-Phase-4, before Evidence photos uploaded
    // straight to Storage) still marks a PDF with its MIME type. A
    // Storage-uploaded PDF has none of that -- resolveEvidencePhoto_() in
    // Code.gs only rewrites data: URIs to gdrive: links, so a Storage
    // download URL passes through unchanged, and it only carries the
    // original file extension in its path (before any query string --
    // real Firebase Storage URLs append ?alt=media&token=...).
    function isPdfUrl_(url) {
      if (!url) return false;
      if (url.indexOf('data:application/pdf') === 0) return true;
      return /\.pdf(\?|$)/i.test(url);
    }

    // A raw data: URI opened via <a target="_blank"> reliably shows a
    // blank "about:blank" tab instead of the PDF in Safari (and, in
    // some versions, other browsers too) -- treated as a top-level
    // navigation to an untrusted data: URI and blocked, silently,
    // rather than with any visible error. A blob: URL doesn't hit that
    // restriction, so PDF links are built from one instead.
    function dataUriToBlobUrl_(dataUri) {
      try {
        const [meta, b64] = dataUri.split(',');
        const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type: mime }));
      } catch (e) {
        return dataUri; // best effort -- still better than throwing
      }
    }

    // Resolves a gdrive: link to a data URI via the imgdata JSONP proxy
    // -- same pattern a-cell.html/agent-hub.html already use for their
    // own Evidence photo previews, duplicated here rather than shared
    // (every module in this app keeps its own small copy of helpers
    // like this, see jsonpGet() above's own comment for the convention).
    function loadEvidencePhotoDataUri_(photoUrl, onReady) {
      const id = extractDriveId_(photoUrl);
      if (!id) return;
      const cbName = '_dgNotesEvPhoto_' + id.replace(/[^a-zA-Z0-9]/g, '_') + '_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
      const s = document.createElement('script');
      window[cbName] = function (json) {
        delete window[cbName];
        if (s.parentNode) s.remove();
        if (json && json.status === 'OK' && json.dataUri) onReady(json.dataUri);
      };
      s.src = APPS_SCRIPT_URL + '?action=imgdata&id=' + encodeURIComponent(id) + '&callback=' + cbName;
      document.head.appendChild(s);
    }

    // Evidence content itself (Phase 5) is a live Firestore listener --
    // same visible_to array-contains-any([myCode,'ALL']) pattern
    // agent-hub.html's loadHandouts() and a-cell.html's Evidence Locker
    // use, see evidenceVisibleTo_()'s own comment in Code.gs. "Seen"
    // status stays a slow poll (fetchEvidenceSeen() below) -- it's
    // mutated optimistically client-side the moment you actually open an
    // item (see markEvidenceSeen()), so a periodic re-fetch only matters
    // for catching up across devices, not for feeling live.
    let evidenceListenerStarted = false;
    let _evidenceUnsub = null;
    function startEvidenceListener() {
      if (evidenceListenerStarted || !agentCode) return;
      evidenceListenerStarted = true;
      ensureAgentSignedIn(agentCode).then(() => {
        _evidenceUnsub = window.firebase.firestore().collection('evidence')
          .where('visible_to', 'array-contains-any', [agentCode, 'ALL'])
          .onSnapshot(snap => {
            const items = [];
            snap.forEach(doc => {
              const d = doc.data();
              items.push({
                evidence_id: doc.id, title: d.title || '', body: d.body || '',
                photo: d.photo || '', cell_id: d.cell_id || '', operation_id: d.operation_id || '',
                created_at: d.created_at || 0, htags: d.htags || []
              });
            });
            evidenceItems = items.sort((a, b) => Number(b.created_at) - Number(a.created_at));
            refreshEvidenceSidebar();
            // Keeps an already-open detail modal in sync -- a Cell-mate's
            // new remark should show up without having to close and
            // reopen it.
            if (evidenceModalEl) renderEvidenceModalBody_(evidenceModalEl.dataset.evidenceId);
          }, err => console.error('notes: evidence listener error', err));
      }).catch(err => {
        console.error('notes: evidence sign-in failed', err);
        evidenceListenerStarted = false; // allow a retry on the next pollTick_
      });
    }
    function fetchEvidenceTags() {
      if (evidenceTagsFetched || !agentCode) return;
      evidenceTagsFetched = true;
      window.dgStore.listHandoutNotes(agentCode).then(list => {
        list.forEach(n => { if (n.tags && n.tags.length) evidenceOwnTags[n.handout_id] = n.tags; });
        refreshEvidenceSidebar();
      }).catch(err => { evidenceTagsFetched = false; console.error('notes: could not read Evidence tags', err); });
    }
    function fetchEvidenceSeen() {
      if (!cellId) return;
      window.dgStore.listSeen(agentCode).then(seen => {
        evidenceSeenMap = Object.assign({}, evidenceSeenMap, seen);
        refreshEvidenceSidebar();
      }).catch(err => console.error('notes: could not read seen marks', err));
    }

    // Operation names from Firestore (operations, public-read). A failed
    // read just leaves the tags as ids.
    function fetchOperations() {
      ensureFirebaseApi(() => {
        let settled = false;
        const timer = setTimeout(() => { settled = true; }, 8000);
        window.firebase.firestore().collection('operations').get().then(snap => {
          if (settled) return;
          settled = true; clearTimeout(timer);
          const list = [];
          snap.forEach(d => { const o = d.data() || {}; list.push({ operation_id: o.operation_id || d.id, cell_id: o.cell_id || '', name: o.name || '', created_at: o.created_at || '' }); });
          operations = list;
          refreshEvidenceSidebar();
        }).catch(err => console.error('notes: could not read Operations', err));
      }, () => { });
    }
    function operationsByIdMap_() {
      const map = {};
      operations.forEach(o => { map[o.operation_id] = o; });
      return map;
    }
    function operationLabel_(operationId) {
      if (!operationId) return '';
      const o = operationsByIdMap_()[operationId];
      return o ? o.name : operationId;
    }

    function refreshEvidenceSidebar() {
      const mount = container.querySelector('#dg-notes-evidence-mount');
      if (!mount) return;
      if (!evidenceItems.length) { mount.innerHTML = ''; return; }


      // Filter options built from this Agent's own visible Evidence,
      // not every Operation campaign-wide -- a folder with nothing
      // visible to you is just noise to pick from here.
      const seenOpIds = {};
      let hasUnfiled = false;
      evidenceItems.forEach(h => { if (h.operation_id) seenOpIds[h.operation_id] = true; else hasUnfiled = true; });
      const opIds = Object.keys(seenOpIds);
      let filterHtml = '';
      if (opIds.length || hasUnfiled) {
        if (opFilter && opFilter !== 'UNFILED' && !seenOpIds[opFilter]) opFilter = ''; // stale selection (e.g. that Operation now has nothing visible) -- fall back to All
        let optsHtml = '<option value="">All Operations</option>';
        if (hasUnfiled) optsHtml += '<option value="UNFILED"' + (opFilter === 'UNFILED' ? ' selected' : '') + '>Unfiled</option>';
        opIds.forEach(id => { optsHtml += '<option value="' + escapeHtml(id) + '"' + (opFilter === id ? ' selected' : '') + '>' + escapeHtml(operationLabel_(id)) + '</option>'; });
        filterHtml = '<select class="dg-notes-evidence-filter">' + optsHtml + '</select>';
      }

      const T = window.dgEvidenceTags;
      const tagNames = T ? evidenceItems.reduce((a, h) => a.concat(h.htags || [], evidenceOwnTags[h.evidence_id] || []), []) : [];
      if (T && evTagFilter && !T.uniq(tagNames).some(t => t.toLowerCase() === evTagFilter.toLowerCase())) evTagFilter = '';
      if (T) { filterHtml += T.filterHtml(tagNames, evTagFilter); T.setSuggestions(tagNames); }
      const shown = (opFilter
        ? evidenceItems.filter(h => opFilter === 'UNFILED' ? !h.operation_id : h.operation_id === opFilter)
        : evidenceItems).filter(h => !T || T.matches(h.htags, evidenceOwnTags[h.evidence_id], evTagFilter));

      // List or Gallery (v3.7.0; the same per-device choice as the
      // notebook's Evidences): small taped polaroids on this page.
      const G = window.dgEvidenceGallery;
      const gallery = !!G && G.getView('dg_evidence_view') === 'gallery';
      mount.innerHTML =
        '<div class="dg-notes-toc-subhead dg-notes-evidence-head">Evidence' + (G ? G.switchHtml(gallery ? 'gallery' : 'list') : '') + '</div>' +
        filterHtml +
        (shown.length && gallery ? G.html(shown.map(h => ({ id: h.evidence_id, title: h.title, body: h.body, photo: extractDriveId_(h.photo) ? 'gdrive' : h.photo })), { compact: true }) : '') +
        (shown.length && gallery ? '' : shown.length ? shown.map(h => {
          const unseen = !evidenceSeenMap[h.evidence_id];
          const opTag = h.operation_id ? '<span class="dg-notes-evidence-op-tag">' + escapeHtml(operationLabel_(h.operation_id)) + '</span>' : '';
          return '<a href="#" class="dg-notes-evidence-item" data-evidence-id="' + escapeHtml(h.evidence_id) + '">' +
            '<span class="dg-notes-evidence-dot' + (unseen ? ' unseen' : '') + '"></span>' +
            '<span class="dg-notes-evidence-main"><span class="dg-notes-evidence-title">' + escapeHtml(h.title) + '</span>' + opTag + '</span>' +
            '</a>';
        }).join('') : '<div class="dg-notes-toc-empty">Nothing filed under this Operation.</div>');
      const filterEl = mount.querySelector('.dg-notes-evidence-filter');
      if (filterEl) filterEl.addEventListener('change', () => { opFilter = filterEl.value; refreshEvidenceSidebar(); });
      const tagFilterEl = mount.querySelector('[data-et-filter]');
      if (tagFilterEl) tagFilterEl.addEventListener('change', () => { evTagFilter = tagFilterEl.value; refreshEvidenceSidebar(); });
      mount.querySelectorAll('[data-evidence-id]').forEach(a => {
        a.addEventListener('click', e => { e.preventDefault(); openEvidenceModal(a.dataset.evidenceId); });
      });
      mount.querySelectorAll('[data-gv-id]').forEach(t => {
        t.addEventListener('click', () => openEvidenceModal(t.dataset.gvId));
      });
      mount.querySelectorAll('[data-gv-view]').forEach(b => {
        b.addEventListener('click', () => { G.setView('dg_evidence_view', b.dataset.gvView); refreshEvidenceSidebar(); });
      });
    }

    function markEvidenceSeenIfNeeded_(evidenceId) {
      if (evidenceSeenMap[evidenceId]) return;
      evidenceSeenMap[evidenceId] = true;
      refreshEvidenceSidebar();
      window.dgStore.markSeen(agentCode, evidenceId).catch(err => console.error('notes: could not save seen mark', err));
    }

    // Every remark attached to one Evidence item that's actually
    // visible to you -- your own (any privacy) plus any Cell member's
    // shared one, exactly the same visibility rule as everything else
    // in CellNotes (server-side filter already applied, nothing extra
    // to guard against here).
    function remarksFor_(evidenceId) {
      return allVisibleBlocks()
        .filter(b => b.type === 'evidence_remark' && b.data && b.data.evidence_id === evidenceId)
        .sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
    }

    function renderEvidenceModalBody_(evidenceId) {
      if (!evidenceModalEl) return;
      const h = evidenceItems.find(x => x.evidence_id === evidenceId);
      const body = evidenceModalEl.querySelector('.dg-notes-evidence-body');
      if (!h || !body) return;
      if (window.dgEvidenceTags) window.dgEvidenceTags.bind(body, id => evidenceOwnTags[id] || [], (id, tags) => {
        evidenceOwnTags[id] = tags;
        refreshEvidenceSidebar();
        return window.dgStore.saveHandoutTags(agentCode, id, tags);
      });

      let photoHtml = '';
      if (h.photo) {
        if (extractDriveId_(h.photo)) {
          const cached = evidencePhotoCache_[evidenceId];
          const cachedDataUri = (cached && cached.src === h.photo) ? cached.dataUri : null;
          photoHtml = cachedDataUri
            ? (cachedDataUri.indexOf('data:application/pdf') === 0
              ? '<div class="dg-notes-evidence-photo-pdf"><a href="' + dataUriToBlobUrl_(cachedDataUri) + '" target="_blank" rel="noopener">&#128196; Open PDF</a></div>'
              : '<img class="dg-notes-evidence-photo-img" src="' + cachedDataUri + '" alt="">')
            : '<div class="dg-notes-evidence-photo-wrap">' + evidenceLoadingHtml_() + '</div>';
        } else if (isPdfUrl_(h.photo)) {
          photoHtml = '<div class="dg-notes-evidence-photo-pdf"><a href="' + dataUriToBlobUrl_(h.photo) + '" target="_blank" rel="noopener">&#128196; Open PDF</a></div>';
        } else {
          photoHtml = '<img class="dg-notes-evidence-photo-img" src="' + h.photo + '" alt="">';
        }
      }

      const remarks = remarksFor_(evidenceId);
      const remarksHtml = remarks.length
        ? remarks.map(r => {
          const id = identityFor(r.agent_code);
          const mine = r.agent_code === agentCode;
          const privBadge = '<span class="dg-notes-shared-badge">' + (r.shared ? 'Circulated' : 'Private') + '</span>';
          const delBtn = mine ? '<button type="button" class="dg-notes-evidence-remark-del" data-remark-id="' + escapeHtml(r.block_id) + '">&times;</button>' : '';
          return '<div class="dg-notes-evidence-remark">' +
            '<div class="dg-notes-evidence-remark-head">' +
            '<span class="dg-notes-author-badge" style="background:' + (id ? id.color : '#4a5568') + '">' + escapeHtml(mine ? 'You' : memberLabel(r.agent_code)) + '</span>' +
            privBadge + delBtn +
            '</div>' +
            '<div class="dg-notes-evidence-remark-text">' + escapeHtml((r.data && r.data.text) || '') + '</div>' +
            '</div>';
        }).join('')
        : '<div class="dg-notes-empty">No remarks yet.</div>';

      const opTag = h.operation_id ? '<div class="dg-notes-evidence-op-tag">' + escapeHtml(operationLabel_(h.operation_id)) + '</div>' : '';
      body.innerHTML =
        '<div class="dg-notes-identity-title">' + escapeHtml(h.title) + '</div>' +
        opTag +
        photoHtml +
        (h.body ? '<div class="dg-notes-evidence-body-text dg-md">' + (window.dgEvidenceMd ? window.dgEvidenceMd.render(h.body) : escapeHtml(h.body)) + '</div>' : '') +
        (window.dgEvidenceTags ? window.dgEvidenceTags.rowHtml(h.evidence_id, h.htags, evidenceOwnTags[h.evidence_id]) : '') +
        '<div class="dg-notes-toc-subhead">Remarks</div>' +
        '<div class="dg-notes-evidence-remarks-list">' + remarksHtml + '</div>' +
        '<div class="dg-notes-evidence-compose">' +
        '<textarea class="dg-notes-evidence-remark-input" placeholder="Add a remark…"></textarea>' +
        '<label class="dg-notes-toggle-label-inline"><input type="checkbox" class="dg-notes-evidence-remark-shared"> Share with your Cell</label>' +
        '<button type="button" class="dg-notes-evidence-remark-add">Add Remark</button>' +
        '</div>';

      const alreadyCached = evidencePhotoCache_[evidenceId] && evidencePhotoCache_[evidenceId].src === h.photo;
      if (extractDriveId_(h.photo) && !alreadyCached) {
        loadEvidencePhotoDataUri_(h.photo, dataUri => {
          evidencePhotoCache_[evidenceId] = { src: h.photo, dataUri: dataUri };
          const wrap = body.querySelector('.dg-notes-evidence-photo-wrap');
          if (!wrap) return;
          wrap.innerHTML = dataUri.indexOf('data:application/pdf') === 0
            ? '<div class="dg-notes-evidence-photo-pdf"><a href="' + dataUriToBlobUrl_(dataUri) + '" target="_blank" rel="noopener">&#128196; Open PDF</a></div>'
            : '<img class="dg-notes-evidence-photo-img" src="' + dataUri + '" alt="">';
        });
      }

      // A tap on the photo opens it full-screen with pinch/double-tap
      // zoom (assets/evidence-viewer.js; on the notebook's own page when
      // Notes is framed in it).
      if (!body._dgPhotoZoom) {
        body._dgPhotoZoom = true;
        body.addEventListener('click', e => {
          const img = e.target.closest('.dg-notes-evidence-photo-img');
          if (!img || !window.dgEvidenceViewer) return;
          const cur = evidenceItems.find(x => x.evidence_id === body.dataset.evidenceId);
          window.dgEvidenceViewer.open(img.getAttribute('src'), (cur && cur.title) || 'Evidence');
        });
      }
      body.dataset.evidenceId = evidenceId;

      body.querySelector('.dg-notes-evidence-remark-add').addEventListener('click', () => {
        const input = body.querySelector('.dg-notes-evidence-remark-input');
        const text = input.value.trim();
        if (!text) return;
        const shared = body.querySelector('.dg-notes-evidence-remark-shared').checked;
        const blockId = 'block_' + Date.now() + '_' + Math.floor(Math.random() * 100000).toString(36);
        const now = Date.now();
        const list = notesByCode[agentCode] || (notesByCode[agentCode] = []);
        const sortOrder = list.length * 1000;
        list.push({
          block_id: blockId, agent_code: agentCode, type: 'evidence_remark',
          data: { evidence_id: evidenceId, text: text }, shared: shared, pinned: false,
          tags: [], sort_order: sortOrder, created_at: now, updated_at: now,
        });
        saveNoteBlockFirestore_(cellId, agentCode, blockId, 'evidence_remark',
          JSON.stringify({ evidence_id: evidenceId, text: text }), shared, false, '[]', sortOrder
        ).catch(() => { });
        renderEvidenceModalBody_(evidenceId);
      });
      body.querySelectorAll('.dg-notes-evidence-remark-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const blockId = btn.dataset.remarkId;
          const list = notesByCode[agentCode] || [];
          const idx = list.findIndex(x => x.block_id === blockId);
          if (idx !== -1) list.splice(idx, 1);
          deleteNoteBlockFirestore_(cellId, agentCode, blockId).catch(() => { });
          renderEvidenceModalBody_(evidenceId);
        });
      });
    }

    // Appended to document.body (not `container`) and removed
    // explicitly on close -- same reasoning as showIdentityPicker()'s
    // own comment (render() would otherwise wipe it out mid-view on
    // the next poll/tab switch).
    function openEvidenceModal(evidenceId) {
      if (!evidenceItems.find(x => x.evidence_id === evidenceId)) return;
      closeEvidenceModal();
      const modal = document.createElement('div');
      modal.className = 'dg-notes-identity-modal dg-notes-evidence-modal';
      modal.dataset.evidenceId = evidenceId;
      modal.innerHTML =
        '<div class="dg-notes-identity-card dg-notes-evidence-card">' +
        '<button type="button" class="dg-notes-evidence-close">&times;</button>' +
        '<div class="dg-notes-evidence-body"></div>' +
        '</div>';
      modal.addEventListener('click', e => { if (e.target === modal) closeEvidenceModal(); });
      document.body.appendChild(modal);
      evidenceModalEl = modal;
      modal.querySelector('.dg-notes-evidence-close').addEventListener('click', closeEvidenceModal);
      renderEvidenceModalBody_(evidenceId);
      markEvidenceSeenIfNeeded_(evidenceId);
    }
    function closeEvidenceModal() {
      if (evidenceModalEl) { evidenceModalEl.remove(); evidenceModalEl = null; }
    }

    function allVisibleBlocks() {
      const out = [];
      Object.keys(notesByCode).forEach(code => {
        (notesByCode[code] || []).forEach(b => out.push(b));
      });
      return out;
    }
    function sharedBlocksSorted() {
      return allVisibleBlocks()
        // evidence_remark blocks are shown only in the Evidence detail
        // modal, never mixed into the general Shared feed -- see
        // mountEditor()'s own filter for the fuller reasoning.
        .filter(b => b.shared && b.type !== 'evidence_remark')
        .sort((a, b) => (a.created_at || a.updated_at || 0) - (b.created_at || b.updated_at || 0));
    }
    function matchesSearch(block) {
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase().replace(/^#/, '');
      if (plainTextOf(block.type, block.data).toLowerCase().includes(q)) return true;
      // ...and a tag's name or type ("npc", "#location", "hale").
      return (block.tags || []).some(t => String(t.label || '').toLowerCase().includes(q) || t.type === q ||
        String((TAG_TYPES.find(x => x.id === t.type) || {}).label || '').toLowerCase() === q);
    }
    function matchesTagFilter(block) {
      if (!tagFilter) return true;
      return (block.tags || []).some(t0 => { const t = namedTag(block, t0); return !!t && tagKey(t) === tagFilter; });
    }

    function upsertLocalMeta(ownerCode, blockId, patch) {
      const list = notesByCode[ownerCode] || (notesByCode[ownerCode] = []);
      let entry = list.find(b => b.block_id === blockId);
      const now = Date.now();
      if (!entry) {
        entry = { block_id: blockId, agent_code: ownerCode, created_at: now, sort_order: list.length * 1000 };
        list.push(entry);
      }
      Object.assign(entry, patch, { updated_at: now });
      return entry;
    }
    function removeLocalMeta(ownerCode, blockId) {
      const list = notesByCode[ownerCode] || [];
      const idx = list.findIndex(b => b.block_id === blockId);
      if (idx !== -1) list.splice(idx, 1);
    }

    /* ── The shell: tabs, TOC, search bar, and either the live editor
       mount point (your own tab) or a read-only feed container
       (everything else). Rebuilt on tab switches, search-term changes,
       and initial load -- NOT on every poll/save, so it never tears
       down a live Editor.js instance out from under you. ── */
    function render() {
      ensureIdentity();
      // Unmount (flushing any pending debounced save first) BEFORE
      // touching container.innerHTML below -- unmountEditor()'s flush
      // needs the current DOM/instance intact to read from; doing this
      // after the innerHTML reassignment would try to read from an
      // already-replaced tree. A no-op if nothing is currently mounted.
      unmountEditor();

      // Only two tabs: your own (live, editable) and the combined Shared
      // feed -- no per-member tabs. Earlier versions gave every Cell
      // member their own read-only tab, but a member's tab only ever
      // showed their SHARED blocks anyway (their private ones are never
      // sent to anyone else), which is exactly the Shared feed's own
      // content, just split per-author for no real benefit -- and it
      // meant clicking around the Cell's other members before finding
      // anything worth reading. Their contributions still show up (and
      // are still individually attributed via the author badge) on the
      // Shared tab.
      const myId = identityFor(agentCode);
      const myInkStyle = myId ? ' style="--tab-ink:' + myId.color + '"' : '';
      // soloMode: no Shared tab -- this Agent isn't in a real Cell yet,
      // so there's nobody else who could ever see or add to it. See
      // this module's own header comment for what happens to any block
      // marked shared while solo once a real Cell assignment lands.
      const tabsHtml = (soloMode ? '' :
        '<button type="button" class="dg-notes-tab dg-notes-tab-shared' + (activeCode === SHARED_TAB ? ' active' : '') + '" data-tab="' + SHARED_TAB + '">Shared</button>') +
        '<button type="button" class="dg-notes-tab' + (activeCode === agentCode ? ' active' : '') + '" data-tab="' + escapeHtml(agentCode) + '"' + myInkStyle + '>' + escapeHtml(memberLabel(agentCode)) + '</button>';

      const isOwnTab = activeCode === agentCode;
      const bodyHtml = isOwnTab
        ? '<div id="dg-notes-editor-mount"></div>'
        : '<div class="dg-notes-readonly-feed" id="dg-notes-readonly-feed"></div>';
      const circulateBtnHtml = isOwnTab
        ? '<button type="button" class="dg-notes-circulate-btn" disabled>' +
          '<span class="dg-notes-toggle-track"><span class="dg-notes-toggle-thumb"></span></span>' +
          '<span class="dg-notes-toggle-label">Circulate</span></button>'
        : '';
      // Pin/Tag: same "acts on whichever block your cursor is in"
      // mechanism as Circulate (see the big comment above mountEditor()
      // for why this isn't an Editor.js Block Tune).
      const pinBtnHtml = isOwnTab
        ? '<button type="button" class="dg-notes-pin-btn" disabled>' +
          '<span class="dg-notes-toggle-track"><span class="dg-notes-toggle-thumb"></span></span>' +
          '<span class="dg-notes-toggle-label">Pin</span></button>'
        : '';
      // The toolbar's Tag button (whole-block tags) is gone: tagging is
      // by highlighting words, which marks them in the note. Older
      // whole-block tags still count in the Tags list.
      const tagBtnHtml = '';
      // Only meaningful on the combined Shared feed -- a single
      // member's own tab is already their personal chronological view,
      // grouping it by date wouldn't add anything.
      const timelineBtnHtml = activeCode === SHARED_TAB
        ? '<button type="button" class="dg-notes-timeline-btn' + (timelineMode ? ' active' : '') + '">' +
          (timelineMode ? 'Flat view' : 'Group by date') + '</button>'
        : '';

      // Same folder/tab-strip/paper nesting as the rest of the site
      // (assets/theme-folder.css: .tab-strip sits ABOVE .folder-body as
      // a sibling, not inside it) -- #dg-notes-panel is now that outer
      // folder wrapper, not the paper itself. .dg-notes-folder-body is
      // the tan "grey" layer every folder tab strip sits on top of;
      // .dg-notes-paper is the actual cream sheet (ruled lines, red
      // margin, hole punches, same as .paper elsewhere) nested inside
      // it, with a couple of faint offset sheets behind it suggesting
      // more pages underneath.
      container.innerHTML =
        '<div id="dg-notes-panel">' +
        '<div class="dg-notes-tab-strip">' + tabsHtml + '</div>' +
        '<div class="dg-notes-folder-body">' +
        '<div class="dg-notes-paper">' +
        '<div class="dg-notes-paper-rules"></div>' +
        '<div class="dg-notes-paper-margin"></div>' +
        '<div class="dg-notes-holes"><div class="dg-notes-hole"></div><div class="dg-notes-hole"></div><div class="dg-notes-hole"></div></div>' +
        '<div class="dg-notes-paper-content">' +
        '<div class="dg-notes-toolbar">' + circulateBtnHtml + pinBtnHtml + tagBtnHtml + timelineBtnHtml +
        '<input type="search" class="dg-notes-search" placeholder="Search notes…" value="' + escapeHtml(searchTerm) + '">' +
        '<label class="dg-notes-toggle-label-inline"><input type="checkbox" class="dg-notes-search-everywhere"' + (searchEverywhere ? ' checked' : '') + '> Search everywhere</label>' +
        '<label class="dg-notes-toggle-label-inline"><input type="checkbox" class="dg-notes-plain-fonts"' + (plainFonts ? ' checked' : '') + '> Plain fonts</label>' +
        '</div>' +
        '<div class="dg-notes-body">' +
        '<aside class="dg-notes-toc">' + sidebarHtml() + '</aside>' +
        '<main class="dg-notes-main">' +
        bodyHtml +
        '</main></div>' +
        '</div></div></div></div>';

      container.insertAdjacentHTML('beforeend', '<div class="dg-notes-tagbar" hidden><span>Tag as</span>' +
        TAG_TYPES.map(t => '<button type="button" class="dg-tagbar-' + t.id + '" data-tagtype="' + t.id + '">' + t.label + '</button>').join('') +
        // 2027-01-03: the selected words onto the operation clock's calendar (assets/op-clock.js).
        (opts.soloMode || /^solo:/.test(cellId) ? '' : '<button type="button" class="dg-tagbar-cal" data-tagcal>+ Calendar</button>') + '</div>');
      wireShellEvents();
      wireSidebar();
      if (isOwnTab) {
        mountEditor();
      } else {
        refreshReadOnlyFeed();
      }
      refreshToc();
      refreshEvidenceSidebar();
    }

    // The sidebar: Index, Tags, Quick notes, Evidence -- in the order and
    // with the ones shown that ✎ Arrange set on this device.
    function sidebarHtml() {
      const parts = {
        index: '<div class="dg-notes-toc-label">Index</div><div id="dg-notes-toc-mount"></div>',
        tags: '<div class="dg-notes-toc-subhead dg-notes-side-hd">Tags<span class="dg-notes-tag-filter-x" data-tag-clear hidden></span></div><div id="dg-notes-tags-mount"></div>',
        quick: activeCode === agentCode ? '<div class="dg-notes-toc-subhead dg-notes-side-hd">Quick notes</div><div id="dg-notes-quick-mount"></div>' : '',
        evidence: '<div id="dg-notes-evidence-mount"></div>'
      };
      const l = sidebarLayout();
      return '<button type="button" class="dg-notes-arrange-btn" data-arrange>✎ Arrange</button><div class="dg-notes-arrange" hidden></div>' +
        l.map(x => '<section class="dg-notes-side" data-side="' + x.id + '"' + (x.on ? '' : ' hidden') + '>' + parts[x.id] + '</section>').join('');
    }
    function wireSidebar() {
      const btn = container.querySelector('[data-arrange]'), box = container.querySelector('.dg-notes-arrange');
      if (!btn || !box) return;
      const draw = () => {
        const l = sidebarLayout();
        box.innerHTML = '<div class="dg-notes-arrange-hd">Show and order the lists</div>' + l.map((x, i) =>
          '<div class="dg-notes-arrange-row"><label><input type="checkbox" data-arr-on="' + x.id + '"' + (x.on ? ' checked' : '') + '> ' +
          SIDEBAR_SECTIONS.find(y => y[0] === x.id)[1] + '</label><span><button type="button" data-arr-up="' + i + '"' + (i ? '' : ' disabled') + ' aria-label="Up">↑</button>' +
          '<button type="button" data-arr-down="' + i + '"' + (i < l.length - 1 ? '' : ' disabled') + ' aria-label="Down">↓</button></span></div>').join('');
      };
      btn.addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) draw(); });
      box.addEventListener('click', e => {
        const l = sidebarLayout(), up = e.target.getAttribute('data-arr-up'), down = e.target.getAttribute('data-arr-down');
        if (up == null && down == null) return;
        const i = +(up != null ? up : down), j = up != null ? i - 1 : i + 1;
        if (j < 0 || j >= l.length) return;
        const t = l[i]; l[i] = l[j]; l[j] = t;
        saveSidebarLayout(l); render();
        const btn2 = container.querySelector('[data-arrange]'); if (btn2) btn2.click();   // keep the panel open
      });
      box.addEventListener('change', e => {
        const id = e.target.getAttribute('data-arr-on');
        if (!id) return;
        const l = sidebarLayout(); l.forEach(x => { if (x.id === id) x.on = e.target.checked; });
        saveSidebarLayout(l);
        const sec = container.querySelector('.dg-notes-side[data-side="' + id + '"]'); if (sec) sec.hidden = !e.target.checked;
      });
      const clear = container.querySelector('[data-tag-clear]');
      if (clear) clear.addEventListener('click', () => { tagFilter = ''; afterTagFilterChange(); });
    }

    function namedTag(b, t) {
      if (!t || !t.type) return null;
      const tl = (TAG_TYPES.find(x => x.id === t.type) || {}).label || '';
      if (String(t.label || '').trim().toLowerCase() !== tl.toLowerCase()) return t;
      const words = String(plainTextOf(b.type, b.data) || '').replace(/\s+/g, ' ').trim();
      return words ? { type: t.type, label: words.length > 40 ? words.slice(0, 39) + '…' : words } : null;
    }
    /* Tags list (counts per name, grouped by type); a tap filters the notes. */
    function scopeBlocksForSidebar() {
      return (activeCode === SHARED_TAB ? sharedBlocksSorted() : (notesByCode[agentCode] || []).filter(b => b.type !== 'evidence_remark'));
    }
    function refreshTags() {
      const mount = container.querySelector('#dg-notes-tags-mount');
      if (!mount) return;
      const agg = {};
      // Every tag counts, Quick notes still waiting included: a Quick note
      // is tagged the same way as words on the page. A tag that's only its
      // type (older Quick notes, "Clue") is named by the note's own words.
      scopeBlocksForSidebar().forEach(b => (b.tags || []).forEach(t0 => {
        const t = namedTag(b, t0);
        if (!t) return;
        const k = tagKey(t);
        if (!agg[k]) agg[k] = { type: t.type, label: String(t.label).trim(), n: 0 };
        agg[k].n++;
      }));
      const keys = Object.keys(agg);
      const clear = container.querySelector('[data-tag-clear]');
      if (clear) { clear.hidden = !tagFilter; clear.textContent = tagFilter ? 'filter: ' + ((agg[tagFilter] || {}).label || '') + ' ×' : ''; }
      if (!keys.length) { mount.innerHTML = '<div class="dg-notes-toc-empty">Highlight words in a note to tag them.</div>'; return; }
      mount.innerHTML = TAG_TYPES.map(tt => {
        const list = keys.filter(k => agg[k].type === tt.id).sort((a, b) => agg[b].n - agg[a].n || agg[a].label.localeCompare(agg[b].label));
        if (!list.length) return '';
        return '<div class="dg-notes-tagrow"><span class="dg-tc dg-tc-' + tt.id + '">' + tt.label + '</span>' +
          list.map(k => '<a href="#" class="dg-notes-tagname' + (k === tagFilter ? ' active' : '') + '" data-tagfilter="' + escapeHtml(k) + '">' +
            escapeHtml(agg[k].label) + ' <span>' + agg[k].n + '</span></a>').join(' · ') + '</div>';
      }).join('');
      mount.querySelectorAll('[data-tagfilter]').forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        const k = a.getAttribute('data-tagfilter');
        tagFilter = tagFilter === k ? '' : k;
        afterTagFilterChange();
      }));
    }
    function afterTagFilterChange() {
      refreshTags();
      if (activeCode === agentCode) applyTagFilter(); else refreshReadOnlyFeed();
    }
    // On your own page: hide the blocks the filter leaves out (nothing is changed).
    function applyTagFilter() {
      const mount = container.querySelector('#dg-notes-editor-mount');
      if (!mount) return;
      const byId = {};
      (notesByCode[agentCode] || []).forEach(b => { byId[b.block_id] = b; });
      mount.querySelectorAll('.ce-block').forEach(el => {
        const b = byId[el.dataset.id];
        el.classList.toggle('dg-notes-filtered-out', !!tagFilter && !(b && matchesTagFilter(b)));
      });
    }

    /* Quick notes (written in the notebook) wait here until "Add to page"
       drops them where your cursor is. */
    function refreshQuick() {
      const mount = container.querySelector('#dg-notes-quick-mount');
      if (!mount) return;
      const list = (notesByCode[agentCode] || []).filter(b => b.quick).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
      if (!list.length) { mount.innerHTML = '<div class="dg-notes-toc-empty">None waiting. Quick notes from the notebook land here.</div>'; return; }
      mount.innerHTML = list.map(b => {
        const t = (b.tags || [])[0];
        return '<div class="dg-notes-qn' + (t ? ' dg-notes-qn-' + escapeHtml(t.type) : '') + '">' + escapeHtml(plainTextOf(b.type, b.data) || '') +
          '<button type="button" class="dg-notes-qn-add" data-qn-add="' + escapeHtml(b.block_id) + '">Add to page ↘</button></div>';
      }).join('');
      mount.querySelectorAll('[data-qn-add]').forEach(btn => btn.addEventListener('click', () => addQuickToPage(btn.getAttribute('data-qn-add'))));
    }
    function addQuickToPage(blockId) {
      const b = (notesByCode[agentCode] || []).find(x => x.block_id === blockId);
      if (!b || !editorInstance) return;
      b.quick = false;
      sharedByBlockId[blockId] = !!b.shared;
      pinnedByBlockId[blockId] = !!b.pinned;
      tagsByBlockId[blockId] = (b.tags || []).filter(t => !t.inline);
      let at = -1;
      try { at = editorInstance.blocks.getCurrentBlockIndex(); } catch (e) { at = -1; }
      const n = editorInstance.blocks.getBlocksCount();
      const index = at >= 0 ? at + 1 : n;
      try { editorInstance.blocks.insert(b.type === 'list' || b.type === 'header' ? b.type : 'paragraph', b.data, {}, index, true, false, blockId); }
      catch (e) { editorInstance.blocks.insert('paragraph', b.data, {}, index, true); }
      scheduleSave(blockId);
      setTimeout(resyncOrder, SAVE_DEBOUNCE_MS + 50);
      refreshQuick();
    }

    /* + Calendar (2027-01-03): the selected words as the Agent's own event
       on the Cell's operation clock; a date, weekday or time in them is
       read, else the clock's now. Only me by default. */
    function addToCalendar(words) {
      const C = window.dgOpClock;
      if (!C || !words) return;
      ensureAgentSignedIn(agentCode).then(() => {
        const db = window.firebase.firestore();
        return db.collection('operations').where('cell_id', '==', cellId).get().then(snap => {
          const ops = [];
          snap.forEach(d => ops.push(Object.assign({ operation_id: d.id }, d.data() || {})));
          const o = C.pick(ops);
          if (!o) { (window.dgConfirm ? window.dgConfirm('No operation clock is running for your Cell yet, so there\'s no calendar to add this to.', { ok: 'OK', cancel: 'Close' }) : Promise.resolve(alert('No operation clock is running for your Cell yet.'))); return; }
          const w = C.readWhen(words, C.current(o.clock));
          C.askEvent({
            heading: 'Add to ' + (o.name || 'the calendar'), title: words.slice(0, 200), at: w.at, allDay: w.allDay, priv: true,
            onSave: ev => C.saveAgentEvent(window.firebase, cellId, Object.assign({}, ev, { op: o.operation_id, by: agentCode, name: memberNames[agentCode] || agentCode }))
          });
        });
      }).catch(err => { console.warn('notes: + Calendar', err); });
    }

    /* Highlight words on your own page -> "Tag as NPC / Location / Clue /
       Operation" under them; a tap wraps them in a tag. */
    function wireTagBar() {
      const bar = container.querySelector('.dg-notes-tagbar');
      const mount = container.querySelector('#dg-notes-editor-mount');
      if (!bar || !mount || bar._wired) return;
      bar._wired = true;
      let range = null;
      const hide = () => { bar.hidden = true; range = null; };
      const onSel = () => {
        const sel = document.getSelection();
        if (!sel || !sel.rangeCount || sel.isCollapsed) { hide(); return; }
        const r = sel.getRangeAt(0);
        const host = r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentNode;
        const editable = host && host.closest && host.closest('[contenteditable="true"]');
        if (!editable || !mount.contains(editable) || host.closest('.dg-tag') || !String(sel).trim()) { hide(); return; }
        range = r.cloneRange();
        const rect = r.getBoundingClientRect();
        bar.hidden = false;
        bar.style.left = Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, rect.left)) + 'px';
        bar.style.top = (rect.bottom + 8) + 'px';
      };
      if (tagBarSelHandler) document.removeEventListener('selectionchange', tagBarSelHandler);
      tagBarSelHandler = onSel;
      document.addEventListener('selectionchange', onSel);
      bar.addEventListener('mousedown', e => e.preventDefault());   // keep the selection
      bar.addEventListener('click', e => {
        if (e.target.closest && e.target.closest('[data-tagcal]')) { addToCalendar(String(range ? range.toString() : '').trim()); hide(); const s2 = document.getSelection(); if (s2) s2.removeAllRanges(); return; }
        const type = e.target.getAttribute && e.target.getAttribute('data-tagtype');
        if (!type || !range) return;
        const span = document.createElement('span');
        span.className = 'dg-tag dg-tag-' + type;
        span.setAttribute('data-tag', type);
        try { span.appendChild(range.extractContents()); range.insertNode(span); } catch (err) { hide(); return; }
        const blockEl = span.closest('.ce-block');
        const sel = document.getSelection(); if (sel) sel.removeAllRanges();
        hide();
        if (blockEl && blockEl.dataset.id) { currentBlockId = blockEl.dataset.id; scheduleSave(blockEl.dataset.id); }
      });
    }

    // Updates just the TOC and tab ink colors in place, without
    // touching the editor mount or the read-only feed's own content --
    // safe to call after every poll and every debounced save.
    function refreshChrome() {
      refreshToc();
      applyTagFilter();
      container.querySelectorAll('[data-tab]').forEach(btn => {
        const code = btn.dataset.tab;
        if (code === SHARED_TAB) return;
        const id = identityFor(code);
        if (id) btn.style.setProperty('--tab-ink', id.color);
      });
    }

    function tocItemHtml(b, label, fromLabel) {
      const id = identityFor(b.agent_code);
      const dot = id ? '<span class="dg-notes-toc-dot" style="background:' + id.color + '"></span>' : '';
      const lvlCls = Number(b.data && b.data.level) === 2 ? ' dg-notes-toc-h2' : '';
      const from = fromLabel ? '<span class="dg-notes-toc-from">' + escapeHtml(fromLabel) + '</span>' : '';
      return '<a href="#" class="dg-notes-toc-item' + lvlCls + '" data-scroll-to="' + escapeHtml(b.block_id) + '" data-owner="' + escapeHtml(b.agent_code) + '">' +
        dot + '<span class="dg-notes-toc-item-text">' + escapeHtml(label) + '</span>' + from + '</a>';
    }

    function refreshToc() {
      refreshTocIndex();
      refreshTags();
      refreshQuick();
    }
    function refreshTocIndex() {
      const mount = container.querySelector('#dg-notes-toc-mount');
      const label = container.querySelector('.dg-notes-toc-label');
      if (!mount) return;

      // Search everywhere replaces the normal Index with a combined
      // results list spanning every block actually visible to you --
      // your own (any privacy) plus everyone else's shared blocks,
      // i.e. exactly what's already visible somewhere, just normally
      // split across tabs. A private block belonging to someone else
      // was never even in notesByCode to begin with (server-side
      // filter), so there's nothing extra to guard against here.
      if (searchEverywhere && searchTerm) {
        if (label) label.textContent = 'Search Results';
        const hits = allVisibleBlocks()
          // evidence_remark blocks are reachable from the Evidence
          // sidebar/detail modal instead, not general note search.
          .filter(b => b.type !== 'evidence_remark' && (b.agent_code === agentCode || b.shared) && matchesSearch(b))
          .sort((a, b) => (a.created_at || a.updated_at || 0) - (b.created_at || b.updated_at || 0));
        mount.innerHTML = hits.length
          ? hits.map(b => {
            const snippet = (plainTextOf(b.type, b.data) || '(' + b.type + ')').slice(0, 60);
            const from = b.agent_code === agentCode ? 'your tab' : memberLabel(b.agent_code);
            return tocItemHtml(b, snippet, from);
          }).join('')
          : '<div class="dg-notes-toc-empty">No matches.</div>';
        wireTocEvents();
        return;
      }
      if (label) label.textContent = 'Index';

      // Scoped to whatever's actually on screen in the active tab --
      // the Shared tab's Index only lists shared blocks, not your own
      // private ones bleeding through from a tab you're not even
      // looking at. ("Search everywhere" above is the one intentional,
      // explicitly-opted-into exception to this, already returned by then.)
      const scopeBlocks = activeCode === SHARED_TAB ? sharedBlocksSorted() : (notesByCode[agentCode] || []);
      const pinnedBlocks = scopeBlocks.filter(b => b.pinned)
        .sort((a, b) => (a.created_at || a.updated_at || 0) - (b.created_at || b.updated_at || 0));
      const tocBlocks = scopeBlocks
        .filter(b => b.type === 'header')
        .sort((a, b) => (a.created_at || a.updated_at || 0) - (b.created_at || b.updated_at || 0));
      const pinnedHtml = pinnedBlocks.length
        ? '<div class="dg-notes-toc-subhead">Pinned</div>' + pinnedBlocks.map(b => tocItemHtml(b, plainTextOf(b.type, b.data) || '(' + b.type + ')')).join('')
        : '';
      const indexHtml = tocBlocks.length
        ? tocBlocks.map(b => tocItemHtml(b, plainTextOf('header', b.data) || '(untitled)')).join('')
        : '<div class="dg-notes-toc-empty">No headings yet.</div>';
      mount.innerHTML = pinnedHtml + indexHtml;
      wireTocEvents();
    }

    // Shared by the flat read-only feed and the grouped Timeline view
    // below -- one block's author/pin badges, tag chips, and rendered
    // content, identical either way.
    function renderRoBlock(b, showAuthor) {
      const authorBadge = showAuthor
        ? '<span class="dg-notes-author-badge" style="background:' + (identityFor(b.agent_code) ? identityFor(b.agent_code).color : '#4a5568') + '">' + escapeHtml(memberLabel(b.agent_code)) + '</span>'
        : '<span class="dg-notes-shared-badge">' + (b.shared ? 'Circulated' : 'Private') + '</span>';
      const pinBadge = b.pinned ? '<span class="dg-notes-pin-badge">Pinned</span>' : '';
      const tags = b.tags || [];
      const tagChips = tags.length
        ? '<div class="dg-notes-tag-chips">' + tags.map(t => '<span class="dg-notes-tag-chip dg-notes-tag-chip-' + escapeHtml(t.type) + '">' + escapeHtml(t.label) + '</span>').join('') + '</div>'
        : '';
      return '<div class="dg-notes-ro-block' + (b.pinned ? ' dg-notes-ro-block-pinned' : '') + '" id="block-' + escapeHtml(b.block_id) + '" style="' + inkStyleFor(b.agent_code) + '">' +
        authorBadge + pinBadge + renderReadOnlyBlock(b.type, b.data) + tagChips + '</div>';
    }

    // Pinned-first, otherwise unchanged relative order -- only for the
    // flat feed. Timeline view stays strictly chronological within each
    // date group (see renderTimelineGroups() above): reordering for
    // pins there would fight the "what happened when" point of
    // Timeline itself. Pin's own "always findable" value already comes
    // from the sidebar's Pinned section, which shows regardless of
    // which view mode you're in.
    function pinnedFirst(blocks) {
      return blocks.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    }

    // Regroups an already-chronologically-sorted block list into
    // date-headed sections ("Session -- Aug 20, 2026"). Only ever
    // called with sharedBlocksSorted()'s output, so blocks are already
    // in ascending created_at order -- a run of same-day blocks is
    // always contiguous, no separate sort/bucket-then-reorder needed.
    function renderTimelineGroups(blocks) {
      const groups = [];
      let current = null;
      blocks.forEach(b => {
        const ts = b.created_at || b.updated_at || 0;
        const label = ts
          ? new Date(ts).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
          : 'Undated';
        if (!current || current.label !== label) {
          current = { label, blocks: [] };
          groups.push(current);
        }
        current.blocks.push(b);
      });
      return groups.map(g =>
        '<div class="dg-notes-timeline-group">' +
        '<div class="dg-notes-timeline-date">' + escapeHtml(g.label) + '</div>' +
        g.blocks.map(b => renderRoBlock(b, true)).join('') +
        '</div>'
      ).join('');
    }

    // Only ever called for the combined Shared tab now -- your own tab
    // always mounts the live editor instead (see isOwnTab in render()),
    // and there's no other read-only tab left to render.
    function refreshReadOnlyFeed() {
      const mount = container.querySelector('#dg-notes-readonly-feed');
      if (!mount) return;
      const blocks = sharedBlocksSorted().filter(b => matchesSearch(b) && matchesTagFilter(b));
      const emptyLabel = searchTerm ? 'No shared blocks match your search.' : 'Nothing shared yet.';
      // This whole feed is read-only (see the file header comment for
      // why) -- without this, the Shared tab is a total dead end with
      // no controls at all, which read as "totally buggy, can't do
      // anything" the moment someone tapped over to look at it. Always
      // visible here, not just in the empty state, since it's the one
      // way off this tab into somewhere you can actually write.
      const composeHint = '<button type="button" class="dg-notes-goto-own-btn" data-goto-own="1">Write on your own tab, then tap Circulate to add it here &rarr;</button>';
      const bodyHtml = blocks.length
        ? (timelineMode ? renderTimelineGroups(blocks) : pinnedFirst(blocks).map(b => renderRoBlock(b, true)).join(''))
        : '<div class="dg-notes-empty">' + emptyLabel + '</div>';
      mount.innerHTML = composeHint + bodyHtml;
      const gotoBtn = mount.querySelector('[data-goto-own]');
      if (gotoBtn) gotoBtn.addEventListener('click', () => { activeCode = agentCode; render(); });
    }

    function wireShellEvents() {
      container.querySelectorAll('[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => { activeCode = btn.dataset.tab; render(); });
      });
      const search = container.querySelector('.dg-notes-search');
      if (search) {
        search.addEventListener('input', () => {
          searchTerm = search.value;
          if (activeCode === agentCode) {
            jumpToFirstMatch();
          } else {
            refreshReadOnlyFeed();
          }
          refreshToc(); // Search Results (if searchEverywhere) lives in the sidebar
        });
      }
      const circulateBtn = container.querySelector('.dg-notes-circulate-btn');
      if (circulateBtn) {
        circulateBtn.addEventListener('click', () => {
          if (!currentBlockId) return;
          const next = !sharedByBlockId[currentBlockId];
          sharedByBlockId[currentBlockId] = next;
          updateCirculateButton();
          scheduleSave(currentBlockId);
        });
      }
      const pinBtn = container.querySelector('.dg-notes-pin-btn');
      if (pinBtn) {
        pinBtn.addEventListener('click', () => {
          if (!currentBlockId) return;
          pinnedByBlockId[currentBlockId] = !pinnedByBlockId[currentBlockId];
          updatePinButton();
          scheduleSave(currentBlockId);
        });
      }
      const timelineBtn = container.querySelector('.dg-notes-timeline-btn');
      if (timelineBtn) {
        timelineBtn.addEventListener('click', () => {
          timelineMode = !timelineMode;
          timelineBtn.classList.toggle('active', timelineMode);
          timelineBtn.textContent = timelineMode ? 'Flat view' : 'Group by date';
          refreshReadOnlyFeed();
        });
      }
      const searchEverywhereBox = container.querySelector('.dg-notes-search-everywhere');
      if (searchEverywhereBox) {
        searchEverywhereBox.addEventListener('change', () => {
          searchEverywhere = searchEverywhereBox.checked;
          refreshToc();
        });
      }
      const plainFontsBox = container.querySelector('.dg-notes-plain-fonts');
      if (plainFontsBox) {
        plainFontsBox.addEventListener('change', () => {
          plainFonts = plainFontsBox.checked;
          try { localStorage.setItem(PLAIN_FONTS_KEY, plainFonts ? '1' : '0'); } catch (e) { /* best effort */ }
          // Re-applies ink everywhere it currently shows -- your own
          // tab's editor mount (a no-op if you're not on it) and
          // whichever read-only feed is on screen (if any).
          applyOwnInkStyle();
          if (activeCode !== agentCode) refreshReadOnlyFeed();
        });
      }
    }
    function wireTocEvents() {
      container.querySelectorAll('[data-scroll-to]').forEach(a => {
        a.addEventListener('click', e => {
          e.preventDefault();
          const blockId = a.dataset.scrollTo;
          const owner = a.dataset.owner;
          // No per-member tabs anymore -- anything not yours is
          // necessarily on the Shared tab (the only other place a
          // block belonging to someone else could ever be visible).
          const dest = owner === agentCode ? agentCode : SHARED_TAB;
          if (dest !== activeCode) { activeCode = dest; render(); }
          requestAnimationFrame(() => {
            const el = document.getElementById('block-' + blockId) || (editorInstance && document.querySelector('[data-id="' + blockId + '"]'));
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        });
      });
    }

    // On your own tab, search jumps to (and briefly highlights) the
    // first matching block instead of hiding non-matches -- Editor.js
    // doesn't support hiding individual blocks cleanly while a live
    // instance is mounted, and "jump to it" is standard behavior for
    // search-in-a-real-editor anyway (this is what Notion's own search
    // does, for instance).
    function jumpToFirstMatch() {
      if (!editorInstance || !searchTerm) return;
      editorInstance.save().then(out => {
        const idx = out.blocks.findIndex(b => plainTextOf(b.type, b.data).toLowerCase().includes(searchTerm.toLowerCase()));
        if (idx === -1) return;
        const el = container.querySelectorAll('.ce-block')[idx];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('dg-notes-search-hit');
          setTimeout(() => el.classList.remove('dg-notes-search-hit'), 1200);
        }
      });
    }

    // Applies your own ink to the whole editor's writing surface --
    // simpler than a per-block Tune, since every block in your own
    // live document is authored by you (a per-author decorator only
    // matters for the read-only feeds, which mix multiple authors).
    function applyOwnInkStyle() {
      const mount = container.querySelector('#dg-notes-editor-mount');
      if (mount) mount.setAttribute('style', inkStyleFor(agentCode));
    }

    /* ── The live editor: mounted only for your own tab.

       Circulate is NOT implemented via Editor.js's own Block Tunes API,
       despite that being the "obvious" fit -- verified hands-on
       (matching isTune/render() exactly as documented, registered both
       as a top-level global tune AND per-tool) that a custom tune's
       render() output never actually reaches this pinned version's
       settings popover; codex-team/editor.js discussion #2819 confirms
       "apply a tune to every tool" is a known, still-open rough edge in
       Editor.js itself. Circulate is instead a single toolbar button
       that always acts on "whichever block your cursor is currently
       in" (tracked via focusin on the editor mount) -- still true
       per-block granularity, just triggered from outside Editor.js's
       own UI instead of fighting an unreliable API for it. ── */

    let currentBlockId = null;
    let popoverScrollLockObserver = null;
    let bodyOverflowBeforeLock = '';

    // Mobile Safari's block-type/settings popover is a position:fixed
    // bottom sheet (Editor.js's own CSS, see notes.css's big comment on
    // the .ce-popover__container media rule) -- those are notoriously
    // liable to render in the wrong place on iOS Safari if the page can
    // still scroll while the sheet is open (a long-documented WebKit
    // quirk: a position:fixed element inserted mid-scroll, or while the
    // visual/layout viewport disagree, gets pinned to a stale offset
    // instead of the real viewport). Freezing body scroll for exactly as
    // long as a popover is open is the standard fix every mobile sheet/
    // modal library uses for this. Editor.js toggles `.ce-popover--opened`
    // on the popover's own wrapper when it opens/closes -- a
    // MutationObserver on that class is the only hook available, since
    // Editor.js doesn't expose a popover-open/close event of its own.
    function lockBodyScrollWhilePopoverOpen(mount) {
      if (!mount || !window.MutationObserver) return;
      const sync = () => {
        const open = !!mount.querySelector('.ce-popover--opened');
        if (open && document.body.style.overflow !== 'hidden') {
          bodyOverflowBeforeLock = document.body.style.overflow;
          document.body.style.overflow = 'hidden';
          // Loaded inside the app shell (hub.html)? Its own hoisted Table
          // Radio/Dice Roller widgets are position:fixed in the PARENT
          // document, so they paint over this ENTIRE iframe unconditionally
          // -- no z-index used in here can ever get above them, since an
          // iframe boundary blocks CSS stacking context, not just this
          // popover's own. Same-origin, so reaching out to hub.html's
          // small dgShellSetWidgetsHidden() API to duck them out of the
          // way while the popover is open is safe. Standalone visits (not
          // in the shell) have window.parent === window, so this no-ops.
          try {
            if (window.parent && window.parent !== window && window.parent.dgShellSetWidgetsHidden) {
              window.parent.dgShellSetWidgetsHidden(true);
            }
          } catch (e) { /* not embedded in the shell -- no-op */ }
        } else if (!open && document.body.style.overflow === 'hidden') {
          document.body.style.overflow = bodyOverflowBeforeLock;
          try {
            if (window.parent && window.parent !== window && window.parent.dgShellSetWidgetsHidden) {
              window.parent.dgShellSetWidgetsHidden(false);
            }
          } catch (e) { /* not embedded in the shell -- no-op */ }
        }
      };
      popoverScrollLockObserver = new MutationObserver(sync);
      popoverScrollLockObserver.observe(mount, { attributes: true, attributeFilter: ['class'], subtree: true });
    }
    function unlockBodyScrollForPopover() {
      if (popoverScrollLockObserver) { popoverScrollLockObserver.disconnect(); popoverScrollLockObserver = null; }
      if (document.body.style.overflow === 'hidden') document.body.style.overflow = bodyOverflowBeforeLock;
      // Safety net for the shell-widgets-hidden case too, in case this
      // teardown fires while a popover was left open (the editor getting
      // destroyed/swapped away mid-interaction) -- without this, the
      // shell's own widgets could stay hidden with nothing left around
      // to ever un-hide them again.
      try {
        if (window.parent && window.parent !== window && window.parent.dgShellSetWidgetsHidden) {
          window.parent.dgShellSetWidgetsHidden(false);
        }
      } catch (e) { /* not embedded in the shell -- no-op */ }
    }

    function updateCirculateButton() {
      const btn = container.querySelector('.dg-notes-circulate-btn');
      if (!btn) return;
      const known = !!currentBlockId;
      btn.disabled = !known;
      btn.classList.toggle('active', known && !!sharedByBlockId[currentBlockId]);
      btn.title = known ? 'Circulate this block to the whole Cell' : 'Click into a block first';
    }

    function updatePinButton() {
      const btn = container.querySelector('.dg-notes-pin-btn');
      if (!btn) return;
      const known = !!currentBlockId;
      btn.disabled = !known;
      btn.classList.toggle('active', known && !!pinnedByBlockId[currentBlockId]);
      btn.title = known ? 'Pin this block to the top of the Index' : 'Click into a block first';
    }

    function updateTagButton() {
      const btn = container.querySelector('.dg-notes-tag-btn');
      if (!btn) return;
      const known = !!currentBlockId;
      btn.disabled = !known;
      if (!known) tagPopoverOpen = false;
      const tags = known ? (tagsByBlockId[currentBlockId] || []) : [];
      btn.classList.toggle('active', known && tags.length > 0);
      btn.title = known ? 'Tag NPCs, locations, or clues in this block' : 'Click into a block first';
      refreshTagPopover();
    }

    // Popover content for the block your cursor is currently in --
    // three type chips (NPC/Location/Clue) plus a text field to add a
    // tag of that type, and the block's already-added tags as
    // removable chips. Rebuilt (not just shown/hidden) on every open
    // and every add/remove, same "small hand-rendered surface, no
    // framework" approach as the rest of this file.
    function refreshTagPopover() {
      const pop = container.querySelector('#dg-notes-tag-popover');
      if (!pop) return;
      if (!tagPopoverOpen || !currentBlockId) { pop.hidden = true; return; }
      pop.hidden = false;
      const tags = tagsByBlockId[currentBlockId] || [];
      pop.innerHTML =
        '<div class="dg-notes-tag-types">' +
        TAG_TYPES.map(t => '<button type="button" class="dg-notes-tag-type-chip' + (t.id === tagPopoverType ? ' selected' : '') + '" data-type="' + t.id + '">' + t.label + '</button>').join('') +
        '</div>' +
        '<div class="dg-notes-tag-add-row">' +
        '<input type="text" class="dg-notes-tag-input" placeholder="Name…">' +
        '<button type="button" class="dg-notes-tag-add-btn">Add</button>' +
        '</div>' +
        '<div class="dg-notes-tag-current">' +
        (tags.length
          ? tags.map((t, i) => '<span class="dg-notes-tag-chip dg-notes-tag-chip-' + escapeHtml(t.type) + '">' + escapeHtml(t.label) + '<button type="button" class="dg-notes-tag-remove" data-idx="' + i + '">&times;</button></span>').join('')
          : '<span class="dg-notes-tag-current-empty">No tags on this block yet.</span>') +
        '</div>';
      pop.querySelectorAll('[data-type]').forEach(btn => {
        btn.addEventListener('click', () => { tagPopoverType = btn.dataset.type; refreshTagPopover(); });
      });
      const addBtn = pop.querySelector('.dg-notes-tag-add-btn');
      const input = pop.querySelector('.dg-notes-tag-input');
      function commitAdd() {
        const label = (input.value || '').trim();
        if (!label || !currentBlockId) return;
        const list = tagsByBlockId[currentBlockId] || (tagsByBlockId[currentBlockId] = []);
        list.push({ type: tagPopoverType, label });
        scheduleSave(currentBlockId);
        refreshTagPopover();
        updateTagButtonActiveOnly();
      }
      addBtn.addEventListener('click', commitAdd);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitAdd(); } });
      pop.querySelectorAll('.dg-notes-tag-remove').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.idx);
          const list = tagsByBlockId[currentBlockId] || [];
          list.splice(idx, 1);
          scheduleSave(currentBlockId);
          refreshTagPopover();
          updateTagButtonActiveOnly();
        });
      });
    }
    // A trimmed version of updateTagButton() that only refreshes the
    // button's active/disabled state, not the popover it would
    // otherwise recurse into rebuilding mid-interaction (refreshTagPopover()
    // itself calls this after every add/remove).
    function updateTagButtonActiveOnly() {
      const btn = container.querySelector('.dg-notes-tag-btn');
      if (!btn || !currentBlockId) return;
      const tags = tagsByBlockId[currentBlockId] || [];
      btn.classList.toggle('active', tags.length > 0);
    }

    function mountEditor() {
      if (editorInstance) return; // never remounted while already live (a poll must not trigger this)
      currentBlockId = null;
      tagPopoverOpen = false;
      const initialBlocks = (notesByCode[agentCode] || []).slice()
        // evidence_remark blocks (see the Evidence sidebar/detail view
        // further down) reuse this same CellNotes table but aren't a
        // tool Editor.js has registered -- keep them out of the live
        // document entirely, they're rendered only in the Evidence
        // detail modal.
        .filter(b => b.type !== 'evidence_remark' && !b.quick)   // Quick notes wait in the sidebar
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(b => {
          sharedByBlockId[b.block_id] = !!b.shared;
          pinnedByBlockId[b.block_id] = !!b.pinned;
          tagsByBlockId[b.block_id] = (b.tags || []).filter(t => !t.inline);
          return { id: b.block_id, type: b.type, data: b.data };
        });
      editorInstance = new EditorJS({
        holder: 'dg-notes-editor-mount',
        placeholder: 'Start writing…',
        data: { blocks: initialBlocks },
        // Bold/Italic/Highlight consistently on every block type,
        // rather than hand-tuning per tool.
        inlineToolbar: true,
        tools: {
          header: { class: DgHeader || Header, config: { levels: HEADER_LEVELS, defaultLevel: HEADER_LEVELS[0] } },
          list: EditorjsList,
          delimiter: Delimiter,
          marker: Marker,
          // Keeps highlight-tags (<span class="dg-tag" data-tag>) through
          // Editor.js's sanitizer, and removes one ("#" in the toolbar).
          dgtag: DgTagInline,
        },
        onReady: () => {
          applyOwnInkStyle();
          const mount = container.querySelector('#dg-notes-editor-mount');
          if (mount) mount.addEventListener('focusin', () => {
            const blockEl = document.activeElement && document.activeElement.closest('.ce-block');
            currentBlockId = blockEl ? blockEl.dataset.id : currentBlockId;
            updateCirculateButton();
            updatePinButton();
            updateTagButton();
          });
          lockBodyScrollWhilePopoverOpen(mount);
          wireTagBar();
          applyTagFilter();
        },
        onChange: handleEditorChange,
      });
    }
    // Flushes any still-debounced saves (in ONE final save() call, so
    // it can't race the destroy() that follows) before tearing the
    // instance down -- otherwise switching tabs within SAVE_DEBOUNCE_MS
    // of your last keystroke would silently drop that edit: the pending
    // setTimeout would still fire later, but syncBlock() bails out the
    // moment editorInstance is null.
    function unmountEditor() {
      if (!editorInstance) return;
      unlockBodyScrollForPopover();
      const pending = Object.keys(saveTimers);
      pending.forEach(id => { clearTimeout(saveTimers[id]); delete saveTimers[id]; });
      const inst = editorInstance;
      editorInstance = null;
      const finish = () => inst.destroy();
      if (pending.length) {
        inst.save().then(out => pending.forEach(id => persistBlockFromSaved(out, id))).catch(() => { }).then(finish);
      } else {
        finish();
      }
    }

    function handleEditorChange(api, event) {
      const events = Array.isArray(event) ? event : [event];
      let moved = false;
      events.forEach(e => {
        const blockId = e.detail && e.detail.target && e.detail.target.id;
        if (e.type === 'block-moved') { moved = true; return; }
        if (!blockId) return;
        if (e.type === 'block-removed') { deleteBlockRemote(blockId); return; }
        scheduleSave(blockId);
      });
      // A drag-reorder (or move-up/down) shifts every sibling's
      // effective position, not just the moved block's -- resync every
      // block's sort_order rather than just the one event reported.
      if (moved) resyncOrder();
    }

    function scheduleSave(blockId) {
      clearTimeout(saveTimers[blockId]);
      saveTimers[blockId] = setTimeout(() => syncBlock(blockId), SAVE_DEBOUNCE_MS);
    }

    // Shared by syncBlock(), resyncOrder(), and unmountEditor()'s final
    // flush -- given an already-fetched editor.save() result, updates
    // local bookkeeping and fires the actual Firestore write for one
    // block. A no-op if the block was deleted before this ran.
    function persistBlockFromSaved(out, blockId) {
      const b = out.blocks.find(x => x.id === blockId);
      if (!b) return;
      const idx = out.blocks.indexOf(b);
      const shared = !!sharedByBlockId[blockId];
      const pinned = !!pinnedByBlockId[blockId];
      const tags = mergeTags((tagsByBlockId[blockId] || []).filter(t => !t.inline), inlineTagsOf(b.type, b.data));
      const meta = upsertLocalMeta(agentCode, blockId, { type: b.type, data: b.data, shared, pinned, tags, quick: false, sort_order: idx * 1000 });
      saveNoteBlockFirestore_(cellId, agentCode, blockId, b.type, JSON.stringify(b.data), shared, pinned, JSON.stringify(tags), meta.sort_order)
        .catch(() => { });
    }

    function syncBlock(blockId) {
      delete saveTimers[blockId];
      if (!editorInstance) return;
      editorInstance.save().then(out => { persistBlockFromSaved(out, blockId); refreshChrome(); });
    }

    // Renumbers every block's stored sort_order to match the editor's
    // current visual order after a drag/move -- only actually posts an
    // update for the blocks whose sort_order changed.
    function resyncOrder() {
      if (!editorInstance) return;
      editorInstance.save().then(out => {
        out.blocks.forEach((b, idx) => {
          const existing = (notesByCode[agentCode] || []).find(x => x.block_id === b.id);
          if (existing && existing.sort_order === idx * 1000) return;
          persistBlockFromSaved(out, b.id);
        });
        refreshChrome();
      });
    }

    function deleteBlockRemote(blockId) {
      removeLocalMeta(agentCode, blockId);
      delete sharedByBlockId[blockId];
      delete pinnedByBlockId[blockId];
      delete tagsByBlockId[blockId];
      clearTimeout(saveTimers[blockId]);
      deleteNoteBlockFirestore_(cellId, agentCode, blockId).catch(() => { });
      refreshChrome();
    }

    /* ── Note CONTENT (Phase 5, Firebase migration): two live Firestore
       onSnapshot listeners against cells/{cellId}/notes, replacing the
       old poll entirely -- a "shared==true" query (every other member's
       circulated blocks) and an "agent_code==mine" query (all of my own,
       shared or not), the same split-query shape dice-roller.js already
       uses for Agent-vs-Handler roll history, needed because Firestore
       can only prove a LIST query safe when its security rule checks
       the exact field the query already filtered on -- a single mixed
       query couldn't be proven safe against a privacy rule that depends
       on WHICH agent is asking. Writes go straight to Firestore now too
       (see saveNoteBlockFirestore_()/deleteNoteBlockFirestore_() above,
       and persistBlockFromSaved()/deleteBlockRemote() below) -- the old
       save_note_block/delete_note_block Apps Script actions these used
       to POST to, which dual-wrote into this exact collection, have
       been removed from Code.gs entirely. identities/Evidence still
       poll -- see fetchIdentities()/fetchEvidence() below pollTick_(). ── */
    let ownDataLoaded = false; // has the "mine" listener fired at least once yet
    let _ownBlocksById = {};
    let _sharedBlocksById = {};
    let _notesUnsubOwn = null;
    let _notesUnsubShared = null;

    function firestoreRowToBlock_(doc) {
      const row = doc.data();
      const b = parseStoredBlock(row.block_type, row.text);
      let tags = [];
      try { tags = JSON.parse(row.tags || '[]'); } catch (e) { tags = []; }
      return {
        block_id: doc.id, agent_code: row.agent_code, type: b.type, data: b.data,
        shared: !!row.shared, pinned: !!row.pinned, tags: tags, quick: !!row.quick,
        sort_order: row.sort_order, created_at: row.created_at, updated_at: row.updated_at,
      };
    }

    // Rebuilds notesByCode from the union of both live listener maps
    // (own wins on conflict -- both maps can hold the same block_id when
    // one of your own blocks is Circulated, but "mine" is always at
    // least as fresh) and re-renders. Your own tab's live Editor.js
    // instance is the source of truth once it's actually holding your
    // real data, same reasoning the old poll's isFirstLoad skip had --
    // a listener firing again (someone else's block changed, or your
    // own write echoing back) must never silently replace what's live
    // in the editor out from under its own bookkeeping.
    function rebuildNotesAndRender_() {
      const merged = Object.assign({}, _sharedBlocksById, _ownBlocksById);
      const grouped = {};
      Object.keys(merged).forEach(id => {
        const b = merged[id];
        (grouped[b.agent_code] || (grouped[b.agent_code] = [])).push(b);
      });
      if (activeCode === agentCode && editorInstance && ownDataLoaded) {
        // Your page is the editor's own copy -- but a Quick note written in
        // the notebook meanwhile isn't on the page, so it must still come
        // in from the listener (it was dropped: never under Quick notes).
        const local = notesByCode[agentCode] || [];
        const have = {};
        local.forEach(b => { have[b.block_id] = 1; });
        const quick = Object.keys(_ownBlocksById).map(id => _ownBlocksById[id]).filter(b => b.quick && !have[b.block_id]);
        grouped[agentCode] = local.filter(b => !b.quick || _ownBlocksById[b.block_id]).concat(quick);
      }
      notesByCode = grouped;
      refreshChrome();
      if (activeCode !== agentCode) refreshReadOnlyFeed();
    }

    function startNotesListeners() {
      if (!cellId) return;
      ensureAgentSignedIn(agentCode).then(() => {
        const col = window.firebase.firestore().collection('cells').doc(cellId).collection('notes');
        _notesUnsubShared = col.where('shared', '==', true).onSnapshot(snap => {
          snap.docChanges().forEach(ch => { if (ch.type === 'removed') delete _sharedBlocksById[ch.doc.id]; });
          snap.forEach(doc => { _sharedBlocksById[doc.id] = firestoreRowToBlock_(doc); });
          rebuildNotesAndRender_();
        }, err => console.error('notes: shared listener error', err));
        _notesUnsubOwn = col.where('agent_code', '==', agentCode).onSnapshot(snap => {
          snap.docChanges().forEach(ch => { if (ch.type === 'removed') delete _ownBlocksById[ch.doc.id]; });
          snap.forEach(doc => { _ownBlocksById[doc.id] = firestoreRowToBlock_(doc); });
          const isFirstOwnLoad = !ownDataLoaded;
          rebuildNotesAndRender_();
          if (isFirstOwnLoad) {
            ownDataLoaded = true;
            if (activeCode === agentCode && editorInstance) loadOwnBlocksIntoEditor();
          }
        }, err => console.error('notes: own listener error', err));
      }).catch(err => console.error('notes: sign-in failed', err));
    }
    function stopNotesListeners() {
      if (_notesUnsubShared) { _notesUnsubShared(); _notesUnsubShared = null; }
      if (_notesUnsubOwn) { _notesUnsubOwn(); _notesUnsubOwn = null; }
    }

    // Identities (author color/font) still poll -- low-churn data (an
    // Agent picks these once), not worth a third listener. Reuses
    // list_cell_notes purely for its bundled identities map, discarding
    // res.notes now that the two listeners above own note content.
    function fetchIdentities() {
      if (!cellId) return;
      // agent_identity/{code} in Firestore, for everyone who can appear
      // on this Cell's notes (members, note authors, yourself).
      const codes = Object.keys(memberNames).concat(Object.keys(notesByCode || {}), [agentCode]);
      window.dgStore.getIdentities(codes).then(map => {
        identities = Object.assign({}, identities, map);
        refreshChrome();
      }).catch(err => console.error('notes: could not read identities', err));
    }

    // Pushes your own just-fetched blocks into the live editor -- only
    // ever needed once, right after the first fetchNotes() resolves
    // (see its call site's comment for why). A narrow, accepted race:
    // if you'd already started typing a brand-new block in the second
    // or two before this fetch resolved, that in-progress block gets
    // replaced along with everything else -- same trade-off class as
    // every other fire-and-forget write in this app already accepts,
    // and far narrower than the bug this fixes.
    function loadOwnBlocksIntoEditor() {
      if (!editorInstance) return;
      const initialBlocks = (notesByCode[agentCode] || []).slice()
        .filter(b => b.type !== 'evidence_remark' && !b.quick) // see mountEditor()'s own filter for why
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(b => {
          sharedByBlockId[b.block_id] = !!b.shared;
          pinnedByBlockId[b.block_id] = !!b.pinned;
          tagsByBlockId[b.block_id] = (b.tags || []).filter(t => !t.inline);
          return { id: b.block_id, type: b.type, data: b.data };
        });
      refreshQuick();
      if (!initialBlocks.length) return;
      // .blocks (and every other public API method) isn't attached to
      // the instance until Editor.js's own internal async init
      // finishes -- calling .blocks.render() right after `new
      // EditorJS(...)` returns, with no wait, hits it while still
      // undefined, since this can run as early as the very first
      // fetchNotes() resolving, which races ahead of Editor.js's own
      // readiness in practice. isReady is Editor.js's own documented
      // signal for this.
      const inst = editorInstance;
      inst.isReady.then(() => {
        if (editorInstance !== inst) return; // tab switched away/unmounted before this resolved
        inst.blocks.render({ blocks: initialBlocks }).then(() => applyTagFilter());
      });
    }

    function pollTick_() {
      fetchIdentities();
      fetchEvidenceSeen();
      fetchEvidenceTags();
      startEvidenceListener(); // no-op once already attached; retries a failed sign-in
    }
    function scheduleNextPoll_() {
      pollTimer = setTimeout(function () {
        pollTick_();
        scheduleNextPoll_();
      }, POLL_MS + Math.floor(Math.random() * POLL_JITTER_MS));
    }
    function startPolling() {
      stopPolling();
      scheduleNextPoll_();
    }
    function stopPolling() {
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = null;
    }

    render();
    startNotesListeners();
    fetchOperations();
    pollTick_();
    startPolling();

    return {
      refresh: pollTick_,
      destroy: () => {
        stopPolling(); stopNotesListeners(); closeEvidenceModal(); unmountEditor();
        if (_evidenceUnsub) { _evidenceUnsub(); _evidenceUnsub = null; }
      },
    };
  }

  // Reads every Cell straight from Firestore, once -- for
  // notes/index.html's own inline script to resolve which Cell an Agent
  // belongs to (solo vs. shared routing), same fix as
  // assets/dice-roller.js's resolveRollContext(): that lookup used to go
  // through the legacy list_cells JSONP action, which only ever reads
  // the Google Sheet. Live report (dice-roller.js's case): a Cell's
  // Firestore doc can be correct while the Sheet is stale or missing for
  // any number of reasons (a Cell created after Cells moved to write
  // straight to Firestore has no Sheet row at all; an older Cell can
  // simply drift out of sync) -- `isCellMember()` in firestore.rules
  // checks Firestore, so that's the only copy worth trusting. `cells` is
  // public-read (see that rule's own comment), so this needs no
  // Handler/Agent session either, same as list_cells never did.
  // Also resolves each Cell's member_names (agent_code -> display name),
  // straight from Firestore's own `characters` collection -- the
  // Sheet-backed list_cells JSONP action used to compute this
  // server-side (buildCharNameMap_() in Code.gs) since the Sheet had no
  // other source for it; the Firestore `cells` doc itself never stored
  // names at all, only codes. Same name-resolution shape a-cell.html's
  // own startCellsListener() already uses for its Play tab roster.
  // Without this, memberLabel() below would silently fall back to
  // showing raw Agent Codes instead of names in the Remarks
  // thread/author badges -- not a crash, but a real, visible regression
  // this fix would otherwise have introduced quietly.
  function getAllCellsOnce() {
    return new Promise((resolve, reject) => {
      ensureFirebaseApi(() => {
        const db = window.firebase.firestore();
        // The names are a nicety: a failed read of every Agent's file
        // mustn't fail the Cells lookup with it (2026-12-16, #149).
        Promise.all([db.collection('cells').get(), db.collection('characters').get().catch(() => null)]).then(([cellsSnap, charsSnap]) => {
          const nameByCode = {};
          if (charsSnap) charsSnap.forEach(doc => {
            let name = doc.id;
            try {
              const parsed = JSON.parse(doc.data().character_json || '{}');
              if (parsed.bio && parsed.bio.name) name = parsed.bio.name;
            } catch (e) { /* fall back to the Agent Code as the display name */ }
            nameByCode[doc.id] = name;
          });
          const cells = [];
          cellsSnap.forEach(doc => {
            const d = doc.data();
            const memberCodes = d.member_codes || [];
            const memberNames = {};
            memberCodes.forEach(code => { if (nameByCode[code]) memberNames[code] = nameByCode[code]; });
            cells.push({ cell_id: doc.id, name: d.name || '', handler: d.handler || '', member_codes: memberCodes, channel: d.channel || '', member_names: memberNames });
          });
          resolve(cells);
        }).catch(reject);
      }, reject);
    });
  }

  window.dgNotesPanel = { init, getAllCellsOnce };
})();
