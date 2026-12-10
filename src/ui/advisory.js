// Weather advisory: big puffy 3D icon over a translucent glass card with a smoked-glass info panel
// (advisory_storm_ref / advisory_snow_ref). After `hold` seconds the info fades out and the icon flies
// to a corner badge, where it stays until the condition changes. Tapping the badge shows it again.
export function createAdvisory({ iconUrl, hold = 5.5, root = document.body } = {}) {
  const el = document.createElement('div'); el.id = 'adv'; el.className = 'adv'; el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="adv-card"><div class="adv-iconwrap"><img class="adv-icon" alt=""></div>
    <div class="adv-panel"><span class="adv-tag">WEATHER</span><h2 class="adv-title"></h2><div class="adv-div"></div><ul class="adv-list"></ul></div></div>`;
  const badge = document.createElement('button'); badge.id = 'badge'; badge.className = 'badge'; badge.setAttribute('aria-label', 'Weather advisory');
  badge.innerHTML = '<img alt="">'; root.append(el, badge);
  const $ = (s) => el.querySelector(s); let cur = null, timer = 0, flyer = null, phase = 'idle';
  function fill(a) {
    $('.adv-icon').src = iconUrl(a.icon); $('.adv-tag').textContent = a.tag || 'WEATHER'; $('.adv-title').textContent = a.title;
    $('.adv-list').innerHTML = (a.bullets || []).map((b) => `<li>${b.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c])}</li>`).join('');
    el.classList.toggle('warn', !!a.warn);
  }
  function show(a = cur) {
    if (!a) return; cur = a; clearTimeout(timer); if (flyer) { flyer.remove(); flyer = null; } $('.adv-icon').style.visibility = ''; badge.classList.remove('pre');
    fill(a); badge.classList.remove('on'); el.classList.remove('fading'); el.classList.add('on'); phase = 'shown';
    timer = setTimeout(settle, hold * 1000);
  }
  function settle() {
    if (phase !== 'shown') return; phase = 'settling';
    const img = $('.adv-icon'), r0 = img.getBoundingClientRect();
    badge.querySelector('img').src = img.src; badge.classList.add('on', 'pre'); const r1 = badge.querySelector('img').getBoundingClientRect();
    flyer = img.cloneNode(); flyer.className = 'adv-flyer'; Object.assign(flyer.style, { left: r0.left + 'px', top: r0.top + 'px', width: r0.width + 'px', height: r0.height + 'px' });
    document.body.appendChild(flyer); img.style.visibility = 'hidden';
    el.classList.add('fading');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!flyer) return; const s = r1.width / r0.width;
      flyer.style.transform = `translate(${r1.left - r0.left + (r1.width - r0.width) / 2}px, ${r1.top - r0.top + (r1.height - r0.height) / 2}px) scale(${s})`;
    }));
    timer = setTimeout(() => { el.classList.remove('on', 'fading'); img.style.visibility = ''; badge.classList.remove('pre'); if (flyer) { flyer.remove(); flyer = null; } phase = 'settled'; }, 1100);
  }
  badge.onclick = () => show();
  return { show, settle, el, badge, get current() { return cur; }, get phase() { return phase; },
    /** new condition: show the advisory if its key changed */
    update(a) { if (!cur || a.key !== cur.key) show(a); else { cur = a; if (phase === 'shown') fill(a); else badge.querySelector('img').src = iconUrl(a.icon); } },
    /** keep current in sync without popping the flyer (offline / loading) */
    sync(a) { if (!a) return; cur = a; if (phase === 'shown') fill(a); else if (phase === 'settled' || badge.classList.contains('on')) badge.querySelector('img').src = iconUrl(a.icon); },
    hide() { clearTimeout(timer); el.classList.remove('on', 'fading'); badge.classList.remove('on'); phase = 'idle'; cur = null; } };
}
