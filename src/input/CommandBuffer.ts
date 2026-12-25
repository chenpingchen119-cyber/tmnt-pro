/**
 * 经典格斗搓招指令缓冲器 + 原生 USB/蓝牙手柄 (Gamepad API) 支持
 *
 * 支持经典指令（按朝向自动镜像）：
 *   - 236 + 拳/脚  (↓↘→ + 拳)：波动拳 / 气功拳 / 音速手刀 / 猛虎波 / 地冰
 *   - 623 + 拳     (→↓↘ + 拳)：升龙拳 / 倒跃脚刀 / 猛虎升龙膝
 *   - 214 + 脚     (↓↙← + 脚)：旋风腿 / 飞燕斩 / 加农箭
 *   - 236236 + 拳/脚 (满气) ：超必杀技！
 *
 * 同时兼容单键快捷键（L=必杀 / U=特技）与物理手柄（X/Y/A/B/LB/RB/Start/Back）。
 */

export type MotionResult = 'none' | 'special_1' | 'special_2' | 'super';

export class CommandBuffer {
  // 存储相对朝向的 numpad 方向码（5=中立, 2=下, 3=下前, 6=前, 1=下后, 4=后, 8=上）
  private hist: Array<{ dir: number; time: number }> = [];
  private maxAgeMs = 650;

  public pushDirection(
    left: boolean,
    right: boolean,
    up: boolean,
    down: boolean,
    facing: 1 | -1,
    now: number
  ): void {
    const fwd = facing === 1 ? right : left;
    const back = facing === 1 ? left : right;

    let code = 5;
    if (down && fwd) code = 3;
    else if (down && back) code = 1;
    else if (down) code = 2;
    else if (up && fwd) code = 9;
    else if (up && back) code = 7;
    else if (up) code = 8;
    else if (fwd) code = 6;
    else if (back) code = 4;

    const last = this.hist[this.hist.length - 1];
    if (!last || last.dir !== code) {
      this.hist.push({ dir: code, time: now });
      if (this.hist.length > 24) this.hist.shift();
    }
    while (this.hist.length > 0 && now - this.hist[0].time > this.maxAgeMs) {
      this.hist.shift();
    }
  }

  private matchTail(seq: number[], windowMs: number, now: number): boolean {
    const recent = this.hist.filter((h) => now - h.time <= windowMs);
    let si = 0;
    for (const h of recent) {
      if (h.dir === seq[si]) {
        si++;
        if (si === seq.length) return true;
      }
    }
    return false;
  }

  public detectMotion(punchJust: boolean, kickJust: boolean, meter: number, now: number): MotionResult {
    if (!punchJust && !kickJust) return 'none';

    // 超必杀：236236 + P/K（满气）
    if (meter >= 100 && (this.matchTail([2, 3, 6, 2, 3, 6], 620, now) || this.matchTail([2, 6, 2, 6], 520, now))) {
      this.hist = [];
      return 'super';
    }
    // 升龙拳：623 + P
    if (punchJust && this.matchTail([6, 2, 3], 380, now)) {
      this.hist = [];
      return 'special_2';
    }
    // 波动拳：236 + P（放宽为 2->6 兼容斜角快搓）
    if (punchJust && (this.matchTail([2, 3, 6], 360, now) || this.matchTail([2, 6], 240, now))) {
      this.hist = [];
      return 'special_1';
    }
    // 旋风腿 / 反半圆：214 + K
    if (kickJust && (this.matchTail([2, 1, 4], 380, now) || this.matchTail([2, 4], 240, now))) {
      this.hist = [];
      return 'special_2';
    }
    return 'none';
  }
}

export interface HardwarePadSnap {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punchJust: boolean;
  kickJust: boolean;
  sp1Just: boolean;
  sp2Just: boolean;
  startJust: boolean;
  backJust: boolean;
}

const prevPadButtons = new Map<number, boolean[]>();

export function pollHardwareGamepad(padIndex = 0): HardwarePadSnap {
  const empty: HardwarePadSnap = {
    left: false, right: false, up: false, down: false,
    punchJust: false, kickJust: false, sp1Just: false, sp2Just: false,
    startJust: false, backJust: false,
  };
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return empty;
  const pads = navigator.getGamepads();
  const pad = pads[padIndex];
  if (!pad) return empty;

  const prev = prevPadButtons.get(padIndex) ?? [];
  const cur = pad.buttons.map((b) => Boolean(b?.pressed));
  const just = (i: number) => Boolean(cur[i] && !prev[i]);
  prevPadButtons.set(padIndex, cur);

  const ax = pad.axes[0] ?? 0;
  const ay = pad.axes[1] ?? 0;

  return {
    left: cur[14] || ax < -0.45,
    right: cur[15] || ax > 0.45,
    up: cur[12] || ay < -0.45,
    down: cur[13] || ay > 0.45,
    // 标准 Xbox/街机手柄映射：X(2)/A(0)=拳, B(1)=脚, RB(5)/Y(3)=必杀, LB(4)=特技
    punchJust: just(2) || just(0),
    kickJust: just(1),
    sp1Just: just(5) || just(3),
    sp2Just: just(4),
    startJust: just(9),
    backJust: just(8),
  };
}
