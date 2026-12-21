import Phaser from 'phaser';
import type { FighterConfig, FState, ManifestData } from '../types';

const TAG_ALIASES: Record<string, string[]> = {
  idle: ['idle', 'stand', 'standing'],
  walk: ['walk', 'walk_forward', 'walk_forwards', 'walking'],
  run: ['run', 'running', 'dash'],
  crouch: ['crouch', 'crouching', 'duck'],
  jump: ['jump', 'jump_neutral', 'jump_up', 'jumping'],
  block: ['block', 'guard', 'blocking'],
  crouch_block: ['crouch_block', 'crouch_guard'],
  punch_far: ['punch_far', 'punch', 'stand_punch', 'attack'],
  punch_close: ['punch_close', 'uppercut', 'punch'],
  kick_far: ['kick_far', 'kick', 'stand_kick', 'high_kick'],
  kick_close: ['kick_close', 'kick'],
  crouch_punch: ['crouch_punch', 'low_punch'],
  crouch_kick: ['crouch_kick', 'sweep', 'low_kick'],
  jump_atk: ['jump_atk', 'jump_kick', 'jump_punch', 'air_attack'],
  special_1: ['special_1', 'special1', 'special', 'sp1'],
  special_2: ['special_2', 'special2', 'sp2'],
  super: ['super', 'ultra', 'special_1'],
  hit: ['hit', 'hurt', 'get_hit', 'get_hits'],
  dizzy: ['dizzy', 'stun'],
  down: ['down', 'knockdown', 'dead'],
  getup: ['getup', 'get_up'],
  win: ['win', 'win_pose', 'victory'],
  lose: ['lose', 'defeat'],
};

interface AseJsonFrame {
  filename: string;
  frame: { x: number; y: number; w: number; h: number };
  rotated?: boolean;
  trimmed?: boolean;
  spriteSourceSize?: { x: number; y: number; w: number; h: number };
  sourceSize?: { w: number; h: number };
  duration?: number;
}

interface AseJsonData {
  frames: AseJsonFrame[];
  meta?: {
    frameTags?: Array<{ name: string; from: number; to: number }>;
  };
}

export function queueManifestAssets(scene: Phaser.Scene, manifest: ManifestData): void {
  for (const mf of manifest.fighters) {
    const imgKey = `${mf.key}_raw_img`;
    const jsonKey = `${mf.key}_raw_json`;
    if (!scene.textures.exists(imgKey)) {
      scene.load.image(imgKey, `assets/game_sprites/${mf.key}.png`);
    }
    if (!scene.cache.json.exists(jsonKey)) {
      scene.load.json(jsonKey, `assets/game_sprites/${mf.key}.json`);
    }
    if (mf.hasFx) {
      const fxImgKey = `${mf.key}_fx_raw_img`;
      const fxJsonKey = `${mf.key}_fx_raw_json`;
      if (!scene.textures.exists(fxImgKey)) {
        scene.load.image(fxImgKey, `assets/game_sprites/${mf.key}_fx.png`);
      }
      if (!scene.cache.json.exists(fxJsonKey)) {
        scene.load.json(fxJsonKey, `assets/game_sprites/${mf.key}_fx.json`);
      }
    }
  }

  for (const stFile of manifest.stages || []) {
    const base = stFile.replace(/\.[^.]+$/, '');
    const stKey = `stg_${base}`;
    if (!scene.textures.exists(stKey)) {
      scene.load.image(stKey, `assets/game_stages/${stFile}`);
    }
  }
}

function registerNormalizedAtlas(
  scene: Phaser.Scene,
  targetKey: string,
  imgKey: string,
  jsonKey: string
): AseJsonData | null {
  if (!scene.textures.exists(imgKey) || !scene.cache.json.exists(jsonKey)) return null;
  const raw = scene.cache.json.get(jsonKey) as AseJsonData;
  if (!raw || !Array.isArray(raw.frames) || raw.frames.length === 0) return null;

  if (!scene.textures.exists(targetKey)) {
    const normalized = {
      frames: raw.frames.map((fr, idx) => ({
        ...fr,
        filename: String(idx),
      })),
      meta: raw.meta ?? {},
    };
    const img = scene.textures.get(imgKey).getSourceImage() as HTMLImageElement;
    scene.textures.addAtlasJSONArray(targetKey, img, normalized);
  }
  return raw;
}

function pickFallbackRange(slot: string, n: number): [number, number] {
  const c = (idx: number) => Math.max(0, Math.min(n - 1, idx));
  const p = (ratio: number) => c(Math.floor(n * ratio));
  if (n <= 2) return [0, n - 1];
  switch (slot) {
    case 'idle': return [0, c(1)];
    case 'walk': return [c(2), c(Math.min(5, Math.max(2, p(0.14))))];
    case 'run': return [c(3), c(Math.min(6, Math.max(3, p(0.18))))];
    case 'crouch': return [p(0.20), p(0.20)];
    case 'jump': return [p(0.22), Math.min(n - 1, p(0.22) + 2)];
    case 'block': return [p(0.32), p(0.32)];
    case 'crouch_block': return [p(0.33), p(0.33)];
    case 'punch_far': return [p(0.36), Math.min(n - 1, p(0.36) + 2)];
    case 'punch_close': return [p(0.40), Math.min(n - 1, p(0.40) + 1)];
    case 'kick_far': return [p(0.46), Math.min(n - 1, p(0.46) + 2)];
    case 'kick_close': return [p(0.50), Math.min(n - 1, p(0.50) + 1)];
    case 'crouch_punch': return [p(0.55), Math.min(n - 1, p(0.55) + 1)];
    case 'crouch_kick': return [p(0.58), Math.min(n - 1, p(0.58) + 1)];
    case 'jump_atk': return [p(0.62), Math.min(n - 1, p(0.62) + 1)];
    case 'special_1': return [p(0.68), Math.min(n - 1, p(0.68) + 2)];
    case 'special_2': return [p(0.75), Math.min(n - 1, p(0.75) + 2)];
    case 'super': return [p(0.68), Math.min(n - 1, p(0.68) + 3)];
    case 'hit': return [p(0.84), Math.min(n - 1, p(0.84) + 1)];
    case 'dizzy': return [p(0.88), Math.min(n - 1, p(0.88) + 1)];
    case 'down': return [p(0.92), p(0.92)];
    case 'getup': return [p(0.94), p(0.94)];
    case 'win': return [c(n - 2), c(n - 1)];
    case 'lose': return [p(0.92), p(0.92)];
    default: return [0, 0];
  }
}

export function registerFighterAssets(scene: Phaser.Scene, cfg: FighterConfig): void {
  const data = registerNormalizedAtlas(scene, cfg.key, `${cfg.key}_raw_img`, `${cfg.key}_raw_json`);
  if (!data) return;

  const totalFrames = data.frames.length;
  const tagMap = new Map<string, { from: number; to: number }>();
  for (const tg of cfg.manifest.tags || []) {
    tagMap.set(tg.name.toLowerCase().trim(), { from: tg.from, to: tg.to });
  }
  for (const tg of data.meta?.frameTags || []) {
    const k = tg.name.toLowerCase().trim();
    if (!tagMap.has(k)) tagMap.set(k, { from: tg.from, to: tg.to });
  }

  const loopSet = new Set(['idle', 'walk', 'run', 'dizzy', 'win']);
  const avail: Record<string, string> = {};

  for (const [slot, aliases] of Object.entries(TAG_ALIASES)) {
    let found: { from: number; to: number } | undefined;
    for (const a of aliases) {
      if (tagMap.has(a)) {
        found = tagMap.get(a);
        break;
      }
    }
    const [fromIdx, toIdx] = found
      ? [Math.max(0, found.from), Math.min(totalFrames - 1, found.to)]
      : pickFallbackRange(slot, totalFrames);

    const frames: Phaser.Types.Animations.AnimationFrame[] = [];
    for (let i = fromIdx; i <= toIdx; i++) {
      const dur = data.frames[i]?.duration;
      frames.push({
        key: cfg.key,
        frame: String(i),
        duration: dur && dur >= 20 ? dur : slot === 'idle' ? 180 : slot === 'walk' ? 110 : slot === 'run' ? 75 : 95,
      });
    }
    if (frames.length === 0) {
      frames.push({ key: cfg.key, frame: '0', duration: 150 });
    }

    const animKey = `${cfg.key}:${slot}`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames,
        repeat: loopSet.has(slot) ? -1 : 0,
      });
    }
    avail[slot] = animKey;
  }

  cfg.availableAnims = avail;

  // 若存在独立 _fx 图集，顺便注册
  if (cfg.manifest.hasFx) {
    const fxKey = `${cfg.key}_fx`;
    const fxData = registerNormalizedAtlas(scene, fxKey, `${fxKey}_raw_img`, `${fxKey}_raw_json`);
    if (fxData && fxData.frames.length > 0 && !scene.anims.exists(`${fxKey}:play`)) {
      const fxFrames = fxData.frames.slice(0, Math.min(6, fxData.frames.length)).map((_, i) => ({
        key: fxKey,
        frame: String(i),
        duration: 75,
      }));
      scene.anims.create({
        key: `${fxKey}:play`,
        frames: fxFrames,
        repeat: -1,
      });
    }
  }
}

export function resolveAnimKey(cfg: FighterConfig, state: FState): string {
  const map: Record<FState, string[]> = {
    IDLE: ['idle'],
    WALK: ['walk', 'idle'],
    RUN: ['run', 'walk', 'idle'],
    CROUCH: ['crouch', 'idle'],
    JUMP: ['jump', 'idle'],
    BLOCK: ['block', 'idle'],
    CROUCH_BLOCK: ['crouch_block', 'block', 'crouch', 'idle'],
    PUNCH_FAR: ['punch_far', 'punch_close', 'idle'],
    PUNCH_CLOSE: ['punch_close', 'punch_far', 'idle'],
    KICK_FAR: ['kick_far', 'kick_close', 'punch_far', 'idle'],
    KICK_CLOSE: ['kick_close', 'kick_far', 'punch_far', 'idle'],
    CROUCH_PUNCH: ['crouch_punch', 'punch_far', 'crouch', 'idle'],
    CROUCH_KICK: ['crouch_kick', 'kick_far', 'crouch', 'idle'],
    JUMP_ATK: ['jump_atk', 'kick_far', 'jump', 'idle'],
    SPECIAL_1: ['special_1', 'punch_far', 'idle'],
    SPECIAL_2: ['special_2', 'special_1', 'kick_far', 'idle'],
    SUPER: ['super', 'special_1', 'punch_far', 'idle'],
    HIT: ['hit', 'idle'],
    DIZZY: ['dizzy', 'hit', 'idle'],
    DOWN: ['down', 'hit', 'idle'],
    GETUP: ['getup', 'crouch', 'idle'],
    WIN: ['win', 'idle'],
    LOSE: ['lose', 'down', 'idle'],
  };
  for (const slot of map[state] ?? ['idle']) {
    const key = cfg.availableAnims[slot];
    if (key) return key;
  }
  return `${cfg.key}:idle`;
}
