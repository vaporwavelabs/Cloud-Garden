// Cloud Garden planting level: pick a seed, pick a Vitamix, dig a hole with the shovel (soil sound + dirt that falls,
// bounces and heaps), drop the seed in, shake the Vitamix over it, draw water from the clouds, water the seed, then a
// cutscene: a shoot pushes out of the soil and pops into the Sprout creature.
// Everything 3D lives in island-local space (children of the Island node), so it rides the floating island.
import * as THREE from 'three';
import { SEEDS, VITAS, varietyName } from './sprouts.js';
import { ELEMENTS } from './garden-game.js';

const ICON = (n) => new URL('../icons/' + n + '.png', import.meta.url).href;
const SEED_COL = { moss: '#7a8f3a', ember: '#c4532b', glow: '#2f9fb0', pearl: '#f5cfe0', frost: '#a87a4a' };
const SHOOT_COL = { moss: '#8fe14b', ember: '#ff8a3d', glow: '#7fe8e0', pearl: '#ffb3cf', frost: '#c9f0ff' };
const VITA_COL = { sun: '#ffc83d', moon: '#a9b8ff', thunder: '#ffe14d', rainbow: '#ff9ff3', nimbus: '#cfeaff' };
const STEPS = [['seed', 'Seed'], ['vita', 'Vitamix'], ['dig', 'Dig'], ['shake', 'Shake'], ['water', 'Water']];
const AVOID = [{ x: -0.621, z: 1.177, r: 0.36 }];             // spring pool (island-local)
const STREAM = { a: [-0.666, 1.266], b: [-1.077, 2.090], r: 0.18 };
const HOLE_R = 0.1, DIG_STROKES = 5, SHAKES = 9;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ sound (synthesised, no files)
function createSfx() {
  let ac = null, noise = null, suck = null, master = null;
  function ctx() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return ac; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate); const d = noise.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.55 + b * 3.2; }
    return ac;
  }
  function nz(t0, dur, { type = 'lowpass', f = 900, q = 0.8, g = 0.5, a = 0.01, f2 = null } = {}) {
    const c = ctx(); if (!c) return;
    const s = c.createBufferSource(); s.buffer = noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur); fl.Q.value = q;
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(g, t0 + a); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(gn); gn.connect(master); s.start(t0, Math.random() * 0.8); s.stop(t0 + dur + 0.05);
  }
  function tone(t0, f, dur, { type = 'sine', g = 0.25, f2 = null } = {}) {
    const c = ctx(); if (!c) return;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(g, t0 + 0.008); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn); gn.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  const now = () => (ctx() ? ac.currentTime : 0);
  return {
    unlock: () => { ctx(); },
    // shovel into soil: a scrape, a soft crunchy bite and a low thump, then the clods pattering down
    dig() { const t = now(); if (!ac) return;
      nz(t, 0.16, { type: 'bandpass', f: 2400, f2: 900, q: 0.9, g: 0.25 });
      nz(t + 0.05, 0.32, { type: 'lowpass', f: 700, q: 1.2, g: 0.8, a: 0.02 });
      tone(t + 0.05, 120, 0.22, { g: 0.35, f2: 55 });
      for (let i = 0; i < 6; i++) nz(t + 0.35 + i * 0.05 + Math.random() * 0.04, 0.06, { type: 'bandpass', f: 1200 + Math.random() * 1400, q: 2, g: 0.12 }); },
    plop() { const t = now(); if (!ac) return; tone(t, 520, 0.16, { g: 0.25, f2: 180 }); nz(t, 0.12, { f: 600, g: 0.3 }); },
    rattle() { const t = now(); if (!ac) return; for (let i = 0; i < 4; i++) nz(t + i * 0.025 + Math.random() * 0.01, 0.035, { type: 'highpass', f: 3500 + Math.random() * 2500, q: 1, g: 0.18, a: 0.002 }); },
    sparkle() { const t = now(); if (!ac) return; [1318, 1568, 1976, 2349, 2637].forEach((f, i) => tone(t + i * 0.07, f, 0.5, { g: 0.09, type: 'triangle' })); },
    cover() { const t = now(); if (!ac) return; nz(t, 0.5, { f: 500, f2: 250, g: 0.6, a: 0.05 }); },
    pour() { const t = now(); if (!ac) return; nz(t, 1.6, { type: 'bandpass', f: 2600, f2: 1500, q: 0.7, g: 0.3, a: 0.1 });
      for (let i = 0; i < 14; i++) { const s = t + 0.1 + Math.random() * 1.4, f = 500 + Math.random() * 700; tone(s, f, 0.07, { g: 0.07, f2: f * 1.8 }); } },
    suckStart() { const c = ctx(); if (!c || suck) return;
      const s = c.createBufferSource(); s.buffer = noise; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 500; fl.Q.value = 1.4;
      const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, c.currentTime); gn.gain.exponentialRampToValueAtTime(0.35, c.currentTime + 0.12);
      s.connect(fl); fl.connect(gn); gn.connect(master); s.start(); suck = { s, fl, gn }; },
    suckLevel(v) { if (suck && ac) suck.fl.frequency.setTargetAtTime(400 + v * 1400, ac.currentTime, 0.05); },
    suckStop() { if (!suck || !ac) return; const { s, gn } = suck; suck = null; gn.gain.cancelScheduledValues(ac.currentTime); gn.gain.setTargetAtTime(0.0001, ac.currentTime, 0.05); s.stop(ac.currentTime + 0.3); },
    full() { const t = now(); if (!ac) return; tone(t, 784, 0.18, { g: 0.15 }); tone(t + 0.1, 1175, 0.3, { g: 0.15 }); },
    rumble() { const t = now(); if (!ac) return; nz(t, 1.2, { f: 220, g: 0.5, a: 0.3 }); tone(t, 60, 1.2, { g: 0.2, f2: 90 }); },
    pop() { const t = now(); if (!ac) return; tone(t, 300, 0.25, { g: 0.3, f2: 1200 }); nz(t, 0.2, { type: 'highpass', f: 1500, g: 0.2 }); },
    fanfare() { const t = now(); if (!ac) return; [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.12, f, 0.45, { g: 0.14, type: 'triangle' })); },
    // the winning tune: a bright little melody over bouncy chords, ending on a big major chord with a sparkle
    win() { const t = now(); if (!ac) return;
      const mel = [[784, 0, .14], [988, .15, .14], [1175, .3, .14], [1568, .45, .3], [1319, .8, .14], [1568, .95, .5], [1760, 1.5, .14], [1568, 1.65, .14], [1319, 1.8, .14], [1568, 1.95, .9]];
      mel.forEach(([f, d, l]) => { tone(t + d, f, l + 0.12, { g: 0.13, type: 'triangle' }); tone(t + d, f * 2, l, { g: 0.03 }); });
      [[0, [262, 330, 392]], [.6, [294, 370, 440]], [1.2, [330, 415, 494]], [1.95, [262, 330, 392, 523]]].forEach(([d, ch]) => ch.forEach((f) => tone(t + d, f, d > 1.9 ? 1.4 : 0.5, { g: 0.06, type: 'sine' })));
      [0, .3, .6, .9, 1.2, 1.5, 1.8].forEach((d) => { tone(t + d, 110, 0.16, { g: 0.18, f2: 55 }); nz(t + d + 0.15, 0.05, { type: 'highpass', f: 6000, g: 0.05, a: 0.002 }); });
      [2093, 2637, 3136, 4186].forEach((f, i) => tone(t + 2.0 + i * 0.06, f, 0.6, { g: 0.04, type: 'triangle' })); },
  };
}

// ------------------------------------------------------------------ styles
const CSS = `
#pl{position:fixed;inset:0;z-index:70;pointer-events:none;font-family:Nunito,system-ui,sans-serif;color:#3b3355}
#pl .pl-touch{position:absolute;inset:0;pointer-events:auto;touch-action:none;cursor:none}
#pl .pl-touch.off{pointer-events:none}
#pl .pl-steps{position:absolute;top:calc(14px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none}
#pl .pl-steps span{padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.55);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:13px;font-weight:800;color:#7a7192;border:1.5px solid rgba(255,255,255,.7);white-space:nowrap}
#pl .pl-steps span.on{background:#fff;color:#3b3355;box-shadow:0 4px 14px rgba(60,40,90,.18)}
#pl .pl-steps span.done{background:rgba(143,225,75,.85);color:#fff;border-color:transparent}
#pl .pl-card{position:absolute;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(560px,calc(100vw - 24px));pointer-events:auto;
  background:rgba(255,255,255,.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1.5px solid rgba(255,255,255,.9);border-radius:24px;padding:16px 18px;box-shadow:0 12px 40px rgba(60,40,90,.22);transition:opacity .3s,transform .3s}
#pl .pl-card.hide{opacity:0;transform:translateX(-50%) translateY(20px);pointer-events:none}
#pl h3{margin:0 0 4px;font-size:21px;line-height:1.15}
#pl p{margin:0;font-size:15px;color:#625a7a;font-weight:700}
#pl .pl-bar{height:12px;border-radius:999px;background:rgba(80,60,120,.12);margin-top:12px;overflow:hidden}
#pl .pl-bar i{display:block;height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,#8fe14b,#4fc493);transition:width .2s}
#pl .pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:12px}
#pl .pl-opt{display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;border-radius:16px;border:2px solid rgba(80,60,120,.1);background:#fff;font:inherit;font-size:13px;font-weight:800;color:#3b3355;cursor:pointer;min-height:44px}
#pl .pl-opt img{width:46px;height:46px;object-fit:contain}
#pl .pl-opt small{font-size:12px;color:#8a82a0;font-weight:700}
#pl .pl-opt:hover:not(:disabled){border-color:#8fe14b;transform:translateY(-2px)}
#pl .pl-opt:disabled{opacity:.4;cursor:default}
#pl .pl-row{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
#pl .pl-btn{font:inherit;font-weight:800;font-size:15px;border:0;border-radius:999px;padding:11px 18px;min-height:44px;cursor:pointer;background:#ece8f4;color:#3b3355}
#pl .pl-btn.go{background:linear-gradient(135deg,#8fe14b,#4fc493);color:#fff;box-shadow:0 6px 18px rgba(79,196,147,.35)}
#pl .pl-shovel{position:absolute;left:0;top:0;width:86px;height:86px;pointer-events:none;transform-origin:20% 90%;display:none;filter:drop-shadow(0 6px 8px rgba(40,20,10,.35))}
#pl .pl-packet{position:absolute;left:50%;top:42%;width:120px;height:120px;margin:-60px 0 0 -60px;pointer-events:none;display:none;filter:drop-shadow(0 10px 14px rgba(40,20,60,.35))}
#pl .pl-packet img{width:100%;height:100%;object-fit:contain}
#pl .pl-can{position:absolute;right:16px;top:calc(60px + env(safe-area-inset-top));width:92px;padding:8px;border-radius:20px;background:rgba(255,255,255,.75);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:none;text-align:center;font-size:12px;font-weight:800}
#pl .pl-can .tank{position:relative;height:96px;border-radius:40px 40px 18px 18px;background:rgba(120,170,220,.15);overflow:hidden;border:2px solid rgba(120,170,220,.5)}
#pl .pl-can .tank i{position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(#8fd8ff,#4a9be8);transition:height .1s}
#pl .pl-drop{position:absolute;width:10px;height:13px;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;background:#6cc0ff;pointer-events:none;box-shadow:0 0 6px rgba(120,200,255,.8)}
#pl .pl-ring{position:absolute;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:3px dashed rgba(255,255,255,.9);pointer-events:none;display:none;animation:plspin 3s linear infinite}
@keyframes plspin{to{transform:rotate(360deg)}}
#pl .pl-toast{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) scale(.8);opacity:0;font-size:30px;font-weight:900;color:#fff;text-shadow:0 3px 0 #4fc493,0 6px 20px rgba(40,90,60,.4);transition:all .35s;pointer-events:none;white-space:nowrap}
#pl .pl-toast.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
#pl .pl-confetti{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#pl .pl-hi{margin:-4px 0 8px}
#pl .pl-bubble{display:inline-block;position:relative;padding:10px 16px;border-radius:20px;background:linear-gradient(135deg,#fff7c2,#ffe2f0);font-size:22px;font-weight:900;color:#3b3355;box-shadow:0 4px 0 rgba(60,40,90,.08);animation:plbub .5s cubic-bezier(.2,1.6,.4,1) both}
#pl .pl-bubble b{color:#e0558f}
@keyframes plbub{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
#pl .pl-name{display:flex;gap:8px;margin-top:12px}
#pl .pl-in{flex:1;min-width:0;font:inherit;font-size:17px;font-weight:800;color:#3b3355;padding:10px 14px;min-height:44px;border-radius:14px;border:2px solid rgba(80,60,120,.15);background:#fff}
#pl .pl-in:focus{outline:none;border-color:#8fe14b;box-shadow:0 0 0 3px rgba(143,225,75,.3)}
#pl .pl-title{position:absolute;top:calc(8px + env(safe-area-inset-top));left:0;right:0;text-align:center;display:none;pointer-events:none;white-space:nowrap;
  font-size:44px;font-weight:900;letter-spacing:.5px;color:#fffaf2;text-shadow:0 1px 0 #efe4d6,0 2px 0 #e6d8c6,0 3px 0 #dccbb6,0 4px 0 #d2bfa8,0 8px 16px rgba(90,60,30,.35)}
#pl.focus .pl-title{display:block;animation:plbub .5s cubic-bezier(.2,1.6,.4,1) both}
#pl.focus .pl-steps{top:calc(68px + env(safe-area-inset-top))}#pl.focus .pl-exit{top:calc(14px + env(safe-area-inset-top));padding:9px 13px}#pl.focus .pl-exit span{display:none}
#pl.focus .pl-can{top:calc(118px + env(safe-area-inset-top))}
#pl .pl-zoom{position:absolute;right:calc(12px + env(safe-area-inset-right));top:50%;transform:translateY(-50%);display:none;flex-direction:column;align-items:center;gap:12px;pointer-events:auto}
#pl.focus .pl-zoom,#pl.scout .pl-zoom{display:flex}
#pl .pl-zb.fly{display:none;font-size:22px}#pl.scout .pl-zb.fly{display:flex;align-items:center;justify-content:center}#pl.scout .pl-zb.sm[data-z=lock],#pl.scout .pl-zlt{display:none}
#pl .pl-exit{position:absolute;left:calc(12px + env(safe-area-inset-left));top:calc(60px + env(safe-area-inset-top));pointer-events:auto;border:2px solid #fff;border-radius:999px;padding:9px 15px;background:rgba(59,51,85,.72);color:#fff;font:900 14px Nunito,system-ui,sans-serif;box-shadow:0 4px 14px rgba(40,30,70,.25);cursor:pointer;z-index:3}
#pl .pl-scouthint{position:absolute;left:50%;top:calc(112px + env(safe-area-inset-top));transform:translateX(-50%);display:none;background:rgba(255,255,255,.85);border-radius:999px;padding:6px 14px;font:800 12.5px Nunito,sans-serif;white-space:nowrap;pointer-events:none}
#pl.scout .pl-scouthint{display:block}
body.fly-on #pl{display:none}
#pl .pl-zb{width:58px;height:58px;border-radius:50%;border:0;background:radial-gradient(circle at 35% 30%,#fffdf8,#f1e9dc);color:#6d6a6a;font:inherit;font-size:36px;font-weight:700;line-height:1;
  box-shadow:0 6px 14px rgba(70,50,30,.28),inset 0 -3px 0 rgba(150,120,90,.18);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;touch-action:manipulation}
#pl .pl-zb:active{transform:scale(.92)}
#pl .pl-zb.sm{width:50px;height:50px;font-size:22px}
#pl .pl-zb.lit{background:radial-gradient(circle at 35% 30%,#fff,#d9f5c4);box-shadow:0 0 0 3px #8fe14b,0 6px 14px rgba(70,50,30,.28);animation:plpulse 1.4s ease-in-out infinite}
@keyframes plpulse{50%{transform:scale(1.08)}}
#pl .pl-zl{font-size:11px;font-weight:900;color:#fff;text-shadow:0 1px 3px rgba(40,30,20,.6);margin-top:-8px;text-align:center;max-width:72px}
#pl .pl-tools{position:absolute;left:50%;bottom:150px;transform:translateX(-50%);display:none;gap:clamp(14px,6vw,34px);align-items:flex-end;pointer-events:auto;transition:bottom .25s}
#pl.focus .pl-tools{display:flex}
#pl .pl-tool{position:relative;width:70px;height:70px;border:0;background:none;padding:0;cursor:default;opacity:.62;transform:scale(.88);transition:transform .25s,opacity .25s;touch-action:none;
  filter:drop-shadow(0 0 0 #fff) drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(0 6px 8px rgba(60,40,20,.35))}
#pl .pl-tool svg{width:100%;height:100%;display:block;pointer-events:none}
#pl .pl-tool.on{opacity:1;transform:scale(1.12) translateY(-4px)}
#pl .pl-tool.act{cursor:pointer;animation:plpulse 1.4s ease-in-out infinite}
#pl .pl-tool.done{opacity:.8}
#pl .pl-tool.done::after{content:'✓';position:absolute;right:-2px;top:-2px;width:22px;height:22px;border-radius:50%;background:#8fe14b;color:#fff;font-size:14px;font-weight:900;line-height:22px;text-align:center}
@media (max-width:640px){#pl .pl-title{font-size:36px}#pl.focus .pl-steps{top:calc(58px + env(safe-area-inset-top))}#pl .pl-tool{width:58px;height:58px}#pl .pl-zb{width:52px;height:52px;font-size:32px}#pl .pl-zb.sm{width:46px;height:46px;font-size:20px}}
body.pl-on #sproutViewModes,body.pl-on #sproutViewHud,body.pl-on #sproutViewRow,body.pl-on #sproutViewActs,body.pl-on #sproutViewChips,body.pl-on #sproutEmote,body.pl-on #levelHint,body.pl-on #sgProf,body.pl-on #exp,body.pl-on #flyBtn,body.pl-on #menuBtn,body.pl-on #recenterBtn,body.pl-on #houseBtn,body.pl-on #sproutViewBtn,body.pl-on #hint,body.pl-on #sgBtn,body.pl-on #sgPanel,body.pl-on .fps-chip{visibility:hidden!important}
@media (max-width:640px){#pl .pl-steps span{padding:5px 8px;font-size:12px}#pl h3{font-size:19px}#pl .pl-can{top:calc(56px + env(safe-area-inset-top));width:78px}#pl .pl-can .tank{height:78px}}
@media (prefers-reduced-motion:reduce){#pl .pl-ring{animation:none}}
`;
const SHOVEL_SVG = `<svg viewBox="0 0 100 100"><g transform="rotate(-35 50 50)"><rect x="46" y="4" width="8" height="52" rx="4" fill="#b07a45"/><rect x="38" y="0" width="24" height="9" rx="4.5" fill="#8a5a30"/>
<path d="M33 56 h34 v14 c0 14 -8 26 -17 30 c-9 -4 -17 -16 -17 -30 z" fill="#c9d3de" stroke="#8796a8" stroke-width="2.5"/><path d="M40 60 h8 v14 c0 8 -3 14 -6 17" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/></g></svg>`;

const TOOL_SHOVEL = `<svg viewBox="0 0 100 100"><g transform="rotate(32 50 50)"><path d="M43 6 h14 a6 6 0 0 1 6 6 v6 a6 6 0 0 1 -6 6 h-2 v30 h-10 v-30 h-2 a6 6 0 0 1 -6 -6 v-6 a6 6 0 0 1 6 -6z M47 11 v9 h6 v-9z" fill="#9a6538"/>
<rect x="45" y="22" width="10" height="36" rx="3" fill="#b07a45"/><path d="M32 56 h36 v12 c0 15 -9 25 -18 30 c-9 -5 -18 -15 -18 -30z" fill="#7e8790" stroke="#5c646c" stroke-width="2.5"/><path d="M40 61 h7 v12 c0 8 -3 13 -5 16" fill="none" stroke="#c3cad1" stroke-width="3" stroke-linecap="round"/></g></svg>`;
const TOOL_PACKET = `<svg viewBox="0 0 100 100"><path d="M24 12 h52 l-2 6 l3 6 l-3 6 l2 6 v52 a6 6 0 0 1 -6 6 h-38 a6 6 0 0 1 -6 -6 v-52 l2 -6 l-3 -6 l3 -6z" fill="#d9c3a2" stroke="#b49a76" stroke-width="2.5"/>
<rect x="32" y="40" width="36" height="34" rx="9" fill="#fff8ec"/><circle cx="43" cy="55" r="3.2" fill="#3a2a22"/><circle cx="57" cy="55" r="3.2" fill="#3a2a22"/><circle cx="44" cy="54" r="1" fill="#fff"/><circle cx="58" cy="54" r="1" fill="#fff"/>
<path d="M46 61 q4 4 8 0" fill="none" stroke="#3a2a22" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="38" cy="62" rx="3.5" ry="2" fill="#f4a3a8"/><ellipse cx="62" cy="62" rx="3.5" ry="2" fill="#f4a3a8"/></svg>`;
const TOOL_CLOUD = `<svg viewBox="0 0 100 100"><defs><linearGradient id="plcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#bcdcf3"/></linearGradient></defs>
<path d="M22 62 a14 14 0 0 1 4 -27 a20 20 0 0 1 37 -8 a15 15 0 0 1 21 14 a11 11 0 0 1 -3 21z" fill="url(#plcg)" stroke="#9fc4e2" stroke-width="2"/>
<g fill="#5aaef0"><path d="M32 70 q4 7 0 11 q-4 -4 0 -11z"/><path d="M50 72 q4 7 0 11 q-4 -4 0 -11z"/><path d="M68 70 q4 7 0 11 q-4 -4 0 -11z"/><path d="M41 82 q3.5 6 0 9 q-3.5 -3 0 -9z"/><path d="M59 82 q3.5 6 0 9 q-3.5 -3 0 -9z"/></g></svg>`;

// ------------------------------------------------------------------ the level
export function createPlantLevel(ctx) {
  const { scene, camera, renderer, controls, getIsland, getClouds, hitCloud, game, garden, homeFrame, applyPose, notify = () => {}, onDone = () => {}, onStart = () => {}, getFly = () => null } = ctx;
  const sfx = createSfx();
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.id = 'pl'; root.hidden = true;
  root.innerHTML = `<div class="pl-touch off"></div><button class="pl-exit" type="button" aria-label="Exit planting">✕<span> Exit planting</span></button><div class="pl-scouthint">Drag to look around · pinch or +/− to zoom · tap grass to dig</div><div class="pl-steps"></div><div class="pl-ring"></div><div class="pl-packet"><img alt=""></div>
    <div class="pl-can"><div class="tank"><i></i></div><div style="margin-top:4px">Cloud water</div></div><div class="pl-shovel">${SHOVEL_SVG}</div><div class="pl-toast"></div>
    <div class="pl-title" aria-hidden="true">Sprouting</div>
    <div class="pl-zoom"><button class="pl-zb fly" data-z="fly" aria-label="Fly around to find a spot">✈️</button><button class="pl-zb" data-z="in" aria-label="Zoom in">+</button><button class="pl-zb" data-z="out" aria-label="Zoom out">−</button>
      <button class="pl-zb sm" data-z="lock" aria-label="Unlock the camera">🔒</button><div class="pl-zl pl-zlt">Locked</div></div>
    <div class="pl-tools"><button class="pl-tool" data-t="dig" aria-label="Shovel">${TOOL_SHOVEL}</button><button class="pl-tool" data-t="shake" aria-label="Seed packet">${TOOL_PACKET}</button><button class="pl-tool" data-t="water" aria-label="Rain cloud: touch and hold">${TOOL_CLOUD}</button></div>
    <div class="pl-card hide"></div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const touch = $('.pl-touch'), stepsEl = $('.pl-steps'), card = $('.pl-card'), shovel = $('.pl-shovel'), packet = $('.pl-packet'), can = $('.pl-can'), ring = $('.pl-ring'), toast = $('.pl-toast');
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  let L = null;   // the run: { step, seed, vita, hole:{x,y,z}, ... }
  let camTw = null, timers = [], ptr = null;
  const later = (ms, fn) => { const id = setTimeout(() => { timers = timers.filter((t) => t !== id); if (L) fn(); }, ms); timers.push(id); return id; };

  // ---------------------------------------------------------------- 3D bits (island-local)
  const grp = new THREE.Group(); grp.name = 'PlantLevel';
  const holeMat = new THREE.MeshStandardMaterial({ color: '#3b2716', roughness: 1, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 40), holeMat); hole.rotation.x = -Math.PI / 2; hole.renderOrder = 2;
  const rimMat = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1, flatShading: true });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.22, 8, 28), rimMat); rim.rotation.x = -Math.PI / 2;
  const fillMat = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1, flatShading: true });
  const fill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), fillMat);
  grp.add(hole, rim, fill);
  // dirt clods: instanced, simple physics on a little heap heightmap around the hole
  const MAXC = 140, clodGeo = new THREE.IcosahedronGeometry(1, 0), clodMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const clods = new THREE.InstancedMesh(clodGeo, clodMat, MAXC); clods.frustumCulled = false; clods.count = 0; clods.castShadow = true; grp.add(clods);
  const C = [], HM = { n: 24, cell: 0.022, h: new Float32Array(24 * 24) };
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), col = new THREE.Color();
  // sparkles + water drops (points-ish small meshes)
  const MAXF = 160, fxGeo = new THREE.SphereGeometry(1, 6, 4), fxMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const fxm = new THREE.InstancedMesh(fxGeo, fxMat, MAXF); fxm.frustumCulled = false; fxm.count = 0; grp.add(fxm); const F = [];
  // the shoot (cutscene)
  const shoot = new THREE.Group(); const stemMat = new THREE.MeshStandardMaterial({ color: '#7cc84a', roughness: 0.6 }), leafMat = new THREE.MeshStandardMaterial({ color: '#8fe14b', roughness: 0.5, side: THREE.DoubleSide });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 1, 8), stemMat); stem.position.y = 0.5; shoot.add(stem);
  const leafGeo = new THREE.SphereGeometry(1, 12, 8); leafGeo.scale(1, 0.25, 0.55); leafGeo.translate(1, 0, 0);
  const leaves = [0, Math.PI].map((r) => { const l = new THREE.Mesh(leafGeo, leafMat); l.rotation.y = r; shoot.add(l); return l; });
  const bud = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), leafMat); shoot.add(bud);
  grp.add(shoot);

  function heapAt(x, z) { if (!L) return 0; const n = HM.n, i = Math.floor((x - L.hole.x) / HM.cell + n / 2), j = Math.floor((z - L.hole.z) / HM.cell + n / 2); return i >= 0 && j >= 0 && i < n && j < n ? HM.h[j * n + i] : 0; }
  function heapAdd(x, z, v) { const n = HM.n, ci = (x - L.hole.x) / HM.cell + n / 2, cj = (z - L.hole.z) / HM.cell + n / 2;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i = Math.floor(ci) + di, j = Math.floor(cj) + dj; if (i < 0 || j < 0 || i >= n || j >= n) continue; const w = Math.exp(-(di * di + dj * dj) / 2.2); HM.h[j * n + i] += v * w; } }
  function insideHole(x, z) { return Math.hypot(x - L.hole.x, z - L.hole.z) < L.holeR * 0.9; }
  function groundAt(x, z) { return L.hole.y + (insideHole(x, z) ? -0.03 * L.dig : 0) + heapAt(x, z); }

  function spawnClods(n, power = 1) {
    const away = L.tossDir;
    for (let i = 0; i < n && C.length < MAXC; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * L.holeR * 0.6;
      const dir = away + (Math.random() - 0.5) * 1.5, sp = (0.25 + Math.random() * 0.35) * power;
      const c = new THREE.Color(Math.random() < 0.15 ? '#5c8a35' : Math.random() < 0.5 ? '#6b4a2b' : '#7d5a37').offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
      C.push({ x: L.hole.x + Math.cos(a) * r, y: L.hole.y + 0.01, z: L.hole.z + Math.sin(a) * r, vx: Math.cos(dir) * sp, vz: Math.sin(dir) * sp, vy: 0.55 + Math.random() * 0.5 * power,
        s: 0.009 + Math.random() * 0.012, rx: Math.random() * 6, ry: Math.random() * 6, wr: (Math.random() - 0.5) * 20, rest: false, c });
    }
  }
  function updateClods(dt) {
    for (const p of C) {
      if (p.rest) continue;
      p.vy -= 3.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wr * dt; p.ry += p.wr * 0.7 * dt;
      const g = groundAt(p.x, p.z) + p.s * 0.6;
      if (p.y < g) { p.y = g;
        if (Math.abs(p.vy) < 0.18) { p.rest = true; heapAdd(p.x, p.z, p.s * 0.55); }
        else { p.vy = -p.vy * 0.32; p.vx *= 0.55; p.vz *= 0.55; p.wr *= 0.5; } }
    }
    for (let i = 0; i < C.length; i++) { const p = C[i];
      tmpQ.setFromEuler(tmpE.set(p.rx, p.ry, 0)); tmpS.setScalar(p.s * (p.gone != null ? Math.max(0.001, 1 - p.gone) : 1)); tmpM.compose(tmpP.set(p.x, p.y, p.z), tmpQ, tmpS); clods.setMatrixAt(i, tmpM); clods.setColorAt(i, p.c); }
    clods.count = C.length; clods.instanceMatrix.needsUpdate = true; if (clods.instanceColor) clods.instanceColor.needsUpdate = true;
  }
  function spawnFx(n, o) {
    for (let i = 0; i < n; i++) { if (F.length >= MAXF) F.shift();
      const a = Math.random() * Math.PI * 2, r = (o.spread || 0.05) * Math.random();
      F.push({ x: o.x + Math.cos(a) * r, y: o.y + (o.dy || 0) * Math.random(), z: o.z + Math.sin(a) * r, vx: Math.cos(a) * (o.out || 0), vz: Math.sin(a) * (o.out || 0), vy: o.vy ?? -0.2, g: o.g ?? 0.6,
        s: o.s || 0.01, life: o.life || 1.2, t: 0, c: new THREE.Color(Array.isArray(o.color) ? o.color[(Math.random() * o.color.length) | 0] : o.color) }); }
  }
  function updateFx(dt) {
    for (const p of F) { p.t += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (L && p.y < groundAt(p.x, p.z)) p.t = p.life; }
    for (let i = F.length - 1; i >= 0; i--) if (F[i].t >= F[i].life) F.splice(i, 1);
    for (let i = 0; i < F.length; i++) { const p = F[i], k = 1 - p.t / p.life; tmpM.compose(tmpP.set(p.x, p.y, p.z), tmpQ.identity(), tmpS.setScalar(p.s * (0.4 + 0.6 * k))); fxm.setMatrixAt(i, tmpM); fxm.setColorAt(i, p.c); }
    fxm.count = F.length; fxm.instanceMatrix.needsUpdate = true; if (fxm.instanceColor) fxm.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- camera
  function camTo(target, distK, dur = 1.2, done, elev = null) {
    const home = homeFrame(); const dir = new THREE.Vector3().subVectors(home.pos, home.target).normalize();
    if (elev != null) { const hz = new THREE.Vector3(dir.x, 0, dir.z).normalize(); dir.copy(hz.multiplyScalar(Math.cos(elev))).add(new THREE.Vector3(0, Math.sin(elev), 0)).normalize(); }
    const tgt = target ? target.clone() : home.target.clone(); const pos = tgt.clone().addScaledVector(dir, (home.dist || home.pos.distanceTo(home.target)) * distK);
    camTw = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, start: performance.now(), dur, done };
  }
  function holeWorld(up = 0) { const isl = getIsland(); return isl.localToWorld(new THREE.Vector3(L.hole.x, L.hole.y + up, L.hole.z)); }

  // ---------------------------------------------------------------- sprouting focus
  // Once the player digs, the camera locks onto the dig site, close up. The lock button frees the camera to look around
  // (drag to turn, pinch or +/- to zoom); pressing it again flies back to the dig site and locks it. The focus ends when
  // the Sprout has popped out and said hello.
  const FX = { on: false, locked: true, k: 0.5, touch: false };
  const zoomEl = $('.pl-zoom'), lockBtn = zoomEl.querySelector('[data-z="lock"]'), lockTxt = zoomEl.querySelector('.pl-zlt'), toolsEl = $('.pl-tools');
  const ELEV = 0.72;   // a lower, closer look at the hole, like a garden-bed close-up
  function setTouch(on) { FX.touch = on; touch.classList.toggle('off', !(on && (!FX.on || FX.locked))); }
  function focusCam(dur = 0.9) { if (L && L.hole) camTo(holeWorld(0.04), FX.k, dur, null, ELEV); }
  function syncFocus() {
    root.classList.toggle('focus', FX.on);
    lockBtn.textContent = FX.locked ? '🔒' : '🎯'; lockBtn.classList.toggle('lit', FX.on && !FX.locked);
    lockBtn.setAttribute('aria-label', FX.locked ? 'Unlock the camera to look around' : 'Focus back on the dig site');
    lockTxt.textContent = FX.locked ? 'Locked' : 'Back to dig';
  }
  function focusStart() { if (FX.on || !L) return; FX.on = true; FX.locked = true; FX.k = innerWidth < innerHeight ? 0.34 : 0.32; controls.enabled = false; syncFocus(); setTouch(FX.touch); focusCam(1.0); }
  function focusEnd() { if (!FX.on) return; FX.on = false; FX.locked = true; controls.enabled = false; syncFocus(); setTouch(FX.touch); }
  function setLock(v, quiet) {
    if (!FX.on) return; FX.locked = v; controls.enabled = !v;
    if (v) focusCam(0.8); else camTw = null;
    setTouch(FX.touch); syncFocus(); if (!quiet) say(v ? 'Back to your dig site' : 'Look around: drag to turn', 1200);
  }
  function zoom(dir) {
    const f = dir > 0 ? 0.8 : 1.25;
    if (FX.locked) { FX.k = THREE.MathUtils.clamp(FX.k * f, 0.2, 1.2); focusCam(0.35); }
    else { const t = controls.target, d = camera.position.clone().sub(t); const len = THREE.MathUtils.clamp(d.length() * f, 0.6, 40); applyPose(t.clone().add(d.setLength(len)), t.clone()); }
  }
  zoomEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !L) return; sfx.unlock();
    if (b.dataset.z === 'fly') { const f = getFly(); if (f && scouting()) { camTw = null; f.enter(); } return; }
    if (scouting()) { scoutZoom(b.dataset.z === 'in' ? 1 : -1); return; }
    if (b.dataset.z === 'in') zoom(1); else if (b.dataset.z === 'out') zoom(-1); else setLock(!FX.locked); });
  root.querySelector('.pl-exit').addEventListener('click', () => { if (L && !L.cut) end(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && L && !L.cut && !document.body.classList.contains('fly-on')) end(false); });

  // ---------------------------------------------------------------- choosing a spot: look around, zoom in on a patch of grass, or fly
  const scouting = () => !!(L && L.step === 'dig' && !L.strokes && !FX.on);
  function syncScout() { root.classList.toggle('scout', scouting()); }
  function orbit(dx, dy) {
    const t = controls.target, off = camera.position.clone().sub(t), sph = new THREE.Spherical().setFromVector3(off);
    sph.theta -= dx * 0.006; sph.phi = THREE.MathUtils.clamp(sph.phi - dy * 0.005, 0.25, 1.45);
    applyPose(t.clone().add(new THREE.Vector3().setFromSpherical(sph)), t.clone());
  }
  function scoutZoom(dir, at = null) {
    camTw = null; const t = controls.target.clone(), off = camera.position.clone().sub(t);
    const h = hitIsland(at || { clientX: innerWidth / 2, clientY: innerHeight * 0.45 });
    const f = dir > 0 ? 0.72 : 1.38, len = THREE.MathUtils.clamp(off.length() * f, 0.45, 30);
    const nt = dir > 0 && h ? t.lerp(h.world, 0.45) : t;
    applyPose(nt.clone().add(off.setLength(len)), nt);
  }
  const touches = new Map(); let pinch0 = 0;
  root.querySelector('.pl-touch').addEventListener('wheel', (e) => { if (!scouting()) return; e.preventDefault(); scoutZoom(e.deltaY < 0 ? 1 : -1, e); }, { passive: false });
  function syncTools(cur) { const order = ['dig', 'shake', 'water'], i = order.indexOf(cur);
    toolsEl.querySelectorAll('.pl-tool').forEach((b) => { const j = order.indexOf(b.dataset.t); b.classList.toggle('on', j === i); b.classList.toggle('done', i >= 0 ? j < i : cur === 'done'); b.classList.toggle('act', b.dataset.t === 'water' && cur === 'water'); }); }
  // the rain cloud tool: touch and hold it to draw cloud water, and again once full to rain on the seed
  const cloudTool = toolsEl.querySelector('[data-t="water"]');
  cloudTool.addEventListener('pointerdown', (e) => {
    if (!L || L.step !== 'water' || L.cut) { if (L && L.step === 'dig') say('Tap your hole to dig'); return; }
    e.preventDefault(); sfx.unlock(); cloudTool.setPointerCapture && cloudTool.setPointerCapture(e.pointerId);
    const r = cloudTool.getBoundingClientRect(); ptr = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height * 0.4, sx: e.clientX, t: performance.now() };
    if (L.water < 1) { L.sucking = true; L.cloudPt = null; sfx.suckStart(); } else if (L.watered < 1) { L.pouring = true; sfx.pour(); rainAt(L.hole, true); }
  });
  cloudTool.addEventListener('pointerup', (e) => onUp(e)); cloudTool.addEventListener('pointercancel', (e) => onUp(e));
  toolsEl.addEventListener('click', (e) => { const b = e.target.closest('.pl-tool'); if (!b || !L || b.dataset.t === 'water') return;
    say(L.step === 'dig' ? 'Tap your hole to dig' : L.step === 'shake' ? 'Drag the packet side to side' : 'Use the rain cloud', 1100); });

  // ---------------------------------------------------------------- UI helpers
  function steps(cur) { syncTools(cur); const i = STEPS.findIndex((s) => s[0] === cur); stepsEl.innerHTML = STEPS.map(([k, n], j) => `<span class="${j < i ? 'done' : j === i ? 'on' : ''}">${j < i ? '✓ ' : ''}${n}</span>`).join(''); }
  function setCard(html) { card.innerHTML = html; card.classList.remove('hide'); }
  function bar(v) { const b = card.querySelector('.pl-bar i'); if (b) b.style.width = Math.round(clamp01(v) * 100) + '%'; }
  function say(t, ms = 1400) { toast.textContent = t; toast.classList.add('on'); later(ms, () => toast.classList.remove('on')); }
  function project(v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; }
  function pick(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }
  // Sprouts already on the island carry big invisible helper meshes (pick/shadow volumes): taps go through them, and through anything hidden
  function solidHit(o, isl) { for (; o && o !== isl; o = o.parent) { if (!o.visible || o.name === 'Creature' || (o.userData && o.userData.creature)) return false; } return true; }
  function hitIsland(e) {
    pick(e); const isl = getIsland(); const h = ray.intersectObject(isl, true).find((x) => !grp.getObjectById(x.object.id) && solidHit(x.object, isl));
    if (!h) return null; let o = h.object, grass = false; while (o && o !== isl) { if (/Grass_Top/.test(o.name)) grass = true; o = o.parent; }
    const lp = isl.worldToLocal(h.point.clone()); return { grass, lp, world: h.point };
  }
  function goodSpot(lp) {
    for (const z of AVOID) if (Math.hypot(lp.x - z.x, lp.z - z.z) < z.r) return false;
    const { a, b, r } = STREAM, abx = b[0] - a[0], abz = b[1] - a[1], t = clamp01(((lp.x - a[0]) * abx + (lp.z - a[1]) * abz) / (abx * abx + abz * abz));
    if (Math.hypot(lp.x - (a[0] + abx * t), lp.z - (a[1] + abz * t)) < r) return false;
    for (const sp of garden.list) { const p = sp.pos && sp.pos(); if (p && Math.hypot(p.x - lp.x, p.z - lp.z) < 0.3) return false; }
    const c = garden.list.find((s) => s.creature && s.ready); if (c && c.creature.isWalkable && !c.creature.isWalkable(lp.x, lp.z)) return false;
    return true;
  }

  // ---------------------------------------------------------------- steps
  function stepSeed() {
    L.step = 'seed'; steps('seed'); setTouch(false);
    const S = game.state();
    const has = Object.keys(SEEDS).some((k) => S.seeds[k] > 0);
    setCard(`<h3>Pick a seed</h3><p>${has ? 'Each seed grows a different kind of Sprout.' : 'You are out of seeds. Buy some in the Garden shop with Dewdrops.'}</p>
      <div class="pl-grid">${Object.keys(SEEDS).map((k) => `<button class="pl-opt" data-k="${k}" ${S.seeds[k] > 0 ? '' : 'disabled'}><img src="${ICON(SEEDS[k].icon)}" alt="">${esc(SEEDS[k].name)}<small>${ELEMENTS[k].element} · ×${S.seeds[k] || 0}</small></button>`).join('')}</div>
      <div class="pl-row"><button class="pl-btn" data-a="quit">Not now</button>${has ? '' : '<button class="pl-btn go" data-a="shop">Open shop</button>'}</div>`);
  }
  function stepVita() {
    L.step = 'vita'; steps('vita');
    const S = game.state(); const has = Object.keys(VITAS).some((k) => S.vitas[k] > 0);
    setCard(`<h3>Pick a Vitamix sprouter</h3><p>${has ? 'The Vitamix gives your Sprout its glow and mood.' : 'You are out of Vitamix. Buy some in the Garden shop.'}</p>
      <div class="pl-grid">${Object.keys(VITAS).map((k) => `<button class="pl-opt" data-v="${k}" ${S.vitas[k] > 0 ? '' : 'disabled'}><img src="${ICON(VITAS[k].icon)}" alt="">${esc(VITAS[k].name)}<small>×${S.vitas[k] || 0}</small></button>`).join('')}</div>
      <div class="pl-row"><button class="pl-btn" data-a="back">Back</button>${has ? '' : '<button class="pl-btn go" data-a="shop">Open shop</button>'}</div>`);
  }
  function stepDig() {
    L.step = 'dig'; L.dig = 0; L.strokes = 0; touch.style.cursor = 'none'; steps('dig'); setTouch(true); shovel.style.display = 'block';
    { const isl = getIsland(); const c = isl.localToWorld(new THREE.Vector3(0.1, 0, 0.7)); camTo(c, innerWidth < innerHeight ? 0.62 : 0.5, 1.1, null, 0.95); }
    setCard(`<h3>Dig a hole</h3><p class="pl-say">Grab the shovel and tap a patch of grass to dig.</p><div class="pl-bar"><i></i></div>`);
  }
  function stepShake() {
    L.step = 'shake'; L.shakes = 0; L.lastDir = 0; L.lastX = null; L.turnX = null; steps('shake'); setTouch(true); touch.style.cursor = 'grab'; shovel.style.display = 'none'; ring.style.display = 'none';
    packet.querySelector('img').src = ICON(VITAS[L.vita].icon); packet.style.display = 'block'; packet.style.transform = '';
    setCard(`<h3>Shake the Vitamix</h3><p>Drag the packet side to side over the hole. Keep shaking!</p><div class="pl-bar"><i></i></div>`);
  }
  function stepWater() {
    L.step = 'water'; L.water = 0; L.watered = 0; touch.style.cursor = 'pointer'; steps('water'); packet.style.display = 'none'; can.style.display = 'block'; $('.pl-can .tank i').style.height = '0%';
    if (FX.on) { if (FX.locked) focusCam(1.0); } else camTo(null, 1, 1.3);
    setCard(`<h3>Draw water from the clouds</h3><p class="pl-say">Touch and hold the rain cloud${FX.on ? ' below' : ''}, or the clouds around the island, to suck up cloud water.</p><div class="pl-bar"><i></i></div>`);
  }

  card.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !L) return; sfx.unlock();
    if (b.dataset.k) { L.seed = b.dataset.k; stepVita(); }
    else if (b.dataset.v) { L.vita = b.dataset.v; stepDig(); }
    else if (b.dataset.a === 'back') { if (L.step === 'vita') stepSeed(); else if (L.step === 'dig' && !L.strokes) { clearHole(); stepVita(); } }
    else if (b.dataset.a === 'quit') end(false);
    else if (b.dataset.a === 'shop') { end(false); game.setOpen(true); }
    else if (b.dataset.a === 'finish') finish();
    else if (b.dataset.a === 'roll') { const n = genName(L.seed); const inp = card.querySelector('.pl-in'); if (inp) inp.value = n; const nm = card.querySelector('.pl-nm'); if (nm) nm.textContent = n; sfx.sparkle(); }
  });

  // ---------------------------------------------------------------- pointer play
  function placeHole(lp) {
    const isl = getIsland(); if (!grp.parent) isl.add(grp);
    L.hole = { x: lp.x, y: lp.y + 0.004, z: lp.z }; L.holeR = HOLE_R; HM.h.fill(0);
    L.tossDir = Math.atan2(lp.z - 0.6, lp.x - 0.2) + (Math.random() - 0.5);   // throw dirt outward, away from the island centre-ish
    hole.position.set(lp.x, L.hole.y, lp.z); hole.scale.setScalar(0.001); hole.visible = true;
    rim.position.set(lp.x, L.hole.y, lp.z); rim.scale.setScalar(0.001); rim.visible = true; fill.visible = false;
    if (FX.on) focusCam(0.8); else focusStart();
  }
  function clearHole() { hole.visible = rim.visible = fill.visible = false; shoot.visible = false; C.length = 0; F.length = 0; HM.h.fill(0); if (L) L.hole = null; ring.style.display = 'none'; }
  function digStroke() {
    L.strokes++; L.dig = L.strokes / DIG_STROKES; sfx.dig(); spawnClods(13, 0.8 + L.dig * 0.4);
    shovel.animate([{ transform: shovel.style.transform + ' rotate(0deg)' }, { transform: shovel.style.transform + ' rotate(28deg) translateY(14px)' }, { transform: shovel.style.transform + ' rotate(-20deg) translateY(-10px)' }, { transform: shovel.style.transform }], { duration: 420, easing: 'ease-out' });
    bar(L.dig); if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
    if (L.strokes >= DIG_STROKES) {
      setTouch(false); ring.style.display = 'none'; card.querySelector('.pl-say').textContent = 'Nice hole! In goes the seed…';
      later(650, () => {   // the seed drops in
        const s = { x: L.hole.x, y: L.hole.y + 0.35, z: L.hole.z, vy: 0 }; L.seedDrop = s;
        L.seedMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: SEED_COL[L.seed], roughness: 0.35 }));
        L.seedMesh.scale.set(0.022, 0.03, 0.022); grp.add(L.seedMesh);
      });
    }
  }
  function onDown(e) {
    if (!L) return; sfx.unlock(); touch.setPointerCapture && touch.setPointerCapture(e.pointerId);
    ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), drag: false };
    if (scouting()) { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); ptr.drag = true; } return; }
    digDown(e);
  }
  function digDown(e) {
    if (L.step === 'dig') {
      const h = hitIsland(e);
      if (!L.hole || !L.strokes) {
        if (!h || !h.grass) { say('Dig on the grass'); return; }
        if (!goodSpot(h.lp)) { say('Too close to water or a Sprout'); return; }
        if (!L.hole || Math.hypot(h.lp.x - L.hole.x, h.lp.z - L.hole.z) > HOLE_R * 1.5) { placeHole(h.lp); card.querySelector('.pl-say').textContent = 'Good spot! Keep tapping it to dig.'; }
        digStroke(); return;
      }
      if (h && Math.hypot(h.lp.x - L.hole.x, h.lp.z - L.hole.z) < 0.35) digStroke(); else say('Dig at your hole');
    } else if (L.step === 'water') {
      if (L.water < 1) { if (cloudAt(e) != null) { L.sucking = true; sfx.suckStart(); } else say('Touch the clouds'); }
      else { const h = hitIsland(e); if (h) { rainAt(h.lp); L.pouring = true; sfx.pour(); if (!nearSeed()) say('Rain on your planted seed'); } else say('Tap your planted seed'); }
    }
  }
  function onMove(e) {
    shovel.style.transform = `translate(${e.clientX - 18}px, ${e.clientY - 78}px)`;
    if (!L || !ptr || ptr.id !== e.pointerId) { if (L && L.step === 'shake') movePacket(e, false); return; }
    if (scouting() && touches.has(e.pointerId)) {
      const pv = touches.get(e.pointerId); touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2) { const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 && Math.abs(d - pinch0) > 24) { scoutZoom(d > pinch0 ? 1 : -1, { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }); pinch0 = d; } return; }
      if (!ptr.drag && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 9) ptr.drag = true;
      if (ptr.drag) { camTw = null; orbit(e.clientX - pv.x, e.clientY - pv.y); }
      ptr.x = e.clientX; ptr.y = e.clientY; return;
    }
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (L.step === 'water' && L.pouring && rain.on && !rain.tool) { const h = hitIsland(e); if (h) rainAt(h.lp); }
    if (L.step === 'shake') movePacket(e, true);
    if (L.step === 'water' && L.sucking && cloudAt(e) == null) { L.sucking = false; sfx.suckStop(); }
    if (L.step === 'water' && !L.sucking && L.water < 1 && cloudAt(e) != null) { L.sucking = true; sfx.suckStart(); }
  }
  function onUp(e) {
    if (L && scouting() && touches.has(e.pointerId)) { const was = ptr; touches.delete(e.pointerId); if (touches.size < 2) pinch0 = 0;
      if (was && was.id === e.pointerId && !was.drag && performance.now() - was.t < 600 && !touches.size) digDown(e); if (ptr && ptr.id === e.pointerId) ptr = null; return; }
    touches.delete(e.pointerId);
    if (ptr && ptr.id === e.pointerId) ptr = null; if (L) { if (L.sucking) { L.sucking = false; sfx.suckStop(); } L.pouring = false; rainOff(); } }
  touch.addEventListener('pointerdown', onDown); touch.addEventListener('pointermove', onMove);
  touch.addEventListener('pointerup', onUp); touch.addEventListener('pointercancel', onUp);
  // keep the shovel at the pointer even when it moves over the card
  addEventListener('pointermove', (e) => { if (L && L.step === 'dig') shovel.style.transform = `translate(${e.clientX - 18}px, ${e.clientY - 78}px)`; }, { passive: true });

  function movePacket(e, held) {
    const hw = holeWorld(0.25), p = project(hw);
    const x = held ? e.clientX : p.x, y = held ? Math.min(e.clientY, innerHeight - 220) : p.y;
    packet.style.left = x + 'px'; packet.style.top = y + 'px';
    if (!held) return;
    if (L.lastX != null) { const dx = x - L.lastX; const dir = Math.sign(dx);
      if (Math.abs(dx) > 2) { packet.style.transform = `rotate(${Math.max(-35, Math.min(35, dx * 1.5))}deg)`;
        if (dir && L.lastDir && dir !== L.lastDir && Math.abs(x - (L.turnX ?? x)) > 26) { L.shakes++; L.turnX = x; sfx.rattle(); bar(L.shakes / SHAKES);
          spawnFx(5, { x: L.hole.x, y: L.hole.y + 0.22, z: L.hole.z, spread: 0.05, vy: -0.1, g: 0.8, s: 0.008, life: 0.9, color: [VITA_COL[L.vita], '#ffffff', VITA_COL[L.vita]] });
          if (L.shakes >= SHAKES) shakeDone(); }
        if (dir) { if (dir !== L.lastDir) L.turnX = L.turnX ?? x; L.lastDir = dir; } } }
    L.lastX = x;
  }
  function shakeDone() {
    setTouch(false); ptr = null; packet.style.transform = 'rotate(150deg)'; sfx.sparkle();
    spawnFx(60, { x: L.hole.x, y: L.hole.y + 0.3, z: L.hole.z, dy: 0.1, spread: 0.04, vy: -0.05, g: 0.5, s: 0.009, life: 1.4, color: [VITA_COL[L.vita], '#ffffff', '#fff6b0'] });
    card.querySelector('p').textContent = 'Sprinkled! Covering the seed with soil…';
    later(1100, () => { packet.style.display = 'none'; sfx.cover(); L.covering = 0; });
    later(2100, () => { stepWater(); setTouch(true); });
  }
  function cloudAt(e) {
    pick(e); const cs = getClouds(); if (!cs.length) return null;
    const objs = cs.map((c) => c.obj); const h = ray.intersectObjects(objs, true)[0]; if (!h) return null;
    const isl = getIsland(); const hi = ray.intersectObject(isl, true).find((q) => solidHit(q.object, isl)); if (hi && hi.distance < h.distance) return null;
    let o = h.object; while (o && !objs.includes(o)) o = o.parent; const i = cs.findIndex((c) => c.obj === o); L.cloudPt = h.point; return i < 0 ? null : cs[i].i;
  }
  function dropTo(x, y) {
    const r = can.getBoundingClientRect(); const d = document.createElement('div'); d.className = 'pl-drop'; d.style.left = x + 'px'; d.style.top = y + 'px'; root.appendChild(d);
    const a = d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${r.left + r.width / 2 - x}px,${r.top + r.height * 0.6 - y}px) scale(.5)`, opacity: 0.2 }], { duration: 450 + Math.random() * 200, easing: 'cubic-bezier(.5,0,.8,.6)' });
    a.onfinish = () => d.remove();
  }

  // ---------------------------------------------------------------- the little rain cloud that appears above the spot being watered
  const rainCloud = new THREE.Group(); rainCloud.visible = false; grp.add(rainCloud);
  { const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfe6ff', emissiveIntensity: 0.25, transparent: true });
    for (const [x, y, z, r] of [[0, 0, 0, 0.07], [0.065, -0.01, 0.01, 0.05], [-0.065, -0.012, 0, 0.052], [0.02, 0.035, -0.01, 0.05], [-0.025, 0.02, 0.03, 0.045], [0.03, -0.015, -0.04, 0.045]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); s.position.set(x, y, z); s.scale.y = 0.8; rainCloud.add(s); }
    rainCloud.userData.mat = m; }
  const rain = { on: false, tool: false, x: 0, y: 0, z: 0, k: 0 };
  function rainAt(lp, tool = false) { rain.on = true; rain.tool = tool; rain.x = lp.x; rain.z = lp.z; rain.y = (lp.y != null ? lp.y : L.hole.y) + 0.42; if (!rainCloud.visible) { rainCloud.visible = true; rain.k = 0; rainCloud.position.set(rain.x, rain.y - 0.12, rain.z); } }
  function rainOff() { rain.on = false; rain.tool = false; }
  const nearSeed = () => !!(L && L.hole && (rain.tool || !rain.on || Math.hypot(rain.x - L.hole.x, rain.z - L.hole.z) < 0.45));
  function updateRain(dt) {
    if (!rainCloud.visible) return;
    rain.k = THREE.MathUtils.clamp(rain.k + (rain.on ? dt * 4 : -dt * 2.5), 0, 1);
    rainCloud.position.lerp(new THREE.Vector3(rain.x, rain.y + Math.sin(performance.now() / 300) * 0.01, rain.z), 1 - Math.exp(-dt * 10));
    rainCloud.scale.setScalar(0.2 + 0.8 * ease(rain.k)); rainCloud.userData.mat.opacity = Math.min(1, rain.k * 1.5);
    if (!rain.on && rain.k <= 0) rainCloud.visible = false;
  }

  // ---------------------------------------------------------------- per frame
  let dropT = 0, jigT = 0;
  function update(dt) {
    syncScout();
    if (FX.on) { const ch = card.classList.contains('hide') ? 0 : card.offsetHeight; toolsEl.style.bottom = (ch ? ch + 30 : 24) + 'px'; }
    dt *= window.__plTimeScale || 1;   // tests on a 1 fps software renderer speed the level up
    if (camTw) { camTw.t = (performance.now() - camTw.start) / 1000; const e = ease(clamp01(camTw.t / camTw.dur));
      applyPose(camTw.p0.clone().lerp(camTw.p1, e), camTw.t0.clone().lerp(camTw.t1, e)); if (camTw.t >= camTw.dur) { const d = camTw.done; camTw = null; if (d) d(); } }
    if (!L || !L.hole) { if (C.length || F.length) { updateClods(dt); updateFx(dt); } return; }
    // hole + rim grow with the digging
    const want = L.holeR * (0.35 + 0.65 * L.dig); hole.scale.setScalar(THREE.MathUtils.lerp(hole.scale.x, L.strokes ? want : 0.001, 1 - Math.exp(-dt * 12)));
    rim.scale.set(hole.scale.x * 1.08, hole.scale.x * 1.08, hole.scale.x * (0.5 + L.dig)); rim.position.y = L.hole.y + 0.004;
    if (L.step === 'dig' && !L.strokes) { const p = project(holeWorld()); ring.style.display = 'block'; ring.style.left = p.x + 'px'; ring.style.top = p.y + 'px'; }
    else if (L.step === 'dig' && L.strokes < DIG_STROKES) { const p = project(holeWorld()); ring.style.display = 'block'; ring.style.left = p.x + 'px'; ring.style.top = p.y + 'px'; }
    if (L.seedDrop) { const s = L.seedDrop; s.vy -= 3 * dt; s.y += s.vy * dt; const floor = L.hole.y - 0.02;
      if (s.y <= floor) { s.y = floor; L.seedDrop = null; sfx.plop(); spawnClods(4, 0.3); later(500, () => stepShake()); }
      L.seedMesh.position.set(s.x, s.y + 0.03, s.z); L.seedMesh.rotation.z += dt * 6; }
    if (L.step === 'shake' && !ptr && packet.style.display === 'block') movePacket({}, false);
    if (L.covering != null) { // the heap slides back into the hole: clods shrink away, a soft mound rises
      L.covering = Math.min(1, L.covering + dt / 0.9); const e = ease(L.covering);
      for (const p of C) { p.gone = e; p.x += (L.hole.x - p.x) * dt * 2; p.z += (L.hole.z - p.z) * dt * 2; }
      HM.h.forEach((v, i) => { HM.h[i] = v * (1 - dt * 3); });
      fill.visible = true; fill.position.set(L.hole.x, L.hole.y - 0.01, L.hole.z); fill.scale.set(L.holeR * 1.05 * e + 0.001, 0.035 * e + 0.001, L.holeR * 1.05 * e + 0.001);
      hole.scale.setScalar(Math.max(0.001, want * (1 - e * 0.15)));
      if (L.seedMesh && e > 0.3) L.seedMesh.visible = false;
      if (L.covering >= 1) { L.covering = null; C.length = 0; HM.h.fill(0); }
    }
    if (L.step === 'water') {
      if (L.sucking && L.water < 1) {
        L.water = Math.min(1, L.water + dt / 2.6); sfx.suckLevel(L.water); bar(L.water); $('.pl-can .tank i').style.height = (L.water * 100) + '%';
        dropT -= dt; if (dropT <= 0 && ptr) { dropT = 0.05; dropTo(ptr.x + (Math.random() - 0.5) * 40, ptr.y + (Math.random() - 0.5) * 30); }
        jigT -= dt; if (jigT <= 0 && L.cloudPt) { jigT = 0.22; const ci = cloudAt({ clientX: ptr ? ptr.x : 0, clientY: ptr ? ptr.y : 0 }); if (ci != null && hitCloud) try { hitCloud(ci, L.cloudPt, 0.5, 1); } catch (e) {} }
        if (L.water >= 1) { L.sucking = false; sfx.suckStop(); sfx.full(); say('Full!'); card.querySelector('h3').textContent = 'Water your seed';
          card.querySelector('.pl-say').textContent = 'Now touch and hold your planted seed, or the rain cloud, to water it.'; bar(0); if (FX.on) { if (FX.locked) focusCam(1.0); } else camTo(holeWorld(0.05), 0.62, 1.1); }
      }
      if (L.pouring && L.water >= 1 && L.watered < 1) {
        const rx = rain.on ? rain.x : L.hole.x, rz = rain.on ? rain.z : L.hole.z, ry = rain.on ? rain.y : L.hole.y;
        spawnFx(3, { x: rx, y: ry + 0.3, z: rz, spread: 0.05, vy: -0.3, g: 2.2, s: 0.007, life: 0.8, color: ['#8fd8ff', '#bfe9ff', '#5aa9f0'] });
      }
      if (L.pouring && L.water >= 1 && L.watered < 1 && nearSeed()) {
        L.watered = Math.min(1, L.watered + dt / 1.8); bar(L.watered); $('.pl-can .tank i').style.height = ((1 - L.watered) * 100) + '%';
        fillMat.color.lerpColors(new THREE.Color('#6b4a2b'), new THREE.Color('#3e2a18'), L.watered);
        if (L.watered >= 1) { L.pouring = false; setTouch(false); can.style.display = 'none'; card.classList.add('hide'); say('Planted!', 1200); later(900, cutscene); }
      }
    }
    if (L.cut) cutUpdate(dt);
    updateRain(dt);
    updateClods(dt); updateFx(dt);
  }

  // ---------------------------------------------------------------- cutscene: shoot -> Sprout
  function cutscene() {
    steps('done'); stepsEl.style.opacity = '0';
    if (FX.on) { FX.locked = true; controls.enabled = false; syncFocus(); FX.k = Math.min(FX.k, 0.26); syncTools('done'); camTo(holeWorld(0.08), FX.k, 1.6, null, ELEV); } else camTo(holeWorld(0.08), 0.38, 1.6);
    sfx.rumble(); leafMat.color.set(SHOOT_COL[L.seed]); stemMat.color.set(SHOOT_COL[L.seed]).offsetHSL(0, 0, -0.15);
    shoot.visible = true; shoot.position.set(L.hole.x, L.hole.y + 0.02, L.hole.z); shoot.scale.setScalar(0.001);
    L.cut = { t: 0, planted: false };
  }
  function cutUpdate(dt) {
    const c = L.cut; c.t += dt; const t = c.t;
    // 0-1.2 s: the mound trembles
    const tr = t < 1.4 ? Math.sin(t * 60) * 0.004 * Math.min(1, t) : 0; fill.position.x = L.hole.x + tr; fill.position.z = L.hole.z + tr * 0.6;
    if (t > 1.0 && t < 1.05) spawnClods(6, 0.25);
    // 1.2-3.2 s: the shoot pushes up, leaves unfurl, the bud swells
    const g = clamp01((t - 1.2) / 2.0), e = ease(g);
    if (!c.planted) {
      shoot.scale.setScalar(Math.max(0.001, e));
      stem.scale.set(1.4, 0.001 + 0.22 * e, 1.4); stem.position.y = 0.11 * e;
      leaves.forEach((l, i) => { l.scale.setScalar(0.001 + 0.07 * ease(clamp01((g - 0.35) / 0.65))); l.position.y = 0.21 * e - 0.03; l.rotation.z = (i ? -1 : 1) * (0.9 - 0.6 * ease(clamp01((g - 0.4) / 0.6))) * (i ? -1 : 1); });
      bud.scale.setScalar(0.001 + 0.04 * ease(clamp01((g - 0.6) / 0.4)) * (1 + 0.12 * Math.sin(t * 14) * clamp01((t - 2.8) / 0.4)));
      bud.position.y = 0.225 * e; shoot.rotation.y += dt * 0.6 * (1 - g);
      if (t > 1.3 && Math.random() < dt * 20) spawnFx(1, { x: L.hole.x, y: L.hole.y + 0.05 + 0.12 * e, z: L.hole.z, spread: 0.08, vy: 0.15, g: -0.05, s: 0.006, life: 1.1, color: ['#fffbe0', VITA_COL[L.vita]] });
    }
    // 3.6 s: pop! the Sprout climbs out of the soil
    if (t > 3.6 && !c.planted) { c.planted = true; plantNow(); }
    if (c.planted) { c.k = (c.k || 0) + dt; shoot.scale.setScalar(Math.max(0.001, 1 - c.k / 0.25)); if (c.k > 0.25) shoot.visible = false; fill.scale.y = Math.max(0.001, fill.scale.y * (1 - dt * 2)); }
  }
  async function plantNow() {
    sfx.pop(); spawnFx(40, { x: L.hole.x, y: L.hole.y + 0.12, z: L.hole.z, spread: 0.03, out: 0.5, vy: 0.4, g: 0.8, s: 0.01, life: 1.2, color: ['#ffffff', VITA_COL[L.vita], SHOOT_COL[L.seed]] });
    const run = L;
    let sp = null; try { sp = await game.plant(run.seed, run.vita, { start: [run.hole.x, run.hole.z], creature: { spawnSkipSeed: true } }); } catch (e) { console.error('plant failed', e); }
    if (!L || L !== run) return;
    if (!sp) { notify('The Sprout could not be planted.', 'Your seed and Vitamix were given back.'); end(false); return; }
    run.sp = sp;
    const grown = sp.creature && sp.creature.grown ? sp.creature.grown : Promise.resolve();
    await Promise.race([grown, new Promise((r) => setTimeout(r, 4000))]);
    if (!L || L !== run) return;
    // win: tune + confetti of flowers and leaves, then the Sprout dances to say hello, then it gets its name
    sfx.win(); confetti(); say('It sprouted!', 2200);
    const c = sp.creature;
    if (c && c.dance) { const isl = getIsland(), cam = isl.worldToLocal(camera.position.clone()), st0 = c.getState();
      try { c.dance(Math.atan2(cam.x - st0.x, cam.z - st0.z)); } catch (e) {} }
    await new Promise((r) => setTimeout(r, 2600));
    if (!L || L !== run) return;
    focusEnd();   // the Sprout is out and has said hello: the sprouting focus is over
    run.name = genName(run.seed);
    const el = ELEMENTS[run.seed];
    setCard(`<div class="pl-hi"><span class="pl-bubble">Hi${playerName() ? ' ' + esc(playerName()) : ''}! I'm <b class="pl-nm">${esc(run.name)}</b>!</span></div>
      <p>Your new ${esc(el.element)} Sprout (${esc(el.cls)}) likes ${esc(el.likes)}. Keep this name, roll a new one, or type your own.</p>
      <div class="pl-name"><input class="pl-in" maxlength="24" value="${esc(run.name)}" aria-label="Sprout name" autocomplete="off" enterkeyhint="done"><button class="pl-btn" data-a="roll" aria-label="New name">🎲 New name</button></div>
      <div class="pl-row"><button class="pl-btn go" data-a="finish">That's my name!</button></div>`);
    const inp = card.querySelector('.pl-in');
    inp.addEventListener('input', () => { const v = inp.value.trim(); card.querySelector('.pl-nm').textContent = v || '…'; });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(); } });
  }
  // element-flavoured cute names: a start + an ending, e.g. Cinderpip, Mossbelle, Glimmerdoo
  const NAME_A = { moss: ['Moss', 'Fern', 'Clover', 'Sprig', 'Bramble', 'Pip', 'Juniper', 'Twig'], ember: ['Cinder', 'Ember', 'Blaze', 'Sizzle', 'Spark', 'Toasty', 'Flick', 'Ash'],
    glow: ['Glimmer', 'Lumi', 'Twinkle', 'Shroom', 'Dazzle', 'Nova', 'Beam', 'Fizz'], pearl: ['Petal', 'Rosie', 'Blossom', 'Lily', 'Peony', 'Daisy', 'Posy', 'Pearl'],
    frost: ['Frost', 'Flurry', 'Snowy', 'Icicle', 'Brr', 'Hail', 'Nippy', 'Crystal'] };
  const NAME_B = ['pip', 'bell', 'doo', 'kin', 'bop', 'sy', 'puff', 'bean', 'boo', 'let', 'ette', 'wink', 'nub', 'loo'];
  function playerName() { try { return (window.__boot && window.__boot.profiles && window.__boot.profiles.current().name) || ''; } catch (e) { return ''; } }
  function genName(seed) { const a = NAME_A[seed] || NAME_A.moss; let n = '';
    for (let i = 0; i < 6; i++) { n = a[(Math.random() * a.length) | 0] + NAME_B[(Math.random() * NAME_B.length) | 0]; if (!garden.list.some((s) => s.name === n)) break; } return n; }
  // confetti: flowers and leaves bursting from both lower corners and drifting down (2D canvas over the scene)
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = document.createElement('canvas'); cv.className = 'pl-confetti'; root.appendChild(cv);
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const PET = ['#ff9ec7', '#ffd24d', '#a9c8ff', '#c9a7ff', '#ffffff', '#ffb38a'], LEAF = ['#7cc84a', '#8fe14b', '#5aa83a', '#a6e36b'];
    const P = []; const N = W < 640 ? 90 : 150;
    for (let i = 0; i < N; i++) { const side = i % 3, sz = 7 + Math.random() * 9;
      const x = side === 2 ? Math.random() * W : side ? W + 10 : -10, y = side === 2 ? -20 - Math.random() * H * 0.5 : H * (0.65 + Math.random() * 0.2);
      const a = side === 2 ? Math.PI / 2 : side ? -Math.PI / 2 - 0.35 - Math.random() * 0.6 : -Math.PI / 2 + 0.35 + Math.random() * 0.6, sp = side === 2 ? 40 : 650 + Math.random() * 500;
      P.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * 6, vr: (Math.random() - 0.5) * 8, s: sz, ph: Math.random() * 6,
        leaf: Math.random() < 0.4, c: Math.random() < 0.4 ? LEAF[(Math.random() * LEAF.length) | 0] : PET[(Math.random() * PET.length) | 0], delay: side === 2 ? Math.random() * 0.8 : Math.random() * 0.25 }); }
    let last = performance.now(), age = 0;
    (function frame(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; age += dt; g.clearRect(0, 0, W, H);
      const fade = age > 4.2 ? Math.max(0, 1 - (age - 4.2) / 0.8) : 1; g.globalAlpha = fade;
      for (const p of P) { if (age < p.delay) continue;
        p.vy += 520 * dt; p.vx *= Math.pow(0.18, dt); p.vy = Math.min(p.vy, 90 + p.s * 4); if (p.vy > 0) p.vy *= Math.pow(0.4, dt);
        p.x += (p.vx + Math.sin(age * 2.2 + p.ph) * 40) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(age * 3 + p.ph)));
        if (p.leaf) { g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(40,90,30,.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-p.s * 0.9, 0); g.lineTo(p.s * 0.9, 0); g.stroke(); }
        else { g.fillStyle = p.c; for (let k = 0; k < 5; k++) { const a = k * 1.2566; g.beginPath(); g.arc(Math.cos(a) * p.s * 0.45, Math.sin(a) * p.s * 0.45, p.s * 0.42, 0, Math.PI * 2); g.fill(); }
          g.fillStyle = p.c === '#ffd24d' ? '#ff9a3d' : '#ffd24d'; g.beginPath(); g.arc(0, 0, p.s * 0.28, 0, Math.PI * 2); g.fill(); }
        g.restore(); }
      if (age < 5 && cv.isConnected) requestAnimationFrame(frame); else cv.remove(); })(last);
  }
  function finish() { const sp = L && L.sp; const inp = card.querySelector('.pl-in');
    if (sp && inp) { const v = inp.value.trim(); if (v) garden.rename(sp, v); }
    if (sp && sp.creature) try { sp.creature.setBehavior(garden.behavior || 'auto'); } catch (e) {}
    end(true, sp); }

  // ---------------------------------------------------------------- start / end
  function start({ intro = false } = {}) {
    if (L) return true;
    if (garden.list.length >= garden.max) { notify('The garden is full (3 Sprouts).', 'Release one to make room.'); return false; }
    L = { step: null, dig: 0, strokes: 0, hole: null, intro };
    try { onStart(); } catch (e) {}
    root.hidden = false; stepsEl.style.opacity = '1'; document.body.classList.add('pl-on'); controls.enabled = false;
    clearHole(); fill.visible = false; fillMat.color.set('#6b4a2b'); grp.visible = true;
    if (!grp.parent) getIsland().add(grp);
    camTo(null, 0.78, 1.0);
    stepSeed(); return true;
  }
  function end(ok, sp) {
    timers.forEach(clearTimeout); timers = []; sfx.suckStop();
    const was = L; FX.on = false; FX.locked = true; syncFocus(); L = null; ptr = null; touches.clear(); rainOff(); rainCloud.visible = false; root.classList.remove('scout');
    { const f = getFly(); if (f && f.active()) f.exit(); }
    root.hidden = true; card.classList.add('hide'); setTouch(false); shovel.style.display = packet.style.display = can.style.display = ring.style.display = 'none';
    toast.classList.remove('on'); document.body.classList.remove('pl-on');
    if (was && was.seedMesh) { grp.remove(was.seedMesh); was.seedMesh.geometry.dispose(); was.seedMesh.material.dispose(); }
    hole.visible = rim.visible = shoot.visible = false;
    if (!ok) { fill.visible = false; C.length = 0; F.length = 0; HM.h.fill(0); }
    camTo(null, 1, 1.3, () => { controls.enabled = true; });
    // the watered patch fades out after a while
    if (ok) setTimeout(() => { if (!L) fill.visible = false; }, 25000);
    onDone(!!ok, sp || null);
  }
  // test helper: screen position of an island-local ground point (x, z)
  function _probe(x, y, names) { if (names) { pick({ clientX: x, clientY: y }); return ray.intersectObject(getIsland(), true).filter((q) => !grp.getObjectById(q.object.id) && solidHit(q.object, getIsland())).slice(0, 4).map((q) => { let o = q.object, n = []; while (o && n.length < 4) { n.push(o.name || o.type); o = o.parent; } return n.join('<') + '@' + q.distance.toFixed(2); }); } const h = hitIsland({ clientX: x, clientY: y }); return h ? { grass: h.grass, ok: h.grass && goodSpot(h.lp), x: h.lp.x, z: h.lp.z } : null; }
  function _screenOf(x, z) { const isl = getIsland(); const top = isl.localToWorld(new THREE.Vector3(x, 3, z)), bot = isl.localToWorld(new THREE.Vector3(x, -3, z));
    const r = new THREE.Raycaster(top, bot.clone().sub(top).normalize()); const h = r.intersectObject(isl, true).find((q) => !grp.getObjectById(q.object.id) && solidHit(q.object, isl)); return h ? project(h.point) : null; }
  return { start, end: () => L && end(false), update, active: () => !!L, scouting, rain: () => ({ ...rain, visible: rainCloud.visible }), scoutZoom, orbit, step: () => (L ? L.step : null), _L: () => L, focus: () => ({ on: FX.on, locked: FX.locked, k: FX.k }), setLock, zoom, _screenOf, _probe, sfx };
}
