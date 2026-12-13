// Island weather that lives in the game, with no real-world forecast.
// A game clock (one full day every 24 minutes by default) and a weather that changes on its own: each spell
// lasts a few minutes, then drifts to a neighbouring kind of weather (sun -> clouds -> drizzle -> rain -> storm ...).
// Each island has its own climate: the Lagoon never snows, Redwood Pond gets more fog and drizzle.
// State is saved so the island picks up where it left off.

const CLIMATE = {
  1: { clear: 5, partly: 6, overcast: 3, fog: 1.2, drizzle: 2, rain: 2, heavyrain: 0.6, thunderstorm: 0.7, windy: 1, snow: 0.6, sleet: 0.3, heat: 0.5 },
  2: { clear: 3, partly: 5, overcast: 4, fog: 2.5, drizzle: 3, rain: 2.5, heavyrain: 0.8, thunderstorm: 0.8, windy: 1, snow: 0.8, sleet: 0.4, heat: 0.3 },
  3: { clear: 7, partly: 5, overcast: 2, fog: 0.4, drizzle: 1.5, rain: 2.5, heavyrain: 1.2, thunderstorm: 1.2, windy: 1.4, heat: 1.6 },
};
// which kinds of weather can follow which (keeps the changes believable)
const NEXT = {
  clear: ['clear', 'partly', 'heat', 'windy'], partly: ['clear', 'partly', 'overcast', 'windy', 'fog'], overcast: ['partly', 'overcast', 'drizzle', 'rain', 'fog', 'snow'],
  fog: ['fog', 'partly', 'overcast', 'drizzle'], drizzle: ['overcast', 'drizzle', 'rain', 'partly'], rain: ['drizzle', 'rain', 'heavyrain', 'thunderstorm', 'overcast'],
  heavyrain: ['rain', 'thunderstorm', 'overcast'], thunderstorm: ['heavyrain', 'rain', 'overcast'], windy: ['partly', 'clear', 'overcast'],
  snow: ['snow', 'sleet', 'overcast'], sleet: ['snow', 'rain', 'overcast'], heat: ['clear', 'partly', 'heat'],
};
const BASE_T = { clear: 23, partly: 20, overcast: 16, fog: 12, drizzle: 14, rain: 13, heavyrain: 12, thunderstorm: 15, windy: 15, snow: -3, sleet: 1, heat: 34 };
const WIND = { clear: 8, partly: 12, overcast: 16, fog: 4, drizzle: 14, rain: 20, heavyrain: 30, thunderstorm: 42, windy: 55, snow: 14, sleet: 22, heat: 6 };

export function createGameWeather({ level = 1, dayMinutes = 24, store = null } = {}) {
  const C = CLIMATE[level] || CLIMATE[1];
  const saved = (() => { try { return store ? JSON.parse(store.getItem('cg.wx') || 'null') : null; } catch (e) { return null; } })();
  let hours = saved && saved.hours != null ? saved.hours : 9.5;
  let state = saved && C[saved.state] ? saved.state : 'partly';
  let left = saved && saved.left > 0 ? saved.left : 120;          // seconds left in this spell
  let target = saved && saved.k ? saved.k : 0.6, k = target;      // intensity eases toward its target
  let windDir = saved && saved.wd != null ? saved.wd : 250, saveT = 0;
  const spell = () => 150 + Math.random() * 240;                    // 2.5 .. 6.5 minutes
  function pick() {
    const opts = (NEXT[state] || ['partly']).filter((s) => C[s]); let tot = 0; for (const s of opts) tot += C[s];
    let r = Math.random() * tot; for (const s of opts) { r -= C[s]; if (r <= 0) return s; } return opts[0];
  }
  function save() { if (!store) return; try { store.setItem('cg.wx', JSON.stringify({ hours, state, left, k: target, wd: windDir })); } catch (e) {} }
  const api = {
    // returns true when the kind of weather changed
    tick(dt) {
      hours = (hours + dt * 24 / (dayMinutes * 60)) % 24; left -= dt; k += (target - k) * Math.min(1, dt * 0.05);
      windDir = (windDir + (Math.random() - 0.5) * dt * 2 + 360) % 360;
      saveT += dt; if (saveT > 10) { saveT = 0; save(); }
      if (left > 0) return false;
      const was = state; state = pick(); left = spell(); target = 0.35 + Math.random() * 0.65; save(); return state !== was;
    },
    state() {
      const night = hours < 6 || hours > 19.5, t = BASE_T[state] + (night ? -4 : 2) + (level === 3 ? 6 : 0);
      return { state, intensity: k, windDir, windSpeed: WIND[state] * (0.6 + k * 0.6), temp: Math.round(t), heat: state === 'heat' ? Math.min(1, k) : 0, hours };
    },
    hours: () => hours,
    // jump to a kind of weather now (tests, or a future "weather charm")
    set(s, kk = 0.8, secs = spell()) { if (!CLIMATE[1][s] && !C[s]) return; state = s; target = k = kk; left = secs; save(); },
    setHours(h) { hours = ((h % 24) + 24) % 24; save(); },
    left: () => left,
  };
  return api;
}
