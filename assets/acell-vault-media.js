/* A-Cell's notes vault, the parts Obsidian draws from outside the note
   (2026-12-30):
   - Callouts styled by the Callout Studio plugin. Its settings (data.json,
     a backup exported from it, or its CSS snapshot) are imported once in
     the Notes vault settings and kept in vault_meta/callouts; every note
     then draws [!id] callouts -- block, heading and inline -- in the
     vault's colours and icons.
   - Pictures (![[name.png]]). The phone sync sends notes only, so A-Cell
     keeps its own copy of each picture in Storage (vault-images/), matched
     by file name (vault_meta/images). A note with missing pictures asks
     for them each time it opens.
   Handler-only, like the vault itself. Used by assets/acell-vault.js. */
(function () {
  'use strict';

  // Lucide icons (lucide-static 1.84.0, ISC licence): Obsidian's own
  // callouts' and the Handler's. data.json names a Lucide icon without its
  // artwork, so any other one is fetched once at import (LUCIDE_CDN) and
  // saved with the callouts.
  var LUCIDE = {"pencil":"<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>","clipboard-list":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"M12 11h4\"/><path d=\"M12 16h4\"/><path d=\"M8 11h.01\"/><path d=\"M8 16h.01\"/>","info":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>","circle-check":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16 9-5.5 5.5L8 12\"/>","flame":"<path d=\"M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4\"/>","check":"<path d=\"M20 6 9 17l-5-5\"/>","circle-help":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5\"/><path d=\"M12 17h.01\"/>","triangle-alert":"<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>","x":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>","zap":"<path d=\"M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z\"/>","bug":"<path d=\"M12 20v-9\"/><path d=\"M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M21 21a4 4 0 0 0-3.81-4\"/><path d=\"M21 5a4 4 0 0 1-3.55 3.97\"/><path d=\"M22 13h-4\"/><path d=\"M3 21a4 4 0 0 1 3.81-4\"/><path d=\"M3 5a4 4 0 0 0 3.55 3.97\"/><path d=\"M6 13H2\"/><path d=\"m8 2 1.88 1.88\"/><path d=\"M9 7.13V6a3 3 0 1 1 6 0v1.13\"/>","list":"<path d=\"M3 5h.01\"/><path d=\"M3 12h.01\"/><path d=\"M3 19h.01\"/><path d=\"M8 5h13\"/><path d=\"M8 12h13\"/><path d=\"M8 19h13\"/>","quote":"<path d=\"M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\"/><path d=\"M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\"/>","dices":"<rect width=\"12\" height=\"12\" x=\"2\" y=\"10\" rx=\"2\" ry=\"2\"/><path d=\"m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6\"/><path d=\"M6 18h.01\"/><path d=\"M10 14h.01\"/><path d=\"M15 6h.01\"/><path d=\"M18 9h.01\"/>","book-open":"<path d=\"M12 5v16\"/><path d=\"M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z\"/>","brain":"<path d=\"M12 18V5\"/><path d=\"M15 13a4.17 4.17 0 01-3-4 4.17 4.17 0 01-3 4\"/><path d=\"M17.707 6.294A3 3 0 1012 5a3 3 0 10-5.707 1.294\"/><path d=\"M17.996 5.125a4 4 0 012.526 5.77\"/><path d=\"M18 18a4 4 0 002-7.465\"/><path d=\"M19.967 17.482a4 4 0 11-7.967.517 4 4 0 11-7.967-.517\"/><path d=\"M6 18a4 4 0 01-2-7.465\"/><path d=\"M6.004 5.125a4 4 0 00-2.526 5.77\"/>","eye-closed":"<path d=\"m15 18-.722-3.25\"/><path d=\"M2 8a10.645 10.645 0 0 0 20 0\"/><path d=\"m20 15-1.726-2.05\"/><path d=\"m4 15 1.726-2.05\"/><path d=\"m9 18 .722-3.25\"/>","circle-x":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m15 9-6 6\"/><path d=\"m9 9 6 6\"/>","heart-minus":"<path d=\"m14.876 18.99-1.368 1.323a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5a5.2 5.2 0 0 1-.244 1.572\"/><path d=\"M15 15h6\"/>","swords":"<path d=\"m13 19 6-6\"/><path d=\"M14.5 17.5 3.586 6.586A2 2 0 013 5.172V3h2.172a2 2 0 011.414.586L17.5 14.5\"/><path d=\"m14.828 6.172 2.586-2.586A2 2 0 0118.828 3H21v2.172a2 2 0 01-.586 1.414l-2.586 2.586\"/><path d=\"m16 16 4 4\"/><path d=\"m19 21 2-2\"/><path d=\"m5 14 4 4\"/><path d=\"m5 21-2-2\"/><path d=\"M7.5 16.5 4 20\"/>"};
  // Older Lucide names Obsidian and Callout Studio may store.
  var LUCIDE_OLD = { 'check-circle-2': 'circle-check', 'check-circle': 'circle-check', 'x-circle': 'circle-x', 'help-circle': 'circle-help', 'alert-triangle': 'triangle-alert', 'alert-circle': 'circle-alert' };
  var LUCIDE_CDN = 'https://cdn.jsdelivr.net/npm/lucide-static@1.84.0/icons/';
  function lucideName(name) {
    name = String(name || '').trim().replace(/^lucide-/, '');
    return LUCIDE_OLD[name] || name;
  }

  var IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|heif|tiff?)$/i;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function unesc(s) {
    return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  function fb() { return window.dgAcellApi.handler(); }
  function metaRef(f, d) { return f.firestore().collection('vault_meta').doc(d); }
  function changed() { document.dispatchEvent(new CustomEvent('dg-vault')); }

  /* ── Callouts ── */
  // An id as Obsidian matches it: case, |metadata, dashes or spaces.
  function identity(raw) {
    return unesc(raw).split('|')[0].trim().toLowerCase().replace(/[\s-]+/g, '-');
  }
  var cs = null, byName = {};   // the stored set; identity -> index
  function setCallouts(doc) {
    cs = doc && doc.items && doc.items.length ? doc : null;
    byName = {};
    if (cs) cs.items.forEach(function (it, i) { (it.names || [it.id]).forEach(function (n) { var k = identity(n); if (!(k in byName)) byName[k] = i; }); });
    paint();
  }
  function find(raw) {
    if (!cs) return null;
    var k = identity(raw);
    return k in byName ? { i: byName[k], d: cs.items[byName[k]] } : null;
  }
  // Obsidian's title for a callout written without one: the id, first letter up.
  function defaultTitle(raw, d) {
    var typed = unesc(raw).split('|')[0].trim();
    if (d && identity(d.id) === identity(typed) && d.title) return d.title;
    return typed.charAt(0).toUpperCase() + typed.slice(1);
  }
  function iconHtml(d) {
    if (!d || d.noIcon || !d.icon) return '';
    if (d.icon.e) return '<i class="vn-cs-ic emo" aria-hidden="true">' + esc(d.icon.e) + '</i>';
    return '<i class="vn-cs-ic' + (d.icon.m === false ? ' img' : '') + '" aria-hidden="true"></i>';
  }
  // A block callout: > [!id]+ Title, then its lines (already rendered).
  function block(raw, fold, titleHtml, bodyHtml) {
    var f = find(raw);
    if (!f) return null;
    var head = '<div class="vn-cs-t">' + iconHtml(f.d) + '<span>' + (titleHtml || esc(defaultTitle(raw, f.d))) + '</span></div>';
    var body = bodyHtml ? '<div class="vn-cs-b">' + bodyHtml + '</div>' : '';
    if (fold === '+' || fold === '-') {
      return '<details class="vn-call vn-cs" data-cs="' + f.i + '"' + (fold === '+' ? ' open' : '') + '><summary>' + head + '</summary>' + body + '</details>';
    }
    return '<div class="vn-call vn-cs" data-cs="' + f.i + '">' + head + body + '</div>';
  }
  // A heading callout: ## [!id] Title. text is the heading's text.
  function heading(text) {
    var m = /^\[!([^\]]+)\]\s*(.*)$/.exec(text);
    if (!m) return null;
    var f = find(m[1]);
    if (!f) return null;
    return { i: f.i, icon: iconHtml(f.d), title: m[2], fallback: defaultTitle(m[1], f.d) };
  }
  // Inline callouts in escaped text: [!id] or [!id]{content}.
  function inline(html) {
    if (!cs || html.indexOf('[!') < 0) return html;
    return html.replace(/\[!([^\]\s|][^\]]*)\](?:\{([^{}]*)\})?/g, function (m, raw, content) {
      var f = find(raw);
      if (!f) return m;
      return '<span class="vn-csi" data-cs="' + f.i + '">' + iconHtml(f.d) + '<span>' + (content != null && content.trim() ? content : esc(defaultTitle(raw, f.d))) + '</span></span>';
    });
  }

  // The stylesheet for the imported callouts: each one's colours (the
  // Terminal look takes the dark ones) and its icon.
  function cssColor(v) { return typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%deg]+\))$/i.test(v.trim()) ? v.trim() : ''; }
  function cssUrl(v) {
    return typeof v === 'string' && (/^url\("data:image\/[^"<]*"\)$/i.test(v) || /^url\('data:image\/[^'<]*'\)$/i.test(v) || /^url\(data:image\/[^)\s"'<]*\)$/i.test(v)) ? v : '';
  }
  function cssGrad(v) { return typeof v === 'string' && /^linear-gradient\([\w\s.,#%()-]+\)$/i.test(v) && v.indexOf('</') < 0 && v.indexOf('url') < 0 ? v : ''; }
  function vars(d, k) {
    var out = [], c = cssColor((d.c || [])[k]) || cssColor((d.c || [])[0]);
    if (c) out.push('--cs-c:' + c);
    var bg = (d.bg || [])[k] != null ? (d.bg || [])[k] : (d.bg || [])[0];
    if (bg === 'none') out.push('--cs-bg:transparent');
    else if (cssGrad(bg)) out.push('--cs-bg:' + cssGrad(bg));
    else if (cssColor(bg)) out.push('--cs-bg:' + cssColor(bg));
    var tx = cssColor((d.tx || [])[k]);
    if (tx) out.push('--cs-tx:' + tx);
    return out.join(';');
  }
  function paint() {
    var el = document.getElementById('vn-cs-style');
    if (!cs) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = 'vn-cs-style'; document.head.appendChild(el); }
    var fr = cs.frame || {}, rules = [];
    // Callout Studio's frames: the block's, the heading bar's, the inline pill's.
    function frame(sel, f) {
      if (!f || (f.w == null && f.r == null && !f.sides)) return;
      var w = Math.max(0, Math.min(8, +f.w || 0)), r = Math.max(0, Math.min(30, f.r == null ? 4 : +f.r)), s = f.sides || { left: true };
      rules.push(sel + '{border:0 solid var(--cs-c);border-radius:' + r + 'px;' +
        ['top', 'right', 'bottom', 'left'].map(function (x) { return 'border-' + x + '-width:' + (s[x] ? w : 0) + 'px'; }).join(';') + '}');
    }
    frame('.vn-body .vn-call.vn-cs', fr);
    frame('.vn-body .vn-h.vn-csh', fr.head);
    frame('.vn-body .vn-csi', fr.inl);
    cs.items.forEach(function (d, i) {
      var sel = ':is(.vn-cs,.vn-csh,.vn-csi,.vn-cs-chip)[data-cs="' + i + '"]';
      var l = vars(d, 0), dk = vars(d, 1);
      if (l) rules.push('body ' + sel + '{' + l + '}');
      if (dk && dk !== l) rules.push('body.ac-term ' + sel + '{' + dk + '}');
      var u = d.icon && cssUrl(d.icon.u);
      if (u) rules.push(sel + ' .vn-cs-ic{--cs-ic:' + u + '}');
    });
    el.textContent = rules.join('\n');
  }

  // Lucide/pack artwork as a CSS url().
  function svgUrl(svg) {
    svg = String(svg || '').trim();
    if (!/^<svg[\s>]/i.test(svg)) return '';
    if (!/xmlns=/.test(svg)) svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29') + '")';
  }
  var fetched = {};   // Lucide icons fetched for this import
  function lucideSvg(name) {
    name = lucideName(name);
    var inner = LUCIDE[name] || fetched[name];
    return inner ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>' : '';
  }
  // The Lucide icons a file names that aren't bundled, fetched (8 s at most;
  // one that fails just has no icon).
  function fetchLucide(names) {
    var want = names.map(lucideName).filter(function (n, i, a) { return /^[a-z0-9-]+$/.test(n) && !LUCIDE[n] && !fetched[n] && a.indexOf(n) === i; });
    if (!want.length || !window.fetch) return Promise.resolve();
    return Promise.all(want.map(function (n) {
      var done = new Promise(function (res) { setTimeout(res, 8000); });
      var get = fetch(LUCIDE_CDN + n + '.svg').then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
        var m = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(t || '');
        if (m && !/<script|on\w+=/i.test(m[1])) fetched[n] = m[1].replace(/\s+/g, ' ').trim();
      }).catch(function () {});
      return Promise.race([get, done]);
    }));
  }
  // Masks paint in the callout's colour: strokes and fills drawn in
  // currentColor need a solid colour to show through a mask.
  function solid(svg) { return String(svg).replace(/currentColor/g, 'black'); }

  // data.json, or a backup exported from Callout Studio.
  function fromJson(obj) {
    var list = Array.isArray(obj) ? obj : obj && (obj.callouts || (obj.data && obj.data.callouts));
    if (!Array.isArray(list) || !list.length) throw new Error('No callouts in that file. It should be Callout Studio\'s data.json, a backup exported from it, or its CSS snapshot.');
    var cache = (obj && (obj.iconSvgCache || (obj.data && obj.data.iconSvgCache))) || [];
    var settings = (obj && (obj.settings || (obj.data && obj.data.settings))) || {};
    var pictures = settings.userImages || [];
    function art(icon) {
      if (!icon || !icon.type) return null;
      if (icon.type === 'emoji') return icon.value ? { e: String(icon.value).slice(0, 16) } : null;
      if (icon.type === 'image') {
        var p = pictures.filter(function (x) { return x && x.id === icon.value; })[0];
        if (!p || !p.svg) return null;
        var asMask = !!(icon.recolor && p.monochrome);
        var u = /^data:image\//.test(p.svg) ? 'url("' + p.svg.replace(/"/g, '%22') + '")' : svgUrl(asMask ? solid(p.svg) : p.svg);
        return u ? { u: u, m: asMask } : null;
      }
      var hits = cache.filter(function (c) { return c && c.pack === icon.type && c.name === icon.value && c.svg; });
      var want = icon.type === 'material' ? [icon.style || '', icon.weight || ''].join('') : '';
      var hit = hits.filter(function (c) { return want && String(c.variant || '').indexOf(String(icon.weight || '')) >= 0 && String(c.variant || '').indexOf(icon.style || '') >= 0; })[0] || hits[0];
      var svg = hit ? hit.svg : (icon.type === 'lucide' ? lucideSvg(icon.value) : '');
      var u2 = svg ? svgUrl(solid(svg)) : '';
      return u2 ? { u: u2, m: true } : null;
    }
    function bgOf(d, mode) {
      if (d.transparentBg) return 'none';
      var from = mode ? d.bgColorDark : d.bgColorLight;
      if (!cssColor(from)) return '';
      var g = d.bgGradient, to = g && (mode ? g.toColorDark : g.toColorLight);
      if (g && cssColor(to)) return 'linear-gradient(' + ((+g.angleDeg || 0) % 360) + 'deg, ' + from + ', ' + to + ')';
      return from;
    }
    var items = list.filter(function (d) { return d && d.id; }).map(function (d) {
      var names = [d.id].concat(Array.isArray(d.aliases) ? d.aliases : []);
      return {
        id: String(d.id), title: String(d.displayName || ''), names: names.map(String),
        c: [cssColor(d.colorLight) || cssColor(d.color), cssColor(d.colorDark) || cssColor(d.colorLight) || cssColor(d.color)],
        bg: [bgOf(d, 0), bgOf(d, 1)],
        tx: [cssColor(d.textColorLight), cssColor(d.textColorDark)],
        icon: art(d.icon), noIcon: d.hideIcon === true
      };
    });
    var gs = settings.globalStyle, frame = null;
    function fr(g) { return g && g.borderSides ? { w: g.borderWidth, r: g.borderRadius, sides: g.borderSides } : null; }
    if (gs && gs.borderSides) frame = { w: gs.borderWidth, r: gs.borderRadius, sides: gs.borderSides, head: fr(gs.heading), inl: fr(gs.inline) };
    return { items: items, frame: frame };
  }

  // The CSS snapshot: plain Obsidian callout CSS. The browser reads it on
  // a hidden sample of each callout, and what it draws is what's kept.
  function scopeRules(rules, scope) {
    var out = [];
    Array.prototype.forEach.call(rules, function (r) {
      if (r.type === 1) {
        // A theme class keeps its one extra class of weight over the plain rule.
        var sel = r.selectorText.split(',').map(function (s) {
          s = s.trim().replace(/^(html|:root|body)(?=[\s.:[>]|$)/i, '').trim();
          var th = /^((?:\.[\w-]+)+)(?=\s|$)/.exec(s);
          if (th && /\.theme-(dark|light)\b/.test(th[1])) {
            var t = th[1].indexOf('theme-dark') >= 0 ? '.theme-dark' : '.theme-light';
            s = s.slice(th[1].length).trim();
            return scope + ' .vn-csp-m' + t + (s ? ' ' + s : '');
          }
          return scope + ' .vn-csp-m' + (s ? ' ' + s : '');
        }).join(',');
        out.push(sel + '{' + r.style.cssText + '}');
      } else if (r.cssRules && (r.type === 4 || r.type === 12)) {
        out.push((r.type === 4 ? '@media ' + r.conditionText : '@supports ' + r.conditionText) + '{' + scopeRules(r.cssRules, scope) + '}');
      }
    });
    return out.join('\n');
  }
  function fromCss(text) {
    var ids = {}, re = /data-callout\s*[~|^$*]?=\s*(["']?)([^"'\]]+)\1/g, m;
    while ((m = re.exec(text))) ids[m[2].trim()] = true;
    var list = Object.keys(ids);
    if (!list.length) throw new Error('No callouts in that CSS: it should be Callout Studio\'s CSS snapshot.');
    var sheet;
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(text); } catch (e) { throw new Error('That CSS could not be read: ' + ((e && e.message) || e)); }
    var SENT_BG = 'rgb(1, 2, 3)', SENT_TX = 'rgb(3, 2, 1)';
    var st = document.createElement('style');
    st.textContent = '.vn-csp .callout{--callout-color:8,109,221;background-color:' + SENT_BG + ';background-image:none}' +
      '.vn-csp .callout-title{color:rgb(var(--callout-color))}.vn-csp .callout-content{color:' + SENT_TX + '}' +
      '.vn-csp .callout-icon{display:flex}\n' + scopeRules(sheet.cssRules, '.vn-csp');
    var host = document.createElement('div');
    host.className = 'vn-csp';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;visibility:hidden';
    function sample(id) {
      return '<div class="callout" data-callout="' + esc(id) + '"><div class="callout-title"><div class="callout-icon"><svg></svg></div><div class="callout-title-inner">t</div></div><div class="callout-content">c</div></div>';
    }
    host.innerHTML = ['theme-light', 'theme-dark'].map(function (t) { return '<div class="vn-csp-m ' + t + '">' + list.map(sample).join('') + '</div>'; }).join('');
    document.head.appendChild(st);
    document.body.appendChild(host);
    function colorOf(el) {
      var s = getComputedStyle(el);
      var a = s.getPropertyValue('--cs-accent').trim();
      if (cssColor(a)) return a;
      var c = s.getPropertyValue('--callout-color').trim();
      if (/^\d+\s*,\s*\d+\s*,\s*\d+$/.test(c)) return 'rgb(' + c + ')';
      if (cssColor(c)) return c;
      var t = el.querySelector('.callout-title');
      return t ? getComputedStyle(t).color : '';
    }
    try {
      var halves = host.children;
      var items = list.map(function (id, i) {
        var c = [], bg = [], tx = [], icon = null, noIcon = false;
        [0, 1].forEach(function (k) {
          var el = halves[k].children[i];
          c.push(colorOf(el));
          var s = getComputedStyle(el), bi = s.backgroundImage;
          if (bi && bi !== 'none' && /^linear-gradient/.test(bi)) bg.push(bi);
          else if (s.backgroundColor === SENT_BG) bg.push('');
          else if (s.backgroundColor === 'rgba(0, 0, 0, 0)' || s.backgroundColor === 'transparent') bg.push('none');
          else bg.push(s.backgroundColor);
          var ct = getComputedStyle(el.querySelector('.callout-content')).color;
          tx.push(ct === SENT_TX ? '' : ct);
          if (k) return;
          var ic = el.querySelector('.callout-icon');
          if (getComputedStyle(ic).display === 'none') { noIcon = true; return; }
          var af = getComputedStyle(ic, '::after');
          var mask = af.getPropertyValue('-webkit-mask-image') || af.getPropertyValue('mask-image');
          var img = af.backgroundImage, ctt = af.content;
          if (mask && mask !== 'none') icon = { u: mask, m: true };
          else if (img && img !== 'none') icon = { u: img, m: false };
          else if (ctt && ctt !== 'none' && ctt !== 'normal' && ctt !== '""') icon = { e: ctt.replace(/^["']|["']$/g, '').slice(0, 16) };
          else {
            var ci = getComputedStyle(el).getPropertyValue('--callout-icon').trim();
            var svg = lucideSvg(ci);
            if (svg) icon = { u: svgUrl(svg), m: true };
          }
        });
        if (icon && icon.u && !cssUrl(icon.u)) icon = null;
        return { id: id, title: '', names: [id], c: c, bg: bg, tx: tx, icon: icon, noIcon: noIcon };
      });
      return { items: items, frame: null };
    } finally { host.remove(); st.remove(); }
  }
  function parse(text, name) {
    text = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!text) throw new Error('That file is empty.');
    var out;
    if (/^[[{]/.test(text)) {
      var obj;
      try { obj = JSON.parse(text); } catch (e) { throw new Error('That isn\'t valid JSON: ' + ((e && e.message) || e)); }
      out = fromJson(obj);
      out.from = /data\.json$/i.test(name || '') ? 'data.json' : (name || 'JSON');
    } else {
      out = fromCss(text);
      out.from = name || 'CSS';
    }
    // A Firestore document holds 1 MB: big pictures used as icons give way first.
    var size = JSON.stringify(out).length, dropped = 0;
    if (size > 900000) {
      out.items.slice().sort(function (a, b) { return ((b.icon && b.icon.u) || '').length - ((a.icon && a.icon.u) || '').length; }).forEach(function (d) {
        if (size <= 900000 || !d.icon || !d.icon.u) return;
        size -= d.icon.u.length; d.icon = null; dropped++;
      });
    }
    out.dropped = dropped;
    return out;
  }
  function importText(text, name) {
    var names = [];
    try {
      var o = JSON.parse(String(text || '').replace(/^\uFEFF/, '').trim());
      var l = Array.isArray(o) ? o : o && (o.callouts || (o.data && o.data.callouts)) || [];
      l.forEach(function (d) { if (d && d.icon && d.icon.type === 'lucide') names.push(d.icon.value); });
    } catch (e) { /* not JSON: the CSS snapshot carries its own artwork */ }
    return fetchLucide(names).then(function () { return importParsed(text, name); });
  }
  function importParsed(text, name) {
    var out = parse(text, name);
    var doc = { v: 1, at: Date.now(), from: out.from, items: out.items, frame: out.frame || null };
    return fb().then(function (f) { return metaRef(f, 'callouts').set(doc); }).then(function () {
      setCallouts(doc); changed();
      return { n: doc.items.length, dropped: out.dropped };
    });
  }
  function forget() {
    return fb().then(function (f) { return metaRef(f, 'callouts').delete(); }).then(function () { setCallouts(null); changed(); });
  }

  /* ── Pictures ── */
  var pics = {}, picsReady = false;
  function setPics(doc) { pics = (doc && doc.files) || {}; picsReady = true; }
  function key(name) { return unesc(name).split('/').pop().trim().toLowerCase(); }
  function picFor(name) { return pics[key(name)] || null; }
  // ![[name.png]], ![[folder/name.png|300]] (escaped text) -> a picture, a
  // box asking for it, or null when it isn't a picture (a note embed).
  function embed(target) {
    var parts = target.split('|'), name = parts[0].split('#')[0].trim();
    if (!IMG_EXT.test(unesc(name))) return null;
    var size = /^(\d{1,4})(?:x(\d{1,4}))?$/.exec((parts[1] || '').trim());
    var base = name.split('/').pop();
    var p = picFor(name);
    if (p && p.url) {
      return '<img class="vn-img" src="' + esc(p.url) + '" alt="' + base + '" loading="lazy"' + (size ? ' style="width:' + size[1] + 'px' + (size[2] ? ';height:' + size[2] + 'px' : '') + '"' : '') + '>';
    }
    return '<span class="vn-miss" data-vimgname="' + base + '"><span class="vn-miss-n">Picture not in A-Cell: <b>' + base + '</b></span>' +
      '<button type="button" class="vn-btn" data-vimgup="' + base + '">&#8682; Upload</button></span>';
  }
  // The pictures a note names that A-Cell doesn't have (none until the list is read).
  function missing(md) {
    if (!picsReady) return [];
    var seen = {}, out = [], re = /!\[\[([^\]]+)\]\]/g, m;
    while ((m = re.exec(String(md || '')))) {
      var name = m[1].split('|')[0].split('#')[0].trim();
      if (!IMG_EXT.test(name)) continue;
      var k = key(name);
      if (pics[k] || seen[k]) continue;
      seen[k] = true;
      out.push(name.split('/').pop());
    }
    return out;
  }
  function savePics(f) { return metaRef(f, 'images').set({ files: pics, updated_at: Date.now() }); }
  var upEl = null;
  function upStatus(t, done) {
    if (!upEl) { upEl = document.createElement('div'); upEl.className = 'vn-up'; upEl.setAttribute('role', 'status'); }
    if (!upEl.isConnected) document.body.appendChild(upEl);
    upEl.textContent = t;
    clearTimeout(upEl._t);
    if (done) upEl._t = setTimeout(function () { if (upEl) upEl.remove(); }, 4500);
  }
  // Upload pictures. want: the names a note asks for. One box asks for one
  // name, and whatever file is picked is saved under it.
  function upload(files, want) {
    files = Array.prototype.slice.call(files || []).filter(function (f) { return f && (/^image\//.test(f.type) || IMG_EXT.test(f.name)); });
    if (!files.length) return Promise.resolve({ saved: [] });
    want = want || [];
    var wantBy = {};
    want.forEach(function (n) { wantBy[key(n)] = n; });
    upStatus('Uploading ' + files.length + ' picture' + (files.length === 1 ? '' : 's') + '…');
    var saved = [];
    return fb().then(function (f) {
      return files.reduce(function (p, file) {
        return p.then(function () {
          if (file.size > 25 * 1024 * 1024) throw new Error(file.name + ' is over 25 MB.');
          var name = wantBy[key(file.name)] || (want.length === 1 && files.length === 1 ? want[0] : file.name);
          var k = key(name), old = pics[k];
          var safe = name.replace(/[^\w.\- ]+/g, '_').slice(-120);
          var path = 'vault-images/' + Date.now() + '-' + safe;
          return f.storage().ref(path).put(file, { contentType: file.type || 'image/' + ((name.match(/\.(\w+)$/) || [])[1] || 'png').toLowerCase() })
            .then(function (snap) { return snap.ref.getDownloadURL(); })
            .then(function (url) {
              pics[k] = { name: name, url: url, path: path, size: file.size || 0, at: Date.now() };
              saved.push(name);
              if (old && old.path && old.path !== path) { try { f.storage().ref(old.path).delete().catch(function () {}); } catch (e) { /* stays */ } }
            });
        });
      }, Promise.resolve()).then(function () { return savePics(f); });
    }).then(function () {
      picsReady = true; changed();
      upStatus('Uploaded ' + saved.length + ' picture' + (saved.length === 1 ? '' : 's') + '.', true);
      return { saved: saved };
    }, function (e) {
      console.error('a-cell: vault pictures', e);
      if (saved.length) { changed(); fb().then(savePics).catch(function () {}); }
      upStatus('Could not upload: ' + ((e && (e.code || e.message)) || e), true);
      throw e;
    });
  }
  function removePic(name) {
    var k = key(name), old = pics[k];
    if (!old) return Promise.resolve();
    delete pics[k];
    return fb().then(function (f) {
      if (old.path) { try { f.storage().ref(old.path).delete().catch(function () {}); } catch (e) { /* stays */ } }
      return savePics(f);
    }).then(changed);
  }
  // The file picker. many: several at once.
  function pick(want, many) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = !!many; inp.hidden = true;
    inp.setAttribute('data-vimgpick', '');
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var files = inp.files;
      inp.remove();
      upload(files, want).catch(function () { /* shown */ });
    });
    inp.click();
  }
  // A missing picture's own Upload, wherever a note is drawn.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-vimgup]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    pick([b.getAttribute('data-vimgup')], false);
  }, true);

  /* ── Reading what's stored ── */
  var started = null;
  function start() {
    if (started) return started;
    started = fb().then(function (f) {
      return Promise.all([metaRef(f, 'callouts').get(), metaRef(f, 'images').get()]).then(function (r) {
        setCallouts(r[0].exists ? r[0].data() : null);
        setPics(r[1].exists ? r[1].data() : null);
        changed();
        try {
          metaRef(f, 'callouts').onSnapshot(function (d) { var v = d.exists ? d.data() : null; if (JSON.stringify(v && v.at) !== JSON.stringify(cs && cs.at)) { setCallouts(v); changed(); } }, function () {});
          metaRef(f, 'images').onSnapshot(function (d) { setPics(d.exists ? d.data() : null); changed(); }, function () {});
        } catch (e) { /* the read above stands */ }
      });
    }).catch(function (e) { started = null; console.error('a-cell: vault callouts and pictures', e); });
    return started;
  }

  /* ── The Notes vault settings: two sections ── */
  var ui = { paste: false, all: false, msg: '' };
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function calloutsHtml() {
    var chips = cs ? cs.items.slice(0, 14).map(function (d, i) {
      return '<span class="vn-cs-chip" data-cs="' + i + '">' + iconHtml(d) + esc(d.title || defaultTitle(d.id, d)) + '</span>';
    }).join('') + (cs.items.length > 14 ? '<span class="vn-cs-chip more">+ ' + (cs.items.length - 14) + ' more</span>' : '') : '';
    return '<p class="vn-small">Your own callouts, drawn as in Obsidian: block (<i>&gt; [!id]</i>), heading (<i>## [!id]</i>) and inline (<i>[!id]</i>, <i>[!id]{text}</i>). Import Callout Studio\'s <i>data.json</i>, a backup exported from it, or its CSS snapshot. Import again after you change a callout.</p>' +
      '<div class="vn-row"><span>Imported</span><b>' + (cs ? esc(new Date(cs.at).toLocaleString()) + ' · ' + cs.items.length + ' callout' + (cs.items.length === 1 ? '' : 's') + ' · from ' + esc(cs.from || 'a file') : 'not yet') + '</b></div>' +
      (chips ? '<div class="vn-cs-chips">' + chips + '</div>' : '') +
      '<div class="vn-key"><label class="vn-btn p">&#8682; Import file<input type="file" accept=".json,.css,application/json,text/css" hidden data-vcsfile></label>' +
      '<button type="button" class="vn-btn" data-vcspaste>Paste</button>' + (cs ? '<button type="button" class="vn-btn" data-vcsforget>Forget them</button>' : '') +
      '<span class="vn-cs-msg" data-vcsmsg>' + esc(ui.msg) + '</span></div>' +
      (ui.paste ? '<div class="vn-cs-paste"><textarea class="vn-search" rows="5" placeholder="Paste data.json or the CSS snapshot here" data-vcstext></textarea><div class="vn-key"><button type="button" class="vn-btn p" data-vcsuse>Use it</button><button type="button" class="vn-btn" data-vcspaste>Cancel</button></div></div>' : '') +
      '<details class="vn-cs-help"><summary>Can\'t find the file?</summary>' +
      '<p class="vn-small">Obsidian keeps both in the vault\'s hidden <i>.obsidian</i> folder, which its file list and the Files app don\'t show: <i>.obsidian/plugins/callout-studio/data.json</i>, and the CSS snapshot in <i>.obsidian/snippets</i>.</p>' +
      '<p class="vn-small"><b>On the iPhone or iPad</b>, a two-step Shortcut reads it: <b>Get File from Folder</b>: <b>Delta Green</b>, path <i>.obsidian/plugins/callout-studio/data.json</i>; then <b>Copy to Clipboard</b>. Run it, then Paste here.</p>' +
      '<p class="vn-small"><b>On a Mac</b>, open the vault folder in Finder and press Cmd+Shift+. to show hidden folders; on Windows, View, Hidden items.</p></details>';
  }
  function notesNow() { return (window.dgVault && window.dgVault.notes) ? window.dgVault.notes() : []; }
  function picsHtml() {
    var keys = Object.keys(pics).sort(), total = keys.reduce(function (s, k) { return s + (pics[k].size || 0); }, 0);
    var miss = [];
    notesNow().forEach(function (n) { var m = missing(n.content); if (m.length) miss.push({ path: n.path, names: m }); });
    var missN = miss.reduce(function (s, x) { return s + x.names.length; }, 0);
    var shown = ui.all ? keys : keys.slice(0, 7);
    return '<p class="vn-small">Pictures don\'t come over with the Shortcut (it sends notes only). A-Cell keeps its own copy, matched by file name: <i>![[harbour map.png]]</i> shows once <i>harbour map.png</i> is uploaded. A picture with the same name replaces the one here. Only you can see them.</p>' +
      '<div class="vn-row"><span>In A-Cell</span><b>' + keys.length + ' picture' + (keys.length === 1 ? '' : 's') + (keys.length ? ' · ' + fmtSize(total) : '') + '</b></div>' +
      '<div class="vn-row"><span>Still missing</span><b>' + (missN ? missN + ', in ' + miss.length + ' note' + (miss.length === 1 ? '' : 's') : 'none') + '</b></div>' +
      (shown.length ? '<div class="vn-pics">' + shown.map(function (k) {
        var p = pics[k];
        return '<div class="vn-pic"><img src="' + esc(p.url) + '" alt="" loading="lazy"><span title="' + esc(p.name) + '">' + esc(p.name) + '</span><button type="button" data-vimgdel="' + esc(p.name) + '" aria-label="Remove ' + esc(p.name) + '">✕</button></div>';
      }).join('') + (!ui.all && keys.length > shown.length ? '<div class="vn-pic more">+ ' + (keys.length - shown.length) + ' more</div>' : '') + '</div>' : '') +
      (ui.all && miss.length ? '<div class="vn-miss-list">' + miss.map(function (x) {
        return '<div><span>' + esc(x.path.replace(/\.md$/i, '')) + '</span>' + x.names.map(function (n) { return '<button type="button" class="vn-btn" data-vimgup="' + esc(n) + '">&#8682; ' + esc(n) + '</button>'; }).join('') + '</div>';
      }).join('') + '</div>' : '') +
      '<div class="vn-key"><button type="button" class="vn-btn p" data-vimgmany>&#8682; Upload pictures</button>' +
      ((keys.length > 7 || miss.length) ? '<button type="button" class="vn-btn" data-vimgall>' + (ui.all ? 'Show fewer' : 'Show all') + '</button>' : '') + '</div>';
  }
  // The settings sheet's two sections: drawn into [data-vcs] and [data-vpics].
  function mountSettings(w) {
    ui = { paste: false, all: false, msg: '' };
    function draw() {
      var a = w.querySelector('[data-vcs]'), b = w.querySelector('[data-vpics]');
      if (a) a.innerHTML = calloutsHtml();
      if (b) b.innerHTML = picsHtml();
    }
    function say(t) { ui.msg = t; var s = w.querySelector('[data-vcsmsg]'); if (s) s.textContent = t; }
    function take(text, name) {
      say('Reading…');
      try {
        importText(text, name).then(function (r) { ui.paste = false; ui.msg = r.n + ' callout' + (r.n === 1 ? '' : 's') + ' imported' + (r.dropped ? ' (' + r.dropped + ' too big for their icon)' : '') + '.'; draw(); },
          function (e) { say('Not imported: ' + ((e && (e.code || e.message)) || e)); });
      } catch (e) { say((e && e.message) || String(e)); }
    }
    w.addEventListener('click', function (e) {
      if (e.target.closest('[data-vcspaste]')) { ui.paste = !ui.paste; draw(); var t = w.querySelector('[data-vcstext]'); if (t) t.focus(); return; }
      if (e.target.closest('[data-vcsuse]')) { var ta = w.querySelector('[data-vcstext]'); take(ta ? ta.value : '', 'pasted text'); return; }
      if (e.target.closest('[data-vcsforget]')) {
        var go = window.dgConfirm ? window.dgConfirm('Forget the imported callouts? Notes go back to A-Cell\'s plain callouts.', { ok: 'Forget them', cancel: 'Keep them' }) : Promise.resolve(window.confirm('Forget the imported callouts?'));
        go.then(function (yes) { if (yes) forget().then(function () { ui.msg = 'Forgotten.'; draw(); }); });
        return;
      }
      if (e.target.closest('[data-vimgmany]')) { pick(null, true); return; }
      if (e.target.closest('[data-vimgall]')) { ui.all = !ui.all; draw(); return; }
      var del = e.target.closest('[data-vimgdel]');
      if (del) {
        var nm = del.getAttribute('data-vimgdel');
        var go2 = window.dgConfirm ? window.dgConfirm('Remove ' + nm + ' from A-Cell?', { ok: 'Remove', cancel: 'Keep it' }) : Promise.resolve(window.confirm('Remove ' + nm + '?'));
        go2.then(function (yes) { if (yes) removePic(nm); });
      }
    });
    w.addEventListener('change', function (e) {
      var inp = e.target.closest('[data-vcsfile]');
      if (!inp || !inp.files || !inp.files[0]) return;
      var file = inp.files[0];
      file.text().then(function (t) { take(t, file.name); }, function (err) { say('Could not read ' + file.name + ': ' + ((err && err.message) || err)); });
    });
    function onVault() { if (!w.isConnected) { document.removeEventListener('dg-vault', onVault); return; } if (!w.querySelector('[data-vcstext]')) draw(); }
    document.addEventListener('dg-vault', onVault);
    start().then(draw);
    draw();
  }

  window.dgVaultMedia = {
    start: start, identity: identity,
    block: block, heading: heading, inline: inline,
    embed: embed, missing: missing, pick: pick, upload: upload, remove: removePic,
    importText: importText, parse: parse, forget: forget, mountSettings: mountSettings,
    callouts: function () { return cs; }, pictures: function () { return pics; }
  };
})();
