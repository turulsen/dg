/* ══════════════════════════════════════════════
   FIELD NOTES -- the leather notebook every player page carries
   (docs/field-notes-widget/SPEC.md). It replaces the floating Table
   Radio pill and Dice Roller panel, and folds Agent File, Field ID,
   Requisition, Radio, Dice, Notes, Evidence, Rules and Settings into
   one place. Not on A-Cell (the Handler keeps its own tools there).

   Hosting, same rule table-radio.js and dice-roller.js already follow:
   exactly ONE notebook per tab, on the outermost page.
     - hub.html (the app shell) hosts it; pages loaded into the shell's
       #dg-shell-content iframe run this file as a "guest": no notebook
       of their own, window.dgFieldNotes proxies to the shell's.
     - A page visited on its own hosts its own.
     - Pages embedded INSIDE the notebook (Requisition, desktop Notes --
       iframes marked data-dg-embed) are guests too.

   Engines are reused, never duplicated:
     - Radio: table-radio.js keeps playing (its chrome is clipped away
       by field-notes.css); the pager face and quick-tune chip drive it
       through window.dgRadio.
     - Dice: dice-roller.js's own #dr-panel is MOVED onto the Dice page
       (it has no embedded players, so moving it is safe); skill clicks,
       Cell-shared history and Friendly identity keep working as-is.

   Data: only reads what the app already stores, and only writes what
   the existing pages already write (note blocks, handout notes, brief
   fields via dgStore). The one new field, briefs/{code}
   .standing_orders_ack_at, is additive.
   ══════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.dgFieldNotes) return;

  var SCRIPT = document.currentScript;
  var ROOT_URL = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/assets\/field-notes\.js(\?.*)?$/, '') : '';
  function url(path) { return ROOT_URL + path; }

  var frame = null;
  try { frame = window.frameElement; } catch (e) { frame = null; }
  var GUEST = !!(frame && (frame.id === 'dg-shell-content' || frame.id === 'dg-split-sheet-frame' ||
    (frame.hasAttribute && frame.hasAttribute('data-dg-embed'))));
  var EMBEDDED_IN_NOTEBOOK = !!(frame && frame.hasAttribute && frame.hasAttribute('data-dg-embed'));

  var ROSTER_KEY = 'dg_agent_roster';
  var CLOUD_CODE_KEY = 'dg_stats_cloud_code';
  var ORDERS_ACK_KEY = 'dg_fn_orders_ack';
  var ONBOARD_KEY = 'dg_fn_onboard';
  var VIEW_KEY = 'dg_fn_view';
  var SPLIT_KEY = 'dg_fn_split', SPLIT_VIEW_KEY = 'dg_fn_split_view';
  var OPEN_ON_ARRIVAL_KEY = 'dg_fn_open';
  var BOOT_OFF_KEY = 'dg_boot_splash_off';
  var APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxF32nCIUfXDcTaKntKkt8az_7mwy8aOAKPD0mtaEZHcUEKmq0AF2b2k4V6FJNEzbIJZQ/exec';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
  function lsJson(k, dflt) { try { return JSON.parse(localStorage.getItem(k) || 'null') || dflt; } catch (e) { return dflt; } }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* ── An in-page yes/no (window.dgConfirm) ──
     confirm() shows nothing in an iOS home-screen app and just returns
     false, so a question that must work there asks in the page instead.
     dgConfirm(message, { ok, cancel }) -> Promise<boolean>. */
  function dgConfirm(message, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (!document.getElementById('fn-confirm-style')) {
        var css = document.createElement('style');
        css.id = 'fn-confirm-style';
        css.textContent = '#fn-confirm{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,8,4,.55)}' +
          '#fn-confirm .fn-cf-box{max-width:360px;width:100%;background:#f6e27a;color:#2a2212;padding:16px 16px 12px;box-shadow:0 8px 24px rgba(0,0,0,.45);font:14px/1.45 "Courier Prime",monospace;transform:rotate(-.6deg)}' +
          '#fn-confirm .fn-cf-act{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}' +
          '#fn-confirm button{font:11px "Special Elite",monospace;letter-spacing:.1em;text-transform:uppercase;padding:9px 14px;border:1.5px solid #1c1608;background:transparent;color:#1c1608;cursor:pointer}' +
          '#fn-confirm button[data-cf=ok]{background:#8b1a1a;border-color:#8b1a1a;color:#f4eed8}';
        document.head.appendChild(css);
      }
      var old = document.getElementById('fn-confirm');
      if (old) old.remove();
      var ov = document.createElement('div');
      ov.id = 'fn-confirm';
      ov.setAttribute('role', 'alertdialog');
      ov.innerHTML = '<div class="fn-cf-box"><div class="fn-cf-msg"></div><div class="fn-cf-act">' +
        '<button type="button" data-cf="cancel"></button><button type="button" data-cf="ok"></button></div></div>';
      ov.querySelector('.fn-cf-msg').textContent = String(message || '');
      ov.querySelector('[data-cf=cancel]').textContent = opts.cancel || 'Cancel';
      ov.querySelector('[data-cf=ok]').textContent = opts.ok || 'Continue';
      function done(v) { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); }
      function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } }
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-cf]');
        if (b) done(b.getAttribute('data-cf') === 'ok');
        else if (e.target === ov) done(false);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(ov);
      ov.querySelector('[data-cf=ok]').focus();
    });
  }
  if (!window.dgConfirm) window.dgConfirm = dgConfirm;

  /* ── Standing Orders: which Agents have signed ── */
  function ordersAck() { return lsJson(ORDERS_ACK_KEY, {}); }

  /* ── Guest mode: a page inside the shell or inside the notebook ── */
  function hostApi() {
    try {
      var t = window.top;
      if (t && t !== window && t.dgFieldNotes && t.dgFieldNotes.isHost) return t.dgFieldNotes;
    } catch (e) { /* cross-origin top -- can't happen on this site */ }
    return null;
  }
  if (GUEST) {
    var guestStyle = document.createElement('style');
    // Notes' own Split View button: inside the shell the notebook's Split mode does that.
    guestStyle.textContent = 'html.dg-fn-host #split-view-btn{display:none!important}';
    document.head.appendChild(guestStyle);
    if (hostApi()) document.documentElement.classList.add('dg-fn-host');
    // Phone: leave room under the page for the closed notebook's buttons
    // (the shell's own copy floats over this page's bottom edge).
    guestStyle.textContent += '@media (max-width:759px){html.dg-fn-host:not(.dg-fn-embedded) body{padding-bottom:calc(env(safe-area-inset-bottom,0px) + 76px)!important}}';
    // Desktop: the same for the closed notebook in the corner (see field-notes.css).
    guestStyle.textContent += '@media (min-width:760px){html.dg-fn-host:not(.dg-fn-embedded) body{padding-bottom:200px!important}}';
    if (EMBEDDED_IN_NOTEBOOK) document.documentElement.classList.add('dg-fn-embedded');
    window.dgFieldNotes = {
      isHost: false,
      open: function (view) { var h = hostApi(); if (h) h.open(view); },
      close: function () { var h = hostApi(); if (h) h.close(); },
      refresh: function () { var h = hostApi(); if (h) h.refresh(); },
      go: function (path) { var h = hostApi(); if (h && h.go) h.go(path); else location.href = url(path); },
      oath: function (o) { var h = hostApi(); return h && h.oath ? h.oath(o) : Promise.resolve(window.confirm('Save these edits?')); },
      contract: function (o) { var h = hostApi(); return h && h.oath ? h.oath(Object.assign({}, o, { contract: true })) : Promise.resolve(window.confirm('Sign the Contract and file this Agent?')); },
      split: function (view) { var h = hostApi(); if (h && h.split) { h.split(view); return true; } return false; }
    };
    // Escape inside an embedded page (focus is in the iframe, so the
    // host never sees the key) or on a shell page under the open notebook.
    document.addEventListener('keydown', function (e) {
      var h = hostApi();
      if (!h) return;
      // The Standing Orders terminal lives on the host page; if focus is
      // still in this page, its Y / N / Escape have to be passed up.
      if (h.ordersKey && h.ordersKey(e.key)) { e.preventDefault(); e.stopPropagation(); return; }
      if (e.key === 'Escape' && h.isOpen && h.isOpen()) h.close();
    }, true);
    // A tap on this page puts the host's roll slip away.
    document.addEventListener('pointerdown', function () {
      var h = hostApi();
      if (h && h.pagePointer) h.pagePointer();
    }, true);
    return;
  }

  /* ════════════════════════════ HOST ════════════════════════════ */

  // Stylesheet + fonts (both no-ops if the page already has them).
  (function injectCss() {
    // The colour guide's names (v3.37.2): the notebook reads them, and some
    // pages it opens on (Requisition, Rules Reference) don't load them.
    if (!document.querySelector('link[href*="dg-tokens.css"]')) {
      var t = document.createElement('link');
      t.rel = 'stylesheet'; t.href = url('assets/dg-tokens.css'); t.setAttribute('data-fn-tokens', '1');
      document.head.appendChild(t);
    }
    if (!document.querySelector('link[data-fn-css]')) {
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = url('assets/field-notes.css'); l.setAttribute('data-fn-css', '1');
      document.head.appendChild(l);
    }
    var hasFonts = Array.prototype.some.call(document.querySelectorAll('link[href*="fonts.googleapis.com"]'), function (x) {
      return /Special\+Elite/.test(x.href) && /Courier\+Prime/.test(x.href);
    });
    if (!hasFonts) {
      var f = document.createElement('link');
      f.rel = 'stylesheet';
      f.href = 'https://fonts.googleapis.com/css2?family=Special+Elite&family=Courier+Prime:wght@400;700&family=JetBrains+Mono:wght@400;700&display=swap';
      document.head.appendChild(f);
    }
  })();

  var shellFrame = document.getElementById('dg-shell-content');
  var IS_SHELL = !!shellFrame;

  // The page the player is actually looking at: the shell's content page,
  // or this page itself.
  function contentWin() {
    if (!IS_SHELL) return window;
    try { return shellFrame.contentWindow || null; } catch (e) { return null; }
  }
  function contentPath() {
    var w = contentWin();
    try { return w ? w.location.pathname : ''; } catch (e) { return ''; }
  }
  function contentIs(name) { return contentPath().indexOf(name) !== -1; }
  function friendlyActive() {
    if (document.documentElement.hasAttribute('data-dice-friendly')) return true;
    return IS_SHELL && contentIs('friendly.html');
  }

  function navigate(target) {
    close();
    if (IS_SHELL) {
      if (window.dgShellShowLoadingVeil && /a-cell\.html|agent-hub\.html/.test(target)) window.dgShellShowLoadingVeil();
      shellFrame.src = target;
    } else {
      location.href = target;
    }
  }

  /* ── Who is the current Agent ── */
  // Same precedence dice-roller.js uses, so the notebook and the dice
  // always agree: this tab's character-sheet code, else the Cover
  // Identity roster's most recently active Agent. Friendly: the pregen.
  function roster() { return lsJson(ROSTER_KEY, {}); }
  function currentAgent() {
    if (friendlyActive()) {
      var id = window.dgDiceIdentity;
      if (!id) {
        try { id = contentWin() && contentWin().dgDiceIdentity; } catch (e) { id = null; }
      }
      return id && id.code ? { code: id.code, name: id.name || id.code, friendly: true, cellId: id.cellId || '' } : null;
    }
    var r = roster();
    var code = lsGet(CLOUD_CODE_KEY) || '';
    // An Agent no longer on this device (a Cover Identity lookup replaced
    // the roster with another player's Agents) isn't the notebook's any
    // more: the roster's most recent one is (v3.9.2).
    if (code && Object.keys(r).length && !r[String(code).trim().toUpperCase()]) code = '';
    if (!code) {
      var list = Object.keys(r).map(function (k) { return r[k]; })
        .sort(function (a, b) { return (b.saved_at || 0) - (a.saved_at || 0); });
      code = (list[0] && list[0].code) || '';
    }
    code = String(code || '').trim().toUpperCase();
    if (!code) return null;
    var e = r[code] || {};
    return {
      code: code, name: e.char_name || '', codename: e.codename || '', face: e.face_plate_url || '',
      era: e.campaign_era || e.active_eras || '', friendly: false
    };
  }

  /* ── Data (read-only, cached per Agent) ── */
  var data = { code: '', loading: null, ready: false, char: null, state: null, brief: null, cells: [], ops: [], cell: null, members: [], error: '' };
  // Pages like the Clearance chooser, Rules Reference and Friendly don't
  // load the data layer themselves; the notebook brings it when needed.
  var storePromise = null;
  function ensureStore() {
    if (window.dgStore) return Promise.resolve(window.dgStore);
    if (storePromise) return storePromise;
    storePromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url('assets/dg-store.js');
      s.onload = function () { if (window.dgStore) resolve(window.dgStore); else reject(new Error('dgStore missing')); };
      s.onerror = function () { storePromise = null; reject(new Error('Could not load the data layer -- check the connection.')); };
      document.head.appendChild(s);
    });
    return storePromise;
  }
  function fb() { return ensureStore().then(function (st) { return st.ready(); }); }
  // The Handler moving this Agent between Cells (or changing who's in
  // theirs) mid-session: load again, so the Agent File's Cell list and
  // the Cell's Notes follow without a reload.
  var cellsUnsub = null, cellsSig = null;
  function cellSig(snap, code) {
    var sig = '';
    snap.forEach(function (doc) { var c = doc.data() || {}; if (!sig && (c.member_codes || []).indexOf(code) !== -1) sig = doc.id + '|' + (c.name || '') + '|' + (c.member_codes || []).join(','); });
    return sig;
  }
  function watchCells() {
    if (cellsUnsub || !window.dgStore) return;
    cellsUnsub = function () {};
    fb().then(function (f) {
      cellsUnsub = f.firestore().collection('cells').onSnapshot(function (snap) {
        var code = data.code;
        if (!code) return;
        var sig = code + '#' + cellSig(snap, code);
        if (cellsSig === null || cellsSig.split('#')[0] !== code) { cellsSig = sig; return; }
        if (sig === cellsSig) return;
        cellsSig = sig;
        loadData(true).then(function () { refresh(); });
      }, function () { /* offline: keep what's shown */ });
    }).catch(function () { cellsUnsub = null; });
  }
  function loadData(force) {
    var a = currentAgent();
    var code = a && !a.friendly ? a.code : '';
    if (!force && data.code === code && data.loading) return data.loading;
    data = { code: code, loading: null, ready: false, char: null, state: null, brief: null, cells: [], cellsOk: false, ops: [], cell: null, members: [], error: '' };
    if (!code) { data.ready = true; data.loading = Promise.resolve(data); return data.loading; }
    var d = data;
    d.loading = ensureStore().then(function () { return Promise.all([
      window.dgStore.getCharacter(code).catch(function () { return null; }),
      window.dgStore.getBrief(code).catch(function () { return null; }),
      // 2026-12-16 (#149, #150): retried while the connection comes up;
      // null if it still can't be read (cellsOk stays false).
      window.dgStore.getCells().catch(function () { return null; }),
      fb().then(function (f) { return f.firestore().collection('operations').get(); }).catch(function () { return null; })
    ]).then(function (res) {
      if (d !== data) return d;
      d.char = res[0];
      try { d.state = res[0] && res[0].character_json ? JSON.parse(res[0].character_json) : null; } catch (e) { d.state = null; }
      d.brief = res[1];
      // Accepted before this Agent had an Agent File (a brand-new recruit
      // takes the briefing before Profiling creates one): file the
      // acknowledgement now that there is one, so the Handler has it too.
      var acked = ordersAck()[code];
      if (d.brief && acked && !d.brief.standing_orders_ack_at) {
        window.dgStore.updateBrief(code, { standing_orders_ack_at: new Date(acked).toISOString() })
          .then(function () { d.brief.standing_orders_ack_at = new Date(acked).toISOString(); }, function () { /* next load tries again */ });
      }
      if (res[2]) { d.cells = res[2]; d.cellsOk = true; }
      if (res[3]) res[3].forEach(function (doc) { var o = doc.data() || {}; d.ops.push(Object.assign({}, o, { operation_id: o.operation_id || doc.id })); });
      d.cell = d.cells.filter(function (c) { return (c.member_codes || []).indexOf(code) !== -1; })[0] || null;
      var others = d.cell ? (d.cell.member_codes || []).filter(function (c) { return c !== code; }) : [];
      // Each member's Agent File and sheet: their name (not their code)
      // and whether they're KIA (assets/agent-sheet.js cellMember()).
      return Promise.all(others.map(function (c) {
        return Promise.all([
          window.dgStore.getBrief(c).catch(function () { return null; }),
          window.dgStore.getCharacter(c).catch(function () { return null; })
        ]).then(function (r) { return { code: c, brief: r[0], char: r[1] }; });
      })).then(function (m) {
        var names = (d.cell && d.cell.member_names) || {};
        return ensureSheetLib().catch(function () { return null; }).then(function (AS) {
          d.members = m.map(function (x) {
            if (AS && AS.cellMember) return AS.cellMember(x.code, x.brief, x.char, names);
            var b = x.brief || {};
            return { code: x.code, name: b.char_name || names[x.code] || x.code, codename: b.codename || '' };
          });
          return d;
        });
      });
    }); }).catch(function (err) { d.error = String(err && err.message || err); return d; })
      .then(function (x) { d.ready = true; watchCells(); if (d === data) { try { clockWatch(); } catch (e) { /* the clock is extra */ } } return x; });
    return d.loading;
  }
  function cellIdFor(a) {
    if (!a) return '';
    if (a.friendly) return a.cellId || '';
    // The Cells couldn't be read: '' (not known), never 'solo:' -- a
    // guess there put notes and the mat somewhere the Agent's Cell can't
    // see (#149, #150). cellUnknown() below says so on the page.
    if (data.code === a.code && data.ready && !data.cellsOk) return '';
    return data.code === a.code && data.cell ? data.cell.cell_id : 'solo:' + a.code;
  }
  // The page needs the Agent's Cell and the Cells couldn't be read: say
  // so, with Try again, rather than open it in the wrong place.
  function cellUnknown(body, a) {
    if (!a || a.friendly || cellIdFor(a)) return false;
    body.innerHTML = '<p class="fn-p">Couldn\'t look up your Cell just now — check the connection.</p>' +
      '<div class="fn-actions"><button type="button" class="fn-btn fn-red" data-go="retry">Try again</button></div>';
    body.querySelector('[data-go="retry"]').addEventListener('click', function () { loadData(true).then(function () { render(); }); render(); });
    return true;
  }
  function agentName(a) {
    a = a || currentAgent();
    if (!a) return 'No Agent yet';
    var bio = data.code === a.code && data.state && data.state.bio;
    return (bio && bio.name) || (data.code === a.code && data.brief && data.brief.char_name) || a.name || a.code;
  }
  function professionLabel(k) {
    var bio = data.state && data.state.bio;
    var key = arguments.length ? k : bio && bio.profession;
    if (!key) return arguments.length ? '' : (data.brief && data.brief.profession) || '';
    try {
      var rl = window.dgRecruitData && window.dgRecruitData.label(key);
      if (rl) return rl;
      var p = window.professions || (contentWin() && contentWin().professions);
      if (p && p[key] && p[key].title) return p[key].title;
    } catch (e) { /* not on the sheet */ }
    return String(key).replace(/[_-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function faceUrl(a) {
    var b = data.brief;
    var fromBrief = b ? (window.dgStore && window.dgStore.mainPhoto ? window.dgStore.mainPhoto(b) : b.face_plate_url) : '';
    return fromBrief || (a && a.face) || '';
  }
  // Face Plates: newer ones are public https:// Storage links; a legacy
  // gdrive:ID still goes through the Apps Script image proxy (the one
  // Apps Script call the app still makes -- see agent-hub.html's
  // loadFacePlate()).
  var imgCache = {};
  function setImage(el, src) {
    if (!el || !src) return;
    if (/^(https?:|data:)/.test(src)) { el.innerHTML = '<img src="' + esc(src) + '" alt="">'; return; }
    var m = String(src).match(/^gdrive:(.+)$/);
    if (!m) return;
    if (imgCache[m[1]]) { el.innerHTML = '<img src="' + imgCache[m[1]] + '" alt="">'; return; }
    var cb = '_fnImg_' + m[1].replace(/[^a-zA-Z0-9]/g, '_') + '_' + Date.now();
    window[cb] = function (json) {
      delete window[cb];
      if (json && json.status === 'OK' && json.dataUri) {
        imgCache[m[1]] = json.dataUri;
        if (el.isConnected) el.innerHTML = '<img src="' + json.dataUri + '" alt="">';
      }
    };
    var s = document.createElement('script');
    s.src = APPS_SCRIPT_URL + '?action=imgdata&id=' + encodeURIComponent(m[1]) + '&callback=' + cb;
    s.onerror = function () { delete window[cb]; };
    document.head.appendChild(s);
  }

  /* ── DOM ── */
  var TRI = url('assets/delta-green-triangle.png');
  var TABS = [
    { view: 'notes', label: 'Notes' }, { view: 'evidence', label: 'Evidences' }, { view: 'mat', label: 'Mat' }, { view: 'calendar', label: 'Calendar' },
    { view: 'rules', label: 'Rules' }, { view: 'settings', label: 'Settings' }
  ];
  var VIEWS = ['agentfile', 'fieldid', 'req', 'dice', 'notes', 'evidence', 'mat', 'calendar', 'rules', 'settings'];

  // The Agent File paper (assets/agent-sheet.js + .css) is shared with
  // the Agent Hub roster; pages that don't load it get it from here,
  // along with what makes it the character sheet: the disorders list,
  // the rules, the live session and the paper (assets/agent-paper.*).
  var sheetLibPromise = null;
  var SHEET_LIB = [
    ['assets/agent-sheet.js', 'dgAgentSheet'], ['assets/disorders.js', 'dgDisorders'], ['assets/agent-rules.js', 'dgRules'],
    ['assets/agent-live.js', 'dgAgentLive'], ['assets/agencies.js', 'dgAgencies'], ['assets/agent-paper.js', 'dgAgentPaper'],
    ['assets/recruit-data.js', 'dgRecruitData']
  ];
  function ensureSheetLib() {
    [['assets/agent-sheet.css', 'data-as-css'], ['assets/agent-paper.css', 'data-ap-css'], ['assets/agent-wear.css', 'data-aw-css']].forEach(function (c) {
      if (document.querySelector('link[' + c[1] + ']') || document.querySelector('link[href$="' + c[0] + '"]')) return;
      var l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = url(c[0]); l.setAttribute(c[1], '1');
      document.head.appendChild(l);
    });
    if (SHEET_LIB.every(function (x) { return window[x[1]]; })) return Promise.resolve(window.dgAgentSheet);
    if (sheetLibPromise) return sheetLibPromise;
    sheetLibPromise = SHEET_LIB.reduce(function (p, x) {
      return p.then(function () {
        if (window[x[1]]) return;
        return new Promise(function (resolve, reject) {
          var s = document.createElement('script');
          s.src = url(x[0]);
          s.onload = function () { resolve(); };
          s.onerror = function () { reject(new Error(x[0])); };
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve()).then(function () { return window.dgAgentSheet; }, function (err) { sheetLibPromise = null; throw err; });
    return sheetLibPromise;
  }

  // The Evidence viewer (assets/evidence-viewer.js): a filed photo
  // full-screen with its own pinch-zoom, and PDF links Safari can open.
  // Notes (framed in the notebook) opens it on this page when it's here.
  var viewerPromise = null;
  function ensureViewer() {
    if (window.dgEvidenceViewer) return Promise.resolve(window.dgEvidenceViewer);
    if (viewerPromise) return viewerPromise;
    viewerPromise = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = url('assets/evidence-viewer.js');
      s.onload = function () { resolve(window.dgEvidenceViewer); };
      s.onerror = function () { viewerPromise = null; resolve(null); };
      document.head.appendChild(s);
    });
    return viewerPromise;
  }

  // The Field ID card templates (assets/field-id-cards.js), shared with
  // the Agent File's Field IDs tab.
  var idCardsPromise = null;
  function ensureIdCards() {
    if (window.dgFieldIdCards && window.dgAgencies) return Promise.resolve(window.dgFieldIdCards);
    if (idCardsPromise) return idCardsPromise;
    idCardsPromise = Promise.all([
      loadScriptOnce(url('assets/agencies.js'), function () { return !!window.dgAgencies; }),
      loadScriptOnce(url('assets/field-id-cards.js'), function () { return !!window.dgFieldIdCards; })
    ]).then(function () { return window.dgFieldIdCards; }, function (e) { idCardsPromise = null; throw e; });
    return idCardsPromise;
  }

  var root = document.createElement('div');
  root.id = 'fn-root';
  root.innerHTML =
    '<div id="fn-closed">' +
      '<button type="button" class="fn-cover fn-leather" data-fn="open" title="Open Field Notes" aria-label="Open Field Notes">' +
        '<span class="fn-stitch"></span><span class="fn-cover-spine"></span><span class="fn-cover-pages"></span>' +
        '<span class="fn-cover-band"></span><span class="fn-cover-title">Field<br>Notes</span>' +
        '<span class="fn-cover-dice" data-fn="dice" role="button" title="Roll dice" aria-label="Roll dice"><img class="fn-tri" src="' + TRI + '" alt=""></span>' +
      '</button>' +
    '</div>' +
    '<div id="fn-closed-phone">' +
      '<button type="button" class="fn-phone-dice fn-leather" data-fn="dice" title="Roll dice" aria-label="Roll dice"><img class="fn-tri" src="' + TRI + '" alt=""></button>' +
      '<button type="button" class="fn-phone-book fn-leather" data-fn="open" title="Open Field Notes"><span class="fn-cover-pages"></span><span class="fn-phone-band"></span><span class="fn-phone-title">Field<br>Notes</span></button>' +
    '</div>' +
    '<div id="fn-pager" hidden></div>' +
    '<div id="fn-veil" hidden>' +
      '<div class="fn-veil-hit" data-fn="close"></div>' +
      '<div class="fn-book fn-leather" role="dialog" aria-label="Field Notes">' +
        '<span class="fn-stitch"></span>' +
        '<button type="button" class="fn-close" data-fn="close" title="Close" aria-label="Close">X</button>' +
        '<div class="fn-phone-head">' +
          '<div class="fn-phone-head-t"><div class="fn-phone-head-k">Field Notes <span class="fn-phone-flip" data-fn-slot="phone-flip" hidden><button type="button" data-fn="flip-prev" aria-label="Previous Agent">‹</button><span data-fn-slot="phone-flip-count"></span><button type="button" data-fn="flip-next" aria-label="Next Agent">›</button></span></div>' +
            '<div class="fn-phone-head-n" data-fn-slot="phone-name"></div></div>' +
          '<button type="button" data-fn="radio" title="Table Radio" aria-label="Table Radio" class="fn-ph-radio"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 8 L17 3"/><rect x="3" y="8" width="18" height="12" rx="2"/><circle cx="15.5" cy="14" r="3"/><path d="M6 12h4M6 15h4"/></svg><span class="fn-chip-dot"></span></button>' +
          '<button type="button" data-fn="dice" title="Dice roller" aria-label="Dice roller"><img class="fn-tri" src="' + TRI + '" alt=""></button>' +
          '<button type="button" data-fn="close" title="Close" aria-label="Close">X</button>' +
        '</div>' +
        '<div class="fn-spine"></div>' +
        '<div class="fn-left"><div class="fn-holder">' +
          '<div class="fn-slot" data-view="agentfile" role="button" tabindex="0" aria-label="Agent File">' +
            '<div class="fn-card fn-card-behind" data-fn-slot="card-behind" hidden></div>' +
            '<div class="fn-card fn-card-photo"><div class="fn-card-ph" data-fn-slot="card-photo"></div>' +
              '<div class="fn-card-txt"><div class="fn-card-k">Delta Green — Agent File</div><div class="fn-card-n" data-fn-slot="card-name"></div>' +
              '<div class="fn-card-s" data-fn-slot="card-meta"></div></div></div>' +
            '<div class="fn-slot-lip"></div>' +
            // Flip through this player's Agents: ‹ 1 of 3 › on the pocket.
            '<div class="fn-flip" data-fn-slot="flip" hidden><button type="button" data-fn="flip-prev" aria-label="Previous Agent">‹</button>' +
              '<span data-fn-slot="flip-count"></span><button type="button" data-fn="flip-next" aria-label="Next Agent">›</button></div></div>' +
          '<div class="fn-slot" data-view="fieldid" role="button" tabindex="0" aria-label="Field ID">' +
            '<div class="fn-card fn-card-biz fn-card-biz-behind" data-fn-slot="biz-behind" hidden></div>' +
            '<div class="fn-card fn-card-biz" data-fn-slot="card-biz"></div><div class="fn-slot-lip"></div>' +
            // The wallet (v3.9.0): ‹ n of N › through the Agent's cards.
            '<div class="fn-flip" data-fn-slot="wal-flip" hidden><button type="button" data-fn="wal-prev" aria-label="Previous card">‹</button>' +
              '<span data-fn-slot="wal-count"></span><button type="button" data-fn="wal-next" aria-label="Next card">›</button></div></div>' +
          '<div class="fn-slot" data-view="req" role="button" tabindex="0" aria-label="Requisition">' +
            '<div class="fn-card fn-card-req"><div class="fn-card-k">Program Office</div><div class="fn-card-n">Requisition</div>' +
            '<div class="fn-card-s">Materiel &amp; Disbursement Desk · Form 27-R</div></div><div class="fn-slot-lip"></div></div>' +
          // The kit under the pockets: the radio and the dice tin.
          '<div class="fn-kit">' +
            '<div class="fn-kit-radio" data-fn-slot="kit-radio"></div>' +
            '<button type="button" class="fn-kit-dice" data-fn="dice" title="Dice Roller"><img class="fn-tri" src="' + TRI + '" alt="">' +
              '<span class="fn-kit-dice-t">Dice</span><span class="fn-kit-dice-r" data-fn-slot="kit-dice-last"></span></button>' +
          '</div>' +
        '</div>' +
        // Split (desktop): the Agent File on this page, in place of the card holder.
        '<div class="fn-split-left" data-fn-slot="split-left" hidden><div class="fn-booklet fn-booklet-left"><div class="fn-paper">' +
          '<div class="fn-page-head"><div class="fn-page-kicker"><span>Delta Green — Agent Roster</span><span data-fn-slot="split-meta"></span></div>' +
          '<div class="fn-page-title">Agent File</div></div>' +
          '<div class="fn-page-body" data-fn-slot="split-body"></div>' +
        '</div></div></div>' +
        '</div>' +
        '<div class="fn-right">' +
          '<div class="fn-booklet"><div class="fn-paper">' +
            '<div class="fn-page-head"><div class="fn-page-kicker"><span data-fn-slot="kicker"></span><span data-fn-slot="meta"></span></div>' +
            '<div class="fn-page-title" data-fn-slot="title"></div></div>' +
            '<div class="fn-clock" data-fn-slot="clock" hidden></div>' +
            '<div class="fn-page-body" data-fn-slot="body"></div>' +
            '<div class="fn-page-body" data-fn-slot="dice" hidden><div class="fn-dice-host" data-fn-slot="dice-host"></div></div>' +
            '<div class="fn-page-body fn-flush" data-fn-slot="embed-req" hidden></div>' +
            '<div class="fn-page-body fn-flush" data-fn-slot="embed-fab" hidden></div>' +
            '<div class="fn-page-body fn-flush" data-fn-slot="embed-notes" hidden></div>' +
          '</div></div>' +
          '<div class="fn-tabs">' +
            TABS.map(function (t) { return '<button type="button" class="fn-tab" data-view="' + t.view + '"' + (t.view === 'calendar' ? ' hidden' : '') + '><span>' + t.label + '</span></button>'; }).join('') +
            '<button type="button" class="fn-tab fn-tab-split" data-fn="split" aria-pressed="false" title="Split: the Agent File on the left page, this tab\'s page on the right"><span>Split</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="fn-spread" data-fn-slot="spread" hidden></div>' +
      '</div>' +
    '</div>';

  function slot(name) { return root.querySelector('[data-fn-slot="' + name + '"]'); }

  var state = { open: false, view: lsGet(VIEW_KEY) || 'agentfile', suspended: false, notesMode: 'spread', evOp: '', fieldIdMode: 'card',
    split: lsGet(SPLIT_KEY) === '1', splitView: lsGet(SPLIT_VIEW_KEY) || 'evidence' };
  if (!TABS.some(function (t) { return t.view === state.splitView; })) state.splitView = 'evidence';
  if (VIEWS.indexOf(state.view) === -1) state.view = 'agentfile';
  var narrowMq = window.matchMedia ? window.matchMedia('(max-width:759px)') : { matches: false, addListener: function () {} };
  function narrow() { return !!narrowMq.matches; }
  // Split (desktop only): the Agent File on the left page, the brown
  // tabs' pages (Notes, Evidences, Rules, Settings) on the right.
  function splitOn() { return state.split && !narrow(); }
  function isTabView(v) { return TABS.some(function (t) { return t.view === v; }); }
  function toggleSplit() {
    state.split = !state.split;
    lsSet(SPLIT_KEY, state.split ? '1' : '0');
    if (state.split && !isTabView(state.view)) state.view = state.splitView;
    if (!state.split) slot('split-body').innerHTML = '';
    render();
  }

  function mount() {
    document.body.appendChild(root);
    document.documentElement.classList.add('dg-fn-host');
    if (IS_SHELL) document.documentElement.classList.add('dg-fn-shell');
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('fn-slot')) { e.preventDefault(); show(e.target.getAttribute('data-view')); }
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('dg-radio-state', renderChip);
    window.addEventListener('dg-dice-roll-start', onRollStart);
    var mqHandler = function () { if (state.open) render(); };
    if (narrowMq.addEventListener) narrowMq.addEventListener('change', mqHandler); else narrowMq.addListener(mqHandler);
    window.addEventListener('storage', function (e) {
      if (e.key === ROSTER_KEY || e.key === CLOUD_CODE_KEY || e.key === null) refresh();
    });
    renderChip();
    setInterval(renderChip, 5000);
    window.addEventListener('resize', function () {
      if (!state.open) return;
      drawIdCard(slot('card-biz'), 1);
      var c = root.querySelector('[data-fn-idc]');
      if (c) drawIdCard(c, 1.25, 340);
    });
    renderChrome();
    wireFlipSwipe();
    // Tours of the new features (v3.8.0): assets/tour.js, every player page.
    loadScriptOnce(url('assets/tour.js'), function () { return !!window.dgTour; }).catch(function () {});
    // The Arrival (2026-12-25): the King in Yellow countdown, when the
    // Handler runs it for this Agent's Cell (assets/arrival.js).
    loadScriptOnce(url('assets/arrival.js'), function () { return !!window.dgArrival; })
      .then(function () { window.dgArrival.watch(currentAgent, fb); }).catch(function () {});
    loadData().then(renderChrome);
    if (IS_SHELL) {
      shellFrame.addEventListener('load', onShellPageChange);
      onShellPageChange();
    } else {
      afterPageArrival();
    }
  }

  function onClick(e) {
    var t = e.target.closest('[data-fn],[data-view]');
    if (!t || !root.contains(t)) return;
    var act = t.getAttribute('data-fn');
    if (act === 'open') { if (e.target.closest('[data-fn="dice"]')) return; open(); return; }
    if (act === 'dice') { e.stopPropagation(); open('dice'); return; }
    if (act === 'close') { close(); return; }
    if (act === 'chip' || act === 'radio') { togglePager(); return; }
    if (act === 'split') { toggleSplit(); return; }
    if (act === 'flip-prev' || act === 'flip-next') { e.stopPropagation(); flipAgent(act === 'flip-next' ? 1 : -1); return; }
    if (act === 'wal-prev' || act === 'wal-next') { e.stopPropagation(); flipWallet(act === 'wal-next' ? 1 : -1); return; }
    var v = t.getAttribute('data-view');
    if (!v) return;
    if (t.classList.contains('fn-tab') && v === 'notes' && state.view === 'notes' && !narrow() && !splitOn()) {
      // Notes is the one tab that takes both pages; tapping it again
      // folds back to the quick notes, with the card holder on the left.
      state.notesMode = state.notesMode === 'spread' ? 'quick' : 'spread';
      render();
      return;
    }
    if (t.classList.contains('fn-tab') && v === 'notes') state.notesMode = 'spread';
    if (v === 'fieldid') state.fieldIdMode = 'card';
    if (t.classList.contains('fn-slot') || t.classList.contains('fn-tab')) show(v);
  }
  function onKey(e) {
    if (e.key !== 'Escape' || document.getElementById('fn-orders')) return;
    if (!root.querySelector('#fn-pager').hidden) { closePager(); return; }
    if (state.open) close();
  }

  function open(view) {
    if (state.suspended) return;
    if (view === 'fab') { state.fieldIdMode = 'fab'; view = 'fieldid'; }
    if (view && VIEWS.indexOf(view) !== -1) state.view = view;
    state.open = true;
    closePager();
    hidePeek();
    root.querySelector('#fn-veil').hidden = false;
    if (narrow()) document.body.style.overflow = 'hidden';
    loadData().then(function () { renderChrome(); if (state.open) render(); });
    renderChrome();
    render();
    mountPager(slot('kit-radio'), false);
  }
  function close() {
    state.open = false;
    root.querySelector('#fn-veil').hidden = true;
    document.body.style.overflow = '';
    syncPagerTimer();
  }
  // A page turn: the current page lifts at the spine and turns over to
  // the left (showing its blank back), the next page already beneath it.
  // Desktop only, not into or out of the Notes spread, never with
  // reduced motion.
  function turnPage() {
    if (narrow() || !state.open) return;
    try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* old browser */ }
    var book = root.querySelector('.fn-book');
    var booklet = root.querySelector('.fn-right .fn-booklet');
    var paper = booklet && booklet.querySelector('.fn-paper:not(.fn-leaf-front)');
    if (!paper || !paper.offsetWidth || book.classList.contains('fn-spreading')) return;
    var old = booklet.querySelector('.fn-leaf-wrap');
    if (old) old.remove();
    var front = paper.cloneNode(true);
    front.classList.add('fn-leaf-front');
    Array.prototype.forEach.call(front.querySelectorAll('iframe, #dr-panel'), function (el) { el.remove(); });
    Array.prototype.forEach.call(front.querySelectorAll('[id],[data-fn-slot],[data-view]'), function (el) {
      el.removeAttribute('id'); el.removeAttribute('data-fn-slot'); el.removeAttribute('data-view');
    });
    var leaf = document.createElement('div');
    leaf.className = 'fn-leaf';
    leaf.setAttribute('aria-hidden', 'true');
    leaf.appendChild(front);
    leaf.insertAdjacentHTML('beforeend', '<div class="fn-leaf-shade"></div><div class="fn-leaf-back"></div>');
    var wrap = document.createElement('div');
    wrap.className = 'fn-leaf-wrap';
    wrap.appendChild(leaf);
    booklet.appendChild(wrap);
    var from = paper.querySelectorAll('.fn-page-body'), to = front.querySelectorAll('.fn-page-body');
    for (var i = 0; i < from.length && i < to.length; i++) to[i].scrollTop = from[i].scrollTop;
    book.classList.add('fn-turning');
    var done = function () { if (wrap.parentNode) wrap.remove(); if (!booklet.querySelector('.fn-leaf-wrap')) book.classList.remove('fn-turning'); };
    wrap.addEventListener('animationend', function (e) { if (e.target === wrap) done(); });
    setTimeout(done, 1400);
  }
  function show(view) {
    if (splitOn() && view === 'agentfile') view = state.splitView; // it's on the left page already
    if (splitOn() && isTabView(view)) { state.splitView = view; lsSet(SPLIT_VIEW_KEY, view); }
    if (state.open && view !== state.view && !spreadKind(view)) turnPage();
    state.view = view;
    lsSet(VIEW_KEY, view === 'dice' ? 'agentfile' : view);
    render();
  }
  function refresh() {
    data.code = '__stale__';
    loadData(true).then(function () { renderChrome(); renderChip(); if (state.open) render(); });
  }

  function setSuspended(on) {
    if (state.suspended === on) return;
    state.suspended = on;
    if (on) {
      close();
      closePager();
      hidePeek();
      root.hidden = true;
      document.documentElement.classList.remove('dg-fn-host');
      // Hand the Dice panel back to the page, collapsed, where A-Cell's
      // Handler feed expects it.
      var p = document.getElementById('dr-panel');
      if (p && p.parentNode !== document.body) {
        document.body.appendChild(p);
        if (!p.classList.contains('dr-collapsed') && window.dgDice && window.dgDice._toggle) window.dgDice._toggle();
      }
    } else {
      root.hidden = false;
      document.documentElement.classList.add('dg-fn-host');
    }
  }

  /* ── Field ID: the Agent's agency, from their workplace ── */
  // The agencies with a card on file: assets/agencies.js (loaded with
  // the card templates, below).
  var DG_AGENCY = { code: 'DG', name: 'Delta Green — Directorate', title: 'Agent', dg: true };
  function agencyFor(text) {
    return (window.dgAgencies && window.dgAgencies.match(text)) || DG_AGENCY;
  }
  function agentAgency() {
    var bio = (data.state && data.state.bio) || {};
    var brief = data.brief || {};
    return agencyFor(brief.cover_agency || bio.employer || brief.employer || '');
  }
  // The Agent's cover credential, drawn with the Field IDs tab's own
  // per-agency, per-era templates: the agency from the cover workplace
  // (else the Program's own card), the Agent's era, name, code and photo.
  function cardEra() {
    var b = data.brief || {};
    var k = function (e) { var m = String(e || '').toLowerCase().match(/(?:19|20)?(\d0s)/); return m ? m[1] : ''; };
    var order = [];
    try { order = Array.isArray(b.active_eras) ? b.active_eras : JSON.parse(b.active_eras || '[]'); } catch (e) { order = [b.active_eras]; }
    return k(b.campaign_era) || k((order || [])[0]) || '20s';
  }
  function idCardTemplate(C) {
    var ag = agentAgency(), era = cardEra();
    var key = ag.dg ? 'DG' : ag.code;
    var tmpl = null;
    [era, '20s', '10s', '00s', '90s'].some(function (e) { tmpl = C.template(key, e); return !!tmpl; });
    // No Program credentials existed in the 90s; the card shown is the
    // Program's own later one.
    if (!tmpl || tmpl.is_no_card) tmpl = C.template('DG', '10s');
    return tmpl;
  }
  function idCardPhoto(a, done) {
    var f = faceUrl(a);
    if (!f) return '';
    if (/^(https?:|data:)/.test(f)) return f;
    var m = String(f).match(/^gdrive:(.+)$/);
    if (!m) return '';
    if (imgCache[m[1]]) return imgCache[m[1]];
    var probe = document.createElement('div');
    setImage(probe, f);
    var tries = 0, t = setInterval(function () {
      if (imgCache[m[1]] || ++tries > 40) { clearInterval(t); if (imgCache[m[1]]) done(); }
    }, 250);
    return '';
  }
  /* ── The wallet (v3.9.0): the Agent's forged cards (wallets/{code},
     the Fabricator's), private to that Agent. The card on top is the one
     carried: the pocket shows it, ‹ › on the pocket or the page flips. ── */
  var wallet = { code: '', cards: [], carried: 'auto', loading: false, stock: null };
  function walletList() { return ['auto'].concat((wallet.cards || []).map(function (c) { return c.id; })); }
  function walletAt() { var l = walletList(), i = l.indexOf(wallet.carried || 'auto'); return i < 0 ? 0 : i; }
  function walletCard(id) { return id === 'auto' ? null : (wallet.cards || []).filter(function (c) { return c.id === id; })[0] || null; }
  function loadWallet(force) {
    var a = currentAgent(), st = window.dgStore;
    if (!a || a.friendly || !st || !st.getWallet) { wallet = { code: '', cards: [], carried: 'auto', loading: false, stock: null }; return; }
    if (!force && (wallet.code === a.code || wallet.loading === a.code)) return;
    wallet.loading = a.code;
    st.getWallet(a.code).then(function (w) {
      if (!currentAgent() || currentAgent().code !== a.code) return;
      wallet = { code: a.code, cards: (w && w.cards) || [], carried: (w && w.carried) || 'auto', loading: false, stock: wallet.code === a.code ? wallet.stock : null };
      var needStock = wallet.cards.some(function (c) { return c.proto === 'office'; });
      var after = function () { renderWallet(); };
      if (needStock && st.idTemplates) st.idTemplates(a.code).then(function (m) { wallet.stock = m || {}; after(); }, after); else after();
    }, function () {
      // A failed read: this Agent's wallet with no cards shown (never the
      // previous Agent's, which a flip used to save over this one's).
      if (!currentAgent() || currentAgent().code !== a.code) return;
      wallet = { code: a.code, cards: [], carried: 'auto', loading: false, stock: null };
      renderWallet();
    });
  }
  var walletSaveT = null;
  function flipWallet(dir) {
    var l = walletList();
    if (l.length < 2) return;
    wallet.carried = l[(walletAt() + dir + l.length) % l.length];
    renderWallet(dir);
    clearTimeout(walletSaveT);
    // Only which card is carried: the cards themselves are never written from here.
    var code = wallet.code, snap = { carried: wallet.carried };
    walletSaveT = setTimeout(function () { if (window.dgStore && window.dgStore.saveWallet) window.dgStore.saveWallet(code, snap, { carriedOnly: true }).catch(function () {}); }, 600);
  }
  function renderWalletCount() {
    var n = walletList().length, mine = wallet.code && currentAgent() && wallet.code === currentAgent().code;
    slot('wal-flip').hidden = !mine || n < 2; slot('biz-behind').hidden = !mine || n < 2;
    if (mine && n > 1) slot('wal-count').textContent = (walletAt() + 1) + ' of ' + n;
  }
  function renderWallet(dir) {
    var n = walletList().length, many = n > 1;
    slot('wal-flip').hidden = !many; slot('biz-behind').hidden = !many;
    if (many) slot('wal-count').textContent = (walletAt() + 1) + ' of ' + n;
    drawIdCard(slot('card-biz'), 1);
    var c = root.querySelector('[data-fn-idc]');
    if (c) { drawIdCard(c, 1.25, 340); drawPageWallet(); }
    if (dir) [slot('card-biz'), c].forEach(function (el) { if (!el) return; el.classList.remove('fn-flip-in-l', 'fn-flip-in-r'); void el.offsetWidth; el.classList.add(dir > 0 ? 'fn-flip-in-r' : 'fn-flip-in-l'); });
  }
  // The Field ID page: the arrows under the card and the corners of the
  // other cards behind it.
  function drawPageWallet() {
    var stage = root.querySelector('.fn-idc-stage'), bar = root.querySelector('[data-fn-walbar]');
    if (!stage || !bar) return;
    var n = walletList().length;
    bar.hidden = n < 2;
    bar.querySelector('[data-fn-walcount]').textContent = (walletAt() + 1) + ' of ' + n;
    stage.classList.toggle('fn-idc-stack', n > 1);
    stage.setAttribute('data-behind', String(Math.min(2, n - 1)));
  }
  window.addEventListener('dg-wallet-changed', function () { loadWallet(true); });
  var forgePromise = null;
  function ensureForge() {
    if (window.dgForge) return Promise.resolve(window.dgForge);
    if (!forgePromise) forgePromise = loadScriptOnce(url('assets/forge-cards.js'), function () { return !!window.dgForge; }).then(function () { return window.dgForge; }, function (e) { forgePromise = null; throw e; });
    return forgePromise;
  }
  // Fills `el` with the Agent's card on top, scaled to el's width.
  function drawIdCard(el, maxScale, maxH) {
    if (!el) return;
    var forged = walletCard(wallet.code && currentAgent() && wallet.code === currentAgent().code ? wallet.carried : 'auto');
    if (forged) {
      Promise.all([ensureIdCards(), ensureForge()]).then(function () {
        var a = currentAgent(), F = window.dgForge;
        var photo = idCardPhoto(a, function () { drawIdCard(el, maxScale, maxH); });
        el.innerHTML = '<div class="fn-idc-in">' + F.render(forged, { photo: photo, refUrl: function (f) { return (wallet.stock || {})[f] || ''; } }) + '</div>';
        el.setAttribute('data-template', 'forged_' + forged.proto + '_' + (forged.tpl || forged.layout || forged.agency || ''));
        fitIdCard(el, maxScale, maxH, F.size(forged));
      }, function () {});
      return;
    }
    ensureIdCards().then(function (C) {
      var a = currentAgent();
      var brief = data.brief || {};
      var ag = agentAgency();
      var tmpl = idCardTemplate(C);
      var codename = brief.codename || (a && a.codename) || '';
      var fields = {
        name: a ? agentName(a) : '',
        title: tmpl.is_dg ? (codename ? 'AGENT \u201C' + codename + '\u201D' : 'AGENT') : '',
        id_num: a && !a.friendly ? a.code : '',
        era: tmpl.era
      };
      var photo = idCardPhoto(a, function () { drawIdCard(el, maxScale, maxH); });
      el.innerHTML = '<div class="fn-idc-in">' + C.render(tmpl, fields, photo) + '</div>';
      el.setAttribute('data-template', (ag.dg ? 'DG' : ag.code) + '_' + tmpl.era);
      fitIdCard(el, maxScale, maxH);
    }, function () { /* offline: leave the pocket as it was */ });
  }
  function fitIdCard(el, maxScale, maxH, sz) {
    var inner = el.firstChild, card = inner.firstChild;
    var w = (sz && sz.w) || card.offsetWidth || 323, h = (sz && sz.h) || card.offsetHeight || 204;
    var k = Math.min(maxScale || 1, (el.clientWidth || w) / w, maxH ? maxH / h : Infinity);
    inner.style.width = w + 'px';
    // Centered across the width (a credential book is narrower than a
    // CR80 card); the pocket clips it to its own height, the page sizes
    // itself to the card.
    inner.style.transform = 'translateX(' + Math.max(0, Math.round(((el.clientWidth || w) - w * k) / 2)) + 'px) scale(' + k + ')';
    if (maxH) el.style.height = Math.round(h * k) + 'px';
  }
  function idCardLabel() {
    var ag = agentAgency();
    var era = cardEra();
    var t = window.dgFieldIdCards ? idCardTemplate(window.dgFieldIdCards) : null;
    var label = { '90s': '1990s', '00s': '2000s', '10s': '2010s', '20s': '2020s' };
    return (ag.dg ? 'Delta Green' : ag.code) + ' · ' + (label[t ? t.era : era] || era);
  }

  /* ── Chrome: the card holder, tabs, page head ── */
  var META = {
    agentfile: ['Delta Green — Agent Roster', 'Agent File'],
    fieldid: ['Cover Credential', 'Field ID'],
    req: ['Request for Materiel & Disbursement', 'Requisition'],
    dice: ['Percentile & Dice', 'Dice Roller'],
    notes: ['Your Tab', 'Notes'],
    calendar: ['Operation Time', 'Calendar'],
    evidence: ['Evidence Locker — Read Only', 'Evidences'],
    rules: ['Quick Lookup', 'Rules Reference'],
    settings: ['This Device', 'Settings']
  };
  function renderChrome() {
    var a = currentAgent();
    var name = agentName(a);
    slot('phone-name').textContent = name;
    slot('card-name').textContent = name;
    var brief = data.brief || {};
    slot('card-meta').textContent = a ? [a.code, (brief.codename || a.codename) ? '“' + (brief.codename || a.codename) + '”' : ''].filter(Boolean).join(' · ') : 'Pick your Agent in the Agent Hub';
    var ph = slot('card-photo');
    var f = faceUrl(a);
    if (f) { if (ph.getAttribute('data-src') !== f) { ph.setAttribute('data-src', f); ph.textContent = ''; setImage(ph, f); } }
    else { ph.removeAttribute('data-src'); ph.innerHTML = '<span>No photo</span>'; }
    loadWallet();
    drawIdCard(slot('card-biz'), 1);
    renderWalletCount();
    var list = myAgents(), i = a ? list.map(function (x) { return x.code; }).indexOf(a.code) : -1, many = list.length > 1 && i >= 0;
    slot('flip').hidden = !many; slot('phone-flip').hidden = !many; slot('card-behind').hidden = !many;
    if (many) slot('flip-count').textContent = slot('phone-flip-count').textContent = (i + 1) + ' of ' + list.length;
  }
  // This player's Agents, in a steady order (by name), for ‹ n of N ›.
  // The roster holds only the Cover Identity's Agents (a lookup replaces it).
  function myAgents() {
    if (friendlyActive()) return [];
    var r = roster();
    return Object.keys(r).map(function (k) { return r[k]; }).filter(function (x) { return x && x.code; })
      .sort(function (x, y) { return String(x.char_name || x.code).localeCompare(String(y.char_name || y.code)); });
  }
  // The next or previous Agent's card slides into the pocket, and every
  // notebook page turns to them (the same key the Dice Roller follows).
  function flipAgent(dir) {
    var list = myAgents(), a = currentAgent();
    if (list.length < 2 || !a) return;
    var i = list.map(function (x) { return x.code; }).indexOf(a.code);
    var next = list[(i + dir + list.length) % list.length];
    var card = root.querySelector('.fn-slot[data-view="agentfile"] .fn-card-photo');
    if (card && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      card.classList.remove('fn-flip-in-l', 'fn-flip-in-r'); void card.offsetWidth;
      card.classList.add(dir > 0 ? 'fn-flip-in-r' : 'fn-flip-in-l');
    }
    lsSet(CLOUD_CODE_KEY, next.code);
    try { window.dispatchEvent(new CustomEvent('dg-cloud-code-set', { detail: { code: next.code } })); } catch (e) { /* old engine */ }
    renderChrome();
    refresh();
  }
  // Agent Hub opening an Agent's folder makes them the notebook's Agent
  // too (v3.9.2): the notebook used to keep the last one it had.
  function useAgent(code) {
    code = String(code || '').trim().toUpperCase();
    var a = currentAgent();
    if (!code || (a && !a.friendly && a.code === code)) return;
    lsSet(CLOUD_CODE_KEY, code);
    try { window.dispatchEvent(new CustomEvent('dg-cloud-code-set', { detail: { code: code } })); } catch (e) { /* old engine */ }
    renderChrome();
    refresh();
  }
  // A swipe on the Field ID page's card flips the wallet.
  function wireWalletSwipe(el) {
    if (!el || el._walSwipe) return;
    el._walSwipe = true;
    var x0 = null, y0 = 0;
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && walletList().length > 1) flipWallet(dx < 0 ? 1 : -1);
    });
  }
  // A swipe on the Agent File card flips too.
  function wireFlipSwipe() {
    var sl = root.querySelector('.fn-slot[data-view="agentfile"]');
    if (!sl) return;
    var x0 = null, y0 = 0;
    sl.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    sl.addEventListener('touchend', function (e) {
      if (x0 == null) return;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && myAgents().length > 1) { e.preventDefault(); flipAgent(dx < 0 ? 1 : -1); }
    });
  }
  function renderHead(view, metaText) {
    var m = META[view] || ['', ''];
    slot('kicker').textContent = m[0];
    slot('title').textContent = m[1];
    slot('meta').textContent = metaText || '';
    Array.prototype.forEach.call(root.querySelectorAll('.fn-slot,.fn-tab:not(.fn-tab-split)'), function (b) {
      b.classList.toggle('fn-active', b.getAttribute('data-view') === view);
    });
  }

  /* ── Page router ── */
  var PERSISTENT = { dice: 'dice', req: 'embed-req' };
  // Which view takes both pages on a desktop: Notes (unless folded to
  // quick notes) and the Field ID Fabricator.
  function spreadKind(view) {
    if (narrow()) return '';
    if (splitOn() && view === 'notes') return ''; // Split: Notes on the right page
    if (view === 'notes' && state.notesMode === 'spread') return 'notes';
    if (view === 'fieldid' && state.fieldIdMode === 'fab') return 'fab';
    if (view === 'mat' && !splitOn()) return 'mat';   // the mat across both pages
    if (view === 'evidence' && !splitOn() && evView() === 'board') return 'board';   // the murder board too
    return '';
  }
  // The combat mat (2026-11-17): the Cell's mat, live and read-only, drawn
  // by the Handler in A-Cell (assets/acell-mat.js). Unsubscribed when the
  // page changes.
  var matView = null;
  function pageMat(body) {
    var a = needAgent(body, 'The mat');
    if (!a) return;
    loadingThen(body, function () {
      if (cellUnknown(body, a)) return;
      var cellId = cellIdFor(a);
      // Not in a Cell: there's no mat to watch (the Handler draws a Cell's).
      if (/^solo:/.test(cellId)) {
        body.innerHTML = '<p class="fn-p">' + esc(agentName(a)) + ' isn\'t in a Cell yet, so there\'s no mat to show. Ask the Handler to add ' + esc(agentName(a)) + ' to the Cell you\'re playing with.</p>';
        return;
      }
      var cellName = (data.cell && data.cell.name) || '';
      body.innerHTML = '<p class="fn-muted">Unrolling the mat…</p>';
      if (!document.querySelector('link[data-dg-mat]')) {
        var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url('assets/acell-mat.css'); l.setAttribute('data-dg-mat', '1'); document.head.appendChild(l);
      }
      window.dgStore.signInAgent(a.code).then(function () {
        return loadScriptOnce(url('assets/acell-mat.js'), function () { return !!window.dgMat; });
      }).then(function () {
        if (!state.open || state.view !== 'mat') return;
        if (matView) matView.destroy();
        body.innerHTML = '<div class="fn-mat"></div>';
        matView = window.dgMat.view(body.firstChild, { cellId: cellId, code: a.code, cellName: cellName });
      }).catch(function (e) {
        body.innerHTML = '<p class="fn-p">The mat could not be opened: ' + esc((e && e.message) || e) + '</p>';
      });
    });
  }

  /* ── The operation clock (2027-01-02, assets/op-clock.js): the Cell's
     operation whose clock the Handler has on, as far as they allow -- a
     chip over every page and the Calendar tab (hidden otherwise). ── */
  var clk = { cell: null, off: null, pub: null, opName: '', opId: '', month: 0, tick: 0, mine: [], offMine: null, code: '' };
  // The Agent's own events and the Cell's shared ones (2027-01-03): read once
  // the Agent is signed in (the rules check who they are).
  function clockMine(f, cellId, opId) {
    var a = currentAgent();
    if (clk.offMine) { clk.offMine(); clk.offMine = null; }
    clk.mine = []; clk.code = '';
    if (!opId || !a || a.friendly || !window.dgStore || !window.dgStore.signInAgent) return;
    var code = a.code;
    window.dgStore.signInAgent(code).then(function () {
      if (clk.cell !== cellId || clk.opId !== opId) return;
      clk.code = code;
      clk.offMine = window.dgOpClock.watchAgentEvents(f, cellId, opId, code, function (list) { clk.mine = list; clockPaint(); });
      clockPaint();
    }).catch(function () { /* not signed in: only the Handler's events */ });
  }
  function clockWatch() {
    var a = currentAgent(), cellId = a && data.ready ? cellIdFor(a) : '';
    if (!cellId || /^solo:/.test(cellId)) cellId = '';
    if (cellId === clk.cell) return;
    if (clk.off) { clk.off(); clk.off = null; }
    if (clk.offMine) { clk.offMine(); clk.offMine = null; }
    clk.cell = cellId; clk.pub = null; clk.month = 0; clk.opId = ''; clk.mine = [];
    clockPaint();
    if (!cellId) return;
    loadScriptOnce(url('assets/op-clock.js'), function () { return !!window.dgOpClock; }).then(function () { return fb(); }).then(function (f) {
      if (clk.cell !== cellId) return;
      try {
        clk.off = f.firestore().collection('operations').where('cell_id', '==', cellId).onSnapshot(function (snap) {
          var ops = [];
          snap.forEach(function (d) { ops.push(Object.assign({ operation_id: d.id }, d.data() || {})); });
          var o = window.dgOpClock.pick(ops);
          clk.pub = o ? o.clock : null; clk.opName = o ? (o.name || '') : '';
          var oid = o ? o.operation_id : '';
          if (oid !== clk.opId) { clk.opId = oid; clockMine(f, cellId, oid); }
          clockPaint();
        }, function () { /* no clock shown */ });
      } catch (e) { /* no live reads here: no clock */ }
    }).catch(function () {});
  }
  function clockPaint() {
    var C = window.dgOpClock, on = !!(C && clk.pub && clk.pub.on), el = root ? slot('clock') : null;
    if (el) { var h = on ? C.chipHtml(clk.pub) : ''; el.innerHTML = h; el.hidden = !h || state.view === 'calendar'; }
    var tab = root ? root.querySelector('.fn-tab[data-view="calendar"]') : null;
    if (tab) tab.hidden = !on;
    if (state.open && state.view === 'calendar') { var b = slot('body'); if (b && b.hasAttribute('data-oc-on')) drawCalendar(b); }
    clearInterval(clk.tick);
    if (on && clk.pub.running) clk.tick = setInterval(clockPaint, 30000);
  }
  function drawCalendar(body) {
    var C = window.dgOpClock;
    body.setAttribute('data-oc-on', '1');
    if (!C || !clk.pub || !clk.pub.on) { body.innerHTML = '<p class="fn-muted">No operation clock is running for your Cell.</p>'; return; }
    body.innerHTML = C.pageHtml(clk.pub, clk.opName, clk.month, clk.mine, clk.code);
  }
  function pageCalendar(body) {
    drawCalendar(body);
    body.onclick = function (e) {
      var nav = e.target.closest('[data-oc-month]'), C = window.dgOpClock;
      // + My event, ✎ on one of the Agent's own (2027-01-03).
      if (C && clk.pub && clk.code && (e.target.closest('[data-oc-anew]') || e.target.closest('[data-oc-aedit]'))) {
        var row = e.target.closest('[data-oc-aid]'), old = row ? clk.mine.filter(function (x) { return x.id === row.getAttribute('data-oc-aid'); })[0] : null;
        var who = currentAgent(), cellId = clk.cell, opId = clk.opId;
        fb().then(function (f) {
          C.askEvent({
            heading: old ? 'Your event' : 'My event', id: old ? old.id : '', title: old ? old.title : '', at: old ? old.at : C.current(clk.pub), allDay: old ? old.allDay : false, priv: old ? old.priv : true,
            onSave: function (ev) { return C.saveAgentEvent(f, cellId, Object.assign({}, old || {}, ev, { op: opId, by: clk.code, name: agentName(who) })); },
            onRemove: old ? function () { return C.removeAgentEvent(f, cellId, old.id); } : null
          });
        });
        return;
      }
      if (!nav || !C || !clk.pub) return;
      var d = new Date(clk.month || C.current(clk.pub));
      clk.month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + +nav.getAttribute('data-oc-month'), 1);
      drawCalendar(body);
    };
  }

  function render() {
    if (matView && state.view !== 'mat') { matView.destroy(); matView = null; }
    try { clockWatch(); } catch (e) { /* the clock is extra */ }
    if (boardView) { boardView.destroy(); boardView = null; }
    if (!state.open) return;
    if (splitOn() && state.view === 'agentfile') state.view = state.splitView;
    var view = state.view;
    var book = root.querySelector('.fn-book');
    var kind = spreadKind(view);
    var spread = !!kind;
    var split = splitOn() && !spread;
    book.classList.toggle('fn-spreading', spread);
    book.classList.toggle('fn-split', split);
    slot('spread').hidden = !spread;
    slot('split-left').hidden = !split;
    var sb = root.querySelector('.fn-tab-split');
    if (sb) { sb.classList.toggle('fn-active', state.split); sb.setAttribute('aria-pressed', String(state.split)); }
    var persistentSlot = PERSISTENT[view] || (view === 'fieldid' && state.fieldIdMode === 'fab' && !spread ? 'embed-fab' : null) ||
      (split && view === 'notes' ? 'embed-notes' : null);
    ['dice', 'embed-req', 'embed-fab', 'embed-notes'].forEach(function (s) { slot(s).hidden = s !== persistentSlot; });
    slot('body').hidden = !!persistentSlot;
    renderHead(view, '');
    if (split) renderSplitLeft();
    if (persistentSlot === 'embed-notes') { pageNotesPage(slot('embed-notes')); return; }
    var body = slot('body');
    if (!persistentSlot) { body.innerHTML = ''; body.scrollTop = 0; body.onclick = null; body.removeAttribute('data-oc-on'); }
    clockPaint();
    if (kind === 'notes') { pageNotesSpread(); return; }
    if (kind === 'mat') { var sp = slot('spread'); sp.innerHTML = '<div class="fn-mat-spread"></div>'; pageMat(sp.firstChild); return; }
    if (kind === 'board') { var sb2 = slot('spread'); sb2.innerHTML = '<div class="fn-board-spread"></div>'; pageEvidence(sb2.firstChild); return; }
    if (kind === 'fab' || persistentSlot === 'embed-fab') { pageFabricator(spread ? slot('spread') : slot('embed-fab'), spread); return; }
    var fn = {
      agentfile: pageAgentFile, fieldid: pageFieldId, req: pageRequisition, dice: pageDice,
      notes: pageQuickNotes, evidence: pageEvidence, mat: pageMat, calendar: pageCalendar, rules: pageRules, settings: pageSettings
    }[view];
    if (fn) fn(body);
  }

  function needAgent(body, what) {
    var a = currentAgent();
    if (a && !a.friendly) return a;
    body.innerHTML = '<p class="fn-p">' + (a && a.friendly
      ? esc(what) + ' belongs to a campaign Agent. Friendly pregens don\'t have one.'
      : 'No Agent on this device yet. ' + esc(what) + ' opens once you pick your Agent in the Agent Hub.') + '</p>' +
      '<div class="fn-actions"><button type="button" class="fn-btn fn-red" data-go="hub">Open Agent Hub</button></div>';
    body.querySelector('[data-go="hub"]').addEventListener('click', function () { navigate(url('agent-hub.html')); });
    return null;
  }
  function loadingThen(body, fn) {
    if (data.code && !data.ready) {
      body.innerHTML = '<p class="fn-muted">Pulling the file…</p>';
      var view = state.view;
      data.loading.then(function () { if (state.open && state.view === view) render(); });
      return;
    }
    if (data.code && !data.char && !data.brief) {
      body.innerHTML = '<p class="fn-p">Couldn\'t pull this Agent\'s file just now — check the connection.</p>' +
        '<div class="fn-actions"><button type="button" class="fn-btn fn-red" data-go="retry">Try again</button></div>';
      body.querySelector('[data-go="retry"]').addEventListener('click', function () { refresh(); render(); });
      return;
    }
    fn();
  }
  function cellOps() {
    return data.ops.filter(function (o) { return data.cell && (!o.cell_id || o.cell_id === data.cell.cell_id); })
      .sort(function (x, y) { return Number(y.created_at || 0) - Number(x.created_at || 0); });
  }
  function activeOp(ops) { return ops.filter(function (o) { return o.active === true; })[0] || ops[0] || null; }

  /* ── Agent File: the character sheet (assets/agent-paper.js) ── */
  // Split: the same file on the left page, drawn again only when the
  // Agent or their loaded record changes (the paper follows itself live).
  function renderSplitLeft() {
    var sb = slot('split-body'), a = currentAgent();
    slot('split-meta').textContent = a ? a.code : '';
    var key = (a ? a.code : '') + '|' + (data.ready ? 1 : 0) + '|' + ((data.char && data.char.updated_at) || '') + '|' + (data.members || []).length;
    if (sb._fnKey === key && sb.querySelector('.as-paper, .fn-p, .fn-muted')) return;
    sb._fnKey = key;
    pageAgentFile(sb, true);
  }
  function pageAgentFile(body, left) {
    var a = needAgent(body, 'The Agent File');
    if (!a) return;
    if (!left) renderHead('agentfile', a.code);
    loadingThen(body, function () {
      if (!(body._ap && body._ap.session && body._ap.session.code === a.code && body.querySelector('.as-paper'))) body.innerHTML = '<p class="fn-muted">Opening the file…</p>';
      ensureSheetLib().then(function (AS) {
        if (!state.open || (left ? !splitOn() : state.view !== 'agentfile')) return;
        var brief = data.brief || {};
        var ops = cellOps(), act = activeOp(ops);
        var opsHtml = data.cell ? '<div class="as-ops"><div class="as-sec-hd">Operations</div>' + (ops.length ? ops.map(function (o) {
          var on = act && o.operation_id === act.operation_id;
          return '<div class="as-op' + (on ? ' as-op-active' : '') + '"><span>' + esc(o.name || o.operation_id) + '</span>' + (on ? '<span class="as-stamp">Active</span>' : '') + '</div>';
        }).join('') : '<p class="as-text as-k">None filed yet.</p>') + '</div>' : '';
        var f = faceUrl(a);
        window.dgAgentPaper.mount(body, {
          code: a.code, char: data.char, name: agentName(a), codename: brief.codename || a.codename || '', photo: f, brief: brief,
          photoHtml: AS.photoHtml('data-go="photo"'),
          onPhoto: function (el) {
            var ph = el.querySelector('[data-as-photo]');
            if (f && ph && !ph.querySelector('img')) { ph.classList.add('as-has-photo'); var holder = document.createElement('div'); holder.style.cssText = 'position:absolute;inset:0'; ph.appendChild(holder); setImage(holder, f); }
          },
          professionLabel: professionLabel, loadPhoto: setImage,
          physical: AS.physical(brief, ''), cellName: data.cell ? (data.cell.name || data.cell.cell_id) : '',
          members: data.members, opsHtml: opsHtml,
          incursion: AS.incursionText(data.char, data.state),
          incursionEmptyHtml: '<p class="as-text as-k">Not written yet.</p>',
          actionsHtml: '<button type="button" class="ap-btn ap-ghost" data-go="file">Whole Agent File ↗</button>',
          emptySheetHtml: '<p class="as-text as-k" style="margin-top:14px">No character sheet yet.</p><div class="ap-btns"><button type="button" class="ap-btn ap-red" data-go="recruit">Recruit ↗</button></div>'
        });
        if (!body._fnGo) {
          body._fnGo = true;
          body.addEventListener('click', function (e) {
            var g = e.target.closest('[data-go]');
            if (!g || !body.contains(g) || !g.closest('.as-paper')) return;
            var c = currentAgent(); if (!c) return;
            var w = g.getAttribute('data-go');
            if (w === 'file') navigate(url('agent-hub.html?code=' + encodeURIComponent(c.code)));
            else if (w === 'photo') navigate(url('agent-hub.html?code=' + encodeURIComponent(c.code) + '#photos'));
            else if (w === 'recruit') navigate(url('agent-hub.html?recruit=' + encodeURIComponent(c.code) + '#new'));
          });
        }
      }, function () { body.innerHTML = '<p class="fn-muted">Could not open the file — check the connection.</p>'; });
    });
  }

  /* ── Field ID: the business card for the Agent's agency ── */
  function pageFieldId(body) {
    var a = needAgent(body, 'The Field ID');
    if (!a) return;
    renderHead('fieldid', agentAgency().code);
    loadingThen(body, function () {
      var ag = agentAgency();
      body.innerHTML = '<div class="fn-idc-stage"><i class="fn-idc-back b1"></i><i class="fn-idc-back b2"></i><div class="fn-idc" data-fn-idc></div></div>' +
        '<div class="fn-idc-walbar" data-fn-walbar hidden><button type="button" data-fn="wal-prev" aria-label="Previous card">‹</button><span data-fn-walcount></span><button type="button" data-fn="wal-next" aria-label="Next card">›</button></div>' +
        '<p class="fn-p fn-idc-note" data-fn-idc-note></p>' +
        '<div class="fn-actions"><button type="button" class="fn-btn fn-red" data-go="fab">Make Field ID</button></div>';
      body.querySelector('[data-go="fab"]').addEventListener('click', function () { state.fieldIdMode = 'fab'; render(); });
      drawIdCard(body.querySelector('[data-fn-idc]'), 1.25, 340);
      drawPageWallet();
      wireWalletSwipe(body.querySelector('.fn-idc-stage'));
      ensureIdCards().then(function () {
        var n = body.querySelector('[data-fn-idc-note]');
        var f = walletCard(wallet.carried);
        if (n) n.textContent = f ? 'A forged card from your wallet. ‹ › flips to the next; the one on top is the one you carry.'
          : (ag.dg ? 'No agency on this Agent\'s file yet, so this is the Program\'s own card' : 'The ' + ag.name + ' credential for this Agent\'s era') + ' (' + idCardLabel() + '), from the Field IDs templates.';
      }, function () {});
    });
  }

  /* ── The Field ID Fabricator (field-id.html): both pages on a desktop,
     the page on a phone; starts on this Agent and their card ── */
  function pageFabricator(host, spread) {
    var a = currentAgent();
    if (!a || a.friendly) {
      host.innerHTML = '<div class="fn-spread-msg"></div>';
      needAgent(host.firstChild, 'The Field ID');
      return;
    }
    renderHead('fieldid', 'Fabricator');
    var ag = agentAgency();
    var src = url('field-id.html?embed=1&code=' + encodeURIComponent(a.code) +
      (ag.dg ? '' : '&agency=' + encodeURIComponent(ag.code)) + '&era=' + encodeURIComponent(cardEra()));
    var f = host.querySelector('iframe');
    if (!f || f.getAttribute('data-src') !== src) {
      host.innerHTML = '<button type="button" class="fn-btn fn-ink fn-small fn-spread-quick" data-fab="card" title="Or click the Field ID tab">Back to the card</button>';
      f = document.createElement('iframe');
      f.className = 'fn-embed';
      f.setAttribute('data-dg-embed', 'fieldid');
      f.setAttribute('data-src', src);
      f.title = 'Field ID Fabricator';
      f.src = src;
      host.appendChild(f);
      host.querySelector('[data-fab="card"]').addEventListener('click', function () { state.fieldIdMode = 'card'; render(); });
    }
  }

  /* ── Requisition: the full form, and it only lives here ── */
  function pageRequisition() {
    var host = slot('embed-req');
    var a = currentAgent();
    var code = a && !a.friendly ? a.code : '';
    var src = url('requisition.html?embed=1' + (code ? '&code=' + encodeURIComponent(code) : ''));
    renderHead('req', 'Program Manager');
    var f = host.querySelector('iframe');
    if (!f || f.getAttribute('data-src') !== src) {
      host.innerHTML = '';
      f = document.createElement('iframe');
      f.className = 'fn-embed';
      f.setAttribute('data-dg-embed', 'requisition');
      f.setAttribute('data-src', src);
      f.title = 'Requisition';
      f.src = src;
      host.appendChild(f);
    }
  }

  /* ── Notes: both pages (index + Evidence | editor); again = quick notes ── */
  function pageNotesSpread() {
    var host = slot('spread');
    var a = currentAgent();
    if (!a || a.friendly) {
      host.innerHTML = '<div class="fn-spread-msg"></div>';
      needAgent(host.firstChild, 'Notes');
      return;
    }
    ensureViewer();
    var src = url('notes/index.html?embed=spread&code=' + encodeURIComponent(a.code));
    var f = host.querySelector('iframe');
    if (!f || f.getAttribute('data-src') !== src) {
      host.innerHTML = '<button type="button" class="fn-btn fn-ink fn-small fn-spread-quick" data-spread="quick" title="Or click the Notes tab again">Quick notes</button>';
      f = document.createElement('iframe');
      f.className = 'fn-embed';
      f.setAttribute('data-dg-embed', 'notes');
      f.setAttribute('data-src', src);
      f.title = 'Player Notes';
      f.src = src;
      host.appendChild(f);
      host.querySelector('[data-spread="quick"]').addEventListener('click', function () { state.notesMode = 'quick'; render(); });
    }
  }

  // Split: Notes on the right page -- the Notes page itself (embed=notebook).
  function pageNotesPage(host) {
    var a = currentAgent();
    if (!a || a.friendly) { host.innerHTML = '<div class="fn-page-body"></div>'; needAgent(host.firstChild, 'Notes'); return; }
    ensureViewer();
    var src = url('notes/index.html?embed=notebook&code=' + encodeURIComponent(a.code));
    var f = host.querySelector('iframe');
    if (f && f.getAttribute('data-src') === src) return;
    host.innerHTML = '';
    f = document.createElement('iframe');
    f.className = 'fn-embed';
    f.setAttribute('data-dg-embed', 'notes');
    f.setAttribute('data-src', src);
    f.title = 'Player Notes';
    f.src = src;
    host.appendChild(f);
  }

  var TAG_TYPES = [{ id: 'npc', label: 'NPC' }, { id: 'location', label: 'Location' }, { id: 'clue', label: 'Clue' }];
  var quick = { tag: 'clue', shared: false, blocks: null, code: '', status: '' };
  function htmlToText(html) {
    var doc = new DOMParser().parseFromString('<div>' + String(html || '').replace(/<br\s*\/?>/gi, '\n') + '</div>', 'text/html');
    return doc.body.textContent || '';
  }
  function blockText(b) {
    var d = b.data || {};
    if (b.type === 'list') return (d.items || []).map(function (it) { return '• ' + htmlToText(typeof it === 'string' ? it : (it && it.content) || ''); }).join('\n');
    return htmlToText(d.text || '');
  }
  function pageQuickNotes(body) {
    var a = needAgent(body, 'Notes');
    if (!a) return;
    renderHead('notes', 'Quick capture');
    loadingThen(body, function () {
      if (cellUnknown(body, a)) return;
      var cellId = cellIdFor(a);
      body.innerHTML =
        '<textarea class="fn-input" rows="3" data-q="text" placeholder="New note — what did the table just find out?"></textarea>' +
        '<div class="fn-row" style="margin-top:10px">' + TAG_TYPES.map(function (t) {
          return '<button type="button" class="fn-chipbtn' + (quick.tag === t.id ? ' fn-on' : '') + '" data-type="' + t.id + '" data-q="tag">' + t.label + '</button>';
        }).join('') + '</div>' +
        '<div class="fn-row" style="margin-top:10px">' +
          '<button type="button" class="fn-chipbtn' + (quick.shared ? ' fn-on' : '') + '" data-q="shared">' + (quick.shared ? 'Shared with the Cell' : 'Private to you') + '</button>' +
          '<button type="button" class="fn-btn fn-red" style="flex:1" data-q="add">Add Note</button>' +
        '</div>' +
        '<div class="fn-q-status" data-q="status">' + esc(quick.status) + '</div>' +
        '<div class="fn-q-list" data-q="list"><p class="fn-muted">Loading your notes…</p></div>' +
        '<div class="fn-actions" style="margin-top:14px"><button type="button" class="fn-btn" style="flex:1;text-align:center" data-q="full">' + (narrow() ? 'Open Player Notes ↗' : 'Open the full notes') + '</button></div>';
      var ta = body.querySelector('[data-q="text"]');
      // One handler, replaced on each render: the page body is reused, and an
      // added listener per render made one tap act twice (Shared flipped on
      // and straight back off; a Settings toggle did nothing).
      body.onclick = function (e) {
        var b = e.target.closest('[data-q]');
        if (!b) return;
        var q = b.getAttribute('data-q');
        if (q === 'tag') { quick.tag = b.getAttribute('data-type'); Array.prototype.forEach.call(body.querySelectorAll('[data-q="tag"]'), function (x) { x.classList.toggle('fn-on', x === b); }); }
        else if (q === 'shared') { quick.shared = !quick.shared; b.classList.toggle('fn-on', quick.shared); b.textContent = quick.shared ? 'Shared with the Cell' : 'Private to you'; }
        else if (q === 'add') addQuickNote(a, cellId, ta, body);
        else if (q === 'full') {
          // Desktop: back to the two-page spread in place; phone: the page.
          if (!narrow()) { state.notesMode = 'spread'; render(); }
          else navigate(url('notes/index.html?code=' + encodeURIComponent(a.code)));
        }
      };
      loadQuickNotes(a, cellId, body);
    });
  }
  function notesCol(cellId) { return window.firebase.firestore().collection('cells').doc(cellId).collection('notes'); }
  function loadQuickNotes(a, cellId, body) {
    window.dgStore.signInAgent(a.code).then(function () {
      // Notes left under "no Cell" (#149) come back into the Cell first.
      return window.dgStore.adoptSoloNotes(a.code, cellId).catch(function () { return 0; });
    }).then(function () {
      return notesCol(cellId).where('agent_code', '==', a.code).get();
    }).then(function (snap) {
      var list = [];
      snap.forEach(function (doc) {
        var row = doc.data() || {};
        if (row.block_type === 'evidence_remark') return;
        var d; try { d = JSON.parse(row.text || '{}'); } catch (e) { d = { text: esc(row.text || '') }; }
        var tags; try { tags = typeof row.tags === 'string' ? JSON.parse(row.tags || '[]') : (row.tags || []); } catch (e) { tags = []; }
        list.push({ id: doc.id, type: row.block_type, data: d, shared: !!row.shared, tags: tags, sort_order: Number(row.sort_order) || 0, created_at: Number(row.created_at) || 0 });
      });
      quick.blocks = list;
      quick.code = a.code;
      renderQuickList(body);
    }).catch(function (err) {
      var el = body.querySelector('[data-q="list"]');
      if (el) el.innerHTML = '<p class="fn-muted">Could not load your notes — check the connection. (' + esc(err && (err.code || err.message) || err) + ')</p>';
    });
  }
  function renderQuickList(body) {
    var el = body.querySelector('[data-q="list"]');
    if (!el) return;
    var list = (quick.blocks || []).slice().sort(function (x, y) { return (y.created_at || 0) - (x.created_at || 0); });
    if (!list.length) { el.innerHTML = '<p class="fn-muted">Nothing written down yet.</p>'; return; }
    el.innerHTML = list.slice(0, 40).map(function (b) {
      var tag = (b.tags || [])[0];
      var when = b.created_at ? new Date(b.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
      return '<div class="fn-card-q"><div class="fn-card-head">' +
        (tag ? '<span class="fn-tag" data-type="' + esc(tag.type) + '">' + esc(tag.inline ? ((TAG_TYPES.filter(function (t) { return t.id === tag.type; })[0] || {}).label || tag.type) : (tag.label || tag.type)) + '</span>' : '') +
        (b.shared ? '<span class="fn-stamp fn-green">Shared</span>' : '') +
        (b.pending ? '<span class="fn-stamp fn-red">Unsynced</span>' : '') +
        '<span class="fn-card-date">' + esc(when) + '</span></div>' +
        '<div class="fn-card-body"' + (b.type === 'header' ? ' style="font-family:var(--fn-type);font-size:15px;color:#1c1608"' : '') + '>' + esc(blockText(b)) + '</div></div>';
    }).join('');
  }
  function addQuickNote(a, cellId, ta, body) {
    var text = String(ta.value || '').trim();
    if (!text) { ta.focus(); return; }
    var status = body.querySelector('[data-q="status"]');
    var now = Date.now();
    var blockId = 'blk_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    var tt = TAG_TYPES.filter(function (t) { return t.id === quick.tag; })[0];
    // A tagged Quick note is tagged the way the full notes tag words on the
    // page: the text sits in a dg-tag span and the tag is named by it, so it
    // lists (and stays) under the same name once it's added to the page.
    var tags = tt ? [{ type: tt.id, label: text.replace(/\s+/g, ' '), inline: true }] : [];
    var maxSort = (quick.blocks || []).reduce(function (m, b) { return Math.max(m, b.sort_order || 0); }, 0);
    var html = esc(text).replace(/\n/g, '<br>');
    var dataObj = { text: tt ? '<span class="dg-tag dg-tag-' + tt.id + '" data-tag="' + tt.id + '">' + html + '</span>' : html };
    var block = { id: blockId, type: 'paragraph', data: dataObj, shared: quick.shared, tags: tags, sort_order: maxSort + 1000, created_at: now, pending: true };
    quick.blocks = [block].concat(quick.blocks || []);
    ta.value = '';
    renderQuickList(body);
    if (status) status.textContent = 'Saving…';
    // Same document shape notes/notes.js writes (saveNoteBlockFirestore_),
    // so the note shows up in the full Player Notes on every device.
    window.dgStore.signInAgent(a.code).then(function () {
      return notesCol(cellId).doc(blockId).set({
        agent_code: a.code, block_type: 'paragraph', text: JSON.stringify(dataObj),
        shared: !!block.shared, sort_order: block.sort_order, created_at: now, updated_at: now,
        pinned: false, tags: JSON.stringify(tags),
        // Waits in the full notes' Quick notes list until "Add to page".
        quick: true
      });
    }).then(function () {
      block.pending = false;
      quick.status = 'Saved to your notes.';
      if (status) status.textContent = quick.status;
      renderQuickList(body);
    }).catch(function (err) {
      quick.status = 'Could not save — kept on screen only. (' + (err && (err.code || err.message) || err) + ')';
      if (status) status.textContent = quick.status;
      ta.value = text;
    });
  }

  /* ── Evidences, filtered by Operation and sorted (by date or title,
     remembered on this device -- the same key Agent Hub's list uses) ── */
  var EV_SORT_KEY = 'dg_evidence_sort';
  // List or Gallery, per device (the same key on Agent Hub and in Notes).
  var EV_VIEW_KEY = 'dg_evidence_view';
  // v3.36.0: Board, the Cell's murder board (assets/evidence-board.js) --
  // only here, so it's kept under the same key without the shared
  // List | Gallery reader knowing it (that reads it as List).
  function evView() { if (lsGet(EV_VIEW_KEY) === 'board') return 'board'; var G = window.dgEvidenceGallery; return G ? G.getView(EV_VIEW_KEY) : 'list'; }
  function evSwitchHtml() {
    var v = evView();
    return '<span class="dg-gv-switch" role="group" aria-label="View">' + [['list', 'List'], ['gallery', 'Gallery'], ['board', 'Board']].map(function (x) {
      return '<button type="button" data-gv-view="' + x[0] + '" aria-pressed="' + (v === x[0]) + '"' + (v === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>';
    }).join('') + '</span>';
  }
  var boardView = null;
  var EV_SORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['az', 'A → Z'], ['za', 'Z → A']];
  function evSort() { var v = lsGet(EV_SORT_KEY); return EV_SORTS.some(function (o) { return o[0] === v; }) ? v : 'new'; }
  function sortEvidence(list, how) {
    var t = function (h) { return String(h.title || '').toLowerCase(); }, d = function (h) { return Number(h.created_at || 0); };
    return list.slice().sort(function (x, y) {
      if (how === 'old') return d(x) - d(y);
      if (how === 'az') return t(x).localeCompare(t(y)) || d(y) - d(x);
      if (how === 'za') return t(y).localeCompare(t(x)) || d(y) - d(x);
      return d(y) - d(x);
    });
  }
  function pageEvidence(body) {
    var a = needAgent(body, 'Evidence');
    if (!a) return;
    loadingThen(body, function () {
      body.innerHTML = '<p class="fn-muted">Opening the locker…</p>';
      var cellsById = {}; data.cells.forEach(function (c) { cellsById[c.cell_id] = c; });
      var opsById = {}; data.ops.forEach(function (o) { opsById[o.operation_id] = o; });
      window.dgStore.signInAgent(a.code).then(function () {
        return Promise.all([
          window.firebase.firestore().collection('evidence').where('visible_to', 'array-contains-any', [a.code, 'ALL']).get(),
          window.dgStore.listHandoutNotes(a.code).catch(function () { return []; }),
          ensureViewer(),
          // Evidence text is formatted (headings, lists...): the renderer.
          loadScriptOnce(url('assets/evidence-md.js'), function () { return !!window.dgEvidenceMd; }).catch(function () {})
        ]);
      }).then(function (res) {
        if (!state.open || state.view !== 'evidence') return;
        var items = [];
        res[0].forEach(function (doc) { var d = doc.data() || {}; items.push(Object.assign({ evidence_id: doc.id }, d)); });
        items.sort(function (x, y) { return Number(y.created_at || 0) - Number(x.created_at || 0); });
        var notes = {}, ownTags = {}; res[1].forEach(function (n) { notes[n.handout_id] = n.note; ownTags[n.handout_id] = n.tags || []; });
        var T = window.dgEvidenceTags;
        function allTagNames() {
          var out = [];
          items.forEach(function (h) { out = out.concat(h.htags || [], ownTags[h.evidence_id] || []); });
          return out;
        }
        function drawTagFilter() {
          var wrap = body.querySelector('[data-ev-tagwrap]');
          if (!wrap || !T) return;
          var names = allTagNames();
          if (state.evTag && !T.uniq(names).some(function (t) { return t.toLowerCase() === state.evTag.toLowerCase(); })) state.evTag = '';
          wrap.innerHTML = names.length ? '<label>Tags</label>' + T.filterHtml(names, state.evTag) : '';
          T.setSuggestions(names);
        }
        renderHead('evidence', items.length + ' filed');
        var G = window.dgEvidenceGallery;
        if (!items.length) { body.innerHTML = '<p class="fn-muted">Nothing filed for this Agent yet.</p>'; return; }
        var opIds = [], hasUnfiled = false;
        items.forEach(function (h) { if (h.operation_id) { if (opIds.indexOf(h.operation_id) === -1) opIds.push(h.operation_id); } else hasUnfiled = true; });
        if (state.evOp && state.evOp !== 'UNFILED' && opIds.indexOf(state.evOp) === -1) state.evOp = '';
        var opName = function (id) { return (opsById[id] && opsById[id].name) || id; };
        body.innerHTML = '<div class="fn-filter"><label>Operation</label><select class="fn-select" data-ev-filter>' +
          '<option value="">All operations</option>' +
          opIds.map(function (id) { return '<option value="' + esc(id) + '"' + (state.evOp === id ? ' selected' : '') + '>' + esc(opName(id)) + '</option>'; }).join('') +
          (hasUnfiled ? '<option value="UNFILED"' + (state.evOp === 'UNFILED' ? ' selected' : '') + '>Unfiled</option>' : '') +
          '</select><label>Sort</label><select class="fn-select" data-ev-sort>' +
          EV_SORTS.map(function (o) { return '<option value="' + o[0] + '"' + (evSort() === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
          '</select><span class="fn-filter-tags" data-ev-tagwrap></span>' + (G ? '<label>View</label>' + evSwitchHtml() : '') + '</div><div data-ev-list></div>';
        function draw() {
          var shown = sortEvidence(items.filter(function (h) {
            return (!state.evOp || (state.evOp === 'UNFILED' ? !h.operation_id : h.operation_id === state.evOp)) &&
              (!T || T.matches(h.htags, ownTags[h.evidence_id], state.evTag));
          }), evSort());
          var list = body.querySelector('[data-ev-list]');
          if (boardView) { boardView.destroy(); boardView = null; }
          // Board (v3.36.0): one operation's -- the chosen one, or the newest's.
          if (evView() === 'board') {
            if (cellUnknown(list, a)) return;
            var op = state.evOp || (items[0] && items[0].operation_id) || 'UNFILED';
            if (!state.evOp) { state.evOp = op; var sel = body.querySelector('[data-ev-filter]'); if (sel) sel.value = op; }
            var forOp = items.filter(function (h) { return op === 'UNFILED' ? !h.operation_id : h.operation_id === op; });
            list.innerHTML = '<p class="fn-muted">Pinning up the board…</p>';
            loadScriptOnce(url('assets/evidence-board.js'), function () { return !!window.dgBoard; }).then(function () {
              return a.friendly ? null : window.dgStore.signInAgent(a.code);
            }).then(function () {
              if (!state.open || state.view !== 'evidence' || evView() !== 'board' || !list.isConnected) return;
              var names = {}; names[a.code] = agentName(a);
              (data.members || []).forEach(function (m) { names[m.code] = m.name || m.code; });
              list.innerHTML = '<div class="fn-board" style="height:520px;margin-top:8px"></div>';
              // The board fills the page under the filters, so its tools and tray stay on the page.
              var slotEl = list.closest('[data-fn-slot]') || body, hostEl = list.firstChild;
              var fitBoard = function () {
                if (!hostEl.isConnected) { window.removeEventListener('resize', fitBoard); return; }
                // On a phone the page runs under the notebook's tab bar: stop above it.
                var bottom = Math.min(slotEl.getBoundingClientRect().bottom, narrow() ? window.innerHeight - 64 : Infinity);
                var room = bottom - hostEl.getBoundingClientRect().top - 10;
                hostEl.style.height = Math.max(320, Math.min(room > 200 ? room : window.innerHeight * 0.7, 900)) + 'px';
              };
              fitBoard(); window.addEventListener('resize', fitBoard);
              boardView = window.dgBoard.mount(list.firstChild, {
                db: window.firebase.firestore(), cellId: cellIdFor(a), opId: op === 'UNFILED' ? '' : op, me: a.code, names: names,
                // The page's sign-in can be another Agent's by now (Agent Hub signs
                // it in as each Agent on the roster): every write signs in as this one.
                auth: a.friendly ? null : function () { return window.dgStore.signInAgent(a.code); },
                evidence: forOp.map(function (h) { return { id: h.evidence_id, title: h.title, body: h.body, photo: h.photo, released: true }; }),
                // This Agent's evidence from their other operations, to pin up here (shared with the Cell).
                others: items.filter(function (h) { return op === 'UNFILED' ? !!h.operation_id : h.operation_id !== op; })
                  .map(function (h) { return { id: h.evidence_id, title: h.title || '', body: h.body || '', photo: h.photo || '', op: h.operation_id || '' }; }),
                opName: function (id) { return opName(id); },
                onOpen: function (id) { if (G) G.setView(EV_VIEW_KEY, 'gallery'); state.evDetail = id; state.evFromBoard = true; render(); }
              });
            }, function (e) { list.innerHTML = '<p class="fn-p">The board could not be opened: ' + esc((e && e.message) || e) + '</p>'; });
            return;
          }
          // Gallery: the pinboard; a tap opens that one Evidence, with a
          // way back to the board.
          if (G && G.getView(EV_VIEW_KEY) === 'gallery') {
            var one = state.evDetail && shown.filter(function (h) { return h.evidence_id === state.evDetail; })[0];
            if (!one) {
              state.evDetail = ''; state.evFromBoard = false;
              list.innerHTML = shown.length ? G.html(shown.map(function (h) {
                var d = h.created_at ? new Date(Number(h.created_at)).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
                return { id: h.evidence_id, title: h.title, body: h.body, photo: h.photo, thumb: h.thumb_of === h.photo ? h.thumb : '', pages: h.pages, meta: (h.operation_id ? opName(h.operation_id) : 'Unfiled') + (d ? ' · ' + d : '') };
              })) : '<p class="fn-muted">Nothing filed under this Operation.</p>';
              Array.prototype.forEach.call(list.querySelectorAll('[data-gv-id]'), function (t) {
                t.addEventListener('click', function () { state.evDetail = t.getAttribute('data-gv-id'); draw(); body.scrollTop = 0; });
              });
              return;
            }
            shown = [one];
          }
          list.innerHTML = (state.evDetail && G && G.getView(EV_VIEW_KEY) === 'gallery' ? '<button type="button" class="fn-btn fn-small" data-ev-back>' + (state.evFromBoard ? '← Back to the board' : '← Back to the gallery') + '</button>' : '') +
            (shown.length ? shown.map(function (h) {
            var scope = h.cell_id ? ((cellsById[h.cell_id] && cellsById[h.cell_id].name) || h.cell_id) : 'All Cells';
            var when = h.created_at ? new Date(Number(h.created_at)).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
            return '<div class="fn-card-sheet"><div class="fn-card-head">' +
              '<span class="fn-stamp ' + (h.cell_id ? 'fn-red' : 'fn-green') + '">' + esc(scope) + '</span>' +
              '<span class="fn-tag" style="background:rgba(28,22,8,.08)">' + esc(h.operation_id ? opName(h.operation_id) : 'Unfiled') + '</span>' +
              '<span class="fn-card-date">' + esc(when ? 'Filed ' + when : '') + '</span></div>' +
              '<div class="fn-card-title">' + esc(h.title || 'Untitled') + '</div>' +
              (h.photo ? '<div data-ev-photo="' + esc(h.evidence_id) + '"></div>' : '') +
              '<div class="fn-card-body dg-md">' + (window.dgEvidenceMd ? window.dgEvidenceMd.render(h.body || '') : esc(h.body || '')) + '</div>' +
              (T ? T.rowHtml(h.evidence_id, h.htags, ownTags[h.evidence_id]) : '') +
              '<div class="fn-remark"><div class="fn-label" style="margin:0 0 5px">Your private remarks</div>' +
                '<textarea class="fn-input" rows="2" placeholder="Only you see these." data-ev="' + esc(h.evidence_id) + '">' + esc(notes[h.evidence_id] || '') + '</textarea>' +
                '<div class="fn-remark-status" data-ev-status="' + esc(h.evidence_id) + '"></div></div></div>';
          }).join('') : '<p class="fn-muted">Nothing filed under this Operation.</p>');
          if (T) T.bind(list, function (id) { return ownTags[id] || []; }, function (id, tags) {
            ownTags[id] = tags;
            drawTagFilter();
            return window.dgStore.saveHandoutTags(a.code, id, tags);
          });
          var back = list.querySelector('[data-ev-back]');
          // Opened from the board: back goes to the board (2026-12-08).
          if (back) back.addEventListener('click', function () {
            state.evDetail = '';
            if (state.evFromBoard) { state.evFromBoard = false; lsSet(EV_VIEW_KEY, 'board'); render(); return; }
            draw();
          });
          // A photo opens full-screen with its own zoom on a tap; a PDF
          // is a link Safari's PDF viewer opens. (Both used to be a bare
          // <img>: a PDF showed broken, a photo couldn't be enlarged.)
          var V = res[2];
          var pdfLink = function (src) {
            return '<a class="fn-btn fn-ink fn-small fn-ev-pdf" href="' + esc(V ? V.pdfHref(src) : src) + '" target="_blank" rel="noopener">Open PDF</a>';
          };
          var isPdf = function (src) { return V ? V.isPdf(src) : /^data:application\/pdf|\.pdf(\?|#|$)/i.test(String(src || '')); };
          shown.forEach(function (h) {
            if (!h.photo) return;
            var holder = list.querySelector('[data-ev-photo="' + h.evidence_id + '"]');
            if (!holder) return;
            // 2027-01-01: its first page (made in A-Cell) above the link, opening it too.
            if (isPdf(h.photo)) {
              var th = h.thumb && h.thumb_of === h.photo && window.dgEvidenceGallery ? '<a class="fn-ev-pdfth" href="' + esc(V ? V.pdfHref(h.photo) : h.photo) + '" target="_blank" rel="noopener" aria-label="Open the PDF">' + window.dgEvidenceGallery.pdfTile(h.thumb, h.pages) + '</a>' : '';
              holder.innerHTML = th + pdfLink(h.photo);
              return;
            }
            var box = document.createElement('div');
            holder.appendChild(box);
            var dress = function () {
              var img = box.querySelector('img');
              if (!img) return false;
              // A legacy Drive link only says it was a PDF once it resolves.
              if (isPdf(img.getAttribute('src'))) { box.innerHTML = pdfLink(img.getAttribute('src')); return true; }
              img.className = 'fn-ev-photo';
              box.className = 'fn-ev-zoom';
              box.setAttribute('role', 'button');
              box.setAttribute('tabindex', '0');
              box.setAttribute('aria-label', 'Enlarge: ' + (h.title || 'evidence photo'));
              if (!box.querySelector('.fn-ev-zoom-hint')) box.insertAdjacentHTML('beforeend', '<span class="fn-ev-zoom-hint">Tap to enlarge</span>');
              return true;
            };
            var mo = new MutationObserver(function () { if (dress()) mo.disconnect(); });
            mo.observe(box, { childList: true });
            setImage(box, h.photo);
            if (dress()) mo.disconnect();
            var openIt = function () {
              var img = box.querySelector('img');
              if (!img) return;
              ensureViewer().then(function (v) { if (v) v.open(img.getAttribute('src'), h.title || 'Evidence'); });
            };
            box.addEventListener('click', openIt);
            box.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(); } });
          });
          var timers = {};
          Array.prototype.forEach.call(list.querySelectorAll('textarea[data-ev]'), function (ta) {
            ta.addEventListener('input', function () {
              var id = ta.getAttribute('data-ev');
              notes[id] = ta.value;
              var st = list.querySelector('[data-ev-status="' + id + '"]');
              if (st) st.textContent = 'Unsaved…';
              clearTimeout(timers[id]);
              timers[id] = setTimeout(function () {
                window.dgStore.saveHandoutNote(a.code, id, ta.value).then(function () {
                  if (st) st.textContent = 'Saved.';
                }, function () { if (st) st.textContent = 'Could not save — check the connection.'; });
              }, 900);
            });
          });
        }
        body.querySelector('[data-ev-filter]').addEventListener('change', function (e) { state.evOp = e.target.value; state.evDetail = ''; draw(); });
        body.querySelector('.fn-filter').addEventListener('change', function (e) {
          if (!e.target.hasAttribute('data-et-filter')) return;
          state.evTag = e.target.value; state.evDetail = ''; draw();
        });
        drawTagFilter();
        Array.prototype.forEach.call(body.querySelectorAll('[data-gv-view]'), function (b) {
          b.addEventListener('click', function () {
            var was = evView(), v = b.getAttribute('data-gv-view');
            if (v === 'board') lsSet(EV_VIEW_KEY, 'board'); else G.setView(EV_VIEW_KEY, v);
            state.evDetail = ''; state.evFromBoard = false;
            if ((was === 'board') !== (v === 'board')) { render(); return; }
            Array.prototype.forEach.call(body.querySelectorAll('[data-gv-view]'), function (x) {
              var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on));
            });
            draw();
          });
        });
        body.querySelector('[data-ev-sort]').addEventListener('change', function (e) { lsSet(EV_SORT_KEY, e.target.value); draw(); });
        draw();
      }).catch(function (err) {
        body.innerHTML = '<p class="fn-muted">Could not open the locker — check the connection. (' + esc(err && (err.code || err.message) || err) + ')</p>';
      });
    });
  }

  /* ── Radio: a pager on the desk beside the notebook ── */
  var pagerTimer = null, pagerPick = '';
  function radioState() { return window.dgRadio ? window.dgRadio.state() : null; }
  function renderChip() {
    var s = radioState();
    Array.prototype.forEach.call(root.querySelectorAll('[data-fn="chip"]'), function (chip) {
      if (!s) { chip.hidden = true; return; }
      chip.hidden = false;
      chip.classList.toggle('fn-live', !!s.live);
      var label = !s.tuned ? 'Radio' : (s.resumeNeeded ? 'Tap for sound' : (s.live ? (s.muted ? 'Muted' : 'On air') : 'Waiting'));
      chip.innerHTML = '<span class="fn-chip-dot"></span>' + (s.tuned ? '<b>CH ' + esc(s.channel) + '</b> ' : '') + esc(label);
      chip.title = s.tuned && s.track ? 'Now playing: ' + s.track : 'Table Radio';
    });
    var ph = root.querySelector('.fn-ph-radio');
    if (ph) { ph.hidden = !s; ph.classList.toggle('fn-live', !!(s && s.live)); }
    if (s && s.channel) lsSet('dg_fn_last_channel', s.channel);
    updatePager();
  }
  function togglePager() { if (root.querySelector('#fn-pager').hidden) openPager(); else closePager(); }
  function closePager() {
    var p = root.querySelector('#fn-pager');
    if (!p || p.hidden) return;
    p.hidden = true;
    syncPagerTimer();
  }
  // The same radio device in two places: on the notebook's left page
  // (under the card pockets) and, with the notebook shut, popped up beside
  // the closed book from the radio chip.
  function pagerHtml(withClose) {
    var chans = window.dgRadio.channels;
    return '<div class="fn-pg-case">' +
        '<span class="fn-pg-screw fn-pg-s1"></span><span class="fn-pg-screw fn-pg-s2"></span><span class="fn-pg-screw fn-pg-s3"></span><span class="fn-pg-screw fn-pg-s4"></span>' +
        (withClose ? '<button type="button" class="fn-pg-x" data-p="x" aria-label="Put the radio away">×</button>' : '') +
        '<div class="fn-pg-screen"><div class="fn-pg-row"><b data-p="ch">CH —</b><span data-p="st"></span></div>' +
          '<div class="fn-pg-track" data-p="track"></div>' +
          '<div class="fn-pg-bar"><div class="fn-pg-fill" data-p="fill"></div></div><div class="fn-pg-time" data-p="time"></div></div>' +
        '<div class="fn-pg-controls">' +
          '<div class="fn-dial"><div class="fn-dial-ring"></div><div class="fn-dial-knob" data-p="knob"></div>' +
            chans.map(function (c, i) {
              var ang = (i * 360 / chans.length - 90) * Math.PI / 180;
              return '<button type="button" class="fn-dial-tick" data-ch="' + c + '" style="left:calc(50% + ' + (36 * Math.cos(ang)).toFixed(1) + 'px);top:calc(50% + ' + (36 * Math.sin(ang)).toFixed(1) + 'px)">' + c + '</button>';
            }).join('') +
          '</div>' +
          '<div class="fn-pg-keys">' +
            '<button type="button" class="fn-pg-key fn-pg-tune" data-p="tune">Tune In</button>' +
            '<button type="button" class="fn-pg-key" data-p="mute">Sound</button>' +
            '<label class="fn-pg-vol"><span>Vol</span><input type="range" min="0" max="100" step="1" data-p="vol" aria-label="Volume"></label>' +
            '<button type="button" class="fn-pg-key fn-pg-resume" data-p="resume" hidden>Tap for sound</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }
  function mountPager(el, withClose) {
    var r = window.dgRadio;
    if (!r || !el) return;
    if (!pagerPick) pagerPick = lsGet('dg_fn_last_channel') || r.channels[0];
    if (!el.querySelector('.fn-pg-case')) {
      el.innerHTML = pagerHtml(withClose);
      el.onclick = function (e) {
        var t = e.target.closest('[data-ch],[data-p]');
        if (!t || t.getAttribute('data-p') === 'vol') return;
        var s = r.state();
        if (t.hasAttribute('data-ch')) {
          pagerPick = t.getAttribute('data-ch');
          lsSet('dg_fn_last_channel', pagerPick);
          if (s.tuned) r.tune(pagerPick);
        } else {
          var k = t.getAttribute('data-p');
          if (k === 'x') { closePager(); return; }
          if (k === 'tune') { if (s.tuned) r.leave(); else { r.tune(pagerPick); if (r.state().muted) r.setMuted(false); } }
          else if (k === 'mute') r.setMuted(!s.muted);
          else if (k === 'resume') r.resume();
        }
        updatePager();
        renderChip();
      };
      el.querySelector('[data-p="vol"]').addEventListener('input', function (e) { r.setVolume(e.target.value); });
      // iOS Safari only shows :active (the keys' press) where a touch
      // listener exists.
      el.addEventListener('touchstart', function () {}, { passive: true });
    }
    updatePager();
    syncPagerTimer();
  }
  function openPager() {
    if (!window.dgRadio) return;
    hidePeek();
    var p = root.querySelector('#fn-pager');
    p.hidden = false;
    mountPager(p, true);
  }
  // On screen = has a box. Not offsetParent: that is null for the
  // position:fixed popup pager, which then never updated (no knob turn,
  // Tune In never became Leave) -- the whole radio on a phone.
  function livePagers() {
    return Array.prototype.filter.call(root.querySelectorAll('#fn-pager, [data-fn-slot="kit-radio"]'), function (p) {
      return !p.hidden && p.getClientRects().length > 0 && p.querySelector('.fn-pg-case');
    });
  }
  function syncPagerTimer() {
    var need = !root.querySelector('#fn-pager').hidden || (state.open && !state.suspended);
    if (need && !pagerTimer) pagerTimer = setInterval(updatePager, 1000);
    if (!need && pagerTimer) { clearInterval(pagerTimer); pagerTimer = null; }
  }
  function updatePager() {
    // The dice tin under it shows the last result, read off the roller.
    var lr = document.getElementById('dr-result-label'), last = slot('kit-dice-last');
    if (last) { var lt = lr && lr.textContent.trim(); if (last.textContent !== (lt || 'd4 – d100')) last.textContent = lt || 'd4 – d100'; }
    var s = radioState();
    if (!s) return;
    livePagers().forEach(function (p) { updatePagerEl(p, s); });
  }
  function updatePagerEl(p, s) {
    var q = function (k) { return p.querySelector('[data-p="' + k + '"]'); };
    var ch = s.tuned ? s.channel : pagerPick;
    var idx = window.dgRadio.channels.indexOf(ch);
    q('knob').style.transform = 'rotate(' + (Math.max(0, idx) * 360 / window.dgRadio.channels.length) + 'deg)';
    Array.prototype.forEach.call(p.querySelectorAll('[data-ch]'), function (b) { b.classList.toggle('fn-on', b.getAttribute('data-ch') === ch); });
    q('ch').textContent = 'CH ' + ch;
    q('st').textContent = !s.tuned ? 'Off' : (s.live ? (s.muted ? 'Muted' : 'On air') : (s.paused ? 'Paused' : 'Waiting'));
    q('track').textContent = s.tuned ? (s.track || '—') : '—';
    var pct = s.duration ? Math.max(0, Math.min(100, (s.elapsed / s.duration) * 100)) : 0;
    q('fill').style.width = pct + '%';
    q('time').textContent = s.duration ? s.formatTime(s.elapsed) + ' / ' + s.formatTime(s.duration) : '';
    q('tune').textContent = s.tuned ? 'Leave' : 'Tune In';
    q('tune').classList.toggle('fn-on', !!s.tuned);
    q('mute').textContent = s.muted ? 'Muted' : 'Sound';
    q('mute').classList.toggle('fn-on', !s.muted);
    var vol = q('vol'); if (document.activeElement !== vol) vol.value = String(s.volume);
    q('resume').hidden = !s.resumeNeeded;
  }

  /* ── Roll slip: a roll started from the page itself (a skill tap on the
     sheet, Friendly's skill and weapon buttons) shows its result in a
     small card above the closed notebook -- no veil, so the next tap on
     the sheet still lands. The notebook itself only opens when asked. ── */
  var peekEl = null, peekTimer = null, peekHover = false;
  function onRollStart() {
    if (state.suspended) return;
    if (state.open) { if (state.view !== 'dice') show('dice'); return; }
    showPeek();
  }
  function showPeek() {
    var panel = document.getElementById('dr-panel');
    if (!panel) return;
    if (!peekEl) {
      peekEl = document.createElement('div');
      peekEl.id = 'fn-peek';
      peekEl.innerHTML = '<div class="fn-peek-head"><span>Dice Roller</span>' +
        '<button type="button" data-peek="open" title="Open the Dice page">Open</button>' +
        '<button type="button" data-peek="x" title="Close" aria-label="Close">×</button></div><div class="fn-peek-body"></div>';
      root.appendChild(peekEl);
      peekEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-peek]');
        if (!b) return;
        if (b.getAttribute('data-peek') === 'open') { hidePeek(); open('dice'); } else hidePeek();
      });
      peekEl.addEventListener('pointerenter', function () { peekHover = true; });
      peekEl.addEventListener('pointerleave', function () { peekHover = false; armPeekHide(); });
    }
    var body = peekEl.querySelector('.fn-peek-body');
    if (panel.parentNode !== body) body.appendChild(panel);
    if (panel.classList.contains('dr-collapsed') && window.dgDice && window.dgDice._toggle) window.dgDice._toggle();
    peekEl.hidden = false;
    armPeekHide();
  }
  function armPeekHide() {
    clearTimeout(peekTimer);
    peekTimer = setTimeout(function () { if (peekHover) armPeekHide(); else hidePeek(); }, 9000);
  }
  function hidePeek() {
    clearTimeout(peekTimer);
    if (peekEl) peekEl.hidden = true;
  }
  // A tap anywhere else on the page puts the slip away (same as the old
  // dice panel collapsing on a sheet tap). The tap that starts a roll
  // lands before the roll does, so it never hides its own result.
  function pagePointer(target) {
    if (!peekEl || peekEl.hidden) return;
    if (target && peekEl.contains(target)) return;
    hidePeek();
  }
  document.addEventListener('pointerdown', function (e) { pagePointer(e.target); }, true);
  /* ── Dice: the engine's own panel, moved onto this page ── */
  function pageDice() {
    hidePeek();
    var a = currentAgent();
    renderHead('dice', a ? agentName(a) : '');
    var host = slot('dice-host');
    var panel = document.getElementById('dr-panel');
    if (!panel) { host.innerHTML = '<p class="fn-muted" style="color:#c8c1a8;padding:10px">The dice roller isn\'t available on this page.</p>'; return; }
    if (panel.parentNode !== host) { host.innerHTML = ''; host.appendChild(panel); }
    if (panel.classList.contains('dr-collapsed') && window.dgDice && window.dgDice._toggle) window.dgDice._toggle();
  }
  /* ── Rules: the Rules Reference page itself, read inline ── */
  var rules = { loading: null, sections: null, q: '', reading: null, open: {} };
  function loadRules() {
    if (rules.loading) return rules.loading;
    rules.loading = fetch(url('rules-reference.html'), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      rules.sections = Array.prototype.map.call(doc.querySelectorAll('section.ref-section'), function (sec) {
        var h2 = sec.querySelector('h2');
        var blocks = Array.prototype.map.call(sec.querySelectorAll('.ref-block'), function (b, i) {
          var h3 = b.querySelector('h3');
          return { i: i, h: h3 ? h3.textContent.trim() : (h2 ? h2.textContent.trim() : ''), html: b.innerHTML, text: b.textContent.toLowerCase() };
        });
        return { id: sec.id, h: h2 ? h2.textContent.trim() : sec.id, blocks: blocks, html: sec.innerHTML };
      });
      return rules.sections;
    }).catch(function (err) { rules.loading = null; throw err; });
    return rules.loading;
  }
  // The five tenets again, as the oath at the head of the Rules -- the
  // same text as the new-Agent clearance briefing (ORDERS_TEXT below).
  // Top of the Rules: the Program's standing priorities (Tradecraft, in
  // our own words). The Oath itself is taken when an Agent is filed:
  // after creation, and on every save from Edit mode (oath() below).
  var MISSION = [
    ['First priority:', 'stop the incursion.'],
    ['Second:', 'bury what was seen. Cover stories, misdirection and disinformation, until no one believes it happened.'],
    ['Third:', 'hide the Program\'s hand; secure or destroy the evidence.'],
    ['Fourth:', 'secure samples, documents and technology for collection.'],
    ['Fifth:', 'save lives — as many as you can.']
  ];
  function missionHtml() {
    return '<div class="fn-oath fn-mission"><div class="fn-oath-k">The Mission &amp; Standing Orders</div><ol>' +
      MISSION.map(function (m) { return '<li><b>' + esc(m[0]) + '</b> ' + esc(m[1]) + '</li>'; }).join('') + '</ol></div>';
  }
  function pageRules(body) {
    renderHead('rules', '');
    body.innerHTML = '<p class="fn-muted">Opening the reference…</p>';
    loadRules().then(function (secs) {
      if (!state.open || state.view !== 'rules') return;
      renderHead('rules', secs.length + ' sections');
      if (rules.reading) { renderRuleRead(body); return; }
      body.innerHTML = missionHtml() +
        '<input class="fn-input fn-search" type="search" data-r="q" placeholder="Search the rules" value="' + esc(rules.q) + '">' +
        '<div data-r="list"></div>';
      var qi = body.querySelector('[data-r="q"]');
      qi.addEventListener('input', function () { rules.q = qi.value; renderRuleList(body); });
      body.querySelector('[data-r="list"]').addEventListener('click', function (e) {
        var tog = e.target.closest('[data-toggle]');
        if (tog) { var id = tog.getAttribute('data-toggle'); rules.open[id] = !rules.open[id]; renderRuleList(body); return; }
        var b = e.target.closest('[data-sec]');
        if (!b) return;
        rules.reading = { sec: b.getAttribute('data-sec'), block: b.hasAttribute('data-block') ? Number(b.getAttribute('data-block')) : null };
        renderRuleRead(body);
      });
      renderRuleList(body);
    }).catch(function () {
      body.innerHTML = '<p class="fn-muted">Could not open the Rules Reference — check the connection.</p>';
    });
  }
  function renderRuleList(body) {
    var list = body.querySelector('[data-r="list"]');
    var q = rules.q.trim().toLowerCase();
    var html = rules.sections.map(function (s) {
      var secHit = !q || s.h.toLowerCase().indexOf(q) !== -1;
      var blocks = s.blocks.filter(function (b) { return secHit || b.h.toLowerCase().indexOf(q) !== -1 || b.text.indexOf(q) !== -1; });
      if (!secHit && !blocks.length) return '';
      var isOpen = q ? true : !!rules.open[s.id];
      return '<div class="fn-rule' + (isOpen ? ' fn-open' : '') + '">' +
        '<button type="button" class="fn-rule-h" data-toggle="' + esc(s.id) + '"><span>' + esc(s.h) + '</span><span class="fn-rule-n">' + blocks.length + '</span></button>' +
        (isOpen ? '<ul class="fn-rule-subs">' + blocks.map(function (b) {
          return '<li><button type="button" data-sec="' + esc(s.id) + '" data-block="' + b.i + '">' + esc(b.h) + '</button></li>';
        }).join('') + '</ul>' : '') + '</div>';
    }).join('');
    list.innerHTML = html || '<p class="fn-muted">No section matches that.</p>';
  }
  function renderRuleRead(body) {
    var s = rules.sections.filter(function (x) { return x.id === rules.reading.sec; })[0];
    if (!s) { rules.reading = null; render(); return; }
    var inner = rules.reading.block != null && s.blocks[rules.reading.block] ? s.blocks[rules.reading.block].html : s.html;
    body.innerHTML = '<div class="fn-actions" style="margin-bottom:10px"><button type="button" class="fn-btn fn-ink" data-r="back">← All rules</button>' +
      '<button type="button" class="fn-btn" data-r="full">Open full page ↗</button></div>' +
      '<div class="fn-rules-read">' + (rules.reading.block != null ? '<h2>' + esc(s.h) + '</h2>' : '') + inner + '</div>';
    var q = rules.q.trim();
    if (q.length > 2) highlight(body.querySelector('.fn-rules-read'), q);
    body.querySelector('[data-r="back"]').addEventListener('click', function () { rules.reading = null; render(); });
    body.querySelector('[data-r="full"]').addEventListener('click', function () { navigate(url('rules-reference.html#' + s.id)); });
    body.scrollTop = 0;
  }
  function highlight(el, q) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var lower = q.toLowerCase(), nodes = [], n;
    while ((n = walker.nextNode())) if (n.nodeValue.toLowerCase().indexOf(lower) !== -1) nodes.push(n);
    nodes.slice(0, 60).forEach(function (node) {
      var i = node.nodeValue.toLowerCase().indexOf(lower);
      var mid = node.splitText(i); mid.splitText(q.length);
      var mark = document.createElement('mark'); mark.textContent = mid.nodeValue;
      mid.parentNode.replaceChild(mark, mid);
    });
  }

  /* ── Settings ── */
  // Kept in step with dgAgentPaper.LOOKS, which may not be loaded yet.
  var PAPER_LOOKS = [['form', 'Typed form'], ['folder', 'Folder tabs'], ['stamp', 'Rubber stamps']];
  function pageSettings(body) {
    renderHead('settings', '');
    var a = currentAgent();
    var ci = lsGet('dg_cover_identity') || '';
    var bootOff = lsGet(BOOT_OFF_KEY) === '1';
    var html = '';
    html += '<div class="fn-set-row fn-set-col"><div class="fn-set-t">Cover Identity</div>' +
        '<div class="fn-set-s">Your real name — how this device finds your Agents.</div>' +
        '<div class="fn-row" style="margin-top:6px"><input class="fn-input" style="flex:1;min-width:0" data-s="ci" value="' + esc(ci) + '" placeholder="e.g. Gergo">' +
        '<button type="button" class="fn-btn fn-red" data-s="reload">Save &amp; Reload My Agents</button></div>' +
        '<div class="fn-set-status" data-s="ci-status"></div></div>';
    // The Agent File's look (assets/agent-paper.js): stored on this device.
    var curLook = lsGet('dg_paper_look') || 'form';
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Agent File look</div><div class="fn-set-s">How the Agent File\'s sections are headed, on this device.</div></div>' +
      '<select class="fn-select" data-s="paper-look">' + PAPER_LOOKS.map(function (l) {
        return '<option value="' + l[0] + '"' + (l[0] === curLook ? ' selected' : '') + '>' + esc(l[1]) + '</option>';
      }).join('') + '</select></div>';
    if (a && !a.friendly) {
      // The Agent File is the sheet: its export is built from the saved character.
      html += '<div class="fn-set-row"><div><div class="fn-set-t">Export</div><div class="fn-set-s">A copy of ' + esc(agentName(a)) + ' to keep or print.</div></div>' +
        '<button type="button" class="fn-btn fn-red" data-s="pdf">PDF (DD Form 315)</button></div>' +
        '<div class="fn-set-status" data-s="pdf-status"></div>';
    }
    // 2026-12-09: the Dice Roller's 3D dice (assets/dice3d.js), on this device.
    var curDice = lsGet('dg_dice_style') || 'glass';
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Dice</div><div class="fn-set-s">How the Dice Roller\'s dice look, on this device; the button on the tray\'s rim picks a skin too. Flat is the old, lighter roller.</div></div>' +
      '<select class="fn-select" data-s="dice-style">' + [['glass', 'Green glass'], ['ivory', 'Aged ivory'], ['gunmetal', 'Gunmetal'], ['bakelite', 'Bakelite'], ['redacted', 'Redacted'],
        ['brass', 'Brass'], ['bloodstone', 'Bloodstone'], ['amber', 'Amber resin'], ['void', 'Void obsidian'], ['flat', 'Flat']].map(function (l) {
        return '<option value="' + l[0] + '"' + (l[0] === curDice ? ' selected' : '') + '>' + esc(l[1]) + '</option>';
      }).join('') + '</select></div>';
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Tours</div><div class="fn-set-s">Short tours of the new features. Leave any of them whenever you like.</div></div>' +
      '<button type="button" class="fn-btn fn-red" data-s="tours">Show tours</button></div>';
    var wearOff = lsGet('dg_paper_wear') === 'off';
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Paper wears as SAN falls</div><div class="fn-set-s">Below SAN 50 the Agent File ages, stains and tears; INSANE is stamped near 0. Off keeps it clean, on this device.</div></div>' +
        '<button type="button" class="fn-toggle' + (wearOff ? '' : ' fn-on') + '" data-s="wear">' + (wearOff ? 'OFF' : 'ON') + '</button></div>';
    var xlOn = !(window.dgAgentPaper && window.dgAgentPaper.exploreOn) || window.dgAgentPaper.exploreOn();
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Explore the loss</div><div class="fn-set-s">A post-it each time SAN goes down: how the loss shows (the Agent\'s Handbook). On this device.</div></div>' +
        '<button type="button" class="fn-toggle' + (xlOn ? ' fn-on' : '') + '" data-s="explore">' + (xlOn ? 'ON' : 'OFF') + '</button></div>';
    html += '<div class="fn-set-row"><div><div class="fn-set-t">Boot splash</div><div class="fn-set-s">Plays the clearance terminal once per session. Off skips the animation; the same screen still shows while a page loads.</div></div>' +
        '<button type="button" class="fn-toggle' + (bootOff ? '' : ' fn-on') + '" data-s="boot">' + (bootOff ? 'OFF' : 'ON') + '</button></div>';
    body.innerHTML = html;
    body.onclick = function (e) { // one handler, as in quick notes
      var b = e.target.closest('[data-s]');
      if (!b) return;
      var k = b.getAttribute('data-s');
      if (k === 'pdf' && a) exportPdf(a, body.querySelector('[data-s="pdf-status"]'));
      else if (k === 'tours') { if (window.dgTour) window.dgTour.menu(); }
      else if (k === 'wear') {
        var on = lsGet('dg_paper_wear') === 'off';
        lsSet('dg_paper_wear', on ? 'on' : 'off'); b.classList.toggle('fn-on', on); b.textContent = on ? 'ON' : 'OFF';
        document.documentElement.classList.toggle('dg-no-wear', !on);
        try { var cw = contentWin(); if (cw && cw.document) cw.document.documentElement.classList.toggle('dg-no-wear', !on); } catch (err) { /* another origin */ }
      }
      else if (k === 'explore' && window.dgAgentPaper && window.dgAgentPaper.setExplore) {
        var xon = !window.dgAgentPaper.exploreOn(); window.dgAgentPaper.setExplore(xon); b.classList.toggle('fn-on', xon); b.textContent = xon ? 'ON' : 'OFF';
      }
      else if (k === 'boot') { var off = lsGet(BOOT_OFF_KEY) !== '1'; lsSet(BOOT_OFF_KEY, off ? '1' : '0'); b.classList.toggle('fn-on', !off); b.textContent = off ? 'OFF' : 'ON'; }
      else if (k === 'reload') reloadMyAgents(body);
    };
    var diceSel = body.querySelector('[data-s="dice-style"]');
    if (diceSel) diceSel.addEventListener('change', function () {
      lsSet('dg_dice_style', diceSel.value);
      try { window.dispatchEvent(new CustomEvent('dg-dice-style', { detail: { style: diceSel.value } })); } catch (err) { /* old engine */ }
    });
    var lookSel = body.querySelector('[data-s="paper-look"]');
    if (lookSel) lookSel.addEventListener('change', function () {
      lsSet('dg_paper_look', lookSel.value);
      if (window.dgAgentPaper && window.dgAgentPaper.setLook) window.dgAgentPaper.setLook(lookSel.value);
    });
  }
  // DD Form 315 from the saved character (assets/sheet-io/pdf-export.js).
  function exportPdf(a, st) {
    if (st) st.textContent = 'Building the PDF…';
    ensureStore().then(function (S) { return S.getCharacter(a.code); }).then(function (doc) {
      var state = null;
      try { state = doc && doc.character_json ? JSON.parse(doc.character_json) : null; } catch (e) { state = null; }
      if (!state) throw new Error('No character sheet saved for this Agent yet.');
      state.bio = state.bio || {};
      var label = professionLabel(state.bio.profession);
      if (label) state.bio.profession = state.bio.professionTitle || (state.bio.posting ? state.bio.posting + ' (' + label + ')' : label);
      return loadScriptOnce(url('assets/sheet-io/pdf-export.js'), function () { return !!window.dgSheetPdf; }).then(function () {
        return window.dgSheetPdf.download(state);
      });
    }).then(function () { if (st) st.textContent = 'Downloaded.'; }, function (err) {
      if (st) st.textContent = 'Could not make the PDF: ' + String((err && err.message) || err).slice(0, 140);
    });
  }
  var scriptsOnce = {};
  function loadScriptOnce(src, test) {
    if (test()) return Promise.resolve();
    if (scriptsOnce[src]) return scriptsOnce[src];
    scriptsOnce[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = function () { resolve(); };
      s.onerror = function () { scriptsOnce[src] = null; reject(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
    return scriptsOnce[src];
  }
  // Same as Agent Hub's Cover Identity lookup: this identity's Agents
  // replace the roster, nothing else stays (not even unnamed Agents --
  // they piled up from other players on a home-screen app).
  function reloadMyAgents(body) {
    var input = body.querySelector('[data-s="ci"]');
    var st = body.querySelector('[data-s="ci-status"]');
    var name = String(input.value || '').trim();
    if (!name) { st.textContent = 'Type your real name first.'; return; }
    lsSet('dg_cover_identity', name);
    st.textContent = 'Looking up your Agents…';
    ensureStore().then(function (st) { return st.findByPlayerName(name); }).then(function (agents) {
      var next = {};
      (agents || []).forEach(function (a) {
        if (!a.code) return;
        next[a.code] = {
          code: a.code, char_name: a.char_name || '', codename: a.codename || '', sex: a.sex || '',
          age_range: a.age_range || '', nationality: a.nationality || '', active_eras: a.active_eras || '',
          face_plate_url: a.face_plate_url || '', campaign_era: a.campaign_era || '',
          player_name: a.player_name || name.toLowerCase(), saved_at: a.saved_at || Date.now()
        };
      });
      lsSet(ROSTER_KEY, JSON.stringify(next));
      st.textContent = (agents || []).length ? 'Found ' + agents.length + ' Agent' + (agents.length === 1 ? '' : 's') + '.' : 'No Agents found for that name.';
      refresh();
      if (contentIs('agent-hub.html')) { try { contentWin().location.reload(); } catch (e) { /* best effort */ } }
    }, function () { st.textContent = 'Could not reach the roster — check the connection.'; });
  }

  /* ── Page arrival: A-Cell suspends; onboarding; ?fn= deep links ── */
  function onShellPageChange() {
    var p = contentPath();
    setSuspended(p.indexOf('a-cell.html') !== -1);
    refresh();
    afterPageArrival();
  }
  function afterPageArrival() {
    if (state.suspended) return;
    var w = contentWin();
    onboardingNudge();
    // ?fn=VIEW on the page (or the shell) opens the notebook there --
    // how requisition.html visited directly forwards into it.
    var want = '';
    try { want = new URLSearchParams(location.search).get('fn') || ''; } catch (e) { want = ''; }
    try { if (!want && w && w !== window) want = new URLSearchParams(w.location.search).get('fn') || ''; } catch (e) { /* ignore */ }
    try { if (!want) { want = sessionStorage.getItem(OPEN_ON_ARRIVAL_KEY) || ''; sessionStorage.removeItem(OPEN_ON_ARRIVAL_KEY); } } catch (e) { /* ignore */ }
    if (want && (VIEWS.indexOf(want) !== -1 || want === 'fab') && !document.getElementById('fn-orders')) setTimeout(function () { open(want); }, 300);
  }

  /* ── Public API ── */
  window.dgFieldNotes = {
    isHost: true,
    open: open, close: close, refresh: refresh, oath: oath, useAgent: useAgent,
    contract: function (o) { return oath(Object.assign({}, o, { contract: true })); },
    // Split mode (desktop): the Agent File beside one of the brown tabs.
    split: function (view) {
      if (narrow()) { open('agentfile'); return true; }
      if (!state.split) { state.split = true; lsSet(SPLIT_KEY, '1'); }
      if (view && isTabView(view)) { state.splitView = view; lsSet(SPLIT_VIEW_KEY, view); state.view = view; }
      else if (!isTabView(state.view)) state.view = state.splitView;
      open(state.view);
      return true;
    },
    isOpen: function () { return state.open; },
    // A page inside the notebook (desktop Notes) going somewhere else: it
    // goes in the page under the notebook, not inside the notebook's own
    // frame -- where it used to strand the player (no way back to Notes).
    go: function (path) { navigate(url(path)); },
    ordersKey: function (key) { return ordersKeyHandler ? ordersKeyHandler(key) : false; },
    pagePointer: function () { pagePointer(null); },
    view: function () { return state.view; }
  };

  /* ── Standing Orders: the five tenets, new-Agent onboarding ── */
  // Our own simplified wording of the Program's priorities -- NOT the
  // rulebook's text (the repo and site are public).
  // The recruitment briefing a new Agent gets after signing the
  // clearance agreement, in our own words. The briefing's closing ask
  // (silence, and whether they can call on you) is the Y/N prompt below.
  var ORDERS_TEXT = [
    ['fn-o-head', 'CLEARANCE BRIEFING — NEED TO KNOW'],
    ['', ''],
    ['', '1. IT HAS HAPPENED BEFORE. Unnatural incursions are real, and they kill.'],
    ['', '2. KNOWING SPREADS IT. Exposure does the damage; only a cover-up stops it.'],
    ['', '3. WE ARE FEW. A small, secret task force exists to stop them.'],
    ['', '4. THE WORK IS NECESSARY. It is also clandestine, and not always legal.'],
    ['', '5. ASK NOTHING. Explanations don\'t come. Looking into us is forbidden; you learn only what you need to know.'],
    ['', ''],
    ['', 'We need your silence.']
  ];
  var BRIEFING_WORDS = [['PALE', 'IRON', 'QUIET', 'BITTER', 'HOLLOW', 'GRAY', 'NORTHERN', 'SILENT', 'BURNT', 'WINTER'],
    ['LANTERN', 'ORCHARD', 'HARBOR', 'MERIDIAN', 'CISTERN', 'THRESHOLD', 'LEDGER', 'SPARROW', 'CANTICLE', 'FATHOM']];
  function briefingCodename() {
    var r = function (a) { return a[Math.floor(Math.random() * a.length)]; };
    return r(BRIEFING_WORDS[0]) + ' ' + r(BRIEFING_WORDS[1]);
  }
  var ordersKeyHandler = null;
  // The [Y/N] prompt into view once it shows (on a phone the briefing is
  // taller than the screen).
  function showPrompt(ov, prompt) {
    try { if (ov.scrollHeight > ov.clientHeight) prompt.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch (e) { /* old engine */ }
  }
  // The Oath on saving an edit to the Agent File: a short terminal, the
  // changes listed, the five lines, then CAN WE CALL ON YOU? [Y/N].
  // Resolves true for Y (file the edits), false for N or Escape (back to
  // editing, nothing lost).
  function oath(o) {
    o = o || {};
    return new Promise(function (resolve) {
      var old = document.getElementById('fn-orders');
      if (old) old.remove();
      var lines, contract = !!o.contract;
      if (contract) {
        // A new Agent (the New Recruit wizard, or an import): the Contract,
        // the full clearance briefing, once.
        lines = [['fn-o-dim', '>clearance_agreement: ready_to_sign'], ['fn-o-dim', '>briefing_codename: ' + briefingCodename()],
          ['fn-o-dim', '>recruit: ' + (o.name ? o.name + ' (' + o.code + ')' : o.code) + (o.profession ? ' · ' + o.profession : '')]];
        if (o.incursion) lines.push(['fn-o-dim', '>incident_on_file:'], ['fn-o-inc', o.incursion]);
        lines = lines.concat([['', '']], ORDERS_TEXT, [['', '']]);
      } else {
        lines = [['fn-o-dim', '>amendment: agent file ' + (o.code || '')]];
        if (o.changes && o.changes.length) lines.push(['fn-o-dim', '>changes: ' + o.changes.slice(0, 8).join(', ') + (o.changes.length > 8 ? ', +' + (o.changes.length - 8) + ' more' : '')]);
        else lines.push(['fn-o-dim', '>changes: none']);
        // Saving an edit: the Mission & Standing Orders (the Contract's full
        // briefing is for a new Agent only).
        lines = lines.concat([['', ''], ['fn-o-head', 'THE MISSION & STANDING ORDERS'], ['', '']],
          MISSION.map(function (m) { return ['', m[0].toUpperCase().replace(/:$/, '') + (m[0] === 'First priority:' ? '' : ' PRIORITY') + ': ' + m[1].charAt(0).toUpperCase() + m[1].slice(1)]; }), [['', '']]);
      }
      var ov = document.createElement('div');
      ov.id = 'fn-orders';
      ov.className = contract ? 'fn-contract' : 'fn-oath-save';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-label', contract ? 'The Contract' : 'The Mission & Standing Orders');
      ov.innerHTML = '<div class="fn-orders-term"><div class="fn-orders-why">' +
        esc(contract ? (o.name || 'Your new Agent') + '\'s file is complete. Y signs the Contract and files them; N goes back to the review with nothing lost.'
          : 'Saving your edits to ' + (o.name || 'this Agent') + '. Y files them; N goes back to editing with nothing lost.') +
        '</div><div data-o="log"></div><div data-o="prompt" hidden>' +
        '<div>CAN WE CALL ON YOU? [<button type="button" class="fn-orders-key" data-o="y" aria-label="' + (contract ? 'Y: sign and file the Agent' : 'Y: file the edits') + '">Y</button>/' +
        '<button type="button" class="fn-orders-key" data-o="n" aria-label="' + (contract ? 'N: back to the review' : 'N: back to editing') + '">N</button>]<span class="fn-cursor"></span></div>' +
        '<div class="fn-orders-tap"><button type="button" data-o="y">' + (contract ? 'Y — sign' : 'Y — file it') + '</button><button type="button" data-o="n">' + (contract ? 'N — back' : 'N — keep editing') + '</button></div></div></div>';
      (root || document.body).appendChild(ov);
      ov.tabIndex = -1;
      try { ov.focus(); } catch (e) { /* best effort */ }
      var log = ov.querySelector('[data-o="log"]'), prompt = ov.querySelector('[data-o="prompt"]');
      var li = 0, ci = 0, cur = null, done = false, answered = false;
      function finishTyping() {
        if (done) return;
        done = true; clearInterval(timer);
        log.innerHTML = lines.map(function (l) { return '<div class="' + l[0] + '">' + esc(l[1]) + '&nbsp;</div>'; }).join('');
        prompt.hidden = false;
        showPrompt(ov, prompt);
      }
      // The save screen types quicker than the Contract; Enter skips either.
      var step = contract ? 3 : 6;
      var timer = setInterval(function () {
        if (li >= lines.length) { finishTyping(); return; }
        if (!cur) { cur = document.createElement('div'); cur.className = lines[li][0]; log.appendChild(cur); }
        var text = lines[li][1];
        ci = Math.min(text.length, ci + step);
        cur.innerHTML = esc(text.slice(0, ci)) + '&nbsp;';
        if (ci >= text.length) { li++; ci = 0; cur = null; }
      }, 12);
      function answer(yes) {
        if (answered) return;
        if (yes && !done) { finishTyping(); return; }
        answered = true;
        cleanup();
        if (yes && contract && o.code) {
          // Signed: the clearance briefing is done for this Agent (it isn't
          // shown again on the next page), and the photo / Field ID nudges follow.
          var ack = ordersAck(); ack[o.code] = Date.now();
          lsSet(ORDERS_ACK_KEY, JSON.stringify(ack));
          lsSet(ONBOARD_KEY, JSON.stringify({ code: o.code, step: 'photo', at: Date.now() }));
        }
        if (yes) {
          var d = document.createElement('div'); d.className = 'fn-o-dim'; d.textContent = contract ? '>understood. we\'ll be in touch.' : '>filed.'; log.appendChild(d);
          prompt.hidden = true;
          setTimeout(function () { ov.remove(); }, 450);
        } else ov.remove();
        resolve(!!yes);
      }
      function handleKey(key) {
        if (key === 'Escape' || key === 'n' || key === 'N') { if (key === 'Escape' || done) answer(false); return true; }
        if (key === 'y' || key === 'Y') { answer(true); return true; }
        if (!done && (key === 'Enter' || key === ' ')) { finishTyping(); return true; }
        return false;
      }
      function onKey(e) { if (handleKey(e.key)) { e.preventDefault(); e.stopPropagation(); } }
      ordersKeyHandler = handleKey;
      function cleanup() { clearInterval(timer); document.removeEventListener('keydown', onKey, true); ordersKeyHandler = null; }
      document.addEventListener('keydown', onKey, true);
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-o]'), k = b && b.getAttribute('data-o');
        if (k === 'y') answer(true);
        else if (k === 'n') answer(false);
        else if (!done) finishTyping();
      });
    });
  }
  /* ── After the orders: photo, then Field ID ── */
  var nudgePoll = null;
  function onboardingNudge() {
    var old = root.querySelector('.fn-nudge');
    if (old) old.remove();
    if (nudgePoll) { clearInterval(nudgePoll); nudgePoll = null; }
    var ob = lsJson(ONBOARD_KEY, null);
    if (!ob || !ob.code || ob.step === 'done') return;
    if (Date.now() - (ob.at || 0) > 14 * 86400000) { lsDel(ONBOARD_KEY); return; }
    function draw() {
      var n = root.querySelector('.fn-nudge');
      if (!n) { n = document.createElement('div'); n.className = 'fn-nudge'; root.appendChild(n); }
      var photo = ob.step === 'photo';
      n.innerHTML = (photo
        ? '<b>Next:</b> describe your Agent and take their Face Plate photo, in their file on Agent Hub.'
        : '<b>Photo on file.</b> Next: make your Field ID.') +
        '<div class="fn-row" style="margin-top:8px"><button type="button" class="fn-btn" style="padding:5px 9px" data-nudge="go">' +
        (photo ? (contentIs('agent-hub.html') ? 'Show me' : 'Open Agent File') : 'Make Field ID') + '</button>' +
        '<button type="button" class="fn-btn" style="padding:5px 9px;border-color:transparent" data-nudge="x" title="Dismiss">×</button></div>';
      n.onclick = function (e) {
        var b = e.target.closest('[data-nudge]');
        if (!b) return;
        if (b.getAttribute('data-nudge') === 'x') { ob.step = 'done'; lsSet(ONBOARD_KEY, JSON.stringify(ob)); onboardingNudge(); return; }
        if (photo) {
          var w = contentIs('agent-hub.html') ? contentWin() : null;
          if (w && w.dgAgentFile && w.dgAgentFile.code() === ob.code) w.dgAgentFile.focus('photos');
          else navigate(url('agent-hub.html?code=' + encodeURIComponent(ob.code) + '#photos'));
        } else {
          ob.step = 'done'; lsSet(ONBOARD_KEY, JSON.stringify(ob));
          onboardingNudge();
          open('fab');
        }
      };
    }
    function check() {
      if (ob.step !== 'photo') return;
      ensureStore().then(function (st) { return st.getBrief(ob.code); }).then(function (b) {
        if (b && (window.dgStore.mainPhoto ? window.dgStore.mainPhoto(b) : b.face_plate_url) && ob.step === 'photo') {
          ob.step = 'fieldid'; lsSet(ONBOARD_KEY, JSON.stringify(ob));
          if (nudgePoll) { clearInterval(nudgePoll); nudgePoll = null; }
          draw();
          refresh();
        }
      }, function () { /* try again next tick */ });
    }
    draw();
    if (ob.step === 'photo') { check(); nudgePoll = setInterval(check, 15000); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
