/**
 * 角色专属语音（台词/呼喊）& 技能音效管理器（Web Audio API）
 *
 * - 启动零延迟：按需懒加载当前对局 P1 / P2 的专属音频文件
 * - 自动支持 aliases 映射（SSF2 / TMNT3 等非 MUGEN 角色也能听到同源招牌台词！）
 * - 支持静音开关与独立防爆音限制
 */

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

class VoiceManager {
  private ctx: AudioContext | null = null;
  private manifest: VoiceManifest | null = null;
  private loadingManifest: Promise<void> | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingClips = new Set<string>();
  public muted = false;
  private lastPlayed = new Map<string, number>();

  public ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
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

  /** 对局开打前预加载双方角色台词与技能音效 */
  public async preloadFighters(keys: string[]): Promise<void> {
    await this.loadManifest();
    const ctx = this.ensureContext();
    if (!ctx || !this.manifest) return;

    const tasks: Promise<void>[] = [];
    for (const rawKey of new Set(keys)) {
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

  public play(fighterKey: string, slot: VoiceSlot, volume = 0.72): boolean {
    if (this.muted || !this.manifest) return false;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;

    const rk = this.resolveKey(fighterKey);
    const relPath = this.manifest.fighters[rk]?.[slot];
    if (!relPath) return false;
    const buf = this.bufferCache.get(relPath);
    if (!buf) {
      // 未预加载完则后台补拉一次，下一次必响
      this.preloadFighters([fighterKey]);
      return false;
    }

    // 防止同角色同一动作 60ms 内叠音爆麦
    const throttleKey = `${fighterKey}:${slot}`;
    const nowMs = performance.now();
    const last = this.lastPlayed.get(throttleKey) ?? 0;
    const minGap = slot === 'punch' || slot === 'kick' || slot === 'hurt' ? 95 : 180;
    if (nowMs - last < minGap) return false;
    this.lastPlayed.set(throttleKey, nowMs);

    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = slot === 'super' ? Math.min(1, volume * 1.15) : volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      return true;
    } catch {
      return false;
    }
  }
}

export const voiceManager = new VoiceManager();
