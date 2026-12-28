/**
 * 角色专属语音（台词/呼喊）& 技能音效管理器（Web Audio API）
 *
 * - 覆盖全部 71 名角色：39 位真实 M.U.G.E.N .snd 原声 + aliases 映射 + 专属合成音色兜底
 * - 保证任何时刻出招/受击/必杀/超杀/KO/胜利 100% 有声（即使原声 WAV 正在解码也不冷场！）
 * - 支持自动 BGM 闪避（ducking）反馈，让台词与喊招清晰突出
 */

import { audioBus } from './AudioBus';

export type VoiceSlot =
  | 'intro'
  | 'win'
  | 'punch'
  | 'kick'
  | 'special_1'
  | 'special_2'
  | 'super'
  | 'hurt'
  | 'ko';

interface VoiceManifest {
  version: number;
  fighters: Record<string, Partial<Record<VoiceSlot, string>>>;
  aliases?: Record<string, string>;
}

const FEMALE_HINT = /chun|cammy|athena|karin|sakura|juni|king|ingrid|jill|hibiki|hotaru|janifer|jean|marry|niny|ramma|sugico|vivian/i;
const BOSS_HINT = /shredder|hothead|rugal|geese|akuma|zangief|sagat|mbison|bison|sieger|slash|rahzar/i;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

class VoiceManager {
  private ctx: AudioContext | null = null;
  private manifest: VoiceManifest | null = null;
  private loadingManifest: Promise<void> | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingClips = new Set<string>();
  private dynamicFighters = new Map<string, { baseUrl: string; slots: Partial<Record<VoiceSlot, string>> }>();
  public get muted(): boolean {
    return audioBus.prefs.voiceMuted;
  }
  public set muted(v: boolean) {
    audioBus.setMuted('voice', v);
  }
  public duckUntil = 0; // timestamp (ms) until BGM gently ducks for clear dialogue
  private lastPlayed = new Map<string, number>();

  /** 动态注册按需加载的 MUGEN 角色语音槽位 */
  public registerFighterAudio(fighterKey: string, audioMap: Record<string, string>, baseUrl: string): void {
    this.dynamicFighters.set(fighterKey, {
      baseUrl: baseUrl.replace(/\/+$/, ''),
      slots: audioMap as Partial<Record<VoiceSlot, string>>,
    });
  }

  /** 释放不再使用的角色已解码音频缓冲，避免手机/浏览器内存膨胀 */
  public releaseUnusedFighters(keepKeys: string[]): void {
    const keep = new Set<string>(keepKeys);
    for (const k of keepKeys) {
      const alias = this.manifest?.aliases?.[k];
      if (alias) keep.add(alias);
    }
    const keepPaths = new Set<string>();
    for (const k of keep) {
      const dyn = this.dynamicFighters.get(k);
      if (dyn) {
        for (const rel of Object.values(dyn.slots)) {
          if (rel) keepPaths.add(`${dyn.baseUrl}/${rel}`);
        }
      }
      const leg = this.manifest?.fighters[k];
      if (leg) {
        for (const rel of Object.values(leg)) {
          if (rel) keepPaths.add(rel);
        }
      }
    }
    for (const cacheKey of [...this.bufferCache.keys()]) {
      if (!keepPaths.has(cacheKey)) this.bufferCache.delete(cacheKey);
    }
  }

  public ensureContext(): AudioContext | null {
    const shared = audioBus.ensureContext();
    if (shared) {
      this.ctx = shared;
      return shared;
    }
    return this.ctx;
  }

  public async loadManifest(): Promise<void> {
    if (this.manifest) return;
    if (this.loadingManifest) return this.loadingManifest;
    this.loadingManifest = fetch('assets/audio/voices/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.fighters) this.manifest = data as VoiceManifest;
      })
      .catch(() => {
        this.manifest = { version: 1, fighters: {} };
      });
    return this.loadingManifest;
  }

  private resolveKey(fighterKey: string): string {
    if (!this.manifest) return fighterKey;
    if (this.manifest.fighters[fighterKey]) return fighterKey;
    const alias = this.manifest.aliases?.[fighterKey];
    if (alias && this.manifest.fighters[alias]) return alias;
    return fighterKey;
  }

  public async preloadFighters(keys: string[]): Promise<void> {
    await this.loadManifest();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const tasks: Promise<void>[] = [];
    for (const rawKey of new Set(keys)) {
      const dyn = this.dynamicFighters.get(rawKey);
      if (dyn) {
        for (const relPath of Object.values(dyn.slots)) {
          if (!relPath) continue;
          const fullUrl = `${dyn.baseUrl}/${relPath}`;
          if (this.bufferCache.has(fullUrl) || this.loadingClips.has(fullUrl)) continue;
          this.loadingClips.add(fullUrl);
          tasks.push(
            fetch(fullUrl)
              .then((r) => (r.ok ? r.arrayBuffer() : null))
              .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab.slice(0)) : null))
              .then((buf) => { if (buf) this.bufferCache.set(fullUrl, buf); })
              .catch(() => {})
              .finally(() => { this.loadingClips.delete(fullUrl); })
          );
        }
        continue;
      }
      if (!this.manifest) continue;
      const rk = this.resolveKey(rawKey);
      const slots = this.manifest.fighters[rk];
      if (!slots) continue;
      for (const relPath of Object.values(slots)) {
        if (!relPath || this.bufferCache.has(relPath) || this.loadingClips.has(relPath)) continue;
        this.loadingClips.add(relPath);
        tasks.push(
          fetch(`assets/audio/voices/${relPath}`)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab.slice(0)) : null))
            .then((buf) => {
              if (buf) this.bufferCache.set(relPath, buf);
            })
            .catch(() => {})
            .finally(() => {
              this.loadingClips.delete(relPath);
            })
        );
      }
    }
    await Promise.all(tasks);
  }

  /** 为每位角色生成独特音色/音高的合成喊招与技能音效兜底（确保 100% 有声！） */
  private playSynthSignature(fighterKey: string, slot: VoiceSlot, volume: number): boolean {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    const h = hashStr(fighterKey);
    const isFemale = FEMALE_HINT.test(fighterKey);
    const isBoss = BOSS_HINT.test(fighterKey);
    const baseHz = isBoss ? 145 + (h % 40) : isFemale ? 430 + (h % 95) : 230 + (h % 75);
    const now = ctx.currentTime;

    const playSweep = (f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + delay + dur);
      g.gain.setValueAtTime(vol, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(g);
      g.connect(audioBus.getVoiceDest() ?? ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    const v = Math.min(0.22, volume * 0.16);
    if (slot === 'punch' || slot === 'kick') {
      playSweep(baseHz * (slot === 'kick' ? 1.15 : 1.0), baseHz * 0.65, 0.11, isBoss ? 'sawtooth' : 'square', v);
    } else if (slot === 'hurt') {
      playSweep(baseHz * 1.1, baseHz * 0.48, 0.16, 'triangle', v * 1.1);
    } else if (slot === 'special_1' || slot === 'special_2') {
      playSweep(baseHz * 0.9, baseHz * 1.65, 0.18, 'sawtooth', v * 1.15);
      playSweep(baseHz * 1.5, baseHz * 1.1, 0.22, 'square', v * 0.8, 0.09);
    } else if (slot === 'super') {
      playSweep(baseHz * 0.75, baseHz * 1.85, 0.26, 'sawtooth', v * 1.35);
      playSweep(baseHz * 1.5, baseHz * 2.2, 0.34, 'square', v * 0.95, 0.12);
      playSweep(baseHz * 2.0, baseHz * 0.9, 0.28, 'triangle', v * 0.9, 0.28);
    } else if (slot === 'ko') {
      playSweep(baseHz * 1.35, baseHz * 0.32, 0.55, 'sawtooth', v * 1.25);
    } else if (slot === 'intro' || slot === 'win') {
      playSweep(baseHz, baseHz * 1.25, 0.12, 'square', v * 0.95, 0);
      playSweep(baseHz * 1.25, baseHz * 1.5, 0.18, 'square', v * 0.95, 0.11);
    }
    this.duckUntil = performance.now() + (slot === 'super' || slot === 'win' ? 650 : 280);
    return true;
  }

  public play(fighterKey: string, slot: VoiceSlot, volume = 0.88): boolean {
    if (this.muted) return false;
    const throttleKey = `${fighterKey}:${slot}`;
    const nowMs = performance.now();
    const last = this.lastPlayed.get(throttleKey) ?? 0;
    const minGap = slot === 'punch' || slot === 'kick' || slot === 'hurt' ? 85 : 160;
    if (nowMs - last < minGap) return false;
    this.lastPlayed.set(throttleKey, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;

    let cacheKey: string | undefined;
    const dyn = this.dynamicFighters.get(fighterKey);
    if (dyn) {
      const rel = dyn.slots[slot];
      if (rel) cacheKey = `${dyn.baseUrl}/${rel}`;
    } else if (this.manifest) {
      const rk = this.resolveKey(fighterKey);
      cacheKey = this.manifest.fighters[rk]?.[slot];
    }

    if (cacheKey) {
      const buf = this.bufferCache.get(cacheKey);
      if (buf) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          // 拳脚/受击语音加入 ±5% 随机 playbackRate，消除连击机械感！
          if (slot === 'punch' || slot === 'kick' || slot === 'hurt') {
            src.playbackRate.value = 0.95 + Math.random() * 0.10;
          }
          const gain = ctx.createGain();
          gain.gain.value = slot === 'super' || slot === 'win' ? Math.min(0.95, volume * 1.05) : Math.min(0.88, volume);
          src.connect(gain);
          gain.connect(audioBus.getVoiceDest() ?? ctx.destination);
          src.start();
          this.duckUntil = nowMs + Math.min(1400, buf.duration * 1000);
          return true;
        } catch {
          // fall through to synth
        }
      } else {
        this.preloadFighters([fighterKey]);
      }
    } else if (!this.manifest) {
      this.loadManifest().then(() => this.preloadFighters([fighterKey]));
    }

    // 兜底播放专属合成音色，确保没有任何角色失声！
    return this.playSynthSignature(fighterKey, slot, volume);
  }
}

export const voiceManager = new VoiceManager();
