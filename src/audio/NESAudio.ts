/** 模拟红白机 NES APU（双脉冲波 + 三角波低音 + 噪音通道） */
class NESAudioEngine {
  private ctx: AudioContext | null = null;
  private bgmTimer: number | null = null;
  private step = 0;
  public muted = false;

  // 经典快节奏格斗 BGM 旋律 (Hz)
  private readonly BASS = [110, 110, 146.8, 130.8, 110, 110, 164.8, 146.8, 98, 98, 130.8, 110, 146.8, 130.8, 110, 98];
  private readonly LEAD = [440, 0, 523.2, 587.3, 659.2, 587.3, 523.2, 440, 392, 0, 440, 493.8, 523.2, 0, 440, 329.6];

  public unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public startBgm() {
    this.unlock();
    if (this.bgmTimer !== null) return;
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const idx = this.step++ % 16;

      // 三角波低音
      this.tone('triangle', this.BASS[idx], now, 0.11, 0.06);
      // 脉冲波主旋律
      if (this.LEAD[idx] > 0) {
        this.tone('square', this.LEAD[idx], now, 0.12, 0.03);
      }
      // 简单节奏鼓点
      if (idx % 4 === 0 || idx % 4 === 2) {
        this.noise(now, 0.04, idx % 4 === 0 ? 0.035 : 0.018);
      }
    }, 118);
  }

  public stopBgm() {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public playSfx(type: 'select' | 'confirm' | 'whiff' | 'hit' | 'heavy' | 'block' | 'special' | 'ball' | 'ko') {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (type === 'select') this.tone('square', 660, now, 0.05, 0.05);
    else if (type === 'confirm') { this.tone('square', 523, now, 0.06, 0.06); this.tone('square', 784, now + 0.06, 0.1, 0.06); }
    else if (type === 'whiff') this.sweep('triangle', 360, 140, now, 0.07, 0.05);
    else if (type === 'hit') { this.sweep('sawtooth', 220, 55, now, 0.1, 0.12); this.noise(now, 0.08, 0.08); }
    else if (type === 'heavy') { this.sweep('sawtooth', 180, 32, now, 0.18, 0.16); this.noise(now, 0.14, 0.12); }
    else if (type === 'block') this.sweep('square', 920, 440, now, 0.06, 0.08);
    else if (type === 'special') this.sweep('square', 240, 980, now, 0.2, 0.09);
    else if (type === 'ball') { this.tone('square', 523, now, 0.07, 0.07); this.tone('square', 659, now + 0.07, 0.07, 0.07); this.tone('square', 1046, now + 0.14, 0.14, 0.08); }
    else if (type === 'ko') { this.sweep('sawtooth', 240, 28, now, 0.65, 0.18); this.noise(now, 0.45, 0.12); }
  }

  private tone(type: OscillatorType, freq: number, start: number, dur: number, vol: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(start); o.stop(start + dur + 0.01);
  }

  private sweep(type: OscillatorType, f0: number, f1: number, start: number, dur: number, vol: number) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, start);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(start); o.stop(start + dur + 0.01);
  }

  private noise(start: number, dur: number, vol: number) {
    if (!this.ctx) return;
    const bufSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(g); g.connect(this.ctx.destination);
    src.start(start);
  }
}

export const nesAudio = new NESAudioEngine();