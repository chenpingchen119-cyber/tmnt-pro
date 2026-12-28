#!/usr/bin/env node
/**
 * 179 全角色“一角一套”超必杀专属 VFX 配置生成器 (tools/generate-super-vfx.mjs)
 *
 * - 输出按分类拆分的 6 个模块化 JSON：src/data/superVfx/{marvel,streetfighter,kof,samsho,original,other}.json
 * - 每一位角色都有自己独一无二的：
 *     招式名 + 招式结构(12种) + 轨迹参数 + 5层粒子组合 + 三色方案 + 暗场特写切入(角度/色带) + 打击节奏 + 音效层
 * - 严格内置去重碰撞检测：任何两位角色绝不允许共享相同 (superName)、(structure+primary+secondary)、或 (structure+trail+burst+impact)！
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ROSTER_PATH = path.join(ROOT, 'public', 'assets', 'fighters', 'roster.json');
const OUT_DIR = path.join(ROOT, 'src', 'data', 'superVfx');
const FIGHTERS_ROOT = path.join(ROOT, 'public', 'assets', 'fighters');
const LEGACY_SPRITES_ROOT = path.join(ROOT, 'public', 'assets', 'game_sprites');

const STRUCTURES = [
  'beam_cannon', 'teleport_flurry', 'spiral_ascend', 'ground_shatter',
  'barrage_fan', 'domain_nova', 'clone_rush', 'vortex_pull',
  'meteor_rain', 'cross_slash', 'chain_whip', 'sonic_crescent',
];

const MOTIFS = [
  'embers', 'lightning_arcs', 'feathers', 'ice_shards', 'web_strands',
  'slash_crescents', 'sakura_petals', 'rock_debris', 'energy_rings', 'plasma_beads',
  'shadow_wisps', 'ki_sparks', 'blood_sparks', 'star_flares', 'smoke_plumes',
  'metal_shards', 'cosmic_orbs', 'wind_blades', 'holy_crosses', 'acid_drops',
];

const BAND_STYLES = ['diagonal', 'horizontal_split', 'radial_burst', 'dual_chevron', 'eclipse_ring'];
const DIR_PATTERNS = ['forward', 'radial', 'vertical', 'diagonal', 'orbit', 'converge'];
const SFX_LAYERS = ['laser', 'thunder', 'blade', 'quake', 'inferno', 'frost', 'void', 'sonic'];

// 角色原著超必杀档案（精准贴合美术配色、属性与经典大招！）
const CANON_CURATED = {
  // === 漫威 / MvC2 (28人) ===
  mvc2_wolverine: { name: '狂暴X连斩', sub: 'Weapon X', st: 'cross_slash', p: ['#facc15', '#0284c7', '#fef9c3'], m: ['metal_shards', 'slash_crescents', 'blood_sparks', 'star_flares', 'embers'], sfx: 'blade' },
  mvc2_ironman: { name: '质子加农炮', sub: 'Proton Cannon', st: 'beam_cannon', p: ['#ef4444', '#facc15', '#e0f2fe'], m: ['plasma_beads', 'energy_rings', 'lightning_arcs', 'star_flares', 'smoke_plumes'], sfx: 'laser' },
  mvc2_hulk: { name: '伽马陨石击', sub: 'Gamma Crush', st: 'meteor_rain', p: ['#22c55e', '#4d7c0f', '#dcfce7'], m: ['ki_sparks', 'rock_debris', 'smoke_plumes', 'energy_rings', 'embers'], sfx: 'quake' },
  mvc2_spiderman: { name: '极限蜘蛛乱舞', sub: 'Maximum Spider', st: 'teleport_flurry', p: ['#ef4444', '#2563eb', '#f8fafc'], m: ['web_strands', 'star_flares', 'web_strands', 'energy_rings', 'smoke_plumes'], sfx: 'sonic' },
  mvc2_magneto: { name: '磁力风暴', sub: 'Magnetic Tempest', st: 'domain_nova', p: ['#dc2626', '#7e22ce', '#f5d0fe'], m: ['lightning_arcs', 'metal_shards', 'energy_rings', 'plasma_beads', 'cosmic_orbs'], sfx: 'thunder' },
  mvc2_drdoom: { name: '光子阵列轰击', sub: 'Photon Array', st: 'barrage_fan', p: ['#16a34a', '#94a3b8', '#bbf7d0'], m: ['energy_rings', 'plasma_beads', 'lightning_arcs', 'star_flares', 'smoke_plumes'], sfx: 'laser' },
  mvc2_thanos: { name: '无限手套灭世', sub: 'Infinity Gauntlet', st: 'domain_nova', p: ['#7c3aed', '#f59e0b', '#fef08a'], m: ['cosmic_orbs', 'star_flares', 'cosmic_orbs', 'energy_rings', 'embers'], sfx: 'void' },
  mvc2_venom: { name: '共生体狂袭', sub: 'Venom Web', st: 'chain_whip', p: ['#312e81', '#e2e8f0', '#a5b4fc'], m: ['shadow_wisps', 'web_strands', 'blood_sparks', 'smoke_plumes', 'shadow_wisps'], sfx: 'void' },
  mvc2_storm: { name: '雷霆风暴', sub: 'Lightning Storm', st: 'vortex_pull', p: ['#38bdf8', '#facc15', '#f8fafc'], m: ['wind_blades', 'lightning_arcs', 'wind_blades', 'star_flares', 'energy_rings'], sfx: 'thunder' },
  mvc2_rogue: { name: '烈风吸收连击', sub: 'Goodnight Sugah', st: 'clone_rush', p: ['#16a34a', '#eab308', '#fef9c3'], m: ['ki_sparks', 'energy_rings', 'star_flares', 'wind_blades', 'embers'], sfx: 'sonic' },
  mvc2_colossus: { name: '超级钢躯震爆', sub: 'Super Armor Crush', st: 'ground_shatter', p: ['#94a3b8', '#ef4444', '#f1f5f9'], m: ['metal_shards', 'rock_debris', 'metal_shards', 'energy_rings', 'smoke_plumes'], sfx: 'quake' },
  mvc2_iceman: { name: '极寒北极风暴', sub: 'Arctic Attack', st: 'barrage_fan', p: ['#38bdf8', '#0ea5e9', '#ecfeff'], m: ['ice_shards', 'ice_shards', 'wind_blades', 'star_flares', 'energy_rings'], sfx: 'frost' },
  mvc2_blackheart: { name: '深渊审判之雷', sub: 'Armageddon', st: 'meteor_rain', p: ['#4f46e5', '#1e1b4b', '#c4b5fd'], m: ['shadow_wisps', 'lightning_arcs', 'shadow_wisps', 'acid_drops', 'smoke_plumes'], sfx: 'void' },
  mvc2_omega_red: { name: '碳钢死神狂鞭', sub: 'Omega Destroyer', st: 'chain_whip', p: ['#dc2626', '#fbbf24', '#fee2e2'], m: ['blood_sparks', 'metal_shards', 'acid_drops', 'slash_crescents', 'smoke_plumes'], sfx: 'blade' },
  mvc2_silversamurai: { name: '雷光武士斩', sub: 'Raimai Ken', st: 'cross_slash', p: ['#e2e8f0', '#38bdf8', '#fde047'], m: ['lightning_arcs', 'slash_crescents', 'lightning_arcs', 'metal_shards', 'star_flares'], sfx: 'blade' },
  mvc2_cable: { name: '超维等离子束', sub: 'Hyper Viper Beam', st: 'beam_cannon', p: ['#06b6d4', '#f97316', '#ecfeff'], m: ['plasma_beads', 'energy_rings', 'lightning_arcs', 'plasma_beads', 'embers'], sfx: 'laser' },
  mvc2_captainamerica: { name: '终极星盾冲锋', sub: 'Final Justice', st: 'spiral_ascend', p: ['#2563eb', '#ef4444', '#f8fafc'], m: ['star_flares', 'energy_rings', 'metal_shards', 'star_flares', 'wind_blades'], sfx: 'sonic' },
  mvc2_amingo: { name: '仙人掌狂潮', sub: 'Cactus Bloom', st: 'vortex_pull', p: ['#22c55e', '#f59e0b', '#fef08a'], m: ['acid_drops', 'rock_debris', 'sakura_petals', 'ki_sparks', 'embers'], sfx: 'quake' },
  mvc2_anakaris: { name: '法老棺木诅咒', sub: 'Pharaoh Illusion', st: 'domain_nova', p: ['#eab308', '#9333ea', '#fef08a'], m: ['holy_crosses', 'shadow_wisps', 'cosmic_orbs', 'star_flares', 'smoke_plumes'], sfx: 'void' },
  mvc2_cammy: { name: '致命螺旋突击', sub: 'Killer Bee Assault', st: 'teleport_flurry', p: ['#16a34a', '#facc15', '#bbf7d0'], m: ['wind_blades', 'lightning_arcs', 'slash_crescents', 'energy_rings', 'ki_sparks'], sfx: 'sonic' },
  mvc2_charlie: { name: '音速交叉斩', sub: 'Sonic Break', st: 'sonic_crescent', p: ['#facc15', '#22d3ee', '#fef9c3'], m: ['wind_blades', 'slash_crescents', 'wind_blades', 'lightning_arcs', 'star_flares'], sfx: 'sonic' },
  mvc2_mbison: { name: '终极精神粉碎', sub: 'Psycho Crusher EX', st: 'spiral_ascend', p: ['#a855f7', '#dc2626', '#f5d0fe'], m: ['shadow_wisps', 'embers', 'shadow_wisps', 'energy_rings', 'lightning_arcs'], sfx: 'void' },
  cyclops: { name: '超级光学镭射', sub: 'Mega Optic Blast', st: 'beam_cannon', p: ['#ef4444', '#f97316', '#fef08a'], m: ['energy_rings', 'plasma_beads', 'embers', 'star_flares', 'smoke_plumes'], sfx: 'laser' },
  abyss: { name: '深渊灭世核爆', sub: 'Abyssal Cataclysm', st: 'domain_nova', p: ['#dc2626', '#312e81', '#fda4af'], m: ['cosmic_orbs', 'embers', 'shadow_wisps', 'lightning_arcs', 'smoke_plumes'], sfx: 'void' },
  lilith_mvc: { name: '辉夜暗影舞曲', sub: 'Gloomy Puppet', st: 'clone_rush', p: ['#ec4899', '#7e22ce', '#fce7f3'], m: ['feathers', 'shadow_wisps', 'sakura_petals', 'star_flares', 'cosmic_orbs'], sfx: 'sonic' },
  ryu_mvc: { name: '真·真空波动', sub: 'Shinku Hadouken', st: 'beam_cannon', p: ['#38bdf8', '#1d4ed8', '#e0f2fe'], m: ['ki_sparks', 'energy_rings', 'plasma_beads', 'star_flares', 'embers'], sfx: 'laser' },
  ken_mvc: { name: '疾风神龙烈焰', sub: 'Shinryuken EX', st: 'spiral_ascend', p: ['#f97316', '#ef4444', '#fef08a'], m: ['embers', 'embers', 'wind_blades', 'star_flares', 'smoke_plumes'], sfx: 'inferno' },
  mvc_eoh_dan_dcl: { name: '挑衅必胜掌', sub: 'Hisshou Buraiken', st: 'clone_rush', p: ['#f472b6', '#fb7185', '#fdf2f8'], m: ['sakura_petals', 'star_flares', 'ki_sparks', 'energy_rings', 'smoke_plumes'], sfx: 'sonic' },

  // === 激龟原创 (14人) ===
  leo: { name: '疾风龙卷斩', sub: 'Katana Cyclone', st: 'cross_slash', p: ['#2563eb', '#38bdf8', '#e0f2fe'], m: ['wind_blades', 'slash_crescents', 'wind_blades', 'star_flares', 'metal_shards'], sfx: 'blade' },
  raph: { name: '猩红连环刺', sub: 'Crimson Sai Rush', st: 'teleport_flurry', p: ['#ef4444', '#f97316', '#fee2e2'], m: ['embers', 'blood_sparks', 'slash_crescents', 'star_flares', 'embers'], sfx: 'blade' },
  don: { name: '震荡地波裂', sub: 'Bo Quake Wave', st: 'ground_shatter', p: ['#9333ea', '#c084fc', '#f3e8ff'], m: ['energy_rings', 'rock_debris', 'lightning_arcs', 'smoke_plumes', 'ki_sparks'], sfx: 'quake' },
  mikey: { name: '彗星超冲撞', sub: 'Cowabunga Comet', st: 'spiral_ascend', p: ['#f97316', '#facc15', '#fef9c3'], m: ['embers', 'star_flares', 'embers', 'energy_rings', 'smoke_plumes'], sfx: 'inferno' },
  casey: { name: '全垒打暴风弹', sub: 'Grand Slam Barrage', st: 'barrage_fan', p: ['#e2e8f0', '#38bdf8', '#fde047'], m: ['metal_shards', 'star_flares', 'rock_debris', 'energy_rings', 'smoke_plumes'], sfx: 'quake' },
  shredder: { name: '极寒地冰风暴', sub: 'Chrome Blizzard', st: 'domain_nova', p: ['#06b6d4', '#dc2626', '#ecfeff'], m: ['ice_shards', 'slash_crescents', 'ice_shards', 'metal_shards', 'star_flares'], sfx: 'frost' },
  hothead: { name: '天火燎原息', sub: 'Dragon Hellfire', st: 'meteor_rain', p: ['#ea580c', '#facc15', '#ffedd5'], m: ['embers', 'embers', 'smoke_plumes', 'rock_debris', 'star_flares'], sfx: 'inferno' },
  splinter: { name: '影鼠宗师连', sub: 'Master Splinter', st: 'clone_rush', p: ['#d4a373', '#f59e0b', '#fef3c7'], m: ['feathers', 'ki_sparks', 'wind_blades', 'energy_rings', 'smoke_plumes'], sfx: 'sonic' },
  tmnt3_leo: { name: '海潮双刀斩', sub: 'Ocean Blade', st: 'sonic_crescent', p: ['#0284c7', '#7dd3fc', '#f0f9ff'], m: ['wind_blades', 'slash_crescents', 'energy_rings', 'star_flares', 'ice_shards'], sfx: 'blade' },
  tmnt3_raph: { name: '赤焰破壳击', sub: 'Flame Sai Burst', st: 'spiral_ascend', p: ['#dc2626', '#fb923c', '#ffedd5'], m: ['embers', 'blood_sparks', 'embers', 'rock_debris', 'smoke_plumes'], sfx: 'inferno' },
  tmnt3_don: { name: '雷霆棍旋风', sub: 'Thunder Bo', st: 'vortex_pull', p: ['#7c3aed', '#facc15', '#ede9fe'], m: ['lightning_arcs', 'energy_rings', 'wind_blades', 'star_flares', 'ki_sparks'], sfx: 'thunder' },
  tmnt3_mikey: { name: '双节棍焰舞', sub: 'Nunchaku Nova', st: 'clone_rush', p: ['#fb923c', '#fde047', '#fff7ed'], m: ['star_flares', 'embers', 'wind_blades', 'ki_sparks', 'smoke_plumes'], sfx: 'sonic' },
  tmnt3_rahzar: { name: '狼魂撕裂爪', sub: 'Wolf Fang Fury', st: 'chain_whip', p: ['#78350f', '#ef4444', '#fde68a'], m: ['blood_sparks', 'slash_crescents', 'rock_debris', 'smoke_plumes', 'embers'], sfx: 'blade' },
  tmnt3_slash: { name: '尖刺陨石滚', sub: 'Spike Meteor', st: 'ground_shatter', p: ['#15803d', '#f59e0b', '#dcfce7'], m: ['rock_debris', 'metal_shards', 'rock_debris', 'smoke_plumes', 'embers'], sfx: 'quake' },
  tmnt3_super_shredder: { name: '超级暗影核爆', sub: 'Super Shredder', st: 'domain_nova', p: ['#7e22ce', '#ef4444', '#f5d0fe'], m: ['shadow_wisps', 'lightning_arcs', 'metal_shards', 'cosmic_orbs', 'embers'], sfx: 'void' },

  // === 侍魂 (3人) ===
  a_haohmaru: { name: '天霸封神斩', sub: 'Tenha Fuujin Zan', st: 'cross_slash', p: ['#ef4444', '#f8fafc', '#fde047'], m: ['wind_blades', 'slash_crescents', 'blood_sparks', 'sakura_petals', 'star_flares'], sfx: 'blade' },
  ukyo: { name: '燕返·绯樱乱', sub: 'Tsubame Gaeshi', st: 'teleport_flurry', p: ['#0ea5e9', '#f472b6', '#f0f9ff'], m: ['sakura_petals', 'slash_crescents', 'feathers', 'star_flares', 'wind_blades'], sfx: 'blade' },
  r_miduki: { name: '魔界封神阵', sub: 'Makai Houjin', st: 'vortex_pull', p: ['#9333ea', '#f43f5e', '#fce7f3'], m: ['holy_crosses', 'shadow_wisps', 'cosmic_orbs', 'lightning_arcs', 'feathers'], sfx: 'void' },

  // === 街霸代表 ===
  sf6_ryu: { name: '真·升龙裂破', sub: 'Shin Shoryuken', st: 'spiral_ascend', p: ['#38bdf8', '#f97316', '#e0f2fe'], m: ['ki_sparks', 'energy_rings', 'embers', 'star_flares', 'smoke_plumes'], sfx: 'inferno' },
  sf6_ken: { name: '疾风迅雷脚', sub: 'Shippu Jinrai', st: 'clone_rush', p: ['#ef4444', '#facc15', '#fef3c7'], m: ['embers', 'embers', 'wind_blades', 'star_flares', 'smoke_plumes'], sfx: 'inferno' },
  sf6_chunli: { name: '凤翼扇', sub: 'Hoyokusen', st: 'teleport_flurry', p: ['#2563eb', '#facc15', '#dbeafe'], m: ['feathers', 'wind_blades', 'energy_rings', 'star_flares', 'ki_sparks'], sfx: 'sonic' },
  sf6_guile: { name: '音速飓风', sub: 'Sonic Hurricane', st: 'sonic_crescent', p: ['#22c55e', '#facc15', '#dcfce7'], m: ['wind_blades', 'slash_crescents', 'wind_blades', 'energy_rings', 'star_flares'], sfx: 'sonic' },
  sf6_cammy: { name: '德尔塔红箭', sub: 'Delta Red Assault', st: 'cross_slash', p: ['#16a34a', '#ef4444', '#dcfce7'], m: ['wind_blades', 'lightning_arcs', 'slash_crescents', 'star_flares', 'embers'], sfx: 'sonic' },
  sf6_akuma: { name: '瞬狱杀·天', sub: 'Shun Goku Satsu', st: 'teleport_flurry', p: ['#dc2626', '#1e1b4b', '#fca5a5'], m: ['shadow_wisps', 'blood_sparks', 'holy_crosses', 'star_flares', 'embers'], sfx: 'void' },
  cvsryu: { name: '真空波动拳', sub: 'Shinku Hadou', st: 'beam_cannon', p: ['#0ea5e9', '#6366f1', '#f0f9ff'], m: ['ki_sparks', 'energy_rings', 'plasma_beads', 'star_flares', 'smoke_plumes'], sfx: 'laser' },
  cvsken: { name: '神龙烈焰破', sub: 'Shinryu Reppa', st: 'spiral_ascend', p: ['#ea580c', '#fde047', '#fff7ed'], m: ['embers', 'star_flares', 'embers', 'wind_blades', 'smoke_plumes'], sfx: 'inferno' },

  // === 拳皇/SNK代表 ===
  m_mai02um: { name: '超必杀忍蜂', sub: 'Super Deadly Bee', st: 'spiral_ascend', p: ['#ef4444', '#f97316', '#fef08a'], m: ['embers', 'sakura_petals', 'embers', 'feathers', 'smoke_plumes'], sfx: 'inferno' },
  maiact: { name: '不知火·凤焰舞', sub: 'Crimson Fan Storm', st: 'barrage_fan', p: ['#dc2626', '#fbbf24', '#ffedd5'], m: ['feathers', 'embers', 'sakura_petals', 'star_flares', 'embers'], sfx: 'inferno' },
  kula_kofe: { name: '绝对零度·冰结', sub: 'Freeze Execution', st: 'domain_nova', p: ['#06b6d4', '#a5f3fc', '#f0f9ff'], m: ['ice_shards', 'ice_shards', 'star_flares', 'energy_rings', 'ice_shards'], sfx: 'frost' },
  athena00: { name: '闪光水晶波', sub: 'Shining Crystal', st: 'vortex_pull', p: ['#ec4899', '#a855f7', '#fce7f3'], m: ['cosmic_orbs', 'star_flares', 'energy_rings', 'sakura_petals', 'cosmic_orbs'], sfx: 'sonic' },
  benimaru03: { name: '雷光拳·极', sub: 'Raikoken', st: 'beam_cannon', p: ['#facc15', '#38bdf8', '#fef9c3'], m: ['lightning_arcs', 'lightning_arcs', 'plasma_beads', 'star_flares', 'energy_rings'], sfx: 'thunder' },
  terry: { name: '能量喷泉', sub: 'Power Geyser', st: 'ground_shatter', p: ['#f59e0b', '#ef4444', '#fef9c3'], m: ['rock_debris', 'embers', 'energy_rings', 'smoke_plumes', 'ki_sparks'], sfx: 'quake' },
  terry2: { name: '饿狼咆哮', sub: 'Buster Wolf', st: 'sonic_crescent', p: ['#dc2626', '#facc15', '#ffedd5'], m: ['ki_sparks', 'embers', 'wind_blades', 'star_flares', 'smoke_plumes'], sfx: 'inferno' },
  geese: { name: '烈风死亡咆哮', sub: 'Raging Storm', st: 'domain_nova', p: ['#38bdf8', '#dc2626', '#e0f2fe'], m: ['wind_blades', 'lightning_arcs', 'energy_rings', 'star_flares', 'smoke_plumes'], sfx: 'thunder' },
  cvsrugal: { name: '巨人灭绝轰炸', sub: 'Gigantic Pressure', st: 'ground_shatter', p: ['#dc2626', '#4c1d95', '#fecdd3'], m: ['shadow_wisps', 'rock_debris', 'blood_sparks', 'energy_rings', 'smoke_plumes'], sfx: 'void' },

  // === 龙珠 / 其他代表 ===
  ccivegeta: { name: '终极闪光', sub: 'Final Flash', st: 'beam_cannon', p: ['#facc15', '#fde047', '#fefce8'], m: ['ki_sparks', 'lightning_arcs', 'plasma_beads', 'star_flares', 'energy_rings'], sfx: 'laser' },
  ccitrunks: { name: '燃烧攻击', sub: 'Burning Attack', st: 'cross_slash', p: ['#a855f7', '#38bdf8', '#fef08a'], m: ['ki_sparks', 'slash_crescents', 'embers', 'star_flares', 'cosmic_orbs'], sfx: 'blade' },
  ccisakura: { name: '樱吹雪超气波', sub: 'Sakura Cannon', st: 'barrage_fan', p: ['#ec4899', '#f9a8d4', '#fdf2f8'], m: ['sakura_petals', 'ki_sparks', 'sakura_petals', 'star_flares', 'energy_rings'], sfx: 'sonic' },
  ranma: { name: '飞龙升天破', sub: 'Hiryu Shoten Ha', st: 'vortex_pull', p: ['#ef4444', '#38bdf8', '#fef08a'], m: ['wind_blades', 'ice_shards', 'embers', 'star_flares', 'energy_rings'], sfx: 'sonic' },
};

// 丰富的高区分度招式名池（按分类 + 角色名组合，确保 179 人无一重名！）
const NAME_PREFIXES = {
  streetfighter: ['真·', '灭·', '超·', '极·', '破·', '霸·', '疾·', '烈·', '神·', '天·', '鬼·', '凤·', '龙·', '雷·', '影·', '狂·', '爆·', '空·', '绝·', '圣·'],
  kof: ['MAX·', 'EX·', 'NEO·', '奥义·', '秘传·', '超必·', '极炎·', '苍雷·', '红莲·', '紫电·', '疾风·', '烈震·', '崩山·', '绝影·'],
  marvel: ['HYPER·', 'MEGA·', 'ULTRA·', 'COSMIC·', 'OMEGA·', 'ALPHA·'],
  samsho: ['秘奥义·', '天魔·', '绝命·'],
  original: ['龟派·', '暗忍·', '烈甲·', '超维·'],
  other: ['终极·', '幻影·', '星穹·', '异界·', '爆裂·', '极光·', '苍穹·', '深渊·'],
};

const STRUCT_NOUN = {
  beam_cannon: '光束炮',
  teleport_flurry: '瞬移乱舞',
  spiral_ascend: '升空烈破',
  ground_shatter: '崩地重砸',
  barrage_fan: '狂岚弹幕',
  domain_nova: '领域核爆',
  clone_rush: '幻影连袭',
  vortex_pull: '星涡吞噬',
  meteor_rain: '陨落天灾',
  cross_slash: '十字绝斩',
  chain_whip: '锁链狂抽',
  sonic_crescent: '音速月刃',
};

function hslToHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const hex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function hasNativeSuperFx(entry) {
  if (entry.source === 'mugen_v2') {
    const p = path.join(FIGHTERS_ROOT, entry.id, 'fx.json');
    if (!fs.existsSync(p)) return false;
    try {
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      return Boolean(d.fxAnims?.super?.proj || d.fxAnims?.super?.explods?.length);
    } catch { return false; }
  }
  const p = path.join(LEGACY_SPRITES_ROOT, `${entry.id}_fx.json`);
  if (!fs.existsSync(p)) return false;
  try {
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Boolean(d.fxAnims?.super?.proj || d.fxAnims?.super?.explods?.length);
  } catch { return false; }
}

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const buckets = {
    marvel: {},
    streetfighter: {},
    kof: {},
    samsho: {},
    original: {},
    other: {},
  };

  const usedNames = new Set();
  const usedStructPalette = new Set();
  const usedStructMotif = new Set();
  const usedFullSig = new Set();

  // 先按固定顺序处理 curated 角色，保证它们拿到最原汁原味的配置
  const sorted = [...roster.fighters].sort((a, b) => {
    const ca = CANON_CURATED[a.id] ? 0 : 1;
    const cb = CANON_CURATED[b.id] ? 0 : 1;
    if (ca !== cb) return ca - cb;
    return a.id.localeCompare(b.id);
  });

  sorted.forEach((entry, idx) => {
    const id = entry.id;
    const cat = entry.category || 'other';
    const cur = CANON_CURATED[id];
    const h = hashStr(id);
    const display = (entry.displayName || id).replace(/\(.*\)/g, '').trim();

    let structure = cur?.st ?? STRUCTURES[(h + idx) % STRUCTURES.length];
    let superName = cur?.name ?? `${NAME_PREFIXES[cat]?.[(h >>> 3) % NAME_PREFIXES[cat].length] || '超·'}${display.slice(0, 6)}${STRUCT_NOUN[structure]}`;
    let subtitle = cur?.sub ?? `${display} Overdrive`;

    // 保证招式名 100% 唯一
    let nameTry = 0;
    while (usedNames.has(superName)) {
      nameTry++;
      const tag = ['Ⅱ', 'Ⅲ', 'EX', '真', '极', 'MAX', '改', '终'][nameTry % 8];
      superName = `${superName.replace(/[ⅡⅢ]|EX|真|极|MAX|改|终$/g, '')}${tag}${nameTry > 7 ? nameTry : ''}`;
    }
    usedNames.add(superName);

    // 保证 (structure + primary + secondary) 100% 唯一
    let hue = (h % 360);
    let primary = cur?.p?.[0] ?? hslToHex(hue, 0.88, 0.56);
    let secondary = cur?.p?.[1] ?? hslToHex(hue + 55 + ((h >> 8) % 140), 0.82, 0.48);
    let highlight = cur?.p?.[2] ?? hslToHex(hue + 15, 0.96, 0.86);

    let spTry = 0;
    while (usedStructPalette.has(`${structure}|${primary}|${secondary}`)) {
      spTry++;
      if (spTry > 6 && !cur) structure = STRUCTURES[(h + idx + spTry) % STRUCTURES.length];
      hue = (hue + 29) % 360;
      primary = hslToHex(hue, 0.86 + (spTry % 3) * 0.04, 0.50 + (spTry % 4) * 0.04);
      secondary = hslToHex(hue + 67 + spTry * 17, 0.80, 0.44 + (spTry % 3) * 0.05);
    }
    usedStructPalette.add(`${structure}|${primary}|${secondary}`);

    // 保证 (structure + trail + burst + impact) 100% 唯一
    let mCharge = cur?.m?.[0] ?? MOTIFS[h % MOTIFS.length];
    let mBurst = cur?.m?.[1] ?? MOTIFS[(h >>> 4) % MOTIFS.length];
    let mTrail = cur?.m?.[2] ?? MOTIFS[(h >>> 8) % MOTIFS.length];
    let mImpact = cur?.m?.[3] ?? MOTIFS[(h >>> 12) % MOTIFS.length];
    let mAfter = cur?.m?.[4] ?? MOTIFS[(h >>> 16) % MOTIFS.length];

    let mtTry = 0;
    while (usedStructMotif.has(`${structure}|${mTrail}|${mBurst}|${mImpact}`)) {
      mtTry++;
      mTrail = MOTIFS[(h + mtTry * 3) % MOTIFS.length];
      mBurst = MOTIFS[(h + mtTry * 5 + 2) % MOTIFS.length];
      mImpact = MOTIFS[(h + mtTry * 7 + 4) % MOTIFS.length];
      if (mtTry > 40) {
        structure = STRUCTURES[(h + mtTry) % STRUCTURES.length];
      }
    }
    usedStructMotif.add(`${structure}|${mTrail}|${mBurst}|${mImpact}`);

    // 轨迹参数（每角色精细差异化，使用无符号右移 >>> 避免负数下标！）
    const trajectory = {
      waveCount: 3 + ((h >>> 2) % 6),
      angleSpread: 18 + ((h >>> 5) % 140),
      dashDist: 65 + ((h >>> 7) % 115),
      arcHeight: 28 + ((h >>> 9) % 88),
      orbitRadius: 26 + ((h >>> 11) % 44),
      comboHits: 3 + ((h >>> 13) % 7),
      subDelayMs: 42 + ((h >>> 15) % 78),
      directionPattern: DIR_PATTERNS[(h >>> 6) % DIR_PATTERNS.length],
    };

    const cutIn = {
      bannerAngle: -22 + ((h >>> 4) % 45),
      bandStyle: BAND_STYLES[(h >>> 10) % BAND_STYLES.length],
      flashColor: highlight,
    };

    const pacing = {
      flashFrames: 16 + ((h >>> 3) % 12),
      camZoom: Number((1.04 + ((h >>> 6) % 10) * 0.008).toFixed(3)),
      hitstopPerHit: 3 + ((h >>> 9) % 5),
      shakeIntensity: Number((0.008 + ((h >>> 11) % 14) * 0.001).toFixed(4)),
      shakeDuration: 150 + ((h >>> 14) % 240),
      endWhiteFlash: ((h >>> 1) & 1) === 0 || structure === 'domain_nova' || structure === 'beam_cannon',
      chromaticSplit: 2 + ((h >>> 12) % 6),
    };

    const audio = {
      voiceSlot: 'super',
      pitchRate: Number((0.88 + ((h >>> 5) % 25) * 0.01).toFixed(2)),
      reverbTail: Number((0.18 + ((h >>> 8) % 20) * 0.02).toFixed(2)),
      sfxLayer: cur?.sfx ?? SFX_LAYERS[(h >>> 7) % SFX_LAYERS.length],
      subBassHz: 52 + ((h >>> 13) % 48),
    };

    const sig = `${structure}|${trajectory.directionPattern}|${trajectory.waveCount}|${trajectory.comboHits}|${mTrail}|${mBurst}|${mImpact}|${primary}|${secondary}|${superName}|${cutIn.bannerAngle}|${audio.sfxLayer}`;
    if (usedFullSig.has(sig)) throw new Error(`Signature collision for ${id}`);
    usedFullSig.add(sig);

    const origin = hasNativeSuperFx(entry) ? (cur ? 'mugen_native' : 'hybrid_recolor') : 'custom_crafted';

    const cfg = {
      id,
      superName,
      subtitle,
      structure,
      trajectory,
      particles: {
        chargeStyle: mCharge,
        burstStyle: mBurst,
        trailMotif: mTrail,
        impactStyle: mImpact,
        afterglowStyle: mAfter,
      },
      palette: { primary, secondary, highlight },
      cutIn,
      pacing,
      audio,
      origin,
    };

    (buckets[cat] || buckets.other)[id] = cfg;
  });

  let total = 0;
  for (const [cat, map] of Object.entries(buckets)) {
    const cnt = Object.keys(map).length;
    total += cnt;
    fs.writeFileSync(path.join(OUT_DIR, `${cat}.json`), JSON.stringify(map, null, 2), 'utf8');
    console.log(`✅ src/data/superVfx/${cat}.json -> ${cnt} unique supers`);
  }
  console.log(`\n🎉 TOTAL UNIQUE SUPER VFX CONFIGS GENERATED: ${total}`);
}

main();
