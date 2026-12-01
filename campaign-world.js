export function createCampaignWorld(THREE, scene, groundY = () => 0) {
  const root = new THREE.Group();
  root.name = 'campaign-world-m10-m15';
  scene.add(root);
  const points = [];
  const civilianMeshes = [];
  const checkpointMeshes = [];
  const palette = {
    scan: 0x4ad8ff,
    radio: 0xb78cff,
    power: 0x35e08a,
    interact: 0xffd02a,
    defend: 0xff6347,
    civilian: 0xffb86b,
  };
  const mat = (color, emissive = color) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: .65, roughness: .42, metalness: .25 });
  const ring = (color, radius = 1.25) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(radius, radius + .16, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .82, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = .08;
    return m;
  };
  const beacon = (color, height = 1.45) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.22, .32, height, 8), mat(color));
    body.position.y = height / 2 + .2;
    const cap = new THREE.Mesh(new THREE.OctahedronGeometry(.28, 0), new THREE.MeshBasicMaterial({ color }));
    cap.position.y = height + .38;
    g.add(body, cap);
    return g;
  };
  const addPoint = ({ id, mission, type, x, z, label, color = palette.interact, shape = 'beacon' }) => {
    const g = new THREE.Group();
    g.position.set(x, groundY(x, z), z);
    const r = ring(color, type === 'defend' ? 2.4 : 1.15);
    const b = shape === 'terminal'
      ? new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.5, .55), mat(color))
      : beacon(color, type === 'defend' ? 1.9 : 1.25);
    if (shape === 'terminal') {
      b.position.y = .75;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(.72, .42), new THREE.MeshBasicMaterial({ color: 0x9fefff }));
      screen.position.set(0, .98, .29);
      g.add(screen);
    }
    g.add(r, b);
    root.add(g);
    const point = { id, mission, type, x, z, label, g, ring: r, beacon: b, used: false };
    points.push(point);
    return point;
  };

  // M10: camera, street sign and abandoned vehicle breakpoints.
  addPoint({ id: 'breakpoint-camera', mission: 'M10', type: 'scan', x: -111, z: -37, label: 'كاميرا ممسوحة', color: palette.scan });
  addPoint({ id: 'breakpoint-sign', mission: 'M10', type: 'scan', x: -37, z: -37, label: 'إشارة شارع ممسوحة', color: palette.scan });
  addPoint({ id: 'breakpoint-car', mission: 'M10', type: 'scan', x: 37, z: -37, label: 'مركبة متوقفة ممسوحة', color: palette.scan, shape: 'terminal' });

  // M11: the radio trail leading toward the building.
  addPoint({ id: 'radio-1', mission: 'M11', type: 'scan', x: -111, z: 37, label: 'نقطة راديوية 1', color: palette.radio });
  addPoint({ id: 'radio-2', mission: 'M11', type: 'scan', x: -37, z: 37, label: 'نقطة راديوية 2', color: palette.radio });
  addPoint({ id: 'radio-3', mission: 'M11', type: 'scan', x: 37, z: 37, label: 'نقطة راديوية 3', color: palette.radio });

  // M12: power key, two valves, then the service door.
  addPoint({ id: 'power-key', mission: 'M12', type: 'collect', x: 111, z: 37, label: 'مفتاح الطاقة', color: palette.power, shape: 'terminal' });
  addPoint({ id: 'valve-1', mission: 'M12', type: 'interact', x: 111, z: 111, label: 'صمام الصيانة 1', color: palette.interact });
  addPoint({ id: 'valve-2', mission: 'M12', type: 'interact', x: 37, z: 111, label: 'صمام الصيانة 2', color: palette.interact });
  addPoint({ id: 'service-door', mission: 'M12', type: 'interact', x: -37, z: 111, label: 'باب الصيانة', color: palette.power, shape: 'terminal' });

  // M13: shelter panel and gate.
  addPoint({ id: 'shelter-panel', mission: 'M13', type: 'defend', x: -111, z: 111, label: 'لوحة بوابة الملجأ', color: palette.defend, shape: 'terminal' });
  addPoint({ id: 'shelter-gate', mission: 'M13', type: 'interact', x: -111, z: 185, label: 'بوابة الملجأ', color: palette.power, shape: 'terminal' });

  // M14: three terminals, with the third one revealing the shelter coordinates.
  for (let i = 0; i < 3; i++) addPoint({ id: `terminal-${i + 1}`, mission: 'M14', type: 'interact', x: 37 + i * 3.2, z: 185, label: `طرفية سجل النقل ${i + 1}`, color: palette.radio, shape: 'terminal' });

  // M15: one visible civilian group and three checkpoints on the evacuation route.
  const civilianRoot = new THREE.Group(); civilianRoot.visible = false; root.add(civilianRoot);
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.24, .3, 1.05, 7), mat(i % 2 ? 0x6f9bd1 : 0xd18a68)); body.position.y = .78;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 6), mat(0xd7a47e)); head.position.y = 1.48;
    g.add(body, head);
    g.position.set(37 + (i % 4 - 1.5) * 1.15, .25, 52 + Math.floor(i / 4) * 2.2);
    civilianRoot.add(g); civilianMeshes.push(g);
  }
  for (let i = 0; i < 3; i++) {
    const p = addPoint({ id: `evac-checkpoint-${i + 1}`, mission: 'M15', type: 'reach', x: 37, z: 75 + i * 36, label: `نقطة تفتيش ${i + 1}`, color: palette.civilian, shape: 'terminal' });
    checkpointMeshes.push(p);
  }
  const evacuation = addPoint({ id: 'evacuation', mission: 'M15', type: 'reach', x: 37, z: 177, label: 'نقطة الإخلاء', color: palette.power, shape: 'terminal' });
  evacuation.g.visible = false;

  const byMission = mission => points.filter(p => p.mission === mission);
  const setMission = (mission, progress = {}) => {
    for (const p of points) {
      const visible = p.mission === mission && !(progress[p.id] >= 1 || progress[`point:${p.id}`] >= 1 || progress[p.type] >= 1);
      p.g.visible = visible;
      p.used = !visible;
    }
    civilianRoot.visible = mission === 'M15';
    for (const p of checkpointMeshes) p.g.visible = mission === 'M15' && !(progress[p.id] >= 1 || progress[`point:${p.id}`] >= 1);
    evacuation.g.visible = mission === 'M15' && (progress.checkpoints >= 3) && !(progress.evacuation >= 1);
  };
  const nearest = (mission, type, x, z, radius = 5) => {
    let best = null, bestD = radius;
    for (const p of byMission(mission)) {
      if (p.type !== type || p.used || !p.g.visible) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  };
  const update = (dt, time, player, mission, collected = 0) => {
    for (const p of points) {
      if (!p.g.visible) continue;
      p.ring.material.opacity = .58 + Math.sin(time * 4 + p.x) * .18;
      p.beacon.rotation.y += dt * .65;
      p.beacon.position.y = Math.sin(time * 3 + p.z) * .08;
    }
    if (mission === 'M15' && civilianRoot.visible) {
      const spread = Math.max(0, 1 - collected / 8);
      for (let i = 0; i < civilianMeshes.length; i++) {
        const g = civilianMeshes[i];
        const tx = player.x + ((i % 4) - 1.5) * 1.15;
        const tz = player.z + 3.5 + Math.floor(i / 4) * 1.2;
        const k = Math.min(1, dt * (collected >= 8 ? .6 : .9));
        g.position.x += (tx - g.position.x) * k;
        g.position.z += (tz - g.position.z) * k;
        g.visible = spread > i / 8;
        g.rotation.y = Math.atan2(player.x - g.position.x, player.z - g.position.z);
      }
    }
  };
  const reset = () => { for (const p of points) { p.used = false; p.g.visible = false; } civilianRoot.visible = false; };
  return { root, points, civilianMeshes, checkpointMeshes, evacuation, setMission, nearest, update, reset };
}
