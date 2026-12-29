import { audioBus } from './AudioBus';

class RetroSfx {
  private lastPlayed = new Map<string, number>();

  public get muted(): boolean {
    return audioBus.prefs.sfxMuted;
  }
  public set muted(v: boolean) {
    audioBus.setMuted('sfx', v);
  }

  public unlock(): void {
    if (this.muted) return;
    audioBus.ensureContext();
  }

  /** 40ms 同类音效节流 + 轻微衰减，避免多段超必杀瞬间挤爆音频通道 */
  private canPlay(key: string, minGapMs = 40): number {
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    const dt = now - prev;
    if (dt < minGapMs * 0.65) return 0;
    this.lastPlayed.set(key, now);
    return dt < minGapMs ? 0.6 : 1.0;
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol = 0.08): void {
    if (this.muted) return;
    const ctx = audioBus.ensureContext();
    const dest = audioBus.getSfxDest();
    if (!ctx || !dest || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private noise(dur: number, vol = 0.07): void {
    if (this.muted) return;
    const ctx = audioBus.ensureContext();
    const dest = audioBus.getSfxDest();
    if (!ctx || !dest || ctx.state !== 'running') return;
    const sr = ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(dest);
    src.start();
  }

  public cursor(): void {
    const a = this.canPlay('cursor', 40);
    if (a <= 0) return;
    this.tone(520, 620, 0.05, 'square', 0.05 * a);
  }
  public confirm(): void {
    this.tone(440, 880, 0.09, 'square', 0.07);
    setTimeout(() => this.tone(660, 1040, 0.1, 'square', 0.06), 60);
  }
  public jump(): void {
    const a = this.canPlay('jump', 60);
    if (a <= 0) return;
    this.tone(210, 490, 0.11, 'triangle', 0.07 * a);
  }
  public whiff(): void {
    const a = this.canPlay('whiff', 40);
    if (a <= 0) return;
    const rate = 0.95 + Math.random() * 0.10;
    this.noise(0.06, 0.035 * a);
    this.tone(240 * rate, 110 * rate, 0.06, 'sine', 0.04 * a);
  }
  public hit(heavy = false): void {
    const a = this.canPlay(heavy ? 'hit_h' : 'hit_l', 40);
    if (a <= 0) return;
    const rate = 0.95 + Math.random() * 0.10;
    this.noise((heavy ? 0.13 : 0.08) / rate, (heavy ? 0.11 : 0.08) * a);
    this.tone((heavy ? 180 : 260) * rate, 55 * rate, (heavy ? 0.14 : 0.08) / rate, 'sawtooth', (heavy ? 0.11 : 0.08) * a);
  }
  public block(): void {
    const a = this.canPlay('block', 40);
    if (a <= 0) return;
    const rate = 0.95 + Math.random() * 0.10;
    this.tone(620 * rate, 220 * rate, 0.06, 'square', 0.06 * a);
  }
  public special(): void {
    const a = this.canPlay('special', 70);
    if (a <= 0) return;
    this.tone(300, 960, 0.16, 'sawtooth', 0.075 * a);
    setTimeout(() => this.tone(720, 280, 0.18, 'square', 0.065 * a), 80);
  }
  public roundStart(): void {
    this.tone(330, 330, 0.09, 'square', 0.07);
    setTimeout(() => this.tone(494, 494, 0.09, 'square', 0.07), 110);
    setTimeout(() => this.tone(660, 880, 0.18, 'square', 0.08), 220);
  }
  public ko(): void {
    this.noise(0.32, 0.13);
    this.tone(260, 45, 0.42, 'sawtooth', 0.12);
  }
  public parry(): void {
    // 清脆金属弹反双泛音！
    this.tone(1320, 1760, 0.09, 'triangle', 0.13);
    this.tone(880, 1980, 0.14, 'sine', 0.10);
  }
  public crush(): void {
    this.noise(0.22, 0.14);
    this.tone(420, 90, 0.24, 'sawtooth', 0.12);
  }
  public roll(): void {
    const a = this.canPlay('roll', 90);
    if (a <= 0) return;
    this.noise(0.08, 0.045 * a);
    this.tone(300, 160, 0.09, 'sine', 0.05 * a);
  }
  public wallBounce(): void {
    this.noise(0.14, 0.11);
    this.tone(150, 48, 0.18, 'sawtooth', 0.12);
  }
}

export const sfx = new RetroSfx();
