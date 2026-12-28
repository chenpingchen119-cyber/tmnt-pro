import kofJson from './kof.json';
import marvelJson from './marvel.json';
import originalJson from './original.json';
import otherJson from './other.json';
import samshoJson from './samsho.json';
import streetfighterJson from './streetfighter.json';
import type { CharacterVfxEntry } from './types';

export type { CharacterVfxEntry, CustomProjShape, CustomWaveStyle, ProjTrajectory } from './types';

const ALL_CHAR_VFX: Record<string, CharacterVfxEntry> = {
  ...(marvelJson as unknown as Record<string, CharacterVfxEntry>),
  ...(streetfighterJson as unknown as Record<string, CharacterVfxEntry>),
  ...(kofJson as unknown as Record<string, CharacterVfxEntry>),
  ...(samshoJson as unknown as Record<string, CharacterVfxEntry>),
  ...(originalJson as unknown as Record<string, CharacterVfxEntry>),
  ...(otherJson as unknown as Record<string, CharacterVfxEntry>),
};

export function getCharacterVfxConfig(fighterKey: string): CharacterVfxEntry {
  const cfg = ALL_CHAR_VFX[fighterKey];
  if (cfg) return cfg;
  console.warn(`[CharacterVfx] Unregistered key: ${fighterKey}`);
  const first = Object.values(ALL_CHAR_VFX)[0];
  return first;
}
