/* The operation clock (2027-01-02): an operation's in-game date and time,
   set in Prep and moved on in Play (A-Cell), seen by the Agents in Field
   Notes, only as far as the Handler allows.
   - The Handler's whole clock lives in op_clocks/{operationId} (Handler
     only): start, now, running, the switches, every key event.
   - What the Agents may see is copied onto operations/{operationId}.clock
     (readable by all): the time, the switches, and only the events that
     are Shown, or Once it's passed and passed.
   In-game time is kept as a UTC timestamp (no time zones in a scenario):
   the clock reads now + (real time since run_from) while it runs.
   Used by a-cell.html (Prep: Cells & ops → Clock), assets/acell-play.js
   (the Clock block), assets/acell-mobile-play.js (Play → + → Clock) and
   assets/field-notes.js (the chip and the Calendar tab). */
(function () {
  'use strict';
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var SHOW = { clock: true, date: true, weekday: true, time: 'exact', moon: true, events: true, calendar: false };
  var WHO = { me: 'Only me', shown: 'Shown', passed: "Once it's passed" };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dt(ms) { return new Date(ms); }

  /* ── Time ── */
  function current(c) {
    if (!c) return 0;
    var t = +c.now || 0;
    if (c.running && c.run_from) t += Math.max(0, Date.now() - c.run_from);
    return t;
  }
  function showOf(c) { var s = {}, o = (c && c.show) || {}; Object.keys(SHOW).forEach(function (k) { s[k] = o[k] === undefined ? SHOW[k] : o[k]; }); return s; }
  function time(ms) { var d = dt(ms); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function part(ms) {
    var h = dt(ms).getUTCHours();
    return h < 5 ? 'Night' : h < 8 ? 'Early morning' : h < 12 ? 'Morning' : h < 14 ? 'Midday' : h < 18 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  }
  // opts: { weekday, date, short }
  function date(ms, o) {
    o = o || {};
    var d = dt(ms), out = [];
    if (o.weekday !== false) out.push(o.short ? DAYS[d.getUTCDay()].slice(0, 3) : DAYS[d.getUTCDay()]);
    if (o.date !== false) out.push(d.getUTCDate() + ' ' + (o.short ? MONTHS[d.getUTCMonth()].slice(0, 3) : MONTHS[d.getUTCMonth()]) + (o.noYear ? '' : ' ' + d.getUTCFullYear()));
    return out.join(' ');
  }
  function when(ev, o) {
    return date(ev.at, Object.assign({ short: true, noYear: true }, o || {})) + (ev.allDay ? '' : ' · ' + time(ev.at));
  }
  function inLeft(ms) {
    var m = Math.round(ms / MIN);
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    if (h < 48) return h + ' h' + (r ? ' ' + r + ' m' : '');
    return Math.round(h / 24) + ' days';
  }

  /* ── The moon: days since a known new moon over the synodic month ──
     (2000-01-06 18:14 UTC; within about half a day, any year). */
  var SYN = 29.530588853, NEW0 = Date.UTC(2000, 0, 6, 18, 14);
  function moon(ms) {
    var f = ((ms - NEW0) / DAY) % SYN;
    if (f < 0) f += SYN;
    f /= SYN;
    var lit = (1 - Math.cos(2 * Math.PI * f)) / 2;
    var name = f < 0.0339 || f > 0.9661 ? 'New moon' : f < 0.216 ? 'Waxing crescent' : f < 0.284 ? 'First quarter' : f < 0.466 ? 'Waxing gibbous'
      : f < 0.534 ? 'Full moon' : f < 0.716 ? 'Waning gibbous' : f < 0.784 ? 'Last quarter' : 'Waning crescent';
    return { f: f, lit: lit, name: name };
  }
  // The lit part: the outer limb on the lit side, back along the terminator.
  function moonSvg(f, size) {
    size = size || 24;
    var r = 10, c = 12, k = Math.cos(2 * Math.PI * f), rx = Math.abs(k) * r;
    var waxing = f < 0.5;
    var outer = waxing ? 1 : 0;                         // top → right → bottom, or → left
    var termRight = (waxing && k > 0) || (!waxing && k < 0);
    var lit = f > 0.0339 && f < 0.9661
      ? '<path d="M' + c + ' ' + (c - r) + ' A' + r + ' ' + r + ' 0 0 ' + outer + ' ' + c + ' ' + (c + r) + ' A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + (termRight ? 0 : 1) + ' ' + c + ' ' + (c - r) + 'Z" fill="#f1e3b6"/>'
      : '';
    if (f >= 0.466 && f <= 0.534) lit = '<circle cx="12" cy="12" r="10" fill="#f1e3b6"/>';
    return '<svg class="oc-moon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#2b2620" stroke="rgba(241,227,182,.45)" stroke-width="1"/>' + lit + '</svg>';
  }

  /* ── Reading a note's timeline ──
     Lines (list items, paragraphs, headings) or table rows that start with
     a date or a time: "12. Jan. 1990. 21:40", "12 Jan 1990", "Jan 12, 1990",
     "1990-01-12", "1990. 01. 12.", "12.01.1990", "21:40" (on the last date
     seen), "Day 2" / "2. nap" (counted from the operation's start).
     Month names in English, Hungarian and Danish. */
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, maj: 4, jun: 5, jul: 6, aug: 7, sep: 8, sze: 8, oct: 9, okt: 9, nov: 10, dec: 11 };
  function fold(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function mon(word) { var k = fold(word).slice(0, 3); return k in MON ? MON[k] : -1; }
  var WORD = '([A-Za-zÀ-ɏ]{3,10})';
  var PATS = [
    // 1990-01-12, 1990. 01. 12., 1990/01/12
    { re: /^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\.?/, get: function (m) { return [+m[1], +m[2] - 1, +m[3]]; } },
    // 1990. jan. 12.
    { re: new RegExp('^(\\d{4})\\.?\\s+' + WORD + '\\.?\\s+(\\d{1,2})\\.?'), get: function (m) { return [+m[1], mon(m[2]), +m[3]]; } },
    // 12. Jan. 1990., 12 January 1990, 12 Jan
    { re: new RegExp('^(\\d{1,2})(?!\\d)\\.?\\s*' + WORD + '\\.?,?(?:\\s*(\\d{4})\\.?)?'), get: function (m) { return [m[3] ? +m[3] : null, mon(m[2]), +m[1]]; } },
    // Jan 12, 1990 / January 12th 1990 / Jan 12
    { re: new RegExp('^' + WORD + '\\.?\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\.?,?(?:\\s*(\\d{4})\\.?)?'), get: function (m) { return [m[3] ? +m[3] : null, mon(m[1]), +m[2]]; } },
    // 12.01.1990, 12/01/1990 (day first)
    { re: /^(\d{1,2})[./](\d{1,2})[./](\d{4})\.?/, get: function (m) { return [+m[3], +m[2] - 1, +m[1]]; } }
  ];
  function plain(s) {
    return String(s || '')
      .replace(/\[!([^\]]+)\]\{([^{}]*)\}/g, '$2').replace(/\[![^\]]+\]/g, '')
      .replace(/!\[\[[^\]]*\]\]/g, '').replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|__|==|~~|`/g, '').replace(/(^|\s)[*_](\S)/g, '$1$2').replace(/(\S)[*_](?=\s|$)/g, '$1')
      .replace(/\s+/g, ' ').trim();
  }
  // What a piece of text starts with: { y, m, d, day, h, min, rest } or null.
  function lead(text) {
    var s = text, out = { rest: text };
    for (var i = 0; i < PATS.length; i++) {
      var m = PATS[i].re.exec(s);
      if (!m) continue;
      var g = PATS[i].get(m);
      if (g[1] < 0 || g[1] > 11 || g[2] < 1 || g[2] > 31) continue;
      out.y = g[0]; out.m = g[1]; out.d = g[2];
      s = s.slice(m[0].length);
      break;
    }
    if (out.m === undefined) {
      var dm = /^(?:day|nap)\s*(\d{1,3})\.?|^(\d{1,3})\.\s*nap\b/i.exec(s);
      if (dm) { out.day = +(dm[1] || dm[2]); s = s.slice(dm[0].length); }
    }
    var tm = /^[\s,.\-–—]*(?:at\s+|kb\.\s*)?(\d{1,2}):(\d{2})(?:\s*(?:h|óra|uhr)(?![a-zà-ɏ]))?\.?/i.exec(s);
    if (tm && +tm[1] < 24 && +tm[2] < 60) { out.h = +tm[1]; out.min = +tm[2]; s = s.slice(tm[0].length); }
    if (out.m === undefined && out.day === undefined && out.h === undefined) return null;
    out.rest = s.replace(/^[\s,.:;|\-–—)]+/, '').trim();
    return out;
  }
  function parseTimeline(md, startMs) {
    var start = dt(startMs || Date.UTC(2000, 0, 1));
    var y0 = start.getUTCFullYear(), last = null, out = [], seen = {};
    String(md || '').replace(/\r\n?/g, '\n').split('\n').forEach(function (raw) {
      var line = raw.trim();
      if (!line || /^\|?\s*:?-{3,}/.test(line) || /^```/.test(line)) return;
      var cells = null;
      if (/^\|/.test(line)) cells = line.replace(/^\||\|$/g, '').split('|').map(function (c) { return plain(c); });
      var text = cells ? '' : plain(line.replace(/^>\s*/, '').replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, ''));
      var L = null, rest = '';
      if (cells) {
        for (var i = 0; i < cells.length && !L; i++) {
          var l2 = lead(cells[i]);
          if (l2 && !l2.rest) { L = l2; rest = cells.filter(function (c, j) { return j !== i && c; }).join(' · '); }
          else if (l2) { L = l2; rest = [l2.rest].concat(cells.filter(function (c, j) { return j !== i && c; })).join(' · '); }
        }
        // A time in the next cell: "| 12 Jan 1990 | 21:40 | What |"
        if (L && L.h === undefined) {
          var tcell = /^(\d{1,2}):(\d{2})$/.exec((rest.split(' · ')[0] || '').trim());
          if (tcell) { L.h = +tcell[1]; L.min = +tcell[2]; rest = rest.split(' · ').slice(1).join(' · '); }
        }
      } else {
        L = lead(text);
        // "3. 21:40 …" as a numbered list: only once the line itself reads as no date.
        if (!L && /^\d+[.)]\s+/.test(text)) L = lead(text.replace(/^\d+[.)]\s+/, ''));
        rest = L ? L.rest : '';
      }
      if (!L) return;
      var at, allDay = L.h === undefined, guessed = !(L.m !== undefined && L.y);
      if (L.m !== undefined) {
        var y = L.y || (last ? dt(last).getUTCFullYear() : y0);
        at = Date.UTC(y, L.m, L.d, L.h || 0, L.min || 0);
        last = Date.UTC(y, L.m, L.d);
      } else if (L.day !== undefined) {
        var base = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()) + (L.day - 1) * DAY;
        at = base + (L.h || 0) * HOUR + (L.min || 0) * MIN;
        last = base;
      } else {
        // Only a time: on the last date seen (a dated heading above), else the start.
        var b2 = last || Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
        at = b2 + L.h * HOUR + L.min * MIN;
      }
      if (isNaN(at)) return;
      if (!rest) {
        // A dated heading on its own: it names the day for the lines under it.
        if (/^#{1,6}\s/.test(line)) return;
        return;
      }
      var key = at + '|' + rest;
      if (seen[key]) return;
      seen[key] = true;
      out.push({ at: at, allDay: allDay, title: rest.slice(0, 160), line: line.slice(0, 200), guessed: guessed });
    });
    return out;
  }

  /* ── What the Agents see ── */
  function visibleEvents(c, nowMs) {
    var s = showOf(c);
    if (!s.events) return [];
    var t = nowMs === undefined ? current(c) : nowMs;
    return (c.events || []).filter(function (e) { return e.who === 'shown' || (e.who === 'passed' && e.at <= t); })
      .map(function (e) { return { id: e.id, title: e.title, at: e.at, allDay: !!e.allDay }; })
      .sort(function (a, b) { return a.at - b.at; });
  }
  function project(c) {
    var s = showOf(c);
    return {
      on: !!s.clock && !!c.now, now: +c.now || 0, running: !!c.running, run_from: c.running ? (+c.run_from || Date.now()) : 0,
      show: { date: !!s.date, weekday: !!s.weekday, time: s.time, moon: !!s.moon, events: !!s.events, calendar: !!s.calendar },
      events: visibleEvents(c), updated_at: Date.now()
    };
  }
  function visKey(c) { return visibleEvents(c).map(function (e) { return e.id; }).join(','); }

  /* ── The Handler's side (A-Cell) ── */
  function hfb() { return window.dgAcellApi.handler(); }
  function blank(opId) { return { operation_id: opId, start: 0, now: 0, running: false, run_from: 0, show: Object.assign({}, SHOW), events: [] }; }
  function load(opId) {
    return hfb().then(function (f) { return f.firestore().collection('op_clocks').doc(opId).get(); })
      .then(function (d) { return Object.assign(blank(opId), d.exists ? d.data() : {}); });
  }
  function save(opId, c) {
    c.updated_at = Date.now();
    c.operation_id = opId;
    return hfb().then(function (f) {
      var db = f.firestore();
      return db.collection('op_clocks').doc(opId).set(c).then(function () {
        return db.collection('operations').doc(opId).update({ clock: project(c) });
      });
    }).then(function () { return c; });
  }
  function watchOwn(opId, cb) {
    var off = null, dead = false;
    var got = false;
    // Read once at the start as well: a live listener's first answer can be slow.
    load(opId).then(function (x) { if (!dead && !got) cb(x); }, function () {});
    hfb().then(function (f) {
      if (dead) return;
      try {
        off = f.firestore().collection('op_clocks').doc(opId).onSnapshot(function (d) { got = true; if (!dead) cb(Object.assign(blank(opId), d.exists ? d.data() : {})); }, function () {});
      } catch (e) { load(opId).then(cb); }
    });
    return function () { dead = true; if (off) off(); };
  }
  // Moving it: by minutes, or to the next day at 08:00, or to a set time.
  function moved(c, to) {
    var n = Object.assign({}, c);
    n.now = to;
    if (n.running) n.run_from = Date.now();
    return n;
  }
  // In the small hours (before 05:00) the next morning is the same date's.
  // Pulled-in dates moved (2027-01-03): into a year (month, day and time
  // kept), or by whole days (times and the days between kept).
  function withYear(ms, y) { var d = dt(ms); return Date.UTC(y, d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()); }
  function dayOf(ms) { var d = dt(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  function yearOf(ms) { return dt(ms).getUTCFullYear(); }
  function mostYear(list) {
    var n = {}, best = 0, by = 0;
    list.forEach(function (ms) { var y = yearOf(ms); n[y] = (n[y] || 0) + 1; if (n[y] > best) { best = n[y]; by = y; } });
    return by;
  }
  function nextMorning(ms) { var d = dt(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (d.getUTCHours() < 5 ? 0 : 1), 8, 0); }
  function uid() { return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function toInputs(ms) { var d = dt(ms); return [d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()), pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes())]; }
  function fromInputs(dv, tv) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dv || ''), t = /^(\d{1,2}):(\d{2})/.exec(tv || '');
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], t ? +t[1] : 0, t ? +t[2] : 0);
  }
  function ask(msg) { return window.dgConfirm ? window.dgConfirm(msg, { ok: 'Yes', cancel: 'No' }) : Promise.resolve(window.confirm(msg)); }

  // The face: the time, the date and the moon, as the switches allow.
  // who: 'handler' shows everything.
  function faceHtml(c, who, nowMs) {
    var t = nowMs === undefined ? current(c) : nowMs, s = who === 'handler' ? Object.assign({}, SHOW, { time: 'exact' }) : (c.show || SHOW);
    if (!t) return '<div class="oc-face oc-none">No time set yet.</div>';
    var mo = moon(t), main = s.time === 'exact' ? time(t) : s.time === 'part' ? part(t) : '';
    var dline = (s.date || s.weekday) ? date(t, { weekday: s.weekday, date: s.date }) : '';
    var sub = [s.time === 'part' && s.date === false && s.weekday === false ? '' : '', s.moon ? mo.name + (who === 'handler' ? ' · ' + Math.round(mo.lit * 100) + '% lit' : '') : ''].filter(Boolean).join(' · ');
    // The Agents' copy is on paper (2027-01-03): a typed index card.
    return '<div class="oc-face' + (who === 'handler' ? '' : ' oc-paper') + '">' + (s.moon ? moonSvg(mo.f, 30) : '') +
      (main ? '<span class="oc-tm' + (s.time === 'part' ? ' part' : '') + '">' + esc(main) + '</span>' : '') +
      '<span class="oc-dt">' + (dline ? '<b>' + esc(dline) + '</b>' : '') + (sub ? '<span>' + esc(sub) + '</span>' : '') + (c.running ? '<span class="oc-run">running</span>' : '') + '</span></div>';
  }

  // A month: each day with its moon and events; today marked.
  function calendarHtml(monthMs, events, nowMs, opts) {
    opts = opts || {};
    var d = dt(monthMs), y = d.getUTCFullYear(), m = d.getUTCMonth();
    var first = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    var today = nowMs ? dt(nowMs) : null, byDay = {};
    (events || []).forEach(function (e) { var ed = dt(e.at); if (ed.getUTCFullYear() === y && ed.getUTCMonth() === m) (byDay[ed.getUTCDate()] = byDay[ed.getUTCDate()] || []).push(e); });
    var h = '<div class="oc-cal-h"><button type="button" class="oc-nav" data-oc-month="-1" aria-label="Previous month">‹</button><b>' + MONTHS[m] + ' ' + y + '</b><button type="button" class="oc-nav" data-oc-month="1" aria-label="Next month">›</button></div><div class="oc-cal">';
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (w) { h += '<span class="oc-wd">' + w + '</span>'; });
    for (var i = 0; i < first; i++) h += '<span class="oc-d o"></span>';
    for (var k = 1; k <= days; k++) {
      var isToday = today && today.getUTCFullYear() === y && today.getUTCMonth() === m && today.getUTCDate() === k;
      h += '<span class="oc-d' + (isToday ? ' today' : '') + '"><span class="oc-n">' + k + '</span>' + (opts.moon !== false ? moonSvg(moon(Date.UTC(y, m, k, 21)).f, 12) : '') +
        (byDay[k] || []).map(function (e) { return '<span class="oc-e' + (e.who === 'me' ? ' me' : (e.who === 'agent' || e.by) ? ' ag' : '') + '" title="' + esc(when(e) + ' ' + e.title) + '">' + (e.allDay ? '' : esc(time(e.at)) + ' ') + esc(e.title) + '</span>'; }).join('') + '</span>';
    }
    return h + '</div>';
  }

  /* The Prep panel: the start, what the Agents see, the key events, and
     events read from a note's timeline. */
  function prep(opId, opName) {
    var V = window.dgVault;
    if (!V || !V.modal) return;
    var w = V.modal('<div class="vn-mh"><b>Clock · ' + esc(opName || opId) + '</b><button type="button" data-vclose>✕</button></div><div class="oc-prep"><div class="vn-empty">Loading…</div></div>', 'vn-wide oc-modal');
    var box = w.querySelector('.oc-prep'), c = null, found = null, editing = '', msg = '', month = 0, moving = false, agents = [];
    // The Agents' own events (2027-01-03), every one, private ones too.
    var T = window.dgTapes, opRec = T && T.operation ? T.operation(opId) : null;
    var offAg = watchCellEvents(opRec && opRec.cell_id, opId, function (list) { agents = list; if (!w.isConnected) { offAg(); return; } if (c) draw(); });
    function agentsHtml() {
      if (!agents.length) return '';
      return '<h4>From the Agents · ' + agents.length + '</h4>' + agents.slice().sort(function (a, b) { return a.at - b.at; }).map(function (e) {
        return '<div class="oc-ev oc-agev" data-oc-agid="' + esc(e.id) + '"><span class="oc-evt">' + esc(when(e)) + '</span><span class="oc-evn">' + esc(e.title) + '</span>' +
          '<span class="oc-tag ' + (e.priv ? 'me' : 'cl') + '">' + esc((e.name || e.by) + ' · ' + (e.priv ? 'private' : 'Cell')) + '</span><button type="button" class="vn-btn vn-del" data-oc-agdel aria-label="Delete it">✕</button></div>';
      }).join('');
    }
    function moveHtml(evs) {
      var y = mostYear(evs.map(function (e) { return e.at; }).concat(c.start ? [c.start] : []));
      return '<div class="oc-yr" data-oc-movebox><div class="oc-row"><b>Every event into year</b><input type="number" class="oc-in" data-oc-myear min="1" max="9999" style="width:84px" value="' + y + '" data-was="' + y + '">' +
        '<button type="button" class="vn-btn p" data-oc-mgo>Move them</button><button type="button" class="vn-btn" data-oc-mx>Cancel</button></div>' +
        '<div class="oc-row"><span class="oc-small">or shift them all by</span><input type="number" class="oc-in" data-oc-mdays style="width:76px" value="0"><span class="oc-small">days</span></div>' +
        '<label class="oc-row oc-small"><input type="checkbox" data-oc-mclock checked> the start and the clock now too</label></div>';
    }
    function sw(k, label) { return '<label class="oc-sw"><span>' + label + '</span><input type="checkbox" data-oc-show="' + k + '"' + (showOf(c)[k] ? ' checked' : '') + '></label>'; }
    function draw() {
      var t = current(c), s = showOf(c), start = c.start ? toInputs(c.start) : ['', ''], now = t ? toInputs(t) : ['', ''];
      var evs = (c.events || []).slice().sort(function (a, b) { return a.at - b.at; });
      if (!month) month = t || c.start || Date.UTC(1990, 0, 1);
      box.innerHTML =
        '<h4>Starts at</h4><div class="oc-row"><input type="date" class="oc-in" data-oc-sd value="' + start[0] + '"><input type="time" class="oc-in" data-oc-st value="' + start[1] + '">' +
        '<span class="oc-small">' + (c.start ? esc(DAYS[dt(c.start).getUTCDay()]) + ' · Day 1 for "Day 2" lines' : 'Day 1 of the operation') + '</span></div>' +
        '<h4>The clock now</h4><div class="oc-row"><input type="date" class="oc-in" data-oc-nd value="' + now[0] + '"><input type="time" class="oc-in" data-oc-nt value="' + now[1] + '">' +
        '<button type="button" class="vn-btn" data-oc-setnow>Set</button>' + (c.start ? '<button type="button" class="vn-btn" data-oc-tostart>Back to the start</button>' : '') + '</div>' +
        (t ? faceHtml(c, 'handler', t) : '') +
        '<h4>The Agents see</h4><div class="oc-sws">' + sw('clock', 'The clock in Field Notes') + sw('date', 'Date') + sw('weekday', 'Weekday') +
        '<label class="oc-sw"><span>Time</span><select class="oc-in" data-oc-time>' + [['exact', 'Exact'], ['part', 'Part of day'], ['off', 'Off']].map(function (o) { return '<option value="' + o[0] + '"' + (s.time === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>' +
        sw('moon', 'Moon phase') + sw('events', 'Key events (those you mark Shown)') + sw('calendar', 'The calendar (month view)') + '</div>' +
        '<h4>Key events</h4>' + (evs.length ? evs.map(function (e) {
          if (editing === e.id) return evForm(e);
          return '<div class="oc-ev' + (e.at <= t ? ' past' : '') + '" data-oc-ev="' + esc(e.id) + '"><span class="oc-evt">' + esc(when(e)) + '</span><span class="oc-evn">' + esc(e.title) + '</span>' +
            '<select class="oc-in oc-who" data-oc-who>' + Object.keys(WHO).map(function (k) { return '<option value="' + k + '"' + (e.who === k ? ' selected' : '') + '>' + WHO[k] + '</option>'; }).join('') + '</select>' +
            '<button type="button" class="vn-btn" data-oc-edit>Edit</button><button type="button" class="vn-btn vn-del" data-oc-del>✕</button></div>';
        }).join('') : '<p class="oc-small">None yet.</p>') +
        (editing === 'new' ? evForm(null) : '') +
        '<div class="oc-row"><button type="button" class="vn-btn" data-oc-new>+ Event</button><button type="button" class="vn-btn p" data-oc-from>&#8682; From my notes…</button>' +
        (evs.length || c.start ? '<button type="button" class="vn-btn" data-oc-move>Move dates…</button>' : '') + '<span class="oc-msg">' + esc(msg) + '</span></div>' +
        (moving ? moveHtml(evs) : '') + agentsHtml() +
        (found ? foundHtml() : '') +
        '<h4>Calendar</h4><div class="oc-calbox">' + calendarHtml(month, evs.concat(agents.map(function (e) { return Object.assign({}, e, { who: 'agent', title: (e.name ? e.name + ': ' : '') + e.title }); })), t) + '</div>';
    }
    function evForm(e) {
      var v = e ? toInputs(e.at) : toInputs(current(c) || c.start || Date.UTC(1990, 0, 1));
      return '<div class="oc-evform" data-oc-form="' + esc(e ? e.id : 'new') + '"><input type="text" class="oc-in" data-oc-ft placeholder="What happens" value="' + esc(e ? e.title : '') + '">' +
        '<input type="date" class="oc-in" data-oc-fd value="' + v[0] + '"><input type="time" class="oc-in" data-oc-fh value="' + (e && e.allDay ? '' : v[1]) + '" title="Leave empty for all day">' +
        '<select class="oc-in" data-oc-fw>' + Object.keys(WHO).map(function (k) { return '<option value="' + k + '"' + ((e ? e.who : 'me') === k ? ' selected' : '') + '>' + WHO[k] + '</option>'; }).join('') + '</select>' +
        '<button type="button" class="vn-btn p" data-oc-fsave>' + (e ? 'Save' : 'Add') + '</button><button type="button" class="vn-btn" data-oc-fx>Cancel</button></div>';
    }
    // The list read from a note, in the year / from the day chosen.
    function foundItems() {
      var o = found.orig;
      if (found.first !== undefined && o.length) {
        var d0 = dayOf(Math.min.apply(null, o.map(function (x) { return x.at; }))), delta = found.first - d0;
        return o.map(function (x) { return Object.assign({}, x, { at: x.at + delta }); });
      }
      if (found.year) o = o.map(function (x) { return Object.assign({}, x, { at: withYear(x.at, found.year) }); });
      return o;
    }
    // Already in: the same name on the same date and time as shown now.
    function marked(list) {
      var have = {};
      (c.events || []).forEach(function (x) { have[x.at + '|' + x.title.toLowerCase()] = true; });
      return list.map(function (x) { return Object.assign({}, x, { dup: !!have[x.at + '|' + x.title.toLowerCase()] }); });
    }
    function foundHtml() {
      found.items = marked(foundItems());
      var guessed = found.orig.some(function (x) { return x.guessed; }), y0 = mostYear(found.orig.map(function (x) { return x.at; }));
      var firstV = found.items.length ? toInputs(Math.min.apply(null, found.items.map(function (x) { return x.at; })))[0] : '';
      return '<div class="oc-found"><div><b>From “' + esc(found.title) + '”</b> · ' + found.items.length + ' found' + (found.items.length ? '' : ': no lines starting with a date or a time') + '</div>' +
        (found.items.length ? '<div class="oc-yr"><div class="oc-row"><b>Year</b><input type="number" class="oc-in" data-oc-fyear min="1" max="9999" style="width:84px" value="' + (found.year || y0) + '">' +
          '<span class="oc-small">' + (guessed ? 'was ' + y0 + ' (no year in the note)' : 'as in the note: ' + y0) + '</span></div>' +
          '<div class="oc-row"><b>or the first one on</b><input type="date" class="oc-in" data-oc-ffirst value="' + firstV + '"><span class="oc-small">and the rest follow, keeping the days between</span></div></div>' : '') +
        found.items.map(function (x, i) { return '<label class="oc-fi"><input type="checkbox" data-oc-fi="' + i + '"' + (x.dup ? '' : ' checked') + '><i>' + esc(when(x, { noYear: false })) + '</i><span>' + esc(x.title) + (x.dup ? ' <small>(already in)</small>' : '') + '</span></label>'; }).join('') +
        '<div class="oc-row">' + (found.items.length ? '<span class="oc-small">Add them as</span><select class="oc-in" data-oc-fwho>' + Object.keys(WHO).map(function (k) { return '<option value="' + k + '">' + WHO[k] + '</option>'; }).join('') + '</select><button type="button" class="vn-btn p" data-oc-fadd>Add the ticked</button>' : '') +
        '<button type="button" class="vn-btn" data-oc-fcancel>Cancel</button></div></div>';
    }
    function commit(n, note) {
      c = n; msg = 'Saving…'; draw();
      return save(opId, c).then(function () { msg = note || 'Saved.'; draw(); }, function (e) { msg = 'Not saved: ' + ((e && (e.code || e.message)) || e); draw(); });
    }
    load(opId).then(function (x) { c = x; draw(); }, function (e) { box.innerHTML = '<div class="vn-empty">Could not open the clock: ' + esc((e && e.message) || e) + '</div>'; });
    w.addEventListener('change', function (e) {
      if (!c) return;
      if (found && e.target.hasAttribute('data-oc-fyear')) {
        var yv = parseInt(e.target.value, 10);
        if (yv > 0 && yv < 10000) { found.year = yv; delete found.first; }
        draw(); if (found.items.length) month = found.items[0].at; draw();
        return;
      }
      if (found && e.target.hasAttribute('data-oc-ffirst')) {
        var fv = fromInputs(e.target.value, '');
        if (!isNaN(fv)) { found.first = fv; delete found.year; month = fv; }
        draw();
        return;
      }
      var k = e.target.getAttribute('data-oc-show');
      if (k) { var n = Object.assign({}, c, { show: Object.assign(showOf(c), {}) }); n.show[k] = e.target.checked; commit(n); return; }
      if (e.target.hasAttribute('data-oc-time')) { var n2 = Object.assign({}, c, { show: showOf(c) }); n2.show.time = e.target.value; commit(n2); return; }
      if (e.target.hasAttribute('data-oc-who')) {
        var id = e.target.closest('[data-oc-ev]').getAttribute('data-oc-ev');
        commit(Object.assign({}, c, { events: c.events.map(function (x) { return x.id === id ? Object.assign({}, x, { who: e.target.value }) : x; }) }));
        return;
      }
      if (e.target.hasAttribute('data-oc-sd') || e.target.hasAttribute('data-oc-st')) {
        var st = fromInputs(box.querySelector('[data-oc-sd]').value, box.querySelector('[data-oc-st]').value);
        if (isNaN(st)) return;
        var n3 = Object.assign({}, c, { start: st });
        if (!c.now) n3.now = st;   // a new clock starts where the operation does
        month = st;
        commit(n3, 'Start set.');
      }
    });
    w.addEventListener('click', function (e) {
      if (!c) return;
      var nav = e.target.closest('[data-oc-month]');
      if (nav) { var md = dt(month); month = Date.UTC(md.getUTCFullYear(), md.getUTCMonth() + +nav.getAttribute('data-oc-month'), 1); draw(); return; }
      if (e.target.closest('[data-oc-setnow]')) {
        var nt = fromInputs(box.querySelector('[data-oc-nd]').value, box.querySelector('[data-oc-nt]').value);
        if (!isNaN(nt)) commit(moved(c, nt), 'The clock is set.');
        return;
      }
      if (e.target.closest('[data-oc-tostart]')) { ask('Put the clock back to the start?').then(function (y) { if (y) commit(moved(Object.assign({}, c, { running: false }), c.start), 'Back to the start.'); }); return; }
      if (e.target.closest('[data-oc-new]')) { editing = 'new'; draw(); var ti = box.querySelector('[data-oc-ft]'); if (ti) ti.focus(); return; }
      if (e.target.closest('[data-oc-fx]')) { editing = ''; draw(); return; }
      var row = e.target.closest('[data-oc-ev]');
      if (row && e.target.closest('[data-oc-edit]')) { editing = row.getAttribute('data-oc-ev'); draw(); return; }
      if (row && e.target.closest('[data-oc-del]')) {
        var did = row.getAttribute('data-oc-ev');
        commit(Object.assign({}, c, { events: c.events.filter(function (x) { return x.id !== did; }) }), 'Removed.');
        return;
      }
      var fs = e.target.closest('[data-oc-fsave]');
      if (fs) {
        var f = fs.closest('[data-oc-form]'), fid = f.getAttribute('data-oc-form');
        var title = f.querySelector('[data-oc-ft]').value.trim(), hv = f.querySelector('[data-oc-fh]').value;
        var at = fromInputs(f.querySelector('[data-oc-fd]').value, hv);
        if (!title || isNaN(at)) { msg = 'An event needs a name and a date.'; draw(); return; }
        var ev = { id: fid === 'new' ? uid() : fid, title: title, at: at, allDay: !hv, who: f.querySelector('[data-oc-fw]').value };
        editing = '';
        commit(Object.assign({}, c, { events: (c.events || []).filter(function (x) { return x.id !== ev.id; }).concat([ev]) }), fid === 'new' ? 'Added.' : 'Saved.');
        return;
      }
      if (e.target.closest('[data-oc-from]')) {
        if (!V.picker) return;
        V.picker({
          title: 'The note with the timeline', onPick: function (path) {
            var n = V.get(path), items = parseTimeline(n ? n.content : '', c.start || current(c));
            var have = {};
            (c.events || []).forEach(function (x) { have[x.at + '|' + x.title.toLowerCase()] = true; });
            items.forEach(function (x) { x.dup = !!have[x.at + '|' + x.title.toLowerCase()]; });
            found = { title: V.title ? V.title(path) : path, orig: items, items: items };
            if (items.length) month = items[0].at;
            draw();
          }
        });
        return;
      }
      if (e.target.closest('[data-oc-fcancel]')) { found = null; draw(); return; }
      if (e.target.closest('[data-oc-move]')) { moving = !moving; draw(); return; }
      var agd = e.target.closest('[data-oc-agdel]');
      if (agd) {
        var aid = agd.closest('[data-oc-agid]').getAttribute('data-oc-agid');
        ask('Delete this Agent\'s event?').then(function (y) { if (y) hfb().then(function (f) { return removeAgentEvent(f, opRec.cell_id, aid); }).catch(function (err) { msg = 'Not deleted: ' + ((err && err.message) || err); draw(); }); });
        return;
      }
      if (e.target.closest('[data-oc-mx]')) { moving = false; draw(); return; }
      if (e.target.closest('[data-oc-mgo]')) {
        var yi = box.querySelector('[data-oc-myear]'), ny = parseInt(yi.value, 10), was = parseInt(yi.getAttribute('data-was'), 10);
        var days = parseInt(box.querySelector('[data-oc-mdays]').value, 10) || 0, also = box.querySelector('[data-oc-mclock]').checked;
        var setY = ny > 0 && ny < 10000 && ny !== was;
        if (!setY && !days) { moving = false; draw(); return; }
        function mv(ms) { if (!ms) return ms; var t2 = setY ? withYear(ms, ny) : ms; return t2 + days * DAY; }
        var n5 = Object.assign({}, c, { events: (c.events || []).map(function (x) { return Object.assign({}, x, { at: mv(x.at) }); }) });
        if (also) {
          var curT = current(c);
          n5.start = mv(c.start);
          n5.now = mv(curT);
          if (n5.running) n5.run_from = Date.now();
        }
        moving = false;
        month = n5.now || (n5.events[0] && n5.events[0].at) || month;
        commit(n5, 'Moved' + (setY ? ' into ' + ny : '') + (days ? (setY ? ' and' : '') + ' by ' + days + ' day' + (Math.abs(days) === 1 ? '' : 's') : '') + '.');
        return;
      }
      if (e.target.closest('[data-oc-fadd]')) {
        var who = box.querySelector('[data-oc-fwho]').value, add = [];
        Array.prototype.forEach.call(box.querySelectorAll('[data-oc-fi]'), function (cb) { if (cb.checked) { var x = found.items[+cb.getAttribute('data-oc-fi')]; add.push({ id: uid() + add.length, title: x.title, at: x.at, allDay: x.allDay, who: who }); } });
        found = null;
        var n4 = Object.assign({}, c, { events: (c.events || []).concat(add) });
        if (!n4.start && add.length) { n4.start = Date.UTC(dt(add[0].at).getUTCFullYear(), dt(add[0].at).getUTCMonth(), dt(add[0].at).getUTCDate()); }
        if (!n4.now && n4.start) n4.now = n4.start;
        commit(n4, add.length + ' event' + (add.length === 1 ? '' : 's') + ' added.');
      }
    });
    return w;
  }

  /* The Play block: the face, the moves, the next event. opId() gives the
     session's operation (it can change). */
  var STEPS = [[-30, '−30m'], [30, '+30m'], [60, '+1h'], [120, '+2h'], [240, '+4h']];
  function block(host, o) {
    o = o || {};
    var opId = '', c = null, off = null, offAg = null, agents = [], tick = 0, busy = false, setOpen = false, lastVis = null, err = '';
    function op() { return typeof o.opId === 'function' ? o.opId() : o.opId; }
    function next() {
      var t = current(c);
      var ag = agents.map(function (e) { return { at: e.at, allDay: e.allDay, title: (e.name ? e.name + ': ' : '') + e.title, who: 'agent' }; });
      return (c.events || []).concat(ag).filter(function (e) { return e.at > t; }).sort(function (a, b) { return a.at - b.at; })[0] || null;
    }
    function draw() {
      if (!host.isConnected) return stop();
      if (!opId) { host.innerHTML = '<div class="oc-blk"><p class="oc-small">' + esc(o.noOp || 'Pick a session with an operation: its clock shows here.') + '</p></div>'; return; }
      if (!c) { host.innerHTML = '<div class="oc-blk"><p class="oc-small">' + esc(err || 'Loading the clock…') + '</p></div>'; return; }
      if (!c.now) { host.innerHTML = '<div class="oc-blk"><p class="oc-small">This operation\'s clock isn\'t set yet.</p><button type="button" class="vn-btn p" data-oc-prep>Set it up</button></div>'; return; }
      var nx = next(), t = current(c), s = showOf(c);
      var v = toInputs(t);
      host.innerHTML = '<div class="oc-blk">' + faceHtml(c, 'handler', t) +
        '<div class="oc-steps">' + STEPS.map(function (x) { return '<button type="button" class="vn-btn" data-oc-step="' + x[0] + '">' + x[1] + '</button>'; }).join('') +
        '<button type="button" class="vn-btn" data-oc-morning>Next day 08:00</button><button type="button" class="vn-btn" data-oc-set>Set…</button>' +
        '<button type="button" class="vn-btn' + (c.running ? ' p' : '') + '" data-oc-run>' + (c.running ? '❚❚ Pause' : '▶ Run') + '</button></div>' +
        (setOpen ? '<div class="oc-row"><input type="date" class="oc-in" data-oc-sd value="' + v[0] + '"><input type="time" class="oc-in" data-oc-st value="' + v[1] + '"><button type="button" class="vn-btn p" data-oc-setok>Set</button><button type="button" class="vn-btn" data-oc-setx>Cancel</button></div>' : '') +
        (nx ? '<div class="oc-next">Next: <b>' + esc(when(nx)) + '</b> ' + esc(nx.title) + ' <span>(' + esc(nx.who === 'agent' ? 'an Agent\'s' : WHO[nx.who] || nx.who) + ')</span> · in ' + esc(inLeft(nx.at - t)) + '</div>' : '') +
        '<div class="oc-seen">Agents see: ' + (s.clock ? [s.date ? 'date' : '', s.weekday ? 'weekday' : '', s.time === 'exact' ? 'time' : s.time === 'part' ? 'part of day' : '', s.moon ? 'moon' : '', s.events ? 'events' : '', s.calendar ? 'calendar' : ''].filter(Boolean).join(', ') || 'nothing' : 'nothing (the clock is off for them)') +
        ' · <button type="button" class="oc-link" data-oc-prep>Clock settings</button></div></div>';
    }
    function commit(n) {
      if (busy) return;
      busy = true; c = n; draw();
      save(opId, c).then(function () { busy = false; lastVis = visKey(c); }, function (e) { busy = false; err = 'Not saved: ' + ((e && (e.code || e.message)) || e); draw(); });
    }
    function bind() {
      var id = op() || '';
      if (id === opId) return;
      if (off) off();
      if (offAg) { offAg(); offAg = null; }
      opId = id; c = null; err = ''; agents = []; draw();
      var T2 = window.dgTapes, rec = id && T2 && T2.operation ? T2.operation(id) : null;
      if (id && rec && rec.cell_id) offAg = watchCellEvents(rec.cell_id, id, function (list) { agents = list; draw(); });
      if (id) off = watchOwn(id, function (x) { if (!busy) { c = x; if (lastVis === null) lastVis = visKey(c); draw(); } });
    }
    function loop() {
      bind();
      if (c && c.running) {
        draw();
        // A "Once it's passed" event just passed: the Agents' copy gets it.
        var k = visKey(c);
        if (lastVis !== null && k !== lastVis && !busy) { lastVis = k; save(opId, c).catch(function () {}); }
      }
    }
    host.addEventListener('click', function (e) {
      if (e.target.closest('[data-oc-prep]')) { prep(opId, o.opName ? o.opName(opId) : opId); return; }
      if (!c) return;
      var st = e.target.closest('[data-oc-step]');
      if (st) { commit(moved(c, current(c) + +st.getAttribute('data-oc-step') * MIN)); return; }
      if (e.target.closest('[data-oc-morning]')) { commit(moved(c, nextMorning(current(c)))); return; }
      if (e.target.closest('[data-oc-run]')) { var n = Object.assign({}, c); n.now = current(c); n.running = !c.running; n.run_from = n.running ? Date.now() : 0; commit(n); return; }
      if (e.target.closest('[data-oc-set]')) { setOpen = !setOpen; draw(); return; }
      if (e.target.closest('[data-oc-setx]')) { setOpen = false; draw(); return; }
      if (e.target.closest('[data-oc-setok]')) {
        var to = fromInputs(host.querySelector('[data-oc-sd]').value, host.querySelector('[data-oc-st]').value);
        setOpen = false;
        if (!isNaN(to)) commit(moved(c, to)); else draw();
      }
    });
    function stop() { if (off) off(); off = null; if (offAg) offAg(); offAg = null; clearInterval(tick); }
    bind();
    tick = setInterval(loop, 15000);
    var fast = setInterval(function () { if (!host.isConnected) { clearInterval(fast); stop(); return; } if (c && c.running && !setOpen) draw(); }, 1000);
    return { refresh: function () { bind(); draw(); }, destroy: function () { clearInterval(fast); stop(); } };
  }

  /* ── The Agents' side (Field Notes) ── */
  // The Cell's operation with its clock on (the one moved most recently).
  function pick(ops) {
    return (ops || []).filter(function (o) { return o && o.clock && o.clock.on; })
      .sort(function (a, b) { return (b.clock.updated_at || 0) - (a.clock.updated_at || 0); })[0] || null;
  }
  function chipHtml(pub) {
    if (!pub || !pub.on) return '';
    var t = current(pub), s = pub.show || {};
    var main = s.time === 'exact' ? time(t) : s.time === 'part' ? part(t) : '';
    var line = (s.date || s.weekday) ? date(t, { weekday: s.weekday, date: s.date, short: true }) : '';
    var sub = s.moon ? moon(t).name : '';
    if (!main && !line && !sub) return '';
    return '<div class="oc-chip oc-paper">' + (s.moon ? moonSvg(moon(t).f, 22) : '') + (main ? '<span class="oc-tm' + (s.time === 'part' ? ' part' : '') + '">' + esc(main) + '</span>' : '') +
      '<span class="oc-dt">' + (line ? '<b>' + esc(line) + '</b>' : '') + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span></div>';
  }
  /* ── The Agents' own events (2027-01-03): cells/{cellId}/clock_events,
     { op, by, name, title, at, allDay, priv, created_at } -- Only me
     (priv) or My Cell; each Agent changes only their own, the Handler
     sees them all (firestore.rules). ── */
  function evCol(f, cellId) { return f.firestore().collection('cells').doc(cellId).collection('clock_events'); }
  // An Agent's view: the Cell's shared ones and their own private ones.
  function watchAgentEvents(f, cellId, opId, code, cb) {
    var shared = [], mine = [], offs = [];
    function send() {
      var by = {};
      shared.concat(mine).forEach(function (e) { by[e.id] = e; });
      cb(Object.keys(by).map(function (k) { return by[k]; }));
    }
    function rows(snap) { var out = []; snap.forEach(function (d) { out.push(Object.assign({ id: d.id }, d.data() || {})); }); return out; }
    try {
      offs.push(evCol(f, cellId).where('op', '==', opId).where('priv', '==', false).onSnapshot(function (sn) { shared = rows(sn); send(); }, function () {}));
      offs.push(evCol(f, cellId).where('op', '==', opId).where('by', '==', code).onSnapshot(function (sn) { mine = rows(sn); send(); }, function () {}));
    } catch (e) { /* no live reads: none shown */ }
    return function () { offs.forEach(function (o) { try { o(); } catch (e) { /* gone */ } }); };
  }
  function saveAgentEvent(f, cellId, ev) {
    var doc = { op: ev.op, by: ev.by, name: String(ev.name || '').slice(0, 80), title: String(ev.title || '').trim().slice(0, 200), at: +ev.at, allDay: !!ev.allDay, priv: !!ev.priv, created_at: ev.created_at || Date.now() };
    var col = evCol(f, cellId);
    return ev.id ? col.doc(ev.id).set(doc).then(function () { return ev.id; }) : col.add(doc).then(function (r) { return r.id; });
  }
  function removeAgentEvent(f, cellId, id) { return evCol(f, cellId).doc(id).delete(); }
  // The Handler's view: every Agent's, for one operation.
  function watchCellEvents(cellId, opId, cb) {
    var off = null, dead = false;
    if (!cellId || !opId) { cb([]); return function () {}; }
    hfb().then(function (f) {
      if (dead) return;
      try {
        off = evCol(f, cellId).where('op', '==', opId).onSnapshot(function (sn) { var out = []; sn.forEach(function (d) { out.push(Object.assign({ id: d.id }, d.data() || {})); }); cb(out); }, function () { cb([]); });
      } catch (e) { cb([]); }
    });
    return function () { dead = true; if (off) off(); };
  }

  // When words say when: a date, a weekday ("Thursday" = the next one after
  // now), a time; otherwise now. Returns { at, allDay }.
  var WDAY = [['sunday', 'vasárnap', 'søndag'], ['monday', 'hétfő', 'mandag'], ['tuesday', 'kedd', 'tirsdag'], ['wednesday', 'szerda', 'onsdag'], ['thursday', 'csütörtök', 'torsdag'], ['friday', 'péntek', 'fredag'], ['saturday', 'szombat', 'lørdag']];
  function readWhen(text, nowMs) {
    var s = String(text || ''), low = fold(s), now = dt(nowMs || Date.now()), day = null, allDay = true, h = 0, mi = 0;
    // A date anywhere in the words.
    for (var i = 0; i < s.length && day === null; i++) {
      if (i && /[\wÀ-ɏ]/.test(s.charAt(i - 1))) continue;
      var L = lead(s.slice(i));
      if (L && L.m !== undefined) { day = Date.UTC(L.y || now.getUTCFullYear(), L.m, L.d); if (L.h !== undefined) { allDay = false; h = L.h; mi = L.min; } }
    }
    if (day === null) {
      var dn = null;
      WDAY.forEach(function (names, k) { names.forEach(function (n) { if (dn === null && new RegExp('(^|[^a-z])' + fold(n) + '([^a-z]|$)').test(low)) dn = k; }); });
      if (/\b(tomorrow|holnap|i morgen)\b/.test(low)) day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      else if (dn !== null) { var add = (dn - now.getUTCDay() + 7) % 7 || 7; day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + add); }
    }
    if (allDay) {
      var tm = /(^|[^\d])(\d{1,2}):(\d{2})(?!\d)/.exec(s);
      if (tm && +tm[2] < 24 && +tm[3] < 60) { allDay = false; h = +tm[2]; mi = +tm[3]; }
    }
    if (day === null) {
      day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      if (allDay) { allDay = false; h = now.getUTCHours(); mi = now.getUTCMinutes(); }
    }
    return { at: day + (allDay ? 0 : h * HOUR + mi * MIN), allDay: allDay };
  }

  // The little form an Agent fills in (the Calendar tab, the Notes page).
  // o: { title, at, allDay, priv, heading, onSave(ev) -> Promise, onRemove? }
  function askEvent(o) {
    var v = toInputs(o.at || Date.now()), priv = o.priv !== false;
    var w = document.createElement('div');
    w.className = 'oc-ask';
    w.innerHTML = '<div class="oc-askbox" role="dialog" aria-label="' + esc(o.heading || 'Calendar') + '"><div class="oc-askh"><b>' + esc(o.heading || 'Add to the calendar') + '</b><button type="button" data-oc-ax aria-label="Close">✕</button></div>' +
      '<input type="text" class="oc-in" data-oc-at maxlength="200" placeholder="What happens" value="' + esc(o.title || '') + '">' +
      '<div class="oc-row"><input type="date" class="oc-in" data-oc-ad value="' + v[0] + '"><input type="time" class="oc-in" data-oc-ah value="' + (o.allDay ? '' : v[1]) + '" title="Leave empty for all day"></div>' +
      '<div class="oc-row"><span class="oc-seg"><button type="button" data-oc-ap="1"' + (priv ? ' class="on"' : '') + '>Only me</button><button type="button" data-oc-ap="0"' + (priv ? '' : ' class="on"') + '>My Cell</button></span></div>' +
      '<div class="oc-row"><button type="button" class="oc-b p" data-oc-as>' + esc(o.id ? 'Save' : 'Add to calendar') + '</button>' + (o.onRemove ? '<button type="button" class="oc-b" data-oc-arm>Delete</button>' : '') + '<button type="button" class="oc-b" data-oc-ax>Cancel</button><span class="oc-small" data-oc-amsg></span></div></div>';
    document.body.appendChild(w);
    var ti = w.querySelector('[data-oc-at]');
    setTimeout(function () { ti.focus(); }, 0);
    w.addEventListener('click', function (e) {
      if (e.target === w || e.target.closest('[data-oc-ax]')) { w.remove(); return; }
      var pb = e.target.closest('[data-oc-ap]');
      if (pb) { priv = pb.getAttribute('data-oc-ap') === '1'; Array.prototype.forEach.call(w.querySelectorAll('[data-oc-ap]'), function (x) { x.classList.toggle('on', x === pb); }); return; }
      var msg = w.querySelector('[data-oc-amsg]');
      if (e.target.closest('[data-oc-arm]')) { msg.textContent = 'Deleting…'; o.onRemove().then(function () { w.remove(); }, function (err) { msg.textContent = 'Not deleted: ' + ((err && (err.code || err.message)) || err); }); return; }
      if (e.target.closest('[data-oc-as]')) {
        var hv = w.querySelector('[data-oc-ah]').value, at = fromInputs(w.querySelector('[data-oc-ad]').value, hv);
        if (!ti.value.trim() || isNaN(at)) { msg.textContent = 'It needs words and a date.'; return; }
        msg.textContent = 'Saving…';
        o.onSave({ title: ti.value.trim(), at: at, allDay: !hv, priv: priv }).then(function () { w.remove(); }, function (err) { msg.textContent = 'Not saved: ' + ((err && (err.code || err.message)) || err); });
      }
    });
    return w;
  }

  // The Agents' page. mine: this Agent's own and the Cell's shared events; code: the Agent's.
  function pageHtml(pub, opName, monthMs, mine, code) {
    if (!pub || !pub.on) return '<p class="oc-small">No operation clock is running for your Cell.</p>';
    var t = current(pub), s = pub.show || {};
    var hd = (s.events ? (pub.events || []) : []).map(function (e) { return Object.assign({ who: 'handler' }, e); });
    var ag = (mine || []).map(function (e) { return Object.assign({}, e, { who: e.by === code ? (e.priv ? 'mine' : 'minecell') : 'cell' }); });
    var evs = hd.concat(ag).sort(function (a, b) { return a.at - b.at; });
    var up = evs.filter(function (e) { return e.at > t; }), before = evs.filter(function (e) { return e.at <= t; }).reverse();
    function tag(e) {
      if (e.who === 'handler') return '<span class="oc-tag hd">Handler</span>';
      if (e.who === 'mine') return '<span class="oc-tag me">Only me</span>';
      return '<span class="oc-tag cl">' + esc((e.who === 'minecell' ? 'You' : e.name || 'An Agent') + ' · Cell') + '</span>';
    }
    function list(a) {
      return a.map(function (e) {
        var own = e.who === 'mine' || e.who === 'minecell';
        return '<div class="oc-ev oc-aev' + (e.at <= t ? ' past' : '') + '"' + (own ? ' data-oc-aid="' + esc(e.id) + '"' : '') + '><span class="oc-evt">' + esc(when(e)) + '</span><span class="oc-evn">' + esc(e.title) + '</span>' + tag(e) +
          (own ? '<button type="button" class="oc-b oc-aed" data-oc-aedit aria-label="Change it">✎</button>' : '') + '</div>';
      }).join('');
    }
    var canAdd = !!code;
    return (opName ? '<div class="oc-op">' + esc(opName) + '</div>' : '') + faceHtml(pub, 'agent', t) +
      '<h4 class="oc-h oc-hrow">Coming up' + (canAdd ? '<button type="button" class="oc-b p" data-oc-anew>+ My event</button>' : '') + '</h4>' + (up.length ? list(up) : '<p class="oc-small">Nothing noted.</p>') +
      (before.length ? '<h4 class="oc-h">Earlier</h4>' + list(before) : '') +
      (s.calendar ? '<div class="oc-calbox">' + calendarHtml(monthMs || t, evs, t, { moon: !!s.moon }) + '</div>' : '');
  }

  (function styles() {
    if (document.getElementById('oc-style')) return;
    var st = document.createElement('style');
    st.id = 'oc-style';
    st.textContent = [
      '.oc-face,.oc-chip{display:flex;align-items:center;gap:12px;background:#1d1914;color:#f2e8d2;padding:10px 14px;font-family:"Courier Prime",monospace}',
      '.oc-face .oc-tm{font-family:"Special Elite",monospace;font-size:38px;line-height:1;color:#f4d78a;letter-spacing:.03em}',
      '.oc-tm.part{font-size:24px}',
      '.oc-face .oc-dt,.oc-chip .oc-dt{display:flex;flex-direction:column;font-size:12.5px;line-height:1.45}',
      '.oc-face .oc-dt b{font-size:13.5px;letter-spacing:.06em;text-transform:uppercase}',
      '.oc-run{font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;color:#8fc46a}',
      '.oc-none{font-size:13px;opacity:.8}',
      '.oc-chip{padding:7px 10px;gap:10px;margin:0 0 10px}',
      '.oc-chip .oc-tm{font-family:"Special Elite",monospace;font-size:24px;line-height:1;color:#f4d78a}',
      '.oc-chip .oc-tm.part{font-size:17px}',
      '.oc-chip .oc-dt{font-size:11.5px}',
      '.oc-moon{flex:none;display:block}',
      '.oc-hrow{display:flex;justify-content:space-between;align-items:center;gap:8px}',
      '.oc-aev{grid-template-columns:minmax(110px,auto) 1fr auto auto}',
      '.oc-tag{font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;padding:1px 6px;border:1px solid;white-space:nowrap}',
      '.oc-tag.hd{color:#8e1d17;border-color:#8e1d17}.oc-tag.me{color:#2f5f8a;border-color:#2f5f8a}.oc-tag.cl{color:#2f4a22;border-color:#2f4a22}',
      '.oc-b{font:inherit;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;border:1px solid #5a4e38;background:#f6efdf;color:#2a2418;padding:5px 9px;cursor:pointer}',
      '.oc-b.p{background:#8e1d17;border-color:#8e1d17;color:#fff}',
      '.oc-aed{padding:2px 7px}',
      '.oc-ask{position:fixed;inset:0;z-index:2147483300;background:rgba(10,8,6,.55);display:flex;align-items:flex-start;justify-content:center;padding:14vh 14px}',
      '.oc-askbox{width:100%;max-width:420px;background:#fffaf0;color:#2a2418;border:1px solid #bfae88;box-shadow:0 14px 40px rgba(0,0,0,.45);padding:12px 14px;display:grid;gap:8px;font-family:"Courier Prime",monospace}',
      '.oc-askh{display:flex;justify-content:space-between;align-items:center}.oc-askh b{font-family:"Special Elite",monospace;font-weight:400;font-size:18px}.oc-askh button{border:0;background:none;font-size:16px;cursor:pointer;color:#5a4e38}',
      '.oc-askbox .oc-in{background:#fff;color:#2a2418;border-color:#c9bb98}',
      '.oc-seg{display:inline-flex;border:1px solid #5a4e38}.oc-seg button{font:inherit;font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;border:0;background:none;color:#2a2418;padding:5px 10px;cursor:pointer}.oc-seg button.on{background:#2a2418;color:#fff}',
      // The paper card (Field Notes): white card, red ink, a faint red top line.
      '.oc-paper{position:relative;background:#fffaf0;color:#2a2418;border:1px solid #bfae88;box-shadow:2px 2px 0 rgba(90,70,40,.18)}',
      '.oc-paper::before{content:"";position:absolute;left:0;right:0;top:22px;border-top:1px solid rgba(178,40,40,.32);pointer-events:none}',
      '.oc-paper .oc-tm{color:#8e1d17}',
      '.oc-paper .oc-dt span{color:#5a4e38}',
      '.oc-paper .oc-dt b{color:#2a2418}',
      '.oc-paper .oc-moon circle:first-child{stroke:rgba(60,50,35,.5)}',
      '.oc-chip.oc-paper::before{top:16px}',
      '.oc-blk{display:flex;flex-direction:column;gap:8px;padding:2px}',
      '.oc-steps{display:flex;flex-wrap:wrap;gap:5px}',
      '.oc-steps .vn-btn{padding:5px 9px;font-size:10.5px}',
      '.oc-next{font-size:12.5px;color:var(--ink-2,#4a3f2c)}.oc-next b{color:var(--red-ink,#8e1d17)}.oc-next span{color:var(--ink-3,#7a6d55)}',
      '.oc-seen{font-size:11px;color:var(--ink-3,#7a6d55)}',
      '.oc-link{border:0;background:none;padding:0;font:inherit;color:var(--red-ink,#8e1d17);text-decoration:underline;cursor:pointer}',
      '.oc-small{font-size:12px;color:var(--ink-3,#7a6d55);margin:4px 0}',
      '.oc-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}',
      '.oc-in{border:1px solid var(--edge-hairline,#cdbf9f);background:var(--surface-card,#fffdf6);color:var(--ink,#2a2418);padding:6px 8px;font:inherit;font-size:13px}',
      '.oc-prep h4,.oc-h{font-size:10.5px;letter-spacing:.18em;text-transform:uppercase;color:var(--ink-2,#4a3f2c);margin:16px 0 6px}',
      '.oc-sws{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:4px 18px}',
      '.oc-sw{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px;padding:4px 0;border-bottom:1px dashed var(--edge-hairline,#cdbf9f)}',
      '.oc-sw input[type=checkbox]{width:18px;height:18px;accent-color:#2f4a22}',
      '.oc-ev{display:grid;grid-template-columns:minmax(118px,auto) 1fr auto auto auto;gap:8px;align-items:center;font-size:12.5px;padding:6px 0;border-bottom:1px dashed var(--edge-hairline,#cdbf9f)}',
      '.oc-ev.past{opacity:.6}.oc-evt{color:var(--ink-3,#7a6d55);font-size:11.5px;white-space:nowrap}.oc-evn{min-width:0;overflow-wrap:anywhere}',
      '.oc-who{padding:3px 6px;font-size:11.5px}',
      '.oc-evform{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;border:1px solid var(--edge-line,#a89773);margin:6px 0}',
      '.oc-evform [data-oc-ft]{flex:1 1 220px}',
      '.oc-msg{font-size:11.5px;color:var(--ink-2,#4a3f2c)}',
      '.oc-yr{background:rgba(184,137,42,.14);border:1px solid rgba(184,137,42,.6);padding:6px 10px;margin:6px 0}',
      '.oc-yr .oc-row{margin:4px 0}',
      '.oc-found{border:1px solid var(--edge-strong,#5a4e38);padding:10px;margin:8px 0;font-size:12.5px;max-height:46vh;overflow:auto}',
      '.oc-fi{display:flex;gap:8px;align-items:baseline;padding:3px 0}.oc-fi i{font-style:normal;color:var(--ink-3,#7a6d55);min-width:150px;white-space:nowrap}.oc-fi small{color:var(--ink-3,#7a6d55)}',
      '.oc-cal-h{display:flex;align-items:center;justify-content:space-between;margin:2px 0 6px}.oc-cal-h b{font-family:"Special Elite",monospace;font-weight:400;font-size:17px}',
      '.oc-nav{border:1px solid var(--edge-line,#a89773);background:none;color:inherit;font:inherit;padding:0 9px;cursor:pointer}',
      '.oc-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px;font-size:11px}',
      '.oc-wd{font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3,#7a6d55);text-align:center;padding:2px 0}',
      '.oc-d{position:relative;min-height:52px;background:var(--surface-card,#fffdf6);border:1px solid var(--edge-hairline,#cdbf9f);padding:3px 4px;overflow:hidden}',
      '.oc-d.o{opacity:.3}.oc-d.today{outline:2px solid var(--red-ink,#8e1d17);outline-offset:-2px}',
      '.oc-n{font-weight:700}.oc-d .oc-moon{position:absolute;right:3px;top:3px}',
      '.oc-e{display:block;margin-top:3px;font-size:9.5px;line-height:1.25;background:rgba(142,29,23,.12);color:var(--red-ink,#8e1d17);padding:1px 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.oc-e.ag{background:rgba(47,95,138,.14);color:#2f5f8a}',
      '.oc-e.me{background:rgba(42,36,24,.1);color:var(--ink-2,#4a3f2c)}',
      '.oc-op{font-size:10.5px;letter-spacing:.16em;text-transform:uppercase;color:var(--ink-3,#7a6d55);margin:0 0 6px}',
      '@media (max-width:560px){.oc-ev{grid-template-columns:1fr auto;}.oc-ev.oc-aev{grid-template-columns:1fr auto auto}.oc-ev .oc-evt{grid-column:1/-1}.oc-face .oc-tm{font-size:32px}.oc-d{min-height:42px}.oc-e{display:none}.oc-d .oc-moon{position:static;margin-top:2px}}'
    ].join('\n');
    document.head.appendChild(st);
  })();

  window.dgOpClock = {
    current: current, time: time, part: part, date: date, when: when, moon: moon, moonSvg: moonSvg,
    parseTimeline: parseTimeline, visibleEvents: visibleEvents, project: project,
    load: load, save: save, prep: prep, block: block, faceHtml: faceHtml, calendarHtml: calendarHtml,
    pick: pick, chipHtml: chipHtml, pageHtml: pageHtml, nextMorning: nextMorning, SHOW: SHOW,
    watchAgentEvents: watchAgentEvents, saveAgentEvent: saveAgentEvent, removeAgentEvent: removeAgentEvent, watchCellEvents: watchCellEvents,
    readWhen: readWhen, askEvent: askEvent
  };
})();
