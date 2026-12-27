import Phaser from 'phaser';
import { ANIM_OVERRIDES } from '../data/AnimationMaps';
import type { FighterConfig, FrameDataSpec, FState, FxSpec, ManifestData, ManifestTag } from '../types';

const TAG_ALIASES: Record<string, string[]> = {
  idle: ['idle', 'stand', 'standing'],
  walk: ['walk', 'walk_forward', 'walk_forwards', 'walking'],
  walk_back: ['walk_back', 'walk_backward', 'walk_backwards'],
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
  throw: ['throw', 'grab', 'suplex'],
  hit: ['hit', 'hurt', 'get_hit', 'get_hits'],
  dizzy: ['dizzy', 'stun'],
  down: ['down', 'knockdown', 'dead'],
  getup: ['getup', 'get_up'],
  win: ['win', 'win_pose', 'victory'],
  lose: ['lose', 'defeat'],
};

const LOOP_SLOTS = new Set(['idle', 'walk', 'walk_back', 'run', 'dizzy', 'win']);

const DEFAULT_SLOT_DURATION: Record<string, number> = {
  idle: 165,
  walk: 105,
  walk_back: 115,
  run: 72,
  crouch: 180,
  jump: 105,
  block: 180,
  crouch_block: 180,
  punch_far: 68,
  punch_close: 68,
  kick_far: 78,
  kick_close: 76,
  crouch_punch: 70,
  crouch_kick: 82,
  jump_atk: 85,
  special_1: 72,
  special_2: 76,
  super: 60,
  throw: 88,
  hit: 78,
  dizzy: 145,
  down: 95,
  getup: 90,
  win: 165,
  lose: 260,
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
    frameTags?: Array<{ name: string; from: number; to: number; direction?: string }>;
  };
  fxAnims?: FxSpec['fxAnims'];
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
    if (mf.hasPortrait) {
      const pKey = `portrait_${mf.key}`;
      if (!scene.textures.exists(pKey)) {
        scene.load.image(pKey, `assets/portraits/${mf.key}.png`);
      }
    }
    if (mf.hasFrameData) {
      const fdKey = `${mf.key}_framedata`;
      if (!scene.cache.json.exists(fdKey)) {
        scene.load.json(fdKey, `assets/game_sprites/${mf.key}.framedata.json`);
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

function expandRange(fromIdx: number, toIdx: number, dir?: string): number[] {
  const seq: number[] = [];
  for (let i = fromIdx; i <= toIdx; i++) seq.push(i);
  if (seq.length <= 1) return seq;
  if (dir === 'reverse') return seq.reverse();
  if (dir === 'pingpong' && seq.length >= 3) {
    for (let i = seq.length - 2; i >= 1; i--) seq.push(seq[i]);
  }
  return seq;
}

export function registerFighterAssets(scene: Phaser.Scene, cfg: FighterConfig): void {
  const data = registerNormalizedAtlas(scene, cfg.key, `${cfg.key}_raw_img`, `${cfg.key}_raw_json`);
  if (!data) return;

  const totalFrames = data.frames.length;
  const tagMap = new Map<string, ManifestTag>();
  for (const tg of cfg.manifest.tags || []) {
    tagMap.set(tg.name.toLowerCase().trim(), tg);
  }
  for (const tg of data.meta?.frameTags || []) {
    const k = tg.name.toLowerCase().trim();
    if (!tagMap.has(k)) {
      const dir =
        tg.direction === 'pingpong'
          ? 'pingpong'
          : tg.direction === 'reverse'
          ? 'reverse'
          : 'forward';
      tagMap.set(k, { name: tg.name, from: tg.from, to: tg.to, dir });
    }
  }

  // 提前注册独立 _fx 图集（确保 M.U.G.E.N 角色和普通角色都能使用真实技能/大招特效图层！）
  if (cfg.manifest.hasFx) {
    const fxKey = `${cfg.key}_fx`;
    const fxData = registerNormalizedAtlas(scene, fxKey, `${fxKey}_raw_img`, `${fxKey}_raw_json`);
    if (fxData) {
      if (fxData.fxAnims) {
        cfg.fxSpec = { key: fxKey, fxAnims: fxData.fxAnims };
      }
      if (fxData.frames.length > 0 && !scene.anims.exists(`${fxKey}:play`)) {
        const fxFrames = fxData.frames.slice(0, Math.min(6, fxData.frames.length)).map((_, i) => ({
          key: fxKey,
          frame: String(i),
          duration: 70,
        }));
        scene.anims.create({
          key: `${fxKey}:play`,
          frames: fxFrames,
          repeat: -1,
        });
      }
    }
  }

  // 若存在 M.U.G.E.N 导出的 60fps 帧数据 JSON，优先挂载并精确按 ticks 构造动画
  const fdKey = `${cfg.key}_framedata`;
  if (cfg.manifest.hasFrameData && scene.cache.json.exists(fdKey)) {
    const fd = scene.cache.json.get(fdKey) as FrameDataSpec;
    if (fd && fd.actions) {
      cfg.frameData = fd;
      const fdAvail: Record<string, string> = {};
      for (const [slot, list] of Object.entries(fd.actions)) {
        if (!Array.isArray(list) || list.length === 0) continue;
        const frames: Phaser.Types.Animations.AnimationFrame[] = list
          .filter((f) => f.frame >= 0 && f.frame < totalFrames)
          .map((f) => ({
            key: cfg.key,
            frame: String(f.frame),
            duration: Math.max(16, Math.round((f.ticks > 0 ? f.ticks : 4) * (1000 / 60))),
          }));
        if (frames.length === 0) continue;
        const animKey = `${cfg.key}:${slot}`;
        if (!scene.anims.exists(animKey)) {
          scene.anims.create({
            key: animKey,
            frames,
            repeat: LOOP_SLOTS.has(slot) ? -1 : 0,
          });
        }
        fdAvail[slot] = animKey;
      }
      if (Object.keys(fdAvail).length > 0) {
        cfg.availableAnims = fdAvail;
        if (!cfg.availableAnims.idle) cfg.availableAnims.idle = Object.values(fdAvail)[0];
        return;
      }
    }
  }

  const overrides = ANIM_OVERRIDES[cfg.key] ?? {};
  const avail: Record<string, string> = {};

  for (const [slot, aliases] of Object.entries(TAG_ALIASES)) {
    let frameIndices: number[] | null = null;
    let overrideDur: number | undefined;
    let overrideRepeat: number | undefined;

    // 1. 优先使用手工校对的非连续帧 / 特殊节奏覆盖表
    const ov = overrides[slot];
    if (ov && ov.frames.length > 0) {
      frameIndices = ov.frames.filter((idx) => idx >= 0 && idx < totalFrames);
      overrideDur = ov.duration;
      overrideRepeat = ov.repeat;
    }

    // 2. 否则读取 .aseprite 导出的精准 Frame Tags
    if (!frameIndices || frameIndices.length === 0) {
      for (const a of aliases) {
        const tg = tagMap.get(a);
        if (tg) {
          const f0 = Math.max(0, Math.min(totalFrames - 1, tg.from));
          const f1 = Math.max(f0, Math.min(totalFrames - 1, tg.to));
          frameIndices = expandRange(f0, f1, tg.dir);
          break;
        }
      }
    }

    // 若该槽位既无 override 也无对应 tag，留空交给 resolveAnimKey 智能回退（绝不用随机帧污染画面）
    if (!frameIndices || frameIndices.length === 0) {
      continue;
    }

    const defaultDur = overrideDur ?? DEFAULT_SLOT_DURATION[slot] ?? 95;
    const frames: Phaser.Types.Animations.AnimationFrame[] = frameIndices.map((idx) => ({
      key: cfg.key,
      frame: String(idx),
      duration: defaultDur,
    }));

    const animKey = `${cfg.key}:${slot}`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames,
        repeat: overrideRepeat !== undefined ? overrideRepeat : LOOP_SLOTS.has(slot) ? -1 : 0,
      });
    }
    avail[slot] = animKey;
  }

  // 保底确保每个角色一定有 idle
  if (!avail.idle) {
    const animKey = `${cfg.key}:idle`;
    if (!scene.anims.exists(animKey)) {
      scene.anims.create({
        key: animKey,
        frames: [{ key: cfg.key, frame: '0', duration: 180 }],
        repeat: -1,
      });
    }
    avail.idle = animKey;
  }

  cfg.availableAnims = avail;
}

export function resolveSlotForState(cfg: FighterConfig, state: FState): string {
  const map: Record<FState, string[]> = {
    IDLE: ['idle'],
    WALK: ['walk', 'idle'],
    WALK_BACK: ['walk_back', 'walk', 'idle'],
    RUN: ['run', 'walk', 'idle'],
    CROUCH: ['crouch', 'crouch_block', 'idle'],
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
    SUPER: ['super', 'special_1', 'special_2', 'punch_far', 'idle'],
    THROW: ['throw', 'punch_close', 'special_2', 'punch_far', 'idle'],
    THROWN: ['hit', 'down', 'idle'],
    HIT: ['hit', 'dizzy', 'idle'],
    DIZZY: ['dizzy', 'hit', 'idle'],
    DOWN: ['down', 'lose', 'hit', 'idle'],
    GETUP: ['getup', 'crouch', 'idle'],
    WIN: ['win', 'idle'],
    LOSE: ['lose', 'down', 'idle'],
  };
  for (const slot of map[state] ?? ['idle']) {
    if (cfg.availableAnims[slot]) return slot;
  }
  return 'idle';
}

export function resolveAnimKey(cfg: FighterConfig, state: FState): string {
  const slot = resolveSlotForState(cfg, state);
  return cfg.availableAnims[slot] ?? `${cfg.key}:idle`;
}

export function getAnimDurationSec(scene: Phaser.Scene, animKey: string, fallbackSec = 0.25): number {
  const anim = scene.anims.get(animKey);
  if (!anim || !anim.frames || anim.frames.length === 0) return fallbackSec;
  let totalMs = 0;
  for (const fr of anim.frames) {
    totalMs += fr.duration || 80;
  }
  return totalMs > 0 ? totalMs / 1000 : fallbackSec;
}
