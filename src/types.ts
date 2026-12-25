export interface ManifestTag {
  name: string;
  from: number;
  to: number;
  dir?: 'forward' | 'pingpong' | 'reverse';
}

export interface ManifestFighter {
  key: string;
  width: number;
  height: number;
  frameCount: number;
  avgBodyH: number;
  hasFx: boolean;
  hasPortrait?: boolean;
  tags: ManifestTag[];
}

export interface ManifestData {
  version: number;
  fighters: ManifestFighter[];
  stages: string[];
}

export type SkillTemplate =
  | 'projectile'
  | 'dash_strike'
  | 'anti_air'
  | 'ground_wave'
  | 'grab';

export interface SkillDef {
  name: string;
  animTag: string;
  type: SkillTemplate;
  dmg: number;
  color: number;
  speed?: number;
  duration?: number;
  count?: number;
  spacing?: number;
  delayMs?: number;
  range?: number;
  jumpVy?: number;
}

export type FState =
  | 'IDLE'
  | 'WALK'
  | 'WALK_BACK'
  | 'RUN'
  | 'CROUCH'
  | 'JUMP'
  | 'BLOCK'
  | 'CROUCH_BLOCK'
  | 'PUNCH_FAR'
  | 'PUNCH_CLOSE'
  | 'KICK_FAR'
  | 'KICK_CLOSE'
  | 'CROUCH_PUNCH'
  | 'CROUCH_KICK'
  | 'JUMP_ATK'
  | 'SPECIAL_1'
  | 'SPECIAL_2'
  | 'SUPER'
  | 'THROW'
  | 'HIT'
  | 'DIZZY'
  | 'DOWN'
  | 'GETUP'
  | 'WIN'
  | 'LOSE';

export interface FighterConfig {
  key: string;
  displayName: string;
  gameTag: string;
  color: number;
  hp: number;
  walkSpeed: number;
  runSpeed: number;
  jumpVy: number;
  targetHeight: number;
  skills: {
    special_1: SkillDef;
    special_2: SkillDef;
    super: SkillDef;
  };
  manifest: ManifestFighter;
  scale: number;
  availableAnims: Record<string, string>;
}

export interface StageConfig {
  key: string;
  file: string;
  displayName: string;
}

export interface FightInitData {
  p1Key: string;
  p2Key: string;
  stageKey: string;
  twoPlayer: boolean;
  difficulty: 0 | 1 | 2;
}
