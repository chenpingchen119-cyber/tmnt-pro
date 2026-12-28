/**
 * FC 激龟快打全系列 & 街机经典多曲风背景音乐引擎（纯 Web Audio API 2A03 芯片合成）
 *
 * 特点：
 *   - 真实 FC 2A03 音色：自定义 25% / 12.5% 占空比方波（PeriodicWave）+ 三角波贝斯 + 噪音鼓组
 *   - 全系列曲库：
 *       * select  (选人阶段)：5 首（含 FC 激龟快打标题/选人 + SF2/CvS2 经典）
 *       * fight   (战斗阶段)：12 首（含 FC 激龟快打 7 大角色舞台 + BOSS + TMNT3 + SF2 经典）
 *       * victory (胜利阶段)：3 首（回合凯旋 / 通关结局 / 街机冠军）
 *   - 支持场地自动配乐（playForStage）、随机轮播、一键切歌（nextTrack）、实时曲名显示
 */

import { audioBus } from './AudioBus';
import { voiceManager } from './VoiceManager';

type MusicPhase = 'select' | 'fight' | 'victory' | 'none';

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

// ==================== 选人 / 标题曲库 (5 首) ====================
const SELECT_TRACKS: TrackDef[] = [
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
  {
    id: 'tmnt_warmup',
    name: 'FC激龟快打 · 热身',
    bpm: 126,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [38, 0, 45, 38, 41, 0, 48, 41, 43, 0, 50, 43, 45, 43, 41, 40],
    lead: [62, 65, 69, 72, 69, 65, 62, 0, 67, 70, 74, 72, 69, 67, 65, 0],
  },
  {
    id: 'ssf2_select',
    name: '街霸2 · 选人脉动',
    bpm: 132,
    dutyLead: '50',
    waveBass: 'triangle',
    loop: true,
    bass: [45, 0, 45, 0, 48, 0, 50, 0, 43, 0, 43, 0, 45, 48, 50, 43],
    lead: [69, 0, 72, 74, 76, 0, 74, 72, 67, 0, 71, 72, 74, 0, 72, 69],
    arp:  [57, 60, 64, 60, 57, 60, 64, 60, 55, 59, 62, 59, 55, 59, 62, 59],
  },
  {
    id: 'cvs2_select',
    name: 'CvS2 · 街机律动',
    bpm: 138,
    dutyLead: 'saw',
    waveBass: 'sawtooth',
    loop: true,
    bass: [47, 0, 47, 50, 52, 0, 50, 47, 45, 0, 45, 47, 48, 0, 47, 45],
    lead: [71, 0, 74, 0, 76, 74, 71, 69, 67, 0, 69, 71, 74, 71, 69, 0],
  },
];

// ==================== 战斗曲库 (12 首：FC 激龟快打全系列 + 街霸经典) ====================
const FIGHT_TRACKS: TrackDef[] = [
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
    id: 'tmnt_raph',
    name: 'FC激龟 · 屋顶(拉斐)',
    bpm: 164,
    dutyLead: '12.5',
    waveBass: 'triangle',
    loop: true,
    bass: [38, 38, 45, 38, 38, 41, 45, 41, 43, 43, 50, 43, 40, 43, 45, 48],
    lead: [69, 69, 72, 69, 65, 69, 74, 72, 71, 67, 74, 71, 69, 67, 64, 0],
    arp:  [50, 53, 57, 62, 53, 57, 60, 65, 55, 59, 62, 67, 52, 55, 59, 64],
  },
  {
    id: 'tmnt_don',
    name: 'FC激龟 · 地铁(多纳)',
    bpm: 152,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [45, 45, 52, 45, 41, 41, 48, 41, 43, 43, 50, 43, 45, 43, 41, 40],
    lead: [69, 72, 76, 79, 76, 72, 69, 0, 71, 74, 77, 74, 72, 71, 69, 67],
    arp:  [57, 60, 64, 60, 53, 57, 60, 57, 55, 59, 62, 59, 57, 60, 64, 55],
  },
  {
    id: 'tmnt_mikey',
    name: 'FC激龟 · 港口(米开)',
    bpm: 160,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [48, 48, 55, 48, 43, 43, 50, 43, 45, 45, 52, 45, 41, 43, 45, 47],
    lead: [72, 74, 76, 79, 76, 74, 72, 67, 69, 72, 76, 74, 72, 71, 69, 67],
    arp:  [60, 64, 67, 64, 55, 59, 62, 59, 57, 60, 64, 60, 53, 57, 60, 55],
  },
  {
    id: 'tmnt_casey',
    name: 'FC激龟 · 车库(凯西)',
    bpm: 158,
    dutyLead: '12.5',
    waveBass: 'sawtooth',
    loop: true,
    bass: [43, 43, 50, 43, 46, 46, 53, 46, 41, 41, 48, 41, 43, 41, 40, 38],
    lead: [67, 70, 74, 70, 74, 77, 74, 70, 69, 72, 74, 72, 70, 67, 65, 67],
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
    id: 'tmnt_hothead',
    name: 'FC激龟 · 熔岩(火头龙)',
    bpm: 148,
    dutyLead: '25',
    waveBass: 'sawtooth',
    loop: true,
    bass: [36, 36, 43, 36, 37, 37, 44, 37, 39, 39, 46, 39, 41, 40, 39, 37],
    lead: [60, 63, 67, 68, 67, 63, 60, 0, 65, 68, 72, 70, 68, 67, 63, 60],
  },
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
  {
    id: 'tmnt3_manhattan',
    name: 'FC神龟3 · 曼哈顿激战',
    bpm: 162,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [38, 38, 45, 38, 41, 41, 48, 41, 43, 43, 50, 43, 45, 43, 41, 40],
    lead: [62, 0, 65, 69, 72, 69, 65, 62, 67, 0, 69, 72, 74, 72, 69, 67],
    arp:  [50, 53, 57, 53, 53, 57, 60, 57, 55, 59, 62, 59, 57, 61, 64, 61],
  },
  {
    id: 'sf2_ryu',
    name: '街霸2 · 隆之古道场',
    bpm: 158,
    dutyLead: 'saw',
    waveBass: 'sawtooth',
    loop: true,
    bass: [45, 45, 45, 52, 48, 48, 48, 55, 43, 43, 43, 50, 40, 40, 43, 45],
    lead: [69, 72, 76, 0, 79, 76, 72, 74, 76, 72, 69, 0, 67, 69, 72, 69],
  },
  {
    id: 'sf2_guile',
    name: '街霸2 · 空军基地',
    bpm: 152,
    dutyLead: 'saw',
    waveBass: 'triangle',
    loop: true,
    bass: [43, 43, 50, 43, 48, 48, 55, 48, 41, 41, 48, 41, 43, 45, 47, 50],
    lead: [67, 0, 71, 74, 76, 74, 71, 67, 72, 0, 74, 72, 69, 67, 69, 71],
    arp:  [55, 59, 62, 59, 60, 64, 67, 64, 53, 57, 60, 57, 55, 59, 62, 67],
  },
  {
    id: 'sf2_chunli',
    name: '街霸2 · 春丽不夜街',
    bpm: 156,
    dutyLead: '25',
    waveBass: 'triangle',
    loop: true,
    bass: [48, 48, 55, 48, 45, 45, 52, 45, 41, 41, 48, 41, 43, 43, 50, 43],
    lead: [72, 74, 76, 79, 81, 79, 76, 74, 72, 69, 72, 76, 74, 72, 69, 67],
    arp:  [60, 64, 67, 60, 57, 60, 64, 57, 53, 57, 60, 53, 55, 59, 62, 55],
  },
];

// ==================== 胜利曲库 (3 首) ====================
const VICTORY_TRACKS: TrackDef[] = [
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
  {
    id: 'tmnt_ending',
    name: 'FC激龟 · 通关结局',
    bpm: 142,
    dutyLead: '12.5',
    waveBass: 'triangle',
    loop: false,
    bass: [45, 0, 52, 0, 48, 0, 55, 0, 57, 0, 0, 0, 0, 0, 0, 0],
    lead: [69, 72, 76, 0, 79, 76, 81, 0, 84, 0, 81, 0, 0, 0, 0, 0],
  },
  {
    id: 'arcade_win',
    name: '街机冠军进行曲',
    bpm: 150,
    dutyLead: 'saw',
    waveBass: 'triangle',
    loop: false,
    bass: [45, 0, 50, 0, 52, 0, 57, 0, 57, 0, 0, 0, 0, 0, 0, 0],
    lead: [69, 74, 76, 79, 81, 0, 84, 0, 81, 0, 0, 0, 0, 0, 0, 0],
  },
];

// 根据场景自动匹配最佳背景音乐
const STAGE_TRACK_MAP: Array<[RegExp, string]> = [
  [/shredder|bison|castle/i, 'tmnt_shredder'],
  [/hothead|lava|sagat/i, 'tmnt_hothead'],
  [/leo|canal/i, 'tmnt_leo'],
  [/raph|roof/i, 'tmnt_raph'],
  [/don|subway/i, 'tmnt_don'],
  [/mikey|harbor|port/i, 'tmnt_mikey'],
  [/casey|garage/i, 'tmnt_casey'],
  [/guile|air/i, 'sf2_guile'],
  [/chun|china|fei/i, 'sf2_chunli'],
  [/ryu|dojo|japan/i, 'sf2_ryu'],
];

class ArcadeMusicEngine {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private phase: MusicPhase = 'none';
  private track: TrackDef | null = null;
  private trackIndex = 0;
  private step = 0;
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

  /** 动态调整 BGM 播放速度（残血 <25% 或倒计时 <15s 时自动提速至 1.08×！） */
  public setTempoMultiplier(mult: number): void {
    const clamped = Math.max(0.85, Math.min(1.25, mult));
    if (Math.abs(clamped - this.tempoMult) < 0.02) return;
    this.tempoMult = clamped;
    if (this.phase !== 'none' && this.timer !== null && this.track) {
      window.clearInterval(this.timer);
      this.timer = null;
      this.startTimer();
    }
  }

  public initUI(): void {
    this.toggleBtn = document.getElementById('music-toggle');
    this.nextBtn = document.getElementById('music-next');
    this.voiceBtn = document.getElementById('voice-toggle');
    this.syncBtn();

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
      if (this.phase !== 'none' && this.timer === null) {
        this.startTimer();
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

  private getPool(phase: Exclude<MusicPhase, 'none'>): TrackDef[] {
    return phase === 'select' ? SELECT_TRACKS : phase === 'fight' ? FIGHT_TRACKS : VICTORY_TRACKS;
  }

  public nextTrack(): void {
    this.unlock();
    const ph: Exclude<MusicPhase, 'none'> = this.phase === 'none' ? 'fight' : this.phase;
    const pool = this.getPool(ph);
    this.trackIndex = (this.trackIndex + 1) % pool.length;
    this.stop();
    this.phase = ph;
    this.track = pool[this.trackIndex];
    this.currentTrackName = this.track.name;
    this.step = 0;
    this.syncBtn();
    this.startTimer();
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.pulse25 = this.buildPulseWave(0.25);
        this.pulse12 = this.buildPulseWave(0.125);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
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

  public playForStage(stageKey?: string): void {
    this.unlock();
    const pool = FIGHT_TRACKS;
    let pickIdx = -1;
    if (stageKey) {
      for (const [re, id] of STAGE_TRACK_MAP) {
        if (re.test(stageKey)) {
          pickIdx = pool.findIndex((t) => t.id === id);
          if (pickIdx >= 0) break;
        }
      }
    }
    if (pickIdx < 0) pickIdx = Math.floor(Math.random() * pool.length);
    this.stop();
    this.phase = 'fight';
    this.trackIndex = pickIdx;
    this.track = pool[pickIdx];
    this.currentTrackName = this.track.name;
    this.step = 0;
    this.syncBtn();
    this.startTimer();
  }

  public playPhase(phase: Exclude<MusicPhase, 'none'>): void {
    this.unlock();
    if (this.phase === phase && this.timer !== null && phase !== 'fight') return;
    this.stop();
    this.phase = phase;
    const pool = this.getPool(phase);
    this.trackIndex = Math.floor(Math.random() * pool.length);
    this.track = pool[this.trackIndex];
    this.currentTrackName = this.track.name;
    this.step = 0;
    this.syncBtn();
    this.startTimer();
  }

  /** 角色专属音乐短乐句（超杀 / 胜利时触发，按角色 hash 独一无二！） */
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

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.phase = 'none';
  }

  private startTimer(): void {
    if (!this.track) return;
    const stepMs = Math.max(60, Math.round((60 / (this.track.bpm * this.tempoMult) / 2) * 1000));
    this.timer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.track) return;
      const tr = this.track;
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
      if (leadF > 0) {
        this.playLead(tr.dutyLead ?? '25', leadF, now, dur * 1.08, 0.025 * duck);
      }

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
    if (!this.ctx) return;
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
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  private playNote(type: OscillatorType, freq: number, start: number, dur: number, vol: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  private playKick(start: number, vol: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, start);
    osc.frequency.exponentialRampToValueAtTime(38, start + 0.085);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.095);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + 0.11);
  }

  private playSnare(start: number, vol: number): void {
    if (!this.ctx) return;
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
    gain.connect(this.ctx.destination);
    src.start(start);
  }

  private playHat(start: number, vol: number): void {
    if (!this.ctx) return;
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
    gain.connect(this.ctx.destination);
    src.start(start);
  }
}

export const musicEngine = new ArcadeMusicEngine();
