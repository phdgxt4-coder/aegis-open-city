// aegis-destruction.js — دمار للمباني + نار ودخان حقيقيين
//
// ✔ مفيش Mesh لكل مبنى: كل حاجة InstancedMesh (رسمة واحدة لكل نوع) → تجميع المباني سليم
// ✔ الدمار بيتحط "فوق" الواجهات الحالية (Decals) ومش بيعدّل المباني نفسها
// ✔ النار والدخان شيدر (من غير صور) ومعاهم مستويات جودة للموبايل
//
// ---------- الاستخدام ----------
//   import { createDestruction, createFireSystem } from './aegis-destruction.js';
//
//   const ruin = createDestruction(THREE, scene, { seed: 7 });
//   ruin.addDamage(city.buildings);                        // [{x, z, topY, w, d}, ...]
//   ruin.addRubble(ruin.spotsFromBuildings(city.buildings)); // ركام + حديد تسليح عند قواعد المباني
//
//   const fire = createFireSystem(THREE, scene, camera, { quality: 'medium', maxFires: 6 });
//   fire.addFire(new THREE.Vector3(x, 0.3, z), { size: 2.2, smokeHeight: 16 });
//
//   // في animate:
//   fire.update(clock.getElapsedTime(), renderer);
//
//   // مع الليل (الدمار مش بيتضيء، فبنقلل سطوعه):
//   ruin.setBrightness(0.45);
//
// تنبيه: Decals بتفترض إن المبنى غير مائل. لو مبنى لفيته (rotation.y) ابعت b.rotY غير مدعومة هنا،
// فالأفضل تستثنيه من القائمة.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rngFrom(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =====================================================================
// أطلس الدمار (4 أنواع في Canvas واحد 2×2)
//   0 فتحة انفجار + حديد تسليح | 1 شباك محروق + ألسنة سخام | 2 شروخ | 3 بقعة سخام كبيرة
// =====================================================================
function jagged(ctx, cx, cy, r, n, j, rnd) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 - j + rnd() * j);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawBlastHole(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, cy = oy + S / 2, R = S * 0.26;
  // هالة سخام حوالين الفتحة
  let g = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, S * 0.48);
  g.addColorStop(0, 'rgba(0,0,0,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, S * 0.48, 0, 6.283); ctx.fill();
  // الفتحة
  g = ctx.createRadialGradient(cx, cy, 2, cx, cy, R * 1.2);
  g.addColorStop(0, 'rgba(0,0,0,0.98)'); g.addColorStop(1, 'rgba(14,11,10,0.92)');
  ctx.fillStyle = g; jagged(ctx, cx, cy, R, 18, 0.45, rnd); ctx.fill();
  // بلاطة دور مكشوفة جوه الفتحة
  ctx.fillStyle = 'rgba(70,66,62,0.85)';
  ctx.fillRect(cx - R * 0.7, cy + R * 0.15, R * 1.4, 5);
  ctx.fillStyle = 'rgba(40,38,36,0.9)';
  ctx.fillRect(cx - R * 0.7, cy + R * 0.15 + 5, R * 1.4, 3);
  // شظايا خرسانة على الحافة
  for (let i = 0; i < 26; i++) {
    const a = rnd() * 6.283, rr = R * (0.85 + rnd() * 0.5);
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr, s = 3 + rnd() * 7;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(150,146,136,0.9)' : 'rgba(105,100,94,0.9)';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s, y + rnd() * s); ctx.lineTo(x + rnd() * s * 0.6, y + s); ctx.closePath(); ctx.fill();
  }
  // حديد تسليح بارز ومعوّج
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.283, r0 = R * 0.9, len = S * (0.08 + rnd() * 0.14);
    const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0;
    const bx = x0 + Math.cos(a + (rnd() - 0.5)) * len * 0.6, by = y0 + Math.sin(a + (rnd() - 0.5)) * len * 0.6;
    const x1 = bx + Math.cos(a + (rnd() - 0.5) * 1.6) * len * 0.5, y1 = by + Math.sin(a + (rnd() - 0.5) * 1.6) * len * 0.5;
    ctx.strokeStyle = '#4a2f20'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(bx, by); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = 'rgba(190,110,60,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0 - 1); ctx.lineTo(bx, by - 1); ctx.stroke();
  }
}

function drawBurntWindow(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, wy = oy + S * 0.52, ww = S * 0.34, wh = S * 0.4;
  // ألسنة سخام فوق الشباك (طالعة لفوق)
  for (let i = 0; i < 4; i++) {
    const tx = cx + (i - 1.5) * ww * 0.34 + (rnd() - 0.5) * 8;
    const th = S * (0.22 + rnd() * 0.25), tw = ww * (0.3 + rnd() * 0.25);
    const g = ctx.createLinearGradient(0, wy - wh * 0.5, 0, wy - wh * 0.5 - th);
    g.addColorStop(0, 'rgba(0,0,0,0.72)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(tx - tw / 2, wy - wh * 0.5);
    ctx.quadraticCurveTo(tx - tw * 0.6 + (rnd() - 0.5) * 10, wy - wh * 0.5 - th * 0.6, tx + (rnd() - 0.5) * 8, wy - wh * 0.5 - th);
    ctx.quadraticCurveTo(tx + tw * 0.6, wy - wh * 0.5 - th * 0.5, tx + tw / 2, wy - wh * 0.5);
    ctx.closePath(); ctx.fill();
  }
  // الإطار المتفحم
  ctx.fillStyle = 'rgba(22,18,16,0.95)';
  ctx.fillRect(cx - ww / 2 - 5, wy - wh / 2 - 5, ww + 10, wh + 10);
  // الفراغ (الزجاج مكسور)
  const g = ctx.createLinearGradient(0, wy - wh / 2, 0, wy + wh / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.98)'); g.addColorStop(1, 'rgba(24,10,6,0.96)');
  ctx.fillStyle = g; ctx.fillRect(cx - ww / 2, wy - wh / 2, ww, wh);
  // جمر خافت في الأسفل
  const e = ctx.createRadialGradient(cx, wy + wh * 0.4, 1, cx, wy + wh * 0.4, ww * 0.6);
  e.addColorStop(0, 'rgba(160,60,12,0.28)'); e.addColorStop(1, 'rgba(160,60,12,0)');
  ctx.fillStyle = e; ctx.fillRect(cx - ww / 2, wy - wh / 2, ww, wh);
  // شظايا زجاج عالقة في الإطار
  for (let i = 0; i < 9; i++) {
    const x = cx - ww / 2 + rnd() * ww, y = rnd() < 0.5 ? wy - wh / 2 : wy + wh / 2 - 6, s = 4 + rnd() * 9;
    ctx.fillStyle = 'rgba(190,205,220,0.6)';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * 0.5, y + (y < wy ? s : -s)); ctx.lineTo(x + s, y); ctx.closePath(); ctx.fill();
  }
}

function drawCracks(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, cy = oy + S / 2;
  const branch = (x, y, a, len, w, depth) => {
    ctx.beginPath(); ctx.moveTo(x, y);
    let px = x, py = y;
    const steps = 7 + Math.floor(rnd() * 5);
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.9;
      px += Math.cos(a) * (len / steps); py += Math.sin(a) * (len / steps);
      ctx.lineTo(px, py);
      if (depth < 2 && rnd() < 0.22) branch(px, py, a + (rnd() < 0.5 ? 0.8 : -0.8), len * 0.5, w * 0.6, depth + 1);
    }
    ctx.strokeStyle = 'rgba(200,198,188,0.22)'; ctx.lineWidth = w + 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(8,8,8,0.88)'; ctx.lineWidth = w; ctx.stroke();
  };
  for (let i = 0; i < 3; i++) branch(cx, cy, rnd() * 6.283, S * 0.4, 2.6, 0);
  // قطعة بياض متقشرة
  ctx.fillStyle = 'rgba(150,148,140,0.65)'; jagged(ctx, cx, cy, S * 0.07, 9, 0.5, rnd); ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,10,0.7)'; ctx.lineWidth = 1.4; ctx.stroke();
}

function drawSootSmear(ctx, ox, oy, S, rnd) {
  for (let i = 0; i < 7; i++) {
    const x = ox + S * (0.25 + rnd() * 0.5), y = oy + S * (0.25 + rnd() * 0.5);
    const rx = S * (0.12 + rnd() * 0.16), ry = rx * (1.2 + rnd() * 1.2);
    const g = ctx.createRadialGradient(x, y, 1, x, y, ry);
    g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(rx / ry, 1); ctx.translate(-x, -y);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, ry, 0, 6.283); ctx.fill(); ctx.restore();
  }
  // خطوط سخام نازلة
  for (let i = 0; i < 14; i++) {
    const x = ox + S * (0.2 + rnd() * 0.6), y0 = oy + S * (0.25 + rnd() * 0.3);
    const g = ctx.createLinearGradient(0, y0, 0, y0 + S * 0.35);
    g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y0, 1.5 + rnd() * 2.5, S * (0.15 + rnd() * 0.25));
  }
}

function makeDamageAtlas(THREE, seed) {
  const rnd = rngFrom(seed);
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const ctx = c.getContext('2d');
  drawBlastHole(ctx, 0, 0, S, rnd);
  drawBurntWindow(ctx, S, 0, S, rnd);
  drawCracks(ctx, 0, S, S, rnd);
  drawSootSmear(ctx, S, S, S, rnd);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;               // عشان الخلايا متتلخبطش مع بعض بعيد
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// =====================================================================
// الدمار: Decals + بلاطات متدلية + ركام + حديد تسليح (كله Instanced)
// =====================================================================
export function createDestruction(THREE, scene, opts = {}) {
  const {
    seed = 1, maxDecals = 420, maxSlabs = 140, maxRubble = 420, maxRebar = 130,
  } = opts;
  const rnd = rngFrom(seed);
  const dummy = new THREE.Object3D();
  const group = new THREE.Group();
  scene.add(group);

  // ---------- Decals ----------
  const atlas = makeDamageAtlas(THREE, seed * 31 + 5);
  const decalGeo = new THREE.PlaneGeometry(1, 1);
  const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxDecals), 1);
  decalGeo.setAttribute('aCell', cellAttr);

  const decalMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uMap: { value: atlas }, uBright: { value: 1 },
    }]),
    vertexShader: `
      attribute float aCell;
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vec2 off = vec2(mod(aCell, 2.0) * 0.5, 0.5 - floor(aCell / 2.0) * 0.5);
        vUv = uv * 0.5 + off;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uBright;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        vec4 c = texture2D(uMap, vUv);
        gl_FragColor = vec4(c.rgb * uBright, c.a);
        #include <fog_fragment>
      }`,
  });
  const decals = new THREE.InstancedMesh(decalGeo, decalMat, maxDecals);
  decals.count = 0; decals.frustumCulled = false; decals.renderOrder = 1;
  group.add(decals);

  // ---------- بلاطات خرسانة متدلية ----------
  const slabGeo = new THREE.BoxGeometry(1, 1, 1); slabGeo.translate(0, 0, 0.5); // المحور عند الحيطة
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x55524d, roughness: 0.95, flatShading: true });
  const slabs = new THREE.InstancedMesh(slabGeo, slabMat, maxSlabs);
  slabs.count = 0; slabs.castShadow = true; slabs.frustumCulled = false;
  group.add(slabs);

  // ---------- ركام وحديد ----------
  const chunkGeo = new THREE.IcosahedronGeometry(1, 0);
  const chunkMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const rubble = new THREE.InstancedMesh(chunkGeo, chunkMat, maxRubble);
  rubble.count = 0; rubble.castShadow = true; rubble.receiveShadow = true; rubble.frustumCulled = false;
  group.add(rubble);

  const barGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 5); barGeo.translate(0, 0.5, 0);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 0.7, metalness: 0.5 });
  const rebar = new THREE.InstancedMesh(barGeo, barMat, maxRebar);
  rebar.count = 0; rebar.frustumCulled = false;
  group.add(rebar);

  const FACES = [
    { nx: 0, nz: 1, rot: 0 }, { nx: 0, nz: -1, rot: Math.PI },
    { nx: 1, nz: 0, rot: Math.PI / 2 }, { nx: -1, nz: 0, rot: -Math.PI / 2 },
  ];

  function pushDecal(x, y, z, rot, sx, sy, cell) {
    if (decals.count >= maxDecals) return false;
    dummy.position.set(x, y, z); dummy.rotation.set(0, rot, 0); dummy.scale.set(sx, sy, 1); dummy.updateMatrix();
    decals.setMatrixAt(decals.count, dummy.matrix);
    cellAttr.setX(decals.count, cell);
    decals.count++;
    return true;
  }

  function pushSlab(x, y, z, rot, w, depth, tilt) {
    if (slabs.count >= maxSlabs) return;
    dummy.position.set(x, y, z); dummy.rotation.set(tilt, rot, (rnd() - 0.5) * 0.25, 'YXZ');
    dummy.scale.set(w, 0.22 + rnd() * 0.12, depth); dummy.updateMatrix();
    slabs.setMatrixAt(slabs.count++, dummy.matrix);
  }

  return {
    group,

    // buildings: [{x, z, topY, w, d}] | chance: احتمال إن المبنى يتضرر | perBuilding: أقصى عدد ضربات
    addDamage(buildings, { chance = 0.75, perBuilding = 3, minY = 3, size = [3.5, 8], slabChance = 0.55 } = {}) {
      for (const b of buildings) {
        if (rnd() > chance) continue;
        const n = 1 + Math.floor(rnd() * perBuilding);
        for (let k = 0; k < n; k++) {
          const f = FACES[Math.floor(rnd() * 4)];
          const alongX = f.nz !== 0;                       // وش ±z بيمتد على x
          const extent = alongX ? b.w : b.d;
          const s = size[0] + rnd() * (size[1] - size[0]);
          if (extent < s * 1.1 || b.topY < minY + s) continue;
          const along = (rnd() * 2 - 1) * (extent / 2 - s * 0.55);
          const y = minY + s / 2 + rnd() * (b.topY - minY - s);
          const off = 0.07;
          const x = alongX ? b.x + along : b.x + f.nx * (b.w / 2 + off);
          const z = alongX ? b.z + f.nz * (b.d / 2 + off) : b.z + along;

          // توزيع الأنواع: فتحات أقل، شروخ وسخام أكتر
          const r = rnd();
          const cell = r < 0.28 ? 0 : r < 0.5 ? 1 : r < 0.78 ? 2 : 3;
          const sx = cell === 3 ? s * 1.5 : s, sy = cell === 3 ? s * 1.7 : s;
          if (!pushDecal(x, y, z, f.rot, sx, sy, cell)) return;

          // فتحة انفجار: غالبًا بلاطة متدلية تحتها
          if (cell === 0 && rnd() < slabChance) {
            const sw = s * (0.5 + rnd() * 0.4), sd = 1.2 + rnd() * 2;
            const sxp = alongX ? x + (rnd() - 0.5) * s * 0.3 : x + f.nx * 0.05;
            const szp = alongX ? z + f.nz * 0.05 : z + (rnd() - 0.5) * s * 0.3;
            pushSlab(sxp, y - s * 0.28, szp, f.rot, sw, sd, 0.35 + rnd() * 0.6);
          }
        }
      }
      decals.instanceMatrix.needsUpdate = true; cellAttr.needsUpdate = true;
      slabs.instanceMatrix.needsUpdate = true;
    },

    // نقاط ركام جاهزة عند قواعد المباني
    spotsFromBuildings(buildings, { chance = 0.6, radius = [2.5, 5], push = 2.8 } = {}) {
      const spots = [];
      for (const b of buildings) {
        if (rnd() > chance) continue;
        const f = FACES[Math.floor(rnd() * 4)];
        const alongX = f.nz !== 0;
        const along = (rnd() * 2 - 1) * ((alongX ? b.w : b.d) * 0.35);
        spots.push({
          x: alongX ? b.x + along : b.x + f.nx * (b.w / 2 + push),
          z: alongX ? b.z + f.nz * (b.d / 2 + push) : b.z + along,
          radius: radius[0] + rnd() * (radius[1] - radius[0]),
        });
      }
      return spots;
    },

    // spots: [{x, z, radius}] | groundY: ارتفاع الرصيف
    addRubble(spots, { chunks = 18, bars = 3, groundY = 0.3 } = {}) {
      const col = new THREE.Color();
      for (const sp of spots) {
        for (let i = 0; i < chunks && rubble.count < maxRubble; i++) {
          const a = rnd() * 6.283, d = Math.pow(rnd(), 0.7) * sp.radius;
          const mound = 1 - d / sp.radius;                      // أعلى في النص
          const s = 0.25 + rnd() * 0.65 + mound * 0.45;
          dummy.position.set(sp.x + Math.cos(a) * d, groundY + s * 0.35 + mound * rnd() * 0.9, sp.z + Math.sin(a) * d);
          dummy.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
          dummy.scale.set(s * (0.8 + rnd() * 0.9), s * (0.5 + rnd() * 0.5), s * (0.8 + rnd() * 0.9));
          dummy.updateMatrix();
          rubble.setMatrixAt(rubble.count, dummy.matrix);
          const t = rnd();
          if (t < 0.6) col.setHSL(0.08, 0.04, 0.22 + rnd() * 0.2);        // خرسانة
          else if (t < 0.85) col.setHSL(0.03, 0.4, 0.2 + rnd() * 0.1);    // طوب
          else col.setHSL(0.1, 0.05, 0.1 + rnd() * 0.06);                 // متفحم
          rubble.setColorAt(rubble.count, col);
          rubble.count++;
        }
        for (let i = 0; i < bars && rebar.count < maxRebar; i++) {
          const a = rnd() * 6.283, d = rnd() * sp.radius * 0.5;
          dummy.position.set(sp.x + Math.cos(a) * d, groundY + 0.4 + rnd() * 0.6, sp.z + Math.sin(a) * d);
          dummy.rotation.set((rnd() - 0.5) * 1.4, rnd() * 6.283, (rnd() - 0.5) * 1.4);
          dummy.scale.set(1, 1.2 + rnd() * 2.4, 1); dummy.updateMatrix();
          rebar.setMatrixAt(rebar.count++, dummy.matrix);
        }
      }
      rubble.instanceMatrix.needsUpdate = true;
      if (rubble.instanceColor) rubble.instanceColor.needsUpdate = true;
      rebar.instanceMatrix.needsUpdate = true;
    },

    // 1 نهار .. 0.3 ليل (الـ Decals مش بتتضيء، فبنقلل لونها بالليل)
    setBrightness(v) { decalMat.uniforms.uBright.value = clamp(v, 0.15, 1); },

    dispose() {
      scene.remove(group);
      atlas.dispose(); decalGeo.dispose(); decalMat.dispose();
      slabGeo.dispose(); slabMat.dispose(); chunkGeo.dispose(); chunkMat.dispose();
      barGeo.dispose(); barMat.dispose();
    },
  };
}

// =====================================================================
// نار ودخان حقيقيين
//   اللهب: Billboard رأسي (بيفضل واقف) بشيدر Noise → ألسنة بتتمايل وأطرافها بتتفتت
//   الدخان: عمود Points بتلف وتكبر وتتلاشى، سفلها بينوّر بلون النار
//   كله Instanced/Points: رسمة للهب + رسمة للدخان مهما كان عدد النيران
// =====================================================================
const NOISE = `
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < OCT; i++) { v += a * vn(p); p *= 2.03; a *= 0.5; }
  return v;
}`;

const FLAME_VERT = `
uniform vec2 uWind;
attribute float aPhase;
varying vec2 vUv; varying float vPhase;
void main() {
  vUv = uv; vPhase = aPhase;
  vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  r = normalize(vec3(r.x, 0.0, r.z));                       // رأسي: مبيميلش مع الكاميرا
  vec3 wp = center + r * position.x * sc.x + vec3(0.0, 1.0, 0.0) * position.y * sc.y;
  wp.xz += uWind * position.y * position.y * sc.y * 0.12;   // الريح بتميّل اللهب
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FLAME_FRAG = `
uniform float uTime;
varying vec2 vUv; varying float vPhase;
${NOISE}
void main() {
  float t = uTime * 1.5 + vPhase * 10.0;
  float x = vUv.x - 0.5, y = vUv.y;
  float w = fbm(vec2(vUv.x * 3.0, y * 2.4 - t)) - 0.5;
  x += w * (0.5 * y + 0.04);                                  // تمايل
  float width = 0.4 * pow(1.0 - y, 0.85) + 0.015;             // بيضيق لفوق
  float shape = smoothstep(width, width * 0.15, abs(x));
  float erode = fbm(vec2(vUv.x * 4.0 + 3.0, y * 3.2 - t * 1.4));
  float heat = shape * (1.0 - y * 0.85) - erode * y * 0.85;   // الأطراف بتتفتت
  heat = clamp(heat * 1.7, 0.0, 1.0) * smoothstep(0.0, 0.07, y);
  vec3 col = mix(vec3(0.75, 0.08, 0.0), vec3(1.0, 0.48, 0.05), smoothstep(0.08, 0.5, heat));
  col = mix(col, vec3(1.0, 0.94, 0.65), smoothstep(0.55, 0.95, heat));
  gl_FragColor = vec4(col, smoothstep(0.02, 0.4, heat));
}`;

const SMOKE_VERT = `
uniform float uTime, uScale, uMaxPx; uniform vec2 uWind;
attribute vec3 aBase; attribute float aSeed, aSize, aHeight;
varying float vT, vSeed, vHeat;
void main() {
  float t = fract(uTime * (0.07 + aSeed * 0.05) + aSeed * 13.0);
  vT = t; vSeed = aSeed; vHeat = 1.0 - smoothstep(0.0, 0.28, t);
  vec3 p = aBase + position;
  p.y += pow(t, 0.8) * aHeight;
  p.xz += uWind * t * t * 20.0;
  p.x += sin(uTime * 0.6 + aSeed * 40.0) * 0.8 * t;
  p.z += cos(uTime * 0.5 + aSeed * 23.0) * 0.8 * t;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = aSize * (0.5 + t * 3.4) * uScale / max(-mv.z, 0.1);
  gl_PointSize = min(sz, uMaxPx);
}`;

const SMOKE_FRAG = `
varying float vT, vSeed, vHeat;
${NOISE}
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float ang = vSeed * 6.283 + vT * 1.2;
  p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
  float r = length(p) * 2.0;
  float n = fbm(p * 3.2 + vSeed * 10.0);
  float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.7);
  float fade = smoothstep(0.0, 0.12, vT) * (1.0 - vT);
  vec3 col = mix(vec3(0.06), vec3(0.3), vT);
  col += vHeat * vec3(0.95, 0.38, 0.08) * 0.55 * (1.0 - r);   // سفل الدخان منوّر بالنار
  gl_FragColor = vec4(col, a * fade * 0.5);
}`;

export function createFireSystem(THREE, scene, camera, opts = {}) {
  const { quality = 'medium', maxFires = 6, flamesPerFire = 3 } = opts;
  const q = {
    low:    { smoke: 10, oct: 2, flames: 2 },
    medium: { smoke: 18, oct: 3, flames: 3 },
    high:   { smoke: 28, oct: 4, flames: 4 },
  }[quality] ?? { smoke: 18, oct: 3, flames: 3 };
  const FL = Math.min(flamesPerFire, q.flames);
  const wind = new THREE.Vector2(0.5, 0.15);
  const group = new THREE.Group();
  scene.add(group);

  // ---------- اللهب ----------
  const planeGeo = new THREE.PlaneGeometry(1, 1); planeGeo.translate(0, 0.5, 0); // القاعدة عند y=0
  const phaseAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxFires * FL), 1);
  planeGeo.setAttribute('aPhase', phaseAttr);
  const flameMat = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    defines: { OCT: q.oct },
    uniforms: { uTime: { value: 0 }, uWind: { value: wind } },
  });
  const flames = new THREE.InstancedMesh(planeGeo, flameMat, maxFires * FL);
  flames.frustumCulled = false; flames.renderOrder = 3;
  const dummy = new THREE.Object3D();
  dummy.scale.set(0, 0, 0); dummy.updateMatrix();
  for (let i = 0; i < maxFires * FL; i++) flames.setMatrixAt(i, dummy.matrix);
  group.add(flames);

  // ---------- الدخان ----------
  const N = q.smoke, total = maxFires * N;
  const sGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(total * 3), sBase = new Float32Array(total * 3);
  const sSeed = new Float32Array(total), sSize = new Float32Array(total), sHeight = new Float32Array(total);
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aBase', new THREE.BufferAttribute(sBase, 3));
  sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 1));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  sGeo.setAttribute('aHeight', new THREE.BufferAttribute(sHeight, 1));
  const smokeMat = new THREE.ShaderMaterial({
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG,
    transparent: true, depthWrite: false, fog: false,
    defines: { OCT: Math.max(2, q.oct - 1) },
    uniforms: { uTime: { value: 0 }, uScale: { value: 500 }, uMaxPx: { value: 300 }, uWind: { value: wind } },
  });
  const smoke = new THREE.Points(sGeo, smokeMat);
  smoke.frustumCulled = false; smoke.renderOrder = 2;
  group.add(smoke);

  const free = Array.from({ length: maxFires }, (_, i) => i).reverse();

  return {
    group,

    // size: ارتفاع اللهب بالمتر | smokeHeight: ارتفاع عمود الدخان | smokeSize: حجم الفقاعة
    addFire(position, { size = 2.2, smokeHeight = 16, smokeSize = 1.4 } = {}) {
      const slot = free.pop();
      if (slot === undefined) return null;

      for (let i = 0; i < FL; i++) {
        const k = slot * FL + i, a = (i / FL) * 6.283 + Math.random();
        const sc = size * (0.75 + Math.random() * 0.5);
        dummy.position.set(position.x + Math.cos(a) * size * 0.22, position.y, position.z + Math.sin(a) * size * 0.22);
        dummy.scale.set(sc * 0.75, sc * 1.35, 1); dummy.updateMatrix();
        flames.setMatrixAt(k, dummy.matrix);
        phaseAttr.setX(k, Math.random());
      }
      for (let i = 0; i < N; i++) {
        const k = slot * N + i;
        const a = Math.random() * 6.283, rr = Math.random() * size * 0.3;
        sPos[k * 3] = Math.cos(a) * rr; sPos[k * 3 + 1] = size * 0.9; sPos[k * 3 + 2] = Math.sin(a) * rr;
        sBase[k * 3] = position.x; sBase[k * 3 + 1] = position.y; sBase[k * 3 + 2] = position.z;
        sSeed[k] = Math.random(); sSize[k] = smokeSize * (0.7 + Math.random() * 0.6); sHeight[k] = smokeHeight;
      }
      flames.instanceMatrix.needsUpdate = true; phaseAttr.needsUpdate = true;
      for (const n of ['position', 'aBase', 'aSeed', 'aSize', 'aHeight']) sGeo.attributes[n].needsUpdate = true;

      return {
        remove() {
          for (let i = 0; i < FL; i++) {
            dummy.scale.set(0, 0, 0); dummy.updateMatrix(); flames.setMatrixAt(slot * FL + i, dummy.matrix);
          }
          for (let i = 0; i < N; i++) sSize[slot * N + i] = 0;
          flames.instanceMatrix.needsUpdate = true; sGeo.attributes.aSize.needsUpdate = true;
          free.push(slot);
        },
      };
    },

    setWind(x, z) { wind.set(x, z); },

    update(time, renderer) {
      flameMat.uniforms.uTime.value = time;
      smokeMat.uniforms.uTime.value = time;
      const h = renderer ? renderer.domElement.height : innerHeight * (devicePixelRatio || 1);
      smokeMat.uniforms.uScale.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
      smokeMat.uniforms.uMaxPx.value = h * 0.38;   // سقف حجم الفقاعة: يحمي الموبايل من Overdraw
    },

    dispose() {
      scene.remove(group);
      planeGeo.dispose(); flameMat.dispose(); sGeo.dispose(); smokeMat.dispose();
    },
  };
}
