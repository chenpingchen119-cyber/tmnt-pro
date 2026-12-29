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

export type GuardHeight = 'low' | 'mid' | 'high';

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
  hits?: number;           // 多段连击段数（如拉斐尔咬 4 口、莱昂纳多旋风踢 3 段）
  hitIntervals?: number[]; // 多段命中时间间隔（秒，可选）
  lifesteal?: number;      // 每次命中吸血回复量（拉斐尔锁喉狂咬！）
  grabStyle?: 'slam' | 'bite'; // slam=过肩背摔砸地, bite=按住狂咬吸血
  guardType?: GuardHeight; // 防御高度（low=蹲防 / high=站防 / mid=皆可）
  invulnFrames?: number;   // 起手无敌帧（60fps 计，如升龙 8f / 超杀 12f）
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
  superVfxColor: number;     // 超必杀粒子/残影主色（能量/火焰/雷电/暗影）
  hp: number;
  walkSpeed: number;
  runSpeed: number;
  jumpVy: number;
  targetHeight: number;
  targetVisualHeight: number; // 目标视觉站立高度（逻辑画布 240px 的 ~28%~33%）
  renderScale: number;        // 统一显示缩放倍率（与判定框严格绑定！）
  pushboxW: number;           // 推挤框宽（随 renderScale 联动）
  pushboxH: number;           // 推挤框高（随 renderScale 联动）
  rawBodyHeight: number;      // 原始待机帧像素高度
  skills: {
    special_1: SkillDef;
    special_2: SkillDef;
    super: SkillDef;
  };
  manifest: ManifestFighter;
  scale: number;              // 兼容字段（等于 renderScale）
  availableAnims: Record<string, string>;
  frameData?: FrameDataSpec;
  fxSpec?: FxSpec;
  assetSource?: 'legacy' | 'mugen';
  assetBase?: string;
  iconPath?: string | null;
  portraitPath?: string | null;
  category?: FighterCategory;
  hasAudio?: boolean;
  commands?: Array<{ name: string; motion: string; stateNo: number }>;
}

export type FighterCategory = 'streetfighter' | 'kof' | 'samsho' | 'marvel' | 'original' | 'other';

export interface RosterJsonEntry {
  id: string;
  source: 'legacy' | 'mugen_v2';
  category?: FighterCategory;
  manifest?: ManifestFighter;
  displayName?: string;
  series?: string;
  gameTag?: string;
  color?: number;
  superVfxColor?: number;
  hp?: number;
  walkSpeed?: number;
  runSpeed?: number;
  jumpVy?: number;
  renderScale?: number;
  targetVisualHeight?: number;
  rawBodyHeight?: number;
  scaledBodyHeight?: number;
  pushboxW?: number;
  pushboxH?: number;
  frameCount?: number;
  icon?: string | null;
  portrait?: string | null;
  iconSource?: string;
  portraitSource?: string;
  hasFx?: boolean;
  hasAudio?: boolean;
  audioCount?: number;
  hasProj?: boolean;
  commands?: Array<{ name: string; motion: string; stateNo: number }>;
  moves?: Record<string, { damage?: number; hitTime?: number; guardTime?: number; pauseTime?: number; guardType?: GuardHeight } | null>;
}

export interface RosterJsonData {
  version: number;
  generatedAt: string;
  total: number;
  legacyCount: number;
  mugenV2Count: number;
  fighters: RosterJsonEntry[];
}

export interface StageConfig {
  key: string;
  file: string;
  displayName: string;
}

export type GamePlayMode = 'vs' | 'team3v3' | 'survival';

export interface SurvivalBuffState {
  atkMul: number;
  startMeter: number;
  carryHpRatio: number;
}

export interface FightInitData {
  p1Key: string;
  p2Key: string;
  stageKey: string;
  twoPlayer: boolean;
  difficulty: 0 | 1 | 2;
  mode?: GamePlayMode;
  noProjectiles?: boolean;
  p1Team?: string[];
  p2Team?: string[];
  survivalStreak?: number;
  survivalBuffs?: SurvivalBuffState;
}
