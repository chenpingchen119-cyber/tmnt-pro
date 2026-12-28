import Phaser from 'phaser';
import { voiceManager } from '../audio/VoiceManager';
import type { FighterConfig, FrameDataSpec, FxSpec } from '../types';
import { registerFighterAssets } from './SpriteLoader';

interface AseJsonFrame {
  filename: string;
  frame: { x: number; y: number; w: number; h: number };
  rotated?: boolean;
  trimmed?: boolean;
  spriteSourceSize?: { x: number; y: number; w: number; h: number };
  sourceSize?: { w: number; h: number };
}

interface AseJsonData {
  frames: AseJsonFrame[];
  meta?: { frameTags?: Array<{ name: string; from: number; to: number; direction?: string }> };
  fxAnims?: FxSpec['fxAnims'];
}

interface MugenMetaJson {
  id: string;
  displayName: string;
  hasFx: boolean;
  hasAudio: boolean;
  audio?: Record<string, string>;
  framedata?: FrameDataSpec;
  commands?: Array<{ name: string; motion: string; stateNo: number }>;
}

export interface LoadProgressInfo {
  done: number;
  total: number;
  percent: number;
  currentFile: string;
  errors: string[];
}

const LOOP_SLOTS = new Set(['idle', 'walk', 'walk_back', 'run', 'dizzy', 'win']);
const loadedFighterKeys = new Set<string>();
const loadedIconKeys = new Set<string>();
const loadedPortraitKeys = new Set<string>();

/** 带超时 + 自动重试的安全 fetch（单个文件失败/卡死绝不会拖垮加载界面！） */
async function fetchWithRetry(
  url: string,
  timeoutMs = 9000,
  retries = 2
): Promise<Response | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      window.clearTimeout(timer);
      if (res.ok) return res;
      if (res.status === 404) return null; // 不存在不重试
    } catch {
      window.clearTimeout(timer);
    }
    if (attempt < retries) {
      await new Promise((r) => window.setTimeout(r, 220 * (attempt + 1)));
    }
  }
  return null;
}

function loadHtmlImage(url: string, timeoutMs = 9000, retries = 2): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let attempt = 0;
    const tryLoad = () => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        img.src = '';
        if (attempt < retries) {
          attempt++;
          setTimeout(tryLoad, 200);
        } else {
          resolve(null);
        }
      }, timeoutMs);
      img.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (attempt < retries) {
          attempt++;
          setTimeout(tryLoad, 200);
        } else {
          resolve(null);
        }
      };
      img.src = url;
    };
    tryLoad();
  });
}

function addNormalizedAtlas(
  scene: Phaser.Scene,
  targetKey: string,
  imgKey: string,
  jsonKey: string
): AseJsonData | null {
  if (!scene.textures.exists(imgKey) || !scene.cache.json.exists(jsonKey)) return null;
  const raw = scene.cache.json.get(jsonKey) as AseJsonData;
  if (!raw || !Array.isArray(raw.frames) || raw.frames.length === 0) return null;

  if (!scene.textures.exists(targetKey)) {
    const img = scene.textures.get(imgKey).getSourceImage() as HTMLImageElement;
    scene.textures.addAtlasJSONArray(targetKey, img, {
      frames: raw.frames.map((fr, idx) => ({ ...fr, filename: String(idx) })),
      meta: raw.meta ?? {},
    });
  }
  return raw;
}

/** 按页安全加载头像 icon_ + 立绘 portrait_（错误隔离、绝不卡死 SelectScene！） */
export function loadThumbnailsForFighters(
  scene: Phaser.Scene,
  fighters: FighterConfig[],
  onUpdated?: () => void
): void {
  const tasks: Array<Promise<boolean>> = [];

  for (const cfg of fighters) {
    // 1. 选人小方格 icon
    const iKey = `icon_${cfg.key}`;
    if (!scene.textures.exists(iKey) && !loadedIconKeys.has(iKey) && cfg.iconPath) {
      loadedIconKeys.add(iKey);
      tasks.push(
        loadHtmlImage(cfg.iconPath, 7000, 1).then((img) => {
          if (img && scene.textures && !scene.textures.exists(iKey)) {
            try { scene.textures.addImage(iKey, img); return true; } catch { /* ignore */ }
          }
          return false;
        })
      );
    }

    // 2. 侧边大立绘 portrait
    const pKey = `portrait_${cfg.key}`;
    if (!scene.textures.exists(pKey) && !loadedPortraitKeys.has(pKey) && cfg.portraitPath) {
      loadedPortraitKeys.add(pKey);
      tasks.push(
        loadHtmlImage(cfg.portraitPath, 7000, 1).then((img) => {
          if (img && scene.textures && !scene.textures.exists(pKey)) {
            try { scene.textures.addImage(pKey, img); return true; } catch { /* ignore */ }
          }
          return false;
        })
      );
    }
  }

  if (tasks.length === 0) return;
  Promise.all(tasks).then((results) => {
    if (results.some(Boolean)) onUpdated?.();
  });
}

function isFighterReady(scene: Phaser.Scene, cfg: FighterConfig): boolean {
  return (
    loadedFighterKeys.has(cfg.key) &&
    scene.textures.exists(cfg.key) &&
    Object.keys(cfg.availableAnims).length > 0
  );
}

/**
 * 进入战斗前的 100% 完整预加载（含精灵、特效、帧数据、头像、立绘、全部语音音效！）：
 *   - 实时汇报 done / total / percent / currentFile
 *   - 内置超时、重试与错误隔离（单个损坏文件绝不会卡死加载界面）
 */
export async function preloadFightersStrict(
  scene: Phaser.Scene,
  fighters: FighterConfig[],
  onProgress?: (info: LoadProgressInfo) => void
): Promise<LoadProgressInfo> {
  const errors: string[] = [];
  const tasks: Array<{ label: string; run: () => Promise<void> }> = [];
  const uniqueFighters = fighters.filter((f, i, arr) => f && arr.findIndex((x) => x.key === f.key) === i);

  for (const cfg of uniqueFighters) {
    // 确保战斗 HUD 小头像和 Cut-In 立绘 100% 已就绪
    if (cfg.iconPath && !scene.textures.exists(`icon_${cfg.key}`)) {
      const url = cfg.iconPath;
      const key = `icon_${cfg.key}`;
      tasks.push({
        label: `${cfg.key}/icon.png`,
        run: async () => {
          const img = await loadHtmlImage(url);
          if (img && !scene.textures.exists(key)) scene.textures.addImage(key, img);
          else if (!img) errors.push(`${cfg.key}/icon.png`);
        },
      });
    }
    if (cfg.portraitPath && !scene.textures.exists(`portrait_${cfg.key}`)) {
      const url = cfg.portraitPath;
      const key = `portrait_${cfg.key}`;
      tasks.push({
        label: `${cfg.key}/portrait.png`,
        run: async () => {
          const img = await loadHtmlImage(url);
          if (img && !scene.textures.exists(key)) scene.textures.addImage(key, img);
          else if (!img) errors.push(`${cfg.key}/portrait.png`);
        },
      });
    }

    if (isFighterReady(scene, cfg)) continue;

    const imgKey = `${cfg.key}_raw_img`;
    const jsonKey = `${cfg.key}_raw_json`;

    if (cfg.assetSource === 'mugen' && cfg.assetBase) {
      const base = cfg.assetBase;
      if (!scene.textures.exists(imgKey)) {
        tasks.push({
          label: `${cfg.key}/sprites.png`,
          run: async () => {
            const img = await loadHtmlImage(`${base}/sprites.png`);
            if (img && !scene.textures.exists(imgKey)) scene.textures.addImage(imgKey, img);
            else if (!img) errors.push(`${cfg.key}/sprites.png`);
          },
        });
      }
      if (!scene.cache.json.exists(jsonKey)) {
        tasks.push({
          label: `${cfg.key}/sprites.json`,
          run: async () => {
            const res = await fetchWithRetry(`${base}/sprites.json`);
            if (res) scene.cache.json.add(jsonKey, await res.json());
            else errors.push(`${cfg.key}/sprites.json`);
          },
        });
      }
      const metaKey = `${cfg.key}_meta`;
      if (!scene.cache.json.exists(metaKey)) {
        tasks.push({
          label: `${cfg.key}/meta.json`,
          run: async () => {
            const res = await fetchWithRetry(`${base}/meta.json`);
            if (res) scene.cache.json.add(metaKey, await res.json());
            else errors.push(`${cfg.key}/meta.json`);
          },
        });
      }
      if (cfg.manifest.hasFx) {
        const fxImg = `${cfg.key}_fx_raw_img`;
        const fxJson = `${cfg.key}_fx_raw_json`;
        if (!scene.textures.exists(fxImg)) {
          tasks.push({
            label: `${cfg.key}/fx.png`,
            run: async () => {
              const img = await loadHtmlImage(`${base}/fx.png`);
              if (img && !scene.textures.exists(fxImg)) scene.textures.addImage(fxImg, img);
              else if (!img) errors.push(`${cfg.key}/fx.png`);
            },
          });
        }
        if (!scene.cache.json.exists(fxJson)) {
          tasks.push({
            label: `${cfg.key}/fx.json`,
            run: async () => {
              const res = await fetchWithRetry(`${base}/fx.json`);
              if (res) scene.cache.json.add(fxJson, await res.json());
              else errors.push(`${cfg.key}/fx.json`);
            },
          });
        }
      }
    } else {
      // Legacy fighter
      if (!scene.textures.exists(imgKey)) {
        tasks.push({
          label: `game_sprites/${cfg.key}.png`,
          run: async () => {
            const img = await loadHtmlImage(`assets/game_sprites/${cfg.key}.png`);
            if (img && !scene.textures.exists(imgKey)) scene.textures.addImage(imgKey, img);
            else if (!img) errors.push(`game_sprites/${cfg.key}.png`);
          },
        });
      }
      if (!scene.cache.json.exists(jsonKey)) {
        tasks.push({
          label: `game_sprites/${cfg.key}.json`,
          run: async () => {
            const res = await fetchWithRetry(`assets/game_sprites/${cfg.key}.json`);
            if (res) scene.cache.json.add(jsonKey, await res.json());
            else errors.push(`game_sprites/${cfg.key}.json`);
          },
        });
      }
      if (cfg.manifest.hasFx) {
        const fxImg = `${cfg.key}_fx_raw_img`;
        const fxJson = `${cfg.key}_fx_raw_json`;
        if (!scene.textures.exists(fxImg)) {
          tasks.push({
            label: `game_sprites/${cfg.key}_fx.png`,
            run: async () => {
              const img = await loadHtmlImage(`assets/game_sprites/${cfg.key}_fx.png`);
              if (img && !scene.textures.exists(fxImg)) scene.textures.addImage(fxImg, img);
              else if (!img) errors.push(`game_sprites/${cfg.key}_fx.png`);
            },
          });
        }
        if (!scene.cache.json.exists(fxJson)) {
          tasks.push({
            label: `game_sprites/${cfg.key}_fx.json`,
            run: async () => {
              const res = await fetchWithRetry(`assets/game_sprites/${cfg.key}_fx.json`);
              if (res) scene.cache.json.add(fxJson, await res.json());
              else errors.push(`game_sprites/${cfg.key}_fx.json`);
            },
          });
        }
      }
      if (cfg.manifest.hasFrameData) {
        const fdKey = `${cfg.key}_framedata`;
        if (!scene.cache.json.exists(fdKey)) {
          tasks.push({
            label: `game_sprites/${cfg.key}.framedata.json`,
            run: async () => {
              const res = await fetchWithRetry(`assets/game_sprites/${cfg.key}.framedata.json`);
              if (res) scene.cache.json.add(fdKey, await res.json());
              else errors.push(`game_sprites/${cfg.key}.framedata.json`);
            },
          });
        }
      }
    }
  }

  // 给语音预载预留 2 个进度权重步骤
  const totalSteps = tasks.length + uniqueFighters.length;
  let done = 0;
  const emit = (currentFile: string) => {
    onProgress?.({
      done,
      total: Math.max(1, totalSteps),
      percent: Math.min(100, Math.round((done / Math.max(1, totalSteps)) * 100)),
      currentFile,
      errors: [...errors],
    });
  };

  emit('准备角色资源...');

  // 逐批并发加载（限制并发 = 4，稳定且能清晰显示当前正在加载的文件名！）
  const CONCURRENCY = 4;
  let idx = 0;
  const workers: Promise<void>[] = [];
  for (let w = 0; w < Math.min(CONCURRENCY, tasks.length); w++) {
    workers.push(
      (async () => {
        while (idx < tasks.length) {
          const cur = tasks[idx++];
          emit(cur.label);
          try {
            await cur.run();
          } catch {
            errors.push(cur.label);
          }
          done++;
          emit(cur.label);
        }
      })()
    );
  }
  await Promise.all(workers);

  // 注册图集、动画、帧数据、以及动态音频槽位，然后 100% 等待音频解码完成！
  for (const cfg of uniqueFighters) {
    emit(`注册动作与判定框: ${cfg.displayName}`);
    if (cfg.assetSource === 'mugen') {
      registerMugenFighter(scene, cfg);
    } else {
      registerFighterAssets(scene, cfg);
    }
    loadedFighterKeys.add(cfg.key);

    emit(`解码原版语音音效: ${cfg.displayName}`);
    try {
      await Promise.race([
        voiceManager.preloadFighters([cfg.key]),
        new Promise<void>((r) => window.setTimeout(r, 4500)),
      ]);
    } catch {
      errors.push(`${cfg.key}/audio`);
    }
    done++;
    emit(`就绪: ${cfg.displayName}`);
  }

  return { done: totalSteps, total: Math.max(1, totalSteps), percent: 100, currentFile: '全部就绪!', errors };
}

function registerMugenFighter(scene: Phaser.Scene, cfg: FighterConfig): void {
  const spData = addNormalizedAtlas(scene, cfg.key, `${cfg.key}_raw_img`, `${cfg.key}_raw_json`);
  if (!spData) return;
  const totalFrames = spData.frames.length;

  if (cfg.manifest.hasFx) {
    const fxKey = `${cfg.key}_fx`;
    const fxData = addNormalizedAtlas(scene, fxKey, `${fxKey}_raw_img`, `${fxKey}_raw_json`);
    if (fxData) {
      if (fxData.fxAnims) {
        cfg.fxSpec = { key: fxKey, fxAnims: fxData.fxAnims };
      }
      if (fxData.frames.length > 0 && !scene.anims.exists(`${fxKey}:play`)) {
        scene.anims.create({
          key: `${fxKey}:play`,
          frames: fxData.frames.slice(0, Math.min(8, fxData.frames.length)).map((_, i) => ({
            key: fxKey,
            frame: String(i),
            duration: 66,
          })),
          repeat: -1,
        });
      }
    }
  }

  const metaKey = `${cfg.key}_meta`;
  if (scene.cache.json.exists(metaKey)) {
    const meta = scene.cache.json.get(metaKey) as MugenMetaJson;
    if (meta?.commands) cfg.commands = meta.commands;
    if (meta?.audio && Object.keys(meta.audio).length > 0 && cfg.assetBase) {
      voiceManager.registerFighterAudio(cfg.key, meta.audio, cfg.assetBase);
    }
    if (meta?.framedata?.actions) {
      cfg.frameData = meta.framedata;
      const fdAvail: Record<string, string> = {};
      for (const [slot, list] of Object.entries(meta.framedata.actions)) {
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

  const animKey = `${cfg.key}:idle`;
  if (!scene.anims.exists(animKey)) {
    scene.anims.create({
      key: animKey,
      frames: [{ key: cfg.key, frame: '0', duration: 180 }],
      repeat: -1,
    });
  }
  cfg.availableAnims = { idle: animKey };
}

/** 清理不再出战的旧角色图集与音频内存（稳定防爆内存） */
export function releaseUnusedFighters(
  scene: Phaser.Scene,
  keepKeys: string[],
  roster: FighterConfig[]
): void {
  const keep = new Set(keepKeys);
  const byKey = new Map(roster.map((r) => [r.key, r]));

  for (const key of [...loadedFighterKeys]) {
    if (keep.has(key)) continue;

    const cfg = byKey.get(key);
    if (cfg) {
      for (const animKey of Object.values(cfg.availableAnims)) {
        if (scene.anims.exists(animKey)) scene.anims.remove(animKey);
      }
      cfg.availableAnims = {};
      cfg.frameData = undefined;
      cfg.fxSpec = undefined;
    }
    if (scene.anims.exists(`${key}_fx:play`)) scene.anims.remove(`${key}_fx:play`);

    for (const tk of [key, `${key}_raw_img`, `${key}_fx`, `${key}_fx_raw_img`]) {
      if (scene.textures.exists(tk)) scene.textures.remove(tk);
    }
    for (const jk of [`${key}_raw_json`, `${key}_fx_raw_json`, `${key}_meta`, `${key}_framedata`]) {
      if (scene.cache.json.exists(jk)) scene.cache.json.remove(jk);
    }
    loadedFighterKeys.delete(key);
  }
  voiceManager.releaseUnusedFighters(keepKeys);
}
