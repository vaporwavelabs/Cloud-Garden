// Minimal sun & moon astronomy (formulas after "Astronomy Answers" / SunCalc, BSD-2 by V. Agafonkin; re-implemented, no deps).
// Azimuth convention: radians from SOUTH, positive toward WEST. Altitude: radians above horizon.
const PI = Math.PI, rad = PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, e = rad * 23.4397;
const toJulian = (d) => d.valueOf() / dayMs - 0.5 + J1970;
const fromJulian = (j) => new Date((j + 0.5 - J1970) * dayMs);
const toDays = (d) => toJulian(d) - J2000;
const rightAscension = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
const declination = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
const azimuth = (H, phi, dec) => Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
const altitude = (H, phi, dec) => Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
const siderealTime = (d, lw) => rad * (280.16 + 360.9856235 * d) - lw;
const solarMeanAnomaly = (d) => rad * (357.5291 + 0.98560028 * d);
const eclipticLongitude = (M) => M + rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + rad * 102.9372 + PI;
function sunCoords(d) { const L = eclipticLongitude(solarMeanAnomaly(d)); return { dec: declination(L, 0), ra: rightAscension(L, 0) }; }

export function getSunPosition(date, lat, lng) {
  const lw = rad * -lng, phi = rad * lat, d = toDays(date), c = sunCoords(d), H = siderealTime(d, lw) - c.ra;
  return { azimuth: azimuth(H, phi, c.dec), altitude: altitude(H, phi, c.dec) };
}

const J0 = 0.0009;
const julianCycle = (d, lw) => Math.round(d - J0 - lw / (2 * PI));
const approxTransit = (Ht, lw, n) => J0 + (Ht + lw) / (2 * PI) + n;
const solarTransitJ = (ds, M, L) => J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
const hourAngle = (h, phi, d) => Math.acos((Math.sin(h) - Math.sin(phi) * Math.sin(d)) / (Math.cos(phi) * Math.cos(d)));

/** sunrise / sunset / solarNoon / nadir as Dates (sunrise/sunset NaN-dates during polar day/night) */
export function getSunTimes(date, lat, lng) {
  const lw = rad * -lng, phi = rad * lat, d = toDays(date), n = julianCycle(d, lw), ds = approxTransit(0, lw, n);
  const M = solarMeanAnomaly(ds), L = eclipticLongitude(M), dec = declination(L, 0), Jnoon = solarTransitJ(ds, M, L);
  const w = hourAngle(-0.833 * rad, phi, dec);
  const Jset = solarTransitJ(approxTransit(w, lw, n), M, L), Jrise = Jnoon - (Jset - Jnoon);
  return { solarNoon: fromJulian(Jnoon), nadir: fromJulian(Jnoon - 0.5), sunrise: fromJulian(Jrise), sunset: fromJulian(Jset), polar: isNaN(w) ? (altitude(0, phi, dec) > 0 ? 'day' : 'night') : null };
}

function moonCoords(d) {
  const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.22935 * d);
  const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F), dt = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: dt };
}
export function getMoonPosition(date, lat, lng) {
  const lw = rad * -lng, phi = rad * lat, d = toDays(date), c = moonCoords(d), H = siderealTime(d, lw) - c.ra;
  let h = altitude(H, phi, c.dec); h += rad * 0.017 / Math.tan(h + rad * 10.26 / (h + rad * 5.10)); // refraction
  return { azimuth: azimuth(H, phi, c.dec), altitude: h };
}
export function getMoonIllumination(date) {
  const d = toDays(date || new Date()), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / PI };
}

/** azimuth(from south, +west)/altitude -> scene direction. Scene convention: camera home view looks SOUTH (-z), west = +x (sunset on the right). */
export function toSceneDir(az, alt, out = { x: 0, y: 0, z: 0 }) {
  const c = Math.cos(alt);
  out.x = Math.sin(az) * c; out.y = Math.sin(alt); out.z = -Math.cos(az) * c;
  return out;
}

/** "Lighting hours": map real time onto the 0-24 palette where sunrise=6, solar noon=12, sunset=18, nadir=0. */
export function lightingHours(date, lat, lng) {
  const t = getSunTimes(date, lat, lng);
  if (t.polar) return t.polar === 'day' ? 12 : 0; // midnight sun / polar night
  const x = date.valueOf(), rise = t.sunrise.valueOf(), noon = t.solarNoon.valueOf(), set = t.sunset.valueOf();
  const nadirPrev = noon - dayMs / 2, nadirNext = noon + dayMs / 2;
  const lerp = (a, b, ha, hb) => ha + (hb - ha) * (x - a) / (b - a);
  if (x < nadirPrev) return lightingHours(new Date(x + dayMs), lat, lng); // shouldn't happen often
  if (x <= rise) return lerp(nadirPrev, rise, 0, 6);
  if (x <= noon) return lerp(rise, noon, 6, 12);
  if (x <= set) return lerp(noon, set, 12, 18);
  if (x <= nadirNext) return lerp(set, nadirNext, 18, 24) % 24;
  return lightingHours(new Date(x - dayMs), lat, lng);
}
