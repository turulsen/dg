/* The Arrival (2026-12-25): the King in Yellow countdown for a campaign's
   finale. The Handler runs it from A-Cell (assets/acell-arrival.js); every
   player page with the Field Notes notebook watches the Agent's Cell and,
   while it's on, lays this over their screen:

   - a big red clock counting down to the King's arrival;
   - the screen going wrong as time runs out: a yellowing wash, a red
     vignette, scanlines and snow, strips that tear across, all growing;
   - the Yellow Sign: faint in the middle from a quarter of the way, then
     stronger, and glitching in at random places now and then;
   - at zero: static over everything, and the King's photos (up to three) blinking
     into each other, until the Handler turns it off.

   Until zero the overlay lets every tap through (pointer-events: none), so
   the players keep using their screens. No sound.

   The Handler's settings are on the Cell's own document, which players
   already read (cells/{cellId}.arrival, Handler-only write):
     { on, paused, ends_at (ms, while running), left (s, while paused),
       total (s), sign (url), kings: [url, url, url], updated_at }
   so every screen counts to the same second and picks up after a reload.

   window.dgArrival = { watch(getAgent, fb), show(arrival), hide(), progress(arrival, now) } */
(function () {
  'use strict';
  if (window.dgArrival) return;
  var root = null, raf = 0, cur = null, built = false;
  var els = {}, nextTear = 0, nextGlitch = 0, nextKing = 0, kingIdx = 0, lastNoise = 0, lastWash = 0;

  // Seconds left now, and how far through (0 at the start, 1 at zero).
  function left(a, now) {
    if (!a) return 0;
    var s = a.paused ? Number(a.left) || 0 : ((Number(a.ends_at) || 0) - (now || Date.now())) / 1000;
    return Math.max(0, s);
  }
  function progress(a, now) {
    var total = Number(a && a.total) || 7200;
    return Math.min(1, Math.max(0, 1 - left(a, now) / total));
  }
  function fmt(s) {
    s = Math.max(0, Math.ceil(s));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0');
  }

  var CSS = [
    '#dg-arrival{position:fixed;inset:0;z-index:2147483000;pointer-events:none;overflow:hidden;contain:strict}',
    '#dg-arrival .ar-l{position:absolute;inset:0;pointer-events:none}',
    '#dg-arrival .ar-wash{-webkit-backdrop-filter:none;backdrop-filter:none}',
    '#dg-arrival .ar-yellow{background:#c9a400;mix-blend-mode:color;opacity:0}',
    '#dg-arrival .ar-vig{background:radial-gradient(ellipse at center,rgba(255,200,0,0) 25%,rgba(110,0,0,.95) 100%);mix-blend-mode:multiply;opacity:0}',
    '#dg-arrival .ar-scan{background:repeating-linear-gradient(0deg,rgba(0,0,0,.35) 0 1px,transparent 1px 3px);opacity:0}',
    '#dg-arrival canvas.ar-l{width:100%;height:100%;image-rendering:pixelated;mix-blend-mode:overlay;opacity:0}',
    '#dg-arrival canvas.ar-full{mix-blend-mode:normal}',
    '#dg-arrival .ar-tear{position:absolute;left:-5%;right:-5%;-webkit-backdrop-filter:sepia(1) saturate(5) brightness(1.1);backdrop-filter:sepia(1) saturate(5) brightness(1.1);background:rgba(255,210,0,.07);mix-blend-mode:normal}',
    '#dg-arrival .ar-tear.ar-red{-webkit-backdrop-filter:sepia(1) saturate(6) hue-rotate(-35deg) brightness(.8);backdrop-filter:sepia(1) saturate(6) hue-rotate(-35deg) brightness(.8);background:rgba(150,0,0,.08)}',
    '#dg-arrival .ar-sign{display:flex;align-items:center;justify-content:center;opacity:0}',
    '#dg-arrival .ar-sign img,#dg-arrival .ar-gl img{display:block;max-width:none;filter:drop-shadow(0 0 1.5px #1a1000) drop-shadow(0 0 4px rgba(40,25,0,.9)) drop-shadow(0 0 22px rgba(255,200,0,.95)) drop-shadow(0 0 80px rgba(255,170,0,.75))}',
    '#dg-arrival .ar-sign img{width:min(52vw,66vh)}',
    '#dg-arrival .ar-gl{position:absolute;pointer-events:none}',
    '#dg-arrival .ar-gl img{width:100%}',
    '#dg-arrival .ar-gl .ar-ghost{position:absolute;inset:0;opacity:.6;filter:hue-rotate(-50deg) saturate(3)}',
    '#dg-arrival .ar-clock{display:flex;align-items:flex-start;justify-content:center;padding-top:max(4vh,env(safe-area-inset-top))}',
    '#dg-arrival .ar-clock b{font:700 clamp(44px,11vw,150px)/1 "Courier New",Courier,monospace;color:#e0141a;letter-spacing:.04em;white-space:nowrap;' +
      'text-shadow:0 0 12px rgba(255,0,0,.9),0 0 40px rgba(255,0,0,.6),3px 0 0 rgba(0,255,255,.25),-3px 0 0 rgba(255,0,0,.5)}',
    '#dg-arrival .ar-king{background:#000;display:flex;align-items:center;justify-content:center;opacity:0}',
    '#dg-arrival .ar-king img{position:absolute;inset:0;width:100%;height:100%;max-width:none;object-fit:cover;object-position:50% 0;opacity:0}',   // fills the screen, the top of the photo kept
    '#dg-arrival.ar-zero{pointer-events:auto}'
  ].join('\n');

  function build() {
    if (built) return;
    built = true;
    var st = document.createElement('style');
    st.id = 'dg-arrival-css'; st.textContent = CSS;
    document.head.appendChild(st);
    root = document.createElement('div');
    root.id = 'dg-arrival'; root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '<div class="ar-l ar-wash"></div><div class="ar-l ar-yellow"></div><div class="ar-l ar-vig"></div><div class="ar-l ar-tears"></div>' +
      '<div class="ar-l ar-sign"><img alt=""></div><div class="ar-l ar-gls"></div><canvas class="ar-l"></canvas><div class="ar-l ar-scan"></div>' +
      '<div class="ar-l ar-clock"><b></b></div><div class="ar-l ar-king"><img alt=""><img alt=""><img alt=""></div>';
    ['wash', 'yellow', 'vig', 'tears', 'sign', 'gls', 'scan', 'clock', 'king'].forEach(function (k) { els[k] = root.querySelector('.ar-' + k); });
    els.signImg = els.sign.querySelector('img');
    els.t = els.clock.querySelector('b');
    els.kImgs = els.king.querySelectorAll('img');
    els.cv = root.querySelector('canvas');
    els.cx = els.cv.getContext('2d');
  }
  function noise(alpha) {
    var cv = els.cv, w = Math.ceil(innerWidth / 3), h = Math.ceil(innerHeight / 3);
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    var img = els.cx.createImageData(w, h), p = img.data;
    for (var i = 0; i < p.length; i += 4) { var v = Math.random() * 255 | 0; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
    els.cx.putImageData(img, 0, 0);
    cv.style.opacity = alpha;
  }
  // The Yellow Sign, somewhere it shouldn't be, for a moment.
  function glitchSign(c) {
    if (!cur || !cur.sign) return;
    var size = 14 + Math.random() * (20 + 30 * c), d = document.createElement('div');
    d.className = 'ar-gl';
    d.style.width = size + 'vmin';
    d.style.left = (Math.random() * (100 - size * .6)) + 'vw';
    d.style.top = (Math.random() * 80) + 'vh';
    d.style.transform = 'rotate(' + ((Math.random() - .5) * 30) + 'deg) skewX(' + ((Math.random() - .5) * 20) + 'deg)';
    d.style.opacity = .55 + Math.random() * .45;
    d.innerHTML = '<img alt="" src="' + cur.sign.replace(/"/g, '&quot;') + '"><img class="ar-ghost" alt="" src="' + cur.sign.replace(/"/g, '&quot;') + '" style="transform:translateX(' + (4 + Math.random() * 8) + 'px)">';
    els.gls.appendChild(d);
    var life = 90 + Math.random() * 320, flick = Math.random() < .5;
    if (flick) setTimeout(function () { d.style.visibility = 'hidden'; }, life * .4);
    if (flick) setTimeout(function () { d.style.visibility = ''; }, life * .6);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, life);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!cur) return;
    var t = Date.now(), s = left(cur, t), p = progress(cur, t), c = p * p;
    var zero = s <= 0;
    root.classList.toggle('ar-zero', zero);
    if (zero) {
      // The King: static over everything, his photos blinking into each other.
      els.clock.style.opacity = 0; els.sign.style.opacity = 0; els.gls.innerHTML = ''; els.tears.innerHTML = '';
      els.cv.classList.add('ar-full');
      if (now - lastNoise > 70) { lastNoise = now; noise(.85 + Math.random() * .15); }
      var kings = (cur.kings || []).filter(Boolean);
      if (kings.length && now > nextKing) {
        var r = Math.random(), showing = els.king.style.opacity === '1';
        if (!showing || r < .25) {             // back from the static
          els.king.style.opacity = '1';
          kingIdx = Math.random() * kings.length | 0;
          nextKing = now + 250 + Math.random() * 900;
        } else if (r < .75 && kings.length > 1) { // into another one, for a beat
          kingIdx = (kingIdx + 1 + (Math.random() * (kings.length - 1) | 0)) % kings.length;
          nextKing = now + 70 + Math.random() * 260;
        } else {                               // gone into the static
          els.king.style.opacity = '0';
          nextKing = now + 200 + Math.random() * 1100;
        }
        Array.prototype.forEach.call(els.kImgs, function (im, i) {
          if (!kings[i]) { im.style.opacity = '0'; return; }
          if (im.getAttribute('src') !== kings[i]) im.setAttribute('src', kings[i]);
          im.style.opacity = i === kingIdx ? '1' : (Math.random() < .2 ? '.35' : '0');
        });
      }
      return;
    }
    els.king.style.opacity = 0;
    els.cv.classList.remove('ar-full');
    els.clock.style.opacity = 1;
    els.t.textContent = fmt(s);
    els.t.style.opacity = Math.random() < c * .12 ? .2 : 1;
    els.t.style.transform = 'translate(' + ((Math.random() - .5) * 14 * c) + 'px,' + ((Math.random() - .5) * 6 * c) + 'px)';
    // The wash costs a repaint of the whole screen: a few times a second.
    if (now - lastWash > 300) {
      lastWash = now;
      var f = 'sepia(' + (.55 * c).toFixed(3) + ') saturate(' + (1 + .9 * c).toFixed(3) + ') contrast(' + (1 + .45 * c).toFixed(3) + ') blur(' + (c * 1.1).toFixed(2) + 'px)';
      els.wash.style.webkitBackdropFilter = c > .002 ? f : 'none';
      els.wash.style.backdropFilter = c > .002 ? f : 'none';
      els.yellow.style.opacity = (.4 * c).toFixed(3);
      els.vig.style.opacity = Math.min(1, .1 + .95 * c).toFixed(3);
      els.scan.style.opacity = (.1 + .6 * c).toFixed(3);
    }
    if (now - lastNoise > 90) { lastNoise = now; noise(.03 + .32 * c * c); }
    // The sign in the middle: from a quarter of the way, faint, then strong, pulsing.
    var sg = Math.max(0, (p - .25) / .75);
    els.sign.style.opacity = cur.sign ? (Math.min(1, sg * 1.1) * (.75 + .25 * Math.sin(now / (900 - 500 * sg)))).toFixed(3) : 0;
    els.sign.style.transform = 'scale(' + (1 + .04 * Math.sin(now / 1300)) + ')';
    // Strips of the screen tearing sideways, more often as it goes.
    if (now > nextTear) {
      els.tears.innerHTML = '';
      var n = Math.random() < c ? 1 + (c * 6 | 0) : 0;
      for (var k = 0; k < n; k++) {
        var el = document.createElement('div'), hh = .6 + Math.random() * 5 * c;
        el.className = 'ar-tear' + (Math.random() < .35 ? ' ar-red' : '');
        el.style.top = (Math.random() * 100) + '%'; el.style.height = hh + '%';
        el.style.transform = 'translateX(' + ((Math.random() - .5) * 120 * c) + 'px)';
        els.tears.appendChild(el);
      }
      nextTear = now + 80 + Math.random() * (1200 - 1000 * c);
    }
    // The Yellow Sign glitching in, every once in a while, at random.
    if (now > nextGlitch) {
      if (nextGlitch && p > .02) glitchSign(c);
      nextGlitch = now + 1000 * (4 + Math.random() * (40 - 34 * c));
    }
  }
  function show(a) {
    if (!a || !a.on) { hide(); return; }
    build();
    var was = cur;
    cur = a;
    if (cur.sign && els.signImg.getAttribute('src') !== cur.sign) els.signImg.setAttribute('src', cur.sign);
    (cur.kings || []).forEach(function (u) { if (u) { var i = new Image(); i.src = u; } });  // ready before zero
    if (!root.parentNode) document.body.appendChild(root);
    if (!was) { nextGlitch = 0; nextKing = 0; }
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function hide() {
    cur = null;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (root && root.parentNode) root.parentNode.removeChild(root);
    if (els.gls) els.gls.innerHTML = '';
  }

  // A player's screen: the Cell the Agent is in (or a Friendly's Cell).
  // getAgent() is the notebook's current Agent; fb() its Firebase.
  // The pictures are one set for every Cell (2026-12-25): a slot this
  // Cell's own Arrival lacks (a photo uploaded while another Cell was
  // picked in A-Cell's panel) comes from whichever Cell has it.
  function withPictures(own, all) {
    var out = Object.assign({}, own), k = (own.kings || []).slice(0, 3);
    all.forEach(function (o) {
      if (!o) return;
      if (!out.sign && o.sign) out.sign = o.sign;
      for (var i = 0; i < 3; i++) if (!k[i] && o.kings && o.kings[i]) k[i] = o.kings[i];
    });
    out.kings = k;
    return out;
  }
  var unsub = null;
  function watch(getAgent, fb) {
    if (unsub) return;
    unsub = function () {};
    fb().then(function (f) {
      unsub = f.firestore().collection('cells').onSnapshot(function (snap) {
        var a = getAgent(), code = a && a.code, found = null, all = [];
        snap.forEach(function (doc) { var d = doc.data() || {}; if (d.arrival) all.push(d.arrival); });
        if (code) snap.forEach(function (doc) {
          var d = doc.data() || {};
          var mine = a.friendly ? doc.id === a.cellId : (d.member_codes || []).indexOf(code) !== -1;
          if (mine && d.arrival && d.arrival.on && !found) found = d.arrival;
        });
        if (found) show(withPictures(found, all)); else hide();
      }, function () { /* offline: leave it as it is */ });
    }).catch(function () { unsub = null; });
  }

  window.dgArrival = { watch: watch, show: show, hide: hide, progress: progress, left: left, fmt: fmt, withPictures: withPictures };
})();
