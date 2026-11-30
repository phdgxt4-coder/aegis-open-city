#!/usr/bin/env node
import { existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const required = [
  'index.html', 'open.js', 'audio.js',
  'vendor/three.module.min.js',
  'vendor/addons/loaders/GLTFLoader.js',
  'vendor/addons/utils/BufferGeometryUtils.js',
  'vendor/addons/utils/SkeletonUtils.js',
  'models/body.glb', 'models/gear.glb', 'models/hair_buzzed.glb',
  'models/outfit.glb', 'models/ual.glb'
];
let failed = false;
for (const file of required) {
  const path = resolve(root, file);
  if (!existsSync(path) || statSync(path).size === 0) {
    console.error(`MISSING or EMPTY: ${file}`);
    failed = true;
  }
}
for (const file of ['open.js', 'audio.js']) {
  const result = spawnSync(process.execPath, ['--check', resolve(root, file)], { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error(result.stderr || `Syntax error: ${file}`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log(`AEGIS validation passed: ${required.length} required files and JavaScript syntax checks are OK.`);
