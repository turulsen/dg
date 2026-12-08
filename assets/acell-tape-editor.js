/* The tape editor on the phone (2026-12-06: "Tape editing on the prep screen
   is very cumbersome and not intuitive"). A tape opens on a screen of its
   own: its name and colour, its tracks (↑ ↓ to reorder, ✕ to take off),
   "+ Add tracks or links" (a sheet: Library to tick, a Link -- SoundCloud,
   YouTube or an audio file -- or an .mp3 Upload into the library and onto
   the tape), the loops under it and its effect pads. Every change saves at
   once (dgTapes.update; a tape in the deck updates the deck). No Play here.

   window.dgTapeEditor.open(tapeId), .close(), .isOpen(). */
(function () {
  'use strict';
  if (window.dgTapeEditor) return;
  function D() { return window.dgTapes; }
  function M() { return window.dgAcellMusic; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  var CSS = '' +
    '.te{ position:fixed; inset:0; z-index:100040; background:var(--surface-sheet); color:var(--ink); display:flex; flex-direction:column; font-family:"Courier Prime",monospace; font-size:14px; }' +
    '.te[hidden]{ display:none; }' +
    '.te-top{ display:flex; align-items:center; gap:10px; background:#2a1c10; color:#f4ead2; padding:10px 12px; padding-top:max(10px, env(safe-area-inset-top)); }' +
    '.te-top button{ font:inherit; font-size:20px; background:none; border:0; color:#f4ead2; padding:2px 6px; cursor:pointer; }' +
    '.te-top .te-tt{ flex:1; min-width:0; } .te-top input{ width:100%; box-sizing:border-box; font:inherit; font-size:16px; font-weight:700; background:transparent; color:#f4ead2; border:0; border-bottom:1px dashed var(--edge-line); padding:2px 0; border-radius:0; }' +
    '.te-top small{ display:block; font-size:10px; letter-spacing:.12em; text-transform:uppercase; color:var(--ink-3); }' +
    '.te-body{ flex:1; overflow:auto; padding:10px 12px 20px; -webkit-overflow-scrolling:touch; }' +
    '.te-cass{ max-width:300px; margin:0 auto 8px; } .te-cass svg{ width:100%; height:auto; display:block; }' +
    '.te-cols{ display:flex; gap:8px; justify-content:center; margin-bottom:6px; } .te-cols button{ width:26px; height:26px; border:2px solid var(--edge-hairline); cursor:pointer; padding:0; border-radius:0; } .te-cols button.on{ outline:2px solid var(--edge-strong); }' +
    '.te-h{ display:flex; justify-content:space-between; align-items:baseline; margin:14px 0 6px; font-size:11px; letter-spacing:.16em; text-transform:uppercase; color:var(--red-ink); border-bottom:1.5px solid #8b1a1a; padding-bottom:3px; } .te-h span{ color:var(--ink-2); letter-spacing:0; text-transform:none; }' +
    '.te-tr{ display:flex; align-items:center; gap:6px; padding:7px 0; border-bottom:1px solid var(--edge-hairline); }' +
    '.te-tr .te-n{ width:20px; color:var(--ink-2); } .te-tr .te-t{ flex:1; min-width:0; } .te-tr .te-t b{ display:block; font-weight:400; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .te-tr .te-t small{ color:var(--ink-2); font-size:11px; }' +
    '.te-tr button{ font:inherit; background:var(--surface-well); border:0; min-width:34px; height:34px; cursor:pointer; color:var(--ink); border-radius:0; } .te-tr button:disabled{ opacity:.3; } .te-tr button.te-x{ color:var(--red-ink); font-weight:700; background:transparent; }' +
    '.te-add{ display:block; width:100%; margin-top:10px; font:inherit; font-weight:700; background:transparent; border:1.5px dashed var(--edge-line); padding:10px; cursor:pointer; color:var(--ink); border-radius:0; }' +
    '.te-chips{ display:flex; flex-wrap:wrap; gap:6px; } .te-chips span, .te-chips button{ font:inherit; font-size:13px; background:var(--surface-card); border:1px solid var(--edge-line); padding:5px 9px; color:var(--ink); border-radius:0; } .te-chips span button{ border:0; background:none; color:var(--red-ink); font-weight:700; padding:0 0 0 8px; cursor:pointer; } .te-chips .te-plus{ border-style:dashed; font-weight:700; cursor:pointer; }' +
    '.te-none{ color:var(--ink-2); font-size:12px; padding:6px 0; }' +
    '.te-foot{ display:flex; justify-content:space-between; align-items:center; padding:10px 12px; padding-bottom:max(10px, env(safe-area-inset-bottom)); background:var(--surface-well); border-top:1px solid var(--edge-line); font-size:12px; color:var(--ink-2); }' +
    '.te-foot button{ font:inherit; background:none; border:0; color:var(--red-ink); cursor:pointer; }' +
    '.te-sheet{ position:absolute; left:0; right:0; bottom:0; top:72px; background:var(--surface-card); border-top:3px solid var(--edge-strong); box-shadow:0 -8px 24px rgba(0,0,0,.35); display:flex; flex-direction:column; }' +
    '.te-sheet[hidden]{ display:none; }' +
    '.te-sh{ display:flex; justify-content:space-between; align-items:center; padding:10px 12px 4px; font-weight:700; } .te-sh button{ font:inherit; background:none; border:0; font-size:18px; cursor:pointer; color:var(--ink); }' +
    '.te-tabs{ display:flex; margin:4px 12px 8px; border:1.5px solid var(--edge-strong); } .te-tabs button{ flex:1; font:inherit; background:var(--surface-card); border:0; padding:8px; cursor:pointer; color:var(--ink); border-radius:0; } .te-tabs button.on{ background:var(--inverse-surface); color:var(--inverse-ink); }' +
    '.te-sb{ flex:1; overflow:auto; padding:0 12px 12px; -webkit-overflow-scrolling:touch; }' +
    '.te-sb input[type=text], .te-sb input[type=url]{ width:100%; box-sizing:border-box; font:inherit; font-size:16px; background:var(--surface-card); border:1px solid var(--edge-line); padding:9px; margin:4px 0 8px; border-radius:0; }' +
    '.te-li{ display:flex; align-items:center; gap:10px; width:100%; text-align:left; font:inherit; background:none; border:0; border-bottom:1px solid var(--edge-hairline); padding:9px 0; cursor:pointer; color:var(--ink); }' +
    '.te-li .te-ck{ width:24px; height:24px; flex:none; border:2px solid var(--edge-strong); display:flex; align-items:center; justify-content:center; font-weight:700; } .te-li.on .te-ck{ background:var(--inverse-surface); color:var(--inverse-ink); }' +
    '.te-li .te-t{ flex:1; min-width:0; } .te-li .te-t small{ display:block; color:var(--ink-2); font-size:11px; }' +
    '.te-btn{ display:block; width:100%; font:inherit; font-weight:700; background:var(--inverse-surface); color:var(--inverse-ink); border:0; padding:11px; margin-top:10px; cursor:pointer; border-radius:0; } .te-btn:disabled{ opacity:.5; }' +
    '.te-msg{ font-size:12px; min-height:16px; } .te-msg.ok{ color:#2f7a4a; } .te-msg.no{ color:var(--red-ink); }' +
    '.te-lab{ font-size:11px; color:var(--ink-2); }';
  var root = null, tapeId = '', sheet = { on: false, tab: 'library', q: '', what: 'tracks' }, unsubs = [];

  function build() {
    if (root) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement('div'); root.className = 'te'; root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Tape');
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    ['dg-tapes', 'dg-acell-music'].forEach(function (ev) { document.addEventListener(ev, function () { if (!root.hidden) draw(); }); });
  }
  function tape() { return D() && D().get(tapeId); }
  function kindOf(url) {
    url = String(url || '');
    if (/soundcloud\.com/i.test(url)) return 'SoundCloud';
    if (/youtube\.com|youtu\.be/i.test(url)) return 'YouTube';
    if (/\.(mp3|m4a|ogg|opus|wav|aac)(\?|#|$)/i.test(url)) return 'audio file';
    return '';
  }
  function save(patch) { var t = tape(); if (!t) return; D().update(t.id, patch); setFoot('Saved'); }
  function setFoot(t) { var f = root.querySelector('[data-te=status]'); if (f) f.textContent = t; }

  function draw() {
    var t = tape();
    if (!t) { close(); return; }
    var op = t.operation_id && D().operation ? D().operation(t.operation_id) : null;
    var m = M();
    var nameInFocus = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-te') === 'name';
    var keepScroll = root.querySelector('.te-body') ? root.querySelector('.te-body').scrollTop : 0;
    var tracksHtml = t.tracks.length ? t.tracks.map(function (x, i) {
      var sub = x.kind === 'link' ? (kindOf(x.ref) || 'link') : 'library';
      if (x.dur) sub += ' · ' + D().fmt(x.dur);
      return '<div class="te-tr" data-i="' + i + '"><span class="te-n">' + (i + 1) + '</span><span class="te-t"><b>' + esc(x.title || x.ref) + '</b><small>' + esc(sub) + '</small></span>' +
        '<button type="button" data-te="up" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" data-te="down" aria-label="Move down"' + (i < t.tracks.length - 1 ? '' : ' disabled') + '>↓</button>' +
        '<button type="button" class="te-x" data-te="rm" aria-label="Take off the tape">✕</button></div>';
    }).join('') : '<div class="te-none">No tracks yet.</div>';
    var lab = function (kind, id) { return m && m.label ? m.label(kind, id) : id; };
    var body = '<div class="te-cass">' + (D().svg ? D().svg(t, {}) : '') + '</div>' +
      '<div class="te-cols">' + (D().COLORS || []).map(function (c) { return '<button type="button" data-te="col" data-c="' + esc(c) + '" style="background:' + esc(c) + '"' + (c === t.color ? ' class="on"' : '') + ' aria-label="Colour"></button>'; }).join('') + '</div>' +
      '<div class="te-h">Tracks <span>' + t.tracks.length + ' · ' + esc(D().fmt(D().runtime(t)) || '0:00') + '</span></div>' + tracksHtml +
      '<button type="button" class="te-add" data-te="add">＋ Add tracks or links</button>' +
      '<div class="te-h">Loops under it</div><div class="te-chips">' + t.loops.map(function (id) { return '<span>' + esc(lab('ambient', id)) + '<button type="button" data-te="lrm" data-id="' + esc(id) + '" aria-label="Take off">✕</button></span>'; }).join('') +
        '<button type="button" class="te-plus" data-te="addloop">＋ Loop</button></div>' +
      '<div class="te-h">Effect pads</div><div class="te-chips">' + t.pads.map(function (id) { return '<span>' + esc(lab('stinger', id)) + '<button type="button" data-te="prm" data-id="' + esc(id) + '" aria-label="Take off">✕</button></span>'; }).join('') +
        '<button type="button" class="te-plus" data-te="addpad">＋ Pad</button></div>';
    if (!root.firstChild) {
      root.innerHTML = '<div class="te-top"><button type="button" data-te="x" aria-label="Back">←</button><div class="te-tt"><input type="text" data-te="name" maxlength="60" aria-label="Tape name"><small data-te="op"></small></div></div>' +
        '<div class="te-body"></div><div class="te-foot"><span data-te="status">Saved as you go</span><button type="button" data-te="del">Delete tape</button></div>' +
        '<div class="te-sheet" hidden></div>';
    }
    if (!nameInFocus) root.querySelector('[data-te=name]').value = t.name || '';
    root.querySelector('[data-te=op]').textContent = op ? 'Operation · ' + op.name : (t.scope === 'cell' ? 'The Cell\'s tape' : 'Tape');
    var bodyEl = root.querySelector('.te-body');
    bodyEl.innerHTML = body; bodyEl.scrollTop = keepScroll;
    drawSheet();
  }

  /* ── The Add sheet ── */
  function drawSheet() {
    var sh = root.querySelector('.te-sheet');
    sh.hidden = !sheet.on;
    if (!sheet.on) { sh.innerHTML = ''; return; }
    var t = tape(), m = M(), q = sheet.q.trim().toLowerCase();
    var hit = function (s) { return !q || String(s || '').toLowerCase().indexOf(q) >= 0; };
    var inner = '';
    if (sheet.what === 'tracks') {
      var tabs = '<div class="te-tabs">' + [['library', 'Library'], ['link', 'Link'], ['upload', 'Upload']].map(function (x) { return '<button type="button" data-te="tab" data-tab="' + x[0] + '"' + (sheet.tab === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>';
      if (sheet.tab === 'library') {
        var lib = (m ? m.tracks() : []).filter(function (x) { return hit(x.title); });
        inner = tabs + '<div class="te-sb"><input type="text" data-te="q" placeholder="Search the library…" value="' + esc(sheet.q) + '">' +
          (lib.length ? lib.map(function (x) {
            var on = t.tracks.some(function (y) { return y.kind === 'track' && y.ref === x.track_id; });
            return '<button type="button" class="te-li' + (on ? ' on' : '') + '" data-te="libt" data-id="' + esc(x.track_id) + '"><span class="te-ck">' + (on ? '✓' : '＋') + '</span><span class="te-t">' + esc(x.title || 'Track') + '<small>' + esc(D().fmt(x.duration) || '') + (on ? ' · on this tape' : '') + '</small></span></button>';
          }).join('') : '<div class="te-none">' + (q ? 'Nothing matches.' : 'The library is empty: upload an .mp3.') + '</div>') +
          '<button type="button" class="te-btn" data-te="done">Done</button></div>';
      } else if (sheet.tab === 'link') {
        inner = tabs + '<div class="te-sb"><span class="te-lab">SoundCloud, YouTube or an .mp3 address</span><input type="url" data-te="lurl" placeholder="https://…" autocomplete="off">' +
          '<span class="te-lab">Title</span><input type="text" data-te="ltitle" maxlength="80" placeholder="What it\'s called on the tape">' +
          '<div class="te-msg" data-te="lmsg"></div><button type="button" class="te-btn" data-te="addlink">Add to the tape</button>' +
          '<p class="te-lab" style="line-height:1.45;margin-top:10px">Paste the share link from the SoundCloud or YouTube app.</p></div>';
      } else {
        inner = tabs + '<div class="te-sb"><span class="te-lab">An .mp3 from this phone goes into the library and onto this tape.</span>' +
          '<input type="file" accept="audio/mpeg,.mp3" data-te="file" style="display:block;margin:10px 0">' +
          '<span class="te-lab">Title</span><input type="text" data-te="utitle" maxlength="80"><div class="te-msg" data-te="umsg"></div>' +
          '<button type="button" class="te-btn" data-te="upload">Upload and add</button></div>';
      }
    } else {
      var loops = sheet.what === 'loops';
      var items = loops ? (m ? m.ambientList() : []) : [];
      if (!loops && m) m.stingerGroups().forEach(function (g) { g.stingers.forEach(function (x) { items.push(x); }); });
      items = items.filter(function (x) { return hit(x.label); });
      var have = loops ? t.loops : t.pads;
      inner = '<div class="te-sb"><input type="text" data-te="q" placeholder="Search…" value="' + esc(sheet.q) + '">' + items.map(function (x) {
        var on = have.indexOf(x.id) >= 0;
        return '<button type="button" class="te-li' + (on ? ' on' : '') + '" data-te="' + (loops ? 'loopt' : 'padt') + '" data-id="' + esc(x.id) + '"><span class="te-ck">' + (on ? '✓' : '＋') + '</span><span class="te-t">' + esc(x.label) + '</span></button>';
      }).join('') + '<button type="button" class="te-btn" data-te="done">Done</button></div>';
    }
    var title = sheet.what === 'tracks' ? 'Add to the tape' : sheet.what === 'loops' ? 'Loops under the tape' : 'Effect pads';
    var qFocus = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-te') === 'q';
    var pos = qFocus ? document.activeElement.selectionStart : 0;
    sh.innerHTML = '<div class="te-sh"><span>' + title + '</span><button type="button" data-te="sx" aria-label="Close">✕</button></div>' + inner;
    if (qFocus) { var qi = sh.querySelector('[data-te=q]'); if (qi) { qi.focus(); try { qi.setSelectionRange(pos, pos); } catch (e) { /* fine */ } } }
  }
  function openSheet(what) { sheet = { on: true, tab: sheet.tab || 'library', q: '', what: what }; drawSheet(); }

  function move(i, d) {
    var t = tape(), a = t.tracks.slice(), j = i + d;
    if (j < 0 || j >= a.length) return;
    var x = a[i]; a[i] = a[j]; a[j] = x;
    save({ tracks: a });
  }
  function toggle(list, id) { return list.indexOf(id) >= 0 ? list.filter(function (x) { return x !== id; }) : list.concat([id]); }

  function onClick(e) {
    var b = e.target.closest('[data-te]');
    if (!b) return;
    var a = b.getAttribute('data-te'), t = tape();
    if (!t) return;
    var row = b.closest('[data-i]'), i = row ? +row.getAttribute('data-i') : -1;
    switch (a) {
      case 'x': close(); return;
      case 'col': save({ color: b.getAttribute('data-c') }); return;
      case 'up': move(i, -1); return;
      case 'down': move(i, 1); return;
      case 'rm': save({ tracks: t.tracks.filter(function (z, k) { return k !== i; }) }); return;
      case 'add': openSheet('tracks'); return;
      case 'addloop': openSheet('loops'); return;
      case 'addpad': openSheet('pads'); return;
      case 'lrm': save({ loops: t.loops.filter(function (x) { return x !== b.getAttribute('data-id'); }) }); return;
      case 'prm': save({ pads: t.pads.filter(function (x) { return x !== b.getAttribute('data-id'); }) }); return;
      case 'sx': case 'done': sheet.on = false; drawSheet(); return;
      case 'tab': sheet.tab = b.getAttribute('data-tab'); sheet.q = ''; drawSheet(); return;
      case 'libt': {
        var id = b.getAttribute('data-id'), lt = (M().tracks() || []).filter(function (x) { return x.track_id === id; })[0];
        var on = t.tracks.some(function (y) { return y.kind === 'track' && y.ref === id; });
        save({ tracks: on ? t.tracks.filter(function (y) { return !(y.kind === 'track' && y.ref === id); }) : t.tracks.concat([{ kind: 'track', ref: id, title: (lt && lt.title) || 'Track', dur: (lt && lt.duration) || 0 }]) });
        return;
      }
      case 'loopt': save({ loops: toggle(t.loops, b.getAttribute('data-id')) }); return;
      case 'padt': save({ pads: toggle(t.pads, b.getAttribute('data-id')) }); return;
      case 'addlink': {
        var u = root.querySelector('[data-te=lurl]').value.trim(), ti = root.querySelector('[data-te=ltitle]').value.trim(), msg = root.querySelector('[data-te=lmsg]');
        if (!/^https?:\/\/\S+$/i.test(u)) { msg.className = 'te-msg no'; msg.textContent = 'That doesn\'t look like a link.'; return; }
        save({ tracks: t.tracks.concat([{ kind: 'link', ref: u, title: ti || u, dur: 0 }]) });
        sheet.on = false; drawSheet();
        return;
      }
      case 'upload': {
        var f = root.querySelector('[data-te=file]'), file = f && f.files && f.files[0], um = root.querySelector('[data-te=umsg]');
        if (!file) { um.className = 'te-msg no'; um.textContent = 'Pick an .mp3 first.'; return; }
        var title = root.querySelector('[data-te=utitle]').value.trim() || file.name.replace(/\.mp3$/i, '');
        var before = {}; (M().tracks() || []).forEach(function (x) { before[x.track_id] = 1; });
        M().upload(file, title);
        b.disabled = true; um.className = 'te-msg'; um.textContent = 'Uploading…';
        // When the new track lands in the library, it goes onto the tape.
        var tries = 0, poll = setInterval(function () {
          tries += 1;
          var fresh = (M().tracks() || []).filter(function (x) { return !before[x.track_id]; })[0];
          var st = M().uploadStatus ? M().uploadStatus() : '';
          if (fresh) {
            clearInterval(poll);
            var cur = tape();
            if (cur) D().update(cur.id, { tracks: cur.tracks.concat([{ kind: 'track', ref: fresh.track_id, title: fresh.title || title, dur: fresh.duration || 0 }]) });
            sheet.on = false; drawSheet(); setFoot('Uploaded and added');
          } else if (/fail|could/i.test(st) || tries > 120) {
            clearInterval(poll); b.disabled = false; um.className = 'te-msg no'; um.textContent = st || 'The upload didn\'t finish.';
          }
        }, 1000);
        return;
      }
      case 'del': {
        var go = window.dgAc && window.dgAc.ask ? window.dgAc.ask('Delete the tape "' + (t.name || 'Tape') + '"? Its tracks stay in the library.', 'Delete it', 'Keep it') : Promise.resolve(window.confirm('Delete this tape?'));
        go.then(function (ok) { if (ok) { D().remove(t.id); close(); } });
        return;
      }
    }
  }
  function onChange(e) {
    if (e.target.getAttribute('data-te') === 'name') { var v = e.target.value.trim(); if (v) save({ name: v }); }
  }
  function onInput(e) {
    var k = e.target.getAttribute('data-te');
    if (k === 'q') { sheet.q = e.target.value; drawSheet(); }
    else if (k === 'lurl') {
      var msg = root.querySelector('[data-te=lmsg]'), u = e.target.value.trim(), kd = kindOf(u);
      msg.className = 'te-msg ' + (kd ? 'ok' : u ? 'no' : '');
      msg.textContent = !u ? '' : kd ? kd + ' ' + (kd === 'audio file' ? 'found.' : 'link found.') : /^https?:\/\//i.test(u) ? 'A link, but not SoundCloud, YouTube or an audio file: it may not play.' : 'That doesn\'t look like a link.';
    }
  }

  function open(id) {
    build();
    tapeId = id; sheet = { on: false, tab: 'library', q: '', what: 'tracks' };
    root.innerHTML = '';
    root.hidden = false;
    draw();
  }
  function close() { if (root) { var n = root.querySelector('[data-te=name]'); if (n && document.activeElement === n) n.blur(); root.hidden = true; } }
  window.dgTapeEditor = { open: open, close: close, isOpen: function () { return !!root && !root.hidden; }, kindOf: kindOf };
})();
