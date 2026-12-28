class RetroSfx {
  private ctx: AudioContext | null = null;
  public muted = false;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol = 0.08): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private noise(dur: number, vol = 0.07): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public cursor(): void {
    this.tone(520, 620, 0.05, 'square', 0.05);
  }
  public confirm(): void {
    this.tone(440, 880, 0.09, 'square', 0.07);
    setTimeout(() => this.tone(660, 1040, 0.1, 'square', 0.06), 60);
  }
  public jump(): void {
    this.tone(210, 490, 0.11, 'triangle', 0.07);
  }
  public whiff(): void {
    const rate = 0.95 + Math.random() * 0.10;
    this.noise(0.06, 0.035);
    this.tone(240 * rate, 110 * rate, 0.06, 'sine', 0.04);
  }
  public hit(heavy = false): void {
    // ±5% 随机音高/速率微调，消除连击机械感！
    const rate = 0.95 + Math.random() * 0.10;
    this.noise((heavy ? 0.13 : 0.08) / rate, heavy ? 0.11 : 0.08);
    this.tone((heavy ? 180 : 260) * rate, 55 * rate, (heavy ? 0.14 : 0.08) / rate, 'sawtooth', heavy ? 0.11 : 0.08);
  }
  public block(): void {
    const rate = 0.95 + Math.random() * 0.10;
    this.tone(620 * rate, 220 * rate, 0.06, 'square', 0.06);
  }
  public special(): void {
    this.tone(300, 960, 0.16, 'sawtooth', 0.075);
    setTimeout(() => this.tone(720, 280, 0.18, 'square', 0.065), 80);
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
}

export const sfx = new RetroSfx();
