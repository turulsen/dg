/* The Walnut Terminal look's colours, made in the page (v3.34.1,
   2026-12-07). Replaces v3.34.0's pre-generated acell-terminal.gen.css,
   which only knew the CSS files: modules that bring their own styles
   (Hand over, the tape editor, the ID Creator, pickers) stayed light.

   Every colour in every A-Cell style rule -- the stylesheets, and any
   <style> a module adds later -- is re-emitted under body.ac-term, mapped
   by lightness onto the Walnut palette: paper to dark panels, dark ink to
   cream, light edges to soft dark ones; colour variables by their name;
   ink chips inverted; vivid colours (red, gold, orange, purple) kept.
   Props keep their paper (their rules are skipped). The hand-made frame
   is assets/acell-terminal.css, which comes after these rules and wins.

   Runs at the top of <body>, after the head's stylesheets are in and
   before the first paint, so the dark look never flashes light. */
(function () {
  var PANEL = '#24190f', RAISED = '#2e2015', WELL = '#3a2a1c';
  var TXT = '#efe2c2', TXT2 = '#c9b88a', TXT3 = '#a8966c';
  var EDGE = '#3d2c1e', EDGE2 = '#5a4630', EDGE3 = '#8a7a5a';
  var RED_TXT = '#f08a7c', GREEN_TXT = '#a8d08a', INVERT = '#e9dcb8';
  // Props and things that keep their own colours.
  var SKIP = /acell-gate|ac-gate|\.mt-board|\.mt-svg|\.mt-bg\b|\.mt-mth|\.mt-scale|\.mt-tg|acm-pi\b|acm-ip\b|\.c-(y|pk|bl|gr|or|pu)\b|acm-sticky|\.pd-q\b|\bmark\b|sn-viewer|iframe|\.stamp|plate|\.dg-tour|::selection|\.mt-look|#dr-|\.dr-|#dg-radio|\.rdo-wrap|\.idc-card|\.idc-prev|\.idc-face|\.ev-view|\.evv-|\.pv-|:root|\.cass|\.te-cass|\.ac-cass/i;
  var INK = { '42,36,24': 1, '28,22,8': 1, '29,26,22': 1 };
  var done = typeof WeakSet === 'function' ? new WeakSet() : null;

  function lum(r, g, b) {
    function ch(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
  }
  function parse(s) {
    var m = /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(s);
    if (m && m[0] === s.trim()) { var h = m[1]; if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]; }
    m = /rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)/i.exec(s);
    if (m) { var a = m[4] == null ? 1 : /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4]; return [+m[1], +m[2], +m[3], a]; }
    if (/^\s*white\s*$/i.test(s)) return [255, 255, 255, 1];
    if (/^\s*black\s*$/i.test(s)) return [0, 0, 0, 1];
    return null;
  }
  function hexa(h, a) {
    if (a >= 0.999) return h;
    return 'rgba(' + parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16) + ',' + (+a.toFixed(2)) + ')';
  }
  function isRed(r, g, b) { return r > 120 && r > g * 1.8 && r > b * 1.8; }
  function vivid(r, g, b) { return Math.max(r, g, b) - Math.min(r, g, b) > 90; }
  function mapBg(c) {
    var r = c[0], g = c[1], b = c[2], a = c[3], L = lum(r, g, b);
    if (vivid(r, g, b) || isRed(r, g, b)) return null;
    if (INK[r + ',' + g + ',' + b]) return a >= 0.9 ? hexa(INVERT, a) : 'rgba(255,236,190,' + (+Math.min(0.18, a * 1.3).toFixed(2)) + ')';
    if (L >= 0.78) return hexa(PANEL, a);
    if (L >= 0.5) return hexa(RAISED, a);
    if (L >= 0.28) return hexa(WELL, a);
    return null;
  }
  function mapFg(c) {
    var r = c[0], g = c[1], b = c[2], a = c[3], L = lum(r, g, b);
    if (isRed(r, g, b)) return L < 0.2 ? hexa(RED_TXT, a) : null;
    if (g > r * 1.2 && g > b * 1.2 && g < 140 && L < 0.1) return hexa(GREEN_TXT, a);
    if (L < 0.06) return hexa(TXT, a);
    if (L < 0.2) return hexa(TXT2, a);
    if (L < 0.4) return hexa(TXT3, a);
    return null;
  }
  function mapBd(c) {
    var r = c[0], g = c[1], b = c[2], a = c[3], L = lum(r, g, b);
    if (vivid(r, g, b) || isRed(r, g, b)) return null;
    if (L >= 0.45) return hexa(EDGE, a);
    if (L >= 0.2) return hexa(EDGE2, a);
    if (L < 0.03) return hexa(EDGE3, a);
    return null;
  }
  var COL = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/gi;
  function recolour(val, fn) {
    var changed = false;
    var out = val.replace(COL, function (m) { var c = parse(m); if (!c) return m; var n = fn(c); if (n == null) return m; changed = true; return n; });
    return changed ? out : null;
  }
  function kind(prop) {
    if (prop === 'background-color' || prop === 'background-image' || prop === 'background') return 'bg';
    if (prop === 'color' || prop === 'caret-color' || prop === '-webkit-text-fill-color') return 'fg';
    if (/^(border|outline)(-[a-z]+)*-color$/.test(prop) || prop === 'text-decoration-color' || prop === 'column-rule-color') return 'bd';
    if (prop.indexOf('--') === 0) {
      if (/ink|txt|text|fg/.test(prop)) return 'fg';
      if (/line|rule|edge|border/.test(prop)) return 'bd';
      if (/paper|manila|bg|card|panel|surface|tab/.test(prop)) return 'bg';
    }
    return null;
  }
  var FN = { bg: mapBg, fg: mapFg, bd: mapBd };
  function scope(sel) {
    return sel.split(',').map(function (p) {
      p = p.trim().replace(/^html\s+/, '');
      if (!p) return '';
      var m = /^body((?:[.#:\[][^\s>+~]*)?)(.*)$/.exec(p);
      return m ? 'body.ac-term' + m[1] + m[2] : 'body.ac-term ' + p;
    }).filter(Boolean).join(', ');
  }
  function styleRule(rule) {
    var sel = rule.selectorText;
    if (!sel || SKIP.test(sel)) return '';
    var st = rule.style, decls = [], light = false, bgInk = false, fgLight = false;
    for (var i = 0; i < st.length; i++) {
      var prop = st[i], val = st.getPropertyValue(prop), imp = st.getPropertyPriority(prop) ? ' !important' : '';
      if ((prop === 'background-color' || prop === 'background-image') && /var\(--(?:ac-|acm-)?ink/.test(val)) bgInk = true;
      if (prop === 'color') { var cc = parse(val.trim()); if ((cc && lum(cc[0], cc[1], cc[2]) > 0.6) || /var\(--(?:ac-|acm-)?(?:paper|manila)/.test(val)) fgLight = true; }
      var k = kind(prop);
      if (!k) continue;
      var n = recolour(val, FN[k]);
      if (n == null) continue;
      if (k === 'bg' && n.indexOf(INVERT) >= 0) light = true;
      decls.push(prop + ':' + n + imp);
    }
    // A shorthand with var() keeps its value on 'background' itself.
    if (/var\(--(?:ac-|acm-)?ink/.test(st.getPropertyValue('background') || '')) bgInk = true;
    if (bgInk && fgLight) light = true;
    if (light) { decls = decls.filter(function (d) { return d.indexOf('color:') !== 0; }); decls.push('color:#1c120a' + (/!important/.test(rule.cssText) ? ' !important' : '')); }
    if (!decls.length) return '';
    var s = scope(sel);
    return s ? s + '{' + decls.join(';') + '}' : '';
  }
  function walk(rules) {
    var out = [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.type === 1) { var x = styleRule(r); if (x) out.push(x); }
      else if (r.type === 4 || r.type === 12) { var inner = walk(r.cssRules); if (inner) out.push('@' + (r.type === 4 ? 'media ' : 'supports ') + (r.type === 4 ? r.media.mediaText : r.conditionText) + '{' + inner + '}'); }
    }
    return out.join('\n');
  }
  function hand() { return document.querySelector('link[href*="acell-terminal.css"]'); }
  function own(sheet) {
    var n = sheet.ownerNode;
    return !n || n.id === 'ac-term-gen' || (n.className && /\bac-term-gen\b/.test(n.className)) || (n.href && /acell-terminal\.css|fonts\.googleapis/.test(n.href)) || (n.id === 'acm-host-css');
  }
  function add(sheet) {
    if (done) { if (done.has(sheet)) return; done.add(sheet); }
    if (own(sheet)) return;
    var rules;
    try { rules = sheet.cssRules; } catch (e) { return; }   // another site's sheet
    if (!rules) return;
    var css = walk(rules);
    if (!css) return;
    var s = document.createElement('style');
    s.className = 'ac-term-gen';
    s.textContent = css;
    var h = hand();
    if (h && h.parentNode) h.parentNode.insertBefore(s, h); else document.head.appendChild(s);
  }
  function all() { for (var i = 0; i < document.styleSheets.length; i++) add(document.styleSheets[i]); }
  all();
  // Styles a module adds later (and stylesheets that finish loading later).
  try {
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        [].forEach.call(m.addedNodes, function (n) {
          if (n.nodeName === 'STYLE' && !/ac-term-gen/.test(n.className)) { if (n.sheet) add(n.sheet); }
          else if (n.nodeName === 'LINK' && /stylesheet/i.test(n.rel)) n.addEventListener('load', function () { if (n.sheet) add(n.sheet); });
        });
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* old browser: the stylesheets present at start are done */ }
  document.addEventListener('DOMContentLoaded', all);
  window.dgAcTerm = { refresh: all };
})();
