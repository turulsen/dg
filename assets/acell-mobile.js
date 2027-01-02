/* A-Cell on a phone (v3.13.0): the Field kit layout. Below 761px wide
   A-Cell gets its own frame -- an app bar on top, a tab bar at the thumb
   and one round add button -- instead of the folder and its index tabs.

     PREP   Session · Agents · (+) · Evidence · Library   (More: the bar's ⋯)
     PLAY   Pads · Initiative · (+) · Mat · Evidence (Dice under +)

   Screens drawn here (and in acell-mobile-play.js / -agents.js, which
   register through window.dgAcm.screen) sit in #acm-view; the rest are
   the desktop's own tab panels, shown full-screen in the same frame
   (Evidence, Music, Notes, Sheet, Cells, ID creator, Debrief), so every
   function the computer has is here too.

   This file: the frame, the More and Sessions sheets, the add sheet's
   post-its, the Session dashboard (blocks the Handler picks and orders,
   kept per device in dg_acm_dash), new / duplicate / template sessions,
   the session desk (its scenes are the ## headings of the session note)
   and an operation's vault folder (made once, operations/{id}.vault_folder
   remembers it, so moving the files afterwards is safe).

   window.dgAcm = { go(name, arg), back(), screen(name, def), sheet(html, opts),
     closeSheets(), refresh(), mode(), on(), icon(name, cls), photo(code),
     agentsByDex(s), opOf(s), npcNote(npc, s), toast(text), enable() } */
(function () {
  'use strict';
  var A = window.dgAc;
  if (!A || window.dgAcm) return;
  var esc = A.esc;
  // A phone on its side stays a phone (2026-11-17: sideways it turned into
  // the computer's desk, and the combat mat went with it). Tablets are
  // taller than 500px either way.
  var MQ = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
  function I(n, c) { return window.dgIcons ? window.dgIcons.svg(n, c) : ''; }
  function S() { return window.dgSessions; }
  function V() { return window.dgVault; }
  function M() { return window.dgAcellMusic; }
  function E() { return window.dgAcellEvidence; }
  function T() { return window.dgTapes; }
  function R() { return window.dgAcellRoster; }

  /* ── The frame ── */
  var root = document.createElement('div');
  root.id = 'acm';
  root.innerHTML = '<header class="acm-bar" id="acm-bar"></header><main class="acm-view" id="acm-view"></main>' +
    '<nav class="acm-tabs" id="acm-tabs" aria-label="Sections"></nav>' +
    '<button type="button" class="acm-fab" id="acm-fab" aria-label="Add">' + I('add') + '</button><div id="acm-layer"></div><div class="acm-toast" id="acm-toast" hidden></div>';
  var barEl = root.querySelector('#acm-bar'), view = root.querySelector('#acm-view'), tabsEl = root.querySelector('#acm-tabs'),
    fab = root.querySelector('#acm-fab'), layer = root.querySelector('#acm-layer'), toastEl = root.querySelector('#acm-toast');

  // Off the phone layout (the computer's Play desk uses the phone's
  // Initiative, 2026-11-02) the sheets and the toast live in #acm-loose on
  // the body, so a sheet opened from the desk still shows.
  var loose = document.createElement('div');
  loose.id = 'acm-loose';
  function homeLayer(phone) {
    var to = phone ? root : loose;
    if (layer.parentNode !== to) { to.appendChild(layer); to.appendChild(toastEl); }
    if (!phone && !loose.parentNode && document.body) document.body.appendChild(loose);
  }
  homeLayer(false);

  var SCREENS = {};
  var st = { on: false, mode: 'prep', name: '', arg: null, hist: [], drawn: '' };
  function screen(name, def) { SCREENS[name] = def; }

  var TABS = {
    // 2026-12-07 (v3.35.0): Library took More's place; More is the bar's ⋯.
    prep: [['session', 'Session', 'session'], ['agents', 'Agents', 'agents'], null, ['evidence', 'Evidence', 'evidence'], ['library', 'Library', 'library']],
    // The combat mat took Dice's place (2026-11-17); Dice is under +.
    play: [['pads', 'Pads', 'pads'], ['initiative', 'Initiative', 'initiative'], null, ['map', 'Mat', 'mat'], ['evidence', 'Evidence', 'evidence']]
  };
  function drawTabs() {
    var def = SCREENS[st.name] || {}, cur = def.tab || st.name;
    var set = TABS[st.mode === 'play' ? 'play' : 'prep'];
    tabsEl.innerHTML = set.map(function (t) {
      if (!t) return '<span class="acm-tgap" aria-hidden="true"></span>';
      return '<button type="button" class="acm-tab' + (cur === t[2] || cur === t[0] ? ' on' : '') + '" data-acm-go="' + t[2] + '">' + I(t[0]) + '<span>' + t[1] + '</span></button>';
    }).join('');
  }
  // The app bar: { title, sub, back: true | route, right: [[icon, action, label]] }
  function drawBar(b) {
    b = b || {};
    var left = b.back ? '<button type="button" class="acm-ib" data-acm="back" aria-label="Back">' + I('back') + '</button>'
      : '<span class="acm-seal" aria-hidden="true">A</span>';
    barEl.innerHTML = left + '<div class="acm-t"><b>' + esc(b.title || 'A-Cell') + '</b>' + (b.sub ? '<small>' + esc(b.sub) + '</small>' : '') + '</div>' +
      (b.right || []).map(function (r) { return '<button type="button" class="acm-ib" data-acm="' + esc(r[1]) + '" aria-label="' + esc(r[2] || r[1]) + '">' + I(r[0]) + '</button>'; }).join('') +
      (st.mode !== 'play' ? '<button type="button" class="acm-ib acm-moreb" data-acm-go="@more" aria-label="More">' + I('more') + '</button>' : '');
  }

  function go(name, arg, opts) {
    opts = opts || {};
    if (name === '@more') { moreSheet(); return; }
    if (name === 'library') name = A.store('dg_acm_lib', 'vault');
    if (name === 'desk') { opts = Object.assign({}, opts, { focus: DESK_BLOCK[(arg && arg.seg) || 'notes'] }); name = 'session'; arg = null; }
    if (LIB_OF[name]) A.keep('dg_acm_lib', LIB_OF[name]);
    var def = SCREENS[name];
    if (!def) return;
    if (st.on) hideOuterWidgets(true);
    closeSheets();
    if (!opts.replace && st.name && (st.name !== name || st.arg !== arg)) st.hist.push([st.name, st.arg]);
    if (st.hist.length > 30) st.hist.shift();
    if (def.mode) setMode(def.mode, true);
    st.name = name; st.arg = arg == null ? null : arg;
    render();
    window.scrollTo(0, 0);
    if (opts.focus) setTimeout(function () { var el = view.querySelector('[data-blk="' + opts.focus + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 40);
  }
  /* Two-part tabs (2026-12-07): Library is Notes · Tapes · Pages, Agents is
     Cards · Table -- existing screens, with a strip on top to move between
     them. A screen says which strip it wears (def.segs). */
  var SEGS = { library: [['vault', 'Notes'], ['music', 'Tapes'], ['htmlpages', 'Pages'], ['mats', 'Mats']], agents: [['agents', 'Dossiers'], ['sheet', 'Sheet']], evidence: [['evidence', 'Evidence'], ['board', 'Board']] };
  var LIB_OF = { vault: 'vault', vsearch: 'vault', vnote: 'vault', music: 'music', htmlpages: 'htmlpages', mats: 'mats' };
  function drawSegs(def) {
    Array.prototype.forEach.call(document.querySelectorAll('.acm-subseg'), function (x) { x.remove(); });
    var set = def && def.segs && SEGS[def.segs];
    if (!set) return;
    var cur = LIB_OF[st.name] || st.name;
    var h = '<div class="acm-seg acm-subseg" role="tablist">' + set.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (cur === x[0]) + '" class="' + (cur === x[0] ? 'on' : '') + '" data-acm-seg="' + x[0] + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
    var host = def.panel ? document.getElementById('panel-' + def.panel) : view;
    if (host) host.insertAdjacentHTML('afterbegin', h);
  }
  function back() {
    var h = st.hist.pop();
    if (h) { st.name = h[0]; st.arg = h[1]; if (SCREENS[h[0]].mode) setMode(SCREENS[h[0]].mode, true); render(); }
    else go(st.mode === 'play' ? 'pads' : 'session', null, { replace: true });
  }
  // Back in Play from the last visit: the start-of-game vitals, once the session's loaded.
  function markStartSoon() {
    var tries = 0;
    (function again() {
      var s = A.session();
      if (s && A.cell(s.cell_id) && A.members(s.cell_id).length) { if (window.dgAcPlay && window.dgAcPlay.markStart) window.dgAcPlay.markStart(s); return; }
      if (++tries < 40) setTimeout(again, 250);
    })();
  }
  function setMode(m, quiet) {
    if (st.mode === m) return;
    st.mode = m;
    document.body.setAttribute('data-ac-mode', m);
    A.keep('dg_acell_mode', m);
    if (m === 'play') {
      var s = A.session();
      if (s && window.dgAcPlay && window.dgAcPlay.markStart) window.dgAcPlay.markStart(s);
      if (A.loadSeen) A.loadSeen();
    }
    if (!quiet) go(m === 'play' ? 'pads' : m === 'debrief' ? 'debrief' : 'session', null, { replace: true });
  }
  var panelShown = '';
  function render() {
    if (!st.on) return;
    var def = SCREENS[st.name];
    if (!def) return;
    var out = def.render ? def.render(st.arg) || {} : {};
    st.sig = def.sig ? def.sig(st.arg) : '';
    drawBar(out.bar || def.bar || {});
    drawTabs();
    document.body.classList.toggle('acm-panel', !!def.panel);
    // Writing: the keyboard's bar takes the foot of the screen.
    document.body.classList.toggle('acm-writing', !!out.writing);
    document.body.setAttribute('data-acm-screen', st.name);
    if (def.panel) {
      if (st.cleanup) { try { st.cleanup(); } catch (e) { /* gone */ } st.cleanup = null; }
      view.innerHTML = '';
      view.removeAttribute('data-for');
      if (window.dgAcellTab() !== def.panel || panelShown !== st.name) { panelShown = st.name; window.dgAcellTab(def.panel); }
      if (def.after) def.after(st.arg);
      drawSegs(def);
    } else {
      panelShown = '';
      if (out.keep && view.getAttribute('data-for') === st.name + '|' + st.arg) { if (out.update) out.update(view); }
      else {
        if (st.cleanup) { try { st.cleanup(); } catch (e) { /* gone */ } st.cleanup = null; }
        view.innerHTML = out.html || '';
        view.setAttribute('data-for', st.name + '|' + st.arg);
        if (out.after) st.cleanup = out.after(view) || null;
      }
      drawSegs(def);
    }
  }
  var rT = null;
  // Never redraw under the keyboard (2026-10-31: on an iPhone the
  // keyboard closed every few letters: each pause saved the note, the
  // vault's change redrew the screen and the text box with it). While a
  // note is being written (a textarea on the screen has the focus), a
  // redraw waits for it to lose it.
  var held = false;
  function typing() {
    var a = document.activeElement;
    if (!a || !view.contains(a)) return false;
    return a.tagName === 'TEXTAREA' || a.isContentEditable;
  }
  function refresh() {
    if (!st.on || layer.querySelector('.acm-sheet[data-hold]')) return;
    if (typing()) { held = true; return; }
    clearTimeout(rT); rT = setTimeout(function () { if (typing()) { held = true; return; } render(); }, 30);
  }
  view.addEventListener('focusout', function () {
    if (!held) return;
    setTimeout(function () { if (held && !typing()) { held = false; refresh(); } }, 120);
  });

  /* ── Sheets: slide up over a dim, close on the dim or [data-x] ── */
  function sheet(html, opts) {
    opts = opts || {};
    var w = document.createElement('div');
    w.className = 'acm-sheetwrap' + (opts.cls ? ' ' + opts.cls : '');
    w.innerHTML = '<div class="acm-dim" data-x></div><div class="acm-sheet"' + (opts.hold ? ' data-hold' : '') + ' role="dialog"><div class="acm-grab"></div>' + html + '</div>';
    layer.appendChild(w);
    document.body.classList.add('acm-sheet-open');
    w.addEventListener('click', function (e) {
      if (e.target.closest('[data-x]')) { close(); return; }
    });
    // A held sheet kept the screen from redrawing under it: redraw now, so
    // what it saved shows (2026-10-30: a new NPC never reached Initiative).
    function close() { w.remove(); if (!layer.children.length) document.body.classList.remove('acm-sheet-open'); if (opts.onClose) opts.onClose(); if (opts.hold) refresh(); }
    w.close = close;
    return w;
  }
  function closeSheets() { Array.prototype.slice.call(layer.children).forEach(function (w) { if (w.close) w.close(); else w.remove(); }); document.body.classList.remove('acm-sheet-open'); }
  function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.hidden = true; }, 2600); }

  /* ── Shared bits ── */
  function sess() { return A.session(); }
  function cellOf(s) { return s ? A.cell(s.cell_id) : null; }
  function operations() { var o = (T() && T().operations()) || []; return o.length ? o : ((E() && E().operations && E().operations()) || []); }
  function opOf(s) { return s && s.operation_id ? operations().filter(function (o) { return o.operation_id === s.operation_id; })[0] || null : null; }
  function agentsByDex(s) {
    return (s ? A.members(s.cell_id) : []).slice().sort(function (a, b) { return (b.dex || 0) - (a.dex || 0) || a.name.localeCompare(b.name); });
  }
  function initials(n) { return String(n || '?').split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase(); }
  var photoN = 0;
  // A rectangular photo; the Agent's main photo, or their initials.
  function photo(code, cls) {
    var a = A.agent(code) || { name: code };
    var brief = (R() && R().briefs && R().briefs()[code]) || {};
    var url = (window.dgMainPhoto ? window.dgMainPhoto(brief) : '') || brief.face_plate_url || '';
    var id = 'acm-ph-' + (++photoN);
    if (/^(https?:|data:)/.test(url)) return '<span class="acm-ph ' + (cls || '') + '" id="' + id + '"><img src="' + esc(url) + '" alt=""></span>';
    if (url && R() && R().photoInto) setTimeout(function () { R().photoInto(url, id); }, 0);
    return '<span class="acm-ph ' + (cls || '') + '" id="' + id + '">' + esc(initials(a.name)) + '</span>';
  }
  function sw(on, attrs) { return '<button type="button" class="acm-sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" ' + (attrs || '') + '><i></i></button>'; }
  function lab(t) { return '<div class="acm-lab">' + esc(t) + '</div>'; }
  function btn(t, act, cls, extra) { return '<button type="button" class="acm-btn ' + (cls || '') + '" data-acm="' + esc(act) + '" ' + (extra || '') + '>' + t + '</button>'; }
  // A line of Markdown as plain words: [[a|b]] -> b, no ** ` > callouts or cue marks.
  function plain(t) {
    return String(t || '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\[![a-z-]+\][+-]?\s*/gi, '')
      .replace(/[*_`]+/g, '').replace(/^>\s*/, '').replace(/[⚡♪◫]\s*/g, '').trim();
  }
  function fileName(t) { return String(t || '').replace(/[\\/:*?"<>|#^[\]]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled'; }

  /* ── An operation's vault folder ──
     Its Index note's folder (the Handler's layout, below); else a folder
     of its name already in the vault; else a new one in the Cell's folder
     with an Index note. Older operations may still have the first layout
     (<Operation>/Sessions, NPCs, Locations). Kept on the operation
     (vault_folder) and followed when the vault moves it. */
  function opFolder(o) { return o && o.vault_folder ? o.vault_folder : ''; }
  var opDocs = {};
  // The operations as the tapes store already read them (no second read).
  function loadOpDocs() {
    var D = T();
    return (D ? D.load() : Promise.resolve()).then(function () {
      (D ? D.operations() : []).forEach(function (o) { opDocs[o.operation_id] = Object.assign(opDocs[o.operation_id] || {}, o); });
      return opDocs;
    });
  }
  function folderOf(opId) { var d = opDocs[opId]; return d && d.vault_folder ? d.vault_folder : ''; }
  /* ── Folders already in the vault (2026-11-05) ──
     An operation's folder is the vault's own when one has its name, in
     any folder and whatever its case, punctuation or leading number
     ("Operations/01 Pale Lantern"): A-Cell made a second, empty-ish
     "Pale Lantern" beside the Handler's before. Only missing notes are
     written there, never over one that exists. */
  function folderKey(s) { return String(s || '').normalize('NFC').toLowerCase().replace(/^\d+[\s.\-_]*(?=\D)/, '').replace(/[\s_.,:;'"!?()\[\]{}&+-]+/g, ''); }
  function vaultFolders() {
    var out = {};
    (V() ? V().notes() : []).forEach(function (n) {
      var sg = String(n.path).split('/');
      for (var i = 1; i < sg.length; i++) { var d = sg.slice(0, i).join('/'); out[d] = (out[d] || 0) + 1; }
    });
    return out;
  }
  // Folders named like `name`, most notes first, then the shallowest.
  function sameNamed(name, except) {
    var k = folderKey(name), all = vaultFolders();
    if (!k) return [];
    return Object.keys(all).filter(function (d) { return d !== except && folderKey(d.split('/').pop()) === k; })
      .sort(function (a, b) { return all[b] - all[a] || a.split('/').length - b.split('/').length; })
      .map(function (d) { return { dir: d, count: all[d] }; });
  }
  function ensureOpFolder(op) {
    if (!op || folderOf(op.operation_id)) return Promise.resolve(folderOf(op && op.operation_id));
    var base = '';
    return V().load().catch(function () {}).then(function () {
      // Its Index note, wherever it is: that's its folder.
      var idx = opIndex(op);
      if (idx) { base = idx.dir; return null; }
      // The vault's own folder of that name: used as it is, nothing written into it.
      var mine = sameNamed(op.name)[0];
      if (mine) { base = mine.dir; return null; }
      // Neither: a new operation folder in the Cell's, with its Index note.
      return makeOpIndex(op).then(function (d) { base = d; });
    }).then(function () { return setFolderDoc(op.operation_id, base); }).then(function () { return base; });
  }
  function setFolderDoc(opId, dir) {
    return window.dgAcellApi.handler().then(function (f) { return f.firestore().collection('operations').doc(opId).set({ vault_folder: dir }, { merge: true }); })
      .then(function () { opDocs[opId] = Object.assign(opDocs[opId] || {}, { vault_folder: dir }); });
  }

  /* ── Following the vault (2026-11-05) ──
     Folders are renamed and merged in Obsidian, not here; after the sync
     A-Cell follows. An operation whose folder has no notes left gets the
     folder that now holds the same notes (matched by their place inside
     it: Sessions/Session 4.md, NPCs/Ruth.md...), and every session note,
     NPC and debrief path that's gone points to where that note is now
     (inside the new folder, or the one note of that name in the vault). */
  function refsOf(s) {
    var out = [];
    if (s.note_path) out.push(s.note_path);
    S().notesOf(s).forEach(function (n) { if (n.kind === 'vault') out.push(n.path); });
    s.npcs.forEach(function (n) { if (n.path) out.push(n.path); });
    if (s.debrief_path) out.push(s.debrief_path);
    return out;
  }
  function relTo(dir, p) { return p.indexOf(dir + '/') === 0 ? p.slice(dir.length + 1) : ''; }
  // Where `dir`'s notes went: the folder holding most of them at the same places inside.
  function movedTo(dir, opId) {
    // The notes every operation folder has count for little; the
    // operation's own (its overview, its sessions' notes, NPCs) decide.
    var rels = {}, base = dir.split('/').pop();
    ['Sessions/Sessions.md', 'NPCs/NPCs.md', 'Locations/Locations.md'].forEach(function (r) { rels[r] = 1; });
    rels[base + '.md'] = 3;
    (S() ? S().list() : []).forEach(function (s) { if (s.operation_id === opId) refsOf(s).forEach(function (p) { var r = relTo(dir, p); if (r) rels[r] = 3; }); });
    var others = {};
    Object.keys(opDocs).forEach(function (id) { if (id !== opId && opDocs[id].vault_folder) others[opDocs[id].vault_folder] = true; });
    var score = {}, own = {};
    (V() ? V().notes() : []).forEach(function (n) {
      var p = String(n.path);
      Object.keys(rels).forEach(function (r) {
        if (p.length > r.length + 1 && p.slice(-(r.length + 1)) === '/' + r) {
          var g = p.slice(0, -(r.length + 1));
          if (g === dir || others[g]) return;
          score[g] = (score[g] || 0) + rels[r];
          if (rels[r] > 1) own[g] = true;
        }
      });
    });
    // Named like the old folder or the operation counts as its own too.
    var opName = (opDocs[opId] || {}).name || '';
    Object.keys(score).forEach(function (g) { var k = folderKey(g.split('/').pop()); if (k && (k === folderKey(base) || k === folderKey(opName))) { own[g] = true; score[g] += 2; } });
    var best = Object.keys(score).filter(function (g) { return own[g]; }).sort(function (a, b) { return score[b] - score[a] || a.split('/').length - b.split('/').length; });
    // A tie is a guess: leave it for the Handler to pick (Cells → Folder…).
    if (!best.length || (best[1] && score[best[1]] === score[best[0]])) return '';
    return best[0];
  }
  function byBase() {
    var m = {};
    (V() ? V().notes() : []).forEach(function (n) { var b = String(n.path).split('/').pop().toLowerCase(); (m[b] = m[b] || []).push(n.path); });
    return m;
  }
  // Session paths that are gone, pointed to the note's new place.
  function repoint(maps) {
    var have = {}, names = byBase(), jobs = [];
    (V() ? V().notes() : []).forEach(function (n) { have[n.path] = true; });
    function fix(p) {
      if (!p || have[p]) return p;
      for (var i = 0; i < maps.length; i++) { var r = relTo(maps[i][0], p); if (r && have[maps[i][1] + '/' + r]) return maps[i][1] + '/' + r; }
      var same = names[p.split('/').pop().toLowerCase()] || [];
      return same.length === 1 ? same[0] : p;
    }
    (S() ? S().list() : []).forEach(function (s) {
      var patch = {}, changed = false;
      var np = fix(s.note_path); if (np !== s.note_path) { patch.note_path = np; changed = true; }
      var dp = fix(s.debrief_path); if (dp !== s.debrief_path) { patch.debrief_path = dp; changed = true; }
      var notes = S().notesOf(s).map(function (n) { if (n.kind !== 'vault') return n; var q = fix(n.path); if (q !== n.path) changed = true; return q === n.path ? n : { kind: 'vault', path: q }; });
      var npcs = s.npcs.map(function (n) { var q = n.path ? fix(n.path) : n.path; if (q !== n.path) changed = true; return q === n.path ? n : Object.assign({}, n, { path: q }); });
      if (!changed) return;
      patch.notes = notes; patch.npcs = npcs;
      jobs.push(S().update(s.id, patch));
    });
    return Promise.all(jobs).then(function () { return jobs.length; });
  }
  var following = false;
  function followVault() {
    if (following || !V() || !V().notes().length) return Promise.resolve(0);
    following = true;
    var counts = vaultFolders(), maps = [];
    return loadOpDocs().then(function () {
      var jobs = [];
      Object.keys(opDocs).forEach(function (id) {
        var dir = opDocs[id].vault_folder;
        // The operation's Index note decides, wherever it has gone.
        var idx = opIndex(Object.assign({ operation_id: id }, opDocs[id]));
        if (idx && dir && idx.dir !== dir) { maps.push([dir, idx.dir]); jobs.push(setFolderDoc(id, idx.dir)); return; }
        if (idx && !dir) { jobs.push(setFolderDoc(id, idx.dir)); return; }
        if (!dir || counts[dir]) return;
        var to = movedTo(dir, id);
        if (!to) return;
        maps.push([dir, to]);
        jobs.push(setFolderDoc(id, to));
      });
      return Promise.all(jobs);
    }).then(function () { return repoint(maps); }).then(function (n) {
      if (maps.length && T() && T().reloadOps) T().reloadOps();
      if (maps.length || n) document.dispatchEvent(new CustomEvent('dg-acell-followed', { detail: { folders: maps, sessions: n } }));
      return maps.length + n;
    }).then(function (n) { following = false; return n; }, function (e) { following = false; console.error('a-cell: following the vault', e); return 0; });
  }
  // The Handler picks an operation's folder (Cells tab): its sessions follow.
  function setOpFolder(opId, dir) {
    var from = folderOf(opId);
    return setFolderDoc(opId, dir).then(function () { return repoint(from && from !== dir ? [[from, dir]] : []); })
      .then(function (n) { if (T() && T().reloadOps) T().reloadOps(); return n; });
  }
  var followT = 0;
  document.addEventListener('dg-vault', function () { if (!started) return; clearTimeout(followT); followT = setTimeout(followVault, 1500); });

  // Every operation that doesn't have its folder yet (old ones too).
  var backfilled = false;
  function backfillOps() {
    if (backfilled) return;
    backfilled = true;
    loadOpDocs().then(function () {
      var todo = operations().filter(function (o) { return !folderOf(o.operation_id); });
      return todo.reduce(function (p, o) { return p.then(function () { return ensureOpFolder(o).catch(function (e) { console.error('a-cell: operation folder', o.name, e); }); }); }, Promise.resolve());
    }).catch(function (e) { backfilled = false; console.error('a-cell: operation folders', e); });
  }
  function createOperation(name, cellId) {
    return window.dgAcellApi.post({ action: 'create_operation', name: name, cell_id: cellId }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || j.status !== 'OK') throw new Error((j && j.message) || 'Could not make the operation.');
      var op = { operation_id: j.operation_id, name: name, cell_id: cellId };
      return ensureOpFolder(op).catch(function () {}).then(function () {
        if (T() && T().reloadOps) T().reloadOps();
        return op;
      });
    });
  }
  /* ── The vault's layout (2026-11-05, the Handler's own) ──
     Cell folder (Cell-Index.md: the players, the operations' indexes) ›
     operation folder (Index - <Operation>.md, whose properties every note
     of the operation repeats; its session notes "SN- <Operation> - pt.N")
     › a folder per phase (NPCs/, Locations/, Investigation/).
     An operation is found by its Index note (its `operation:` property,
     or the note's name), not by folder names. A note A-Cell makes gets
     the Index's properties, `dat` (the day; a session note's: its date)
     and a tag for its type. An operation without an Index note keeps the
     older layout (<Operation>/Sessions, NPCs, Locations). */
  var TYPE_DIR = { npc: 'NPCs', location: 'Locations', investigation: 'Investigation' };
  var NOT_PHASE = { npcs: 1, locations: 1, investigation: 1, sessions: 1, attachments: 1, assets: 1, images: 1 };
  function dirOfPath(p) { p = String(p || ''); return p.indexOf('/') >= 0 ? p.slice(0, p.lastIndexOf('/')) : ''; }
  function baseOf(p) { return String(p || '').split('/').pop().replace(/\.md$/i, ''); }
  // Front matter as Obsidian writes it: each key with its own lines kept.
  function fmOf(md) {
    var m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(md || '');
    if (!m) return null;
    var props = [], cur = null;
    m[1].split(/\r?\n/).forEach(function (l) {
      var kv = /^([A-Za-z0-9_\-]+):(.*)$/.exec(l);
      if (kv) { cur = { key: kv[1], value: kv[2].trim(), items: [], raw: [l] }; props.push(cur); return; }
      if (!cur) return;
      cur.raw.push(l);
      var it = /^\s*-\s*(.*)$/.exec(l);
      if (it) cur.items.push(it[1].trim());
    });
    return { props: props, body: String(md).slice(m[0].length) };
  }
  function fmText(props) { return '---\n' + props.map(function (p) { return p.raw.join('\n'); }).join('\n') + '\n---\n'; }
  function prop(fm, k) { return fm ? fm.props.filter(function (x) { return x.key.toLowerCase() === k; })[0] || null : null; }
  function unq(v) { return String(v || '').replace(/^["']|["']$/g, '').replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim(); }
  function vals(p) { return p ? (p.items.length ? p.items : (p.value ? [p.value] : [])).map(unq).filter(Boolean) : []; }
  function mkProp(key, value, items) {
    var raw = [key + ':' + (value != null && value !== '' ? ' ' + value : '')];
    (items || []).forEach(function (i) { raw.push('  - ' + i); });
    return { key: key, value: value || '', items: (items || []).slice(), raw: raw };
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function opById(id) { return (operations() || []).filter(function (o) { return o.operation_id === id; })[0] || (opDocs[id] ? Object.assign({ operation_id: id }, opDocs[id]) : null); }
  // The operation's Index note: { path, dir, fm }, or null.
  function opIndex(op) {
    if (!op || !V()) return null;
    var k = folderKey(op.name), best = null;
    if (!k) return null;
    V().notes().forEach(function (n) {
      var b = baseOf(n.path);
      if (!/^index\s*-/i.test(b)) return;
      var fm = fmOf(n.content);
      var hit = vals(prop(fm, 'operation')).some(function (x) { return folderKey(x) === k; }) || folderKey(b.replace(/^index\s*-\s*/i, '')) === k;
      if (hit && (!best || n.path.length < best.path.length)) best = { path: n.path, dir: dirOfPath(n.path), fm: fm };
    });
    return best;
  }
  // The Cell's folder: where its Cell-Index.md sits.
  function cellDir(cell) {
    if (!cell || !V()) return '';
    var k = folderKey(cell.name), hit = '';
    V().notes().forEach(function (n) {
      if (folderKey(baseOf(n.path)) !== 'cellindex') return;
      var d = dirOfPath(n.path), fm = fmOf(n.content);
      if (folderKey(d.split('/').pop()) === k || vals(prop(fm, 'cell')).some(function (x) { return folderKey(x) === k; })) { if (!hit || d.length < hit.length) hit = d; }
    });
    return hit;
  }
  // An operation's phases: the folders right under its folder (not NPCs/, Locations/...).
  function phases(op) {
    var idx = opIndex(op);
    if (!idx) return [];
    var all = vaultFolders();
    return Object.keys(all).filter(function (d) { return dirOfPath(d) === idx.dir && d !== idx.dir && !NOT_PHASE[d.split('/').pop().toLowerCase()]; })
      .sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); });
  }
  function phaseOf(s) {
    var op = s && opById(s.operation_id);
    var ph = phases(op);
    if (s && s.phase && ph.indexOf(s.phase) >= 0) return s.phase;
    return ph.length === 1 ? ph[0] : '';
  }
  // Where a note of this type goes for this session.
  function typeDir(s, type) {
    var op = s && opById(s.operation_id), idx = opIndex(op);
    if (!idx) { var f = folderOf(s && s.operation_id); return (f ? f + '/' : '') + (TYPE_DIR[type] || ''); }
    return (phaseOf(s) || idx.dir) + (TYPE_DIR[type] ? '/' + TYPE_DIR[type] : '');
  }
  // The operation's properties for a new note, its `dat` and type tag, and any extra keys.
  function baseFm(op, type, date, extra) {
    var idx = opIndex(op), props = [];
    if (idx && idx.fm) idx.fm.props.forEach(function (p) { if (!/^(dat|date|tags|tag|type|dex|hp|wp|san)$/i.test(p.key)) props.push(p); });
    else if (op) {
      var c = A.cell(op.cell_id);
      if (c) props.push(mkProp('cell', '"[[' + (c.name || c.cell_id) + ']]"'));
      props.push(mkProp('operation', op.name));
    }
    props.push(mkProp('dat', date || today()));
    if (type) props.push(mkProp('tags', '', [type]));
    (extra || []).forEach(function (kv) { props.push(mkProp(kv[0], kv[1])); });
    return fmText(props);
  }
  // A note's text with the operation's properties: its own front matter (a
  // template's) keeps what it adds; the base ones come first.
  function withFm(md, op, type, date) {
    var own = fmOf(md), base = fmOf(baseFm(op, type, date));
    if (!own) return fmText(base.props) + String(md || '');
    var have = {};
    base.props.forEach(function (p) { have[p.key.toLowerCase()] = true; });
    return fmText(base.props.concat(own.props.filter(function (p) { return !have[p.key.toLowerCase()]; }))) + own.body;
  }
  // Keys set in a note's front matter, the rest of it untouched.
  function setFm(md, kvs) {
    var fm = fmOf(md);
    var props = fm ? fm.props.slice() : [], body = fm ? fm.body : String(md || '');
    kvs.forEach(function (kv) {
      var i = props.findIndex(function (p) { return p.key.toLowerCase() === kv[0]; }), np = mkProp(kv[0], kv[1]);
      if (i >= 0) props[i] = np; else props.push(np);
    });
    return fmText(props) + body;
  }
  // A note made an NPC: its numbers and the npc tag added, its other properties kept.
  function asNpc(md, npc) {
    var out = setFm(md, [['dex', npc.dex], ['hp', npc.hp], ['wp', npc.wp], ['san', npc.san]]), fm = fmOf(out), tg = prop(fm, 'tags');
    if (tg && vals(tg).some(function (v) { return v.toLowerCase() === 'npc'; })) return out;
    var props = fm.props.map(function (x) {
      if (x !== tg) return x;
      var items = x.items.slice();
      if (!items.length && x.value) x.value.replace(/^\[|\]$/g, '').split(',').forEach(function (v) { if (v.trim()) items.push(v.trim()); });
      items.push('npc');
      return mkProp(x.key, '', items);
    });
    if (!tg) props.push(mkProp('tags', '', ['npc']));
    return fmText(props) + fm.body;
  }
  // The next session note: "SN- <Operation> - pt.N" in the operation's folder.
  function sessionNotePath(s) {
    var op = s && opById(s.operation_id), idx = opIndex(op);
    if (!idx) return V().cleanPath(sessionsDir(s) + '/' + fileName(s.name));
    var n = 0;
    V().notes().forEach(function (x) { if (dirOfPath(x.path) === idx.dir) { var m = /\bpt\.?\s*(\d+)\s*$/i.exec(baseOf(x.path)); if (m) n = Math.max(n, +m[1]); } });
    vals(prop(idx.fm, 'sessions')).forEach(function (v) { var m = /\bpt\.?\s*(\d+)\s*$/i.exec(v); if (m) n = Math.max(n, +m[1]); });
    return V().cleanPath(idx.dir + '/SN- ' + fileName(op.name) + ' - pt.' + (n + 1));
  }
  // A new session note: the Index's properties, and the Index lists it.
  // The session's operation, waiting a moment for one just made (the
  // operations list catches up a beat after it's created).
  function opSoon(id) {
    if (!id || opById(id)) return Promise.resolve(opById(id));
    return new Promise(function (res) { var n = 0, t = setInterval(function () { if (opById(id) || ++n > 15) { clearInterval(t); res(opById(id)); } }, 200); });
  }
  function makeSessionNote(s, md) {
    return Promise.all([V().load().catch(function () {}), opSoon(s.operation_id)]).then(function (r) {
      var op = r[1], path = sessionNotePath(s);
      if (V().get(path)) return path;
      // Its properties (2026-11-18): the Index's when there is one, else at
      // least the Cell and the operation (baseFm) -- it used to write none
      // for an operation without an Index note.
      return V().save(path, op ? withFm(md, op, 'session', s.date || today()) : md, { why: 'session note for ' + (s.name || 'a session') }).then(function () { return listInIndex(op, path); }).then(function () { return path; });
    });
  }
  // A new note made from the note picker (+ New note): inside an operation's
  // folder it gets the operation's properties, like every note A-Cell makes
  // there (2026-11-18: it was a bare title). Null outside one.
  function newNoteText(path) {
    var best = null, bestDir = '';
    (operations() || []).forEach(function (o) {
      var i = opIndex(o), d = (i && i.dir) || folderOf(o.operation_id) || '';
      if (d && path.indexOf(d + '/') === 0 && d.length > bestDir.length) { best = o; bestDir = d; }
    });
    if (!best) return null;
    var title = baseOf(path).replace(/\.md$/i, '');
    return baseFm(best, '', today()) + '# ' + title + '\n\n';
  }
  function listInIndex(op, path) {
    var idx = opIndex(op);
    if (!idx) return Promise.resolve();
    var cur = (V().get(idx.path) || {}).content || '', fm = fmOf(cur), link = '"[[' + baseOf(path) + ']]"';
    if (!fm) return Promise.resolve();
    var p = prop(fm, 'sessions');
    if (p && vals(p).some(function (v) { return v.toLowerCase() === baseOf(path).toLowerCase(); })) return Promise.resolve();
    var props = fm.props.map(function (x) {
      if (x !== p) return x;
      // "sessions:" with an empty value then the list; an inline value becomes the first item.
      var items = x.items.slice(); if (!items.length && x.value) items.push(x.value);
      items.push(link);
      return mkProp(x.key, '', items);
    });
    if (!p) props.push(mkProp('sessions', '', [link]));
    return V().save(idx.path, fmText(props) + fm.body, { why: 'added ' + baseOf(path) + ' to sessions:' });
  }
  // A [[link]] to a note not written yet: where it goes, and its text.
  function forLink(name, from) {
    var op = null, idx = null;
    (operations() || []).forEach(function (o) {
      var i = opIndex(o);
      if (i && from && from.indexOf(i.dir + '/') === 0 && (!idx || i.dir.length > idx.dir.length)) { op = o; idx = i; }
    });
    if (!idx) return null;
    var rest = from.slice(idx.dir.length + 1), ph = rest.indexOf('/') >= 0 ? idx.dir + '/' + rest.split('/')[0] : '';
    if (ph && NOT_PHASE[ph.split('/').pop().toLowerCase()]) ph = '';
    if (!ph) {
      // From a session note: that session's phase.
      var s = (S() ? S().list() : []).filter(function (x) { return x.operation_id === op.operation_id && (x.note_path === from || S().notesOf(x).some(function (n) { return n.path === from; })); })[0];
      ph = s ? phaseOf(s) : '';
    }
    var path = V().cleanPath((ph || idx.dir) + '/' + fileName(name));
    return { path: path, content: baseFm(op, '', today()) + '# ' + name + '\n\n' };
  }
  // A new operation: its folder in the Cell's (beside Cell-Index.md), its Index note, listed in the Cell-Index.
  function makeOpIndex(op) {
    var c = A.cell(op.cell_id), cd = cellDir(c), dir = (cd ? cd + '/' : '') + fileName(op.name);
    var path = V().cleanPath(dir + '/Index - ' + fileName(op.name)), link = '[[Index - ' + fileName(op.name) + ']]';
    var props = [];
    if (c) props.push(mkProp('cell', '"[[' + (cd ? cd.split('/').pop() : (c.name || c.cell_id)) + ']]"'));
    props.push(mkProp('operation', '', [op.name]), mkProp('index', '', ['"' + link + '"']), mkProp('phases', ''), mkProp('sessions', ''), mkProp('dat', today()), mkProp('tags', '', ['index']));
    return (V().get(path) ? Promise.resolve() : V().save(path, fmText(props) + '\n# ' + op.name + '\n\n', { why: 'Index for the new operation ' + op.name })).then(function () {
      if (!cd) return null;
      var ci = V().notes().filter(function (n) { return dirOfPath(n.path) === cd && folderKey(baseOf(n.path)) === 'cellindex'; })[0];
      if (!ci || (ci.content || '').indexOf(link) >= 0) return null;
      return V().save(ci.path, String(ci.content || '').replace(/\s*$/, '') + '\n- ' + link + '\n', { why: 'linked ' + op.name + '\'s Index' });
    }).then(function () { return dir; });
  }

  // A form's Phase select, from its Operation select (hidden when the operation has none).
  function phaseOpts(f) {
    if (!f.phase) return;
    var op = opById(f.op.value), idx = opIndex(op), ph = phases(op), wrap = f.querySelector('[data-phasewrap]'), was = f.phase.value === '__new' ? (f.phase.getAttribute('data-was') || '') : (f.phase.value || f.phase.getAttribute('data-was') || '');
    var key = f.op.value + '|' + ph.join(',');
    if (f.phase.getAttribute('data-key') !== key) {
      f.phase.innerHTML = '<option value="">— the operation itself —</option>' + ph.map(function (d) { return '<option value="' + esc(d) + '"' + (d === was ? ' selected' : '') + '>' + esc(d.split('/').pop()) + '</option>'; }).join('') +
        (idx ? '<option value="__new">+ New phase…</option>' : '');
      f.phase.setAttribute('data-key', key);
    }
    // In the Handler's layout the select shows even before the first phase, so one can be made.
    if (wrap) wrap.hidden = !idx;
    if (wrap && !wrap.querySelector('[data-newphase]')) {
      wrap.insertAdjacentHTML('beforeend', '<span class="acm-newphase" data-newphase hidden><input type="text" placeholder="Phase name, e.g. Dorchester House" maxlength="80"><button type="button">Add</button></span>');
      var box = wrap.querySelector('[data-newphase]'), inp = box.querySelector('input');
      f.phase.addEventListener('change', function () {
        if (f.phase.value === '__new') { box.hidden = false; inp.focus(); }
        else { box.hidden = true; f.phase.setAttribute('data-was', f.phase.value); }
      });
      function add() {
        var name = inp.value.trim(), o = opById(f.op.value);
        if (!name || !o) { inp.focus(); return; }
        box.querySelector('button').disabled = true;
        makePhase(o, name).then(function (dir) {
          box.hidden = true; inp.value = ''; box.querySelector('button').disabled = false;
          f.phase.setAttribute('data-was', dir); f.phase.removeAttribute('data-key');
          phaseOpts(f);
          f.phase.value = dir;
          f.phase.dispatchEvent(new Event('change', { bubbles: true }));
        }, function (err) { box.querySelector('button').disabled = false; toast((err && err.message) || String(err)); });
      }
      box.querySelector('button').addEventListener('click', add);
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') { box.hidden = true; f.phase.value = f.phase.getAttribute('data-was') || ''; } });
    }
  }
  /* "+ New Cell…" and "+ New operation…" in a session form (2026-11-18): a
     Cell can be made with no Agents yet (its players come later), an
     operation in the Cell picked above. Both are selected once made. The
     form's selects are named cell and op; the submit reads newVal(). */
  function makeCell(name) {
    var cs = A.cells(), hand = {};
    cs.forEach(function (c) { if (c.handler) hand[c.handler] = (hand[c.handler] || 0) + 1; });
    var handler = Object.keys(hand).sort(function (a, b) { return hand[b] - hand[a]; })[0] || '';
    var id = 'cell_' + Date.now() + '_' + Math.floor(Math.random() * 100000).toString(36);
    return window.dgAcellApi.handler().then(function (F) {
      return F.firestore().collection('cells').doc(id).set({ name: name, handler: handler, member_codes: [], channel: '' });
    }).then(function () { return { cell_id: id, name: name }; });
  }
  function newVal(sel) { return sel && sel.value && sel.value.indexOf('__new') !== 0 ? sel.value : ''; }
  function newOpts(f) {
    if (!f.cell || !f.op || f.getAttribute('data-newopts')) return;
    f.setAttribute('data-newopts', '1');
    [['cell', '__newcell', '+ New Cell…', 'Cell name, e.g. Cell Kestrel'], ['op', '__newop', '+ New operation…', 'Operation name, e.g. Black Water']].forEach(function (k) {
      var sel = f[k[0]], box = document.createElement('span');
      sel.insertAdjacentHTML('beforeend', '<option value="' + k[1] + '">' + k[2] + '</option>');
      box.className = 'acm-newphase acm-newin'; box.hidden = true; box.setAttribute('data-newin', k[0]);
      box.innerHTML = '<input type="text" maxlength="60" placeholder="' + esc(k[3]) + '"><button type="button">Add</button><small class="acm-newok"></small>';
      var label = sel.closest('label') || sel;
      label.parentNode.insertBefore(box, label.nextSibling);
      sel.setAttribute('data-was', sel.value === k[1] ? '' : sel.value);
      var inp = box.querySelector('input'), ok = box.querySelector('small'), b = box.querySelector('button');
      sel.addEventListener('change', function () {
        if (sel.value !== k[1]) { box.hidden = true; sel.setAttribute('data-was', sel.value); return; }
        ok.textContent = '';
        if (k[0] === 'op' && !newVal(f.cell)) {
          sel.value = sel.getAttribute('data-was') || '';
          toast('Pick the Cell first (or make one): the operation is made in it.');
          return;
        }
        box.hidden = false; inp.focus();
      });
      function add() {
        var name = inp.value.trim();
        if (!name) { inp.focus(); return; }
        b.disabled = true;
        var job = k[0] === 'cell' ? makeCell(name).then(function (c) { return { id: c.cell_id, name: name, note: name + ' made: no Agents yet. Add them on the Cells tab later.' }; })
          : createOperation(name, newVal(f.cell)).then(function (o) { return { id: o.operation_id, name: name, cell: o.cell_id, note: 'Made in ' + ((A.cell(o.cell_id) || {}).name || 'the Cell') + ': its Evidence folder and its vault folder with an Index note.' }; });
        job.then(function (r) {
          b.disabled = false; inp.value = ''; box.hidden = true;
          var o = document.createElement('option');
          o.value = r.id; o.textContent = r.name; if (r.cell) o.setAttribute('data-cell', r.cell);
          sel.insertBefore(o, sel.querySelector('option[value="' + k[1] + '"]'));
          sel.value = r.id; sel.setAttribute('data-was', r.id);
          var note = f.querySelector('[data-newnote="' + k[0] + '"]');
          if (!note) { note = document.createElement('small'); note.className = 'acm-note acm-newnote'; note.setAttribute('data-newnote', k[0]); box.parentNode.insertBefore(note, box.nextSibling); }
          note.textContent = r.note;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          // A new operation's Phase select once the operations list has it.
          if (k[0] === 'op') { var n = 0, t = setInterval(function () { if (opById(r.id) || ++n > 15) { clearInterval(t); phaseOpts(f); f.dispatchEvent(new Event('change', { bubbles: true })); } }, 200); }
        }, function (err) { b.disabled = false; toast((err && err.message) || String(err)); });
      }
      b.addEventListener('click', add);
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); add(); }
        if (e.key === 'Escape') { box.hidden = true; sel.value = sel.getAttribute('data-was') || ''; }
      });
    });
  }
  // A new phase (2026-11-08): its folder under the operation's, with a note of its own
  // (the operation's properties, tag phase), and a link in the Index's phases:.
  function makePhase(op, name) {
    var idx = opIndex(op);
    if (!idx) return Promise.reject(new Error('This operation has no Index note to put the phase under.'));
    var dir = idx.dir + '/' + fileName(name), path = V().cleanPath(dir + '/' + fileName(name));
    var have = phases(op).filter(function (d) { return folderKey(d.split('/').pop()) === folderKey(name); })[0];
    if (have) return Promise.resolve(have);
    var md = baseFm(op, 'phase', today()) + '# ' + name + '\n\n## Investigation\n\n## Locations\n\n## NPCs\n';
    return (V().get(path) ? Promise.resolve() : V().save(path, md, { why: 'new phase ' + name + ' of ' + op.name })).then(function () {
      var cur = (V().get(idx.path) || {}).content || '', fm = fmOf(cur), link = '"[[' + baseOf(path) + ']]"';
      if (!fm) return null;
      var p = prop(fm, 'phases');
      if (p && vals(p).some(function (v) { return v.toLowerCase() === baseOf(path).toLowerCase(); })) return null;
      var props = fm.props.map(function (x) {
        if (x !== p) return x;
        var items = x.items.slice(); if (!items.length && x.value) items.push(x.value);
        items.push(link);
        return mkProp(x.key, '', items);
      });
      if (!p) props.push(mkProp('phases', '', [link]));
      return V().save(idx.path, fmText(props) + fm.body, { why: 'added the phase ' + name + ' to phases:' });
    }).then(function () { return dir; });
  }
  function sessionsDir(s) { var f = folderOf(s && s.operation_id); return f ? f + '/Sessions' : 'Sessions'; }
  function npcDir(s) { return typeDir(s, 'npc'); }

  /* ── NPCs: a note each, in the operation's NPCs folder ── */
  function npcMd(n) {
    return '---\ntype: npc\ndex: ' + (n.dex || '') + '\nhp: ' + (n.hp == null ? '' : n.hp) + '\nwp: ' + (n.wp == null ? '' : n.wp) + '\nsan: ' + (n.san == null ? '' : n.san) + '\n---\n# ' + n.name + '\n\n' + (n.note || '') + '\n';
  }
  function parseNpc(md) {
    var m = /^---\n([\s\S]*?)\n---/.exec(md || ''), out = {};
    if (!m) return null;
    m[1].split('\n').forEach(function (l) { var kv = /^(\w+):\s*(.*)$/.exec(l); if (kv) out[kv[1].toLowerCase()] = kv[2].trim(); });
    if (out.type !== 'npc' && out.dex == null) return null;
    var h = /^#\s+(.+)$/m.exec(md);
    return { name: h ? h[1].trim() : '', dex: +out.dex || 0, hp: out.hp === '' || out.hp == null ? null : +out.hp, wp: out.wp === '' || out.wp == null ? null : +out.wp, san: out.san === '' || out.san == null ? null : +out.san };
  }
  // Saves the NPC as a note (or updates its numbers) and returns its path.
  function npcNote(n, s) {
    var path = n.path || V().cleanPath(npcDir(s) + '/' + fileName(n.name));
    return V().load().catch(function () {}).then(function () {
      var cur = V().get(path), op = s && opById(s.operation_id);
      var nums = [['dex', n.dex || ''], ['hp', n.hp == null ? '' : n.hp], ['wp', n.wp == null ? '' : n.wp], ['san', n.san == null ? '' : n.san]];
      // In the Handler's layout: the operation's properties, tagged npc.
      var why = 'NPC: DEX ' + (n.dex || '—') + ' · HP ' + (n.hp == null ? '—' : n.hp) + ' · WP ' + (n.wp == null ? '—' : n.wp) + ' · SAN ' + (n.san == null ? '—' : n.san);
      if (!cur) return V().save(path, opIndex(op) ? baseFm(op, 'npc', today(), nums) + '# ' + n.name + '\n\n' + (n.note || '') + '\n' : npcMd(n), { why: why });
      // Its numbers change; the rest of its properties stay as they are.
      if (fmOf(cur.content)) return V().save(path, setFm(cur.content, nums), { why: why });
      var md = cur.content || '', fm = /^---\n[\s\S]*?\n---\n?/.exec(md);
      var rest = fm ? md.slice(fm[0].length) : md;
      return V().save(path, npcMd({ name: n.name, dex: n.dex, hp: n.hp, wp: n.wp, san: n.san }).replace(/# [^\n]*\n\n\n$/, '') + (fm ? rest : '\n' + md), { why: why });
    }).then(function () { return path; });
  }
  // The operation's NPCs (notes with an npc header) not already in the session.
  function folderNpcs(s) {
    var dir = npcDir(s) + '/', have = {};
    (s ? s.npcs : []).forEach(function (n) { if (n.path) have[n.path] = true; have[(n.name || '').toLowerCase()] = true; });
    return V().notes().filter(function (n) { return n.path.indexOf(dir) === 0; }).map(function (n) {
      var p = parseNpc(n.content);
      return p && p.name ? Object.assign(p, { path: n.path }) : null;
    }).filter(function (p) { return p && !have[p.path] && !have[p.name.toLowerCase()]; });
  }

  /* ── More ── */
  // 2026-12-07 (v3.35.0): Notes, Music, Sheet, the ID creator and Uploaded
  // pages moved to the tabs (Library, Agents → Table, New evidence → ID
  // card); the Prep · Play · Debrief switch is the Session screen's.
  function moreSheet() {
    var w = sheet('<h2 class="acm-h">More</h2>' + [
      ['cells', 'Cells & operations', 'Members, channels, operations', 'cells'], ['customise', 'Customise', 'The Session screen\'s blocks', 'settings'],
      ['@look', 'Look: ' + (window.dgAcellLook ? window.dgAcellLook.label() : 'Terminal'), 'Terminal (dark), Classic, or Follow the device', 'grid'], ['@radio', 'Tune in', 'Listen to a channel here', 'radio'],
      ['@clock', 'Clock', 'This session\'s operation: its time, events and calendar', 'grid'],
      ['@arrival', 'The Arrival', 'The King in Yellow countdown on a Cell\'s screens', 'grid'],
      ['@desk', 'Computer layout', 'The folder and its tabs', 'grid'], ['@out', 'Clearance', 'Back to the start page', 'back']
    ].map(function (r) { return '<button type="button" class="acm-mrow" data-acm-go="' + r[0] + '">' + I(r[3]) + '<span><b>' + esc(r[1]) + '</b><small>' + esc(r[2]) + '</small></span></button>'; }).join(''), { cls: 'acm-more' });
    return w;
  }
  function modeSeg() {
    return '<div class="acm-seg acm-modes">' + [['prep', 'Prep'], ['play', 'Play'], ['debrief', 'Debrief']].map(function (m) {
      return '<button type="button" class="' + (st.mode === m[0] ? 'on' : '') + '" data-acm-mode="' + m[0] + '">' + m[1] + '</button>';
    }).join('') + '</div>';
  }

  /* ── Sessions ── */
  function sessionsSheet() {
    var list = S().list(), cur = sess(), ops = operations(), groups = {};
    list.forEach(function (s) { var k = s.operation_id || ''; (groups[k] = groups[k] || []).push(s); });
    var keys = Object.keys(groups).sort(function (a, b) { return (a ? 0 : 1) - (b ? 0 : 1); });
    var html = '<h2 class="acm-h">Sessions</h2>' + (list.length ? keys.map(function (k) {
      var o = ops.filter(function (x) { return x.operation_id === k; })[0];
      return lab(o ? o.name + ' · operation' : 'No operation') + '<div class="acm-card">' + groups[k].map(function (s) {
        var c = A.cell(s.cell_id);
        return '<button type="button" class="acm-row" data-acm="pick-session" data-id="' + esc(s.id) + '"><span class="acm-g"><b>' + esc(s.name) + '</b><small>' +
          esc([s.date, s.state === 'debriefed' ? 'debriefed' : s.state === 'played' ? 'played' : 'prep', c && (c.name || c.cell_id)].filter(Boolean).join(' · ')) + '</small></span>' +
          (cur && cur.id === s.id ? '<span class="acm-now">now</span>' : '') + '</button>';
      }).join('') + '</div>';
    }).join('') : '<p class="acm-none">No sessions yet.</p>') +
      '<div class="acm-g2">' + btn('New session', 'new-session', 'k') + btn('New operation', 'new-op') + '</div>';
    sheet(html);
  }
  function opSheet(cb) {
    var cs = A.cells(), s = sess();
    var w = sheet('<h2 class="acm-h">New operation</h2><form class="acm-form" data-form="op">' +
      '<label>Name<input name="name" required placeholder="Pale Lantern"></label>' +
      '<label>Cell<select name="cell">' + cs.map(function (c) { return '<option value="' + esc(c.cell_id) + '"' + (s && s.cell_id === c.cell_id ? ' selected' : '') + '>' + esc(c.name || c.cell_id) + '</option>'; }).join('') + '</select></label>' +
      '<p class="acm-note">Makes its Evidence folder in the Cell, and a folder in your vault: Sessions, NPCs, Locations and an overview note.</p>' +
      '<button class="acm-btn k w">Make the operation</button></form>', { hold: true });
    var f = w.querySelector('form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = f.elements['name'].value.trim();
      if (!name || !f.cell.value) return;
      f.querySelector('button').disabled = true;
      createOperation(name, f.cell.value).then(function (op) { w.close(); toast('Operation made: ' + name); if (cb) cb(op); }, function (err) {
        f.querySelector('button').disabled = false; toast((err && err.message) || String(err));
      });
    });
  }

  /* ── Templates: vault notes in Templates/ named "Session — …" ── */
  var BUILTIN = [{ name: 'Investigation night', md: '# {{session}}\n\n## Briefing\n\n- [ ] \n\n## Investigation\n\n- [ ] \n\n## Complication\n\n- [ ] \n\n## Climax\n\n- [ ] \n\n## Aftermath\n\n- [ ] \n' },
    { name: 'One scene', md: '# {{session}}\n\n## Scene 1\n\n- [ ] \n' }];
  function templates() {
    var vt = V().notes().filter(function (n) { return /^Templates\/Session — .+\.md$/.test(n.path); }).map(function (n) {
      return { name: n.path.replace(/^Templates\/Session — /, '').replace(/\.md$/, ''), md: n.content || '', path: n.path };
    });
    var names = {};
    vt.forEach(function (t) { names[t.name] = true; });
    return vt.concat(BUILTIN.filter(function (t) { return !names[t.name]; }));
  }
  function scenesOf(md) { return (V().headings(md || '', 2) || []).map(function (h) { return h.title; }); }
  function saveTemplate(s, name) {
    var md = ((s.note_path && V().get(s.note_path)) || {}).content || '';
    var keep = md.split('\n').filter(function (l) { return /^#{1,6}\s/.test(l) || /^\s*- \[[ xX]\]/.test(l); }).map(function (l) {
      if (/^#\s/.test(l)) return '# {{session}}';
      return l.replace(/^(\s*- \[)[xX](\])/, '$1 $2');
    });
    var body = keep.join('\n').replace(/(\n?## )/g, '\n$1').replace(/^\n+/, '') + '\n';
    return V().save('Templates/Session — ' + fileName(name) + '.md', body);
  }

  /* New session: blank, from a template, or a copy of another. */
  screen('new-session', {
    render: function (arg) {
      var from = (arg && arg.from) || '', s0 = from ? S().get(from) : null, cs = A.cells(), ops = operations(), tpls = templates(), base = s0 || sess();
      var how = (arg && arg.how) || (s0 ? 'copy' : 'template');
      return {
        bar: { title: s0 ? 'Duplicate session' : 'New session', sub: base ? (A.cell(base.cell_id) || {}).name || '' : '', back: true },
        html: '<div class="acm-fold"><form class="acm-form" data-form="session">' +
          lab('Start from') + '<div class="acm-seg" data-seg="how">' + [['blank', 'Blank'], ['template', 'Template'], ['copy', 'Copy of…']].map(function (h) { return '<button type="button" class="' + (how === h[0] ? 'on' : '') + '" data-how="' + h[0] + '">' + h[1] + '</button>'; }).join('') + '</div>' +
          '<label data-show="template">Template<select name="tpl">' + tpls.map(function (t, i) { return '<option value="' + i + '">' + esc(t.name) + '</option>'; }).join('') + '</select><small class="acm-note" data-tplscenes></small></label>' +
          '<label data-show="copy">Copy of<select name="from">' + S().list().map(function (x) { return '<option value="' + esc(x.id) + '"' + (s0 && s0.id === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select><small class="acm-note">Its notes, scenes, NPCs and evidence; not what happened in play.</small></label>' +
          '<label>Name<input name="name" required value="' + esc(s0 ? s0.name + ' (copy)' : '') + '" placeholder="Session 5 — The lamp room"></label>' +
          '<label>Date<input name="date" type="date" value="' + esc(new Date().toISOString().slice(0, 10)) + '"></label>' +
          '<div class="acm-g2"><label>Cell<select name="cell"><option value="">— none yet —</option>' + cs.map(function (c) { return '<option value="' + esc(c.cell_id) + '"' + (base && base.cell_id === c.cell_id ? ' selected' : '') + '>' + esc(c.name || c.cell_id) + '</option>'; }).join('') + '</select></label>' +
          '<label>Operation<select name="op"><option value="">— none —</option>' + ops.map(function (o) { return '<option value="' + esc(o.operation_id) + '"' + (base && base.operation_id === o.operation_id ? ' selected' : '') + '>' + esc(o.name) + '</option>'; }).join('') + '</select></label></div>' +
          '<label data-phasewrap hidden>Phase<select name="phase"></select></label>' +
          '<p class="acm-note" data-where></p><button class="acm-btn k w">Create the session</button></form></div>',
        after: function (el) {
          var f = el.querySelector('form');
          function sync() {
            var h = f.getAttribute('data-how') || how;
            Array.prototype.forEach.call(f.querySelectorAll('[data-show]'), function (x) { x.hidden = x.getAttribute('data-show') !== h; });
            Array.prototype.forEach.call(f.querySelectorAll('[data-how]'), function (b) { b.classList.toggle('on', b.getAttribute('data-how') === h); });
            var t = tpls[+f.tpl.value];
            f.querySelector('[data-tplscenes]').textContent = t ? 'Scenes: ' + scenesOf(t.md).join(' · ') : '';
            phaseOpts(f);
            var where = sessionNotePath({ operation_id: newVal(f.op), name: f.elements['name'].value || 'Session', phase: f.phase && f.phase.value !== '__new' ? f.phase.value : '' });
            f.querySelector('[data-where]').textContent = 'Its note: ' + where + (newVal(f.op) ? ' · the operation\'s tapes come along.' : '');
          }
          f.setAttribute('data-how', how);
          newOpts(f);
          f.addEventListener('click', function (e) { var b = e.target.closest('[data-how]'); if (b) { f.setAttribute('data-how', b.getAttribute('data-how')); sync(); } });
          f.addEventListener('input', sync); f.addEventListener('change', sync);
          sync();
          f.addEventListener('submit', function (e) {
            e.preventDefault();
            var h = f.getAttribute('data-how'), name = f.elements['name'].value.trim() || 'Untitled session';
            var fields = { name: name, date: f.date.value, cell_id: newVal(f.cell), operation_id: newVal(f.op), phase: f.phase && f.phase.value !== '__new' ? f.phase.value : '' };
            // 2026-12-06: a session with an operation but no Cell takes the operation's (the mat had no Cell to open).
            if (!fields.cell_id && fields.operation_id) { var fop = opById(fields.operation_id); if (fop && fop.cell_id) fields.cell_id = fop.cell_id; }
            var src = h === 'copy' ? S().get(f.from.value) : null;
            if (src) ['evidence', 'npcs', 'pads', 'tracks'].forEach(function (k) { fields[k] = JSON.parse(JSON.stringify(src[k] || [])); });
            f.querySelector('button.k').disabled = true;
            var op = operations().filter(function (o) { return o.operation_id === fields.operation_id; })[0];
            (op ? ensureOpFolder(op).catch(function () {}) : Promise.resolve()).then(function () {
              var md;
              if (h === 'blank') md = '# ' + name + '\n\n## Scene 1\n\n';
              else if (h === 'template') md = (tpls[+f.tpl.value] || BUILTIN[0]).md.replace(/\{\{session\}\}/g, name);
              else md = (((src && src.note_path && V().get(src.note_path)) || {}).content || '# ' + name + '\n').replace(/^# .*$/m, '# ' + name);
              return makeSessionNote(fields, md).then(function (path) {
                fields.note_path = path;
                return S().create(fields);
              });
            }).then(function () { toast('Session made: ' + name); go('desk', null, { replace: true }); }, function (err) {
              f.querySelector('button.k').disabled = false; toast((err && err.message) || String(err));
            });
          });
        }
      };
    }
  });

  function sessionActions(s) {
    if (!s) return;
    var w = sheet('<h2 class="acm-h">' + esc(s.name) + '</h2>' + [
      ['dup', 'Duplicate session', 'a copy with its notes, scenes, NPCs, evidence', 'copy'], ['tpl', 'Save as template', 'its scene headings and checklist, for new sessions', 'template'],
      ['rename', 'Rename, date, Cell', '', 'edit'], ['move', 'Move to another operation', (opOf(s) || {}).name || 'none', 'operation'],
      ['templates', 'Templates', templates().length + ' to start from', 'template'], ['del', 'Delete session', 'its note stays in the vault', 'trash']
    ].map(function (r) { return '<button type="button" class="acm-mrow' + (r[0] === 'del' ? ' red' : '') + '" data-sa="' + r[0] + '">' + I(r[3]) + '<span><b>' + esc(r[1]) + '</b><small>' + esc(r[2]) + '</small></span></button>'; }).join(''));
    w.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sa]');
      if (!b) return;
      var a = b.getAttribute('data-sa');
      w.close();
      if (a === 'dup') go('new-session', { from: s.id, how: 'copy' });
      else if (a === 'tpl') nameSheet('Save as template', 'Template name', s.name.replace(/^Session \d+\s*[—-]\s*/, ''), function (n) { return saveTemplate(s, n).then(function () { toast('Template saved: Templates/Session — ' + fileName(n)); }); });
      else if (a === 'rename') A.editSession(s);
      else if (a === 'move') moveSheet(s);
      else if (a === 'templates') templatesSheet();
      else if (a === 'del') A.ask('Delete “' + s.name + '”? Its note stays in the vault.', 'Delete', 'Keep it').then(function (y) { if (y) { S().remove(s.id); go('session', null, { replace: true }); } });
    });
  }
  function nameSheet(title, label, val, done) {
    var w = sheet('<h2 class="acm-h">' + esc(title) + '</h2><form class="acm-form"><label>' + esc(label) + '<input name="v" required value="' + esc(val || '') + '"></label><button class="acm-btn k w">Save</button></form>', { hold: true });
    var f = w.querySelector('form');
    setTimeout(function () { f.v.focus(); f.v.select(); }, 50);
    f.addEventListener('submit', function (e) { e.preventDefault(); var v = f.v.value.trim(); if (!v) return; Promise.resolve(done(v)).then(function () { w.close(); }, function (err) { toast((err && err.message) || String(err)); }); });
  }
  function moveSheet(s) {
    var w = sheet('<h2 class="acm-h">Move to an operation</h2><div class="acm-card">' + operations().map(function (o) {
      return '<button type="button" class="acm-row" data-op="' + esc(o.operation_id) + '"><span class="acm-g"><b>' + esc(o.name) + '</b><small>' + esc((A.cell(o.cell_id) || {}).name || '') + '</small></span>' + (o.operation_id === s.operation_id ? '<span class="acm-now">now</span>' : '') + '</button>';
    }).join('') + '</div>' + btn('No operation', 'noop', 'w'));
    w.addEventListener('click', function (e) {
      var b = e.target.closest('[data-op],[data-acm="noop"]');
      if (!b) return;
      S().update(s.id, { operation_id: b.getAttribute('data-op') || '' });
      w.close(); toast('Moved.');
    });
  }
  function templatesSheet() {
    var w = sheet('<h2 class="acm-h">Session templates</h2><p class="acm-note">Notes in your vault named Templates/Session — …; edit them in Notes or in Obsidian.</p><div class="acm-card">' + templates().map(function (t) {
      return '<div class="acm-row"><span class="acm-g"><b>' + esc(t.name) + '</b><small>' + esc(scenesOf(t.md).join(' · ') || 'no scenes') + '</small></span>' + (t.path ? '<button type="button" class="acm-btn s" data-open="' + esc(t.path) + '">Open</button>' : '<span class="acm-note">built in</span>') + '</div>';
    }).join('') + '</div>');
    w.addEventListener('click', function (e) { var b = e.target.closest('[data-open]'); if (b) { w.close(); openNote(b.getAttribute('data-open')); } });
  }
  function openNote(path) { if (window.dgAcmNotes) window.dgAcmNotes.open(path); else A.openNote(path); }

  /* ── The add sheet: post-its ── */
  var PREP_ADD = [['ev', 'Evidence', 'photo, file, text, ID card', 'y'], ['sess', 'New Session', 'blank, template or a copy', 'y'], ['snote', 'Session note', 'vault, Doc, HTML page', 'or'], ['npc', 'NPC', 'DEX · HP · WP · SAN', 'pu'],
    ['anote', 'Agent note', 'into an Agent\'s file', 'pk'], ['tape', 'Tape', 'for this session', 'wh'], ['cell', 'Cell', 'a group of Agents', 'bl'], ['op', 'Operation', 'evidence folders, sessions, tapes', 'gr']];
  var PLAY_ADD = [['qnote', 'Quick note', 'the session or an Agent', 'y'], ['qev', 'Add evidence', 'quickly, to the Cell and operation', 'gr'], ['rel', 'Release evidence', 'hand it to the players', 'or'], ['npc', 'NPC', 'into initiative', 'pu'],
    ['agent', 'Agent', 'their sheet, read only', 'pk'], ['console', 'Tape', 'the console: decks, tracks, loops', 'bl'], ['notes', 'Session notes', 'the notes for this game', 'gr'], ['dice', 'Dice', 'live rolls', 'y'], ['clock', 'Clock', 'the operation\'s time', 'or'], ['end', 'End the game', 'to Debrief', 'wh']];
  var ADD_ACTIONS = {};
  function addSheet() {
    var set = st.mode === 'play' ? PLAY_ADD : PREP_ADD;
    var rot = [-1.2, 1, 0.8, -0.7, -0.5, 1.1, 0.6, -1];
    var w = sheet('<h2 class="acm-h">' + (st.mode === 'play' ? 'During the game' : 'Add') + '</h2><div class="acm-pis">' + set.map(function (p, i) {
      return '<button type="button" class="acm-pi c-' + p[3] + '" style="--r:' + rot[i % rot.length] + 'deg" data-add="' + p[0] + '"><b>' + esc(p[1]) + '</b><small>' + esc(p[2]) + '</small></button>';
    }).join('') + '</div>', { cls: 'acm-addsheet', onClose: function () { fab.classList.remove('open'); } });
    fab.classList.add('open');
    w.addEventListener('click', function (e) {
      var b = e.target.closest('[data-add]');
      if (!b) return;
      w.close();
      var f = ADD_ACTIONS[b.getAttribute('data-add')];
      if (f) f();
    });
  }
  // Play's tab bar has Evidence where Notes was (2026-11-03); the notes are here.
  ADD_ACTIONS.notes = function () { go('notebook'); };
  ADD_ACTIONS.ev = function () { evNewSheet(); };
  /* New evidence (2026-12-07): a photo, a file, a text, or an NPC's ID card
     (the ID creator, which used to be its own screen in More). */
  function evNewSheet() {
    var w = sheet('<h2 class="acm-h">New evidence</h2>' + [['photo', 'Take a photo', 'or pick one from the phone', 'camera'], ['file', 'Upload a file', 'PDF or image', 'upload'], ['text', 'Write a text', 'with headings, lists, quotes', 'edit'], ['idcard', 'Make an ID card', 'an NPC\'s card, filed as evidence', 'idcard']]
      .map(function (r) { return '<button type="button" class="acm-mrow" data-evn="' + r[0] + '">' + I(r[3]) + '<span><b>' + esc(r[1]) + '</b><small>' + esc(r[2]) + '</small></span></button>'; }).join(''), { cls: 'acm-evnew' });
    w.addEventListener('click', function (e) {
      var r = e.target.closest('[data-evn]');
      if (!r) return;
      var k = r.getAttribute('data-evn'), s = sess();
      w.close();
      if (k === 'idcard') { go('ids'); return; }
      go('evidence');
      setTimeout(function () {
        if (!E()) return;
        E().newItem(s ? { cell_id: s.cell_id, operation_id: s.operation_id } : null);
        var inp = document.getElementById('evidence-new-photo'), t = document.getElementById('evidence-new-title');
        if (k === 'text' && t) t.focus();
        else if (inp) { inp.setAttribute('accept', k === 'photo' ? 'image/*' : 'image/*,application/pdf'); if (k === 'photo') inp.setAttribute('capture', 'environment'); else inp.removeAttribute('capture'); inp.click(); }
      }, 80);
    });
  }
  ADD_ACTIONS.cell = function () { go('cells'); setTimeout(function () { var b = document.getElementById('cells-create-btn'); if (b) b.click(); }, 60); };
  ADD_ACTIONS.op = function () { opSheet(); };
  ADD_ACTIONS.anote = function () { agentNoteSheet(); };
  ADD_ACTIONS.snote = function () { var s = sess(); if (!s) { toast('Choose a session first.'); sessionsSheet(); return; } go('desk', { seg: 'notes' }); setTimeout(function () { noteSheet(s); }, 60); };
  ADD_ACTIONS.tape = function () {
    var s = sess(), op = opOf(s);
    if (!T()) return;
    T().create({ name: (op ? op.name : (s ? s.name : 'Session')) + ' · tape ' + ((op ? T().forOperation(op.operation_id).length : 0) + 1), scope: op ? 'operation' : 'cell', operation_id: op ? op.operation_id : '', cell_id: s ? s.cell_id : '' })
      .then(function (t) { editTape(t.id); });
  };
  // 2026-12-06: a tape opens in its own editor on the phone (assets/acell-tape-editor.js).
  function editTape(id) {
    if (window.dgTapeEditor) { window.dgTapeEditor.open(id); return; }
    go('music'); setTimeout(function () { if (window.dgAcLibrary) window.dgAcLibrary.openTape(id); }, 80);
  }
  ADD_ACTIONS.sess = function () { go('new-session'); };
  ADD_ACTIONS.end = function () { setMode('debrief'); };
  ADD_ACTIONS.pads = function () { go('pads'); };
  ADD_ACTIONS.dice = function () { go('dice'); };
  ADD_ACTIONS.clock = function () { go('clock'); };
  // Tape (Play, 2026-10-30): the Music tab, at the console.
  ADD_ACTIONS.console = function () {
    go('music');
    setTimeout(function () { var c = document.getElementById('ac-console'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'start' }); }, 120);
  };

  // A note on an Agent (or on the session), into their player file.
  function agentNoteSheet(code) {
    var s = sess(), ms = agentsByDex(s);
    var pick = code || (ms[0] ? ms[0].code : '');
    var w = sheet('<h2 class="acm-h">Agent note</h2><div class="acm-faces">' + ms.map(function (a) {
      return '<button type="button" class="acm-face' + (a.code === pick ? ' on' : '') + '" data-code="' + esc(a.code) + '">' + photo(a.code) + '<span>' + esc(a.name.split(' ').pop()) + '</span></button>';
    }).join('') + '</div><form class="acm-form"><textarea name="t" rows="3" required placeholder="What you noticed…"></textarea>' +
      '<p class="acm-note" data-to></p><button class="acm-btn k w">Save</button></form>', { hold: true, cls: 'acm-kb' });
    var f = w.querySelector('form');
    function to() { var a = A.agent(pick); f.querySelector('[data-to]').textContent = a ? 'Goes to ' + A.playerPath(a) + ' · Handler notes' : ''; }
    to();
    setTimeout(function () { f.t.focus(); }, 60);
    w.addEventListener('click', function (e) {
      var b = e.target.closest('.acm-face');
      if (!b) return;
      pick = b.getAttribute('data-code');
      Array.prototype.forEach.call(w.querySelectorAll('.acm-face'), function (x) { x.classList.toggle('on', x === b); });
      to();
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = f.t.value.trim(), P = window.dgAcPlayers;
      if (!t || !pick || !P) return;
      f.querySelector('button').disabled = true;
      P.ensureFile(pick).then(function (path) { return P.append(path, 'Handler notes', ['- ' + P.stamp(sess()) + ' · ' + t]); }).then(function () { w.close(); toast('Saved in their file.'); },
        function (err) { f.querySelector('button').disabled = false; toast((err && err.message) || String(err)); });
    });
  }

  // A new NPC: a note in the operation's NPCs folder, and (if asked) in the session / initiative.
  function npcSheet(opts) {
    opts = opts || {};
    var s = sess();
    var vals = { dex: 10, hp: 10, wp: 10, san: 0 };
    var w = sheet('<h2 class="acm-h">New NPC</h2><form class="acm-form"><input name="name" required placeholder="Name">' +
      ['dex', 'hp', 'wp', 'san'].map(function (k) { return '<div class="acm-step"><b>' + k.toUpperCase() + '</b><span><button type="button" data-st="' + k + '" data-d="-1">−</button><strong data-v="' + k + '">' + vals[k] + '</strong><button type="button" data-st="' + k + '" data-d="1">+</button></span></div>'; }).join('') +
      (s ? '<div class="acm-kv"><span><b>In ' + esc(s.name) + '</b><small>also a note in ' + esc(npcDir(s)) + '</small></span>' + sw(true, 'data-in') + '</div>' : '') +
      '<div class="acm-g2"><button class="acm-btn k" data-go="save">Save</button><button class="acm-btn" type="submit" data-go="init">Save + into initiative</button></div></form>', { hold: true });
    var f = w.querySelector('form'), how = 'save';
    w.addEventListener('click', function (e) {
      var b = e.target.closest('[data-st]');
      if (b) { var k = b.getAttribute('data-st'); vals[k] = Math.max(0, Math.min(99, vals[k] + +b.getAttribute('data-d'))); w.querySelector('[data-v="' + k + '"]').textContent = vals[k]; return; }
      var t = e.target.closest('[data-in]');
      if (t) { t.classList.toggle('on'); t.setAttribute('aria-checked', String(t.classList.contains('on'))); return; }
      var g = e.target.closest('[data-go]');
      if (g) how = g.getAttribute('data-go');
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = f.elements['name'].value.trim();
      if (!name) return;
      var inS = !s ? false : w.querySelector('[data-in]').classList.contains('on') || how === 'init';
      var npc = { name: name, dex: vals.dex, hp: vals.hp, wp: vals.wp, san: vals.san };
      Array.prototype.forEach.call(f.querySelectorAll('button'), function (b) { b.disabled = true; });
      npcNote(npc, s).then(function (path) {
        npc.path = path;
        if (inS) return S().update(s.id, { npcs: (S().get(s.id) || s).npcs.concat([npc]) });
      }).then(function () { w.close(); toast(inS ? name + ' is in ' + s.name + '.' : name + ' saved in ' + npcDir(s) + '.'); if (opts.done) opts.done(npc); },
        function (err) { Array.prototype.forEach.call(f.querySelectorAll('button'), function (b) { b.disabled = false; }); toast((err && err.message) || String(err)); });
    });
    setTimeout(function () { f.elements['name'].focus(); }, 60);
  }
  ADD_ACTIONS.npc = function () { npcSheet(); };

  /* ── The Session screen (v3.35.0): the session's header, then its blocks ──
     2026-12-07 (the Handler's pick of the new layout): the dashboard and
     the four-part Session prep desk were two screens about the same
     session. Now one: the header (switch, Prep / Play / Debrief, Play,
     Edit) and the blocks, each the part it used to be on the desk. Which
     blocks show, and their order: Customise (More), per device. */
  var BLOCKS = [
    ['cell', 'The Cell', 'the Agents, by DEX', true], ['snotes', 'Notes for Play', 'the session\'s notes, in the order Play opens them', true],
    ['npcs', 'NPCs', 'in the session, and from the operation\'s folder', true], ['sevidence', 'Evidence for this session', 'release it, add more, take it off', true],
    ['tape', 'Tape', 'in the decks now, and the session\'s tapes', true], ['next', 'Next session', 'date and what\'s left to prep', false],
    ['rolls', 'Live rolls', 'the Cell\'s dice', false], ['notes', 'Recent notes', 'the last vault notes you touched', false], ['quick', 'Quick notes', 'from the last game', false]
  ];
  // The old dashboard's keys (dg_acm_dash) named other blocks; a fresh key starts everyone on these.
  var DASH_KEY = 'dg_acm_dash2';
  function dash() {
    var d = A.store(DASH_KEY, null) || {};
    var order = (d.order || []).filter(function (k) { return BLOCKS.some(function (b) { return b[0] === k; }); });
    BLOCKS.forEach(function (b) { if (order.indexOf(b[0]) < 0) order.push(b[0]); });
    var on = d.on || {};
    BLOCKS.forEach(function (b) { if (on[b[0]] == null) on[b[0]] = b[3]; });
    return { order: order, on: on };
  }
  function saveDash(d) { A.keep(DASH_KEY, d); }
  function noteTasks(s) {
    var n = s && s.note_path && V() && V().get(s.note_path);
    if (!n) return [];
    var out = [];
    (n.content || '').split('\n').forEach(function (l, i) { var m = /^\s*- \[([ xX])\]\s*(.*)$/.exec(l); if (m && m[2].trim()) out.push({ line: i, done: m[1] !== ' ', text: plain(m[2]) }); });
    return out;
  }
  function block(k, s) {
    var B = {
      cell: function () {
        var c = cellOf(s), ms = agentsByDex(s);
        if (!c) return '<p class="acm-none">No Cell for this session yet.</p>';
        return '<div class="acm-card acm-faces">' + ms.map(function (a) { return '<button type="button" class="acm-face" data-acm="agent" data-code="' + esc(a.code) + '">' + photo(a.code) + '<span>' + esc(a.name.split(' ').pop()) + '</span></button>'; }).join('') + '</div>';
      },
      // The session's notes (2026-10-30): any vault notes, Google Docs and
      // uploaded HTML pages, in the order Play shows them.
      snotes: function () {
        var nl = S().notesOf(s);
        return nl.map(function (n, i) {
          var inf = noteInfo(n);
          return '<div class="acm-scene acm-snote"><button type="button" class="acm-g" data-acm="note-open" data-i="' + i + '"><b>' + esc(inf.title) + '</b><small>' + esc(inf.sub + (i === 0 && nl.length > 1 ? ' · opens first in Play' : '')) + '</small></button>' +
            (i > 0 ? btn('&uarr;', 'note-up', 's', 'data-i="' + i + '" aria-label="Earlier"') : '') + btn(I('close'), 'note-rm', 's red', 'data-i="' + i + '" aria-label="Take off the session"') + '</div>';
        }).join('') +
          '<button type="button" class="acm-scene add" data-acm="note-add"><span class="n">+</span><span class="acm-g"><b>Add a note</b><small>from the vault, a Google Doc, or an uploaded HTML page</small></span></button>' +
          (nl.length ? '<p class="acm-note">Taking a note off the session leaves it where it is: in the vault, in Google Drive, in Uploaded pages.</p>' : '<div class="acm-g2">' + btn('New session note', 'new-note', 'k') + '</div>');
      },
      npcs: function () {
        var more = folderNpcs(s);
        return (s.npcs.length ? '<div class="acm-card">' + s.npcs.map(function (n, i) {
          return '<div class="acm-row"><span class="acm-ph">' + esc(initials(n.name)) + '</span><span class="acm-g"><b>' + esc(n.name) + '</b><small>' + esc(['DEX ' + (n.dex || '—'), n.hp != null ? 'HP ' + n.hp : '', n.wp != null ? 'WP ' + n.wp : '', n.san != null ? 'SAN ' + n.san : ''].filter(Boolean).join(' · ')) + '</small></span>' +
            (n.path ? btn('Note', 'open-note', 's', 'data-path="' + esc(n.path) + '"') : '') + btn(I('close'), 'rm-npc', 's', 'data-i="' + i + '" aria-label="Take out of the session"') + '</div>';
        }).join('') + '</div>' : '<p class="acm-none">No NPCs in this session yet.</p>') +
          (more.length ? lab(npcDir(s) + ' · not in this session') + '<div class="acm-card">' + more.map(function (n) {
            return '<div class="acm-row"><span class="acm-ph">' + esc(initials(n.name)) + '</span><span class="acm-g"><b>' + esc(n.name) + '</b><small>DEX ' + (n.dex || '—') + '</small></span>' + btn('Add', 'add-npc', 's', 'data-path="' + esc(n.path) + '"') + '</div>';
          }).join('') + '</div>' : '') + btn('New NPC', 'new-npc', 'k w');
      },
      sevidence: function () {
        var items = E() ? E().items() : [];
        if (E()) E().start();
        var out = s.evidence.length ? '<div class="acm-card">' + s.evidence.map(function (id) {
          var h = E() && E().find(id);
          return '<div class="acm-row"><span class="acm-g"><b>' + esc(h ? h.title || 'Untitled' : items.length ? '(deleted)' : 'Loading…') + '</b><small>' + (h ? (h.released ? 'released' : 'not released') : '') + '</small></span>' +
            (h ? sw(h.released, 'data-acm="release" data-id="' + esc(id) + '"') : '') + btn(I('close'), 'ev-out', 's', 'data-id="' + esc(id) + '" aria-label="Take off the session"') + '</div>';
        }).join('') + '</div>' : '<p class="acm-none">No evidence in this session yet.</p>';
        var have = {};
        s.evidence.forEach(function (id) { have[id] = 1; });
        // The session's operation's (or, with none, the Cell's): not other operations' (2026-11-18).
        var cand = items.filter(function (h) { return !have[h.evidence_id] && !h.released && (!s.operation_id || h.operation_id === s.operation_id) && (!s.cell_id || h.cell_id === s.cell_id); }).slice(0, 10);
        return out + (cand.length ? lab('Not released yet · add to the session') + '<div class="acm-card">' + cand.map(function (h) { return '<div class="acm-row"><span class="acm-g"><b>' + esc(h.title || 'Untitled') + '</b></span>' + btn('Add', 'ev-in', 's', 'data-id="' + esc(h.evidence_id) + '"') + '</div>'; }).join('') + '</div>' : '') +
          '<div class="acm-g2">' + btn('New evidence', 'add:ev', 'k') + btn('All evidence', 'ev-all') + '</div>';
      },
      tape: function () {
        var m = M(), D = T();
        if (!m || !D) return '';
        // Every channel with a tape in its deck, as its cassette (2026-10-30).
        var ds = D.decks(), op = opOf(s);
        var decks = ds.length ? '<div class="acm-card">' + ds.map(function (d) {
          // Tap the tape for that channel's console; x takes it out of the deck.
          // 2026-12-06: a tape left in from another operation is said so
          // ("another tape from another session was in the decks").
          var full = D.get(d.tape.id) || d.tape, other = s && s.operation_id && full.operation_id && full.operation_id !== s.operation_id;
          var otherOp = other ? D.operation(full.operation_id) : null;
          return '<div class="acm-row acm-deckrow' + (other ? ' acm-other' : '') + '"><button type="button" class="acm-deckgo" data-acm="deck-console" data-ch="' + esc(d.ch) + '"><span class="acm-deckmini" aria-hidden="true">' + D.svg(d.tape, { meta: '' }) + '</span><span class="acm-g"><b>' + esc(d.tape.name || 'Tape') + '</b><small>CH ' + esc(d.ch) + (d.track ? ' · ' + esc(d.track) : '') + (d.paused ? ' · paused' : '') + '</small>' +
            (other ? '<small class="acm-otherop">Left in from ' + esc(otherOp ? otherOp.name : 'another operation') + ', not this session\'s</small>' : '') + '</span></button>' +
            btn(I('close'), 'deck-out', 's red', 'data-ch="' + esc(d.ch) + '" aria-label="Take the tape out of CH ' + esc(d.ch) + '"') + '</div>';
        }).join('') + '</div>' : '<p class="acm-none">No tape in any deck.</p>';
        // The session's tapes: its operation's, then its Cell's (the desk's Music part).
        var list = s ? D.forOperation(s.operation_id).concat(D.forCell(s.cell_id)) : [], deck = m.state().tape;
        return decks + lab(op ? 'Tapes for ' + op.name : 'Tapes') + (list.length ? '<div class="acm-tapes">' + list.map(function (t) {
          return '<div class="acm-tapec"><button type="button" class="acm-tapebtn" data-acm="tape-open" data-id="' + esc(t.id) + '">' + window.dgAcmCass(t) + '</button><div class="acm-tapecap"><span>' + (deck && deck.id === t.id ? 'IN THE DECK' : '') + '</span>' + btn('Edit', 'tape-open', 's', 'data-id="' + esc(t.id) + '"') + '</div></div>';
        }).join('') + '</div>' : '<p class="acm-none">' + (op ? 'No tapes for ' + esc(op.name) + ' yet.' : 'Pick the session\'s operation to use its tapes.') + '</p>') + btn('New tape', 'add:tape', 'k w');
      },
      notes: function () {
        var ns = V().notes().slice().sort(function (a, b) { return (b.updated_at || 0) - (a.updated_at || 0); }).slice(0, 4);
        return ns.length ? '<div class="acm-card">' + ns.map(function (n) { return '<button type="button" class="acm-row" data-acm="open-note" data-path="' + esc(n.path) + '"><span class="acm-g"><b>' + esc(V().title(n.path)) + '</b><small>' + esc(V().folderLabel(V().dirOf(n.path)) || 'vault') + '</small></span>' + I('chev') + '</button>'; }).join('') + '</div>' : '<p class="acm-none">The vault is empty.</p>';
      },
      quick: function () {
        var src = s && s.quick_notes.length ? s : S().list().filter(function (x) { return x.quick_notes.length; })[0];
        if (!src) return '<p class="acm-none">No quick notes yet.</p>';
        return '<div class="acm-card">' + src.quick_notes.slice(-4).map(function (q) { var a = q.code && A.agent(q.code); return '<div class="acm-row"><span class="acm-g"><b>' + esc(q.text) + '</b><small>' + esc((a ? a.name.split(' ').pop() + ' · ' : '') + src.name) + '</small></span></div>'; }).join('') + '</div>';
      },
      rolls: function () {
        var rows = (window.dgAcmRolls && window.dgAcmRolls.latest(4)) || [];
        if (window.dgAcmRolls) window.dgAcmRolls.start();
        return rows.length ? '<div class="acm-drp">' + rows.map(window.dgAcmRolls.row).join('') + '</div>' : '<p class="acm-none">No rolls yet.</p>';
      },
      next: function () {
        var today = new Date().toISOString().slice(0, 10);
        var n = S().list().filter(function (x) { return x.date && x.date >= today && x.state === 'prep'; }).sort(function (a, b) { return a.date.localeCompare(b.date); })[0];
        if (!n) return '<p class="acm-none">No session planned.</p>';
        var left = noteTasks(n).filter(function (t) { return !t.done; }).length;
        return '<div class="acm-card"><button type="button" class="acm-row" data-acm="pick-session" data-id="' + esc(n.id) + '"><span class="acm-g"><b>' + esc(n.name) + '</b><small>' + esc(n.date) + ' · ' + left + ' thing' + (left === 1 ? '' : 's') + ' left to prep</small></span>' + I('chev') + '</button></div>';
      }
    };
    return B[k] ? B[k]() : '';
  }
  // Blocks about the session itself need one; the rest show without.
  var NEEDS_SESSION = { snotes: 1, npcs: 1, sevidence: 1 };
  function blockTitle(k, s) {
    var c = cellOf(s);
    if (k === 'cell' && c) return 'The Cell · ' + (c.name || c.cell_id);
    if (k === 'snotes') return S().notesOf(s).length ? 'Notes for Play · in this order' : 'Notes for Play';
    if (k === 'npcs') return 'NPCs · ' + s.npcs.length;
    if (k === 'sevidence') return 'Evidence for this session · ' + s.evidence.length;
    return BLOCKS.filter(function (b) { return b[0] === k; })[0][1];
  }
  screen('session', {
    tab: 'session',
    render: function () {
      var s = sess(), c = cellOf(s), d = dash(), op = opOf(s), ph = s ? phaseOf(s) : '';
      var head = s ? '<div class="acm-card acm-shd acm-shead"><div class="acm-shrow"><span class="acm-g"><b>' + esc(s.name) + '</b><small>' + esc([s.date, c && (c.name || c.cell_id), op && op.name, ph].filter(Boolean).join(' · ')) + '</small></span>' +
        btn(I('swap') + 'Switch', 'sessions', 's') + '</div><div class="acm-g2">' + btn(I('play') + 'Play', 'play-now', 'k') + btn(I('edit') + 'Edit', 'session-actions', '', 'aria-label="Edit, duplicate, move or delete the session"') + '</div></div>'
        : (S().list().length ? '<p class="acm-none">No session chosen.</p>' + btn('Sessions', 'sessions', 'k w') : '<p class="acm-none">No sessions yet. A session gathers one night\'s play: the Cell, your notes, evidence, music.</p>' + btn('New session', 'go:new-session', 'k w'));
      return {
        bar: { title: s ? s.name : 'A-Cell', sub: s ? [c && (c.name || c.cell_id), op && op.name, s.date].filter(Boolean).join(' · ') : 'No session chosen' },
        html: modeSeg() + '<div class="acm-fold">' + head +
          d.order.filter(function (k) { return d.on[k] && (s || !NEEDS_SESSION[k]); }).map(function (k) { return '<section class="acm-blk" data-blk="' + k + '">' + lab(blockTitle(k, s)) + block(k, s) + '</section>'; }).join('') + '</div>'
      };
    }
  });
  screen('customise', {
    tab: 'session',
    render: function () {
      var d = dash();
      var byId = {};
      BLOCKS.forEach(function (b) { byId[b[0]] = b; });
      return {
        bar: { title: 'Customise', sub: 'The Session screen', back: true },
        html: '<div class="acm-fold"><p class="acm-note">Switch a block on or off; drag one by its handle to change the order. Kept on this device.</p><div class="acm-wids">' +
          d.order.map(function (k) { var b = byId[k]; return '<div class="acm-wid' + (d.on[k] ? '' : ' off') + '" data-k="' + k + '"><span class="acm-handle" aria-label="Drag">' + I('handle') + '</span><span class="acm-g"><b>' + esc(b[1]) + '</b><small>' + esc(b[2]) + '</small></span>' + sw(d.on[k], 'data-acm="blk" data-k="' + k + '"') + '</div>'; }).join('') +
          '</div>' + btn('Done', 'back', 'k w') + '</div>',
        after: function (el) {
          var list = el.querySelector('.acm-wids'), drag = null;
          list.addEventListener('pointerdown', function (e) {
            var h = e.target.closest('.acm-handle');
            if (!h) return;
            e.preventDefault();
            drag = h.closest('.acm-wid'); drag.classList.add('lift');
            try { h.setPointerCapture(e.pointerId); } catch (x) { /* old Safari */ }
          });
          list.addEventListener('pointermove', function (e) {
            if (!drag) return;
            var rows = Array.prototype.slice.call(list.children), y = e.clientY;
            rows.forEach(function (r) {
              if (r === drag) return;
              var b = r.getBoundingClientRect();
              if (y > b.top && y < b.bottom) { if (y < b.top + b.height / 2) list.insertBefore(drag, r); else list.insertBefore(drag, r.nextSibling); }
            });
          });
          function end() {
            if (!drag) return;
            drag.classList.remove('lift'); drag = null;
            var d2 = dash();
            d2.order = Array.prototype.map.call(list.children, function (r) { return r.getAttribute('data-k'); });
            saveDash(d2);
          }
          list.addEventListener('pointerup', end); list.addEventListener('pointercancel', end);
        }
      };
    }
  });
  // The old desk's parts, by the name callers still use (go('desk', { seg })).
  var DESK_BLOCK = { notes: 'snotes', scenes: 'snotes', npcs: 'npcs', evidence: 'sevidence', music: 'tape' };

  /* ── The session's notes (2026-10-30) ── */
  function htmlPages() { return (window.dgSessionNotes && window.dgSessionNotes.notes()) || []; }
  function htmlLang(n) {
    var L = (window.dgSessionNotes && window.dgSessionNotes.langs) || [['en']];
    return n.file_en || n.url_en ? 'en' : (L.map(function (l) { return l[0]; }).filter(function (l) { return n['file_' + l] || n['url_' + l]; })[0] || 'en');
  }
  function noteInfo(n) {
    if (n.kind === 'vault') { var d = V().dirOf ? V().dirOf(n.path) : ''; return { title: V().title(n.path), sub: 'Vault' + (d ? ' · ' + d : '') }; }
    if (n.kind === 'gdoc') return { title: n.title || 'Google Doc', sub: 'Google Doc' };
    var h = htmlPages().filter(function (x) { return x.id === n.id; })[0];
    return { title: h ? h.title || h.id : 'HTML page', sub: 'Uploaded HTML page · ' + String(n.lang || 'en').toUpperCase() };
  }
  function openSessNote(n) {
    if (!n) return;
    if (n.kind === 'vault') { if (window.dgAcmNotes) window.dgAcmNotes.open(n.path); else openNote(n.path); return; }
    if (n.kind === 'gdoc') { window.open(n.url, '_blank', 'noopener'); return; }
    if (window.dgSessionNotes) window.dgSessionNotes.load().then(function () { window.dgSessionNotes.open(n.id, n.lang); });
  }
  // Add a note: the vault (search), a Google Doc (its link), an uploaded page.
  function noteSheet(s) {
    var tab = 'vault';
    var w = sheet('<h2 class="acm-h">Add a note to ' + esc(s.name) + '</h2><div class="acm-seg" data-nt>' + [['vault', 'Vault'], ['gdoc', 'Google Doc'], ['html', 'HTML page']].map(function (x) {
      return '<button type="button" data-k="' + x[0] + '"' + (x[0] === tab ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div><div data-body></div>', { hold: true });
    var bodyEl = w.querySelector('[data-body]');
    function has(n) { return S().notesOf(S().get(s.id)).some(function (x) { return S().sameNote(x, n); }); }
    function row(n, title, sub) {
      var on = has(n);
      return '<button type="button" class="acm-row" data-n="' + esc(JSON.stringify(n)) + '"' + (on ? ' disabled' : '') + '><span class="acm-g"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' + (on ? '<span class="acm-tag">Added</span>' : '') + '</button>';
    }
    function draw() {
      w.querySelectorAll('[data-nt] button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-k') === tab); });
      if (tab === 'vault') {
        bodyEl.innerHTML = '<input class="acm-in" placeholder="Search the vault" data-q autocomplete="off"><div class="acm-card" data-res></div>' + btn('New session note', 'new-note', 'w');
        var q = bodyEl.querySelector('[data-q]'), res = bodyEl.querySelector('[data-res]');
        var list = function () {
          var v = q.value.trim().toLowerCase(), all = V().notes();
          var hit = all.filter(function (x) { return !v || x.path.toLowerCase().indexOf(v) >= 0; }).sort(function (a, b) {
            var ta = V().title(a.path).toLowerCase().indexOf(v) === 0 ? 0 : 1, tb = V().title(b.path).toLowerCase().indexOf(v) === 0 ? 0 : 1;
            return ta - tb || (b.mtime || b.updated_at || 0) - (a.mtime || a.updated_at || 0);
          }).slice(0, 25);
          res.innerHTML = hit.length ? hit.map(function (x) { return row({ kind: 'vault', path: x.path }, V().title(x.path), V().dirOf ? V().dirOf(x.path) : x.path); }).join('') : '<p class="acm-none">' + (all.length ? 'No note matches.' : 'The vault is empty or still loading.') + '</p>';
        };
        q.addEventListener('input', list); list();
        V().load().then(list, function () {});
      } else if (tab === 'gdoc') {
        bodyEl.innerHTML = '<form class="acm-form" data-gdoc><input class="acm-in" type="url" name="url" placeholder="Paste the link (docs.google.com/…)" required><input class="acm-in" name="title" placeholder="Title (optional)"><button class="acm-btn k w">Add the Doc</button>' +
          '<p class="acm-note">Docs, Sheets and Slides. Play shows it read-only, if this browser\'s Google account can open it; Open in Google Docs always works.</p></form>';
        bodyEl.querySelector('[data-gdoc]').addEventListener('submit', function (e) {
          e.preventDefault();
          var f = e.target, url = f.elements['url'].value.trim(), title = f.elements['title'].value.trim();
          if (!/^https:\/\/(docs|drive)\.google\.com\//.test(url)) { toast('That is not a Google Docs link.'); return; }
          S().addNote(s.id, { kind: 'gdoc', url: url, title: title || 'Google Doc' }).then(function () { w.close(); toast('Added to the session.'); });
        });
      } else {
        // 2026-12-06: upload a page right here ("finding where to is very clunky").
        bodyEl.innerHTML = '<form class="acm-form" data-htmlup><label class="acm-note" style="margin:0">Upload an HTML page<input class="acm-in" type="file" name="file" accept=".html,.htm,text/html" required></label>' +
          '<input class="acm-in" name="title" placeholder="Title (from the file name if empty)" maxlength="120">' +
          '<div class="acm-seg" data-hl><button type="button" data-l="en" class="on">English</button><button type="button" data-l="hu">Magyar</button></div>' +
          '<button class="acm-btn k w" data-up>Upload and add</button><p class="acm-note" data-upmsg></p></form>' +
          lab('Uploaded before') + '<div class="acm-card" data-res><p class="acm-none">Loading…</p></div>';
        var SN = window.dgSessionNotes, upLang = 'en';
        var showPages = function () {
          var res = bodyEl.querySelector('[data-res]'), pages = htmlPages();
          if (!res) return;
          res.innerHTML = pages.length ? pages.map(function (h) { return row({ kind: 'html', id: h.id, lang: htmlLang(h) }, h.title || h.id, 'Uploaded HTML page'); }).join('') : '<p class="acm-none">None yet.</p>';
        };
        bodyEl.querySelector('[data-hl]').addEventListener('click', function (e) {
          var b = e.target.closest('[data-l]'); if (!b) return;
          upLang = b.getAttribute('data-l');
          bodyEl.querySelectorAll('[data-hl] button').forEach(function (x) { x.classList.toggle('on', x === b); });
        });
        var uf = bodyEl.querySelector('[data-htmlup]');
        uf.elements['file'].addEventListener('change', function () { var f = uf.elements['file'].files[0]; if (f && !uf.elements['title'].value) uf.elements['title'].value = f.name.replace(/\.html?$/i, ''); });
        uf.addEventListener('submit', function (e) {
          e.preventDefault();
          var f = uf.elements['file'].files[0], msg = uf.querySelector('[data-upmsg]'), go = uf.querySelector('[data-up]');
          if (!SN || !SN.upload) { msg.textContent = 'Uploading isn\'t ready yet; try again in a moment.'; return; }
          go.disabled = true; msg.textContent = 'Uploading…';
          SN.upload(f, uf.elements['title'].value, upLang).then(function (id) {
            return S().addNote(s.id, { kind: 'html', id: id, lang: upLang });
          }).then(function () { w.close(); toast('Uploaded and added to the session.'); }, function (err) {
            go.disabled = false; msg.textContent = 'Not uploaded: ' + ((err && err.message) || err);
          });
        });
        (SN ? SN.load() : Promise.resolve([])).catch(function () { return []; }).then(showPages);
      }
    }
    w.addEventListener('click', function (e) {
      var t = e.target.closest('[data-nt] button');
      if (t) { tab = t.getAttribute('data-k'); draw(); return; }
      var r = e.target.closest('[data-n]');
      if (r && !r.disabled) {
        var n = JSON.parse(r.getAttribute('data-n'));
        S().addNote(s.id, n).then(function () { r.disabled = true; r.insertAdjacentHTML('beforeend', '<span class="acm-tag">Added</span>'); toast('Added to the session.'); });
        return;
      }
      if (e.target.closest('[data-acm="new-note"]')) w.close();
    });
    draw();
  }

  /* ── Writing a scene: the session note, with a bar over the keyboard ── */
  screen('scene', {
    tab: 'session',
    render: function (arg) {
      var s = sess();
      if (!s || !s.note_path) return { bar: { title: 'Session notes', back: true }, html: '<div class="acm-fold"><p class="acm-none">This session has no note yet.</p>' + btn('New session note', 'new-note', 'k w') + '</div>' };
      var md = ((V().get(s.note_path)) || {}).content || '', hs = V().headings(md, 2), t = arg && arg.title;
      return {
        keep: true, writing: true,
        bar: { title: s.name, sub: 'Saves itself to ' + s.note_path, back: true, right: [['check', 'back', 'Done']] },
        html: '<div class="acm-fold acm-write"><div class="acm-chips acm-scenetabs">' + hs.map(function (h) { return '<button type="button" class="acm-chip' + (t === h.title ? ' on' : '') + '" data-acm="scene" data-t="' + esc(h.title) + '">' + esc(h.title) + '</button>'; }).join('') +
          '<button type="button" class="acm-chip' + (!t ? ' on' : '') + '" data-acm="scene" data-t="">Whole note</button></div><div class="acm-ed"></div></div>' +
          '<div class="acm-ktool"><button type="button" data-kt="ev">Evidence</button><button type="button" data-kt="npc">NPC</button><button type="button" data-kt="link">[[ ]]</button><button type="button" data-kt="scene">New scene</button><button type="button" data-kt="done">Done</button></div>',
        after: function (el) {
          var ed = V().editor(el.querySelector('.acm-ed'), s.note_path, { hideHead: true, mode: 'edit', grow: true, scene: t ? { title: t } : null });
          var tool = el.querySelector('.acm-ktool');
          function ta() { return el.querySelector('.vn-ta'); }
          function insert(text, sel) {
            var x = ta();
            if (!x) return;
            var a = x.selectionStart || 0, b = x.selectionEnd || 0;
            x.value = x.value.slice(0, a) + text + x.value.slice(b);
            x.selectionStart = x.selectionEnd = a + (sel == null ? text.length : sel);
            x.focus();
            x.dispatchEvent(new Event('input', { bubbles: true }));
          }
          tool.addEventListener('pointerdown', function (e) { if (e.target.closest('[data-kt]')) e.preventDefault(); });
          tool.addEventListener('click', function (e) {
            var b = e.target.closest('[data-kt]');
            if (!b) return;
            var k = b.getAttribute('data-kt');
            if (k === 'link') insert('[[]]', 2);
            else if (k === 'scene') insert('\n\n## New scene\n\n', 5);
            else if (k === 'done') { var x = ta(); if (x) x.blur(); back(); }
            else if (k === 'ev') pickList('Link evidence', ((E() && E().items()) || []).filter(function (h) { return !s.cell_id || h.cell_id === s.cell_id; }).map(function (h) { return h.title || 'Untitled'; }), function (v) { insert('[[' + v + ']]'); });
            else if (k === 'npc') pickList('Link an NPC', s.npcs.map(function (n) { return n.name; }).concat(folderNpcs(s).map(function (n) { return n.name; })), function (v) { insert('[[' + v + ']]'); });
          });
          // The bar rides on the keyboard.
          function place() { var vv = window.visualViewport; if (!vv) return; tool.style.bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px'; }
          if (window.visualViewport) { window.visualViewport.addEventListener('resize', place); window.visualViewport.addEventListener('scroll', place); }
          place();
          return function () { ed.destroy(); if (window.visualViewport) { window.visualViewport.removeEventListener('resize', place); window.visualViewport.removeEventListener('scroll', place); } };
        }
      };
    }
  });
  function pickList(title, items, done) {
    var w = sheet('<h2 class="acm-h">' + esc(title) + '</h2>' + (items.length ? '<div class="acm-card">' + items.map(function (t) { return '<button type="button" class="acm-row" data-v="' + esc(t) + '"><span class="acm-g"><b>' + esc(t) + '</b></span></button>'; }).join('') + '</div>' : '<p class="acm-none">Nothing to link yet.</p>'));
    w.addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) { w.close(); done(b.getAttribute('data-v')); } });
  }

  /* ── The desktop's own panels, full-screen in the frame ── */
  function panelScreen(name, panel, title, tab, extra) {
    var top = (extra && extra.segs) || name === 'evidence';
    screen(name, Object.assign({ panel: panel, tab: tab, render: function () { return { bar: { title: title, sub: (sess() || {}).name || '', back: !top } }; } }, extra || {}));
  }
  panelScreen('evidence', 'evidence', 'Evidence', 'evidence', { after: evidenceBar, segs: 'evidence' });
  // v3.36.0: the murder board, beside the list (assets/acell-board.js).
  panelScreen('board', 'board', 'Evidence', 'evidence', { segs: 'evidence' });
  /* Evidence on a phone: New evidence and one Filter sheet (List or
     Gallery, status, Cell, operation) that works the panel's own controls. */
  function evidenceBar() {
    var pe = document.getElementById('panel-evidence');
    var bar = document.getElementById('acm-evbar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'acm-evbar';
      bar.className = 'acm-evbar';
      pe.insertBefore(bar, pe.firstChild);
      bar.addEventListener('click', function (e) {
        if (e.target.closest('[data-ev="new"]')) evNewSheet();
        else if (e.target.closest('[data-ev="filter"]')) evFilterSheet();
      });
    }
    var st0 = evFilterState();
    bar.innerHTML = '<button type="button" class="acm-btn k" data-ev="new">' + I('add') + 'New evidence</button><button type="button" class="acm-btn" data-ev="filter">' + I('filter') + 'Filter' + (st0.n ? ' · ' + st0.n : '') + '</button>' +
      (st0.labels.length ? '<div class="acm-chips">' + st0.labels.map(function (l) { return '<span class="acm-chip on">' + esc(l) + '</span>'; }).join('') + '</div>' : '');
  }
  function evFilterState() {
    var chip = document.querySelector('#ac-ev-chips .ac-chip.on'), cellSel = document.getElementById('evidence-cell-filter'), op = document.querySelector('.evidence-folder-item.active, .evidence-folder-item.on');
    var gallery = !!document.querySelector('#evidence-view-switch [data-gv-view="gallery"].on, #evidence-view-switch [data-gv-view="gallery"][aria-pressed="true"]');
    var labels = [];
    if (chip && chip.getAttribute('data-f') !== 'all') labels.push(chip.textContent.replace(/\s*·.*$/, ''));
    if (cellSel && cellSel.value) labels.push(cellSel.options[cellSel.selectedIndex].text);
    if (op && op.getAttribute('data-op')) labels.push(op.querySelector('.evidence-folder-name').textContent);
    if (gallery) labels.push('Gallery');
    return { n: labels.length, labels: labels, gallery: gallery };
  }
  function evFilterSheet() {
    var chips = document.querySelectorAll('#ac-ev-chips .ac-chip'), cellSel = document.getElementById('evidence-cell-filter'), folders = document.querySelectorAll('.evidence-folder-item'), fs = evFilterState();
    var w = sheet('<h2 class="acm-h">Filter</h2>' + lab('Show as') + '<div class="acm-seg"><button type="button" class="' + (fs.gallery ? '' : 'on') + '" data-v="list">List</button><button type="button" class="' + (fs.gallery ? 'on' : '') + '" data-v="gallery">Gallery</button></div>' +
      lab('Status') + '<div class="acm-chips">' + Array.prototype.map.call(chips, function (c) { return '<button type="button" class="acm-chip' + (c.classList.contains('on') ? ' on' : '') + '" data-f="' + c.getAttribute('data-f') + '">' + esc(c.textContent) + '</button>'; }).join('') + '</div>' +
      lab('Cell') + '<select class="acm-in" data-cell>' + (cellSel ? Array.prototype.map.call(cellSel.options, function (o) { return '<option value="' + esc(o.value) + '"' + (o.value === cellSel.value ? ' selected' : '') + '>' + esc(o.text) + '</option>'; }).join('') : '') + '</select>' +
      (folders.length ? lab('Operation') + '<div class="acm-card">' + Array.prototype.map.call(folders, function (f) {
        var on = f.classList.contains('active') || f.classList.contains('on');
        return '<button type="button" class="acm-row' + (on ? ' on' : '') + '" data-op="' + esc(f.getAttribute('data-op')) + '"><span class="acm-g"><b>' + esc(f.querySelector('.evidence-folder-name').textContent) + '</b></span>' + (on ? I('check') : '') + '</button>';
      }).join('') + '</div>' : '') +
      '<div class="acm-g2">' + btn('Clear', 'evf-clear') + btn('Show', 'evf-done', 'k') + '</div>', { hold: true });
    w.addEventListener('click', function (e) {
      var v = e.target.closest('[data-v]'), f = e.target.closest('[data-f]'), o = e.target.closest('[data-op]'), done = e.target.closest('[data-acm="evf-done"]'), clr = e.target.closest('[data-acm="evf-clear"]');
      if (v) { var sw0 = document.querySelector('#evidence-view-switch [data-gv-view="' + v.getAttribute('data-v') + '"]'); if (sw0) sw0.click(); }
      else if (f) { var c = document.querySelector('#ac-ev-chips .ac-chip[data-f="' + f.getAttribute('data-f') + '"]'); if (c) c.click(); }
      else if (o) { var fo = document.querySelector('.evidence-folder-item[data-op="' + o.getAttribute('data-op') + '"]'); if (fo) fo.click(); }
      else if (clr) { var all = document.querySelector('#ac-ev-chips .ac-chip[data-f="all"]'); if (all) all.click(); if (cellSel && cellSel.value) { cellSel.value = ''; cellSel.dispatchEvent(new Event('change', { bubbles: true })); } var l = document.querySelector('#evidence-view-switch [data-gv-view="list"]'); if (l) l.click(); }
      else if (!done) return;
      e.stopPropagation();
      w.close();
      evidenceBar();
      if (!done && !clr) evFilterSheet();
    }, true);
    w.querySelector('[data-cell]').addEventListener('change', function (e) {
      if (!cellSel) return;
      cellSel.value = e.target.value; cellSel.dispatchEvent(new Event('change', { bubbles: true }));
      w.close(); evidenceBar(); evFilterSheet();
    });
  }
  document.addEventListener('dg-acell-evidence', function () { if (st.on && st.name === 'evidence') evidenceBar(); });
  panelScreen('music', 'music', 'Library', 'library', { segs: 'library' });
  panelScreen('htmlpages', 'notes', 'Library', 'library', { segs: 'library' });
  panelScreen('mats', 'mats', 'Library', 'library', { segs: 'library' });
  panelScreen('sheet', 'sheet', 'Agents', 'agents', { segs: 'agents' });
  panelScreen('cells', 'cells', 'Cells & operations', '@more');
  panelScreen('ids', 'ids', 'ID card', 'evidence');
  panelScreen('debrief', 'debrief', 'Debrief', 'session', { mode: 'debrief' });
  panelScreen('prep-panels', 'session', 'Session prep', 'session');

  /* ── Clicks ── */
  root.addEventListener('click', function (e) {
    var g = e.target.closest('[data-acm-go]');
    if (g) {
      var to = g.getAttribute('data-acm-go');
      if (to.charAt(0) === '@' && to !== '@more') { closeSheets(); special(to); return; }
      go(to); return;
    }
    var md = e.target.closest('[data-acm-mode]');
    if (md) { closeSheets(); setMode(md.getAttribute('data-acm-mode')); return; }
    var b = e.target.closest('[data-acm]');
    if (!b) return;
    var a = b.getAttribute('data-acm'), s = sess();
    if (a.indexOf('go:') === 0) { go(a.slice(3)); return; }
    if (a.indexOf('add:') === 0) { if (ADD_ACTIONS[a.slice(4)]) ADD_ACTIONS[a.slice(4)](); return; }
    switch (a) {
      case 'back': back(); return;
      case 'sessions': sessionsSheet(); return;
      case 'pick-session': closeSheets(); S().setCurrent(b.getAttribute('data-id')); go('session', null, { replace: true }); return;
      case 'new-session': closeSheets(); go('new-session'); return;
      case 'new-op': closeSheets(); opSheet(); return;
      case 'session-actions': sessionActions(s); return;
      case 'agent': go('agent', b.getAttribute('data-code')); return;
      case 'desk': go('desk'); return;
      case 'play-now': setMode('play'); return;
      case 'ev-all': go('evidence'); if (window.dgEvidenceSetFilter) window.dgEvidenceSetFilter('session'); return;
      case 'scene': go('scene', { title: b.getAttribute('data-t') || null }, { replace: st.name === 'scene' }); return;
      case 'add-scene': {
        var md = (V().get(s.note_path) || {}).content || '', n = V().headings(md, 2).length + 1;
        V().save(s.note_path, md.replace(/\s*$/, '') + '\n\n## Scene ' + n + '\n\n').then(function () { go('scene', { title: 'Scene ' + n }); });
        return;
      }
      case 'new-note': {
        makeSessionNote(s, '# ' + s.name + '\n\n## Scene 1\n\n')
          .then(function (path) { return S().addNote(s.id, { kind: 'vault', path: path }); }).then(function () { go('desk', { seg: 'notes' }, { replace: true }); });
        return;
      }
      case 'pick-note': case 'note-add': noteSheet(s); return;
      case 'note-open': openSessNote(S().notesOf(s)[+b.getAttribute('data-i')]); return;
      case 'note-up': S().moveNote(s.id, +b.getAttribute('data-i')); return;
      case 'note-rm': {
        var rn = S().notesOf(s)[+b.getAttribute('data-i')];
        if (rn) S().removeNote(s.id, +b.getAttribute('data-i')).then(function () { toast('Taken off the session.'); });
        return;
      }
      case 'open-html': if (s.html_note && window.dgSessionNotes) window.dgSessionNotes.load().then(function () { window.dgSessionNotes.open(s.html_note.id, s.html_note.lang); }); return;
      case 'open-note': openNote(b.getAttribute('data-path')); return;
      case 'task': {
        var nt = V().get(s.note_path);
        if (nt) V().save(s.note_path, V().toggleTask(nt.content || '', +b.getAttribute('data-line')));
        return;
      }
      case 'release': {
        var on = !b.classList.contains('on');
        b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
        E().release(b.getAttribute('data-id'), on).then(function () { toast(on ? 'Released.' : 'Taken back.'); }, function (err) { b.classList.toggle('on', !on); toast((err && err.message) || String(err)); });
        return;
      }
      case 'ev-in': case 'ev-out': S().toggleIn(s.id, 'evidence', b.getAttribute('data-id')); return;
      case 'rm-npc': { var i = +b.getAttribute('data-i'); S().update(s.id, { npcs: s.npcs.filter(function (x, k) { return k !== i; }) }); return; }
      case 'add-npc': {
        var p = b.getAttribute('data-path'), nn = parseNpc((V().get(p) || {}).content);
        if (nn) S().update(s.id, { npcs: s.npcs.concat([Object.assign(nn, { path: p })]) });
        return;
      }
      case 'new-npc': npcSheet(); return;
      case 'deck-console': { var dc = b.getAttribute('data-ch'); if (M()) M().setChannel(dc); go('music'); return; }
      case 'deck-out': T().ejectCh(b.getAttribute('data-ch')).then(function () { toast('Tape out of CH ' + b.getAttribute('data-ch') + '.'); }); return;
      case 'tape-open': editTape(b.getAttribute('data-id')); return;
      case 'tape-play': T().insert(b.getAttribute('data-id')).then(function () { go('music'); }); return;
      case 'blk': {
        var d = dash(), k = b.getAttribute('data-k');
        d.on[k] = !d.on[k]; saveDash(d);
        b.classList.toggle('on', d.on[k]); b.closest('.acm-wid').classList.toggle('off', !d.on[k]);
        return;
      }
    }
    if (SCREEN_ACTIONS[a]) SCREEN_ACTIONS[a](b, e);
  });
  var SCREEN_ACTIONS = {};
  // A strip can sit atop a panel, outside #acm: listened for on the page.
  document.addEventListener('click', function (e) {
    var sg = st.on && e.target.closest && e.target.closest('[data-acm-seg]');
    if (!sg) return;
    var to2 = sg.getAttribute('data-acm-seg');
    if (to2 === 'sheet' && window.dgAcellSheet) window.dgAcellSheet.clearFilter();
    go(to2, null, { replace: true });
  });
  fab.addEventListener('click', function () { if (fab.classList.contains('open')) closeSheets(); else addSheet(); });
  function special(to) {
    if (to === '@desk') { A.keep('dg_acm_desktop', true); check(); return; }
    if (to === '@out') { location.href = 'index.html'; return; }
    // The operation clock (2027-01-03): Play's moving clock, or in Prep its set-up (with the calendar).
    if (to === '@clock') {
      closeSheets();
      var cs = A.session(), T0 = window.dgTapes, op0 = cs && cs.operation_id && T0 && T0.operation ? T0.operation(cs.operation_id) : null;
      if (st.mode === 'play') { go('clock'); return; }
      if (cs && cs.operation_id && window.dgOpClock) window.dgOpClock.prep(cs.operation_id, (op0 && op0.name) || cs.operation_id);
      else go('cells');
      return;
    }
    if (to === '@arrival') { closeSheets(); if (window.dgAcellArrival) window.dgAcellArrival.open(); return; }
    if (to === '@look') { if (window.dgAcellLook) { window.dgAcellLook.next(); toast('Look: ' + window.dgAcellLook.label() + '.'); } closeSheets(); return; }
    if (to === '@radio') { document.body.classList.toggle('acm-radio'); toast(document.body.classList.contains('acm-radio') ? 'The radio is showing. Tune in from More again to hide it.' : 'Radio hidden.'); return; }
  }

  /* ── On a phone: in; wider: out ── */
  function hideOuterWidgets(on) {
    try {
      if (!window.frameElement || window.parent === window) return;
      var pd = window.parent.document;
      pd.body.classList.toggle('acm-host', on);
      // 2026-12-07: the shell's Dice Roller and radio still showed over the
      // phone's Agents screen; its own ducking API too, belt and braces.
      if (typeof window.parent.dgShellSetWidgetsHidden === 'function') window.parent.dgShellSetWidgetsHidden(on);
      // Written every time: the shell outlives A-Cell's reloads, and an
      // older A-Cell's rule (display:none) would otherwise stay in it.
      if (on) {
        var s = pd.getElementById('acm-host-css');
        if (!s) { s = pd.createElement('style'); s.id = 'acm-host-css'; pd.head.appendChild(s); }
        // visibility, not display:none (2026-12-07): a hidden radio still
        // plays YouTube and SoundCloud on this device -- display:none
        // stopped their players, so A-Cell's speaker had only uploaded
        // tracks. A track waiting for a tap shows it (dg-radio-needs-tap).
        s.textContent = 'body.acm-host #dr-panel, html:not(.dg-radio-needs-tap) body.acm-host #dg-radio{visibility:hidden!important;pointer-events:none!important}';
      }
    } catch (e) { /* not ours */ }
  }
  // Re-asserted on every screen and when the page is shown again (the
  // shell's widgets came back over the Agents screen on a phone).
  document.addEventListener('visibilitychange', function () { if (st.on && !document.hidden) hideOuterWidgets(true); });
  window.addEventListener('pageshow', function () { if (st.on) hideOuterWidgets(true); });
  window.addEventListener('pagehide', function () { if (st.on) hideOuterWidgets(false); });
  function on() {
    if (st.on) return;
    st.on = true;
    if (!root.parentNode) document.body.appendChild(root);
    homeLayer(true);
    document.body.classList.add('acm');
    hideOuterWidgets(true);
    var m = A.store('dg_acell_mode', 'prep');
    st.mode = m === 'play' ? 'play' : m === 'debrief' ? 'debrief' : 'prep';
    document.body.setAttribute('data-ac-mode', st.mode);
    if (st.mode === 'play') markStartSoon();
    st.hist = [];
    st.name = '';
    go(st.mode === 'play' ? 'pads' : st.mode === 'debrief' ? 'debrief' : 'session', null, { replace: true });
  }
  function off() {
    if (!st.on) return;
    st.on = false;
    closeSheets();
    if (st.cleanup) { try { st.cleanup(); } catch (e) { /* gone */ } st.cleanup = null; }
    document.body.classList.remove('acm', 'acm-panel');
    drawSegs(null);
    hideOuterWidgets(false);
    if (root.parentNode) root.parentNode.removeChild(root);
    homeLayer(false);
    window.dgAcellTab(st.mode === 'play' ? 'desk' : st.mode === 'debrief' ? 'debrief' : 'session');
  }
  var backBtn = null;
  function check() {
    var phone = MQ.matches, desk = A.store('dg_acm_desktop', false);
    if (phone && !desk) on(); else off();
    // On a phone in the computer layout: a way back.
    if (phone && desk && !backBtn) {
      backBtn = document.createElement('button');
      backBtn.type = 'button'; backBtn.className = 'acm-back'; backBtn.textContent = 'Phone layout';
      backBtn.addEventListener('click', function () { backBtn.remove(); backBtn = null; A.keep('dg_acm_desktop', false); check(); });
      document.body.appendChild(backBtn);
    } else if (backBtn && (!phone || !desk)) { backBtn.remove(); backBtn = null; }
  }
  if (MQ.addEventListener) MQ.addEventListener('change', check); else if (MQ.addListener) MQ.addListener(check);
  window.addEventListener('pagehide', function () { hideOuterWidgets(false); });

  // The desktop's tabs opening themselves (Play from the last visit, a link
  // to a note) while the phone frame is up: follow along in the frame.
  document.addEventListener('dg-acell-tab', function (e) {
    if (!st.on) return;
    var t = e.detail.tab;
    if (t === 'desk') { if (st.mode !== 'play') { st.mode = 'play'; go('pads', null, { replace: true }); } return; }
    var want = { evidence: 'evidence', music: 'music', mats: 'mats', notes: 'vault', sheet: 'sheet', cells: 'cells', ids: 'ids', debrief: 'debrief', play: 'agent-sheet' }[t];
    if (t === 'notes' && /^(vault|vnote|vsearch|htmlpages)$/.test(st.name)) return;
    var def = SCREENS[st.name];
    if (want && (!def || def.panel !== t) && SCREENS[want] && st.name !== want) { st.hist.push([st.name, st.arg]); st.name = want; st.arg = null; render(); }
  });

  ['dg-sessions', 'dg-acell-roster', 'dg-acell-evidence', 'dg-acell-music', 'dg-tapes', 'dg-vault', 'dg-acell-seen'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      var def = SCREENS[st.name];
      if (!def || def.panel) { if (st.on) { drawBar((def && def.render && def.render(st.arg) || {}).bar || {}); } return; }
      if (st.name === 'scene' || st.name === 'new-session' || st.name === 'customise') return;
      // A screen with a sig() redraws only when that changes (an embedded
      // Google Doc must not reload on every quick note).
      if (def.sig && def.sig(st.arg) === st.sig) return;
      refresh();
    });
  });
  var started = false;
  function start() {
    if (started) return;
    started = true;
    var D = T();
    Promise.all([D ? D.load().catch(function () {}) : null, V() ? V().load().catch(function () {}) : null, S() ? S().load().catch(function () {}) : null])
      .then(function () { return followVault(); }).then(function () { backfillOps(); refresh(); });
  }
  window.addEventListener('dg-acell-handler-ready', start);
  if (sessionStorage.getItem('dg_acell_pw')) setTimeout(start, 0);

  window.dgAcm = {
    go: go, back: back, screen: screen, sheet: sheet, closeSheets: closeSheets, refresh: refresh, toast: toast,
    mode: function () { return st.mode; }, setMode: setMode, on: function () { return st.on; }, current: function () { return st.name; },
    icon: I, photo: photo, plain: plain, sw: sw, btn: btn, lab: lab, initials: initials, agentsByDex: agentsByDex, opOf: opOf, operations: operations,
    npcNote: npcNote, npcSheet: npcSheet, agentNoteSheet: agentNoteSheet, folderNpcs: folderNpcs, parseNpc: parseNpc, npcDir: npcDir,
    ensureOpFolder: ensureOpFolder, createOperation: createOperation, sameNamed: sameNamed, vaultFolders: vaultFolders, folderOf: folderOf,
    followVault: followVault, setOpFolder: setOpFolder, loadOpDocs: loadOpDocs, phaseOpts: phaseOpts, newOpts: newOpts, newVal: newVal, makeCell: makeCell,
    layout: { opIndex: opIndex, cellDir: cellDir, phases: phases, phaseOf: phaseOf, typeDir: typeDir, sessionNotePath: sessionNotePath,
      makeSessionNote: makeSessionNote, newNoteText: newNoteText, makePhase: makePhase, forLink: forLink, baseFm: baseFm, fmOf: fmOf, withFm: withFm, setFm: setFm, asNpc: asNpc }, backfillOps: backfillOps, actions: SCREEN_ACTIONS, add: ADD_ACTIONS, templates: templates,
    enable: function () { A.keep('dg_acm_desktop', false); check(); }
  };
  // After the other phone screens (acell-mobile-*.js) have registered.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else setTimeout(check, 0);
})();
