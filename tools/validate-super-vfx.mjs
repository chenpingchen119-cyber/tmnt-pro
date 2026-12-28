#!/usr/bin/env node
/**
 * 179 全角色超必杀“一角一套”唯一性强制校验器 (tools/validate-super-vfx.mjs)
 *
 * 严格检查：
 *   1. roster.json 中 100% 角色在 src/data/superVfx/*.json 中均有独立配置（无缺失、无 default）
 *   2. 严禁任何两名角色共享：
 *      - 相同 superName
 *      - 相同 (structure + primary + secondary)
 *      - 相同 (structure + trailMotif + burstStyle + impactStyle)
 *      - 相同完整配置签名
 *   任一违例直接退出码 1 报错！
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ROSTER_PATH = path.join(ROOT, 'public', 'assets', 'fighters', 'roster.json');
const VFX_DIR = path.join(ROOT, 'src', 'data', 'superVfx');
const FILES = ['marvel.json', 'streetfighter.json', 'kof.json', 'samsho.json', 'original.json', 'other.json'];

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const all = {};
  for (const fn of FILES) {
    const p = path.join(VFX_DIR, fn);
    if (!fs.existsSync(p)) {
      console.error(`❌ Missing VFX file: ${p}`);
      process.exit(1);
    }
    const obj = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const [k, v] of Object.entries(obj)) {
      if (all[k]) {
        console.error(`❌ Duplicate fighter ID across files: ${k}`);
        process.exit(1);
      }
      all[k] = v;
    }
  }

  const missing = [];
  const errors = [];
  const seenName = new Map();
  const seenSP = new Map();
  const seenSM = new Map();
  const seenSig = new Map();
  const structCounts = {};

  for (const f of roster.fighters) {
    const cfg = all[f.id];
    if (!cfg || f.id === 'default') {
      missing.push(f.id);
      continue;
    }
    structCounts[cfg.structure] = (structCounts[cfg.structure] || 0) + 1;

    if (seenName.has(cfg.superName)) errors.push(`Duplicate superName "${cfg.superName}": ${seenName.get(cfg.superName)} vs ${f.id}`);
    seenName.set(cfg.superName, f.id);

    const sp = `${cfg.structure}|${cfg.palette.primary}|${cfg.palette.secondary}`;
    if (seenSP.has(sp)) errors.push(`Duplicate structure+palette "${sp}": ${seenSP.get(sp)} vs ${f.id}`);
    seenSP.set(sp, f.id);

    const sm = `${cfg.structure}|${cfg.particles.trailMotif}|${cfg.particles.burstStyle}|${cfg.particles.impactStyle}`;
    if (seenSM.has(sm)) errors.push(`Duplicate structure+motifs "${sm}": ${seenSM.get(sm)} vs ${f.id}`);
    seenSM.set(sm, f.id);

    const sig = `${sp}|${sm}|${cfg.superName}|${cfg.trajectory.directionPattern}|${cfg.cutIn.bannerAngle}|${cfg.audio.sfxLayer}`;
    if (seenSig.has(sig)) errors.push(`Duplicate full signature: ${seenSig.get(sig)} vs ${f.id}`);
    seenSig.set(sig, f.id);
  }

  if (missing.length > 0) {
    console.error(`❌ Missing superVfx configs (${missing.length}): ${missing.join(', ')}`);
    process.exit(1);
  }
  if (errors.length > 0) {
    console.error(`❌ Uniqueness violations (${errors.length}):\n  ` + errors.join('\n  '));
    process.exit(1);
  }

  console.log(`✅ UNIQUENESS PASS: ${roster.fighters.length}/${roster.fighters.length} fighters have 100% unique Super VFX!`);
  console.log('📊 Structure distribution:', structCounts);
}

main();
