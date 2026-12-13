// Fly mode: the player flies the camera around the island like a little drone.
//  - left on-screen joystick: move (forward / back / strafe), pushing it all the way flies faster
//  - drag anywhere else: look around
//  - ▲ / ▼ buttons: up and down
//  - keyboard: WASD or arrows to move, Q / E (or Space / Shift) down / up, mouse drag to look
// While flying, OrbitControls and the auto framing are paused. "Done flying" leaves the camera where it is (orbit from
// there); "Home view" glides back to the island view. The menu button stays reachable while flying.
import * as THREE from 'three';

const CSS = `
#flyBtn{position:fixed;left:calc(14px + env(safe-area-inset-left));top:calc(188px + env(safe-area-inset-top));width:48px;height:48px;border-radius:18px;border:1.5px solid var(--rim,rgba(255,255,255,.7));
  background:linear-gradient(160deg,rgba(255,255,255,.55),rgba(215,208,232,.42));backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);
  box-shadow:0 8px 22px rgba(60,40,90,.18),inset 0 1px 0 rgba(255,255,255,.9);display:flex;align-items:center;justify-content:center;z-index:20;padding:0;cursor:pointer;touch-action:manipulation}
#flyBtn svg{width:24px;height:24px;display:block;filter:drop-shadow(0 1.5px 2px rgba(70,55,100,.35));pointer-events:none}
body.menu-open #flyBtn,body.pl-on #flyBtn,body.house-mode #flyBtn,body.fly-on #flyBtn{display:none}
body.fly-on:not(.menu-open) #menuBtn{z-index:35}
body.fly-on.menu-open #fly{display:none}
body.fly-on #recenterBtn,body.fly-on #houseBtn,body.fly-on #sproutViewBtn,body.fly-on #sproutViewModes,body.fly-on #hint,body.fly-on #sgBtn,body.fly-on #sgPanel,body.fly-on .fps-chip{visibility:hidden!important}
#fly{position:fixed;inset:0;z-index:30;display:none;font-family:Nunito,system-ui,sans-serif;touch-action:none}
body.fly-on #fly{display:block}
#fly .fly-look{position:absolute;inset:0;cursor:grab;touch-action:none}
#fly .fly-look:active{cursor:grabbing}
#fly .fly-stick{position:absolute;left:calc(26px + env(safe-area-inset-left));bottom:calc(30px + env(safe-area-inset-bottom));width:132px;height:132px;border-radius:50%;touch-action:none;
  background:radial-gradient(circle,rgba(255,255,255,.22),rgba(255,255,255,.38));border:2px solid rgba(255,255,255,.75);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 8px 24px rgba(40,30,70,.25)}
#fly .fly-stick::before{content:'';position:absolute;inset:18px;border-radius:50%;border:2px dashed rgba(255,255,255,.45)}
#fly .fly-knob{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle at 35% 30%,#fff,#e6e0f2);box-shadow:0 6px 14px rgba(40,30,70,.35),inset 0 -3px 0 rgba(120,100,160,.2)}
#fly .fly-ud{position:absolute;right:calc(22px + env(safe-area-inset-right));bottom:calc(34px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:14px}
#fly .fly-b{width:62px;height:62px;border-radius:50%;border:0;font:inherit;font-size:24px;font-weight:900;color:#5b5378;cursor:pointer;touch-action:none;padding:0;
  background:radial-gradient(circle at 35% 30%,#fff,#ebe6f4);box-shadow:0 6px 14px rgba(40,30,70,.3),inset 0 -3px 0 rgba(120,100,160,.18)}
#fly .fly-b.on{transform:scale(.92);background:radial-gradient(circle at 35% 30%,#fff,#d9f5c4)}
#fly .fly-b small{display:block;font-size:10px;font-weight:900;margin-top:-4px}
#fly .fly-top{position:absolute;right:calc(14px + env(safe-area-inset-right));top:calc(14px + env(safe-area-inset-top));display:flex;flex-direction:column;align-items:flex-end;gap:8px}
#fly .fly-homev{border:0;border-radius:999px;padding:9px 14px;min-height:40px;font:inherit;font-size:13px;font-weight:900;color:#5b5378;background:rgba(255,255,255,.8);box-shadow:0 4px 12px rgba(40,30,70,.2);cursor:pointer}
#fly .fly-done{border:0;border-radius:999px;padding:11px 18px;min-height:44px;
  font:inherit;font-size:15px;font-weight:900;color:#fff;background:linear-gradient(135deg,#8fe14b,#4fc493);box-shadow:0 6px 18px rgba(79,196,147,.35);cursor:pointer}
#fly .fly-tip{position:absolute;left:50%;top:calc(16px + env(safe-area-inset-top));transform:translateX(-50%);padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.75);
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:13px;font-weight:800;color:#3b3355;white-space:nowrap;pointer-events:none;transition:opacity .6s}
@media (max-width:640px){#fly .fly-tip{top:auto;bottom:calc(178px + env(safe-area-inset-bottom));font-size:12px}}
@media (hover:hover) and (pointer:fine){#fly .fly-stick{width:112px;height:112px}}
`;
const PLANE = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 13.5 21 4l-5.5 17-3.5-6.5z"/><path d="M12 14.5 21 4"/></svg>`;

export function createFlyCam({ camera, controls, getIsland, onEnter = () => {}, onExit = () => {}, onHome = () => {}, canFly = () => true } = {}) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'flyBtn'; btn.type = 'button'; btn.title = 'Fly around (F)'; btn.setAttribute('aria-label', 'Fly around the island'); btn.innerHTML = PLANE;
  const ui = document.createElement('div'); ui.id = 'fly';
  ui.innerHTML = `<div class="fly-look"></div><div class="fly-tip">Joystick to fly · drag to look · ▲▼ up and down</div>
    <div class="fly-stick" aria-label="Fly joystick"><div class="fly-knob"></div></div>
    <div class="fly-ud"><button class="fly-b" data-d="1" aria-label="Fly up">▲<small>UP</small></button><button class="fly-b" data-d="-1" aria-label="Fly down">▼<small>DOWN</small></button></div>
    <div class="fly-top"><button class="fly-done" type="button">✓ Done flying</button><button class="fly-homev" type="button">🏠 Home view</button></div>`;
  document.body.append(btn, ui);
  const $ = (s) => ui.querySelector(s);
  const look = $('.fly-look'), stick = $('.fly-stick'), knob = $('.fly-knob'), tip = $('.fly-tip');

  let on = false, yaw = 0, pitch = 0, vert = 0;
  const joy = { x: 0, y: 0, id: null }, keys = new Set(), vel = new THREE.Vector3(), lookPtr = { id: null, x: 0, y: 0 };
  const down = new THREE.Raycaster(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
  let groundT = 0, ground = null, tipTimer = 0;
  const isGround = (o) => { for (let i = 0; o && i < 3; i++, o = o.parent) if (/Grass_Top|Island_Base|Pond_Water|Rock_Base|Ground/.test(o.name || '')) return o.visible !== false; return false; };

  function enter() {
    if (on || !canFly()) return; on = true; onEnter();
    controls.enabled = false;
    camera.getWorldDirection(tmp); yaw = Math.atan2(tmp.x, tmp.z); pitch = Math.asin(THREE.MathUtils.clamp(tmp.y, -1, 1));
    vel.set(0, 0, 0); joy.x = joy.y = 0; vert = 0; keys.clear(); knob.style.transform = '';
    document.body.classList.add('fly-on'); tip.style.opacity = '1'; clearTimeout(tipTimer); tipTimer = setTimeout(() => { tip.style.opacity = '0'; }, 5000);
  }
  function exit() {
    if (!on) return; on = false; joy.id = lookPtr.id = null; keys.clear(); vert = 0;
    document.body.classList.remove('fly-on'); ui.querySelectorAll('.fly-b.on').forEach((b) => b.classList.remove('on'));
    // hand a sensible orbit target back to the controls, then let the page fly home
    camera.getWorldDirection(tmp); controls.target.copy(camera.position).addScaledVector(tmp, 4);
    controls.enabled = true; onExit();
  }
  btn.addEventListener('click', enter);
  $('.fly-done').addEventListener('click', () => exit());   // stay where you are
  $('.fly-homev').addEventListener('click', () => { exit(); onHome(); });

  // joystick
  const R = () => stick.getBoundingClientRect().width / 2;
  function joyMove(e) { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = R() - 10;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > rad) { dx *= rad / d; dy *= rad / d; }
    joy.x = dx / rad; joy.y = dy / rad; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); joyMove(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', joyEnd); stick.addEventListener('pointercancel', joyEnd);
  // look
  look.addEventListener('pointerdown', (e) => { if (lookPtr.id != null) return; lookPtr.id = e.pointerId; lookPtr.x = e.clientX; lookPtr.y = e.clientY; look.setPointerCapture(e.pointerId); });
  look.addEventListener('pointermove', (e) => { if (e.pointerId !== lookPtr.id) return; const s = 3.2 / Math.max(320, Math.min(innerWidth, innerHeight));
    yaw -= (e.clientX - lookPtr.x) * s; pitch = THREE.MathUtils.clamp(pitch - (e.clientY - lookPtr.y) * s, -1.45, 1.45); lookPtr.x = e.clientX; lookPtr.y = e.clientY; });
  const lookEnd = (e) => { if (e.pointerId === lookPtr.id) lookPtr.id = null; };
  look.addEventListener('pointerup', lookEnd); look.addEventListener('pointercancel', lookEnd);
  look.addEventListener('wheel', (e) => { e.preventDefault(); camera.getWorldDirection(tmp); camera.position.addScaledVector(tmp, -e.deltaY * 0.004); }, { passive: false });
  // up / down (hold)
  ui.querySelectorAll('.fly-b').forEach((b) => {
    const d = +b.dataset.d;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); vert = d; });
    const up = () => { b.classList.remove('on'); if (vert === d) vert = 0; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
  // keyboard
  addEventListener('keydown', (e) => {
    const t = e.target; if (t && t.closest && t.closest('input,textarea,[contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (!on || document.body.classList.contains('menu-open')) { if (!on && k === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.body.classList.contains('pl-on') && !document.body.classList.contains('menu-open')) enter(); return; }
    if (k === 'escape' || k === 'f') { exit(); e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); keys.add(k); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  }, true);
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  function update(dt) {
    if (!on) return;
    dt = Math.min(dt, 0.1);
    const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const kz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    const ky = (keys.has('e') || keys.has(' ') ? 1 : 0) - (keys.has('q') || keys.has('shift') ? 1 : 0);
    const mx = THREE.MathUtils.clamp(joy.x + kx, -1, 1), mz = THREE.MathUtils.clamp(joy.y + kz, -1, 1), my = THREE.MathUtils.clamp(vert + ky, -1, 1);
    const push = Math.hypot(mx, mz), speed = 2.2 * (push > 0.92 ? 1.8 : 1);
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw)); right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    tmp.set(0, 0, 0).addScaledVector(fwd, -mz * speed).addScaledVector(right, mx * speed); tmp.y = my * 1.8;
    vel.lerp(tmp, 1 - Math.exp(-dt * 6));   // a little easing so it glides
    camera.position.addScaledVector(vel, dt);
    // stay in the sky around the island: not too far, not under the ground or the island's underside
    const isl = getIsland(); const c = isl ? isl.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
    tmp.subVectors(camera.position, c); const hd = Math.hypot(tmp.x, tmp.z);
    if (hd > 26) { camera.position.x = c.x + tmp.x * 26 / hd; camera.position.z = c.z + tmp.z * 26 / hd; }
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, c.y - 8, c.y + 22);
    groundT -= dt; if (isl && groundT <= 0) { groundT = 0.1;
      down.set(tmp.set(camera.position.x, camera.position.y + 30, camera.position.z), new THREE.Vector3(0, -1, 0)); down.far = 60;
      const hits = down.intersectObject(isl, true).filter((h) => isGround(h.object));
      if (hits.length) {   // and from below for the underside (a ray from above can't see it: it faces down)
        down.set(tmp.set(camera.position.x, camera.position.y - 30, camera.position.z), new THREE.Vector3(0, 1, 0));
        const under = down.intersectObject(isl, true).filter((h) => isGround(h.object));
        ground = { top: hits[0].point.y, bot: under.length ? under[0].point.y : hits[0].point.y - 1.5 };
      } else ground = null; }
    // keep out of the island's body: above the ground (+ a little), or below its rocky underside
    if (ground) { const y = camera.position.y, top = ground.top + 0.18, bot = ground.bot - 0.18;
      if (y < top && y > bot) camera.position.y = (y - bot > (top - bot) * 0.35) ? top : bot; }
    camera.up.set(0, 1, 0);
    tmp.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(camera.position);
    camera.lookAt(tmp);
  }
  return { update, active: () => on, enter, exit, state: () => ({ on, yaw, pitch, pos: camera.position.toArray().map((v) => +v.toFixed(2)) }), _joy: joy };
}
