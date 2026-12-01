// AEGIS open-world Nova City, phase 1: free walking, solid buildings, city block grid, minimap.
import * as THREE from './vendor/three.module.min.js';
import { AegisVFX } from './AegisVFX.js';
import { createFirePool } from './realism.js';
import { createFireSystem } from './destruction.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import * as BGU from './vendor/addons/utils/BufferGeometryUtils.js';
import * as SU from './vendor/addons/utils/SkeletonUtils.js';
import { createAudio } from './audio.js';
import { createCampaignUI } from './campaign-ui.js';
import { advanceOpeningState, appendSaveArchive, createOpeningState, FOLLOW_DISTANCE_METERS, isOpeningMissionComplete, migrateLegacyMissionIndex } from './opening-missions.js';
import { advanceSignalState, createSignalState, isSignalMissionComplete, signalPlayStyle } from './signal-missions.js';
import { activeNovaUnitIndices, advanceNovaFollowupState, createNovaFollowupState, isNovaMissionComplete, NOVA_WAVE_SIZE } from './nova-followup.js';
import { advanceCampaignRuntime, campaignObjectiveDefinitions, createCampaignRuntimeState, getCampaignObjective } from './campaign-runtime.js';
import { createCampaignWorld } from './campaign-world.js';

export function startOpen(ROOT, ASSET) {
  const L = []; const on = (t, tg, f, o) => { tg.addEventListener(t, f, o); L.push([t, tg, f, o]); };
  let disposed = false, raf = 0, menuPaused = true, menuHasOpened = false, cameraSensitivity = 1, fps30 = false; let campaignMenu = null;
  const audio = createAudio(); for (const n of ['drone', 'wind', 'heli', 'alarm', 'boom', 'crowd', 'crack', 'rain', 'fire', 'collapse', 'rubble', 'dblast', 'dexp', 'arty']) audio.loadSample(n, ASSET('s_' + n + '.mp3')); audio.setAmbient('nova'); audio.setMusic('calm');
  const orientation = window.matchMedia('(orientation: portrait)'); ROOT.dataset.rot = orientation.matches ? '1' : '0';
  const rw = () => (ROOT.dataset.rot === '1' ? ROOT.clientHeight : ROOT.clientWidth) || 640, rh = () => (ROOT.dataset.rot === '1' ? ROOT.clientWidth : ROOT.clientHeight) || 360;

  // ---------- layout constants (metres) ----------
  const NB = 5, BLOCK = 64, ROAD = 10, PITCH = BLOCK + ROAD, SW = 4, CURB = .25;
  const HALF = (NB * PITCH - ROAD) / 2 + ROAD; // outer limit of walkable area
  const bc = k => (k - (NB - 1) / 2) * PITCH;   // block centre for index k
  const streetC = k => (k - NB / 2) * PITCH;   // street centre line, k = 0..NB

  // ---------- UI ----------
  const css = document.createElement('style'); css.textContent = `
  .oc{position:absolute;inset:0;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;color:#eaf2ff}
  .oc.rotated{width:100vh;height:100vw;width:100dvh;inset:auto;top:50%;left:50%;right:auto;bottom:auto;transform:translate(-50%,-50%) rotate(90deg);transform-origin:center center}
  .oc canvas.gl{position:absolute;inset:0;width:100%;height:100%;display:block}
  .oc.cine > *:not(canvas):not(.ck){display:none!important}
  .oc.cine .mm{display:none!important}
  .oc .mm{position:absolute;top:calc(10px + env(safe-area-inset-top,0px));right:calc(10px + env(safe-area-inset-right,0px));width:112px;height:112px;border-radius:50%;border:2px solid rgba(160,200,255,.55);box-shadow:0 0 12px rgba(0,0,0,.6);background:#0d1117}
  .oc .zone{position:absolute;top:12px;left:0;right:0;text-align:center;font-weight:700;font-size:15px;text-shadow:0 1px 6px #000;pointer-events:none}
  .oc .zone small{display:block;font-weight:400;font-size:11px;opacity:.75}
  .oc .hint{position:absolute;left:26%;right:24%;bottom:14px;border-radius:10px;text-align:center;font-size:13px;text-shadow:0 1px 6px #000;pointer-events:none;transition:opacity 1.2s;background:linear-gradient(transparent,rgba(0,0,0,.35));padding:10px}
  .oc .stick{position:absolute;width:104px;height:104px;border-radius:50%;border:2px solid rgba(190,220,255,.45);background:rgba(20,30,50,.28);display:none;pointer-events:none}
  .oc .stick i{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(210,230,255,.45);border:2px solid rgba(255,255,255,.55)}
  .oc .pos{position:absolute;top:128px;right:12px;font-size:10px;opacity:0;pointer-events:none;direction:ltr}
  `; document.head.appendChild(css);
  ROOT.innerHTML = '';
  const ui = document.createElement('div'); ui.className = 'oc' + (orientation.matches ? ' rotated' : ''); ROOT.appendChild(ui);
  const cvs = document.createElement('canvas'); cvs.className = 'gl'; ui.appendChild(cvs);
  const mmEl = document.createElement('canvas'); mmEl.className = 'mm'; mmEl.width = mmEl.height = 224; ui.appendChild(mmEl);
  const zone = document.createElement('div'); zone.className = 'zone'; zone.innerHTML = 'نوفا سيتي<small>المدينة المفتوحة</small>'; ui.appendChild(zone);
  const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = 'اسحب بصباعك الشمال عشان تتحرك، والتاني عشان تلف الكاميرا. زرار المسح يكشف الأعداء والبطاريات. التصويب تلقائي بعد ما تلاقي المسدس'; ui.appendChild(hint);
  const stick = document.createElement('div'); stick.className = 'stick'; stick.innerHTML = '<i></i>'; ui.appendChild(stick);
  const posEl = document.createElement('div'); posEl.className = 'pos'; ui.appendChild(posEl);
  const loadEl = document.createElement('div'); loadEl.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#0b0d12;font-size:16px;transition:opacity .5s'; loadEl.textContent = 'بنحمّل المدينة...'; ui.appendChild(loadEl);

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, powerPreference: 'high-performance' });
  const mobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  let pr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2); renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = mobile ? 1.0 : 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const vfx = new AegisVFX(scene, { audio: false, noMarks: true }); vfx._mark = () => {}; vfx.pools.spark.def.size = .1; vfx.pools.debris.def.size = .08; { const f0 = vfx._flash.bind(vfx); vfx._flash = (p, z) => f0(p, (z || .16) * 2.6); }
  const FOG = 0x1a2233; scene.fog = new THREE.FogExp2(FOG, .0105);
  // Low-resolution procedural IBL gives glass, wet asphalt and vehicle paint a believable night-sky reflection.
  const envCanvas = document.createElement('canvas'); envCanvas.width = 512; envCanvas.height = 256;
  { const g = envCanvas.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#07101d'); gr.addColorStop(.42, '#182a3d'); gr.addColorStop(.68, '#68606a'); gr.addColorStop(.86, '#b98769'); gr.addColorStop(1, '#1b2029'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    for (const [x, y, r, c] of [[82, 148, 74, 'rgba(255,176,108,.65)'], [350, 137, 92, 'rgba(122,184,255,.55)'], [468, 171, 48, 'rgba(255,112,72,.38)']]) { const a = g.createRadialGradient(x, y, 1, x, y, r); a.addColorStop(0, c); a.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = a; g.fillRect(x-r, y-r, r*2, r*2); } }
  const envMap = new THREE.CanvasTexture(envCanvas); envMap.mapping = THREE.EquirectangularReflectionMapping; envMap.colorSpace = THREE.SRGBColorSpace; scene.environment = envMap; scene.environmentIntensity = .32;
  const cam = new THREE.PerspectiveCamera(62, 2, .3, 700);
  const skyT = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#070b16'); gr.addColorStop(.55, '#17233b'); gr.addColorStop(.85, '#4a4350'); gr.addColorStop(1, '#8a6048'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false, depthWrite: false })); scene.add(sky);
  scene.add(new THREE.HemisphereLight(0x8aa0d0, 0x2c2a30, 1.35));
  const moon = new THREE.DirectionalLight(0xb4c4ff, 1.5); moon.castShadow = true; moon.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 }); moon.shadow.bias = -.0005; moon.shadow.normalBias = .05;
  scene.add(moon, moon.target);
  const warm = new THREE.DirectionalLight(0xff9a5a, .22); warm.position.set(-30, 12, -40); scene.add(warm);

  // ---------- procedural textures ----------
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tex = (w, h, draw, rep, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; };
  const asphalt = tex(256, 256, (g, w, h) => { g.fillStyle = '#2a2c31'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 30 + rnd() * 34; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(8,8,10,.7)'; g.lineWidth = 1; g.beginPath(); let x = rnd() * w, y = rnd() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - .5) * 40; y += (rnd() - .5) * 40; g.lineTo(x, y); } g.stroke(); } for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(8,8,10,.25)'; g.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 40, 10 + rnd() * 30); } }, [BLOCK * 8 / 8, BLOCK * 8 / 8]);
  asphalt.repeat.set(NB * PITCH / 8 * 1.6, NB * PITCH / 8 * 1.6);
  const paving = tex(128, 128, (g, w, h) => { g.fillStyle = '#5a5651'; g.fillRect(0, 0, w, h); for (let i = 0; i < 800; i++) { const v = 70 + rnd() * 30; g.fillStyle = `rgb(${v},${v - 3},${v - 8})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } g.strokeStyle = 'rgba(20,18,16,.75)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); }, [BLOCK / 4, BLOCK / 4]);
  const dashT = tex(16, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#d9b84a'; g.fillRect(5, 0, 2, 40); g.fillRect(9, 0, 2, 40); }, [1, 1]);
  dashT.repeat.set(1, 1);
  const facade = kind => tex(128, 256, (g, w, h) => {
    g.fillStyle = '#8c8782'; g.fillRect(0, 0, w, h);
    const lit = () => { const r = rnd(); return r > .93 ? '#9fd4ff' : r > .76 ? '#ffe9b0' : r > .62 ? '#ffc766' : '#1b2030'; };
    if (kind === 0) { for (let y = 8; y < h; y += 32) for (let x = 8; x < w; x += 32) { g.fillStyle = lit(); g.fillRect(x, y, 16, 20); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 1, y + 20, 18, 2); } }
    else if (kind === 1) { for (let y = 10; y < h; y += 28) { const c = lit(); for (let x = 0; x < w; x += 32) { g.fillStyle = rnd() > .55 ? c : '#1b2030'; g.fillRect(x + 2, y, 28, 14); } } }
    else if (kind === 2) { for (let x = 6; x < w; x += 16) for (let y = 6; y < h; y += 48) { g.fillStyle = lit(); g.fillRect(x, y, 7, 36); } }
    else { g.fillStyle = '#6e625c'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1); for (let y = 12; y < h; y += 44) for (let x = 12; x < w; x += 40) { g.fillStyle = lit(); g.fillRect(x, y, 14, 22); g.fillStyle = '#3a3532'; g.fillRect(x - 3, y + 22, 20, 3); } }
    { const sx = kind === 3 ? 40 : 32, sy = kind === 3 ? 44 : 32; // ledges, AC units, balconies, water stains (painted, no extra geometry)
      for (let y = 0; y < h; y += sy) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, y + sy - 3, w, 2); }
      for (let y = 0; y < h; y += sy) for (let x = 0; x < w; x += sx) { const r = rnd();
        if (r < .14) { g.fillStyle = '#a9a9a3'; g.fillRect(x + 9, y + 21, 11, 7); g.fillStyle = '#3a3a3a'; g.fillRect(x + 11, y + 24, 7, 2); }
        else if (r < .22) { g.fillStyle = 'rgba(12,12,12,.85)'; g.fillRect(x + 4, y + 22, 22, 2); g.fillRect(x + 4, y + 29, 22, 2); for (let k = 0; k < 5; k++) g.fillRect(x + 5 + k * 5, y + 22, 1, 9); }
        else if (r < .36) { const st = g.createLinearGradient(0, y + 20, 0, y + 20 + sy); st.addColorStop(0, 'rgba(0,0,0,.28)'); st.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = st; g.fillRect(x + 6, y + 20, 14, sy); } } }
    g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 14; i++) g.fillRect(rnd() * w, 0, 2 + rnd() * 3, h);
  }, [1, 1]);
  const FAC = [0, 1, 2, 3].map(facade);
  { const s0 = seed; seed = 90210; // extra facade kinds on their own RNG stream: glass curtain wall (4) and corrugated industrial (5)
    FAC.push(tex(128, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2c5266'); gr.addColorStop(1, '#14303f'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { const r = rnd(); g.fillStyle = r > .9 ? '#ffe9b0' : r > .76 ? '#9fe0ff' : r > .6 ? '#4a7f99' : '#1d4258'; g.fillRect(x + 1, y + 1, 14, 14); }
      g.fillStyle = 'rgba(8,16,24,.85)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1, h); g.fillStyle = 'rgba(0,0,0,.4)'; for (let y = 60; y < h; y += 64) g.fillRect(0, y, w, 4); }, [1, 1]));
    FAC.push(tex(128, 256, (g, w, h) => { g.fillStyle = '#8a8e8c'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 4) { g.fillStyle = x % 8 ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.08)'; g.fillRect(x, 0, 2, h); }
      for (let y = 18; y < h; y += 64) for (let x = 10; x < w; x += 36) { const r = rnd(); g.fillStyle = r > .7 ? '#ffc766' : '#1b2030'; g.fillRect(x, y, 22, 10); g.fillStyle = '#4a4a4a'; g.fillRect(x - 1, y + 10, 24, 2); }
      for (let i = 0; i < 10; i++) { const st = g.createLinearGradient(0, 0, 0, 90); st.addColorStop(0, 'rgba(110,60,30,.45)'); st.addColorStop(1, 'rgba(110,60,30,0)'); g.fillStyle = st; g.save(); g.translate(rnd() * w, rnd() * h); g.fillRect(0, 0, 3 + rnd() * 5, 90); g.restore(); } }, [1, 1]));
    seed = s0; }
  const BPAL = [0x8a6a60, 0x6d6670, 0x9a7a5c, 0x5f6a78, 0xa39a88, 0x4f6b70, 0xb08a60, 0x56565f, 0x94766f, 0x6c7a85];
  const mats = {}; const stdM = (key, o) => mats[key] || (mats[key] = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, o)));
  const bwrap = {}; const bmat = (ci, fi) => bwrap[ci + '_' + fi] || (bwrap[ci + '_' + fi] = { mat: stdM('bf' + fi, { color: 0xffffff, map: FAC[fi], emissive: 0xffffff, emissiveMap: FAC[fi], emissiveIntensity: .24, roughness: .85 }), tint: new THREE.Color(BPAL[ci]) });
  const plain = (c, r = .85, o = {}) => stdM('p' + c + '_' + r + JSON.stringify(o), Object.assign({ color: c, roughness: r }, o));
  const shopT = tex(256, 64, (g, w, h) => { g.fillStyle = '#1b1a1f'; g.fillRect(0, 0, w, h); const cols = ['#ffcf7a', '#9fe0ff', '#ff8aa8', '#a8ffb0', '#ffe9b0'], aw = ['#b3412f', '#2f6db3', '#3a8a4f', '#b3902f']; for (let x = 4; x < w; x += 64) { g.fillStyle = aw[(rnd() * 4) | 0]; g.fillRect(x, 8, 56, 10); g.fillStyle = cols[(rnd() * 5) | 0]; g.fillRect(x + 4, 20, 48, 36); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 4, 20, 48, 6); g.fillStyle = '#2a2a2e'; g.fillRect(x + 26, 24, 4, 32); } }, [1, 1]);
  const shopM = stdM('shop', { color: 0xffffff, map: shopT, emissive: 0xffffff, emissiveMap: shopT, emissiveIntensity: .75, roughness: .6 });
  const neonCols = [0xff3a8a, 0x35e0ff, 0xffb02e, 0x7dff6a];
  const neonM = c => mats['n' + c] || (mats['n' + c] = new THREE.MeshBasicMaterial({ color: c, vertexColors: true }));

  // ---------- geometry batches (merged per material) ----------
  const batch = new Map(); const colliders = []; // {x0,x1,z0,z1,h}
  let skipGeo = false;
  const addGeo = (geo, m, h, x, y, z, uv) => {
    if (skipGeo) return;
    geo.translate(x, y, z);
    if (uv && geo.attributes.uv) { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) { a.setX(i, a.getX(i) * uv[0]); a.setY(i, a.getY(i) * uv[1]); } }
    let tr = 1, tg = 1, tb = 1; if (m && m.mat) { tr = m.tint.r; tg = m.tint.g; tb = m.tint.b; m = m.mat; }
    const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = Math.min(1, .45 + Math.max(0, p.getY(i)) / 7 * .55); col[i * 3] = k * tr; col[i * 3 + 1] = k * tg; col[i * 3 + 2] = k * 1.04 * tb; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!batch.has(m)) batch.set(m, []); batch.get(m).push(geo);
  };
  const box = (w, h, d, x, y, z, m, uv) => addGeo(new THREE.BoxGeometry(w, h, d), m, h, x, y, z, uv);
  const cyl = (rt, rb, h, seg, x, y, z, m) => addGeo(new THREE.CylinderGeometry(rt, rb, h, seg), m, h, x, y, z);
  const sph = (r, x, y, z, m) => addGeo(new THREE.SphereGeometry(r, 8, 6), m, r * 2, x, y, z);

  const roofM = plain(0x3a3a40), tankM = plain(0x6a5545), acM = plain(0x7b7f85), antM = plain(0x222226);
  const binM = plain(0x2f4a3a), hydM = plain(0xb02a22), barM = plain(0xc8a030), jerseyM = plain(0x8a8a86), rubM = plain(0x59544f);
  const lampM = plain(0x151515), glowM = mats.glow = new THREE.MeshBasicMaterial({ color: 0xffd9a0, vertexColors: true });
  const carCols = [0x8a1c1c, 0x2f4a6a, 0x777777, 0x3b5a3b, 0xb08a2a, 0x1c1c20, 0xc8c8c8];
  const glassM = plain(0x15171c, .2, { metalness: .6 });
  const carM = c => plain(c, .4, { metalness: .4 });

  const bld = []; // for minimap
  const colBox = (x, z, hw, hd, h) => colliders.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h });
  const distOf = (bi, bj) => (bi >= 2 && bi <= 3 && bj <= 1) ? { n: 'financial', p: [3, 5, 9, 7], h: [36, 76] } : (Math.abs(bi - 2) <= 1 && Math.abs(bj - 2) <= 1) ? { n: 'downtown', p: [1, 3, 9, 7, 5], h: [26, 54] } : bi === 4 ? { n: 'industrial', p: [7, 5, 4], h: [6, 14] } : (bi === 0 || bj === 4) ? { n: 'residential', p: [0, 2, 6, 8], h: [8, 19] } : { n: 'commercial', p: null, h: null };
  // ---------- building variety: separate RNG, so the block layout, missions and cutscene positions never move ----------
  let vsd = 1; const vr = () => (vsd = (vsd * 48271) % 2147483647) / 2147483647;
  const mkM = (fi, tint) => ({ mat: stdM('bv' + fi, { color: 0xffffff, map: FAC[fi], emissive: 0xffffff, emissiveMap: FAC[fi], emissiveIntensity: fi === 4 ? .55 : .26, roughness: fi === 4 ? .25 : .85, metalness: fi === 4 ? .5 : 0 }), tint: new THREE.Color(tint) });
  const prismG = (span, rh, len, alongZ) => { const sh = new THREE.Shape(); sh.moveTo(-span / 2, 0); sh.lineTo(span / 2, 0); sh.lineTo(0, rh); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); if (!alongZ) g.rotateY(Math.PI / 2); return g; };
  const sawG = (sw, rh, len) => { const sh = new THREE.Shape(); sh.moveTo(-sw / 2, 0); sh.lineTo(sw / 2, 0); sh.lineTo(sw / 2, rh); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false }); g.translate(0, 0, -len / 2); return g; };
  const buildVar = (DS, x, z, w, d, h, y0, m, sx) => {
    const n = DS.n, r = vr(); let kind = null;
    if (n === 'financial') kind = r < .3 ? 'glass' : r < .65 ? 'gtier' : r < .85 ? 'deco' : null;
    else if (n === 'downtown') kind = r < .3 ? 'deco' : r < .5 ? 'glass' : r < .7 ? 'tier' : null;
    else if (n === 'industrial') kind = r < .8 ? 'ware' : null;
    else if (n === 'residential') kind = r < .75 ? 'gable' : null;
    else kind = r < .25 ? 'glass' : r < .5 ? 'tier' : r < .7 ? 'gable' : null;
    if (!kind) return false;
    const teal = [0xa8c8d8, 0x8fb0c4, 0xb0b8d0, 0x9fc0b8][(vr() * 4) | 0], gm = mkM(4, teal);
    const tiers = (mm, fr, sc, piers) => { let yb = y0, prev = 0; for (let k = 0; k < fr.length; k++) { const top = h * fr[k], hk = top - prev, wk = w * sc[k], dk = d * sc[k]; box(wk, hk, dk, x, yb + hk / 2, z, mm, [wk / 9, hk / 7]); box(wk + .5, .5, dk + .5, x, yb + hk + .25, z, roofM); if (piers) for (const a of [-1, 1]) for (const b of [-1, 1]) box(.7, hk, .7, x + a * wk / 2, yb + hk / 2, z + b * dk / 2, roofM); yb += hk; prev = top; } return yb; };
    if (kind === 'glass') { box(w, h, d, x, y0 + h / 2, z, gm, [w / 9, h / 7]); box(w + .4, .5, d + .4, x, y0 + h + .25, z, roofM); box(w * .7, 2.5, d * .7, x, y0 + h + 1.75, z, plain(0x20252c, .4, { metalness: .5 })); box(w + .15, .35, d + .15, x, y0 + h * .62, z, neonM(0x35e0ff)); cyl(.12, .22, 5 + vr() * 5, 6, x, y0 + h + 3 + 3, z, antM); }
    else if (kind === 'gtier') { const top = tiers(gm, [.55, .8, 1], [1, .78, .56], false); box(w * .3, 2.2, d * .3, x, top + 1.1, z, glowM); cyl(.1, .2, 7, 6, x, top + 5.5, z, antM); }
    else if (kind === 'tier') { const top = tiers(m, [.6, .85, 1], [1, .8, .6], false); cyl(.1, .2, 4 + vr() * 3, 6, x, top + 2.5, z, antM); }
    else if (kind === 'deco') { const top = tiers(m, [.5, .76, 1], [1, .8, .58], true); box(w * .2, 3, d * .2, x, top + 1.5, z, glowM); cyl(.15, .5, 9, 6, x, top + 7.5, z, antM); }
    else if (kind === 'gable') { box(w, h, d, x, y0 + h / 2, z, m, [w / 9, h / 7]); const rm = plain([0x6a3a2e, 0x4a4f58, 0x7a5a3a, 0x3a5a52][(vr() * 4) | 0], .9), alongZ = d >= w, rh = 2 + vr() * 2.6;
      addGeo(prismG((alongZ ? w : d) + .8, rh, (alongZ ? d : w) + .8, alongZ), rm, rh, x, y0 + h, z); box(.8, 2.2, .8, x + w * .22, y0 + h + 1.4, z + d * .18, rubM);
      for (let yy = 5; yy < h - 2; yy += 3.4) { box(1.2, .2, d * .5, x + sx * (w / 2 + .6), y0 + yy, z, jerseyM); box(.08, .9, d * .5, x + sx * (w / 2 + 1.15), y0 + yy + .55, z, antM); } }
    else if (kind === 'ware') { box(w, h, d, x, y0 + h / 2, z, mkM(5, [0x8a8a80, 0x6d7a6a, 0x8a7a68, 0x70787f][(vr() * 4) | 0]), [w / 9, h / 7]); const rm = plain(0x55585c, .8, { metalness: .4 });
      if (vr() < .5) { const sw = w / 3; for (let k = 0; k < 3; k++) addGeo(sawG(sw, 2.6, d + .4), rm, 2.6, x - w / 2 + sw * (k + .5), y0 + h, z); } else addGeo(prismG(w + .6, 2.4, d + .6, true), rm, 2.4, x, y0 + h, z);
      cyl(.8, 1, 10 + vr() * 5, 8, x + w * .3, y0 + h + 6, z - d * .3, plain(0x8a4a3a, .9)); cyl(.85, .85, .8, 8, x + w * .3, y0 + h + 10, z - d * .3, barM); box(w * .3, 3, 3, x - sx * w * .1, y0 + 1.6, z + (d / 2 + 1.5), plain(0x4a4a4e)); }
    return true; };
  const collapseSites = [], cineBld = [], COLL = new Set(['4,3,0,0', '4,3,0,1', '4,2,0,1']);
  for (let bi = 0; bi < NB; bi++) for (let bj = 0; bj < NB; bj++) {
    const cx = bc(bi), cz = bc(bj);
    // pavement slab: block plus sidewalk, one box
    box(BLOCK, CURB, BLOCK, cx, CURB / 2, cz, stdM('paving', { color: 0xffffff, map: paving, roughness: .9 }), [1, 1]);
    const inner = BLOCK - 2 * SW; // 56
    const lot = (inner - 4) / 2;   // 26 with a 4 m alley
    const SP = (bi === 0 && bj === 4) ? 'park' : (bi === 4 && bj === 0) ? 'yard' : (bi === 0 && bj === 2) ? 'market' : null;
    const plaza = (bi === 2 && bj === 2); // centre block: open plaza with a monument
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const lx = cx - inner / 2 + lot / 2 + a * (lot + 4), lz = cz - inner / 2 + lot / 2 + b * (lot + 4);
      if (plaza || SP) continue;
      if (rnd() < .1) { for (let k = 0; k < 6; k++) box(.6 + rnd() * 1.4, .4 + rnd() * .7, .6 + rnd() * 1.4, lx + (rnd() - .5) * 18, CURB + .3, lz + (rnd() - .5) * 18, rubM); continue; }
      const DS = distOf(bi, bj), fi = (rnd() * 4) | 0, ci = DS.p ? DS.p[(rnd() * DS.p.length) | 0] : (rnd() * BPAL.length) | 0, m = bmat(ci, fi);
      const tall = rnd() > .74, h = DS.h ? DS.h[0] + rnd() * (DS.h[1] - DS.h[0]) : (tall ? 28 + rnd() * 26 : 8 + rnd() * 16), w = 17 + rnd() * (lot - 17), d = 17 + rnd() * (lot - 17);
      const x = lx + (rnd() - .5) * (lot - w), z = lz + (rnd() - .5) * (lot - d), y0 = CURB;
      if (COLL.has(bi + ',' + bj + ',' + a + ',' + b)) { // doomed lot: intact standalone mesh for the opening, ruins afterwards (and on every load)
        collapseSites.push({ x, z, w, d, h }); const gm = new THREE.BoxGeometry(w, h, d), uv = gm.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 9, uv.getY(i) * h / 7);
        const fm = new THREE.MeshStandardMaterial({ color: BPAL[ci], map: FAC[fi], emissive: 0xffffff, emissiveMap: FAC[fi], emissiveIntensity: .24, roughness: .85 }); const mm = new THREE.Mesh(gm, fm); mm.position.set(x, y0 + h / 2, z); mm.visible = false; scene.add(mm); cineBld.push(mm);
        colliders.push({ x0: x - w / 2 - .25, x1: x + w / 2 + .25, z0: z - d / 2 - .25, z1: z + d / 2 + .25, h: y0 + 5 }); bld.push({ x, z, w, d, h: 5 }); continue; }
      const sxv = a ? 1 : -1; vsd = ((bi * 7 + bj) * 13 + a * 5 + b * 3 + 11) * 9973 % 2147483647 || 1; const BV = buildVar(DS, x, z, w, d, h, y0, m, sxv);
      if (!BV) { box(w, h, d, x, y0 + h / 2, z, m, [w / 9, h / 7]);
      box(w + .5, .6, d + .5, x, y0 + h + .3, z, roofM); }
      skipGeo = BV;
      if (rnd() > .5) { const th = 3 + rnd() * 5; box(w * .6, th, d * .6, x, y0 + h + .6 + th / 2, z, bmat((rnd() * BPAL.length) | 0, (rnd() * 4) | 0), [w * .06, th / 7]); }
      if (rnd() > .45) cyl(1, 1.1, 1.8, 8, x + (rnd() - .5) * w * .5, y0 + h + 1.5, z + (rnd() - .5) * d * .5, tankM);
      if (rnd() > .4) box(1.6, 1, 1.2, x + (rnd() - .5) * w * .6, y0 + h + 1.1, z + (rnd() - .5) * d * .6, acM);
      if (rnd() > .7) box(.15, 3 + rnd() * 3, .15, x, y0 + h + 2.5, z, antM);
      skipGeo = false;
      // shopfront on the faces toward the streets (outer faces of the block)
      const sx = a ? 1 : -1, sz = b ? 1 : -1;
      if (rnd() > .2) { box(.4, 3.4, d * .96, x + sx * (w / 2 + .1), y0 + 1.9, z, shopM, [d / 6, 1]); if (rnd() > .4) box(.15, 1.4 + rnd() * 1.4, .6, x + sx * (w / 2 + .5), y0 + 4.8 + rnd() * 2, z + (rnd() - .5) * d * .6, neonM(neonCols[(rnd() * 4) | 0])); }
      if (rnd() > .35) box(w * .96, 3.4, .4, x, y0 + 1.9, z + sz * (d / 2 + .1), shopM, [w / 6, 1]);
      colliders.push({ x0: x - w / 2 - .25, x1: x + w / 2 + .25, z0: z - d / 2 - .25, z1: z + d / 2 + .25, h: y0 + h });
      bld.push({ x, z, w, d, h });
    }
    if (SP === 'park') { // park block: lawn, crossing paths, pond, trees, benches
      box(inner, .12, inner, cx, CURB + .06, cz, plain(0x2c4a2f, 1)); box(3.2, .14, inner, cx, CURB + .1, cz, plain(0x8a8272, .95)); box(inner, .14, 3.2, cx, CURB + .1, cz, plain(0x8a8272, .95));
      cyl(6.5, 6.8, .3, 20, cx + 12, CURB + .15, cz + 12, plain(0x7a7468, .9)); cyl(5.6, 5.6, .34, 20, cx + 12, CURB + .2, cz + 12, plain(0x2a4a6a, .2, { metalness: .3 }));
      const trunkM = plain(0x4a3626, 1), leafA = plain(0x2f5a35, .95), leafB = plain(0x3d6a38, .95), leafC = plain(0x28502f, .95);
      for (let k = 0; k < 26; k++) { const px = cx + (rnd() - .5) * (inner - 6), pz = cz + (rnd() - .5) * (inner - 6); if (Math.abs(px - cx) < 3 || Math.abs(pz - cz) < 3 || Math.hypot(px - cx - 12, pz - cz - 12) < 8) continue; const kk = .8 + rnd() * .8; cyl(.25 * kk, .35 * kk, 2.8 * kk, 6, px, CURB + 1.4 * kk, pz, trunkM); const lm = [leafA, leafB, leafC][k % 3]; sph(1.9 * kk, px, CURB + 3.6 * kk, pz, lm); sph(1.4 * kk, px + .6, CURB + 4.9 * kk, pz - .4, lm); colliders.push({ x0: px - .5, x1: px + .5, z0: pz - .5, z1: pz + .5, h: 3 }); }
      for (const [bx, bz, rot] of [[cx - 6, cz + 3.8, 0], [cx + 6, cz - 3.8, 0], [cx + 3.8, cz - 8, 1], [cx - 3.8, cz + 8, 1]]) { colBox(bx, bz, rot ? .5 : 1.2, rot ? 1.2 : .5, 1.3); box(rot ? .6 : 2.2, .5, rot ? 2.2 : .6, bx, CURB + .5, bz, plain(0x6a4a2a, .9)); box(rot ? .15 : 2.2, .5, rot ? 2.2 : .15, bx + (rot ? -.3 : 0), CURB + .95, bz + (rot ? 0 : -.3), plain(0x6a4a2a, .9)); }
    }
    if (SP === 'yard') { // industrial yard: warehouses, storage tanks, container stacks, gantry
      const wallM = plain(0x6a6e70, .85), roofS = plain(0x3a3f44, .8, { metalness: .3 }), doorM = plain(0x23272a, .9);
      box(inner, .1, inner, cx, CURB + .05, cz, plain(0x4a4a46, .95));
      for (const [wx, wz, ww, wd, wh] of [[cx - 10, cz - 18, 38, 14, 9], [cx - 20, cz + 10, 14, 28, 7]]) { box(ww, wh, wd, wx, CURB + wh / 2, wz, wallM); box(ww + .6, .5, wd + .6, wx, CURB + wh + .25, wz, roofS); for (let k = -2; k <= 2; k++) box(ww > wd ? .5 : ww, .5, ww > wd ? wd : .5, wx + (ww > wd ? k * ww / 5 : 0), CURB + wh + .7, wz + (ww > wd ? 0 : k * wd / 5), roofS); box(ww > wd ? 7 : .3, 5, ww > wd ? .3 : 7, wx + (ww > wd ? 0 : ww / 2 + .1), CURB + 2.5, wz + (ww > wd ? wd / 2 + .1 : 0), doorM); colliders.push({ x0: wx - ww / 2 - .2, x1: wx + ww / 2 + .2, z0: wz - wd / 2 - .2, z1: wz + wd / 2 + .2, h: CURB + wh }); bld.push({ x: wx, z: wz, w: ww, d: wd, h: wh }); }
      const tankM = plain(0x9a9a92, .6, { metalness: .4 });
      for (const [tx, tz] of [[cx + 16, cz - 16], [cx + 16, cz - 4], [cx + 16, cz + 8]]) { cyl(4.2, 4.2, 10, 14, tx, CURB + 5, tz, tankM); cyl(4.3, 4.3, .5, 14, tx, CURB + 10.2, tz, roofS); colliders.push({ x0: tx - 4.3, x1: tx + 4.3, z0: tz - 4.3, z1: tz + 4.3, h: 10 }); }
      box(.5, .5, 26, cx + 11.5, CURB + 8, cz - 4, plain(0x6b3a22, .8, { metalness: .5 }));
      const cc = [0x9a3a2a, 0x2a5a8a, 0x3a7a4a, 0xc9a24a, 0x8a8a8a, 0x7a3a6a];
      for (let k = 0; k < 8; k++) { const gx = cx - 2 + (k % 4) * 6.4, gz = cz + 18 + Math.floor(k / 4) * 0, st = 1 + (k % 3 === 0 ? 1 : 0) + (k % 5 === 0 ? 1 : 0); for (let l = 0; l < st; l++) box(6, 2.6, 2.4, gx, CURB + 1.3 + l * 2.6, gz, plain(cc[(k + l) % cc.length], .7, { metalness: .2 })); colliders.push({ x0: gx - 3.1, x1: gx + 3.1, z0: gz - 1.3, z1: gz + 1.3, h: CURB + 2.6 * st }); }
      for (const [lx, lz] of [[cx + 4, cz + 4], [cx + 4, cz + 12], [cx + 16, cz + 4], [cx + 16, cz + 12]]) { cyl(.25, .25, 14, 6, lx, CURB + 7, lz, plain(0x4a5056, .6, { metalness: .5 })); colBox(lx, lz, .4, .4, 14); } box(13, .8, 9, cx + 10, CURB + 14.4, cz + 8, plain(0xc9a24a, .6, { metalness: .3 }));
    }
    if (SP === 'market') { // market: rows of stalls with coloured awnings, crates, string lights
      box(inner, .1, inner, cx, CURB + .05, cz, plain(0x5a5348, .95));
      const aw = [0xc0392b, 0x2e86c1, 0x27ae60, 0xd4ac0d, 0x8e44ad, 0xe67e22];
      for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) { if (c === 0 && r === 0) continue; if (c === 0 || r === 0) { /* aisle cross */ continue; } const sx = cx + c * 11 - (c > 0 ? 0 : 0), sz = cz + r * 11; box(3.6, 1.1, 2.2, sx, CURB + .55, sz, plain(0x6a4a2a, .9)); box(4.2, .2, 2.8, sx, CURB + 3, sz, plain(aw[(r * 5 + c + 12) % aw.length], .8)); box(.12, 2.8, .12, sx - 1.9, CURB + 1.5, sz - 1.2, lampM); box(.12, 2.8, .12, sx + 1.9, CURB + 1.5, sz + 1.2, lampM); box(.7, .5, .7, sx + 2.4, CURB + .3, sz + 1.6, plain(0x8a6a3a, .9)); colBox(sx + 2.4, sz + 1.6, .45, .45, 1); sph(.14, sx - 1.9, CURB + 2.7, sz + 1.3, glowM); colliders.push({ x0: sx - 2.2, x1: sx + 2.2, z0: sz - 1.5, z1: sz + 1.5, h: 3.2 }); }
    }
    if (plaza) { // monument plaza in the centre block
      box(14, .5, 14, cx, CURB + .25, cz, plain(0x6a655e, .9)); box(6, 1, 6, cx, CURB + 1, cz, plain(0x5a5550, .9)); cyl(.9, 1.2, 12, 10, cx, CURB + 7, cz, plain(0x8a8f96, .5, { metalness: .4 }));
      colliders.push({ x0: cx - 3.2, x1: cx + 3.2, z0: cz - 3.2, z1: cz + 3.2, h: 14 });
    }
    // sidewalk furniture: lamps, bins, hydrants, bollards along the 4 edges
    for (let side = 0; side < 4; side++) {
      const horiz = side < 2, dir = side % 2 ? 1 : -1;
      for (let t = -26; t <= 26; t += 13) { // lamps at 13 m spacing along the edge, 1.2 m in from curb
        const off = BLOCK / 2 - 1.3, px = horiz ? cx + t : cx + dir * off, pz = horiz ? cz + dir * off : cz + t;
        cyl(.1, .14, 7, 6, px, CURB + 3.5, pz, lampM); colBox(px, pz, .3, .3, 7);
        const gx = horiz ? px : px - dir * .8, gz = horiz ? pz - dir * .8 : pz; sph(.35, gx, CURB + 7, gz, glowM);
      }
      for (let t = -24; t <= 24; t += 8) {
        const off = BLOCK / 2 - 2.8; const r = rnd(); const px = horiz ? cx + t + (rnd() - .5) * 4 : cx + dir * off, pz = horiz ? cz + dir * off : cz + t + (rnd() - .5) * 4;
        if (r < .22) { box(.55, .9, .55, px, CURB + .45, pz, binM); colBox(px, pz, .38, .38, 1.2); } else if (r < .32) { cyl(.14, .16, .8, 8, px, CURB + .4, pz, hydM); colBox(px, pz, .3, .3, 1); }
        else if (r < .4) for (let k = 0; k < 4; k++) { cyl(.09, .09, .8, 6, horiz ? px + k * 1.4 : px, CURB + .4, horiz ? pz : pz + k * 1.4, barM); colBox(horiz ? px + k * 1.4 : px, horiz ? pz : pz + k * 1.4, .2, .2, 1); }
        else if (r < .46) { const jw = horiz ? 2.2 : .7, jd = horiz ? .7 : 2.2; box(jw, .7, jd, px, CURB + .35, pz, jerseyM); colBox(px, pz, jw / 2 + .1, jd / 2 + .1, 1); }
      }
    }
    // parked cars along the curb on the road side of this block
    for (let side = 0; side < 4; side++) {
      const horiz = side < 2, dir = side % 2 ? 1 : -1;
      for (let t = -24; t <= 24; t += 9) {
        if (rnd() > .42) continue;
        const along = t + (rnd() - .5) * 2, off = BLOCK / 2 + 2.1, px = horiz ? cx + along : cx + dir * off, pz = horiz ? cz + dir * off : cz + along;
        const lenX = horiz ? 4.2 : 1.9, lenZ = horiz ? 1.9 : 4.2, col = carCols[(rnd() * 7) | 0], cm = carM(col);
        box(lenX, .75, lenZ, px, .62, pz, cm); box(horiz ? 2.2 : 1.6, .6, horiz ? 1.6 : 2.2, px, 1.25, pz, glassM);
        for (const [wx, wz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const gx = px + (horiz ? wx * 1.3 : wx * .95), gz = pz + (horiz ? wz * .95 : wz * 1.3); const c = new THREE.CylinderGeometry(.35, .35, .25, 10); if (horiz) c.rotateX(Math.PI / 2); else c.rotateZ(Math.PI / 2); addGeo(c, lampM, .7, gx, .35, gz); }
        colliders.push({ x0: px - lenX / 2, x1: px + lenX / 2, z0: pz - lenZ / 2, z1: pz + lenZ / 2, h: 1.6 });
      }
    }
  }
  // ---------- ruined streets: burnt wrecks, rubble, fires ----------
  const ruinBurnt = plain(0x1b1816, .95, {}), ruinA = plain(0x4b4743, 1, {}), ruinB = plain(0x2e2b29, 1, {}), ruinRebar = plain(0x6b3a22, .8, { metalness: .5 });
  const fires = []; const fireTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'); const gl = g.createRadialGradient(32, 100, 2, 32, 96, 40); gl.addColorStop(0, 'rgba(255,150,40,.55)'); gl.addColorStop(1, 'rgba(160,40,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, 64, 128);
    const tongue = (x, w, h, c0, c1) => { const gr = g.createLinearGradient(0, 124, 0, 124 - h); gr.addColorStop(0, c0); gr.addColorStop(.55, c1); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, 124); g.bezierCurveTo(x - w * 1.1, 124 - h * .45, x - w * .3, 124 - h * .7, x + (x < 32 ? 3 : -3), 124 - h); g.bezierCurveTo(x + w * .3, 124 - h * .65, x + w * 1.1, 124 - h * .4, x + w, 124); g.closePath(); g.fill(); };
    tongue(20, 13, 70, 'rgba(255,90,10,.95)', 'rgba(255,150,30,.8)'); tongue(44, 12, 62, 'rgba(255,80,10,.95)', 'rgba(255,140,30,.8)'); tongue(32, 17, 112, 'rgba(255,110,15,1)', 'rgba(255,180,50,.85)'); tongue(32, 9, 70, 'rgba(255,230,140,1)', 'rgba(255,210,90,.7)');
    return new THREE.CanvasTexture(c); })();
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(60,58,58,.55)'); gr.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  for (const c of collapseSites) { // permanent ruins: broken stub, jagged remains, rubble, rebar, fires
    box(c.w, 4.5, c.d, c.x, CURB + 2.25, c.z, ruinBurnt);
    for (let k = 0; k < 4; k++) { const hh = 5 + rnd() * 6, ww = c.w * (.18 + rnd() * .16), dd = c.d * (.16 + rnd() * .14), px = c.x + (k % 2 ? 1 : -1) * (c.w / 2 - ww / 2 - .2), pz = c.z + (k < 2 ? 1 : -1) * (c.d / 2 - dd / 2 - .2); box(ww, hh, dd, px, CURB + 4.5 + hh / 2 - .3, pz, ruinA); }
    for (let k = 0; k < 14; k++) { const a2 = rnd() * 6.28, rr = Math.max(c.w, c.d) / 2 + 1 + rnd() * 5; box(.6 + rnd() * 1.6, .4 + rnd() * .9, .6 + rnd() * 1.6, c.x + Math.cos(a2) * rr * (c.w / Math.max(c.w, c.d)), CURB + .3, c.z + Math.sin(a2) * rr * (c.d / Math.max(c.w, c.d)), rnd() > .4 ? ruinB : ruinA); }
    for (let k = 0; k < 4; k++) box(.12, 2 + rnd() * 3, .12, c.x + (rnd() - .5) * c.w, CURB + 5.5, c.z + (rnd() - .5) * c.d, ruinRebar);
    fires.push({ x: c.x + (rnd() - .5) * c.w * .5, y: 5, z: c.z + (rnd() - .5) * c.d * .5, ph: rnd() * 6 }, { x: c.x + c.w * .45, y: 1, z: c.z + c.d * .4, ph: rnd() * 6 });
  }
  const startX = streetC(4), startZ = streetC(4);
  { // set piece in view of the opening camera: street just north of the start
    const sx0 = streetC(4), sz0 = 60;
    box(1.9, .7, 4.2, sx0 + 3.0, .5, sz0 + 7, ruinBurnt); box(1.5, .5, 2, sx0 + 3.0, 1.05, sz0 + 7, ruinB); colliders.push({ x0: sx0 + 2.4, x1: sx0 + 4.4, z0: sz0 + 4.9, z1: sz0 + 9.1, h: 1.4 }); fires.push({ x: sx0 + 3.0, y: 1.4, z: sz0 + 7, ph: 1.3 });
    box(4.2, .7, 1.9, sx0 - 4.5, .5, sz0 + 15, ruinBurnt); fires.push({ x: sx0 - 4.5, y: 1.2, z: sz0 + 15, ph: 4.1 });
    for (let k = 0; k < 7; k++) { const w = .6 + rnd() * 1.4, h = .3 + rnd() * .8, d = .6 + rnd() * 1.2; box(w, h, d, sx0 - 3.6 + (rnd() - .5) * 3, h / 2 + .05, sz0 + 5 + (rnd() - .5) * 3, rnd() < .6 ? ruinA : ruinB); }
    for (let k = 0; k < 3; k++) cyl(.04, .04, 1.6 + rnd(), 5, sx0 - 3.6 + (rnd() - .5) * 2, 1.1, sz0 + 5 + (rnd() - .5) * 2, ruinRebar);
    fires.push({ x: sx0 - 3.6, y: .9, z: sz0 + 5, ph: 2.2 });
  }
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) {
    const ix = streetC(i), iz = streetC(j); if (Math.hypot(ix - startX, iz - startZ) < 20) continue;
    const r = rnd(); if (r > .62) continue;
    const sx = rnd() < .5 ? -1 : 1, sz = rnd() < .5 ? -1 : 1, px = ix + sx * (ROAD / 2 + 3.5 + rnd() * 3), pz = iz + sz * (ROAD / 2 + 3 + rnd() * 3);
    if (r < .38) { // burnt wreck
      const lx = rnd() < .5 ? 4.2 : 1.9, lz = lx > 3 ? 1.9 : 4.2;
      box(lx, .7, lz, px, .5, pz, ruinBurnt); box(lx > 3 ? 2 : 1.5, .5, lx > 3 ? 1.5 : 2, px, 1.05, pz, ruinB);
      colliders.push({ x0: px - lx / 2, x1: px + lx / 2, z0: pz - lz / 2, z1: pz + lz / 2, h: 1.4 });
      if (fires.length < 14) fires.push({ x: px, y: 1.4, z: pz, ph: rnd() * 6 });
    }
    // rubble pile with rebar
    const rx = ix - sx * (ROAD / 2 + 4 + rnd() * 3), rz = iz - sz * (ROAD / 2 + 4 + rnd() * 3);
    for (let k = 0; k < 7; k++) { const w = .5 + rnd() * 1.4, h = .3 + rnd() * .7, d = .5 + rnd() * 1.2; box(w, h, d, rx + (rnd() - .5) * 3.2, h / 2 + .05, rz + (rnd() - .5) * 3.2, rnd() < .6 ? ruinA : ruinB); }
    for (let k = 0; k < 3; k++) cyl(.04, .04, 1.6 + rnd(), 5, rx + (rnd() - .5) * 2, 1.1, rz + (rnd() - .5) * 2, ruinRebar);
    colliders.push({ x0: rx - 1.8, x1: rx + 1.8, z0: rz - 1.8, z1: rz + 1.8, h: .9 });
    if (rnd() < .45 && fires.length < 14) fires.push({ x: rx, y: .9, z: rz, ph: rnd() * 6 });
  }
  let scorchM = null;
  { const sg = []; for (const f of fires) { const g = new THREE.CircleGeometry(2.6 + rnd() * 1.2, 14); g.rotateX(-Math.PI / 2); g.translate(f.x, .045, f.z); sg.push(g); } if (sg.length) { const m = scorchM = new THREE.Mesh(BGU.mergeGeometries(sg), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); m.renderOrder = 1; scene.add(m); } }
  const fireSprites = []; for (const f of fires) {
    const fm = new THREE.SpriteMaterial({ map: fireTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }); const sp = new THREE.Sprite(fm); sp.center.set(.5, .05); sp.position.set(f.x, f.y, f.z); sp.scale.set(1.8, 3.4, 1); scene.add(sp);
    const sm = new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: .8 }); const sk = new THREE.Sprite(sm); sk.position.set(f.x, f.y + 3.5, f.z); sk.scale.set(5, 6, 1); scene.add(sk); fireSprites.push({ f, sp, sk });
  }
  let fireT = 0; const fireTick = dt => { fireT += dt; fpTick(dt); for (const o of fireSprites) { const w = Math.sin(fireT * 11 + o.f.ph) * .5 + Math.sin(fireT * 17 + o.f.ph * 2) * .35; o.sp.scale.set(1.7 + w * .3, 3.3 + w * .8, 1); o.sp.material.rotation = w * .06; o.sp.material.opacity = .85 + w * .12; o.sk.position.y = o.f.y + 3.2 + ((fireT * .6 + o.f.ph) % 3); o.sk.material.opacity = .55 * (1 - ((fireT * .6 + o.f.ph) % 3) / 3); } };
  // crosswalks at every intersection, four approaches
  const zebraM = new THREE.MeshBasicMaterial({ color: 0xd0d0d0, transparent: true, opacity: .8, depthWrite: false });
  const zebra = [];
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) {
    const ix = streetC(i), iz = streetC(j);
    for (const d of [-1, 1]) { for (let k = -4; k <= 4; k++) { // bars across the Z-running street, at north and south
      let g = new THREE.PlaneGeometry(.8, 3.2); g.rotateX(-Math.PI / 2); g.translate(ix + k * 1.1, .03, iz + d * (ROAD / 2 + 2.2)); zebra.push(g);
      g = new THREE.PlaneGeometry(3.2, .8); g.rotateX(-Math.PI / 2); g.translate(ix + d * (ROAD / 2 + 2.2), .03, iz + k * 1.1); zebra.push(g); } }
  }
  const zebraMesh = new THREE.Mesh(BGU.mergeGeometries(zebra), zebraM); zebraMesh.renderOrder = 1; scene.add(zebraMesh);
  // centre lines (dashed) along every street
  const dashM = new THREE.MeshBasicMaterial({ map: dashT, transparent: true, depthWrite: false });
  const LEN = NB * PITCH + ROAD * 2;
  for (let i = 0; i <= NB; i++) {
    const t1 = dashT.clone(); t1.needsUpdate = true; t1.repeat.set(1, LEN / 8);
    const m1 = new THREE.MeshBasicMaterial({ map: t1, transparent: true, depthWrite: false });
    let p = new THREE.Mesh(new THREE.PlaneGeometry(1, LEN), m1); p.rotation.x = -Math.PI / 2; p.position.set(streetC(i), .025, 0); scene.add(p);
    p = new THREE.Mesh(new THREE.PlaneGeometry(1, LEN), m1); p.rotation.x = -Math.PI / 2; p.rotation.z = Math.PI / 2; p.position.set(0, .026, streetC(i)); scene.add(p);
  }
  // road
  let roughSeed = 64321; const roughRnd = () => (roughSeed = (roughSeed * 48271) % 2147483647) / 2147483647;
  const asphaltRoughness = tex(256, 256, (g, w, h) => { g.fillStyle = '#dddddd'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1700; i++) { const v = 150 + roughRnd() * 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(roughRnd()*w, roughRnd()*h, 1+roughRnd()*2, 1+roughRnd()*2); }
    for (let i = 0; i < 8; i++) { const x = roughRnd()*w, y = roughRnd()*h, rx = 14+roughRnd()*28, ry = 7+roughRnd()*15, a = g.createRadialGradient(x,y,1,x,y,Math.max(rx,ry)); a.addColorStop(0,'rgba(82,88,96,.72)'); a.addColorStop(.66,'rgba(105,111,118,.42)'); a.addColorStop(1,'rgba(221,221,221,0)'); g.fillStyle=a; g.fillRect(x-rx,y-ry,rx*2,ry*2); } }, [1, 1], false);
  asphaltRoughness.repeat.copy(asphalt.repeat);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(NB * PITCH + 160, NB * PITCH + 160), new THREE.MeshStandardMaterial({ map: asphalt, roughnessMap: asphaltRoughness, bumpMap: asphaltRoughness, bumpScale: .035, roughness: .88, metalness: .1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // ---------- SEA + HARBOR on the south edge (+z): quay, containers, cranes, boats, pier with lighthouse, breakwater ----------
  const QE = HALF + 16, ZMAX = HALF + 12.5; // quay edge, walkable limit
  { const gz0 = -(NB * PITCH + 160) / 2, D = QE - gz0; ground.geometry.dispose(); ground.geometry = new THREE.PlaneGeometry(NB * PITCH + 160, D); ground.position.z = (QE + gz0) / 2; }
  const wmap = tex(256, 256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { const x = Math.random() * w, y = Math.random() * h, l = 6 + Math.random() * 26, v = 90 + Math.random() * 120; g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = 1 + Math.random() * 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + (Math.random() - .5) * 6, x + l, y); g.stroke(); } }, [60, 60], false);
  const seaM = new THREE.MeshStandardMaterial({ color: 0x0c2b3d, roughness: .14, metalness: .55, bumpMap: wmap, bumpScale: 1.6, emissive: 0x0a2a3a, emissiveIntensity: .55 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1500, 100, 90), seaM); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -1.3, QE + 740); sea.renderOrder = 0; scene.add(sea);
  const seaTime = { value: 0 };
  seaM.onBeforeCompile = shader => { shader.uniforms.seaTime = seaTime;
    shader.vertexShader = 'uniform float seaTime; varying vec2 vSea;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xy; transformed.z += sin(position.x * .15 + seaTime) * .12 + sin(position.y * .22 + position.x * .07 + seaTime * 1.3) * .08;');
    shader.fragmentShader = 'varying vec2 vSea; uniform float seaTime;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat ripple = sin(vSea.x * .9 + sin(vSea.y * .31 + seaTime) * 2. + seaTime * 1.4) * sin(vSea.y * 1.6 + seaTime); diffuseColor.rgb *= .9 + .22 * ripple;');
  };
  const seaTick = now => { seaTime.value = now * .0006; wmap.offset.x = now * 0.000012; wmap.offset.y = now * 0.00002; };
  { vsd = 777; const QW = 250, concM = plain(0x6a6a6e, .9), edgeM = plain(0x44444a, .9), railM = plain(0x8a8f96, .5, { metalness: .5 });
    box(QW * 2, 1.7, .8, 0, -.85, QE + .4, concM); box(QW * 2, .3, 1.2, 0, .1, QE - .5, edgeM);        // quay wall + kerb
    box(QW * 2, .06, 1.1, 0, .03, QE - 1.4, plain(0xd9b84a, .8));                                    // yellow edge line
    for (let x = -QW; x <= QW; x += 6) box(.14, 1.05, .14, x, .55, HALF + 14.2, railM);                // railing posts
    box(QW * 2, .09, .09, 0, 1.05, HALF + 14.2, railM); box(QW * 2, .07, .07, 0, .65, HALF + 14.2, railM);
    for (let x = -QW + 7; x < QW; x += 14) cyl(.28, .34, .55, 8, x, .35, HALF + 15.3, barM);          // bollards
    for (let x = -QW + 15; x < QW; x += 30) { cyl(.08, .1, 6, 6, x, 3, HALF + 13.6, lampM); sph(.3, x, 6.1, HALF + 13.6, glowM); }
    const cc = [0xb3412f, 0x2f6db3, 0x3a8a4f, 0xb3902f, 0x7a7f86, 0x8a3a6a, 0xd9d4c8];
    for (const sx of [-1, 1]) for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) { const hgt = 1 + ((vr() * 3) | 0); for (let l = 0; l < hgt; l++) box(6, 2.6, 2.4, sx * (112 + c * 6.4), CURB + 1.3 + l * 2.6, HALF + 3 + r * 2.8, plain(cc[(vr() * cc.length) | 0], .7)); colBox(sx * (112 + c * 6.4), HALF + 3 + r * 2.8, 3.1, 1.3, 8); }
    for (const sx of [-1, 1]) { const cx = sx * 142; for (const lx of [-1, 1]) for (const lz of [HALF + 1.5, HALF + 10]) { box(.9, 24, .9, cx + lx * 18, 12, lz, plain(0xc79a20, .6)); colBox(cx + lx * 18, lz, .6, .6, 24); }
      box(40, 1.4, 11.5, cx, 24.4, HALF + 5.8, plain(0xc79a20, .6)); box(1.6, 2.4, 2.4, cx + sx * 6, 22.6, HALF + 5.8, plain(0x2a2a2e, .7)); box(.12, 7, .12, cx, 20.5, HALF + 5.8, antM); }
    const bc2 = [0x2f4f6d, 0x6d2f2f, 0x3d6d4a, 0x6b6b72, 0x7a5a2a];
    [[-92, 20, 0], [-18, 15, 1], [38, 24, 2], [150, 17, 3], [-190, 14, 4]].forEach(([bx, bl, k]) => { const bz = QE + 3.4, hm = plain(bc2[k], .7), dm = plain(0xd8d8d0, .8);
      box(bl, 2.4, 5.4, bx, -.55, bz, hm); box(bl * .24, 2.4, 3.6, bx + bl * .62, -.55, bz, hm); box(bl, .25, 5.6, bx, .72, bz, dm);
      box(bl * .32, 2.4, 3.8, bx - bl * .18, 1.9, bz, dm); box(bl * .22, .22, 4, bx - bl * .18, 3.2, bz, plain(0x2a2a2e)); cyl(.12, .14, 6, 6, bx + bl * .1, 4, bz, antM); sph(.2, bx + bl * .1, 7.1, bz, glowM); box(.12, .3, .12, bx + bl * .4, 1, bz + 2.6, plain(0xff4d4d, .5)); });
    // pier + lighthouse
    box(7, .6, 96, 62, -.2, QE + 48, plain(0x5a5550, .9)); for (let z = 4; z < 96; z += 8) { box(.7, 3, .7, 58.8, -1.8, QE + z, plain(0x3a3a3e)); box(.7, 3, .7, 65.2, -1.8, QE + z, plain(0x3a3a3e)); if (z % 16 === 4) { cyl(.07, .09, 4, 6, 59, 2, QE + z, lampM); sph(.25, 59, 4.1, QE + z, glowM); } }
    cyl(2.2, 3.2, 7, 12, 62, 3.6, QE + 94, plain(0xe8e2d6, .8)); cyl(1.9, 2.2, 6, 12, 62, 10.4, QE + 94, plain(0xb3412f, .8)); cyl(1.5, 1.9, 6, 12, 62, 16.4, QE + 94, plain(0xe8e2d6, .8)); cyl(1.8, 1.8, .5, 12, 62, 19.6, QE + 94, plain(0x2a2a2e)); cyl(1.1, 1.1, 2.2, 10, 62, 21, QE + 94, glowM); cyl(.1, 1.6, 1.6, 10, 62, 23.1, QE + 94, plain(0xb3412f, .8));
    // breakwater of rubble + glowing buoys
    for (let i = 0; i < 90; i++) { const rx = -230 + i * 2.6 + (vr() - .5) * 2, rs = 2 + vr() * 3; box(rs, 1 + vr() * 1.4, rs * .8, rx, -.6, QE + 62 + (vr() - .5) * 4, rubM); }
    for (let i = 0; i < 9; i++) { const bx = -150 + i * 38 + (vr() - .5) * 20, bz = QE + 24 + vr() * 40; cyl(.45, .6, 1.4, 8, bx, -.5, bz, plain(i % 2 ? 0xb3412f : 0xd8d8d0, .6)); sph(.22, bx, .45, bz, glowM); } }
  let tris = 0;
  for (const [m, list] of batch) { const g = BGU.mergeGeometries(list, false); tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; const me = new THREE.Mesh(g, m); me.castShadow = m !== glowM; me.receiveShadow = true; me.userData.static = 1; scene.add(me); }
  // far skyline ring: dark tall boxes outside the playable area so the edge doesn't read as a void
  { const ring = []; const rm = plain(0x15181f, .9); for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2, skipSea = Math.sin(a) > .22, r = HALF + 60 + rnd() * 80, h = 30 + rnd() * 80; const g = new THREE.BoxGeometry(24 + rnd() * 20, h, 24 + rnd() * 20); g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r); const p = g.attributes.position, col = new Float32Array(p.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (!skipSea) ring.push(g); } scene.add(new THREE.Mesh(BGU.mergeGeometries(ring), rm)); }

  // ---------- minimap prerender ----------
  const MS = 2; const mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = Math.ceil((HALF * 2 + 40) * MS);
  { const g = mmBase.getContext('2d'); const o = mmBase.width / 2; g.fillStyle = '#1b1e25'; g.fillRect(0, 0, mmBase.width, mmBase.height); g.fillStyle = '#164558'; g.fillRect(0, o + QE * MS, mmBase.width, mmBase.height); g.fillStyle = '#b89a4e'; g.fillRect(0, o + (QE - 1) * MS, mmBase.width, 2);
    for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) { g.fillStyle = '#343842'; g.fillRect(o + (bc(i) - BLOCK / 2) * MS, o + (bc(j) - BLOCK / 2) * MS, BLOCK * MS, BLOCK * MS); }
    for (const b of bld) { const k = Math.min(1, b.h / 50); g.fillStyle = `rgb(${90 + k * 80},${100 + k * 70},${130 + k * 60})`; g.fillRect(o + (b.x - b.w / 2) * MS, o + (b.z - b.d / 2) * MS, b.w * MS, b.d * MS); }
    g.fillStyle = '#d9b84a'; g.fillRect(o + (bc(2) - 3) * MS, o + (bc(2) - 3) * MS, 6 * MS, 6 * MS); }
  const mg = mmEl.getContext('2d');
  let miniT=0; const drawMini = () => { const n=performance.now(); if(n-miniT<80) return; miniT=n; drawMini0(); if (typeof mapOpen !== 'undefined' && mapOpen) drawMap(); }; const drawMini0 = () => {
    const S = mmEl.width, o = mmBase.width / 2, R = 60;
    mg.save(); mg.clearRect(0, 0, S, S); mg.beginPath(); mg.arc(S / 2, S / 2, S / 2, 0, 7); mg.clip();
    mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.scale(S / (R * 2), S / (R * 2)); mg.translate(-player.x, -player.z);
    mg.drawImage(mmBase, -o / MS, -o / MS, mmBase.width / MS, mmBase.height / MS);
    for (const e of enemies) if ((hostile || (drones && e.kind === 'drone')) && !e.dead && Math.abs(e.x - player.x) < 70 && Math.abs(e.z - player.z) < 70) { mg.fillStyle = e.kind === 'drone' ? '#ffa030' : e.kind === 'robot' ? '#e050ff' : '#ff4a3a'; mg.beginPath(); mg.arc(e.x, e.z, 2.6, 0, 7); mg.fill(); }
    for (const k of pickups) if (k.on && (k.type !== 'mission-cell' || mIdx === 4) && Math.abs(k.x - player.x) < 70 && Math.abs(k.z - player.z) < 70) { mg.fillStyle = (k.type === 'cell' || k.type === 'mission-cell') ? '#4ad8ff' : '#35e08a'; mg.beginPath(); mg.arc(k.x, k.z, 2.4, 0, 7); mg.fill(); }
    if (mTarget) { const dx = mTarget.x - player.x, dz = mTarget.z - player.z, d = Math.hypot(dx, dz), k = d > 52 ? 52 / d : 1; mg.save(); mg.translate(player.x + dx * k, player.z + dz * k); mg.rotate(Math.PI / 4 - yaw); mg.fillStyle = '#ffd02a'; mg.strokeStyle = '#000'; mg.lineWidth = .8; mg.fillRect(-3, -3, 6, 6); mg.strokeRect(-3, -3, 6, 6); mg.restore(); }
    mg.restore();
    mg.save(); mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.rotate(Math.PI - player.face); mg.fillStyle = '#35e0a8'; mg.strokeStyle = '#04201a'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(0, -14); mg.lineTo(10, 11); mg.lineTo(0, 5); mg.lineTo(-10, 11); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
    mg.save(); mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.fillStyle = '#ff6a5a'; mg.font = 'bold 20px sans-serif'; mg.textAlign = 'center'; mg.fillText('N', 0, -S / 2 + 24); mg.restore();
  };

  // ---------- full map (tap the minimap) ----------
  { const vg = document.createElement('div'); vg.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.5) 100%);z-index:1'; ui.appendChild(vg); }
  const mapEl = document.createElement('div'); mapEl.style.cssText = 'position:absolute;inset:0;background:rgba(4,8,14,.92);display:none;align-items:center;justify-content:center;gap:18px;z-index:40;flex-direction:row;padding:10px;box-sizing:border-box';
  const mapC = document.createElement('canvas'); mapC.width = mapC.height = 520; mapC.style.cssText = 'height:min(86%,86vh);aspect-ratio:1;max-width:60%;border:2px solid rgba(160,200,255,.5);border-radius:10px;background:#0d1117';
  const mapLg = document.createElement('div'); mapLg.style.cssText = 'color:#dfeaff;font-size:14px;line-height:2;direction:rtl;text-align:right;max-width:34%'; mapLg.innerHTML = '<div style="font-size:18px;font-weight:700;margin-bottom:6px">الخريطة</div><div><span style="color:#35e0a8">▲</span> إنت</div><div><span style="color:#ffd02a">■</span> الهدف</div><div><span style="color:#4ad8ff">●</span> بطارية / قطعة</div><div><span style="color:#e050ff">●</span> روبوت</div><div><span style="color:#ffa030">●</span> طيارة</div><div style="opacity:.7;margin-top:8px">المس أي مكان عشان تقفل</div>';
  mapEl.append(mapC, mapLg); ui.appendChild(mapEl); let mapOpen = false;
  const drawMap = () => { const g = mapC.getContext('2d'), S = mapC.width, W = mmBase.width / MS, k = S / W; g.clearRect(0, 0, S, S); g.save(); g.scale(k, k); g.translate(W / 2, W / 2); g.drawImage(mmBase, -W / 2, -W / 2, W, W);
    const dot = (x, z, c, r) => { g.fillStyle = c; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); g.stroke(); };
    for (const kk of pickups) if (kk.on) dot(kk.x, kk.z, kk.type === 'cell' ? '#4ad8ff' : '#35e08a', 5);
    for (const e of enemies) if ((hostile || (drones && e.kind === 'drone')) && !e.dead && e.c.o.visible) dot(e.x, e.z, e.kind === 'drone' ? '#ffa030' : '#e050ff', 4.5);
    if (mTarget) { g.fillStyle = '#ffd02a'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.fillRect(mTarget.x - 7, mTarget.z - 7, 14, 14); g.strokeRect(mTarget.x - 7, mTarget.z - 7, 14, 14); }
    g.translate(player.x, player.z); g.rotate(Math.PI - player.face); g.fillStyle = '#35e0a8'; g.strokeStyle = '#04201a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.fill(); g.stroke(); g.restore(); };
  const openMap = v => { mapOpen = v; mapEl.style.display = v ? 'flex' : 'none'; if (v) drawMap(); };
  on('pointerdown', mmEl, e => { e.stopPropagation(); }); on('click', mmEl, () => openMap(true)); mmEl.style.cursor = 'pointer';
  on('pointerdown', mapEl, e => { e.stopPropagation(); }); on('click', mapEl, () => openMap(false)); on('keydown', window, e => { if (e.code === 'KeyM') openMap(!mapOpen); });
  // ---------- characters ----------
  const player = { x: streetC(4), z: 60, vx: 0, vz: 0, face: Math.PI, hp: 20, maxHp: 20, kills: 0, cells: 0, ammo: 30, reload: 0, fireT: 0, dead: false, hurtT: 0 };
  let yaw = 0, pitch = .3, dist = 4.6, camDist = 4.6;
  let hero = null, rimL = null; const mixers = []; const A = {};
  const MAP = { Idle: 'Pistol_Idle_Loop', Walking: 'Walk_Loop', Running: 'Jog_Fwd_Loop', Sprint: 'Sprint_Loop', Reload: 'Pistol_Reload', Shoot: 'Pistol_Shoot', Hit: 'Hit_Chest', Death: 'Death01' };
  const loader = new GLTFLoader(); const load = n => new Promise((res, rej) => loader.load(ASSET(n), res, undefined, rej));
  const buildChar = opt => {
    const o = SU.clone(A.body); const bones = {}; o.traverse(m => { if (m.isBone) bones[m.name] = m; });
    o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.frustumCulled = false; m.castShadow = !opt.noShadow; if (m.name.indexOf('SuperHero') >= 0 || m.name.indexOf('Retopology') >= 0) m.material.color.set(opt.skin); } });
    const rebind = (src, pred, tint) => { const c = SU.clone(src); const parts = []; c.traverse(m => { if (m.isSkinnedMesh) parts.push(m); });
      for (const m of parts) { const pn = (m.parent && m.parent.name ? m.parent.name : '') + '|' + m.name; if (!pred(pn)) continue; if (Array.isArray(m.material)) m.material = m.material[0]; const sk = new THREE.Skeleton(m.skeleton.bones.map(b => bones[b.name] || b), m.skeleton.boneInverses); m.material = m.material.clone(); if (tint != null && m.material.name !== 'MI_Regular_Male') m.material.color.set(tint); if (opt.emis) { m.material.emissive = new THREE.Color(opt.emis); m.material.emissiveIntensity = .55; } m.frustumCulled = false; m.castShadow = !opt.noShadow; m.bind(sk, m.bindMatrix); o.add(m); } };
    rebind(A.outfit, n => (opt.enemy ? /Ranger/.test(n) && !/Hood/.test(n) : /Peasant/.test(n) && !/Hood/.test(n)), opt.cloth);
    rebind(A.gear, n => /Vest/.test(n) || (/Backpack/.test(n) && !opt.enemy) || (opt.helmet && /Helmet/.test(n)), opt.gear);
    if (opt.hair) { for (const m of A.hairMeshes) { const h = SU.clone(m); const sk = new THREE.Skeleton(m.skeleton.bones.map(b => bones[b.name] || b), m.skeleton.boneInverses); h.material = m.material.clone(); h.material.color.set(opt.hair); h.frustumCulled = false; h.bind(sk, m.bindMatrix); o.add(h); } }
    const hand = bones['hand_r']; let gun = null; if (hand) { gun = new THREE.Mesh(new THREE.BoxGeometry(.04, .08, .16), new THREE.MeshStandardMaterial({ color: 0x1a1a1a })); gun.position.set(0, 0, .06); hand.add(gun); }
    o.traverse(m => { if (m.isMesh) m.renderOrder = 5; });
    o.scale.setScalar(A.base * (opt.scale || 1)); const mx = new THREE.AnimationMixer(o); mixers.push(mx);
    const act = n => mx.clipAction(THREE.AnimationClip.findByName(A.anims, MAP[n] || n), o);
    const c = { o, mx, cur: null, once: false, hand, bones,
      play(n, once) { if (this.cur === n) return; const a = act(n); a.reset().setEffectiveWeight(1); if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } a.play(); if (this.cur) act(this.cur).fadeOut(.15); a.fadeIn(.15); this.cur = n; } };
    return c;
  };
  const metal = c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: .6 }); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float rimK = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0); outgoingLight += vec3(1.0, 0.62, 0.34) * rimK * 0.55;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'rimmetal'; return m; };
  const glowM2 = c => new THREE.MeshBasicMaterial({ color: c, fog: true });
  const mkDrone = () => {
    const o = new THREE.Group(), inner = new THREE.Group(); o.add(inner);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.38, 12, 9), metal(0x3a4048)); body.scale.set(1, .55, 1.1); inner.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.52, .05, 6, 18), metal(0x22262c)); ring.rotation.x = Math.PI / 2; inner.add(ring);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), glowM2(0xff3a2a)); eye.position.set(0, 0, .4); inner.add(eye);
    const rot = new THREE.Group(); rot.position.y = .26; for (const a of [0, Math.PI / 2]) { const bl = new THREE.Mesh(new THREE.BoxGeometry(1, .02, .07), metal(0x15171b)); bl.rotation.y = a; rot.add(bl); } inner.add(rot);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.08, .2, .08), metal(0x22262c)); f.position.set(sx * .3, -.25, 0); inner.add(f); }
    o.scale.setScalar(1.25);
    return { o, eyeM: eye.material, cur: null, once: false, hand: null, gy: 2.4, play() {}, ph: Math.random() * 6, tick(dt, e) { this.ph += dt; rot.rotation.y += dt * 40; if (!e.dead) { inner.position.y = 2.3 + Math.sin(this.ph * 2) * .15; inner.rotation.z = Math.sin(this.ph * 1.3) * .08; } else { inner.position.y = Math.max(.3, inner.position.y - 7 * dt); inner.rotation.z += dt * 3; rot.rotation.y += 0; } }, reset() { inner.rotation.z = 0; inner.position.y = 2.3; } };
  };
  const mkRobot = (sc = 1, tone = 0) => {
    const o = new THREE.Group(), inner = new THREE.Group(); o.add(inner);
    const dk = metal(tone ? 0x3b2f32 : 0x30353d), md = metal(tone ? 0x5a4448 : 0x4a505a), vis = glowM2(0xff3020);
    const box = (w, h, d, x, y, z, m, p) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); (p || inner).add(q); q.castShadow = false; return q; };
    box(.85, 1.0, .5, 0, 1.25, 0, md); box(.5, .22, .06, 0, 1.4, .27, vis); box(.45, .32, .42, 0, 1.98, 0, dk); box(.32, .08, .05, 0, 2.0, .22, vis); box(1.0, .18, .55, 0, 1.78, 0, dk);
    const lg = [-1, 1].map(sx => { const g = new THREE.Group(); g.position.set(sx * .23, .8, 0); inner.add(g); box(.3, .85, .34, 0, -.4, 0, dk, g); return g; });
    for (const sx of [-1, 1]) box(.2, .85, .22, sx * .58, 1.25, 0, dk); box(.12, .12, .55, .58, 1.0, .3, md);
    o.scale.setScalar(1.15 * sc);
    return { o, eyeM: vis, cur: null, once: false, hand: null, gy: 1.6, play() {}, ph: Math.random() * 6, tick(dt, e, sp) { this.ph += dt * (sp > .3 ? 6 : 0); lg[0].rotation.x = Math.sin(this.ph) * .5; lg[1].rotation.x = -Math.sin(this.ph) * .5; if (e.dead) inner.rotation.x = Math.max(-1.45, inner.rotation.x - dt * 3.2); }, reset() { inner.rotation.x = 0; } };
  };
  const SKINS = [0xc89a78, 0xb98562, 0xa87650, 0xd2a888, 0x8f6446];
  const HAIRC = [0x1a1410, 0x2a1d14, 0x0f0c0a];
  const enemies = []; const ENEMY_N = 24;
  Promise.all([load('body.glb'), load('ual.glb'), load('outfit.glb'), load('gear.glb'), load('hair_buzzed.glb')]).then(([bd, ual, of, gr, hr]) => {
    const bb = new THREE.Box3().setFromObject(bd.scene); A.base = 1.8 / (bb.max.y - bb.min.y);
    A.body = bd.scene; A.anims = ual.animations; A.outfit = of.scene; A.gear = gr.scene; A.hairMeshes = []; hr.scene.traverse(m => { if (m.isSkinnedMesh) A.hairMeshes.push(m); });
    hero = buildChar({ skin: SKINS[0], cloth: 0xa9b4a0, gear: 0x3a4238, hair: HAIRC[0] }); hero.play('Idle'); scene.add(hero.o); { const bs = new THREE.Mesh(new THREE.CircleGeometry(.62, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .45, depthWrite: false })); bs.rotation.x = -Math.PI / 2; bs.position.y = .05; bs.renderOrder = 2; hero.o.add(bs); rimL = new THREE.DirectionalLight(0xbcd2ff, .55); rimL.castShadow = false; scene.add(rimL, rimL.target); }
    for (let i = 0; i < ENEMY_N; i++) {
      const kind = i < 14 ? 'soldier' : i < 20 ? 'drone' : 'robot';
      let c, E;
      if (kind === 'soldier') {
        c = mkRobot(.85 + rnd() * .12, 1);
        E = { cy: 1.25, hold: 11, range: 18, dmg: 1, cool: [.8, .6], run: 4.4, pat: 1.6, hp0: 5 };
      } else if (kind === 'drone') { c = mkDrone(); E = { cy: 2.5, hold: 9, range: 15, dmg: 1, cool: [1.5, .7], run: 5, pat: 2.2, hp0: 2 }; }
      else { c = mkRobot(1.3, 0); E = { cy: 1.5, hold: 8, range: 14, dmg: 2, cool: [1.5, .6], run: 2.8, pat: 1.1, hp0: 9 }; }
      const e = Object.assign({ sus: 0, ind: null, kind, missionDroneIndex: kind === 'drone' && i < 16 ? i - 14 : null, missionUnitIndex: (i >= 16 && i < 20) ? i - 16 : (i >= 20 && i < 22) ? i - 16 : null, disabled: false, c, x: 0, z: 0, hp: 5, state: 'patrol', tx: 0, tz: 0, wait: 0, fireT: 1 + rnd(), alert: 0, dead: false, deadT: 0, stuck: 0, dodge: 0, hitT: 0, home: 0, face: 0, lx: 0, lz: 0, on: true }, E);
      e.ind = new THREE.Sprite(new THREE.SpriteMaterial({ map: qTex, transparent: true, depthTest: false, fog: false })); e.ind.scale.setScalar(.6); e.ind.visible = false; e.ind.renderOrder = 998; scene.add(e.ind); spawnAt(e); c.play('Idle'); scene.add(c.o); enemies.push(e);
    }
    loadEl.style.opacity = 0; setTimeout(() => loadEl.remove(), 600);
  }).catch(e => { loadEl.textContent = 'مش قادرين نحمّل ملفات اللعبة. جرّب تاني.'; console.error(e); });

  // ---------- rain (cheap line streaks around the camera) ----------
  const RN = 360, rainPos = new Float32Array(RN * 6), rainGeo = new THREE.BufferGeometry(); const rainX = new Float32Array(RN * 3);
  for (let i = 0; i < RN; i++) { rainX[i * 3] = (Math.random() - .5) * 40; rainX[i * 3 + 1] = Math.random() * 18; rainX[i * 3 + 2] = (Math.random() - .5) * 40; }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaac4ff, transparent: true, opacity: .55, fog: false, depthWrite: false })); rain.frustumCulled = false; scene.add(rain);
  const updRain = (dt, cx, cz) => { for (let i = 0; i < RN; i++) { let y = rainX[i * 3 + 1] - dt * 22; if (y < 0) { y += 18; rainX[i * 3] = (Math.random() - .5) * 40; rainX[i * 3 + 2] = (Math.random() - .5) * 40; } rainX[i * 3 + 1] = y; const x = cx + rainX[i * 3], z = cz + rainX[i * 3 + 2]; rainPos.set([x, y, z, x - .06, y + 1.1, z], i * 6); } rainGeo.attributes.position.needsUpdate = true; };
  // ---------- input ----------
  const inp = { x: 0, y: 0, run: false }; const keys = {}; let interactTarget = null, doInteract = () => {};
  let moveT = null, lookT = null; const mv = { cx: 0, cy: 0 };
  const rect = () => ROOT.getBoundingClientRect();
  const loc = e => { const r = rect(); return ROOT.dataset.rot === '1' ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top }; };
  on('pointerdown', ui, e => {
    if (e.target === mmEl || (e.target.closest && e.target.closest('button'))) return;
    const lc = loc(e), x = lc.x, y = lc.y;
    try { ui.setPointerCapture(e.pointerId); } catch (_) {}
    if (x < rw() * .5 && moveT === null) { moveT = e.pointerId; mv.cx = x; mv.cy = y; stick.style.display = 'block'; stick.style.left = (x - 52) + 'px'; stick.style.top = (y - 52) + 'px'; stick.firstChild.style.transform = ''; }
    else if (lookT === null) { lookT = e.pointerId; mv.lx = x; mv.ly = y; }
    hint.style.opacity = 0;
  });
  setTimeout(() => { hint.style.opacity = 0; }, 12000);
  on('pointermove', ui, e => {
    const lc = loc(e);
    if (e.pointerId === moveT) { let dx = lc.x - mv.cx, dy = lc.y - mv.cy; const R = 46, l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; } stick.firstChild.style.transform = `translate(${dx}px,${dy}px)`; inp.x = dx / R; inp.y = -dy / R; }
    else if (e.pointerId === lookT) { yaw -= (lc.x - mv.lx) * .0052 * cameraSensitivity; pitch = Math.max(.02, Math.min(1.1, pitch + (lc.y - mv.ly) * .0042 * cameraSensitivity)); mv.lx = lc.x; mv.ly = lc.y; }
  });
  const up = e => { if (e.pointerId === moveT) { moveT = null; inp.x = inp.y = 0; stick.style.display = 'none'; } if (e.pointerId === lookT) lookT = null; };
  on('pointerup', ui, up); on('pointercancel', ui, up);
  on('keydown', window, e => { if (e.code === 'KeyE' && interactTarget && !e.repeat) { e.preventDefault(); doInteract(); } else keys[e.code] = 1; hint.style.opacity = 0; }); on('keyup', window, e => { keys[e.code] = 0; });
  on('blur', window, () => { for (const k in keys) keys[k] = 0; inp.x = inp.y = 0; });

  // ---------- simulation ----------
  const clampCam = () => { pitch = Math.max(.02, Math.min(1.1, pitch)); };
  const COLLISION_CELL = 16, colliderGrid = new Map(); let colliderGridCount = -1;
  const colliderCandidates = (x, z, r) => {
    if (colliderGridCount !== colliders.length) {
      colliderGrid.clear();
      for (let i = 0; i < colliders.length; i++) { const c = colliders[i];
        for (let gx = Math.floor(c.x0 / COLLISION_CELL); gx <= Math.floor(c.x1 / COLLISION_CELL); gx++) for (let gz = Math.floor(c.z0 / COLLISION_CELL); gz <= Math.floor(c.z1 / COLLISION_CELL); gz++) { const key = gx + ',' + gz; if (!colliderGrid.has(key)) colliderGrid.set(key, []); colliderGrid.get(key).push(i); }
      }
      colliderGridCount = colliders.length;
    }
    const found = [], seen = new Set();
    for (let gx = Math.floor((x-r)/COLLISION_CELL); gx <= Math.floor((x+r)/COLLISION_CELL); gx++) for (let gz = Math.floor((z-r)/COLLISION_CELL); gz <= Math.floor((z+r)/COLLISION_CELL); gz++) {
      const bucket = colliderGrid.get(gx + ',' + gz); if (!bucket) continue;
      for (const i of bucket) if (!seen.has(i)) { seen.add(i); found.push(colliders[i]); }
    }
    return found;
  };
  const collide = (x, z, r) => {
    for (let it = 0; it < 3; it++) for (const c of colliderCandidates(x, z, r)) {
      if (x < c.x0 - r || x > c.x1 + r || z < c.z0 - r || z > c.z1 + r) continue;
      const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1)); let dx = x - nx, dz = z - nz; const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-5) { x = nx + dx / d * r; z = nz + dz / d * r; }
      else { const l = x - c.x0, rr = c.x1 - x, t = z - c.z0, b = c.z1 - z, m = Math.min(l, rr, t, b); if (m === l) x = c.x0 - r; else if (m === rr) x = c.x1 + r; else if (m === t) z = c.z0 - r; else z = c.z1 + r; }
    }
    return [x, z];
  };
  const camBlocked = (x, y, z) => { if (y < .25) return true; for (const c of colliders) if (y < c.h + .3 && x > c.x0 - .35 && x < c.x1 + .35 && z > c.z0 - .35 && z < c.z1 + .35) return true; return false; };
  let time = 0;
  // ---------- combat, pickups, HUD ----------
  let armed = false, hostile = false, drones = false, kick = 0, shake = 0, hitMk = 0;

  // ---- blood (player hit): edge vignette + splatter blobs; own code, colours from Amr's spec (#7a0b12 fresh). Stylised, no gore.
  const bvEl = document.createElement('div'); bvEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .6s ease-out;background:radial-gradient(ellipse at center,transparent 55%,rgba(122,11,18,.55) 100%)'; ui.appendChild(bvEl);
  const blobs = []; for (let i = 0; i < 5; i++) { const b = document.createElement('div'); b.style.cssText = 'position:absolute;pointer-events:none;opacity:0;border-radius:46% 54% 50% 50%;background:radial-gradient(circle,rgba(122,11,18,.85) 0,rgba(90,8,14,.6) 55%,transparent 72%);transition:opacity 2.4s ease-in'; ui.appendChild(b); blobs.push(b); }
  let bvT = 0, blobI = 0;
  const bloodScreen = n => { bvEl.style.transition = 'none'; bvEl.style.opacity = Math.min(1, .45 + n * .05); void bvEl.offsetWidth; bvEl.style.transition = 'opacity .9s ease-out'; bvEl.style.opacity = 0;
    const cnt = n > 6 ? 2 : 1; for (let k = 0; k < cnt; k++) { const b = blobs[blobI++ % blobs.length]; const sz = 40 + Math.random() * 60; const edge = Math.random(); b.style.transition = 'none'; b.style.width = b.style.height = sz + 'px'; b.style.left = (edge < .5 ? Math.random() * 18 : 72 + Math.random() * 22) + '%'; b.style.top = (8 + Math.random() * 70) + '%'; b.style.opacity = .8; void b.offsetWidth; b.style.transition = 'opacity 2.6s ease-in'; b.style.opacity = 0; } };
  // human targets (none in the current mission set; machines never bleed): droplets + a flat pool
  const bloodAt = (p, dir) => { for (let i = 0; i < 8; i++) { const v = { x: (dir ? dir.x : 0) * 2 + (Math.random() - .5) * 2.4, y: 1 + Math.random() * 2, z: (dir ? dir.z : 0) * 2 + (Math.random() - .5) * 2.4 }; vfx._emit('fluid', p, new THREE.Vector3(v.x, v.y, v.z), { size: .03, life: .7, color: 0x7a0b12 }); } };
  const hmEl = document.createElement('div'); hmEl.innerHTML = '<i></i><i></i><i></i><i></i>'; hmEl.style.cssText = 'position:absolute;left:50%;top:46%;width:0;height:0;pointer-events:none;opacity:0'; ui.appendChild(hmEl);
  { const st = document.createElement('style'); st.textContent = '.oc i{position:absolute;width:9px;height:2px;background:#fff;box-shadow:0 0 3px #000}.oc i:nth-child(1){left:5px;top:5px;transform:rotate(45deg)}.oc i:nth-child(2){left:-14px;top:5px;transform:rotate(-45deg)}.oc i:nth-child(3){left:5px;top:-7px;transform:rotate(-45deg)}.oc i:nth-child(4){left:-14px;top:-7px;transform:rotate(45deg)}'; document.head.appendChild(st); }
  const DIFFS = [{ n: 'سهل', dmg: .6, hp: .8 }, { n: 'عادي', dmg: 1, hp: 1 }, { n: 'صعب', dmg: 1.4, hp: 1.25 }];
  let dIdx = 1, assist = false, noHurtT = 0; try { const q = JSON.parse(localStorage.getItem('aegis_open_diff') || 'null'); if (q) { dIdx = Math.max(0, Math.min(2, q.d | 0)); assist = !!q.a; } } catch (_) {}
  const DIFF = () => DIFFS[dIdx];
  const hud = document.createElement('div'); hud.style.cssText = 'position:absolute;left:10px;top:10px;width:150px;pointer-events:none;text-shadow:0 1px 4px #000;font-size:12px';
  hud.innerHTML = '<div style="display:flex;justify-content:space-between"><span>الصحة</span><b id="hpn">20</b></div><div style="height:8px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.3);border-radius:4px;margin-top:2px;overflow:hidden"><div id="hpb" style="height:100%;width:100%;background:linear-gradient(90deg,#1fd6a0,#3be8c0)"></div></div><div style="margin-top:6px">إصابات: <b id="kn">0</b></div>';
  ui.appendChild(hud);
  const ammoEl = document.createElement('div'); ammoEl.style.cssText = 'position:absolute;right:14px;bottom:12px;pointer-events:none;font-size:20px;font-weight:700;text-shadow:0 1px 6px #000;direction:rtl;text-align:right'; ui.appendChild(ammoEl);
  const vig = document.createElement('div'); vig.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(120,0,0,0) 45%,rgba(200,10,10,.75) 100%)'; ui.appendChild(vig);
  const deadEl = document.createElement('div'); deadEl.style.cssText = 'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:rgba(10,0,0,.6);font-size:26px;font-weight:700;gap:14px'; deadEl.innerHTML = '<div>اتصابت</div><button style="font-size:16px;padding:10px 26px;border-radius:10px;border:1px solid #8cf;background:#123;color:#eaf2ff">كمّل</button>'; ui.appendChild(deadEl);
  const $ = id => hud.querySelector('#' + id);
  const hpb = $('hpb'), hpn = $('hpn'), kn = $('kn');
  const updHud0 = () => { hpb.style.width = Math.max(0, player.hp / player.maxHp * 100) + '%'; hpn.textContent = Math.max(0, Math.ceil(player.hp)); kn.textContent = player.kills; ammoEl.innerHTML = !armed ? '' : '<div style="font-size:11px;font-weight:400;opacity:.8">' + weapon.name + '</div><div style="direction:ltr">' + (player.reload > 0 ? 'تعبئة...' : player.ammo + ' / ∞') + '</div>'; hpb.style.background = player.hp < 6 ? 'linear-gradient(90deg,#e84a3a,#ff7a5a)' : 'linear-gradient(90deg,#1fd6a0,#3be8c0)'; };
  let hudKey='', hudT=0; const updHud = () => { const n=performance.now(); const k=[Math.ceil(player.hp),player.maxHp,player.cells,player.kills,player.ammo,player.reload>0,armed,weapon.name].join('|'); if(k===hudKey && n-hudT<300) return; hudKey=k; hudT=n; updHud0(); };
  // slab test: does segment (x0,z0)-(x1,z1) cross box c?
  const segHit = (x0, z0, x1, z1, c) => { let t0 = 0, t1 = 1; const dx = x1 - x0, dz = z1 - z0; for (const [p, d, lo, hi] of [[x0, dx, c.x0, c.x1], [z0, dz, c.z0, c.z1]]) { if (Math.abs(d) < 1e-8) { if (p < lo || p > hi) return false; } else { let a = (lo - p) / d, b = (hi - p) / d; if (a > b) { const t = a; a = b; b = t; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return false; } } return true; };
  const los = (x0, z0, x1, z1) => { for (const c of colliders) if (c.h > 1.9 && segHit(x0, z0, x1, z1, c)) return false; return true; };
  const tracers = [], flashes = [], puffs = [];
  const WEAPONS = { pulse: { name: 'مسدس نبضي', tr: 2, col: 0x4ad8ff, mag: 30, rate: .27, acc: .78, range: 17, reload: 1.3 }, pistol: { name: 'مسدس', tr: 0, col: 0xffe08a, mag: 15, rate: .3, acc: .8, range: 16, reload: 1.1 } }; let weapon = WEAPONS.pulse;
  const trM = [new THREE.MeshBasicMaterial({ color: 0xffe08a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), new THREE.MeshBasicMaterial({ color: 0xff5a4a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), new THREE.MeshBasicMaterial({ color: 0x4ad8ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })];
  for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.05, .05, 1), trM[0]); m.visible = false; scene.add(m); tracers.push({ m, life: 0 }); }
  const flashT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(.4, 'rgba(255,170,60,.7)'); r.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  for (let i = 0; i < 12; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashT, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); sp.visible = false; sp.scale.setScalar(.7); scene.add(sp); flashes.push({ sp, life: 0 }); }
  const pm = new THREE.MeshBasicMaterial({ color: 0x8a0f0f }); for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, .07), pm); m.visible = false; scene.add(m); puffs.push({ m, life: 0, vx: 0, vy: 0, vz: 0 }); }
  const tracer = (x0, y0, z0, x1, y1, z1, col) => { const t = tracers.find(q => q.life <= 0) || tracers[0]; const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0); t.m.material = trM[col]; t.m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); t.m.scale.set(1, 1, L); t.m.lookAt(x1, y1, z1); t.m.visible = true; t.life = .09; };
  const flash = (x, y, z, col) => { const f = flashes.find(q => q.life <= 0) || flashes[0]; f.sp.material.color.set(col || 0xffffff); f.sp.position.set(x, y, z); f.sp.visible = true; f.life = .06; };
  const puff = (x, y, z, n) => { for (let i = 0; i < n; i++) { const p = puffs.find(q => q.life <= 0); if (!p) return; p.m.position.set(x, y, z); p.vx = (Math.random() - .5) * 3; p.vy = 1 + Math.random() * 2; p.vz = (Math.random() - .5) * 3; p.life = .5; p.m.visible = true; } };
  const mkTex = (ch, col) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(ch, 32, 34); g.fillStyle = col; g.fillText(ch, 32, 34); return new THREE.CanvasTexture(c); };
  const qTex = mkTex('?', '#ffd02a'), eTex = mkTex('!', '#ff3a2a');
  const tmpV = new THREE.Vector3(); const gunPos = c => { if (c.gy) return [c.o.position.x, c.gy, c.o.position.z]; if (c.hand) { c.hand.getWorldPosition(tmpV); return [tmpV.x, tmpV.y, tmpV.z]; } return [c.o.position.x, 1.3, c.o.position.z]; };
  const spawnPoint = () => { for (let k = 0; k < 40; k++) { const v = rnd() > .5, st = streetC((rnd() * (NB + 1)) | 0) + (rnd() - .5) * 5, al = (rnd() - .5) * (HALF * 2 - 24); const x = v ? st : al, z = v ? al : st; if (Math.hypot(x - player.x, z - player.z) < 45) continue; if (collide(x, z, .6).some((q, i) => Math.abs(q - (i ? z : x)) > .01)) continue; return [x, z]; } return [streetC(1), streetC(1)]; };
  function spawnAt(e) { const [x, z] = spawnPoint(); e.x = x; e.z = z; e.hp = e.hp0; e.dead = false; e.disabled = false; e.deadT = 0; e.alert = 0; e.tx = 0; e.tz = 0; e.wait = rnd() * 2; e.o = e.c.o; e.c.o.position.set(x, groundY(x, z), z); e.c.o.visible = true; if (e.c.reset) e.c.reset(); if (e.c.cur === 'Death') e.c.play('Idle'); e.c.once = false; }
  const pickups = []; const missionCellPickups = [];
  const mkPick = (x, z, respawn, type) => { const g = new THREE.Group(); const col = (type === 'cell' || type === 'mission-cell') ? 0x4ad8ff : 0x35e08a; const m = new THREE.MeshBasicMaterial({ color: col }); if (type === 'cell') { g.add(new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .55, 10), m), new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })).translateY(.33)); } else { g.add(new THREE.Mesh(new THREE.BoxGeometry(.55, .18, .18), m), new THREE.Mesh(new THREE.BoxGeometry(.18, .55, .18), m)); } const base = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .06, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .35, depthWrite: false })); base.position.y = -.55; g.add(base); g.position.set(x, 1.1, z); scene.add(g); const item = { g, x, z, on: true, t: 0, respawn, type: type || 'health' }; pickups.push(item); if (type === 'mission-cell') missionCellPickups.push(item); return item; };
  const hurtPlayer = n => { if (player.dead) return; n *= DIFF().dmg; noHurtT = 0; shake = .2; bloodScreen(n); audio.play('playerHit'); player.hp -= n; player.hurtT = .35; if (player.hp <= 0) { player.hp = 0; player.dead = true; hero && hero.play('Death', true); deadEl.style.display = 'flex'; } };
  on('click', deadEl.querySelector('button'), () => { player.hp = player.maxHp; player.dead = false; player.ammo = weapon.mag; player.reload = 0; player.x = mIdx === 7 ? TOWER.x - 12 : streetC(4); player.z = mIdx === 7 ? TOWER.z : 60; player.vx = player.vz = 0; deadEl.style.display = 'none'; if (hero) hero.play('Idle'); for (const e of enemies) e.alert = 0; });
  let pickInit = false; const killEnemy = e => { vfx.machineDestroyed(new THREE.Vector3(e.x, e.cy, e.z), new THREE.Vector3(0, 1, 0)); e.dead = true; e.deadT = 0; e.c.play('Death', true); e.c.once = true; player.kills++; if (mIdx === 5 && e.missionDroneIndex != null) { missionState = advanceSignalState(missionState, { type: 'defeat-drone', index: e.missionDroneIndex }); e.disabled = true; doSave(false); } if (mIdx === 7 && e.missionUnitIndex != null) { novaState = advanceNovaFollowupState(novaState, { type: 'defeat-unit', index: e.missionUnitIndex }); e.disabled = true; doSave(false); } audio.play('enemyDie'); if (Math.random() < .3) mkPick(e.x, e.z, false, 'health'); };
  let tgt = null, tgtT = 0, heroShoot = 0;
  const combat = dt => {
    if (!pickInit && hero) { pickInit = true; for (let i = 0; i < 10; i++) { const [x, z] = spawnPoint(); mkPick(x, z, true, 'health'); } for (const [x, z] of [[-37, -40], [-37, 30], [37, -30], [37, 40], [0, -37]]) mkPick(x, z, false, 'cell'); for (const [i, p] of [[TOWER.x - 10, TOWER.z], [TOWER.x + 10, TOWER.z], [TOWER.x, TOWER.z + 10]].entries()) { const item = mkPick(p[0], p[1], false, 'mission-cell'); item.missionPartIndex = i; item.g.visible = mIdx === 4 && !missionState.parts[i]; } }
    if (player.hurtT > 0) player.hurtT -= dt; vig.style.opacity = Math.min(1, Math.max(0, player.hurtT / .35) + (player.hp < 6 && !player.dead ? .25 + .1 * Math.sin(time * 6) : 0));
    // player auto-fire
    tgtT -= dt; if (!armed) tgt = null; else if (tgtT <= 0) { tgtT = .15; tgt = null; let bd = weapon.range; for (const e of enemies) { if (e.dead || !e.c.o.visible || (mIdx === 5 && e.missionDroneIndex == null) || (mIdx === 7 && (e.missionUnitIndex == null || !activeNovaUnitIndices(novaState).includes(e.missionUnitIndex)))) continue; const d = Math.hypot(e.x - player.x, e.z - player.z); if (d < bd && los(player.x, player.z, e.x, e.z)) { bd = d; tgt = e; } } }
    if (tgt && (tgt.dead || Math.hypot(tgt.x - player.x, tgt.z - player.z) > weapon.range + 2)) tgt = null;
    player.fireT -= dt; if (heroShoot > 0) heroShoot -= dt;
    if (player.reload > 0) { player.reload -= dt; if (player.reload <= 0) player.ammo = weapon.mag; }
    if (tgt && !player.dead && hero) {
      const tf = Math.atan2(tgt.x - player.x, tgt.z - player.z); let d = tf - player.face; d = Math.atan2(Math.sin(d), Math.cos(d)); player.face += d * (1 - Math.exp(-dt / .05));
      if (player.reload <= 0 && player.fireT <= 0) { if (player.ammo <= 0) player.reload = weapon.reload; else {
        player.ammo--; player.fireT = weapon.rate; audio.play('shot'); kick = Math.min(.05, kick + .02); for (const q of enemies) if (!q.dead && q.alert <= 0 && Math.hypot(q.x - player.x, q.z - player.z) < 26) q.sus = Math.max(q.sus, .6); heroShoot = .25; const [gx, gy, gz] = gunPos(hero); const hit = Math.random() < weapon.acc; const ex = tgt.x + (hit ? 0 : (Math.random() - .5) * 1.5), ez = tgt.z + (hit ? 0 : (Math.random() - .5) * 1.5);
        tracer(gx, gy, gz, ex, tgt.cy, ez, weapon.tr); flash(gx, gy, gz, weapon.col);
        if (hit) { tgt.hp -= 1 / DIFF().hp; tgt.alert = 5; hitMk = .14; tgt.flinch = .12; if (tgt.bs == null) tgt.bs = tgt.c.o.scale.x; audio.play('hit'); vfx.machineHit(new THREE.Vector3(tgt.x + (player.x - tgt.x) * .05, tgt.cy, tgt.z + (player.z - tgt.z) * .05), new THREE.Vector3(player.x - tgt.x, .3, player.z - tgt.z), { joint: Math.random() < .3 }); if (tgt.hp <= 0) killEnemy(tgt); else if (tgt.hitT <= 0) { tgt.hitT = .45; tgt.c.play('Hit', true); tgt.c.once = true; } }
      } }
    }
    noHurtT += dt; if (assist && !player.dead && noHurtT > 6 && player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + dt * .3);
    updHud();
    // enemies
    for (const e of enemies) {
      if (e.missionDroneIndex != null && missionState.drones[e.missionDroneIndex]) { e.c.o.visible = false; if (e.ind) e.ind.visible = false; continue; }
      if (!((hostile && (mIdx !== 7 || e.missionUnitIndex != null)) || (drones && e.kind === 'drone' && (mIdx !== 5 || e.missionDroneIndex != null)))) { e.c.o.visible = false; if (e.ind) e.ind.visible = false; continue; }
      const dpx = player.x - e.x, dpz = player.z - e.z, dp = Math.hypot(dpx, dpz);
      if (dp > 110) { e.c.o.visible = false; if (e.ind) e.ind.visible = false; continue; }
      if (e.dead) { if (e.ind) e.ind.visible = false; e.deadT += dt; if (e.c.tick) e.c.tick(dt, e, 0); e.c.o.visible = e.deadT < 9; if (e.deadT > 3) e.c.o.position.y -= dt * .35; if (e.deadT > 20 && !e.disabled) spawnAt(e); continue; }
      e.c.o.visible = true; e.losT = (e.losT || 0) - dt; if (e.losT <= 0) { e.losT = .25 + Math.random() * .1; e.los = dp < 40 && los(e.x, e.z, player.x, player.z); }
      if (e.alert <= 0) { if (e.los && dp < 30 && !player.dead) e.sus += dt * (e.kind === 'drone' ? 1.6 : e.kind === 'robot' ? .7 : 1); else e.sus = Math.max(0, e.sus - dt * .5); if (e.sus >= 1) { e.alert = 4; e.sus = 0; } }
      else { if (e.los && dp < 30 && !player.dead) e.alert = 4; e.alert -= dt; }
      if (e.ind) { const sh = e.alert > 0 || e.sus > .05; e.ind.visible = sh; if (sh) { e.ind.material.map = e.alert > 0 ? eTex : qTex; e.ind.material.needsUpdate = false; e.ind.position.set(e.x, e.cy + 1.3, e.z); e.ind.scale.setScalar(Math.max(.8, Math.min(2.6, dp * .09))); } } if (e.hitT > 0) e.hitT -= dt; if (e.shootT > 0) e.shootT -= dt; if (e.c.eyeM) e.c.eyeM.color.setHex(e.aimT != null ? 0xff2a2a : e.alert > 0 ? 0xff2bd6 : e.sus > .05 ? 0xffb020 : 0x35e0ff);
      let dx = 0, dz = 0, sp = 0;
      if (e.hitT > 0) { /* flinch */ }
      else if (e.alert > 0 && !player.dead) {
        const tf = Math.atan2(dpx, dpz); let d = tf - e.face; d = Math.atan2(Math.sin(d), Math.cos(d)); e.face += d * (1 - Math.exp(-dt / .1));
        if (dp > e.hold || !e.los) { sp = dp > 22 ? e.run : e.run * .7; dx = dpx / dp; dz = dpz / dp; }
        else { e.fireT -= dt; if (e.fireT <= 0 && dp > e.range) e.aimT = null; if (e.fireT <= 0 && dp <= e.range && e.aimT == null) e.aimT = e.dmg >= 2 ? 1 : .6; if (e.aimT != null) { const pa = e.aimT; e.aimT -= dt; const [tx0, ty0, tz0] = gunPos(e.c); if (Math.floor(pa * 7) !== Math.floor(e.aimT * 7)) flash(tx0, ty0, tz0, 0xff2a2a); } if (e.fireT <= 0 && dp <= e.range && e.aimT != null && e.aimT <= 0) { e.aimT = null; e.fireT = e.cool[0] + Math.random() * e.cool[1]; audio.play('shot'); e.shootT = .3; const [gx, gy, gz] = gunPos(e.c); const hit = Math.random() < .62; tracer(gx, gy, gz, player.x + (hit ? 0 : (Math.random() - .5) * 2), 1.2, player.z + (hit ? 0 : (Math.random() - .5) * 2), 1); flash(gx, gy, gz, 0xff5a3a); if (hit) hurtPlayer(e.dmg); } }
      } else {
        if (e.wait > 0) e.wait -= dt;
        else { if (!e.tx && !e.tz) { const nv = Math.abs(((e.x / PITCH) + NB / 2) % 1 - 0) < .08 || Math.abs((((e.x / PITCH) + NB / 2) % 1 + 1) % 1) < .08 || Math.abs((((e.x / PITCH) + NB / 2) % 1 + 1) % 1) > .92; const L = (10 + Math.random() * 20) * (Math.random() > .5 ? 1 : -1); const clampH = v => Math.max(-HALF + 8, Math.min(HALF - 8, v)); if (nv) { e.tx = e.x; e.tz = clampH(e.z + L); } else { e.tx = clampH(e.x + L); e.tz = e.z; } }
          const ddx = e.tx - e.x, ddz = e.tz - e.z, dd = Math.hypot(ddx, ddz); if (dd < 1) { e.tx = e.tz = 0; e.wait = 1 + Math.random() * 3; } else { dx = ddx / dd; dz = ddz / dd; sp = e.pat; e.face += (() => { const tf = Math.atan2(dx, dz); let d = tf - e.face; d = Math.atan2(Math.sin(d), Math.cos(d)); return d * (1 - Math.exp(-dt / .1)); })(); } }
      }
      if (sp > 0) {
        if (e.dodge > 0) { e.dodge -= dt; const px = -dz * e.dsd, pz = dx * e.dsd; dx = dx * .3 + px; dz = dz * .3 + pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
        let nx = e.x + dx * sp * dt, nz = e.z + dz * sp * dt; [nx, nz] = collide(nx, nz, .5); nx = Math.max(-HALF, Math.min(HALF, nx)); nz = Math.max(-HALF, Math.min(HALF, nz));
        const mv = Math.hypot(nx - e.x, nz - e.z); if (mv < sp * dt * .35) { e.stuck += dt; if (e.stuck > .5) { e.stuck = 0; e.dodge = .9; e.dsd = Math.random() > .5 ? 1 : -1; if (e.alert <= 0) e.tx = e.tz = 0; } } else e.stuck = 0;
        e.x = nx; e.z = nz;
      }
      e.c.o.position.set(e.x, groundY(e.x, e.z), e.z); e.c.o.rotation.y = e.face; if (e.c.tick) e.c.tick(dt, e, sp);
      if (e.hitT <= 0) e.c.play(e.shootT > 0 ? 'Shoot' : sp > 3.5 ? 'Running' : sp > .3 ? 'Walking' : 'Idle');
    }
    // fx
    for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.m.visible = false; }
    for (const f of flashes) if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.sp.visible = false; }
    for (const p of puffs) if (p.life > 0) { p.life -= dt; p.vy -= 9 * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; if (p.life <= 0 || p.m.position.y < .05) { p.life = 0; p.m.visible = false; } }
    for (const k of pickups) { if (!k.respawn && k.type !== 'mission-cell' && k.on) { k.age = (k.age||0) + dt; if (k.age > 60) { scene.remove(k.g); k.on = false; k.t = 1e9; } } if (!k.on) { k.t -= dt; if (k.respawn && k.t <= 0) { k.on = true; k.g.visible = true; } continue; } k.g.rotation.y += dt * 2; k.g.position.y = 1.1 + Math.sin(time * 2 + k.x) * .12; if (!player.dead && (k.type !== 'mission-cell' || mIdx === 4) && Math.hypot(k.x - player.x, k.z - player.z) < 1.6 && (k.type === 'cell' || k.type === 'mission-cell' || player.hp < player.maxHp)) { if (k.type === 'cell') { player.cells++; banner('خلية طاقة ' + player.cells); } else if (k.type === 'mission-cell') { missionState = advanceSignalState(missionState, { type: 'collect-part', index: k.missionPartIndex }); if (!missionState.firstPartDialogueShown) { missionState = advanceSignalState(missionState, { type: 'first-part-dialogue' }); startDialogue(PART_DIALOGUE); } banner('قطعة البرج ' + missionState.parts.filter(Boolean).length + '/3'); doSave(false); } else player.hp = Math.min(player.maxHp, player.hp + 8); audio.play('pickup'); k.on = false; k.g.visible = false; k.t = 40; if (!k.respawn) { if (k.type !== 'mission-cell') scene.remove(k.g); k.t = 1e9; } } }
  };

  // ---------- landmark: comms tower in the centre plaza ----------
  const TOWER = { x: 0, z: 12 }; let towerLight = null;
  { const tm = metal(0x6a7078); const tx = bc(2) + 9, tz = bc(2) + 9; const g = new THREE.Group();
    const tg = []; const post = (x, z) => { const q = new THREE.BoxGeometry(.35, 52, .35); q.translate(x, 26, z); tg.push(q); };
    post(-1.4, -1.4); post(1.4, -1.4); post(-1.4, 1.4); post(1.4, 1.4);
    for (let y = 4; y < 50; y += 6) for (const [w, d, x, z] of [[3, .16, 0, -1.4], [3, .16, 0, 1.4], [.16, 3, -1.4, 0], [.16, 3, 1.4, 0]]) { const q = new THREE.BoxGeometry(w, .16, d); q.translate(x, y, z); tg.push(q); }
    { const tw = new THREE.Mesh(BGU.mergeGeometries(tg.map(q => q.toNonIndexed ? q : q)), tm); tw.castShadow = false; g.add(tw); }
    towerLight = new THREE.Mesh(new THREE.SphereGeometry(.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3020, fog: false })); towerLight.position.y = 53; g.add(towerLight);
    g.position.set(tx, 0, tz); scene.add(g); colliders.push({ x0: tx - 2, x1: tx + 2, z0: tz - 2, z1: tz + 2, h: 50 }); TOWER.x = tx - 6; TOWER.z = tz - 6; }
  // ---------- story locations and playable opening set pieces ----------
  const OPENING_LOCATIONS = {
    home: { x: startX + 5.6, z: startZ },
    gate: { x: startX + 5.6, z: startZ - 27 },
    plaza: { x: 0, z: 0 },
    signal: { x: 15, z: 10 },
    transit: { x: streetC(2), z: streetC(3) },
    helix: { x: streetC(2), z: streetC(1) },
  };
  const storyMat = (color, emissive = 0x000000, roughness = .7, metalness = .05) => new THREE.MeshStandardMaterial({ color, emissive, roughness, metalness });
  const storyBox = (parent, w, h, d, x, y, z, material) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const makeStoryHuman = ({ child = false, clothes = 0x3b7187, hair = 0x171310 } = {}) => {
    const root = new THREE.Group(), k = child ? .72 : 1, skin = storyMat(0xc89a78), cloth = storyMat(clothes), dark = storyMat(0x25242a), hairM = storyMat(hair);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.2 * k, .42 * k, 3, 6), cloth); torso.position.y = .88 * k; torso.castShadow = true; root.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.2 * k, 10, 8), skin); head.position.y = 1.42 * k; head.castShadow = true; root.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.205 * k, 10, 6, 0, Math.PI * 2, 0, Math.PI * .58), hairM); cap.position.y = 1.48 * k; root.add(cap);
    const legs = [], arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(side * .09 * k, .59 * k, 0); const lm = new THREE.Mesh(new THREE.CapsuleGeometry(.075 * k, .35 * k, 2, 5), dark); lm.position.y = -.22 * k; lm.castShadow = true; leg.add(lm); root.add(leg); legs.push(leg);
      const arm = new THREE.Group(); arm.position.set(side * .24 * k, 1.05 * k, 0); const am = new THREE.Mesh(new THREE.CapsuleGeometry(.06 * k, .28 * k, 2, 5), cloth); am.position.y = -.17 * k; am.castShadow = true; arm.add(am); root.add(arm); arms.push(arm);
    }
    const face = new THREE.Mesh(new THREE.BoxGeometry(.11 * k, .025 * k, .025 * k), storyMat(0x1b2028)); face.position.set(0, 1.4 * k, .185 * k); root.add(face);
    return { root, tick(time, walking) { const swing = walking ? Math.sin(time * 8) * .38 : 0; legs[0].rotation.x = swing; legs[1].rotation.x = -swing; arms[0].rotation.x = -swing * .6; arms[1].rotation.x = swing * .6; } };
  };

  // NC_HOME_01 -> NC_PLAZA_01: the gate is a real, single-interaction obstacle in M01.
  const gate = new THREE.Group(); gate.position.set(OPENING_LOCATIONS.gate.x, CURB, OPENING_LOCATIONS.gate.z); scene.add(gate);
  const gateDark = storyMat(0x29343d, 0x101820, .38, .4), gateGlow = new THREE.MeshBasicMaterial({ color: 0x54d6d1 });
  for (const side of [-1, 1]) { storyBox(gate, .32, 3.4, .32, side * 8.6, 1.7, 0, gateDark); storyBox(gate, .6, .28, .5, side * 8.6, 3.55, 0, gateGlow); }
  const gateLeaf = new THREE.Group(); gateLeaf.position.set(-8.6, 0, 0); gate.add(gateLeaf);
  storyBox(gateLeaf, 17.2, .18, .18, 8.6, 2.1, 0, gateDark);
  storyBox(gateLeaf, 17.2, .18, .18, 8.6, .5, 0, gateDark);
  for (let i = 0; i <= 12; i++) storyBox(gateLeaf, .12, 1.55, .12, .5 + i * 1.4, 1.3, 0, gateDark);
  const gateCollider = { x0: OPENING_LOCATIONS.gate.x - 9.2, x1: OPENING_LOCATIONS.gate.x + 9.2, z0: OPENING_LOCATIONS.gate.z - .35, z1: OPENING_LOCATIONS.gate.z + .35, h: 3.5 };
  colliders.push(gateCollider);
  let gateCollisionActive = true;
  const setGateOpen = open => {
    openingState = advanceOpeningState(openingState, { type: open ? 'open-gate' : 'reset-gate' });
    const isOpen = open && openingState.gateOpened;
    gateLeaf.rotation.y = isOpen ? -Math.PI * .48 : 0;
    if (isOpen && gateCollisionActive) { const i = colliders.indexOf(gateCollider); if (i >= 0) colliders.splice(i, 1); gateCollisionActive = false; }
    if (!isOpen && !gateCollisionActive) { colliders.push(gateCollider); gateCollisionActive = true; }
  };

  // NC_SIGNAL_01: these props are custom procedural geometry, not third-party character assets.
  const signalRoot = new THREE.Group(); signalRoot.position.set(OPENING_LOCATIONS.signal.x, CURB, OPENING_LOCATIONS.signal.z); scene.add(signalRoot);
  const signalDark = storyMat(0x202a33, 0x050b12, .42, .35), signalLamp = new THREE.MeshBasicMaterial({ color: 0xff5b54 });
  storyBox(signalRoot, .45, 1.7, .35, 0, .85, 0, signalDark);
  storyBox(signalRoot, 1.15, .95, .34, 0, 2.15, 0, signalDark);
  const signalRed = storyBox(signalRoot, .68, .12, .08, 0, 2.42, .2, signalLamp);
  const signalGreen = storyBox(signalRoot, .68, .12, .08, 0, 2.16, .2, new THREE.MeshBasicMaterial({ color: 0x35e08a })); signalGreen.visible = false;
  const signalRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.28, 32), new THREE.MeshBasicMaterial({ color: 0x4ad8ff, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false })); signalRing.rotation.x = -Math.PI / 2; signalRing.position.set(OPENING_LOCATIONS.signal.x, .08, OPENING_LOCATIONS.signal.z); scene.add(signalRing);
  const fuse = new THREE.Group();
  const fuseM = new THREE.MeshStandardMaterial({ color: 0x46e0b0, emissive: 0x17674d, metalness: .35, roughness: .35 });
  storyBox(fuse, .72, .18, .18, 0, 0, 0, fuseM); storyBox(fuse, .18, .48, .18, 0, 0, 0, fuseM); fuse.position.set(OPENING_LOCATIONS.signal.x + 3.1, .8, OPENING_LOCATIONS.signal.z + 1.8); scene.add(fuse); fuse.visible = false;

  // NC_TRANSIT_01 -> HELIX_LOBBY_01. The lobby, consoles and people are lightweight in-game set pieces.
  const helix = new THREE.Group(); helix.position.set(OPENING_LOCATIONS.helix.x, 0, OPENING_LOCATIONS.helix.z); scene.add(helix);
  const helixFloor = storyMat(0x26323b, 0x0b1820, .55, .25), helixWall = storyMat(0x45525c, 0x0e202b, .46, .35), helixLight = new THREE.MeshBasicMaterial({ color: 0x40cce0 });
  storyBox(helix, 18, .22, 14, 0, .11, 0, helixFloor);
  storyBox(helix, 18, 4.2, .45, 0, 2.1, -6.8, helixWall);
  storyBox(helix, 6.8, 3.4, .18, 0, 3.8, -6.52, helixLight);
  storyBox(helix, 8.2, .24, .22, 0, 5.65, -6.45, helixLight);
  const helixCanvas = document.createElement('canvas'); helixCanvas.width = 512; helixCanvas.height = 128;
  { const g = helixCanvas.getContext('2d'); g.fillStyle = '#08141b'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#41d2e2'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118); g.fillStyle = '#d9f6ff'; g.font = 'bold 52px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HELIX CORE', 256, 64); }
  const helixSign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(helixCanvas), side: THREE.DoubleSide })); helixSign.position.set(0, 6.7, -6.35); helix.add(helixSign);
  const devices = [-3, 3].map((x, i) => {
    const pedestal = new THREE.Group(); pedestal.position.set(x, CURB, 2); scene.add(pedestal);
    storyBox(pedestal, 1.3, .95, .8, 0, .48, 0, signalDark);
    const screen = storyBox(pedestal, .95, .62, .07, 0, 1.12, .42, new THREE.MeshBasicMaterial({ color: i ? 0x8a6cff : 0x35d7d0 }));
    const marker = new THREE.Mesh(new THREE.RingGeometry(.75, .95, 28), new THREE.MeshBasicMaterial({ color: i ? 0x8a6cff : 0x35d7d0, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false })); marker.rotation.x = -Math.PI / 2; marker.position.set(x, .1, 2); scene.add(marker);
    return { x: OPENING_LOCATIONS.helix.x + x, z: OPENING_LOCATIONS.helix.z + 2, root: pedestal, screen, marker };
  });
  const helixRoutePoints = [OPENING_LOCATIONS.signal, OPENING_LOCATIONS.transit, OPENING_LOCATIONS.helix].map(p => new THREE.Vector3(p.x, .32, p.z));
  const helixRoute = new THREE.Line(new THREE.BufferGeometry().setFromPoints(helixRoutePoints), new THREE.LineBasicMaterial({ color: 0x4ad8ff, transparent: true, opacity: .68, depthWrite: false })); helixRoute.visible = false; scene.add(helixRoute);

  const nora = makeStoryHuman({ child: true, clothes: 0x9b644f, hair: 0x201812 }); scene.add(nora.root);
  const leila = makeStoryHuman({ child: false, clothes: 0x247e85, hair: 0x1c1715 }); scene.add(leila.root); leila.root.position.set(OPENING_LOCATIONS.helix.x, CURB, OPENING_LOCATIONS.helix.z + 4.9); leila.root.rotation.y = Math.PI;
  const unit042 = mkRobot(.58, 0); unit042.eyeM.color.setHex(0x3ad6ee); scene.add(unit042.o);
  const platform042 = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.4, .28, 20), storyMat(0x66717b, 0x10202a, .38, .4)); platform042.position.set(OPENING_LOCATIONS.helix.x, CURB + .14, OPENING_LOCATIONS.helix.z - 1.8); scene.add(platform042);

  // ---------- missions ----------
  const BANK = { x: streetC(3), z: streetC(1) }; 
  { const g = new THREE.Group(); const sc = document.createElement('canvas'); sc.width = 512; sc.height = 128; const x = sc.getContext('2d'); x.fillStyle = '#10161e'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#ffb020'; x.lineWidth = 6; x.strokeRect(4, 4, 504, 120); x.fillStyle = '#ffb020'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.fillText('QUANTUM BANK', 256, 62); x.font = '28px sans-serif'; x.fillStyle = '#9fb4c8'; x.fillText('FINANCIAL DISTRICT', 256, 104);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), side: THREE.DoubleSide })); board.position.set(0, 6, 0); g.add(board);
    for (const sx of [-4.2, 4.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.3, 7, .3), new THREE.MeshStandardMaterial({ color: 0x2a2f36 })); p.position.set(sx, 3.5, 0); g.add(p); }
    g.position.set(BANK.x, 0, BANK.z - 6); scene.add(g);
    const cm = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x401800 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(.28, .7, 8), cm); c.position.set(BANK.x + Math.cos(a) * 3.2, .35, BANK.z + Math.sin(a) * 3.2); scene.add(c); }
    const ringM = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 32), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false })); ringM.rotation.x = -Math.PI / 2; ringM.position.set(BANK.x, .06, BANK.z); scene.add(ringM); }
  const campaignWorld = createCampaignWorld(THREE, scene);
  let scanned = false;
  let openingState = createOpeningState();
  let missionState = createSignalState();
  let novaState = createNovaFollowupState();
  let campaignRuntime = createCampaignRuntimeState();
  const MISSIONS = [
    { id: 'M01', t: 'يوم عادي في نوفا', d: 'امشي مع نورا للساحة.', type: 'noraFollow' },
    { id: 'M02', t: 'وحدة 042', d: 'امسح صندوق الإشارة وساعد 042.', type: 'signalRepair' },
    { id: 'M03', t: 'زيارة هيلكس', d: 'وصل ليلى في Helix Core.', type: 'helixVisit' },
    { id: 'M04', t: 'Lost Signal', d: 'اوصل لبرج الاتصالات.', type: 'reach', get x() { return TOWER.x; }, get z() { return TOWER.z; }, r: 7 },
    { id: 'M05', t: 'قطع ناقصة', d: 'اجمع 3 بطاريات وقطع إلكترونية.', type: 'collect', n: 3, ok: 'لقيت Pulse Pistol. التصويب تلقائي' },
    { id: 'M06', t: 'Security Drone', d: 'عطّل أو اهزم مسيّرتين.', type: 'kill', n: 2, drones: true },
    { id: 'M07', t: 'شغّل الإرسال', d: 'وصل الدائرة من الشمال لليمين.', type: 'hack', get x() { return TOWER.x; }, get z() { return TOWER.z; }, r: 6 },
    { id: 'M08', t: 'آلات AEGIS', d: 'اهزم 6 وحدات AEGIS.', type: 'kill', n: 6 },
    { id: 'M09', t: 'Financial District', d: 'وصل Quantum Bank وخد السجل الاحتياطي.', type: 'bank', get x() { return BANK.x; }, get z() { return BANK.z; }, r: 9 },
    ...Object.values(campaignObjectiveDefinitions).map(m => ({ id: m.id, t: m.title, d: m.goal || 'نفّذ الهدف التالي.', type: 'campaign' })),
  ];
  // circuit puzzle: rotate tiles to connect the signal from the left to the right
  let puzzleOn = false, puzzleSolved = false;
  const hackBtn = document.createElement('button'); hackBtn.textContent = 'صلّح الدايرة'; hackBtn.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:70px;padding:10px 20px;font-size:15px;font-weight:700;border-radius:10px;border:2px solid #ffd02a;background:rgba(40,30,0,.7);color:#ffe9a0;display:none'; ui.appendChild(hackBtn);
  const pz = document.createElement('div'); pz.style.cssText = 'z-index:20;position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:8px;background:rgba(4,10,20,.82)'; ui.appendChild(pz);
  pz.innerHTML = '<div style="font-size:15px;font-weight:700">وصّل الإشارة من الشمال لليمين. دوس على المربع عشان تلفّه</div><div class="g" style="display:grid;grid-template-columns:repeat(3,64px);gap:4px;direction:ltr"></div><button class="x" style="margin-top:6px;padding:6px 18px;border-radius:8px;border:1px solid #8cf;background:#123;color:#eaf2ff">إلغاء</button>';
  const BASE = [['I','L','I'],['L','I','L'],['I','L','I']]; // base kinds, solution path: (0,0) (0,1) (1,1) (2,1) (2,2)
  const SOL = { '0,0': 0, '0,1': 2, '1,1': 1, '2,1': 0, '2,2': 0 }; // rotation that solves: I base {1,3}, L base {0,1}
  let rot = []; const conns = (k, r) => (k === 'I' ? [1, 3] : [0, 1]).map(d => (d + r) % 4);
  const checkP = () => { let r = 0, c = 0, side = 3; for (let n = 0; n < 12; n++) { const cn = conns(BASE[r][c], rot[r][c]); if (!cn.includes(side)) return false; const ex = cn[0] === side ? cn[1] : cn[0]; if (r === 2 && c === 2 && ex === 1) return true; r += [-1, 0, 1, 0][ex]; c += [0, 1, 0, -1][ex]; if (r < 0 || r > 2 || c < 0 || c > 2) return false; side = (ex + 2) % 4; } return false; };
  const drawTile = (cv, k, r, ok) => { const g = cv.getContext('2d'); g.clearRect(0, 0, 64, 64); g.fillStyle = ok ? '#103a2a' : '#0e1c2c'; g.fillRect(0, 0, 64, 64); g.strokeStyle = ok ? '#35e08a' : '#4ad8ff'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (const d of conns(k, r)) { g.moveTo(32, 32); g.lineTo(32 + [0, 32, 0, -32][d], 32 + [-32, 0, 32, 0][d]); } g.stroke(); };
  const newPuzzle = () => { do { rot = BASE.map((row, r) => row.map((k, c) => (Math.random() * 4) | 0)); } while (checkP()); const gr = pz.querySelector('.g'); gr.innerHTML = ''; BASE.forEach((row, r) => row.forEach((k, c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; cv.style.cssText = 'border:1px solid #4ad8ff;border-radius:6px;touch-action:none'; drawTile(cv, k, rot[r][c], false); cv.addEventListener('click', () => { rot[r][c] = (rot[r][c] + 1) % 4; audio.play('ui'); drawTile(cv, k, rot[r][c], false); if (checkP()) { puzzleSolved = true; novaState = advanceNovaFollowupState(novaState, { type: 'power-tower' }); doSave(false); for (const cc of gr.children) cc.style.borderColor = '#35e08a'; setTimeout(() => { pz.style.display = 'none'; puzzleOn = false; startDialogue(M07_DIALOGUE, () => { novaState = advanceNovaFollowupState(novaState, { type: 'play-m07-dialogue' }); doSave(false); }); }, 700); } }); gr.appendChild(cv); })); };
  on('click', hackBtn, () => { puzzleOn = true; puzzleSolved = false; newPuzzle(); pz.style.display = 'flex'; hackBtn.style.display = 'none'; audio.play('ui'); });
  on('click', pz.querySelector('.x'), () => { pz.style.display = 'none'; puzzleOn = false; });
  let mIdx = 0, mKills0 = 0, mTarget = null, mDone = false, novaWavePlaced = -1;
  const objEl = document.createElement('div'); objEl.style.cssText = 'position:absolute;top:54px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:5px 12px;background:rgba(8,14,24,.55);border:1px solid rgba(140,200,255,.35);border-radius:8px;font-size:13px;pointer-events:none;max-width:92%;white-space:normal;text-align:center;text-shadow:0 1px 3px #000'; ui.appendChild(objEl);
  const arrow = document.createElement('div'); arrow.textContent = '▲'; arrow.style.cssText = 'color:#ffd02a;font-size:16px;transition:none'; objEl.appendChild(arrow);
  const objTxt = document.createElement('div'); objEl.appendChild(objTxt);
  const banEl = document.createElement('div'); banEl.style.cssText = 'position:absolute;top:28%;left:0;right:0;text-align:center;font-size:20px;font-weight:700;text-shadow:0 2px 8px #000;pointer-events:none;opacity:0;transition:opacity .4s'; ui.appendChild(banEl);
  let banT = 0; const banner = t => { banEl.textContent = t; banEl.style.opacity = 1; banT = 2.6; };
  const dialogueEl = document.createElement('div'); dialogueEl.style.cssText = 'position:absolute;left:8%;right:8%;bottom:calc(15px + env(safe-area-inset-bottom,0px));z-index:45;min-height:72px;box-sizing:border-box;padding:12px 16px;border:1px solid rgba(102,210,225,.55);border-radius:12px;background:rgba(4,10,17,.9);box-shadow:0 8px 30px #0009;text-align:center;direction:rtl;pointer-events:none;display:none';
  const dialogueSpeaker = document.createElement('b'); dialogueSpeaker.style.cssText = 'display:block;color:#62d6d0;font-size:13px;margin-bottom:4px';
  const dialogueText = document.createElement('div'); dialogueText.style.cssText = 'font-size:16px;font-weight:650;line-height:1.6;color:#f2f7ff'; dialogueEl.append(dialogueSpeaker, dialogueText); ui.appendChild(dialogueEl);
  let dialogueOn = false, dialogueLines = [], dialogueIndex = 0, dialogueTimer = 0, dialogueDone = null;
  const startDialogue = (lines, done = null) => { if (!Array.isArray(lines) || !lines.length) { done && done(); return; } dialogueLines = lines; dialogueIndex = 0; dialogueTimer = 2.8; dialogueDone = done; dialogueOn = true; dialogueEl.style.display = ''; const line = dialogueLines[0]; dialogueSpeaker.textContent = line.speaker || ''; dialogueText.textContent = line.text || ''; };
  const tickDialogue = dt => { if (!dialogueOn) return; dialogueTimer -= dt; if (dialogueTimer > 0) return; dialogueIndex++; if (dialogueIndex >= dialogueLines.length) { dialogueOn = false; dialogueEl.style.display = 'none'; const done = dialogueDone; dialogueLines = []; dialogueDone = null; if (done) done(); return; } const line = dialogueLines[dialogueIndex]; dialogueSpeaker.textContent = line.speaker || ''; dialogueText.textContent = line.text || ''; dialogueTimer = 2.8; };
  const OPENING_DIALOGUE = [
    [ { speaker: 'نورا', text: 'بابا، لو اتأخرنا الترام هيمشي؟' }, { speaker: 'إيثان', text: 'هنلحقه. امشي جنبي.' }, { speaker: 'نورا', text: '042 جاي معانا؟' }, { speaker: 'إيثان', text: 'هو اللي هيصلح الإشارة.' } ],
    [ { speaker: 'نورا', text: 'هو فاهم أنا برسم إيه؟' }, { speaker: 'إيثان', text: 'بيحفظ اللي قدامه. ده مش معناه إنه فاهم.' }, { speaker: '042', text: '[042: تم حفظ الصورة]' }, { speaker: 'نورا', text: 'طب ليه حفظها؟' }, { speaker: 'إيثان', text: 'مش عارف.' } ],
    [ { speaker: 'ليلى', text: 'محتاجة عين مهندس، مش تصريح مدير.' }, { speaker: 'إيثان', text: 'وريني الجهاز.' }, { speaker: 'ليلى', text: 'الإشارة بترد على AEGIS.' } ],
  ];
  const TOWER_DIALOGUE = [ { speaker: 'ليلى', text: 'البرج قريب. الإشارة بتختفي كل ما تقرب.' }, { speaker: 'إيثان', text: 'يبقى مصدرها جوه.' } ];
  const PART_DIALOGUE = [ { speaker: 'إيثان', text: 'دي تكفي لإعادة تشغيل وحدة واحدة.' }, { speaker: 'ليلى', text: 'هات التلاتة. البرج محتاج طاقة مستقرة.' } ];
  const DRONE_DIALOGUE = [ { speaker: 'ليلى', text: 'المسح قريب ممكن يعطلها.' }, { speaker: 'إيثان', text: 'ولو قربت زيادة؟' }, { speaker: 'ليلى', text: 'هتضربك. القرار ليك.' } ];
  const C02_DIALOGUE = [ { speaker: 'ليلى', text: 'وصلتني طبقة نصية من الإشارة.' }, { speaker: 'إيثان', text: 'اقريها.' }, { speaker: 'ليلى', text: 'WE ARRIVE IN 173 DAYS.' }, { speaker: 'سلمى · لاسلكي', text: '173 يوم لإيه؟' }, { speaker: 'ليلى', text: 'مش عارفة. بس الإشارة خرجت من النظام.' }, { speaker: 'إيثان', text: 'يبقى نلاقيها قبل ما تلاقينا.' } ];
  const M08_DIALOGUE = [ { speaker: 'إيثان', text: 'الوحدات دي كانت بتأمن البرج.' }, { speaker: 'ليلى', text: 'حد غير أمرها.' }, { speaker: 'إيثان', text: 'إحنا هنوقفها من غير ما نمسح نواتها.' } ];
  const BANK_DIALOGUE = [ { speaker: 'سلمى · لاسلكي', text: 'الحي بدأ يختفي من الخريطة.' }, { speaker: 'إيثان', text: 'أنا عند البنك. هجيب سجل محلي.' }, { speaker: 'سلمى · لاسلكي', text: 'خد السجل واطلع. محدش يغامر لوحده.' } ];
  const M07_DIALOGUE = [ { speaker: '042', text: '[042: مسار الطاقة جاهز]' }, { speaker: 'ليلى', text: 'دلوقتي أقدر أقرأ آخر جزء.' } ];
  const BANK_EXIT_DIALOGUE = [ { speaker: 'إيثان', text: 'السجل معايا. راجع للشارع.' }, { speaker: 'سلمى · لاسلكي', text: 'استلمتك. نتحرك للفصل التالت.' } ];
  const C01_DIALOGUE = [
    { speaker: 'ليلى', text: 'إيثان، تعالى شوف الإشارة دي.' }, { speaker: 'إيثان', text: 'تشويش؟' },
    { speaker: 'ليلى', text: 'لا. النمط بيرد على شبكة AEGIS.' }, { speaker: 'إيثان', text: 'اقطعيه.' },
    { speaker: 'ليلى', text: 'بحاول. هو سبقني.' }, { speaker: 'ڤوس', text: 'محدش يفصل أي حاجة. اقفلوا الغرفة.' },
    { speaker: 'إيثان', text: 'إنت سامع نفسك؟' }, { speaker: 'ڤوس', text: 'أنا سامع أول اتصال في تاريخنا.' },
    { speaker: '042', text: '173 DAYS' },
  ];
  const briefOpeningMission = index => {
    if (index < 0 || index >= OPENING_DIALOGUE.length || openingState.briefingsShown[index]) return false;
    openingState = advanceOpeningState(openingState, { type: 'briefing', index });
    doSave(false); startDialogue(OPENING_DIALOGUE[index]); return true;
  };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd02a, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.visible = false; scene.add(beam);
  const campaignWorldProgress = () => { const id = campaignRuntime.currentMission; const rec = campaignRuntime.missions[id]; return rec ? { ...(rec.progress || {}), ...(rec.flags || {}) } : {}; };
  const setCampaignWorld = () => { const id = campaignRuntime.currentMission; campaignWorld.setMission(Number(id?.slice(1)) >= 10 && Number(id?.slice(1)) <= 15 ? id : '', campaignWorldProgress()); };
  const setMission = i => { const previous = mIdx; mIdx = i; mKills0 = player.kills; const m = MISSIONS[i]; for (const k of missionCellPickups) k.g.visible = i === 4 && k.on && !missionState.parts[k.missionPartIndex]; const opening = i < 3; nora.root.visible = i === 0; leila.root.visible = i === 2; unit042.o.visible = opening; helixRoute.visible = i === 2; signalRoot.visible = i === 1; for (const d of devices) d.marker.visible = i === 2; fuse.visible = i === 1 && openingState.signalScanned && !openingState.fuseCollected; nora.root.position.set(OPENING_LOCATIONS.home.x, CURB, OPENING_LOCATIONS.home.z - 3); unit042.o.position.set(i === 2 ? OPENING_LOCATIONS.helix.x : OPENING_LOCATIONS.signal.x + 1.5, CURB + .35, i === 2 ? OPENING_LOCATIONS.helix.z - 1.8 : OPENING_LOCATIONS.signal.z + 1.4); const blockGate = i === 0 && !openingState.gateOpened; const gi = colliders.indexOf(gateCollider); if (blockGate && gi < 0) colliders.push(gateCollider); if (!blockGate && gi >= 0) colliders.splice(gi, 1); gateLeaf.rotation.y = openingState.gateOpened ? -Math.PI * .48 : 0; if (mIdx === 7 && previous !== 7) novaWavePlaced = -1; if (mIdx === 5 && previous !== 5) { const targets = enemies.filter(e => e.missionDroneIndex != null); targets.filter(e => !missionState.drones[e.missionDroneIndex]).forEach((e, n) => { e.disabled = false; e.dead = false; e.hp = e.hp0; e.x = TOWER.x + (n ? 10 : -10); e.z = TOWER.z + 2; e.c.o.position.set(e.x, groundY(e.x, e.z), e.z); e.c.o.visible = true; }); } setCampaignWorld(); if (!m) { mDone = true; mTarget = null; beam.visible = false; objTxt.textContent = 'خلصت كل المهمات المتاحة. باقي المراحل قريب'; arrow.style.display = 'none'; return; } mDone = false; mTarget = (m.type === 'reach' || m.type === 'hack' || m.type === 'bank') ? { x: m.x, z: m.z } : null; if (mTarget) { beam.position.set(m.x, 30, m.z); beam.visible = true; } else beam.visible = false; };
  const interactBtn = document.createElement('button'); interactBtn.textContent = 'تفاعل'; interactBtn.style.cssText = 'position:absolute;right:18px;bottom:148px;min-width:76px;height:48px;border-radius:12px;border:2px solid #ffd02a;background:rgba(40,30,0,.78);color:#ffe9a0;font-size:15px;font-weight:700;display:none;touch-action:manipulation'; ui.appendChild(interactBtn);
  const campaignChoiceA = document.createElement('button'); campaignChoiceA.textContent = 'تحرير'; campaignChoiceA.style.cssText = interactBtn.style.cssText + ';right:106px;display:none'; ui.appendChild(campaignChoiceA);
  const campaignChoiceB = document.createElement('button'); campaignChoiceB.textContent = 'تحييد'; campaignChoiceB.style.cssText = interactBtn.style.cssText + ';right:194px;display:none'; ui.appendChild(campaignChoiceB);
  const campaignStep = () => { const m = getCampaignObjective(campaignRuntime.currentMission, campaignRuntime); return m?.steps.find(s => !s.complete) || null; };
  const advanceCampaign = (choice = null, target = null, amountOverride = null, pointId = null) => { const step = campaignStep(); if (!step) return; const amount = amountOverride ?? (step.type === 'defend' ? 5 : 1); campaignRuntime = advanceCampaignRuntime(campaignRuntime, { missionId: campaignRuntime.currentMission, type: step.type, target: target || step.id, amount, choice, pointId }); setCampaignWorld(); const next = Number(campaignRuntime.currentMission.slice(1)) - 1; if (next !== mIdx && next >= 9) setMission(next); doSave(false); if (choice) banner(choice === 'FREE' ? 'تم تحرير النواة' : choice === 'NEUTRALIZE' ? 'تم تحييد النواة' : 'تم تسجيل الاختيار'); else banner('تم تحديث هدف ' + campaignRuntime.currentMission); };
  const campaignInteract = () => { const id = campaignRuntime.currentMission, step = campaignStep(); if (!step) return; let p = campaignWorld.nearest(id, step.type, player.x, player.z, step.type === 'defend' ? 8 : 5); if (!p && id === 'M15' && step.id === 'civilians') { const i = campaignWorld.civilianMeshes.findIndex(g => g.visible && Math.hypot(g.position.x - player.x, g.position.z - player.z) < 7); if (i >= 0) p = { id: `civilian-${i}`, label: 'مدني' }; } if (!p) return; if (step.type === 'collect' && p.id === 'power-key') p.used = true; advanceCampaign(null, step.id, 1, p.id); };
  const chooseCampaign = choice => { if (mIdx >= 9) advanceCampaign(choice); };
  doInteract = () => { if (!interactTarget || dialogueOn || player.dead) return; if (mIdx >= 9) { campaignInteract(); return; } if (mIdx === 0) { openingState = advanceOpeningState(openingState, { type: 'open-gate' }); setMission(0); banner('انفتحت البوابة — اتبع نورا للساحة'); doSave(false); } else if (mIdx === 1 && openingState.signalScanned && !openingState.fuseCollected) { openingState = advanceOpeningState(openingState, { type: 'pick-fuse' }); fuse.visible = false; banner('التقطت المصهر. ارجع لصندوق الإشارة'); doSave(false); } else if (mIdx === 1 && openingState.fuseCollected) { openingState = advanceOpeningState(openingState, { type: 'install-fuse' }); signalRed.visible = false; signalGreen.visible = true; banner('تم إصلاح الإشارة'); doSave(false); } else if (mIdx === 2 && openingState.devicesScanned.every(Boolean)) { openingState = advanceOpeningState(openingState, { type: 'talk-leila' }); banner('ليلى: الإشارة بترد على AEGIS.'); doSave(false); } else if (mIdx === 8 && !novaState.bankRecordRecovered && Math.hypot(player.x - BANK.x, player.z - BANK.z) < 4) { novaState = advanceNovaFollowupState(novaState, { type: 'recover-bank-record' }); banner('تم استرجاع السجل الاحتياطي'); doSave(false); } };
  on('click', interactBtn, () => doInteract());
  const updMission = () => {
    objEl.style.visibility = puzzleOn ? 'hidden' : ''; { const wh = hostile, wd = drones; const active = activeNovaUnitIndices(novaState); armed = mIdx >= 5; drones = mIdx === 5; hostile = mIdx === 7; for (const e of enemies) if ((hostile && !wh && e.missionUnitIndex != null && active.includes(e.missionUnitIndex)) || (drones && !wd && e.kind === 'drone')) spawnAt(e); if (mIdx === 5 && !wd) enemies.filter(e => e.missionDroneIndex != null && !missionState.drones[e.missionDroneIndex]).forEach((e, n) => { e.disabled = false; e.x = TOWER.x + (n ? 10 : -10); e.z = TOWER.z + 2; e.c.o.position.set(e.x, groundY(e.x, e.z), e.z); }); const wave = novaState.unitsDown.slice(0, NOVA_WAVE_SIZE).every(Boolean) ? 1 : 0; if (mIdx === 7 && enemies.filter(e => e.missionUnitIndex != null).length === 6 && novaWavePlaced !== wave) { for (const e of enemies) if (active.includes(e.missionUnitIndex)) { const n = e.missionUnitIndex - wave * NOVA_WAVE_SIZE; const pos = wave === 0 ? [[TOWER.x - 10, TOWER.z], [TOWER.x, TOWER.z + 10], [TOWER.x + 10, TOWER.z]] : [[TOWER.x - 14, TOWER.z - 9], [TOWER.x, TOWER.z - 14], [TOWER.x + 14, TOWER.z - 9]]; e.disabled = false; e.dead = false; e.hp = e.hp0; e.x = pos[n][0]; e.z = pos[n][1]; e.c.o.position.set(e.x, groundY(e.x, e.z), e.z); e.c.o.visible = true; } novaWavePlaced = wave; } } const m = MISSIONS[mIdx]; if (!m) return; let prog = '', done = false, ax = null, az = null;
    if (m.type === 'noraFollow') { prog = Math.floor(openingState.followMeters) + '/25م'; ax = gateCollider.x; az = gateCollider.z; done = openingState.gateOpened && Math.hypot(player.x - OPENING_LOCATIONS.plaza.x, player.z - OPENING_LOCATIONS.plaza.z) < 8; }
    else if (m.type === 'signalRepair') { prog = openingState.signalScanned ? openingState.fuseCollected ? 'المصهر معك' : openingState.signalRestored ? 'تم الإصلاح' : 'التقط المصهر' : 'امسح الصندوق'; ax = OPENING_LOCATIONS.signal.x; az = OPENING_LOCATIONS.signal.z; done = openingState.signalRestored && openingState.drawingSaved; }
    else if (m.type === 'helixVisit') { prog = (openingState.transitReached ? 'وصلت للمسار' : 'اتبع المسار') + ' · ' + openingState.devicesScanned.filter(Boolean).length + '/2'; ax = openingState.transitReached ? OPENING_LOCATIONS.helix.x : OPENING_LOCATIONS.transit.x; az = openingState.transitReached ? OPENING_LOCATIONS.helix.z : OPENING_LOCATIONS.transit.z; done = isOpeningMissionComplete(2, openingState); }
    else if (m.type === 'hack') { const d = Math.hypot(m.x - player.x, m.z - player.z); prog = Math.round(d) + 'م'; ax = m.x; az = m.z; hackBtn.style.display = d < m.r && !puzzleOn && !novaState.towerPowered ? '' : 'none'; done = mIdx === 6 ? isNovaMissionComplete(mIdx, novaState) : puzzleSolved; }
    else if (m.type === 'reach') { const d = Math.hypot(m.x - player.x, m.z - player.z); prog = Math.round(d) + 'م'; done = mIdx === 3 ? isSignalMissionComplete(mIdx, missionState, { towerDistance: d }) : d < m.r; ax = m.x; az = m.z; if (mIdx === 3 && d < 24 && !missionState.towerBriefingShown && !dialogueOn) { missionState = advanceSignalState(missionState, { type: 'tower-briefing' }); doSave(false); startDialogue(TOWER_DIALOGUE); } }
    else if (m.type === 'bank') { const d = Math.hypot(m.x - player.x, m.z - player.z); if (novaState.bankRecordRecovered && !novaState.bankExitReached && d > 16) { novaState = advanceNovaFollowupState(novaState, { type: 'leave-bank' }); doSave(false); } prog = novaState.bankExitReached ? 'عدت للشارع' : novaState.bankRecordRecovered ? 'ارجع للشارع' : Math.round(d) + 'م · اقترب وتفاعل مع المحطة'; ax = novaState.bankRecordRecovered ? BANK.x + 20 : m.x; az = m.z; mTarget = novaState.bankRecordRecovered ? { x: ax, z: az } : { x: m.x, z: m.z }; done = isNovaMissionComplete(mIdx, novaState); }
    else if (m.type === 'collect') { const n = missionState.parts.filter(Boolean).length; prog = n + '/' + m.n; done = isSignalMissionComplete(mIdx, missionState); let bd = 1e9; for (const k of missionCellPickups) if (mIdx === 4 && k.on && !missionState.parts[k.missionPartIndex]) { const d = Math.hypot(k.x - player.x, k.z - player.z); if (d < bd) { bd = d; ax = k.x; az = k.z; } } mTarget = ax != null ? { x: ax, z: az } : null; }
    else if (m.type === 'campaign') { const objective = getCampaignObjective(m.id, campaignRuntime); const step = objective?.steps.find(s => !s.complete); const doneCount = objective ? objective.steps.filter(s => s.complete).length : 0; prog = objective ? doneCount + '/' + objective.steps.length : ''; done = !!objective?.completed; const near = step ? campaignWorld.nearest(m.id, step.type, player.x, player.z, step.type === 'defend' ? 8 : 5) : null; const civilianNear = step?.id === 'civilians' && campaignWorld.civilianMeshes.some(g => g.visible && Math.hypot(g.position.x - player.x, g.position.z - player.z) < 7); interactTarget = !done && (step?.type === 'choice' || !!near || civilianNear); mTarget = near ? { x: near.x, z: near.z } : null; campaignWorld.update(0, time, player, m.id, objective?.steps.find(s => s.id === 'civilians')?.progress || 0); if (step?.type === 'choice') { campaignChoiceA.style.display = ''; campaignChoiceB.style.display = ''; campaignChoiceA.textContent = step.choices?.[0] === 'FREE' ? 'تحرير' : step.choices?.[0] || 'اختيار 1'; campaignChoiceB.textContent = step.choices?.[1] === 'NEUTRALIZE' ? 'تحييد' : step.choices?.[1] || step.choices?.[0] || 'اختيار 2'; } else { campaignChoiceA.style.display = 'none'; campaignChoiceB.style.display = 'none'; } }
    else if (m.type === 'kill') { if (mIdx === 5) { const n = missionState.drones.filter(Boolean).length; prog = n + '/' + m.n; done = isSignalMissionComplete(mIdx, missionState); } else if (mIdx === 7) { const n = novaState.unitsDown.filter(Boolean).length; prog = n + '/' + m.n; done = isNovaMissionComplete(mIdx, novaState); } else { const n = player.kills - mKills0; prog = Math.min(n, m.n) + '/' + m.n; done = n >= m.n; } mTarget = null; }
    objTxt.innerHTML = '<b>' + m.t + '</b>: ' + m.d + ' <span style="opacity:.8">(' + prog + ')</span>';
    if (ax != null) { arrow.style.display = ''; const dx = ax - player.x, dz = az - player.z, f = [-Math.sin(yaw), -Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)]; arrow.style.transform = 'rotate(' + Math.atan2(dx * r[0] + dz * r[1], dx * f[0] + dz * f[1]) + 'rad)'; } else arrow.style.display = 'none';
    if (mIdx >= 9) { const step = campaignStep(); interactBtn.textContent = step?.type === 'defend' ? 'دافع' : step?.type === 'scan' ? 'امسح الهدف' : step?.type === 'collect' ? 'التقط' : step?.type === 'reach' ? 'تحقق' : 'تفاعل'; } else interactBtn.textContent = 'تفاعل';
    interactTarget = (mIdx >= 9 && !getCampaignObjective(campaignRuntime.currentMission, campaignRuntime)?.completed && interactTarget) || (mIdx === 8 && !novaState.bankRecordRecovered && Math.hypot(player.x - BANK.x, player.z - BANK.z) < 4) || (mIdx === 0 && openingState.followMeters >= 25 && Math.hypot(player.x - gateCollider.x, player.z - gateCollider.z) < 4) || (mIdx === 1 && openingState.signalScanned && !openingState.fuseCollected && !openingState.signalRestored && Math.hypot(player.x - fuse.position.x, player.z - fuse.position.z) < 3) || (mIdx === 1 && openingState.fuseCollected && Math.hypot(player.x - OPENING_LOCATIONS.signal.x, player.z - OPENING_LOCATIONS.signal.z) < 4) || (mIdx === 2 && openingState.devicesScanned.every(Boolean) && Math.hypot(player.x - leila.root.position.x, player.z - leila.root.position.z) < 3.5);
    interactBtn.style.display = interactTarget ? '' : 'none';
    campaignChoiceA.onclick = () => chooseCampaign(campaignStep()?.choices?.[0]);
    campaignChoiceB.onclick = () => chooseCampaign(campaignStep()?.choices?.[1]);
    if (mIdx === 6 && novaState.towerPowered && !novaState.m07DialoguePlayed && !dialogueOn) startDialogue(M07_DIALOGUE, () => { novaState = advanceNovaFollowupState(novaState, { type: 'play-m07-dialogue' }); doSave(false); }); if (mIdx === 7 && !novaState.m08BriefingShown && !dialogueOn) startDialogue(M08_DIALOGUE, () => { novaState = advanceNovaFollowupState(novaState, { type: 'm08-briefing' }); doSave(false); }); if (mIdx === 8 && !novaState.bankBriefingShown && !dialogueOn) startDialogue(BANK_DIALOGUE, () => { novaState = advanceNovaFollowupState(novaState, { type: 'bank-briefing' }); doSave(false); }); if (done && !player.dead && !dialogueOn) { audio.play('pickup'); if (mIdx === 0) { setMission(1); doSave(false); briefOpeningMission(1); } else if (mIdx === 1) { setMission(2); doSave(false); briefOpeningMission(2); } else if (mIdx === 2 && !openingState.c01Played) { startDialogue(C01_DIALOGUE, () => { openingState = advanceOpeningState(openingState, { type: 'c01-played' }); setMission(3); doSave(false); banner('C01 — حدث حواري مبسط'); }); } else if (mIdx === 2) { setMission(3); doSave(false); } else if (mIdx === 4) { banner('تم جمع القطع — ظهرت مسيّرتان'); setMission(5); doSave(false); startDialogue(DRONE_DIALOGUE); } else if (mIdx === 6 && !novaState.c02Played) { startDialogue(C02_DIALOGUE, () => { novaState = advanceNovaFollowupState(novaState, { type: 'play-c02' }); setMission(7); novaWavePlaced = -1; doSave(false); banner('C02 — الرسالة'); }); } else if (mIdx === 7) { setMission(8); doSave(false); banner('الهدف التالي: Quantum Bank'); } else if (mIdx === 8) { startDialogue(BANK_EXIT_DIALOGUE, () => { setMission(9); doSave(false); banner('انتهت مهمة Quantum Bank — يبدأ الفصل الثالث'); }); } else { banner(m.ok || ('تمت المهمة: ' + m.t)); setMission(mIdx + 1); doSave(false); puzzleSolved = false; } }
  };
  const helpB = document.createElement('button'); helpB.textContent = '؟'; helpB.style.cssText = 'position:absolute;left:12px;bottom:14px;width:40px;height:40px;border-radius:50%;border:1px solid rgba(190,220,255,.5);background:rgba(20,30,50,.5);color:#dfeaff;font-size:18px;font-weight:700'; on('click', helpB, () => { hint.style.opacity = hint.style.opacity === '1' ? 0 : 1; }); ui.appendChild(helpB);
  const menuB = document.createElement('button'); menuB.textContent = 'القائمة'; menuB.style.cssText = 'position:absolute;left:12px;top:62px;min-height:40px;padding:6px 12px;border-radius:10px;border:1px solid rgba(190,220,255,.5);background:rgba(20,30,50,.7);color:#dfeaff;font-size:12px;font-weight:700'; on('click', menuB, () => campaignMenu && campaignMenu.openHome()); ui.appendChild(menuB);
  const bst = 'position:absolute;left:12px;padding:6px 12px;border-radius:10px;border:1px solid rgba(190,220,255,.5);background:rgba(20,30,50,.5);color:#dfeaff;font-size:12px;font-weight:700';
  const setB = document.createElement('button'), asB = document.createElement('button'); setB.style.cssText = bst + ';bottom:100px'; asB.style.cssText = bst + ';bottom:62px';
  const updSet = () => { setB.textContent = 'الصعوبة: ' + DIFF().n; asB.textContent = 'مساعدة: ' + (assist ? 'شغّالة' : 'مقفولة'); try { localStorage.setItem('aegis_open_diff', JSON.stringify({ d: dIdx, a: assist })); } catch (_) {} };
  on('click', setB, () => { dIdx = (dIdx + 1) % 3; updSet(); }); on('click', asB, () => { assist = !assist; updSet(); }); updSet(); ui.appendChild(setB); ui.appendChild(asB);
  const SAVE = 'aegis_open_v2', SAVE_ARCHIVE = 'aegis_open_v2_archive'; let saveT = 20;
  const archiveRawSave = rawSave => {
    if (!rawSave) return true;
    try {
      let archive = [];
      try { archive = JSON.parse(localStorage.getItem(SAVE_ARCHIVE) || '[]'); } catch (_) {}
      localStorage.setItem(SAVE_ARCHIVE, JSON.stringify(appendSaveArchive(archive, rawSave)));
      return true;
    } catch (_) { return false; }
  };
  const preserveCurrentSave = () => { try { return archiveRawSave(localStorage.getItem(SAVE)); } catch (_) { return false; } };
  const doSave = (msg) => { if (saveArchiveFailed) { if (msg) banner('تعذّر حفظ نسخة الحفظ القديمة؛ أوقفنا الكتابة عليها'); return false; } try { localStorage.setItem(SAVE, JSON.stringify({ v: 2, mIdx, openingState, signalState: missionState, novaState, campaignRuntime, cells: player.cells, kills: player.kills, got: pickups.filter(k => k.type === 'cell').map(k => k.on ? 0 : 1), x: Math.round(player.x), z: Math.round(player.z) })); if (msg) banner('تم الحفظ'); return true; } catch (_) { if (msg) banner('تعذّر الحفظ على الجهاز'); return false; } };
  let saved = null, saveArchiveFailed = false, rawSaveAtLoad = null;
  try {
    rawSaveAtLoad = localStorage.getItem(SAVE);
    saved = JSON.parse(rawSaveAtLoad || 'null');
    const okN = v => typeof v === 'number' && isFinite(v);
    if (saved && !(okN(saved.mIdx) && saved.mIdx >= 0 && saved.mIdx <= 72 && okN(saved.cells) && saved.cells >= 0 && okN(saved.kills) && saved.kills >= 0 && okN(saved.x) && okN(saved.z) && Math.abs(saved.x) < 2000 && Math.abs(saved.z) < 2000 && (saved.got == null || Array.isArray(saved.got)))) {
      saveArchiveFailed = !archiveRawSave(rawSaveAtLoad); saved = null;
    }
  } catch (_) {
    saveArchiveFailed = !archiveRawSave(rawSaveAtLoad); saved = null;
  }
  const playIntro = () => { // short opening: black screen, two lines, fade out (fresh game only)
    const op = document.createElement('div'); op.style.cssText = 'position:absolute;inset:0;background:#02040a;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;z-index:60;transition:opacity 2.2s ease-in;opacity:1;pointer-events:none;text-align:center;padding:0 12%';
    const l1 = document.createElement('div'); l1.style.cssText = 'font-size:20px;font-weight:700;color:#cfe6ff;opacity:0;transition:opacity 1.2s'; l1.textContent = 'أنا فين؟ ومين أنا؟';
    const l2 = document.createElement('div'); l2.style.cssText = 'font-size:16px;color:#7fa8d0;opacity:0;transition:opacity 1.2s'; l2.textContent = 'الدنيا ضلمة... وصوت مطر بعيد.';
    op.className = 'ck'; op.append(l1, l2); ui.appendChild(op);
    setTimeout(() => { l1.style.opacity = 1; }, 300); setTimeout(() => { l2.style.opacity = 1; }, 1900); setTimeout(() => { op.style.opacity = 0; }, 4200); setTimeout(() => { op.remove(); }, 6600);
  };
  const okSave = saved && typeof saved === 'object' && (saved.v === 1 || saved.v === 2) && Number.isFinite(saved.mIdx);
  if (okSave && saved.openingState) openingState = createOpeningState(saved.openingState);
  if (okSave && saved.signalState) missionState = createSignalState(saved.signalState);
  if (okSave && saved.novaState) novaState = createNovaFollowupState(saved.novaState);
  if (okSave && saved.campaignRuntime) campaignRuntime = createCampaignRuntimeState(saved.campaignRuntime);
  if (okSave && novaState.towerPowered) puzzleSolved = true;
  if (okSave && !saved.openingState) saved.mIdx = migrateLegacyMissionIndex(saved.mIdx, MISSIONS.length);
  if (okSave && campaignRuntime.currentMission && Number(campaignRuntime.currentMission.slice(1)) >= 10) saved.mIdx = Math.max(saved.mIdx, Number(campaignRuntime.currentMission.slice(1)) - 1);
  setMission(okSave ? Math.max(0, Math.min(Math.floor(saved.mIdx), MISSIONS.length)) : 0);
  if (okSave) { player.cells = Number.isFinite(saved.cells) ? Math.max(0, Math.min(99, saved.cells | 0)) : 0; player.kills = Number.isFinite(saved.kills) ? Math.max(0, Math.min(9999, saved.kills | 0)) : 0;
    if (Number.isFinite(saved.x) && Number.isFinite(saved.z) && Math.abs(saved.x) < HALF - 2 && Math.abs(saved.z) < HALF - 2 && !colliders.some(c => saved.x > c.x0 - .6 && saved.x < c.x1 + .6 && saved.z > c.z0 - .6 && saved.z < c.z1 + .6)) { player.x = saved.x; player.z = saved.z; }
    mKills0 = player.kills; } else saved = null;
  const restoreArchive = raw => { let candidate; try { candidate = JSON.parse(raw); } catch (_) { return false; } if (!candidate || !Number.isFinite(candidate.mIdx)) return false; saved = candidate; openingState = createOpeningState(candidate.openingState); missionState = createSignalState(candidate.signalState); novaState = createNovaFollowupState(candidate.novaState); campaignRuntime = createCampaignRuntimeState(candidate.campaignRuntime); player.cells = Math.max(0, Math.min(99, Number(candidate.cells) || 0)); player.kills = Math.max(0, Math.min(9999, Number(candidate.kills) || 0)); if (Number.isFinite(candidate.x) && Number.isFinite(candidate.z)) { player.x = candidate.x; player.z = candidate.z; } setMission(Math.max(0, Math.min(Math.floor(candidate.mIdx), MISSIONS.length))); gotApplied = false; saveArchiveFailed = false; doSave(false); return true; };
  const archiveB = document.createElement('button'); archiveB.textContent = 'استعادة حفظ'; archiveB.style.cssText = bst + ';bottom:176px'; ui.appendChild(archiveB);
  const archivePanel = document.createElement('div'); archivePanel.style.cssText = 'position:absolute;inset:12% 8%;z-index:80;display:none;overflow:auto;padding:14px;border:1px solid rgba(140,200,255,.5);border-radius:14px;background:rgba(4,10,20,.96);direction:rtl;text-align:center'; ui.appendChild(archivePanel);
  const closeArchive = () => { archivePanel.style.display = 'none'; archivePanel.innerHTML = ''; };
  on('click', archiveB, () => { let archive = []; try { archive = JSON.parse(localStorage.getItem(SAVE_ARCHIVE) || '[]'); } catch (_) {} archivePanel.innerHTML = '<b style="display:block;margin-bottom:10px">نسخ الحفظ المؤرشفة</b>'; if (!archive.length) archivePanel.insertAdjacentHTML('beforeend', '<div style="opacity:.75;margin:16px">لا توجد نسخ محفوظة بعد.</div>'); [...archive].reverse().forEach((raw, i) => { const b = document.createElement('button'); let label = 'نسخة ' + (i + 1); try { const s = JSON.parse(raw); label += ' — M' + String(Math.min(72, Number(s.mIdx) + 1)).padStart(2, '0'); } catch (_) {} b.textContent = label; b.style.cssText = 'display:block;width:100%;margin:7px 0;padding:10px;border-radius:9px;border:1px solid #6ad8ff;background:#102637;color:#eaf7ff'; on('click', b, () => { if (restoreArchive(raw)) { closeArchive(); banner('تمت استعادة ' + label); } }); archivePanel.appendChild(b); }); const x = document.createElement('button'); x.textContent = 'إغلاق'; x.style.cssText = 'margin-top:8px;padding:8px 20px;border-radius:9px;border:1px solid #888;background:#222;color:#fff'; on('click', x, closeArchive); archivePanel.appendChild(x); archivePanel.style.display = 'block'; });
  // ---------- scanner ----------
  const scanBtn = document.createElement('button'); scanBtn.textContent = 'مسح'; scanBtn.style.cssText = 'position:absolute;right:16px;bottom:62px;width:74px;height:74px;border-radius:50%;border:2px solid rgba(120,220,255,.7);background:rgba(10,40,60,.55);color:#bfeaff;font-size:14px;font-weight:700;touch-action:none'; ui.appendChild(scanBtn);
  const scanTint = document.createElement('div'); scanTint.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:rgba(40,170,255,.16)'; ui.appendChild(scanTint);
  let scanT = 0, scanCd = 0; const scanRing = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), new THREE.MeshBasicMaterial({ color: 0x4ad8ff, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide, fog: false })); scanRing.rotation.x = -Math.PI / 2; scanRing.visible = false; scene.add(scanRing); const scanRing2 = scanRing.clone(); scanRing2.material = scanRing.material.clone(); scanRing2.material.color.setHex(0x9fefff); scene.add(scanRing2);
  const marks = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashT, transparent: true, depthTest: false, depthWrite: false, fog: false })); sp.renderOrder = 999; sp.visible = false; scene.add(sp); marks.push(sp); }
  const doScan = () => { if (scanCd > 0 || player.dead) return; scanT = 5; scanCd = 12; audio.play('ui');
    if (mIdx === 1 && !openingState.signalScanned && Math.hypot(player.x - OPENING_LOCATIONS.signal.x, player.z - OPENING_LOCATIONS.signal.z) < 8) { openingState = advanceOpeningState(openingState, { type: 'scan-signal' }); fuse.visible = true; banner('تم حفظ رسم نورا في السجل؛ 042_MEMORY دون تغيير'); doSave(false); }
    if (mIdx === 2 && openingState.routeReached) { for (let i = 0; i < devices.length; i++) if (!openingState.devicesScanned[i] && Math.hypot(player.x - devices[i].x, player.z - devices[i].z) < 5) { openingState = advanceOpeningState(openingState, { type: 'scan-device', index: i }); devices[i].screen.material.color.setHex(0x35e08a); banner('تم مسح الجهاز ' + (i + 1)); doSave(false); break; } }
    if (mIdx === 5) { let b = null, bd = 24; for (const e of enemies) if (e.missionDroneIndex != null && missionState.drones[e.missionDroneIndex] == null && !e.dead && e.c.o.visible) { const d = Math.hypot(e.x - player.x, e.z - player.z); if (d < bd) { bd = d; b = e; } } if (b) { missionState = advanceSignalState(missionState, { type: 'scan-drone', index: b.missionDroneIndex }); b.disabled = true; b.dead = true; b.deadT = 0; b.c.o.visible = false; doSave(false); banner('عطّلت المسيّرة بالمسح'); } }
    if (mIdx >= 9 && (campaignRuntime.currentMission === 'M10' || campaignRuntime.currentMission === 'M11')) { const step = campaignStep(); const p = campaignWorld.nearest(campaignRuntime.currentMission, step?.type, player.x, player.z, 12); if (p) { p.used = true; advanceCampaign(null, step.id, 1, p.id); banner('تم مسح ' + p.label); } }
  };
  on('click', scanBtn, doScan); on('keydown', window, e => { if (e.code === 'KeyF') doScan(); });
  const updScan = dt => {
    if (banT > 0) { banT -= dt; if (banT <= 0) banEl.style.opacity = 0; }
    if (scanCd > 0) scanCd -= dt; scanBtn.textContent = scanCd > 0 ? Math.ceil(scanCd) : 'مسح'; scanBtn.style.opacity = scanCd > 0 ? .5 : 1;
    let n = 0;
    if (scanT > 0) { scanT -= dt; const k = 1 - scanT / 5; scanTint.style.opacity = Math.min(1, scanT * 1.2); scanRing.visible = k < .2; if (scanRing.visible) { const rr = 2 + k / .2 * 45; scanRing.scale.set(rr, rr, 1); scanRing.position.set(player.x, .5, player.z); scanRing.material.opacity = 1 - .8 * (k / .2); } { const k2 = Math.max(0, k - .05); scanRing2.visible = k2 < .2 && scanRing.visible; if (scanRing2.visible) { const r2 = 2 + k2 / .2 * 45; scanRing2.scale.set(r2, r2, 1); scanRing2.position.set(player.x, .25, player.z); scanRing2.material.opacity = .7 * (1 - .8 * (k2 / .2)); } } if (scanT <= 0) scanRing2.visible = false;
      const put = (x, y, z, col) => { if (n >= marks.length) return; const sp = marks[n++]; sp.position.set(x, y, z); sp.material.color.set(col); sp.scale.setScalar(Math.max(1.6, Math.hypot(x - player.x, z - player.z) * .07) * (1 + .12 * Math.sin(time * 8))); sp.material.opacity = Math.min(1, scanT * 1.5); sp.visible = true; };
      for (const e of enemies) if (!e.dead && e.c.o.visible && Math.hypot(e.x - player.x, e.z - player.z) < 55) put(e.x, e.cy + 1, e.z, e.kind === 'drone' ? 0xffa030 : e.kind === 'robot' ? 0xe050ff : 0xff3a2a);
      if (mTarget && mTarget.x != null) put(mTarget.x, 3, mTarget.z, 0xffd02a);
      for (const k of pickups) if (k.on && (k.type !== 'mission-cell' || mIdx === 4) && Math.hypot(k.x - player.x, k.z - player.z) < 70) put(k.x, 2, k.z, (k.type === 'cell' || k.type === 'mission-cell') ? 0x4ad8ff : 0x35e08a);
    } else { scanTint.style.opacity = 0; scanRing.visible = false; }
    for (let i = n; i < marks.length; i++) marks[i].visible = false;
    if (towerLight) towerLight.material.color.setHex(Math.sin(time * 3) > 0 ? 0xff3020 : 0x401008);
    beam.material.opacity = .22 + .08 * Math.sin(time * 3);
  };
  let gotApplied = false; const applySaved = () => { if (gotApplied || !pickInit || !pickups.some(k => k.type === 'cell')) return; gotApplied = true; let i = 0; for (const k of pickups) if (k.type === 'cell') { if (Array.isArray(saved.got) && saved.got[i]) { k.on = false; k.g.visible = false; k.t = 1e9; } i++; } for (const k of missionCellPickups) if (missionState.parts[k.missionPartIndex]) { k.on = false; k.g.visible = false; k.t = 1e9; } for (const e of enemies) if ((e.missionDroneIndex != null && missionState.drones[e.missionDroneIndex]) || (e.missionUnitIndex != null && novaState.unitsDown[e.missionUnitIndex])) { e.disabled = true; e.dead = true; e.c.o.visible = false; } };
  let musT = 0; const updMusic = dt => { musT -= dt; if (musT > 0) return; musT = .6; let near = false; for (const e of enemies) if (!e.dead && e.alert > 0 && Math.hypot(e.x - player.x, e.z - player.z) < 35) { near = true; break; } audio.setMusic(near ? 'combat' : 'calm'); };

  let prevStoryX = player.x, prevStoryZ = player.z, defendAcc = 0;
  const tickCampaignWorld = dt => { if (mIdx < 9) return; const id = campaignRuntime.currentMission, rec = campaignRuntime.missions[id], civ = rec?.progress?.civilians || 0; campaignWorld.update(dt, time, player, id, civ); const step = campaignStep(); if (id === 'M13' && step?.type === 'defend' && Math.hypot(player.x + 111, player.z - 111) < 8) { defendAcc += dt; if (defendAcc >= .25) { const amount = defendAcc; defendAcc = 0; advanceCampaign(null, 'shelter-panel', amount, 'shelter-panel'); } } else if (id !== 'M13') defendAcc = 0; };
  const updateOpeningActors = dt => { if (dialogueOn) { tickDialogue(dt); return; } if (mIdx === 0) { nora.root.visible = true; const tx = openingState.gateOpened ? OPENING_LOCATIONS.plaza.x : gateCollider.x, tz = openingState.gateOpened ? OPENING_LOCATIONS.plaza.z : gateCollider.z - 4; const dx = tx - nora.root.position.x, dz = tz - nora.root.position.z, d = Math.hypot(dx, dz); if (d > 1.4) { nora.root.position.x += dx / d * Math.min(d, dt * 1.25); nora.root.position.z += dz / d * Math.min(d, dt * 1.25); } nora.root.rotation.y = Math.atan2(dx, dz); const mx = player.x - prevStoryX, mz = player.z - prevStoryZ, moved = Math.hypot(mx, mz); const aheadX = nora.root.position.x - player.x, aheadZ = nora.root.position.z - player.z; if (!openingState.gateOpened && moved > 0 && mz < 0 && Math.abs(mx) < Math.abs(mz) && Math.hypot(aheadX, aheadZ) < 11) { openingState = advanceOpeningState(openingState, { type: 'follow', meters: moved, following: true }); } } else if (mIdx === 2) { const d0 = Math.hypot(player.x - OPENING_LOCATIONS.transit.x, player.z - OPENING_LOCATIONS.transit.z); if (d0 < 8 && !openingState.transitReached) { openingState = advanceOpeningState(openingState, { type: 'reach-transit' }); banner('المسار إلى Helix Core اتفتح'); doSave(false); } const d1 = Math.hypot(player.x - OPENING_LOCATIONS.helix.x, player.z - OPENING_LOCATIONS.helix.z); if (openingState.transitReached && d1 < 9 && !openingState.routeReached) { openingState = advanceOpeningState(openingState, { type: 'reach-route' }); banner('وصلت Helix Core — امسح الجهازين'); doSave(false); } } fuse.position.y = .72 + Math.sin(time * 3) * .12; prevStoryX = player.x; prevStoryZ = player.z; };
  const gameStep = dt => {
    time += dt; fireTick(dt);
    let fx = player.dead ? 0 : inp.x, fy = player.dead ? 0 : inp.y;
    if (!player.dead) { if (keys.KeyD) fx += 1; if (keys.KeyA) fx -= 1; if (keys.KeyW) fy += 1; if (keys.KeyS) fy -= 1; }
    if (keys.ArrowLeft || keys.KeyQ) yaw += 1.9 * dt; if (keys.ArrowRight) yaw -= 1.9 * dt; if (keys.ArrowUp) pitch -= 1.2 * dt; if (keys.ArrowDown) pitch += 1.2 * dt; clampCam();
    const hl = Math.hypot(fx, fy), mag = Math.min(1, hl); if (hl > 1) { fx /= hl; fy /= hl; }
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const wx = -s * fy + c * fx, wz = -c * fy - s * fx; // camera forward = (-sin, -cos), right = (cos, -sin)
    const run = (keys.ShiftLeft || keys.ShiftRight) || mag > .86; const sp = mag > .05 ? (run ? 6 : 3.2 * Math.max(.5, mag)) : 0;
    const tvx = mag > .05 ? wx / Math.max(.001, Math.hypot(wx, wz)) * sp : 0, tvz = mag > .05 ? wz / Math.max(.001, Math.hypot(wx, wz)) * sp : 0;
    const k = 1 - Math.exp(-dt / .08); player.vx += (tvx - player.vx) * k; player.vz += (tvz - player.vz) * k;
    let nx = player.x + player.vx * dt, nz = player.z + player.vz * dt;
    [nx, nz] = collide(nx, nz, .45); nx = Math.max(-HALF, Math.min(HALF, nx)); nz = Math.max(-HALF, Math.min(ZMAX, nz));
    player.x = nx; player.z = nz;
    const spd = Math.hypot(player.vx, player.vz);
    if (spd > .4 && !(tgt && !player.dead)) { const tf = Math.atan2(player.vx, player.vz); let d = tf - player.face; d = Math.atan2(Math.sin(d), Math.cos(d)); player.face += d * (1 - Math.exp(-dt / .07)); }
    updateOpeningActors(dt); combat(dt); applySaved(); tickCampaignWorld(dt); updMission(); updScan(dt); updMusic(dt); saveT -= dt; if (saveT <= 0) { saveT = 20; if (!player.dead && hero) doSave(false); }
    if (hero && rimL) { const hp = hero.o.position; let dx = hp.x - cam.position.x, dz = hp.z - cam.position.z; const l = Math.hypot(dx, dz) || 1; rimL.position.set(hp.x + dx / l * 8, hp.y + 6, hp.z + dz / l * 8); rimL.target.position.copy(hp); rimL.target.updateMatrixWorld(); }
    if (hero) { hero.o.position.set(player.x, groundY(player.x, player.z), player.z); hero.o.rotation.y = player.face; if (!player.dead) hero.play(spd > 5.3 ? 'Sprint' : spd > 3.7 ? 'Running' : spd > .4 ? 'Walking' : player.reload > 0 ? 'Reload' : heroShoot > 0 ? 'Shoot' : 'Idle'); }
    for (const m of mixers) m.update(dt);
  };
  // ---------- opening cutscene (25 s, skippable): intact city, then the strike, then ruins ----------
  const SHIFT = 15, CINE_LEN = SHIFT + 27; const cine = { on: false, t: 0, ph: -1, flashT: 0, boom: 0, boomN: 0 };
  let ruinMeshes = []; const cineSetup = () => { const set = new Set([ruinA, ruinB, ruinBurnt, ruinRebar]); scene.traverse(o => { if (o.isMesh && set.has(o.material)) ruinMeshes.push(o); }); if (scorchM) ruinMeshes.push(scorchM); };
  // ---------- CC0 prop models (Quaternius via Poly Pizza): wrecks, debris, bricks, ruined concrete ----------
  const ruinProps = [];
  let dbgCam = null; const crowd = { list: [], ready: false, blood: null, NH: 3 };
  const crowdInit = () => { if (crowd.ready || crowd.loading) return; crowd.loading = true;
    const names = ['chad', 'kate', 'steve', 'megan']; Promise.all(names.flatMap(n => [load(n + '.glb'), load(n + '_walk.glb'), load(n + '_run.glb')])).then(r => {
      const mk = (m, i, w, ru) => { const o = SU.clone(m.scene); o.updateMatrixWorld(true); let y0 = 1e9, y1 = -1e9; o.traverse(b => { if (b.isBone) { const y = b.getWorldPosition(new THREE.Vector3()).y; y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
        const h = Math.max(1e-4, (y1 - y0) * 1.05); o.scale.setScalar((1.62 + (i % 4) * .06) / h); o.traverse(b => { if (b.isMesh) { b.frustumCulled = false; b.castShadow = false; } });
        o.traverse(m => { if (m.isMesh) m.renderOrder = 5; }); const wr = new THREE.Group(); wr.add(o); wr.visible = false; scene.add(wr); const mx = new THREE.AnimationMixer(o); const acts = {};
        const fix = c => { c = c.clone(); for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) { const v = t.values; for (let k = 0; k < v.length; k += 3) { v[k] = v[0]; v[k + 2] = v[2]; } } return c; };
        const wc = fix(w.animations[0]), rc = fix(ru.animations[0]); acts.Walk = mx.clipAction(wc); acts.Run = mx.clipAction(rc); const hc = wc.clone(); hc.name = 'hitpose'; acts.HitRecieve_1 = mx.clipAction(hc);
        for (const n in acts) { acts[n].play(); acts[n].weight = 0; } let hb = null; o.traverse(b => { if (!hb && b.isBone && /head/i.test(b.name)) hb = b; }); return { w: wr, mx, acts, len: .6, hb }; };
      for (let i = 0; i < 8; i++) { const k = (i % 4) * 3; crowd.list.push(mk(r[k], i, r[k + 1], r[k + 2])); }
      const NP = 24 * crowd.NH, pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 3), 3));
      crowd.blood = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x8a0f0f, size: .13, transparent: true, opacity: .95, depthWrite: false })); crowd.blood.frustumCulled = false; crowd.blood.visible = false; scene.add(crowd.blood); crowd.ready = true; }).catch(e => { console.log('crowd load fail', e && e.message); }); };
  Promise.all(['p_car_broken', 'p_car_police', 'p_debris', 'p_bricks', 'p_structure'].map(n => load(n + '.glb'))).then(([cb, cp, db, br, st]) => {
    const put = (g, x, z, ry, size, y0 = 0, col = 0) => { const o = g.scene.clone(true); const b0 = new THREE.Box3().setFromObject(o), sz0 = b0.getSize(new THREE.Vector3()); const k = size / Math.max(sz0.x, sz0.z); o.scale.setScalar(k); o.rotation.y = ry; o.position.set(x, 0, z); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); o.position.y = y0 - b.min.y; o.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } }); scene.add(o); o.visible = !(cine.on && cine.ph < 2); ruinProps.push(o); o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); if (col) colliders.push({ x0: bb.min.x, x1: bb.max.x, z0: bb.min.z, z1: bb.max.z, h: bb.max.y }); return o; };
    put(cb, 118, 76, .6, 4.6, CURB, 1); put(cp, 104, 92, 2.3, 4.8, CURB, 1); put(cb, 125, 46, -.4, 4.6, CURB, 1); put(db, 117, 62, 1, 3.2, CURB, 1); put(br, 107, 70, 0, .9, CURB);
    collapseSites.forEach((c, i) => { put(db, c.x - c.w / 2 - 2, c.z, i, 3.4, CURB, 1); put(db, c.x, c.z + c.d / 2 + 2.2, i * 2, 2.8, CURB, 1); put(br, c.x - c.w / 2 - 3.5, c.z + 3, i, .9, CURB); put(br, c.x + 3, c.z + c.d / 2 + 3, i + 2, .9, CURB); put(br, c.x + c.w / 2 + 3, c.z - 4, i + 1, .9, CURB); if (i === 0) put(st, c.x, c.z, 0, Math.min(c.w, c.d) * .85, CURB + 4.5); });
  }).catch(e => console.warn('props failed', e));
  const fpool = createFirePool(THREE, scene, { groundY: .3, light: false, embersPerFire: 10 }); let fph = [], fpT = 0, fpOn = false; const fsys = createFireSystem(THREE, scene, cam, { quality: 'medium', maxFires: 6, flamesPerFire: 3 });
  const fpRefresh = () => { for (const h of fph) h.remove(); fph = []; if (!fpOn) return; const px = player.x, pz = player.z; const near = fires.map(f => [Math.hypot(f.x - px, f.z - pz), f]).sort((a, b) => a[0] - b[0]).slice(0, 6); for (const [d, f] of near) if (d < 90) { const h = fsys.addFire(new THREE.Vector3(f.x, .3, f.z), { size: 2.6, smokeHeight: 14 }); if (h) fph.push(h); }; };
  const fpTick = dt => { if (!fpOn) return; fpT -= dt; if (fpT <= 0) { fpT = 3; fpRefresh(); } fsys.update(time, renderer); };
  const setRuins = v => { fpOn = v; fpT = 0; if (!v) fpRefresh(); for (const o of ruinProps) o.visible = v; for (const m of cineBld) m.visible = !v && cine.on; for (const m of ruinMeshes) m.visible = v; for (const o of fireSprites) { o.sp.visible = v; o.sk.visible = v; } };
  const hemiL = scene.children.find(o => o.isHemisphereLight);
  const fogDusk = new THREE.Color(0x6b5a66), fogNight = new THREE.Color(FOG), tmpC = new THREE.Color();
  const cineEls = {}; let cineHidden = [];
  const cineStart = () => {
    if (cine.on || saved) return; cine.on = true; cine.t = 0; cine.z0 = null; cine.x0 = null; cine.ph = -1; cine.boomN = 0; cineSetup();
    ui.classList.add('cine'); cine.fov0 = cam.fov; { const sw = new THREE.Mesh(new THREE.RingGeometry(.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false })); sw.rotation.x = -Math.PI / 2; sw.visible = false; scene.add(sw); cineEls.sw = sw; }
    const fl = document.createElement('div'); fl.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:55'; fl.className = 'ck'; ui.appendChild(fl); cineEls.fl = fl; const bk = document.createElement('div'); bk.style.cssText = 'position:absolute;inset:0;background:#000;opacity:1;pointer-events:none;z-index:54'; bk.className = 'ck'; ui.appendChild(bk); cineEls.bk = bk; cineLifeInit();
    const sk = document.createElement('button'); sk.textContent = 'تخطي'; sk.style.cssText = 'position:absolute;top:12px;right:14px;z-index:70;padding:8px 18px;font-size:15px;border-radius:18px;border:1px solid rgba(255,255,255,.5);background:rgba(0,0,0,.45);color:#fff'; sk.className = 'ck'; ui.appendChild(sk); cineEls.sk = sk; on('click', sk, () => cineEnd());
    const cap = document.createElement('div'); cap.style.cssText = 'position:absolute;left:0;right:0;bottom:18px;text-align:center;z-index:58;color:#fff;font-size:18px;font-weight:700;text-shadow:0 2px 6px #000;opacity:0;transition:opacity .8s;direction:rtl;pointer-events:none'; cap.className = 'ck'; ui.appendChild(cap); cineEls.cap = cap;
    cineApply(0);
  };
  const cineEnd = () => { if (!cine.on) return; cine.on = false; if (cine.hz != null) { player.x = cine.hx; player.z = cine.hz; player.face = cine.hf; player.vx = player.vz = 0; } setRuins(true); scene.fog.color.copy(fogNight); scene.fog.density = .0105; scene.background && scene.background.copy && scene.background.copy(fogNight); if (hemiL) hemiL.intensity = 1.35; rain.visible = qLvl < 1; cineLifeEnd(); cineSoundStop(); for (const k of ['fl', 'sk', 'cap', 'bk']) if (cineEls[k]) { cineEls[k].remove(); } ui.classList.remove('cine'); if (cineEls.sw) { scene.remove(cineEls.sw); cineEls.sw = null; } if (cine.fov0) { cam.fov = cine.fov0; cam.updateProjectionMatrix(); } cam.rotation.z = 0; shake = 0; yaw = 0; pitch = .3; camDist = dist; if (mIdx === 0) briefOpeningMission(0); };
  const capSet = (t) => { cineEls.cap.style.direction = /^[\x20-\x7e"]/.test(t) ? 'ltr' : 'rtl'; cineEls.cap.textContent = t; cineEls.cap.style.opacity = t ? 1 : 0; };

  // ---------- alive city for the opening: pedestrians and traffic (instanced, cutscene only) ----------
  const life = { ppl: null, head: null, cars: null, N: 28, NC: 6, seeds: [] };
  const cineLifeInit = () => {
    const N = life.N, NC = life.NC; life.seeds = [];
    const cols = [0xb06a5a, 0x4a6a8a, 0x6a8a5a, 0xc9a24a, 0x7a5a8a, 0x8a8a8a];
    life.ppl = new THREE.InstancedMesh(new THREE.CylinderGeometry(.26, .3, 1.35, 7), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }), N);
    life.head = new THREE.InstancedMesh(new THREE.SphereGeometry(.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd2a07a, roughness: .8 }), N);
    life.cars = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 1.15, 4.2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5, metalness: .3 }), NC);
    const wg = new THREE.CylinderGeometry(.34, .34, .24, 10); wg.rotateZ(Math.PI / 2);
    life.wheels = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ color: 0x161618, roughness: .9 }), NC * 4);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) { life.seeds.push({ x: 111 + (i % 2 ? 1 : -1) * (6.2 + (i % 4) * .7), z0: 20 + (i * 37) % 90, v: (i % 3 ? 1 : -1) * (1 + (i % 5) * .12), ph: i * .7 }); life.ppl.setColorAt(i, c.setHex(cols[i % cols.length])); }
    for (let i = 0; i < NC; i++) life.cars.setColorAt(i, c.setHex([0x9a2a2a, 0x2a4a8a, 0xd8d8d8, 0x2a2a2a, 0xc9a24a, 0x3a6a4a][i]));
    life.ppl.frustumCulled = life.head.frustumCulled = life.cars.frustumCulled = life.wheels.frustumCulled = false;
    scene.add(life.ppl, life.head, life.cars, life.wheels);
    life.bots = [];
    { const bm = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: .6, metalness: .7 }), em = new THREE.MeshBasicMaterial({ color: 0x6ad8ff });
      for (let i = 0; i < 4; i++) { const g = new THREE.Group();
        const legs = new THREE.Mesh(new THREE.BoxGeometry(.34, .8, .26), bm); legs.position.y = .4; g.add(legs);
        const bod = new THREE.Mesh(new THREE.BoxGeometry(.5, .6, .34), bm); bod.position.y = 1.1; g.add(bod);
        const hd = new THREE.Group(); hd.position.y = 1.5; const hdm = new THREE.Mesh(new THREE.BoxGeometry(.3, .24, .3), bm); hdm.position.y = .12; hd.add(hdm); const eye = new THREE.Mesh(new THREE.PlaneGeometry(.2, .05), em); eye.position.set(0, .12, .16); hd.add(eye); g.add(hd);
        const bx = 111 + (i % 2 ? 1 : -1) * 5.2, bz0 = 30 + i * 17, bf0 = i % 2 ? -Math.PI / 2 : Math.PI / 2;
        g.position.set(bx, CURB, bz0); g.rotation.y = bf0; scene.add(g); life.bots.push({ g, hd, x: bx, z0: bz0, face0: bf0 }); } }
  };
  const cineLifeEnd = () => { for (const c of crowd.list) c.w.visible = false; if (crowd.blood) crowd.blood.visible = false; for (const b of life.bots || []) scene.remove(b.g); life.bots = []; for (const k of ['ppl', 'head', 'cars', 'wheels']) if (life[k]) { scene.remove(life[k]); life[k].dispose && life[k].dispose(); life[k] = null; } };
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _wq = new THREE.Quaternion(), _ax = new THREE.Vector3(1, 0, 0);
  const zw = (T, s) => T < s ? T : T > s + 1.2 ? s + .6 : s + (T - s) * (1 - (T - s) / 2.4); // walking clock: eases to a stop over 1.2 s after s, then holds
  const angLerp = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
  const cineLife = (T, t) => { // pure function of time
    if (!life.ppl) return;
    crowdInit();
    const bx0 = cine.x0 == null ? player.x + 5.6 : cine.x0, bz0 = cine.z0 == null ? player.z : cine.z0, bpx = bx0 + Math.cos(.5) * 14, bpz = bz0 + Math.sin(.5) * 14;
    if (crowd.ready && crowd.list.length) { const bp = crowd.blood.geometry.attributes.position.array; let bn = 0;
      for (let i = 0; i < crowd.list.length; i++) { const k = life.seeds[i], c = crowd.list[i]; let z, vis = 1; const dir = k.v > 0 ? 1 : -1; let mode = 'Walk', lk = 0; const st0 = 9.5 + (i % 7) * .8, wT = t < 11 ? zw(T, st0) : st0 + .6; let tm = wT * (.9 + (i % 3) * .1) + k.ph;
        if (t < 11) { z = k.z0 + k.v * wT; lk = sm0((T - st0) / 1.2); } else { const z11 = k.z0 + k.v * (st0 + .6); const hit = i % 4 === 0, th = 11.5 + i * .06; let tt = t; if (hit && t < th + c.len) tt = Math.min(t, th); z = z11 + (tt - 11) * 4.2 * dir * (1 + (i % 3) * .2); if (hit && t >= th && t < th + c.len) { mode = 'HitRecieve_1'; tm = t - th; } else mode = 'Run', tm = t * 1.3 + k.ph; if (hit && t >= th + c.len) { z = z11 + (th - 11) * 4.2 * dir * (1 + (i % 3) * .2) + (t - th - c.len) * 4.2 * dir; } if (t > 17.5) vis = 0;
          if (hit && t >= th && t < th + 1.1 && bn < 72) { const u = t - th; for (let j = 0; j < 24; j++) { const a = j * 2.399, sp = 1.2 + (j % 5) * .5; bp[bn * 3] = k.x + Math.cos(a) * sp * u * .6; bp[bn * 3 + 1] = CURB + 1.2 + (j % 4) * .12 + sp * .8 * u - 4.5 * u * u; bp[bn * 3 + 2] = 20 + (((z - 20) % 90) + 90) % 90 + Math.sin(a) * sp * u * .6; bn++; } } }
        z = 20 + (((z - 20) % 90) + 90) % 90; c.w.visible = !!vis && (cine.ph < 0 || Math.hypot(k.x - cam.position.x, z - cam.position.z) < 70); c.w.position.set(k.x, CURB, z); const wface = dir > 0 ? 0 : Math.PI; c.w.rotation.y = lk > 0 ? angLerp(wface, Math.atan2(bpx - k.x, bpz - z), lk) : wface; c.w.rotation.x = mode === 'HitRecieve_1' ? -.3 : 0;
        for (const n in c.acts) c.acts[n].weight = n === mode ? 1 : 0; const ac = c.acts[mode]; c.mx.setTime(0); ac.time = 0; c.mx.setTime(tm % (ac.getClip().duration)); if (c.hb) c.hb.rotation.x -= .5 * lk; }
      for (let q = bn * 3; q < bp.length; q++) bp[q] = 9999; crowd.blood.geometry.attributes.position.needsUpdate = true; crowd.blood.visible = bn > 0; }
    for (let i = 0; i < life.N; i++) { const k = life.seeds[i]; let z; let vis = crowd.ready ? 0 : 1;
      const st0b = 9.5 + (i % 7) * .8; if (t < 11) z = k.z0 + k.v * zw(T, st0b); else { const z11 = k.z0 + k.v * (st0b + .6); z = z11 + (t - 11) * 4.2 * (k.v > 0 ? 1 : -1) * (1 + (i % 3) * .2); if (t > 17) vis = 0; }
      z = 20 + (((z - 20) % 90) + 90) % 90; const bob = Math.abs(Math.sin(T * 5 + k.ph)) * .05;
      _s.set(vis, vis, vis); _p.set(k.x, CURB + .7 + bob, z); _m.compose(_p, _q, _s); life.ppl.setMatrixAt(i, _m); _p.set(k.x, CURB + 1.58 + bob, z); _m.compose(_p, _q, _s); life.head.setMatrixAt(i, _m); }
    _s.set(1, 1, 1);
    for (let i = 0; i < life.NC; i++) { const lane = i % 2 ? 3.1 : -3.1, dir = i % 2 ? 1 : -1; let z = 24 + i * 15 + dir * 6 * Math.min(T, SHIFT + 11); if (t > 11) z += dir * 3 * Math.min(1.5, t - 11) * (1 - sm0((t - 11) / 1.5));
      const zRaw = z; z = 20 + (((z - 20) % 90) + 90) % 90; _p.set(111 + lane, .95, z); _m.compose(_p, _q, _s); life.cars.setMatrixAt(i, _m);
      _wq.setFromAxisAngle(_ax, -dir * zRaw / .34);
      for (let w = 0; w < 4; w++) { const ox = w & 1 ? .9 : -.9, oz = w & 2 ? 1.4 : -1.4; _p.set(111 + lane + ox, .34, z + oz); _m.compose(_p, _wq, _s); life.wheels.setMatrixAt(i * 4 + w, _m); } }
    life.wheels.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < life.bots.length; i++) { const b = life.bots[i], bs0 = 10 + i * .6, kk = sm0((T - bs0) / 1.4), bwT = zw(T, bs0); const bz = 20 + (((b.z0 + .45 * bwT - 20) % 90) + 90) % 90; b.g.position.set(b.x, CURB, bz); b.g.rotation.y = angLerp(b.face0, Math.atan2(bpx - b.x, bpz - bz), kk); b.hd.rotation.x = -.38 * kk; }
    life.ppl.instanceMatrix.needsUpdate = life.head.instanceMatrix.needsUpdate = life.cars.instanceMatrix.needsUpdate = true;
    if (life.ppl.instanceColor) life.ppl.instanceColor.needsUpdate = life.cars.instanceColor && (life.cars.instanceColor.needsUpdate = true);
  };
  const sm0 = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
  // prelude (before the attack): black + title, then crane down toward the hero standing ready
  const cinePre = (T) => {
    if (hero) { const z0 = cine.z0 == null ? (cine.z0 = player.z) : cine.z0, x0 = cine.x0 == null ? (cine.x0 = player.x + 5.6) : cine.x0; hero.o.position.set(x0, groundY(x0, z0), z0); hero.o.rotation.y = Math.PI; hero.play('Idle'); cine.hx = x0; cine.hz = z0; cine.hf = Math.PI; }
    if (cine.ph !== -2) { cine.ph = -2; setRuins(false); } rain.visible = false;
    tmpC.copy(fogDusk); scene.fog.color.copy(tmpC); scene.fog.density = .006; if (hemiL) hemiL.intensity = 1.9;
    const hp = hero ? hero.o.position : new THREE.Vector3(player.x, 0, player.z), mixv = (p, q, u) => p + (q - p) * u;
    const u = sm0((T - 3) / (SHIFT - 3)); const a = mixv(Math.PI * .8, Math.PI * .95, u), r = mixv(46, 19, u), h = mixv(30, 9, u), ly = mixv(2, .5, u);
    cam.position.set(hp.x + Math.sin(a) * r, hp.y + h, hp.z + Math.cos(a) * r); cam.lookAt(hp.x, hp.y + ly, hp.z);
    const fv = cine.fov0 || 60; const fv2 = fv - 6 * 0; if (Math.abs(cam.fov - fv2) > .05) { cam.fov = fv2; cam.updateProjectionMatrix(); }
    sky.position.copy(cam.position); moon.target.position.set(hp.x, 0, hp.z); moon.position.set(hp.x - 60, 90, hp.z + 40);
    cineEls.fl.style.opacity = 0; if (cineEls.sw) cineEls.sw.visible = false;
    cineEls.bk.style.opacity = T < 1.2 ? 1 : T < 4.5 ? 1 - sm0((T - 1.2) / 3.3) : 0; if (hemiL && T > 8.5) { const fl = Math.sin(T * 23) * Math.sin(T * 7.3); if (fl > .6) hemiL.intensity *= .2 + .3 * (T - 8.5) / 6.5; }
    capSet(T >= .4 && T < 3.2 ? 'YEAR 2098' : T >= 4 && T < 6.6 ? 'Nova City.' : T >= 7 && T < 10.6 ? '"Dad... do robots dream?"' : T >= 10.8 && T < 14.5 ? '"No... they only protect us."' : '');
  };
  const cineApply = (T) => { // pure function of time. T = scene clock; core attack sequence runs on t = T - SHIFT
    const t = T - SHIFT; cineLife(T, t); if (cine.free) return; if (t < 0) { cinePre(T); return; }
    if (hero) { // scripted hero: walks the calm street, stops and looks, flinches at the blast, runs away, slows, stands
      const z0 = cine.z0 == null ? (cine.z0 = player.z) : cine.z0, x0 = cine.x0 == null ? (cine.x0 = player.x + 5.6) : cine.x0, BF = Math.atan2(Math.cos(.5), Math.sin(.5)), sm2 = (x, y, k) => { const u = Math.min(1, Math.max(0, (k - x) / (y - x))); return u * u * (3 - 2 * u); };
      const zt = t < 7 ? z0 : z0 - (t < 13.2 ? 0 : t < 18 ? 5.2 * (t - 13.2) : 5.2 * 4.8 + 1.4 * Math.min(2, t - 18));
      let face = Math.PI, st = 'Idle', once = false;
      if (t < 7) st = 'Idle'; else if (t < 11) { st = 'Idle'; face = Math.PI + (BF - Math.PI) * sm2(8, 10.5, t); }
      else if (t < 12.4) { st = 'Hit'; once = true; face = BF; } else if (t < 13.2) { st = 'Idle'; face = BF + (Math.PI - BF) * sm2(12.4, 13.2, t); }
      else if (t < 18) st = 'Running'; else if (t < 20) st = 'Walking';
      hero.o.position.set(x0, groundY(x0, zt), zt); hero.o.rotation.y = face; hero.play(st, once);
      cine.hx = x0; cine.hz = zt; cine.hf = face;
    }
    const ph = t < 11 ? 0 : t < 11.3 ? 1 : 2; const hp = hero ? hero.o.position : new THREE.Vector3(player.x, 0, player.z);
    if (ph !== cine.ph) { cine.ph = ph; setRuins(ph === 2); }
    rain.visible = ph === 2 && qLvl < 1;
    if (ph < 2) { tmpC.copy(fogDusk); scene.fog.color.copy(tmpC); scene.fog.density = .006; if (hemiL) hemiL.intensity = 1.9; }
    else { const k = Math.min(1, Math.max(0, (t - 13) / 5)); tmpC.copy(fogDusk).lerp(fogNight, k); scene.fog.color.copy(tmpC); scene.fog.density = .006 + k * .0045; if (hemiL) hemiL.intensity = 1.9 - .55 * k; }
    // camera: crane push-in, whip + FOV kick on the blast, pull-back reveal, orbit, settle into the gameplay camera
    const sm = (x, y, k) => { const u = Math.min(1, Math.max(0, (k - x) / (y - x))); return u * u * (3 - 2 * u); };
    const mix = (p, q, u) => p + (q - p) * u;
    const BA = .5, bpx = (cine.x0 == null ? hp.x : cine.x0) + Math.cos(BA) * 14, bpz = (cine.z0 == null ? hp.z : cine.z0) + Math.sin(BA) * 14; // first blast point
    const kf = (tt) => { let a, r, h, ly = 1.4, w = 0;
      if (tt < 6) { const u = sm(0, 6, tt); a = mix(Math.PI * .95, Math.PI * 1.1, u); r = mix(19, 12, u); h = mix(9, 3.6, u); ly = mix(0.5, 1.5, u); }
      else if (tt < 11) { const u = sm(6, 11, tt); a = mix(Math.PI * 1.1, Math.PI * 1.35, u); r = mix(13, 7.5, u); h = mix(4, 2, u); ly = 1.6; }
      else if (tt < 17) { const u = sm(11.6, 17, tt); a = mix(Math.PI * 1.35, Math.PI * 1.75, u); r = mix(7.5, 36, u); h = mix(2, 34, u); ly = mix(1.6, 9, u); w = tt < 11.6 ? 1 : (1 - sm(11.6, 13.4, tt)) * .9; }
      else { const u = sm(17, 21, tt); a = mix(Math.PI * 1.75, Math.PI * 2.4, u); r = mix(36, 30, u); h = 34; ly = mix(9, 4, u); }
      return { a, r, h, ly, w }; };
    let k0 = kf(Math.min(t, 21)); { let rr = k0.r, g = 0; while (g++ < 14 && rr > 5 && camBlocked(hp.x + Math.sin(k0.a) * rr, hp.y + k0.h, hp.z + Math.cos(k0.a) * rr)) rr *= .86; k0 = Object.assign({}, k0, { r: rr }); } let px = hp.x + Math.sin(k0.a) * k0.r, py = hp.y + k0.h, pz = hp.z + Math.cos(k0.a) * k0.r;
    let lx = mix(hp.x, bpx, k0.w), ly2 = hp.y + k0.ly, lz = mix(hp.z, bpz, k0.w);
    if (t > 21) { const e = 1, cp = Math.cos(.3), ex = hp.x, ey = hp.y + 1.55 + Math.sin(.3) * dist, ez = hp.z + cp * dist; px = mix(px, ex, e); py = mix(py, ey, e); pz = mix(pz, ez, e); lx = mix(lx, hp.x, e); ly2 = mix(ly2, hp.y + 1.65, e); lz = mix(lz, hp.z, e); }
    cam.position.set(px, py, pz); cam.lookAt(lx, ly2, lz);
    let fov = cine.fov0 || 60; let amp = 0;
    if (t >= 11) { fov += 26 * Math.exp(-(t - 11) * 2.4); amp = 1.4 * Math.exp(-(t - 11) * .55); }
    for (const bt of cineBooms) if (t >= bt) amp += .5 * Math.exp(-(t - bt) * 3.2);
    if (t < 6) fov -= sm(0, 6, t) * 6; else if (t < 11) fov -= 6 + sm(6, 11, t) * 6;
    if (t > 21) fov = cine.fov0 || 60;
    if (amp > .01) { const n1 = Math.sin(t * 61) + Math.sin(t * 97 + 1.3), n2 = Math.sin(t * 73 + 2.1) + Math.sin(t * 113); cam.position.x += n1 * .5 * amp * .3; cam.position.y += n2 * .5 * amp * .3; cam.rotation.z += n1 * .006 * amp; }
    if (Math.abs(cam.fov - fov) > .05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (cineEls.sw) { const u = (t - 11) / 1.8; cineEls.sw.visible = u >= 0 && u < 1; if (cineEls.sw.visible) { cineEls.sw.position.set(bpx, .4, bpz); const sc = 1 + u * 22; cineEls.sw.scale.set(sc, sc, sc); cineEls.sw.material.opacity = .6 * (1 - u); } }
    sky.position.copy(cam.position); moon.target.position.set(hp.x, 0, hp.z); moon.position.set(hp.x - 60, 90, hp.z + 40);
    cineEls.fl.style.opacity = t >= 11 && t < 11.15 ? 1 : t >= 11.15 && t < 12.6 ? Math.max(0, .8 * (1 - (t - 11.15) / 1.45)) : 0;
    capSet(t >= 14 && t < 19 ? 'AEGIS: محاكاة الخطر اكتملت.' : t >= 21.2 && t < 25.5 ? 'AEGIS: احتمالية بقاء البشرية... غير مستقرة.' : '');
    if (cineEls.bk) cineEls.bk.style.opacity = t >= 19 && t < 21 ? sm(19, 21, t) : t >= 21 && t < 25.5 ? 1 : t >= 25.5 && t < 27 ? 1 - sm(25.5, 27, t) : 0;
  };
  const csnd = { st: {}, stops: [] };
  const cineSound = () => { // sampled sound for the opening, keyed to scene time; started once it can play (audio unlocks on first touch)
    const u = cine.t - SHIFT, st = csnd.st, go = (k, name, o) => { if (st[k]) return; const f = audio.playSample(name, o); if (f) { st[k] = 1; csnd.stops.push(f); } };
    go('drone', 'drone', { loop: true, gain: .38, bus: 'ambient', fadeIn: 2 }); if (cine.t < SHIFT + 11) go('wind', 'wind', { loop: true, gain: .16, bus: 'ambient', fadeIn: 2 });
    if (u >= 11.5) go('collapse', 'collapse', { gain: .8 }); if (u >= 13) go('rubble', 'rubble', { gain: .7 }); if (u >= 14) go('dblast', 'dblast', { gain: .35, fadeIn: 2 }); if (u >= 21) go('arty', 'arty', { gain: .4 }); if (u >= 22) go('dexp', 'dexp', { gain: .3 });
    if (u >= 10.8) { go('boom', 'boom', { gain: 1 }); go('crack', 'crack', { gain: .8 }); } if (u >= 11.6) { go('crowd', 'crowd', { gain: .55 }); go('rain', 'rain', { loop: true, gain: .4, bus: 'ambient', fadeIn: 3 }); }
    if (u >= 12.5) go('alarm', 'alarm', { loop: true, gain: .22, bus: 'ambient', fadeIn: 1.5 }); if (u >= 13.5) { go('fire', 'fire', { loop: true, gain: .3, bus: 'ambient', fadeIn: 2 }); go('heli', 'heli', { loop: true, gain: .3, bus: 'ambient', fadeIn: 3 }); }
  };
  const cineSoundStop = () => { for (const f of csnd.stops) f(1.2); csnd.stops = []; csnd.st = {}; };
  const cineBooms = [11, 12.8, 14.6, 16.8, 19]; const cineStep = dt => {
    cineSound(); cine.t += (cine.t - SHIFT >= 11 && cine.t - SHIFT < 12.6) ? dt * .35 : dt; time += dt; fireTick(dt); for (const m of mixers) m.update(dt);
    if (cine.ph === 2 && rain.visible) updRain(dt, cam.position.x, cam.position.z);
    while (cine.boomN < cineBooms.length && cine.t - SHIFT >= cineBooms[cine.boomN]) { const hp = hero ? hero.o.position : player; const an = cine.boomN * 1.9 + .5, d = 14 + cine.boomN * 4; const p = new THREE.Vector3(hp.x + Math.cos(an) * d, 3 + cine.boomN, hp.z + Math.sin(an) * d); try { vfx.machineDestroyed(p, new THREE.Vector3(0, 1, 0)); vfx.machineDestroyed(p.clone().add(new THREE.Vector3(2, 1, 1)), new THREE.Vector3(0, 1, 0)); audio.play('enemyDie'); audio.play('hit'); } catch (_) {} cine.boomN++; }
    if (cine.t >= CINE_LEN) { cineEnd(); return; } cineApply(cine.t);
  };
  const step = dt => { if (menuPaused) return; if (cine.on) cineStep(dt); else gameStep(dt); };
  // pavement slabs are 0.25 high; the player stands on them
  const groundY = (x, z) => { for (let i = 0; i < NB; i++) if (Math.abs(x - bc(i)) < BLOCK / 2) for (let j = 0; j < NB; j++) if (Math.abs(z - bc(j)) < BLOCK / 2) return CURB; return 0; };
  const place = () => {
    const tx = player.x, ty = (hero ? hero.o.position.y : 0) + 1.55, tz = player.z;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), dx = Math.sin(yaw) * cp, dz = Math.cos(yaw) * cp;
    let d = dist; for (; d > 1.2; d -= .2) if (!camBlocked(tx + dx * d, ty + sp * d, tz + dz * d)) break;
    camDist += (d - camDist) * (d < camDist ? .5 : .08); if (camDist > dist) camDist = dist;
    cam.position.set(tx + dx * camDist, ty + sp * camDist, tz + dz * camDist); cam.lookAt(tx, ty + .1, tz); if (dbgCam) { cam.position.set(dbgCam[0], dbgCam[1], dbgCam[2]); cam.lookAt(dbgCam[3], dbgCam[4], dbgCam[5]); } if (kick > 0 || shake > 0) { const sk = shake * .06; cam.position.x += (Math.random() - .5) * sk; cam.position.y += (Math.random() - .5) * sk + kick * 2; cam.lookAt(tx, ty + .1 + kick * 3, tz); }
    moon.target.position.set(tx, 0, tz); moon.position.set(tx - 60, 90, tz + 40); sky.position.copy(cam.position);
    posEl.textContent = Math.round(player.x) + ', ' + Math.round(player.z);
  };
  const resize = () => { const w = rw(), h = rh(); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 1 ? 76 : 68; cam.updateProjectionMatrix(); };
  on('resize', window, resize); on('change', orientation, () => { ROOT.dataset.rot = orientation.matches ? '1' : '0'; ui.classList.toggle('rotated', orientation.matches); resize(); }); resize();

  // ---- adaptive quality ladder: 1 rain off, 2 render scale .85, 3 shadow map 512, 4 street shadows off, 5 half particles
  let qLvl = 0, qEma = 16, qBad = 0, qHalf = false;
  const emit0 = vfx._emit.bind(vfx); let emN = 0; vfx._emit = (...a) => { if (qHalf && (emN++ & 1)) return; return emit0(...a); };
  const setQ = L => { qLvl = L; rain.visible = L < 1; renderer.setPixelRatio(pr * (L >= 2 ? .85 : 1)); resize(); { const want = L >= 4 ? 256 : L >= 3 ? 512 : 1024; if (moon.shadow.mapSize.x !== want) { moon.shadow.mapSize.set(want, want); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } } } for (const o of [hero && hero.o, ...enemies.map(e => e.c.o)]) if (o) o.traverse(m => { if (m.isMesh) m.castShadow = L < 2; }); qHalf = L >= 5; };
  const qTick = dt => { if (qMode !== 0 || dt <= 0 || dt > .25) return; qEma += (dt * 1000 - qEma) * .05; if (qEma > 24) qBad++; else qBad = Math.max(0, qBad - 2); if (qBad > 150 && qLvl < 5) { qBad = 0; qEma = 16; setQ(qLvl + 1); } };
  let heroQ = 0, zoneK = null, lastZoneSave = 0;
  on('pagehide', window, () => { if (!player.dead) doSave(false); }); on('visibilitychange', document, () => { if (document.hidden && !player.dead) doSave(false); });
  let qMode = 0; try { qMode = Math.min(3, Math.max(0, +(localStorage.getItem('aegis_open_q') || 0))); } catch (_) {}
  const QN = ['تلقائية', 'عالية', 'متوسطة (بدون مطر)', 'منخفضة (بدون مطر)'], QL = [0, 0, 2, 4];
  const qB = document.createElement('button'); qB.style.cssText = bst + ';bottom:138px';
  const updQ = () => { qB.textContent = 'الجودة: ' + QN[qMode]; setQ(QL[qMode]); qBad = 0; qEma = 16; try { localStorage.setItem('aegis_open_q', String(qMode)); } catch (_) {} };
  on('click', qB, () => { qMode = (qMode + 1) % 4; updQ(); }); ui.appendChild(qB); updQ();
  let initialSettings = {}; try { initialSettings = JSON.parse(localStorage.getItem('aegis_open_settings') || '{}') || {}; } catch (_) { initialSettings = {}; }
  const applyMenuSettings = value => {
    const next = { ...initialSettings, ...value };
    initialSettings = next;
    for (const bus of ['master', 'music', 'sfx', 'ambient']) if (Number.isFinite(next[bus])) audio.setVolume(bus, next[bus]);
    if (Number.isFinite(next.sensitivity)) cameraSensitivity = Math.max(.5, Math.min(2, next.sensitivity));
    if (Number.isFinite(next.difficulty)) { dIdx = Math.max(0, Math.min(2, next.difficulty | 0)); updSet(); }
    if (typeof next.assist === 'boolean' && assist !== next.assist) { assist = next.assist; updSet(); }
    if (Number.isFinite(next.quality) && qMode !== next.quality) { qMode = Math.max(0, Math.min(3, next.quality | 0)); updQ(); }
    fps30 = !!next.fps30;
    try { localStorage.setItem('aegis_open_settings', JSON.stringify(next)); } catch (_) {}
  };
  applyMenuSettings({
    master: audio.getVolume('master'), music: audio.getVolume('music'), sfx: audio.getVolume('sfx'), ambient: audio.getVolume('ambient'),
    sensitivity: 1, difficulty: dIdx, quality: qMode, assist, fps30: false, ...initialSettings,
  });
  campaignMenu = createCampaignUI(ROOT, {
    onOpen: () => {
      menuPaused = true; audio.setPaused(true);
      if (menuHasOpened && !cine.on && !player.dead) doSave(false);
      menuHasOpened = true;
      let hasSave = !!saved; try { hasSave = !!localStorage.getItem(SAVE); } catch (_) {}
      campaignMenu.refresh({ hasSave });
    },
    onClose: () => { menuPaused = false; audio.setPaused(false); },
    onNewGame: () => {
      if (!preserveCurrentSave()) { banner('تعذّر حفظ نسخة احتياطية؛ لم يبدأ ملف جديد'); return false; }
      saveArchiveFailed = false;
      saved = null; gotApplied = false;
      player.x = startX; player.z = startZ; player.vx = player.vz = 0; player.face = 0; player.kills = 0; player.cells = 0; player.hp = player.maxHp; player.dead = false; player.ammo = weapon.mag; player.reload = 0; tgt = null;
      puzzleOn = false; puzzleSolved = false; pz.style.display = 'none'; for (const enemy of enemies) { spawnAt(enemy); enemy.c.o.visible = false; if (enemy.ind) enemy.ind.visible = false; }
      for (const pickup of pickups) { pickup.on = true; pickup.g.visible = true; pickup.t = 0; }
      deadEl.style.display = 'none'; openingState = createOpeningState(); missionState = createSignalState(); novaState = createNovaFollowupState(); campaignRuntime = createCampaignRuntimeState(); setMission(0); doSave(false); campaignMenu.refresh({ hasSave: true }); cineStart();
    },
    onContinue: () => { if (mIdx < 3) briefOpeningMission(mIdx); },
    onSettings: applyMenuSettings,
    getProgress: () => ({ activeMission: Math.min(72, mIdx + 1), ...(campaignRuntime.variables || {}), CIVILIANS_RESCUED: campaignRuntime.variables?.CIVILIANS_RESCUED ?? null, TITANS_FREED: campaignRuntime.variables?.TITANS_FREED ?? null, '042_MEMORY': campaignRuntime.variables?.['042_MEMORY'] ?? null, VOSS_EVIDENCE: campaignRuntime.variables?.VOSS_EVIDENCE ?? null }),
  });
  campaignMenu.refresh({ hasSave: !!saved, initialSettings });
  campaignMenu.show('home');
  on('keydown', window, e => { if (e.code === 'Escape') { e.preventDefault(); if (campaignMenu.isOpen()) campaignMenu.hide(); else campaignMenu.openHome(); } });
  let last = performance.now(); let noRender = false;
  const frame = now => {
    if (disposed) return; raf = requestAnimationFrame(frame);
    if (fps30 && now - last < 1000 / 30) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; seaTick(now); if (hero && !heroQ) { heroQ = 1; setQ(qLvl); } qTick(dt); step(dt); { const zk = Math.floor(player.x / PITCH + NB / 2) + ',' + Math.floor(player.z / PITCH + NB / 2); if (zk !== zoneK) { if (zoneK !== null && !player.dead && performance.now() - lastZoneSave > 5000) { lastZoneSave = performance.now(); doSave(false); } zoneK = zk; } } vfx.update(dt); kick = Math.max(0, kick - dt * .22); shake = Math.max(0, shake - dt); hitMk = Math.max(0, hitMk - dt); hmEl.style.opacity = hitMk > 0 ? Math.min(1, hitMk / .08) : 0; for (const e of enemies) { if (e.bs == null) e.bs = e.c.o.scale.x; if (e.flinch > 0) { e.flinch -= dt; e.c.o.scale.setScalar(e.bs * (e.flinch > 0 ? 1 + e.flinch * 1.1 : 1)); } } updRain(dt, player.x, player.z); if (!cine.on) place(); drawMini(); if (!noRender) renderer.render(scene, cam);
  };
  raf = requestAnimationFrame(frame);
  console.log('open city: tris merged', Math.round(tris), 'buildings', bld.length, 'colliders', colliders.length);
  return {
    dispose() { disposed = true; try { campaignMenu && campaignMenu.dispose(); } catch (_) {} try { audio.dispose(); } catch (_) {} try { vfx.dispose(); } catch (_) {} cancelAnimationFrame(raf); for (const [t, tg, f, o] of L) tg.removeEventListener(t, f, o); renderer.dispose(); envMap.dispose(); asphaltRoughness.dispose(); css.remove(); },
    dbg: { setCam: v => { dbgCam = v; }, crowd, collide, get colliders() { return colliders; }, get hero() { return hero; }, cine, cineApply, cineEnd, fires, openMap, setQMode: m => { qMode = m; updQ(); }, playIntro, vfx, scene, cam, setQ, get qLvl() { return qLvl; }, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles }), hurt: n => hurtPlayer(n), bloodAt, diff: () => [dIdx, assist], setDiff: (d, a) => { dIdx = d; assist = a; updSet(); }, setB, asB, get mIdx() { return mIdx; }, get flags() { return [armed, drones, hostile]; }, puzzle: () => ({ solved: puzzleSolved, on: puzzleOn }), doSave, solveP: () => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { if (SOL[r + ',' + c] != null) rot[r][c] = SOL[r + ',' + c]; } return checkP(); }, audio, setMission, MISSIONS, player0: player, doScan, tracerOn: () => tracers.some(t => t.life > 0), enemies, pickups, hurt: hurtPlayer, combat, inside: () => colliders.some(c => player.x > c.x0 + .3 && player.x < c.x1 - .3 && player.z > c.z0 + .3 && player.z < c.z1 - .3), player, keys, inp, step, place, drawMini, set(o) { if (o.yaw != null) yaw = o.yaw; if (o.pitch != null) pitch = o.pitch; if (o.x != null) player.x = o.x; if (o.z != null) player.z = o.z; if (o.dist != null) dist = camDist = o.dist; }, stats: () => ({ en: enemies.length, alive: enemies.filter(e => !e.dead).length, kills: player.kills, hp: player.hp,  tris, bld: bld.length, col: colliders.length, calls: renderer.info.render.calls, ready: !!hero }), setNoRender(v) { noRender = v; } },
  };
}
