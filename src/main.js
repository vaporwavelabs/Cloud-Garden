import { installGuards, reportError, notify } from './ui/guard.js';
installGuards();
import { installTheme, setTheme, getTheme, THEME_EVENT } from './ui/theme.js';
installTheme();
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createLighting } from './lighting/dayNight.js';
import { createWeatherFx, STATES, windVector } from './weather/weatherFx.js';
import { createLiveWeather, astro, localTime, compass } from './weather/liveWeather.js';
import { createGameWeather } from './weather/gameWeather.js';
import { WeatherCard3D } from './ui/weather-card.js';
import { createBackdrop } from './ui/backdrop.js';
import { createCardPanels, PANEL_NAMES } from './ui/card-panels.js';
import { mountClockPicker } from './ui/views.js';
import { createFpsChip } from './ui/fps-chip.js';
import { createLocation, createPlaceWeather } from './ui/location.js';
import { createAdvisory } from './ui/advisory.js';
import { createGarden, SEEDS, VITAS, varietyId, varietyName, varietyTraits } from './ui/sprouts.js';
import { createGardenGame } from './ui/garden-game.js';
import { createSproutView } from './ui/sprout-view.js';
import { createFlyCam } from './ui/fly-cam.js';
import { createExplore } from './ui/explore.js';
import { hasUiLayout, clearUiLayout } from './ui/ui-edit.js';
import { createProfile } from './ui/profile.js';
import { createVoiceSystem, attachVoiceToggle } from './creature/voice.js';
import { createAmbience, attachAmbienceToggle } from './ui/ambience.js';
import { preloadCreature } from './creature/creature.js';
import { loadModel, MeshoptDecoder } from './ui/gltf-json.js';
import { createPlantLevel } from './ui/plant-level.js';
import { FluidSim, IslandCollider } from './fluid/fluid-core.js';
import { FluidRenderer, FluidPass } from './fluid/fluid-render.js';
import { createGfx } from './engine/gfx.js';
import { createAssets } from './engine/assets.js';

const params = new URLSearchParams(location.search);
const TEST = params.has('test');
// Cloud Garden: no real-world forecast. The island has its own clock and weather that changes by itself (weather/gameWeather.js).
// island level: the boot loader picks one level (?level=N or the player's saved choice) and loads only that island's model
const LEVEL = Math.max(1, Math.min(3, +(window.__boot && window.__boot.level) || +params.get('level') || 1));
const gw = createGameWeather({ level: LEVEL, store: (() => { try { return localStorage; } catch (e) { return null; } })() });
window.__level = LEVEL;          // deterministic stepping driven by window.__api.advance()
const QUALITY = { high: { fluid: 3000, layer: [4, 2], fluidScale: 0.75, petals: 260, pr: 2, look: 'med' },    // look = lighting/weather preset
                  low:  { fluid: 800,  layer: [3, 1], fluidScale: 0.5, petals: 90,  pr: 1, look: 'low' } };
let quality = params.get('quality') === 'low' ? 'low' : 'high';
let Q = QUALITY[quality];

// ------------------------------------------------------------------ renderer / scene (same look as viewer.html)
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
catch (e) { window.__fiFatal && window.__fiFatal('3D graphics are not available', 'This browser or device could not create a WebGL view (' + (e && e.message || e) + '). Try another browser, or turn on hardware acceleration.'); throw e; }
// GPU reset / driver hiccup: pause, tell the user, and recover when the browser restores the context (or offer a reload)
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { renderer.setAnimationLoop(null); } catch (er) {} reportError('Graphics', 'WebGL context lost', { quiet: true }); notify('Graphics paused: the GPU reset.', 'It will resume automatically. Reload if it stays blank.'); window.__fiContextLost = (window.__fiContextLost || 0) + 1; });
renderer.domElement.addEventListener('webglcontextrestored', () => { notify('Graphics restored.'); if (!document.hidden && typeof loop === 'function') { last = performance.now(); renderer.setAnimationLoop(loop); } });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;   // the sprout peeking out of the house window is clipped at the sill
document.body.appendChild(renderer.domElement);
// graphics engine: device tier, texture manager, per-level looks, adaptive render scale (engine/gfx.js)
const gfx = createGfx(renderer, { getQuality: () => quality, getPixelCap: () => Q.pr,
  onScale: () => { renderer.setSize(innerWidth, innerHeight); try { lighting.setSize(innerWidth, innerHeight); } catch (e) {} } });
window.__gfx = gfx;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.05, 400);
const HOME_POS = new THREE.Vector3(-0.124, 4.48, 11.985), HOME_TARGET = new THREE.Vector3(-0.124, 1.48, -0.04);
// Level 2: the island grew toward the camera (its centre sits at z 1.55) and wider, so the home view looks at the new centre from a little higher
if (LEVEL === 2) { HOME_TARGET.set(0, 1.2, 1.4); HOME_POS.set(0, 8.2, 13.2); }   // higher, like the phone reference
if (LEVEL === 3) { HOME_TARGET.set(0.1, 0.8, 0.5); HOME_POS.set(0.1, 13.5, 9.5); }   // the lagoon from high up, as in the reference image
camera.position.copy(HOME_POS);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME_TARGET); controls.enableDamping = true; controls.dampingFactor = 0.06; controls.rotateSpeed = 0.45; controls.minDistance = 3; controls.maxDistance = 40;
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
controls.update();
let lastManualOrbit = 0, recTween = null, recProgrammatic = false, userOrbitActive = false;
let sproutView = null, flyCam = null, explore = null, profile = null;
function markUserOrbit() {
  // only OrbitControls 'start' (two-finger / right-drag / wheel) is a genuine user orbit.
  // 'end' also fires on a lone pointercancel (viewport resize, iframe load) — ignore those.
  if (recProgrammatic || !controls.enabled) return;
  if (sproutView && sproutView.following()) return;
  if (recTween) cancelRecenterTween(false);
  userOrbitActive = true;
  lastManualOrbit = performance.now();
}
controls.addEventListener('start', markUserOrbit);
controls.addEventListener('end', () => {
  if (!userOrbitActive) return;
  userOrbitActive = false;
  if (!recProgrammatic && controls.enabled) lastManualOrbit = performance.now();
});

// ------------------------------------------------------------------ look: Game Dev's day/night lighting + weather (lighting/, weather/)
// lighting owns sky, env, key/rim/hemi lights, fog, god rays, bloom, tone mapping and the composer.
const lighting = createLighting(renderer, scene, camera, { quality: Q.look, hours: 16, radius: 8 });
const fx = createWeatherFx(scene, lighting, { quality: Q.look, swayPetals: false });   // autoRebake (watch: Island node) is set in attachModel once the GLB exists
const FLUID_MAX = QUALITY.high.fluid, FLUID_R = 0.05;
const fluidSim = new FluidSim(FLUID_MAX);
const fluidRender = new FluidRenderer(FLUID_MAX, FLUID_R);
// fluid surface is composited into their HDR chain right after the atmosphere pass (before bloom + ACES output),
// depth-tested against the atmosphere pass's scene depth
const fluidPass = new FluidPass(fluidRender, camera, { scale: Q.fluidScale, depthSource: () => lighting.passes.atmosphere.depthTex });
fluidPass.useAtmosphereFog(lighting);   // SPH water isn't in the atmosphere pass's scene render -> fog it in its own composite
lighting.composer.insertPass(fluidPass, 1);
lighting.setSize(innerWidth, innerHeight);
const FLUID_OK = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
const wind = { x: 0, z: 0, ms: 0 };   // current weather wind (m/s, blowing toward), fed to petals + spray
// ------------------------------------------------------------------ physics world
const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
world.broadphase = new CANNON.SAPBroadphase(world); world.allowSleep = true; world.solver.iterations = 6;
const G_ISLAND = 1, G_PETAL = 2, G_CLOUD = 4;
const petalMat = new CANNON.Material('petal'), groundMat = new CANNON.Material('ground');
world.addContactMaterial(new CANNON.ContactMaterial(petalMat, groundMat, { friction: 0.9, restitution: 0.05 }));

const stats = { detached: 0, spawned: 0, waterEmitted: 0, waterHits: 0, waterHitsNearPool: 0, cloudPokes: 0, petalCloudHits: 0, landedOnGrass: 0, landedOnClouds: 0, simMs: 0, fps: 0, agitation: 0, maxAgitation: 0 };
let islandObj, islandBody, islandRestPos = new CANNON.Vec3(), islandMass = 40;
let waterfallMesh, lipLocal = new THREE.Vector3(), lipDirLocal = new THREE.Vector3(0, 0, 1);
const lanternGlows = [];           // additive glow sprites over the lanterns (hidden in house mode)
let canopyPoints = [];             // island-local points on the canopy surface (spawn sites)
let cloudInfos = [];               // { obj, rest, x,v (spring), s,vs (squash), hits:[Vector4], amps:[], uniforms }
let hf = null;                     // cloud surface heightfield { x0, z0, es, nx, nz, h:Float32Array, owner:Int16Array }
let poolCenter = new THREE.Vector3();
const SPIN_MAX = 0.8, SPIN_DAMP = 1.3;   // island turning: top speed (rad/s) and how quickly a spin eases out
let pondWater = null, pondT = 0;
// Level 2 walk data: the Sprouts' walk map and no-go zones (pond + its drinking spot) for the bigger island
const L2 = LEVEL >= 2 ? { walkmapUrl: new URL(`./creature/walkmap_l${LEVEL}.json`, import.meta.url).href, zones: null } : null;   // Level 2 and up bring their own walk map + zones
const L2_READY = L2 ? fetchJSONRetry(new URL(`./creature/zones_l${LEVEL}.json`, import.meta.url).href).then((j) => { L2.zones = j.zones; L2.pond = j.pond; L2.lagoon = j.lagoon || null; return j; }) : Promise.resolve(null);
function fetchJSONRetry(url) { const f = window.__boot && window.__boot.fetchAsset; return (f ? f(url) : fetch(url)).then((r) => (r.json ? r.json() : JSON.parse(new TextDecoder().decode(r)))); }
const petals = [];                 // { kind:'orig'|'inst', obj|idx, body, attached, threshold, localMatrix, phase }
let petalInst, petalGeo, petalMatThree;
let simTime = 0;

// ------------------------------------------------------------------ Cloud Garden launcher (mascot while loading -> logo + Play)
const SKIP_INTRO = TEST || params.has('place') || params.has('skipintro');
// The launcher (mascot, progress bar, network status, Play) lives in the boot loader in index.html so it shows and
// animates before any game code has downloaded. Without the boot loader (a test page importing main.js) it is a no-op.
const launcher = (window.__boot && window.__boot.launcher) || { progress() {}, fail() {}, ready(cb) { cb(); }, hide() {} };
if (SKIP_INTRO && launcher.remove) launcher.remove();
const hud = document.getElementById('hud');
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);   // the island and Sprout models are meshopt-compressed (tools/optimize-models.mjs)
let creature = null, root0 = null;
loadModel(loader, (window.__boot && window.__boot.islandUrl) || './floating_island.gltf', async (gltf) => {
  const root = gltf.scene; scene.add(root); root.updateMatrixWorld(true); root0 = root; if (LAB) root.visible = false;   // the lab never shows the island
  if (L2) { try { await L2_READY; } catch (e) { console.warn('level 2 zones failed', e); } }
  islandObj = root.getObjectByName('Island');   // identity in the glTF scene; physics moves this node, not root
  cloudTextures(root, params.get('clouds') || 'shared');   // Thalrex picked one shared texture set for all clouds (2026-12-20, ~43 MB less); ?clouds=full keeps each cloud's own
  gfx.adopt(root, { level: LEVEL });   // textures: colour space, wrapping, filtering, size budget, GPU upload; Level 2 material looks
  pondWater = root.getObjectByName('Pond_Water') || null;
  if (pondWater && L2 && L2.lagoon) setupRipples(pondWater);
  lighting.attachModel(root, { windowLightParent: islandObj });   // window light rides the spinning island
  setupIsland(root); setupClouds(root); setupPetals(root); setupFluid(root); setupLanternGlow(root);
  // physics drives the petals -> no wind-sway hook on them; rain/snow height map auto-rebakes when the Island node moves
  fx.attachModel(root, renderer, { swayPetals: false, autoRebake: { interval: 0.5, watch: islandObj } });
  // card: stand behind the island, bottom sunk into the cloud sea
  // (card v2) the plane always sits beyond the island's bounding sphere, so the island, tree and house are in front of it from any angle
  { const ib = new THREE.Box3().setFromObject(islandObj); window.__cardFit = card.fit(islandObj, { bottomY: ib.min.y - 1.95 }); frameHome(true); }
  // Sprouts are planted from the menu (none at load); saved ones come back
  garden = createGarden({ scene, islandObj, loader, voice, ...(L2 ? { zones: L2.zones, creatureOpts: { walkmapUrl: L2.walkmapUrl, ...(L2.lagoon ? { lagoon: L2.lagoon, onRipple: addRipple } : {}) } } : {}), onEvent: (sp, e) => { if (game) game.onEvent(sp, e); }, onRemove: (sp) => { if (game) game.onRemove(sp); }, getHours: () => lighting.getHours(), getWeather: getWeatherForSprouts, onChange: () => { try { gfx.adopt(scene); } catch (e) {} creature = garden.list.find(s => s.ready)?.creature || null; window.__creature = creature; renderSproutUI(); },
    // my SPH water spreads ~0.25 onto both stream banks: measured wet footprint as an extra no-go polygon (spring + stream come from DEFAULT_AVOID_ZONES)
    extraZones: [{ id: 'stream-overflow', type: 'polygon', points: [[-1.25, 1.5], [-1.2, 1.4], [-1.1, 1.25], [-1.05, 1.2], [-0.85, 1], [-0.75, 0.95], [-0.65, 0.95], [-0.5, 1], [-0.35, 1.15], [-0.35, 1.35], [-0.4, 1.6], [-0.5, 1.85], [-0.7, 1.85], [-0.9, 1.8], [-1.15, 1.65], [-1.2, 1.6], [-1.25, 1.55]] }] });
  window.__garden = garden;
  // Sprout Garden: needs, levels, seed drops, shop and cross-breeding (ui/garden-game.js)
  game = createGardenGame({ garden, voice, getWeather: getWeatherForSprouts, isNight: () => (lighting.state.sunUp ?? 1) < 0.35, notify,
    onViewSprout: (sp) => { if (sproutView) sproutView.pick(sp.id); }, onExplore: (sp) => { if (explore) explore.open(sp); }, onProfile: (sp, tab) => { if (profile) profile.open(sp, tab); }, openPlantMenu: () => { if (plantLevel && plantLevel.start()) return; setMenu(true); setTimeout(() => $('sproutSec').scrollIntoView({ block: 'start', behavior: 'smooth' }), 350); },
    onChange: () => renderSproutUI(), onLevelUp: (sp, lvl) => { if (lvl >= 2) unlockIsland(Math.min(3, lvl), sp); } });
  // a Sprout that already reached level 2 before islands could grow unlocks Level 2 too (quietly; the menu shows it)
  if (maxSproutLevel() >= 2 && envUnlocked() < Math.min(3, maxSproutLevel())) unlockIsland(Math.min(3, maxSproutLevel()), null, true);
  renderLevelSeg();
  // Explore mode: a Sprout leaves the island to forage in the Lowlands (own renderer; the island loop pauses meanwhile)
  // Asset manager: only the area on screen keeps its graphics in GPU memory (engine/assets.js).
  // While a Sprout is in the Lowlands the island's textures and meshes are unloaded; they come back on return.
  assets = createAssets({ renderer, onChange: () => renderAssetInfo() });
  assets.define('island', { label: (LEVEL_NAMES[LEVEL] || 'Island') + ' island', roots: () => [scene] });
  assets.define('lowlands', { label: 'Lowlands', info: () => (explore && explore.memory ? explore.memory() : null) });
  window.__assets = assets;
  explore = createExplore({ game, garden, notify, labOnly: () => LAB, leaveLab: () => leaveLab(),
    onStart: () => { if (flyCam && flyCam.active()) flyCam.exit(); if (sproutView && sproutView.following()) sproutView.stop({ home: false }); assets.unload('island'); },
    onEnd: () => { last = performance.now(); if (!LAB) assets.load('island'); } });
  { let tries = 0; const iv = setInterval(() => { if (++tries > 25) { clearInterval(iv); return; } if (!garden || !garden.list.length || !garden.list.every((s) => s.ready)) return; clearInterval(iv); try { explore.tripCheck(); explore.awayCheck(); } catch (e) { /* no report this time */ } }, 3000); }   // what the roaming Sprout did while the game was closed
  window.__explore = explore; wireUiMenu();
  profile = createProfile({ game, garden, onExplore: (sp) => { if (explore) explore.open(sp); }, onView: (sp) => { if (sproutView) sproutView.pick(sp.id); } }); window.__profile = profile;
  // Player & saves: progress is saved on this device every few seconds (and to the viewer's own storage in the preview);
  // a backup file carries it anywhere
  { const B = window.__boot, P = B && B.profiles, line = $('saveLine');
    const upd = () => { if (!P || !line) return; const t = P.savedAt(), who = P.current().name; const s = t ? Math.round((Date.now() - t) / 1000) : -1;
      line.textContent = `${who ? who + ' · ' : ''}${t ? `Saved ✓ ${s < 10 ? 'just now' : s < 60 ? s + ' s ago' : Math.round(s / 60) + ' min ago'}` : 'Saved ✓ on this device'}${P.cloudOn() ? (B.studyBuddy ? ' · saved to Study Buddy' : ' · synced to your account') : ''}${B.imported ? ' · backup loaded' : ''}`; };
    setInterval(upd, 5000); upd();
    $('saveBackup').onclick = () => { if (!P) return; try { game.save(); } catch (e) {} const d = P.exportAll(), url = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `cloud-garden-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify('Backup saved', 'Load it here, or on another device, from Menu → Player & saves.'); upd(); };
    $('loadBackup').onclick = () => $('loadFile').click();
    $('loadFile').onchange = (e) => { const f = e.target.files && e.target.files[0]; if (!f || !P) return; f.text().then((t) => { if (!P.importAll(t)) notify('That file is not a Cloud Garden backup.'); else notify('Loading your backup…'); }); e.target.value = ''; }; }
  window.__game = game; renderSproutUI();
  window.__fiBooted = true; const fatal = document.getElementById('fiFatal'); if (fatal) fatal.remove();
  const restoreP = TEST ? Promise.resolve() : garden.restore().catch(e => console.error('sprout restore failed', e));
  // Cloud Garden planting level (ui/plant-level.js)
  plantLevel = createPlantLevel({ scene, camera, renderer, controls, getIsland: () => islandObj, getClouds: () => cloudInfos.map((c, i) => ({ obj: c.mesh || c.obj, i })),
    hitCloud, game, garden, homeFrame: () => computeHomeFrame(), applyPose, notify, getFly: () => flyCam,
    onStart: () => { try { if (flyCam && flyCam.active()) flyCam.exit(); if (sproutView && sproutView.following()) sproutView.stop({ home: false }); if (profile && profile.isOpen()) profile.close(); game.setOpen(false); setMenu(false); } catch (e) {} },
    onDone: (ok, sp) => { LS.set('hintDone', true); renderSproutUI(); startLocation(); if (ok && sp && sproutView) setTimeout(() => {}, 0); } });
  window.__plantLevel = plantLevel;
  launcher.progress(0.85);
  preloadCreature(undefined, loader).catch(() => {}).then(() => restoreP).then(() => launcher.ready(() => {
    try { voice.unlock(); } catch (e) {} plantLevel.sfx.unlock();
    // a returning player (Sprouts already planted) gets a short swoop and a hello, not the long glide and the planting level
    const returning = garden.list.length > 0;
    if (window.__boot && window.__boot.lab) { launcher.hide(); startLocation(); openBattleLab(); return; }   // Battle Lab picked on the start screen: no island intro
    launcher.hide(); introGlide(() => { if (!SKIP_INTRO && !returning) plantLevel.start({ intro: true }); else { startLocation(); if (!SKIP_INTRO) greetPlayer(); } }, returning ? 1.8 : 0);
  }));
  renderCard();
  hud.textContent = 'Ready'; window.__ready = true;
}, (xe) => { if (xe && xe.lengthComputable && xe.total) launcher.progress(0.3 + 0.55 * xe.loaded / xe.total); }, (e) => { launcher.fail(); hud.textContent = 'Failed to load model: ' + (e && e.message || e); reportError('Island model', e, { quiet: true }); window.__fiFatal && window.__fiFatal('The island model could not load', 'The island model could not be read (' + (e && e.message || e) + '). Reload to try again.'); });

function localBox(obj, relTo) {   // bbox of obj geometry in relTo's local space
  const box = new THREE.Box3(), inv = new THREE.Matrix4().copy(relTo.matrixWorld).invert(), v = new THREE.Vector3();
  obj.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(m); box.expandByPoint(v); } });
  return box;
}

// ------------------------------------------------------------------ island levels: as the Sprouts level up, so does their island
const LEVEL_NAMES = { 1: 'Cherry Hill', 2: 'Redwood Pond', 3: 'Lagoon Isles' };
const LEVEL_BLURB = { 2: 'a bigger island with a lily pond, a dock, stone paths and redwoods', 3: 'a turquoise lagoon of white-sand islands with a thatched hut, palms and rowboats' };
const readLS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
function envUnlocked() { const P = window.__boot && window.__boot.profiles; if (P && P.unlocked) return P.unlocked(); return Math.max(1, Math.min(3, +readLS('sg.envLevel', 1) || 1)); }   // boot's DEV_UNLOCK_ALL opens every level while in development
function maxSproutLevel() { const g = readLS('sg.game', {}); return Math.max(1, ...Object.values((g && g.stats) || {}).map((s) => +(s && s.level) || 1)); }
function goToLevel(n) { const P = window.__boot && window.__boot.profiles; if (P && P.setLevel) { P.setLevel(n); return; }
  try { localStorage.setItem('sg.level', String(n)); } catch (e) {} const u = new URL(location.href); u.searchParams.delete('level'); location.href = u.href; }
function unlockIsland(n, sp, quiet) {
  if (envUnlocked() >= n) return; try { localStorage.setItem('sg.envLevel', String(n)); } catch (e) {} renderLevelSeg();
  if (quiet || LEVEL >= n) return; showGrowCard(n, sp);
}
function showGrowCard(n, sp) {
  if (document.getElementById('growCard')) return;
  const d = document.createElement('div'); d.id = 'growCard'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Your island can grow');
  d.innerHTML = `<div class="gc-in"><div class="gc-t">🌳 Your island can grow!</div><div class="gc-s"></div><div class="gc-b"><button class="gc-go">Grow the island</button><button class="gc-later">Later</button></div></div>`;
  d.querySelector('.gc-s').textContent = `${sp ? sp.name + ' reached level ' + n + '.' : 'A Sprout reached level ' + n + '.'} Level ${n}, ${LEVEL_NAMES[n]}, is ${LEVEL_BLURB[n] || 'a new island'}.`;
  d.querySelector('.gc-go').onclick = () => { d.querySelector('.gc-s').textContent = 'Growing the island…'; try { game && game.save && game.save(); } catch (e) {} setTimeout(() => goToLevel(n), 150); };
  d.querySelector('.gc-later').onclick = () => { d.remove(); notify('You can grow the island any time.', 'Menu → Island → Level ' + n); };
  document.body.appendChild(d);
}
let assets = null;
// the Battle Lab is its own level (start screen tile or ?lab=1): no island level is selected and the island is never shown
const LAB = !!(window.__boot && window.__boot.lab);
function leaveLab() { const u = new URL(location.href); u.searchParams.delete('lab'); u.searchParams.delete('level'); location.href = u.href; }   // back to the start screen to choose an island
function goToLab() { const u = new URL(location.href); u.searchParams.set('lab', '1'); u.searchParams.delete('level'); location.href = u.href; }
/** Screen layout (menu): edit, reset and show whether a saved layout is in use */
function renderUiLine() { const e = document.getElementById('uiLine'); if (e) e.textContent = hasUiLayout() ? '💾 Your saved layout is in use.' : 'Standard layout in use.'; }
function wireUiMenu() { const ed = document.getElementById('uiEdit'), rs = document.getElementById('uiReset'); if (!ed) return; renderUiLine();
  ed.onclick = () => { setMenu(false); if (explore && explore.active() && explore.state() && explore.state().phase === 'play') { explore.editUI(true); return; } window.__uiEditNext = true; notify('Screen layout', 'Opening the Battle Lab so you can move things on the real screen. Start the trip and the editor opens.'); openBattleLab(); };
  rs.onclick = () => { if (explore && explore.resetUI) explore.resetUI(); else clearUiLayout(); renderUiLine(); notify('Screen layout', 'Back to the standard layout.'); }; }
function renderAssetInfo() { const e = document.getElementById('assetInfo'); if (e && assets) e.textContent = '📦 In memory now: ' + assets.summary(); }
/** the Battle Lab (dev level) straight from the menu: the island is unloaded while it runs */
function openBattleLab() {
  const go = (n) => { const sp = garden && garden.list.find((x) => x.ready); if (sp && explore) { setMenu(false); explore.open(sp, 'battlelab'); return; }
    if (garden && garden.list.length && n > 0) { setTimeout(() => go(n - 1), 500); return; }
    notify('The Battle Lab needs a grown Sprout.', 'Pick an island level and plant one first. It will lead the soldiers.'); if (LAB && root0) root0.visible = true; };
  go(40);
}
function renderLevelSeg() {
  const seg = document.getElementById('levelSeg'); if (!seg) return; const unl = envUnlocked(); seg.textContent = '';
  for (let n = 1; n <= 3; n++) { const b = document.createElement('button'); b.type = 'button'; b.textContent = (n > unl ? '🔒 ' : '') + 'Level ' + n; b.title = n > unl ? `Unlocks when a Sprout reaches level ${n}` : LEVEL_NAMES[n];
    b.classList.toggle('on', !LAB && n === LEVEL); b.disabled = n > unl; if ((LAB || n !== LEVEL) && n <= unl) b.onclick = () => (LAB ? leaveLab() : goToLevel(n)); seg.appendChild(b); }
  { const b = document.createElement('button'); b.type = 'button'; b.textContent = '🧪 Battle Lab'; b.title = 'Dev level: squads, recon and the Blue House'; b.classList.toggle('on', LAB); if (!LAB) b.onclick = goToLab; seg.appendChild(b); }
  renderAssetInfo();
  const h = document.getElementById('levelHint'); if (h) h.textContent = unl < 3 ? `Level ${unl + 1} unlocks when a Sprout reaches level ${unl + 1}.` : LEVEL_NAMES[LEVEL];
}
window.__levels = { unlockIsland, showGrowCard, envUnlocked, goToLevel, LEVEL };

// ------------------------------------------------------------------ island: floating rigid body with buoyancy spring + damped spin
function setupIsland(root) {
  const grass = localBox(root.getObjectByName('Grass_Top'), islandObj), base = localBox(root.getObjectByName('Island_Base'), islandObj);
  const house = localBox(root.getObjectByName('House'), islandObj), trunk = localBox(root.getObjectByName('Tree_Trunk'), islandObj);
  const R = Math.min(grass.max.x - grass.min.x, grass.max.z - grass.min.z) / 2, cx = (grass.max.x + grass.min.x) / 2, cz = (grass.max.z + grass.min.z) / 2;
  const topY = islandObj.worldToLocal(new THREE.Vector3(0, 0, 0)) && grassTopY(root, cx, cz, grass);
  islandBody = new CANNON.Body({ mass: islandMass, material: groundMat, collisionFilterGroup: G_ISLAND, collisionFilterMask: G_PETAL, allowSleep: false });
  const slabH = 0.3;
  islandBody.addShape(new CANNON.Cylinder(R * 0.98, R * 0.95, slabH, 24), new CANNON.Vec3(cx, topY - slabH / 2, cz));
  const underH = Math.max(0.3, topY - slabH - base.min.y);
  islandBody.addShape(new CANNON.Cylinder(R * 0.92, R * 0.35, underH, 16), new CANNON.Vec3(cx, topY - slabH - underH / 2, cz));
  const hs = house.getSize(new THREE.Vector3()).multiplyScalar(0.5), hc = house.getCenter(new THREE.Vector3());
  islandBody.addShape(new CANNON.Box(new CANNON.Vec3(hs.x * 0.75, hs.y * 0.8, hs.z * 0.75)), new CANNON.Vec3(hc.x, hc.y - hs.y * 0.15, hc.z));
  const tc = trunk.getCenter(new THREE.Vector3());
  islandBody.addShape(new CANNON.Cylinder(0.25, 0.35, trunk.max.y - topY, 10), new CANNON.Vec3(tc.x, (trunk.max.y + topY) / 2, tc.z));
  islandBody.position.set(islandObj.position.x, islandObj.position.y, islandObj.position.z);
  islandRestPos.copy(islandBody.position);
  islandBody.angularDamping = 0; islandBody.linearDamping = 0;
  world.addBody(islandBody);
  islandBody.userData = { kind: 'island', topY };
  // waterfall lip (island-local): the frontmost waterfall vertices near grass height
  waterfallMesh = root.getObjectByName('Waterfall') || null;
  const v = new THREE.Vector3();
  if (waterfallMesh) {
  const p = waterfallMesh.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(islandObj.matrixWorld).invert(), waterfallMesh.matrixWorld);
  let best = -1e9; const pts = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); pts.push(v.clone()); }
  for (const q of pts) if (q.y > topY - 0.35 && q.y < topY + 0.1 && q.z > best) best = q.z;
  const lip = pts.filter(q => q.y > topY - 0.35 && q.z > best - 0.12); lipLocal.set(0, 0, 0); lip.forEach(q => lipLocal.add(q)); lipLocal.divideScalar(lip.length);
  lipDirLocal.set(lipLocal.x - cx, 0, lipLocal.z - cz).normalize();
  } else { const pond = root.getObjectByName('Pond_Water'); if (pond) localBox(pond, islandObj).getCenter(lipLocal); lipDirLocal.set(0, 0, 1); }   // Level 2: no waterfall, the pond is the water
  // canopy spawn points (island-local)
  const can = root.getObjectByName('Tree_Canopy'), cp = can.geometry.attributes.position, cm = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(islandObj.matrixWorld).invert(), can.matrixWorld);
  const cc = localBox(can, islandObj).getCenter(new THREE.Vector3());
  for (let i = 0; i < cp.count; i += 37) { v.fromBufferAttribute(cp, i).applyMatrix4(cm); if (v.y > cc.y - 0.6) canopyPoints.push(v.clone()); }
  islandObj.userData.geom = { cx, cz, R, Rf: Math.max(grass.max.x - grass.min.x, grass.max.z - grass.min.z) / 2, topY, bottomY: base.min.y };   // Rf: framing radius (Level 2 is an oval)
}
function grassTopY(root, cx, cz, box) {   // highest grass vertex near the centre = walking surface
  const g = root.getObjectByName('Grass_Top'), p = g.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(islandObj.matrixWorld).invert(), g.matrixWorld), v = new THREE.Vector3();
  let s = 0, n = 0; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); if (Math.hypot(v.x - cx, v.z - cz) < 0.8) { s += v.y; n++; } }
  return n ? s / n : box.max.y;
}

// ------------------------------------------------------------------ clouds: upright spring-mass jiggle + vertex-shader impact ripples, heightfield collider
// Cloud textures are ~60% of graphics memory (17 clouds x colour/normal/roughness at 512²). Trial modes, nothing changes without ?clouds=
function cloudTextures(root, mode) {
  if (mode !== 'lite' && mode !== 'shared') return; const C = root.getObjectByName('Clouds'); if (!C) return;
  let donor = null; C.traverse((o) => { if (!donor && o.isMesh && /Cloud_04/.test(o.name + (o.parent && o.parent.name))) donor = o.material; });
  const drop = new Set();
  const isCloud = (o) => { for (; o && o !== C; o = o.parent) if (/^Cloud_\d/.test(o.name)) return true; return false; };   // the group also holds Waterfall_Pool
  C.traverse((o) => { if (!o.isMesh || !isCloud(o)) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { if (!m || !m.map) continue;
      if (mode === 'lite') { if (m.normalMap) drop.add(m.normalMap); if (m.roughnessMap) drop.add(m.roughnessMap); m.normalMap = null; m.roughnessMap = null; m.roughness = Math.max(m.roughness, 0.85); }
      else if (donor && m !== donor) { for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k] && m[k] !== donor[k]) { drop.add(m[k]); m[k] = donor[k]; } }
      m.needsUpdate = true; } });
  for (const t of drop) t.dispose(); window.__cloudTex = { mode, dropped: drop.size };
}
function setupClouds(root) {
  const clouds = []; root.getObjectByName('Clouds').children.forEach(o => { if (/^Cloud_/.test(o.name)) clouds.push(o); });
  const pool = root.getObjectByName('Waterfall_Pool') || root.getObjectByName('Pond_Water'); if (pool) new THREE.Box3().setFromObject(pool).getCenter(poolCenter);
  clouds.forEach((obj, ci) => {
    const mesh = obj.isMesh ? obj : obj.getObjectByProperty('isMesh', true);
    const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
    const info = { obj, rest: obj.position.clone(), x: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, vs: 0, hitIdx: 0,
      uniforms: { uTime: { value: 0 }, uHits: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -99)) }, uAmps: { value: [0, 0, 0, 0] }, uR: { value: Math.max(0.5, Math.min(size.x, size.z) * 0.3) } } };
    const mat = mesh.material.clone(); mesh.material = mat;
    // look of the cloud sea: the glTF's baked albedo is a pinkish grey (~193,176,186), so on top of the lilac sky fog it reads lavender and lumpy.
    // Re-tint it to warm cotton white (the baked brightness is kept as soft shading), add felt grain, a fuzzy sheen and a warm fill, all in this clone only.
    mat.sheen = 1; mat.sheenRoughness = 0.55; mat.sheenColor = new THREE.Color(1, 0.96, 0.9); mat.envMapIntensity = 0.55; mat.emissive = new THREE.Color(1, 0.93, 0.82); mat.emissiveIntensity = 0; mat.roughness = 1;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, info.uniforms);
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); vec3 cotton = vec3(1.0, 0.962, 0.905);
          float fz = fract(sin(dot(floor(vMapUv * 900.0), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb = cotton * (${LEVEL >= 2 ? '0.7 + 0.3' : '0.86 + 0.14'} * smoothstep(0.35, 0.8, lum)) * (0.95 + 0.1 * fz); }`);
      sh.vertexShader = 'uniform float uTime; uniform vec4 uHits[4]; uniform float uAmps[4]; uniform float uR;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        for (int i = 0; i < 4; i++) { float t = uTime - uHits[i].w; if (t > 0.0 && t < 4.0) {
          float d = distance(position, uHits[i].xyz); float fall = exp(-d * d / (uR * uR));
          transformed -= normal * uAmps[i] * fall * exp(-2.2 * t) * cos(13.0 * t); } }`);
    };
    mat.customProgramCacheKey = () => 'cloudJiggle2';
    cloudInfos.push(info); info.mesh = mesh;
  });
  // Cloud_13 (4.8 x 1.3 x 2.0) is a flat plate that reads as a grey disc under the cloud sea. Cover it with purely visual puffs cloned from a round cloud
  // (shares geometry + the cloud material, no collider/physics), so the front of the sea is lumpy like the reference. The plate itself stays as the collider.
  { const plate = clouds.find(o => o.name === 'Cloud_13'), donor = clouds.find(o => o.name === 'Cloud_04');
    if (plate && donor) for (const [dx, dy, dz, sc, ry] of [[-1.5, 0.42, 0.25, 0.62, 0.6], [0.2, 0.55, 0.45, 0.7, 2.1], [1.55, 0.4, 0.15, 0.6, 4.0], [-0.55, 0.32, -0.3, 0.55, 1.2]]) {
      const puff = donor.clone(true); puff.name = 'CloudPuff'; puff.scale.multiplyScalar(sc); puff.rotation.y = ry; puff.position.copy(plate.position).add(new THREE.Vector3(dx, dy, dz));
      puff.traverse(o => { o.raycast = () => {}; }); plate.parent.add(puff); } }
  // heightfield of the cloud-sea top surface (+ pool), shared by cannon (petals) and the water particles
  const box = new THREE.Box3(); clouds.forEach(c => box.expandByObject(c)); box.expandByObject(pool);
  const N = 110, es = (box.max.x - box.min.x) / N, nz = Math.ceil((box.max.z - box.min.z) / es) + 1, nx = N + 1;
  const h = new Float32Array(nx * nz).fill(box.min.y - 3), owner = new Int16Array(nx * nz).fill(-1), v = new THREE.Vector3();
  const add = (mesh, idx) => { const p = mesh.geometry.attributes.position; mesh.updateMatrixWorld(true);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      const ix = Math.round((v.x - box.min.x) / es), jz = Math.round((box.max.z - v.z) / es); if (ix < 0 || jz < 0 || ix >= nx || jz >= nz) continue;
      const k = ix * nz + jz; if (v.y > h[k]) { h[k] = v.y; owner[k] = idx; } } };
  cloudInfos.forEach((c, i) => add(c.mesh, i)); add(pool.isMesh ? pool : pool.getObjectByProperty('isMesh', true), -2);
  // fill small holes by dilation so particles don't fall through seams
  for (let pass = 0; pass < 2; pass++) { const h2 = h.slice(); for (let i = 1; i < nx - 1; i++) for (let j = 1; j < nz - 1; j++) { const k = i * nz + j; let m = h[k];
      for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const kk = (i + di) * nz + (j + dj); if (h[kk] > m + 0.0 && h[k] < h[kk] - 0.6) { m = Math.max(m, h[kk] - 0.15); if (owner[k] < 0) owner[k] = owner[kk]; } } h2[k] = m; } h.set(h2); }
  hf = { x0: box.min.x, z0: box.max.z, es, nx, nz, h, owner };
  const data = []; for (let i = 0; i < nx; i++) { const row = []; for (let j = 0; j < nz; j++) row.push(h[i * nz + j]); data.push(row); }
  const shape = new CANNON.Heightfield(data, { elementSize: es });
  const body = new CANNON.Body({ mass: 0, material: groundMat, collisionFilterGroup: G_CLOUD, collisionFilterMask: G_PETAL });
  body.addShape(shape); body.position.set(box.min.x, 0, box.max.z); body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  body.userData = { kind: 'clouds' }; world.addBody(body);
}
function hfSample(x, z) {
  const fx = (x - hf.x0) / hf.es, fz = (hf.z0 - z) / hf.es; const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= hf.nx - 1 || j >= hf.nz - 1) return { y: -1e9, owner: -1 };
  const tx = fx - i, tz = fz - j, H = hf.h, n = hf.nz;
  const y = (H[i*n+j] * (1-tx) + H[(i+1)*n+j] * tx) * (1-tz) + (H[i*n+j+1] * (1-tx) + H[(i+1)*n+j+1] * tx) * tz;
  return { y, owner: hf.owner[Math.round(fx) * n + Math.round(fz)] };
}
function hitCloud(ci, worldPoint, strength, dirY = -1) {
  const c = cloudInfos[ci]; if (!c) return;
  const local = c.mesh.worldToLocal(worldPoint.clone()); const k = c.hitIdx++ % 4;
  c.uniforms.uHits.value[k].set(local.x, local.y, local.z, simTime); c.uniforms.uAmps.value[k] = Math.min(0.35, 0.05 + strength * 0.08);
  c.v.y += dirY * strength * 0.25; c.v.x += (Math.random() - 0.5) * strength * 0.1; c.vs += strength * 0.08;
}
const CLOUD_FILL = { k: 0.36 };
function cloudLift() {   // warm fill light on the cloud sea (fakes soft subsurface scattering); fades with the sun, so night stays dark
  const sun = Math.min(1, Math.max(0, (lighting.state.sunUp ?? 1) * 1.6)), wx = lighting.weather || {};
  const e = CLOUD_FILL.k * sun * (1 - 0.5 * Math.max(wx.overcast || 0, wx.darken || 0));
  for (const c of cloudInfos) c.mesh.material.emissiveIntensity = e;
}
function updateClouds(dt) {
  for (const c of cloudInfos) {
    c.uniforms.uTime.value = simTime;
    const k = 28, damp = 3.2;                                  // under-damped spring: wobble, never tumble (no rotation at all)
    c.v.addScaledVector(c.x, -k * dt).multiplyScalar(Math.exp(-damp * dt)); c.x.addScaledVector(c.v, dt); c.x.clampLength(0, 0.5);
    c.vs += (-40 * c.s) * dt; c.vs *= Math.exp(-4 * dt); c.s += c.vs * dt; c.s = THREE.MathUtils.clamp(c.s, -0.25, 0.25);
    c.obj.position.copy(c.rest).add(c.x); c.obj.scale.set(1 + c.s * 0.5, 1 - c.s, 1 + c.s * 0.5);
  }
}

// ------------------------------------------------------------------ petals: attached until stress > threshold, then flutter-drag dynamic bodies
function setupPetals(root) {
  const group = root.getObjectByName('Leaves_Petals'); const list = [...group.children];
  list.forEach(o => { islandObj.attach(o); petals.push({ kind: 'orig', obj: o, attached: true, threshold: 9 + Math.random() * 22, local: o.matrix.clone(), body: null, phase: Math.random() * 6.28, basePos: o.position.clone(), baseQuat: o.quaternion.clone() }); });
  const proto = list[0].isMesh ? list[0] : list[0].getObjectByProperty('isMesh', true);
  petalGeo = proto.geometry; petalMatThree = proto.material;
  const s = list[0].scale.x;
  petalInst = new THREE.InstancedMesh(petalGeo, petalMatThree, QUALITY.high.petals); petalInst.count = 0; petalInst.frustumCulled = false;
  petalInst.userData.scale = s; scene.add(petalInst);
}
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
function makePetalBody(worldPos, worldQuat, vel) {
  const b = new CANNON.Body({ mass: 0.003, material: petalMat, collisionFilterGroup: G_PETAL, collisionFilterMask: G_ISLAND | G_CLOUD, linearDamping: 0.05, angularDamping: 0.6 });
  b.addShape(new CANNON.Sphere(0.035)); b.position.set(worldPos.x, worldPos.y, worldPos.z); b.quaternion.set(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w);
  b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set((Math.random() - .5) * 8, (Math.random() - .5) * 8, (Math.random() - .5) * 8);
  b.sleepSpeedLimit = 0.05; b.sleepTimeLimit = 0.6; b.allowSleep = true;
  b.addEventListener('collide', (e) => {
    const other = e.body.userData?.kind; const pd = b.userData;
    if (other === 'clouds' && !pd.hitCloud) { pd.hitCloud = true; stats.petalCloudHits++; stats.landedOnClouds++; const r = hfSample(b.position.x, b.position.z); if (r.owner >= 0) hitCloud(r.owner, new THREE.Vector3(b.position.x, b.position.y, b.position.z), 0.6); }
    if (other === 'island' && !pd.hitIsland) { pd.hitIsland = true; stats.landedOnGrass++; }
  });
  b.userData = { kind: 'petal' }; world.addBody(b); return b;
}
function pointVelocity(worldPos) {   // island rigid-body velocity at a world point: v + w x r
  const r = new CANNON.Vec3(worldPos.x - islandBody.position.x, worldPos.y - islandBody.position.y, worldPos.z - islandBody.position.z);
  const w = islandBody.angularVelocity.cross(r); return new THREE.Vector3(islandBody.velocity.x + w.x, islandBody.velocity.y + w.y, islandBody.velocity.z + w.z);
}
function detachOrig(p) {
  p.obj.getWorldPosition(_v); p.obj.getWorldQuaternion(_q);
  const vel = pointVelocity(_v).add(new THREE.Vector3((Math.random() - .5) * .6, Math.random() * .5, (Math.random() - .5) * .6));
  scene.attach(p.obj); p.body = makePetalBody(_v, _q, vel); p.attached = false; stats.detached++;
}
function spawnPetal() {
  if (petalInst.count >= Q.petals || !canopyPoints.length) return;
  const lp = canopyPoints[(Math.random() * canopyPoints.length) | 0];
  const wp = islandObj.localToWorld(lp.clone()); _q.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
  const out = lp.clone().sub(new THREE.Vector3(islandObj.userData.geom.cx, lp.y - 0.5, islandObj.userData.geom.cz)).normalize();
  const vel = pointVelocity(wp).addScaledVector(out, 0.8 + Math.random());
  const idx = petalInst.count++; const p = { kind: 'inst', idx, body: makePetalBody(wp, _q, vel), attached: false, phase: Math.random() * 6.28 };
  petals.push(p); stats.spawned++; stats.detached++;
}
function petalForces() {       // flutter: quadratic drag with a leaf-like lift + side-to-side oscillation
  for (const p of petals) { const b = p.body; if (!b || (b.sleepState === CANNON.Body.SLEEPING && wind.ms < 3)) continue;
    const v = b.velocity, sp = v.length(); const m = b.mass;
    const kd = 9.0, k2 = 2.5;  // terminal fall speed ~1 u/s
    const rx = v.x - wind.x, rz = v.z - wind.z, rs = Math.hypot(rx, v.y, rz);   // drag relative to the weather wind
    b.force.x += -m * (kd * rx + k2 * rx * rs); b.force.y += -m * (kd * v.y + k2 * v.y * rs); b.force.z += -m * (kd * rz + k2 * rz * rs);
    if (wind.ms > 0.5 && b.sleepState !== CANNON.Body.AWAKE) b.wakeUp();
    if (v.y < -0.15) { const t = simTime * 5 + p.phase; b.force.x += m * 6 * Math.sin(t); b.force.z += m * 6 * Math.cos(t * 0.8); b.force.y += m * 1.5 * Math.abs(Math.sin(t)); }
  }
}

// ------------------------------------------------------------------ water: particle fluid (SPH, double-density relaxation) on the island + clouds
let waterMode = FLUID_OK ? 'fluid' : 'sheet';     // 'fluid' | 'sheet' | 'off'
let emitAcc = 0, fluidMs = 0, impactAcc = new Map(), impactT = 0, springObj = null;
const emitLocal = new THREE.Vector3(), emitDirLocal = new THREE.Vector3();
// ------------------------------------------------------------------ lagoon water that answers the Sprouts (Level 3): rings, wakes, splashes
// Sprouts report where they touch the water (creature opts.onRipple). Each touch is a ring travelling out from that point,
// drawn in the water's own shader (bent normals + a foam crest), and a splash throws droplets.
const RIP_N = 24, ripData = Array.from({ length: RIP_N }, () => new THREE.Vector4(0, 0, -100, 0)), ripU = { uRip: { value: ripData }, uRipT: { value: 0 }, uRipNM: { value: new THREE.Matrix3() }, uRipM: { value: new THREE.Matrix4() } };
let ripI = 0, ripClock = 0, drops = null; const dropList = [];
function setupRipples(mesh) {
  const m = mesh.material;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, ripU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRipP; uniform mat4 uRipM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRipP = (uRipM * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRipP; uniform vec4 uRip[${RIP_N}]; uniform float uRipT; uniform mat3 uRipNM;
vec3 ripField() {   // xy: slope of the water surface, z: foam
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${RIP_N}; i++) { vec4 r = uRip[i]; float age = uRipT - r.z; if (age < 0.0 || age > 3.2) continue;
    vec2 d = vRipP.xz - r.xy; float dist = length(d) + 1e-4, x = dist - age * 0.5 * (0.6 + 0.4 * r.w);
    float env = r.w * exp(-age * 0.9) * exp(-x * x * 40.0) * (1.0 - exp(-dist * 30.0));
    acc.xy += d / dist * cos(x * 30.0) * env;
    acc.z += env * smoothstep(0.2, 0.9, sin(x * 30.0) * 0.5 + 0.5) * 0.85 + r.w * exp(-age * 2.5) * exp(-dist * dist * 30.0) * 0.9; }
  return acc; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 rip = ripField(); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 1.0, 1.0), clamp(rip.z, 0.0, 0.7));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + uRipNM * vec3(-rip.x * 1.1, 0.0, -rip.y * 1.1));');
  };
  { const pk = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => pk() + '|rip'; }   // own program, not one shared with other patched materials
  m.needsUpdate = true;
  const _im = new THREE.Matrix4(), _vm = new THREE.Matrix4();   // ripple points are island-local; the water mesh may be quantized/scaled
  mesh.onBeforeRender = (r, sc, cam) => { _im.copy(islandObj.matrixWorld).invert(); ripU.uRipM.value.multiplyMatrices(_im, mesh.matrixWorld); _vm.multiplyMatrices(cam.matrixWorldInverse, islandObj.matrixWorld); ripU.uRipNM.value.getNormalMatrix(_vm); };
  // droplets: one instanced mesh of small beads, thrown up by splashes and falling back
  drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.018, 1), new THREE.MeshStandardMaterial({ color: 0xeefcff, roughness: 0.15, emissive: 0x9fe8ee, emissiveIntensity: 0.25 }), 96);
  drops.count = 0; drops.frustumCulled = false; islandObj.add(drops);
}
function addRipple(x, z, k = 1, kind = 'ring') {
  const w = kind === 'splash' ? 1 : kind === 'wake' ? 0.45 : kind === 'bubble' ? 0.3 : 0.35;
  ripData[ripI++ % RIP_N].set(x, z, ripClock, Math.min(1.6, k * w));
  if (kind === 'bubble') for (let i = 0; i < 2; i++) dropList.length < 96 && dropList.push({ p: new THREE.Vector3(x + (Math.random() - 0.5) * 0.06, L2.lagoon.waterY, z + (Math.random() - 0.5) * 0.06), v: new THREE.Vector3(0, 0.25, 0), t: 0, life: 0.25, s: 0.5 });
  if (kind === 'splash') { const n = Math.round(8 + 8 * Math.min(1.5, k)); for (let i = 0; i < n && dropList.length < 96; i++) { const a = Math.random() * 6.28, sp = (0.25 + Math.random() * 0.45) * k;
      dropList.push({ p: new THREE.Vector3(x, L2.lagoon.waterY + 0.02, z), v: new THREE.Vector3(Math.cos(a) * sp * 0.6, 0.9 + Math.random() * 0.9 * k, Math.sin(a) * sp * 0.6), t: 0, life: 1.2, s: 0.6 + Math.random() * 0.8 }); }
    try { ambience.splash(Math.min(1.5, k)); } catch (e) {} }
}
const _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _ds = new THREE.Vector3();
function updateRipples(dt) {
  if (!drops) return;
  ripClock += dt; ripU.uRipT.value = ripClock;
  const wy = L2.lagoon.waterY; let n = 0;
  for (let i = dropList.length - 1; i >= 0; i--) { const d = dropList[i]; d.t += dt; d.v.y -= 3.2 * dt; d.p.addScaledVector(d.v, dt);
    if (d.t > d.life || (d.p.y < wy && d.v.y < 0)) { if (d.p.y < wy && d.life > 0.5 && Math.random() < 0.3) ripData[ripI++ % RIP_N].set(d.p.x, d.p.z, ripClock, 0.12); dropList.splice(i, 1); } }
  for (const d of dropList) { _ds.setScalar(d.s); _dm.compose(d.p, _dq, _ds); drops.setMatrixAt(n++, _dm); }
  drops.count = n; drops.instanceMatrix.needsUpdate = true;
}
window.__ripple = (x, z, k, kind) => addRipple(x, z, k, kind);

function setupFluid(root) {
  if (!waterfallMesh) { waterMode = 'off'; applyWaterMode(); const b = document.getElementById('water'); if (b) b.style.display = 'none'; return; }   // Level 2 has a still pond, no stream
  const inv = new THREE.Matrix4().copy(islandObj.matrixWorld).invert(), g = islandObj.userData.geom;
  const base = root.getObjectByName('Island_Base'), grass = root.getObjectByName('Grass_Top');
  const bb = localBox(base, islandObj).union(localBox(grass, islandObj));
  const cs = 0.04, x0 = bb.min.x - cs, z0 = bb.min.z - cs, nx = Math.ceil((bb.max.x - x0) / cs) + 2, nz = Math.ceil((bb.max.z - z0) / cs) + 2, N = nx * nz;
  const top = new Float32Array(N).fill(-1e9), bot = new Float32Array(N).fill(1e9), valid = new Uint8Array(N);
  const raster = (mesh, isTop, isBot) => { const pa = mesh.geometry.attributes.position, idx = mesh.geometry.index, m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3(); const tri = idx ? idx.count / 3 : pa.count / 3;
    for (let t = 0; t < tri; t++) { const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      A.fromBufferAttribute(pa, ia).applyMatrix4(m); B.fromBufferAttribute(pa, ib).applyMatrix4(m); C.fromBufferAttribute(pa, ic).applyMatrix4(m);
      const e = Math.max(Math.hypot(A.x - B.x, A.z - B.z), Math.hypot(B.x - C.x, B.z - C.z), Math.hypot(C.x - A.x, C.z - A.z)); const n = Math.min(40, Math.ceil(e / (cs * 0.6)) + 1);
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) { const a = u / n, b2 = v / n, c = 1 - a - b2;
        P.set(A.x * a + B.x * b2 + C.x * c, A.y * a + B.y * b2 + C.y * c, A.z * a + B.z * b2 + C.z * c);
        const i = Math.floor((P.x - x0) / cs), j = Math.floor((P.z - z0) / cs); if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const k = i * nz + j;
        valid[k] = 1; if (isTop && P.y > top[k]) top[k] = P.y; if (isBot && P.y < bot[k]) bot[k] = P.y; } } };
  raster(grass, true, false); raster(base, true, true);
  for (let k = 0; k < N; k++) if (valid[k]) { if (bot[k] > 1e8) bot[k] = top[k] - 0.3; if (top[k] < -1e8) top[k] = bot[k] + 0.1; if (top[k] - bot[k] < 0.08) bot[k] = top[k] - 0.08; }
  const col = new IslandCollider({ x0, z0, cs, nx, nz, top, bot, valid });
  // stream bed: a shallow groove carved from the spring to the lip so the water has a path at rest
  emitDirLocal.copy(lipDirLocal); emitLocal.copy(lipLocal).addScaledVector(emitDirLocal, -0.62); emitLocal.y = g.topY;
  const L = 0.62, W = 0.11;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const k = i * nz + j; if (!valid[k]) continue;
    const x = x0 + (i + 0.5) * cs - emitLocal.x, z = z0 + (j + 0.5) * cs - emitLocal.z; const along = x * emitDirLocal.x + z * emitDirLocal.z, lat = Math.abs(-x * emitDirLocal.z + z * emitDirLocal.x);
    if (along > -0.25 && along < L + 0.3) { const t = Math.min(1, Math.max(0, along) / L);
      if (lat < W) top[k] -= (0.05 + 0.13 * t) * (1 - 0.5 * (lat / W) ** 2);              // channel bed, sloping down to the lip
      const rr = Math.hypot(x + emitDirLocal.x * 0.1, z + emitDirLocal.z * 0.1);
      if (rr < 0.26) top[k] = Math.min(top[k], top[k] + 0 - 0.1 * (1 - (rr / 0.26) ** 2) - 0.0);    // the spring basin (reservoir)
      else if (lat < W * 2.0 && along < L - 0.02) top[k] += 0.05 * Math.sin(Math.PI * (lat - W) / (0.9 * W)); } }   // low banks
  // obstacles: house walls (rotated box) and the trunk
  const house = root.getObjectByName('House'), hg = house.geometry; hg.computeBoundingBox(); const hb = hg.boundingBox.clone(); hb.min.multiply(house.scale); hb.max.multiply(house.scale);
  const hc = hb.getCenter(new THREE.Vector3()).applyQuaternion(house.quaternion).add(house.position); const ang = new THREE.Euler().setFromQuaternion(house.quaternion, 'YXZ').y;
  col.obstacles.push({ type: 'box', x: hc.x, z: hc.z, hx: (hb.max.x - hb.min.x) * 0.42, hz: (hb.max.z - hb.min.z) * 0.42, c: Math.cos(-ang), s: Math.sin(-ang), y0: g.topY - 0.2, y1: hc.y + 0.3 });
  const tr = localBox(root.getObjectByName('Tree_Trunk'), islandObj), tc = tr.getCenter(new THREE.Vector3());
  col.obstacles.push({ type: 'cyl', x: tc.x, z: tc.z, r: 0.2, y0: g.topY - 0.2, y1: g.topY + 1.2 });
  col.friction = 0.035; fluidSim.island = col; fluidSim.cloudHeight = hfSample; fluidSim.setCap(Q.fluid);
  emitLocal.y = col.topAt(emitLocal.x, emitLocal.z) + 0.03;
  // the spring: a small clay pool where the stream starts
  const sg = new THREE.CylinderGeometry(0.2, 0.16, 0.05, 28); const sm = new THREE.MeshStandardMaterial({ color: new THREE.Color('#a9c8ee'), roughness: 0.25, metalness: 0 });
  springObj = new THREE.Mesh(sg, sm); springObj.position.set(emitLocal.x - emitDirLocal.x * 0.1, emitLocal.y - 0.115, emitLocal.z - emitDirLocal.z * 0.1); springObj.receiveShadow = true; islandObj.add(springObj);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 28), new THREE.MeshStandardMaterial({ color: new THREE.Color('#b9a79a'), roughness: 0.9 }));
  ring.rotation.x = Math.PI / 2; ring.position.copy(springObj.position).y += 0.105; ring.scale.setScalar(1.25); ring.castShadow = true; islandObj.add(ring); springObj.userData.ring = ring;
  window.__scene = scene;   window.__fluidWind = fluidSim.wind; window.__fluid = fluidSim; window.__emit = { emitLocal, emitDirLocal };   // optional hook: another module may set {x, z} (m/s) to push the spray
  applyWaterMode();
}
function applyWaterMode() {
  const fluidOn = waterMode === 'fluid';
  if (waterfallMesh) waterfallMesh.visible = waterMode === 'sheet';
  fluidPass.enabledFluid = fluidOn; if (!fluidOn) fluidSim.killAll();
  if (springObj) { springObj.visible = fluidOn; springObj.userData.ring.visible = fluidOn; }
  const b = document.getElementById('water'); if (b) b.textContent = 'Water: ' + waterMode;
}
const _pose = new THREE.Vector3();
function updateFluid(dt) {
  if (waterMode !== 'fluid') return;
  const t0 = performance.now(), b = islandBody, P = fluidSim.pose;
  P.x = b.position.x; P.y = b.position.y; P.z = b.position.z; P.qx = b.quaternion.x; P.qy = b.quaternion.y; P.qz = b.quaternion.z; P.qw = b.quaternion.w;
  P.vx = b.velocity.x; P.vy = b.velocity.y; P.vz = b.velocity.z; P.wx = b.angularVelocity.x; P.wy = b.angularVelocity.y; P.wz = b.angularVelocity.z;
  // emit layers from the spring along the stream bed (island space), inheriting the island's motion
  const speed = 1.4, sp = fluidSim.spacing, [nw, nh] = Q.layer; emitAcc += speed * dt;
  const dirW = emitDirLocal.clone().applyQuaternion(islandObj.quaternion), latL = new THREE.Vector3(-emitDirLocal.z, 0, emitDirLocal.x);
  let guard = 0;
  while (emitAcc > sp && guard++ < 6) { emitAcc -= sp;
    for (let a = 0; a < nw; a++) for (let h = 0; h < nh; h++) {
      const lp = emitLocal.clone().addScaledVector(latL, (a - (nw - 1) / 2) * sp + (Math.random() - 0.5) * 0.006).add(new THREE.Vector3(0, 0.012 + h * sp, 0)).addScaledVector(emitDirLocal, emitAcc);
      const wp = islandObj.localToWorld(lp); const v = pointVelocity(wp).addScaledVector(dirW, speed);
      fluidSim.spawn(wp.x, wp.y, wp.z, v.x, v.y, v.z); } }
  const n = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 120) - 0.01))), h = dt / n;
  for (let i = 0; i < n; i++) fluidSim.step(h);
  // impacts on the clouds -> jiggle + stats
  const ev = fluidSim.events.cloudImpacts;
  for (let i = 0; i < ev.length; i += 5) { const x = ev[i], y = ev[i + 1], z = ev[i + 2], v = ev[i + 3], o = ev[i + 4];
    stats.waterHits++; if (Math.hypot(x - poolCenter.x, z - poolCenter.z) < 2.0) stats.waterHitsNearPool++;
    if (o >= 0) { const a = impactAcc.get(o) || { x: 0, y: 0, z: 0, e: 0, n: 0 }; a.x += x; a.y += y; a.z += z; a.e += v; a.n++; impactAcc.set(o, a); } }
  ev.length = 0; impactT += dt;
  if (impactT > 0.15) { impactT = 0; for (const [o, a] of impactAcc) hitCloud(o, new THREE.Vector3(a.x / a.n, a.y / a.n, a.z / a.n), Math.min(1.6, 0.15 + a.e * 0.012)); impactAcc.clear(); }
  stats.waterEmitted = fluidSim.events.emitted;
  fluidRender.update(fluidSim);
  fluidMs = fluidMs * 0.9 + (performance.now() - t0) * 0.1; stats.fluidMs = fluidMs; stats.fluidParticles = fluidSim.liveCount;
}
function fluidStats() { const s = fluidSim; let onIsland = 0, falling = 0, onCloud = 0, fast = 0, foam = 0;
  for (let i = 0; i < s.max; i++) { if (!s.state[i]) continue; const v = Math.hypot(s.vx[i], s.vy[i], s.vz[i]); if (v > 3) fast++; if (s.foam[i] > 0.5) foam++;
    if (s.cloudT[i] > 0) onCloud++; else if (s.contact[i] === 1) onIsland++; else falling++; }
  // centroid of airborne particles (flow path probe)
  let cx = 0, cy = 0, cz = 0, c = 0; for (let i = 0; i < s.max; i++) if (s.state[i] && s.cloudT[i] === 0 && s.contact[i] !== 1) { cx += s.px[i]; cy += s.py[i]; cz += s.pz[i]; c++; }
  return { live: s.liveCount, onIsland, falling, onCloud, fast, foam, airborneCentroid: c ? [cx / c, cy / c, cz / c].map(v => +v.toFixed(2)) : null }; }
function setupLanternGlow(root) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,214,150,0.85)'); gr.addColorStop(0.35, 'rgba(255,180,100,0.35)'); gr.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  root.traverse(o => { if (/^Lantern_/.test(o.name) && !/^Lantern_/.test(o.parent?.name || '')) { const s = new THREE.Sprite(mat); const wp = new THREE.Vector3(), ws = new THREE.Vector3();
    o.getWorldPosition(wp); o.getWorldScale(ws); s.position.copy(wp); s.scale.setScalar(Math.max(ws.x, ws.y, ws.z) * 6); scene.add(s); lanternGlows.push(s); } });
}

// ------------------------------------------------------------------ island forces, agitation measure, detachment
let shakeT = 0, shakeStrength = 0, prevW = new CANNON.Vec3(), prevV = new CANNON.Vec3(), agitation = 0, idleT = 0, dwF = 0, dvF = 0;
function islandForces(dt) {
  const b = islandBody, m = b.mass;
  // buoyancy: cancel gravity + spring back to rest height/position (with a gentle idle bob)
  idleT += dt; const targetY = islandRestPos.y + Math.sin(idleT * 0.9) * 0.05;
  const k = 9, c = 3.2;
  b.force.x += m * (-k * (b.position.x - islandRestPos.x) - c * b.velocity.x);
  b.force.y += m * (9.82 - k * (b.position.y - targetY) - c * b.velocity.y);
  b.force.z += m * (-k * (b.position.z - islandRestPos.z) - c * b.velocity.z);
  // keep it upright (restoring torque on tilt) and damp the spin slowly
  const up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0)); const axis = up.cross(new CANNON.Vec3(0, 1, 0));
  const I = 40;   // effective inertia scale
  b.torque.x += I * (14 * axis.x - 3.0 * b.angularVelocity.x); b.torque.z += I * (14 * axis.z - 3.0 * b.angularVelocity.z);
  b.torque.y += I * (-SPIN_DAMP * b.angularVelocity.y);
  if (!drag) b.angularVelocity.y *= Math.exp(-dt * 0.5);   // a spin eases out over a few seconds
  if (Math.abs(b.angularVelocity.y) > SPIN_MAX && shakeT <= 0) b.angularVelocity.y = Math.sign(b.angularVelocity.y) * SPIN_MAX;   // slow, controlled turning
  if (shakeT > 0) {   // shake: rapid random impulses (linear + angular)
    shakeT -= dt; const s = shakeStrength * m;
    b.applyImpulse(new CANNON.Vec3((Math.random() - .5) * s * 0.9, (Math.random() - .5) * s * 1.3, (Math.random() - .5) * s * 0.9),
                   new CANNON.Vec3(b.position.x + (Math.random() - .5) * 2, b.position.y + 0.5, b.position.z + (Math.random() - .5) * 2));
  }
}
function measureAgitation(dt) {
  const b = islandBody; const dw = b.angularVelocity.vsub(prevW).length() / dt, dv = b.velocity.vsub(prevV).length() / dt;
  prevW.copy(b.angularVelocity); prevV.copy(b.velocity);
  const f = 1 - Math.exp(-dt / 0.15); dwF += (dw - dwF) * f; dvF += (dv - dvF) * f;   // low-pass so a single flick isn't a spike
  const w = b.angularVelocity.length(); const centrifugal = w * w * 0.9;   // ~w^2 r at the canopy edge
  const a = Math.max(dwF * 0.35, dvF * 1.2, centrifugal);
  agitation = Math.max(a, agitation * Math.exp(-6 * dt)); stats.agitation = agitation; stats.maxAgitation = Math.max(stats.maxAgitation, agitation);
  for (const p of petals) if (p.attached && agitation > p.threshold) detachOrig(p);
  if (agitation > 20) { const n = Math.min(6, (agitation - 20) * dt * 6 + (Math.random() < 0.5 ? 1 : 0)); for (let i = 0; i < n; i++) spawnPetal(); }
}
// ---- ambient leaves (Dec 2026 fix: the hanging petals looked frozen in mid-air until the island was shaken)
// Petals still on the tree flutter in place (stronger with wind); now and then one lets go and drifts down, and new
// petals keep falling from the canopy. When the instanced pool is full the oldest landed petal is re-launched, so
// leaves keep falling for as long as the page is open.
const _fe = new THREE.Euler(), _fq = new THREE.Quaternion();
let ambT = 1.5, ambOrigT = 6, instCursor = 0;
function ambientPetals(dt) {
  const t = simTime, gust = Math.min(3, wind.ms / 4);
  for (const p of petals) {
    if (p.kind !== 'orig' || !p.attached || !p.basePos) continue;
    const a = 0.012 * (1 + gust), ph = p.phase;
    p.obj.position.set(p.basePos.x + Math.sin(t * 1.3 + ph) * a, p.basePos.y + Math.sin(t * 1.9 + ph * 1.7) * a * 0.8, p.basePos.z + Math.cos(t * 1.1 + ph) * a);
    _fq.setFromEuler(_fe.set(Math.sin(t * 2.3 + ph) * (0.35 + 0.2 * gust), Math.sin(t * 1.7 + ph * 0.5) * 0.4, Math.cos(t * 2.9 + ph) * (0.3 + 0.2 * gust)));
    p.obj.quaternion.copy(p.baseQuat).multiply(_fq);
  }
  // let a hanging petal go every 5-14 s (faster in wind)
  if ((ambOrigT -= dt * (1 + gust)) <= 0) {
    ambOrigT = 5 + Math.random() * 9; const hang = petals.filter((p) => p.attached);
    if (hang.length > 6) detachOrig(hang[(Math.random() * hang.length) | 0]);
  }
  // a fresh petal from the canopy every ~1.2-3 s (more in wind, fewer on low quality)
  if ((ambT -= dt * (1 + gust)) <= 0 && petalInst && canopyPoints.length) {
    ambT = (1.2 + Math.random() * 1.8) * (lighting.getQuality && lighting.getQuality() === 'low' ? 2 : 1);
    if (petalInst.count < Q.petals) spawnPetal();
    else relaunchPetal();
  }
  // a petal that fell asleep in mid-air (slow at the top of a flutter) is woken so it keeps falling
  if (((simTime * 60) | 0) % 30 === 0) for (const p of petals) { const b = p.body; if (b && b.sleepState === CANNON.Body.SLEEPING && !b.userData.hitIsland && !b.userData.hitCloud && b.position.y > -30) b.wakeUp(); }
}
function relaunchPetal() {
  const inst = petals.filter((p) => p.kind === 'inst' && p.body); if (!inst.length) return;
  const p = inst[instCursor++ % inst.length], b = p.body;
  const lp = canopyPoints[(Math.random() * canopyPoints.length) | 0], wp = islandObj.localToWorld(lp.clone());
  const out = lp.clone().sub(new THREE.Vector3(islandObj.userData.geom.cx, lp.y - 0.5, islandObj.userData.geom.cz)).normalize();
  const vel = pointVelocity(wp).addScaledVector(out, 0.5 + Math.random() * 0.6);
  b.position.set(wp.x, wp.y, wp.z); b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set((Math.random() - .5) * 8, (Math.random() - .5) * 8, (Math.random() - .5) * 8);
  b.userData.hitIsland = b.userData.hitCloud = false; b.wakeUp();
}
function syncPetals() {
  let n = 0;
  for (const p of petals) { if (!p.body) continue; const b = p.body;
    if (b.position.y < -40) { b.sleep(); }
    if (p.kind === 'orig') { p.obj.position.set(b.position.x, b.position.y, b.position.z); p.obj.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); }
    else { const s = petalInst.userData.scale; _m.compose(_v.set(b.position.x, b.position.y, b.position.z), _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), _s.set(s, s, s)); petalInst.setMatrixAt(p.idx, _m); n++; } }
  petalInst.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ main step
const FIXED = 1 / 60;
world.addEventListener('preStep', () => { islandForces(FIXED); petalForces(); });
function step(dt) {
  if (!window.__ready) return;
  const t0 = performance.now();
  dt = Math.min(dt, 1 / 20);
  fx.update(dt); updateWind();
  world.step(FIXED, dt, 4); simTime += dt;
  islandObj.position.set(islandBody.position.x, islandBody.position.y, islandBody.position.z);
  islandObj.quaternion.set(islandBody.quaternion.x, islandBody.quaternion.y, islandBody.quaternion.z, islandBody.quaternion.w);
  islandObj.updateMatrixWorld(true);
  measureAgitation(dt); ambientPetals(dt); syncPetals(); updateFluid(dt); updateClouds(dt);
  // island bumping the cloud sea -> jiggle
  const g = islandObj.userData.geom; const bottom = islandObj.localToWorld(new THREE.Vector3(g.cx, g.bottomY, g.cz)); const r = hfSample(bottom.x, bottom.z);
  if (r.owner >= 0 && bottom.y < r.y + 0.25 && islandBody.velocity.y < -0.3) hitCloud(r.owner, bottom, -islandBody.velocity.y * 2);
  stats.simMs = stats.simMs * 0.9 + (performance.now() - t0) * 0.1;
  if (voice) { try { voice.update(dt); } catch (e) { if (!step.voiceErr) { step.voiceErr = 1; console.warn('sprout voice update failed', e); } } }
  if (game) game.update(dt);
  updateRipples(dt);
  try { ambience.update(dt); } catch (e) { if (!step.ambErr) { step.ambErr = 1; console.warn('ambience update failed', e); } }
  if (plantLevel) { plantLevel.update(dt); if (plantLevel.active()) { const w = islandBody.angularVelocity; w.y *= Math.exp(-dt * 10); } }   // hold the island still while planting
  if (garden) { const t1 = performance.now(); garden.update(dt, simTime); stats.creatureMs = (stats.creatureMs || 0) * 0.9 + (performance.now() - t1) * 0.1; }
  card.update(camera, 0.62 + 0.38 * Math.min(1, (lighting.state.sunUp ?? 1) * 1.4), renderer.toneMappingExposure);
  if (backdrop) { const wx = lighting.weather || {}; backdrop.update({ sunUp: lighting.state.sunUp ?? 1, exposure: renderer.toneMappingExposure, overcast: wx.overcast, darken: wx.darken, fog: wx.fog, azimuth: Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z), gain: window.__bdGain }); }
  cloudLift();
  lighting.update(dt); syncFluidLook();
}
function updateWind() {
  const ws = fx.getState(), kmh = ws.windSpeed + (fx.current.windBoost || 0), v = windVector(ws.windDir);
  wind.ms = kmh / 3.6; wind.x = v.x * wind.ms; wind.z = v.y * wind.ms;
  fluidSim.wind.x = wind.x; fluidSim.wind.z = wind.z;
}
function syncFluidLook() {   // water shading follows the time of day / weather
  const st = lighting.state, u = fluidPass.compMat.uniforms;
  if (st.lightDir) fluidPass.sunWorld.copy(st.lightDir);
  if (st.lightColor) u.uSunCol.value.copy(st.lightColor).multiplyScalar(Math.min(1.2, lighting.keyLight.intensity / 2.6));
  if (st.zen) u.uSkyTop.value.copy(st.zen); if (st.hor) u.uSkyHor.value.copy(st.hor);
  const h = lighting.hemiLight; u.uLight.value = Math.min(1.1, 0.12 + 0.55 * h.intensity * (h.color.r + h.color.g + h.color.b) / 3 + 0.35 * lighting.keyLight.intensity / 2.6);
}

// ------------------------------------------------------------------ input: drag/flick spin, shake gesture, click a cloud
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let drag = null; const hist = [];
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0, follow: !!(sproutView && sproutView.following()) }; hist.length = 0; if (!drag.follow) renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!drag || !islandBody) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.follow) return;
  // controlled turning: the drag steers the spin toward a gentle rate (smoothed), never a sudden swing
  const w = islandBody.angularVelocity; w.y = THREE.MathUtils.clamp(w.y * 0.82 + dx * 0.0042, -SPIN_MAX, SPIN_MAX); w.x += dy * 0.0006; islandBody.wakeUp();
  const now = performance.now(); hist.push({ t: now, dx }); while (hist.length && now - hist[0].t > 600) hist.shift();
  let rev = 0, sp = 0; for (let i = 1; i < hist.length; i++) { if (Math.sign(hist[i].dx) !== Math.sign(hist[i - 1].dx) && Math.abs(hist[i].dx) > 6) rev++; sp += Math.abs(hist[i].dx); }
  if (rev >= 3 && sp > 400 && shakeT <= 0) { shake(Math.min(1.6, sp / 900)); hist.length = 0; }
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (sproutView && sproutView.following()) {
    if (drag && drag.moved < 6) sproutView.tryTap(e);
    drag = null; return;
  }
  if (drag && drag.moved < 6) {  // click: poke a cloud
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(cloudInfos.map(c => c.mesh), false)[0];
    if (hit) { const ci = cloudInfos.findIndex(c => c.mesh === hit.object); hitCloud(ci, hit.point, 2.2); stats.cloudPokes++; }
    else if (card.mesh.visible) { // tap on the card itself (nothing of the island in front of that pixel) pauses / resumes the panel rotation
      const first = ray.intersectObjects(scene.children, true).find(h => h.object.visible && !/^(ScenicBackdrop|DayNightSky)$/.test(h.object.name));
      if (first && first.object === card.mesh && window.__cardPanels) { window.__cardPanels.toggleTap(); renderPanelUI(); }
      else if (!first) maybeBgDoubleTap(e); }
    else maybeBgDoubleTap(e);
  }
  drag = null;
});
let lastBgTap = 0, lastBgX = 0, lastBgY = 0;
function maybeBgDoubleTap(e) {
  if (touches.size > 1 || pinch) return;
  const now = performance.now();
  if (now - lastBgTap < 340 && Math.hypot(e.clientX - lastBgX, e.clientY - lastBgY) < 36) { lastBgTap = 0; recenter(); }
  else { lastBgTap = now; lastBgX = e.clientX; lastBgY = e.clientY; }
}
function shake(strength = 1) { shakeT = 0.8; shakeStrength = 0.55 * strength; }
function spin(w) { islandBody.angularVelocity.y = THREE.MathUtils.clamp(islandBody.angularVelocity.y + Math.sign(w) * 0.6, -SPIN_MAX, SPIN_MAX); }
function resetAll() {
  islandBody.position.copy(islandRestPos); islandBody.velocity.setZero(); islandBody.angularVelocity.setZero(); islandBody.quaternion.set(0, 0, 0, 1); shakeT = 0; agitation = 0; dwF = dvF = 0;
  for (const p of petals) { if (p.body) world.removeBody(p.body); if (p.kind === 'orig') { islandObj.add(p.obj); p.obj.matrix.copy(p.local); p.obj.matrix.decompose(p.obj.position, p.obj.quaternion, p.obj.scale); p.attached = true; p.body = null; } }
  for (let i = petals.length - 1; i >= 0; i--) if (petals[i].kind === 'inst') petals.splice(i, 1);
  petalInst.count = 0; fluidSim.killAll(); emitAcc = 0;
  cloudInfos.forEach(c => { c.x.set(0, 0, 0); c.v.set(0, 0, 0); c.s = c.vs = 0; c.uniforms.uAmps.value = [0, 0, 0, 0]; });
  Object.assign(stats, { detached: 0, spawned: 0, waterHits: 0, waterHitsNearPool: 0, landedOnGrass: 0, landedOnClouds: 0, petalCloudHits: 0, maxAgitation: 0 });
}
function setQuality(qn) { quality = qn; Q = QUALITY[qn]; renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr)); renderer.setSize(innerWidth, innerHeight);
  lighting.setQuality(Q.look); fx.setQuality(Q.look); lighting.setSize(innerWidth, innerHeight); document.getElementById('qual').value = Q.look;
  fluidSim.setCap(Q.fluid); fluidPass.setScale(Q.fluidScale);
  document.querySelectorAll('#qualSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === qn));
  gfx.applyQuality();
}
const $ = (id) => document.getElementById(id);
$('shake').onclick = () => shake(1.2);
$('spinL').onclick = () => spin(5);
$('spinR').onclick = () => spin(-5);
$('tilt').onclick = () => { islandBody.angularVelocity.x += 1.1; islandBody.angularVelocity.z -= 0.7; islandBody.wakeUp(); };
$('reset').onclick = resetAll;
$('water').onclick = () => { if (!waterfallMesh) return; const order = FLUID_OK ? ['fluid', 'sheet', 'off'] : ['sheet', 'off']; waterMode = order[(order.indexOf(waterMode) + 1) % order.length]; applyWaterMode(); };
document.querySelectorAll('#qualSeg button').forEach(b => b.onclick = () => chooseQuality(b.dataset.v));
const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName) || a.isContentEditable); };
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (k === 'escape') { if (document.body.classList.contains('menu-open')) { setMenu(false); return; } if (sproutView && sproutView.following()) { sproutView.stop({ home: true }); return; } setMenu(false); return; } if (typing() || e.metaKey || e.ctrlKey || e.altKey) return; if (k === 's') shake(1.2); if (k === 'r') resetAll(); if (k === 'w') $('water').click(); if (k === 'q') chooseQuality(quality === 'high' ? 'low' : 'high'); if (k === 'c') recenter(); if (k === 'h' && houseMode) houseMode.toggle(); });
let lastFittedSig = '';
function liveSig() { return innerWidth + 'x' + innerHeight; }
function genuineUserOrbitRecently() { return lastManualOrbit > 0 && (performance.now() - lastManualOrbit <= 5000); }
function syncRendererToViewport() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); lighting.setSize(innerWidth, innerHeight);
}
function aspectKey() { return innerWidth / innerHeight < 1.25 ? 'tall' : 'wide'; }
function maybeFit() {
  if (flyCam && flyCam.active()) return;
  if (houseMode && houseMode.on()) return;   // house mode keeps its own close-up of the house
  // Instant snap on the first JS turn after a size change; skip only a genuine user orbit (see markUserOrbit).
  const live = liveSig();
  if (sproutView && sproutView.following()) {
    if (live !== lastFittedSig) { syncRendererToViewport(); lastFittedSig = live; }
    return;
  }
  const stale = !!(recTween && recTween.goal && recTween.goal.key !== aspectKey());
  if (live === lastFittedSig && !stale) return;
  if (genuineUserOrbitRecently()) { lastFittedSig = live; return; }
  syncRendererToViewport();
  recenter({ instant: true });   // fresh bbox-fit from the live aspect; resets controls target
  lastFittedSig = liveSig();
}
function onViewportResize() { syncRendererToViewport(); maybeFit(); }
addEventListener('resize', onViewportResize);
addEventListener('orientationchange', () => setTimeout(onViewportResize, 60));
if (window.visualViewport) visualViewport.addEventListener('resize', onViewportResize);
let maybeFitTimer = 0;
function startMaybeFitPoll() { if (!maybeFitTimer) maybeFitTimer = setInterval(maybeFit, 100); }
function stopMaybeFitPoll() { if (maybeFitTimer) { clearInterval(maybeFitTimer); maybeFitTimer = 0; } }
startMaybeFitPoll();
function onPageVisibility() {
  if (document.hidden) {
    stopMaybeFitPoll();
    finishRecenterTweenSnap();
    if (!TEST) renderer.setAnimationLoop(null);
    return;
  }
  if (!TEST) { last = performance.now(); renderer.setAnimationLoop(loop); }
  startMaybeFitPoll();
  // One fresh fit on return, but don't fight View Sprout or a recent user orbit (r4 P1/P2).
  if (sproutView && sproutView.following()) { syncRendererToViewport(); lastFittedSig = liveSig(); return; }
  if (genuineUserOrbitRecently()) { syncRendererToViewport(); lastFittedSig = liveSig(); return; }
  lastFittedSig = '';
  maybeFit();
}
if (quality === 'low') setQuality('low');

// ------------------------------------------------------------------ menu bar (all inputs live here; the main screen stays clean)
function setMenu(open) { if (open) { renderAssetInfo(); renderUiLine(); } document.body.classList.toggle('menu-open', open); $('menuBtn').setAttribute('aria-expanded', open); }
$('menuBtn').onclick = () => setMenu(!document.body.classList.contains('menu-open'));
$('menuClose').onclick = () => setMenu(false);
$('scrim').addEventListener('pointerdown', (e) => { e.preventDefault(); setMenu(false); });
const LS = { get: (k, d) => { try { const v = localStorage.getItem('sg.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem('sg.' + k, JSON.stringify(v)); } catch (e) {} } };
let unit = LS.get('unit', 'F');
const segSet = (id, v) => document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
segSet('unitSeg', unit);
document.querySelectorAll('#unitSeg button').forEach(b => b.onclick = () => { unit = b.dataset.v; LS.set('unit', unit); segSet('unitSeg', unit); renderCard(); refreshOutputs(); });
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => { $('ov').checked = b.dataset.v === 'manual'; $('ov').dispatchEvent(new Event('change')); });

// ------------------------------------------------------------------ weather card (3D, behind the island) + advisory
const ICON_URL = (n) => new URL('./icons/' + n + '.png', location.href).href;
const card = new WeatherCard3D(scene, { iconUrl: ICON_URL, height: 11.0 });
const backdrop = params.has('nobackdrop') ? null : createBackdrop(camera, scene, { style: params.has('cream') ? 'cream' : 'meadow' })   // green meadow sky: the look in Thalrex's best screenshot;
card.setSize(LS.get('cardSize', 1)); $('cardSize').value = card.size;
$('cardSize').addEventListener('input', (e) => { card.setSize(+e.target.value); LS.set('cardSize', card.size); refreshOutputs(); });
// Sprout Garden is just the game: the weather / clock card and the weather advisory flyer are off for good
$('cardOn').checked = false; card.setVisible(false);
$('cardOn').onchange = (e) => { card.setVisible(e.target.checked); LS.set('cardOn', e.target.checked); };
window.__card = card;
const advisory = createAdvisory({ iconUrl: ICON_URL }); advisory.update = advisory.sync = () => {}; advisory.show = () => {};
// ---- rotating card panels (weather / clock); settings fi.cardPanels, events fi.events. The advisory flyer outranks the rotation.
const cardPanels = createCardPanels({ card, ls: LS, getCtx: () => { try { const p = live && live.place; return { city: p ? p.name : '', tz: p ? p.timezone : '', lat: p && p.latitude, lon: p && p.longitude, unit }; } catch (e) { return {}; } },
  advisoryOn: () => advisory.phase === 'shown' || advisory.phase === 'settling', onChange: () => { markPanelNow(); window.dispatchEvent(new Event('fi-panels')); } });
function markPanelNow() { document.querySelectorAll('#panelList .cp-row').forEach((r) => r.classList.toggle('now', r.dataset.id === cardPanels.st.shown)); }
function renderPanelUI() {
  const c = cardPanels.cfg, list = $('panelList'); list.innerHTML = '';
  c.order.forEach((id, i) => { const row = document.createElement('div'); row.className = 'cp-row' + (c.on[id] ? '' : ' off'); row.dataset.id = id;
    row.innerHTML = `<label><input type="checkbox" ${c.on[id] ? 'checked' : ''} aria-label="Show ${PANEL_NAMES[id]}"> ${PANEL_NAMES[id]}</label><button type="button" data-d="-1" aria-label="Move ${PANEL_NAMES[id]} up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" data-d="1" aria-label="Move ${PANEL_NAMES[id]} down" ${i === c.order.length - 1 ? 'disabled' : ''}>▼</button>`;
    row.querySelector('input').onchange = (e) => { cardPanels.setCfg({ on: { [id]: e.target.checked } }); renderPanelUI(); };
    row.querySelectorAll('button').forEach((b) => b.onclick = () => { cardPanels.move(id, +b.dataset.d); renderPanelUI(); });
    list.appendChild(row); });
  $('panelDwell').value = String(c.dwell); if (![...$('panelDwell').options].some((o) => o.value === String(c.dwell))) $('panelDwell').add(new Option(c.dwell + ' s', c.dwell), undefined), $('panelDwell').value = String(c.dwell);
  $('panelPauseTap').checked = c.pauseOnTap; markPanelNow();
}
$('panelDwell').onchange = (e) => cardPanels.setCfg({ dwell: +e.target.value });
$('panelPauseTap').onchange = (e) => cardPanels.setCfg({ pauseOnTap: e.target.checked });
let cardClockPicker = null;
$('cardClockDet').addEventListener('toggle', () => { if ($('cardClockDet').open && !cardClockPicker) cardClockPicker = mountClockPicker($('cardClockPick'), { getTz: () => live && live.place && live.place.timezone, getCity: () => live && live.place && live.place.name, onPick: () => cardPanels.show('clock') });
  else if (!$('cardClockDet').open && cardClockPicker) { cardClockPicker.destroy(); cardClockPicker = null; } });
addEventListener('fi-clock-change', () => { if (cardPanels.st.shown === 'clock') cardPanels.render('clock'); });
renderPanelUI();
$('chim').value = LS.get('chimney', 'auto'); fx.setChimney($('chim').value);
$('chim').onchange = (e) => { fx.setChimney(e.target.value); LS.set('chimney', e.target.value); };
$('advBtn').onclick = () => { setMenu(false); advisory.show(advisory.current || buildAdvisory()); };
// resize the card with the wheel / a pinch when the gesture starts over the card (and not over the island)
function overCard(x, y) { if (sproutView && sproutView.following()) return false; if (!card.mesh.visible) return false; ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects([card.mesh, islandObj].filter(Boolean), true)[0]; return !!h && h.object === card.mesh; }
function resizeCard(f) { card.setSize(card.size * f); $('cardSize').value = card.size; LS.set('cardSize', card.size); refreshOutputs(); }
renderer.domElement.addEventListener('wheel', (e) => { if (!overCard(e.clientX, e.clientY)) return; e.preventDefault(); e.stopImmediatePropagation(); resizeCard(Math.exp(-e.deltaY * 0.0015)); }, { capture: true, passive: false });
const touches = new Map(); let pinch = null;
renderer.domElement.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) { const [a, b] = [...touches.values()]; if (overCard((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: card.size }; controls.enabled = false; drag = null; } } }, { capture: true });
renderer.domElement.addEventListener('pointermove', (e) => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && touches.size === 2) { const [a, b] = [...touches.values()]; card.setSize(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d); $('cardSize').value = card.size; drag = null; e.stopImmediatePropagation(); } }, { capture: true });
const endTouch = (e) => { touches.delete(e.pointerId); if (pinch && touches.size < 2) { pinch = null; controls.enabled = true; LS.set('cardSize', card.size); refreshOutputs(); } };
renderer.domElement.addEventListener('pointerup', endTouch, { capture: true }); renderer.domElement.addEventListener('pointercancel', endTouch, { capture: true });

// card v2: on every screen the card stands BEHIND the island (like weather_card_ref.jpg): the island sits in front of the card's
// lower part, right of centre, so the tree canopy overlaps the bottom of the temperature and the clouds hide the card's base.
// Sprout Garden has no card, so the island sits centred and fills the frame (the fit below pulls back as far as it needs)
const FRAME = { tall: { base: 0.95, side: -0.04, ty: 0.5, tx: 0, dist: 1.3, bottom: -0.8 }, wide: { base: 0.95, side: -0.04, ty: 0.4, tx: 0, dist: 0.7, bottom: -0.8 } };
const REC_DUR = 600, REC_MARGIN = 0.04, REC_SNAP = 1.12;
function stopOrbitInertia() {
  if (controls._sphericalDelta) controls._sphericalDelta.set(0, 0, 0);
  if (controls._panOffset) controls._panOffset.set(0, 0, 0);
  if ('_scale' in controls) controls._scale = 1;
}
function applyPose(pos, target) {
  recProgrammatic = true;
  const damp = controls.enableDamping, en = controls.enabled;
  controls.enableDamping = false; controls.enabled = false;
  stopOrbitInertia();
  camera.up.set(0, 1, 0); camera.position.copy(pos); controls.target.copy(target); camera.lookAt(target);
  controls.update(); stopOrbitInertia();
  controls.enableDamping = damp; controls.enabled = en;
  recProgrammatic = false;
}
function cancelRecenterTween(ok) {
  if (!recTween) return;
  if (recTween.timer) { clearInterval(recTween.timer); recTween.timer = 0; }
  const done = recTween.onDone; recTween = null;
  controls.enabled = true;
  if (done) done(ok);
}
function finishRecenterTweenSnap() {
  // Complete an in-flight 600ms tween immediately (used when the tab hides) and drop its 16ms timer.
  if (!recTween) return;
  const tw = recTween;
  if (tw.timer) { clearInterval(tw.timer); tw.timer = 0; }
  applyPose(tw.p1, tw.g1);
  recTween = null;
  controls.enabled = true;
  lastFittedSig = (tw.goal && tw.goal.key === aspectKey()) ? liveSig() : '';
  if (tw.onDone) tw.onDone(true);
}
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function templatePose() {
  const key = innerWidth / innerHeight < 1.25 ? 'tall' : 'wide'; frameHome.k = key;
  const f = FRAME[key], off = new THREE.Vector3().subVectors(HOME_POS, HOME_TARGET), t = HOME_TARGET.clone();
  card.base = f.base; card.side = f.side; if (card.island) card.bottomY = card.islandBottom + f.bottom;
  t.y += f.ty; t.x += f.tx; off.multiplyScalar(f.dist);
  return { pos: t.clone().add(off), target: t, off, key, f };
}
function islandBound() {   // rotation-stable sphere (world AABB would swell as the island spins)
  if (!islandObj) return null;
  const g = islandObj.userData.geom;
  if (g) {
    const c = islandObj.localToWorld(new THREE.Vector3(g.cx, ((g.topY ?? 0) + g.bottomY) * 0.5, g.cz));
    const hy = Math.abs((g.topY ?? 0) - g.bottomY) * 0.5;
    const R = (g.Rf || g.R) * (frameHome.k === 'tall' ? (LEVEL === 2 ? 0.68 : LEVEL === 3 ? 0.62 : 1) : 1);   // tall screens: crop the oval's ends, as in the phone reference
    return { c, r: Math.sqrt(R * R + hy * hy) };
  }
  const s = new THREE.Sphere(); new THREE.Box3().setFromObject(islandObj).getBoundingSphere(s);
  return { c: s.center.clone(), r: s.radius };
}
function framingPoints() {
  const pts = [];
  if (card.mesh && card.mesh.visible && card.mesh.geometry && card.mesh.geometry.parameters) {
    const g = card.mesh.geometry.parameters;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => pts.push(new THREE.Vector3(a * g.width / 2, b * g.height / 2, 0).applyMatrix4(card.mesh.matrixWorld)));
  }
  const ib = islandBound();
  if (ib) { const { c, r } = ib, e = [new THREE.Vector3(r, 0, 0), new THREE.Vector3(0, r, 0), new THREE.Vector3(0, 0, r)];
    e.forEach((v) => { pts.push(c.clone().add(v)); pts.push(c.clone().sub(v)); }); }
  return pts;
}
function computeHomeFrame() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  const tmpl = templatePose();
  const savedP = camera.position.clone(), savedT = controls.target.clone();
  recProgrammatic = true;
  camera.position.copy(tmpl.pos); controls.target.copy(tmpl.target); camera.lookAt(tmpl.target); camera.updateMatrixWorld(true);
  if (card && card.update) card.update(camera, 1, renderer.toneMappingExposure);
  if (card.mesh) card.mesh.updateMatrixWorld(true);
  if (islandObj) islandObj.updateMatrixWorld(true);
  const tanV = Math.tan((camera.fov * Math.PI / 180) / 2), tanH = tanV * camera.aspect, m = REC_MARGIN;
  const dir = tmpl.off.clone().normalize();
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const T = tmpl.target; let need = 0;
  for (const P of framingPoints()) {
    const rel = P.clone().sub(T); const along = rel.dot(dir), x = rel.dot(right), y = rel.dot(up);
    need = Math.max(need, Math.abs(x) / (tanH * (1 - m)) + along, Math.abs(y) / (tanV * (1 - m)) + along);
  }
  const ndc = framingPoints().map((p) => p.clone().project(camera));
  const alreadyFit = !ndc.length || ndc.every((p) => Math.abs(p.x) <= 1 + 0.08 && Math.abs(p.y) <= 1 + 0.08 && p.z > 0 && p.z < 1);
  camera.position.copy(savedP); controls.target.copy(savedT); camera.up.set(0, 1, 0); camera.lookAt(savedT); camera.updateMatrixWorld(true);
  recProgrammatic = false;
  const tmplLen = tmpl.off.length();
  const dist = (alreadyFit || !need || need <= tmplLen * REC_SNAP) ? tmplLen : need;
  return { pos: T.clone().addScaledVector(dir, dist), target: T.clone(), key: tmpl.key, dist, tmplLen, need };
}
function projectedContent() {
  if (card && card.update) card.update(camera, 1, renderer.toneMappingExposure);
  if (card.mesh) card.mesh.updateMatrixWorld(true);
  if (islandObj) islandObj.updateMatrixWorld(true);
  const pts = framingPoints().map((p) => p.project(camera));
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 0.08;
  return { x0, x1, y0, y1, inside: x0 >= -1 - pad && x1 <= 1 + pad && y0 >= -1 - pad && y1 <= 1 + pad, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
function tickRecenter() {
  if (!recTween) return;
  const u = Math.min(1, (performance.now() - recTween.t0) / recTween.dur);
  const e = easeInOutCubic(u);
  recProgrammatic = true;
  camera.position.lerpVectors(recTween.p0, recTween.p1, e);
  controls.target.lerpVectors(recTween.g0, recTween.g1, e);
  stopOrbitInertia();
  recProgrammatic = false;
  if (u >= 1) {
    applyPose(recTween.p1, recTween.g1);   // exact snap to the computed home; clear any leftover damping
    const tw = recTween; recTween = null; controls.enabled = true;
    if (tw.goal && tw.goal.key !== aspectKey()) recenter({ instant: true });
    if (tw.timer) { clearInterval(tw.timer); tw.timer = 0; }
    if (tw.onDone) tw.onDone(true);
  }
}
function pumpRecenter() {
  tickRecenter();
  if (recTween) requestAnimationFrame(pumpRecenter);
}
function recenter(opts = {}) {
  if (sproutView && sproutView.following()) sproutView.stop({ home: false });
  const instant = !!opts.instant, goal = computeHomeFrame();
  if (recTween) cancelRecenterTween(false);
  stopOrbitInertia();
  lastFittedSig = liveSig();
  if (instant) {
    applyPose(goal.pos, goal.target);
    return Promise.resolve(goal);
  }
  controls.enabled = false;   // block OrbitControls from eating the button tap or firing 'start'
  const t0 = performance.now();
  const tw = { t0, dur: REC_DUR, p0: camera.position.clone(), g0: controls.target.clone(), p1: goal.pos, g1: goal.target, onDone: null, goal, timer: 0 };
  recTween = tw;
  tw.timer = setInterval(() => { tickRecenter(); if (!recTween && tw.timer) { clearInterval(tw.timer); tw.timer = 0; } }, 16);
  requestAnimationFrame(pumpRecenter);
  return new Promise((res) => { tw.onDone = (ok) => { if (tw.timer) { clearInterval(tw.timer); tw.timer = 0; } controls.enabled = true; res(ok === false ? { ...goal, cancelled: true } : goal); }; });
}
// Cloud Garden intro: the camera starts up in the clouds and glides down in a slow arc to rest on the Cloud House view
// "Welcome back": the first grown Sprout turns to the camera, dances and says hello by the player's name
function greetPlayer() {
  const B = window.__boot, who = (B && B.profiles && B.profiles.current().name) || '';
  const sp = garden && garden.list.find((s) => s.ready && s.creature);
  if (!sp) return;
  try { const c = sp.creature, cam = islandObj.worldToLocal(camera.position.clone()), st0 = c.getState();
    if (c.dance) c.dance(Math.atan2(cam.x - st0.x, cam.z - st0.z)); } catch (e) {}
  notify(`${sp.name}: ${who ? 'Welcome back, ' + who + '!' : 'Welcome back!'} I missed you.`);
}
function introGlide(done, dur) {
  if (SKIP_INTRO) { done && done(); return; }
  const goal = computeHomeFrame(), dist = goal.pos.distanceTo(goal.target), dir = new THREE.Vector3().subVectors(goal.pos, goal.target).normalize();
  const wipe = document.getElementById('cloudWipe'); wipe.style.display = 'block'; requestAnimationFrame(() => requestAnimationFrame(() => wipe.classList.add('open')));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, DUR = reduce ? 0.01 : (dur || 5.6);
  controls.enabled = false; const t0 = performance.now(), up = new THREE.Vector3(0, 1, 0);
  (function frame() {
    const u = Math.min(1, (performance.now() - t0) / 1000 / DUR), e = easeInOutCubic(u), k = 1 - e;
    const d = dir.clone().applyAxisAngle(up, k * 1.1);                       // swing round the island as we come down
    const pos = goal.target.clone().addScaledVector(d, dist * (1 + 2.6 * k)).addScaledVector(up, dist * 2.4 * k * k);
    const tgt = goal.target.clone().addScaledVector(up, dist * 0.35 * k);
    applyPose(pos, tgt);
    if (u < 1) requestAnimationFrame(frame);
    else { applyPose(goal.pos, goal.target); controls.enabled = true; setTimeout(() => { wipe.style.display = 'none'; }, 400); done && done(); }
  })();
}
function frameHome(force) {
  const asp = innerWidth / innerHeight, key = asp < 1.25 ? 'tall' : 'wide';
  if (!force && frameHome.k === key) return;
  recenter({ instant: true });
}
frameHome(true);
(function wireRecenterBtn() {
  const btn = $('recenterBtn'); let down = null, firedAt = 0;
  const block = (e) => { e.preventDefault(); e.stopPropagation(); };
  const fire = () => { if (performance.now() - firedAt < 500) return; firedAt = performance.now(); setMenu(false); recenter(); };
  ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'click'].forEach((ev) => {
    btn.addEventListener(ev, (e) => {
      block(e);
      if (ev === 'pointerdown' || ev === 'touchstart' || ev === 'mousedown') {
        down = { x: e.clientX, y: e.clientY };
        try { if (e.pointerId != null) btn.setPointerCapture(e.pointerId); } catch (err) {}
      } else if (ev === 'pointerup' || ev === 'touchend') {
        const d = down; down = null;
        if (d && Math.hypot((e.clientX || d.x) - d.x, (e.clientY || d.y) - d.y) > 14) return;
        fire();
      } else if (ev === 'click') {
        fire();   // fallback if a host only sends click (debounced if pointerup already fired)
      } else if (ev === 'pointercancel' || ev === 'touchcancel') down = null;
    }, { capture: true });
  });
})();

// ------------------------------------------------------------------ live weather, manual override
const LABELS = { clear: 'Clear sky', partly: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog', drizzle: 'Drizzle', rain: 'Rain', heavyrain: 'Heavy rain',
  sleet: 'Sleet', snow: 'Snow', thunderstorm: 'Thunderstorm', tornado: 'Tornado', windy: 'Windy', heat: 'Heat wave' };
const stSel = $('st'); STATES.forEach(s => stSel.add(new Option(LABELS[s], s)));
let live = null, extra = {};
const net = { status: 'loading', msg: '', retryN: 0, timer: 0, want: null, log: [] };
const lw = createPlaceWeather({ onUpdate: (d) => { net.log.push(['ok', Math.round(performance.now())]); live = d; net.status = 'ok'; net.msg = ''; net.retryN = 0; clearTimeout(net.timer); $('err').textContent = '';
    LS.set('lastWeather', { place: d.place, weather: d.weather, at: Date.now() });
    fetchExtra(d.place); lastPlace = d.place.name;
    if (document.activeElement !== $('q')) $('q').value = d.place.name;
    applyWeather(); applyTime(); renderCard(); }, onError: (e) => weatherFailed(e) });
async function fetchExtra(p) {   // humidity + UV index (not part of liveWeather's fields)
  try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=relative_humidity_2m,uv_index&timezone=auto`);
    const j = await r.json(); extra = { place: p.name, humidity: j.current?.relative_humidity_2m, uv: j.current?.uv_index }; renderCard(); } catch (e) { /* keep estimates */ }
}
function useCache() {   // last good live result, shown marked as cached
  const c = LS.get('lastWeather', null); if (!c || !c.place || !c.weather) return false;
  if (net.want && !c.place.name.toLowerCase().startsWith(String(net.want).split(',')[0].trim().toLowerCase())) return false;
  live = { place: c.place, weather: c.weather, cached: c.at }; lastPlace = c.place.name; applyWeather(); applyTime(); return true;
}
function weatherFailed(e) {
  net.log.push(['fail', Math.round(performance.now()), String(e && e.message)]);
  const msg = /failed to fetch|network|timed?\s?out|abort|load failed/i.test(String(e && e.message)) ? 'no connection' : String((e && e.message) || e);
  net.status = 'offline'; net.msg = msg;
  if (!live || live.cached) useCache();
  const delay = Math.min(120, 5 * 3 ** net.retryN); net.retryN++;
  clearTimeout(net.timer); net.timer = setTimeout(() => { if (lw.place) lw.refresh(); else if (net.want) search(net.want, true); }, delay * 1000);
  $('err').textContent = `Weather offline (${msg}) · retrying in ${delay}s`; renderCard();
}
// back online: retry weather now instead of waiting out the backoff timer
addEventListener('online', () => { if (net.status !== 'offline') return; net.retryN = 0; clearTimeout(net.timer); if (lw.place) lw.refresh(); else if (net.want) search(net.want, true); });
async function search(name, retry = false) { net.want = name; if (!retry) { net.retryN = 0; } $('err').textContent = 'Looking up ' + name + '…'; if (!live) { net.status = 'loading'; renderCard(); }
  try { await lw.setPlace(name); if (net.status !== 'offline') $('err').textContent = ''; LS.set('place', name); }
  catch (e) { if (/No place found/.test(e.message)) { $('err').textContent = e.message; if (!live) { net.status = 'offline'; net.msg = 'place not found'; renderCard(); } } else weatherFailed(e); } }
$('search').onsubmit = (e) => { e.preventDefault(); const v = $('q').value.trim(); if (v) { geoLoc.close(); search(v); $('q').blur(); } };
// ---- location calibrator (ui/location.js): first start asks, later starts re-check silently; coarse area + city in fi.loc
async function usePlace(p) { net.want = p.name; net.retryN = 0; $('err').textContent = 'Using your location…'; if (!live) { net.status = 'loading'; renderCard(); }
  try { await lw.setPlaceObj(p); if (net.status !== 'offline') $('err').textContent = ''; } catch (e) { weatherFailed(e); } }
const geoLoc = createLocation({ onPlace: (p) => usePlace(p), onFallback: (r) => { if (r.openSearch || r.reason === 'denied') { if (r.how === 'ask') { setMenu(true); setTimeout(() => $('q').focus(), 350); } } } });
const override = () => $('ov').checked;
const dbgState = () => ({ state: stSel.value, intensity: +$('int').value, windDir: +$('wd').value, windSpeed: +$('ws').value, temp: +$('tc').value, hours: +$('hr').value });
['ov', 'st', 'int', 'wd', 'ws', 'tc', 'hr'].forEach(id => ['input', 'change'].forEach(ev => $(id).addEventListener(ev, () => { applyWeather(); applyTime(); renderCard(); refreshOutputs(); })));
$('qual').value = Q.look; $('qual').onchange = (e) => { lighting.setQuality(e.target.value); fx.setQuality(e.target.value); lighting.setSize(innerWidth, innerHeight); };
const toU = (c) => unit === 'F' ? c * 9 / 5 + 32 : c, windU = (kmh) => unit === 'F' ? kmh / 1.609 : kmh;
function refreshOutputs() {
  const d = dbgState(); document.body.classList.toggle('manual', override()); segSet('modeSeg', override() ? 'manual' : 'live');
  $('hrO').textContent = `${String(Math.floor(d.hours) % 24).padStart(2, '0')}:${String(Math.floor(d.hours % 1 * 60)).padStart(2, '0')}`;
  $('tcO').textContent = `${Math.round(toU(d.temp))}°${unit}`; $('intO').textContent = Math.round(d.intensity * 100) + '%';
  $('wdO').textContent = compass(d.windDir); $('wsO').textContent = `${Math.round(windU(d.windSpeed))} ${unit === 'F' ? 'mph' : 'km/h'}`;
  $('cardSizeO').textContent = Math.round(card.size * 100) + '%';
}
function applyWeather() {
  if (override()) { const d = dbgState(); fx.setState(d.state, d.intensity, d.windDir, d.windSpeed, { heat: Math.max(0, Math.min(1, (d.temp - 30) / 8)), temp: d.temp }); }
  else if (gw) { const g = gw.state(); fx.setState(g.state, g.intensity, g.windDir, g.windSpeed, { heat: g.heat, temp: g.temp }); }
  else if (live) { const w = live.weather; fx.setState(w.state, w.intensity, w.windDir, w.windSpeed, { heat: w.heat, temp: w.temp }); }
  else fx.setState('partly', 0.5, 270, 8, { heat: 0 });   // live mode but no data yet: calm sky (clears any manual storm)
}
function applyTime() {
  if (override() || !live) { lighting.setCelestial(null); lighting.setHours(override() ? +$('hr').value : gw ? gw.hours() : lighting.getHours()); return; }
  const p = live.place, a = astro(p.latitude, p.longitude, p.timezone);
  lighting.setCelestial({ sunDir: new THREE.Vector3(a.sunDir.x, a.sunDir.y, a.sunDir.z), moonDir: new THREE.Vector3(a.moonDir.x, a.moonDir.y, a.moonDir.z), moonLight: a.moonLight });
  lighting.setHours(a.hours); live.astro = a;
}
// ---- what the card / advisory show
const COND = { clear: ['Sunny', 'Clear'], partly: ['Partly Cloudy', 'Partly Cloudy'], overcast: ['Cloudy', 'Cloudy'], fog: ['Foggy', 'Foggy'], drizzle: ['Drizzle', 'Drizzle'],
  rain: ['Rainy', 'Rainy'], heavyrain: ['Heavy Rain', 'Heavy Rain'], sleet: ['Sleet', 'Sleet'], snow: ['Snowy', 'Snowy'], thunderstorm: ['Stormy', 'Stormy'],
  tornado: ['Tornado', 'Tornado'], windy: ['Windy', 'Windy'], heat: ['Hot', 'Hot'] };
const ICON = { clear: ['clear_day', 'clear_night'], partly: ['partly_day', 'partly_night'], overcast: ['overcast', 'overcast'], fog: ['fog', 'fog'], drizzle: ['drizzle_day', 'drizzle_night'],
  rain: ['rain_day', 'rain_night'], heavyrain: ['heavyrain', 'heavyrain'], sleet: ['sleet', 'sleet'], snow: ['snow_day', 'snow_night'], thunderstorm: ['thunderstorm_day', 'thunderstorm_night'],
  tornado: ['tornado', 'tornado'], windy: ['windy', 'windy'], heat: ['heat', 'heat'] };
const ADV = { // title, tag, advice
  clear: ['Clear Skies', 'WEATHER', 'Great day for cloud-fishing'], partly: ['Partly Cloudy', 'WEATHER', 'Soft clouds drifting past the island'],
  overcast: ['Overcast', 'WEATHER', 'Grey skies and gentle light'], fog: ['Dense Fog', 'ADVISORY', 'Low visibility over the cloud sea'],
  drizzle: ['Drizzle', 'WEATHER', 'Light drizzle tops up the spring'], rain: ['Rain Showers', 'WEATHER', 'Sprouts head for the cherry tree'],
  heavyrain: ['Heavy Rain', 'ADVISORY', 'Downpour: stay under cover'], sleet: ['Sleet', 'ADVISORY', 'Icy mix: slippery stepping stones'],
  snow: ['Snowfall', 'ADVISORY', 'Snow settling on the roof and grass'], thunderstorm: ['Storm Cloud', 'WARNING', 'Lightning nearby: stay sheltered'],
  tornado: ['Tornado', 'WARNING', 'Hold on to your hats'], windy: ['High Wind', 'ADVISORY', 'Gusts will scatter the petals'], heat: ['Heat Advisory', 'ADVISORY', 'Find some shade and water'] };
const NOTABLE = new Set(['thunderstorm', 'heavyrain', 'snow', 'sleet', 'windy', 'heat', 'fog', 'tornado']);
function wx() {   // the current weather in one shape (manual or live)
  const ov = override(), d = dbgState(), night = (lighting.state.sunUp ?? 1) < 0.35;
  if (!ov && gw) { const g = gw.state(), hum = { rain: 88, heavyrain: 95, drizzle: 82, fog: 97, snow: 85, sleet: 90, thunderstorm: 90, overcast: 72, partly: 58, clear: 45, windy: 50, heat: 28 }[g.state] ?? 60;
    return { state: g.state, night, tempC: g.temp, windKmh: g.windSpeed, windDir: g.windDir, humidity: hum, uv: night ? 0 : ({ clear: 7, partly: 5, heat: 9, overcast: 2 }[g.state] ?? 1), precip: 0, city: 'Floating Isle' }; }
  if (!ov && !live) return { state: 'offline', night, tempC: null, windKmh: null, windDir: null, humidity: null, uv: null, precip: 0, city: net.want || '—', offline: true };
  if (ov || !live) { const st = ov ? d.state : fx.getState().state;
    const hum = { rain: 88, heavyrain: 95, drizzle: 82, fog: 97, snow: 85, sleet: 90, thunderstorm: 90, overcast: 72, partly: 58, clear: 45, windy: 50, heat: 28, tornado: 80 }[st] ?? 60;
    return { state: st, night, tempC: ov ? d.temp : +$('tc').value, windKmh: ov ? d.windSpeed : fx.getState().windSpeed, windDir: ov ? d.windDir : fx.getState().windDir, humidity: hum,
      uv: night ? 0 : ({ clear: 7, partly: 5, heat: 9, overcast: 2 }[st] ?? 1), precip: 0, city: live ? live.place.name : 'Floating Isle' }; }
  const w = live.weather;
  return { state: w.state, night: !w.isDay || night, tempC: w.temp, windKmh: w.windSpeed, windDir: w.windDir, humidity: extra.place === live.place.name ? extra.humidity : null,
    uv: extra.place === live.place.name ? extra.uv : null, precip: w.precipitation || 0, city: live.place.name, cached: live.cached || (net.status === 'offline' ? Date.now() : 0) };
}
const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function buildAdvisory(x = wx()) {
  if (x.offline) {
    const loading = net.status === 'loading';
    return { key: loading ? 'loading' : 'offline', icon: 'cloud', title: loading ? 'Loading' : 'Offline', tag: 'WEATHER', warn: false,
      bullets: loading ? [`Looking up ${x.city && x.city !== '—' ? x.city : 'weather'}…`, 'Hang tight'] : ['No connection · retrying', 'Temperature —° · no wind'] };
  }
  const [title, tag, advice] = ADV[x.state] || ADV.clear; const night = x.night && (x.state === 'clear' || x.state === 'partly');
  const wind = x.windKmh == null ? 'Wind —' : `Wind ${Math.round(windU(x.windKmh))} ${unit === 'F' ? 'mph' : 'km/h'} from ${compass(x.windDir)}`;
  const tempBit = x.tempC == null ? `—°${unit}` : `${Math.round(toU(x.tempC))}°${unit}`;
  const second = x.precip > 0 ? `${x.precip} mm precipitation · ${tempBit}` : `${tempBit}${x.humidity != null ? ` · humidity ${Math.round(x.humidity)}%` : ''}`;
  const bullets = NOTABLE.has(x.state) ? [advice, wind] : [wind, second];
  if (x.cached) bullets.push(`Cached · ${hhmm(live && live.cached || x.cached)}`);
  const iconPair = ICON[x.state] || ICON.overcast;
  return { key: x.state + (x.night ? ':n' : ':d'), icon: iconPair[x.night ? 1 : 0], title: night && x.state === 'clear' ? 'Clear Night' : title, tag, warn: NOTABLE.has(x.state), bullets };
}
function renderCard() {
  const x = wx(); if (!x) return;
  if (x.offline) {
    const loading = net.status === 'loading';
    card.setData({ city: x.city, temp: null, unit, cond: loading ? 'Loading…' : 'Offline', humidity: null, wind: null, uv: null, icon: 'cloud', status: loading ? '' : `No connection · retrying` });
    $('placeLine').textContent = loading ? `Loading ${x.city}…` : `Weather offline (${net.msg || 'no connection'}) · retrying`;
    if (advisory) advisory.sync(buildAdvisory(x));
    return;
  }
  const cond = COND[x.state] ? COND[x.state][x.night ? 1 : 0] : x.state;
  const status = !override() && x.cached ? `Cached · ${hhmm(live.cached || x.cached)}` : '';
  card.setData({ city: x.city, temp: x.tempC == null ? null : toU(x.tempC), unit, cond, humidity: x.humidity, wind: x.windKmh == null ? null : windU(x.windKmh), uv: x.uv, icon: ICON[x.state][x.night ? 1 : 0], status });
  const gh = gw ? gw.hours() : 0, time = override() ? $('hrO').textContent : gw ? `${String(Math.floor(gh)).padStart(2, '0')}:${String(Math.floor(gh % 1 * 60)).padStart(2, '0')}` : live ? localTime(live.place.timezone) : '';
  $('placeLine').textContent = `${live ? live.place.name + (live.place.country ? ', ' + live.place.country : '') : 'Floating Isle'}${time ? ' · ' + time : ''} · ${cond} ${Math.round(toU(x.tempC))}°${unit}${status ? ' · ' + status.toLowerCase() : ''}`;
  if (window.__ready || live || override()) advisory.update(buildAdvisory(x));
}
let clockTick = 0;
let gwApplyT = 0;
function tickClock(dt) {
  if (gw && !override()) { const changed = gw.tick(dt); gwApplyT += dt;
    if (changed || gwApplyT > 2) { gwApplyT = 0; applyWeather(); applyTime(); if (changed) { const g = gw.state(); window.dispatchEvent(new CustomEvent('cg-weather', { detail: g })); } } }
  clockTick += dt; if (clockTick > 5) { clockTick = 0; if (!override() && live) applyTime(); renderCard(); } }
refreshOutputs();

// ------------------------------------------------------------------ Sprout garden (seeds x Vitamix)
let game = null, garden = null, plantLevel = null, selSeed = LS.get('seed', 'moss'), selVita = LS.get('vita', 'sun');
if (!SEEDS[selSeed]) selSeed = Object.keys(SEEDS)[0]; if (!VITAS[selVita]) selVita = Object.keys(VITAS)[0];   // stale / corrupt saved picks
const getWeatherForSprouts = () => { const x = wx(); return { ...fx.getState(), temp: x.tempC }; };
function packetRow(id, defs, sel, onPick, counts) {
  const el = $(id); el.innerHTML = '';
  for (const [k, d] of Object.entries(defs)) { const b = document.createElement('button'); b.dataset.k = k; const n = counts ? (counts[k] || 0) : null; b.innerHTML = `<img src="${ICON_URL(d.icon)}" alt="">${d.name}${n != null ? `<br><b>×${n}</b>` : ''}`; if (n === 0) b.style.opacity = '.55'; b.classList.toggle('on', k === sel); b.onclick = () => onPick(k); el.appendChild(b); }
}
function renderSproutUI() {
  $('hint').classList.toggle('on', !!garden && garden.list.length === 0 && !LS.get('hintDone', false));
  const inv = game ? game.state() : null;
  packetRow('seeds', SEEDS, selSeed, (k) => { selSeed = k; LS.set('seed', k); renderSproutUI(); }, inv && inv.seeds);
  packetRow('vitas', VITAS, selVita, (k) => { selVita = k; LS.set('vita', k); renderSproutUI(); }, inv && inv.vitas);
  const id = varietyId(selSeed, selVita), known = garden && garden.discovered.has(id);
  $('comboName').textContent = known ? varietyName(selSeed, selVita) : '??? new variety';
  $('comboTraits').textContent = known ? varietyTraits(selSeed, selVita).join(' · ') : `${SEEDS[selSeed].name} + ${VITAS[selVita].name}: plant to discover`;
  const full = garden && garden.list.length >= garden.max; const have = !inv || ((inv.seeds[selSeed] || 0) > 0 && (inv.vitas[selVita] || 0) > 0);
  $('plant').disabled = !garden || full || !have; $('plant').textContent = full ? 'Garden full (3)' : have ? '🌱 Plant' : 'Buy in Garden → Shop';
  $('garden').innerHTML = ''; if (garden) for (const sp of garden.list) { const li = document.createElement('li'); li.innerHTML = `<span>${sp.name}<small>${SEEDS[sp.seed].name} · ${VITAS[sp.vita].name}</small></span>`;
    const v = document.createElement('button'); v.textContent = 'View'; v.onclick = () => { if (sproutView) { setMenu(false); sproutView.pick(sp.id); } }; li.appendChild(v);
    const x = document.createElement('button'); x.textContent = 'Release'; x.onclick = () => garden.remove(sp.id); li.appendChild(x); $('garden').appendChild(li); }
  if (sproutView) sproutView.refresh();
  const all = []; for (const s of Object.keys(SEEDS)) for (const v of Object.keys(VITAS)) all.push([s, v]);
  const n = garden ? all.filter(([s, v]) => garden.discovered.has(varietyId(s, v))).length : 0; $('discSum').textContent = `Discovered ${n}/${all.length}`;
  $('disc').innerHTML = all.map(([s, v]) => garden && garden.discovered.has(varietyId(s, v)) ? `<span title="${SEEDS[s].name} + ${VITAS[v].name}">${varietyName(s, v)}</span>` : `<span class="no">???</span>`).join('');
}
$('hint').onclick = (e) => { if (e.target.id === 'hintX') { LS.set('hintDone', true); renderSproutUI(); return; } if (plantLevel && plantLevel.start()) return; setMenu(true); setTimeout(() => $('sproutSec').scrollIntoView({ block: 'start', behavior: 'smooth' }), 350); };
$('plant').onclick = async () => { if (!garden) return; if (plantLevel) { setMenu(false); plantLevel.start(); return; } LS.set('hintDone', true); try { voice.unlock(); } catch (e) {} setMenu(false); const sp = game ? await game.plant(selSeed, selVita) : await garden.plant(selSeed, selVita); renderSproutUI(); };
$('behav').onchange = (e) => garden && garden.setBehavior(e.target.value);
// Pet / Poke / Feed in the View Sprout bar also count for the Sprout's needs (Feed uses a treat from the bag)
$('sproutViewActs').addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (!b || !game || !sproutView || !garden) return;
  const st = sproutView.state(), sp = st && garden.list.find((s) => s.id === st.id); if (sp) game.careFromView(sp, b.dataset.act); });
renderSproutUI();
// Sprout voices (Game Dev's creature/voice.js, wired natively via spawnFromSeed opts.voice): mute + volume persist under fi.sproutVoice; unlocks on the first tap (iOS)
const voice = createVoiceSystem({ camera });
attachVoiceToggle($('voiceHost'), voice, { caption: true, volume: true });
// ambient sounds for this island (no music): wind, leaves, water, birds by day, crickets / frogs at night, rain + thunder from the weather
const ambience = createAmbience({ level: LEVEL, getHours: () => lighting.getHours(), getWeather: () => fx.getState() });
attachAmbienceToggle($('ambHost'), ambience); window.__ambience = ambience;
sproutView = createSproutView({
  THREE, camera, controls, renderer, scene,
  getGarden: () => garden, getVoice: () => voice,
  recenter, cancelTween: cancelRecenterTween, LS, getOccluders: () => (islandObj ? [islandObj] : []),
});
window.__sproutView = sproutView;
// fly mode: an on-screen joystick (and WASD) flies the camera around the island; "Done" flies back to the normal view
flyCam = createFlyCam({ camera, controls, getIsland: () => islandObj, canFly: () => !!islandObj && !(plantLevel && plantLevel.active() && !plantLevel.scouting()),
  onEnter: () => { if (sproutView && sproutView.following()) sproutView.stop({ home: false }); try { cancelRecenterTween(); } catch (e) {} },
  onExit: () => { lastManualOrbit = performance.now(); }, onHome: () => { recenter(); } });
window.__fly = flyCam;
let lastPlace = null;
let prefQuality = LS.get('quality', params.get('quality') ? quality : gfx.suggestQuality()) === 'low' ? 'low' : (quality || 'high');
function chooseQuality(qn) { prefQuality = qn; LS.set('quality', qn); setQuality(qn); }
// ---- house mode: a close-up of the house, its cherry tree and the sprouts. The 3D weather card stays behind the house
// on wide screens (on phones it steps aside, it is too big to read that close). The house button (or H) leaves house mode.
const houseMode = (() => {
  let on = false, saved = null;
  const hideList = () => { if (!islandObj) return []; const root = islandObj.parent; return [root.getObjectByName('Clouds'), root.getObjectByName('Lanterns'), root.getObjectByName('Birds'),
    ...['Waterfall', 'Island_Base'].map((n) => islandObj.getObjectByName(n)),   // the cherry tree stays: house mode is the house and its tree
    springObj, springObj && springObj.userData.ring, typeof waterfallMesh !== 'undefined' ? waterfallMesh : null,
    ...lanternGlows, ...cloudInfos.map((c) => c.mesh)].filter(Boolean); };
  const wide = () => innerWidth / innerHeight >= 1;
  function frameHouse() {
    const house = islandObj.getObjectByName('House'); if (!house) return;
    const b = new THREE.Box3().setFromObject(house);
    const u = b.clone(); for (const n of ['Tree_Trunk', 'Tree_Canopy']) { const o = islandObj.getObjectByName(n); if (o) u.union(new THREE.Box3().setFromObject(o)); }
    const c = u.getCenter(new THREE.Vector3()), uh = u.max.y - u.min.y; c.y = u.min.y + uh * 0.45;
    const dir = camera.position.clone().sub(controls.target); dir.y = Math.max(dir.y, dir.length() * 0.18); dir.normalize();
    const W = innerWidth, H = innerHeight, wd = wide();
    // nothing sits beside the house any more, so it gets the middle of the screen
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * (W / H), span = Math.hypot(u.max.x - u.min.x, u.max.z - u.min.z) * 0.78;
    const dist = Math.max((uh / 2) / tv / (wd ? 0.58 : 0.62), (span / 2) / th / (wd ? 0.5 : 0.85));
    if (saved) card.mesh.visible = wd ? saved.cardVis : false;
    if (sproutView && sproutView.following()) sproutView.stop({ home: false });
    stopOrbitInertia(); applyPose(c.clone().addScaledVector(dir, dist), c);
    camera.clearViewOffset(); camera.updateProjectionMatrix();
  }
  function set(v) {
    v = !!v; if (v === on) return; if (v && !islandObj) return; on = v;
    if (v) {
      setMenu(false);
      saved = { vis: new Map(), cam: camera.position.clone(), tgt: controls.target.clone(), fluid: fluidPass.enabledFluid, cardVis: card.mesh.visible };
      for (const o of hideList()) { saved.vis.set(o, o.visible); o.visible = false; }
      fluidPass.enabledFluid = false;
      document.body.classList.add('house-mode'); $('houseBtn').title = 'Leave house mode (H)';
      frameHouse();
    } else {
      for (const [o, vis] of saved.vis) o.visible = vis;
      card.mesh.visible = saved.cardVis;
      for (const p of petals) if (p.kind === 'orig' && p.obj && !saved.vis.has(p.obj)) p.obj.visible = true;
      fluidPass.enabledFluid = waterMode === 'fluid';
      camera.clearViewOffset(); camera.updateProjectionMatrix();
      document.body.classList.remove('house-mode'); $('houseBtn').title = 'House mode (H)'; saved = null;
      recenter();
    }
    LS.set('houseMode', on);
  }
  $('houseBtn').onclick = () => set(!on);
  addEventListener('resize', () => { if (on) setTimeout(frameHouse, 60); });
  return { on: () => on, set, toggle: () => set(!on) };
})();
if (params.has('house')) { const tryHouse = () => (window.__fiBooted ? houseMode.set(true) : setTimeout(tryHouse, 300)); tryHouse(); }
// theme picker in the menu (Card)
const markTheme = () => document.querySelectorAll('#themeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === getTheme()));
document.querySelectorAll('#themeSeg button').forEach((b) => b.onclick = () => setTheme(b.dataset.v));
addEventListener(THEME_EVENT, markTheme); markTheme();
if (prefQuality !== quality && !params.get('quality')) setQuality(prefQuality);

let last = performance.now(), frames = 0, fpsT = last;
window.__fpsChip = createFpsChip({ getText: () => hud.textContent, getFps: () => stats.fps });
function render() { if (flyCam && flyCam.active()) { lighting.render(); return; } maybeFit(); tickRecenter(); controls.update(); if (sproutView) sproutView.adoptZoom(); lighting.render(); }
function hudText() { window.__fpsChip && window.__fpsChip.update(); hud.textContent = `fps ${stats.fps.toFixed(0)} · physics ${stats.simMs.toFixed(1)} ms · ${lighting.getQuality()}\nspin ${islandBody ? islandBody.angularVelocity.y.toFixed(2) : 0} rad/s · shake ${agitation.toFixed(1)}\npetals loose ${stats.detached} (spawned ${stats.spawned})\nwater ${waterMode}: ${fluidSim.liveCount} particles · fluid ${fluidMs.toFixed(1)} ms · cloud hits ${stats.waterHits}\ngfx ${(() => { const r = gfx.report(); return `${r.tier} tier · ${r.textures} textures ~${r.gpuMB} MB · scale ${r.scale} · pr ${r.pixelRatio}`; })()}${garden && garden.list.length ? `\nSprouts ${garden.list.length}: ${garden.list.map(s => s.name + ' ' + (s.creature && s.ready ? s.creature.getState().task : '…')).join(', ')} · ${(stats.creatureMs || 0).toFixed(2)} ms` : ''}`; }
const loopErr = { n: 0, last: 0 };
function loop() { const now = performance.now(); const dt = Math.max(0, (now - last) / 1000); last = now;
  if (explore && explore.active()) return;   // the Lowlands are on screen
  // one bad frame must not freeze the island or flood the console: log it, skip the frame, keep going;
  // a burst of failures (> 30 in 5 s) drops to light quality once, which removes the heaviest effects
  try { tickClock(dt); step(dt); gfx.frame(dt, stats.fps); if (pondWater && pondWater.material.map) { pondT += dt; pondWater.material.map.offset.set(Math.sin(pondT * 0.21) * 0.03, pondT * 0.012); } if (sproutView) sproutView.update(dt); if (flyCam) flyCam.update(dt); if (!(profile && profile.isOpen())) render(); }
  catch (e) { if (now - loopErr.last > 5000) loopErr.n = 0; loopErr.n++; loopErr.last = now; if (loopErr.n === 1 || loopErr.n % 300 === 0) reportError('Island animation', e, { quiet: loopErr.n > 1 });
    if (loopErr.n === 30 && !loopErr.degraded) { loopErr.degraded = true; try { setQuality('low'); notify('Switched to light mode to keep the island running.'); } catch (er) {} } }
  frames++; if (now - fpsT > 500) { stats.fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; hudText(); } }
if (!TEST) { renderer.setAnimationLoop(loop);
  // hidden tab: stop the sim + rendering entirely; resume without a giant dt
  document.addEventListener('visibilitychange', onPageVisibility);
  const startPlace = params.get('place') || LS.get('place', 'Los Angeles');
  const defaultStart = () => { net.want = startPlace; if (useCache()) { net.status = 'loading'; renderCard(); } search(startPlace); };
  // ?place= wins; otherwise the location calibrator: a stored real fix is used directly; while the first-start prompt is up, the named default city loads
  // Cloud Garden: the "use current location?" prompt waits until the player is past the intro / planting level (the default city loads meanwhile)
  const runLoc = () => geoLoc.start().then((r) => { if (r !== true) defaultStart(); }).catch((e) => { console.warn('location start failed', e); defaultStart(); });
  // Cloud Garden has no forecast: no city lookup, no location prompt; the island's own weather runs from the start
  void defaultStart; void runLoc; net.status = 'ok'; applyWeather(); applyTime(); fx.snap && fx.snap(); renderCard(); }
function startLocation() { if (startLocation.done) return; startLocation.done = true; if (window.__startLoc) window.__startLoc(); }

// ------------------------------------------------------------------ test/automation API
window.__cardPanels = cardPanels;
if (params.has('dbg')) window.__dbg = { backdrop, CLOUD_FILL, FRAME, scene, camera, lighting, THREE, renderer, controls, card };
window.__api = {
  advance(n = 1, dt = 1 / 30, doRender = true) { for (let i = 0; i < n; i++) { step(dt); if (sproutView) sproutView.update(dt); } if (doRender) render(); hudText(); return this.stats(); },
  renderOnly() { const t = performance.now(); render(); return performance.now() - t; },
  spin, shake, reset: resetAll, setQuality,
  tilt(ax, az) { islandBody.angularVelocity.x += ax; islandBody.angularVelocity.z += az; },
  setWaterMode(m) { waterMode = m; applyWaterMode(); },
  poke(i) { const c = cloudInfos[i ?? cloudInfos.reduce((b, c, k) => c.rest.distanceTo(poolCenter) < cloudInfos[b].rest.distanceTo(poolCenter) ? k : b, 0)];
    const p = new THREE.Box3().setFromObject(c.mesh).getCenter(new THREE.Vector3()); const r = hfSample(p.x, p.z); p.y = r.y; hitCloud(cloudInfos.indexOf(c), p, 2.2); stats.cloudPokes++; },
  stats() { return { ...stats, spinY: islandBody?.angularVelocity.y, attached: petals.filter(p => p.attached).length, waterAlive: fluidSim.liveCount, fluid: fluidStats(), waterMode, islandY: islandBody?.position.y } },
  setView(px, py, pz, tx, ty, tz) { recProgrammatic = true; stopOrbitInertia(); camera.position.set(px, py, pz); controls.target.set(tx, ty, tz); camera.up.set(0, 1, 0); controls.update(); stopOrbitInertia(); recProgrammatic = false; },
  recenter(opts) { return recenter(opts || {}); },
  homeFrame() { const g = computeHomeFrame(); const p = projectedContent(); return { pos: g.pos.toArray(), target: g.target.toArray(), cam: camera.position.toArray(), tgt: controls.target.toArray(), key: g.key, dist: g.dist, tmplLen: g.tmplLen, need: g.need, proj: p, lastManualOrbit, tweening: !!recTween }; },
  stopOrbitInertia, lastOrbit: () => lastManualOrbit,
  touchOrbit(t) { lastManualOrbit = (t == null ? performance.now() : t); return lastManualOrbit; },
  tweening: () => !!recTween,
  fitPoll: () => ({ on: !!maybeFitTimer, id: maybeFitTimer }),
  // weather/time override like weather/demo.html's __wx.show (debug panel values), transitions snapped
  weather({ state = 'clear', intensity = 1, hours = 14, windDir = 270, windSpeed = 12, temp = 18 } = {}) {
    $('ov').checked = true; stSel.value = state; $('int').value = intensity; $('hr').value = hours; $('wd').value = windDir; $('ws').value = windSpeed; $('tc').value = temp;
    applyWeather(); applyTime(); renderCard(); fx.snap(); return fx.getState(); },
  strike() { fx.strike(); },
  panels: () => ({ cfg: cardPanels.cfg, shown: cardPanels.st.shown, paused: cardPanels.st.paused }),
  panelShow(id, instant = true) { cardPanels.show(id, { instant }); }, panelTap() { return cardPanels.toggleTap(); },
  search, live: () => live, wind: () => ({ ...wind }),
  creature: () => creature && { ...creature.getState(), weights: creature.weights() },
  creatureBehavior(b) { creature && creature.setBehavior(b); },
  creatureWorld() { if (!creature) return null; const w = creature.root.getWorldPosition(new THREE.Vector3()); const l = islandObj.worldToLocal(w.clone());
    const bob = (() => { try { return creature.nodes && creature.nodes.Bobber; } catch (e) { return null; } })(), bw = bob ? bob.getWorldPosition(new THREE.Vector3()) : null; return { world: w.toArray(), islandLocal: l.toArray(), bobberWorld: bw && bw.toArray(), parentIsIsland: creature.root.parent === islandObj }; },
  bakeCount: () => fx.bakeCount || 0,
  envRefreshCount: () => (lighting.getEnvRefreshCount ? lighting.getEnvRefreshCount() : -1),
  petalSway() {   // compile-check whether the weather sway hook was injected into the physics petals' materials
    const mats = new Set(); scene.traverse(o => { if (o.isMesh && /^Petal_/.test(o.name)) mats.add(o.material); }); const out = [];
    for (const m of mats) { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      try { m.onBeforeCompile(sh, renderer); } catch (e) {} out.push({ name: m.name, swayHook: /uSway/.test(sh.vertexShader), wx: !!m.userData.wxInjected }); }
    const canopy = scene.getObjectByName('Tree_Canopy'); let canopySway = null;
    if (canopy) { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; try { canopy.material.onBeforeCompile(sh, renderer); } catch (e) {} canopySway = /uSway/.test(sh.vertexShader); }
    return { petals: out, canopySway }; },
  windowLightParent: () => { let l = null; scene.traverse(o => { if (o.name === 'DayNightWindowLight') l = o; }); return l && l.parent && l.parent.name; },
  garden: () => garden && garden.list.map(s => ({ id: s.id, name: s.name, seed: s.seed, vita: s.vita, ready: s.ready, anim: !!s.anim, state: s.creature && s.ready ? s.creature.getState() : null })),
  async plant(seed, vita, opt) { const sp = await garden.plant(seed, vita, opt); renderSproutUI(); return sp && sp.name; },
  removeSprout(id) { garden.remove(id); }, clearSprouts() { garden.clearAll(); },
  discovered: () => garden ? [...garden.discovered] : [],
  menu(open) { setMenu(open); }, selectPacket(seed, vita) { if (seed) selSeed = seed; if (vita) selVita = vita; renderSproutUI(); },
  setUnit(u) { document.querySelector(`#unitSeg button[data-v="${u}"]`).click(); },
  cardSize(s) { if (s != null) { card.setSize(s); $('cardSize').value = card.size; refreshOutputs(); } return card.size; },
  cardInfo() { return { size: card.size, pos: card.mesh.position.toArray(), scale: card.mesh.scale.x, visible: card.mesh.visible }; },
  cardRig(o) { if (o) { const k = frameHome.k || 'tall'; Object.assign(FRAME[k], o); frameHome(true);  if (o.H0) { card.H0 = o.H0; card.W0 = o.H0 * 1000 / 1400; card.mesh.geometry.dispose(); card.mesh.geometry = new THREE.PlaneGeometry(card.W0, card.H0); } }
    return { key: frameHome.k, frame: FRAME[frameHome.k], fit: window.__cardFit, planeDist: card.planeDist, H0: card.H0, bottomY: card.bottomY }; },
  // depth audit: rays through a grid over the card's screen rect; wherever a ray hits both, the island must be nearer than the card
  orbit(deg = 0, elev = 0) { const off = camera.position.clone().sub(controls.target); const sph = new THREE.Spherical().setFromVector3(off); sph.theta += deg * Math.PI / 180; sph.phi = Math.min(Math.PI * 0.49, Math.max(0.15, sph.phi - elev * Math.PI / 180)); camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph)); controls.update(); return [sph.theta, sph.phi]; },
  cardDepth(n = 24) { card.update(camera, 1, renderer.toneMappingExposure); card.mesh.updateMatrixWorld(true); scene.updateMatrixWorld(true);
    const g = card.mesh.geometry.parameters, cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(a * g.width / 2, b * g.height / 2, 0).applyMatrix4(card.mesh.matrixWorld).project(camera));
    const x0 = Math.max(-1, Math.min(...cs.map(c => c.x))), x1 = Math.min(1, Math.max(...cs.map(c => c.x))), y0 = Math.max(-1, Math.min(...cs.map(c => c.y))), y1 = Math.min(1, Math.max(...cs.map(c => c.y)));
    let both = 0, cardFront = 0, islandOnly = 0, cardOnly = 0; const rc = new THREE.Raycaster(), nd = new THREE.Vector2();
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { nd.set(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n); rc.setFromCamera(nd, camera);
      const hc = rc.intersectObject(card.mesh, false)[0], hi = rc.intersectObject(islandObj, true)[0];
      if (hc && hi) { both++; if (hc.distance < hi.distance) cardFront++; } else if (hi) islandOnly++; else if (hc) cardOnly++; }
    const ib = new THREE.Box3().setFromObject(islandObj), top = new THREE.Vector3((ib.min.x + ib.max.x) / 2, ib.max.y, (ib.min.z + ib.max.z) / 2).project(camera);
    return { overlap: both, cardInFront: cardFront, cardOnly, rect: { x0, x1, y0, y1 }, islandTopNdcY: top.y, overlapFracOfCardHeight: (top.y - y0) / (y1 - y0) }; },
  advisory: () => ({ phase: advisory.phase, current: advisory.current }), showAdvisory() { advisory.show(advisory.current || buildAdvisory()); }, settleAdvisory() { advisory.settle(); },
  chooseQuality, houseMode: (v) => { if (v != null) houseMode.set(v); return houseMode.on(); },
  perfState: () => ({ quality, pref: prefQuality, look: lighting.getQuality() }), voiceState: () => ({ muted: voice.isMuted(), volume: voice.getVolume(), speakers: voice.speakers().length, unlocked: voice.unlocked }),
  gameWeather: () => gw && { ...gw.state(), left: gw.left() }, setGameWeather: (st, k, secs) => { gw.set(st, k, secs); applyWeather(); applyTime(); renderCard(); }, setGameHours: (h) => { gw.setHours(h); applyTime(); },
  sproutMode: () => garden && garden.mode, net: () => ({ log: net.log, status: net.status, msg: net.msg, retryN: net.retryN, want: net.want }),
  chimney: () => fx.getChimney(), setChimney(m) { $('chim').value = m; fx.setChimney(m); },
  geo: () => ({ stored: geoLoc.stored(), log: geoLoc.log.slice(), place: live && live.place }), fpsChip: () => ({ collapsed: window.__fpsChip.isCollapsed(), text: window.__fpsChip.el.textContent, ls: localStorage.getItem('fi.fpsCollapsed') }),
  lookState() { return { hours: lighting.getHours(), quality: lighting.getQuality(), weather: fx.getState(), toneMapping: renderer.toneMapping }; },
  sproutView(on, id) { if (!sproutView) return null; if (on === true) return sproutView.start(id); if (on === false) return sproutView.stop({ home: true }); return sproutView.toggle(); },
  sproutViewState: () => sproutView && sproutView.state(),
  interactSprout: (kind) => sproutView && sproutView.interact(kind || 'pet'),
  cycleSprout: () => sproutView && sproutView.cycle(),
};
