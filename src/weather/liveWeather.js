// Live weather + real local time for the Floating Island widget. Open-Meteo (free, no key) + vendored sun/moon math.
import { getSunPosition, getMoonPosition, getMoonIllumination, getSunTimes, lightingHours, toSceneDir } from './sunCalc.js';

export const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const CURRENT_VARS = 'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation,rain,snowfall,cloud_cover,is_day';

/** geocode('Paris') -> { name, admin1, country, latitude, longitude, timezone } (first match) */
export async function geocode(name) {
  const r = await fetch(`${GEO_URL}?name=${encodeURIComponent(name)}&count=1&language=en&format=json`);
  if (!r.ok) throw new Error('geocoding failed: ' + r.status);
  const j = await r.json();
  if (!j.results || !j.results.length) throw new Error(`No place found for "${name}"`);
  const g = j.results[0];
  return { name: g.name, admin1: g.admin1 || '', country: g.country || '', latitude: g.latitude, longitude: g.longitude, timezone: g.timezone || 'UTC' };
}

/** current conditions (metric: °C, km/h, mm, cm) */
export async function fetchCurrent(lat, lon) {
  const r = await fetch(`${FORECAST_URL}?latitude=${lat}&longitude=${lon}&current=${CURRENT_VARS}&wind_speed_unit=kmh&timezone=auto`);
  if (!r.ok) throw new Error('forecast failed: ' + r.status);
  const j = await r.json();
  return { ...j.current, timezone: j.timezone };
}

// WMO code -> [state, intensity, label]
export const WMO = {
  0: ['clear', 1, 'Clear sky'], 1: ['clear', 0.7, 'Mainly clear'], 2: ['partly', 1, 'Partly cloudy'], 3: ['overcast', 1, 'Overcast'],
  45: ['fog', 0.8, 'Fog'], 48: ['fog', 1, 'Rime fog'],
  51: ['drizzle', 0.35, 'Light drizzle'], 53: ['drizzle', 0.6, 'Drizzle'], 55: ['drizzle', 0.9, 'Dense drizzle'],
  56: ['sleet', 0.4, 'Freezing drizzle'], 57: ['sleet', 0.7, 'Heavy freezing drizzle'],
  61: ['rain', 0.45, 'Light rain'], 63: ['rain', 0.75, 'Rain'], 65: ['heavyrain', 1, 'Heavy rain'],
  66: ['sleet', 0.6, 'Freezing rain'], 67: ['sleet', 1, 'Heavy freezing rain'],
  71: ['snow', 0.4, 'Light snow'], 73: ['snow', 0.7, 'Snow'], 75: ['snow', 1, 'Heavy snow'], 77: ['snow', 0.3, 'Snow grains'],
  80: ['rain', 0.55, 'Rain showers'], 81: ['rain', 0.85, 'Heavy showers'], 82: ['heavyrain', 1, 'Violent showers'],
  85: ['snow', 0.6, 'Snow showers'], 86: ['snow', 1, 'Heavy snow showers'],
  95: ['thunderstorm', 0.8, 'Thunderstorm'], 96: ['thunderstorm', 0.9, 'Thunderstorm, hail'], 99: ['thunderstorm', 1, 'Severe thunderstorm, hail'],
};
export const TORNADO_WIND_KMH = 75;   // no WMO tornado code exists: storm + this much wind => tornado
export const HEAT_C = 32;
export const WINDY_KMH = 30;

/** map Open-Meteo current block -> fx state */
export function mapWeather(c) {
  const [state0, intensity0, label0] = WMO[c.weather_code] || ['clear', 1, `Code ${c.weather_code}`];
  let state = state0, intensity = intensity0, label = label0;
  const wind = c.wind_speed_10m ?? 0, temp = c.temperature_2m ?? 15;
  if (state === 'thunderstorm' && wind >= TORNADO_WIND_KMH) { state = 'tornado'; label = 'Tornado risk'; intensity = 1; }
  if ((state === 'rain' || state === 'drizzle') && (c.rain ?? 0) >= 7.6) { state = 'heavyrain'; intensity = 1; } // >= 7.6 mm/h
  if ((state === 'clear' || state === 'partly') && wind >= WINDY_KMH) { state = 'windy'; label = (label0 + ', windy'); intensity = Math.min(1, wind / 60); }
  const heat = Math.max(0, Math.min(1, (temp - HEAT_C + 2) / 8));
  if (heat > 0.25 && (state === 'clear' || state === 'partly')) { state = 'heat'; label = 'Heat · ' + label0; intensity = heat; }
  return { state, intensity, label, code: c.weather_code, windDir: c.wind_direction_10m ?? 0, windSpeed: wind, temp, heat,
    precipitation: c.precipitation ?? 0, rain: c.rain ?? 0, snowfall: c.snowfall ?? 0, cloud: c.cloud_cover ?? 0, isDay: !!c.is_day };
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg) => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

export function localTime(tz, date = new Date()) {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(date);
}

/** astronomy for a place right now: palette hours, scene sun/moon dirs, moon fraction, sunrise/sunset strings */
export function astro(lat, lon, tz, date = new Date()) {
  const s = getSunPosition(date, lat, lon), m = getMoonPosition(date, lat, lon), ill = getMoonIllumination(date), t = getSunTimes(date, lat, lon);
  const fmt = (d) => isNaN(d) ? '—' : localTime(tz, d);
  return { hours: lightingHours(date, lat, lon), sunDir: toSceneDir(s.azimuth, s.altitude), moonDir: toSceneDir(m.azimuth, m.altitude),
    sunAlt: s.altitude, moonLight: ill.fraction, sunrise: fmt(t.sunrise), sunset: fmt(t.sunset), polar: t.polar };
}

/**
 * createLiveWeather({ onUpdate(info), onError(err), intervalMs = 600000 })
 *  .setPlace(name) geocodes + fetches; .refresh(); .stop(); .place; .weather (last mapWeather result)
 */
export function createLiveWeather({ onUpdate = () => {}, onError = () => {}, intervalMs = 10 * 60 * 1000 } = {}) {
  let place = null, weather = null, timer = null, seq = 0;
  async function refresh() {
    if (!place) return;
    const my = ++seq;
    try {
      const c = await fetchCurrent(place.latitude, place.longitude);
      if (my !== seq) return;
      weather = mapWeather(c); api.weather = weather;
      onUpdate({ place, weather, raw: c });
    } catch (e) { onError(e); }
  }
  const api = {
    place: null, weather: null,
    async setPlace(name) {
      const p = await geocode(name);
      place = p; api.place = p;
      clearInterval(timer); timer = setInterval(refresh, intervalMs);
      await refresh();
      return p;
    },
    refresh, stop() { clearInterval(timer); timer = null; },
  };
  return api;
}
