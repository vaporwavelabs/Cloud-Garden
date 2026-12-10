// Soft "clay" weather icons as inline SVG (radial-gradient spheres, puffy clouds, soft drop shadow). No assets needed.
let uid = 0;
export function weatherIcon(state, isDay = true, size = 96) {
  const id = 'wi' + (uid++);
  const defs = `
  <defs>
    <radialGradient id="${id}sun" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff3b0"/><stop offset=".45" stop-color="#ffc94a"/><stop offset="1" stop-color="#f08a24"/></radialGradient>
    <radialGradient id="${id}moon" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fffaf0"/><stop offset=".6" stop-color="#e3dcf5"/><stop offset="1" stop-color="#a99ad6"/></radialGradient>
    <radialGradient id="${id}cl" cx="40%" cy="25%" r="85%"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#eef0fb"/><stop offset="1" stop-color="#b9bfe0"/></radialGradient>
    <radialGradient id="${id}dk" cx="40%" cy="25%" r="85%"><stop offset="0" stop-color="#9aa0b8"/><stop offset=".6" stop-color="#6c7290"/><stop offset="1" stop-color="#3e4260"/></radialGradient>
    <radialGradient id="${id}dr" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#d6f0ff"/><stop offset=".5" stop-color="#5cb8ff"/><stop offset="1" stop-color="#2d6fe0"/></radialGradient>
    <radialGradient id="${id}sn" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c8d6f0"/></radialGradient>
    <linearGradient id="${id}bo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6a8"/><stop offset="1" stop-color="#ffb800"/></linearGradient>
    <filter id="${id}sh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#2a1f4a" flood-opacity=".35"/></filter>
  </defs>`;
  const sun = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}sun)"/>`;
  const moon = (x, y, r) => `<path d="M${x + r * 0.2} ${y - r} a${r} ${r} 0 1 0 ${r * 0.8} ${r * 1.6} a${r * 0.8} ${r * 0.8} 0 1 1 ${-r * 0.8} ${-r * 1.6}z" fill="url(#${id}moon)"/>`;
  const orb = (x, y, r) => isDay ? sun(x, y, r) : moon(x, y, r);
  const cloud = (x, y, s, dark) => { const f = `url(#${id}${dark ? 'dk' : 'cl'})`;
    return `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="-14" cy="2" r="13" fill="${f}"/><circle cx="4" cy="-8" r="18" fill="${f}"/><circle cx="20" cy="3" r="12" fill="${f}"/><rect x="-26" y="2" width="56" height="16" rx="8" fill="${f}"/></g>`; };
  const drops = (n, dark) => Array.from({ length: n }, (_, i) => { const x = 30 + i * 14, y = 70 + (i % 2) * 8;
    return `<path d="M${x} ${y} q5 8 0 12 q-5 -4 0 -12z" transform="rotate(15 ${x} ${y})" fill="url(#${id}dr)"/>`; }).join('');
  const flakes = (n) => Array.from({ length: n }, (_, i) => `<circle cx="${30 + i * 14}" cy="${74 + (i % 2) * 7}" r="4.2" fill="url(#${id}sn)"/>`).join('');
  const bolt = `<path d="M50 58 l-9 16 h8 l-5 14 l15 -19 h-8 l6 -11z" fill="url(#${id}bo)" stroke="#f0a000" stroke-width="1"/>`;
  let body = '';
  switch (state) {
    case 'clear': body = orb(48, 48, 24); break;
    case 'heat': body = orb(48, 46, 25) + `<path d="M20 82 q7 -5 14 0 t14 0 t14 0 t14 0" fill="none" stroke="#ff8a4a" stroke-width="4" stroke-linecap="round" opacity=".8"/>`; break;
    case 'partly': body = orb(36, 36, 18) + cloud(54, 54, 0.95); break;
    case 'overcast': body = cloud(38, 42, 0.8, true) + cloud(52, 54, 1); break;
    case 'fog': body = cloud(48, 40, 0.9) + [64, 74, 84].map((y, i) => `<rect x="${18 + i * 6}" y="${y}" width="${60 - i * 8}" height="6" rx="3" fill="url(#${id}cl)"/>`).join(''); break;
    case 'drizzle': body = cloud(48, 44, 0.95) + drops(3); break;
    case 'rain': body = cloud(48, 42, 1, true) + drops(4); break;
    case 'heavyrain': body = cloud(48, 40, 1.05, true) + drops(5); break;
    case 'sleet': body = cloud(48, 42, 1) + `<g>${drops(2)}</g><g transform="translate(28 0)">${flakes(2)}</g>`; break;
    case 'snow': body = cloud(48, 42, 1) + flakes(4); break;
    case 'thunderstorm': body = cloud(48, 40, 1.05, true) + bolt; break;
    case 'tornado': body = [0, 1, 2, 3, 4, 5].map(i => `<ellipse cx="${48 + Math.sin(i) * 3}" cy="${24 + i * 11}" rx="${30 - i * 4.5}" ry="${6 - i * 0.5}" fill="url(#${id}dk)"/>`).join(''); break;
    case 'windy': body = orb(66, 30, 13) + [[18, 46, 56], [26, 60, 50], [14, 74, 40]].map(([x, y, w]) => `<path d="M${x} ${y} h${w} a7 7 0 1 0 -7 -7" fill="none" stroke="url(#${id}cl)" stroke-width="6" stroke-linecap="round"/>`).join(''); break;
    default: body = orb(48, 48, 24);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 96 96">${defs}<g filter="url(#${id}sh)">${body}</g></svg>`;
}
