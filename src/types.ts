export interface ManifestTag {
  name: string;
  from: number;
  to: number;
  dir?: 'forward' | 'pingpong' | 'reverse';
}

export type BoxRect = [number, number, number, number]; // [x1, y1, x2, y2] 相对轴心点

export interface ActionFrameData {
  frame: number;
  ticks: number; // 1/60s 帧数
  dx: number;
  dy: number;
  axisX: number;
  axisY: number;
  flipH?: boolean;
  clsn1: BoxRect[]; // 攻击判定框（红）
  clsn2: BoxRect[]; // 受击判定框（绿）
}

export interface FrameDataSpec {
  version: number;
  key: string;
  displayName?: string;
  spriteScale?: number;
  actions: Record<string, ActionFrameData[]>;
}

export interface FxFrameData {
  frame: number;
  ticks: number;
  dx: number;
  dy: number;
  axisX: number;
  axisY: number;
  flipH?: boolean;
  clsn1: BoxRect[];
}

export interface FxSeqData {
  animId: number;
  additive?: boolean;
  offsetX?: number;
  offsetY?: number;
  velX?: number;
  layer?: number;
  frames: FxFrameData[];
}

export interface FxSlotSpec {
  proj?: FxSeqData;
  projHit?: FxSeqData;
  explods?: FxSeqData[];
}

export interface FxSpec {
  key: string;
  fxAnims: Partial<Record<'special_1' | 'special_2' | 'super', FxSlotSpec>>;
}

export interface ManifestFighter {
  key: string;
  width: number;
  height: number;
  frameCount: number;
  avgBodyH: number;
  hasFx: boolean;
  hasPortrait?: boolean;
  hasFrameData?: boolean;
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
  hits?: number;        // 多段连击段数（如拉斐尔咬 4 口、莱昂纳多旋风踢 3 段）
  lifesteal?: number;   // 每次命中吸血回复量（拉斐尔锁喉狂咬！）
  grabStyle?: 'slam' | 'bite'; // slam=过肩背摔砸地, bite=按住狂咬吸血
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
  | 'THROWN'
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
  frameData?: FrameDataSpec;
  fxSpec?: FxSpec;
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
