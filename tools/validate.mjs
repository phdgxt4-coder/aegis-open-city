#!/usr/bin/env node
import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const required = [
  'index.html', 'open.js', 'signal-missions.js', 'audio.js', 'AegisVFX.js', 'realism.js', 'destruction.js', 'fallback_n3/open.js',
  'vendor/three.module.min.js',
  'vendor/addons/loaders/GLTFLoader.js',
  'vendor/addons/utils/BufferGeometryUtils.js',
  'vendor/addons/utils/SkeletonUtils.js',
  'models/body.glb', 'models/gear.glb', 'models/hair_buzzed.glb',
  'models/outfit.glb', 'models/ual.glb', 'models/p_car_broken.glb',
  'models/p_car_police.glb', 'models/p_debris.glb', 'models/p_bricks.glb',
  'models/p_structure.glb',
  ...['chad', 'kate', 'steve', 'megan'].flatMap(name => [
    `models/${name}.glb`, `models/${name}_walk.glb`, `models/${name}_run.glb`
  ]),
  ...['drone', 'wind', 'heli', 'alarm', 'boom', 'crowd', 'crack', 'rain', 'fire', 'collapse', 'rubble', 'dblast', 'dexp', 'arty'].map(name => `models/s_${name}.mp3`)
];
let failed = false;
for (const file of required) {
  const path = resolve(root, file);
  if (!existsSync(path) || statSync(path).size === 0) {
    console.error(`MISSING or EMPTY: ${file}`);
    failed = true;
  }
}
const sourceFiles = [];
const collectSources = dir => {
  for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.') && entry.name !== 'vendor') collectSources(rel);
    } else if (entry.name.endsWith('.js') && !entry.name.endsWith('.min.js')) sourceFiles.push(rel);
  }
};
collectSources('');
for (const file of sourceFiles) {
  const result = spawnSync(process.execPath, ['--check', resolve(root, file)], { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stderr || `Syntax error: ${file}`);
    failed = true;
  }
}
for (const file of sourceFiles) {
  const source = await import('node:fs/promises').then(fs => fs.readFile(resolve(root, file), 'utf8'));
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const importBase = file.startsWith('fallback_n3/') ? root : resolve(root, file, '..');
  for (const match of code.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]/g)) {
    const dependency = resolve(importBase, match[1]);
    if (!existsSync(dependency)) { console.error(`MISSING IMPORT: ${file} -> ${match[1]}`); failed = true; }
  }
}
if (failed) process.exit(1);
console.log(`AEGIS validation passed: ${required.length} required files, ${sourceFiles.length} JavaScript modules, and local imports are OK.`);
