// audio.js - procedural Web Audio engine for PROJECT AEGIS.
// No audio files, no libraries. Every sound is generated in code.
//
//   const audio = createAudio();
//   audio.play('shot');            // shot hit enemyDie pickup playerHit ui bossWarn bossRoar
//   audio.setAmbient('nova');      // nova | crimson | helix | off
//   audio.setMusic('combat');      // calm | combat | boss | off
//   audio.setVolume('music', 0.4); // master | music | sfx | ambient (0..1)

const MAX_VOICES = 20;            // hard cap on live source nodes (oscillators + noise)
const MAX_SFX = 12;               // sfx share of the cap, keeps room for music + ambient
const BPM = 96, STEP = 60 / BPM / 4;          // one 16th note
const ROOTS = [55, 43.65, 65.41, 49];         // A F C G, one chord per bar
const LV = { off: [0, 0, 0], calm: [1, 0, 0], combat: [1, 1, 0], boss: [1, 1, 1] };
const CUT = { calm: 500, combat: 900, boss: 1500 };   // pad brightness per state
const GAP = { shot: 0.045, hit: 0.035, enemyDie: 0.06, pickup: 0.05, playerHit: 0.15, ui: 0.04, bossWarn: 0.4, bossRoar: 0.6, thud: 0.1, whistle: 0.3, coreOpen: 0.5 };
const ARP = [0, null, 7, null, 12, null, 7, 3, 0, null, 7, null, 10, null, 7, null];

export function createAudio() {
  let ctx = null, unlocked = false, noiseBuf = null, sfxCount = 0;
  const bus = {};
  const vol = { master: 0.8, music: 0.5, sfx: 0.8, ambient: 0.5 };
  const want = { ambient: 'off', music: 'off' };   // requested state, applied once unlocked
  const voices = new Set();
  const lastPlay = {}, warned = {};
  const mus = { timer: 0, stopT: 0, offT: [], active: [false, false, false], pad: null, next: 0, step: 0, layer: [] };
  let amb = null;

  // ---------- small node helpers ----------
  const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const F = (type, f, q = 1) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const link = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); };
  const env = (g, t0, atk, dur, v) => {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  };

  const sUrls = {}, sBuf = {}, sBusy = {};
  const decodeS = name => { if (sBuf[name] || sBusy[name] || !ctx || !sUrls[name]) return; sBusy[name] = 1; fetch(sUrls[name]).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then(x => { sBuf[name] = x; }).catch(() => { sBusy[name] = 0; }); };
  // ---------- context + graph (built on first touch) ----------
  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();   // soft limiter, prevents clipping on phones
    comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    bus.master = G(vol.master);
    link(bus.master, comp, ctx.destination);
    for (const n of ['music', 'sfx', 'ambient']) { bus[n] = G(vol[n]); link(bus[n], bus.master); }
    // 3 s of white noise, shared by every noise source
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // music: three layer gains -> cheap echo send -> music bus
    const send = G(1), dl = ctx.createDelay(1), fb = G(0.3), wet = G(0.22);
    dl.delayTime.value = STEP * 3;
    link(send, bus.music); link(send, dl, wet, bus.music); link(dl, fb, dl);
    mus.layer = [0, 1, 2].map(() => { const g = G(0); g.connect(send); return g; });
    return true;
  }

  // ---------- voice budget (max 20 live sources) ----------
  // pri: 1 ambient detail .. 8 boss cues, 9 = beds (music pad, ambient loops, never stolen)
  function claim(src, pri, cat) {
    const sfxFull = cat === 'sfx' && sfxCount >= MAX_SFX;
    if (sfxFull || voices.size >= MAX_VOICES) {
      let victim = null;
      for (const v of voices) {      // Set iterates oldest first
        if (v.pri < pri && (!sfxFull || v.cat === 'sfx') && (!victim || v.pri < victim.pri)) victim = v;
      }
      if (!victim) return null;      // nothing less important to drop: skip the new sound
      kill(victim);
    }
    const v = { src, pri, cat };
    voices.add(v);
    if (cat === 'sfx') sfxCount++;
    src.onended = () => free(v);
    return v;
  }
  function free(v) { if (voices.delete(v) && v.cat === 'sfx') sfxCount--; }
  function kill(v) { free(v); try { v.src.stop(); } catch (e) { /* already stopped */ } }

  // ---------- one-shot primitives ----------
  // oscillator with pitch glide and exponential decay
  function tone(o) {
    const { type = 'sine', f0, f1 = f0, t = 0, dur = 0.1, vol: v = 0.3, atk = 0.004, pri = 2, cat = 'sfx', out = bus.sfx, lp = 0 } = o;
    const osc = ctx.createOscillator();
    if (!claim(osc, pri, cat)) return;
    const t0 = ctx.currentTime + t, g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, atk, dur, v);
    link(osc, ...(lp ? [F('lowpass', lp)] : []), g, out);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }
  // filtered noise burst with filter sweep
  function burst(o) {
    const { t = 0, dur = 0.1, vol: v = 0.3, ft = 'bandpass', f0 = 1000, f1 = f0, q = 1, atk = 0.002, pri = 2, cat = 'sfx', out = bus.sfx } = o;
    const s = ctx.createBufferSource();
    if (!claim(s, pri, cat)) return;
    const t0 = ctx.currentTime + t, f = F(ft, f0, q), g = ctx.createGain();
    s.buffer = noiseBuf;
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    env(g, t0, atk, dur, v);
    link(s, f, g, out);
    s.start(t0, Math.random() * (noiseBuf.duration - dur - 0.05), dur + 0.03);
  }

  // ---------- sound effects (r = small random pitch variation) ----------
  const SFX = {
    shot(r) {
      burst({ dur: 0.07, vol: 0.28, f0: 3200 * r, f1: 900, q: 0.8, pri: 1 });
      tone({ type: 'square', f0: 260 * r, f1: 70, dur: 0.07, vol: 0.18, lp: 1500, pri: 1 });
    },
    hit(r) {
      burst({ dur: 0.05, vol: 0.3, f0: 1800 * r, f1: 700, q: 1.2, pri: 2 });
      tone({ type: 'triangle', f0: 420 * r, f1: 160, dur: 0.07, vol: 0.2, pri: 2 });
    },
    enemyDie(r) {
      tone({ type: 'sawtooth', f0: 320 * r, f1: 38, dur: 0.45, vol: 0.28, lp: 1800, pri: 3 });
      burst({ ft: 'lowpass', dur: 0.4, vol: 0.35, f0: 2400, f1: 150, pri: 3 });
    },
    pickup(r) {
      tone({ f0: 660 * r, dur: 0.09, vol: 0.22, pri: 3 });
      tone({ f0: 990 * r, t: 0.07, dur: 0.14, vol: 0.22, pri: 3 });
    },
    playerHit() {
      tone({ f0: 140, f1: 40, dur: 0.28, vol: 0.5, pri: 5 });
      tone({ type: 'sawtooth', f0: 95, f1: 80, dur: 0.25, vol: 0.18, lp: 600, pri: 5 });
      burst({ ft: 'lowpass', dur: 0.22, vol: 0.4, f0: 1200, f1: 200, pri: 5 });
    },
    ui() { tone({ f0: 880, f1: 1320, dur: 0.05, vol: 0.14, pri: 2 }); },
    bossWarn() {
      // three rising pulses + noise riser: clear telegraph before an attack
      [0, 0.28, 0.56].forEach((t, i) => tone({ type: 'sawtooth', f0: 330 * (1 + i * 0.25), t, dur: 0.22, vol: 0.28, lp: 1400, pri: 8 }));
      burst({ dur: 1.0, vol: 0.2, f0: 300, f1: 3000, q: 2, atk: 0.3, pri: 8 });
    },
    thud() {
      tone({ type: 'sine', f0: 90, f1: 28, dur: 0.55, vol: 0.55, atk: 0.005, pri: 6 });
      burst({ ft: 'lowpass', dur: 0.5, vol: 0.5, f0: 700, f1: 80, atk: 0.005, pri: 6 });
    },
    whistle() {
      tone({ type: 'sine', f0: 2600, f1: 900, dur: 0.9, vol: 0.1, atk: 0.05, pri: 4 });
      burst({ ft: 'bandpass', dur: 0.8, vol: 0.12, f0: 3000, f1: 1000, q: 3, pri: 4 });
    },
    coreOpen() {
      tone({ f0: 520, f1: 780, dur: 0.18, vol: 0.2, pri: 5 }); tone({ f0: 780, f1: 1040, t: 0.12, dur: 0.22, vol: 0.2, pri: 5 });
    },
    bossRoar() {
      // two detuned saws sliding down + rumbling noise
      tone({ type: 'sawtooth', f0: 90, f1: 38, dur: 1.7, vol: 0.4, atk: 0.12, lp: 700, pri: 8 });
      tone({ type: 'sawtooth', f0: 95, f1: 41, dur: 1.7, vol: 0.3, atk: 0.12, lp: 600, pri: 8 });
      burst({ ft: 'lowpass', dur: 1.6, vol: 0.45, f0: 900, f1: 150, atk: 0.1, pri: 8 });
    }
  };

  function play(name) {
    const fn = SFX[name];
    if (!fn) { if (!warned[name]) { warned[name] = 1; console.warn('audio: unknown sound', name); } return false; }
    if (!unlocked || ctx.state !== 'running') return false;
    const now = ctx.currentTime;
    if (now - (lastPlay[name] ?? -1) < GAP[name]) return false;   // rate limit (auto-fire safe)
    lastPlay[name] = now;
    fn(1 + (Math.random() - 0.5) * 0.12);
    return true;
  }

  // ---------- music: pad + (bass, arp) + (drums, drone), layers fade in/out ----------
  function startPad() {
    if (mus.pad) return;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lfo = ctx.createOscillator();
    [o1, o2, lfo].forEach(o => claim(o, 9, 'mus'));
    o1.type = 'triangle'; o1.detune.value = 5; o1.frequency.value = ROOTS[0] * 2;
    o2.type = 'sine'; o2.frequency.value = ROOTS[0] * 3;
    lfo.frequency.value = 0.08;
    const lp = F('lowpass', 500, 0.7), lg = G(180);
    link(lfo, lg, lp.frequency);                  // slow filter drift
    link(o1, lp); link(o2, lp); link(lp, G(0.22), mus.layer[0]);
    [o1, o2, lfo].forEach(o => o.start());
    mus.pad = { o1, o2, lp, nodes: [o1, o2, lfo] };
  }
  function stopPad() {
    const p = mus.pad; if (!p) return;
    mus.pad = null;
    p.nodes.forEach(o => { try { o.stop(); } catch (e) { /* ignore */ } });
  }
  function shutdownMusic() {
    clearInterval(mus.timer); mus.timer = 0;
    stopPad(); mus.active.fill(false);
  }
  function playStep(s, t) {
    const k = s & 15, root = ROOTS[(s >> 4) & 3];
    if (k === 0 && mus.pad) {                     // pad glides to the new chord each bar
      const at = ctx.currentTime + t;
      mus.pad.o1.frequency.setTargetAtTime(root * 2, at, 0.35);
      mus.pad.o2.frequency.setTargetAtTime(root * 3, at, 0.35);
    }
    if (mus.active[1]) {                          // combat: pulse bass + arpeggio
      if (!(k & 1)) tone({ type: 'sawtooth', f0: root, t, dur: 0.14, vol: 0.28, lp: 420, pri: 3, cat: 'mus', out: mus.layer[1] });
      if (ARP[k] !== null) tone({ type: 'triangle', f0: root * 4 * 2 ** (ARP[k] / 12), t, dur: 0.12, vol: 0.12, pri: 3, cat: 'mus', out: mus.layer[1] });
    }
    if (mus.active[2]) {                          // boss: drums + low drone
      if (!(k & 3)) tone({ f0: 140, f1: 45, t, dur: 0.2, vol: 0.5, pri: 3, cat: 'mus', out: mus.layer[2] });
      if (k === 4 || k === 12) burst({ t, dur: 0.14, vol: 0.28, f0: 1800, q: 0.8, pri: 3, cat: 'mus', out: mus.layer[2] });
      if (k & 1) burst({ t, dur: 0.03, vol: 0.1, ft: 'highpass', f0: 7000, pri: 3, cat: 'mus', out: mus.layer[2] });
      if (k === 0) tone({ type: 'sawtooth', f0: root, t, dur: STEP * 8, vol: 0.2, atk: 0.05, lp: 300, pri: 3, cat: 'mus', out: mus.layer[2] });
    }
  }
  function tick() {                               // look-ahead scheduler, runs every 80 ms
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (mus.next < now - 0.1) mus.next = now + 0.05;   // recover after a stall
    while (mus.next < now + 0.3) {
      playStep(mus.step, mus.next - now);
      mus.step = (mus.step + 1) % 64;
      mus.next += STEP;
    }
  }
  function applyMusic() {
    const st = want.music, lv = LV[st];
    if (!lv) return;
    const now = ctx.currentTime;
    clearTimeout(mus.stopT);
    if (st !== 'off') {
      startPad();
      mus.pad.lp.frequency.setTargetAtTime(CUT[st], now, 0.8);
      if (!mus.timer) { mus.next = now + 0.1; mus.step = 0; mus.timer = setInterval(tick, 80); }
    } else {
      mus.stopT = setTimeout(shutdownMusic, 3500);     // let the fade finish first
    }
    lv.forEach((on, i) => {                            // smooth crossfade, no hard cuts
      clearTimeout(mus.offT[i]);
      if (on) mus.active[i] = true;
      else if (mus.active[i]) mus.offT[i] = setTimeout(() => { mus.active[i] = false; }, 3000);
      mus.layer[i].gain.setTargetAtTime(on, now, 0.6);
    });
  }

  // ---------- ambient scenes ----------
  function noiseSrc(sc) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    claim(s, 9, 'amb'); s.start(0, Math.random() * 2); sc.srcs.push(s);
    return s;
  }
  function oscSrc(sc, type, f) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = f;
    claim(o, 9, 'amb'); o.start(); sc.srcs.push(o);
    return o;
  }
  function every(sc, min, max, fn) {                   // random repeating event, cleared when scene ends
    let id = 0;
    const go = () => { if (sc.dead) return; fn(); id = setTimeout(go, (min + Math.random() * (max - min)) * 1000); };
    id = setTimeout(go, (min + Math.random() * (max - min)) * 1000);
    sc.stops.push(() => clearTimeout(id));
  }
  const AMB = {
    nova(sc) {                                         // rain + low city rumble
      const n = noiseSrc(sc);
      link(n, F('highpass', 900), F('lowpass', 7500), G(0.55), sc.gain);   // rain hiss
      link(n, F('bandpass', 380, 0.7), G(0.3), sc.gain);                   // rain on water
      const hl = F('lowpass', 220);
      link(oscSrc(sc, 'sine', 55), hl); link(oscSrc(sc, 'triangle', 82.5), hl);
      link(hl, G(0.18), sc.gain);                                          // city rumble
      every(sc, 0.6, 2.5, () => tone({ f0: 1400 + Math.random() * 900, f1: 700, dur: 0.06, vol: 0.05, pri: 1, cat: 'amb', out: sc.gain }));          // drips
      every(sc, 9, 18, () => burst({ ft: 'lowpass', dur: 2.2, vol: 0.5, f0: 220, f1: 50, atk: 0.4, pri: 1, cat: 'amb', out: sc.gain }));              // thunder
    },
    crimson(sc) {                                      // wind + sand + low drone
      const n = noiseSrc(sc), f = F('bandpass', 500, 0.8), wind = G(0.5);
      link(n, f, wind, sc.gain);
      const lfo = oscSrc(sc, 'sine', 0.13);
      link(lfo, G(260), f.frequency); link(lfo, G(0.18), wind.gain);       // gusts
      link(n, F('highpass', 3500), G(0.05), sc.gain);                      // blowing sand
      link(oscSrc(sc, 'sine', 48), G(0.1), sc.gain);                       // drone
      every(sc, 7, 15, () => burst({ ft: 'lowpass', dur: 1.2, vol: 0.35, f0: 260, f1: 70, atk: 0.3, pri: 1, cat: 'amb', out: sc.gain }));              // distant debris
    },
    helix(sc) {                                        // cold hum, lots of silence
      const lp = F('lowpass', 900);
      link(lp, G(0.14), sc.gain);
      [['sine', 60], ['sine', 60.8], ['triangle', 120]].forEach(([t, f]) => link(oscSrc(sc, t, f), lp));        // slow beating hum
      link(oscSrc(sc, 'sine', 3150), G(0.006), sc.gain);                   // faint whine
      link(noiseSrc(sc), F('lowpass', 260), G(0.05), sc.gain);             // ventilation
      every(sc, 9, 18, () => tone({ f0: 2400, dur: 1.8, vol: 0.05, atk: 0.01, pri: 1, cat: 'amb', out: sc.gain }));                                    // lone ping
    },
    vortex(sc) {                                       // low bass hum, reversed swooshes, tense falling tones
      const lp = F('lowpass', 300);
      link(lp, G(0.2), sc.gain);
      [['sine', 36], ['sine', 36.7], ['triangle', 54]].forEach(([t, f]) => link(oscSrc(sc, t, f), lp));
      link(noiseSrc(sc), F('bandpass', 180, 1.2), G(0.04), sc.gain);
      every(sc, 8, 14, () => burst({ ft: 'bandpass', dur: 2.6, vol: 0.28, f0: 160, f1: 1800, atk: 2.2, pri: 1, cat: 'amb', out: sc.gain }));          // reversed swoosh
      every(sc, 6, 12, () => tone({ f0: 900, f1: 300, dur: 2.4, vol: 0.04, atk: 0.4, pri: 1, cat: 'amb', out: sc.gain }));                              // tense falling tone
    }
  };
  function retire(sc) {
    sc.dead = true; sc.stops.forEach(s => s());
    sc.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
    setTimeout(() => {
      sc.srcs.forEach(s => { try { s.stop(); } catch (e) { /* ignore */ } });
      try { sc.gain.disconnect(); } catch (e) { /* ctx closed */ }
    }, 3000);
  }
  function applyAmbient() {
    const name = want.ambient, now = ctx.currentTime;
    if (amb && amb.name === name) return;
    if (amb) retire(amb);
    amb = null;
    if (!AMB[name]) return;                            // 'off' or unknown
    const sc = { name, srcs: [], stops: [], dead: false, gain: G(0) };
    sc.gain.gain.setTargetAtTime(1, now, 0.7);         // fade in
    sc.gain.connect(bus.ambient);
    AMB[name](sc);
    amb = sc;
  }

  // ---------- mobile unlock: first touch creates and resumes the context ----------
  let closed = false;
  function unlock() {
    if (closed) return;
    if (!ctx && !init()) return;
    if (ctx.state !== 'running') {
      const s = ctx.createBufferSource();              // silent buffer: iOS needs it inside the gesture
      s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
      ctx.resume();
    }
    if (!unlocked) { unlocked = true; applyAmbient(); applyMusic(); for (const n in sUrls) decodeS(n); }
  }
  // iOS only unlocks on touchend/click, so all of these are listened to (also re-resumes after interruptions)
  const UNLOCK_EV = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  UNLOCK_EV.forEach(e => addEventListener(e, unlock, { passive: true }));
  let gamePaused = false;

  const onVis = () => {
    if (!ctx) return;
    try { if (document.hidden) { const r = ctx.suspend(); if (r && r.catch) r.catch(() => {}); } else if (!gamePaused) { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); } } catch (_) {}
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    play,
    // sampled sounds (CC0 files): loadSample(name, url) then playSample(name, {loop, gain, bus, rate}) -> stop(fade)
    loadSample(name, url) { sUrls[name] = url; if (unlocked) decodeS(name); },
    playSample(name, o = {}) {
      if (!unlocked || !ctx || ctx.state !== 'running') return null; const buf = sBuf[name]; if (!buf) { decodeS(name); return null; }
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = !!o.loop; s.playbackRate.value = o.rate || 1; const g = ctx.createGain(); g.gain.value = 0; s.connect(g); g.connect(bus[o.bus || 'sfx']); const t = ctx.currentTime; g.gain.setTargetAtTime(o.gain == null ? 1 : o.gain, t, o.fadeIn || 0.05); s.start(t);
      return (fade = 0.4) => { try { g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); s.stop(ctx.currentTime + fade + .2); } catch (_) {} };
    },
    setPaused(p) { gamePaused = !!p; if (!ctx) return; try { const r = p ? ctx.suspend() : (document.hidden ? null : ctx.resume()); if (r && r.catch) r.catch(() => {}); } catch (_) {} },
    dispose() { document.removeEventListener('visibilitychange', onVis); try { if (amb) { amb.dead = true; amb.stops.forEach(f => f()); amb = null; } } catch (_) {} UNLOCK_EV.forEach(e => removeEventListener(e, unlock)); clearInterval(mus.timer); mus.timer = 0; clearTimeout(mus.stopT); (mus.offT || []).forEach(t => clearTimeout(t)); closed = true; try { if (ctx) { const r = ctx.close(); if (r && r.catch) r.catch(() => {}); } } catch (_) {} },
    setAmbient(name) { want.ambient = name; if (unlocked) applyAmbient(); },
    setMusic(state) { want.music = state; if (unlocked) applyMusic(); },
    setVolume(name, v) {
      if (!(name in vol)) return;
      vol[name] = Math.min(1, Math.max(0, +v || 0));
      if (unlocked) bus[name].gain.setTargetAtTime(vol[name], ctx.currentTime, 0.05);
    },
    getVolume: name => vol[name],
    get unlocked() { return unlocked; }
  };
}

export default createAudio;
