// Cloud Garden boot loader. tools/build.mjs inlines this file into index.html (between the BOOT markers), so the
// launcher shows and animates before anything else downloads. It is a classic script on purpose: it runs first.
//
// What it does for a weak or patchy connection:
//  - Downloads the game code (one minified bundle, app.js) and the models itself, with progress, instead of leaving
//    it to the browser: every file is retried with backoff (1 s, 2 s, 4 s ... up to 20 s) for as long as it takes,
//    a download that stalls for 20 s is dropped and retried, and a cut-off download resumes from where it stopped
//    when the server supports byte ranges.
//  - Pauses while the device is offline and carries on by itself when the connection comes back.
//  - Measures the speed. On a slow link (or Data Saver, or 2G/3G) it loads the light island: smaller textures and
//    a simpler mesh, about 60% of the download. The player can also switch to it from the launcher.
//  - Keeps every downloaded file in the Cache API, so a reload or the next visit starts without the network, and a
//    reload after a failure picks up the files that already arrived. On a normal web host a service worker (sw.js)
//    also caches the page itself, so the game opens offline.
//  - Tells the player what is going on: size and speed, "slow connection", "offline, waiting", "retrying in 4 s".
(function () {
  'use strict';
  var VERSION = 'dev';               // tools/build.mjs writes a content hash here; 'dev' turns off the file cache
  var APP = './app.js';              // bundled, minified game code; './main.js' (the unbundled modules) is the fallback
  // one island per level; only the chosen level's model is downloaded
  var MODELS_BY_LEVEL = { 1: { full: './floating_island.gltf', lite: './floating_island_lite.gltf' }, 2: { full: './floating_island_l2.gltf', lite: './floating_island_l2_lite.gltf' }, 3: { full: './floating_island_l3.gltf', lite: './floating_island_l3_lite.gltf' } };
  var MAX_LEVEL = 3;
  // DEVELOPMENT: every island is open on the picker. Set to false to lock each level until a Sprout reaches it.
  var DEV_UNLOCK_ALL = true;
  var MODELS = MODELS_BY_LEVEL[1];
  var SLOW_KBPS = 220;               // below this the light island is picked
  var STALL_MS = 20000;

  // No copy / look up / translate bubble during the game: a long press anywhere (clouds, the island, a card) must not select
  // text or open the phone's callout. Text boxes (the Sprout's name, profile name) still work normally.
  (function noCopy() {
    var css = document.createElement('style');
    css.textContent = 'html,body,canvas,body *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}' +
      'input,textarea,[contenteditable],input *,textarea *{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}';
    (document.head || document.documentElement).appendChild(css);
    var typing = function (e) { var t = e.target; return !!(t && t.closest && t.closest('input,textarea,[contenteditable]')); };
    ['contextmenu', 'selectstart', 'copy', 'cut', 'dragstart'].forEach(function (ev) {
      document.addEventListener(ev, function (e) { if (!typing(e)) e.preventDefault(); }, { capture: true });
    });
  })();

  var Q = new URLSearchParams(location.search);
  var B = window.__boot = { version: VERSION, early: [] };
  var CACHE = 'cloud-garden-' + VERSION;
  var useCache = VERSION !== 'dev' && !Q.has('nocache') && typeof caches !== 'undefined';
  var SKIP_INTRO = Q.has('test') || Q.has('place') || Q.has('skipintro');
  window.__CG_BASE = new URL('.', location.href).href;   // the bundle's stand-in for import.meta.url

  // ---------------------------------------------------------------- small helpers
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var fmtMB = function (b) { return b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };

  // ---------------------------------------------------------------- fatal card (real failures only: no WebGL, broken code)
  function fatal(title, detail) {
    if (window.__fiBooted || document.getElementById('fiFatal')) return;
    var d = document.createElement('div'); d.id = 'fiFatal'; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;background:linear-gradient(160deg,#dfe9f7,#f6e7f3);font:700 15px/1.45 Nunito,ui-rounded,system-ui,sans-serif;color:#2b2340;text-align:center';
    var b = document.createElement('div'); b.style.cssText = 'max-width:420px;padding:22px;border-radius:24px;background:rgba(255,255,255,.72);box-shadow:0 18px 40px rgba(40,30,70,.15)';
    var h = document.createElement('div'); h.style.cssText = 'font-size:20px;font-weight:900;margin-bottom:6px'; h.textContent = title;
    var p = document.createElement('div'); p.style.cssText = 'opacity:.75;font-weight:600;font-size:13px;word-break:break-word'; p.textContent = detail || '';
    var r = document.createElement('button'); r.textContent = 'Reload'; r.style.cssText = 'margin-top:14px;border:0;border-radius:999px;padding:10px 22px;font:800 14px Nunito,ui-rounded,system-ui,sans-serif;background:linear-gradient(120deg,#a78bfa,#f472b6);color:#120814;cursor:pointer';
    r.onclick = function () { location.reload(); };
    var q = document.createElement('button'); q.textContent = 'Try light mode'; q.style.cssText = r.style.cssText + ';background:rgba(127,127,127,.18);margin-left:8px';
    q.onclick = function () { var u = new URL(location.href); u.searchParams.set('quality', 'low'); location.href = u.href; };
    b.appendChild(h); b.appendChild(p); b.appendChild(r); b.appendChild(q); d.appendChild(b); (document.body || document.documentElement).appendChild(d);
  }
  window.__fiFatal = fatal;
  window.__fiEarlyErrors = B.early;
  addEventListener('error', function (e) {
    if (window.__fiBooted) return;
    var t = e.target; if (t && t !== window) return;      // a failed <img> is not fatal
    B.early.push(String(e.message));
    if (/WebGL|context/i.test(String(e.message))) fatal('3D graphics are not available', 'This browser or device could not create a WebGL view. Try another browser, or turn on hardware acceleration.');
  }, true);
  addEventListener('unhandledrejection', function (e) { if (!window.__fiBooted) B.early.push(String(e.reason && e.reason.message || e.reason)); });

  // ---------------------------------------------------------------- launcher UI (mascot + bar while loading, then logo + Play)
  var L = { target: 0, shown: 0, done: false, failed: false, onPlay: null, el: null };
  var TIPS = ['Fluffing up the clouds…', 'Watering the cherry tree…', 'Warming up the cottage…', 'Waking the cloud fish…', 'Sorting the seeds…'];
  var tip = 0, note = '', netLine = '', liteOffered = false, retryNow = null;
  function $(s) { return L.el && L.el.querySelector(s); }
  function setMsg(t) { var m = $('.msg'); if (m) m.textContent = t; }
  function setNet(html) { netLine = html; var n = $('.net'); if (n) n.innerHTML = html; }
  function showBtn(sel, on) { var b = $(sel); if (b) b.style.display = on ? 'inline-block' : 'none'; }
  function bindLauncher() {
    L.el = document.getElementById('launch'); if (!L.el) return;
    if (SKIP_INTRO) { L.el.remove(); return; }
    setNet(netLine); renderWho();
    (function tick() {
      if (!L.el || !L.el.isConnected) return;
      L.shown += (L.target - L.shown) * 0.12;
      var bar = $('.meter i'); if (bar) bar.style.width = (L.shown * 100).toFixed(1) + '%';
      var m = $('.meter'); if (m) m.setAttribute('aria-valuenow', Math.round(L.shown * 100));
      if (!L.done) requestAnimationFrame(tick);
    })();
    setInterval(function () { if (!L.done && !L.failed && !note && pickDone) { tip = (tip + 1) % TIPS.length; setMsg(TIPS[tip]); } }, 2600);
    // a slow creep only while the island compiles (after the downloads), so the bar never looks frozen there
    setInterval(function () { if (!L.done && B.stage === 'start' && L.target < 0.97) L.target = Math.min(0.97, L.target + 0.003); }, 250);
    $('.retry').onclick = function () { if (retryNow) retryNow(); else location.reload(); };
    $('.liteBtn').onclick = function () { lsSet('cg.lite', '1'); var u = new URL(location.href); u.searchParams.set('lite', '1'); location.href = u.href; };
    $('.play').onclick = function () { if (!L.onPlay) return; var f = L.onPlay; L.onPlay = null; f(); };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindLauncher); else bindLauncher();

  // ---------------------------------------------------------------- "who is playing" on the launcher
  var whoOpen = false;
  // ---------------------------------------------------------------- level picker: chosen BEFORE any island downloads
  // (the game code loads meanwhile; only the picked island's model is fetched). ?level=N skips the question.
  var LEVEL_INFO = { 1: { name: 'Cherry Hill', icon: '🌸' }, 2: { name: 'Redwood Pond', icon: '🌲' }, 3: { name: 'Lagoon Isles', icon: '🏝️' } };
  var pickResolve, pickDone = false;
  var levelPicked = new Promise(function (r) { pickResolve = r; });
  function chooseLevel(n) {
    if (pickDone) return; pickDone = true;
    B.level = n; MODELS = MODELS_BY_LEVEL[n] || MODELS_BY_LEVEL[1]; lsSet('sg.level', String(n));
    setMsg('Loading the ' + LEVEL_INFO[n].name + ' island…'); document.documentElement.classList.remove('cg-picking');
    renderWho(); pickResolve(n);
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function renderWho() {
    var box = $('.who'); if (!box || !B.profiles) return;
    var me = P.current(), others = P.list().filter(function (p) { return p.id !== me.id; });
    box.textContent = '';
    if (!me.name) {
      var row = el('div', 'who-row');
      var inp = el('input', 'who-name'); inp.type = 'text'; inp.maxLength = 24; inp.placeholder = 'Your name, gardener'; inp.autocomplete = 'nickname'; inp.setAttribute('aria-label', 'Your name');
      inp.onchange = function () { if (cleanName(inp.value)) { P.setName(inp.value); if (L.done) setMsg('Hi ' + cleanName(inp.value) + ', your island is ready'); } };
      inp.onkeydown = function (e) { if (e.key === 'Enter') { inp.onchange(); var pl = $('.play'); if (pl && L.onPlay) pl.click(); } };
      row.appendChild(inp); box.appendChild(row);
      var hint = el('div', 'who-sub', 'Your Sprouts will remember you.'); box.appendChild(hint);
    } else {
      var line = el('div', 'who-sub'); line.appendChild(document.createTextNode('Playing as ')); line.appendChild(el('b', '', me.name));
      var sw = el('button', 'who-link', whoOpen ? 'Close' : 'Switch player'); sw.type = 'button';
      sw.onclick = function () { whoOpen = !whoOpen; renderWho(); };
      line.appendChild(document.createTextNode(' · ')); line.appendChild(sw); box.appendChild(line);
    }
    var unl = P.unlocked(), cur = B.lab ? 0 : pickDone ? B.level : P.level();   // in the Battle Lab no island level is selected
    var lv = el('div', 'who-levels' + (pickDone ? '' : ' picking'));
    if (!pickDone) { lv.appendChild(el('div', 'who-pick-t', 'Choose your island')); if (!L.failed && note !== 'offline') setMsg('Pick an island to start'); }
    else lv.appendChild(el('span', 'who-sub', 'Island'));
    for (var n = 1; n <= MAX_LEVEL; n++) (function (n) {
      var locked = n > unl && !(+Q.get('level') === n), info = LEVEL_INFO[n];
      var b = el('button', 'who-chip lvl' + (n === cur ? ' on' : '') + (locked ? ' locked' : '')); b.type = 'button';
      if (!pickDone) { b.appendChild(el('span', 'lv-i', locked ? '🔒' : info.icon)); b.appendChild(el('span', 'lv-n', 'Level ' + n)); b.appendChild(el('span', 'lv-s', locked ? 'Grow a Sprout to level ' + n : info.name)); }
      else b.textContent = (locked ? '🔒 ' : '') + 'Level ' + n;
      b.setAttribute('aria-pressed', n === cur ? 'true' : 'false');
      if (locked) { b.disabled = true; b.title = 'Unlocks when a Sprout reaches level ' + n; }
      else if (!pickDone) b.onclick = function () { chooseLevel(n); };
      else if (n !== cur) b.onclick = function () { setMsg('Going to the Level ' + n + ' island…'); if (B.lab) { lsSet('sg.level', String(n)); var u = new URL(location.href); u.searchParams.delete('lab'); u.searchParams.set('level', String(n)); location.href = u.href; } else P.setLevel(n); };
      lv.appendChild(b);
    })(n);
    // Battle Lab (dev level) next to the islands: starts the game straight in the lab, with the light island behind it
    (function () {
      var b = el('button', 'who-chip lvl lab'); b.type = 'button';
      if (!pickDone) { b.appendChild(el('span', 'lv-i', '🧪')); b.appendChild(el('span', 'lv-n', 'Battle Lab')); b.appendChild(el('span', 'lv-s', 'Dev level · squads')); b.onclick = function () { B.lab = true; chooseLevel(P.level()); setMsg('Loading the Battle Lab…'); }; if (B.lab) b.classList.add('on'); }
      else { b.textContent = '🧪 Battle Lab'; if (B.lab) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); } else b.onclick = function () { setMsg('Going to the Battle Lab…'); var u = new URL(location.href); u.searchParams.set('lab', '1'); location.href = u.href; }; }
      lv.appendChild(b);
    })();
    box.appendChild(lv);
    if (whoOpen || (!me.name && others.length)) {
      var list = el('div', 'who-list');
      others.forEach(function (p) {
        var b = el('button', 'who-chip', p.name || 'Unnamed gardener'); b.type = 'button';
        b.onclick = function () { setMsg('Switching to ' + (p.name || 'that gardener') + '…'); P.switchTo(p.id); };
        list.appendChild(b);
      });
      var add = el('button', 'who-chip add', '+ New player'); add.type = 'button';
      add.onclick = function () {
        list.textContent = '';
        var inp = el('input', 'who-name'); inp.type = 'text'; inp.maxLength = 24; inp.placeholder = 'New player name'; inp.setAttribute('aria-label', 'New player name');
        var go = el('button', 'who-chip go', 'Start'); go.type = 'button';
        go.onclick = function () { if (!cleanName(inp.value)) { inp.focus(); return; } setMsg('Making a garden for ' + cleanName(inp.value) + '…'); P.create(inp.value); };
        inp.onkeydown = function (e) { if (e.key === 'Enter') go.click(); };
        list.appendChild(inp); list.appendChild(go); inp.focus();
      };
      list.appendChild(add); box.appendChild(list);
    }
  }
  B.renderWho = renderWho;
  B.launcher = {
    progress: function (v) { L.target = Math.max(L.target, Math.min(1, v)); },
    fail: function (why) { L.failed = true; note = 'fail'; setMsg(why || 'The island could not load.'); showBtn('.retry', true); var r = $('.retry'); if (r) r.textContent = 'Reload'; retryNow = function () { location.reload(); }; },
    ready: function (cb) {
      if (!L.el || !L.el.isConnected) { cb(); return; }
      L.target = 1; note = '';
      setTimeout(function () {
        L.done = true; ['.mascot', '.shadow', '.meter', '.retry', '.liteBtn'].forEach(function (s) { var e = $(s); if (e) e.style.display = 'none'; });
        setNet(B.offlineReady ? 'Saved on this device: next time it opens even without a signal.' : '');
        var me = P.current();
        $('.logo').style.display = 'block';
        setMsg(me.name ? (P.returning() ? 'Welcome back, ' + me.name + '!' : 'Hi ' + me.name + ', your island is ready') : 'Your island is ready');
        $('.play').style.display = 'block'; renderWho();
        L.onPlay = function () { var n = $('.who-name'); if (n && cleanName(n.value) && !P.current().name) P.setName(n.value); cb(); };
        if (!$('.who-name')) $('.play').focus({ preventScroll: true });
      }, 450);
    },
    hide: function () { if (!L.el) return; L.el.classList.add('gone'); var el = L.el; setTimeout(function () { el.remove(); }, 1000); },
    remove: function () { if (L.el) L.el.remove(); },
  };

  // ---------------------------------------------------------------- connection: speed, offline, status line
  var conn = navigator.connection || {};
  var net = { bytes: 0, t0: 0, kbps: +lsGet('cg.kbps') || 0, samples: [] };
  function sample(n) {
    var now = performance.now(); net.samples.push([now, n]);
    while (net.samples.length > 2 && now - net.samples[0][0] > 4000) net.samples.shift();
    var span = (now - net.samples[0][0]) / 1000, sum = 0; for (var i = 1; i < net.samples.length; i++) sum += net.samples[i][1];
    if (span > 0.8) net.kbps = sum / 1000 / span;
  }
  B.kbps = function () { return net.kbps; };
  var waitOnline = function () {
    if (navigator.onLine !== false) return Promise.resolve();
    note = 'offline'; setMsg('No connection right now'); setNet('The game will carry on by itself when the signal comes back.');
    return new Promise(function (r) { addEventListener('online', function f() { removeEventListener('online', f); note = ''; setMsg('Back online, carrying on…'); r(); }); });
  };
  addEventListener('offline', function () { if (!L.done && !L.failed) { note = 'offline'; setMsg('No connection right now'); setNet('The game will carry on by itself when the signal comes back.'); } });
  addEventListener('online', function () { if (note === 'offline') { note = ''; setMsg('Back online, carrying on…'); } if (retryNow) retryNow(); });
  var totals = { got: 0, want: 0 };
  function status() {
    if (L.done || note === 'offline' || note === 'fail') return;
    var parts = [];
    if (totals.want) parts.push('<b>' + fmtMB(totals.got) + '</b> of ' + fmtMB(totals.want));
    if (net.kbps) parts.push(net.kbps >= 1000 ? (net.kbps / 1000).toFixed(1) + ' MB/s' : Math.round(net.kbps) + ' KB/s');
    var line = parts.join(' · ');
    if (net.kbps && net.kbps < SLOW_KBPS && B.stage !== 'start') {
      line += '<br>Slow connection. ' + (B.lite ? 'Loading the light island to save time.' : 'It will get there; the light island is quicker.');
      if (!B.lite && !liteOffered && B.stage === 'island') { liteOffered = true; showBtn('.liteBtn', true); }
    }
    setNet(line);
  }
  setInterval(status, 700);

  // ---------------------------------------------------------------- the file cache (Cache API)
  var cacheP = null;
  function openCache() {
    if (!useCache) return Promise.resolve(null);
    if (!cacheP) cacheP = caches.open(CACHE).then(function (c) {
      caches.keys().then(function (ks) { ks.forEach(function (k) { if (k.indexOf('cloud-garden-') === 0 && k !== CACHE) caches.delete(k); }); }).catch(function () {});
      return c;
    }).catch(function () { return null; });
    return cacheP;
  }
  B.isCached = function (url) {
    return openCache().then(function (c) { return c ? c.match(new URL(url, location.href).href).then(function (r) { return !!r; }) : false; }).catch(function () { return false; });
  };

  // ---------------------------------------------------------------- fetchAsset: retry, resume, stall watch, cache
  // Resolves to an ArrayBuffer. Network problems never reject (it keeps trying, with the status on the launcher);
  // only a missing file (HTTP 404/410) does.
  B.fetchAsset = function (url, o) {
    o = o || {};
    var abs = new URL(url, location.href).href;
    var counted = 0;
    function progress(got, total) {
      if (total && !o._wantAdded) { o._wantAdded = total; totals.want += total; }
      totals.got += got - counted; counted = got;
      if (o.onProgress) o.onProgress(got, total || o.size || 0);
    }
    return openCache().then(function (cache) {
      return (cache ? cache.match(abs).catch(function () { return null; }) : Promise.resolve(null)).then(function (hit) {
        if (hit) return hit.arrayBuffer().then(function (buf) { progress(buf.byteLength, buf.byteLength); return buf; });
        return download(cache);
      });
    });
    function download(cache) {
      var chunks = [], got = 0, total = o.size || 0, attempt = 0, ranges = false;
      return new Promise(function (resolve, reject) {
        function once() {
          var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var stallT = 0, skip = null;
          function arm() { clearTimeout(stallT); stallT = setTimeout(function () { if (ctl) ctl.abort(); }, STALL_MS); }
          var headers = {}; if (got > 0 && ranges) headers.Range = 'bytes=' + got + '-';
          arm();
          fetch(abs, { headers: headers, signal: ctl ? ctl.signal : undefined, cache: attempt ? 'no-cache' : 'default' }).then(function (res) {
            if (res.status === 404 || res.status === 410) { var e = new Error(abs.split('/').pop() + ' is missing (HTTP ' + res.status + ')'); e.permanent = true; throw e; }
            if (!res.ok) throw new Error('HTTP ' + res.status);
            ranges = /bytes/i.test(res.headers.get('accept-ranges') || '');
            if (res.status === 206) { var cr = /\/(\d+)/.exec(res.headers.get('content-range') || ''); if (cr) total = +cr[1]; }
            else { if (got) { chunks = []; progress(0, total); got = 0; } total = +res.headers.get('content-length') || total; }
            if (total) progress(got, total);
            if (!res.body || !res.body.getReader) return res.arrayBuffer().then(function (b) { chunks.push(new Uint8Array(b)); got += b.byteLength; sample(b.byteLength); progress(got, total); });
            var rd = res.body.getReader();
            return (function pump() {
              return rd.read().then(function (r) {
                if (r.done) return;
                arm(); chunks.push(r.value); got += r.value.length; sample(r.value.length); progress(got, total);
                return pump();
              });
            })();
          }).then(function () {
            clearTimeout(stallT);
            if (total && got < total) throw new Error('cut off at ' + got + ' of ' + total);
            var all = new Uint8Array(got), off = 0; chunks.forEach(function (c) { all.set(c, off); off += c.length; });
            if (cache) cache.put(abs, new Response(all.buffer.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(function () {});
            if (note && note !== 'fail') { note = ''; }
            retryNow = null; showBtn('.retry', false);
            resolve(all.buffer);
          }).catch(function (e) {
            clearTimeout(stallT);
            if (e && e.permanent) { reject(e); return; }
            attempt++;
            var wait = Math.min(20000, 1000 * Math.pow(2, Math.min(attempt - 1, 5))) * (0.75 + Math.random() * 0.5);
            if (!ranges) { chunks = []; got = 0; progress(0, total); }
            if (navigator.onLine === false) { waitOnline().then(once); return; }
            note = 'retry'; var left = Math.ceil(wait / 1000);
            setMsg(attempt === 1 ? 'The connection dropped. Trying again…' : 'Still trying to reach the garden…');
            setNet('Retrying in ' + left + ' s' + (got ? ' · ' + fmtMB(got) + ' already here' : '') + (attempt > 2 ? ' · attempt ' + attempt : ''));
            showBtn('.retry', true);
            var t = setInterval(function () { left--; if (left > 0 && note === 'retry') setNet('Retrying in ' + left + ' s' + (got ? ' · ' + fmtMB(got) + ' already here' : '') + (attempt > 2 ? ' · attempt ' + attempt : '')); }, 1000);
            var go = function () { clearInterval(t); clearTimeout(skip); retryNow = null; if (note === 'retry') note = ''; setMsg('Trying again…'); once(); };
            skip = setTimeout(go, wait); retryNow = go;
          });
        }
        once();
      });
    }
  };


  // ---------------------------------------------------------------- player profiles
  // Each player has their own garden: Sprouts (with their names), seeds and Vitamix, the care game and the
  // "already planted" flag. The game reads and writes these under the sg.* keys; this keeps one saved copy per player
  // (cg.p.<id>) and puts the current player's copy into the sg.* keys before the game code starts. Switching player
  // saves, swaps and reloads (fast: the files are cached). Device settings (units, quality, sound) stay shared.
  // In the Claude preview the profiles are also kept in the viewer's private storage there (db: data/users/<id>/),
  // so the garden is remembered across devices and visits even if the browser storage is cleared.
  var PK = ['sg.sprouts', 'sg.discovered', 'sg.game', 'sg.hintDone', 'sg.seed', 'sg.vita', 'sg.level', 'sg.envLevel', 'sg.uiLayout'];
  var readJSON = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var newId = function () { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var cleanName = function (n) { return String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24); };
  function loadIdx() {
    var x = readJSON('cg.profiles', null);
    if (!x || !Array.isArray(x.list)) x = { current: null, list: [], at: 0 };
    x.list = x.list.filter(function (p) { return p && typeof p.id === 'string'; });
    return x;
  }
  function snapshot() { var o = {}; PK.forEach(function (k) { var v = lsGet(k); if (v != null) o[k] = v; }); return o; }
  function mount(id) {
    var o = readJSON('cg.p.' + id, {}) || {};
    PK.forEach(function (k) { try { if (typeof o[k] === 'string') localStorage.setItem(k, o[k]); else localStorage.removeItem(k); } catch (e) {} });
  }
  var idx = loadIdx(), lastSnap = '';
  function saveIdx() { lsSet('cg.profiles', JSON.stringify(idx)); }
  function find(id) { for (var i = 0; i < idx.list.length; i++) if (idx.list[i].id === id) return idx.list[i]; return null; }
  if (!idx.list.length) {                       // first run, or a garden from before profiles: it becomes player 1
    var first = { id: newId(), name: '', created: Date.now(), last: Date.now() };
    idx.list.push(first); idx.current = first.id; lsSet('cg.p.' + first.id, JSON.stringify(snapshot())); idx.at = Date.now(); saveIdx();
  } else if (!find(idx.current)) { idx.current = idx.list[0].id; mount(idx.current); saveIdx(); }
  // a switch asked for on the last page: that page's game saved its state on the way out, so file it under the old
  // player first, then put the new player's garden in place (doing this before the reload would let the old game's
  // last save land in the new player's garden)
  (function () {
    var to = lsGet('cg.switch'); if (!to) return;
    try { localStorage.removeItem('cg.switch'); } catch (e) {}
    if (!find(to) || to === idx.current) return;
    lsSet('cg.p.' + idx.current, JSON.stringify(snapshot()));
    mount(to); idx.current = to; idx.at = Date.now(); saveIdx();
  })();
  // a backup file loaded on the last page: put it in place before the game reads anything
  (function () {
    var s = lsGet('cg.import'); if (!s) return;
    try { localStorage.removeItem('cg.import'); } catch (e) {}
    try { if (applyCloud(JSON.parse(s))) { idx.at = Date.now(); saveIdx(); B.imported = true; } } catch (e) {}
  })();
  function persist(force) {                     // the live sg.* keys -> the current player's saved copy
    var snap = JSON.stringify(snapshot());
    if (!force && snap === lastSnap) return;
    lastSnap = snap; lsSet('cg.p.' + idx.current, snap); B.savedAt = Date.now();
    var me = find(idx.current); if (me) me.last = Date.now();
    idx.at = Date.now(); saveIdx(); queueCloud();
  }
  var switching = false;
  lastSnap = JSON.stringify(snapshot());
  setInterval(function () { if (!switching) persist(false); }, 4000);
  addEventListener('pagehide', function () { if (!switching) { persist(false); flushCloud(); } });
  document.addEventListener('visibilitychange', function () { if (document.hidden && !switching) { persist(false); flushCloud(); } });

  var P = B.profiles = {
    current: function () { var p = find(idx.current); return p ? { id: p.id, name: p.name || '' } : { id: '', name: '' }; },
    list: function () { return idx.list.map(function (p) { return { id: p.id, name: p.name || '' }; }); },
    returning: function () { var s = readJSON('sg.sprouts', []); return Array.isArray(s) && s.length > 0; },
    sprouts: function () { var s = readJSON('sg.sprouts', []); return Array.isArray(s) ? s.length : 0; },
    setName: function (n) { var p = find(idx.current); if (!p) return; p.name = cleanName(n); idx.at = Date.now(); saveIdx(); queueCloud(); },
    switchTo: function (id) { if (id === idx.current || !find(id)) return; switching = true; persist(true); lsSet('cg.switch', id); reloadSoon(); },
    create: function (name) {
      persist(true);
      var p = { id: newId(), name: cleanName(name), created: Date.now(), last: Date.now() };
      switching = true; idx.list.push(p); lsSet('cg.p.' + p.id, '{}'); idx.at = Date.now(); saveIdx(); lsSet('cg.switch', p.id); reloadSoon();
    },
  };
  // backups: the whole save (every player on this device) as one JSON file, and back
  P.savedAt = function () { return B.savedAt || 0; };
  P.cloudOn = function () { return !!cloud.ok; };
  P.saveNow = function () { persist(true); return flushCloud(); };
  P.exportAll = function () { persist(true); var b = cloudBlob(); b.app = 'cloud-garden'; b.exported = Date.now(); return b; };
  P.importAll = function (d) {
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return false; } }
    if (!d || d.v !== 1 || !d.idx || !Array.isArray(d.idx.list) || !d.idx.list.length || !d.data) return false;
    persist(true); switching = true; lsSet('cg.import', JSON.stringify(d)); reloadSoon(); return true;
  };
  // island level: the player's choice (sg.level) within what their Sprouts have unlocked (sg.envLevel); ?level=N forces one
  P.unlocked = function () { if (DEV_UNLOCK_ALL) return MAX_LEVEL; var u = +readJSON('sg.envLevel', 1) || 1; return Math.max(1, Math.min(MAX_LEVEL, u)); };
  P.level = function () {
    var q = +Q.get('level'); if (q >= 1 && q <= MAX_LEVEL) return q;
    var c = +readJSON('sg.level', P.unlocked()) || 1; return Math.max(1, Math.min(P.unlocked(), c));
  };
  P.setLevel = function (n) { if (n < 1 || n > P.unlocked()) return; lsSet('sg.level', String(n)); persist(true); var u = new URL(location.href); u.searchParams.delete('level'); u.searchParams.delete('lab'); if (u.href !== location.href) location.href = u.href; else reloadSoon(); };
  function reloadSoon() { setTimeout(function () { location.reload(); }, 60); }

  // the Claude preview's per-person storage (absent everywhere else)
  var cloud = { db: null, path: '', ok: false, timer: 0, last: '', busy: false };
  function cloudBlob() {
    var data = {}; idx.list.forEach(function (p) { var v = lsGet('cg.p.' + p.id); if (v != null) data[p.id] = v; });
    return { v: 1, at: idx.at || 0, idx: { current: idx.current, list: idx.list }, data: data };
  }
  function queueCloud() { if (!cloud.ok) return; clearTimeout(cloud.timer); cloud.timer = setTimeout(flushCloud, 5000); }
  function flushCloud() {
    if (!cloud.ok || cloud.busy) return Promise.resolve();
    clearTimeout(cloud.timer);
    var b = cloudBlob(), s = JSON.stringify(b);
    if (s === cloud.last) return Promise.resolve();
    cloud.busy = true;
    return Promise.resolve(cloud.db.doc(cloud.path).set(b)).then(function () { cloud.last = s; }).catch(function () {}).then(function () { cloud.busy = false; });
  }
  function applyCloud(d) {
    if (!d || d.v !== 1 || !d.idx || !Array.isArray(d.idx.list) || !d.data) return false;
    idx = { current: d.idx.current, list: d.idx.list.filter(function (p) { return p && typeof p.id === 'string'; }), at: +d.at || 0 };
    if (!idx.list.length) return false;
    Object.keys(d.data).forEach(function (id) { if (typeof d.data[id] === 'string') lsSet('cg.p.' + id, d.data[id]); });
    if (!find(idx.current)) idx.current = idx.list[0].id;
    saveIdx(); mount(idx.current); lastSnap = JSON.stringify(snapshot());
    return true;
  }
  var gameStarted = false;
  // Study Buddy cartridge: served under /api/cloudgarden/, the save lives on the Study Buddy server for the signed-in user
  // (GET/PUT <base>save). Same shape as the preview's db so the rest is shared.
  var SB_BASE = (location.pathname.match(/^(.*\/api\/cloudgarden\/)/) || [])[1] || '';
  B.studyBuddy = !!SB_BASE;
  function sbDb() {
    var url = SB_BASE + 'save';
    return { doc: function () { return {
      get: function () { return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
        if (r.status === 404 || r.status === 204) return { exists: false, data: function () { return null; } };
        if (!r.ok) throw new Error('save ' + r.status);
        return r.json().then(function (d) { return { exists: !!(d && d.v), data: function () { return d && d.v ? d : null; } }; }); }); },
      set: function (b) { var body = JSON.stringify(b); return fetch(url, { method: 'PUT', credentials: 'same-origin', keepalive: body.length < 60000, headers: { 'content-type': 'application/json' }, body: body })
        .then(function (r) { if (!r.ok) throw new Error('save ' + r.status); }); } }; } };
  }
  function connectCloud() {
    if (SB_BASE) {
      var db = sbDb(); cloud.db = db; cloud.path = 'sb';
      return db.doc().get().then(function (snap) {
        var d = snap.exists ? snap.data() : null;
        if (d && (+d.at || 0) > (idx.at || 0) && !gameStarted) { applyCloud(JSON.parse(JSON.stringify(d))); B.fromCloud = true; }
        cloud.ok = true; cloud.last = d ? JSON.stringify(d) : '';
        if (!d || (+d.at || 0) < (idx.at || 0)) queueCloud();
      }).catch(function () { return null; });
    }
    return new Promise(function (resolve) {
      var tries = 0;
      (function wait() {   // the preview's runtime object can appear a moment after this script
        if (window.claude && typeof window.claude.use === 'function') return resolve(window.claude);
        if (++tries > 15) return resolve(null);
        setTimeout(wait, 100);
      })();
    }).then(function (claude) {
      if (!claude) return null;
      return Promise.all([claude.use('db'), claude.use('user')]).then(function (r) {
        var db = r[0], user = r[1]; if (!db || !user) return null;
        return Promise.resolve(user.id()).then(function (uid) {
          if (!uid) return null;
          cloud.db = db; cloud.path = 'data/users/' + uid + '/cloudgarden';
          return db.doc(cloud.path).get().then(function (snap) {
            var d = snap && snap.exists ? snap.data() : null;
            if (snap && snap.metadata && snap.metadata.fromCache && !d) return null;   // not a real "nothing saved"
            if (d && (+d.at || 0) > (idx.at || 0)) {
              if (gameStarted) return null;   // arrived after the game began: leave both copies alone this visit
              applyCloud(JSON.parse(JSON.stringify(d)));
              B.fromCloud = true;
            }
            cloud.ok = true; cloud.last = d ? JSON.stringify(d) : '';
            if (!d || (+d.at || 0) < (idx.at || 0)) queueCloud();
          });
        });
      });
    }).catch(function () { return null; });
  }
  P.ready = Promise.race([connectCloud(), sleep(4000)]);

  // ---------------------------------------------------------------- which island: full or light
  function pickIsland() {
    if (B.lab) return Promise.resolve(true);   // the Battle Lab only needs the light island behind it
    var forced = Q.get('quality') === 'low' || Q.has('lite') || lsGet('cg.lite') === '1';
    if (Q.has('full')) { lsSet('cg.lite', '0'); return Promise.resolve(false); }
    if (forced) return Promise.resolve(true);
    // already on this device: no download either way, so take the full one if it is there
    return B.isCached(MODELS.full).then(function (hasFull) {
      if (hasFull) return false;
      return B.isCached(MODELS.lite).then(function (hasLite) {
        if (hasLite) return true;
        if (conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '')) return true;
        return !!(net.kbps && net.kbps < SLOW_KBPS);
      });
    });
  }

  // The fetched bundle runs from a blob: URL (no second download). A host whose CSP leaves blob: out of script-src (Study Buddy)
  // refuses that, so fall back to importing the same file by its own address, which 'self' allows (the HTTP cache usually has it).
  function importCode(buf) {
    var url = URL.createObjectURL(new Blob([buf], { type: 'text/javascript' }));
    return import(url).catch(function (e) {
      if (!/dynamically imported|module script|Importing a module/i.test(String(e && e.message || ''))) throw e;   // a real error inside the game: don't run it twice
      B.early.push('blob import refused, loading app.js directly: ' + String(e && e.message || e));
      return import(new URL(APP + '?v=' + VERSION, location.href).href);
    }).finally(function () { try { URL.revokeObjectURL(url); } catch (e) {} });
  }

  // ---------------------------------------------------------------- start: code first, then the island
  function start() {
    B.stage = 'code';
    if (Q.has('lab')) { B.lab = true; chooseLevel(P.level()); setMsg('Loading the Battle Lab…'); }
    else if (+Q.get('level') >= 1 && +Q.get('level') <= MAX_LEVEL) chooseLevel(P.level());
    else { document.documentElement.classList.add('cg-picking'); setMsg('Choose your island'); }
    var t0 = performance.now();
    var dev = Q.has('dev');
    var code = dev ? Promise.reject(new Error('dev')) : B.fetchAsset(APP, { onProgress: function (g, t) { if (t) B.launcher.progress(0.02 + 0.26 * g / t); }, label: 'code' })
      .then(function (buf) {
        var secs = (performance.now() - t0) / 1000;
        if (buf.byteLength > 200000 && secs > 0.25) { net.kbps = net.kbps || buf.byteLength / 1000 / secs; lsSet('cg.kbps', String(Math.round(net.kbps))); }
        return levelPicked.then(pickIsland).then(function (lite) {
          B.lite = lite; B.islandUrl = lite ? MODELS.lite : MODELS.full; B.stage = 'island';
          return P.ready.then(function () { gameStarted = true; renderWho(); return importCode(buf); });
        });
      });
    code.catch(function (e) {
      if (!dev && !(e && e.permanent)) throw e;
      // no bundle here (a development copy): load the modules directly
      return levelPicked.then(pickIsland).then(function (lite) { B.lite = lite; B.islandUrl = lite ? MODELS.lite : MODELS.full; B.stage = 'island'; return P.ready; })
        .then(function () { gameStarted = true; renderWho(); return import('./main.js'); });
    }).then(function () {
      B.stage = 'start';
      if (net.kbps) lsSet('cg.kbps', String(Math.round(net.kbps)));
    }).catch(function (e) {
      B.early.push(String(e && e.message || e));
      fatal('The island could not start', 'The game code failed to start (' + (e && e.message || e) + '). Reload to try again.');
    });
  }

  // ---------------------------------------------------------------- service worker: the whole game offline on a normal host
  // Not inside a frame (the Claude preview does not allow one there) and not on file://.
  function registerSW() {
    if (VERSION === 'dev' || !('serviceWorker' in navigator) || window.top !== window || !/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('./sw.js?v=' + VERSION).then(function () { B.offlineReady = true; }).catch(function () {});
  }
  B.offlineReady = useCache;   // the Cache API copy already makes the next visit fast
  start();
  addEventListener('load', function () { setTimeout(registerSW, 3000); });
})();
