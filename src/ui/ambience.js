// Ambient soundscape for each island: no music, no audio files. Everything is synthesised with Web Audio:
// wind, leaves, water (brook / pond / surf), birds by day, crickets and frogs at night, rain and thunder from the weather.
// Mute + volume persist under cg.ambience. Starts on the first tap (browsers block sound before a gesture).
const KEY = 'cg.ambience';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

// what each island sounds like
const LOOKS = {
  1: { name: 'Cherry Hill', wind: 0.55, leaves: { amt: 0.35, hp: 2600, lp: 7000 }, water: 'brook', birds: 'song', night: 'crickets', birdRate: [2.5, 7] },
  2: { name: 'Redwood Pond', wind: 0.7, leaves: { amt: 0.25, hp: 1800, lp: 5200 }, water: 'pond', birds: 'forest', night: 'frogs', birdRate: [3, 9] },
  3: { name: 'Lagoon Isles', wind: 0.6, leaves: { amt: 0.5, hp: 3200, lp: 9000 }, water: 'surf', birds: 'tropical', night: 'crickets', birdRate: [3, 8] },
};

function loadSettings() { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { muted: !!s.muted, volume: s.volume == null ? 0.6 : clamp(+s.volume) }; } catch (e) { return { muted: false, volume: 0.6 }; } }
function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

function noiseBuffer(ctx, seconds, kind) {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11; }
      else d[i] = w * 0.5;
    }
    // fade the loop seam
    const f = Math.min(2048, n >> 3); for (let i = 0; i < f; i++) { const k = i / f; d[i] *= k; d[n - 1 - i] *= k; }
  }
  return buf;
}

export function createAmbience({ level = 1, getHours = () => 12, getWeather = () => ({}) } = {}) {
  const look = LOOKS[level] || LOOKS[1];
  let settings = loadSettings(), ctx = null, master = null, layers = null, started = false;
  const listeners = new Set(), emit = (e) => { for (const f of listeners) try { f(e); } catch (x) {} };
  let birdT = 2, nightT = 1, dropT = 3, thunderT = 20, waveT = 0, gust = 0, gustT = 0, gustGoal = 0;

  function loop(buf, { type = 'lowpass', freq = 1000, q = 0.7, type2 = null, freq2 = 0, pan = 0 } = {}) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0; src.start(ctx.currentTime, Math.random() * buf.duration);
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; src.connect(f);
    let out = f; if (type2) { const f2 = ctx.createBiquadFilter(); f2.type = type2; f2.frequency.value = freq2; f.connect(f2); out = f2; }
    const g = ctx.createGain(); g.gain.value = 0; out.connect(g);
    let p = g; if (pan && ctx.createStereoPanner) { const sp = ctx.createStereoPanner(); sp.pan.value = pan; g.connect(sp); p = sp; }
    p.connect(master);
    return { src, f, g };
  }

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);
    const white = noiseBuffer(ctx, 4, 'white'), pink = noiseBuffer(ctx, 6, 'pink'), brown = noiseBuffer(ctx, 8, 'brown');
    layers = {
      wind: loop(brown, { type: 'bandpass', freq: 380, q: 0.6 }),
      leaves: loop(white, { type: 'highpass', freq: look.leaves.hp, q: 0.5, type2: 'lowpass', freq2: look.leaves.lp }),
      rain: loop(pink, { type: 'highpass', freq: 900, q: 0.4, type2: 'lowpass', freq2: 9000 }),
      water: look.water === 'surf' ? loop(brown, { type: 'lowpass', freq: 500, q: 0.4 })
        : look.water === 'pond' ? loop(pink, { type: 'lowpass', freq: 520, q: 0.5 })
        : loop(pink, { type: 'bandpass', freq: 1400, q: 0.5 }),
      foam: look.water === 'surf' ? loop(white, { type: 'highpass', freq: 2200, q: 0.4, type2: 'lowpass', freq2: 7000 }) : null,
    };
    return true;
  }

  function unlock() {
    if (settings.muted) return;
    if (!ctx && !build()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!started) { started = true; master.gain.setTargetAtTime(settings.volume * 0.9, ctx.currentTime, 1.5); emit('start'); }
  }
  const gestures = ['pointerdown', 'keydown', 'touchstart'];
  const onGesture = () => unlock();
  for (const ev of gestures) document.addEventListener(ev, onGesture, { passive: true });
  const onVis = () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else if (!settings.muted) ctx.resume().catch(() => {}); };
  document.addEventListener('visibilitychange', onVis);

  // ---- one-shot voices
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function out(pan) { const g = ctx.createGain(); g.gain.value = 0; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master); return g; }
  function tone(t, f0, f1, dur, amp, pan, type = 'sine', vib = 0) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f0 * 0.04; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    const g = out(pan); o.connect(g); env(g, t, Math.min(0.02, dur * 0.3), amp, dur); o.start(t); o.stop(t + dur + 0.1);
  }
  const BIRDS = {
    song() {   // little trills and chirps (cherry hill)
      const t = ctx.currentTime + 0.05, pan = rnd(-0.8, 0.8), base = rnd(2600, 4200), n = 2 + (Math.random() * 6 | 0), amp = rnd(0.02, 0.05);
      for (let i = 0; i < n; i++) { const tt = t + i * rnd(0.07, 0.13); tone(tt, base * rnd(0.9, 1.25), base * rnd(0.7, 1.4), rnd(0.05, 0.1), amp, pan); }
    },
    forest() { // slow fluty phrases + the odd far woodpecker (redwoods)
      const t = ctx.currentTime + 0.05, pan = rnd(-0.9, 0.9);
      if (Math.random() < 0.18) { const n = 8 + (Math.random() * 8 | 0); for (let i = 0; i < n; i++) tone(t + i * 0.055, 900, 500, 0.025, 0.02, pan, 'triangle'); return; }
      const base = rnd(1500, 2600), amp = rnd(0.02, 0.04), notes = [1, 1.25, 1.5, 1.33, 1.12].slice(0, 3 + (Math.random() * 3 | 0));
      notes.forEach((k, i) => tone(t + i * 0.2, base * k, base * k * rnd(0.97, 1.05), 0.17, amp, pan, 'sine', 7));
    },
    tropical() { // bright whistles, a dove's coo (lagoon)
      const t = ctx.currentTime + 0.05, pan = rnd(-0.9, 0.9);
      if (Math.random() < 0.3) { [0, 0.45, 0.75].forEach((d, i) => tone(t + d, 520, 470, i ? 0.25 : 0.4, 0.035, pan, 'sine', 5)); return; }
      const base = rnd(1800, 3200), amp = rnd(0.025, 0.045), n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) { const up = i % 2 === 0; tone(t + i * 0.22, up ? base : base * 1.6, up ? base * 1.6 : base * 0.9, 0.18, amp, pan); }
    },
  };
  const NIGHT = {
    crickets() {
      const t = ctx.currentTime + 0.05, pan = rnd(-0.9, 0.9), f = rnd(4200, 5200), amp = rnd(0.006, 0.014), chirps = 2 + (Math.random() * 3 | 0);
      for (let c = 0; c < chirps; c++) for (let p = 0; p < 4; p++) tone(t + c * 0.34 + p * 0.035, f, f, 0.018, amp, pan);
    },
    frogs() {
      if (Math.random() < 0.4) return NIGHT.crickets();
      const t = ctx.currentTime + 0.05, pan = rnd(-0.7, 0.7), f = rnd(160, 320), n = 1 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) tone(t + i * 0.42, f * 1.3, f, 0.22, 0.03, pan, 'sawtooth', 28);
    },
  };
  function droplet() {   // a bloop in the brook / pond
    const t = ctx.currentTime + 0.02, f = rnd(600, 1300); tone(t, f, f * rnd(1.6, 2.4), rnd(0.04, 0.08), rnd(0.008, 0.02), rnd(-0.5, 0.5));
  }
  function thunder() {
    const t = ctx.currentTime + 0.05, src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 4, 'brown');
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = out(rnd(-0.4, 0.4));
    src.connect(f); f.connect(g); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6); src.start(t); src.stop(t + 4);
  }

  function splash(k = 1) {   // a Sprout hitting the water: a short burst of bright, falling noise
    if (!ctx || !started || settings.muted || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.01, src = ctx.createBufferSource(); src.buffer = splashBuf || (splashBuf = noiseBuffer(ctx, 1, 'white'));
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.45);
    const g = out(rnd(-0.3, 0.3)); src.connect(f); f.connect(g); env(g, t, 0.01, 0.06 * clamp(k, 0.2, 1.5), 0.5); src.start(t, Math.random() * 0.4); src.stop(t + 0.6);
  }
  let splashBuf = null;
  function set(layer, v, tc = 0.6) { if (layer) layer.g.gain.setTargetAtTime(v, ctx.currentTime, tc); }

  function update(dt) {
    if (!ctx || !started || settings.muted || ctx.state !== 'running') return;
    dt = Math.min(dt, 0.5);
    const h = ((getHours() % 24) + 24) % 24, day = clamp((h - 5.5) / 1.5) * clamp((20.5 - h) / 1.5), night = 1 - day;
    const w = getWeather() || {}, st = w.state || 'clear', inten = clamp(w.intensity == null ? 0.6 : +w.intensity);
    const wet = /rain|drizzle|thunder|sleet/.test(st) ? (st === 'drizzle' ? 0.35 : st === 'heavyrain' || st === 'thunderstorm' ? 1 : 0.65) * (0.5 + 0.5 * inten) : 0;
    const windy = clamp(((+w.windSpeed || 10) - 5) / 40) + (st === 'windy' || st === 'tornado' ? 0.4 : 0);

    // gusts: a slow random walk, so wind and leaves breathe together
    gustT -= dt; if (gustT <= 0) { gustT = rnd(2, 6); gustGoal = Math.random() ** 1.5; }
    gust += (gustGoal - gust) * Math.min(1, dt * 0.5);
    const wv = look.wind * (0.05 + 0.08 * gust + 0.12 * windy);
    set(layers.wind, wv, 0.8); layers.wind.f.frequency.setTargetAtTime(280 + 260 * gust + 200 * windy, ctx.currentTime, 0.8);
    set(layers.leaves, look.leaves.amt * (0.006 + 0.03 * gust * gust + 0.03 * windy), 0.5);
    set(layers.rain, 0.11 * wet, 1.5);

    if (look.water === 'surf') {   // waves: a swell that rises, breaks and drains back over ~8 s
      waveT += dt; const P = 8.5, ph = (waveT % P) / P;
      const swell = ph < 0.45 ? Math.sin(ph / 0.45 * Math.PI / 2) ** 2 : Math.exp(-(ph - 0.45) * 5.5);
      set(layers.water, 0.1 + 0.22 * swell, 0.25); layers.water.f.frequency.setTargetAtTime(300 + 900 * swell, ctx.currentTime, 0.3);
      set(layers.foam, 0.004 + 0.035 * Math.max(0, swell - 0.35), 0.3);
    } else if (look.water === 'pond') {
      waveT += dt; const lap = 0.5 + 0.5 * Math.sin(waveT * 1.3) * Math.sin(waveT * 0.37);
      set(layers.water, 0.025 + 0.035 * lap, 0.4);
    } else {
      waveT += dt; const ripple = 0.5 + 0.5 * Math.sin(waveT * 2.1) * Math.sin(waveT * 0.53);
      set(layers.water, 0.016 + 0.012 * ripple, 0.3); layers.water.f.frequency.setTargetAtTime(1200 + 500 * ripple, ctx.currentTime, 0.2);
    }

    if (look.water !== 'surf') { dropT -= dt; if (dropT <= 0) { dropT = rnd(0.4, 2.2); droplet(); } }
    // birds go quiet in heavy rain and at night; crickets / frogs take over after dusk
    birdT -= dt; if (birdT <= 0) { birdT = rnd(...look.birdRate) / Math.max(0.15, day); if (day > 0.3 && wet < 0.6 && Math.random() < day) BIRDS[look.birds](); }
    nightT -= dt; if (nightT <= 0) { nightT = rnd(0.6, 2.4); if (night > 0.4 && wet < 0.7) NIGHT[look.night](); }
    if (st === 'thunderstorm') { thunderT -= dt; if (thunderT <= 0) { thunderT = rnd(12, 35); thunder(); } }
  }

  function setMuted(m) {
    settings.muted = !!m; saveSettings(settings);
    if (ctx) { if (m) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => { if (settings.muted && ctx) ctx.suspend().catch(() => {}); }, 600); } else { ctx.resume().catch(() => {}); master.gain.setTargetAtTime(settings.volume * 0.9, ctx.currentTime, 0.5); } }
    if (!m) unlock(); emit('mute');
  }
  function setVolume(v) { settings.volume = clamp(+v); saveSettings(settings); if (ctx && !settings.muted) master.gain.setTargetAtTime(settings.volume * 0.9, ctx.currentTime, 0.1); emit('volume'); }

  return {
    level, name: look.name, update, unlock, splash, setMuted, setVolume,
    isMuted: () => settings.muted, getVolume: () => settings.volume,
    get running() { return !!ctx && ctx.state === 'running' && started; },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    state: () => ({ level, muted: settings.muted, volume: settings.volume, running: !!ctx && ctx.state, layers: layers ? Object.fromEntries(Object.entries(layers).filter(([, l]) => l).map(([k, l]) => [k, +l.g.gain.value.toFixed(4)])) : null }),
    dispose() { for (const ev of gestures) document.removeEventListener(ev, onGesture); document.removeEventListener('visibilitychange', onVis); if (ctx) ctx.close().catch(() => {}); ctx = null; },
  };
}

// a small speaker button + volume slider for the menu (same look as the Sprout voice toggle)
export function attachAmbienceToggle(parent, amb) {
  if (!parent) return null;
  const wrap = document.createElement('div'); wrap.className = 'fi-voice-toggle-wrap';
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'fi-voice-toggle';
  const slider = document.createElement('input'); slider.type = 'range'; slider.min = '0'; slider.max = '1'; slider.step = '0.01'; slider.setAttribute('aria-label', 'Ambient sound volume');
  const sync = () => { const m = amb.isMuted(); btn.setAttribute('aria-pressed', m ? 'true' : 'false'); btn.title = m ? 'Ambient sounds muted' : 'Ambient sounds on';
    btn.innerHTML = `<span aria-hidden="true">${m ? '🔇' : '🍃'}</span><span>${m ? 'Ambience off' : 'Ambience'}</span>`; slider.value = String(amb.getVolume()); };
  btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); amb.setMuted(!amb.isMuted()); sync(); };
  slider.oninput = () => amb.setVolume(+slider.value);
  wrap.append(btn, slider); parent.appendChild(wrap); amb.on(sync); sync();
  return { el: wrap, sync };
}
