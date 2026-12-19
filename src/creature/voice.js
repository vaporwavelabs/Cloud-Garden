// Floating Island — Sprout voices.
// Procedural Animal Crossing / Banjo-style babble: short syllable chirps made of
// formant-filtered oscillators, pitch glides, tiny vibrato and soft envelopes.
// No samples, no three.js, no import of creature.js. See VOICE.md for hookup.
//
//   import { createVoiceSystem, voiceFromVariant, attachVoiceToggle } from './creature/voice.js';
//   const voice = createVoiceSystem({ camera });
//   voice.register(creature, voiceFromVariant({ seed: 'moss', vita: 'sun' }));
//   voice.say(creature, 'grow');
//   // every frame: voice.update(dt);

export const STORAGE_KEY = 'fi.sproutVoice';
export const CHAT_DISTANCE = 1.15;          // island units; near enough to chat
export const IDLE_GAP = [20, 60];           // seconds between idle chirps, per Sprout
export const CONVO_GAP = [28, 80];          // seconds between conversations
export const PEAK_CEILING = 10 ** (-3.2 / 20); // ~0.69, a little under -3 dBFS

export const SEEDS = {
  moss:  { name: 'Moss Pod',    pitch: 255, timbre: 0.22, wobble: 0.28, brightness: 0.42, nasality: 0.12, volume: 0.86, formant: 0.96, breath: 0.18 },
  ember: { name: 'Ember Bean',  pitch: 318, timbre: 0.48, wobble: 0.22, brightness: 0.58, nasality: 0.08, volume: 0.9,  formant: 1.02, breath: 0.10 },
  glow:  { name: 'Glowcap',     pitch: 272, timbre: 0.34, wobble: 0.35, brightness: 0.48, nasality: 0.28, volume: 0.84, formant: 0.90, breath: 0.22 },
  pearl: { name: 'Petal Pearl', pitch: 352, timbre: 0.16, wobble: 0.25, brightness: 0.62, nasality: 0.06, volume: 0.82, formant: 1.06, breath: 0.14 },
  frost: { name: 'Frost Nut',   pitch: 228, timbre: 0.20, wobble: 0.16, brightness: 0.55, nasality: 0.04, volume: 0.84, formant: 0.94, breath: 0.08 },
};

export const VITAS = {
  sun:     { name: 'Sunburst', pitch: 1.12, speed: 1.22, wobble: -0.08, brightness: 0.14, timbre: 0.00, volume: 1.04, staccato: 0.08, melodic: 0 },
  moon:    { name: 'Moondew',  pitch: 0.88, speed: 0.72, wobble:  0.18, brightness: -0.16, timbre: -0.06, volume: 0.78, staccato: -0.12, melodic: 0.15 },
  thunder: { name: 'Thunder',  pitch: 0.97, speed: 1.12, wobble:  0.04, brightness: 0.02, timbre: 0.22, volume: 1.0,  staccato: 0.22, melodic: 0 },
  rainbow: { name: 'Rainbow',  pitch: 1.04, speed: 1.00, wobble:  0.06, brightness: 0.10, timbre: 0.04, volume: 0.96, staccato: 0.0,  melodic: 0.85 },
  nimbus:  { name: 'Nimbus',   pitch: 1.06, speed: 0.86, wobble:  0.22, brightness: 0.04, timbre: -0.04, volume: 0.86, staccato: -0.08, melodic: 0.4 },
};

// Same variety names as ui/sprouts.js, so a seed+vita pair always maps to one voice identity.
export const VARIETY_NAMES = {
  moss:  { sun: 'Sunsprig',      moon: 'Moonmoss',   thunder: 'Stormfern',    rainbow: 'Prismoss', nimbus: 'Mistfern' },
  ember: { sun: 'Blazebean',     moon: 'Emberwisp',  thunder: 'Sparkbean',    rainbow: 'Fire Opal', nimbus: 'Smokebean' },
  glow:  { sun: 'Toadstool Tot', moon: 'Lumishroom', thunder: 'Zap Puffball', rainbow: 'Candycap', nimbus: 'Fogcap' },
  pearl: { sun: 'Sunpetal',      moon: 'Moonlily',   thunder: 'Rain Lily',    rainbow: 'Opaline', nimbus: 'Cloudpetal' },
  frost: { sun: 'Slushbud',      moon: 'Aurora Nut', thunder: 'Hailstone',    rainbow: 'Crystalline', nimbus: 'Snowpuff' },
};

export const SEED_ALIASES = {
  moss: 'moss', 'moss pod': 'moss', mosspod: 'moss',
  ember: 'ember', 'ember bean': 'ember', emberbean: 'ember',
  glow: 'glow', glowcap: 'glow',
  pearl: 'pearl', 'petal pearl': 'pearl', petalpearl: 'pearl', petal: 'pearl',
  frost: 'frost', 'frost nut': 'frost', frostnut: 'frost',
};
export const VITA_ALIASES = {
  sun: 'sun', sunburst: 'sun',
  moon: 'moon', moondew: 'moon',
  thunder: 'thunder',
  rainbow: 'rainbow',
  nimbus: 'nimbus', cloud: 'nimbus',
};

// Moods the rest of the app should call. Aliases resolve to a canonical name.
export const MOODS = ['greet', 'happy', 'cheer', 'curious', 'sleepy', 'snore', 'yawn', 'catch', 'sad', 'shiver', 'grow'];
export const MOOD_ALIASES = {
  greet: 'greet', hello: 'greet', hi: 'greet',
  happy: 'happy', cheer: 'cheer',
  curious: 'curious', question: 'curious', ask: 'curious',
  sleepy: 'sleepy', murmur: 'sleepy',
  snore: 'snore',
  yawn: 'yawn', wake: 'yawn',
  catch: 'catch', excited: 'catch',
  sad: 'sad',
  shiver: 'shiver', cold: 'shiver',
  grow: 'grow', pop: 'grow', plant: 'grow',
};

// Clip / task names on creature.getState() → mood. Used by the auto-watcher.
export const CLIP_MOODS = {
  WakeUp: 'yawn',
  SleepDown: 'sleepy',
  SleepLoop: 'snore',
  Catch: 'catch',
  Cheer: 'cheer',
  Shiver: 'shiver',
};

const VOWELS = {
  ah: [700, 1100, 2350],
  eh: [530, 1650, 2450],
  ee: [320, 1880, 2500],
  oh: [540, 860, 2300],
  oo: [330, 780, 2200],
  uh: [600, 1140, 2350],
  ih: [400, 1550, 2420],
  ae: [620, 1500, 2400],
};
const VOWEL_NAMES = Object.keys(VOWELS);
const PENT = [0, 3, 5, 7, 10, 12];

const MOOD_PLAN = {
  greet:   { syl: [2, 4], contour: 'arc',     tempo: 1.00, gap: [0.045, 0.09],  dur: [0.085, 0.14],  amp: 0.72, vowels: ['ah', 'oh', 'uh', 'eh'] },
  happy:   { syl: [3, 5], contour: 'bounce',  tempo: 1.16, gap: [0.03, 0.07],   dur: [0.07, 0.12],   amp: 0.84, vowels: ['eh', 'ah', 'ee', 'ih'] },
  cheer:   { syl: [3, 6], contour: 'bounce',  tempo: 1.22, gap: [0.028, 0.06],  dur: [0.065, 0.115], amp: 0.9,  vowels: ['eh', 'ee', 'ah', 'ih'] },
  curious: { syl: [2, 4], contour: 'rise',    tempo: 0.96, gap: [0.05, 0.1],    dur: [0.08, 0.15],   amp: 0.7,  vowels: ['ih', 'eh', 'uh', 'oh'] },
  sleepy:  { syl: [1, 3], contour: 'fall',    tempo: 0.64, gap: [0.08, 0.16],   dur: [0.12, 0.22],   amp: 0.42, vowels: ['oo', 'oh', 'uh'], dark: 0.35 },
  snore:   { special: 'snore' },
  yawn:    { special: 'yawn' },
  catch:   { syl: [2, 4], contour: 'excite',  tempo: 1.28, gap: [0.025, 0.055], dur: [0.06, 0.11],   amp: 0.92, vowels: ['ah', 'eh', 'ee'] },
  sad:     { syl: [2, 4], contour: 'fall',    tempo: 0.74, gap: [0.07, 0.13],   dur: [0.1, 0.18],    amp: 0.48, vowels: ['oo', 'oh', 'uh', 'ah'], dark: 0.2 },
  shiver:  { special: 'shiver' },
  grow:    { special: 'grow' },
};

const clamp01 = (t) => Math.min(1, Math.max(0, +t || 0));
const clamp = (t, a, b) => Math.min(b, Math.max(a, t));
const lerp = (a, b, t) => a + (b - a) * t;
const dbFromPeak = (p) => (p <= 1e-9 ? -120 : 20 * Math.log10(p));

export function mulberry32(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function normKey(s) {
  return String(s || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}
export function resolveSeed(s) {
  if (s == null) return null;
  const k = normKey(s);
  return SEED_ALIASES[k] || SEED_ALIASES[k.replace(/\s/g, '')] || (SEEDS[k] ? k : null);
}
export function resolveVita(s) {
  if (s == null) return null;
  const k = normKey(s);
  return VITA_ALIASES[k] || VITA_ALIASES[k.replace(/\s/g, '')] || (VITAS[k] ? k : null);
}
export function resolveMood(m) {
  if (m == null) return 'greet';
  return MOOD_ALIASES[normKey(m)] || (MOOD_PLAN[m] ? m : 'greet');
}
export function varietyName(seed, vita) {
  const s = resolveSeed(seed) || 'moss', v = resolveVita(vita) || 'sun';
  return VARIETY_NAMES[s][v];
}
export function varietyId(seed, vita) {
  const s = resolveSeed(seed) || 'moss', v = resolveVita(vita) || 'sun';
  return s + '+' + v;
}

function parseVariant(variant) {
  if (variant == null) return { seed: 'moss', vita: 'sun' };
  if (typeof variant === 'string') {
    const raw = variant.trim();
    const parts = raw.split(/[+/,]|:(?!=)/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) return { seed: resolveSeed(parts[0]) || 'moss', vita: resolveVita(parts[1]) || 'sun' };
    return { seed: resolveSeed(raw) || 'moss', vita: resolveVita(raw) || 'sun' };
  }
  const seed = resolveSeed(variant.seed || variant.seedName || variant.seedKey);
  const vita = resolveVita(variant.vita || variant.packet || variant.packetName || variant.vitaName || variant.vitaKey);
  return {
    seed: seed || null,
    vita: vita || null,
    scale: variant.scale,
    personality: variant.personality || null,
    bodyColor: variant.bodyColor,
    raw: variant,
  };
}

/**
 * Derive a voice personality from a variety.
 * Accepts {seed, vita}, {seedName, packetName}, 'moss+sun', 'Moss Pod+Sunburst',
 * or the planned createCreature variant shape (personality / scale / nocturnal).
 */
export function voiceFromVariant(variant) {
  const p = parseVariant(variant);
  let seed = p.seed, vita = p.vita;
  const pers = p.personality || {};
  if (!seed || !vita) {
    // Fallback from personality flags when the page hasn't passed seed/vita names.
    if (!seed) {
      if (pers.likesHeat) seed = 'ember';
      else if (pers.likesRain) seed = 'glow';
      else if (String(p.bodyColor || '').match(/blue|cyan|ice|frost/i)) seed = 'frost';
      else if (String(p.bodyColor || '').match(/pink|petal|pearl|rose/i)) seed = 'pearl';
      else seed = 'moss';
    }
    if (!vita) {
      if (pers.nocturnal) vita = 'moon';
      else if (pers.likesRain) vita = 'thunder';
      else if (pers.likesHeat) vita = 'sun';
      else vita = 'rainbow';
    }
  }
  const S = SEEDS[seed] || SEEDS.moss;
  const V = VITAS[vita] || VITAS.sun;
  let pitch = S.pitch * V.pitch;
  let speed = V.speed;
  let wobble = clamp(S.wobble + V.wobble, 0.05, 0.55);
  let timbre = clamp(S.timbre + V.timbre, 0.08, 0.75);
  let brightness = clamp(S.brightness + V.brightness, 0.18, 0.8);
  let volume = clamp(S.volume * V.volume, 0.45, 1);
  if (pers.walkSpeed) speed = clamp(speed * (0.7 + 0.5 * pers.walkSpeed), 0.5, 1.6);
  if (p.scale) pitch *= clamp(1 / Math.pow(p.scale, 0.35), 0.82, 1.18);
  if (pers.nocturnal && vita !== 'moon') { pitch *= 0.95; wobble += 0.04; speed *= 0.92; }
  pitch = clamp(pitch, 170, 430);
  return {
    seed, vita,
    id: seed + '+' + vita,
    name: VARIETY_NAMES[seed][vita],
    basePitch: pitch,
    speed,
    timbre,
    wobble,
    brightness,
    nasality: S.nasality,
    volume,
    formant: S.formant,
    breath: S.breath,
    staccato: V.staccato,
    melodic: V.melodic,
    seedName: S.name,
    packetName: V.name,
  };
}

export function listVarieties() {
  const out = [];
  for (const s of Object.keys(SEEDS)) {
    for (const v of Object.keys(VITAS)) out.push(voiceFromVariant({ seed: s, vita: v }));
  }
  return out;
}

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { muted: !!s.muted, volume: s.volume == null ? 0.8 : clamp01(s.volume) };
  } catch (e) {
    return { muted: false, volume: 0.8 };
  }
}
function saveSettings(muted, volume) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ muted: !!muted, volume: clamp01(volume) })); } catch (e) {}
}

function rr(rng, a, b) { return a + (b - a) * rng(); }
function ri(rng, a, b) { return a + (rng() * (b - a + 1) | 0); }
function pick(rng, arr) { return arr[rng() * arr.length | 0]; }

function contourSemis(kind, n, rng, melodic) {
  const out = [];
  const seq = {
    arc:    [0, 2, 3, 0, -1, 1],
    bounce: [0, 3, 1, 4, 2, 5],
    rise:   [0, 1, 2, 3, 6, 8],
    fall:   [2, 0, -1, -3, -5, -6],
    excite: [2, 5, 3, 7, 4, 8],
  }[kind] || [0, 2, 1, 0];
  for (let i = 0; i < n; i++) {
    let s = seq[i] != null ? seq[i] : seq[seq.length - 1] + (i % 2 ? 1 : -1);
    if (melodic > 0.4) {
      const q = PENT.reduce((b, x) => Math.abs(x - ((s % 12) + 12) % 12) < Math.abs(b - ((s % 12) + 12) % 12) ? x : b, PENT[0]);
      s = (s < 0 ? -1 : 1) * q + (s < 0 && q !== 0 ? -0 : 0);
      if (s === 0 && i && rng() > 0.4) s = pick(rng, [3, 5, 7]);
    } else {
      s += rr(rng, -0.4, 0.4);
    }
    out.push(s);
  }
  if (kind === 'rise') out[n - 1] = Math.max(out[n - 1], 5.5 + rr(rng, 0, 1.5));
  return out;
}

function buildPhrase(mood, voice, rng) {
  const m = resolveMood(mood);
  const plan = MOOD_PLAN[m] || MOOD_PLAN.greet;
  const spd = Math.max(0.45, voice.speed || 1);
  if (plan.special === 'snore') return buildSnore(voice, rng);
  if (plan.special === 'yawn') return buildYawn(voice, rng);
  if (plan.special === 'shiver') return buildShiver(voice, rng);
  if (plan.special === 'grow') return buildGrow(voice, rng);

  const n = ri(rng, plan.syl[0], plan.syl[1]);
  const semis = contourSemis(plan.contour, n, rng, voice.melodic || 0);
  const syl = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const stacc = clamp01(0.5 + (voice.staccato || 0));
    let dur = rr(rng, plan.dur[0], plan.dur[1]) / spd;
    if (i === n - 1) dur *= 1.22;                  // phrase-final lengthening
    if (i === 0 && n > 2) dur *= 0.95;
    dur *= lerp(1, 0.82, Math.max(0, voice.staccato || 0));
    let gap = rr(rng, plan.gap[0], plan.gap[1]) / spd;
    if (stacc > 0.6) gap *= 1.1;
    const hz0 = clamp(voice.basePitch * (2 ** (semis[i] / 12)), 140, 620);
    const next = i < n - 1 ? voice.basePitch * (2 ** (semis[i + 1] / 12)) : hz0 * (plan.contour === 'rise' ? 1.08 : 0.96);
    const glide = plan.contour === 'rise' && i === n - 1 ? 0.7 : 0.35;
    const endHz = clamp(lerp(hz0, next, glide * 0.6) * (plan.contour === 'rise' && i === n - 1 ? 1.12 : 1), 140, 680);
    const amp = plan.amp * voice.volume * (i % 2 === 1 ? 1.05 : 0.95) * rr(rng, 0.92, 1.05);
    syl.push({
      kind: 'syl', t, dur, gap, startHz: hz0, endHz,
      vowel: pick(rng, plan.vowels),
      amp: amp * 0.48,
      cons: rng() < 0.55 + (voice.breath || 0) * 0.3,
      tremolo: 0,
      noise: (voice.breath || 0) * 0.08,
      dark: plan.dark || 0,
    });
    t += dur + gap;
  }
  return { mood: m, syllables: syl, duration: t + 0.04 };
}

function buildYawn(voice, rng) {
  const dur = rr(rng, 0.55, 0.85) / Math.max(0.7, Math.min(1, voice.speed));
  const p = voice.basePitch;
  return {
    mood: 'yawn',
    syllables: [{
      kind: 'yawn', t: 0, dur, gap: 0,
      startHz: p * 0.85, midHz: p * 1.18, endHz: p * 0.7,
      vowel: 'ah', amp: 0.24 * voice.volume, cons: false, tremolo: 0, noise: 0.22, dark: 0.15,
    }],
    duration: dur + 0.08,
  };
}

function buildSnore(voice, rng) {
  const n = rng() < 0.35 ? 1 : 2;
  const syl = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const dur = rr(rng, 0.28, 0.48);
    syl.push({
      kind: 'snore', t, dur, gap: rr(rng, 0.12, 0.28),
      startHz: clamp(voice.basePitch * 0.42, 90, 180),
      endHz: clamp(voice.basePitch * 0.36, 80, 160),
      vowel: 'oo', amp: 0.18 * voice.volume, cons: false, tremolo: 10, noise: 0.35, dark: 0.45,
    });
    t += syl[i].dur + syl[i].gap;
  }
  return { mood: 'snore', syllables: syl, duration: t + 0.06 };
}

function buildShiver(voice, rng) {
  const n = ri(rng, 3, 5);
  const syl = [];
  let t = 0;
  const p = voice.basePitch * 1.06;
  for (let i = 0; i < n; i++) {
    const dur = rr(rng, 0.045, 0.08);
    const gap = rr(rng, 0.02, 0.045);
    const s = 1.5 - i * 1.15;
    syl.push({
      kind: 'syl', t, dur, gap,
      startHz: clamp(p * (2 ** (s / 12)), 160, 560),
      endHz: clamp(p * (2 ** ((s - 0.8) / 12)), 150, 540),
      vowel: pick(rng, ['ih', 'eh', 'uh']),
      amp: 0.26 * voice.volume * (1 - i * 0.08),
      cons: i === 0, tremolo: 14, noise: 0.06, dark: 0.08,
    });
    t += dur + gap;
  }
  return { mood: 'shiver', syllables: syl, duration: t + 0.04 };
}

function buildGrow(voice, rng) {
  const hello = buildPhrase('greet', voice, rng);
  // Keep the hello short: at most 3 syllables after the pop.
  const kept = hello.syllables.slice(0, Math.min(3, hello.syllables.length));
  const popDur = 0.09;
  const puffDur = 0.055;
  const pause = 0.07;
  const syl = [
    { kind: 'puff', t: 0, dur: puffDur, gap: 0.01, startHz: 400, endHz: 180, vowel: 'ah', amp: 0.16 * voice.volume, cons: false, tremolo: 0, noise: 1, dark: 0.2 },
    { kind: 'pop', t: puffDur, dur: popDur, gap: pause, startHz: clamp(voice.basePitch * 1.6, 280, 640), endHz: voice.basePitch * 0.95, vowel: 'oh', amp: 0.3 * voice.volume, cons: false, tremolo: 0, noise: 0.05, dark: 0 },
  ];
  let t = puffDur + popDur + pause;
  for (const s of kept) {
    syl.push({ ...s, t });
    t += s.dur + s.gap;
  }
  return { mood: 'grow', syllables: syl, duration: t + 0.04 };
}

function makeNoiseBuffer(ctx, seconds = 1) {
  const n = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function connectFormants(ctx, src, dest, vowel, voice, dark, t0, dur) {
  const form = VOWELS[vowel] || VOWELS.ah;
  const shift = (voice.formant || 1) * (1 - 0.12 * (dark || 0));
  const gains = [0.55, 0.38 * (1 + (voice.nasality || 0)), 0.12];
  const q = [6.2, 7.4 + (voice.nasality || 0) * 3, 5];
  const merge = ctx.createGain();
  merge.gain.value = 1;
  merge.connect(dest);
  const nodes = [merge];
  for (let i = 0; i < 3; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = clamp(form[i] * shift, 180, 3200);
    bp.Q.value = q[i];
    const g = ctx.createGain();
    g.gain.value = gains[i];
    src.connect(bp); bp.connect(g); g.connect(merge);
    nodes.push(bp, g);
  }
  return nodes;
}

function envGain(ctx, t0, dur, amp, { a = 0.012, r = 0.05, shape = 'syl' } = {}) {
  const g = ctx.createGain();
  const atk = Math.min(a, dur * 0.35);
  const rel = Math.min(r, Math.max(0.025, dur * 0.4));
  const hold = Math.max(0, dur - atk - rel * 0.5);
  const peak = Math.max(0.0001, amp);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
  if (shape === 'yawn') {
    g.gain.exponentialRampToValueAtTime(peak * 0.85, t0 + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(peak * 0.55, t0 + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);
  } else if (shape === 'pop') {
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.04);
  } else {
    if (hold > 0) g.gain.setValueAtTime(peak, t0 + atk + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);
  }
  return { gain: g, end: t0 + dur + rel + 0.02 };
}

function scheduleSyllable(ctx, dest, noiseBuf, voice, syl, tAbs, nodesOut) {
  const t0 = tAbs + syl.t;
  const dur = syl.dur;
  const endT = t0 + dur + 0.08;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  const bright = clamp((voice.brightness || 0.5) * (1 - 0.55 * (syl.dark || 0)), 0.15, 0.85);
  lp.frequency.value = lerp(1800, 4300, bright);
  lp.Q.value = 0.7;

  const { gain: amp, end } = envGain(ctx, t0, dur, syl.amp, {
    a: syl.kind === 'pop' ? 0.004 : syl.kind === 'yawn' ? 0.06 : syl.kind === 'snore' ? 0.05 : 0.01,
    r: syl.kind === 'yawn' ? 0.12 : syl.kind === 'pop' ? 0.05 : 0.05,
    shape: syl.kind === 'yawn' ? 'yawn' : syl.kind === 'pop' ? 'pop' : 'syl',
  });
  const formIn = ctx.createGain();
  formIn.gain.value = 1;
  const formNodes = (syl.kind === 'puff') ? [] : connectFormants(ctx, formIn, lp, syl.vowel, voice, syl.dark || 0, t0, dur);
  lp.connect(amp);
  amp.connect(dest);

  const stopAt = end + 0.02;
  const kill = [];

  if (syl.kind !== 'puff') {
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    const oscB = ctx.createOscillator();
    oscB.type = voice.timbre > 0.4 ? 'sawtooth' : 'sine';
    const mixA = ctx.createGain(); mixA.gain.value = 0.72;
    const mixB = ctx.createGain(); mixB.gain.value = 0.18 + (voice.timbre || 0) * 0.45;
    const toneLp = ctx.createBiquadFilter();
    toneLp.type = 'lowpass';
    toneLp.frequency.value = lerp(2200, 5200, voice.timbre || 0);
    oscA.connect(mixA); oscB.connect(mixB); mixA.connect(toneLp); mixB.connect(toneLp); toneLp.connect(formIn);

    const setPitch = (osc) => {
      osc.frequency.setValueAtTime(syl.startHz, t0);
      if (syl.kind === 'yawn') {
        const mid = syl.midHz || syl.startHz * 1.15;
        osc.frequency.linearRampToValueAtTime(mid, t0 + dur * 0.4);
        osc.frequency.linearRampToValueAtTime(syl.endHz, t0 + dur);
      } else {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, syl.endHz), t0 + dur);
      }
    };
    setPitch(oscA); setPitch(oscB);
    if (syl.kind !== 'pop') {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = syl.tremolo > 0 ? syl.tremolo : lerp(4.6, 6.4, voice.wobble || 0);
      const lfoG = ctx.createGain();
      const cents = syl.tremolo > 0 ? 18 : 8 + (voice.wobble || 0) * 36;
      lfoG.gain.value = syl.startHz * (2 ** (cents / 1200) - 1);
      lfo.connect(lfoG); lfoG.connect(oscA.frequency); lfoG.connect(oscB.frequency);
      lfo.start(t0); lfo.stop(stopAt);
      kill.push(lfo, lfoG);
    }
    oscA.start(t0); oscB.start(t0); oscA.stop(stopAt); oscB.stop(stopAt);
    kill.push(oscA, oscB, mixA, mixB, toneLp);
  }

  if (syl.cons || syl.noise > 0.02 || syl.kind === 'puff' || syl.kind === 'snore') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = syl.kind === 'puff' ? 'bandpass' : syl.kind === 'snore' ? 'lowpass' : 'bandpass';
    bp.frequency.value = syl.kind === 'puff' ? 700 : syl.kind === 'snore' ? 900 : 1800;
    bp.Q.value = syl.kind === 'puff' ? 1.2 : 1.4;
    const ng = ctx.createGain();
    const nAmp = syl.kind === 'puff' ? syl.amp * 1.4
      : syl.kind === 'snore' ? syl.amp * 1.6
      : syl.amp * (0.28 + (syl.noise || 0) + (syl.cons ? 0.35 : 0));
    const nAtk = syl.cons && syl.kind === 'syl' ? 0.004 : 0.02;
    const nDur = syl.cons && syl.kind === 'syl' ? Math.min(0.028, dur * 0.35) : dur;
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.exponentialRampToValueAtTime(Math.max(0.0001, nAmp), t0 + nAtk);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + nDur + (syl.kind === 'puff' ? 0.03 : 0.04));
    src.connect(bp); bp.connect(ng);
    if (syl.kind === 'puff' || syl.kind === 'snore') ng.connect(amp);
    else ng.connect(formIn);
    src.start(t0); src.stop(stopAt);
    kill.push(src, bp, ng);
  }

  if (syl.tremolo > 0 && syl.kind === 'syl') {
    const trem = ctx.createOscillator();
    trem.type = 'sine';
    trem.frequency.value = syl.tremolo;
    const tg = ctx.createGain();
    tg.gain.value = syl.amp * 0.35;
    trem.connect(tg); tg.connect(amp.gain);
    trem.start(t0); trem.stop(stopAt);
    kill.push(trem, tg);
  }

  const all = [...kill, lp, amp, formIn, ...formNodes];
  for (const n of all) nodesOut.push(n);
  const lastOsc = kill.find((n) => n && typeof n.stop === 'function' && 'frequency' in n);
  if (lastOsc) {
    lastOsc.onended = () => { for (const n of all) { try { n.disconnect(); } catch (e) {} } };
  }
  return Math.max(end, endT);
}

function buildMaster(ctx, { destination = ctx.destination, volume = 0.8 } = {}) {
  const input = ctx.createGain();
  input.gain.value = 1.15;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.08;
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -6;
  limit.knee.value = 0.5;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.05;
  const ceil = ctx.createWaveShaper();
  ceil.curve = makeCeilingCurve(PEAK_CEILING);
  ceil.oversample = '2x';
  const master = ctx.createGain();
  master.gain.value = clamp01(volume) * 0.85;
  const outLp = ctx.createBiquadFilter();
  outLp.type = 'lowpass';
  outLp.frequency.value = 4800;
  outLp.Q.value = 0.5;
  input.connect(comp); comp.connect(limit); limit.connect(ceil); ceil.connect(outLp); outLp.connect(master); master.connect(destination);
  return { input, master, comp, limit, ceil, outLp };
}

function makeCeilingCurve(peak, n = 2048) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    const a = Math.abs(x);
    const y = a < peak * 0.85 ? a : peak - (peak - peak * 0.85) * Math.exp(-(a - peak * 0.85) / (peak * 0.25));
    c[i] = Math.sign(x) * Math.min(peak, y);
  }
  return c;
}

function schedulePhrase(ctx, dest, noiseBuf, voice, phrase, when, nodesOut) {
  let end = when;
  for (const syl of phrase.syllables) {
    const e = scheduleSyllable(ctx, dest, noiseBuf, voice, syl, when, nodesOut);
    if (e > end) end = e;
  }
  return end;
}

function measureBuffer(buffer) {
  let peak = 0, clipped = false;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      if (a >= 0.999) clipped = true;
    }
  }
  return { peak, peakDb: dbFromPeak(peak), clipped };
}

/**
 * Render one utterance through the same graph, offline. Used for samples and level checks.
 * Returns { buffer, peak, peakDb, clipped, duration, mood, voice }.
 */
export async function renderUtterance(mood, voiceParams, opts = {}) {
  const Offline = (typeof OfflineAudioContext === 'function' && OfflineAudioContext)
    || (typeof webkitOfflineAudioContext === 'function' && webkitOfflineAudioContext);
  if (!Offline) throw new Error('OfflineAudioContext is not available');
  const voice = (voiceParams && voiceParams.basePitch) ? voiceParams : voiceFromVariant(voiceParams);
  const rng = mulberry32(opts.seed == null ? 1 : opts.seed);
  const phrase = buildPhrase(mood, voice, rng);
  const sr = opts.sampleRate || 48000;
  const pad = 0.12;
  const length = Math.max(1, Math.ceil((phrase.duration + pad + 0.05) * sr));
  const ctx = new Offline(2, length, sr);
  const master = buildMaster(ctx, { volume: 1 });
  const noiseBuf = makeNoiseBuffer(ctx, 1.2);
  const nodes = [];
  schedulePhrase(ctx, master.input, noiseBuf, voice, phrase, 0.04, nodes);
  const buffer = await ctx.startRendering();
  for (const n of nodes) { try { n.disconnect(); } catch (e) {} }
  const m = measureBuffer(buffer);
  return { buffer, duration: phrase.duration, mood: phrase.mood, voice, ...m };
}

/** Encode an AudioBuffer as a 16-bit stereo (or mono) WAV ArrayBuffer. */
export function audioBufferToWav(buffer) {
  const numChan = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const n = buffer.length;
  const bytesPer = 2;
  const block = numChan * bytesPer;
  const dataSize = n * block;
  const ab = new ArrayBuffer(44 + dataSize);
  const v = new DataView(ab);
  const w = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + dataSize, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, numChan, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * block, true);
  v.setUint16(32, block, true); v.setUint16(36, 8 * bytesPer, true);
  w(36, 'data'); v.setUint32(40, dataSize, true);
  const chans = [];
  for (let c = 0; c < numChan; c++) chans.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < numChan; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return ab;
}

function wavToBase64(ab) {
  const u = new Uint8Array(ab);
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < u.length; i += step) s += String.fromCharCode.apply(null, u.subarray(i, i + step));
  return btoa(s);
}

function getPos(creatureLike) {
  const root = creatureLike && creatureLike.root;
  if (root && root.matrixWorld && root.matrixWorld.elements) {   // world position straight from the matrix (no THREE.Vector3 needed)
    if (typeof root.updateWorldMatrix === 'function') root.updateWorldMatrix(true, false);
    const e = root.matrixWorld.elements;
    return { x: e[12], y: e[13], z: e[14], world: true };
  }
  const s = creatureLike && (typeof creatureLike.getState === 'function' ? creatureLike.getState() : (creatureLike.position || creatureLike));
  if (!s) return { x: 0, y: 0, z: 0, world: false };
  return { x: +s.x || 0, y: +s.y || 0, z: +s.z || 0, world: false };
}

function projectPan(camera, pos) {
  if (!camera || !camera.projectionMatrix || !camera.matrixWorldInverse) return 0;
  try {
    if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld();
    const e = camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix.elements;
    const x = pos.x, y = pos.y, z = pos.z;
    const x1 = e[0] * x + e[4] * y + e[8] * z + e[12];
    const y1 = e[1] * x + e[5] * y + e[9] * z + e[13];
    const z1 = e[2] * x + e[6] * y + e[10] * z + e[14];
    const w1 = e[3] * x + e[7] * y + e[11] * z + e[15];
    const x2 = p[0] * x1 + p[4] * y1 + p[8] * z1 + p[12] * w1;
    const w2 = p[3] * x1 + p[7] * y1 + p[11] * z1 + p[15] * w1;
    if (Math.abs(w2) < 1e-5) return 0;
    return clamp(x2 / w2, -1, 1) * 0.85;
  } catch (err) {
    return 0;
  }
}

function camDistance(camera, pos) {
  if (!camera || !camera.position) return 0;
  const c = camera.position;
  const dx = (c.x || 0) - pos.x, dy = (c.y || 0) - pos.y, dz = (c.z || 0) - pos.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function localDistance(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  return Math.hypot(dx, dz);
}

/**
 * Create the shared Sprout voice system. AudioContext is created and resumed
 * only after the first user gesture. Silent (context suspended) when the tab is
 * hidden. Zero graph work when muted or before unlock.
 */
export function createVoiceSystem(opts = {}) {
  const settings = loadSettings();
  let muted = settings.muted;
  let volume = settings.volume;
  let camera = opts.camera || null;
  const listeners = [];
  const speakers = new Map();
  let ctx = null, master = null, noiseBuf = null, analyser = null;
  let unlocked = false, disposed = false, simTime = 0;
  let floorUntil = 0, convoUntil = 0, dirtyTimer = 0;
  let liveNodes = [];
  const AC = (typeof AudioContext === 'function' && AudioContext)
    || (typeof webkitAudioContext === 'function' && webkitAudioContext);
  const pendingGestures = [];

  const emit = (ev, detail) => {
    for (const fn of listeners) try { fn(ev, detail); } catch (e) { console.warn(e); }
  };

  function persist() { saveSettings(muted, volume); }

  function ensureCtx() {
    if (disposed || !AC || ctx) return ctx;
    ctx = new AC();
    master = buildMaster(ctx, { volume });
    noiseBuf = makeNoiseBuffer(ctx, 1.4);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    master.master.connect(analyser);
    return ctx;
  }

  function stopLive() {
    for (const n of liveNodes) {
      try { if (typeof n.stop === 'function') n.stop(); } catch (e) {}
      try { n.disconnect(); } catch (e) {}
    }
    liveNodes = [];
    for (const sp of speakers.values()) {
      sp.speakingUntil = 0;
      if (sp.gain) { try { sp.gain.gain.setValueAtTime(0, ctx ? ctx.currentTime : 0); } catch (e) {} }
    }
  }

  function suspendIfIdle() {
    if (!ctx) return;
    if (muted || (typeof document !== 'undefined' && document.hidden)) {
      if (ctx.state !== 'closed' && ctx.state !== 'suspended') ctx.suspend().catch(() => {});
    }
  }

  function resumeIfNeeded() {
    if (!ctx || muted || disposed) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function unlock() {
    if (disposed) return Promise.resolve(false);
    unlocked = true;
    if (muted) return Promise.resolve(false);
    ensureCtx();
    resumeIfNeeded();
    return ctx ? ctx.resume().then(() => true).catch(() => false) : Promise.resolve(false);
  }

  function speakerBus(sp) {
    if (!ctx || !master) return null;
    if (sp.gain) return sp.gain;
    const g = ctx.createGain();
    g.gain.value = 1;
    const pan = (ctx.createStereoPanner && ctx.createStereoPanner()) || null;
    if (pan) { g.connect(pan); pan.connect(master.input); sp.panner = pan; }
    else g.connect(master.input);
    sp.gain = g;
    return g;
  }

  function applySpatial(sp) {
    if (!sp.gain) return;
    const pos = getPos(sp.ref);
    let g = 1, p = 0;
    if (camera) {
      const d = camDistance(camera, pos);
      const att = clamp01(1 - (Math.max(0, d - 2.2) / 12));
      g = att * att;
      p = projectPan(camera, pos);
    }
    const t = ctx ? ctx.currentTime : 0;
    try { sp.gain.gain.setTargetAtTime(g, t, 0.05); } catch (e) { sp.gain.gain.value = g; }
    if (sp.panner) {
      try { sp.panner.pan.setTargetAtTime(p, t, 0.05); } catch (e) { sp.panner.pan.value = p; }
    }
  }

  function playOn(sp, mood, { force = false, seed } = {}) {
    if (disposed || muted || !unlocked) return 0;
    if (typeof document !== 'undefined' && document.hidden) return 0;
    ensureCtx();
    resumeIfNeeded();
    if (!ctx || !master) return 0;
    const now = ctx.currentTime;
    if (!force && sp.speakingUntil > now + 0.05) return 0;
    const rng = mulberry32(seed == null ? ((Math.random() * 0x7fffffff) | 0) : seed);
    const phrase = buildPhrase(mood, sp.voice, rng);
    const dest = speakerBus(sp);
    applySpatial(sp);
    const nodes = [];
    const end = schedulePhrase(ctx, dest, noiseBuf, sp.voice, phrase, now, nodes);
    liveNodes.push(...nodes);
    sp.speakingUntil = end;
    sp.lastSaid = simTime;
    sp.nextIdle = simTime + rr(mulberry32((simTime * 1e3) | 0), IDLE_GAP[0], IDLE_GAP[1]);
    floorUntil = Math.max(floorUntil, simTime + phrase.duration + 0.05);
    emit('say', { creature: sp.ref, mood: phrase.mood, duration: phrase.duration, name: sp.voice.name, id: sp.voice.id });
    return phrase.duration;
  }

  function clipOf(ref) {
    if (!ref || typeof ref.getState !== 'function') return null;
    try {
      const s = ref.getState();
      return s && (s.clip || s.task || null);
    } catch (e) { return null; }
  }
  function stateOf(ref) {
    if (!ref || typeof ref.getState !== 'function') return null;
    try { return ref.getState(); } catch (e) { return null; }
  }

  function watchClip(sp) {
    if (sp.auto === false) return;
    const clip = clipOf(sp.ref);
    if (clip === sp.lastClip) {
      if (clip === 'SleepLoop' && simTime >= sp.nextSnore && simTime >= floorUntil) {
        playOn(sp, 'snore');
        sp.nextSnore = simTime + rr(Math.random, 14, 24);
      }
      return;
    }
    const prev = sp.lastClip;
    sp.lastClip = clip;
    const mood = CLIP_MOODS[clip];
    if (!mood) return;
    if (mood === 'snore') {
      sp.nextSnore = simTime + 4 + Math.random() * 4;
      return;
    }
    if (mood === 'shiver' && prev === 'Shiver') return;
    playOn(sp, mood);
  }

  function maybeIdleAndConvo(dt) {
    if (!unlocked || muted || !ctx) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const list = [...speakers.values()].filter((sp) => !sp.muted);
    if (!list.length) return;

    if (simTime >= convoUntil && simTime >= floorUntil && list.length >= 2) {
      const pairs = [];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = localDistance(getPos(list[i].ref), getPos(list[j].ref));
          if (d <= (opts.chatDistance || CHAT_DISTANCE)) pairs.push([list[i], list[j], d]);
        }
      }
      if (pairs.length) {
        pairs.sort((a, b) => a[2] - b[2]);
        const [a, b] = pairs[0];
        // Sparse: even when they are standing together, most checks do nothing.
        if (Math.random() < 0.22 + 0.1 * Math.min(2, list.length - 2)) {
          startConversation([a, b, list.find((s) => s !== a && s !== b)].filter(Boolean), { force: true });
          return;
        }
        convoUntil = simTime + 12 + Math.random() * 16;
      }
    }

    for (const sp of list) {
      if (simTime < sp.nextIdle || simTime < floorUntil) continue;
      const st = stateOf(sp.ref);
      if (st && (st.clip === 'SleepLoop' || st.clip === 'SleepDown' || st.task === 'sleep' || st.behavior === 'sleep')) {
        sp.nextIdle = simTime + 8;
        continue;
      }
      let mood = 'curious';
      const r = Math.random();
      if (st && st.night) mood = r < 0.5 ? 'sleepy' : 'curious';
      else if (r < 0.3) mood = 'greet';
      else if (r < 0.6) mood = 'curious';
      else if (r < 0.85) mood = 'happy';
      else mood = 'sleepy';
      playOn(sp, mood);
    }
  }

  function startConversation(list, { force = false } = {}) {
    const who = (list || [...speakers.values()]).filter(Boolean);
    if (who.length < 2) return false;
    if (!force && (simTime < convoUntil || muted || !unlocked)) return false;
    if (!force && typeof document !== 'undefined' && document.hidden) return false;
    unlock();
    const turns = 2 + (Math.random() * (who.length >= 3 ? 3 : 2) | 0);
    let t = 0;
    const moods = ['greet', 'curious', 'happy', 'curious', 'happy', 'greet'];
    for (let i = 0; i < turns; i++) {
      const sp = who[i % who.length];
      const mood = moods[i];
      const delay = t;
      const handle = setTimeout(() => {
        if (disposed || muted) return;
        const dur = playOn(sp, mood, { force: true });
        emit('turn', { creature: sp.ref, mood, name: sp.voice.name, index: i });
        if (!dur) return;
      }, delay * 1000);
      pendingGestures.push(handle);
      t += (mood === 'curious' ? 0.85 : 0.7) / Math.max(0.6, sp.voice.speed) + 0.35 + Math.random() * 0.3;
    }
    convoUntil = simTime + t + rr(() => Math.random(), CONVO_GAP[0], CONVO_GAP[1]);
    floorUntil = simTime + t + 0.1;
    emit('conversation', { count: who.length, turns, duration: t });
    return true;
  }

  function onGesture() { if (!muted) unlock(); }
  const gestureEvents = ['pointerdown', 'keydown', 'touchstart', 'click'];
  if (typeof document !== 'undefined') {
    for (const ev of gestureEvents) document.addEventListener(ev, onGesture, { passive: true });
    const onVis = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopLive();
        suspendIfIdle();
      } else if (unlocked && !muted) {
        resumeIfNeeded();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    pendingGestures._vis = onVis;
  }

  function register(creatureLike, voiceParams, regOpts = {}) {
    if (!creatureLike) return null;
    const voice = (voiceParams && voiceParams.basePitch) ? { ...voiceParams } : voiceFromVariant(voiceParams);
    let sp = speakers.get(creatureLike);
    if (!sp) {
      if (speakers.size === 0) convoUntil = Math.max(convoUntil, simTime + 18);
      sp = {
        ref: creatureLike,
        voice,
        lastSaid: -1e9,
        lastClip: clipOf(creatureLike),
        nextIdle: simTime + rr(() => Math.random(), IDLE_GAP[0], IDLE_GAP[1]),
        nextSnore: simTime + 99,
        speakingUntil: 0,
        auto: regOpts.auto !== false,
        muted: false,
        gain: null,
        panner: null,
      };
      speakers.set(creatureLike, sp);
    } else {
      sp.voice = voice;
      if (regOpts.auto != null) sp.auto = !!regOpts.auto;
    }
    if (regOpts.greet) playOn(sp, 'greet');
    emit('register', { creature: creatureLike, voice });
    return sp.voice;
  }

  function unregister(creatureLike) {
    const sp = speakers.get(creatureLike);
    if (!sp) return;
    if (sp.gain) { try { sp.gain.disconnect(); } catch (e) {} }
    if (sp.panner) { try { sp.panner.disconnect(); } catch (e) {} }
    speakers.delete(creatureLike);
    emit('unregister', { creature: creatureLike });
  }

  function findSpeaker(creatureLike) {
    if (speakers.has(creatureLike)) return speakers.get(creatureLike);
    if (!creatureLike) return null;
    for (const [ref, sp] of speakers) {
      if (ref === creatureLike || ref.root === creatureLike || ref.id === creatureLike || sp.voice.id === creatureLike || sp.voice.name === creatureLike) return sp;
    }
    return null;
  }

  const api = {
    get context() { return ctx; },
    get analyser() { return analyser; },
    get unlocked() { return unlocked; },
    setCamera(cam) { camera = cam || null; },
    unlock,
    setMuted(m) {
      const next = !!m;
      if (next === muted) { persist(); emit('mute', { muted, volume }); return muted; }
      muted = next;
      persist();
      if (muted) { stopLive(); suspendIfIdle(); }
      else if (unlocked) { ensureCtx(); resumeIfNeeded(); }
      emit('mute', { muted, volume });
      return muted;
    },
    isMuted() { return muted; },
    setVolume(v) {
      volume = clamp01(v);
      persist();
      if (master) {
        const t = ctx ? ctx.currentTime : 0;
        try { master.master.gain.setTargetAtTime(volume * 0.85, t, 0.04); }
        catch (e) { master.master.gain.value = volume * 0.85; }
      }
      emit('volume', { muted, volume });
      return volume;
    },
    getVolume() { return volume; },
    register,
    unregister,
    say(creatureLike, mood, sayOpts) {
      if (muted) return 0;
      // A click that calls say() is a user gesture — unlock on this stack.
      if (!unlocked) unlock();
      let sp = findSpeaker(creatureLike);
      if (!sp) {
        register(creatureLike || { getState: () => ({ x: 0, y: 0, z: 0 }) }, (sayOpts && sayOpts.voice) || voiceFromVariant(creatureLike));
        sp = findSpeaker(creatureLike) || [...speakers.values()].slice(-1)[0];
      }
      if (!sp) return 0;
      return playOn(sp, resolveMood(mood), sayOpts || {});
    },
    preview(mood, voiceParams, sayOpts) {
      const dummy = api._previewDummy || (api._previewDummy = { getState: () => ({ x: 0, y: 0, z: 0 }) });
      register(dummy, voiceParams || voiceFromVariant({ seed: 'moss', vita: 'sun' }), { auto: false });
      return api.say(dummy, mood, sayOpts);
    },
    startConversation(creatures, convoOpts) {
      const list = creatures && creatures.length
        ? creatures.map(findSpeaker).filter(Boolean)
        : [...speakers.values()];
      return startConversation(list, { force: true, ...(convoOpts || {}) });
    },
    update(dt) {
      if (disposed || muted) return;
      const step = Math.min(0.1, Math.max(0, dt || 0));
      simTime += step;
      if (!unlocked) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      dirtyTimer += step;
      for (const sp of speakers.values()) {
        watchClip(sp);
        if (sp.gain && camera) applySpatial(sp);
      }
      maybeIdleAndConvo(step);
    },
    on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    speakers() { return [...speakers.values()].map((sp) => ({ voice: sp.voice, ref: sp.ref, speaking: ctx ? sp.speakingUntil > ctx.currentTime : false })); },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopLive();
      if (typeof document !== 'undefined') {
        for (const ev of gestureEvents) document.removeEventListener(ev, onGesture);
        if (pendingGestures._vis) document.removeEventListener('visibilitychange', pendingGestures._vis);
      }
      for (const h of pendingGestures) { try { clearTimeout(h); } catch (e) {} }
      for (const sp of speakers.values()) {
        if (sp.gain) { try { sp.gain.disconnect(); } catch (e) {} }
        if (sp.panner) { try { sp.panner.disconnect(); } catch (e) {} }
      }
      speakers.clear();
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
      ctx = null; master = null; analyser = null;
    },
  };
  return api;
}

const TOGGLE_CSS = `
.fi-voice-toggle{appearance:none;border:0;background:#fff9;color:#3b2b4a;border-radius:999px;padding:6px 10px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;font:13px/1 system-ui,sans-serif;box-shadow:0 1px 2px #0002}
.fi-voice-toggle:hover{background:#fffd}
.fi-voice-toggle[aria-pressed="true"]{opacity:.7}
.fi-voice-toggle svg{width:18px;height:18px;display:block;fill:currentColor}
.fi-voice-toggle-wrap{display:inline-flex;align-items:center;gap:8px}
.fi-voice-toggle-wrap input[type=range]{width:80px;accent-color:#5a8f4a}
`;

function speakerSvg(muted) {
  if (muted) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.2L12 19V5L7.2 9.5H4z"/><path d="M16.2 9.2l-1.4 1.4 2.1 2.1-2.1 2.1 1.4 1.4 2.1-2.1 2.1 2.1 1.4-1.4-2.1-2.1 2.1-2.1-1.4-1.4-2.1 2.1-2.1-2.1z"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.2L12 19V5L7.2 9.5H4z"/><path d="M15.2 8.4a4.8 4.8 0 0 1 0 7.2l1.1 1.3a6.6 6.6 0 0 0 0-9.8l-1.1 1.3z"/><path d="M17.6 6a8.2 8.2 0 0 1 0 12l1.15 1.25a9.9 9.9 0 0 0 0-14.5L17.6 6z"/></svg>';
}

function ensureToggleCss() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('fi-voice-toggle-css')) return;
  const el = document.createElement('style');
  el.id = 'fi-voice-toggle-css';
  el.textContent = TOGGLE_CSS;
  document.head.appendChild(el);
}

/** Tiny speaker-icon mute button (and optional volume slider) for App Bot's menu. */
export function createVoiceToggle(voice, opts = {}) {
  ensureToggleCss();
  const wrap = document.createElement('div');
  wrap.className = 'fi-voice-toggle-wrap';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fi-voice-toggle';
  const labelOn = opts.labelOn || 'Sprout voices on';
  const labelOff = opts.labelOff || 'Sprout voices muted';
  const sync = () => {
    const m = voice.isMuted();
    btn.setAttribute('aria-pressed', m ? 'true' : 'false');
    btn.setAttribute('aria-label', m ? labelOff : labelOn);
    btn.title = m ? labelOff : labelOn;
    btn.innerHTML = speakerSvg(m) + (opts.caption ? `<span>${m ? 'Muted' : 'Voices'}</span>` : '');
    if (slider) slider.value = String(voice.getVolume());
  };
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    voice.setMuted(!voice.isMuted());
    if (!voice.isMuted()) voice.unlock();
    sync();
  });
  wrap.appendChild(btn);
  let slider = null;
  if (opts.volume) {
    slider = document.createElement('input');
    slider.type = 'range'; slider.min = '0'; slider.max = '1'; slider.step = '0.01';
    slider.setAttribute('aria-label', 'Sprout voice volume');
    slider.addEventListener('input', () => voice.setVolume(+slider.value));
    wrap.appendChild(slider);
  }
  const un = voice.on((ev) => { if (ev === 'mute' || ev === 'volume') sync(); });
  sync();
  return {
    el: wrap, button: btn, slider,
    sync,
    dispose() { un(); wrap.remove(); },
  };
}

export function attachVoiceToggle(parent, voice, opts = {}) {
  const tog = createVoiceToggle(voice, opts);
  if (parent) parent.appendChild(tog.el);
  return tog;
}

export const __test = { buildPhrase, measureBuffer, wavToBase64, loadSettings, saveSettings, PEAK_CEILING };
