import Phaser from 'phaser';

export interface NESCommand {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punchJustDown: boolean;
  kickJustDown: boolean;
  spJustDown: boolean;
  dashForward: boolean;
  qcbKick: boolean;
  chargeForwardPunch: boolean;
  chargeDownUpKick: boolean;
}

interface TouchState {
  left: boolean; right: boolean; up: boolean; down: boolean;
  punch: boolean; kick: boolean; sp: boolean;
}

export class NESInput {
  private keys: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    b: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    sp: Phaser.Input.Keyboard.Key;
  };

  private dirHistory: string[] = [];
  private backChargeFrames = 0;
  private downChargeFrames = 0;
  private lastForwardTap = 0;
  private wasForwardDown = false;
  private prevTouch = { punch: false, kick: false, sp: false };

  constructor(scene: Phaser.Scene) {
    const kb = scene.input.keyboard!;
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      b: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      sp: kb.addKey(Phaser.Input.Keyboard.KeyCodes.L),
    };
  }

  public poll(facing: number, now: number): NESCommand {
    const t = ((window as unknown as { __TMNT_TOUCH__?: TouchState }).__TMNT_TOUCH__) ?? {
      left: false, right: false, up: false, down: false, punch: false, kick: false, sp: false,
    };

    const left = this.keys.left.isDown || t.left;
    const right = this.keys.right.isDown || t.right;
    const up = this.keys.up.isDown || t.up;
    const down = this.keys.down.isDown || t.down;

    const forward = facing === 1 ? right : left;
    const back = facing === 1 ? left : right;

    let code = 'N';
    if (down && back) code = 'DB';
    else if (down && forward) code = 'DF';
    else if (down) code = 'D';
    else if (back) code = 'B';
    else if (forward) code = 'F';
    else if (up) code = 'U';

    this.dirHistory.push(code);
    if (this.dirHistory.length > 18) this.dirHistory.shift();

    if (back) this.backChargeFrames = Math.min(90, this.backChargeFrames + 1);
    else this.backChargeFrames = Math.max(0, this.backChargeFrames - 3);

    if (down) this.downChargeFrames = Math.min(90, this.downChargeFrames + 1);
    else this.downChargeFrames = Math.max(0, this.downChargeFrames - 3);

    let dashForward = false;
    if (forward && !this.wasForwardDown) {
      if (now - this.lastForwardTap < 240) { dashForward = true; this.lastForwardTap = 0; }
      else this.lastForwardTap = now;
    }
    this.wasForwardDown = forward;

    const punchJustDown = Phaser.Input.Keyboard.JustDown(this.keys.b) || (t.punch && !this.prevTouch.punch);
    const kickJustDown = Phaser.Input.Keyboard.JustDown(this.keys.a) || (t.kick && !this.prevTouch.kick);
    const spJustDown = Phaser.Input.Keyboard.JustDown(this.keys.sp) || (t.sp && !this.prevTouch.sp);
    this.prevTouch = { punch: t.punch, kick: t.kick, sp: t.sp };

    const qcbKick = kickJustDown && this.matchSequence(['D', 'DB', 'B']);
    const chargeForwardPunch = punchJustDown && forward && this.backChargeFrames >= 36;
    const chargeDownUpKick = kickJustDown && up && this.downChargeFrames >= 36;

    return { left, right, up, down, punchJustDown, kickJustDown, spJustDown, dashForward, qcbKick, chargeForwardPunch, chargeDownUpKick };
  }

  private matchSequence(seq: string[]): boolean {
    let idx = 0;
    for (const d of this.dirHistory) {
      if (d === seq[idx]) { idx++; if (idx === seq.length) return true; }
    }
    return false;
  }
}