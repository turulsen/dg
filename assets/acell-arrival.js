/* The Arrival, the Handler's side (2026-12-25): A-Cell's top bar
   "Arrival" button (More on a phone) opens this panel. Pick the Cell, then
   Start the countdown (2:00:00), Pause / Resume it, move it (−10m, −1m,
   +1m, +10m, or set an exact time) and Turn it off at any time. The Yellow
   Sign and the King's two photos are uploaded here: into Storage under
   mats/{cellId}/ (Handler writes, the Cell's players read -- the scenario's
   art never goes into the repo). The sign's strokes are lifted off its
   paper as it's uploaded, so it glows gold on the players' screens.

   Everything is written to cells/{cellId}.arrival (see assets/arrival.js,
   which draws it on the players' screens; Preview draws it here). */
(function () {
  'use strict';
  if (window.dgAcellArrival) return;
  var A = function () { return window.dgAcellApi; };
  var panel = null, cells = [], pick = '', unsub = null, tick = 0, previewing = false, busy = '', asIs = false;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fbP() { return A().handler(); }
  function cell() { return cells.filter(function (c) { return c.id === pick; })[0] || null; }
  function arr() { var c = cell(); return (c && c.arrival) || null; }
  function loadOverlay() {
    if (window.dgArrival) return Promise.resolve(window.dgArrival);
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = 'assets/arrival.js';
      s.onload = function () { res(window.dgArrival); }; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function save(next) {
    var id = pick; if (!id) return Promise.resolve();
    next.updated_at = Date.now();
    busy = 'Saving…'; render();
    return fbP().then(function (F) { return F.firestore().collection('cells').doc(id).update({ arrival: next }); })
      .then(function () { busy = ''; render(); }, function (e) { busy = 'Could not save: ' + ((e && e.message) || e); render(); });
  }
  // The pictures are uploaded once: a Cell without its own (a test Cell,
  // say) borrows the ones another Cell has.
  function anyImages() {
    var src = cells.filter(function (x) { return x.arrival && (x.arrival.sign || (x.arrival.kings || []).some(Boolean)); })[0];
    return src ? src.arrival : {};
  }
  function base() {
    var a = arr() || {}, o = anyImages(), k = (a.kings || []).filter(Boolean).length ? a.kings : (o.kings || ['', '']);
    var sign = a.sign || o.sign || '', raw = a.sign ? !!a.sign_raw : !!o.sign_raw;
    return { on: !!a.on, paused: !!a.paused, ends_at: a.ends_at || 0, left: a.left || 0, total: a.total || 7200, sign: sign, sign_raw: raw, kings: [k[0] || '', k[1] || ''] };
  }
  function secsLeft(a) { return window.dgArrival ? window.dgArrival.left(a) : Math.max(0, a.paused ? a.left : (a.ends_at - Date.now()) / 1000); }
  function fmt(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 3600) + ':' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }

  function start() { var a = base(); a.on = true; a.paused = false; a.total = 7200; a.ends_at = Date.now() + 7200 * 1000; a.left = 0; save(a); }
  function pause() { var a = base(); if (!a.on || a.paused) return; a.left = secsLeft(a); a.paused = true; save(a); }
  function resume() { var a = base(); if (!a.on || !a.paused) return; a.ends_at = Date.now() + a.left * 1000; a.paused = false; save(a); }
  function off() { var a = base(); a.on = false; a.paused = false; save(a); }
  function setLeft(s) {
    var a = base(); s = Math.max(0, Math.min(a.total, s));
    if (a.paused || !a.on) { a.left = s; a.paused = true; } else a.ends_at = Date.now() + s * 1000;
    if (!a.on) { a.on = true; }   // setting a time on an Arrival that's off turns it on, paused there
    save(a);
  }
  function nudge(d) { var a = base(); if (!a.on) return; setLeft(secsLeft(a) + d); }
  function parseTime(v) {
    var m = String(v || '').trim().match(/^(\d+)(?::(\d{1,2}))?(?::(\d{1,2}))?$/);
    if (!m) return null;
    return m[3] != null ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : m[2] != null ? (+m[1]) * 3600 + (+m[2]) * 60 : (+m[1]) * 60;
  }

  // The Yellow Sign off its paper: dark, coloured strokes become gold on
  // transparent; the paper, its edge and the drop shadow around it go.
  function liftSign(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), u = URL.createObjectURL(file);
      // Never left hanging: an error inside (a canvas this phone won't
      // make, say) or 15 s without an answer fails the lift.
      var giveUp = setTimeout(function () { rej(new Error('lifting the sign took too long')); }, 15000);
      img.onload = function () { try { lift(); } catch (e) { clearTimeout(giveUp); URL.revokeObjectURL(u); rej(e); } };
      function lift() {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, 1400 / Math.max(w, h));
        w = Math.round(w * k); h = Math.round(h * k);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, w, h);
        var d = cx.getImageData(0, 0, w, h), p = d.data, lums = [], x0 = w, y0 = h, x1 = 0, y1 = 0;
        for (var i = 0; i < p.length; i += 4) {
          if (p[i + 3] > 240) {
            lums.push(.3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]);
            var px = (i / 4) % w, py = (i / 4 / w) | 0;
            if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
          }
        }
        lums.sort(function (a, b) { return a - b; });
        var paper = lums[(lums.length * .7) | 0] || 220, orig = new Uint8ClampedArray(p);
        // Darker than the paper: strict (its edge and shadow left out), then looser.
        // Then a light sign on a dark ground (a yellow sign on black, say),
        // against the ground's middle brightness.
        var ground = lums[(lums.length * .5) | 0] || 0;
        var passes = [[.07, 45, 'dark'], [.02, 25, 'dark'], [.04, 45, 'light'], [.02, 25, 'light']], pass = 0, mx, my, gap, bx0, by0, bx1, by1, inked;
        function run() {
          p.set(orig);
          mx = (x1 - x0) * passes[pass][0]; my = (y1 - y0) * passes[pass][0]; gap = passes[pass][1];
          bx0 = w; by0 = h; bx1 = 0; by1 = 0; inked = 0;
        for (var j = 0; j < p.length; j += 4) {
          var r = p[j], g = p[j + 1], b = p[j + 2], a = p[j + 3], lum = .3 * r + .59 * g + .11 * b;
          var qx = (j / 4) % w, qy = (j / 4 / w) | 0;
          var inside = qx > x0 + mx && qx < x1 - mx && qy > y0 + my && qy < y1 - my;
          var by = passes[pass][2] === 'light' ? lum - ground : paper - lum;
          var ink = a > 240 && inside && by > gap;
          if (ink) {
            inked++;
            p[j] = 240; p[j + 1] = 186; p[j + 2] = 0; p[j + 3] = Math.min(255, (by - gap) * 3.2) | 0;
            if (qx < bx0) bx0 = qx; if (qx > bx1) bx1 = qx; if (qy < by0) by0 = qy; if (qy > by1) by1 = qy;
          } else p[j + 3] = 0;
        }
        }
        // A sign is one solid mark: not nothing, not specks scattered over
        // the whole picture (a texture), not most of the picture (a photo).
        function looksLikeASign() {
          var bw = bx1 - bx0, bh = by1 - by0, area = bw * bh, whole = (x1 - x0) * (y1 - y0);
          return bw > 8 && bh > 8 && area < whole * .68 && inked / area > .05;   // a sign: ~55% of its paper; a photo fills the lot (~74%)
        }
        for (; pass < passes.length; pass++) { run(); if (looksLikeASign()) break; }
        URL.revokeObjectURL(u);
        if (pass >= passes.length) { clearTimeout(giveUp); rej(new Error('no sign stood out from its background')); return; }
        cx.putImageData(d, 0, 0);
        var out = document.createElement('canvas'); out.width = bx1 - bx0 + 1; out.height = by1 - by0 + 1;
        out.getContext('2d').drawImage(cv, bx0, by0, out.width, out.height, 0, 0, out.width, out.height);
        out.toBlob(function (bl) { clearTimeout(giveUp); bl ? res(bl) : rej(new Error('could not draw the sign')); }, 'image/png');
      }
      img.onerror = function () { clearTimeout(giveUp); URL.revokeObjectURL(u); rej(new Error('this browser could not open that image (try a PNG or JPEG)')); };
      img.src = u;
    });
  }
  function upload(kind, file) {
    var id = pick; if (!id || !file) return;
    busy = 'Uploading…'; render();
    var NAMES = { sign: 'the Yellow Sign', king1: 'the King, photo 1', king2: 'the King, photo 2' }, note = '';
    // The sign is lifted off its paper; if that can't be done here, it
    // goes up as it is rather than not at all.
    var blobP = kind === 'sign' && !asIs ? liftSign(file).then(function (b) { return { blob: b, lifted: true }; }, function (e) {
      console.warn('arrival: sign not lifted', e);
      note = ' (as it is: ' + ((e && e.message) || e) + ')';
      return { blob: file, lifted: false };
    }) : Promise.resolve({ blob: file });
    if (kind === 'sign' && asIs) note = ' (as it is)';
    var lifted = false;
    blobP.then(function (r) {
      var blob = r.blob; lifted = !!r.lifted;
      var ext = r.lifted ? 'png' : ((file.name.match(/\.(\w+)$/) || [])[1] || 'jpg').toLowerCase();
      return fbP().then(function (F) {
        return F.storage().ref('mats/' + id + '/arrival-' + kind + '-' + Date.now() + '.' + ext).put(blob, { contentType: blob.type || file.type || 'image/' + ext })
          .then(function (snap) { return snap.ref.getDownloadURL(); });
      });
    }).then(function (url) {
      var a = base();
      if (kind === 'sign') { a.sign = url; a.sign_raw = !lifted; } else a.kings[kind === 'king2' ? 1 : 0] = url;
      return save(a).then(function () { if (!busy) { busy = 'Uploaded ' + NAMES[kind] + note + '.'; render(); } });
    }).catch(function (e) { console.error('arrival upload', e); busy = 'Could not upload ' + NAMES[kind] + ': ' + ((e && (e.code || e.message)) || e); render(); });
  }

  var CSS = [
    '.arv{position:fixed;right:16px;top:64px;z-index:2147483100;width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 80px);overflow:auto;',
    '  background:var(--surface-card);color:var(--ink);border:1px solid var(--edge-strong);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.35);padding:14px 16px;font:14px/1.4 "Courier Prime","Courier New",monospace}',
    '.arv h2{margin:0 0 10px;font:700 13px/1.2 "Courier Prime",monospace;letter-spacing:.16em;text-transform:uppercase;color:var(--red-ink);display:flex;justify-content:space-between;align-items:center}',
    '.arv h2 button{background:none;border:0;color:var(--ink-3);font-size:18px;cursor:pointer}',
    '.arv select,.arv input[type=text]{font:inherit;padding:6px 8px;border:1px solid var(--edge-line);border-radius:4px;background:var(--surface-paper);color:var(--ink);width:100%;box-sizing:border-box}',
    '.arv .arv-row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
    '.arv button.b{font:inherit;font-size:13px;padding:6px 10px;border:1px solid var(--edge-strong);border-radius:4px;background:var(--surface-paper);color:var(--ink);cursor:pointer}',
    '.arv button.b.red{background:var(--red-action);border-color:var(--red-action);color:var(--surface-card)}',
    '.arv button.b:disabled{opacity:.45;cursor:default}',
    '.arv .arv-clock{font:700 38px/1 "Courier New",monospace;color:var(--red-ink);letter-spacing:.04em;margin:6px 0 2px}',
    '.arv .arv-k{color:var(--ink-3);font-size:12px}',
    '.arv .arv-img{display:flex;align-items:center;gap:8px;margin:6px 0}',
    '.arv .arv-img .th{width:44px;height:44px;border:1px solid var(--edge-line);border-radius:4px;background:var(--surface-well) center/contain no-repeat;flex:none}',
    '.arv .arv-img .th.dark{background-color:var(--walnut-night)}',
    '.arv .arv-img label{flex:1}',
    '.arv .arv-img input{display:none}',
    '.arv hr{border:0;border-top:1px solid var(--rule);margin:12px 0}'
  ].join('\n');

  function render() {
    if (!panel) return;
    var c = cell(), a = c && c.arrival, on = !!(a && a.on), paused = !!(a && a.paused);
    var s = on ? secsLeft(a) : 7200;
    var status = !c ? 'Pick a Cell.' : !on ? 'Off.' : s <= 0 ? 'Arrived: the King is on their screens.' : paused ? 'Paused.' : 'Running.';
    var opts = cells.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === pick ? ' selected' : '') + '>' + esc(x.name || x.id) + (x.arrival && x.arrival.on ? ' · on' : '') + '</option>'; }).join('');
    function img(kind, label, url) {
      return '<div class="arv-img"><span class="th' + (kind === 'sign' ? ' dark' : '') + '" style="background-image:' + (url ? 'url(&quot;' + esc(url) + '&quot;)' : 'none') + '"></span>' +
        '<label><button type="button" class="b" data-arv-up="' + kind + '"' + (c ? '' : ' disabled') + '>' + (url ? 'Replace ' : 'Upload ') + esc(label) + '</button>' +
        '<input type="file" accept="image/*" data-arv-file="' + kind + '"></label></div>';
    }
    var shown = c ? base() : { kings: [] }, k = shown.kings;
    panel.innerHTML = '<h2>The Arrival<button type="button" data-arv="close" aria-label="Close">×</button></h2>' +
      '<select data-arv-cell aria-label="Cell">' + (pick ? '' : '<option value="">Choose the Cell…</option>') + opts + '</select>' +
      '<div class="arv-clock" data-arv-clock>' + esc(fmt(s)) + '</div><div class="arv-k">' + esc(busy || status) + '</div>' +
      '<div class="arv-row">' +
        (!on ? '<button type="button" class="b red" data-arv="start"' + (c ? '' : ' disabled') + '>Start 2:00:00</button>'
          : (paused ? '<button type="button" class="b red" data-arv="resume">Resume</button>' : '<button type="button" class="b" data-arv="pause">Pause</button>') +
            '<button type="button" class="b" data-arv="off">Turn off</button>') +
        '<button type="button" class="b" data-arv="preview"' + (c ? '' : ' disabled') + '>' + (previewing ? 'Stop preview' : 'Preview here') + '</button>' +
      '</div>' +
      '<div class="arv-row">' + [[-600, '−10m'], [-60, '−1m'], [60, '+1m'], [600, '+10m']].map(function (n) {
        return '<button type="button" class="b" data-arv-nudge="' + n[0] + '"' + (on ? '' : ' disabled') + '>' + n[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="arv-row"><input type="text" data-arv-set placeholder="Set the time left, e.g. 0:45 or 1:30:00" aria-label="Time left" style="flex:1;width:auto">' +
        '<button type="button" class="b" data-arv="set"' + (c ? '' : ' disabled') + '>Set</button></div>' +
      '<div class="arv-k">Setting a time while it\'s off turns it on, paused there. Set 0 to bring the King now.</div>' +
      '<hr><div class="arv-k">What the players see (kept with the app\'s uploads, not in the repo)</div>' +
      img('sign', 'the Yellow Sign', shown.sign) +
      '<label class="arv-k" style="display:flex;gap:6px;align-items:center;margin:-2px 0 6px 52px"><input type="checkbox" data-arv-asis' + (asIs ? ' checked' : '') + '> Upload the sign as it is (don\'t lift it off its paper)</label>' + img('king1', 'the King, photo 1', k[0]) + img('king2', 'the King, photo 2', k[1]);
  }
  // Preview here: what this Cell's players see now (or the start, when it's off).
  function previewState() {
    var a = base();
    if (!a.on) { a.paused = true; a.left = Math.round(a.total * .3); }   // off: a late stage, sign and all
    a.on = true;
    return a;
  }
  function onClick(e) {
    var b = e.target.closest('[data-arv],[data-arv-nudge],[data-arv-up]');
    if (!b || !panel.contains(b)) return;
    if (b.dataset.arvNudge) { nudge(+b.dataset.arvNudge); return; }
    if (b.dataset.arvUp) { var f = panel.querySelector('[data-arv-file="' + b.dataset.arvUp + '"]'); if (f) f.click(); return; }
    switch (b.dataset.arv) {
      case 'close': close(); return;
      case 'start': start(); return;
      case 'pause': pause(); return;
      case 'resume': resume(); return;
      case 'off': off(); return;
      case 'set': {
        var v = parseTime(panel.querySelector('[data-arv-set]').value);
        if (v == null) { busy = 'Write the time as h:mm (1:30), h:mm:ss, or minutes (45).'; render(); return; }
        setLeft(v); return;
      }
      case 'preview':
        previewing = !previewing;
        loadOverlay().then(function (O) { if (previewing) O.show(previewState()); else O.hide(); });
        render(); return;
    }
  }
  function onChange(e) {
    var t = e.target;
    if (t.matches('[data-arv-cell]')) { pick = t.value; try { localStorage.setItem('dg_arrival_cell', pick); } catch (x) { /* fine */ } render(); return; }
    if (t.matches('[data-arv-asis]')) { asIs = t.checked; return; }
    if (t.matches('[data-arv-file]')) { upload(t.dataset.arvFile, t.files && t.files[0]); t.value = ''; }
  }
  function open() {
    if (panel) { close(); return; }
    if (!document.getElementById('arv-css')) { var st = document.createElement('style'); st.id = 'arv-css'; st.textContent = CSS; document.head.appendChild(st); }
    panel = document.createElement('div'); panel.className = 'arv'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'The Arrival');
    document.body.appendChild(panel);
    panel.addEventListener('click', onClick); panel.addEventListener('change', onChange);
    try { pick = localStorage.getItem('dg_arrival_cell') || ''; } catch (x) { pick = ''; }
    render();
    loadOverlay().catch(function () {});
    fbP().then(function (F) {
      unsub = F.firestore().collection('cells').onSnapshot(function (snap) {
        cells = [];
        snap.forEach(function (d) { var x = d.data() || {}; if (!/^solo:/.test(d.id)) cells.push({ id: d.id, name: x.name || '', arrival: x.arrival || null }); });
        cells.sort(function (x, y) { return String(x.name).localeCompare(String(y.name)); });
        if (!pick || !cell()) { var imp = cells.filter(function (x) { return /impossible/i.test(x.name); })[0]; pick = (imp || cells[0] || {}).id || ''; }
        if (previewing && window.dgArrival) window.dgArrival.show(previewState());
        render();
      }, function (e) { busy = 'Could not read the Cells: ' + ((e && e.message) || e); render(); });
    }, function (e) { busy = 'Not signed in as Handler: ' + ((e && e.message) || e); render(); });
    tick = setInterval(function () {
      var el = panel && panel.querySelector('[data-arv-clock]'), a = arr();
      if (el && a && a.on) el.textContent = fmt(secsLeft(a));
    }, 500);
  }
  function close() {
    if (unsub) unsub(); unsub = null;
    clearInterval(tick);
    if (previewing && window.dgArrival) window.dgArrival.hide();
    previewing = false;
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#ac-arrival')) open();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel) close(); });
  window.dgAcellArrival = { open: open, close: close };
})();
