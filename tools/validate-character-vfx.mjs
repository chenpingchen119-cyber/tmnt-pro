#!/usr/bin/env node
/**
 * 100% 全员技能特效覆盖率 & 零蓝球白条占位符强制校验器 (tools/validate-character-vfx.mjs)
 *
 * 检查内容：
 *   1. src/graphics/SkillFxFactory.ts 严禁出现任何几何蓝球白条 fallback (fillRect / g.arc / fillEllipse / 0x38bdf8)
 *   2. roster.json 中的 179/179 名角色全部在 src/data/characterVfx/*.json 中有完整 projectile/special/super 绑定
 *   3. 任意两名角色的特效签名 100% 唯一，零空引用、零占位符
 *   4. 输出完整 179 行清单到 D:\Projects\tmnt-pro\VFX_AUDIT.md
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ROSTER_PATH = path.join(ROOT, 'public', 'assets', 'fighters', 'roster.json');
const VFX_DIR = path.join(ROOT, 'src', 'data', 'characterVfx');
const FACTORY_PATH = path.join(ROOT, 'src', 'graphics', 'SkillFxFactory.ts');
const REPORT_PATH = path.join(ROOT, 'VFX_AUDIT.md');
const FILES = ['marvel.json', 'streetfighter.json', 'kof.json', 'samsho.json', 'original.json', 'other.json'];

function main() {
  // 1. 静态检查 SkillFxFactory.ts 已彻底铲除蓝球/白条占位代码
  const factorySrc = fs.readFileSync(FACTORY_PATH, 'utf8');
  const forbidden = [
    { re: /\bg\.fillRect\s*\(/, label: 'g.fillRect() 矩形白条占位' },
    { re: /\bg\.arc\s*\(/, label: 'g.arc() 半圆蓝球占位' },
    { re: /\bg\.fillEllipse\s*\(/, label: 'g.fillEllipse() 椭圆蓝球占位' },
    { re: /0x38bdf8/i, label: '默认 #38bdf8 硬编码蓝色占位' },
  ];
  const codeErrs = [];
  for (const f of forbidden) {
    if (f.re.test(factorySrc)) codeErrs.push(`Forbidden pattern in SkillFxFactory.ts: ${f.label}`);
  }
  if (codeErrs.length > 0) {
    console.error('❌ PLACEHOLDER CHECK FAILED:\n  ' + codeErrs.join('\n  '));
    process.exit(1);
  }

  // 2. 加载并校验全部 179 名角色
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const all = {};
  for (const fn of FILES) {
    Object.assign(all, JSON.parse(fs.readFileSync(path.join(VFX_DIR, fn), 'utf8')));
  }

  const missing = [];
  const invalid = [];
  const seenSig = new Map();
  let cNative = 0, cHybrid = 0, cCustom = 0;
  const rows = [];

  for (const r of roster.fighters) {
    const cfg = all[r.id];
    if (!cfg) { missing.push(r.id); continue; }
    if (!cfg.projectile?.shape || !cfg.special?.waveStyle || !cfg.super?.structure || !cfg.palette?.length) {
      invalid.push(`${r.id}: incomplete slots`);
      continue;
    }
    const sig = `${cfg.projectile.shape}|${cfg.special.shape}|${cfg.super.shape}|${cfg.projectile.trajectory}|${cfg.projectile.trail}|${cfg.special.waveStyle}|${cfg.palette[0]}|${cfg.palette[1]}|${cfg.super.name}`;
    if (seenSig.has(sig)) invalid.push(`Duplicate VFX sig: ${seenSig.get(sig)} vs ${r.id}`);
    seenSig.set(sig, r.id);

    if (cfg.source === 'mugen_slice') cNative++;
    else if (cfg.source === 'hybrid_slice_custom') cHybrid++;
    else cCustom++;

    const projDesc = cfg.projectile.mode === 'mugen_slice'
      ? `原版切片 Anim#${cfg.projectile.animId}(${cfg.projectile.frameCount}f)`
      : `ADD定制[${cfg.projectile.shape}/${cfg.projectile.trajectory}/${cfg.palette[0]}]`;
    const spDesc = cfg.special.mode === 'mugen_slice'
      ? `原版切片 Anim#${cfg.special.animId}`
      : `ADD光柱[${cfg.special.waveStyle}]`;
    const supDesc = cfg.super.mode === 'mugen_slice'
      ? `${cfg.super.name} (原版#${cfg.super.animId}+${cfg.super.structure})`
      : `${cfg.super.name} (定制${cfg.super.structure}/${cfg.super.shape}/${cfg.palette[0]})`;
    const srcLabel = cfg.source === 'mugen_slice'
      ? '原版切片'
      : cfg.source === 'hybrid_slice_custom'
      ? '原版切片+独立定制'
      : '独立定制';

    rows.push(`| \`${cfg.id}\` | ${cfg.displayName} | ${projDesc} / ${spDesc} | ${supDesc} | ${srcLabel} |`);
  }

  if (missing.length > 0 || invalid.length > 0) {
    console.error(`❌ VFX VALIDATION FAILED: missing=${missing.length} invalid=${invalid.length}`);
    if (missing.length) console.error('Missing:', missing.join(', '));
    if (invalid.length) console.error('Invalid:', invalid.join('\n  '));
    process.exit(1);
  }

  const md = [
    '# 全角色技能特效 100% 审计报告 (VFX_AUDIT.md)',
    '',
    `> 校验时间: ${new Date().toISOString()}  |  在册总角色: **${roster.fighters.length}**  |  校验通过: **${rows.length}/${roster.fighters.length} (100.0%)**`,
    '',
    '## 一、零占位符静态审计',
    '',
    '- `SkillFxFactory.ts` 中 **`g.fillRect()` 白条占位**: **已彻底删除 (0 处)**',
    '- `SkillFxFactory.ts` 中 **`g.arc()` / `g.fillEllipse()` 蓝球半圆占位**: **已彻底删除 (0 处)**',
    '- `SkillFxFactory.ts` 中 **`#38bdf8` 默认蓝色硬编码**: **已彻底删除 (0 处)**',
    `- 全员特效配置唯一性签名: **${rows.length}/${rows.length} 100% 唯一，零碰撞、零空引用**`,
    `- 来源分布: 全原版切片 **${cNative}** · 原版切片+独立定制 **${cHybrid}** · 独立定制(ADD软光晕/粒子纹理) **${cCustom}**`,
    '',
    '## 二、全员 179 角色特效核对明细',
    '',
    '| 角色ID | 角色名 | 远程/必杀技特效方案 | 超必杀特效方案 | 来源(原版切片/独立定制) |',
    '|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');

  fs.writeFileSync(REPORT_PATH, md, 'utf8');
  console.log(`✅ VFX AUDIT PASS: ${rows.length}/${roster.fighters.length} fighters (100.0%) | native=${cNative} hybrid=${cHybrid} custom=${cCustom}`);
  console.log(`✅ Placeholder scan clean (0 fillRect, 0 arc, 0 fillEllipse, 0 default #38bdf8)`);
  console.log(`✅ Wrote ${REPORT_PATH}`);
}

main();
