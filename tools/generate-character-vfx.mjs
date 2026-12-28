#!/usr/bin/env node
/**
 * 全员 179 角色独立技能特效配置生成器 (tools/generate-character-vfx.mjs)
 *
 * 规则：
 *   1. 原版优先：扫描每位角色真实 fx.json，凡含原版 Projectile / Explod 贴图帧，100% 绑定 mugen_slice！
 *   2. 缺失则独立定制：严禁通用蓝球/白条！按角色自身元素、武器、三色色板与招式名生成唯一 custom_add_vfx！
 *   3. 输出按分类拆分的 6 个 JSON: src/data/characterVfx/{marvel,streetfighter,kof,samsho,original,other}.json
 *   4. 强制保证 179/179 零碰撞唯一签名。
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ROSTER_PATH = path.join(ROOT, 'public', 'assets', 'fighters', 'roster.json');
const FIGHTERS_ROOT = path.join(ROOT, 'public', 'assets', 'fighters');
const LEGACY_SPRITES_ROOT = path.join(ROOT, 'public', 'assets', 'game_sprites');
const SUPER_VFX_DIR = path.join(ROOT, 'src', 'data', 'superVfx');
const OUT_DIR = path.join(ROOT, 'src', 'data', 'characterVfx');

const SHAPES = [
  'chi_comet', 'twin_crescent', 'fang_lance', 'dragon_flame',
  'photon_beam', 'volt_arc', 'frost_prism', 'star_chakram',
  'shadow_vortex', 'petal_spiral', 'web_star', 'shield_aura',
  'skull_ember', 'earth_spike', 'holy_flare', 'acid_orb',
];
const WAVES = ['ice_crystal', 'volt_pillar', 'inferno_eruption', 'plasma_geyser', 'shadow_rift', 'jade_geyser'];
const TRAJS = ['linear', 'sine_wave', 'accelerating', 'rising_arc', 'spiral_drift', 'heavy_surge'];
const TRAILS = ['ember_ribbon', 'spark_chain', 'frost_mist', 'petal_wake', 'plasma_dots', 'shadow_smoke', 'blade_echo', 'star_dust'];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function loadAllSuperVfx() {
  const out = {};
  for (const fn of ['marvel.json', 'streetfighter.json', 'kof.json', 'samsho.json', 'original.json', 'other.json']) {
    Object.assign(out, JSON.parse(fs.readFileSync(path.join(SUPER_VFX_DIR, fn), 'utf8')));
  }
  return out;
}

function readFxJson(entry) {
  const p = entry.source === 'mugen_v2'
    ? path.join(FIGHTERS_ROOT, entry.id, 'fx.json')
    : path.join(LEGACY_SPRITES_ROOT, `${entry.id}_fx.json`);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')).fxAnims || null; } catch { return null; }
}

function inferElementShape(id, displayName, superCfg, h) {
  const s = `${id} ${displayName} ${superCfg?.superName || ''}`.toLowerCase();
  if (/ironman|cyclops|cable|drdoom|laser|photon|beam/.test(s)) return 'photon_beam';
  if (/iceman|kula|shredder|frost|ice|冰/.test(s)) return 'frost_prism';
  if (/spider|venom|web/.test(s)) return 'web_star';
  if (/storm|benimaru|blanka|raik|thunder|volt|lightning|雷/.test(s)) return 'volt_arc';
  if (/captain|casey|shield|disc|hok/.test(s)) return 'shield_aura';
  if (/guile|charlie|cammy|sonic|wind|leo|风/.test(s)) return 'twin_crescent';
  if (/sagat|tiger|wolverine|silver|haohmaru|raph|claw|slash|刃|斩/.test(s)) return 'fang_lance';
  if (/ken|mai|hothead|dhalsim|fire|flame|炎|火|龙息/.test(s)) return 'dragon_flame';
  if (/sakura|ukyo|athena|petal|lilith|ingrid|rose|樱|花/.test(s)) return 'petal_spiral';
  if (/blackheart|abyss|akuma|gouki|bison|mbison|rugal|miduki|shadow|暗|魔|瞬狱/.test(s)) return 'shadow_vortex';
  if (/thanos|magneto|anakaris|holy|star|vega|光/.test(s)) return 'holy_flare';
  if (/hulk|colossus|zangief|chang|grant|don|terry|earth|rock|震|地/.test(s)) return 'earth_spike';
  if (/amingo|omega|acid|poison|毒/.test(s)) return 'acid_orb';
  if (/mikey|feilong|karin|jill|ryo|guy|dan|shuriken|star/.test(s)) return 'star_chakram';
  return SHAPES[h % SHAPES.length];
}

function inferWaveStyle(shape, h) {
  if (shape === 'frost_prism') return 'ice_crystal';
  if (shape === 'volt_arc') return 'volt_pillar';
  if (shape === 'dragon_flame' || shape === 'skull_ember') return 'inferno_eruption';
  if (shape === 'shadow_vortex' || shape === 'web_star') return 'shadow_rift';
  if (shape === 'earth_spike' || shape === 'acid_orb') return 'jade_geyser';
  if (shape === 'photon_beam' || shape === 'chi_comet') return 'plasma_geyser';
  return WAVES[h % WAVES.length];
}

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const superMap = loadAllSuperVfx();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const buckets = { marvel: {}, streetfighter: {}, kof: {}, samsho: {}, original: {}, other: {} };
  const usedSigs = new Set();
  let allNative = 0, hybrid = 0, allCustom = 0;

  for (const entry of roster.fighters) {
    const id = entry.id;
    const cat = entry.category || 'other';
    const sv = superMap[id];
    const fx = readFxJson(entry);
    const h = hashStr(id);
    const displayName = entry.displayName || id;

    const sp1Proj = fx?.special_1?.proj;
    const sp1Ex = fx?.special_1?.explods?.[0];
    const sp2Proj = fx?.special_2?.proj;
    const sp2Ex = fx?.special_2?.explods?.[0];
    const supProj = fx?.super?.proj;
    const supEx = fx?.super?.explods?.[0];

    const pHasNative = Boolean(sp1Proj && sp1Proj.frames?.length > 0);
    const sHasNative = Boolean((sp2Proj && sp2Proj.frames?.length > 0) || (sp2Ex && sp2Ex.frames?.length > 0));
    const uHasNative = Boolean((supProj && supProj.frames?.length > 0) || (supEx && supEx.frames?.length > 0));

    let shape = inferElementShape(id, displayName, sv, h);
    let spShape = SHAPES[(SHAPES.indexOf(shape) + 3 + (h >>> 5) % 9) % SHAPES.length];
    let supShape = SHAPES[(SHAPES.indexOf(shape) + 7 + (h >>> 9) % 7) % SHAPES.length];
    let traj = TRAJS[(h >>> 4) % TRAJS.length];
    let trail = TRAILS[(h >>> 8) % TRAILS.length];
    let waveStyle = inferWaveStyle(shape, h >>> 3);
    let supWaveStyle = inferWaveStyle(supShape, h >>> 7);

    // 强制唯一性签名
    const pal = [sv.palette.primary, sv.palette.secondary, sv.palette.highlight];
    let tryN = 0;
    const makeSig = () => `${shape}|${spShape}|${supShape}|${traj}|${trail}|${waveStyle}|${pal[0]}|${pal[1]}|${sv.superName}`;
    while (usedSigs.has(makeSig())) {
      tryN++;
      shape = SHAPES[(h + tryN) % SHAPES.length];
      traj = TRAJS[(h + tryN * 2) % TRAJS.length];
      trail = TRAILS[(h + tryN * 3) % TRAILS.length];
    }
    usedSigs.add(makeSig());

    const src = pHasNative && sHasNative && uHasNative
      ? 'mugen_slice'
      : (pHasNative || sHasNative || uHasNative)
      ? 'hybrid_slice_custom'
      : 'custom_add_vfx';
    if (src === 'mugen_slice') allNative++;
    else if (src === 'hybrid_slice_custom') hybrid++;
    else allCustom++;

    const projRef = sp1Proj || sp1Ex;
    const spRef = sp2Proj || sp2Ex;
    const supRef = supProj || supEx;

    const rec = {
      id,
      displayName,
      category: cat,
      source: src,
      palette: pal,
      projectile: {
        mode: pHasNative ? 'mugen_slice' : 'custom_add_vfx',
        ...(pHasNative ? { animId: projRef.animId, frameCount: projRef.frames.length } : {}),
        shape,
        trajectory: traj,
        trail,
        scale: Number((0.92 + ((h >>> 6) % 5) * 0.09).toFixed(2)),
        spinSpeed: ['star_chakram', 'twin_crescent', 'shield_aura', 'petal_spiral', 'web_star'].includes(shape) ? 10 + (h % 14) : 0,
        hitW: 22 + ((h >>> 3) % 8),
        hitH: 18 + ((h >>> 5) % 8),
        yOffset: -30 - ((h >>> 7) % 10),
        name: entry.commands?.[0]?.name || `${displayName.slice(0, 5)}·${shape}`,
      },
      special: {
        mode: sHasNative ? 'mugen_slice' : 'custom_add_vfx',
        ...(sHasNative ? { animId: spRef.animId, frameCount: spRef.frames.length } : {}),
        shape: spShape,
        waveStyle,
        name: entry.commands?.[1]?.name || `${displayName.slice(0, 5)}·${waveStyle}`,
      },
      super: {
        mode: uHasNative ? 'mugen_slice' : 'custom_add_vfx',
        ...(uHasNative ? { animId: supRef.animId, frameCount: supRef.frames.length } : {}),
        structure: sv.structure,
        shape: supShape,
        waveStyle: supWaveStyle,
        name: sv.superName,
      },
    };

    (buckets[cat] || buckets.other)[id] = rec;
  }

  let total = 0;
  for (const [cat, map] of Object.entries(buckets)) {
    const cnt = Object.keys(map).length;
    total += cnt;
    fs.writeFileSync(path.join(OUT_DIR, `${cat}.json`), JSON.stringify(map, null, 2), 'utf8');
    console.log(`✅ src/data/characterVfx/${cat}.json -> ${cnt}`);
  }
  console.log(`\n🎉 CHARACTER VFX GENERATED: total=${total} | allNative=${allNative} | hybrid=${hybrid} | allCustom=${allCustom}`);
}

main();
