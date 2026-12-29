/**
 * 街机级混合背景音乐引擎（真实 MP3 BGM 曲库 + FC 2A03 芯片音乐兜底）
 *
 * 特点：
 *   - 自动读取 `./assets/audio/bgm/playlist.json`（兼容 Vite base: './' 与 GitHub Pages）
 *   - 四大场景自动分流：
 *       * select  (选人/主菜单)
 *       * fight   (普通战斗舞台)
 *       * boss    (Boss 战：大蛇 / 豪鬼 / 维加 / 沙加特 / 吉斯 / 克劳萨 / 施莱德 / 深渊等)
 *       * victory (结算/胜利画面)
 *   - 全部输出统一走 GlobalAudioBus (`musicGain -> masterGain -> Limiter`)，杜绝爆音/炸耳
 *   - 客户端 RMS 响度归一化（目标 -16 dBFS），不同曲目切换音量稳定一致
 *   - 残血 (<25%) 或倒计时 (<15s) 自动平滑加速至 1.08×（MP3 与芯片音乐同步支持）
 *   - 语音台词自动闪避（ducking）与 localStorage 静音/音量记忆
 */

import { audioBus } from './AudioBus';
import { voiceManager } from './VoiceManager';

type MusicPhase = 'select' | 'fight' | 'boss' | 'victory' | 'none';

interface PlaylistTrack {
  id: string;
  title: string;
  url: string;
  phase: Exclude<MusicPhase, 'none'>;
  match?: string;
  loop?: boolean;
}

interface PlaylistManifest {
  version: number;
  tracks: PlaylistTrack[];
}

interface TrackDef {
  id: string;
  name: string;
  bpm: number;
  bass: number[];
  lead: number[];
  arp?: number[];
  dutyLead?: '25' | '12.5' | '50' | 'saw';
  waveBass: OscillatorType;
  loop: boolean;
}

const mtof = (m: number) => (m <= 0 ? 0 : 440 * Math.pow(2, (m - 69) / 12));

// ==================== FC 2A03 兜底曲库（保留原有经典芯片乐） ====================
const SELECT_FALLBACK: TrackDef[] = [
  {
    id: 'tmnt_title',
    name: 'FC激龟快打 · 标题',
    bpm: 138,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [40, 0, 40, 47, 43, 0, 43, 50, 45, 0, 45, 52, 47, 45, 43, 40],
    lead: [64, 67, 71, 0, 72, 71, 67, 0, 69, 72, 76, 0, 74, 72, 71, 67],
    arp:  [52, 55, 59, 55, 55, 59, 62, 59, 57, 60, 64, 60, 59, 62, 66, 62],
  },
  {
    id: 'tmnt_select',
    name: 'FC激龟快打 · 选人',
    bpm: 132,
    dutyLead: '12.5',
    waveBass: 'triangle',
    loop: true,
    bass: [45, 45, 0, 45, 48, 48, 0, 48, 43, 43, 0, 43, 40, 43, 45, 47],
    lead: [69, 0, 72, 74, 76, 0, 74, 72, 67, 0, 71, 72, 71, 69, 67, 64],
    arp:  [57, 60, 64, 60, 60, 64, 67, 64, 55, 59, 62, 59, 52, 55, 59, 55],
  },
];

const FIGHT_FALLBACK: TrackDef[] = [
  {
    id: 'tmnt_leo',
    name: 'FC激龟 · 运河(莱昂)',
    bpm: 156,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [40, 40, 47, 40, 43, 43, 50, 43, 45, 45, 52, 45, 47, 47, 50, 43],
    lead: [64, 0, 67, 71, 72, 71, 67, 64, 69, 72, 76, 0, 74, 71, 67, 71],
    arp:  [52, 55, 59, 64, 55, 59, 62, 67, 57, 60, 64, 69, 59, 62, 66, 71],
  },
  {
    id: 'tmnt_shredder',
    name: 'FC激龟 · 要塞(施莱德)',
    bpm: 166,
    dutyLead: '12.5',
    waveBass: 'sawtooth',
    loop: true,
    bass: [39, 39, 46, 39, 40, 40, 47, 40, 39, 39, 46, 42, 40, 43, 46, 47],
    lead: [63, 66, 70, 75, 74, 70, 66, 0, 64, 68, 71, 74, 71, 68, 64, 63],
    arp:  [51, 54, 58, 63, 52, 55, 59, 64, 51, 54, 58, 62, 52, 56, 59, 64],
  },
  {
    id: 'sf2_ryu_chip',
    name: '街霸2 · 隆之古道场(8bit)',
    bpm: 158,
    dutyLead: 'saw',
    waveBass: 'sawtooth',
    loop: true,
    bass: [45, 45, 45, 52, 48, 48, 48, 55, 43, 43, 43, 50, 40, 40, 43, 45],
    lead: [69, 72, 76, 0, 79, 76, 72, 74, 76, 72, 69, 0, 67, 69, 72, 69],
  },
];

const VICTORY_FALLBACK: TrackDef[] = [
  {
    id: 'tmnt_clear',
    name: 'FC激龟 · 回合凯旋',
    bpm: 150,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: false,
    bass: [48, 0, 55, 0, 52, 0, 55, 0, 60, 0, 0, 0, 0, 0, 0, 0],
    lead: [72, 72, 72, 0, 76, 0, 79, 0, 84, 84, 84, 0, 0, 0, 0, 0],
  },
];

const BOSS_TRACK_FALLBACK: TrackDef[] = [
  {
    id: 'tmnt_boss',
    name: 'FC激龟 · 终极BOSS',
    bpm: 170,
    dutyLead: '12.5',
    waveBass: 'sawtooth',
    loop: true,
    bass: [40, 40, 40, 47, 40, 40, 48, 47, 41, 41, 41, 48, 39, 39, 43, 46],
    lead: [64, 67, 71, 72, 71, 67, 64, 0, 65, 69, 72, 71, 69, 67, 64, 63],
    arp:  [52, 56, 59, 64, 53, 57, 60, 65, 52, 55, 59, 63, 51, 55, 58, 63],
  },
];

/** 采样计算 AudioBuffer 的 RMS 响度并返回安全归一化增益（目标 ~ -16 dBFS） */
function computeRmsGain(buffer: AudioBuffer): number {
  const ch0 = buffer.getChannelData(0);
  const stride = Math.max(1, Math.floor(ch0.length / 40000));
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < ch0.length; i += stride) {
    const s = ch0[i];
    sumSq += s * s;
    count++;
  }
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0.16;
  if (rms < 0.005) return 1.0;
  const targetRms = 0.16;
  return Math.max(0.35, Math.min(2.2, targetRms / rms));
}

class ArcadeMusicEngine {
  private ctx: AudioContext | null = null;
  private synthTimer: number | null = null;
  private duckTimer: number | null = null;
  private phase: MusicPhase = 'none';
  private chipTrack: TrackDef | null = null;
  private playlist: PlaylistTrack[] = [];
  private playlistLoaded = false;
  private playlistPromise: Promise<void> | null = null;
  private bufferCache = new Map<string, { buf: AudioBuffer; normGain: number }>();
  private currentSource: AudioBufferSourceNode | null = null;
  private currentGainNode: GainNode | null = null;
  private activeMp3Track: PlaylistTrack | null = null;
  private mp3Index = 0;
  private chipIndex = 0;
  private step = 0;
  private loadToken = 0;

  public get muted(): boolean {
    return audioBus.prefs.musicMuted;
  }
  public set muted(v: boolean) {
    audioBus.setMuted('music', v);
  }
  public currentTrackName = '';
  private toggleBtn: HTMLElement | null = null;
  private nextBtn: HTMLElement | null = null;
  private voiceBtn: HTMLElement | null = null;
  private pulse25: PeriodicWave | null = null;
  private pulse12: PeriodicWave | null = null;
  private tempoMult = 1.0;

  private getDest(): AudioNode | null {
    const ctx = this.ensureContext();
    return ctx ? (audioBus.musicGain ?? ctx.destination) : null;
  }

  private ensureContext(): AudioContext | null {
    const shared = audioBus.ensureContext();
    if (shared && this.ctx !== shared) {
      this.ctx = shared;
      this.pulse25 = this.buildPulseWave(0.25);
      this.pulse12 = this.buildPulseWave(0.125);
    }
    return this.ctx;
  }

  private async loadPlaylist(): Promise<void> {
    if (this.playlistLoaded) return;
    if (this.playlistPromise) return this.playlistPromise;
    this.playlistPromise = fetch('./assets/audio/bgm/playlist.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PlaylistManifest | null) => {
        if (data && Array.isArray(data.tracks)) {
          this.playlist = data.tracks.filter((t) => t && t.url && t.phase);
        }
        this.playlistLoaded = true;
      })
      .catch(() => {
        this.playlistLoaded = true;
      });
    return this.playlistPromise;
  }

  /** 动态调整 BGM 播放速度（残血 <25% 或倒计时 <15s 时平滑加速至 1.08×！） */
  public setTempoMultiplier(mult: number): void {
    const clamped = Math.max(0.85, Math.min(1.25, mult));
    if (Math.abs(clamped - this.tempoMult) < 0.015) return;
    this.tempoMult = clamped;

    // 真实 MP3：使用 AudioParam 平滑斜坡变速（无爆音/卡顿！）
    if (this.currentSource && this.ctx) {
      try {
        this.currentSource.playbackRate.setTargetAtTime(clamped, this.ctx.currentTime, 0.14);
      } catch { /* ignore */ }
    }
    // 芯片音乐兜底：同步重设步进定时器
    if (this.phase !== 'none' && this.synthTimer !== null && this.chipTrack) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
      this.startSynthTimer();
    }
  }

  public initUI(): void {
    this.toggleBtn = document.getElementById('music-toggle');
    this.nextBtn = document.getElementById('music-next');
    this.voiceBtn = document.getElementById('voice-toggle');
    this.syncBtn();
    void this.loadPlaylist();

    this.toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      this.setMuted(!this.muted);
    });
    this.nextBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      this.nextTrack();
    });
    this.voiceBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      voiceManager.muted = !voiceManager.muted;
      this.syncBtn();
    });
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    this.syncBtn();
    if (!m) {
      this.unlock();
      if (this.phase !== 'none' && !this.currentSource && this.synthTimer === null) {
        if (this.activeMp3Track) void this.playMp3Track(this.activeMp3Track, this.phase);
        else this.startSynthTimer();
      }
    }
  }

  private syncBtn(): void {
    if (this.toggleBtn) {
      const label = this.currentTrackName ? `🎵 ${this.currentTrackName}` : '🎵 音乐: 开';
      this.toggleBtn.textContent = this.muted ? '🎵 音乐: 关' : label;
      this.toggleBtn.classList.toggle('on', !this.muted);
    }
    if (this.voiceBtn) {
      this.voiceBtn.textContent = voiceManager.muted ? '🔇 语音: 关' : '🔊 语音: 开';
      this.voiceBtn.classList.toggle('on', !voiceManager.muted);
    }
  }

  private getMp3Pool(phase: Exclude<MusicPhase, 'none'>): PlaylistTrack[] {
    return this.playlist.filter((t) => t.phase === phase);
  }

  private getChipPool(phase: Exclude<MusicPhase, 'none'>): TrackDef[] {
    if (phase === 'select') return SELECT_FALLBACK;
    if (phase === 'boss') return BOSS_TRACK_FALLBACK;
    if (phase === 'victory') return VICTORY_FALLBACK;
    return FIGHT_FALLBACK;
  }

  public nextTrack(): void {
    this.unlock();
    const ph: Exclude<MusicPhase, 'none'> = this.phase === 'none' ? 'fight' : this.phase;
    const mp3Pool = this.getMp3Pool(ph);
    if (mp3Pool.length > 0) {
      this.mp3Index = (this.mp3Index + 1) % mp3Pool.length;
      void this.playMp3Track(mp3Pool[this.mp3Index], ph);
      return;
    }
    const pool = this.getChipPool(ph);
    this.chipIndex = (this.chipIndex + 1) % pool.length;
    this.stop();
    this.phase = ph;
    this.chipTrack = pool[this.chipIndex];
    this.currentTrackName = this.chipTrack.name;
    this.step = 0;
    this.syncBtn();
    this.startSynthTimer();
  }

  public unlock(): void {
    this.ensureContext();
    voiceManager.ensureContext();
  }

  private buildPulseWave(duty: number): PeriodicWave | null {
    if (!this.ctx || typeof this.ctx.createPeriodicWave !== 'function') return null;
    const n = 24;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      real[k] = Math.sin(2 * Math.PI * k * duty) / (k * Math.PI);
    }
    return this.ctx.createPeriodicWave(real, imag);
  }

  public playForStage(stageKey?: string, isBoss = false): void {
    this.unlock();
    const targetPhase: Exclude<MusicPhase, 'none'> = isBoss ? 'boss' : 'fight';
    void this.loadPlaylist().then(() => {
      const mp3Pool = this.getMp3Pool(targetPhase);
      if (mp3Pool.length > 0) {
        let pickIdx = -1;
        if (stageKey) {
          for (let i = 0; i < mp3Pool.length; i++) {
            const pat = mp3Pool[i].match;
            if (pat && new RegExp(pat, 'i').test(stageKey)) {
              pickIdx = i;
              break;
            }
          }
        }
        if (pickIdx < 0) pickIdx = Math.floor(Math.random() * mp3Pool.length);
        this.mp3Index = pickIdx;
        void this.playMp3Track(mp3Pool[pickIdx], targetPhase);
        return;
      }
      // 无外部 MP3 时回退到 FC 2A03 芯片曲库
      const chipPool = this.getChipPool(targetPhase);
      this.stop();
      this.phase = targetPhase;
      this.chipIndex = Math.floor(Math.random() * chipPool.length);
      this.chipTrack = chipPool[this.chipIndex];
      this.currentTrackName = this.chipTrack.name;
      this.step = 0;
      this.syncBtn();
      this.startSynthTimer();
    });
  }

  public playPhase(phase: Exclude<MusicPhase, 'none'>): void {
    this.unlock();
    if (this.phase === phase && (this.currentSource !== null || this.synthTimer !== null) && phase !== 'fight' && phase !== 'boss') {
      return;
    }
    void this.loadPlaylist().then(() => {
      const mp3Pool = this.getMp3Pool(phase);
      if (mp3Pool.length > 0) {
        this.mp3Index = Math.floor(Math.random() * mp3Pool.length);
        void this.playMp3Track(mp3Pool[this.mp3Index], phase);
        return;
      }
      this.stop();
      this.phase = phase;
      const chipPool = this.getChipPool(phase);
      this.chipIndex = Math.floor(Math.random() * chipPool.length);
      this.chipTrack = chipPool[this.chipIndex];
      this.currentTrackName = this.chipTrack.name;
      this.step = 0;
      this.syncBtn();
      this.startSynthTimer();
    });
  }

  private async playMp3Track(track: PlaylistTrack, phase: Exclude<MusicPhase, 'none'>): Promise<void> {
    const token = ++this.loadToken;
    this.stop(true);
    this.phase = phase;
    this.activeMp3Track = track;
    this.currentTrackName = track.title;
    this.syncBtn();

    const ctx = this.ensureContext();
    const dest = this.getDest();
    if (!ctx || !dest) return;

    let cached = this.bufferCache.get(track.url);
    if (!cached) {
      try {
        const res = await fetch(track.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arr = await res.arrayBuffer();
        const buf = await ctx.decodeAudioData(arr);
        cached = { buf, normGain: computeRmsGain(buf) };
        this.bufferCache.set(track.url, cached);
      } catch {
        // 加载或解码失败 -> 无缝回退到 FC 2A03 芯片音乐，绝不静音卡死！
        if (token !== this.loadToken) return;
        const fallback = this.getChipPool(phase);
        this.chipTrack = fallback[Math.floor(Math.random() * fallback.length)];
        this.currentTrackName = this.chipTrack.name;
        this.step = 0;
        this.syncBtn();
        this.startSynthTimer();
        return;
      }
    }

    if (token !== this.loadToken || this.muted) return;

    const src = ctx.createBufferSource();
    src.buffer = cached.buf;
    src.loop = track.loop !== false;
    src.playbackRate.value = this.tempoMult;

    const g = ctx.createGain();
    g.gain.value = 0.58 * cached.normGain;
    src.connect(g);
    g.connect(dest);
    src.onended = () => {
      if (this.currentSource === src) {
        this.currentSource = null;
        this.currentGainNode = null;
      }
    };
    this.currentSource = src;
    this.currentGainNode = g;
    src.start(0);

    // 语音闪避定时监测（MP3 播放时台词期间轻柔压低 BGM 至 48%）
    const baseGain = 0.58 * cached.normGain;
    this.duckTimer = window.setInterval(() => {
      if (!this.currentGainNode || !this.ctx) return;
      const ducking = performance.now() < voiceManager.duckUntil;
      const target = ducking ? baseGain * 0.48 : baseGain;
      this.currentGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }, 100);
  }

  /** 角色专属音乐短乐句（超杀 / 胜利时触发，统一经由 AudioBus Limiter 输出！） */
  public playFighterMotif(fighterKey: string, isWin = false): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    let h = 2166136261;
    for (let i = 0; i < fighterKey.length; i++) {
      h ^= fighterKey.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h = Math.abs(h);
    const roots = [57, 60, 62, 64, 65, 67, 69];
    const root = roots[h % roots.length];
    const scale = isWin ? [0, 4, 7, 12] : [0, 3, 7, 10, 12];
    const now = this.ctx.currentTime;
    scale.forEach((semi, idx) => {
      const f = mtof(root + semi);
      const delay = idx * (isWin ? 0.085 : 0.055);
      const dur = idx === scale.length - 1 ? (isWin ? 0.36 : 0.24) : 0.095;
      this.playLead(idx % 2 === 0 ? '25' : '12.5', f, now + delay, dur, isWin ? 0.042 : 0.032);
    });
  }

  public stop(keepToken = false): void {
    if (!keepToken) this.loadToken++;
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.duckTimer !== null) {
      window.clearInterval(this.duckTimer);
      this.duckTimer = null;
    }
    if (this.currentSource) {
      try {
        this.currentSource.onended = null;
        this.currentSource.stop();
        this.currentSource.disconnect();
      } catch { /* ignore */ }
      this.currentSource = null;
    }
    if (this.currentGainNode) {
      try { this.currentGainNode.disconnect(); } catch { /* ignore */ }
      this.currentGainNode = null;
    }
    this.phase = 'none';
  }

  private startSynthTimer(): void {
    if (!this.chipTrack) return;
    const stepMs = Math.max(60, Math.round((60 / (this.chipTrack.bpm * this.tempoMult) / 2) * 1000));
    this.synthTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.chipTrack) return;
      const tr = this.chipTrack;
      const idx = this.step;
      if (!tr.loop && idx >= tr.bass.length) {
        this.stop();
        return;
      }
      const i = idx % tr.bass.length;
      const now = this.ctx.currentTime;
      const dur = (stepMs / 1000) * 0.90;
      const duck = performance.now() < voiceManager.duckUntil ? 0.42 : 1.0;

      const bassF = mtof(tr.bass[i]);
      if (bassF > 0) this.playNote(tr.waveBass, bassF, now, dur, 0.044 * duck);
      const leadF = mtof(tr.lead[i]);
      if (leadF > 0) this.playLead(tr.dutyLead ?? '25', leadF, now, dur * 1.08, 0.025 * duck);
      if (tr.arp) {
        const arpF = mtof(tr.arp[i]);
        if (arpF > 0) this.playLead('12.5', arpF, now, dur * 0.52, 0.009 * duck);
      }
      if (tr.loop) {
        if (i % 4 === 0) this.playKick(now, 0.062 * duck);
        else if (i % 4 === 2) this.playSnare(now, 0.026 * duck);
        if (i % 2 === 1) this.playHat(now, 0.009 * duck);
      }
      this.step++;
    }, stepMs);
  }

  private playLead(duty: '25' | '12.5' | '50' | 'saw', freq: number, start: number, dur: number, vol: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (duty === '25' && this.pulse25) osc.setPeriodicWave(this.pulse25);
    else if (duty === '12.5' && this.pulse12) osc.setPeriodicWave(this.pulse12);
    else if (duty === 'saw') osc.type = 'sawtooth';
    else osc.type = 'square';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  private playNote(type: OscillatorType, freq: number, start: number, dur: number, vol: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  private playKick(start: number, vol: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, start);
    osc.frequency.exponentialRampToValueAtTime(38, start + 0.085);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.095);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + 0.11);
  }

  private playSnare(start: number, vol: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.068);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.068);
    src.connect(gain);
    gain.connect(dest);
    src.start(start);
  }

  private playHat(start: number, vol: number): void {
    const dest = this.getDest();
    if (!this.ctx || !dest) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.022);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    src.connect(gain);
    gain.connect(dest);
    src.start(start);
  }
}

export const musicEngine = new ArcadeMusicEngine();
