/* Hand over (2026-12-06): for when an Agent dies and the player carries on
   with someone already in the game. A-Cell only, signed in as Handler.

     dgHandover.agent({ code, name, player })   an existing Agent to another
       player: characters/{code} and briefs/{code} (player_name, _lc, and the
       sheet's own bio.player_name). Tick boxes say what goes with them;
       anything unticked is cleared: photos (the brief's plates and reference
       photo), Appearance and cover name (the brief's questionnaire), Evidence
       given only to them (taken off it; an item only for them is unreleased),
       their private notes on Evidence (handout_notes, off by default), Field
       IDs (wallets/{code}).
     dgHandover.npc({ session, index })          an NPC to a new Agent: a new
       code, its brief (name, photo, the NPC's note), in the session's Cell if
       ticked. The player builds the sheet with New Recruit.
     dgHandover.friendly({ code, cellId })        a Friendly pregen to a new
       Agent with its sheet (pregenToState), Bonds/Motivations and weapons as
       ticked, taking the Friendly's place in the Cell if ticked.
   Each opens a small dialog and resolves when done (or cancelled). */
(function () {
  'use strict';
  if (window.dgHandover) return;

  var CSS = '' +
    '.ho-veil{ position:fixed; inset:0; z-index:100050; background:rgba(20,12,6,.55); display:flex; align-items:center; justify-content:center; padding:16px; }' +
    '.ho{ width:440px; max-width:100%; max-height:calc(100vh - 32px); overflow:auto; background:var(--surface-sheet); color:var(--ink); border:1px solid var(--edge-line); box-shadow:0 10px 30px rgba(0,0,0,.45); padding:14px 16px; font-family:"Courier Prime",monospace; font-size:13px; }' +
    '.ho-h{ display:flex; justify-content:space-between; align-items:center; font-family:"Special Elite",monospace; font-size:17px; margin-bottom:10px; }' +
    '.ho-h button{ font:inherit; font-size:16px; background:none; border:0; cursor:pointer; color:var(--ink); }' +
    '.ho-who{ background:var(--surface-card); border:1px solid var(--edge-hairline); padding:8px 10px; margin-bottom:10px; line-height:1.4; }' +
    '.ho-l{ display:block; font-size:10.5px; letter-spacing:.08em; text-transform:uppercase; color:var(--ink-2); margin:10px 0 4px; }' +
    '.ho input[type=text]{ width:100%; box-sizing:border-box; font:inherit; background:var(--surface-card); border:1px solid var(--edge-line); padding:7px 9px; border-radius:0; }' +
    '.ho-chips{ display:flex; flex-wrap:wrap; gap:5px; margin-top:6px; }' +
    '.ho-chips button{ font:inherit; font-size:12px; background:var(--surface-card); border:1px solid var(--edge-line); padding:3px 8px; cursor:pointer; border-radius:0; color:var(--ink); }' +
    '.ho-chips button.on{ background:var(--inverse-surface); color:var(--inverse-ink); }' +
    '.ho-ck{ display:flex; gap:8px; align-items:flex-start; margin:6px 0; line-height:1.35; cursor:pointer; }' +
    '.ho-ck input{ margin-top:2px; }' +
    '.ho-ck small{ display:block; color:var(--ink-2); font-size:11px; }' +
    '.ho-ck.fix{ color:var(--ink-2); cursor:default; }' +
    '.ho-err{ color:var(--red-ink); min-height:16px; margin-top:8px; font-size:12px; }' +
    '.ho-b{ display:flex; justify-content:flex-end; gap:8px; margin-top:10px; }' +
    '.ho-b button{ font-family:"Special Elite",monospace; font-size:13px; padding:6px 12px; border:1px solid var(--edge-strong); background:var(--surface-card); color:var(--ink); cursor:pointer; border-radius:0; }' +
    '.ho-b button.p{ background:var(--inverse-surface); color:var(--inverse-ink); }' +
    '.ho-b button:disabled{ opacity:.5; cursor:default; }';
  var styled = false;
  function style() { if (styled) return; styled = true; var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function db() {
    var A = window.dgAcellApi;
    return (A && A.signedIn ? A.signedIn() : Promise.reject(new Error('Not signed in as Handler.'))).then(function () { return window.firebase.firestore(); });
  }
  // Shared with the Agent File and New Recruit (assets/agent-code.js): PREFIX-XXXX.
  function genCode(name) {
    if (window.dgAgentCode) return window.dgAgentCode.gen(name);
    var prefix = (name || 'AGNT').replace(/[^A-Za-z]/g, '').substring(0, 4).toUpperCase() || 'AGNT';
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return prefix + '-' + s;
  }
  // The Appearance questionnaire's own fields (the cover name with them).
  var APPEARANCE = ['codename', 'face_shape', 'eye_color', 'eye_shape', 'nose', 'lips', 'skin', 'facial_hair', 'face_scars', 'hair_color', 'hair_style',
    'hair_texture', 'build', 'posture', 'body_markers', 'jacket', 'shirt', 'trousers', 'footwear', 'accessories', 'jewelry', 'expression', 'vibe', 'reference_person'];

  // Every player name on file, for the picker.
  function players() {
    return db().then(function (d) { return Promise.all([d.collection('characters').get(), d.collection('briefs').get()]); }).then(function (r) {
      var seen = {}, out = [];
      r.forEach(function (snap) { snap.forEach(function (doc) { var n = String((doc.data() || {}).player_name || '').trim(); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); } }); });
      return out.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
    }, function () { return []; });
  }

  // The dialog: who, the player picker, the tick boxes; onGo(player, ticks) -> Promise.
  function dialog(o) {
    style();
    return new Promise(function (resolve) {
      var v = document.createElement('div');
      v.className = 'ho-veil';
      v.innerHTML = '<div class="ho" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '"><div class="ho-h"><span>' + esc(o.title) + '</span><button type="button" data-ho="x" aria-label="Close">✕</button></div>' +
        '<div class="ho-who">' + o.who + '</div>' +
        '<label class="ho-l" for="ho-player">' + esc(o.playerLabel || 'Player') + '</label><input type="text" id="ho-player" data-ho="player" maxlength="60" placeholder="The player\'s name (as on Agent Hub)" autocomplete="off"><div class="ho-chips" data-ho="chips"></div>' +
        '<span class="ho-l">' + esc(o.goesLabel || 'Goes along') + '</span>' +
        o.ticks.map(function (t) {
          return '<label class="ho-ck' + (t.fixed ? ' fix' : '') + '"><input type="checkbox" data-tick="' + t.k + '"' + (t.on || t.fixed ? ' checked' : '') + (t.fixed ? ' disabled' : '') + '><span>' + esc(t.label) + (t.note ? '<small>' + esc(t.note) + '</small>' : '') + '</span></label>';
        }).join('') +
        '<div class="ho-err" data-ho="err" aria-live="polite"></div><div class="ho-b"><button type="button" data-ho="x">Cancel</button><button type="button" class="p" data-ho="go">' + esc(o.go) + '</button></div></div>';
      document.body.appendChild(v);
      var inp = v.querySelector('[data-ho=player]'), err = v.querySelector('[data-ho=err]'), chips = v.querySelector('[data-ho=chips]');
      function drawChips(list) {
        chips.innerHTML = list.filter(function (n) { return !o.not || n.toLowerCase() !== o.not.toLowerCase(); }).map(function (n) {
          return '<button type="button" data-ho="pick" data-n="' + esc(n) + '"' + (n.toLowerCase() === inp.value.trim().toLowerCase() ? ' class="on"' : '') + '>' + esc(n) + '</button>';
        }).join('');
      }
      var known = [];
      players().then(function (l) { known = l; drawChips(known); });
      inp.addEventListener('input', function () { drawChips(known); err.textContent = ''; });
      function close(r) { v.remove(); resolve(r); }
      v.addEventListener('click', function (e) {
        if (e.target === v) return close(null);
        var b = e.target.closest('[data-ho]'), k = b && b.getAttribute('data-ho');
        if (k === 'x') return close(null);
        if (k === 'pick') { inp.value = b.getAttribute('data-n'); drawChips(known); return; }
        if (k !== 'go') return;
        var who = inp.value.trim();
        if (!who) { err.textContent = 'Type or pick the player\'s name.'; inp.focus(); return; }
        if (o.not && who.toLowerCase() === o.not.toLowerCase()) { err.textContent = 'That is already this Agent\'s player.'; return; }
        var ticks = {};
        Array.prototype.forEach.call(v.querySelectorAll('[data-tick]'), function (c) { ticks[c.getAttribute('data-tick')] = c.checked; });
        b.disabled = true; b.textContent = 'Working…'; err.textContent = '';
        o.onGo(who, ticks).then(function (res) { close(res || { ok: true, player: who }); }, function (e2) {
          b.disabled = false; b.textContent = o.go; err.textContent = 'Not done: ' + ((e2 && e2.message) || e2);
        });
      });
      setTimeout(function () { inp.focus(); }, 30);
    });
  }

  /* ── An existing Agent to another player ── */
  function agent(a) {
    return dialog({
      title: 'Hand to another player', go: 'Hand over', playerLabel: 'New player', not: a.player || '',
      goesLabel: 'Goes with them',
      who: '<b>' + esc(a.name || a.code) + '</b><br>' + esc(a.code) + (a.player ? ' · now: ' + esc(a.player) : ' · no player yet'),
      ticks: [
        { k: 'sheet', label: 'Character sheet', note: 'always', fixed: true },
        { k: 'photos', label: 'Photos (Face and Outfit Plates, reference photo)', on: true },
        { k: 'appearance', label: 'Appearance and cover name', on: true },
        { k: 'evidence', label: 'Evidence given only to them', on: true, note: 'off: taken off them; an item only for them goes back to not released' },
        { k: 'notes', label: 'Their private notes on Evidence', on: false, note: 'off: the old player\'s own words are deleted' },
        { k: 'wallet', label: 'Field IDs in their wallet', on: true }
      ],
      onGo: function (player, t) { return handAgent(a.code, player, t); }
    });
  }
  function handAgent(code, player, t) {
    var lc = player.toLowerCase();
    return db().then(function (d) {
      var cRef = d.collection('characters').doc(code), bRef = d.collection('briefs').doc(code);
      return Promise.all([cRef.get(), bRef.get(), d.collection('evidence').get()]).then(function (r) {
        var jobs = [];
        // The sheet, with its own Player line.
        if (r[0].exists) {
          var c = r[0].data() || {}, st = {};
          try { st = JSON.parse(c.character_json || '{}') || {}; } catch (e) { st = {}; }
          st.bio = st.bio || {}; st.bio.player_name = player;
          jobs.push(cRef.set({ player_name: player, player_name_lc: lc, character_json: JSON.stringify(st), updated_at: new Date().toISOString() }, { merge: true }));
        }
        // The Agent File: the player, and what isn't kept (written whole,
        // without the cleared fields).
        var b = r[1].exists ? Object.assign({}, r[1].data() || {}) : {};
        var drop = function (k) { delete b[k]; };
        if (!t.photos) {
          Object.keys(b).forEach(function (k) { if (/^era_.+_(face|outfit)_url$/.test(k)) drop(k); });
          ['face_plate_url', 'outfit_plate_url', 'ref_image_link'].forEach(drop);
        }
        if (!t.appearance) APPEARANCE.forEach(drop);
        b.agent_code = code; b.player_name = player; b.player_name_lc = lc;
        jobs.push(bRef.set(b));
        // Evidence given only to them.
        if (!t.evidence) r[2].forEach(function (doc) {
          var e = doc.data() || {}, rt = e.restricted_to || [];
          if (rt.indexOf(code) < 0) return;
          if (rt.length === 1) jobs.push(doc.ref.update({ released: false, visible_to: [] }));
          else jobs.push(doc.ref.update({ restricted_to: rt.filter(function (x) { return x !== code; }), visible_to: (e.visible_to || []).filter(function (x) { return x !== code; }) }));
        });
        // Their private notes on Evidence (handout_notes/{code}_{evidenceId}).
        if (!t.notes) r[2].forEach(function (doc) { jobs.push(d.collection('handout_notes').doc(code + '_' + doc.id).delete().catch(function () {})); });
        if (!t.wallet) jobs.push(d.collection('wallets').doc(code).delete().catch(function () {}));
        return Promise.all(jobs);
      });
    }).then(function () { return { ok: true, player: player }; });
  }

  /* ── An NPC to a new Agent ── */
  function npc(o) {
    var s = o.session, n = s && s.npcs && s.npcs[o.index];
    if (!n) return Promise.resolve(null);
    var photo = /^(https?:|data:)/.test(n.photo || '') ? n.photo : '';
    var ticks = [{ k: 'name', label: 'Name', fixed: true }];
    if (photo) ticks.push({ k: 'photo', label: 'Photo', on: true, note: 'as the Agent File\'s Face Plate' });
    if (n.path) ticks.push({ k: 'note', label: 'The NPC\'s note', on: true, note: 'into the Agent File\'s notes' });
    if (s.cell_id) ticks.push({ k: 'cell', label: 'Put them in ' + (o.cellName || 'the session\'s Cell'), on: true });
    return dialog({
      title: 'Make a player\'s Agent', go: 'Make the Agent', goesLabel: 'Goes with them',
      who: '<b>' + esc(n.name) + '</b><br>NPC in ' + esc(s.name || 'this session') + '<br><small>The player builds the sheet on Agent Hub (Recruit), starting from this name.</small>',
      ticks: ticks,
      onGo: function (player, t) {
        var code = genCode(n.name), lc = player.toLowerCase();
        var noteText = '';
        if (t.note && n.path && window.dgVault && window.dgVault.get) { var vn = window.dgVault.get(n.path); noteText = vn ? String(vn.content || '').replace(/^---[\s\S]*?\n---\n?/, '').trim().slice(0, 4000) : ''; }
        return db().then(function (d) {
          var brief = { agent_code: code, char_name: n.name, player_name: player, player_name_lc: lc, created_at: Date.now(), from_npc: n.name };
          if (t.photo && photo) { brief.face_plate_url = photo; }
          if (noteText) brief.notes = noteText;
          return d.collection('briefs').doc(code).set(brief);
        }).then(function () { return t.cell && s.cell_id ? addToCell(s.cell_id, code, null) : null; })
          .then(function () { return { ok: true, player: player, code: code }; });
      }
    });
  }

  /* ── A Friendly pregen to a new Agent ── */
  var pregens = null;
  function loadPregens() {
    if (pregens) return Promise.resolve(pregens);
    return fetch('friendly/pregens.json').then(function (r) { return r.json(); }).then(function (j) { pregens = (Array.isArray(j) ? j : j.pregens || []); return pregens; });
  }
  function loadSheetLib() {
    if (window.dgAgentSheet && window.dgAgentSheet.pregenToState) return Promise.resolve(window.dgAgentSheet);
    return new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = 'assets/agent-sheet.js';
      s.onload = function () { window.dgAgentSheet ? ok(window.dgAgentSheet) : no(new Error('The sheet reader didn\'t load.')); };
      s.onerror = function () { no(new Error('The sheet reader didn\'t load.')); };
      document.head.appendChild(s);
    });
  }
  function friendly(o) {
    return loadPregens().then(function (list) {
      var p = list.filter(function (x) { return String(x.id) === String(o.code); })[0];
      if (!p) throw new Error('That Friendly was not found.');
      var ticks = [{ k: 'sheet', label: 'Statistics and skills', fixed: true, note: 'always; HP, WP and SAN as on her sheet' },
        { k: 'bonds', label: 'Bonds and Motivations', on: true },
        { k: 'gear', label: 'Weapons', on: true }];
      if (o.cellId) ticks.push({ k: 'cell', label: 'Her place in ' + (o.cellName || 'the Cell'), on: true, note: 'the new Agent replaces the Friendly there' });
      return dialog({
        title: 'Hand to a player', go: 'Make the Agent', goesLabel: 'Goes along',
        who: '<b>' + esc(p.name) + '</b><br>Friendly · ' + esc(p.title || p.profession || '') + '<br><small>The Friendly stays a pregen for anyone; the new Agent is the player\'s own copy.</small>',
        ticks: ticks,
        onGo: function (player, t) {
          var code = genCode(p.name), lc = player.toLowerCase();
          return loadSheetLib().then(function (AS) {
            var st = AS.pregenToState(p, player);
            if (!t.bonds) { st.bonds = []; st.bio.motivations = ''; }
            if (!t.gear) st.lpWeapons = [];
            return db().then(function (d) {
              return Promise.all([
                d.collection('characters').doc(code).set({ agent_code: code, character_json: JSON.stringify(st), updated_at: new Date().toISOString(), player_name: player, player_name_lc: lc }),
                d.collection('briefs').doc(code).set({ agent_code: code, char_name: p.name, player_name: player, player_name_lc: lc, profession: p.title || p.profession || '', nationality: p.nationality || '', created_at: Date.now(), from_friendly: p.id })
              ]);
            });
          }).then(function () { return t.cell && o.cellId ? addToCell(o.cellId, code, o.code) : null; })
            .then(function () { return { ok: true, player: player, code: code }; });
        }
      });
    });
  }

  // A new Agent into a Cell (in place of `replace`, if given), through A-Cell's own
  // update_cell_members so Evidence visibility follows.
  function addToCell(cellId, code, replace) {
    return db().then(function (d) { return d.collection('cells').doc(cellId).get(); }).then(function (snap) {
      if (!snap.exists) return null;
      var m = (snap.data().member_codes || []).filter(function (c) { return c !== replace; });
      if (m.indexOf(code) < 0) m.push(code);
      return window.dgAcellApi.post({ action: 'update_cell_members', cell_id: cellId, member_codes: m });
    });
  }

  window.dgHandover = { agent: agent, npc: npc, friendly: friendly, _genCode: genCode };
})();
