// Error management for the Floating Island page.
//  installGuards()  - global error + unhandled-rejection capture, a ring buffer of recent errors (window.__fiErrors),
//                     a small de-duplicated toast, default fetch timeout, and an 'online' hook for retries.
//  boundary(host, label, mountFn, opts) - error boundary for a tile / app body: if mounting (or a later reported
//                     failure) throws, the host shows a friendly fallback with a Retry button instead of a broken box.
//  safeJSON(key, fallback, validate) - read localStorage JSON and reset it when it is corrupt or the wrong shape.
//  fetchJSON(url, { timeoutMs, retries }) - fetch with timeout + retry/backoff, throws readable errors.
const MAX_LOG = 60;
const log = (window.__fiErrors = window.__fiErrors || []);
const listeners = new Set();
let toastEl = null, toastTimer = 0, installed = false;
const recent = new Map();   // message -> last shown time (de-dup toasts)

export function reportError(where, err, { quiet = false } = {}) {
  const msg = String((err && (err.message || err.reason)) || err || 'unknown error').slice(0, 300);
  const entry = { t: Date.now(), where: String(where || 'app'), msg, stack: err && err.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : '' };
  log.push(entry); if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG);
  try { console.error(`[${entry.where}]`, err); } catch (e) {}
  listeners.forEach((fn) => { try { fn(entry); } catch (e) {} });
  if (!quiet) toast(`${friendlyWhere(entry.where)} hit a problem and recovered.`, entry.msg);
  return entry;
}
export const onError = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const friendlyWhere = (w) => (w === 'window' || w === 'promise' ? 'Something' : w.charAt(0).toUpperCase() + w.slice(1));

function toast(text, detail) {
  const now = Date.now(), key = text + '|' + detail;
  if (now - (recent.get(key) || 0) < 15000) return;   // same problem: at most one toast per 15 s
  recent.set(key, now); if (recent.size > 50) recent.clear();
  if (!document.body) return;
  if (!toastEl) {
    ensureCss();
    toastEl = document.createElement('div'); toastEl.className = 'fi-err-toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.innerHTML = ''; toastEl.append(text); if (detail) { const s = document.createElement('small'); s.textContent = detail; toastEl.appendChild(s); }
  toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('on'), 4200);
}
let cssDone = false;
export function ensureCss() {
  if (cssDone || !document.head) return; cssDone = true;
  {
    const st = document.createElement('style');
    st.textContent = `.fi-err-toast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translate(-50%,20px);z-index:9999;max-width:min(92vw,420px);
      padding:10px 14px;border-radius:16px;background:rgba(20,18,30,.86);color:#fff;font:600 13px/1.35 Nunito,ui-rounded,system-ui,sans-serif;
      box-shadow:0 12px 30px rgba(0,0,0,.3);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
      .fi-err-toast.on{opacity:1;transform:translate(-50%,0)} .fi-err-toast small{display:block;opacity:.6;font-weight:600;margin-top:2px;word-break:break-word}
      .fi-fallback{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:14px;text-align:center;font:700 13px/1.35 Nunito,ui-rounded,system-ui,sans-serif;color:inherit;min-height:80px}
      .fi-fallback small{opacity:.65;font-weight:600;max-width:30ch;word-break:break-word}
      .fi-fallback button{border:0;border-radius:999px;padding:7px 14px;font:800 12px Nunito,ui-rounded,system-ui,sans-serif;background:rgba(127,127,127,.22);color:inherit;cursor:pointer}`;
    document.head.appendChild(st);
  }
}
export const notify = (text, detail) => toast(text, detail);

/** wrap fetch so every request without its own signal gives up after `ms` (hung requests become normal, retryable failures) */
function installFetchTimeout(ms) {
  const orig = window.fetch; if (!orig || orig.__fiTimeout) return;
  const wrapped = function (input, init) {
    if (init && init.signal) return orig.call(this, input, init);
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(new DOMException('request timed out', 'TimeoutError')), ms);
    return orig.call(this, input, { ...(init || {}), signal: ctl.signal }).finally(() => clearTimeout(t));
  };
  wrapped.__fiTimeout = true; window.fetch = wrapped;
}

export function installGuards({ fetchTimeoutMs = 15000 } = {}) {
  if (installed) return; installed = true;
  ensureCss();
  addEventListener('error', (e) => {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) return;   // resource 404s are handled by their loaders
    if (!e.error && /^Script error\.?$/.test(e.message || '')) { reportError('window', 'cross-origin script error', { quiet: true }); return; }
    reportError('window', e.error || e.message);
  }, true);
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason; const m = String((r && r.message) || r || '');
    // aborted / timed-out fetches are expected when the network is bad: log quietly, no toast
    reportError('promise', r, { quiet: /abort|timed? ?out|failed to fetch|networkerror|load failed/i.test(m) || (r && (r.name === 'AbortError' || r.name === 'TimeoutError')) });
  });
  installFetchTimeout(fetchTimeoutMs);
}

/** error boundary. mountFn(host) returns an optional { destroy }. Returns a controller with destroy() and retry(). */
export function boundary(host, label, mountFn, { onFail } = {}) {
  ensureCss();
  let inst = null, dead = false;
  const ctl = {
    destroy() { dead = true; if (inst && inst.destroy) { try { inst.destroy(); } catch (e) { reportError(label, e, { quiet: true }); } } inst = null; },
    retry() { ctl.destroy(); dead = false; run(); },
    fail(err) { if (dead) return; showFallback(err); },
  };
  function showFallback(err) {
    reportError(label, err, { quiet: true });
    if (inst && inst.destroy) { try { inst.destroy(); } catch (e) {} } inst = null;
    host.innerHTML = '';
    const box = document.createElement('div'); box.className = 'fi-fallback';
    const t = document.createElement('div'); t.textContent = `${label} could not load.`;
    const d = document.createElement('small'); d.textContent = String((err && err.message) || err || '').slice(0, 140);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Retry'; b.onclick = (e) => { e.stopPropagation(); ctl.retry(); };
    box.append(t, d, b); host.appendChild(box);
    if (onFail) { try { onFail(err); } catch (e) {} }
  }
  function run() {
    try { inst = mountFn(host, ctl) || null; if (inst && typeof inst.then === 'function') inst.then((v) => { inst = v || null; }, showFallback); }
    catch (e) { showFallback(e); }
  }
  run();
  return ctl;
}

/** localStorage JSON with shape validation: a corrupt / wrong-typed value is reset to the fallback instead of crashing callers */
export function safeJSON(key, fallback, validate = () => true) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch (e) { return fallback; }
  if (raw == null) return fallback;
  try { const v = JSON.parse(raw); if (validate(v)) return v; } catch (e) {}
  reportError('storage', `reset corrupt saved data "${key}"`, { quiet: true });
  try { localStorage.removeItem(key); } catch (e) {}
  return fallback;
}

/** fetch JSON with timeout + retries (exponential backoff). Throws Error with a readable message. */
export async function fetchJSON(url, { timeoutMs = 8000, retries = 2, init = {} } = {}) {
  let lastErr = null;
  for (let i = 0; i <= retries; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { ...init, signal: ctl.signal });
      if (!r.ok) { const err = new Error(`HTTP ${r.status}`); err.status = r.status; if (r.status < 500 && r.status !== 429) throw Object.assign(err, { final: true }); throw err; }
      return await r.json();
    } catch (e) {
      lastErr = e.name === 'AbortError' ? new Error('timed out') : e;
      if (e.final || i === retries) break;
      await new Promise((res) => setTimeout(res, 400 * 2 ** i));
    } finally { clearTimeout(t); }
  }
  throw lastErr || new Error('request failed');
}
