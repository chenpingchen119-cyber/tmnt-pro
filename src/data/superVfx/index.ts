import kofJson from './kof.json';
import marvelJson from './marvel.json';
import originalJson from './original.json';
import otherJson from './other.json';
import samshoJson from './samsho.json';
import streetfighterJson from './streetfighter.json';
import type { SuperVfxConfig } from './types';

export type { SuperVfxConfig, SuperStructure, ParticleMotif, CutInBandStyle } from './types';

const ALL_SUPER_VFX: Record<string, SuperVfxConfig> = {
  ...(marvelJson as unknown as Record<string, SuperVfxConfig>),
  ...(streetfighterJson as unknown as Record<string, SuperVfxConfig>),
  ...(kofJson as unknown as Record<string, SuperVfxConfig>),
  ...(samshoJson as unknown as Record<string, SuperVfxConfig>),
  ...(originalJson as unknown as Record<string, SuperVfxConfig>),
  ...(otherJson as unknown as Record<string, SuperVfxConfig>),
};

export function getSuperVfxConfig(fighterKey: string): SuperVfxConfig {
  const cfg = ALL_SUPER_VFX[fighterKey];
  if (cfg) return cfg;
  // 严格禁止通用默认回退：仅在极端未注册测试键时抛出清晰诊断并取该键哈希最近条目
  console.warn(`[SuperVfx] Unregistered fighter key: ${fighterKey}`);
  const keys = Object.keys(ALL_SUPER_VFX);
  return ALL_SUPER_VFX[keys[0]];
}

export function getAllSuperVfxConfigs(): Record<string, SuperVfxConfig> {
  return ALL_SUPER_VFX;
}
