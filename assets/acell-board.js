/* A-Cell's murder board (v3.36.0): Evidence → Board, the Cell's corkboard
   for one operation, live (assets/evidence-board.js draws and syncs it).
   The Handler sees every note, private ones included, can change or
   remove anything, hide a card from the players, lock the board, and
   release evidence straight from the tray. The Cell and operation default
   to the current session's; any earlier operation's board can be opened. */
(function () {
  'use strict';
  var A = window.dgAc;
  var panel = document.getElementById('panel-board');
  if (!A || !panel || window.dgAcBoard) return;
  var esc = A.esc;
  function E() { return window.dgAcellEvidence; }
  var st = { cell: '', op: null, view: null, key: '' };

  (function styles() {
    var s = document.createElement('style');
    s.textContent =
      '#panel-board .acb-hd{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:0 0 10px;font-family:"Courier Prime",monospace;font-size:13px;color:var(--ink-2)}' +
      '#panel-board .acb-hd select{font:13px "Courier Prime",monospace;padding:6px 8px;border:1px solid var(--edge-line);background:var(--surface-card);color:var(--ink);max-width:260px}' +
      '#panel-board .acb-hd b{font:400 18px "Special Elite",monospace;color:var(--ink);margin-right:6px}' +
      '#panel-board .acb-host{height:520px}' +
      'body.acm #panel-board .acb-hd span{display:none}';
    document.head.appendChild(s);
  })();

  function ops(cellId) { return ((E() && E().operations && E().operations()) || []).filter(function (o) { return !cellId || !o.cell_id || o.cell_id === cellId; }); }
  function evidenceFor(cellId, opId) {
    var items = (E() && E().items()) || [];
    return items.filter(function (h) { return (!h.cell_id || h.cell_id === cellId) && (opId ? h.operation_id === opId : !h.operation_id); })
      .map(function (h) { return { id: h.evidence_id, title: h.title, body: h.body, photo: h.photo, released: !!h.released }; });
  }
  // The Cell's evidence from its other operations (and unfiled), to pin up here.
  function othersFor(cellId, opId) {
    var items = (E() && E().items()) || [];
    return items.filter(function (h) { return (!h.cell_id || h.cell_id === cellId) && (opId ? h.operation_id !== opId : !!h.operation_id); })
      .map(function (h) { return { id: h.evidence_id, title: h.title || '', body: h.body || '', photo: h.photo || '', op: h.operation_id || '' }; });
  }
  function names(cellId) { var n = {}; A.members(cellId).forEach(function (a) { n[a.code] = a.name; }); return n; }

  function draw() {
    var s = A.session(), cs = A.cells();
    if (!st.cell) st.cell = (s && s.cell_id) || (cs[0] && cs[0].cell_id) || '';
    if (st.op == null) st.op = (s && s.operation_id) || ((ops(st.cell)[0] || {}).operation_id) || '';
    var os = ops(st.cell);
    panel.innerHTML = '<div class="acb-hd"><b>Board</b><label>Cell <select data-acb="cell">' + cs.map(function (c) { return '<option value="' + esc(c.cell_id) + '"' + (c.cell_id === st.cell ? ' selected' : '') + '>' + esc(c.name || c.cell_id) + '</option>'; }).join('') + '</select></label>' +
      '<label>Operation <select data-acb="op">' + os.map(function (o) { return '<option value="' + esc(o.operation_id) + '"' + (o.operation_id === st.op ? ' selected' : '') + '>' + esc(o.name || o.operation_id) + '</option>'; }).join('') +
      '<option value=""' + (!st.op ? ' selected' : '') + '>No operation</option></select></label><span>The players see it in their notebook\'s Evidences, as Board.</span></div><div class="acb-host"></div>';
    mount();
  }
  // The board fills what's left of the screen under its header (above the
  // phone's tab bar), so its tools and tray stay in view.
  function fit() {
    var host = panel.querySelector('.acb-host');
    if (!host || !host.isConnected) return;
    var acm = document.body.classList.contains('acm');
    var foot = acm ? (parseInt(getComputedStyle(document.body).getPropertyValue('--acm-foot'), 10) || 64) + 52 : 24;   // the phone's + button rises above its tab bar
    var top = host.getBoundingClientRect().top + (window.scrollY || 0);
    host.style.height = Math.max(acm ? 420 : 520, Math.round(window.innerHeight - top - foot)) + 'px';
  }
  window.addEventListener('resize', function () { if (open) fit(); });
  function mount() {
    if (st.view) { st.view.destroy(); st.view = null; }
    fit();
    setTimeout(fit, 60);   // again once the phone's strip has gone in above it
    var host = panel.querySelector('.acb-host');
    if (!host || !st.cell || !window.dgBoard) { if (host) host.innerHTML = '<p>No Cell yet.</p>'; return; }
    st.key = st.cell + '|' + st.op;
    var key = st.key;
    window.dgAcellApi.handler().then(function (f) {
      if (key !== st.key || !host.isConnected) return;
      st.view = window.dgBoard.mount(host, {
        db: f.firestore(), cellId: st.cell, opId: st.op, me: 'handler', handler: true, names: names(st.cell),
        evidence: evidenceFor(st.cell, st.op),
        others: othersFor(st.cell, st.op),
        opName: function (id) { return E() && E().opName ? E().opName(id) : id; },
        photoSrc: E() && E().photoSrc ? function (p, cb) { E().photoSrc(p, cb); } : null,
        // The evidence itself, in the Play desk's viewer (2026-12-08; it
        // used to switch to the Evidence tab's list).
        onOpen: function (id) { if (window.dgAcPlay && window.dgAcPlay.openEvidence) window.dgAcPlay.openEvidence(id); else window.dgAcellTab('evidence'); },
        onRelease: function (id) { return E().release(id, true); }
      });
    }, function (e) { host.innerHTML = '<p>Sign in as the Handler to open the board: ' + esc((e && e.message) || e) + '</p>'; });
  }
  panel.addEventListener('change', function (e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-acb');
    if (k === 'cell') { st.cell = e.target.value; st.op = null; draw(); }
    else if (k === 'op') { st.op = e.target.value; mount(); }
  });
  var open = false;
  document.addEventListener('dg-acell-tab', function (e) {
    var now = e.detail.tab === 'board';
    if (now && !open) { if (E()) E().start(); draw(); }
    if (!now && open && st.view) { st.view.destroy(); st.view = null; }
    open = now;
  });
  // New or changed evidence (a release, a new photo) reaches the board's cards and tray.
  document.addEventListener('dg-acell-evidence', function () { if (open && st.view) st.view.setEvidence(evidenceFor(st.cell, st.op)); });
  // A new session: its Cell and operation, next time the board opens.
  document.addEventListener('dg-sessions', function () { if (!open) { st.cell = ''; st.op = null; } });
  window.dgAcBoard = { draw: draw, state: function () { return st; } };
})();
