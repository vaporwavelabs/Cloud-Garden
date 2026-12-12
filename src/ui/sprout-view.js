// View Sprout: third-person follow cam + pet/poke/feed interactions.
// Uses only the public creature API (getState, setBehavior, root) and the shared voice system.
// Camera, OrbitControls, and DOM live in the page; this module does not edit lighting/, weather/, or creature/.

import * as THREE from 'three';

const TASK_LABEL = {
  wander: 'Wandering', walk: 'Wandering', idle: 'Idle', sleep: 'Napping', sleepShelter: 'Napping',
  fish: 'Fishing', cheer: 'Cheering', shiver: 'Shivering', relax: 'Relaxing',
  shelterIdle: 'Sheltering', makeWay: 'Stepping aside',
};
const INTERACT = {
  pet:  { emoji: '❤️', mood: 'happy',   behavior: 'cheer' },
  poke: { emoji: '❗',  mood: 'curious', behavior: 'cheer' },
  feed: { emoji: '🍪', mood: 'catch',   behavior: 'cheer' },
};
const DEFAULT_DIST = 5;
const LOOK_LIFT = 0.38;
const CHEER_WAIT_MS = 6000;   // wait this long for task to become 'cheer' (WakeUp can take ~2.5s)
const CHEER_HOLD_MS = 1600;  // then let the Cheer clip run before restoring auto
const WAKE_TASKS = new Set(['sleep', 'sleepShelter', 'shelterIdle']);
const WAKE_CLIPS = new Set(['WakeUp', 'SleepDown', 'SleepLoop']);

function isWakingState(st) {
  if (!st) return false;
  return WAKE_TASKS.has(st.task) || WAKE_CLIPS.has(st.clip);
}

function activityLabel(st, waking) {
  if (waking) return 'Waking up…';
  if (!st) return 'Sprout';
  if (st.growing) return 'Growing';
  const t = String(st.task || '');
  if (TASK_LABEL[t]) return TASK_LABEL[t];
  if (!t) return 'Sprout';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function createSproutView({
  camera, controls, renderer, scene, THREE: T = THREE,
  getGarden, getVoice, recenter, cancelTween, LS, getOccluders,
} = {}) {
  const occRay = new THREE.Raycaster(), occDir = new THREE.Vector3();
  let occFrame = 0, occK = 1;   // fraction of the view distance that is clear of trees, logs and the house
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const goal = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const proj = new THREE.Vector3();

  let following = false;
  let currentId = null;
  let followDist = DEFAULT_DIST;
  let lastZoomAt = 0;
  let zoomIntent = false;
  let lastInteract = null;
  let restoreTimer = 0;
  let restoreBeh = null;
  let restoreCreature = null;
  let restoreStartedAt = 0;
  let cheerSeenAt = 0;
  let restoreElapsed = 0;
  let cheerElapsed = 0;
  let savedControls = null;
  // POV: an eye-level view from just behind the Sprout's head, looking where it walks (one per active Sprout; chips switch)
  // Camera views while following (one Sprout at a time; chips switch Sprout, the view row switches angle).
  // eyes = the Sprout's POV; the fixed angles ride with the Sprout's heading; free = orbit around it by hand.
  const VIEWS = {
    eyes:    { label: '👀 Eyes' },
    behind:  { label: 'Behind',  ang: Math.PI,          dist: 2.1, h: 1.0,  look: 0.35, ahead: 0.9 },
    quarter: { label: 'Quarter', ang: Math.PI * 0.25,   dist: 2.0, h: 0.8,  look: 0.38, ahead: 0.15 },
    side:    { label: 'Side',    ang: Math.PI * 0.5,    dist: 2.2, h: 0.55, look: 0.38, ahead: 0.25 },
    backq:   { label: 'Back ¾',  ang: Math.PI * 0.78,   dist: 2.1, h: 0.95, look: 0.36, ahead: 0.5 },
    front:   { label: 'Front',   ang: 0,                dist: 1.9, h: 0.6,  look: 0.4,  ahead: 0 },
    top:     { label: 'Top',     ang: Math.PI,          dist: 0.6, h: 3.4,  look: 0.2,  ahead: 0.2 },
    free:    { label: 'Free' },
  };
  const VIEW_ORDER = Object.keys(VIEWS);
  let view = (LS && LS.get('sproutCam', null)) || (!LS || LS.get('sproutPov', true) !== false ? 'eyes' : 'free');
  if (!VIEWS[view]) view = 'eyes';
  let pov = view !== 'free';   // true for every view the game drives (all but free)
  let hS = 0;                  // smoothed heading, so the side/quarter views swing round instead of snapping
  const modesEl = document.getElementById('sproutViewModes');
  const povPos = new THREE.Vector3(), povLook = new THREE.Vector3(), povA = new THREE.Vector3(), povB = new THREE.Vector3();
  let povInit = false;
  const chipsEl = document.getElementById('sproutViewChips');
  const povBtn = document.getElementById('sproutViewPov');
  const btn = document.getElementById('sproutViewBtn');
  const hud = document.getElementById('sproutViewHud');
  const labelEl = document.getElementById('sproutViewLabel');
  const actsEl = document.getElementById('sproutViewActs');
  const emoteEl = document.getElementById('sproutEmote');
  const menuBtn = document.getElementById('viewSproutMenu');
  const menuHint = document.getElementById('sproutViewMenuHint');

  function sprouts() {
    const g = getGarden && getGarden();
    if (!g || !g.list) return [];
    return g.list.filter((s) => s && s.creature && !s.removed);
  }
  function findSprout(id) {
    const list = sprouts();
    if (id != null) {
      const hit = list.find((s) => s.id === id);
      if (hit) return hit;
    }
    const last = LS && LS.get('sproutView', null);
    if (last && (last.name || last.seed)) {
      const by = list.find((s) => s.name === last.name && (!last.seed || (s.seed === last.seed && s.vita === last.vita)))
        || list.find((s) => s.name === last.name);
      if (by) return by;
    }
    return list[0] || null;
  }
  function current() {
    return findSprout(currentId);
  }
  function remember(sp) {
    if (!LS || !sp) return;
    LS.set('sproutView', { name: sp.name, seed: sp.seed, vita: sp.vita });
  }

  function applyFollowControls(on) {
    if (on) {
      if (!savedControls) {
        savedControls = {
          mouse: { ...controls.mouseButtons },
          touches: { ...controls.touches },
          minPolar: controls.minPolarAngle,
          maxPolar: controls.maxPolarAngle,
          minDist: controls.minDistance,
        };
      }
      controls.mouseButtons.LEFT = T.MOUSE.ROTATE;
      controls.touches.ONE = T.TOUCH.ROTATE;
      controls.minPolarAngle = 0.28;
      controls.maxPolarAngle = Math.PI * 0.48;
      controls.minDistance = 0.5;   // the eye-level view sits close to the Sprout
    } else if (savedControls) {
      Object.assign(controls.mouseButtons, savedControls.mouse);
      Object.assign(controls.touches, savedControls.touches);
      controls.minPolarAngle = savedControls.minPolar;
      controls.maxPolarAngle = savedControls.maxPolar;
      controls.minDistance = savedControls.minDist;
      savedControls = null;
    }
  }

  function screenOf(sp, lift = LOOK_LIFT) {
    if (!sp || !sp.creature || !sp.creature.root) return null;
    sp.creature.root.getWorldPosition(proj);
    proj.y += lift;
    proj.project(camera);
    if (proj.z < -1 || proj.z > 1) return { x: NaN, y: NaN, ndcX: proj.x, ndcY: proj.y, z: proj.z, visible: false };
    const x = (proj.x * 0.5 + 0.5) * innerWidth;
    const y = (-proj.y * 0.5 + 0.5) * innerHeight;
    const dCenter = Math.hypot(x - innerWidth / 2, y - innerHeight / 2);
    return { x, y, ndcX: proj.x, ndcY: proj.y, z: proj.z, dCenter, visible: proj.z > 0 && proj.z < 1 };
  }

  function paint() {
    const list = sprouts();
    const on = following;
    const sp = on ? current() : null;
    const st = sp && sp.creature && sp.creature.getState && sp.creature.getState();
    const lab = sp ? `${sp.name} · ${activityLabel(st, !!(restoreCreature && !cheerSeenAt && isWakingState(st)))}` : '';
    document.body.classList.toggle('sprout-follow', on);
    if (btn) {
      btn.disabled = list.length === 0;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? 'Exit view sprout' : (list.length ? 'View sprout' : 'View sprout (plant one first)'));
      btn.title = on ? 'Exit View Sprout (Esc)' : 'View Sprout';
    }
    if (menuBtn) {
      menuBtn.disabled = list.length === 0;
      menuBtn.textContent = on ? 'Stop viewing' : 'View Sprout';
      menuBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (menuHint) {
      if (!list.length) menuHint.textContent = 'Plant a sprout to follow it.';
      else if (list.length > 1) menuHint.textContent = on ? 'Tap the name to cycle, or pick one below.' : 'Follows the selected sprout. Several planted — pick or cycle.';
      else menuHint.textContent = '';
    }
    if (labelEl) {
      labelEl.textContent = lab;
      labelEl.hidden = !on || !sp;
      labelEl.classList.toggle('cycle', !!(on && list.length > 1));
    }
    if (hud) hud.hidden = !on;
    if (chipsEl) {
      const want = on && list.length > 1 ? list.map((s) => s.id + ':' + s.name).join('|') + '#' + (sp && sp.id) : '';
      if (chipsEl.dataset.sig !== want) { chipsEl.dataset.sig = want; chipsEl.textContent = '';
        if (want) for (const s of list) { const b = document.createElement('button'); b.type = 'button'; b.textContent = s.name; b.dataset.id = s.id; b.className = sp && s.id === sp.id ? 'on' : ''; b.setAttribute('aria-pressed', sp && s.id === sp.id ? 'true' : 'false'); chipsEl.appendChild(b); } }
      chipsEl.hidden = !want;
    }
    if (povBtn) { const nx = VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]; povBtn.textContent = '🎥 ' + VIEWS[view].label.replace(/^\S+ /, ''); povBtn.title = 'Next view: ' + VIEWS[nx].label; }
    if (modesEl) { if (!modesEl.childElementCount) for (const k of VIEW_ORDER) { const b = document.createElement('button'); b.type = 'button'; b.dataset.view = k; b.textContent = VIEWS[k].label; modesEl.appendChild(b); }
      for (const b of modesEl.children) { const o = b.dataset.view === view; b.classList.toggle('on', o); b.setAttribute('aria-pressed', o ? 'true' : 'false'); } modesEl.hidden = !on; }
    document.body.classList.toggle('sprout-pov', on && view === 'eyes');
    if (emoteEl && !on) { emoteEl.classList.remove('on'); emoteEl.hidden = true; }
    return { on, lab, st, sp, list };
  }

  function clampDist(d) {
    const lo = Math.max(1.6, controls.minDistance || 3), hi = controls.maxDistance || 40;
    return THREE.MathUtils.clamp(d, lo, hi);
  }

  function start(id) {
    const sp = findSprout(id);
    if (!sp || !sp.creature) return false;
    if (cancelTween) cancelTween(false);
    currentId = sp.id;
    remember(sp);
    following = true;
    followDist = clampDist(DEFAULT_DIST);
    povInit = false;
    applyFollowControls(true); if (pov) controls.enabled = false;
    paint();
    return true;
  }

  function stop({ home = false } = {}) {
    if (!following) {
      if (home && recenter) recenter();
      return false;
    }
    following = false;
    currentId = null;
    controls.enabled = true;
    applyFollowControls(false);
    clearRestore(true);
    paint();
    if (home && recenter) recenter();
    return true;
  }

  function toggle() {
    if (following) return stop({ home: true });
    if (!sprouts().length) {
      // honest: no sprouts to invent — open the menu so the user can plant
      const menu = document.getElementById('menu');
      document.body.classList.add('menu-open');
      const mb = document.getElementById('menuBtn');
      if (mb) mb.setAttribute('aria-expanded', 'true');
      const sec = document.getElementById('sproutSec');
      if (sec) setTimeout(() => sec.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
      return false;
    }
    return start();
  }

  function cycle() {
    const list = sprouts();
    if (!list.length) return false;
    if (!following) return start();
    const i = Math.max(0, list.findIndex((s) => s.id === currentId));
    const next = list[(i + 1) % list.length];
    currentId = next.id; povInit = false;
    remember(next);
    paint();
    return true;
  }

  function pick(id) {
    if (following) {
      const sp = findSprout(id);
      if (!sp) return false;
      currentId = sp.id; povInit = false;
      remember(sp);
      paint();
      return true;
    }
    return start(id);
  }

  function clearRestore(apply) {
    if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = 0; }
    const c = restoreCreature, prev = restoreBeh;
    restoreBeh = null;
    restoreCreature = null;
    restoreStartedAt = 0;
    cheerSeenAt = 0;
    restoreElapsed = 0;
    cheerElapsed = 0;
    if (apply && c && c.setBehavior && c.getBehavior && c.getBehavior() === 'cheer') {
      try { c.setBehavior(prev || 'auto'); } catch (e) {}
    }
  }

  function finishRestore() {
    clearRestore(true);
    paint();
  }

  // Hold desired='cheer' until getState().task actually becomes 'cheer' (sleep/shelter
  // must play WakeUp first). Then let the Cheer clip run, then restore auto. Time out at 6s.
  function tickRestore(dt) {
    if (!restoreCreature) return;
    const c = restoreCreature;
    const st = c.getState && c.getState();
    const task = st && st.task;
    const stepMs = Math.min(100, Math.max(0, (dt || 0) * 1000));
    if (!cheerSeenAt) {
      restoreElapsed += stepMs;
      if (task === 'cheer') { cheerSeenAt = performance.now(); cheerElapsed = 0; }
      else if (restoreElapsed >= CHEER_WAIT_MS) finishRestore();
      return;
    }
    cheerElapsed += stepMs;
    if (task !== 'cheer' || cheerElapsed >= CHEER_HOLD_MS) finishRestore();
  }

  function interact(kind = 'pet') {
    const sp = current();
    if (!following || !sp || !sp.creature) return false;
    const spec = INTERACT[kind] || INTERACT.pet;
    const c = sp.creature;
    const prev = (restoreCreature === c && restoreBeh != null) ? restoreBeh : (c.getBehavior ? c.getBehavior() : 'auto');
    // Don't let clearRestore(apply) undo the new cheer; stash prev, clear bookkeeping only, then re-apply cheer.
    restoreBeh = prev;
    restoreCreature = c;
    if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = 0; }
    cheerSeenAt = 0;
    restoreStartedAt = performance.now();
    restoreElapsed = 0;
    cheerElapsed = 0;
    try { if (c.setBehavior) c.setBehavior(spec.behavior); } catch (e) {}
    const voice = getVoice && getVoice();
    try { if (voice && voice.say) voice.say(c, spec.mood); } catch (e) {}
    showEmote(spec.emoji, sp);
    lastInteract = { kind, id: sp.id, name: sp.name, at: performance.now(), emoji: spec.emoji };
    paint();
    return true;
  }

  function showEmote(emoji, sp) {
    if (!emoteEl) return;
    emoteEl.textContent = emoji;
    emoteEl.hidden = false;
    emoteEl.classList.remove('on');
    void emoteEl.offsetWidth;
    const s = screenOf(sp, 0.85);
    if (s && s.visible) {
      emoteEl.style.left = Math.round(s.x) + 'px';
      emoteEl.style.top = Math.round(s.y) + 'px';
    }
    emoteEl.classList.add('on');
    setTimeout(() => { emoteEl.classList.remove('on'); emoteEl.hidden = true; }, 900);
  }

  function tryTap(e) {
    if (!following || !e) return false;
    const list = sprouts();
    const sp = current();
    if (!sp || !sp.creature || !sp.creature.root) return false;
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const roots = list.map((s) => s.creature && s.creature.root).filter(Boolean);
    const hits = ray.intersectObjects(roots, true);
    if (!hits.length) return false;
    const hitRoot = (() => {
      let n = hits[0].object;
      while (n) {
        if (roots.includes(n)) return n;
        n = n.parent;
      }
      return null;
    })();
    const hitSp = list.find((s) => s.creature && s.creature.root === hitRoot) || sp;
    if (hitSp && hitSp.id !== currentId) {
      currentId = hitSp.id;
      remember(hitSp);
    }
    return interact('pet');
  }

  function update(dt) {
    if (restoreCreature) tickRestore(dt);
    if (!following) return;
    const list = sprouts();
    if (!list.length) { stop({ home: true }); return; }
    let sp = current();
    if (!sp) { sp = list[0]; currentId = sp.id; }
    const c = sp.creature;
    if (!c || !c.root) return;
    const step = Math.min(0.1, Math.max(0, dt || 0));
    if (pov) { updatePov(sp, step); return; }
    c.root.getWorldPosition(goal);
    goal.y += LOOK_LIFT;
    const k = 1 - Math.exp(-step * 4.0);
    delta.subVectors(goal, controls.target).multiplyScalar(k);
    controls.target.add(delta);
    camera.position.add(delta);
    const off = tmp.subVectors(camera.position, controls.target);
    let L = off.length();
    if (L < 1e-4) { off.set(0, 0.4, 1); L = off.length(); }
    const want = clampDist(followDist);
    // Don't fight a live pinch / wheel: adoptZoom stamps lastZoomAt when OrbitControls changes distance.
    if (performance.now() - lastZoomAt > 100) {
      L = L + (want - L) * (1 - Math.exp(-step * 1.8));
    }
    L = clampDist(L);
    off.setLength(L);
    camera.position.copy(controls.target).add(off);
    const minY = goal.y + 0.55;
    if (camera.position.y < minY) camera.position.y = minY;
    // followDist is the goal radius (set on enter / user zoom). Do not overwrite it with the current distance or the ease never reaches a close third-person shot.
    if (emoteEl && emoteEl.classList.contains('on')) {
      const s = screenOf(sp, 0.85);
      if (s && s.visible) {
        emoteEl.style.left = Math.round(s.x) + 'px';
        emoteEl.style.top = Math.round(s.y) + 'px';
      }
    }
    if (labelEl && following) {
      const st = c.getState && c.getState();
      const next = `${sp.name} · ${activityLabel(st, !!(restoreCreature && !cheerSeenAt && isWakingState(st)))}`;
      if (labelEl.textContent !== next) labelEl.textContent = next;
    }
  }

  function updatePov(sp, step) {
    const c = sp.creature, st = c.getState && c.getState(), par = c.root.parent;
    if (!st || !par || !Number.isFinite(st.x)) return;
    const h0 = st.heading || 0, y = Number.isFinite(st.y) ? st.y : 0;
    if (!povInit) hS = h0; else { let d = h0 - hS; d = Math.atan2(Math.sin(d), Math.cos(d)); hS += d * (1 - Math.exp(-step * 2.2)); }
    const V = VIEWS[view];
    if (view === 'eyes' || !V || V.ang == null) {
      // island-local: eye just behind and above the head; look a couple of metres ahead, slightly down
      const fx = Math.sin(h0), fz = Math.cos(h0);
      povA.set(st.x - fx * 1.25, y + 0.95, st.z - fz * 1.25); par.localToWorld(povA);
      povB.set(st.x + fx * 2.6, y + 0.3, st.z + fz * 2.6); par.localToWorld(povB);
    } else {
      // camera at angle V.ang from the Sprout's facing (0 = in front, PI/2 = its side, PI = behind), looking at the Sprout
      const fx = Math.sin(hS), fz = Math.cos(hS), a = hS + V.ang;
      povA.set(st.x + Math.sin(a) * V.dist, y + V.h, st.z + Math.cos(a) * V.dist); par.localToWorld(povA);
      povB.set(st.x + fx * V.ahead, y + V.look, st.z + fz * V.ahead); par.localToWorld(povB);
      // keep a trunk, log or wall from filling the screen: pull the camera in front of whatever stands between it and the Sprout
      if (getOccluders && (occFrame++ % 3 === 0 || !povInit)) {
        tmp.set(st.x, y + V.look, st.z); par.localToWorld(tmp);
        occDir.subVectors(povA, tmp); const D = occDir.length(); occDir.divideScalar(D || 1);
        occRay.set(tmp, occDir); occRay.far = D + 0.2; occRay.near = 0.25;
        const roots = sprouts().map((q) => q.creature && q.creature.root).filter(Boolean);
        let kk = 1;
        for (const hit of occRay.intersectObjects(getOccluders() || [], true)) {
          let n = hit.object, mine = false; while (n) { if (roots.includes(n)) { mine = true; break; } n = n.parent; }
          if (mine || !hit.object.visible || (hit.object.material && hit.object.material.transparent)) continue;
          kk = Math.max(0.22, (hit.distance - 0.18) / (D || 1)); break;
        }
        occK = kk;
      }
      if (occK < 1) povA.lerpVectors(tmp.set(st.x, y + V.look, st.z).applyMatrix4(par.matrixWorld), povA, occK);
    }
    const k = povInit ? 1 - Math.exp(-step * 3.2) : 1; povInit = true;   // smooth, never a snap (except on entry)
    povPos.lerp(povA, k); povLook.lerp(povB, k * 0.8 + (k === 1 ? 0.2 : 0));
    if (k === 1) { povPos.copy(povA); povLook.copy(povB); }
    camera.position.copy(povPos); controls.target.copy(povLook); camera.lookAt(povLook);
    if (labelEl) { const next = `${sp.name} · ${activityLabel(st, !!(restoreCreature && !cheerSeenAt && isWakingState(st)))}`; if (labelEl.textContent !== next) labelEl.textContent = next; }
    if (emoteEl && emoteEl.classList.contains('on')) { const s = screenOf(sp, 0.85); if (s && s.visible) { emoteEl.style.left = Math.round(s.x) + 'px'; emoteEl.style.top = Math.round(s.y) + 'px'; } }
  }
  function setView(v) {
    if (!VIEWS[v]) return false;
    const was = pov; view = v; pov = v !== 'free'; if (LS) { LS.set('sproutCam', v); LS.set('sproutPov', v === 'eyes'); }
    if (pov && was) { /* glide from the old angle to the new one */ } else povInit = false;
    if (following) { controls.enabled = !pov; if (!pov) followDist = clampDist(2.2); }
    paint(); return true;
  }
  function setPov(on) { return setView(on ? 'eyes' : 'free'); }
  function nextView() { return setView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]); }

  // After OrbitControls.update, adopt a user-changed distance so pinch/wheel sticks.
  function noteZoomIntent() { if (following) zoomIntent = true; }
  function adoptZoom() {
    if (!following || !zoomIntent) return;
    const L = camera.position.distanceTo(controls.target);
    zoomIntent = false;
    if (!Number.isFinite(L) || L < 0.5) return;
    followDist = clampDist(L);
    lastZoomAt = performance.now();
  }

  function state() {
    const sp = current();
    const st = sp && sp.creature && sp.creature.getState && sp.creature.getState();
    const scr = screenOf(sp);
    return {
      on: following,
      id: sp ? sp.id : null,
      name: sp ? sp.name : null,
      task: st ? st.task : null,
      label: activityLabel(st, !!(restoreCreature && !cheerSeenAt && isWakingState(st))),
      behavior: (sp && sp.creature && sp.creature.getBehavior && sp.creature.getBehavior()) || null,
      pendingCheer: !!restoreCreature,
      cheerSeen: !!cheerSeenAt,
      followDist,
      dist: camera.position.distanceTo(controls.target),
      lastInteract,
      sprout: scr,
      count: sprouts().length,
      view,
    };
  }

  function refresh() {
    if (following) {
      const list = sprouts();
      if (!list.length) { stop({ home: true }); return paint(); }
      if (!current()) { currentId = list[0].id; }
    }
    return paint();
  }

  function wireBtn(el, fire) {
    if (!el) return;
    let down = null, firedAt = 0;
    const block = (e) => { e.preventDefault(); e.stopPropagation(); };
    const run = () => { if (performance.now() - firedAt < 400) return; firedAt = performance.now(); fire(); };
    ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'click'].forEach((ev) => {
      el.addEventListener(ev, (e) => {
        block(e);
        if (ev === 'pointerdown' || ev === 'touchstart' || ev === 'mousedown') {
          down = { x: e.clientX, y: e.clientY };
          try { if (e.pointerId != null) el.setPointerCapture(e.pointerId); } catch (err) {}
        } else if (ev === 'pointerup' || ev === 'touchend') {
          const d = down; down = null;
          if (d && Math.hypot((e.clientX || d.x) - d.x, (e.clientY || d.y) - d.y) > 14) return;
          run();
        } else if (ev === 'click') run();
        else if (ev === 'pointercancel' || ev === 'touchcancel') down = null;
      }, { capture: true });
    });
  }

  wireBtn(btn, () => { toggle(); });
  if (menuBtn) menuBtn.addEventListener('click', (e) => { e.preventDefault(); toggle(); });
  if (labelEl) labelEl.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (following && sprouts().length > 1) cycle(); });
  if (chipsEl) chipsEl.addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (!b) return; e.preventDefault(); e.stopPropagation(); pick(+b.dataset.id); });
  if (povBtn) povBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); nextView(); });
  if (modesEl) modesEl.addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (!b) return; e.preventDefault(); e.stopPropagation(); setView(b.dataset.view); });
  if (actsEl) {
    actsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      interact(b.dataset.act);
    });
  }

  const canvas = renderer && renderer.domElement;
  if (canvas) {
    canvas.addEventListener('wheel', noteZoomIntent, { capture: true, passive: true });
    const pt = new Map();
    canvas.addEventListener('pointerdown', (e) => { pt.set(e.pointerId, [e.clientX, e.clientY]); }, { capture: true });
    const endP = (e) => { pt.delete(e.pointerId); };
    canvas.addEventListener('pointerup', endP, { capture: true });
    canvas.addEventListener('pointercancel', endP, { capture: true });
    canvas.addEventListener('pointermove', (e) => {
      if (!following || !pt.has(e.pointerId)) return;
      pt.set(e.pointerId, [e.clientX, e.clientY]);
      if (pt.size >= 2) noteZoomIntent();
      else if (e.buttons & 4) noteZoomIntent();   // middle-mouse dolly
    }, { capture: true });
  }

  paint();

  return {
    start, stop, toggle, cycle, pick, interact, tryTap, update, refresh, state, setPov, pov: () => pov, setView, nextView, view: () => view, views: () => VIEW_ORDER.slice(),
    adoptZoom, following: () => following,
    current,
    sprouts,
    screenOf,
  };
}
