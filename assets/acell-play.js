/* A-Cell's Play desk (v3.12.0): the session in the top bar, laid out on a
   desk for the table.

   The objects: the Agents' dossiers (vitals, warnings, quick notes on a
   sticky), initiative cards (the Cell by DEX and the session's NPCs),
   the notebook (the session's notes on one wide page, a tab per ##
   scene -- or the uploaded HTML page, docked), the quick-notes pad, the
   tape deck (the session's tape and the broadcast's transport), the
   effect pads, the evidence box (release with a tap) and the Dice Roller
   -- the real panel, open, moved onto the desk.

   ✥ Arrange: the desk is a 12-column grid. Drag an object by its title
   bar to move it (or tap the bar, then a spot), drag its corner to size
   it -- each object has a smallest size, and anything it lands on moves
   down. ✕ puts it away in the drawer (and back from there).

   Entering Play the first time for a session notes the Agents' vitals
   (session.start) so Debrief can say what the night cost them. */
(function () {
  'use strict';
  var A = window.dgAc;
  if (!A || window.dgAcPlay) return;
  var esc = A.esc;
  var panel = document.getElementById('panel-desk');
  var tools = document.getElementById('ac-tools');
  function S() { return window.dgSessions; }
  function M() { return window.dgAcellMusic; }
  function V() { return window.dgVault; }

  var OBJ = {
    dossiers: 'Initiative', dice: 'Dice Roller', notebook: 'Notebook',
    deck: 'Tape deck', pad: 'Quick notes', evidence: 'Evidence box', pads: 'Effect pads', mat: 'Combat mat', clock: 'Clock'
  };
  // A 12-column grid of 58px rows: each object { x, y, w, h } in cells.
  // Kept on this device (dg_acell_desk_v3); objects put away sit in `away`.
  var KEY3 = 'dg_acell_desk_v3', COLS = 12, ROW = 58, GAP = 12;
  var MIN = { dossiers: [3, 4], dice: [2, 2], notebook: [3, 4], deck: [3, 7], pad: [2, 2], evidence: [2, 2], pads: [2, 2], mat: [5, 6], clock: [3, 3] };
  var DEFAULT = { gaps1: true, items: {
    deck: { x: 0, y: 0, w: 4, h: 9 }, pads: { x: 4, y: 0, w: 5, h: 3 }, pad: { x: 9, y: 0, w: 3, h: 4 },
    notebook: { x: 4, y: 3, w: 5, h: 15 }, evidence: { x: 9, y: 4, w: 3, h: 4 }, dossiers: { x: 9, y: 8, w: 3, h: 10 }, dice: { x: 0, y: 9, w: 4, h: 6 }
  }, away: ['mat', 'clock'] };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var L = (function () {
    var l = A.store(KEY3, null);
    if (!l || !l.items) return clone(DEFAULT);
    l.away = (l.away || []).filter(function (id) { return OBJ[id]; });
    // The combat mat (2026-11-17) comes put away: Combat or the drawer brings it out.
    if (!l.items.mat && l.away.indexOf('mat') < 0) l.away.push('mat');
    // The operation clock (2027-01-02) too: + Clock in Arrange brings it out.
    if (!l.items.clock && l.away.indexOf('clock') < 0) l.away.push('clock');
    Object.keys(OBJ).forEach(function (id) { if (!l.items[id] && l.away.indexOf(id) < 0 && DEFAULT.items[id]) l.items[id] = clone(DEFAULT.items[id]); });
    var tall = ['notebook', 'mat'].map(function (id) { return l.items[id] ? l.items[id].h : 0; });
    Object.keys(l.items).forEach(function (id) { if (!OBJ[id] || l.away.indexOf(id) >= 0) delete l.items[id]; else fit(l.items[id], id); });
    // The notebook or the mat just lost rows to the window (maxRows): what was under it moves up.
    if (['notebook', 'mat'].some(function (id, k) { return l.items[id] && l.items[id].h < tall[k]; }) && l.autoClose !== false) setTimeout(function () { compact(); save(); st.built = ''; if (st.open) build(); }, 0);
    // The deck holds the compact player since 2026-10-30 (9 rows): a layout
    // the earlier version stretched to 13 comes back to 9 once; a saved
    // deck smaller than the player's least grows, what it covers moves down.
    if (l.items.deck && !l.deck9) { if (l.items.deck.h >= 13) l.items.deck.h = 9; l.deck9 = true; }
    if (l.items.deck) setTimeout(function () { settle('deck'); save(); }, 0);
    // A desk arranged before gaps closed by themselves (issue #102) is
    // tidied once.
    if (!l.gaps1) setTimeout(function () { if (L.autoClose !== false) compact(); L.gaps1 = true; save(); }, 0);
    return l;
  })();
  // The notebook and the combat mat are never taller than the window, in
  // rows (2026-12-09; the mat's drawing tools sit at its foot):
  // on an iPad its 15 rows ran below the screen, so a long note's end
  // couldn't be reached. v3.37.1 capped only the block's drawn height, and
  // its leftover rows stayed on the grid as an invisible band: an Effect
  // pads block moved up onto it traded places with the notebook. Its rows
  // are capped instead, so what you see is what it takes up.
  function windowHigh() { return ['notebook', 'mat']; }   // a function: fit() runs while the layout loads, before any var here is set
  function maxRows(id) {
    if (windowHigh().indexOf(id) < 0 || window.innerWidth <= 720) return 30;
    return Math.max(MIN[id][1], Math.floor((window.innerHeight - 16 + GAP) / (ROW + GAP)));
  }
  function clampNotebook() {
    var cut = false;
    windowHigh().forEach(function (id) {
      var r = L.items[id];
      if (r && r.h > maxRows(id)) { r.h = maxRows(id); cut = true; }
    });
    if (!cut) return false;
    if (autoClose()) compact();
    save();
    return true;
  }
  function fit(r, id) {
    var mn = MIN[id] || [2, 2];
    r.w = Math.max(mn[0], Math.min(COLS, Math.round(r.w) || mn[0]));
    r.h = Math.max(mn[1], Math.min(maxRows(id), Math.round(r.h) || mn[1]));
    r.x = Math.max(0, Math.min(COLS - r.w, Math.round(r.x) || 0));
    r.y = Math.max(0, Math.round(r.y) || 0);
    return r;
  }
  function overlap(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
  // Ready-made arrangements (2026-11-17, issue #102). What one doesn't use
  // goes under Put away.
  var PRESETS = {
    Session: DEFAULT.items,
    Combat: { mat: { x: 0, y: 0, w: 9, h: 12 }, dossiers: { x: 9, y: 0, w: 3, h: 8 }, dice: { x: 9, y: 8, w: 3, h: 4 }, deck: { x: 0, y: 12, w: 4, h: 7 }, pads: { x: 4, y: 12, w: 5, h: 3 }, pad: { x: 9, y: 12, w: 3, h: 4 } },
    Investigation: { notebook: { x: 0, y: 0, w: 6, h: 14 }, evidence: { x: 6, y: 0, w: 6, h: 7 }, pad: { x: 6, y: 7, w: 3, h: 4 }, dice: { x: 9, y: 7, w: 3, h: 4 }, deck: { x: 6, y: 11, w: 3, h: 7 }, dossiers: { x: 9, y: 11, w: 3, h: 7 } },
    Action: { dossiers: { x: 0, y: 0, w: 4, h: 10 }, dice: { x: 4, y: 0, w: 4, h: 5 }, pads: { x: 8, y: 0, w: 4, h: 5 }, notebook: { x: 4, y: 5, w: 8, h: 9 }, deck: { x: 0, y: 10, w: 4, h: 7 } },
    Music: { deck: { x: 0, y: 0, w: 5, h: 9 }, pads: { x: 5, y: 0, w: 7, h: 5 }, pad: { x: 5, y: 5, w: 3, h: 4 }, evidence: { x: 8, y: 5, w: 4, h: 4 }, notebook: { x: 0, y: 9, w: 12, h: 8 } },
    Compact: { deck: { x: 0, y: 0, w: 3, h: 9 }, notebook: { x: 3, y: 0, w: 5, h: 12 }, dossiers: { x: 8, y: 0, w: 4, h: 6 }, evidence: { x: 8, y: 6, w: 2, h: 3 }, pad: { x: 10, y: 6, w: 2, h: 3 }, dice: { x: 8, y: 9, w: 4, h: 3 }, pads: { x: 0, y: 9, w: 3, h: 3 } }
  };
  var MINE_KEY = 'dg_acell_desk_mine';
  function useLayout(items) {
    L.items = {};
    Object.keys(items).forEach(function (id) { if (OBJ[id]) L.items[id] = fit(clone(items[id]), id); });
    L.away = Object.keys(OBJ).filter(function (id) { return !L.items[id]; });
    settle(null);
  }
  function autoClose() { return L.autoClose !== false; }
  // Close the gaps: every object moves up as far as it fits, keeping its
  // column, size and order (top to bottom).
  function compact() {
    var ids = Object.keys(L.items).sort(function (a, b) { return L.items[a].y - L.items[b].y || L.items[a].x - L.items[b].x; });
    var placed = [];
    ids.forEach(function (k) {
      var r = L.items[k];
      while (r.y > 0 && !placed.some(function (p) { return overlap(p, { x: r.x, y: r.y - 1, w: r.w, h: r.h }); })) r.y -= 1;
      placed.push(r);
    });
  }
  // The nearest free place for r among `placed`: beside it first (same
  // rows), then lower down -- never pushing a whole column.
  function freeSpot(r, placed) {
    var best = null, bestCost = Infinity;
    for (var y = r.y; y <= r.y + 40; y++) {
      for (var x = 0; x <= COLS - r.w; x++) {
        var c = { x: x, y: y, w: r.w, h: r.h };
        if (placed.some(function (p) { return overlap(p, c); })) continue;
        var cost = (y - r.y) * 3 + Math.abs(x - r.x);
        if (cost < bestCost) { best = c; bestCost = cost; }
      }
      if (best && bestCost <= (y - r.y) * 3) break;
    }
    return best || { x: r.x, y: r.y + 40, w: r.w, h: r.h };
  }
  // The object just moved or sized keeps its place; whatever it now covers
  // moves down until it's clear.
  function settle(fixedId) {
    var ids = Object.keys(L.items).filter(function (k) { return k !== fixedId; }).sort(function (a, b) { return L.items[a].y - L.items[b].y || L.items[a].x - L.items[b].x; });
    var placed = fixedId ? [L.items[fixedId]] : [];
    ids.forEach(function (k) {
      var r = L.items[k];
      while (placed.some(function (p) { return overlap(p, r); })) r.y += 1;
      placed.push(r);
    });
  }
  function save() { A.keep(KEY3, L); }

  var st = { open: false, arrange: false, built: '', ed: null, edFor: '', scene: null, edit: false, turn: 0, htmlFor: '', jot: '', pick: '', trail: [], at: -1, menu: false, ved: null, vedFor: '' };

  /* ── Building the desk ── */
  function place(id) { var r = L.items[id]; return 'grid-column:' + (r.x + 1) + ' / span ' + r.w + ';grid-row:' + (r.y + 1) + ' / span ' + r.h; }
  function builtKey() { var s = A.session(); return (s ? s.id : '') + '|' + JSON.stringify(L) + '|' + st.arrange + '|' + !!st.saving + '|' + (st.arrange ? JSON.stringify(A.store(MINE_KEY, {})) : ''); }
  // The Dice Roller's block is as tall as the roller (2026-11-03: it kept
  // its rows when the roller was shorter). While arranging too (2026-12-09:
  // there the block kept its rows and its title bar pushed the roller past
  // its frame, so the block and what you saw differed): the title bar counts.
  function hugDice(px) {
    var r = L.items.dice, sec = panel.querySelector('.pd-o[data-o=dice]'), o = ob('dice');
    if (!r || !sec || !o || !px || window.innerWidth <= 720) return;
    var cs = getComputedStyle(sec), co = getComputedStyle(o), bar = sec.querySelector('.pd-oh');
    var px2 = px + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(co.paddingTop) + parseFloat(co.paddingBottom) + (bar ? bar.offsetHeight : 0);
    var rows = Math.max(MIN.dice[1], Math.ceil((px2 + GAP) / (ROW + GAP)));
    if (rows === r.h) return;
    var others = function () { return JSON.stringify(Object.keys(L.items).filter(function (k) { return k !== 'dice'; }).map(function (k) { return L.items[k]; })); };
    var before = others();
    r.h = rows;
    // Grown onto what's under it: that moves out of the way; shrunk: the gap closes.
    settle('dice');
    if (autoClose()) compact();
    save();
    if (others() !== before) { st.built = ''; build(); return; }
    sec.setAttribute('style', place('dice'));
    st.built = builtKey();
  }
  function build() {
    clampNotebook();
    var s = A.session();
    var key = builtKey();
    if (st.built === key) return;
    releaseDice();
    lockerBack();   // the evidence box lends it again if it's showing All evidence
    if (window.dgAcConsole && window.dgAcConsole.lent && window.dgAcConsole.lent() && panel.contains(document.getElementById('ac-console'))) window.dgAcConsole.detach();
    if (st.ed) { st.ed.destroy(); st.ed = null; st.edFor = ''; } if (st.ved) { st.ved.destroy(); st.ved = null; st.vedFor = ''; }
    st.htmlFor = '';
    st.built = key;
    if (!s) {
      panel.innerHTML = '<div class="pd-desk pd-nosess"><div class="pd-card"><b>Which session?</b><p>The desk lays out a session: its Cell, notes, evidence and music.</p>' +
        (S().list().length ? S().list().slice(0, 8).map(function (x) { return '<button type="button" class="ac-btn" data-pd="pick" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') : '') +
        '<button type="button" class="ac-btn p" data-pd="new">+ New session</button></div></div>';
      return;
    }
    var ids = Object.keys(L.items).sort(function (a, b) { return L.items[a].y - L.items[b].y || L.items[a].x - L.items[b].x; });
    panel.innerHTML = '<div class="pd-desk' + (st.arrange ? ' pd-arranging' : '') + '">' +
      (st.arrange ? drawerHtml() : '') +
      '<div class="pd-grid" style="--pd-row:' + ROW + 'px;--pd-gap:' + GAP + 'px">' + ids.map(function (id) {
        return '<section class="pd-o pd-' + id + '" data-o="' + id + '" style="' + place(id) + '">' +
          (st.arrange ? '<div class="pd-oh"><span class="pd-grip" aria-hidden="true">⋮⋮</span>' + esc(OBJ[id]) + '<button type="button" class="pd-x" data-pd="away" aria-label="Put it away">✕</button></div>' : '') +
          '<div class="pd-ob" data-ob="' + id + '"></div>' +
          (st.arrange ? '<span class="pd-rz" data-rz="' + id + '" title="Drag to size it" aria-label="Size"></span>' : '') + '</section>';
      }).join('') + (st.arrange ? '<div class="pd-ghost" hidden></div>' : '') + '</div></div>';
    markPick();
    drawAll();
  }
  function drawerHtml() {
    var mine = A.store(MINE_KEY, {});
    return '<div class="pd-drawer pd-layouts"><span class="pd-dl pd-lab">Layout</span>' +
      Object.keys(PRESETS).map(function (n) { return '<button type="button" class="pd-back' + (L.preset === n ? ' on' : '') + '" data-pd="preset" data-n="' + n + '">' + n + '</button>'; }).join('') +
      '<span class="pd-sep"></span><button type="button" class="pd-back pd-close" data-pd="close-gaps">Close the gaps</button>' +
      '<label class="pd-dl pd-auto"><input type="checkbox" data-pd="auto"' + (autoClose() ? ' checked' : '') + '> Close gaps after each move</label>' +
      '<span class="pd-sep"></span><span class="pd-dl pd-lab">Mine</span>' +
      Object.keys(mine).map(function (n) { return '<span class="pd-mine"><button type="button" class="pd-back pd-dark' + (L.preset === '*' + n ? ' on' : '') + '" data-pd="mine" data-n="' + esc(n) + '">' + esc(n) + '</button><button type="button" class="pd-mx" data-pd="mine-del" data-n="' + esc(n) + '" aria-label="Forget ' + esc(n) + '">✕</button></span>'; }).join('') +
      (st.saving ? '<span class="pd-save"><input type="text" class="pd-savename" placeholder="Name it" maxlength="40"><button type="button" class="pd-back" data-pd="mine-ok">Save</button><button type="button" class="pd-back pd-dark" data-pd="mine-x">Cancel</button></span>'
        : '<button type="button" class="pd-back pd-dark" data-pd="mine-new">+ Save this layout…</button>') + '</div>' +
      '<div class="pd-drawer"><span class="pd-dl">✥ Drag a title bar anywhere on the grid · ◢ drag the yellow corner to size it · or tap a bar, then tap where it goes · dropped on one of about its size, the two trade places</span><span class="pd-dl pd-pickt"></span>' +
      (L.away.length ? '<span class="pd-dl">Put away:</span>' + L.away.map(function (id) { return '<button type="button" class="pd-back" data-pd="back" data-id="' + id + '">+ ' + esc(OBJ[id]) + '</button>'; }).join('') : '') +
      '<button type="button" class="pd-back" data-pd="reset">Reset layout</button></div>';
  }
  function ob(id) { return panel.querySelector('[data-ob="' + id + '"]'); }
  function drawAll() {
    var s = A.session();
    if (!s || !panel.querySelector('.pd-grid')) return;
    drawDossiers(s); drawNotebook(s); drawPad(s); drawDeck(s); drawEvidence(s); drawPads(s); placeDice(); drawMat(s); drawClock();
  }
  // The operation clock (assets/op-clock.js): the session's operation's.
  function drawClock() {
    var el = ob('clock'), C = window.dgOpClock;
    if (!el || !C) return;
    if (el._oc) { el._oc.refresh(); return; }
    el._oc = C.block(el, {
      opId: function () { var s2 = A.session(); return (s2 && s2.operation_id) || ''; },
      opName: function (id) { var T = window.dgTapes, o = T && T.operation ? T.operation(id) : null; return (o && o.name) || id; },
      noOp: 'This session has no operation: its clock shows here once it has one.'
    });
  }

  /* ── The combat mat (assets/acell-mat.js): the Cell's mat, drawn here,
     seen live in the Agents' notebooks. Mounted once per desk build. ── */
  function matMembers() {
    var s = A.session(), R = window.dgAcellRoster;
    return (s ? A.members(window.dgMat.cellOf(s)) : []).map(function (a) {
      var brief = (R && R.briefs && R.briefs()[a.code]) || {};
      var url = (window.dgMainPhoto ? window.dgMainPhoto(brief) : '') || brief.face_plate_url || '';
      return { code: a.code, name: a.name, photo: /^(https?:|data:)/.test(url) ? url : '' };
    });
  }
  function drawMat(s) {
    var host = panel.querySelector('[data-ob="mat"]');
    if (!host || !window.dgMat) { if (st.mat) { st.mat.destroy(); st.mat = null; } return; }
    var cid = window.dgMat.cellOf(s);
    if (st.mat && st.matHost === host && st.matCell === cid) { st.mat.refreshAgents(); return; }
    if (st.mat) st.mat.destroy();
    st.matHost = host; st.matCell = cid;
    st.mat = window.dgMat.editor(host, { cellId: cid, members: matMembers, npcs: function () { return window.dgMat.npcsOf(A.session()); }, opId: function () { return (A.session() || {}).operation_id || ''; } });
  }

  /* ── Initiative: the phone's post-its on the desk (2026-11-02, replacing
     the dossier folders and the DEX row). Highest DEX first; an Agent's
     post-it keeps what the dossier had (warnings, vitals, quick notes,
     their Agent File); an NPC's has − / + for HP, WP, SAN, hide and out.
     The order, the turn and the NPC changes are the phone's
     (window.dgAcmInit, assets/acell-mobile-play.js), so both agree. ── */
  function warns(a) {
    var w = [];
    if (a.hp != null && a.hp <= 0) w.push(['r', 'down']);
    else if (a.hpMax && a.hp <= a.hpMax / 2) w.push(['o', 'wounded']);
    if (a.san != null && a.bp != null && a.san - a.bp <= 3) w.push(['r', a.san - a.bp <= 0 ? 'at BP' : (a.san - a.bp) + ' from BP']);
    a.disorders.forEach(function (d) { w.push(['dis', d]); });
    return w.length ? '<span class="pd-warns">' + w.map(function (x) { return '<span class="pd-w ' + x[0] + '">' + esc(x[1]) + '</span>'; }).join('') + '</span>' : '';
  }
  function agentIp(s, a, k, on, out) {
    var rot = [-0.6, 0.5, -0.3, 0.4, -0.5, 0.6, -0.2];
    var notes = s.quick_notes.filter(function (q) { return q.code === a.code; }).slice(-2);
    return '<div class="acm-ip c-y pd-ag' + (on ? ' now' : '') + (out ? ' out' : '') + '" style="--r:' + rot[k % rot.length] + 'deg" data-code="' + esc(a.code) + '">' +
      '<span class="d">' + (a.dex == null ? '—' : a.dex) + '</span><span class="acm-g">' +
      '<button type="button" class="pd-name" data-pd="sheet" title="Their Agent File (vitals ±, Roll SAN)">' + esc(a.name) + (out ? ' <i>' + out + '</i>' : '') + '</button>' +
      '<small>' + A.vitalsHtml(a, true) + (a.bp != null ? ' · BP ' + a.bp : '') + '</small>' + warns(a) +
      notes.map(function (q) { return '<span class="pd-q" title="' + esc(new Date(q.at).toLocaleTimeString()) + '">' + esc(q.text) + '</span>'; }).join('') +
      (st.jot === a.code ? '<input class="pd-qin" data-jot="' + esc(a.code) + '" placeholder="Quick note on ' + esc(a.name.split(' ')[0]) + '… (Enter)">'
        : '<button type="button" class="pd-q add" data-pd="jot">+ quick note</button>') + '</span>' +
      '<button type="button" class="pd-file" data-pd="sheet">File</button></div>';
  }
  function drawDossiers(s) {
    var el = ob('dossiers');
    if (!el) return;
    // The phone layout has its own Initiative tab: one set of post-its.
    if (document.body.classList.contains('acm')) { el.innerHTML = ''; return; }
    if (!A.cell(s.cell_id)) { el.innerHTML = '<div class="pd-hint">No Cell chosen for this session (Prep → Session prep).</div>'; return; }
    var J = window.dgAcmInit;
    if (!J) { el.innerHTML = '<div class="pd-hint">Initiative is loading…</div>'; return; }
    var rows = J.order(s), lv = J.live(rows), ts = J.turn(s), now = lv.length ? lv[ts.turn % lv.length] : null;
    var rot = [-0.6, 0.5, -0.3, 0.4, -0.5, 0.6, -0.2];
    var outs = A.members(s.cell_id).filter(function (a) { return s.away.indexOf(a.code) >= 0 || (a.hp != null && a.hp <= 0); });
    var up = s.npcs.map(function (n, i) { return { n: n, i: i }; }).filter(function (x) { return x.n.init === false; });
    var hold = el.scrollTop, back = keepTyping(el, '.pd-qin');
    el.innerHTML = '<div class="pd-init acm-desk"><div class="acm-g3 acm-initbar">' +
      '<button type="button" class="acm-btn cream" data-acm="next-turn">Next turn</button><button type="button" class="acm-btn dark" data-acm="new-round">New round</button><button type="button" class="acm-btn dark" data-acm="new-npc-init">+ NPC</button></div>' +
      '<div class="acm-round"><b>Round ' + ts.round + '</b><span>' + esc(now ? (now.agent ? now.agent.name : now.npc.name) + '\'s turn' : 'no one in the order') + '</span>' + (ts.round > 1 || ts.turn ? '<button type="button" data-acm="round-reset">Start over</button>' : '') + '</div>' +
      (rows.length ? rows.map(function (r, k) {
        if (r.agent) return agentIp(s, r.agent, k, r === now, '');
        var n = r.npc;
        return '<div class="acm-ip c-pu pd-npc' + (r === now ? ' now' : '') + (n.hidden ? ' hid' : '') + '" style="--r:' + rot[k % rot.length] + 'deg"><span class="d">' + (n.dex || '—') + '</span><span class="acm-g"><b data-acm="npc-open" data-i="' + r.i + '" title="Vitals, note, remove">' + esc(n.name) + (n.hidden ? ' <i>hidden</i>' : '') + '</b><span class="acm-vit">' + J.vit('hp', n.hp, r.i) + J.vit('wp', n.wp, r.i) + (n.san != null && n.san !== '' ? J.vit('san', n.san, r.i) : '') + '</span></span>' +
          '<span class="acm-xs"><button type="button" data-acm="npc-hide" data-i="' + r.i + '" title="' + (n.hidden ? 'Show' : 'Hide') + '" aria-label="' + (n.hidden ? 'Show' : 'Hide') + '">' + (window.dgIcons ? window.dgIcons.svg(n.hidden ? 'eye' : 'hide', 's') : (n.hidden ? 'show' : 'hide')) + '</button><button type="button" data-acm="npc-out" data-i="' + r.i + '" title="Take out of the order" aria-label="Take out of the order">' + (window.dgIcons ? window.dgIcons.svg('close', 's') : '✕') + '</button></span></div>';
      }).join('') : '<p class="acm-none light">No one in the order yet.</p>') +
      outs.map(function (a, k) { return agentIp(s, a, k + rows.length, false, s.away.indexOf(a.code) >= 0 ? 'away' : 'down'); }).join('') +
      (up.length ? '<div class="acm-lab">Upcoming · not in the order yet</div><div class="acm-chips">' + up.map(function (x) { return '<button type="button" class="acm-chip c-pu" data-acm="npc-in" data-i="' + x.i + '">+ ' + esc(x.n.name) + ' · ' + (x.n.dex || '—') + '</button>'; }).join('') + '</div>' : '') + '</div>';
    el.scrollTop = hold;
    var inp = el.querySelector('.pd-qin');
    if (inp && document.activeElement !== inp) inp.focus();
    back();
  }

  /* ── The notebook: a tab per note the session keeps (2026-10-30), and
     in a vault note one wide page, a tab per scene ── */
  function noteTitle(n) {
    if (n.kind === 'vault') return V().title(n.path);
    if (n.kind === 'gdoc') return n.title || 'Google Doc';
    return ((((window.dgSessionNotes && window.dgSessionNotes.notes()) || []).filter(function (h) { return h.id === n.id; })[0]) || {}).title || 'HTML page';
  }
  function drawNotebook(s) {
    var box = ob('notebook');
    if (!box) return;
    var list = window.dgSessions.notesOf(s);
    if (st.noteFor !== s.id) { st.noteFor = s.id; st.note = +((A.store('dg_acell_nbnote', {}))[s.id] || 0); st.trail = []; st.at = -1; st.menu = false; }
    if (!(st.note < list.length)) st.note = 0;
    var n = list[st.note];
    if (!box.querySelector('.pd-nbody') || !box.querySelector('.pd-nnav')) { if (st.ed) { st.ed.destroy(); st.ed = null; } if (st.ved) { st.ved.destroy(); st.ved = null; } st.edFor = ''; st.vedFor = ''; st.htmlFor = ''; box.innerHTML = '<div class="pd-ntabs"></div><div class="pd-nnav"></div><div class="pd-nbody"></div>'; }
    var nt = box.querySelector('.pd-ntabs');
    nt.innerHTML = list.length > 1 ? list.map(function (x, k) { return '<button type="button" class="pd-ntab' + (k === st.note ? ' on' : '') + '" data-pd="note" data-i="' + k + '">' + esc(noteTitle(x)) + '</button>'; }).join('') : '';
    nt.style.display = list.length > 1 ? '' : 'none';
    var el = box.querySelector('.pd-nbody');
    drawNav(box, s, list);
    // A note opened from a link or the Notes menu, in place of the session's.
    if (st.at >= 0 && st.trail[st.at]) { drawVisit(el, st.trail[st.at]); return; }
    if (st.ved) { st.ved.destroy(); st.ved = null; st.vedFor = ''; el.innerHTML = ''; }
    if (!n || n.kind !== 'vault') { if (st.ed) { st.ed.destroy(); st.ed = null; } st.edFor = ''; }
    if (n && n.kind === 'html' && window.dgSessionNotes) {
      if (st.htmlFor === 'h' + n.id + n.lang && el.querySelector('.sn-viewer, iframe')) return;
      st.htmlFor = 'h' + n.id + n.lang;
      el.innerHTML = '<div class="pd-page pd-html"><div class="pd-wait">Opening…</div></div>';
      var host = el.querySelector('.pd-html');
      window.dgSessionNotes.load().then(function () {
        host.innerHTML = '';
        if (!window.dgSessionNotes.open(n.id, n.lang, host)) host.innerHTML = '<div class="pd-hint">That HTML page is gone.</div>';
      });
      return;
    }
    if (n && n.kind === 'gdoc') {
      if (st.htmlFor === 'g' + n.url && el.querySelector('.pd-gdoc')) return;
      if (window.dgSessionNotes && window.dgSessionNotes.current() && window.dgSessionNotes.current().docked) window.dgSessionNotes.close();
      st.htmlFor = 'g' + n.url;
      var src = window.dgSessions.gdocEmbed(n.url);
      el.innerHTML = '<div class="pd-page pd-gdoc"><div class="pd-gdoc-hd"><span>' + esc(n.title || 'Google Doc') + ' · Google Doc, read-only here</span><a class="ac-btn" href="' + esc(n.url) + '" target="_blank" rel="noopener">Open in Google Docs</a></div>' +
        (src ? '<iframe src="' + esc(src) + '" title="' + esc(n.title || 'Google Doc') + '" loading="lazy"></iframe>' : '<div class="pd-hint">This link can\'t be shown here; open it in Google Docs.</div>') + '</div>';
      return;
    }
    if (st.htmlFor && window.dgSessionNotes && window.dgSessionNotes.current() && window.dgSessionNotes.current().docked) window.dgSessionNotes.close();
    st.htmlFor = '';
    if (!n) {
      el.innerHTML = '<div class="pd-page"><div class="pd-hint">No notes for this session yet. Add them in Prep, under Notes.</div><div class="ac-acts">' +
        '<button type="button" class="ac-btn" data-pd="pick-note">Pick from the vault…</button></div></div>';
      return;
    }
    var path = n.path, note = V().get(path);
    var md = note ? note.content || '' : '';
    var hs = V().headings(md, 2);
    var intro = V().sectionRange(md, '');
    var hasIntro = intro && md.split('\n').slice(intro.from, intro.to).some(function (l) { return l.trim() && !/^#\s/.test(l) && !/^---/.test(l); });
    var tabs = (hasIntro ? [{ title: '', label: 'Opening' }] : []).concat(hs.map(function (h) { return { title: h.title, label: h.title }; }));
    var memo = A.store('dg_acell_scene', {}), mk = st.note ? s.id + '|' + path : s.id;
    if (st.scene == null) st.scene = memo[mk] != null ? memo[mk] : (tabs[0] ? tabs[0].title : '');
    if (st.scene !== '*' && !tabs.some(function (t) { return t.title === st.scene; })) st.scene = tabs[0] ? tabs[0].title : '*';
    var bar = '<div class="pd-tabs">' + tabs.map(function (t) {
      return '<button type="button" class="pd-tab' + (st.scene === t.title ? ' on' : '') + '" data-pd="scene" data-t="' + esc(t.title) + '">' + esc(t.label) + '</button>';
    }).join('') + '<button type="button" class="pd-tab' + (st.scene === '*' ? ' on' : '') + '" data-pd="scene" data-t="*">Whole note</button>' +
      '<span class="pd-tr">' + esc(V().title(path)) + ' · <button type="button" class="pd-edit' + (st.edit ? ' on' : '') + '" data-pd="edit">' + (st.edit ? '✓ done' : '✎ edit') + '</button></span></div>';
    var page = el.querySelector('.pd-page');
    if (!page || !el.querySelector('.pd-ed') || st.edFor !== path) {
      if (st.ed) st.ed.destroy();
      el.innerHTML = '<div class="pd-page"><div class="pd-bar"></div><div class="pd-ed"></div></div>';
      st.edFor = path;
      st.ed = V().editor(el.querySelector('.pd-ed'), path, {
        hideHead: true, mode: st.edit ? 'edit' : 'read', grow: true,
        scene: st.scene === '*' ? null : { title: st.scene },
        emptyText: note ? 'Nothing in this scene yet — ✎ edit to write.' : 'Loading the note…',
        onLink: function (p) { goNote(p); },
        onCue: cue
      });
    }
    el.querySelector('.pd-bar').innerHTML = bar;
  }
  /* ── Moving between vault notes in Play (2026-11-08): a link opens its
     note here (Play stays), ‹ Back / Forward › walk the trail, the crumb
     shows it, ☰ Notes lists this session's notes, the operation's folder
     (its phases) and the notes visited. st.trail / st.at: -1 is the
     session's own note. ── */
  function goNote(p) {
    if (!p || !V().get(p)) return;
    st.trail = st.trail.slice(0, st.at + 1).concat([p]);
    st.at = st.trail.length - 1;
    st.menu = false;
    drawNotebook(A.session());
  }
  function opDir(s) {
    var L = window.dgAcm && window.dgAcm.layout, op = s && (window.dgTapes ? window.dgTapes.operations() : []).filter(function (o) { return o.operation_id === s.operation_id; })[0];
    var idx = L && op ? L.opIndex(op) : null;
    return idx ? idx.dir : (op && op.vault_folder) || '';
  }
  function drawNav(box, s, list) {
    var nav = box.querySelector('.pd-nnav'), here = st.at >= 0 ? st.trail[st.at] : '';
    var crumb = st.trail.slice(0, st.at + 1).map(function (p) { return V().title(p); });
    nav.innerHTML = '<button type="button" data-pd="nb-back"' + (st.at >= 0 ? '' : ' disabled') + '>‹ Back</button>' +
      '<button type="button" data-pd="nb-fwd"' + (st.at < st.trail.length - 1 ? '' : ' disabled') + '>Forward ›</button>' +
      '<button type="button" data-pd="nb-menu" class="' + (st.menu ? 'on' : '') + '">☰ Notes</button>' +
      '<span class="pd-crumb">' + (here ? esc((list[st.note] ? noteTitle(list[st.note]) : 'Session') + ' › ') + '<b>' + esc(crumb.join(' › ')) + '</b>' : '') + '</span>' +
      (here ? '<button type="button" data-pd="nb-home">Back to the session note</button>' : '');
    var m = box.querySelector('.pd-nmenu');
    if (!st.menu) { if (m) m.remove(); return; }
    if (!m) { m = document.createElement('div'); m.className = 'pd-nmenu'; box.appendChild(m); }
    m.style.top = (nav.offsetTop + nav.offsetHeight) + 'px';
    var dir = opDir(s), ns = dir ? V().notes().filter(function (x) { return x.path.indexOf(dir + '/') === 0; }) : [];
    var html = '<h4>This session</h4>' + list.map(function (x, k) { return '<button type="button" data-pd="nb-sess" data-i="' + k + '"' + (st.at < 0 && k === st.note ? ' class="on"' : '') + '>' + esc(noteTitle(x)) + (x.kind !== 'vault' ? ' <small>' + (x.kind === 'gdoc' ? 'Google Doc' : 'HTML') + '</small>' : '') + '</button>'; }).join('');
    if (ns.length) {
      html += '<h4>' + esc(dir.split('/').pop()) + '</h4>';
      var groups = {};
      ns.forEach(function (x) { var rel = x.path.slice(dir.length + 1), d = rel.indexOf('/') >= 0 ? rel.slice(0, rel.lastIndexOf('/')) : ''; (groups[d] = groups[d] || []).push(x.path); });
      Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }).forEach(function (d) {
        var depth = d ? d.split('/').length : 0;
        if (d) html += '<div class="pd-nm-dir" style="--d:' + (depth - 1) + '">' + esc(d.split('/').pop()) + '</div>';
        groups[d].sort(function (a, b) { return V().title(a).localeCompare(V().title(b), undefined, { numeric: true, sensitivity: 'base' }); }).forEach(function (p) {
          html += '<button type="button" data-pd="nb-go" data-path="' + esc(p) + '" style="--d:' + depth + '"' + (p === here ? ' class="on"' : '') + '>' + esc(V().title(p)) + '</button>';
        });
      });
    }
    var seen = {}, visited = st.trail.slice().reverse().filter(function (p) { if (seen[p]) return false; seen[p] = true; return true; });
    if (visited.length) html += '<h4>Visited</h4>' + visited.map(function (p) { return '<button type="button" data-pd="nb-go" data-path="' + esc(p) + '">' + esc(V().title(p)) + '</button>'; }).join('');
    m.innerHTML = html;
  }
  function drawVisit(el, path) {
    if (st.ed) { st.ed.destroy(); st.ed = null; st.edFor = ''; }
    if (st.htmlFor && window.dgSessionNotes && window.dgSessionNotes.current() && window.dgSessionNotes.current().docked) window.dgSessionNotes.close();
    st.htmlFor = '';
    if (st.ved && st.vedFor === path && el.querySelector('.pd-ved')) return;
    if (st.ved) st.ved.destroy();
    el.innerHTML = '<div class="pd-page pd-visit"><div class="pd-ved"></div></div>';
    st.vedFor = path;
    st.ved = V().editor(el.querySelector('.pd-ved'), path, { hideHead: false, mode: 'read', grow: true, onLink: function (p) { goNote(p); }, onCue: cue });
  }
  function setNote(i) {
    var s = A.session();
    st.at = -1; st.menu = false;
    st.note = i; st.scene = null; st.edit = false;
    var memo = A.store('dg_acell_nbnote', {}); memo[s.id] = i; A.keep('dg_acell_nbnote', memo);
    drawNotebook(s);
  }
  function setScene(t) {
    var s = A.session();
    st.scene = t;
    var memo = A.store('dg_acell_scene', {}), n = window.dgSessions.notesOf(s)[st.note || 0];
    memo[st.note && n ? s.id + '|' + n.path : s.id] = t;
    A.keep('dg_acell_scene', memo);
    if (st.ed) st.ed.setScene(t === '*' ? null : { title: t });
    drawNotebook(s);
  }
  // A cue in the notes: ⚡ an effect, ♪ a track or loop, ◫ evidence to release.
  function cue(text, el) {
    var m = M(), s = A.session(), kind = text.charAt(0), name = text.slice(1).trim().toLowerCase();
    function like(label) { label = String(label || '').toLowerCase(); return label === name || label.indexOf(name) >= 0 || name.indexOf(label) >= 0; }
    var done = '';
    if (kind === '⚡' && m) {
      var hit = null;
      music(s).pads.concat([].concat.apply([], m.stingerGroups().map(function (g) { return g.stingers.map(function (x) { return x.id; }); })))
        .some(function (id) { if (like(m.label('stinger', id)) || (m.aka && m.aka('stinger', id) && like(m.aka('stinger', id)))) { hit = id; return true; } return false; });
      if (hit) { m.fire(hit); done = 'fired'; }
    } else if (kind === '♪' && m) {
      var t = music(s).tracks.filter(function (x) { return like(x.title); })[0];
      if (t) { playTape(t); done = 'playing'; }
      else {
        var lib = m.tracks().filter(function (x) { return like(x.title); })[0];
        if (lib) { m.play({ url: lib.url, title: lib.title, kind: 'audio' }); done = 'playing'; }
      }
    } else if (kind === '◫' && window.dgAcellEvidence) {
      var ev = window.dgAcellEvidence.items().filter(function (h) { return like(h.title); })[0];
      if (ev && !ev.released) { window.dgAcellEvidence.release(ev.evidence_id, true); done = 'released'; }
    }
    if (el) { el.classList.add(done ? 'pd-cued' : 'pd-miss'); el.setAttribute('data-done', done || 'not found'); setTimeout(function () { el.classList.remove('pd-cued', 'pd-miss'); }, 1600); }
  }

  /* ── Quick notes pad ── */
  // A quick note being typed survives a redraw (2026-11-05: any session
  // change -- another device, an NPC, the database catching up -- redrew
  // the box and wiped what was typed).
  function keepTyping(el, sel) {
    var i = el.querySelector(sel);
    if (!i) return function () {};
    var v = i.value, on = document.activeElement === i, a = i.selectionStart, z = i.selectionEnd, key = i.getAttribute('data-jot');
    return function () {
      var n = el.querySelector(sel);
      if (!n || n.getAttribute('data-jot') !== key) return;
      if (v) n.value = v;
      if (on) { n.focus(); try { n.setSelectionRange(a, z); } catch (e) { /* not a text box */ } }
    };
  }
  function drawPad(s) {
    var el = ob('pad');
    if (!el) return;
    var back = keepTyping(el, '.pd-in');
    var names = {};
    A.members(s.cell_id).forEach(function (a) { names[a.code] = a.name.split(' ').pop(); });
    var qs = s.quick_notes.slice(-14);
    el.innerHTML = '<h3>Quick notes</h3>' + qs.map(function (q) {
      return '<div class="pd-qn"><small>' + esc(new Date(q.at).toTimeString().slice(0, 5)) + '</small>' + (q.code ? '<b>' + esc(names[q.code] || q.code) + ':</b> ' : '') + esc(q.text) +
        '<button type="button" class="pd-qx" data-pd="rm-q" data-at="' + q.at + '" aria-label="Remove">✕</button></div>';
    }).join('') + '<input class="pd-in" data-jot="" placeholder="✎ jot a quick note… (Enter)">';
    back();
  }

  /* ── Tape deck ── */
  // What's playable: the tape in the deck (assets/acell-tapes.js); before
  // tapes, a session kept its own tracks and pads.
  function deckTape() { var D = window.dgTapes, t = D && D.inDeck(); return t && t.tracks ? t : null; }
  function music(s) {
    // The deck's tape only when it's one of this session's (2026-10-30).
    var t = deckTape();
    if (t && !tapesFor(s).some(function (x) { return x.id === t.id; })) t = null;
    return t ? { tape: t, tracks: t.tracks, pads: t.pads } : { tape: null, tracks: s.tracks, pads: s.pads };
  }
  function tapesFor(s) { var D = window.dgTapes; return D ? D.forOperation(s.operation_id).concat(D.forCell(s.cell_id)) : []; }
  function playTape(t) {
    var m = M();
    if (t.kind === 'ambient') { m.setAmbient(t.ref, !(m.state().ambient || []).some(function (x) { return x.id === t.ref; })); return; }
    var url = t.kind === 'track' ? (A.trackById(t.ref) || {}).url : t.ref;
    if (url) m.play({ url: url, title: t.title, kind: 'audio' });
  }
  // The Music tab's own player, lent to the desk (2026-10-30), under the
  // session's tapes: tap a tape and it's in the dialed channel's deck,
  // its tracks on the player's screen and its pads on the Effect pads.
  function drawDeck(s) {
    var el = ob('deck'), m = M(), P = window.dgAcConsole;
    if (!el) return;
    // On a phone the Pads screen has the player; this desk sits hidden
    // behind it and must not take it back (2026-10-30: the player vanished
    // from Pads on every change to the broadcast).
    if (document.body.classList.contains('acm')) {
      if (P && P.detach && el.contains(document.getElementById('ac-console'))) P.detach();
      return;
    }
    if (!m || !P || !P.attach) { el.innerHTML = '<div class="pd-hint">The broadcast isn\'t available.</div>'; return; }
    if (!el.querySelector('.pd-cxhost')) { el.innerHTML = '<div class="pd-cxtapes"></div><div class="pd-cxhost"></div>'; }
    var host = el.querySelector('.pd-cxhost');
    if (!host.querySelector('#ac-console')) P.attach(host, 'desk');
    var D = window.dgTapes, t = deckTape(), cur = (m.state().current || {}), list = tapesFor(s), playing = !!cur.track_url && !cur.paused;
    var key = list.map(function (x) { return x.id + x.name + x.color; }).join() + '|' + (t ? t.id : '') + playing + m.channel();
    var strip = el.querySelector('.pd-cxtapes');
    if (strip.getAttribute('data-k') === key) return;
    strip.setAttribute('data-k', key);
    strip.innerHTML = '<div class="pd-cxl">Tapes · tap one to play it on CH ' + esc(m.channel()) + '</div>' + (list.length ? '<div class="pd-cxrow">' + list.map(function (x) {
      var on = t && t.id === x.id;
      return '<button type="button" class="pd-cxt' + (on ? ' on' : '') + '" data-pd="' + (on ? 'noop' : 'insert') + '" data-id="' + esc(x.id) + '" title="' + esc(x.name) + '">' + D.svg(x, { spin: on && playing }) + '<span>' + esc(x.name) + (on ? '<em>in the deck</em>' : '') + '</span></button>';
    }).join('') + '</div>' : '<div class="pd-hint light">No tapes for this session yet (Prep → Music → Tapes).</div>');
  }

  /* ── Evidence box ── */
  // The evidence box (2026-12-09, the Handler's mock-up): This session --
  // the session's evidence, released or not at a tap, taken off with ✕, and
  // + New evidence filed to the session -- and All evidence: the Prep tab's
  // locker itself, lent to the box (assets/acell-library.js), so adding,
  // editing, releasing, sharing and deleting all work in Play.
  function locker() { return window.dgEvidenceLocker; }
  function lockerBack() { var K = locker(); if (K && K.lent()) K.back(); }
  function drawEvidence(s) {
    var el = ob('evidence'), E = window.dgAcellEvidence, K = locker();
    if (!el) return;
    if (E) E.start();
    var phone = document.body.classList.contains('acm');
    var tab = st.evTab === 'all' && K && !phone ? 'all' : 'session';
    var tabs = '<div class="pd-evtabs" role="tablist">' + [['session', 'This session · ' + s.evidence.length], ['all', 'All evidence']].map(function (t) {
      return '<button type="button" role="tab" aria-selected="' + (tab === t[0]) + '" class="' + (tab === t[0] ? 'on' : '') + '" data-pd="evtab" data-t="' + t[0] + '">' + esc(t[1]) + '</button>';
    }).join('') + '</div>';
    if (tab === 'all') {
      var host = el.querySelector('.pd-locker');
      if (!host) { el.innerHTML = tabs + '<div class="pd-locker"></div>'; host = el.querySelector('.pd-locker'); }
      else { var tb = el.querySelector('.pd-evtabs'); if (tb) tb.outerHTML = tabs; }
      K.lend(host);
      return;
    }
    if (K && K.lent() && el.contains(document.getElementById('panel-evidence'))) K.back();
    var rows = s.evidence.map(function (id) {
      var h = E && E.find(id);
      if (!h) return '<div class="pd-f"><span>' + (E && E.items().length ? '(deleted)' : 'Loading…') + '</span></div>';
      var es = A.evidenceState(h);
      var meta = [h.operation_id && E.opName ? E.opName(h.operation_id) : (h.cell_id && E.cellName ? E.cellName(h.cell_id) : ''),
        es.released ? 'released' + (es.unseen.length ? ' · unseen: ' + es.unseen.join(', ') : '') : 'not released',
        (h.restricted_to || []).length ? 'to ' + (h.restricted_to || []).map(function (c) { var a = A.agent && A.agent(c); return (a && a.name) || c; }).join(', ') + ' only' : ''].filter(Boolean).join(' · ');
      return '<div class="pd-f pd-fr" data-ev="' + esc(id) + '"><span class="pd-fth" data-evth="' + esc(id) + '"></span>' +
        '<span class="pd-fmain"><button type="button" class="pd-fopen" data-pd="ev-open" title="Open it">' + esc(h.title || 'Untitled') + '</button><small>' + esc(meta) + '</small></span>' +
        (es.released ? '<button type="button" class="pd-rel on" data-pd="unrelease" title="Take it back from the players">Released ✓</button>' : '<button type="button" class="pd-rel" data-pd="release">Release ▸</button>') +
        '<button type="button" class="pd-fx" data-pd="ev-off" aria-label="Take it off this session" title="Take it off this session (it stays in the locker)">✕</button></div>';
    }).join('');
    el.innerHTML = tabs + '<div class="pd-evbar"><button type="button" class="ac-btn p" data-pd="ev-new">+ New evidence</button>' + (K && !phone ? '<button type="button" class="ac-btn" data-pd="evtab" data-t="all">+ From the locker…</button>' : '') + '</div>' +
      (rows || '<div class="pd-hint">Nothing in the box yet: + New evidence, or add from the locker.</div>');
    // Thumbnails: a photo's address can take a moment (a legacy Drive one goes through the proxy).
    if (E && E.photoSrc) s.evidence.forEach(function (id) {
      var h = E.find(id), th = el.querySelector('[data-evth="' + id + '"]');
      if (!h || !h.photo || !th) return;
      if (E.isPdf && E.isPdf(h.photo)) { if (h.thumb) th.style.backgroundImage = 'url("' + String(h.thumb).replace(/"/g, '%22') + '")'; return; }
      E.photoSrc(h.photo, function (src) { if (src && th.isConnected) th.style.backgroundImage = 'url("' + String(src).replace(/"/g, '%22') + '")'; });
    });
  }

  /* ── The evidence viewer (2026-11-08): an item of the session's box,
     opened: its photo (zoomable, or Open PDF), where it's filed, its text,
     Release / Unrelease, Edit, and ‹ Prev / Next › through the box. ── */
  function evView(id) {
    var E = window.dgAcellEvidence, s = A.session();
    if (!E) return;
    // Opened from the board (2026-12-08) it may not be in the session: no Prev / Next then.
    var ids = s ? (s.evidence || []).filter(function (x) { return E.find(x); }) : [], h = E.find(id);
    if (!h) return;
    var at = ids.indexOf(id), es = A.evidenceState(h);
    var where = [h.operation_id && E.opName ? E.opName(h.operation_id) : '', h.cell_id && E.cellName ? E.cellName(h.cell_id) : '', h.created_at ? new Date(+h.created_at).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · ');
    var pdf = h.photo && E.isPdf && E.isPdf(h.photo);
    var old = document.querySelector('.pd-evmodal');
    if (old) old.remove();
    var w = A.modal('<div class="pd-evv">' +
      '<div class="pd-evph">' + (h.photo ? (pdf ? (h.thumb && window.dgEvidenceGallery ? '<a class="pd-evpdfth" data-evpdf target="_blank" rel="noopener">' + window.dgEvidenceGallery.pdfTile(h.thumb, h.pages) + '</a>' : '') + '<a class="ac-btn" data-evpdf target="_blank" rel="noopener">Open PDF</a>' : '<img alt="" data-evimg><span>Click to zoom</span>') : '<span class="pd-evnone">No photo</span>') + '</div>' +
      '<div class="pd-evtx"><span class="pd-evst' + (es.released ? ' on' : '') + '">' + (es.released ? 'Released' + (es.unseen.length ? ' · unseen: ' + esc(es.unseen.join(', ')) : '') : 'Not released') + '</span>' +
      '<h3>' + esc(h.title || 'Untitled') + '</h3>' + (where ? '<div class="pd-evmeta">' + esc(where) + '</div>' : '') +
      '<div class="pd-evbody dg-md">' + (window.dgEvidenceMd ? window.dgEvidenceMd.render(h.body || '') : esc(h.body || '')) + '</div>' +
      '<div class="pd-evacts"><button type="button" class="ac-btn p" data-eva="rel">' + (h.released ? 'Unrelease' : 'Release to the Cell') + '</button>' +
      (h.photo && !pdf ? '<button type="button" class="ac-btn" data-eva="zoom">Zoom</button>' : '') +
      '<button type="button" class="ac-btn" data-eva="edit">Edit</button>' +
      '<button type="button" class="ac-btn" data-eva="prev"' + (at > 0 ? '' : ' disabled') + '>‹ Prev</button><button type="button" class="ac-btn" data-eva="next"' + (at >= 0 && at < ids.length - 1 ? '' : ' disabled') + '>Next ›</button>' +
      '<button type="button" class="ac-btn" data-vclose>Close</button></div></div></div>', 'pd-evmodal');
    if (h.photo) E.photoSrc(h.photo, function (src) {
      var img = w.querySelector('[data-evimg]');
      if (img) img.src = src;
      Array.prototype.forEach.call(w.querySelectorAll('[data-evpdf]'), function (a) { a.href = window.dgEvidenceViewer ? window.dgEvidenceViewer.pdfHref(src) : src; });
    });
    function zoom() { var img = w.querySelector('[data-evimg]'); if (img && img.src && window.dgEvidenceViewer) window.dgEvidenceViewer.open(img.src, h.title || 'Evidence'); }
    w.addEventListener('click', function (e) {
      if (e.target.closest('[data-evimg]')) { zoom(); return; }
      var b = e.target.closest('[data-eva]');
      if (!b) return;
      var a = b.getAttribute('data-eva');
      if (a === 'zoom') zoom();
      else if (a === 'prev' && at > 0) evView(ids[at - 1]);
      else if (a === 'next' && at < ids.length - 1) evView(ids[at + 1]);
      else if (a === 'edit') { w.remove(); A.setMode('prep'); window.dgAcellTab('evidence'); setTimeout(function () { E.edit(id); }, 60); }
      else if (a === 'rel') {
        b.disabled = true; b.textContent = h.released ? 'Unreleasing…' : 'Releasing…';
        E.release(id, !h.released).then(function () { evView(id); }, function (err) { b.disabled = false; b.textContent = (err && err.message) || String(err); });
      }
    });
  }

  /* ── Effect pads ── */
  function drawPads(s) {
    var el = ob('pads'), m = M();
    if (!el || !m) return;
    var pads = music(s).pads;
    el.innerHTML = '<div class="pd-padgrid">' + pads.map(function (id) {
      return '<button type="button" class="pd-fx" data-pd="fire" data-id="' + esc(id) + '">' + esc(m.label('stinger', id)) + '</button>';
    }).join('') + '<button type="button" class="pd-fx stop" data-pd="stopall" title="Stop every effect and loop">STOP</button></div>' +
      (pads.length ? '' : '<div class="pd-hint light">No pads yet (Prep → Music → a tape\'s pads).</div>');
  }

  /* ── The Dice Roller: the real panel, open, in its slot ──
     On its own page A-Cell has the panel and moves it onto the desk. In
     the Hub's app shell (hub.html) the one panel belongs to the shell's
     page, outside this frame: it's laid over the slot instead, following
     it while the desk scrolls, and hidden while the slot is off screen. */
  var dice = { moved: false, opened: false, outer: null, raf: 0, h: 0 };
  function outerPanel() {
    try {
      if (window.frameElement && window.parent !== window) return window.parent.document.getElementById('dr-panel');
    } catch (e) { /* not ours */ }
    return null;
  }
  function placeDice() {
    var slot = ob('dice');
    if (!slot) { releaseDice(); return; }
    var own = document.getElementById('dr-panel');
    if (window.innerWidth <= 720) { releaseDice(); slot.innerHTML = ''; return; }
    if (own) {
      if (own.parentNode !== slot) { slot.innerHTML = ''; slot.appendChild(own); }
      dice.moved = true;
      own.classList.add('pd-docked');
      if (own.classList.contains('dr-collapsed') && window.dgDice && window.dgDice._toggle) { window.dgDice._toggle(); dice.opened = true; }
      hugDice(natH(own));
      if (window.ResizeObserver && !dice.ro) { dice.ro = new ResizeObserver(function () { if (own.parentNode === ob('dice')) hugDice(natH(own)); }); Array.prototype.forEach.call(own.children, function (c) { dice.ro.observe(c); }); }
      return;
    }
    var p = outerPanel();
    if (!p) { slot.innerHTML = '<div class="pd-hint light">Dice Roller loading…</div>'; return; }
    var pw = window.parent;
    if (!dice.outer) {
      dice.outer = p;
      if (p.classList.contains('dr-collapsed') && pw.dgDice && pw.dgDice._toggle) { pw.dgDice._toggle(); dice.opened = true; }
      slot.innerHTML = '<div class="pd-diceslot"></div>';
      follow();
    }
  }
  // The roller's own height, from what's in it: its frame is stretched to
  // fill the block (2026-12-09), so its offsetHeight is the block's.
  function natH(el) {
    var cs = getComputedStyle(el), h = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    Array.prototype.forEach.call(el.children, function (c) {
      var k = getComputedStyle(c);
      if (k.position === 'absolute' || k.position === 'fixed' || k.display === 'none') return;
      h += c.offsetHeight + parseFloat(k.marginTop) + parseFloat(k.marginBottom);
    });
    return Math.round(h);
  }
  function follow() {
    cancelAnimationFrame(dice.raf);
    var p = dice.outer;
    if (!p || !st.open) return;
    var slot = ob('dice'), frame = window.frameElement;
    var hold = slot && slot.querySelector('.pd-diceslot');
    if (!slot || !hold || !frame) { releaseDice(); return; }
    var h = natH(p) || 260;
    if (Math.abs(h - dice.h) > 2) { dice.h = h; hugDice(h); }
    var r = hold.getBoundingClientRect(), fr = frame.getBoundingClientRect();
    var visible = r.bottom > 0 && r.top < window.innerHeight;
    var ps = p.style;
    ps.setProperty('position', 'fixed', 'important');
    ps.setProperty('left', Math.round(fr.left + r.left) + 'px', 'important');
    ps.setProperty('top', Math.round(fr.top + r.top) + 'px', 'important');
    ps.setProperty('right', 'auto', 'important');
    ps.setProperty('bottom', 'auto', 'important');
    ps.setProperty('width', Math.round(r.width) + 'px', 'important');
    // As tall as its block: the roller's frame is the block's (2026-12-09).
    ps.setProperty('height', Math.round(r.height) + 'px', 'important');
    // Laid over the desk from the Hub's page, it would float above any
    // A-Cell pop-up (2026-11-02: over an open Agent File): hidden while one
    // is open.
    var covered = !!document.querySelector('.vn-modal');
    ps.visibility = visible && r.top >= -4 && !covered ? '' : 'hidden';
    dice.raf = requestAnimationFrame(follow);
  }
  function releaseDice() {
    cancelAnimationFrame(dice.raf);
    var own = document.getElementById('dr-panel');
    if (own && dice.moved) {
      own.classList.remove('pd-docked');
      document.body.appendChild(own);
      if (dice.opened && !own.classList.contains('dr-collapsed') && window.dgDice) window.dgDice._toggle();
    }
    var p = dice.outer;
    if (p) {
      ['position', 'left', 'top', 'right', 'bottom', 'width', 'height'].forEach(function (k) { p.style.removeProperty(k); });
      p.style.visibility = '';
      try { if (dice.opened && !p.classList.contains('dr-collapsed') && window.parent.dgDice) window.parent.dgDice._toggle(); } catch (e) { /* gone */ }
    }
    dice.moved = false; dice.opened = false; dice.outer = null; dice.h = 0;
  }
  window.addEventListener('pagehide', releaseDice);

  /* ── Clicks, keys, dragging ── */
  panel.addEventListener('click', function (e) {
    // Initiative: the phone's own actions; then the post-its again (the
    // turn is kept on this device, an NPC change comes back as dg-sessions).
    var ab = e.target.closest('.pd-dossiers [data-acm]');
    if (ab) {
      var fn = window.dgAcm && window.dgAcm.actions[ab.getAttribute('data-acm')];
      if (fn) { fn(ab, e); drawDossiers(A.session()); }
      return;
    }
    var b = e.target.closest('[data-pd]');
    if (!b) return;
    var a = b.getAttribute('data-pd'), s = A.session(), m = M();
    var holder = b.closest('[data-code]'), code = holder ? holder.getAttribute('data-code') : '';
    switch (a) {
      case 'pick': S().setCurrent(b.getAttribute('data-id')); return;
      case 'new': A.editSession(null); return;
      case 'sheet': if (window.dgAcPlayers) { var w = window.dgAcPlayers.editSheet(code, { view: true }); w.classList.add('pd-sheet'); } return;
      case 'jot': st.jot = code; drawDossiers(s); return;
      case 'scene': setScene(b.getAttribute('data-t')); return;
      case 'note': setNote(+b.getAttribute('data-i')); return;
      case 'edit': st.edit = !st.edit; if (st.ed) st.ed.setMode(st.edit ? 'edit' : 'read'); drawNotebook(s); return;
      case 'pick-note': A.setMode('prep'); window.dgAcellTab('session'); return;
      case 'rm-q': S().removeQuickNote(s.id, +b.getAttribute('data-at')); return;
      case 'restart': m.restart(); return;
      case 'pause': m.togglePause(); return;
      case 'stop': m.stop(); return;
      case 'loop': m.toggleLoop(); return;
      case 'tape': { var mt = music(s); if (mt.tape) m.playCue(+b.getAttribute('data-i')); else playTape(mt.tracks[+b.getAttribute('data-i')]); return; }
      case 'insert': window.dgTapes.insert(b.getAttribute('data-id')); return;
      case 'eject': window.dgTapes.eject(); return;
      case 'nb-back': if (st.at >= 0) { st.at--; drawNotebook(s); } return;
      case 'nb-fwd': if (st.at < st.trail.length - 1) { st.at++; drawNotebook(s); } return;
      case 'nb-menu': st.menu = !st.menu; drawNotebook(s); return;
      case 'nb-home': st.at = -1; st.menu = false; drawNotebook(s); return;
      case 'nb-go': goNote(b.getAttribute('data-path')); return;
      case 'nb-sess': setNote(+b.getAttribute('data-i')); return;
      case 'ev-open': evView(b.closest('[data-ev]').getAttribute('data-ev')); return;
      case 'release': case 'unrelease': {
        var id = b.closest('[data-ev]').getAttribute('data-ev'), on = a === 'release', was0 = b.textContent;
        b.disabled = true; b.textContent = on ? 'releasing…' : 'taking back…';
        window.dgAcellEvidence.release(id, on).catch(function (err) { b.disabled = false; b.textContent = was0; b.title = (err && err.message) || String(err); });
        return;
      }
      case 'evtab': st.evTab = b.getAttribute('data-t'); drawEvidence(A.session()); return;
      case 'ev-off': { var so = A.session(), eid = b.closest('[data-ev]').getAttribute('data-ev'); if (so && so.evidence.indexOf(eid) >= 0) S().toggleIn(so.id, 'evidence', eid); return; }
      case 'ev-new': {
        // The add form, in the box (the locker lent): filed to this session's
        // Cell and operation, and put in the session once it's saved.
        var sn = A.session(), E2 = window.dgAcellEvidence;
        if (!sn || !E2) return;
        if (locker() && !document.body.classList.contains('acm')) { st.evTab = 'all'; drawEvidence(sn); }
        E2.newItem({ cell_id: sn.cell_id, operation_id: sn.operation_id, onSaved: function (ids) {
          var cur = A.session();
          if (!cur || cur.id !== sn.id) return;
          ids.forEach(function (x) { if (cur.evidence.indexOf(x) < 0) S().toggleIn(cur.id, 'evidence', x); });
        } });
        return;
      }
      case 'fire': b.classList.add('hit'); setTimeout(function () { b.classList.remove('hit'); }, 250); (window.dgAcConsole && window.dgAcConsole.fire ? window.dgAcConsole.fire(b.getAttribute('data-id')) : m.fire(b.getAttribute('data-id'))); return;
      case 'stopall': m.stopAll(); return;
      case 'away': {
        var oid = b.closest('[data-o]').getAttribute('data-o');
        delete L.items[oid];
        L.away.push(oid); st.pick = ''; save(); build(); return;
      }
      case 'back': {
        var bid = b.getAttribute('data-id');
        L.away = L.away.filter(function (x) { return x !== bid; });
        var bottom = 0;
        Object.keys(L.items).forEach(function (k) { bottom = Math.max(bottom, L.items[k].y + L.items[k].h); });
        L.items[bid] = fit(Object.assign(clone(DEFAULT.items[bid] || { x: 0, y: 0, w: 8, h: 11 }), { x: 0, y: bottom }), bid);
        save(); build(); return;
      }
      case 'reset': L = clone(DEFAULT); L.preset = 'Session'; save(); build(); return;
      case 'preset': { var pn = b.getAttribute('data-n'); var keepAuto = L.autoClose; useLayout(PRESETS[pn]); L.autoClose = keepAuto; L.preset = pn; st.pick = ''; save(); build(); return; }
      case 'close-gaps': compact(); save(); build(); return;
      case 'auto': L.autoClose = !!b.checked; if (b.checked) compact(); save(); build(); return;
      case 'mine': { var mn = b.getAttribute('data-n'), mm = A.store(MINE_KEY, {})[mn]; if (!mm) return; var ka = L.autoClose; useLayout(mm.items); L.autoClose = ka; L.preset = '*' + mn; save(); build(); return; }
      case 'mine-del': { var md = A.store(MINE_KEY, {}); delete md[b.getAttribute('data-n')]; A.keep(MINE_KEY, md); build(); return; }
      case 'mine-new': st.saving = true; build(); setTimeout(function () { var i = panel.querySelector('.pd-savename'); if (i) i.focus(); }, 30); return;
      case 'mine-x': st.saving = false; build(); return;
      case 'mine-ok': {
        var nm = ((panel.querySelector('.pd-savename') || {}).value || '').trim();
        if (!nm) return;
        var mv = A.store(MINE_KEY, {}); mv[nm] = { items: clone(L.items) }; A.keep(MINE_KEY, mv);
        st.saving = false; L.preset = '*' + nm; save(); build(); return;
      }
    }
  });
  panel.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains('pd-savename')) {
      if (e.key === 'Enter') { e.preventDefault(); var ok = panel.querySelector('[data-pd="mine-ok"]'); if (ok) ok.click(); }
      else if (e.key === 'Escape') { st.saving = false; build(); }
      return;
    }
    if (!t.hasAttribute || !t.hasAttribute('data-jot')) return;
    if (e.key === 'Escape') { st.jot = ''; drawDossiers(A.session()); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    var s = A.session(), text = t.value.trim(), code = t.getAttribute('data-jot');
    t.value = '';
    if (code) st.jot = '';
    if (text) S().addQuickNote(s.id, text, code);
    else if (code) drawDossiers(s);
  });
  // Arranging: drag a title bar to any cell of the grid, drag the yellow
  // corner to size it -- or, on a touch screen, tap a bar, then tap the
  // cell it should start at. What it lands on moves down out of its way.
  var drag = null;
  function gridEl() { return panel.querySelector('.pd-grid'); }
  function cellAt(x, y) {
    var g = gridEl(), r = g.getBoundingClientRect(), cw = (r.width - GAP * (COLS - 1)) / COLS;
    return { x: Math.max(0, Math.min(COLS - 1, Math.floor((x - r.left + GAP / 2) / (cw + GAP)))), y: Math.max(0, Math.floor((y - r.top + GAP / 2) / (ROW + GAP))), cw: cw };
  }
  function ghost(rect) {
    var gh = panel.querySelector('.pd-ghost');
    if (!gh) return;
    if (!rect) { gh.hidden = true; return; }
    gh.hidden = false;
    gh.style.gridColumn = (rect.x + 1) + ' / span ' + rect.w;
    gh.style.gridRow = (rect.y + 1) + ' / span ' + rect.h;
    gh.textContent = rect.w + ' × ' + rect.h;
  }
  function apply(id, rect, sizing) {
    var from = clone(L.items[id]), to = fit(rect, id);
    // The object it mostly landed on (by covered area), if it covers a
    // good part of either.
    var area = function (a, b) { return Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)); };
    var hit = [], most = 0;
    if (!sizing) Object.keys(L.items).forEach(function (k) {
      if (k === id) return;
      var o = area(L.items[k], to);
      if (o > most) { most = o; hit = [k]; }
    });
    var t = hit.length && most >= 0.4 * Math.min(to.w * to.h, L.items[hit[0]].w * L.items[hit[0]].h) ? L.items[hit[0]] : null;
    // Dropped onto one object of about its size: the two trade places,
    // each fitted to the other's slot (2026-11-17, issue #102).
    if (t && Math.abs(t.w - from.w) <= 2 && Math.max(t.h, from.h) <= Math.min(t.h, from.h) * 1.6 + 1) {
      L.items[id] = fit({ x: t.x, y: t.y, w: t.w, h: t.h }, id);
      L.items[hit[0]] = fit({ x: from.x, y: from.y, w: from.w, h: from.h }, hit[0]);
      settle(id);
    } else {
      L.items[id] = to;
      // What it now covers goes to the nearest free place, not down the column.
      var placed = [L.items[id]];
      Object.keys(L.items).filter(function (k) { return k !== id; })
        .sort(function (a, b) { return L.items[a].y - L.items[b].y || L.items[a].x - L.items[b].x; })
        .forEach(function (k) {
          var r = L.items[k];
          if (placed.some(function (p) { return overlap(p, r); })) L.items[k] = r = freeSpot(r, placed);
          placed.push(r);
        });
    }
    if (autoClose()) compact();
    delete L.preset;
    st.pick = '';
    save(); build();
  }
  panel.addEventListener('pointerdown', function (e) {
    if (!st.arrange) return;
    var rz = e.target.closest('[data-rz]');
    var h = e.target.closest('.pd-oh');
    if (!rz && (!h || e.target.closest('.pd-x'))) return;
    e.preventDefault();
    var el = (rz || h).closest('[data-o]'), id = el.getAttribute('data-o'), c = cellAt(e.clientX, e.clientY), r = L.items[id];
    drag = { id: id, el: el, size: !!rz, x: e.clientX, y: e.clientY, moved: false, dx: c.x - r.x, dy: c.y - r.y, rect: null };
    try { (rz || h).setPointerCapture(e.pointerId); } catch (err) { /* old Safari */ }
  });
  panel.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 8) return;
    drag.moved = true;
    drag.el.classList.add('pd-lift');
    var c = cellAt(e.clientX, e.clientY), r = L.items[drag.id];
    drag.rect = drag.size ? fit({ x: r.x, y: r.y, w: c.x - r.x + 1, h: c.y - r.y + 1 }, drag.id)
      : fit({ x: c.x - drag.dx, y: c.y - drag.dy, w: r.w, h: r.h }, drag.id);
    ghost(drag.rect);
  });
  panel.addEventListener('pointerup', function (e) {
    if (drag) {
      var d = drag; drag = null;
      d.el.classList.remove('pd-lift');
      ghost(null);
      if (d.moved) { if (d.rect) apply(d.id, d.rect, d.size); return; }
      if (d.size) return;
      // A tap on a bar: pick it up (tap it again to put it down) …
      st.pick = st.pick === d.id ? '' : d.id;
      markPick();
      return;
    }
    // … then a tap on the grid puts it there, its top-left corner at that cell.
    if (st.arrange && st.pick && gridEl() && !e.target.closest('button, input, a') && e.target.closest('.pd-grid')) {
      var c = cellAt(e.clientX, e.clientY), r = L.items[st.pick];
      apply(st.pick, { x: c.x, y: c.y, w: r.w, h: r.h });
    }
  });
  panel.addEventListener('pointercancel', function () { if (drag) { drag.el.classList.remove('pd-lift'); ghost(null); drag = null; } });
  function markPick() {
    Array.prototype.forEach.call(panel.querySelectorAll('[data-o]'), function (el) { el.classList.toggle('pd-picked', el.getAttribute('data-o') === st.pick); });
    var tip = panel.querySelector('.pd-pickt');
    if (tip) tip.textContent = st.pick ? 'Now tap where ' + OBJ[st.pick] + ' starts: its top-left corner goes there.' : '';
  }

  /* ── The top bar's tools, while playing ── */
  function drawTools() {
    tools.innerHTML = st.open ? '<button type="button" data-tool="arrange" class="' + (st.arrange ? 'on' : '') + '">✥ Arrange</button>' +
      '<button type="button" data-tool="prep">☰ Prep</button>' : '';
  }
  tools.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tool]');
    if (!b) return;
    if (b.getAttribute('data-tool') === 'arrange') { st.arrange = !st.arrange; st.pick = ''; drawTools(); build(); }
    else A.setMode('prep');
  });

  // The first time a session reaches the desk: the Agents' vitals now.
  function markStart(s) {
    if (!s || s.start || !A.cell(s.cell_id)) return;
    var ms = A.members(s.cell_id);
    if (!ms.length) return;
    var start = {};
    ms.forEach(function (a) { start[a.code] = { hp: a.hp, wp: a.wp, san: a.san, bp: a.bp, name: a.name }; });
    var patch = { start: start, started_at: Date.now() };
    if (s.state === 'prep') patch.state = 'played';
    S().update(s.id, patch);
    // The Cell's own channel, so the deck plays where the table listens.
    var c = A.cell(s.cell_id);
    if (c && c.channel && M()) M().setChannel(c.channel);
  }

  var t0 = null;
  function soon() { if (!st.open) return; clearTimeout(t0); t0 = setTimeout(function () { build(); drawAll(); }, 25); }
  document.addEventListener('dg-acell-tab', function (e) {
    var was = st.open;
    st.open = e.detail.tab === 'desk';
    drawTools();
    if (st.open) {
      st.built = ''; st.scene = null;
      var s = A.session();
      if (s) { markStart(s); if (A.loadSeen) A.loadSeen(); }
      if (V()) V().load().then(soon, function () {});
      build();
    } else if (was) {
      releaseDice();
      lockerBack();
      if (window.dgAcConsole && panel.contains(document.getElementById('ac-console'))) window.dgAcConsole.detach();
      if (st.ed) { st.ed.destroy(); st.ed = null; st.edFor = ''; } if (st.ved) { st.ved.destroy(); st.ved = null; st.vedFor = ''; }
      if (window.dgSessionNotes && window.dgSessionNotes.current() && window.dgSessionNotes.current().docked) window.dgSessionNotes.close();
      st.htmlFor = '';
      panel.innerHTML = '';
      st.built = '';
    }
  });
  ['dg-sessions', 'dg-acell-roster', 'dg-acell-evidence', 'dg-acell-music', 'dg-acell-seen', 'dg-tapes'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (!st.open) return;
      if (ev === 'dg-sessions') { var s = A.session(); if (s && st.built.indexOf(s.id + '|') !== 0) st.scene = null; }
      soon();
    });
  });
  document.addEventListener('dg-vault', function () { if (st.open && A.session() && !st.ed) soon(); else if (st.open) { var s = A.session(); if (s) drawNotebook(s); } });
  window.addEventListener('resize', function () { if (st.open) placeDice(); if (st.open && clampNotebook()) build(); });

  window.dgAcPlay = { layout: function () { return clone(L); }, build: build, cue: cue, markStart: markStart, openEvidence: evView, arrange: function (on) { st.arrange = !!on; drawTools(); build(); } };
})();
