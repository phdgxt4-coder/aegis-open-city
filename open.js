// AEGIS open-world Nova City, phase 1: free walking, solid buildings, city block grid, minimap.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import * as BGU from './vendor/addons/utils/BufferGeometryUtils.js';
import * as SU from './vendor/addons/utils/SkeletonUtils.js';
import { createAudio } from './audio.js';

export function startOpen(ROOT, ASSET) {
  const L = []; const on = (t, tg, f, o) => { tg.addEventListener(t, f, o); L.push([t, tg, f, o]); };
  let disposed = false, raf = 0; const audio = createAudio(); audio.setAmbient('nova'); audio.setMusic('calm');
  const rw = () => ROOT.clientWidth || 640, rh = () => ROOT.clientHeight || 360;

  // ---------- layout constants (metres) ----------
  const NB = 5, BLOCK = 64, ROAD = 10, PITCH = BLOCK + ROAD, SW = 4, CURB = .25;
  const HALF = (NB * PITCH - ROAD) / 2 + ROAD; // outer limit of walkable area
  const bc = k => (k - (NB - 1) / 2) * PITCH;   // block centre for index k
  const streetC = k => (k - NB / 2) * PITCH;   // street centre line, k = 0..NB

  // ---------- UI ----------
  const css = document.createElement('style'); css.textContent = `
  .oc{position:absolute;inset:0;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;color:#eaf2ff}
  .oc canvas.gl{position:absolute;inset:0;width:100%;height:100%;display:block}
  .oc .mm{position:absolute;top:10px;right:10px;width:112px;height:112px;border-radius:50%;border:2px solid rgba(160,200,255,.55);box-shadow:0 0 12px rgba(0,0,0,.6);background:#0d1117}
  .oc .zone{position:absolute;top:12px;left:0;right:0;text-align:center;font-weight:700;font-size:15px;text-shadow:0 1px 6px #000;pointer-events:none}
  .oc .zone small{display:block;font-weight:400;font-size:11px;opacity:.75}
  .oc .hint{position:absolute;left:12%;right:12%;bottom:84px;border-radius:10px;text-align:center;font-size:13px;text-shadow:0 1px 6px #000;pointer-events:none;transition:opacity 1.2s;background:linear-gradient(transparent,rgba(0,0,0,.35));padding:10px}
  .oc .stick{position:absolute;width:104px;height:104px;border-radius:50%;border:2px solid rgba(190,220,255,.45);background:rgba(20,30,50,.28);display:none;pointer-events:none}
  .oc .stick i{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(210,230,255,.45);border:2px solid rgba(255,255,255,.55)}
  .oc .pos{position:absolute;top:128px;right:12px;font-size:10px;opacity:0;pointer-events:none;direction:ltr}
  `; document.head.appendChild(css);
  ROOT.innerHTML = '';
  const ui = document.createElement('div'); ui.className = 'oc'; ROOT.appendChild(ui);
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = mobile ? 1.0 : 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const FOG = 0x1a2233; scene.fog = new THREE.FogExp2(FOG, .0105);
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
    g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 14; i++) g.fillRect(rnd() * w, 0, 2 + rnd() * 3, h);
  }, [1, 1]);
  const FAC = [0, 1, 2, 3].map(facade);
  const BPAL = [0x8a6a60, 0x6d6670, 0x9a7a5c, 0x5f6a78, 0xa39a88, 0x4f6b70, 0xb08a60, 0x56565f, 0x94766f, 0x6c7a85];
  const mats = {}; const stdM = (key, o) => mats[key] || (mats[key] = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, o)));
  const bmat = (ci, fi) => stdM('b' + ci + '_' + fi, { color: BPAL[ci], map: FAC[fi], emissive: 0x27344a, emissiveMap: FAC[fi], emissiveIntensity: .09, roughness: .88, metalness: .02 });
  const plain = (c, r = .85, o = {}) => stdM('p' + c + '_' + r + JSON.stringify(o), Object.assign({ color: c, roughness: r }, o));
  const shopT = tex(256, 64, (g, w, h) => { g.fillStyle = '#1b1a1f'; g.fillRect(0, 0, w, h); const cols = ['#ffcf7a', '#9fe0ff', '#ff8aa8', '#a8ffb0', '#ffe9b0'], aw = ['#b3412f', '#2f6db3', '#3a8a4f', '#b3902f']; for (let x = 4; x < w; x += 64) { g.fillStyle = aw[(rnd() * 4) | 0]; g.fillRect(x, 8, 56, 10); g.fillStyle = cols[(rnd() * 5) | 0]; g.fillRect(x + 4, 20, 48, 36); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 4, 20, 48, 6); g.fillStyle = '#2a2a2e'; g.fillRect(x + 26, 24, 4, 32); } }, [1, 1]);
  const shopM = stdM('shop', { color: 0xffffff, map: shopT, emissive: 0x6f4b32, emissiveMap: shopT, emissiveIntensity: .3, roughness: .65, metalness: .02 });
  const neonCols = [0xff3a8a, 0x35e0ff, 0xffb02e, 0x7dff6a];
  const neonM = c => mats['n' + c] || (mats['n' + c] = new THREE.MeshBasicMaterial({ color: c, vertexColors: true }));

  // ---------- geometry batches (merged per material) ----------
  const batch = new Map(); const colliders = []; // {x0,x1,z0,z1,h}
  const addGeo = (geo, m, h, x, y, z, uv) => {
    geo.translate(x, y, z);
    if (uv && geo.attributes.uv) { const a = geo.attributes.uv; for (let i = 0; i < a.count; i++) { a.setX(i, a.getX(i) * uv[0]); a.setY(i, a.getY(i) * uv[1]); } }
    const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = Math.min(1, .45 + Math.max(0, p.getY(i)) / 7 * .55); col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k * 1.04; }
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
  for (let bi = 0; bi < NB; bi++) for (let bj = 0; bj < NB; bj++) {
    const cx = bc(bi), cz = bc(bj);
    // pavement slab: block plus sidewalk, one box
    box(BLOCK, CURB, BLOCK, cx, CURB / 2, cz, stdM('paving', { color: 0xffffff, map: paving, roughness: .9 }), [1, 1]);
    const inner = BLOCK - 2 * SW; // 56
    const lot = (inner - 4) / 2;   // 26 with a 4 m alley
    const plaza = (bi === 2 && bj === 2); // centre block: open plaza with a monument
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const lx = cx - inner / 2 + lot / 2 + a * (lot + 4), lz = cz - inner / 2 + lot / 2 + b * (lot + 4);
      if (plaza) continue;
      if (rnd() < .1) { for (let k = 0; k < 6; k++) box(.6 + rnd() * 1.4, .4 + rnd() * .7, .6 + rnd() * 1.4, lx + (rnd() - .5) * 18, CURB + .3, lz + (rnd() - .5) * 18, rubM); continue; }
      const fi = (rnd() * 4) | 0, ci = (rnd() * BPAL.length) | 0, m = bmat(ci, fi);
      const tall = rnd() > .74, h = tall ? 28 + rnd() * 26 : 8 + rnd() * 16, w = 17 + rnd() * (lot - 17), d = 17 + rnd() * (lot - 17);
      const x = lx + (rnd() - .5) * (lot - w), z = lz + (rnd() - .5) * (lot - d), y0 = CURB;
      box(w, h, d, x, y0 + h / 2, z, m, [w / 9, h / 7]);
      box(w + .5, .6, d + .5, x, y0 + h + .3, z, roofM);
      if (rnd() > .5) { const th = 3 + rnd() * 5; box(w * .6, th, d * .6, x, y0 + h + .6 + th / 2, z, bmat((rnd() * BPAL.length) | 0, (rnd() * 4) | 0), [w * .06, th / 7]); }
      if (rnd() > .45) cyl(1, 1.1, 1.8, 8, x + (rnd() - .5) * w * .5, y0 + h + 1.5, z + (rnd() - .5) * d * .5, tankM);
      if (rnd() > .4) box(1.6, 1, 1.2, x + (rnd() - .5) * w * .6, y0 + h + 1.1, z + (rnd() - .5) * d * .6, acM);
      if (rnd() > .7) box(.15, 3 + rnd() * 3, .15, x, y0 + h + 2.5, z, antM);
      // shopfront on the faces toward the streets (outer faces of the block)
      const sx = a ? 1 : -1, sz = b ? 1 : -1;
      if (rnd() > .2) { box(.4, 3.4, d * .96, x + sx * (w / 2 + .1), y0 + 1.9, z, shopM, [d / 6, 1]); if (rnd() > .4) box(.15, 1.4 + rnd() * 1.4, .6, x + sx * (w / 2 + .5), y0 + 4.8 + rnd() * 2, z + (rnd() - .5) * d * .6, neonM(neonCols[(rnd() * 4) | 0])); }
      if (rnd() > .35) box(w * .96, 3.4, .4, x, y0 + 1.9, z + sz * (d / 2 + .1), shopM, [w / 6, 1]);
      colliders.push({ x0: x - w / 2 - .25, x1: x + w / 2 + .25, z0: z - d / 2 - .25, z1: z + d / 2 + .25, h: y0 + h });
      bld.push({ x, z, w, d, h });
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
        cyl(.1, .14, 7, 6, px, CURB + 3.5, pz, lampM);
        const gx = horiz ? px : px - dir * .8, gz = horiz ? pz - dir * .8 : pz; sph(.35, gx, CURB + 7, gz, glowM);
      }
      for (let t = -24; t <= 24; t += 8) {
        const off = BLOCK / 2 - 2.8; const r = rnd(); const px = horiz ? cx + t + (rnd() - .5) * 4 : cx + dir * off, pz = horiz ? cz + dir * off : cz + t + (rnd() - .5) * 4;
        if (r < .22) box(.55, .9, .55, px, CURB + .45, pz, binM); else if (r < .32) cyl(.14, .16, .8, 8, px, CURB + .4, pz, hydM);
        else if (r < .4) for (let k = 0; k < 4; k++) cyl(.09, .09, .8, 6, horiz ? px + k * 1.4 : px, CURB + .4, horiz ? pz : pz + k * 1.4, barM);
        else if (r < .46) { const jw = horiz ? 2.2 : .7, jd = horiz ? .7 : 2.2; box(jw, .7, jd, px, CURB + .35, pz, jerseyM); }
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(NB * PITCH + 160, NB * PITCH + 160), new THREE.MeshStandardMaterial({ map: asphalt, roughness: .92, metalness: .02 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  let tris = 0;
  for (const [m, list] of batch) { const g = BGU.mergeGeometries(list, false); tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; const me = new THREE.Mesh(g, m); me.castShadow = m !== glowM; me.receiveShadow = true; me.userData.static = 1; scene.add(me); }
  // far skyline ring: dark tall boxes outside the playable area so the edge doesn't read as a void
  { const ring = []; const rm = plain(0x15181f, .9); for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2, r = HALF + 60 + rnd() * 80, h = 30 + rnd() * 80; const g = new THREE.BoxGeometry(24 + rnd() * 20, h, 24 + rnd() * 20); g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r); const p = g.attributes.position, col = new Float32Array(p.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); ring.push(g); } scene.add(new THREE.Mesh(BGU.mergeGeometries(ring), rm)); }

  // ---------- minimap prerender ----------
  const MS = 2; const mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = Math.ceil((HALF * 2 + 40) * MS);
  { const g = mmBase.getContext('2d'); const o = mmBase.width / 2; g.fillStyle = '#1b1e25'; g.fillRect(0, 0, mmBase.width, mmBase.height);
    for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) { g.fillStyle = '#343842'; g.fillRect(o + (bc(i) - BLOCK / 2) * MS, o + (bc(j) - BLOCK / 2) * MS, BLOCK * MS, BLOCK * MS); }
    for (const b of bld) { const k = Math.min(1, b.h / 50); g.fillStyle = `rgb(${90 + k * 80},${100 + k * 70},${130 + k * 60})`; g.fillRect(o + (b.x - b.w / 2) * MS, o + (b.z - b.d / 2) * MS, b.w * MS, b.d * MS); }
    g.fillStyle = '#d9b84a'; g.fillRect(o + (bc(2) - 3) * MS, o + (bc(2) - 3) * MS, 6 * MS, 6 * MS); }
  const mg = mmEl.getContext('2d');
  const drawMini = () => {
    const S = mmEl.width, o = mmBase.width / 2, R = 60;
    mg.save(); mg.clearRect(0, 0, S, S); mg.beginPath(); mg.arc(S / 2, S / 2, S / 2, 0, 7); mg.clip();
    mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.scale(S / (R * 2), S / (R * 2)); mg.translate(-player.x, -player.z);
    mg.drawImage(mmBase, -o / MS, -o / MS, mmBase.width / MS, mmBase.height / MS);
    for (const e of enemies) if ((hostile || (drones && e.kind === 'drone')) && !e.dead && Math.abs(e.x - player.x) < 70 && Math.abs(e.z - player.z) < 70) { mg.fillStyle = e.kind === 'drone' ? '#ffa030' : e.kind === 'robot' ? '#e050ff' : '#ff4a3a'; mg.beginPath(); mg.arc(e.x, e.z, 2.6, 0, 7); mg.fill(); }
    for (const k of pickups) if (k.on && Math.abs(k.x - player.x) < 70 && Math.abs(k.z - player.z) < 70) { mg.fillStyle = k.type === 'cell' ? '#4ad8ff' : '#35e08a'; mg.beginPath(); mg.arc(k.x, k.z, 2.4, 0, 7); mg.fill(); }
    if (mTarget) { const dx = mTarget.x - player.x, dz = mTarget.z - player.z, d = Math.hypot(dx, dz), k = d > 52 ? 52 / d : 1; mg.save(); mg.translate(player.x + dx * k, player.z + dz * k); mg.rotate(Math.PI / 4 - yaw); mg.fillStyle = '#ffd02a'; mg.strokeStyle = '#000'; mg.lineWidth = .8; mg.fillRect(-3, -3, 6, 6); mg.strokeRect(-3, -3, 6, 6); mg.restore(); }
    mg.restore();
    mg.save(); mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.rotate(Math.PI - player.face); mg.fillStyle = '#35e0a8'; mg.strokeStyle = '#04201a'; mg.lineWidth = 2; mg.beginPath(); mg.moveTo(0, -14); mg.lineTo(10, 11); mg.lineTo(0, 5); mg.lineTo(-10, 11); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
    mg.save(); mg.translate(S / 2, S / 2); mg.rotate(yaw); mg.fillStyle = '#ff6a5a'; mg.font = 'bold 20px sans-serif'; mg.textAlign = 'center'; mg.fillText('N', 0, -S / 2 + 24); mg.restore();
  };

  // ---------- characters ----------
  const player = { x: streetC(4), z: 60, vx: 0, vz: 0, face: Math.PI, hp: 20, maxHp: 20, kills: 0, cells: 0, ammo: 30, reload: 0, fireT: 0, dead: false, hurtT: 0 };
  let yaw = 0, pitch = .3, dist = 5.4, camDist = 5.4;
  let hero = null; const mixers = []; const A = {};
  const MAP = { Idle: 'Pistol_Idle_Loop', Walking: 'Walk_Loop', Running: 'Jog_Fwd_Loop', Shoot: 'Pistol_Shoot', Hit: 'Hit_Chest', Death: 'Death01' };
  const loader = new GLTFLoader(); const load = n => new Promise((res, rej) => loader.load(ASSET(n), res, undefined, rej));
  const buildChar = opt => {
    const o = SU.clone(A.body); const bones = {}; o.traverse(m => { if (m.isBone) bones[m.name] = m; });
    o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.frustumCulled = false; m.castShadow = !opt.noShadow; if (m.name.indexOf('SuperHero') >= 0 || m.name.indexOf('Retopology') >= 0) m.material.color.set(opt.skin); } });
    const rebind = (src, pred, tint) => { const c = SU.clone(src); const parts = []; c.traverse(m => { if (m.isSkinnedMesh) parts.push(m); });
      for (const m of parts) { const pn = (m.parent && m.parent.name ? m.parent.name : '') + '|' + m.name; if (!pred(pn)) continue; if (Array.isArray(m.material)) m.material = m.material[0]; const sk = new THREE.Skeleton(m.skeleton.bones.map(b => bones[b.name] || b), m.skeleton.boneInverses); m.material = m.material.clone(); if (tint != null && m.material.name !== 'MI_Regular_Male') m.material.color.set(tint); if (opt.emis) { m.material.emissive = new THREE.Color(opt.emis); m.material.emissiveIntensity = .55; } m.frustumCulled = false; m.castShadow = !opt.noShadow; m.bind(sk, m.bindMatrix); o.add(m); } };
    rebind(A.outfit, n => (opt.enemy ? /Ranger/.test(n) && !/Hood/.test(n) : /Peasant/.test(n) && !/Hood/.test(n)), opt.cloth);
    rebind(A.gear, n => /Vest/.test(n) || /Backpack/.test(n) && !opt.enemy || (opt.helmet && /Helmet/.test(n)), opt.gear);
    if (opt.hair) { for (const m of A.hairMeshes) { const h = SU.clone(m); const sk = new THREE.Skeleton(m.skeleton.bones.map(b => bones[b.name] || b), m.skeleton.boneInverses); h.material = m.material.clone(); h.material.color.set(opt.hair); h.frustumCulled = false; h.bind(sk, m.bindMatrix); o.add(h); } }
    const hand = bones['hand_r']; let gun = null; if (hand) { gun = new THREE.Mesh(new THREE.BoxGeometry(.04, .08, .16), new THREE.MeshStandardMaterial({ color: 0x1a1a1a })); gun.position.set(0, 0, .06); hand.add(gun); }
    o.scale.setScalar(A.base * (opt.scale || 1)); const mx = new THREE.AnimationMixer(o); mixers.push(mx);
    const act = n => mx.clipAction(THREE.AnimationClip.findByName(A.anims, MAP[n] || n), o);
    const c = { o, mx, cur: null, once: false, hand, bones,
      play(n, once) { if (this.cur === n) return; if (this.once && !once && this.cur !== 'Death') { /* let one-shots end */ } const a = act(n); a.reset().setEffectiveWeight(1); if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } a.play(); if (this.cur) act(this.cur).fadeOut(.15); a.fadeIn(.15); this.cur = n; } };
    return c;
  };
  const metal = c => new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: .6 });
  const glowM2 = c => new THREE.MeshBasicMaterial({ color: c, fog: true });
  const mkDrone = () => {
    const o = new THREE.Group(), inner = new THREE.Group(); o.add(inner);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.38, 12, 9), metal(0x3a4048)); body.scale.set(1, .55, 1.1); inner.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.52, .05, 6, 18), metal(0x22262c)); ring.rotation.x = Math.PI / 2; inner.add(ring);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.13, 8, 6), glowM2(0xff3a2a)); eye.position.set(0, 0, .4); inner.add(eye);
    const rot = new THREE.Group(); rot.position.y = .26; for (const a of [0, Math.PI / 2]) { const bl = new THREE.Mesh(new THREE.BoxGeometry(1, .02, .07), metal(0x15171b)); bl.rotation.y = a; rot.add(bl); } inner.add(rot);
    for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(.08, .2, .08), metal(0x22262c)); f.position.set(sx * .3, -.25, 0); inner.add(f); }
    o.scale.setScalar(1.25);
    return { o, cur: null, once: false, hand: null, gy: 2.4, play() {}, ph: Math.random() * 6, tick(dt, e) { this.ph += dt; rot.rotation.y += dt * 40; if (!e.dead) { inner.position.y = 2.3 + Math.sin(this.ph * 2) * .15; inner.rotation.z = Math.sin(this.ph * 1.3) * .08; } else { inner.position.y = Math.max(.3, inner.position.y - 7 * dt); inner.rotation.z += dt * 3; rot.rotation.y += 0; } }, reset() { inner.rotation.z = 0; inner.position.y = 2.3; } };
  };
  const mkRobot = (sc = 1, tone = 0) => {
    const o = new THREE.Group(), inner = new THREE.Group(); o.add(inner);
    const dk = metal(tone ? 0x3b2f32 : 0x30353d), md = metal(tone ? 0x5a4448 : 0x4a505a), vis = glowM2(0xff3020);
    const box = (w, h, d, x, y, z, m, p) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); (p || inner).add(q); q.castShadow = false; return q; };
    box(.85, 1.0, .5, 0, 1.25, 0, md); box(.5, .22, .06, 0, 1.4, .27, vis); box(.45, .32, .42, 0, 1.98, 0, dk); box(.32, .08, .05, 0, 2.0, .22, vis); box(1.0, .18, .55, 0, 1.78, 0, dk);
    const lg = [-1, 1].map(sx => { const g = new THREE.Group(); g.position.set(sx * .23, .8, 0); inner.add(g); box(.3, .85, .34, 0, -.4, 0, dk, g); return g; });
    for (const sx of [-1, 1]) box(.2, .85, .22, sx * .58, 1.25, 0, dk); box(.12, .12, .55, .58, 1.0, .3, md);
    o.scale.setScalar(1.15 * sc);
    return { o, cur: null, once: false, hand: null, gy: 1.6, play() {}, ph: Math.random() * 6, tick(dt, e, sp) { this.ph += dt * (sp > .3 ? 6 : 0); lg[0].rotation.x = Math.sin(this.ph) * .5; lg[1].rotation.x = -Math.sin(this.ph) * .5; if (e.dead) inner.rotation.x = Math.max(-1.45, inner.rotation.x - dt * 3.2); }, reset() { inner.rotation.x = 0; } };
  };
  const SKINS = [0xc89a78, 0xb98562, 0xa87650, 0xd2a888, 0x8f6446];
  const HAIRC = [0x1a1410, 0x2a1d14, 0x0f0c0a];
  const enemies = []; const ENEMY_N = 24;
  Promise.all([load('body.glb'), load('ual.glb'), load('outfit.glb'), load('gear.glb'), load('hair_buzzed.glb')]).then(([bd, ual, of, gr, hr]) => {
    const bb = new THREE.Box3().setFromObject(bd.scene); A.base = 1.8 / (bb.max.y - bb.min.y);
    A.body = bd.scene; A.anims = ual.animations; A.outfit = of.scene; A.gear = gr.scene; A.hairMeshes = []; hr.scene.traverse(m => { if (m.isSkinnedMesh) A.hairMeshes.push(m); });
    hero = buildChar({ skin: SKINS[0], cloth: 0xa9b4a0, gear: 0x3a4238, hair: HAIRC[0] }); hero.play('Idle'); scene.add(hero.o);
    for (let i = 0; i < ENEMY_N; i++) {
      const kind = i < 14 ? 'soldier' : i < 20 ? 'drone' : 'robot';
      let c, E;
      if (kind === 'soldier') {
        c = mkRobot(.85 + rnd() * .12, 1);
        E = { cy: 1.25, hold: 11, range: 18, dmg: 1, cool: [.8, .6], run: 4.4, pat: 1.6, hp0: 5 };
      } else if (kind === 'drone') { c = mkDrone(); E = { cy: 2.5, hold: 9, range: 15, dmg: 1, cool: [1.5, .7], run: 5, pat: 2.2, hp0: 2 }; }
      else { c = mkRobot(1.3, 0); E = { cy: 1.5, hold: 8, range: 14, dmg: 2, cool: [1.5, .6], run: 2.8, pat: 1.1, hp0: 9 }; }
      const e = Object.assign({ sus: 0, ind: null, kind, c, x: 0, z: 0, hp: 5, state: 'patrol', tx: 0, tz: 0, wait: 0, fireT: 1 + rnd(), alert: 0, dead: false, deadT: 0, stuck: 0, dodge: 0, hitT: 0, home: 0, face: 0, lx: 0, lz: 0, on: true }, E);
      e.ind = new THREE.Sprite(new THREE.SpriteMaterial({ map: qTex, transparent: true, depthTest: false, fog: false })); e.ind.scale.setScalar(.6); e.ind.visible = false; e.ind.renderOrder = 998; scene.add(e.ind); spawnAt(e); c.play('Idle'); scene.add(c.o); enemies.push(e);
    }
    loadEl.style.opacity = 0; setTimeout(() => loadEl.remove(), 600);
  }).catch(e => { loadEl.textContent = 'مش قادرين نحمّل ملفات اللعبة. جرّب تاني.'; console.error(e); });

  // ---------- input ----------
  const inp = { x: 0, y: 0, run: false }; const keys = {};
  let moveT = null, lookT = null; const mv = { cx: 0, cy: 0 };
  const rect = () => ROOT.getBoundingClientRect();
  on('pointerdown', ui, e => {
    if (e.target === mmEl || (e.target.closest && e.target.closest('button'))) return;
    const r = rect(), x = e.clientX - r.left, y = e.clientY - r.top;
    try { ui.setPointerCapture(e.pointerId); } catch (_) {}
    if (x < r.width * .5 && moveT === null) { moveT = e.pointerId; mv.cx = x; mv.cy = y; stick.style.display = 'block'; stick.style.left = (x - 52) + 'px'; stick.style.top = (y - 52) + 'px'; stick.firstChild.style.transform = ''; }
    else if (lookT === null) { lookT = e.pointerId; mv.lx = e.clientX; mv.ly = e.clientY; }
    hint.style.opacity = 0;
  });
  setTimeout(() => { hint.style.opacity = 0; }, 12000);
  on('pointermove', ui, e => {
    const r = rect();
    if (e.pointerId === moveT) { let dx = e.clientX - r.left - mv.cx, dy = e.clientY - r.top - mv.cy; const R = 46, l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; } stick.firstChild.style.transform = `translate(${dx}px,${dy}px)`; inp.x = dx / R; inp.y = -dy / R; }
    else if (e.pointerId === lookT) { yaw -= (e.clientX - mv.lx) * .0052; pitch = Math.max(.02, Math.min(1.1, pitch + (e.clientY - mv.ly) * .0042)); mv.lx = e.clientX; mv.ly = e.clientY; }
  });
  const up = e => { if (e.pointerId === moveT) { moveT = null; inp.x = inp.y = 0; stick.style.display = 'none'; } if (e.pointerId === lookT) lookT = null; };
  on('pointerup', ui, up); on('pointercancel', ui, up);
  on('keydown', window, e => { keys[e.code] = 1; hint.style.opacity = 0; }); on('keyup', window, e => { keys[e.code] = 0; });
  on('blur', window, () => { for (const k in keys) keys[k] = 0; inp.x = inp.y = 0; });

  // ---------- simulation ----------
  const clampCam = () => { pitch = Math.max(.02, Math.min(1.1, pitch)); };
  const collide = (x, z, r) => {
    for (let it = 0; it < 3; it++) for (const c of colliders) {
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
  let armed = false, hostile = false, drones = false;
  const hud = document.createElement('div'); hud.style.cssText = 'position:absolute;left:10px;top:10px;width:150px;pointer-events:none;text-shadow:0 1px 4px #000;font-size:12px';
  hud.innerHTML = '<div style="display:flex;justify-content:space-between"><span>الصحة</span><b id="hpn">20</b></div><div style="height:8px;background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.3);border-radius:4px;margin-top:2px;overflow:hidden"><div id="hpb" style="height:100%;width:100%;background:linear-gradient(90deg,#1fd6a0,#3be8c0)"></div></div><div style="margin-top:6px">إصابات: <b id="kn">0</b></div>';
  ui.appendChild(hud);
  const ammoEl = document.createElement('div'); ammoEl.style.cssText = 'position:absolute;right:14px;bottom:12px;pointer-events:none;font-size:20px;font-weight:700;text-shadow:0 1px 6px #000;direction:rtl;text-align:right'; ui.appendChild(ammoEl);
  const vig = document.createElement('div'); vig.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(120,0,0,0) 45%,rgba(200,10,10,.75) 100%)'; ui.appendChild(vig);
  const deadEl = document.createElement('div'); deadEl.style.cssText = 'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:rgba(10,0,0,.6);font-size:26px;font-weight:700;gap:14px'; deadEl.innerHTML = '<div>اتصابت</div><button style="font-size:16px;padding:10px 26px;border-radius:10px;border:1px solid #8cf;background:#123;color:#eaf2ff">كمّل</button>'; ui.appendChild(deadEl);
  const $ = id => hud.querySelector('#' + id);
  const hpb = $('hpb'), hpn = $('hpn'), kn = $('kn');
  const updHud = () => { hpb.style.width = Math.max(0, player.hp / player.maxHp * 100) + '%'; hpn.textContent = Math.max(0, Math.ceil(player.hp)); kn.textContent = player.kills; ammoEl.innerHTML = !armed ? '' : '<div style="font-size:11px;font-weight:400;opacity:.8">' + weapon.name + '</div><div style="direction:ltr">' + (player.reload > 0 ? 'تعبئة...' : player.ammo + ' / ∞') + '</div>'; hpb.style.background = player.hp < 6 ? 'linear-gradient(90deg,#e84a3a,#ff7a5a)' : 'linear-gradient(90deg,#1fd6a0,#3be8c0)'; };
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
  function spawnAt(e) { const [x, z] = spawnPoint(); e.x = x; e.z = z; e.hp = e.hp0; e.dead = false; e.deadT = 0; e.alert = 0; e.tx = 0; e.tz = 0; e.wait = rnd() * 2; e.o = e.c.o; e.c.o.position.set(x, groundY(x, z), z); e.c.o.visible = true; if (e.c.reset) e.c.reset(); if (e.c.cur === 'Death') e.c.play('Idle'); e.c.once = false; }
  const pickups = [];
  const mkPick = (x, z, respawn, type) => { const g = new THREE.Group(); const col = type === 'cell' ? 0x4ad8ff : 0x35e08a; const m = new THREE.MeshBasicMaterial({ color: col }); if (type === 'cell') { g.add(new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, .55, 10), m), new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })).translateY(.33)); } else { g.add(new THREE.Mesh(new THREE.BoxGeometry(.55, .18, .18), m), new THREE.Mesh(new THREE.BoxGeometry(.18, .55, .18), m)); } const base = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .06, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .35, depthWrite: false })); base.position.y = -.55; g.add(base); g.position.set(x, 1.1, z); scene.add(g); pickups.push({ g, x, z, on: true, t: 0, respawn, type: type || 'health' }); };
  const hurtPlayer = n => { if (player.dead) return; audio.play('playerHit'); player.hp -= n; player.hurtT = .35; if (player.hp <= 0) { player.hp = 0; player.dead = true; hero && hero.play('Death', true); deadEl.style.display = 'flex'; } };
  deadEl.querySelector('button').addEventListener('click', () => { player.hp = player.maxHp; player.dead = false; player.ammo = weapon.mag; player.reload = 0; player.x = streetC(4); player.z = 60; player.vx = player.vz = 0; deadEl.style.display = 'none'; if (hero) hero.play('Idle'); for (const e of enemies) e.alert = 0; });
  let pickInit = false; const killEnemy = e => { e.dead = true; e.deadT = 0; e.c.play('Death', true); e.c.once = true; player.kills++; audio.play('enemyDie'); if (Math.random() < .3) mkPick(e.x, e.z, false, 'health'); };
  let tgt = null, tgtT = 0, heroShoot = 0;
  const combat = dt => {
    if (!pickInit && hero) { pickInit = true; for (let i = 0; i < 10; i++) { const [x, z] = spawnPoint(); mkPick(x, z, true, 'health'); } for (const [x, z] of [[-37, -40], [-37, 30], [37, -30], [37, 40], [0, -37]]) mkPick(x, z, false, 'cell'); }
    if (player.hurtT > 0) player.hurtT -= dt; vig.style.opacity = Math.min(1, Math.max(0, player.hurtT / .35) + (player.hp < 6 && !player.dead ? .25 + .1 * Math.sin(time * 6) : 0));
    // player auto-fire
    tgtT -= dt; if (!armed) tgt = null; else if (tgtT <= 0) { tgtT = .15; tgt = null; let bd = weapon.range; for (const e of enemies) { if (e.dead || !e.c.o.visible) continue; const d = Math.hypot(e.x - player.x, e.z - player.z); if (d < bd && los(player.x, player.z, e.x, e.z)) { bd = d; tgt = e; } } }
    if (tgt && (tgt.dead || Math.hypot(tgt.x - player.x, tgt.z - player.z) > weapon.range + 2)) tgt = null;
    player.fireT -= dt; if (heroShoot > 0) heroShoot -= dt;
    if (player.reload > 0) { player.reload -= dt; if (player.reload <= 0) player.ammo = weapon.mag; }
    if (tgt && !player.dead && hero) {
      const tf = Math.atan2(tgt.x - player.x, tgt.z - player.z); let d = tf - player.face; d = Math.atan2(Math.sin(d), Math.cos(d)); player.face += d * (1 - Math.exp(-dt / .05));
      if (player.reload <= 0 && player.fireT <= 0) { if (player.ammo <= 0) player.reload = weapon.reload; else {
        player.ammo--; player.fireT = weapon.rate; audio.play('shot'); for (const q of enemies) if (!q.dead && q.alert <= 0 && Math.hypot(q.x - player.x, q.z - player.z) < 26) q.sus = Math.max(q.sus, .6); heroShoot = .25; const [gx, gy, gz] = gunPos(hero); const hit = Math.random() < weapon.acc; const ex = tgt.x + (hit ? 0 : (Math.random() - .5) * 1.5), ez = tgt.z + (hit ? 0 : (Math.random() - .5) * 1.5);
        tracer(gx, gy, gz, ex, tgt.cy, ez, weapon.tr); flash(gx, gy, gz, weapon.col);
        if (hit) { tgt.hp -= 1; tgt.alert = 5; audio.play('hit'); puff(tgt.x, tgt.cy, tgt.z, 5); if (tgt.hp <= 0) killEnemy(tgt); else if (tgt.hitT <= 0) { tgt.hitT = .45; tgt.c.play('Hit', true); tgt.c.once = true; } }
      } }
    }
    updHud();
    // enemies
    for (const e of enemies) {
      if (!(hostile || (drones && e.kind === 'drone'))) { e.c.o.visible = false; if (e.ind) e.ind.visible = false; continue; }
      const dpx = player.x - e.x, dpz = player.z - e.z, dp = Math.hypot(dpx, dpz);
      if (dp > 110) { e.c.o.visible = false; if (e.ind) e.ind.visible = false; continue; }
      if (e.dead) { if (e.ind) e.ind.visible = false; e.deadT += dt; if (e.c.tick) e.c.tick(dt, e, 0); e.c.o.visible = e.deadT < 9; if (e.deadT > 3) e.c.o.position.y -= dt * .35; if (e.deadT > 20) spawnAt(e); continue; }
      e.c.o.visible = true; e.losT = (e.losT || 0) - dt; if (e.losT <= 0) { e.losT = .25 + Math.random() * .1; e.los = dp < 40 && los(e.x, e.z, player.x, player.z); }
      if (e.alert <= 0) { if (e.los && dp < 30 && !player.dead) e.sus += dt * (e.kind === 'drone' ? 1.6 : e.kind === 'robot' ? .7 : 1); else e.sus = Math.max(0, e.sus - dt * .5); if (e.sus >= 1) { e.alert = 4; e.sus = 0; } }
      else { if (e.los && dp < 30 && !player.dead) e.alert = 4; e.alert -= dt; }
      if (e.ind) { const sh = e.alert > 0 || e.sus > .05; e.ind.visible = sh; if (sh) { e.ind.material.map = e.alert > 0 ? eTex : qTex; e.ind.position.set(e.x, e.cy + 1.1, e.z); } } if (e.hitT > 0) e.hitT -= dt; if (e.shootT > 0) e.shootT -= dt;
      let dx = 0, dz = 0, sp = 0;
      if (e.hitT > 0) { /* flinch */ }
      else if (e.alert > 0 && !player.dead) {
        const tf = Math.atan2(dpx, dpz); let d = tf - e.face; d = Math.atan2(Math.sin(d), Math.cos(d)); e.face += d * (1 - Math.exp(-dt / .1));
        if (dp > e.hold || !e.los) { sp = dp > 22 ? e.run : e.run * .7; dx = dpx / dp; dz = dpz / dp; }
        else { e.fireT -= dt; if (e.fireT <= 0 && dp <= e.range) { e.fireT = e.cool[0] + Math.random() * e.cool[1]; audio.play('shot'); e.shootT = .3; const [gx, gy, gz] = gunPos(e.c); const hit = Math.random() < .62; tracer(gx, gy, gz, player.x + (hit ? 0 : (Math.random() - .5) * 2), 1.2, player.z + (hit ? 0 : (Math.random() - .5) * 2), 1); flash(gx, gy, gz, 0xff5a3a); if (hit) hurtPlayer(e.dmg); } }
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
    for (const k of pickups) { if (!k.on) { k.t -= dt; if (k.respawn && k.t <= 0) { k.on = true; k.g.visible = true; } continue; } k.g.rotation.y += dt * 2; k.g.position.y = 1.1 + Math.sin(time * 2 + k.x) * .12; if (!player.dead && Math.hypot(k.x - player.x, k.z - player.z) < 1.6 && (k.type === 'cell' || player.hp < player.maxHp)) { if (k.type === 'cell') { player.cells++; banner('خلية طاقة ' + player.cells); } else player.hp = Math.min(player.maxHp, player.hp + 8); audio.play('pickup'); k.on = false; k.g.visible = false; k.t = 40; if (!k.respawn) { scene.remove(k.g); k.t = 1e9; } } }
  };

  // ---------- landmark: comms tower in the centre plaza ----------
  const TOWER = { x: 0, z: 12 }; let towerLight = null;
  { const tm = metal(0x6a7078); const tx = bc(2) + 9, tz = bc(2) + 9; const g = new THREE.Group();
    const post = (x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.35, 52, .35), tm); m.position.set(x, 26, z); g.add(m); };
    post(-1.4, -1.4); post(1.4, -1.4); post(-1.4, 1.4); post(1.4, 1.4);
    for (let y = 4; y < 50; y += 6) for (const [w, d, x, z] of [[3, .16, 0, -1.4], [3, .16, 0, 1.4], [.16, 3, -1.4, 0], [.16, 3, 1.4, 0]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, .16, d), tm); m.position.set(x, y, z); g.add(m); }
    towerLight = new THREE.Mesh(new THREE.SphereGeometry(.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3020, fog: false })); towerLight.position.y = 53; g.add(towerLight);
    g.position.set(tx, 0, tz); scene.add(g); colliders.push({ x0: tx - 2, x1: tx + 2, z0: tz - 2, z1: tz + 2, h: 50 }); TOWER.x = tx - 6; TOWER.z = tz - 6; }
  // ---------- missions ----------
  // Titan Robotics Facility + Unit-042 (rough stand-in: a sign, cones and one standing robot)
  const BANK = { x: streetC(3), z: streetC(1) }; 
  { const g = new THREE.Group(); const sc = document.createElement('canvas'); sc.width = 512; sc.height = 128; const x = sc.getContext('2d'); x.fillStyle = '#10161e'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#ffb020'; x.lineWidth = 6; x.strokeRect(4, 4, 504, 120); x.fillStyle = '#ffb020'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.fillText('QUANTUM BANK', 256, 62); x.font = '28px sans-serif'; x.fillStyle = '#9fb4c8'; x.fillText('FINANCIAL DISTRICT', 256, 104);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), side: THREE.DoubleSide })); board.position.set(0, 6, 0); g.add(board);
    for (const sx of [-4.2, 4.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.3, 7, .3), new THREE.MeshStandardMaterial({ color: 0x2a2f36 })); p.position.set(sx, 3.5, 0); g.add(p); }
    g.position.set(BANK.x, 0, BANK.z - 6); scene.add(g);
    const cm = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x401800 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(.28, .7, 8), cm); c.position.set(BANK.x + Math.cos(a) * 3.2, .35, BANK.z + Math.sin(a) * 3.2); scene.add(c); }
    const ringM = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 32), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false })); ringM.rotation.x = -Math.PI / 2; ringM.position.set(BANK.x, .06, BANK.z); scene.add(ringM); }
  let scanned = false;
  const MISSIONS = [
    { t: 'Lost Signal', d: 'الإشارة اتقطعت. اوصل لبرج الاتصالات القريب', type: 'reach', get x() { return TOWER.x; }, get z() { return TOWER.z; }, r: 7 },
    { t: 'قطع إلكترونية', d: 'اجمع 3 بطاريات وقطع إلكترونية (الدايرة الزرقا على الخريطة)', type: 'collect', n: 3, ok: 'لقيت Pulse Pistol. التصويب تلقائي' },
    { t: 'Security Drone', d: 'طيارة أمن ظهرت. اقضِ على 2 منها', type: 'kill', n: 2, drones: true },
    { t: 'شغّل الإرسال', d: 'ارجع لبرج الاتصالات وصلّح الدايرة عشان ترجع الإشارة', type: 'hack', get x() { return TOWER.x; }, get z() { return TOWER.z; }, r: 6 },
    { t: 'آلات AEGIS', d: 'الإشارة رجعت وآلات AEGIS اتحركت. اقضِ على 6 منها', type: 'kill', n: 6 },
    { t: 'Financial District', d: 'كمّل للحي المالي عند Quantum Bank', type: 'reach', get x() { return BANK.x; }, get z() { return BANK.z; }, r: 9, ok: 'وصلت الحي المالي' },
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
  const newPuzzle = () => { do { rot = BASE.map((row, r) => row.map((k, c) => (Math.random() * 4) | 0)); } while (checkP()); const gr = pz.querySelector('.g'); gr.innerHTML = ''; BASE.forEach((row, r) => row.forEach((k, c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; cv.style.cssText = 'border:1px solid #4ad8ff;border-radius:6px;touch-action:none'; drawTile(cv, k, rot[r][c], false); cv.addEventListener('click', () => { rot[r][c] = (rot[r][c] + 1) % 4; audio.play('ui'); drawTile(cv, k, rot[r][c], false); if (checkP()) { puzzleSolved = true; for (const cc of gr.children) cc.style.borderColor = '#35e08a'; setTimeout(() => { pz.style.display = 'none'; puzzleOn = false; }, 700); } }); gr.appendChild(cv); })); };
  hackBtn.addEventListener('click', () => { puzzleOn = true; puzzleSolved = false; newPuzzle(); pz.style.display = 'flex'; hackBtn.style.display = 'none'; audio.play('ui'); });
  pz.querySelector('.x').addEventListener('click', () => { pz.style.display = 'none'; puzzleOn = false; });
  let mIdx = 0, mKills0 = 0, mTarget = null, mDone = false;
  const objEl = document.createElement('div'); objEl.style.cssText = 'position:absolute;top:54px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:5px 12px;background:rgba(8,14,24,.55);border:1px solid rgba(140,200,255,.35);border-radius:8px;font-size:13px;pointer-events:none;max-width:92%;white-space:normal;text-align:center;text-shadow:0 1px 3px #000'; ui.appendChild(objEl);
  const arrow = document.createElement('div'); arrow.textContent = '▲'; arrow.style.cssText = 'color:#ffd02a;font-size:16px;transition:none'; objEl.appendChild(arrow);
  const objTxt = document.createElement('div'); objEl.appendChild(objTxt);
  const banEl = document.createElement('div'); banEl.style.cssText = 'position:absolute;top:28%;left:0;right:0;text-align:center;font-size:20px;font-weight:700;text-shadow:0 2px 8px #000;pointer-events:none;opacity:0;transition:opacity .4s'; ui.appendChild(banEl);
  let banT = 0; const banner = t => { banEl.textContent = t; banEl.style.opacity = 1; banT = 2.6; };
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 60, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd02a, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.visible = false; scene.add(beam);
  const setMission = i => { mIdx = i; mKills0 = player.kills; const m = MISSIONS[i]; if (!m) { mDone = true; mTarget = null; beam.visible = false; objTxt.textContent = 'خلصت كل المهمات المتاحة. باقي المراحل قريب'; arrow.style.display = 'none'; return; } mTarget = (m.type === 'reach' || m.type === 'hack') ? { x: m.x, z: m.z } : null; if (mTarget) { beam.position.set(m.x, 30, m.z); beam.visible = true; } else beam.visible = false; };
  const updMission = () => {
    objEl.style.visibility = puzzleOn ? 'hidden' : ''; { const wh = hostile, wd = drones; armed = mIdx >= 2; drones = mIdx >= 2; hostile = mIdx >= 4; for (const e of enemies) if ((hostile && !wh && e.kind !== 'drone') || (drones && !wd && e.kind === 'drone')) spawnAt(e); } const m = MISSIONS[mIdx]; if (!m) return; let prog = '', done = false, ax = null, az = null;
    if (m.type === 'hack') { const d = Math.hypot(m.x - player.x, m.z - player.z); prog = Math.round(d) + 'م'; ax = m.x; az = m.z; hackBtn.style.display = d < m.r && !puzzleOn ? '' : 'none'; done = puzzleSolved; }
    else if (m.type === 'reach') { const d = Math.hypot(m.x - player.x, m.z - player.z); prog = Math.round(d) + 'م'; done = d < m.r; ax = m.x; az = m.z; }
    else if (m.type === 'collect') { prog = Math.min(player.cells, m.n) + '/' + m.n; done = player.cells >= m.n; let bd = 1e9; for (const k of pickups) if (k.on && k.type === 'cell') { const d = Math.hypot(k.x - player.x, k.z - player.z); if (d < bd) { bd = d; ax = k.x; az = k.z; } } mTarget = ax != null ? { x: ax, z: az } : null; }
    else if (m.type === 'kill') { const n = player.kills - mKills0; prog = Math.min(n, m.n) + '/' + m.n; done = n >= m.n; mTarget = null; }
    objTxt.innerHTML = '<b>' + m.t + '</b>: ' + m.d + ' <span style="opacity:.8">(' + prog + ')</span>';
    if (ax != null) { arrow.style.display = ''; const dx = ax - player.x, dz = az - player.z, f = [-Math.sin(yaw), -Math.cos(yaw)], r = [Math.cos(yaw), -Math.sin(yaw)]; arrow.style.transform = 'rotate(' + Math.atan2(dx * r[0] + dz * r[1], dx * f[0] + dz * f[1]) + 'rad)'; } else arrow.style.display = 'none';
    if (done && !player.dead) { audio.play('pickup'); banner(m.ok || ('تمت المهمة: ' + m.t)); setMission(mIdx + 1); doSave(false); puzzleSolved = false; if (MISSIONS[mIdx]) setTimeout(() => banner('مهمة جديدة: ' + MISSIONS[mIdx].t), 1800); else setTimeout(() => banner('خلصت المهمات. باقي المراحل قريب'), 1800); }
  };
  const helpB = document.createElement('button'); helpB.textContent = '؟'; helpB.style.cssText = 'position:absolute;left:12px;bottom:14px;width:40px;height:40px;border-radius:50%;border:1px solid rgba(190,220,255,.5);background:rgba(20,30,50,.5);color:#dfeaff;font-size:18px;font-weight:700'; helpB.addEventListener('click', () => { hint.style.opacity = hint.style.opacity === '1' ? 0 : 1; }); ui.appendChild(helpB);
  const SAVE = 'aegis_open_v2'; let saveT = 20;
  const doSave = (msg) => { try { localStorage.setItem(SAVE, JSON.stringify({ v: 1, mIdx, cells: player.cells, kills: player.kills, got: pickups.filter(k => k.type === 'cell').map(k => k.on ? 0 : 1), x: Math.round(player.x), z: Math.round(player.z) })); if (msg) banner('تم الحفظ'); } catch (_) {} };
  let saved = null; try { saved = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (_) {}
  setMission(saved && saved.v === 1 ? Math.min(saved.mIdx, MISSIONS.length) : 0); if (saved && saved.v === 1) { player.cells = saved.cells || 0; player.kills = saved.kills || 0; if (saved.x != null && !isNaN(saved.x)) { player.x = saved.x; player.z = saved.z; } mKills0 = player.kills; }
  // ---------- scanner ----------
  const scanBtn = document.createElement('button'); scanBtn.textContent = 'مسح'; scanBtn.style.cssText = 'position:absolute;right:16px;bottom:62px;width:74px;height:74px;border-radius:50%;border:2px solid rgba(120,220,255,.7);background:rgba(10,40,60,.55);color:#bfeaff;font-size:14px;font-weight:700;touch-action:none'; ui.appendChild(scanBtn);
  const scanTint = document.createElement('div'); scanTint.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:rgba(40,170,255,.12)'; ui.appendChild(scanTint);
  let scanT = 0, scanCd = 0; const scanRing = new THREE.Mesh(new THREE.RingGeometry(.96, 1, 64), new THREE.MeshBasicMaterial({ color: 0x4ad8ff, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide, fog: false })); scanRing.rotation.x = -Math.PI / 2; scanRing.visible = false; scene.add(scanRing);
  const marks = []; for (let i = 0; i < 40; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashT, transparent: true, depthTest: false, depthWrite: false, fog: false })); sp.renderOrder = 999; sp.visible = false; scene.add(sp); marks.push(sp); }
  const doScan = () => { if (scanCd > 0 || player.dead) return; scanT = 5; scanCd = 12; audio.play('ui'); };
  scanBtn.addEventListener('click', doScan); on('keydown', window, e => { if (e.code === 'KeyF') doScan(); });
  const updScan = dt => {
    if (banT > 0) { banT -= dt; if (banT <= 0) banEl.style.opacity = 0; }
    if (scanCd > 0) scanCd -= dt; scanBtn.textContent = scanCd > 0 ? Math.ceil(scanCd) : 'مسح'; scanBtn.style.opacity = scanCd > 0 ? .5 : 1;
    let n = 0;
    if (scanT > 0) { scanT -= dt; const k = 1 - scanT / 5; scanTint.style.opacity = Math.min(1, scanT * 1.2); scanRing.visible = k < .2; if (scanRing.visible) { const rr = 2 + k / .2 * 45; scanRing.scale.set(rr, rr, 1); scanRing.position.set(player.x, .2, player.z); scanRing.material.opacity = .8 * (1 - k / .2); }
      const put = (x, y, z, col) => { if (n >= marks.length) return; const sp = marks[n++]; sp.position.set(x, y, z); sp.material.color.set(col); sp.scale.setScalar(.9 + .12 * Math.sin(time * 8)); sp.visible = true; };
      for (const e of enemies) if (!e.dead && e.c.o.visible && Math.hypot(e.x - player.x, e.z - player.z) < 55) put(e.x, e.cy + 1, e.z, e.kind === 'drone' ? 0xffa030 : e.kind === 'robot' ? 0xe050ff : 0xff3a2a);
      for (const k of pickups) if (k.on && Math.hypot(k.x - player.x, k.z - player.z) < 70) put(k.x, 2, k.z, k.type === 'cell' ? 0x4ad8ff : 0x35e08a);
    } else { scanTint.style.opacity = 0; scanRing.visible = false; }
    for (let i = n; i < marks.length; i++) marks[i].visible = false;
    if (towerLight) towerLight.material.color.setHex(Math.sin(time * 3) > 0 ? 0xff3020 : 0x401008);
    beam.material.opacity = .22 + .08 * Math.sin(time * 3);
  };
  let gotApplied = false; const applySaved = () => { if (gotApplied || !saved || !pickups.some(k => k.type === 'cell')) return; gotApplied = true; let i = 0; for (const k of pickups) if (k.type === 'cell') { if (saved.got && saved.got[i]) { k.on = false; k.g.visible = false; k.t = 1e9; } i++; } };
  let musT = 0; const updMusic = dt => { musT -= dt; if (musT > 0) return; musT = .6; let near = false; for (const e of enemies) if (!e.dead && e.alert > 0 && Math.hypot(e.x - player.x, e.z - player.z) < 35) { near = true; break; } audio.setMusic(near ? 'combat' : 'calm'); };

  const step = dt => {
    time += dt;
    let fx = player.dead ? 0 : inp.x, fy = player.dead ? 0 : inp.y;
    if (!player.dead) { if (keys.KeyD) fx += 1; if (keys.KeyA) fx -= 1; if (keys.KeyW) fy += 1; if (keys.KeyS) fy -= 1; }
    if (keys.ArrowLeft || keys.KeyQ) yaw += 1.9 * dt; if (keys.ArrowRight || keys.KeyE) yaw -= 1.9 * dt; if (keys.ArrowUp) pitch -= 1.2 * dt; if (keys.ArrowDown) pitch += 1.2 * dt; clampCam();
    const hl = Math.hypot(fx, fy), mag = Math.min(1, hl); if (hl > 1) { fx /= hl; fy /= hl; }
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const wx = -s * fy + c * fx, wz = -c * fy - s * fx; // camera forward = (-sin, -cos), right = (cos, -sin)
    const run = (keys.ShiftLeft || keys.ShiftRight) || mag > .86; const sp = mag > .05 ? (run ? 6 : 3.2 * Math.max(.5, mag)) : 0;
    const tvx = mag > .05 ? wx / Math.max(.001, Math.hypot(wx, wz)) * sp : 0, tvz = mag > .05 ? wz / Math.max(.001, Math.hypot(wx, wz)) * sp : 0;
    const k = 1 - Math.exp(-dt / .08); player.vx += (tvx - player.vx) * k; player.vz += (tvz - player.vz) * k;
    let nx = player.x + player.vx * dt, nz = player.z + player.vz * dt;
    [nx, nz] = collide(nx, nz, .45); nx = Math.max(-HALF, Math.min(HALF, nx)); nz = Math.max(-HALF, Math.min(HALF, nz));
    player.x = nx; player.z = nz;
    const spd = Math.hypot(player.vx, player.vz);
    if (spd > .4 && !(tgt && !player.dead)) { const tf = Math.atan2(player.vx, player.vz); let d = tf - player.face; d = Math.atan2(Math.sin(d), Math.cos(d)); player.face += d * (1 - Math.exp(-dt / .07)); }
    combat(dt); applySaved(); updMission(); updScan(dt); updMusic(dt); saveT -= dt; if (saveT <= 0) { saveT = 20; if (!player.dead && hero) doSave(false); }
    if (hero) { hero.o.position.set(player.x, groundY(player.x, player.z), player.z); hero.o.rotation.y = player.face; if (!player.dead) hero.play(spd > 4.2 ? 'Running' : spd > .4 ? 'Walking' : heroShoot > 0 ? 'Shoot' : 'Idle'); }
    for (const m of mixers) m.update(dt);
  };
  // pavement slabs are 0.25 high; the player stands on them
  const groundY = (x, z) => { for (let i = 0; i < NB; i++) if (Math.abs(x - bc(i)) < BLOCK / 2) for (let j = 0; j < NB; j++) if (Math.abs(z - bc(j)) < BLOCK / 2) return CURB; return 0; };
  const place = () => {
    const tx = player.x, ty = (hero ? hero.o.position.y : 0) + 1.55, tz = player.z;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), dx = Math.sin(yaw) * cp, dz = Math.cos(yaw) * cp;
    let d = dist; for (; d > 1.2; d -= .2) if (!camBlocked(tx + dx * d, ty + sp * d, tz + dz * d)) break;
    camDist += (d - camDist) * (d < camDist ? .5 : .08); if (camDist > dist) camDist = dist;
    cam.position.set(tx + dx * camDist, ty + sp * camDist, tz + dz * camDist); cam.lookAt(tx, ty + .1, tz);
    moon.target.position.set(tx, 0, tz); moon.position.set(tx - 60, 90, tz + 40); sky.position.copy(cam.position);
    posEl.textContent = Math.round(player.x) + ', ' + Math.round(player.z);
  };
  const resize = () => { const w = rw(), h = rh(); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 1 ? 74 : 62; cam.updateProjectionMatrix(); };
  on('resize', window, resize); resize();
  let last = performance.now(); let noRender = false;
  const frame = now => {
    if (disposed) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now; step(dt); place(); drawMini(); if (!noRender) renderer.render(scene, cam);
  };
  raf = requestAnimationFrame(frame);
  console.log('open city: tris merged', Math.round(tris), 'buildings', bld.length, 'colliders', colliders.length);
  return {
    dispose() { disposed = true; try { audio.dispose(); } catch (_) {} cancelAnimationFrame(raf); for (const [t, tg, f, o] of L) tg.removeEventListener(t, f, o); const gs = new Set(), ms = new Set(); scene.traverse(o => { if (o.geometry) gs.add(o.geometry); const mm = o.material; if (Array.isArray(mm)) mm.forEach(m => ms.add(m)); else if (mm) ms.add(mm); }); gs.forEach(g => g.dispose()); ms.forEach(m => { if (m.map) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); }); renderer.dispose(); css.remove(); ROOT.innerHTML = ''; },
    dbg: { get mIdx() { return mIdx; }, get flags() { return [armed, drones, hostile]; }, puzzle: () => ({ solved: puzzleSolved, on: puzzleOn }), doSave, solveP: () => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { if (SOL[r + ',' + c] != null) rot[r][c] = SOL[r + ',' + c]; } return checkP(); }, audio, setMission, MISSIONS, player0: player, doScan, tracerOn: () => tracers.some(t => t.life > 0), enemies, pickups, hurt: hurtPlayer, combat, inside: () => colliders.some(c => player.x > c.x0 + .3 && player.x < c.x1 - .3 && player.z > c.z0 + .3 && player.z < c.z1 - .3), player, keys, inp, step, place, drawMini, set(o) { if (o.yaw != null) yaw = o.yaw; if (o.pitch != null) pitch = o.pitch; if (o.x != null) player.x = o.x; if (o.z != null) player.z = o.z; if (o.dist != null) dist = camDist = o.dist; }, stats: () => ({ en: enemies.length, alive: enemies.filter(e => !e.dead).length, kills: player.kills, hp: player.hp,  tris, bld: bld.length, col: colliders.length, calls: renderer.info.render.calls, ready: !!hero }), setNoRender(v) { noRender = v; } },
  };
}
