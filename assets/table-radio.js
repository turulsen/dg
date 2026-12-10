/* ══════════════════════════════════════════════
   TABLE RADIO -- a small persistent widget, included on every player-
   reachable Hub page, that keeps a player "tuned in" to a Handler's
   music channel as they move around the Hub. A static multi-page site
   can't keep one <audio>/<iframe> alive across a real page navigation
   -- each page load is a fresh document -- so this widget re-embeds
   and seeks to the Handler's current track on every page it lands on,
   using the same server-stamped started_at timestamp every device
   reads, so it resumes in roughly the right spot rather than from
   zero. That's "loosely synced", not gapless: expect a beat of
   silence during the navigation itself. Landing in
   the Minimized state by default (see EXPANDED_KEY below) keeps that
   beat as unobtrusive as it can be -- a slim bar reappearing reads a
   lot less jarring than the full dial+video panel flashing in on
   every single page load.

   Now Playing sync: reads radio/{channel} in Firestore via a live
   onSnapshot listener (Firebase migration Phase 2), not a poll loop --
   the Handler's set/pause/resume_now_playing Apps Script actions keep
   that document current via Code.gs's dual-write bridge (see
   docs/firebase-migration/). Read-only and public (see firestore.rules)
   -- no sign-in needed for this widget, only the Handler-side A-Cell
   Music tab (a separate file, untouched by this phase) writes.

   Deliberately styled as its own self-contained floating "device"
   (dark, amber/green field-radio look) rather than trying to match
   each page's own theme -- a fixed prop identity reads better on every
   page than chasing each page's palette.

   Minimized vs Expanded: the video/audio embed is never removed from
   the DOM when minimizing (that would pause it) -- only its wrapper's
   height collapses to 0 with overflow:hidden, which keeps the iframe
   technically rendered (just visually clipped to nothing) so YouTube/
   SoundCloud keep playing in the background. Expanded gives a real,
   usable video area (220px, not the old cramped 70px) for actually
   interacting with YouTube's own scrubber/fullscreen/etc.

   Volume: a real 0-100 slider, not just mute. Direct <audio> uses its
   native .volume. YouTube's plain embed URL has no volume param at
   all, so a YouTube track is driven through the YouTube IFrame Player
   API (loaded on demand) instead of a raw <iframe src=...>, exposing
   setVolume()/mute()/unMute(). SoundCloud gets the same treatment via
   its own Widget API. The one generic-iframe fallback (an arbitrary
   embeddable URL that's neither) has never been controllable this way
   -- no API, cross-origin -- so its volume slider is hidden rather
   than shown non-functional.
   ══════════════════════════════════════════════ */
(function () {
  "use strict";
  // Inside the app shell (hub.html), the shell owns one hoisted copy of
  // this widget outside #dg-shell-content entirely -- a page loaded
  // *into* that iframe (e.g. agent-hub.html) must not also mount its
  // own, or both sit at the same fixed bottom-right position (this
  // widget's #dg-radio is position:fixed, which is relative to
  // whichever document it's actually in -- the iframe's own viewport
  // here, landing almost exactly on top of the shell's real one) with
  // no way to tell which pill is which, and only the inner copy (which
  // a real navigation destroys) would ever actually be reachable to tap.
  // window.frameElement is same-origin-only, so this is null for every standalone visit and
  // for any other embedding not in this explicit list.
  // data-dg-embed: a page embedded inside the Field Notes notebook
  // (Requisition, desktop Notes) -- the notebook's host page owns radio.
  if (window.frameElement &&
      (window.frameElement.id === 'dg-shell-content' ||
       window.frameElement.hasAttribute('data-dg-embed'))) return;
  // The ambient/stinger files live next to this script; a page in a
  // subfolder (notes/) resolved a bare 'assets/...' against its
  // own folder and found nothing.
  var ASSET_BASE_ = (function () {
    try { return document.currentScript.src.replace(/assets\/table-radio\.js(\?.*)?$/, ''); } catch (e) { return ''; }
  })();
  var FIREBASE_SDK_VERSION = '12.18.0';
  // Public Web SDK config for the dg-app-b3447 Firebase project -- not
  // a secret, same reasoning as every other client-side Firebase config;
  // security is enforced by firestore.rules, not by hiding this object.
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBiFBvgmrjtacxXvh7FHa9a28BbwV0LnDQ',
    authDomain: 'dg-app-b3447.firebaseapp.com',
    projectId: 'dg-app-b3447',
    storageBucket: 'dg-app-b3447.firebasestorage.app',
    messagingSenderId: '464997490443',
    appId: '1:464997490443:web:dad47a347ae7a64a9e4c0e'
  };
  var CHANNEL_KEY = 'dg_radio_channel';
  var MUTED_KEY = 'dg_radio_muted';
  var VOLUME_KEY = 'dg_radio_volume';
  var EXPANDED_KEY = 'dg_radio_expanded';
  // Live report: a Handler set the broadcast-wide Music mix to 0 and
  // still heard the track at full volume. The write (confirmed directly
  // in Firestore) and the mix math (confirmed by direct code execution)
  // both checked out in isolation, but there was no way to see the
  // REAL, live numbers on the actual device in question -- no Mac
  // available for Web Inspector on iOS Safari, so browser devtools were
  // never an option here. This puts the actual live numbers directly on
  // screen: mix/local-volume/mute state and the real <audio> element's
  // own .volume next to the status line, a number to read off the phone
  // directly. Originally gated behind a ?radiodebug=1 URL flag (see
  // BUGFIXES.md for two real bugs found in that gating mechanism
  // itself), but a live report of the flag still not taking effect
  // after a full close-Safari-and-reopen cycle -- ruling out caching --
  // meant the URL-param approach itself was the remaining point of
  // failure, unverifiable from outside the reporter's own device.
  // Simplified to always-on: the line is small, unobtrusive, and this
  // is a trusted-table home campaign, not a public deployment where a
  // stray technical readout would be a real concern.
  function isDebugOn_() { return true; }
  // Fixed numbered channels, picked by turning a dial rather than typing a
  // name -- five slots, no typos, no two players landing on "sam" vs "Sam".
  var CHANNELS = ['1', '2', '3', '4', '5'];

  var lastStartedAt = null;
  var lastPaused = false;
  var lastLoop = false;

  // Which live-controllable player (if any) currently backs the embed --
  // drives whether a mute/volume change can be applied in place (cheap,
  // no reload) or needs a full renderEmbed() rebuild.
  var currentEmbedKind = null; // 'yt' | 'sc' | 'audio' | 'generic' | null
  // The GainNode currently driving #dg-radio-audio's real output, when
  // Web Audio routing is active for it -- see attachGain_() below for
  // why this exists at all. Reset to null in destroyActivePlayers()
  // alongside currentEmbedKind.
  var trackGainNode = null;
  // True only while the CURRENT broadcast state is a real Handler-
  // paused one (applyLivePauseState(true)/renderEmbed() loading an
  // already-paused np) -- set alongside every intentional pause of
  // #dg-radio-audio, so its own 'pause' listener below can tell that
  // apart from an unprompted one and know whether to auto-resume.
  var intentionalPause = false;
  var ytPlayer = null;
  // A freshly-constructed YT.Player object exists synchronously, well
  // before the real embedded player has finished its handshake --
  // calling setVolume()/mute() on it during that window silently no-ops
  // in real YouTube embeds instead of throwing, so `ytPlayer` existing
  // is NOT a safe readiness signal on its own. This flag is the actual
  // one, set only inside onReady.
  var ytPlayerReady = false;
  var scWidget = null;
  // 2026-12-07 (the Handler's iPhone, A-Cell's speaker on: uploaded tracks
  // played, YouTube and SoundCloud were silent): an iPhone won't start an
  // embedded player's sound without a tap inside that player. When a
  // YouTube/SoundCloud track should be sounding here and isn't a few
  // seconds on, the radio shows itself with the player open and says to
  // tap ▶ in it (html.dg-radio-needs-tap, over any page hiding the radio);
  // once it plays it goes back. scPlaying: SoundCloud's own PLAY/PAUSE.
  var scPlaying = false, embedWatch_ = null, needsTap_ = false;
  function embedSounding_() {
    if (currentEmbedKind === 'yt') { try { return !!(ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() === 1); } catch (e) { return false; } }
    if (currentEmbedKind === 'sc') return scPlaying;
    return true;
  }
  function setNeedsTap_(on) {
    on = !!on;
    if (needsTap_ === on) return;
    needsTap_ = on;
    document.documentElement.classList.toggle('dg-radio-needs-tap', on);
    notifyState_();
  }
  // After a track is built, or this device unmuted: is the embed sounding?
  function watchEmbed_() {
    clearTimeout(embedWatch_);
    if (currentEmbedKind !== 'yt' && currentEmbedKind !== 'sc') { setNeedsTap_(false); return; }
    embedWatch_ = setTimeout(function () {
      var np = window._dgRadioLast;
      var want = !!(np && np.track_url && !np.paused && !isMuted() && (currentEmbedKind === 'yt' || currentEmbedKind === 'sc'));
      setNeedsTap_(want && !embedSounding_());
    }, 4000);
  }
  function embedPlaying_() { clearTimeout(embedWatch_); setNeedsTap_(false); }
  // Stopped on its own (not the Handler's pause, not muted): a tap again.
  function embedStopped_() {
    var np = window._dgRadioLast;
    if (np && np.track_url && !np.paused && !isMuted()) watchEmbed_();
  }
  // SoundCloud's Widget API is callback-based, not a synchronous getter
  // like YouTube's or <audio>'s own .currentTime -- duration is fetched
  // once on READY and cached here; position is pushed by the widget's
  // own PLAY_PROGRESS event rather than polled, since getPosition() is
  // also callback-based and polling it every tick would mean a new
  // postMessage round-trip to the iframe every second for no benefit.
  var scDuration = null;
  var scPosition = 0;
  var ytApiLoading = false;
  var ytApiCallbacks = [];
  // Ambient loops + one-shot stingers: the Table Radio soundboard, fully
  // independent of the main "Now Playing" track/embed above -- ambience
  // can run under a track, over silence, or across a track change, so it
  // gets its own teardown/volume handling instead of folding into
  // destroyActivePlayers()/renderEmbed(), which only ever concern the
  // single primary track. Real recorded SFX, replacing an earlier
  // procedurally-synthesized attempt that was built, tested, and
  // deliberately abandoned for poor audio quality (see design-graveyard/
  // table-radio-audio-soundscape's own RETROSPECTIVE.md).
  // layer id -> { el, key }. `key` (started_at|paused_at|loop) identifies
  // which instance-state the element currently reflects, so a snapshot
  // that changes some OTHER layer doesn't cause a redundant reseek of
  // this one -- same discipline as A-Cell's own preview-instance
  // tracking for the main track.
  var ambientAudioEls = {};
  // fired_at -> { el, key }, same shape as ambientAudioEls -- a stinger
  // a Handler has turned into a loop (setStingerLoop_) needs the exact
  // same pause/resume/seek tracking an ambient layer does, addressed by
  // fired_at instead of id since the same stinger id can have several
  // independent instances firing close together.
  var stingerAudioEls = {};
  // Broadcast-wide mix levels (0-100, default 100/unmixed) for the main
  // track vs. the ambient/stinger layer -- set by the Handler
  // (set_track_volume/set_ambient_volume) and applied here ON TOP of
  // this listener's own local volume slider, not instead of it, so a
  // Handler fading ambient up under the music changes what every
  // listener actually hears, not just their own preview. Updated from
  // every Now Playing snapshot in handleNowPlaying().
  var mixTrackVolume = 100;
  var mixAmbientVolume = 100;
  // Effects have their own level since 2026-10-30 (effects_volume); a
  // channel without one follows the loops' level, as before.
  var mixEffectsVolume = null;
  function mixedVolumePercent_(bucket) {
    var mix = bucket === 'track' ? mixTrackVolume : bucket === 'effects' && mixEffectsVolume != null ? mixEffectsVolume : mixAmbientVolume;
    return Math.round(getVolume() * (mix / 100));
  }

  // Live report, confirmed via the debug readout (see refreshDebugLine_'s
  // own comment below): a Handler's Music mix at 0, this listener's own
  // volume at 100, MUTED -- the readout correctly showed track.volume=
  // 0.00 (el.muted), yet un-muting still played the track at full,
  // uncontrolled volume. The property write was never the problem --
  // iOS Safari has silently ignored HTMLMediaElement.volume for real
  // playback output for as long as it's existed (only .muted is
  // honored; actual output volume is tied to the hardware buttons).
  // .volume still happily stores and reads back whatever's assigned --
  // that's why the debug line could read exactly right while the actual
  // sound coming out of the phone was completely uncontrolled by it.
  // GainNode.gain, a real node in the Web Audio graph rather than a
  // cosmetic media-element property, IS honored on iOS -- this is the
  // standard, widely-used workaround. ensureAudioCtx_()/attachGain_()
  // wire every <audio> element (main track, ambient loops, stingers)
  // through one, with setAudioLevel_() falling back to the old .volume/
  // .muted path if Web Audio itself isn't available at all.
  var audioCtx = null;
  function ensureAudioCtx_() {
    try {
      if (!audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        audioCtx = new Ctx();
      }
      // iOS suspends a freshly-created (or backgrounded-and-returned-to)
      // context until a real user gesture resumes it -- the same class of
      // restriction already handled for <audio>.play() elsewhere in this
      // file. Every call site here (mute/volume slider input, the Resume
      // tap, and each element's own creation, which only ever happens
      // from a live snapshot after the widget's already been interacted
      // with once) is a reasonable place to nudge it awake.
      if (audioCtx.state !== 'running') {
        var resumed = audioCtx.resume();
        if (resumed && resumed.then) resumed.then(wireLiveElements_, function () { /* best effort */ });
      }
    } catch (e) { return null; }
    return audioCtx;
  }
  // Any tap or key on the page counts as the gesture iOS needs: create
  // or resume the context then (so sounds can use the gain node -- the
  // radio's own buttons aren't the only thing players touch), unlock
  // spare <audio> elements for the next tracks and sound effects, and
  // retry anything the browser refused to start without a tap.
  // pointerdown only wakes the context: Safari doesn't count it as the
  // gesture media playback needs, touchend/click/keydown it does.
  function onTap_(e) {
    if (!audioCtx || audioCtx.state !== 'running') ensureAudioCtx_();
    if (e.type === 'pointerdown') return;
    topUpAudioPool_();
    retryBlockedPlays_();
    setTimeout(wireLiveElements_, 0);
  }
  // In the app shell (hub.html) this widget lives in the outer page while
  // the sheet, Agent Hub and A-Cell load in #dg-shell-content -- where
  // nearly every tap happens, and a tap in a frame never reaches the
  // outer document's listeners. So listen in same-origin frames too
  // (re-hooked on every load); the tap's permission to play sound
  // carries up to this page (HTML user activation reaches ancestors).
  function hookTaps_(doc) {
    if (!doc || doc.__dgRadioTaps) return;
    doc.__dgRadioTaps = true;
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (t) {
      doc.addEventListener(t, onTap_, { capture: true, passive: true });
    });
    var hookFrame = function (f) {
      if (f.__dgRadioTapsFrame) return;
      f.__dgRadioTapsFrame = true;
      var hookNow = function () { try { hookTaps_(f.contentDocument); } catch (e) { /* cross-origin: not ours */ } };
      f.addEventListener('load', hookNow);
      hookNow();
    };
    Array.prototype.forEach.call(doc.querySelectorAll('iframe'), hookFrame);
    if (window.MutationObserver && doc.documentElement) {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          Array.prototype.forEach.call(m.addedNodes, function (n) {
            if (n.nodeType !== 1) return;
            if (n.tagName === 'IFRAME') hookFrame(n);
            else if (n.querySelector && n.querySelector('iframe')) Array.prototype.forEach.call(n.querySelectorAll('iframe'), hookFrame);
          });
        });
      }).observe(doc.documentElement, { childList: true, subtree: true });
    }
  }
  hookTaps_(document);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && audioCtx && audioCtx.state !== 'running') {
      var resumed = audioCtx.resume();
      if (resumed && resumed.then) resumed.then(wireLiveElements_, function () { /* needs a tap; the listener above has it */ });
    }
  });

  /* ── Unlocked <audio> elements (iOS) ──────────────────────────────
     Safari lets an <audio> element start playing on its own only after
     that same element was started (or loaded) inside a tap. The widget
     used to build a fresh element for every track and every sound
     effect, so on an iPhone/iPad each song change sat silent behind the
     Resume button and sound effects never played at all. Now every tap
     unlocks a few spare elements (a muted, 10 ms silent clip played
     inside the tap -- the same trick audio libraries such as howler.js
     use), tracks/ambience/stingers take one of those, and a finished one
     goes back to the spares instead of being thrown away. An element
     already wired into the gain node stays wired (Web Audio can't undo
     that), so it is only reused for files the gain node can hear
     (same-origin, or a host that sent CORS headers) while the context
     is running. ── */
  var SILENT_WAV_ = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  var POOL_SIZE_ = 6;
  var spareAudio = [];      // unlocked, never wired to Web Audio
  var spareWiredAudio = []; // unlocked, already wired to a gain node
  function resetAudioEl_(el) {
    try { el.pause(); } catch (e) { /* already gone */ }
    try { el.removeAttribute('src'); el.load(); } catch (e) { /* already gone */ }
    el.removeAttribute('id');
    el.removeAttribute('crossorigin');
    el.loop = false;
    el.muted = false;
    el.volume = 1;
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  function topUpAudioPool_() {
    while (spareAudio.length < POOL_SIZE_) {
      var el = document.createElement('audio');
      el._dgOff = [];
      spareAudio.push(el);
      try {
        el.muted = true;
        el.src = SILENT_WAV_;
        var p = el.play();
        if (p && p.then) {
          (function (a) {
            var done = function () { if (!a._dgInUse) resetAudioEl_(a); };
            p.then(done, done);
          })(el);
        } else {
          resetAudioEl_(el);
        }
      } catch (e) { /* still usable, just maybe not unlocked */ }
    }
  }
  // wireable: this file can go through the gain node (same origin, or a
  // host that answered the CORS probe).
  function takeAudioEl_(wireable) {
    var el = null;
    if (wireable && audioCtx && audioCtx.state === 'running') el = spareWiredAudio.shift() || null;
    if (!el) el = spareAudio.shift() || null;
    if (el) { resetAudioEl_(el); } else { el = document.createElement('audio'); }
    el._dgOff = [];
    el._dgInUse = true;
    return el;
  }
  // addEventListener that releaseAudioEl_() undoes -- a reused element
  // must not carry the last track's 'pause'/'ended'/'loadedmetadata'
  // handlers into the next one.
  function listen_(el, type, fn, opts) {
    el.addEventListener(type, fn, opts);
    (el._dgOff = el._dgOff || []).push([type, fn, opts]);
  }
  function releaseAudioEl_(el) {
    if (!el) return;
    (el._dgOff || []).forEach(function (l) { el.removeEventListener(l[0], l[1], l[2]); });
    el._dgOff = [];
    el._dgInUse = false;
    blockedPlays = blockedPlays.filter(function (b) { return b.el !== el; });
    resetAudioEl_(el);
    var pool = el._dgGain ? spareWiredAudio : spareAudio;
    if (pool.length < POOL_SIZE_ * 2) pool.push(el);
  }
  // play() the browser refused (no tap yet): try again on the next tap
  // anywhere on the page, inside that tap.
  var blockedPlays = [];
  function retryOnTap_(el, fn) {
    blockedPlays = blockedPlays.filter(function (b) { return b.el !== el; });
    blockedPlays.push({ el: el, fn: fn });
  }
  function retryBlockedPlays_() {
    var list = blockedPlays;
    blockedPlays = [];
    list.forEach(function (b) { try { b.fn(); } catch (e) { /* best effort */ } });
  }
  // Once the context runs, put what's already playing through the gain
  // node too, so the volume slider works on iOS from the next tap on --
  // not only for the next track.
  function wireLiveElements_() {
    if (!audioCtx || audioCtx.state !== 'running') return;
    var changed = false;
    var mainEl = document.getElementById('dg-radio-audio');
    if (mainEl && trackWireable && !trackGainNode) {
      trackGainNode = attachGain_(mainEl);
      if (trackGainNode) { trackRoute = 'webaudio'; changed = true; }
    }
    [ambientAudioEls, stingerAudioEls].forEach(function (map) {
      Object.keys(map).forEach(function (k) {
        if (!map[k].gain) { map[k].gain = attachGain_(map[k].el); if (map[k].gain) changed = true; }
      });
    });
    if (changed) applyLiveMuteVolume();
  }
  // Wires one <audio> element through a GainNode. Web Audio allows that
  // once per element (a second createMediaElementSource throws), so the
  // gain node is kept on the element (el._dgGain) and handed back when a
  // reused element comes through here again. Returns null (caller falls back to the
  // old .volume/.muted path) if Web Audio isn't available at all, or if
  // wiring it up throws for any other reason -- better a listener stuck
  // with the old, known-limited-on-iOS behavior than no audio at all.
  function attachGain_(el) {
    var ctx = ensureAudioCtx_();
    if (!ctx) return null;
    // A suspended context (created before any tap on this page, or
    // interrupted on iOS) outputs silence for everything wired into it,
    // and Safari can stall such an element mid-track. The table heard
    // nothing: tracks "playing" but stuck at 1:19, stingers silent. Only
    // wire through the gain node while the context is really running;
    // otherwise play the element directly -- always audible, only its
    // volume is then ignored on iOS.
    if (el._dgGain) return el._dgGain; // a reused element stays wired
    if (ctx.state !== 'running') return null;
    try {
      var source = ctx.createMediaElementSource(el);
      var gain = ctx.createGain();
      source.connect(gain);
      gain.connect(ctx.destination);
      el._dgGain = gain;
      return gain;
    } catch (e) { return null; }
  }
  // Single place that actually applies a computed mute+volume level to
  // one element. Always sets the native .muted/.volume too, even when a
  // gainNode is also driving the real output -- harmless where Web Audio
  // routing works (the graph is the one actually heard), and it's what
  // keeps every existing readback/assertion of the native properties
  // meaningful, plus gives the debug readout's two numbers (el.volume
  // and gain) something to agree on unless a NEW bug ever splits them.
  function setAudioLevel_(el, gainNode, mixedPercent, muted) {
    el.muted = muted;
    el.volume = mixedPercent / 100;
    if (gainNode) {
      gainNode.gain.value = muted ? 0 : (mixedPercent / 100);
    }
  }

  /* ── Issue #39: when the MAIN track may go through Web Audio ──────
     The gain node above is the only volume control iOS honours, but
     routing a cross-origin <audio> through it is only audible when the
     file is served with CORS headers AND the element asked for them
     (crossorigin="anonymous"). Verified on WebKit with a two-origin
     test: no CORS -> the track plays but the graph outputs pure silence
     (the live "ctx=running, gain=0.94, nothing audible" report);
     crossorigin="anonymous" on a host that sends no CORS headers -> the
     track fails to load at all. Firebase Storage sends CORS headers only
     once the bucket has a CORS config (see storage.cors.json).
     So the main track asks first: one CORS request to its URL (headers
     only, body aborted). Allowed -> crossorigin + gain node, volume
     works on iOS. Anything else -> the plain element, exactly as before
     this change. Same-origin files need no asking. A "yes" is
     remembered per Storage bucket for this tab (sessionStorage), a "no"
     only for this page -- so configuring the bucket takes effect on the
     next page load with no code change. ── */
  var CORS_OK_KEY = 'dg_radio_cors_ok';
  var corsKnown = {};   // key -> true | false (this page)
  var corsWaiting = {}; // key -> [callbacks] while a probe is in flight
  function corsKey_(url) {
    var m = /^(https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/)/.exec(url) ||
      /^(https:\/\/storage\.googleapis\.com\/[^/]+\/)/.exec(url);
    if (m) return m[1];
    try { return new URL(url, location.href).origin; } catch (e) { return String(url); }
  }
  function isSameOrigin_(url) {
    try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; }
  }
  function readCorsOk_() {
    try { return JSON.parse(sessionStorage.getItem(CORS_OK_KEY) || '{}'); } catch (e) { return {}; }
  }
  function rememberCors_(key, ok) {
    corsKnown[key] = ok;
    try {
      var saved = readCorsOk_();
      if (ok) saved[key] = true; else delete saved[key];
      sessionStorage.setItem(CORS_OK_KEY, JSON.stringify(saved));
    } catch (e) { /* private mode: this page still remembers */ }
  }
  // cb(route): 'webaudio' (gain node, crossorigin only if cross-origin)
  // or 'element' (plain <audio>, the pre-#39 behaviour). Synchronous
  // when the answer is already known.
  function mainTrackRoute_(url, cb) {
    if (!(window.AudioContext || window.webkitAudioContext)) { cb('element'); return; }
    if (isSameOrigin_(url)) { cb('webaudio'); return; }
    if (!window.fetch) { cb('element'); return; }
    var key = corsKey_(url);
    if (!(key in corsKnown) && readCorsOk_()[key]) corsKnown[key] = true;
    if (key in corsKnown) { cb(corsKnown[key] ? 'webaudio' : 'element'); return; }
    if (corsWaiting[key]) { corsWaiting[key].push(cb); return; }
    corsWaiting[key] = [cb];
    var settled = false;
    function finish(ok, definite) {
      if (settled) return;
      settled = true;
      if (definite) rememberCors_(key, ok);
      var cbs = corsWaiting[key] || [];
      delete corsWaiting[key];
      cbs.forEach(function (f) { f(ok ? 'webaudio' : 'element'); });
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    // A slow answer plays the track the old way now and asks again next
    // time -- never holds the music hostage to the probe.
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); finish(false, false); }, 2500);
    fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        clearTimeout(timer);
        if (ctrl) ctrl.abort(); // headers are the answer; skip the body
        finish(res.ok, true);
      })
      .catch(function () { clearTimeout(timer); finish(false, true); });
  }
  // Which route the current main track took, for the debug readout.
  var trackRoute = null;
  // Whether the current main track's file can go through the gain node
  // (same origin, or a CORS "yes"): wireLiveElements_() wires it as soon
  // as the AudioContext runs, even mid-track.
  var trackWireable = false;
  // Bumped by destroyActivePlayers(): a probe answering for a track that
  // has since been replaced must not build its <audio> over the new one.
  var audioBuildSeq = 0;
  // Which stinger fired_at values have already been played on THIS
  // client, so a fresh onSnapshot (page load, reconnect, channel
  // re-tune) doesn't replay the last few minutes' worth of one-shot
  // stingers -- only ones fired from here on. A stinger a Handler has
  // explicitly looped is treated as "still on air" regardless (same as
  // an ambient layer would be), not backlog. Reset to null on every
  // (re)tune; applyStingers_'s first call after that seeds it from
  // whatever's already on the doc.
  var seenStingerFires = null;
  var scApiLoading = false;
  var scApiCallbacks = [];

  function channelIndex(ch) {
    var i = CHANNELS.indexOf(ch);
    return i === -1 ? 0 : i;
  }

  function getChannel() {
    try { return localStorage.getItem(CHANNEL_KEY) || ''; } catch (e) { return ''; }
  }
  function setChannel(ch) {
    try { localStorage.setItem(CHANNEL_KEY, ch); } catch (e) { /* best effort */ }
  }
  function clearChannel() {
    try { localStorage.removeItem(CHANNEL_KEY); } catch (e) { /* best effort */ }
  }
  function isMuted() {
    try { return localStorage.getItem(MUTED_KEY) !== '0'; } catch (e) { return true; }
  }
  function setMuted(m) {
    try { localStorage.setItem(MUTED_KEY, m ? '1' : '0'); } catch (e) { /* best effort */ }
  }
  function getVolume() {
    try {
      var v = parseInt(localStorage.getItem(VOLUME_KEY), 10);
      return (v >= 0 && v <= 100) ? v : 70;
    } catch (e) { return 70; }
  }
  function setVolume(v) {
    try { localStorage.setItem(VOLUME_KEY, String(v)); } catch (e) { /* best effort */ }
  }
  function isExpanded() {
    try { return localStorage.getItem(EXPANDED_KEY) === '1'; } catch (e) { return false; }
  }
  function setExpanded(e) {
    try { localStorage.setItem(EXPANDED_KEY, e ? '1' : '0'); } catch (e) { /* best effort */ }
  }

  function extractYouTubeId(url) {
    var m = (url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
    return m ? m[1] : null;
  }
  function isSoundCloud(url) { return /soundcloud\.com/i.test(url || ''); }
  function isDirectAudio(url) { return /\.(mp3|wav|ogg|m4a)(\?|#|$)/i.test((url || '').split(/[?#]/)[0]); }

  /* ── YouTube IFrame Player API, loaded on demand (only if/when a
     YouTube track actually plays) ── */
  function ensureYouTubeApi(cb) {
    if (window.YT && window.YT.Player) { cb(); return; }
    ytApiCallbacks.push(cb);
    if (ytApiLoading) return;
    ytApiLoading = true;
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prev === 'function') prev();
      var cbs = ytApiCallbacks; ytApiCallbacks = [];
      cbs.forEach(function (fn) { fn(); });
    };
    var s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  }

  /* ── SoundCloud Widget API, same on-demand loading ── */
  function ensureSoundCloudApi(cb) {
    if (window.SC && window.SC.Widget) { cb(); return; }
    scApiCallbacks.push(cb);
    if (scApiLoading) return;
    scApiLoading = true;
    var s = document.createElement('script');
    s.src = 'https://w.soundcloud.com/player/api.js';
    s.onload = function () {
      var cbs = scApiCallbacks; scApiCallbacks = [];
      cbs.forEach(function (fn) { fn(); });
    };
    document.head.appendChild(s);
  }

  // Recomputes, from wall-clock "now", how far into the broadcast a
  // channel's current track should be -- shared by renderEmbed() (for
  // both the <audio> seek and YouTube's playerVars.start) and
  // seekAudioToLive_()'s post-interruption reseek below, so both land on
  // the same live position instead of two slightly different formulas.
  function liveElapsedSeconds_(np) {
    var isPaused = !!np.paused;
    var pausedAtMs = np.paused_at || Date.now();
    return isPaused
      ? Math.max(0, Math.floor((pausedAtMs - (np.started_at || pausedAtMs)) / 1000))
      : Math.max(0, Math.floor((Date.now() - (np.started_at || Date.now())) / 1000));
  }

  // Seeks an <audio> element to the live position for the given
  // now-playing doc, THEN invokes `then` (if given) -- calling .play()
  // before metadata has loaded and a later currentTime assignment both
  // "work" individually, but calling play() first turned out to win the
  // race: Chromium (confirmed via a currentTime-setter probe, not just
  // suspected) silently resets the seek back toward 0 once the requested
  // playback actually starts, discarding a currentTime set in between.
  // Routing every play() call through `then` guarantees the seek is
  // fully applied first. Also handles setting .currentTime before the
  // element has loaded enough to know its own duration at all (readyState
  // 0, HAVE_NOTHING) -- deferred until loadedmetadata, since iOS Safari
  // is known to silently drop that assignment rather than queue it.
  function seekAudioToLive_(audioEl, np, then) {
    if (!audioEl || !np) { if (then) then(); return; }
    function apply() {
      // liveElapsedSeconds_() is pure wall-clock math off started_at, with
      // no idea how long the track actually is -- a broadcast left running
      // (or never explicitly stopped) past the track's own duration
      // produces an elapsed reading beyond the end entirely.
      var elapsed = liveElapsedSeconds_(np);
      var duration = audioEl.duration;
      var overran = isFinite(duration) && duration > 0 && elapsed >= duration;
      if (overran) {
        if (np.loop) {
          // Still legitimately on its Nth loop -- land on the actual
          // position within the CURRENT loop, not parked at the end,
          // matching what every listener who's been tuned in the whole
          // time is actually hearing right now.
          elapsed = elapsed % duration;
        } else {
          // Genuinely over, not looping. Live report + direct
          // reproduction: clamping elapsed to exactly `duration` (an
          // earlier fix, meant to keep a stale broadcast "at least
          // seekable/audible up to its own end instead of silently dead
          // air") lands currentTime EXACTLY on the media element's own
          // "effective end" -- and calling .play() from there makes the
          // browser itself seek back to the earliest position first, per
          // the HTMLMediaElement play() algorithm ("if the current
          // playback position is the same as the effective end of the
          // media resource, seek to the earliest possible position").
          // That's why a broadcast that had simply run past a short
          // track's own length kept audibly restarting from the
          // beginning on every late tune-in or Handler resume, instead
          // of just staying silent as a finished, non-looping track
          // should. Not invoking `then` (what actually calls .play()) is
          // the fix -- still seeks to the end so the scrubber/duration
          // reads correctly, just never plays from there.
          elapsed = duration;
          then = null;
        }
      }
      try { audioEl.currentTime = elapsed; } catch (e) { /* not seekable yet */ }
      if (then) then();
    }
    if (audioEl.readyState >= 1) { apply(); return; }
    listen_(audioEl, 'loadedmetadata', apply, { once: true });
  }

  function destroyActivePlayers() {
    if (ytPlayer) { try { ytPlayer.destroy(); } catch (e) { /* already gone */ } ytPlayer = null; }
    ytPlayerReady = false;
    scWidget = null; // SC.Widget doesn't need explicit teardown -- its iframe is about to be replaced/removed anyway
    scDuration = null;
    scPosition = 0;
    // Real bug, live-reported: switching Track Library tracks played the
    // old and new mp3 simultaneously, with no way to stop the old one.
    // renderEmbed() replaces #dg-radio-embed-wrap's innerHTML to build
    // the new embed, but a playing HTMLMediaElement does NOT stop just
    // because it's removed from the document -- it keeps decoding and
    // playing, orphaned, until explicitly paused (or eventually GC'd,
    // with no fixed timeline). Once replaced, getElementById('dg-radio-
    // audio') only ever returns the NEW element, so the old one becomes
    // permanently unreachable -- exactly "can't stop the one that was
    // playing before". Must pause() AND clear the src (not just
    // pause()) -- a paused element with a src still loaded can audibly
    // resume if anything ever calls .play() on a stale reference again.
    var oldAudioEl = document.getElementById('dg-radio-audio');
    if (oldAudioEl) {
      try {
        // Set BEFORE pause() -- pausing fires this same element's own
        // 'pause' listener (added in renderEmbed() below), which treats
        // an unprompted pause as a playback interruption to recover
        // from and calls .play() right back on it. intentionalPause is
        // reset to the new track's real state as soon as one exists (see
        // renderEmbed()'s 'audio' branch below), so this is safe to
        // leave set for however long it takes for that to happen.
        intentionalPause = true;
        // Back to the unlocked spares (listeners off, src cleared,
        // paused) rather than thrown away -- see takeAudioEl_().
        releaseAudioEl_(oldAudioEl);
      } catch (e) { /* already gone */ }
    }
    currentEmbedKind = null;
    trackGainNode = null;
    trackRoute = null;
    trackWireable = false;
    audioBuildSeq++;
  }

  // Same elapsed-time formula as liveElapsedSeconds_(np) above, just
  // generalized to any object carrying started_at/paused/paused_at --
  // an ambient-layer or stinger instance from Code.gs's soundboard
  // actions has the exact same shape as the main Now Playing doc.
  function instanceElapsedSeconds_(inst) {
    var isPaused = !!inst.paused;
    var pausedAtMs = inst.paused_at || Date.now();
    return isPaused
      ? Math.max(0, Math.floor((pausedAtMs - (inst.started_at || pausedAtMs)) / 1000))
      : Math.max(0, Math.floor((Date.now() - (inst.started_at || Date.now())) / 1000));
  }

  // Starts/stops/reseeks <audio> elements to match the channel's active
  // ambient layers exactly -- diffed against ambientAudioEls rather than
  // torn down and rebuilt wholesale on every snapshot, so a layer that
  // was already looping keeps its own playback position instead of
  // restarting every time some OTHER layer or the main track changes.
  // Each active layer is now a full instance object (started_at/paused/
  // paused_at/loop), not a bare id, so a Handler pausing, seeking, or
  // un-looping one specific loop from A-Cell's Active Sounds panel is
  // reflected here exactly the same way the main track's own pause/
  // resume/seek already is -- and Stop (removing it from the array
  // entirely) is unambiguous, unlike a toggle button whose current
  // state is easy to lose track of.
  // Upgrades a bare ambient-layer id string (the field's ORIGINAL,
  // pre-instance-object shape) into the full object shape -- matches
  // Code.gs's own normalizeAmbientLayer_(). A stale string can still
  // reach this client via Firestore for a channel that hasn't had a
  // fresh ambient write since this migration shipped (every write
  // normalizes and re-patches the whole array server-side, but reads in
  // between see whatever's already there); without this, `l.id` on a
  // bare string is undefined and the loop becomes permanently
  // unreachable by id, unable to ever be diffed away.
  function normalizeAmbientLayer_(l) {
    return typeof l === 'string' ? { id: l, started_at: Date.now(), paused: false, paused_at: 0, loop: true } : l;
  }

  function applyAmbientLayers_(activeLayers) {
    activeLayers = (Array.isArray(activeLayers) ? activeLayers : []).map(normalizeAmbientLayer_);
    var activeIds = activeLayers.map(function (l) { return l.id; });
    Object.keys(ambientAudioEls).forEach(function (id) {
      if (activeIds.indexOf(id) === -1) {
        var entry = ambientAudioEls[id];
        try { releaseAudioEl_(entry.el); } catch (e) { /* already gone */ }
        delete ambientAudioEls[id];
      }
    });
    activeLayers.forEach(function (layer) {
      var entry = ambientAudioEls[layer.id];
      if (!entry) {
        // Same-origin file: always fine for the gain node.
        var el = takeAudioEl_(true);
        el.src = ASSET_BASE_ + 'assets/ambient/' + layer.id + '.mp3';
        el.style.display = 'none';
        document.body.appendChild(el);
        var ambientGain = attachGain_(el);
        setAudioLevel_(el, ambientGain, mixedVolumePercent_('ambient'), isMuted());
        entry = { el: el, key: '', gain: ambientGain };
        ambientAudioEls[layer.id] = entry;
      }
      entry.el.loop = !!layer.loop;
      var key = layer.started_at + '|' + layer.paused_at + '|' + (layer.loop ? 1 : 0);
      if (entry.key === key) return;
      entry.key = key;
      var applyState = function () {
        try { entry.el.currentTime = instanceElapsedSeconds_(layer); } catch (e) { /* not seekable yet */ }
        if (layer.paused) {
          entry.el.pause();
        } else {
          // Same muted-autoplay-then-unmute-later pattern the main track
          // already relies on -- starting muted (the default until the
          // first Sound tap) always autoplays; a later mute-button tap
          // just flips .muted on an already-playing element.
          var p = entry.el.play();
          // No Resume button for ambience: it just starts on the next tap.
          if (p && p.catch) p.catch(function () {
            if (ambientAudioEls[layer.id] === entry) retryOnTap_(entry.el, applyState);
          });
        }
      };
      if (entry.el.readyState >= 1) applyState();
      else {
        listen_(entry.el, 'loadedmetadata', applyState, { once: true });
        // iOS loads nothing into an element no tap has unlocked yet.
        retryOnTap_(entry.el, function () {
          if (ambientAudioEls[layer.id] === entry && entry.el.readyState < 1) applyState();
        });
      }
    });
  }

  // Plays/stops/reseeks stinger instances the same instance-diffing way
  // applyAmbientLayers_ does above -- an ARRAY of recent instances (not
  // a single scalar), so two stingers triggered close together both
  // survive to be played here as separate, naturally overlapping
  // <audio> elements instead of the second clobbering the first. A
  // stinger a Handler turns into a loop (setStingerLoop_) is tracked
  // exactly like an ambient layer from that point on; an ordinary
  // one-shot's own 'ended' event cleans itself up, and reaching the end
  // of the array (removed via stop_stinger, or trimmed out of history)
  // stops it early for every listener, not just this device.
  function applyStingers_(stingers, stops) {
    stingers = Array.isArray(stingers) ? stingers : [];
    stops = Array.isArray(stops) ? stops : [];
    var isFirstSnapshot = seenStingerFires === null;
    if (isFirstSnapshot) seenStingerFires = {};

    // Gone from the doc: only the Handler's Stop (stinger_stops) or a
    // loop ends the sound here. A one-shot also leaves when A-Cell tidies
    // up after its own silent preview, or when newer fires trim it out of
    // the history, and either used to cut the players' sound mid-scream.
    var activeFiredAts = stingers.map(function (s) { return s.fired_at; });
    Object.keys(stingerAudioEls).forEach(function (firedAtKey) {
      if (activeFiredAts.indexOf(Number(firedAtKey)) !== -1) return;
      var oldEntry = stingerAudioEls[firedAtKey];
      if (!oldEntry.loop && stops.indexOf(Number(firedAtKey)) === -1) return;
      try { releaseAudioEl_(oldEntry.el); } catch (e) { /* already gone */ }
      delete stingerAudioEls[firedAtKey];
    });

    stingers.forEach(function (s) { startStinger_(s, isFirstSnapshot); });
  }
  // One stinger instance: start it, or bring it in line with its state.
  // Also called straight from a Handler's tap in A-Cell (dgRadio.playStinger,
  // 2026-10-30): inside the tap iOS lets it start, where waiting for the
  // snapshot could find the tap no longer counted.
  function startStinger_(s, isFirstSnapshot) {
      var alreadySeen = !!seenStingerFires[s.fired_at];
      seenStingerFires[s.fired_at] = true;
      // A fresh tune-in shouldn't replay the last few minutes' worth of
      // one-shot fires -- but a stinger a Handler has explicitly looped
      // is legitimately still "on air" right now, same as an ambient
      // layer would be, not backlog to skip.
      if (isFirstSnapshot && !s.loop) return;
      // A one-shot stinger this client has already seen, with no
      // currently-playing element for it, already finished naturally
      // (its own 'ended' handler cleaned it up) -- not a signal to
      // start it again from scratch.
      if (!s.loop && alreadySeen && !stingerAudioEls[s.fired_at]) return;

      var entry = stingerAudioEls[s.fired_at];
      if (!entry) {
        var el = takeAudioEl_(true);
        el.src = ASSET_BASE_ + 'assets/stingers/' + s.id + '.mp3';
        el.style.display = 'none';
        document.body.appendChild(el);
        var stingerGain = attachGain_(el);
        setAudioLevel_(el, stingerGain, mixedVolumePercent_('effects'), isMuted());
        listen_(el, 'ended', function () {
          if (stingerAudioEls[s.fired_at] && stingerAudioEls[s.fired_at].el === el) delete stingerAudioEls[s.fired_at];
          releaseAudioEl_(el);
        });
        entry = { el: el, key: '', gain: stingerGain };
        // A fire this device watched arrive plays from its own start,
        // timed from the moment it got here: catching up by the Handler's
        // clock skipped a 2-second whimper entirely once the snapshot,
        // the file load and any clock difference added up.
        if (!alreadySeen) entry.arrivedAt = Date.now();
        stingerAudioEls[s.fired_at] = entry;
      }
      entry.el.loop = !!s.loop;
      entry.loop = !!s.loop;
      var key = s.started_at + '|' + s.paused_at + '|' + (s.loop ? 1 : 0);
      if (entry.key === key) return;
      entry.key = key;
      var elapsedNow = function () {
        // Untouched since it was fired (no pause or seek moved started_at).
        if (entry.arrivedAt && !s.paused && s.started_at === s.fired_at) return (Date.now() - entry.arrivedAt) / 1000;
        return instanceElapsedSeconds_(s);
      };
      var applyState = function () {
        try { entry.el.currentTime = elapsedNow(); } catch (e) { /* not seekable yet */ }
        if (s.paused) {
          entry.el.pause();
        } else {
          var p = entry.el.play();
          // Blocked (no tap yet on this device): a looped one starts on
          // the next tap anywhere, a one-shot only if that tap comes
          // before it would have finished anyway. No Resume button for
          // these -- taken spare elements are unlocked, so this is rare.
          if (p && p.catch) p.catch(function () {
            if (stingerAudioEls[s.fired_at] !== entry) return;
            retryOnTap_(entry.el, function () {
              if (stingerAudioEls[s.fired_at] !== entry) return;
              var d = entry.el.duration;
              if (!s.loop && isFinite(d) && d > 0 && elapsedNow() >= d) {
                delete stingerAudioEls[s.fired_at];
                releaseAudioEl_(entry.el);
                return;
              }
              applyState();
            });
          });
        }
      };
      if (entry.el.readyState >= 1) applyState();
      else {
        listen_(entry.el, 'loadedmetadata', applyState, { once: true });
        // iOS loads nothing into an element no tap has unlocked yet.
        retryOnTap_(entry.el, function () {
          if (stingerAudioEls[s.fired_at] === entry && entry.el.readyState < 1) applyState();
        });
      }
  }

  // Formats a seconds count as m:ss (no leading-zero hours -- nothing in
  // this app plays anything long enough to need them).
  function formatTime_(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // Read-only progress display -- deliberately NOT a draggable seek bar.
  // Only the Handler's A-Cell Music tab can scrub (seek_now_playing),
  // keeping every listener's playback provably in sync with the
  // broadcast instead of letting each one drift by scrubbing their own
  // local copy. Pulls elapsed/duration from whichever embed kind is
  // actually live; hides itself entirely for a kind that can't report
  // both (the generic-iframe fallback, or before an API/embed is ready).
  function progressNow_() {
    var elapsed = null, duration = null;
    if (currentEmbedKind === 'audio') {
      var audioEl = document.getElementById('dg-radio-audio');
      if (audioEl) {
        elapsed = audioEl.currentTime;
        duration = isFinite(audioEl.duration) ? audioEl.duration : null;
      }
    } else if (currentEmbedKind === 'yt' && ytPlayer && ytPlayerReady) {
      try {
        elapsed = ytPlayer.getCurrentTime();
        duration = ytPlayer.getDuration();
      } catch (e) { /* not ready yet */ }
    } else if (currentEmbedKind === 'sc' && scDuration) {
      elapsed = scPosition / 1000;
      duration = scDuration / 1000;
    }
    return (elapsed === null || !duration) ? null : { elapsed: elapsed, duration: duration };
  }
  function updateProgressDisplay() {
    var wrap = document.getElementById('dg-radio-progress');
    if (!wrap) return;
    var pr = progressNow_();
    if (!pr) {
      wrap.style.display = 'none';
      return;
    }
    var elapsed = pr.elapsed, duration = pr.duration;
    wrap.style.display = '';
    var fill = document.getElementById('dg-radio-progress-fill');
    var label = document.getElementById('dg-radio-progress-label');
    var pct = Math.max(0, Math.min(100, (elapsed / duration) * 100));
    if (fill) fill.style.width = pct + '%';
    if (label) label.textContent = formatTime_(elapsed) + ' / ' + formatTime_(duration);
  }

  var progressInterval = null;
  // Only ticks while the panel is actually expanded (the progress row is
  // hidden entirely when minimized) -- no point paying a per-second
  // getCurrentTime()/postMessage round-trip for a display nobody can see.
  function startProgressInterval() {
    stopProgressInterval();
    progressInterval = setInterval(updateProgressDisplay, 1000);
    updateProgressDisplay();
  }
  function stopProgressInterval() {
    if (progressInterval) { clearInterval(progressInterval); progressInterval = null; }
  }

  /* ── DOM / styles ── */
  var style = document.createElement('style');
  style.textContent = [
    // Widget chrome color language: this widget's own long-standing
    // palette is the canonical source for --dg-widget-*; the Dice Roller
    // re-declares the same tokens (assets/dice-roller.js).
    ':root{--dg-widget-bg:#161a14;--dg-widget-ink:#c9d4b8;--dg-widget-border:#3a4432;',
    '--dg-widget-accent:#8fae5a;--dg-widget-accent-bright:#a8c890;',
    '--dg-widget-font:\'JetBrains Mono\',ui-monospace,monospace;}',
    '#dg-radio{position:fixed;right:14px;bottom:14px;z-index:9998;',
    'font-family:"JetBrains Mono",ui-monospace,monospace;font-size:12px;',
    'width:min(280px,calc(100vw - 28px));transition:width .15s ease;}',
    '#dg-radio.dgr-is-expanded{width:min(420px,calc(100vw - 28px));}',
    /* On narrow screens, lift the radio pill clear of the page's
       bottom-right docked controls instead of stacking on top. */
    '@media (max-width:600px){#dg-radio{bottom:78px;}}',
    '#dg-radio-pill{',
    'background:#161a14;color:#c9d4b8;border:1px solid #3a4432;border-radius:20px;',
    'padding:8px 14px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.4);',
    'display:flex;align-items:center;gap:8px;user-select:none;width:fit-content;margin-left:auto;}',
    '#dg-radio-pill:hover{border-color:#5a6a48;}',
    '#dg-radio-panel{',
    'background:#161a14;color:#c9d4b8;border:1px solid #3a4432;border-radius:8px;',
    'padding:10px 12px;box-shadow:0 6px 20px rgba(0,0,0,.5);}',
    '#dg-radio-panel .dgr-head{',
    'display:flex;align-items:center;justify-content:space-between;gap:8px;',
    'font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:#7a8a68;',
    'margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #2a3020;}',
    '#dg-radio-panel .dgr-head b{color:var(--dg-widget-accent-bright);}',
    '#dg-radio-panel .dgr-btn{',
    'background:transparent;border:1px solid #3a4432;color:#c9d4b8;border-radius:4px;',
    // width:auto is deliberate: a page's bare `button{width:100%}`
    // mobile rule would otherwise stretch Mute/Expand/Leave across the
    // panel. This selector's specificity beats a bare one.
    'width:auto;',
    'font-family:inherit;font-size:11px;padding:3px 7px;cursor:pointer;flex-shrink:0;}',
    '#dg-radio-panel .dgr-btn:hover{border-color:#5a6a48;}',
    /* ── mini bar: the persistent, always-visible controls, whether the
       panel is minimized or expanded ── */
    '.dgr-mini-bar{display:flex;align-items:center;gap:6px;}',
    '.dgr-mini-info{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e6ecd8;}',
    '.dgr-mini-info b{color:var(--dg-widget-accent-bright);}',
    // #dg-radio-prefixed for the same reason as .dgr-turn/.dgr-confirm:
    // so a page's bare "input" rule can't reskin this range slider.
    '#dg-radio .dgr-volume{width:52px;flex-shrink:0;accent-color:var(--dg-widget-accent);}',
    '#dg-radio-panel:not(.dgr-panel-expanded) .dgr-expand-section{display:none;}',
    '.dgr-expand-section{margin-top:8px;}',
    '#dg-radio-track{font-size:12px;color:#e6ecd8;margin-bottom:4px;overflow-wrap:anywhere;}',
    // Read-only -- see updateProgressDisplay()'s own comment for why
    // this never accepts a click/drag the way a real media player's
    // scrubber would.
    '.dgr-progress{margin:2px 0 8px;}',
    '.dgr-progress-track{width:100%;height:4px;background:#20261a;border-radius:2px;overflow:hidden;}',
    '.dgr-progress-fill{height:100%;background:#8fae5a;width:0%;}',
    '.dgr-progress-label{font-size:9px;color:#7a8a68;margin-top:3px;text-align:right;}',
    '#dg-radio-status{font-size:10px;color:#7a8a68;margin-bottom:8px;}',
    '#dg-radio-resume{',
    // Widget color-language pass: this and .dgr-confirm below used to
    // carry their own separate CTA sub-palette (#2a3a1c/#d8f0c0/#4a6a30)
    // -- a cooler, mintier green than --dg-widget-accent's warmer olive,
    // which is exactly the "Tune In looks blueish, Dice Roller looks
    // brownish-green" mismatch reported live once the rest of the panel
    // chrome had already been unified. Built from the same tokens
    // instead (a color-mix fill rather than a flat hex) so a CTA button
    // stays visibly in the same warm-olive family as everything else in
    // this widget, and Dice Roller's own.
    'display:none;width:100%;margin-top:6px;background:color-mix(in srgb,var(--dg-widget-accent) 22%,var(--dg-widget-bg));color:var(--dg-widget-accent-bright);',
    'border:1px solid var(--dg-widget-accent);border-radius:4px;padding:6px;font-family:inherit;',
    'font-size:11px;letter-spacing:.05em;cursor:pointer;}',
    /* embed-wrap is ALWAYS rendered (never display:none) -- only its
       height collapses when minimized, so YouTube/SoundCloud keep
       playing off-screen instead of pausing. */
    '#dg-radio-embed-wrap{overflow:hidden;height:0;transition:height .15s ease;}',
    '#dg-radio-panel.dgr-panel-expanded #dg-radio-embed-wrap{height:220px;margin-top:8px;}',
    /* An embedded track waiting for a tap in its player (iPhone): the radio
       shows over a page that hides it (A-Cell's phone layout, the shell's
       ducking), the player open, a line saying so. */
    '#dg-radio-tapnote{display:none;margin-top:8px;font-size:11px;color:var(--dg-widget-accent-bright);}',
    'html.dg-radio-needs-tap #dg-radio{visibility:visible!important;display:block!important;pointer-events:auto!important;}',
    'html.dg-radio-needs-tap #dg-radio-tapnote{display:block;}',
    'html.dg-radio-needs-tap #dg-radio-embed-wrap{height:220px!important;margin-top:8px;}',
    '#dg-radio-embed-wrap iframe, #dg-radio-embed-wrap audio, #dg-radio-embed-wrap>div{width:100%;height:220px;border:0;border-radius:4px;}',
    /* ── channel dial: a rotary knob with 5 fixed positions, turned
       instead of typed ── */
    '.dgr-dial-wrap{text-align:center;padding:2px 0 8px;}',
    '.dgr-dial{width:104px;height:104px;margin:0 auto 10px;position:relative;}',
    '.dgr-dial-ring{',
    'width:100%;height:100%;border-radius:50%;',
    'background:radial-gradient(circle at 35% 30%,#2a3020,#12160d 70%);',
    'border:2px solid #3a4432;position:relative;',
    'box-shadow:inset 0 0 10px rgba(0,0,0,.6),0 2px 6px rgba(0,0,0,.5);}',
    '.dgr-tick{',
    'position:absolute;width:20px;height:20px;margin:-10px 0 0 -10px;',
    'display:flex;align-items:center;justify-content:center;',
    'font-size:11px;color:#7a8a68;cursor:pointer;}',
    '.dgr-tick.active{color:var(--dg-widget-accent-bright);font-weight:bold;}',
    '.dgr-knob{',
    'position:absolute;top:50%;left:50%;width:46px;height:46px;margin:-23px;',
    'border-radius:50%;background:radial-gradient(circle at 35% 30%,#4a5a3a,#1c2214 75%);',
    'border:1px solid #5a6a48;box-shadow:0 2px 4px rgba(0,0,0,.5);',
    'transition:transform .25s ease;}',
    '.dgr-pointer{',
    'position:absolute;top:4px;left:50%;width:2px;height:14px;',
    'background:var(--dg-widget-accent-bright);margin-left:-1px;border-radius:1px;}',
    '.dgr-dial-controls{display:flex;align-items:center;justify-content:center;gap:10px;}',
    // #dg-radio-prefixed, not bare .dgr-turn -- same reasoning as
    // .dgr-btn's #dg-radio-panel prefix above: a page's blanket button
    // rule would otherwise reskin the dial's </> buttons.
    '#dg-radio .dgr-turn{',
    'background:#20261a;border:1px solid #3a4432;color:#c9d4b8;border-radius:50%;',
    'width:26px;height:26px;font-size:13px;cursor:pointer;line-height:1;padding:0;}',
    '#dg-radio .dgr-turn:hover{border-color:#5a6a48;}',
    '.dgr-dial-readout{font-size:12px;color:#e6ecd8;min-width:44px;}',
    '.dgr-dial-readout b{color:var(--dg-widget-accent-bright);}',
    '#dg-radio .dgr-confirm{',
    'display:block;width:100%;background:color-mix(in srgb,var(--dg-widget-accent) 22%,var(--dg-widget-bg));color:var(--dg-widget-accent-bright);',
    'border:1px solid var(--dg-widget-accent);border-radius:4px;padding:7px;font-family:inherit;',
    'font-size:11px;letter-spacing:.05em;cursor:pointer;margin-top:2px;}',
    '#dg-radio .dgr-confirm:hover{border-color:var(--dg-widget-accent-bright);}',
  ].join('');
  document.head.appendChild(style);

  var root = document.createElement('div');
  root.id = 'dg-radio';
  document.body.appendChild(root);

  /* ── channel dial: 5 fixed positions on a rotary knob, turned instead
     of typed -- a real channel name field let two players land on
     "sam" vs "Sam" and never hear each other; a dial with a fixed set
     of stops can't be mistyped. ── */
  function dialHtml() {
    var ticks = CHANNELS.map(function (c) {
      return '<div class="dgr-tick" data-ch="' + c + '">' + c + '</div>';
    }).join('');
    return (
      '<div class="dgr-dial-wrap">' +
      '<div class="dgr-dial"><div class="dgr-dial-ring">' + ticks +
      '<div class="dgr-knob"><div class="dgr-pointer"></div></div>' +
      '</div></div>' +
      '<div class="dgr-dial-controls">' +
      '<button type="button" class="dgr-turn" data-dir="-1" aria-label="Turn dial left">&lt;</button>' +
      '<div class="dgr-dial-readout">CH <b class="dgr-dial-ch"></b></div>' +
      '<button type="button" class="dgr-turn" data-dir="1" aria-label="Turn dial right">&gt;</button>' +
      '</div></div>'
    );
  }
  function positionTicks(container) {
    var r = 40;
    var n = CHANNELS.length;
    Array.prototype.forEach.call(container.querySelectorAll('.dgr-tick'), function (el, i) {
      var angle = (i * (360 / n) - 90) * Math.PI / 180;
      el.style.left = 'calc(50% + ' + (r * Math.cos(angle)).toFixed(1) + 'px)';
      el.style.top = 'calc(50% + ' + (r * Math.sin(angle)).toFixed(1) + 'px)';
    });
  }
  function wireDial(container, initialCh, onChange) {
    var idx = channelIndex(initialCh);
    var knob = container.querySelector('.dgr-knob');
    var readout = container.querySelector('.dgr-dial-ch');
    var ticks = container.querySelectorAll('.dgr-tick');
    positionTicks(container);
    function render() {
      knob.style.transform = 'rotate(' + (idx * (360 / CHANNELS.length)) + 'deg)';
      readout.textContent = CHANNELS[idx];
      Array.prototype.forEach.call(ticks, function (t) {
        t.classList.toggle('active', t.getAttribute('data-ch') === CHANNELS[idx]);
      });
    }
    render();
    Array.prototype.forEach.call(container.querySelectorAll('.dgr-turn'), function (btn) {
      btn.addEventListener('click', function () {
        idx = (idx + parseInt(btn.getAttribute('data-dir'), 10) + CHANNELS.length) % CHANNELS.length;
        render();
        onChange(CHANNELS[idx]);
      });
    });
    Array.prototype.forEach.call(ticks, function (t) {
      t.addEventListener('click', function () {
        idx = channelIndex(t.getAttribute('data-ch'));
        render();
        onChange(CHANNELS[idx]);
      });
    });
    return { get: function () { return CHANNELS[idx]; } };
  }

  function renderCollapsed() {
    root.classList.remove('dgr-is-expanded');
    // role/tabindex + Enter/Space: it was a bare <div>, so keyboard users
    // couldn't reach it and screen readers (VoiceOver included) didn't
    // announce it as something you can press.
    root.innerHTML = '<div id="dg-radio-pill" role="button" tabindex="0">Tune In</div>';
    var pill = document.getElementById('dg-radio-pill');
    pill.addEventListener('click', renderChoosing);
    pill.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); renderChoosing(); }
    });
  }

  function renderChoosing() {
    root.classList.remove('dgr-is-expanded');
    root.innerHTML =
      '<div id="dg-radio-panel">' +
      '<div class="dgr-head"><span><b>Tune In</b></span>' +
      '<span><button type="button" class="dgr-btn" id="dg-radio-cancel">X</button></span></div>' +
      dialHtml() +
      '<button type="button" id="dg-radio-confirm-tune" class="dgr-confirm">Tune In</button>' +
      '</div>';
    var panel = document.getElementById('dg-radio-panel');
    var dial = wireDial(panel, getChannel() || CHANNELS[0], function () { /* live-preview only, commit on confirm */ });
    document.getElementById('dg-radio-cancel').addEventListener('click', renderCollapsed);
    document.getElementById('dg-radio-confirm-tune').addEventListener('click', function () {
      tuneTo(dial.get());
    });
  }

  // Shared by this widget's own buttons and window.dgRadio below (the
  // Field Notes notebook's pager and quick-tune chip drive the same
  // engine instead of keeping a second copy of any of this).
  // Changing channel or leaving cuts every stinger, finishing or not.
  function stopAllStingers_() {
    Object.keys(stingerAudioEls).forEach(function (k) {
      try { releaseAudioEl_(stingerAudioEls[k].el); } catch (e) { /* already gone */ }
      delete stingerAudioEls[k];
    });
  }
  function tuneTo(ch) {
    setChannel(ch);
    lastStartedAt = null;
    lastPaused = false;
    seenStingerFires = null;
    applyAmbientLayers_([]);
    stopAllStingers_();
    renderTuned();
    startPolling();
    notifyState_();
  }
  function leaveRadio() {
    stopPolling();
    stopProgressInterval();
    clearChannel();
    window._dgRadioLast = null;
    seenStingerFires = null;
    applyAmbientLayers_([]);
    stopAllStingers_();
    destroyActivePlayers();
    renderCollapsed();
    notifyState_();
  }
  function setMutedLive(m) {
    setMuted(m);
    var muteBtn = document.getElementById('dg-radio-mute');
    if (muteBtn) muteBtn.textContent = isMuted() ? 'MUTED' : 'SOUND';
    if (!applyLiveMuteVolume()) renderEmbed(window._dgRadioLast);
    else if (!m) watchEmbed_();
    notifyState_();
  }
  function setVolumeLive(v) {
    setVolume(v);
    var slider = document.getElementById('dg-radio-volume');
    if (slider) slider.value = String(v);
    // Same as the slider's own handler: dragging volume means "I want to
    // hear this", so it unmutes.
    if (isMuted()) {
      setMuted(false);
      var muteBtn = document.getElementById('dg-radio-mute');
      if (muteBtn) muteBtn.textContent = 'SOUND';
    }
    if (!applyLiveMuteVolume()) renderEmbed(window._dgRadioLast);
    notifyState_();
  }
  function resumeAudio() {
    // Wake the AudioContext inside the tap itself: renderEmbed() may
    // wait on the main track's CORS answer (issue #39) and so build the
    // gain-routed <audio> after the gesture has ended.
    ensureAudioCtx_();
    // An embedded player: ask it to play inside this tap, and keep it --
    // rebuilding would throw away the very player an iPhone wants tapped.
    if ((currentEmbedKind === 'yt' && ytPlayer) || (currentEmbedKind === 'sc' && scWidget)) {
      setMuted(false);
      var mb = document.getElementById('dg-radio-mute');
      if (mb) mb.textContent = 'SOUND';
      try {
        if (currentEmbedKind === 'yt') { ytPlayer.unMute(); ytPlayer.setVolume(mixedVolumePercent_('track')); ytPlayer.playVideo(); }
        else { scWidget.setVolume(mixedVolumePercent_('track')); scWidget.play(); }
      } catch (e) { /* the tap in the player itself still works */ }
      watchEmbed_();
      notifyState_();
      return;
    }
    setMuted(false);
    var muteBtn = document.getElementById('dg-radio-mute');
    if (muteBtn) muteBtn.textContent = 'SOUND';
    renderEmbed(window._dgRadioLast);
    notifyState_();
  }
  var notifyTimer_ = null;
  function notifyState_() {
    if (notifyTimer_) return;
    notifyTimer_ = setTimeout(function () {
      notifyTimer_ = null;
      try { window.dispatchEvent(new CustomEvent('dg-radio-state')); } catch (e) { /* old engine */ }
    }, 0);
  }

  function applyExpandedClass() {
    var panel = document.getElementById('dg-radio-panel');
    var expanded = isExpanded();
    root.classList.toggle('dgr-is-expanded', expanded);
    if (panel) panel.classList.toggle('dgr-panel-expanded', expanded);
    var btn = document.getElementById('dg-radio-toggle-expand');
    if (btn) btn.textContent = expanded ? 'Minimize' : 'Expand';
    if (expanded) startProgressInterval(); else stopProgressInterval();
  }

  function renderTuned() {
    var ch = getChannel();
    root.innerHTML =
      '<div id="dg-radio-panel">' +
      '<div class="dgr-mini-bar">' +
      '<span class="dgr-mini-info"><b id="dg-radio-ch-label">CH ' + escapeHtml(ch) + '</b> <span id="dg-radio-mini-track">No signal yet.</span></span>' +
      '<button type="button" class="dgr-btn" id="dg-radio-mute">' + (isMuted() ? 'MUTED' : 'SOUND') + '</button>' +
      '<input type="range" class="dgr-volume" id="dg-radio-volume" min="0" max="100" step="1" value="' + getVolume() + '" title="Volume">' +
      '<button type="button" class="dgr-btn" id="dg-radio-toggle-expand">Expand</button>' +
      '<button type="button" class="dgr-btn" id="dg-radio-leave">X</button>' +
      '</div>' +
      '<div class="dgr-expand-section">' +
      '<button type="button" class="dgr-btn" id="dg-radio-change">Change Channel</button>' +
      '<div id="dg-radio-dial-slot"></div>' +
      '<div id="dg-radio-track">No signal yet.</div>' +
      '<div id="dg-radio-progress" class="dgr-progress" style="display:none;">' +
      '<div class="dgr-progress-track"><div class="dgr-progress-fill" id="dg-radio-progress-fill"></div></div>' +
      '<div class="dgr-progress-label" id="dg-radio-progress-label"></div>' +
      '</div>' +
      '<div id="dg-radio-status">Waiting for the Handler…</div>' +
      (isDebugOn_() ? '<div id="dg-radio-debug" style="font-size:9px;color:#5a6a48;margin-top:2px;"></div>' : '') +
      '<button type="button" id="dg-radio-resume">Tap to resume audio</button>' +
      '</div>' +
      '<div id="dg-radio-tapnote">Tap ▶ in the player below to hear it on this device.</div>' +
      '<div id="dg-radio-embed-wrap"></div>' +
      '</div>';

    applyExpandedClass();
    refreshDebugLine_();

    document.getElementById('dg-radio-mute').addEventListener('click', function () {
      setMutedLive(!isMuted());
    });
    document.getElementById('dg-radio-volume').addEventListener('input', function (e) {
      // Dragging the volume slider implies wanting to hear that level --
      // without the unmute in setVolumeLive(), a still-Muted widget (the
      // default until the first Sound tap) would apply the new volume
      // internally but stay silent, reading as "the volume slider
      // doesn't do anything" even though it technically did.
      setVolumeLive(parseInt(e.target.value, 10) || 0);
    });
    document.getElementById('dg-radio-toggle-expand').addEventListener('click', function () {
      setExpanded(!isExpanded());
      applyExpandedClass();
    });
    document.getElementById('dg-radio-change').addEventListener('click', function () {
      var slot = document.getElementById('dg-radio-dial-slot');
      if (slot.childNodes.length) { slot.innerHTML = ''; return; }
      slot.innerHTML = dialHtml();
      wireDial(slot, ch, function (newCh) {
        if (newCh === ch) return;
        notifyState_();
        setChannel(newCh);
        ch = newCh;
        lastStartedAt = null;
        lastPaused = false;
        seenStingerFires = null;
        applyAmbientLayers_([]);
        stopAllStingers_();
        window._dgRadioLast = null;
        document.getElementById('dg-radio-ch-label').textContent = 'CH ' + newCh;
        document.getElementById('dg-radio-track').textContent = 'No signal yet.';
        document.getElementById('dg-radio-mini-track').textContent = 'No signal yet.';
        document.getElementById('dg-radio-status').textContent = 'Waiting for the Handler…';
        renderEmbed(null);
        startPolling();
      });
    });
    document.getElementById('dg-radio-leave').addEventListener('click', leaveRadio);
    document.getElementById('dg-radio-resume').addEventListener('click', resumeAudio);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
  }

  // Applies the current mute+volume state to whatever's actually playing
  // right now, WITHOUT tearing down and recreating the embed -- used for
  // the mute button and the volume slider, both of which fire far more
  // often than the track itself changes, and would otherwise restart the
  // YouTube/SoundCloud player on every single drag of the slider. Returns
  // false when nothing live-controllable is active (generic iframe, or
  // nothing playing yet), so the caller can fall back to a full
  // renderEmbed() rebuild where that's the only option.
  // Live report: a Handler set the Music mix to 0 and still heard the
  // track at full volume; the Firestore write and the mix arithmetic
  // both checked out fine in isolation, with no way to see the actual
  // live numbers on the reporter's own device (no Mac for iOS Safari's
  // Web Inspector). Puts the real, current numbers on screen instead --
  // see isDebugOn_() above for how it's switched on.
  function refreshDebugLine_() {
    var el = document.getElementById('dg-radio-debug');
    if (!el) return;
    var audioEl = document.querySelector('#dg-radio-embed-wrap audio');
    var parts = [
      'mix track=' + mixTrackVolume + ' ambient=' + mixAmbientVolume + ' effects=' + (mixEffectsVolume == null ? 'ambient' : mixEffectsVolume),
      'my vol=' + getVolume() + (isMuted() ? ' (MUTED)' : '')
    ];
    // A `gain=` that reads exactly right while real device output stays
    // unaffected -- confirmed live -- points straight at the AudioContext
    // itself never actually leaving iOS's 'suspended' state (it only
    // unlocks from inside a genuine user gesture; the graph's own
    // gain.value is a correct number the whole time regardless of
    // whether the context is actually running). Surfacing it here is the
    // same instrumentation-first move as gain= itself was for el.volume.
    if (audioCtx) parts.push('ctx=' + audioCtx.state);
    if (audioEl) {
      parts.push('track.volume=' + audioEl.volume.toFixed(2) + (audioEl.muted ? ' (el.muted)' : ''));
      // The whole reason trackGainNode exists: on iOS, el.volume above can
      // read back exactly right while doing NOTHING to real output --
      // gain=X.XX is the number that actually governs what's audible when
      // Web Audio routing is active, so a future live report can tell at a
      // glance whether the two numbers ever disagree again.
      if (trackGainNode) parts.push('gain=' + trackGainNode.gain.value.toFixed(2));
      // #39: which way the main track is wired. route=element on iOS
      // means the Handler's mix can't change its loudness (only mute);
      // it's what a track on a host without CORS headers gets.
      if (trackRoute) parts.push('route=' + trackRoute);
    }
    // Real blind spot found from a live report of "no volume control is
    // working, on any channel": ambientAudioEls/stingerAudioEls live as
    // direct document.body children (see applyAmbientLayers_/
    // applyStingers_ above), entirely OUTSIDE #dg-radio-embed-wrap --
    // the debug line above only ever reported the MAIN TRACK's own
    // element, completely blind to an ambient loop or stinger actually
    // playing. Ambient's own mix defaults to 100 (full, unreduced)
    // unless a Handler explicitly lowers it -- a live ambient loop left
    // running would be exactly as loud as "no volume control works"
    // sounds like, regardless of what the Music mix or main track says.
    var ambientIds = Object.keys(ambientAudioEls);
    if (ambientIds.length) {
      parts.push('ambient x' + ambientIds.length + '=' + ambientIds.map(function (id) {
        var entry = ambientAudioEls[id];
        var e = entry.el;
        return id + ':' + e.volume.toFixed(2) + (entry.gain ? '/gain=' + entry.gain.gain.value.toFixed(2) : '') +
          (e.paused ? '(paused)' : '(playing)') + (e.muted ? '(muted)' : '');
      }).join(','));
    }
    var stingerIds = Object.keys(stingerAudioEls);
    if (stingerIds.length) {
      parts.push('stinger x' + stingerIds.length + '=' + stingerIds.map(function (firedAt) {
        var entry = stingerAudioEls[firedAt];
        var e = entry.el;
        return e.volume.toFixed(2) + (entry.gain ? '/gain=' + entry.gain.gain.value.toFixed(2) : '') +
          (e.paused ? '(paused)' : '(playing)') + (e.muted ? '(muted)' : '');
      }).join(','));
    }
    el.textContent = parts.join(' | ');
  }

  function applyLiveMuteVolume() {
    // Called directly from the mute button / volume slider's own click/
    // input handlers -- a real user gesture, and exactly the moment a
    // suspended AudioContext (backgrounded tab, etc.) needs re-waking so
    // the gain nodes below actually take effect again.
    ensureAudioCtx_();
    var muted = isMuted();
    // Ambient loops and any looped stinger share this listener's own
    // mute toggle with the main track, but scale against the Handler's
    // separate ambient_volume mix level instead of the main track's --
    // see mixedVolumePercent_()/mixTrackVolume/mixAmbientVolume above.
    var ambientVol = mixedVolumePercent_('ambient');
    var trackVol = mixedVolumePercent_('track');
    Object.keys(ambientAudioEls).forEach(function (id) {
      setAudioLevel_(ambientAudioEls[id].el, ambientAudioEls[id].gain, ambientVol, muted);
    });
    var effectsVol = mixedVolumePercent_('effects');
    Object.keys(stingerAudioEls).forEach(function (firedAt) {
      setAudioLevel_(stingerAudioEls[firedAt].el, stingerAudioEls[firedAt].gain, effectsVol, muted);
    });
    if (currentEmbedKind === 'yt' && ytPlayer && ytPlayerReady) {
      try {
        if (muted) { ytPlayer.mute(); } else { ytPlayer.unMute(); ytPlayer.setVolume(trackVol); }
        refreshDebugLine_();
        return true;
      } catch (e) { refreshDebugLine_(); return false; }
    }
    if (currentEmbedKind === 'sc' && scWidget) {
      try { scWidget.setVolume(muted ? 0 : trackVol); refreshDebugLine_(); return true; } catch (e) { refreshDebugLine_(); return false; }
    }
    if (currentEmbedKind === 'audio') {
      var audioEl = document.getElementById('dg-radio-audio');
      if (audioEl) { setAudioLevel_(audioEl, trackGainNode, trackVol, muted); refreshDebugLine_(); return true; }
    }
    refreshDebugLine_();
    return false;
  }

  // Handler-driven Pause/Resume: pauses or resumes whatever's actually
  // playing right now WITHOUT tearing down and recreating the embed (a
  // poll landing mid-pause shouldn't restart the track for every
  // listener). Returns false if nothing live-controllable is active, so
  // the caller can fall back to a full renderEmbed() rebuild.
  function applyLivePauseState(paused) {
    if (currentEmbedKind === 'yt' && ytPlayer && ytPlayerReady) {
      try { if (paused) ytPlayer.pauseVideo(); else ytPlayer.playVideo(); return true; } catch (e) { return false; }
    }
    if (currentEmbedKind === 'sc' && scWidget) {
      try { if (paused) scWidget.pause(); else scWidget.play(); return true; } catch (e) { return false; }
    }
    if (currentEmbedKind === 'audio') {
      var audioEl = document.getElementById('dg-radio-audio');
      if (audioEl) {
        intentionalPause = paused;
        if (paused) { audioEl.pause(); } else { var p = audioEl.play(); if (p && p.catch) p.catch(function () { /* best effort */ }); }
        return true;
      }
    }
    return false;
  }

  function renderEmbed(np) {
    var wrap = document.getElementById('dg-radio-embed-wrap');
    var resumeBtn = document.getElementById('dg-radio-resume');
    var muteBtn = document.getElementById('dg-radio-mute');
    var volSlider = document.getElementById('dg-radio-volume');
    if (!wrap) return; // panel not on screen (e.g. collapsed)
    if (muteBtn) muteBtn.textContent = isMuted() ? 'MUTED' : 'SOUND';

    destroyActivePlayers();
    clearTimeout(embedWatch_);
    setNeedsTap_(false);
    scPlaying = false;

    if (!np || !np.track_url) {
      wrap.innerHTML = '';
      resumeBtn.style.display = 'none';
      if (volSlider) volSlider.style.display = '';
      return;
    }

    var isPaused = !!np.paused;
    var elapsed = liveElapsedSeconds_(np);
    var muted = isMuted();
    var loop = !!np.loop;
    // A Track Library pick's download link (Firebase Storage now, or a
    // Drive one for any track uploaded before that migration) has no
    // .mp3 extension for isDirectAudio() to catch -- track_kind says so
    // explicitly instead of relying on the URL shape, and skips the YouTube/
    // SoundCloud sniffing entirely rather than risking a false match.
    var isLibraryAudio = np.track_kind === 'audio';
    var ytId = isLibraryAudio ? null : extractYouTubeId(np.track_url);

    if (ytId) {
      currentEmbedKind = 'yt';
      if (volSlider) volSlider.style.display = '';
      wrap.innerHTML = '<div id="dg-radio-yt-target"></div>';
      resumeBtn.style.display = 'none';
      ensureYouTubeApi(function () {
        if (!document.getElementById('dg-radio-yt-target')) return; // superseded by a later renderEmbed() call
        var playerVars = {
          // Paused broadcasts cue up at the right timestamp without
          // visibly flashing into playback first (autoplay 0 + start).
          autoplay: isPaused ? 0 : 1, start: elapsed, mute: muted ? 1 : 0, playsinline: 1,
          // origin is YouTube's own recommended playerVar for the
          // postMessage-based control channel (setVolume/mute/etc) --
          // without it the video can still play visibly while those
          // calls go nowhere, which is exactly the "sound plays, volume
          // slider does nothing" shape of bug this was chasing.
          origin: window.location.origin
        };
        // A single video only loops via the API by also naming itself as
        // a one-item "playlist" -- loop:1 alone is silently ignored.
        if (loop) { playerVars.loop = 1; playerVars.playlist = ytId; }
        ytPlayer = new window.YT.Player('dg-radio-yt-target', {
          height: '220', width: '100%', videoId: ytId,
          playerVars: playerVars,
          events: {
            onReady: function (e) {
              ytPlayerReady = true;
              try {
                e.target.setVolume(mixedVolumePercent_('track'));
                if (isMuted()) e.target.mute(); else e.target.unMute();
                if (!isPaused) e.target.playVideo();
              } catch (e2) { /* best effort */ }
              watchEmbed_();
            },
            onStateChange: function (e) {
              if (e.data === 1) embedPlaying_();
              else if (e.data === 2) embedStopped_();
            }
          }
        });
      });
    } else if (!isLibraryAudio && isSoundCloud(np.track_url)) {
      currentEmbedKind = 'sc';
      if (volSlider) volSlider.style.display = '';
      wrap.innerHTML = '<iframe id="dg-radio-sc-iframe" height="220" src="https://w.soundcloud.com/player/?url=' +
        encodeURIComponent(np.track_url) + '&auto_play=' + (isPaused ? 'false' : 'true') + '" allow="autoplay" title="Table Radio"></iframe>';
      resumeBtn.style.display = 'none';
      ensureSoundCloudApi(function () {
        var iframeEl = document.getElementById('dg-radio-sc-iframe');
        if (!iframeEl) return; // superseded by a later renderEmbed() call
        scWidget = window.SC.Widget(iframeEl);
        scWidget.bind(window.SC.Widget.Events.READY, function () {
          try { scWidget.setVolume(muted ? 0 : mixedVolumePercent_('track')); } catch (e) { /* best effort */ }
          try { scWidget.getDuration(function (ms) { scDuration = ms; }); } catch (e) { /* best effort */ }
        });
        // Pushed by the widget itself every couple hundred ms while
        // playing -- see scDuration/scPosition's own comment above for
        // why this isn't polled the same way <audio>/YouTube are.
        scWidget.bind(window.SC.Widget.Events.PLAY_PROGRESS, function (e) {
          scPosition = e.currentPosition;
        });
        scWidget.bind(window.SC.Widget.Events.PLAY, function () { scPlaying = true; embedPlaying_(); });
        scWidget.bind(window.SC.Widget.Events.PAUSE, function () { scPlaying = false; embedStopped_(); });
        watchEmbed_();
      });
    } else if (isLibraryAudio || isDirectAudio(np.track_url)) {
      currentEmbedKind = 'audio';
      intentionalPause = isPaused;
      if (volSlider) volSlider.style.display = '';
      wrap.innerHTML = '';
      var buildSeq = audioBuildSeq;
      // route: 'webaudio' -> through the gain node (the only volume iOS
      // honours), with crossorigin="anonymous" when the file is on
      // another origin; 'element' -> plain <audio>. See
      // mainTrackRoute_() for how that's decided (issue #39).
      var buildAudio = function (route) {
        if (buildSeq !== audioBuildSeq) return; // this track was replaced while we asked
        var askCors = route === 'webaudio' && !isSameOrigin_(np.track_url);
        // An element a tap already unlocked (takeAudioEl_), so a new
        // track starts by itself on iOS. crossorigin follows the CORS
        // answer alone, not whether the AudioContext runs yet: then a
        // later tap can still wire this same track into the gain node
        // (wireLiveElements_) and the volume slider starts working.
        releaseAudioEl_(document.getElementById('dg-radio-audio'));
        wrap.innerHTML = '';
        var audioEl = takeAudioEl_(route === 'webaudio');
        audioEl.id = 'dg-radio-audio';
        if (askCors) audioEl.setAttribute('crossorigin', 'anonymous');
        audioEl.src = np.track_url;
        wrap.appendChild(audioEl);
        trackWireable = route === 'webaudio';
        trackGainNode = trackWireable ? attachGain_(audioEl) : null;
        trackRoute = trackGainNode ? 'webaudio' : 'element';
        setAudioLevel_(audioEl, trackGainNode, mixedVolumePercent_('track'), muted);
        audioEl.loop = loop;
        refreshDebugLine_();
        // A bad/unreachable src (e.g. a broken Drive hotlink) otherwise
        // fails completely silently -- no sound, no visible sign why.
        listen_(audioEl, 'error', function () {
          // Asked for CORS on the strength of a remembered "yes" that no
          // longer holds (the bucket's CORS config was removed, or this
          // host answers differently per file): forget it and play the
          // plain way -- never leave the table silent over volume control.
          if (askCors && buildSeq === audioBuildSeq) {
            rememberCors_(corsKey_(np.track_url), false);
            buildAudio('element');
            return;
          }
          var statusEl = document.getElementById('dg-radio-status');
          if (statusEl) statusEl.textContent = 'Playback failed -- this track isn\'t reachable right now.';
        });
        // iOS Safari can pause tab-wide <audio> playback on ANY iframe
        // navigation elsewhere on the page -- a known WebKit quirk, not
        // something this element being outside #dg-shell-content protects
        // against, confirmed live: the shell's own single hoisted widget
        // (this element) still stopped and stayed stopped on a content
        // swap. Nothing here ever calls audioEl.pause() except a real
        // Handler-paused broadcast (applyLivePauseState(), which sets
        // intentionalPause first) -- any OTHER 'pause' event is the
        // browser's own doing, so resume immediately rather than leaving
        // the table silently stuck.
        listen_(audioEl, 'pause', function () {
          if (!intentionalPause && !audioEl.ended) {
            // The same WebKit interruption that fires this unprompted
            // pause can also silently evict the element's buffered audio,
            // which resets currentTime back toward 0 once play() actually
            // starts fetching again -- reseek to the CURRENT live position
            // (recomputed from wall-clock, not whatever renderEmbed()
            // computed when the track first loaded) so a resume lands back
            // where the broadcast actually is now, not at the beginning.
            // window._dgRadioLast is the last known now-playing doc; a
            // real Handler pause would have set intentionalPause first, so
            // reaching here with .paused true would be a stale reference,
            // hence the belt-and-suspenders check.
            // Genuinely can't resume without a fresh user gesture --
            // same fallback the initial play() attempt below already
            // offers, not a new failure mode.
            function resumeAfterInterruption() { startPlaying(); }
            if (window._dgRadioLast && !window._dgRadioLast.paused) {
              seekAudioToLive_(audioEl, window._dgRadioLast, resumeAfterInterruption);
            } else {
              resumeAfterInterruption();
            }
          }
        });
        var showResume = function (on) {
          var b = document.getElementById('dg-radio-resume');
          if (b) b.style.display = on ? 'block' : 'none';
        };
        // Refused without a tap: show Resume, and also start on the next
        // tap anywhere on the page (inside that tap, so iOS allows it).
        var blocked = function () {
          if (buildSeq !== audioBuildSeq) return;
          showResume(true);
          retryOnTap_(audioEl, function () {
            if (buildSeq !== audioBuildSeq || intentionalPause || !audioEl.paused) return;
            if (audioEl.readyState >= 1) {
              seekAudioToLive_(audioEl, window._dgRadioLast || np, startPlaying);
            } else {
              // Nothing loaded yet (iOS loads nothing before a tap): play
              // now, while the tap counts, and seek once it knows its length.
              startPlaying();
              seekAudioToLive_(audioEl, window._dgRadioLast || np, null);
            }
          });
        };
        var startPlaying = function () {
          var playPromise = audioEl.play();
          if (playPromise && playPromise.then) {
            playPromise.then(function () { if (buildSeq === audioBuildSeq) showResume(false); }, blocked);
          }
        };
        seekAudioToLive_(audioEl, np, function () {
          if (!isPaused) startPlaying();
        });
        // iOS may not even load an element no tap has unlocked, so the
        // seek above can wait forever with no refusal to react to.
        if (!isPaused) {
          setTimeout(function () {
            if (buildSeq === audioBuildSeq && !intentionalPause && audioEl.paused && audioEl.readyState < 1) blocked();
          }, 4000);
        }
      };
      mainTrackRoute_(np.track_url, buildAudio);
    } else {
      // Generic embeddable URL, neither YouTube, SoundCloud, nor direct
      // audio -- no API, cross-origin, never controllable from here
      // (mute/volume weren't controllable for this case before this
      // redesign either). Hide the slider instead of showing a dead one.
      currentEmbedKind = 'generic';
      if (volSlider) volSlider.style.display = 'none';
      wrap.innerHTML = '<iframe src="' + escapeHtml(np.track_url) + '" allow="autoplay" title="Table Radio"></iframe>';
      // Can't detect this iframe's playback failures directly
      // (cross-origin) -- if starting muted, offer the resume tap so the
      // player can opt into sound; browsers always allow muted autoplay,
      // so an unmuted attempt here has already either worked or the tab
      // was never going to make sound without a tap regardless.
      resumeBtn.style.display = muted ? 'block' : 'none';
    }
  }

  /* ── Firebase Firestore, loaded on demand -- same on-demand-script
     pattern as the YouTube/SoundCloud APIs above, so pages that never
     tune in never pay for it. ── */
  var firebaseApiLoading = false;
  var firebaseApiCallbacks = []; // { ok, err } pairs
  // s.onload with no s.onerror at all meant a script that failed to load --
  // blocked, a dropped mobile connection, a flaky CDN response -- left
  // this whole chain hung forever, neither resolved nor rejected: no
  // error, no retry, #dg-radio-status stuck on "Waiting for the Handler…"
  // indistinguishable from a genuinely quiet channel. Real live report,
  // 2026-09-11: repeating cross-origin-obscured "Script error." on a
  // mobile connection, hoisted Dice Roller stuck mid-screen, the shell
  // never finishing its load -- this exact gap, on this exact class of
  // network. Same fix as a-cell.html's own loadScriptTag(). crossOrigin
  // is set so a real future throw from inside this script shows its
  // actual message instead of the generic one that report saw.
  function loadFirebaseScriptTag_(src, cb, onerror) {
    var s = document.createElement('script');
    s.crossOrigin = 'anonymous';
    s.src = src;
    var done = false;
    var timer = setTimeout(function () {
      if (done) return; done = true;
      onerror(new Error('Timed out loading ' + src + ' (15s) -- check network connection.'));
    }, 15000);
    s.onload = function () { if (done) return; done = true; clearTimeout(timer); cb(); };
    s.onerror = function () { if (done) return; done = true; clearTimeout(timer); onerror(new Error('Failed to load ' + src + ' -- check network connection.')); };
    // One copy of each Firebase SDK file per page: reuse a tag another
    // widget already added (loaded, or still loading) instead of adding
    // a second -- two copies of firebase-app-compat.js left every
    // Firestore call on the page hanging (BUGFIXES.md, Sheet retired).
    var dgPrev = Array.prototype.filter.call(document.scripts, function (x) { return x !== s && x.src === s.src && x.dataset.dgFailed !== '1'; })[0];
    if (dgPrev) {
      if (dgPrev.dataset.dgLoaded === '1') { if (s.onload) s.onload(); return; }
      dgPrev.addEventListener('load', function () { if (s.onload) s.onload(); }, { once: true });
      dgPrev.addEventListener('error', function () { if (s.onerror) s.onerror(); }, { once: true });
      return;
    }
    s.addEventListener('load', function () { s.dataset.dgLoaded = '1'; });
    s.addEventListener('error', function () { s.dataset.dgFailed = '1'; });
    document.head.appendChild(s);
  }
  function ensureFirebaseApi(cb, onerror) {
    // Another script on the page (the Dice Roller, the notebook) may have
    // started Firebase without Firestore yet: wait for Firestore itself,
    // or tuning in throws "firebase.firestore is not a function".
    if (window.firebase && window.firebase.apps && window.firebase.apps.length && typeof window.firebase.firestore === 'function') { cb(); return; }
    firebaseApiCallbacks.push({ ok: cb, err: onerror || function () {} });
    if (firebaseApiLoading) return;
    firebaseApiLoading = true;
    function fail(err) {
      firebaseApiLoading = false; // lets a later call actually retry once the network recovers
      var cbs = firebaseApiCallbacks; firebaseApiCallbacks = [];
      cbs.forEach(function (pair) { pair.err(err); });
    }
    // Skip a file already loaded (by whatever tag): a tag added without
    // this loader's own markers would otherwise be waited on forever.
    function step(file, have, next) {
      if (have()) { next(); return; }
      loadFirebaseScriptTag_('https://www.gstatic.com/firebasejs/' + FIREBASE_SDK_VERSION + '/' + file, next, fail);
    }
    step('firebase-app-compat.js', function () { return !!(window.firebase && window.firebase.initializeApp); }, function () {
      step('firebase-firestore-compat.js', function () { return typeof window.firebase.firestore === 'function'; }, function () {
        if (!window.firebase.apps.length) {
          window.firebase.initializeApp(FIREBASE_CONFIG);
          // Brave (and some ad-blocker extensions) silently blocks
          // Firestore's default streaming transport (WebChannel) --
          // it looks like a long-lived tracking connection -- which
          // leaves every onSnapshot() listener permanently stuck with
          // zero data and no error at all. Falls back to plain HTTP
          // long-polling, which isn't blocked. See a-cell.html's own
          // copy of this comment for the full report that traced this
          // down (worked in Safari, silently empty in Brave).
          //
          // REVERTED 2026-09-14, mid-live-session: a real report during
          // an actual game -- Table Radio, the ONE feature this file is
          // for, took ~44s to start audio and ~10s to pause after
          // forcing long-polling, down from snappy/immediate on
          // auto-detect. That regression is worse than the rare Brave/
          // ad-blocker WebChannel-block case forcing it was meant to
          // prevent. Back to auto-detect.
          window.firebase.firestore().settings({ experimentalAutoDetectLongPolling: true });
        }
        firebaseApiLoading = false;
        var cbs = firebaseApiCallbacks; firebaseApiCallbacks = [];
        cbs.forEach(function (pair) { pair.ok(); });
      });
    });
  }

  // Given a radio/{channel} Firestore document's data (or null if it
  // doesn't exist / has no track yet), updates every on-screen bit of
  // state -- same logic the old JSONP poll()'s success callback had,
  // just fed by a live snapshot instead of a timed GET. np's field
  // names match getNowPlaying()'s old JSONP response 1:1 (both are
  // ultimately written by the same Code.gs functions -- see the
  // dual-write bridge in setNowPlaying()/pauseNowPlaying()/
  // resumeNowPlaying()), so renderEmbed()/applyLivePauseState() below
  // needed no changes at all for this swap.
  function handleNowPlaying(np) {
    // Broadcast-wide mix levels, same as ambient_layers/stingers below --
    // independent of whether a track is set, and applied before anything
    // else touches an <audio>/YT/SC volume this tick so ambient/stinger
    // elements created just below already pick up the current mix.
    var newTrackVol = (np && np.track_volume != null) ? np.track_volume : 100;
    var newAmbientVol = (np && np.ambient_volume != null) ? np.ambient_volume : 100;
    var newEffectsVol = (np && np.effects_volume != null) ? np.effects_volume : null;
    var mixChanged = newTrackVol !== mixTrackVolume || newAmbientVol !== mixAmbientVolume || newEffectsVol !== mixEffectsVolume;
    mixTrackVolume = newTrackVol;
    mixAmbientVolume = newAmbientVol;
    mixEffectsVolume = newEffectsVol;
    // Ambient loops/stingers are independent of the main track -- applied
    // unconditionally, before the no-track early return below, so a
    // Handler can layer ambience onto a silent channel.
    applyAmbientLayers_(np && np.ambient_layers);
    applyStingers_(np && np.stingers, np && np.stinger_stops);
    if (mixChanged) applyLiveMuteVolume();
    // Refreshed AFTER the ambient/stinger calls above (not before) so it
    // reflects any element they just created or tore down this tick --
    // see refreshDebugLine_()'s own comment for why ambient/stinger
    // state matters here and was missing before.
    refreshDebugLine_();
    var statusEl = document.getElementById('dg-radio-status');
    var trackEl = document.getElementById('dg-radio-track');
    var miniTrackEl = document.getElementById('dg-radio-mini-track');
    if (!np || !np.track_url) {
      if (statusEl) statusEl.textContent = 'Waiting for the Handler…';
      if (trackEl) trackEl.textContent = 'No signal yet.';
      if (miniTrackEl) miniTrackEl.textContent = 'No signal yet.';
      if (lastStartedAt) { window._dgRadioLast = null; renderEmbed(null); }
      lastStartedAt = null;
      lastPaused = false;
      notifyState_();
      return;
    }
    var label = np.track_title || np.track_url;
    if (trackEl) trackEl.textContent = label;
    if (miniTrackEl) miniTrackEl.textContent = label;
    if (statusEl) statusEl.textContent = np.paused ? 'Paused by the Handler' : 'On air';
    if (np.started_at !== lastStartedAt) {
      lastStartedAt = np.started_at;
      lastPaused = !!np.paused;
      lastLoop = !!np.loop;
      window._dgRadioLast = np;
      renderEmbed(np);
    } else if (!!np.loop !== lastLoop && !!np.paused === lastPaused) {
      // Same track, Loop switched on or off (2026-11-16, issue #104: a
      // tape's track still ended and stopped with Loop on -- this listener
      // only reacted to a new track or a pause, so the player never heard
      // of it). An <audio> still playing takes it in place; anything else
      // (YouTube, SoundCloud, a track that already ended) is rebuilt at
      // the live position.
      lastLoop = !!np.loop;
      window._dgRadioLast = np;
      var loopEl = document.getElementById('dg-radio-audio');
      if (currentEmbedKind === 'audio' && loopEl && !loopEl.ended) loopEl.loop = lastLoop;
      else renderEmbed(np);
    } else if (!!np.paused !== lastPaused) {
      // Same track, only the pause state flipped -- toggle the live
      // player in place instead of a full rebuild (which would restart
      // YouTube/SoundCloud from scratch on every Pause/Resume click).
      lastPaused = !!np.paused;
      window._dgRadioLast = np;
      if (!applyLivePauseState(lastPaused)) renderEmbed(np);
    }
    notifyState_();
  }

  var radioUnsubscribe = null;
  function startPolling() {
    stopPolling();
    var ch = getChannel();
    if (!ch) return;
    ensureFirebaseApi(function () {
      // The channel may have changed (or Leave may have cleared it)
      // while the SDK was still loading -- don't subscribe to a
      // now-stale channel.
      if (getChannel() !== ch) return;
      var docRef = window.firebase.firestore().collection('radio').doc(ch);
      radioUnsubscribe = docRef.onSnapshot(function (snap) {
        handleNowPlaying(snap.exists ? snap.data() : null);
      }, function (err) {
        // Same tolerance the old poll() had for a transient miss -- log
        // it and leave whatever was last known on screen; Firestore's
        // own client handles reconnect/retry, no manual re-poll needed.
        console.error('Table Radio listener error:', err);
      });
    }, function (err) {
      console.error('Table Radio: could not load Firebase', err);
      var statusEl = document.getElementById('dg-radio-status');
      if (statusEl) statusEl.textContent = 'Could not connect -- check network connection.';
    });
  }
  function stopPolling() {
    if (radioUnsubscribe) { radioUnsubscribe(); radioUnsubscribe = null; }
  }

  // Control surface for the Field Notes notebook (assets/field-notes.js),
  // which hides this widget's own floating chrome and shows its pager
  // face + quick-tune chip instead. Everything still runs through this
  // engine: same Firestore listener, same <audio>/YouTube/SoundCloud
  // players, same iOS gain routing (issue #39).
  window.dgRadio = {
    channels: CHANNELS.slice(),
    state: function () {
      var np = window._dgRadioLast || null;
      var ch = getChannel();
      var statusEl = document.getElementById('dg-radio-status');
      var resumeBtn = document.getElementById('dg-radio-resume');
      var pr = ch ? progressNow_() : null;
      return {
        channel: ch, tuned: !!ch, muted: isMuted(), volume: getVolume(),
        track: np && np.track_url ? (np.track_title || np.track_url) : '',
        paused: !!(np && np.paused),
        live: !!(ch && np && np.track_url && !np.paused),
        status: ch ? ((statusEl && statusEl.textContent) || 'Waiting for the Handler…') : '',
        resumeNeeded: needsTap_ || !!(resumeBtn && resumeBtn.style.display && resumeBtn.style.display !== 'none'),
        needsTap: needsTap_,
        elapsed: pr ? pr.elapsed : null, duration: pr ? pr.duration : null,
        formatTime: formatTime_
      };
    },
    tune: function (ch) {
      ch = String(ch || getChannel() || CHANNELS[0]);
      if (CHANNELS.indexOf(ch) === -1) return;
      if (getChannel() === ch && radioUnsubscribe) return;
      if (getChannel()) { window._dgRadioLast = null; renderEmbed(null); }
      tuneTo(ch);
    },
    leave: function () { if (getChannel()) leaveRadio(); },
    setMuted: function (m) { setMutedLive(!!m); },
    // A stinger the Handler just fired on this device (A-Cell's pads, while
    // it plays the channel here): start it now, inside the tap. The
    // snapshot that brings the same fired_at finds it already playing.
    playStinger: function (st) {
      // Before the channel's first snapshot this device doesn't yet know
      // which fires are backlog; the snapshot brings this one anyway.
      if (!getChannel() || !st || !st.id || !st.fired_at || seenStingerFires === null) return;
      ensureAudioCtx_();
      topUpAudioPool_();
      startStinger_({ id: st.id, fired_at: st.fired_at, started_at: st.fired_at, paused: false, paused_at: 0, loop: !!st.loop, stopped: false }, false);
    },
    setVolume: function (v) { v = Math.max(0, Math.min(100, parseInt(v, 10) || 0)); setVolumeLive(v); },
    resume: resumeAudio
  };

  if (getChannel()) {
    renderTuned();
    startPolling();
  } else {
    renderCollapsed();
  }

  // Live report, immediately after the GainNode fix above shipped: the
  // debug readout showed a perfectly correct, mix-matching `gain=`
  // value, yet the real device's audible volume never actually changed
  // with it -- the exact same shape as the original el.volume bug this
  // was meant to fix, just one level deeper. iOS only ever unlocks a
  // Web Audio graph from a real, direct user gesture -- every place
  // this file itself calls ensureAudioCtx_() (the mute button, the
  // volume slider, each element's own creation) is already inside a
  // real click/input handler, but the FIRST ever tap the widget sees
  // could just as easily be somewhere else entirely on the page (the
  // dice roller, a nav link, anything) before the widget's own controls
  // are ever touched -- an AudioContext created earlier from a Firestore
  // snapshot callback (never a user gesture) stays suspended until some
  // real tap resumes it, and this file had no listener for a tap that
  // wasn't on its own controls. One page-wide, fire-once-and-remove
  // listener on the very first pointer/touch anywhere covers that gap
  // without waiting on the widget's own buttons specifically.
  function unlockAudioCtxOnce_() {
    document.removeEventListener('pointerdown', unlockAudioCtxOnce_, true);
    document.removeEventListener('touchend', unlockAudioCtxOnce_, true);
    ensureAudioCtx_();
  }
  document.addEventListener('pointerdown', unlockAudioCtxOnce_, true);
  document.addEventListener('touchend', unlockAudioCtxOnce_, true);
})();
