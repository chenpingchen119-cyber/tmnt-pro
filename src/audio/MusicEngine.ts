/**
 * 街机多曲风背景音乐引擎（纯 Web Audio API 合成，零外链、零加载失败、秒开即响）
 * 包含三个专属随机曲库：
 *   - select  (选人阶段)：3 首轻快动感的街机选人律动
 *   - fight   (战斗阶段)：4 首高燃格斗曲风（每局随机切换）
 *   - victory (胜利阶段)：2 首凯旋小号胜利 Fanfare
 */

type MusicPhase = 'select' | 'fight' | 'victory' | 'none';

interface TrackDef {
  name: string;
  bpm: number;
  bass: number[];     // MIDI note numbers (0 = rest)
  lead: number[];
  arp?: number[];
  waveLead: OscillatorType;
  waveBass: OscillatorType;
  loop: boolean;
}

const mtof = (m: number) => (m <= 0 ? 0 : 440 * Math.pow(2, (m - 69) / 12));

const SELECT_TRACKS: TrackDef[] = [
  {
    name: 'SSF2 Select Pulse',
    bpm: 132,
    waveBass: 'triangle',
    waveLead: 'square',
    loop: true,
    bass: [45, 0, 45, 0, 48, 0, 50, 0, 43, 0, 43, 0, 45, 48, 50, 43],
    lead: [69, 0, 72, 74, 76, 0, 74, 72, 67, 0, 71, 72, 74, 0, 72, 69],
    arp:  [57, 60, 64, 60, 57, 60, 64, 60, 55, 59, 62, 59, 55, 59, 62, 59],
  },
  {
    name: 'Dojo Selection',
    bpm: 124,
    waveBass: 'triangle',
    waveLead: 'sawtooth',
    loop: true,
    bass: [40, 0, 40, 43, 45, 0, 45, 47, 43, 0, 43, 40, 38, 0, 40, 0],
    lead: [64, 67, 69, 0, 72, 69, 67, 0, 64, 67, 71, 0, 69, 67, 64, 0],
  },
  {
    name: 'CvS2 Groove',
    bpm: 138,
    waveBass: 'sawtooth',
    waveLead: 'square',
    loop: true,
    bass: [47, 0, 47, 50, 52, 0, 50, 47, 45, 0, 45, 47, 48, 0, 47, 45],
    lead: [71, 0, 74, 0, 76, 74, 71, 69, 67, 0, 69, 71, 74, 71, 69, 0],
  },
];

const FIGHT_TRACKS: TrackDef[] = [
  {
    name: 'Air Force Anthem',
    bpm: 152,
    waveBass: 'triangle',
    waveLead: 'sawtooth',
    loop: true,
    bass: [43, 43, 50, 43, 48, 48, 55, 48, 41, 41, 48, 41, 43, 45, 47, 50],
    lead: [67, 0, 71, 74, 76, 74, 71, 67, 72, 0, 74, 72, 69, 67, 69, 71],
    arp:  [55, 59, 62, 59, 60, 64, 67, 64, 53, 57, 60, 57, 55, 59, 62, 67],
  },
  {
    name: 'Dragon Fist',
    bpm: 158,
    waveBass: 'sawtooth',
    waveLead: 'square',
    loop: true,
    bass: [45, 45, 45, 52, 48, 48, 48, 55, 43, 43, 43, 50, 40, 40, 43, 45],
    lead: [69, 72, 76, 0, 79, 76, 72, 74, 76, 72, 69, 0, 67, 69, 72, 69],
  },
  {
    name: 'Sewer Brawl',
    bpm: 162,
    waveBass: 'triangle',
    waveLead: 'square',
    loop: true,
    bass: [38, 38, 45, 38, 41, 41, 48, 41, 43, 43, 50, 43, 45, 43, 41, 40],
    lead: [62, 0, 65, 69, 72, 69, 65, 62, 67, 0, 69, 72, 74, 72, 69, 67],
    arp:  [50, 53, 57, 53, 53, 57, 60, 57, 55, 59, 62, 59, 57, 61, 64, 61],
  },
  {
    name: 'Shadow Boss',
    bpm: 146,
    waveBass: 'sawtooth',
    waveLead: 'sawtooth',
    loop: true,
    bass: [40, 40, 40, 47, 40, 40, 48, 47, 41, 41, 41, 48, 39, 39, 43, 46],
    lead: [64, 67, 71, 72, 71, 67, 64, 0, 65, 69, 72, 71, 69, 67, 64, 63],
  },
];

const VICTORY_TRACKS: TrackDef[] = [
  {
    name: 'Champion Fanfare',
    bpm: 144,
    waveBass: 'triangle',
    waveLead: 'square',
    loop: false,
    bass: [48, 0, 55, 0, 52, 0, 55, 0, 60, 0, 0, 0, 0, 0, 0, 0],
    lead: [72, 72, 72, 0, 76, 0, 79, 0, 84, 84, 84, 0, 0, 0, 0, 0],
  },
  {
    name: 'Arcade Victory',
    bpm: 150,
    waveBass: 'triangle',
    waveLead: 'sawtooth',
    loop: false,
    bass: [45, 0, 50, 0, 52, 0, 57, 0, 57, 0, 0, 0, 0, 0, 0, 0],
    lead: [69, 74, 76, 79, 81, 0, 84, 0, 81, 0, 0, 0, 0, 0, 0, 0],
  },
];

class ArcadeMusicEngine {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;
  private phase: MusicPhase = 'none';
  private track: TrackDef | null = null;
  private step = 0;
  public muted = false;
  public currentTrackName = '';
  private toggleBtn: HTMLElement | null = null;

  public initUI(): void {
    this.toggleBtn = document.getElementById('music-toggle');
    this.syncBtn();
    this.toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      this.setMuted(!this.muted);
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
    if (!this.toggleBtn) return;
    this.toggleBtn.textContent = this.muted ? '🎵 音乐: 关' : '🎵 音乐: 开';
    this.toggleBtn.classList.toggle('on', !this.muted);
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playPhase(phase: Exclude<MusicPhase, 'none'>): void {
    this.unlock();
    if (this.phase === phase && this.timer !== null && phase !== 'fight') return;
    this.stop();
    this.phase = phase;
    const pool = phase === 'select' ? SELECT_TRACKS : phase === 'fight' ? FIGHT_TRACKS : VICTORY_TRACKS;
    this.track = pool[Math.floor(Math.random() * pool.length)];
    this.currentTrackName = this.track.name;
    this.step = 0;
    this.startTimer();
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
    const stepMs = Math.max(70, Math.round((60 / this.track.bpm / 2) * 1000));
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
      const dur = (stepMs / 1000) * 0.92;

      const bassF = mtof(tr.bass[i]);
      if (bassF > 0) this.playNote(tr.waveBass, bassF, now, dur, 0.048);

      const leadF = mtof(tr.lead[i]);
      if (leadF > 0) this.playNote(tr.waveLead, leadF, now, dur * 1.1, 0.028);

      if (tr.arp) {
        const arpF = mtof(tr.arp[i]);
        if (arpF > 0) this.playNote('square', arpF, now, dur * 0.55, 0.011);
      }

      if (tr.loop) {
        if (i % 4 === 0) this.playKick(now, 0.065);
        else if (i % 4 === 2) this.playSnare(now, 0.028);
        if (i % 2 === 1) this.playHat(now, 0.01);
      }

      this.step++;
    }, stepMs);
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
    osc.frequency.setValueAtTime(140, start);
    osc.frequency.exponentialRampToValueAtTime(38, start + 0.09);
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.1);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + 0.11);
  }

  private playSnare(start: number, vol: number): void {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.07);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(start);
  }

  private playHat(start: number, vol: number): void {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.025);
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
