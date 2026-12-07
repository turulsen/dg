/* A-Cell's look (v3.34.0, 2026-12-07): Walnut Terminal (dark), Classic,
   or Follow the device (dark when the phone or computer is in dark mode).
   Kept on the device as dg_acell_look = 'terminal' | 'classic' | 'auto';
   Terminal unless changed. The body class ac-term turns the look on
   (assets/acell-terminal.css). A-Cell's head runs apply() before the page
   paints, so there's no flash of the other look.

   window.dgAcellLook = { get(), set(v), next(), label(v), apply() } */
(function () {
  var KEY = 'dg_acell_look', ORDER = ['terminal', 'classic', 'auto'];
  var NAMES = { terminal: 'Terminal', classic: 'Classic', auto: 'Follow the device' };
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function get() {
    var v = null;
    try { v = localStorage.getItem(KEY); } catch (e) { /* private window */ }
    return ORDER.indexOf(v) >= 0 ? v : 'terminal';
  }
  function dark(v) { return v === 'terminal' || (v === 'auto' && !!(mq && mq.matches)); }
  function apply() {
    var on = dark(get()), b = document.body;
    if (!b) return on;
    b.classList.toggle('ac-term', on);
    var btn = document.getElementById('ac-look');
    if (btn) { btn.textContent = 'Look: ' + NAMES[get()]; btn.setAttribute('aria-label', 'Look: ' + NAMES[get()] + '. Tap to change.'); }
    try { document.dispatchEvent(new CustomEvent('dg-acell-look', { detail: { look: get(), dark: on } })); } catch (e) { /* old browser */ }
    return on;
  }
  function set(v) {
    if (ORDER.indexOf(v) < 0) return;
    try { localStorage.setItem(KEY, v); } catch (e) { /* this time only */ }
    apply();
  }
  function next() { var v = ORDER[(ORDER.indexOf(get()) + 1) % ORDER.length]; set(v); return v; }
  if (mq) { var on = function () { if (get() === 'auto') apply(); }; if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on); }
  window.dgAcellLook = { get: get, set: set, next: next, label: function (v) { return NAMES[v || get()]; }, apply: apply };
  if (document.body) apply();
  // Again once the page is in: the top bar's button comes after this script.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#ac-look');
    if (b) next();
  });
})();
