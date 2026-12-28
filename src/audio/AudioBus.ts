/**
 * 全局统一音频主总线（Web Audio API）
 *   - 所有语音 (.snd)、打击音效、超必杀合成层统一汇聚至：
 *       sub-bus GainNode -> masterGain -> DynamicsCompressorNode (软限幅 Limiter) -> destination
 *   - 彻底消除不同 MUGEN 包响度差异巨大、多段超杀叠加爆音/炸耳问题
 *   - 独立持久化 语音 / 音乐 / 音效 静音开关与音量（localStorage）
 */

const STORAGE_KEY = 'tmnt_audio_prefs_v1';

export interface AudioPrefs {
  voiceMuted: boolean;
  musicMuted: boolean;
  sfxMuted: boolean;
  voiceVol: number;
  musicVol: number;
  sfxVol: number;
}

const DEFAULT_PREFS: AudioPrefs = {
  voiceMuted: false,
  musicMuted: false,
  sfxMuted: false,
  voiceVol: 0.90,
  musicVol: 0.65,
  sfxVol: 0.85,
};

class GlobalAudioBus {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  public voiceGain: GainNode | null = null;
  public sfxGain: GainNode | null = null;
  public musicGain: GainNode | null = null;
  public prefs: AudioPrefs;

  constructor() {
    this.prefs = this.loadPrefs();
  }

  private loadPrefs(): AudioPrefs {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioPrefs>;
        return { ...DEFAULT_PREFS, ...parsed };
      }
    } catch { /* ignore storage errors */ }
    return { ...DEFAULT_PREFS };
  }

  private savePrefs(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
    } catch { /* ignore storage errors */ }
  }

  public ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;

      // 软限幅 Limiter：压制超必杀多段命中或大音量 .snd 瞬时峰值，防破音！
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 12;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      limiter.connect(ctx.destination);
      this.limiter = limiter;

      const master = ctx.createGain();
      master.gain.value = 0.92;
      master.connect(limiter);
      this.masterGain = master;

      this.voiceGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.musicGain = ctx.createGain();
      this.voiceGain.connect(master);
      this.sfxGain.connect(master);
      this.musicGain.connect(master);
      this.applyGains();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (this.voiceGain) this.voiceGain.gain.value = this.prefs.voiceMuted ? 0 : this.prefs.voiceVol;
    if (this.sfxGain) this.sfxGain.gain.value = this.prefs.sfxMuted ? 0 : this.prefs.sfxVol;
    if (this.musicGain) this.musicGain.gain.value = this.prefs.musicMuted ? 0 : this.prefs.musicVol;
  }

  public setMuted(channel: 'voice' | 'music' | 'sfx', muted: boolean): void {
    if (channel === 'voice') this.prefs.voiceMuted = muted;
    else if (channel === 'music') this.prefs.musicMuted = muted;
    else this.prefs.sfxMuted = muted;
    this.applyGains();
    this.savePrefs();
  }

  public setVolume(channel: 'voice' | 'music' | 'sfx', vol: number): void {
    const v = Math.max(0, Math.min(1, vol));
    if (channel === 'voice') this.prefs.voiceVol = v;
    else if (channel === 'music') this.prefs.musicVol = v;
    else this.prefs.sfxVol = v;
    this.applyGains();
    this.savePrefs();
  }

  public getSfxDest(): AudioNode | null {
    const ctx = this.ensureContext();
    return ctx ? (this.sfxGain ?? this.masterGain ?? this.limiter ?? ctx.destination) : null;
  }

  public getVoiceDest(): AudioNode | null {
    const ctx = this.ensureContext();
    return ctx ? (this.voiceGain ?? this.masterGain ?? this.limiter ?? ctx.destination) : null;
  }
}

export const audioBus = new GlobalAudioBus();
