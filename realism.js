// aegis-realism.js — تحسينات واقعية تناسب قرارات المراجعة:
//   ✔ مفيش مباني جديدة ولا مدينة جديدة ولا EffectComposer
//   ✔ مفيش ضوء إضافي غير ضوء واحد مشترك
//   ✔ كل جزء مستقل، ممكن تاخد اللي يفيدك بس
//
// 1) createAdaptiveQuality  : دقة الرسم بتظبط نفسها حسب الفريمات (أهم حاجة لموبايل حقيقي)
// 2) paintFacadeDetails     : تكييفات/بلكونات/بقع مية/مواسير/كابلات بترسمها على Canvas الواجهات الحالية
// 3) createDistrictAtmosphere: جو كل حي (لون إضاءة وضباب) بيتمزج بنعومة حسب مكان اللاعب
// 4) createFirePool         : ضوء نار واحد مشترك بيتنقل لأقرب نار + توهج على الأرض + شرر
// 5) createLightning        : برق ورعد سينمائي بدون أي ضوء إضافي
//
// ---------- مثال الاستخدام ----------
//   import * as R from './aegis-realism.js';
//
//   const aq = R.createAdaptiveQuality(renderer, { onChange: () => resizeAll() });
//   const atmo = R.createDistrictAtmosphere(THREE, [
//     { name: 'وسط البلد', x: 0,   z: 0,   radius: 90, tint: 0x9fc3ff, fog: 0x0a1424 },
//     { name: 'سكني',      x: 120, z: -80, radius: 80, tint: 0xffb48a, fog: 0x1a1210 },
//   ], { hemiLight, fog: scene.fog });
//   const fires = R.createFirePool(THREE, scene, { groundY: 0.3 });
//   fires.addFire(new THREE.Vector3(x, 0.3, z), { radius: 3 });
//   const storm = R.createLightning(THREE, { hemiLight, fog: scene.fog }, { onThunder: (d) => playThunder(d) });
//
//   // في animate:
//   aq.update(dt);
//   atmo.update(player.position, dt);
//   fires.update(t, dt, player.position, camera, renderer);
//   storm.update(dt);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =====================================================================
// 1) دقة ديناميكية: بتنزل pixelRatio لو الفريمات وقعت وبترجّعها لو الجهاز مرتاح
//    مش بتلمس antialias، وبتتجاهل أول ثواني التحميل (تجميع الشيدرز)
// =====================================================================
export function createAdaptiveQuality(renderer, opts = {}) {
  const dpr = window.devicePixelRatio || 1;
  const {
    minRatio = 0.7,
    maxRatio = Math.min(dpr, 2),
    targetFps = 50,
    step = 0.125,
    warmup = 3,
    onChange,
  } = opts;

  let ratio = maxRatio, acc = 0, frames = 0, good = 0, time = 0;
  renderer.setPixelRatio(ratio);

  const defaultResize = () => {
    const c = renderer.domElement;
    // clientWidth/Height مش بيتأثروا بـ transform:rotate بتاع الـ wrapper
    renderer.setSize(c.clientWidth, c.clientHeight, false);
  };

  return {
    get ratio() { return ratio; },
    setMax(v) { ratio = Math.min(ratio, v); },
    update(dt) {
      time += dt;
      if (time < warmup || dt > 0.25) return; // تجاهل التحميل وتبديل التابات
      acc += dt; frames++;
      if (acc < 1) return;
      const fps = frames / acc;
      acc = 0; frames = 0;

      let next = ratio;
      if (fps < targetFps - 8) { next = Math.max(minRatio, ratio - step); good = 0; }
      else if (fps > targetFps + 6) { if (++good >= 4) { next = Math.min(maxRatio, ratio + step); good = 0; } }
      else good = 0;

      if (next !== ratio) {
        ratio = next;
        renderer.setPixelRatio(ratio);
        (onChange || defaultResize)(ratio, fps);
      }
    },
  };
}

// =====================================================================
// 2) تفاصيل واجهات: بترسم فوق Canvas الواجهة الحالية (مفيش Mesh جديد = التجميع سليم)
//    بعد الرسم: texture.needsUpdate = true
//    ملحوظة: grime (اتساخ من تحت) للـ Atlas كامل الارتفاع بس، عشان التكرار ميعملش خط
// =====================================================================
export function paintFacadeDetails(ctx, o = {}) {
  const {
    width = ctx.canvas.width, height = ctx.canvas.height,
    cols = 4, rows = 4, seed = 1,
    win = { x: 0.18, y: 0.2, w: 0.64, h: 0.55 }, // مكان الشباك جوه الخلية (نِسَب)
    ac = 0.22, balcony = 0.14, stains = 0.8, pipes = 0.45, cables = 0.5,
    groundRow = true, grime = false,
  } = o;
  const r = rng(seed);
  const cw = width / cols, ch = height / rows;
  const awnings = ['#7a2e2e', '#2e4a7a', '#2f6b4a', '#7a6a2e', '#5a2e7a'];

  ctx.save();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw, y = row * ch;
      const wx = x + cw * win.x, wy = y + ch * win.y, ww = cw * win.w, wh = ch * win.h;

      // بقع مية: خطوط رأسية تحت الشباك + أطراف مبلولة
      if (r() < stains) {
        const n = 2 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          const sx = wx + r() * ww, len = ch * (0.2 + r() * 0.4);
          const g = ctx.createLinearGradient(0, wy + wh, 0, wy + wh + len);
          g.addColorStop(0, 'rgba(10,10,10,0.32)');
          g.addColorStop(1, 'rgba(10,10,10,0)');
          ctx.fillStyle = g;
          ctx.fillRect(sx, wy + wh, 1.5 + r() * 2.5, len);
        }
      }

      // ماسورة صرف على طرف الخلية
      if (r() < pipes) {
        const px = x + cw * (r() < 0.5 ? 0.04 : 0.94);
        ctx.fillStyle = 'rgba(40,40,42,0.85)'; ctx.fillRect(px, y, 3, ch);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px, y, 1, ch);
      }

      // تكييف: جسم + شبكة + خط نقط مية
      if (r() < ac) {
        const ax = wx + ww * (0.05 + r() * 0.4), ay = wy + wh + ch * 0.04;
        const aw = ww * 0.42, ah = ch * 0.14;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(ax + 2, ay + 3, aw, ah);
        ctx.fillStyle = '#b8b8b2'; ctx.fillRect(ax, ay, aw, ah);
        ctx.fillStyle = '#6a6a68';
        for (let i = 1; i < 4; i++) ctx.fillRect(ax + 3, ay + (ah * i) / 4, aw - 6, 1.2);
        const g = ctx.createLinearGradient(0, ay + ah, 0, ay + ah + ch * 0.3);
        g.addColorStop(0, 'rgba(20,20,20,0.35)'); g.addColorStop(1, 'rgba(20,20,20,0)');
        ctx.fillStyle = g; ctx.fillRect(ax + aw * 0.3, ay + ah, 2.5, ch * 0.3);
      }

      // بلكونة: بلاطة + سور بقضبان + غسيل أو نبات
      if (r() < balcony) {
        const bx = wx - ww * 0.12, bw = ww * 1.24, by = wy + wh;
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(bx, by + 2, bw, 6);
        ctx.fillStyle = '#4a4742'; ctx.fillRect(bx, by, bw, 5);
        ctx.fillStyle = 'rgba(15,15,15,0.9)';
        ctx.fillRect(bx, by - ch * 0.16, bw, 2);
        for (let bxx = bx + 3; bxx < bx + bw; bxx += 6) ctx.fillRect(bxx, by - ch * 0.16, 1.2, ch * 0.16);
        if (r() < 0.5) { // غسيل
          const cols2 = ['#d8d4cc', '#b84a4a', '#4a6ab8', '#e0c850'];
          ctx.fillStyle = cols2[Math.floor(r() * cols2.length)];
          ctx.fillRect(bx + bw * (0.2 + r() * 0.4), by - ch * 0.14, bw * 0.16, ch * 0.12);
        } else { // نبات
          ctx.fillStyle = 'rgba(40,90,45,0.9)';
          ctx.beginPath(); ctx.arc(bx + bw * (0.2 + r() * 0.6), by - ch * 0.04, ch * 0.05, 0, 6.28); ctx.fill();
        }
      }

      // كابلات متدلية بين الخلايا
      if (r() < cables && col < cols - 1) {
        const cy = y + ch * (0.08 + r() * 0.2);
        ctx.strokeStyle = 'rgba(8,8,8,0.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + cw * 0.5, cy);
        ctx.quadraticCurveTo(x + cw, cy + ch * 0.08, x + cw * 1.5, cy); ctx.stroke();
      }

      // مظلة محل في الدور الأرضي (آخر صف)
      if (groundRow && row === rows - 1 && r() < 0.45) {
        const col3 = awnings[Math.floor(r() * awnings.length)];
        const ay = wy - ch * 0.08;
        ctx.fillStyle = col3;
        ctx.beginPath();
        ctx.moveTo(wx - 4, ay); ctx.lineTo(wx + ww + 4, ay);
        ctx.lineTo(wx + ww + 10, ay + ch * 0.12); ctx.lineTo(wx - 10, ay + ch * 0.12);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        for (let sx = wx - 8; sx < wx + ww + 8; sx += 14) ctx.fillRect(sx, ay, 6, ch * 0.12);
      }
    }
  }

  if (grime) {
    const g = ctx.createLinearGradient(0, height * 0.65, 0, height);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = g; ctx.fillRect(0, height * 0.65, width, height * 0.35);
  }
  ctx.restore();
}

// =====================================================================
// 3) جو كل حي: مزج ناعم بين الأحياء (مفيش قفزة لون عند الحدود)
//    getBase: لو عندك نظام ليل/نهار بيكتب لون الإضاءة كل فريم، رجّع له قيمته هنا
// =====================================================================
export function createDistrictAtmosphere(THREE, districts, opts = {}) {
  const { hemiLight, fog, strength = 0.45, fogStrength = 0.55, response = 1.6, getBase } = opts;
  const ds = districts.map((d) => ({
    ...d, tintC: new THREE.Color(d.tint), fogC: new THREE.Color(d.fog ?? d.tint),
  }));
  const baseHemi = hemiLight ? hemiLight.color.clone() : new THREE.Color(1, 1, 1);
  const baseFog = fog ? fog.color.clone() : new THREE.Color(0, 0, 0);
  const curTint = new THREE.Color(0xffffff), curFog = new THREE.Color(0x000000);
  const tT = new THREE.Color(), tF = new THREE.Color(), out = new THREE.Color();
  let curK = 0, dominant = null;

  return {
    get dominant() { return dominant; },   // اسم الحي (للـ HUD أو الموسيقى)
    setBase(hemiColor, fogColor) {
      if (hemiColor) baseHemi.copy(hemiColor);
      if (fogColor) baseFog.copy(fogColor);
    },
    update(pos, dt) {
      let wsum = 0, best = 0;
      tT.setRGB(0, 0, 0); tF.setRGB(0, 0, 0);
      for (const d of ds) {
        const dist = Math.hypot(pos.x - d.x, pos.z - d.z);
        const w = Math.pow(clamp(1 - dist / d.radius, 0, 1), 2);
        if (w <= 0) continue;
        tT.r += d.tintC.r * w; tT.g += d.tintC.g * w; tT.b += d.tintC.b * w;
        tF.r += d.fogC.r * w;  tF.g += d.fogC.g * w;  tF.b += d.fogC.b * w;
        wsum += w;
        if (w > best) { best = w; dominant = d.name; }
      }
      const k = clamp(wsum, 0, 1);
      if (wsum > 0.001) { tT.multiplyScalar(1 / wsum); tF.multiplyScalar(1 / wsum); }
      else { tT.copy(curTint); tF.copy(curFog); dominant = null; }

      const a = 1 - Math.exp(-dt * response);
      curTint.lerp(tT, a); curFog.lerp(tF, a); curK += (k - curK) * a;

      const base = getBase ? getBase() : null;
      if (hemiLight) {
        out.copy(base?.hemi ?? baseHemi).lerp(curTint, strength * curK);
        hemiLight.color.copy(out);
      }
      if (fog) {
        out.copy(base?.fog ?? baseFog).lerp(curFog, fogStrength * curK);
        fog.color.copy(out);
      }
    },
  };
}

// =====================================================================
// 4) نار واقعية بأقل تكلفة:
//    - ضوء واحد مشترك بيروح لأقرب نار (مع Fade عند التبديل) بدل ضوء لكل نار
//    - توهج على الأرض (Decal إضافي) لكل نار = "ضوء مزيف" شبه مجاني
//    - شرر بيطلع ويتطاير مع الريح
// =====================================================================
const EMBER_VERT = `
uniform float uTime, uScale, uSize; uniform vec2 uWind;
attribute float aSeed; attribute vec3 aDir;
varying float vT;
void main() {
  float t = fract(uTime * (0.25 + aSeed * 0.25) + aSeed * 7.0);
  vT = t;
  vec3 p = position;
  p.y += t * (3.0 + aSeed * 4.0);
  p.xz += aDir.xz * t * 1.5 + uWind * t * t * 3.0;
  p.x += sin(uTime * 3.0 + aSeed * 40.0) * 0.25 * t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (1.0 - t * 0.7) * uScale / max(-mv.z, 0.1);
}`;
const EMBER_FRAG = `
varying float vT;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.2, d) * (1.0 - vT);
  vec3 c = mix(vec3(1.0, 0.75, 0.3), vec3(1.0, 0.25, 0.05), vT);
  gl_FragColor = vec4(c * a, a);
}`;

export function createFirePool(THREE, scene, opts = {}) {
  const {
    groundY = 0, range = 18, intensity = 2.4, color = 0xff7a2a,
    embersPerFire = 14, light = true,
  } = opts;

  // ضوء واحد مشترك
  const lamp = new THREE.PointLight(color, 0, range, 2);
  lamp.castShadow = false;
  if (light) scene.add(lamp);

  // خامة توهج الأرض (Gradient مشترك)
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,170,80,0.9)');
  grad.addColorStop(0.5, 'rgba(255,100,30,0.35)');
  grad.addColorStop(1, 'rgba(255,60,10,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(c);
  const glowGeo = new THREE.PlaneGeometry(1, 1);

  const emberMat = new THREE.ShaderMaterial({
    vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 500 }, uSize: { value: 0.22 }, uWind: { value: new THREE.Vector2(0.6, 0.2) } },
  });

  const fires = [];
  let current = null, fade = 0;

  function makeEmbers() {
    const n = embersPerFire;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n), dir = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, rr = Math.random() * 0.5;
      pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 2] = Math.sin(a) * rr;
      dir[i * 3] = (Math.random() - 0.5) * 2; dir[i * 3 + 2] = (Math.random() - 0.5) * 2;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    const pts = new THREE.Points(geo, emberMat);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    return pts;
  }

  return {
    // position: مكان النار | radius: نصف قطر التوهج على الأرض بالمتر
    addFire(position, { radius = 3, height = 0.6 } = {}) {
      const glow = new THREE.Mesh(
        glowGeo,
        new THREE.MeshBasicMaterial({
          map: glowTex, transparent: true, blending: THREE.AdditiveBlending,
          depthWrite: false, fog: false, opacity: 0.6,
        })
      );
      glow.rotation.x = -Math.PI / 2;
      glow.scale.setScalar(radius * 2);
      glow.position.set(position.x, groundY + 0.04, position.z);
      glow.renderOrder = 2;
      scene.add(glow);

      const embers = makeEmbers();
      embers.position.set(position.x, position.y + height, position.z);
      scene.add(embers);

      const f = { pos: position.clone().add(new THREE.Vector3(0, 1.2, 0)), glow, embers, phase: Math.random() * 100 };
      fires.push(f);
      return {
        remove() {
          scene.remove(glow, embers);
          glow.material.dispose(); embers.geometry.dispose();
          const i = fires.indexOf(f); if (i >= 0) fires.splice(i, 1);
          if (current === f) current = null;
        },
      };
    },

    setWind(x, z) { emberMat.uniforms.uWind.value.set(x, z); },

    // focus = مكان اللاعب (أو الكاميرا). renderer لدقة حجم الشرر
    update(time, dt, focus, camera, renderer) {
      emberMat.uniforms.uTime.value = time;
      const h = renderer ? renderer.domElement.height : innerHeight * (devicePixelRatio || 1);
      emberMat.uniforms.uScale.value = h / (2 * Math.tan((camera.fov * Math.PI) / 360));

      // وميض التوهج الأرضي (كل نار بتومض لوحدها)
      for (const f of fires) {
        const t = time * 9 + f.phase;
        f.glow.material.opacity = 0.55 + Math.sin(t) * 0.1 + Math.sin(t * 2.3) * 0.07 + Math.random() * 0.05;
      }
      if (!light || !fires.length) return;

      // أقرب نار
      let best = null, bd = Infinity;
      for (const f of fires) { const d = f.pos.distanceTo(focus); if (d < bd) { bd = d; best = f; } }
      const inRange = best && bd < range * 1.5;

      // تبديل ناعم: يطفي → ينقل → يولّع (مفيش ضوء بيطير في الشارع)
      if (inRange && best !== current) {
        fade -= dt * 5;
        if (fade <= 0) { fade = 0; current = best; lamp.position.copy(best.pos); }
      } else if (inRange && current) {
        fade = Math.min(1, fade + dt * 3);
      } else {
        fade = Math.max(0, fade - dt * 3);
      }

      if (current) {
        const d = current.pos.distanceTo(focus);
        const prox = clamp(1 - d / (range * 1.5), 0, 1);
        const t = time * 12 + current.phase;
        const flick = 1 + Math.sin(t) * 0.14 + Math.sin(t * 2.7) * 0.09 + (Math.random() - 0.5) * 0.12;
        lamp.intensity = intensity * fade * (0.4 + prox * 0.6) * flick;
      }
    },
    dispose() {
      scene.remove(lamp);
      fires.slice().forEach((f) => { scene.remove(f.glow, f.embers); f.glow.material.dispose(); f.embers.geometry.dispose(); });
      glowTex.dispose(); glowGeo.dispose(); emberMat.dispose(); lamp.dispose?.();
    },
  };
}

// =====================================================================
// 5) برق ورعد: وميض في إضاءة السما والضباب (من غير أي ضوء جديد) + رعد متأخر حسب البعد
//    onThunder(distance01): 0 قريب جدًا (عالي) .. 1 بعيد (خافت). شغّل بيه صوتك الموجود.
// =====================================================================
export function createLightning(THREE, { hemiLight, fog }, opts = {}) {
  const { minGap = 7, maxGap = 24, boost = 2.2, fogFlash = 0x9fb4d8, onThunder } = opts;
  const flashFog = new THREE.Color(fogFlash);
  const baseFog = new THREE.Color();
  let baseInt = 1, enabled = true, active = false, t = 0, timer = minGap + Math.random() * (maxGap - minGap);
  let seq = [];
  const pending = [];

  function start() {
    active = true; t = 0;
    baseInt = hemiLight ? hemiLight.intensity : 1;
    if (fog) baseFog.copy(fog.color);
    seq = [
      { at: 0.00, dur: 0.07 + Math.random() * 0.04, pk: 1.0 },
      { at: 0.13, dur: 0.05, pk: 0.55 },
      { at: 0.26 + Math.random() * 0.06, dur: 0.16, pk: 0.9 },
    ];
    const dist = Math.random();
    pending.push({ t: 0.35 + dist * 3.2, d: dist });
  }

  return {
    setEnabled(v) { enabled = v; },
    // اربطها بشدة المطر: برق بس لما المطر قوي
    setRainIntensity(v) { enabled = v > 0.5; },
    update(dt) {
      for (let i = pending.length - 1; i >= 0; i--) {
        pending[i].t -= dt;
        if (pending[i].t <= 0) { onThunder?.(pending[i].d); pending.splice(i, 1); }
      }
      if (!active) {
        if (!enabled) return;
        timer -= dt;
        if (timer <= 0) { start(); timer = minGap + Math.random() * (maxGap - minGap); }
        return;
      }
      t += dt;
      let flash = 0;
      for (const f of seq) {
        const k = (t - f.at) / f.dur;
        if (k >= 0 && k <= 1) flash = Math.max(flash, f.pk * Math.sin(Math.PI * k));
      }
      if (hemiLight) hemiLight.intensity = baseInt + boost * flash;
      if (fog) fog.color.copy(baseFog).lerp(flashFog, flash * 0.6);
      if (t > 0.7) {
        active = false;
        if (hemiLight) hemiLight.intensity = baseInt;
        if (fog) fog.color.copy(baseFog);
      }
    },
  };
}
