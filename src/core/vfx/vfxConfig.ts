/**
 * 全局重粒子特效参数、质量档位、留存时间与空间模式定义 (vfxConfig.ts)
 */

export type SpatialMode =
  | 'MID_TORSO'          // 平射 / 胸口与手部高度
  | 'RISING_ANTI_AIR'    // 升空 / 对空垂直柱（跟随角色起跳）
  | 'SKY_DROP'           // 天降 / 陨石 / 落雷（屏幕顶部之外砸下，触地才生成裂纹弹坑）
  | 'AIRBORNE_DIVE'      // 空中释放 / 斜下俯冲（沿朝向斜下 30°~60°）
  | 'GROUND_WAVE'        // 纯地波 / 扫地技（主体贴合 groundY）
  | 'FULLSCREEN_AERIAL'; // 全屏领域 / 高空弹幕雨（视口中上部立体纵深）

export type VfxQuality = 'standard' | 'high' | 'ultra';

const QUALITY_KEY = 'tmnt_vfx_quality_v1';

export const VFX_LIFETIMES = {
  craterMin: 5.0,
  craterMax: 8.0,
  craterFade: 1.5,
  maxCraters: 8,
  scorchMin: 4.0,
  scorchMax: 6.0,
  smokeMin: 1.2,
  smokeMax: 2.5,
  dustMin: 0.8,
  dustMax: 1.2,
  debrisMin: 1.0,
  debrisMax: 1.8,
  ringMin: 0.18,
  ringMax: 0.45,
} as const;

export const VFX_QUALITY_LIMITS: Record<VfxQuality, { maxParticles: number; trailMul: number; burstMul: number; label: string }> = {
  standard: { maxParticles: 600, trailMul: 0.65, burstMul: 0.72, label: '特效: 标准' },
  high: { maxParticles: 1000, trailMul: 1.0, burstMul: 1.0, label: '特效: 高' },
  ultra: { maxParticles: 1200, trailMul: 1.35, burstMul: 1.35, label: '特效: 极炫' },
};

function isCoarseMobile(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function loadVfxQuality(): VfxQuality {
  try {
    const saved = localStorage.getItem(QUALITY_KEY);
    if (saved === 'standard' || saved === 'high' || saved === 'ultra') return saved;
  } catch { /* ignore */ }
  return isCoarseMobile() ? 'standard' : 'high';
}

export function saveVfxQuality(q: VfxQuality): void {
  try {
    localStorage.setItem(QUALITY_KEY, q);
  } catch { /* ignore */ }
}

export function cycleVfxQuality(cur: VfxQuality): VfxQuality {
  const order: VfxQuality[] = ['standard', 'high', 'ultra'];
  const next = order[(order.indexOf(cur) + 1) % order.length];
  saveVfxQuality(next);
  return next;
}

/** 场地底色自适应 groundTint（让地面扬尘/碎石/焦痕融入不同舞台光线！） */
export function getStageGroundTint(stageKey: string): number {
  const s = (stageKey || '').toLowerCase();
  if (/beach|desert|sagat|t_hawk|thawk/.test(s)) return 0xd2b48c;
  if (/guile|base|bison|factory|metal|tower/.test(s)) return 0x8a929e;
  if (/snow|ice|winter/.test(s)) return 0xc7e6ff;
  if (/pit|hell|lava|doom|kombat/.test(s)) return 0x5c463d;
  if (/feilong|night|city|street|hong/.test(s)) return 0x6b7280;
  return 0x9b9282;
}

/** 严格 Z-Index 图层秩序常量 */
export const VFX_DEPTH = {
  DECALS: 6,          // 弹坑 / 焦痕 / 冰晶冻结痕（脚底最下层）
  SHADOW_SMOKE: 9,    // 阴影 / 贴地尘墙 / 底层浓烟
  GROUND_LIGHT: 10,   // 地面动态受光反射光斑
  BACK_SMOKE: 22,     // 技能后层 NORMAL 暗烟底衬
  SKILL_BODY: 24,     // 技能主体（严格在角色之间/前方）
  PARTICLES_ADD: 28,  // 前景高光 ADD 粒子 / 火星 / 电弧 / 冲击环
  SKY_STRIKE: 34,     // 天降落雷 / 流星 / 垂直圣光柱
  CUT_IN: 41,         // 超必杀特写切入条
  HUD: 48,            // 顶部血条与调试面板
} as const;
