/* The murder board (v3.36.0, 2026-12-07; the Handler's mock-up): a Cell's
   corkboard for one operation. Released evidence goes up as photos, red
   threads tie two together, notes are post-its (shared with the Cell) or
   pins (private). The players see it in the notebook's Evidences (Board,
   beside List and Gallery); the Handler in A-Cell's Evidence (Board), live
   and able to change anything.

   Firestore, one document per thing so people working at once never
   overwrite each other (firestore.rules, boards/):
     boards/{cellId}/ops/{opKey}              { locked, hidden: {evidenceId: true} }  Handler
     boards/{cellId}/ops/{opKey}/cards/{evId} { x, y, r, by, at }    anyone in the Cell
     .../threads/{id}                         { a, b, label, by, at } own (Handler: any)
     .../notes/{id}                           { x, y, on, by, text, priv, at } own (Handler: any)
   opKey is the operation's id, or 'none'. by is the Agent's code, or
   'handler'. A private note is read only by its author and the Handler
   (the player's view asks for priv == false, and for its own). Positions
   are in board units (BW x BH), the board scaled to fit its box.

   window.dgBoard.mount(el, opts) -> { destroy(), setEvidence(list) }
     opts.db        a Firestore instance
     opts.cellId, opts.opId ('' for none)
     opts.me        the Agent's code, or 'handler'
     opts.handler   true in A-Cell
     opts.names     { code: 'Name' } for authors
     opts.evidence  [{ id, title, body, photo, released }] this viewer may see, for this Cell and operation
     opts.photoSrc  (photo, cb) -> resolves a stored photo to an address (optional)
     opts.onOpen    (evidenceId) -> open it in the list (optional)
     opts.onRelease (evidenceId) -> Promise, the Handler releasing from the tray
     opts.auth      () -> Promise: signed in as opts.me (run before every write; optional)
     opts.others    [{ id, title, body, photo, op }] evidence from this viewer's other
                    operations that can be pinned up here (optional; v3.37.1)
     opts.opName    (opId) -> the operation's name, for "from <op>" (optional)

   Evidence from another operation (2026-12-08, the Handler's call: pinning
   shares it): its card carries a copy, share { title, body, photo, op },
   so everyone in the Cell sees it here. The rules check the copy against
   the evidence itself and that the one pinning it was given it. */
(function () {
  'use strict';
  if (window.dgBoard) return;
  var BW = 1200, BH = 800, CW = 132, CH = 150, NW = 170;
  var COLORS = ['#2a5fa8', '#2f7a4a', '#8a3aa0', '#b06a10', '#0f7d86', '#a33a6a', '#5a6b1c'];
  var SLIPS = ['#cfe0f5', '#d6ecc9', '#e6d5f3', '#f6dfb8', '#c8ecee', '#f3d1e0', '#e3e9c2'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function hash(s) { var h = 0; String(s || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) | 0; }); return Math.abs(h); }
  function tilt(id) { return ((hash(id) % 7) - 3) * 0.7; }
  function newId(by) { return String(by || 'x').replace(/[^A-Za-z0-9]/g, '').slice(0, 12) + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function plain(t) { return String(t || '').replace(/[#*_>`-]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  (function styles() {
    if (document.getElementById('dg-board-style')) return;
    var st = document.createElement('style');
    st.id = 'dg-board-style';
    st.textContent =
      '.dgb{position:relative;display:flex;flex-direction:column;height:100%;min-height:300px;font-family:"Courier Prime",monospace;color:#2a2418}' +
      '.dgb-scroll{position:relative;flex:1;overflow:auto;background:#7a5634;-webkit-overflow-scrolling:touch}' +
      '.dgb-sizer{position:relative;overflow:hidden;margin:0 auto}' +
      '.dgb-board{position:absolute;left:0;top:0;transform-origin:0 0;background:#b4864f;background-image:radial-gradient(#9a6c38 1px,transparent 1.4px),radial-gradient(#c99a62 1px,transparent 1.6px);background-size:7px 7px,11px 11px;background-position:0 0,3px 5px;touch-action:none;box-shadow:inset 0 0 0 10px #6b4a2a}' +
      '.dgb-board>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}' +
      '.dgb-card{position:absolute;width:' + CW + 'px;background:#fbf8ef;padding:8px 8px 10px;box-shadow:0 6px 12px rgba(0,0,0,.35);cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;transform:rotate(var(--r,0deg))}' +
      '.dgb-card::before{content:"";position:absolute;top:-7px;left:50%;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ff7a6e,#9b1a12);box-shadow:0 2px 3px rgba(0,0,0,.4)}' +
      '.dgb-ph{display:block;width:100%;height:86px;object-fit:cover;background:#2a2418}' +
      '.dgb-txt{display:block;height:86px;overflow:hidden;padding:5px 6px;font:9px/1.45 "Courier Prime",monospace;background:#f6f1e3 repeating-linear-gradient(transparent 0 12px,rgba(70,110,170,.18) 12px 13px);border:1px solid rgba(28,22,8,.14)}' +
      '.dgb-card b{display:block;margin-top:6px;font:400 12.5px/1.2 "Special Elite",monospace}' +
      '.dgb-card.sel{outline:3px solid #f2d98a}' +
      '.dgb-from{display:inline-block;margin-top:4px;padding:1px 5px;background:#23407a;color:#fff;font:9px "Courier Prime",monospace;letter-spacing:.06em;text-transform:uppercase}' +
      '.dgb-tc.add{border-style:dashed;border-color:#e0b060;color:#f2d98a;padding:8px 10px}' +
      '.dgb-pop .dgb-ol{max-height:320px;overflow:auto;margin:6px 0}' +
      '.dgb-pop .dgb-oh{font:10px "Special Elite",monospace;letter-spacing:.14em;text-transform:uppercase;color:#6d5f44;margin:10px 0 3px;border-bottom:1px solid rgba(160,130,70,.35);padding-bottom:3px}' +
      '.dgb-pop .dgb-oi{display:flex;gap:8px;align-items:center;padding:5px 2px;border-bottom:1px dotted rgba(160,130,70,.35)}' +
      '.dgb-pop .dgb-oi img,.dgb-pop .dgb-oi i{width:38px;height:30px;object-fit:cover;flex:none;background:#e9dfbf}' +
      '.dgb-pop .dgb-oi span{flex:1;min-width:0;font-size:12px}' +
      '.dgb-card.hid{opacity:.5;outline:2px dashed #2a2418}' +
      '.dgb-card .dgb-hidtag{position:absolute;right:4px;top:4px;font-size:9px;background:#2a2418;color:#fff;padding:1px 4px}' +
      '.dgb-slip{position:absolute;width:' + NW + 'px;min-height:70px;padding:8px 10px 10px;font:22px/1.02 "Reenie Beanie","Comic Sans MS",cursive;color:#1c1608;box-shadow:0 5px 10px rgba(0,0,0,.3);transform:rotate(var(--r,-1.5deg));cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:none;overflow-wrap:anywhere}' +
      '.dgb-slip small{display:block;margin-top:5px;font:10px "Courier Prime",monospace;opacity:.7}' +
      '.dgb-pin{position:absolute;width:30px;height:34px;margin:-34px 0 0 -15px;border:0;padding:0;background:none;cursor:pointer;touch-action:none}' +
      '.dgb-pin svg{width:30px;height:34px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.45))}' +
      '.dgb-pin i{position:absolute;left:24px;top:-2px;font:normal 9px "Courier Prime",monospace;background:#2a2418;color:#fff;padding:0 4px;border-radius:6px;white-space:nowrap}' +
      '.dgb-tl{position:absolute;transform:translate(-50%,-50%);font:12px "Courier Prime",monospace;background:#fbf8ef;color:#7a1610;padding:1px 7px;border:1px solid #b3241c;border-radius:3px;cursor:pointer;white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis}' +
      '.dgb-tl.empty{opacity:.75}' +
      '.dgb-dock{position:absolute;left:50%;bottom:72px;transform:translateX(-50%);display:flex;gap:4px;padding:5px;border-radius:14px;background:rgba(28,19,12,.92);box-shadow:0 6px 18px rgba(0,0,0,.4);z-index:6}' +
      '.dgb-dock button{min-width:48px;height:42px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:#efe2c2;font:12px "Courier Prime",monospace;cursor:pointer}' +
      '.dgb-dock button.on{background:#b3241c;color:#fff}' +
      '.dgb-dock .dgb-z{min-width:36px;font-size:16px}' +
      '.dgb-hbar{position:absolute;right:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;z-index:6}' +
      '.dgb-hbar button{font:11px "Courier Prime",monospace;padding:7px 10px;border-radius:999px;border:0;background:rgba(28,19,12,.88);color:#efe2c2;cursor:pointer}' +
      '.dgb-hbar button.on{background:#b3241c;color:#fff}' +
      '.dgb-tray{display:flex;gap:8px;align-items:center;overflow-x:auto;padding:8px 10px;min-height:64px;background:#2a1d12;color:#efe2c2}' +
      '.dgb-tray>span{font-size:11px;white-space:nowrap;opacity:.8;flex:none}' +
      '.dgb-tc{flex:none;scroll-snap-align:start;display:flex;gap:6px;align-items:center;max-width:220px;padding:5px 8px 5px 5px;border:1px solid #6b5a3a;border-radius:8px;background:#3a2a1c;color:#efe2c2;font:11px "Courier Prime",monospace;text-align:left;cursor:pointer}' +
      '.dgb-tc img,.dgb-tc .dgb-tcb{width:40px;height:32px;object-fit:cover;flex:none;background:#efe6cc}' +
      '.dgb-tc.un{border-style:dashed;opacity:.8}.dgb-tc em{display:block;font-style:normal;color:#e0b060;font-size:10px}' +
      '.dgb-lock{position:absolute;left:0;right:0;top:0;z-index:5;text-align:center;padding:5px;font-size:12px;background:#2a2418;color:#f2d98a}' +
      '.dgb-pop{position:absolute;z-index:9;width:280px;max-width:calc(100% - 20px);background:#fbf8ef;color:#2a2418;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.45);padding:12px;left:10px;top:10px}' +
      '.dgb-pop h3{font:400 16px "Special Elite",monospace;margin:0 0 4px}' +
      '.dgb-pop .who{font-size:11px;color:#6b5d44;margin-bottom:6px}' +
      '.dgb-pop textarea,.dgb-pop input[type=text]{width:100%;box-sizing:border-box;font:16px "Courier Prime",monospace;border:1px solid #b8a878;border-radius:6px;padding:8px;background:#fff;color:#2a2418}' +
      '.dgb-pop textarea{min-height:80px;resize:vertical}' +
      '.dgb-pop .row{display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap}.dgb-pop .sp{flex:1}' +
      '.dgb-pop .read{font:22px/1.05 "Reenie Beanie",cursive;padding:8px 10px;border-radius:4px}' +
      '.dgb-pop .big{display:block;width:100%;max-height:200px;object-fit:contain;background:#2a2418;margin-bottom:6px}' +
      '.dgb-pop .body{font-size:12px;max-height:120px;overflow:auto;white-space:pre-wrap}' +
      '.dgb-btn{font:12px "Courier Prime",monospace;padding:8px 12px;border-radius:8px;border:1px solid #2a2418;background:transparent;color:#2a2418;cursor:pointer}' +
      '.dgb-btn.k{background:#b3241c;border-color:#b3241c;color:#fff}' +
      '.dgb-tg{display:inline-flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;border:0;background:none;padding:0;color:inherit;font-family:inherit}' +
      '.dgb-tg i{width:34px;height:20px;border-radius:10px;background:#c9b98c;position:relative;display:inline-block}' +
      '.dgb-tg i::after{content:"";position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}' +
      '.dgb-tg.on i{background:#2a2418}.dgb-tg.on i::after{left:16px}' +
      '.dgb-toast{position:absolute;left:12px;top:12px;z-index:8;background:rgba(28,19,12,.92);color:#efe2c2;font-size:12px;padding:6px 10px;border-radius:8px;pointer-events:none}' +
      '.dgb-empty{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);width:min(80%,420px);text-align:center;font:400 18px/1.3 "Special Elite",monospace;color:#3a2410;opacity:.75;pointer-events:none}';
    (document.head || document.documentElement).appendChild(st);
  })();

  function pinSvg(c) { return '<svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1a7 7 0 0 1 7 7c0 5-7 18-7 18S5 13 5 8a7 7 0 0 1 7-7z" fill="' + c + '"/><circle cx="12" cy="8" r="2.6" fill="#fff"/></svg>'; }

  function mount(el, opts) {
    opts = opts || {};
    var db = opts.db, H = !!opts.handler, me = H ? 'handler' : String(opts.me || '');
    var opKey = opts.opId ? String(opts.opId) : 'none';
    var base = db.collection('boards').doc(String(opts.cellId)).collection('ops').doc(opKey);
    var S = { cards: {}, threads: {}, notes: {}, notesB: {}, meta: {}, evidence: opts.evidence || [], tool: 'move', sel: null, pop: null, hidePriv: false, zoom: null, ph: {} };
    var unsubs = [], dragging = null, alive = true, toastT = null;
    var authors = {};
    function author(by) {
      if (by === 'handler') return { name: 'Handler', color: '#b3241c', slip: '#f5d0cb' };
      if (!authors[by]) { var k = hash(by) % COLORS.length; authors[by] = { name: (opts.names && opts.names[by]) || by, color: COLORS[k], slip: SLIPS[k] }; }
      return authors[by];
    }
    function evById(id) {
      var e = S.evidence.filter(function (x) { return x.id === id; })[0];
      if (e) return e;
      var c = S.cards[id];
      if (c && c.share) return { id: id, title: c.share.title, body: c.share.body, photo: c.share.photo, op: c.share.op, released: true, shared: true };
      return null;
    }
    function opLabel(op) { return op ? ((opts.opName && opts.opName(op)) || 'another operation') : 'Unfiled'; }
    function others() { return (opts.others || []).filter(function (e) { return !S.cards[e.id] && !S.evidence.some(function (x) { return x.id === e.id; }); }); }
    function hidden(id) { return !!(S.meta.hidden && S.meta.hidden[id]); }
    function locked() { return !!S.meta.locked && !H; }
    function mine(x) { return H || x.by === me; }
    function allNotes() { var o = {}; Object.keys(S.notes).forEach(function (k) { o[k] = S.notes[k]; }); Object.keys(S.notesB).forEach(function (k) { o[k] = S.notesB[k]; }); return o; }
    function noteSeen(n) { if (H) return !(S.hidePriv && n.priv && n.by !== 'handler'); return !n.priv || n.by === me; }
    function cardSeen(id) { var e = evById(id); return !!e && (H || !hidden(id)); }

    el.innerHTML = '<div class="dgb"><div class="dgb-scroll"><div class="dgb-sizer"><div class="dgb-board" data-b="board"></div></div></div>' +
      (H ? '<div class="dgb-hbar" data-b="hbar"></div>' : '') +
      '<div class="dgb-dock" role="toolbar" aria-label="Board tools">' + [['move', 'Move'], ['thread', 'Thread'], ['note', 'Note']].map(function (t) {
        return '<button type="button" data-tool="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '<button type="button" class="dgb-z" data-zoom="-1" aria-label="Zoom out">−</button><button type="button" class="dgb-z" data-zoom="1" aria-label="Zoom in">+</button></div>' +
      '<div class="dgb-tray" data-b="tray"></div><div data-b="popwrap"></div></div>';
    var root = el.firstChild, scroller = root.querySelector('.dgb-scroll'), board = root.querySelector('[data-b=board]'), trayEl = root.querySelector('[data-b=tray]'), popwrap = root.querySelector('[data-b=popwrap]'), hbar = root.querySelector('[data-b=hbar]');
    board.style.width = BW + 'px'; board.style.height = BH + 'px';

    // Fit the board's width to its box (not smaller than a phone can read); + and − change it.
    function scale() {
      var fit = scroller.clientWidth / BW, min = 0.5;
      var z = S.zoom == null ? Math.max(min, Math.min(1.2, fit)) : S.zoom;
      return z;
    }
    // The board is drawn at its own size and scaled; its box (the sizer) has
    // the scaled size, so the scroll area is right.
    var sizer = root.querySelector('.dgb-sizer');
    function applyScale() {
      var z = scale();
      board.style.transform = 'scale(' + z + ')';
      sizer.style.width = Math.round(BW * z) + 'px'; sizer.style.height = Math.round(BH * z) + 'px';
    }

    function photoOf(e) {
      var p = String((e && e.photo) || '');
      if (!p) return '';
      if (/^(https?:|data:image)/.test(p) && !/drive\.google\.com|docs\.google\.com/.test(p)) return p;
      if (S.ph[p]) return S.ph[p] === 1 ? '' : S.ph[p];
      if (opts.photoSrc) { S.ph[p] = 1; try { opts.photoSrc(p, function (u) { S.ph[p] = u || ''; if (alive) draw(); }); } catch (x) { S.ph[p] = ''; } }
      return '';
    }
    // A PDF shows its first page when A-Cell has made a picture of it (2027-01-01).
    function pdfThumb(e) { return e && e.thumb && e.thumb_of === e.photo && /^https?:/.test(e.thumb) ? e.thumb : ''; }
    function artHtml(e) {
      var src = photoOf(e), th = pdfThumb(e);
      if (th) return '<img class="dgb-ph" src="' + esc(th) + '" alt="" draggable="false">';
      if (src && !/^data:application\/pdf|\.pdf(\?|#|$)/i.test(src)) return '<img class="dgb-ph" src="' + esc(src) + '" alt="" draggable="false">';
      return '<span class="dgb-txt">' + esc(plain(e.body).slice(0, 220) || (e.photo ? 'Attachment' : '')) + '</span>';
    }

    function draw() {
      if (!alive) return;
      applyScale();
      var h = locked() || (H && S.meta.locked) ? '<div class="dgb-lock">' + (H ? 'Locked: the players can look, not change.' : 'The Handler has locked this board.') + '</div>' : '';
      h += '<svg viewBox="0 0 ' + BW + ' ' + BH + '" data-b="thr"></svg>';
      var onIds = Object.keys(S.cards).filter(cardSeen);
      if (!onIds.length && !Object.keys(allNotes()).length) h += '<div class="dgb-empty">' + (S.evidence.length ? 'Pin evidence up from the tray below.' : 'Nothing released for this operation yet.') + '</div>';
      h += onIds.map(function (id) {
        var c = S.cards[id], e = evById(id);
        return '<div class="dgb-card' + (S.sel === id ? ' sel' : '') + (hidden(id) ? ' hid' : '') + '" data-card="' + esc(id) + '" style="left:' + c.x + 'px;top:' + c.y + 'px;--r:' + (c.r || 0) + 'deg">' + artHtml(e) + '<b>' + esc(e.title || 'Untitled') + '</b>' + (e.shared ? '<span class="dgb-from">from ' + esc(opLabel(e.op)) + '</span>' : '') + (hidden(id) ? '<span class="dgb-hidtag">hidden</span>' : '') + '</div>';
      }).join('');
      var tl = [];
      Object.keys(S.threads).forEach(function (k) {
        var t = S.threads[k];
        if (!S.cards[t.a] || !S.cards[t.b] || !cardSeen(t.a) || !cardSeen(t.b)) return;
        tl.push(k);
        h += '<span class="dgb-tl' + (t.label ? '' : ' empty') + '" data-th="' + esc(k) + '" data-thl="' + esc(k) + '">' + esc(t.label || (mine(t) ? '+ label' : '·')) + '</span>';
      });
      var ns = allNotes();
      Object.keys(ns).forEach(function (k) {
        var n = ns[k];
        if (!noteSeen(n)) return;
        var a = author(n.by);
        if (!n.priv) h += '<div class="dgb-slip" data-note="' + esc(k) + '" style="left:' + n.x + 'px;top:' + n.y + 'px;background:' + a.slip + ';--r:' + tilt(k) + 'deg">' + esc(n.text) + '<small>' + esc(n.by === me ? 'you' : a.name) + '</small></div>';
        else h += '<button type="button" class="dgb-pin" data-note="' + esc(k) + '" style="left:' + n.x + 'px;top:' + n.y + 'px" aria-label="Private note by ' + esc(a.name) + '">' + pinSvg(a.color) + '<i>' + esc(n.by === me ? 'private' : 'private · ' + a.name) + '</i></button>';
      });
      board.innerHTML = h;
      drawThreads();
      drawTray();
      Array.prototype.forEach.call(root.querySelectorAll('[data-tool]'), function (b) { b.classList.toggle('on', b.getAttribute('data-tool') === S.tool); });
      if (hbar) hbar.innerHTML = '<button type="button" data-h="priv" class="' + (S.hidePriv ? '' : 'on') + '">Private notes ' + (S.hidePriv ? 'hidden' : 'shown') + '</button><button type="button" data-h="lock" class="' + (S.meta.locked ? 'on' : '') + '">' + (S.meta.locked ? 'Locked' : 'Lock board') + '</button>';
      drawPop();
    }
    function cardCenter(id) { var c = S.cards[id]; return [c.x + CW / 2, c.y + 8]; }
    function drawThreads() {
      var svg = board.querySelector('[data-b=thr]'); if (!svg) return;
      var s = '';
      Object.keys(S.threads).forEach(function (k) {
        var t = S.threads[k];
        if (!S.cards[t.a] || !S.cards[t.b] || !cardSeen(t.a) || !cardSeen(t.b)) return;
        var p = cardCenter(t.a), q = cardCenter(t.b), sag = Math.min(70, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.12);
        var mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2 + sag;
        s += '<path d="M' + p[0] + ' ' + p[1] + ' Q ' + mx + ' ' + (my + sag) + ' ' + q[0] + ' ' + q[1] + '" fill="none" stroke="#b3241c" stroke-width="2.6"/>';
        var lab = board.querySelector('[data-thl="' + k + '"]');
        if (lab) { lab.style.left = mx + 'px'; lab.style.top = (my + sag / 2) + 'px'; }
      });
      svg.innerHTML = s;
    }
    function drawTray() {
      var off = S.evidence.filter(function (e) { return !S.cards[e.id] && (H || e.released !== false); });
      trayEl.innerHTML = '<span>' + (off.length ? 'Not on the board:' : (S.evidence.length ? 'Everything is on the board.' : 'No evidence for this operation yet.')) + '</span>' + off.map(function (e) {
        var src = photoOf(e);
        return '<button type="button" class="dgb-tc' + (e.released === false ? ' un' : '') + '" data-tray="' + esc(e.id) + '">' + (src ? '<img src="' + esc(src) + '" alt="">' : '<span class="dgb-tcb"></span>') + '<span>' + esc(e.title || 'Untitled') + (e.released === false ? '<em>not released · Release</em>' : '') + '</span></button>';
      }).join('') + (others().length ? '<button type="button" class="dgb-tc add" data-others>+ From another operation</button>' : '');
    }

    /* ── Popovers: a note, a thread, a card ── */
    function drawPop() {
      var p = S.pop;
      if (!p) { popwrap.innerHTML = ''; return; }
      var h = '';
      if (p.kind === 'note') {
        var n = p.draft || allNotes()[p.id];
        if (!n) { S.pop = null; popwrap.innerHTML = ''; return; }
        var a = author(n.by), own = mine(n), where = n.on && evById(n.on) ? ' · on ' + (evById(n.on).title || '') : '';
        h = '<h3>' + (p.draft ? 'New note' : n.priv ? 'Private note' : 'Note') + '</h3><div class="who">' + esc((n.by === me ? 'You' : a.name) + where) + '</div>' +
          (own ? '<textarea data-p="text" aria-label="Note" maxlength="1000">' + esc(n.text || '') + '</textarea>'
            : '<div class="read" style="background:' + a.slip + '">' + esc(n.text) + '</div>') +
          '<div class="row">' + (own ? '<button type="button" class="dgb-tg' + (n.priv ? ' on' : '') + '" data-p="priv"><i></i>' + (n.by === 'handler' ? 'Only me' : 'Private') + '</button><span class="sp"></span>' + (p.draft ? '<button type="button" class="dgb-btn" data-p="close">Cancel</button>' : '<button type="button" class="dgb-btn" data-p="ndel">Remove</button>') + '<button type="button" class="dgb-btn k" data-p="nsave">' + (p.draft ? 'Pin it' : 'Save') + '</button>'
            : '<span class="sp"></span><button type="button" class="dgb-btn" data-p="close">Close</button>') + '</div>' +
          (H && n.priv && n.by !== 'handler' ? '<div class="who" style="margin-top:6px">Private to ' + esc(a.name) + ': only they and you see it.</div>' : '') +
          (!H && !own ? '<div class="who" style="margin-top:6px">Only ' + esc(a.name) + ' or the Handler can change or remove it.</div>' : '');
      } else if (p.kind === 'thread') {
        var t = S.threads[p.id];
        if (!t) { S.pop = null; popwrap.innerHTML = ''; return; }
        var ta = author(t.by);
        h = '<h3>Thread</h3><div class="who">tied by ' + esc(t.by === me ? 'you' : ta.name) + '</div>' + (mine(t) ?
          '<input type="text" data-p="label" placeholder="What connects them?" maxlength="80" value="' + esc(t.label || '') + '"><div class="row"><button type="button" class="dgb-btn" data-p="tdel">Cut it</button><span class="sp"></span><button type="button" class="dgb-btn k" data-p="tsave">Save</button></div>'
          : '<p style="margin:4px 0">' + esc(t.label || 'No label.') + '</p><div class="who">Only ' + esc(ta.name) + ' or the Handler can change or cut it.</div><div class="row"><span class="sp"></span><button type="button" class="dgb-btn" data-p="close">Close</button></div>');
      } else if (p.kind === 'others') {
        var list = others(), groups = {}, order = [];
        list.forEach(function (o) { var k = o.op || ''; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(o); });
        h = '<h3>From another operation</h3><div class="who">Evidence ' + (H ? 'from this Cell\'s other operations' : 'you\'ve been given in your other operations') + '. Pinned up here, everyone in the Cell sees it; the original stays where it was filed.</div><div class="dgb-ol">' +
          (order.length ? order.map(function (k) {
            return '<div class="dgb-oh">' + esc(opLabel(k)) + ' · ' + groups[k].length + '</div>' + groups[k].map(function (o) {
              var src = pdfThumb(o) || photoOf(o);
              return '<div class="dgb-oi">' + (src && (pdfThumb(o) || !/\.pdf(\?|#|$)|^data:application\/pdf/i.test(src)) ? '<img src="' + esc(src) + '" alt="">' : '<i></i>') + '<span>' + esc(o.title || 'Untitled') + '</span><button type="button" class="dgb-btn k" data-p="pinother" data-o="' + esc(o.id) + '">Pin up</button></div>';
            }).join('');
          }).join('') : '<p style="margin:4px 0">Nothing from other operations.</p>') +
          '</div><div class="row"><span class="sp"></span><button type="button" class="dgb-btn" data-p="close">Close</button></div>';
      } else if (p.kind === 'card') {
        var e = evById(p.id);
        if (!e) { S.pop = null; popwrap.innerHTML = ''; return; }
        var src = photoOf(e);
        h = '<h3>' + esc(e.title || 'Untitled') + '</h3>' + (src ? '<img class="big" src="' + esc(src) + '" alt="">' : '') + (e.body ? '<div class="body">' + esc(plain(e.body).slice(0, 600)) + '</div>' : '') +
          '<div class="row">' + (opts.onOpen ? '<button type="button" class="dgb-btn" data-p="open">Open evidence</button>' : '') + (src ? '<button type="button" class="dgb-btn" data-p="img">Open image</button>' : '') + '<span class="sp"></span>' +
          (H ? '<button type="button" class="dgb-btn" data-p="hide">' + (hidden(p.id) ? 'Show to players' : 'Hide from players') + '</button><button type="button" class="dgb-btn" data-p="untray">Back to tray</button>' : '') +
          '<button type="button" class="dgb-btn k" data-p="close">Close</button></div>';
      }
      popwrap.innerHTML = '<div class="dgb-pop" role="dialog">' + h + '</div>';
      var box = popwrap.firstChild;
      if (p.at) {
        var r = root.getBoundingClientRect();
        box.style.left = Math.max(10, Math.min(r.width - box.offsetWidth - 10, p.at[0] - r.left + 12)) + 'px';
        box.style.top = Math.max(10, Math.min(r.height - box.offsetHeight - 10, p.at[1] - r.top + 12)) + 'px';
      }
    }
    function toast(t) {
      var x = root.querySelector('.dgb-toast');
      if (!x) { x = document.createElement('div'); x.className = 'dgb-toast'; root.appendChild(x); }
      x.textContent = t; clearTimeout(toastT); toastT = setTimeout(function () { if (x.parentNode) x.parentNode.removeChild(x); }, 2600);
    }
    function blocked() { if (locked()) { toast('The Handler has locked this board.'); return true; } return false; }
    function fail(e) { toast('Not saved: ' + ((e && (e.code || e.message)) || e)); }
    // Every write signs in as this viewer first (2026-12-08). The page's one
    // Firebase sign-in can belong to another Agent by then: Agent Hub signs
    // it in as each Agent on the device's roster while loading their
    // evidence, so the board read fine (same Cell) and every save was
    // refused (permission-denied: by != the signed-in Agent). opts.auth()
    // makes it this viewer again (cheap when it already is); a refusal
    // still gets one fresh sign-in and a second try.
    function save(write) {
      var auth = opts.auth ? function () { return Promise.resolve(opts.auth()); } : function () { return Promise.resolve(); };
      return auth().then(write).catch(function (e) {
        if (!opts.auth || !e || e.code !== 'permission-denied') throw e;
        return auth().then(write);
      }).catch(fail);
    }

    /* ── Writes: local first (snappy), then Firestore ── */
    function putCard(id, c) {
      S.cards[id] = c;
      var d = { x: Math.round(c.x), y: Math.round(c.y), r: c.r || 0, by: me, at: Date.now() };
      // A card from another operation keeps its copy on every move.
      if (c.share) d.share = { title: c.share.title || '', body: c.share.body || '', photo: c.share.photo || '', op: c.share.op || '' };
      return save(function () { return base.collection('cards').doc(id).set(d); });
    }
    // A player's own notes arrive by the "by me" listener (notesB), shared
    // ones by the "not private" one (notes); the Handler's one listener has all.
    function putNote(id, n) {
      if (H) S.notes[id] = n;
      else { S.notesB[id] = n; if (n.priv) delete S.notes[id]; else S.notes[id] = n; }
      return save(function () { return base.collection('notes').doc(id).set({ x: Math.round(n.x), y: Math.round(n.y), on: n.on || '', by: n.by, text: String(n.text || '').slice(0, 1000), priv: !!n.priv, at: Date.now() }); }); }
    function putThread(id, t) { S.threads[id] = t; return save(function () { return base.collection('threads').doc(id).set({ a: t.a, b: t.b, label: String(t.label || '').slice(0, 80), by: t.by, at: Date.now() }); }); }
    function putMeta(patch) { S.meta = Object.assign({}, S.meta, patch); return save(function () { return base.set(patch, { merge: true }); }); }

    /* ── Pointer: drag, tap ── */
    function boardPt(e) { var r = board.getBoundingClientRect(), z = scale(); return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }
    board.addEventListener('pointerdown', function (e) {
      var c = e.target.closest('[data-card]'), n = e.target.closest('[data-note]');
      if (S.tool !== 'move' || (!c && !n)) return;
      var p = boardPt(e), id, obj;
      if (c) { id = c.getAttribute('data-card'); obj = S.cards[id]; }
      else { id = n.getAttribute('data-note'); obj = allNotes()[id]; if (!obj || !mine(obj)) return; }
      if (!obj) return;
      dragging = { kind: c ? 'card' : 'note', id: id, el: c || n, dx: p[0] - obj.x, dy: p[1] - obj.y, moved: false, sent: 0, x0: e.clientX, y0: e.clientY };
      try { (c || n).setPointerCapture(e.pointerId); } catch (x) { /* old Safari */ }
    });
    board.addEventListener('pointermove', function (e) {
      var d = dragging;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      if (!d.moved && blocked()) { dragging = null; return; }
      d.moved = true;
      var p = boardPt(e), w = d.kind === 'card' ? CW : NW;
      var x = Math.max(0, Math.min(BW - w, p[0] - d.dx)), y = Math.max(0, Math.min(BH - 60, p[1] - d.dy));
      var obj = d.kind === 'card' ? S.cards[d.id] : allNotes()[d.id];
      obj.x = x; obj.y = y;
      d.el.style.left = x + 'px'; d.el.style.top = y + 'px';
      if (d.kind === 'card') drawThreads();
      // Others see it move: a write every 150 ms while dragging.
      var now = Date.now();
      if (now - d.sent > 150) { d.sent = now; if (d.kind === 'card') putCard(d.id, obj); }
    });
    function endDrag() {
      var d = dragging;
      dragging = null;
      if (!d || !d.moved) return d;
      if (d.kind === 'card') putCard(d.id, S.cards[d.id]); else putNote(d.id, allNotes()[d.id]);
      d.done = true;
      return d;
    }
    var lastDrag = null;
    board.addEventListener('pointerup', function () { lastDrag = endDrag(); });
    board.addEventListener('pointercancel', function () { lastDrag = endDrag(); });

    // Up on the board in the middle of what's in view, a little apart from the last.
    function pinUp(id, share) {
      var n = Object.keys(S.cards).length;
      var sl = scroller.scrollLeft / scale(), stp = scroller.scrollTop / scale(), vw = scroller.clientWidth / scale(), vh = scroller.clientHeight / scale();
      var x = Math.max(10, Math.min(BW - CW - 10, sl + vw / 2 - CW / 2 + ((n % 5) - 2) * 26)), y = Math.max(20, Math.min(BH - CH - 20, stp + vh / 2 - CH / 2 + ((n % 3) - 1) * 26));
      var c = { x: x, y: y, r: Number(tilt(id).toFixed(1)), by: me };
      if (share) c.share = share;
      putCard(id, c); draw();
    }
    root.addEventListener('click', function (e) {
      var t = e.target;
      var tool = t.closest('[data-tool]'); if (tool) { S.tool = tool.getAttribute('data-tool'); S.sel = null; S.pop = null; draw(); if (S.tool !== 'move') toast(S.tool === 'thread' ? 'Tap a card, then the card to tie it to.' : 'Tap the board or a card to pin a note.'); return; }
      var zb = t.closest('[data-zoom]'); if (zb) { S.zoom = Math.max(0.35, Math.min(1.6, scale() * (zb.getAttribute('data-zoom') === '1' ? 1.25 : 0.8))); applyScale(); return; }
      var hb = t.closest('[data-h]');
      if (hb) { if (hb.getAttribute('data-h') === 'priv') { S.hidePriv = !S.hidePriv; draw(); } else putMeta({ locked: !S.meta.locked }).then(draw); draw(); return; }
      if (t.closest('[data-others]')) { if (blocked()) return; S.pop = { kind: 'others' }; drawPop(); return; }
      var tr = t.closest('[data-tray]');
      if (tr) {
        if (blocked()) return;
        var ev = evById(tr.getAttribute('data-tray'));
        if (!ev) return;
        var place = function () { pinUp(ev.id, null); };
        if (ev.released === false) {
          if (!H || !opts.onRelease) return;
          Promise.resolve(opts.onRelease(ev.id)).then(function () { ev.released = true; toast('Released: ' + (ev.title || '')); place(); }, fail);
        } else place();
        return;
      }
      var pa = t.closest('[data-p]');
      if (pa) { popAction(pa.getAttribute('data-p'), pa); return; }
      if (t.closest('.dgb-pop')) return;
      if (!t.closest('[data-b=board]')) return;
      if (lastDrag && lastDrag.done) { lastDrag = null; return; }
      lastDrag = null;
      var th = t.closest('[data-th]'); if (th) { S.pop = { kind: 'thread', id: th.getAttribute('data-th'), at: [e.clientX, e.clientY] }; drawPop(); return; }
      var note = t.closest('[data-note]'); if (note) { S.pop = { kind: 'note', id: note.getAttribute('data-note'), at: [e.clientX, e.clientY] }; drawPop(); return; }
      if (S.pop) { S.pop = null; drawPop(); return; }
      var card = t.closest('[data-card]');
      if (S.tool === 'thread') {
        if (!card) return;
        if (blocked()) return;
        var id = card.getAttribute('data-card');
        if (!S.sel) { S.sel = id; draw(); toast('Now tap the card to tie it to.'); return; }
        if (S.sel !== id) {
          var tid = newId(me);
          putThread(tid, { a: S.sel, b: id, label: '', by: me });
          S.sel = null; S.pop = { kind: 'thread', id: tid, at: [e.clientX, e.clientY] }; draw();
          setTimeout(function () { var i = popwrap.querySelector('input'); if (i) i.focus(); }, 30);
          return;
        }
        S.sel = null; draw(); return;
      }
      if (S.tool === 'note') {
        if (blocked()) return;
        var pt = boardPt(e);
        S.pop = { kind: 'note', draft: { x: Math.min(BW - NW, pt[0]), y: Math.min(BH - 70, pt[1]), on: card ? card.getAttribute('data-card') : '', by: me, text: '', priv: false }, at: [e.clientX, e.clientY] };
        drawPop();
        setTimeout(function () { var ta = popwrap.querySelector('textarea'); if (ta) ta.focus(); }, 30);
        return;
      }
      if (card) { S.pop = { kind: 'card', id: card.getAttribute('data-card'), at: [e.clientX, e.clientY] }; drawPop(); }
    });
    function popAction(a, btn) {
      var p = S.pop; if (!p) return;
      var ta = popwrap.querySelector('[data-p=text]');
      if (a === 'close') { S.pop = null; drawPop(); return; }
      if (a === 'pinother') {
        if (blocked()) return;
        var oid = btn && btn.getAttribute('data-o'), o = (opts.others || []).filter(function (x) { return x.id === oid; })[0];
        if (!o) return;
        S.pop = null;
        pinUp(o.id, { title: o.title || '', body: o.body || '', photo: o.photo || '', op: o.op || '' });
        toast('Pinned up from ' + opLabel(o.op) + ': everyone in the Cell sees it.');
        return;
      }
      if (p.kind === 'note') {
        var n = p.draft || allNotes()[p.id];
        if (ta) n.text = ta.value;
        if (a === 'priv') { n.priv = !n.priv; if (!p.draft) putNote(p.id, n).then(draw); drawPop(); return; }
        if (a === 'nsave') {
          if (blocked()) return;
          if (!String(n.text || '').trim()) { toast('Write something first.'); return; }
          var id = p.draft ? newId(me) : p.id;
          putNote(id, n); S.pop = null; draw(); return;
        }
        if (a === 'ndel') { if (blocked()) return; delete S.notes[p.id]; delete S.notesB[p.id]; save(function () { return base.collection('notes').doc(p.id).delete(); }); S.pop = null; draw(); return; }
      }
      if (p.kind === 'thread') {
        var t = S.threads[p.id];
        if (a === 'tsave') { if (blocked()) return; t.label = (popwrap.querySelector('[data-p=label]') || {}).value || ''; putThread(p.id, t); S.pop = null; draw(); return; }
        if (a === 'tdel') { if (blocked()) return; delete S.threads[p.id]; save(function () { return base.collection('threads').doc(p.id).delete(); }); S.pop = null; draw(); return; }
      }
      if (p.kind === 'card') {
        if (a === 'open' && opts.onOpen) { var id2 = p.id; S.pop = null; drawPop(); opts.onOpen(id2); return; }
        // The photo full-screen, with its own zoom (assets/evidence-viewer.js);
        // a PDF opens in the browser's own viewer (2026-12-08).
        if (a === 'img') {
          var ie = evById(p.id), isrc = photoOf(ie), V = window.dgEvidenceViewer;
          if (!isrc) return;
          if (V && V.isPdf(isrc)) { window.open(V.pdfHref(isrc), '_blank', 'noopener'); return; }
          if (V) V.open(isrc, (ie && ie.title) || 'Evidence'); else window.open(isrc, '_blank', 'noopener');
          return;
        }
        if (a === 'hide') { var hd = Object.assign({}, S.meta.hidden || {}); if (hd[p.id]) delete hd[p.id]; else hd[p.id] = true; S.meta.hidden = hd; save(function () { return base.set({ hidden: hd }, { merge: true }); }); draw(); return; }
        if (a === 'untray') { delete S.cards[p.id]; save(function () { return base.collection('cards').doc(p.id).delete(); }); S.pop = null; draw(); return; }
      }
    }

    /* ── Live: every change anyone makes ── */
    function listen(q, into, keyFn) {
      unsubs.push(q.onSnapshot(function (snap) {
        var next = {};
        snap.forEach(function (d) { next[d.id] = Object.assign({}, d.data()); });
        // what's under a finger stays where the finger has it
        if (dragging && into === 'cards' && next[dragging.id]) { next[dragging.id].x = S.cards[dragging.id].x; next[dragging.id].y = S.cards[dragging.id].y; }
        S[into] = next;
        if (keyFn) keyFn();
        if (!dragging) draw();
      }, function (err) { toast('The board could not be read: ' + ((err && (err.code || err.message)) || err)); }));
    }
    listen(base.collection('cards'), 'cards');
    listen(base.collection('threads'), 'threads');
    if (H) listen(base.collection('notes'), 'notes');
    else { listen(base.collection('notes').where('priv', '==', false), 'notes'); listen(base.collection('notes').where('by', '==', me), 'notesB'); }
    unsubs.push(base.onSnapshot(function (d) { S.meta = (d && d.exists && d.data()) || {}; if (!dragging) draw(); }, function () { /* no meta yet is fine */ }));

    var ro = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(function () { if (alive) applyScale(); }); ro.observe(scroller); }
    draw();
    return {
      destroy: function () { alive = false; unsubs.forEach(function (u) { try { u(); } catch (x) { /* gone */ } }); if (ro) ro.disconnect(); el.innerHTML = ''; },
      setEvidence: function (list) { S.evidence = list || []; draw(); },
      state: function () { return S; }
    };
  }
  window.dgBoard = { mount: mount, BW: BW, BH: BH };
})();
