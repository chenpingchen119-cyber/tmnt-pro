export interface TouchState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  sp1: boolean;
  sp2: boolean;
  leftJust: boolean;
  rightJust: boolean;
  upJust: boolean;
  downJust: boolean;
  punchJust: boolean;
  kickJust: boolean;
  sp1Just: boolean;
  sp2Just: boolean;
  startJust: boolean;
  targetJust: boolean;
  backJust: boolean;
}

function haptic(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // 忽略不支持震动的设备
  }
}

class TouchController {
  public readonly state: TouchState = {
    left: false,
    right: false,
    up: false,
    down: false,
    punch: false,
    kick: false,
    sp1: false,
    sp2: false,
    leftJust: false,
    rightJust: false,
    upJust: false,
    downJust: false,
    punchJust: false,
    kickJust: false,
    sp1Just: false,
    sp2Just: false,
    startJust: false,
    targetJust: false,
    backJust: false,
  };

  private initialized = false;
  private layer: HTMLElement | null = null;
  private dpadZone: HTMLElement | null = null;
  private toggleBtn: HTMLElement | null = null;
  private dpadPointerId: number | null = null;
  private visible = false;
  private dpadArms: Record<'up' | 'down' | 'left' | 'right', HTMLElement | null> = {
    up: null,
    down: null,
    left: null,
    right: null,
  };

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.layer = document.getElementById('touch-layer');
    this.dpadZone = document.getElementById('dpad-zone');
    this.toggleBtn = document.getElementById('touch-toggle');
    this.dpadArms = {
      up: document.querySelector('#dpad-zone .dpad-up'),
      down: document.querySelector('#dpad-zone .dpad-down'),
      left: document.querySelector('#dpad-zone .dpad-left'),
      right: document.querySelector('#dpad-zone .dpad-right'),
    };

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.setVisible(isTouch);

    this.toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      haptic(8);
      this.setVisible(!this.visible);
    });

    this.bindDpad();
    this.bindActionButtons();
    this.bindSystemButtons();

    window.addEventListener('blur', () => this.resetAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });
  }

  public setVisible(show: boolean): void {
    this.visible = show;
    if (this.toggleBtn) {
      this.toggleBtn.textContent = show ? '手柄: 开' : '手柄';
      this.toggleBtn.classList.toggle('on', show);
    }
    if (!this.layer) return;
    if (show) {
      this.layer.classList.remove('hidden');
      this.layer.setAttribute('aria-hidden', 'false');
    } else {
      this.layer.classList.add('hidden');
      this.layer.setAttribute('aria-hidden', 'true');
      this.resetAll();
    }
  }

  public resetAll(): void {
    this.state.left = this.state.right = this.state.up = this.state.down = false;
    this.state.punch = this.state.kick = this.state.sp1 = this.state.sp2 = false;
    this.state.leftJust = this.state.rightJust = this.state.upJust = this.state.downJust = false;
    this.state.punchJust = this.state.kickJust = this.state.sp1Just = this.state.sp2Just = false;
    this.state.startJust = this.state.targetJust = this.state.backJust = false;
    this.dpadPointerId = null;
    this.syncDpadVisuals();
    document.querySelectorAll('.act-btn.active, .sys-btn.active').forEach((el) => el.classList.remove('active'));
  }

  public consumeJust(): {
    left: boolean;
    right: boolean;
    up: boolean;
    down: boolean;
    punch: boolean;
    kick: boolean;
    sp1: boolean;
    sp2: boolean;
    start: boolean;
    target: boolean;
    back: boolean;
  } {
    const res = {
      left: this.state.leftJust,
      right: this.state.rightJust,
      up: this.state.upJust,
      down: this.state.downJust,
      punch: this.state.punchJust,
      kick: this.state.kickJust,
      sp1: this.state.sp1Just,
      sp2: this.state.sp2Just,
      start: this.state.startJust,
      target: this.state.targetJust,
      back: this.state.backJust,
    };
    this.state.leftJust = false;
    this.state.rightJust = false;
    this.state.upJust = false;
    this.state.downJust = false;
    this.state.punchJust = false;
    this.state.kickJust = false;
    this.state.sp1Just = false;
    this.state.sp2Just = false;
    this.state.startJust = false;
    this.state.targetJust = false;
    this.state.backJust = false;
    return res;
  }

  private setDir(dir: { left: boolean; right: boolean; up: boolean; down: boolean }): void {
    const changed =
      dir.left !== this.state.left ||
      dir.right !== this.state.right ||
      dir.up !== this.state.up ||
      dir.down !== this.state.down;

    if (dir.left && !this.state.left) this.state.leftJust = true;
    if (dir.right && !this.state.right) this.state.rightJust = true;
    if (dir.up && !this.state.up) this.state.upJust = true;
    if (dir.down && !this.state.down) this.state.downJust = true;

    this.state.left = dir.left;
    this.state.right = dir.right;
    this.state.up = dir.up;
    this.state.down = dir.down;

    if (changed) {
      if (dir.left || dir.right || dir.up || dir.down) haptic(6);
      this.syncDpadVisuals();
    }
  }

  private syncDpadVisuals(): void {
    this.dpadArms.up?.classList.toggle('active', this.state.up);
    this.dpadArms.down?.classList.toggle('active', this.state.down);
    this.dpadArms.left?.classList.toggle('active', this.state.left);
    this.dpadArms.right?.classList.toggle('active', this.state.right);
  }

  private bindDpad(): void {
    const zone = this.dpadZone;
    if (!zone) return;

    const updateFromPoint = (clientX: number, clientY: number) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < 14) {
        this.setDir({ left: false, right: false, up: false, down: false });
        return;
      }
      // 8 向街机扇区（±22.5° 为纯四向，斜角区域同时触发两方向）
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      this.setDir({
        right: deg > -67.5 && deg < 67.5,
        left: deg > 112.5 || deg < -112.5,
        down: deg > 22.5 && deg < 157.5,
        up: deg < -22.5 && deg > -157.5,
      });
    };

    const end = () => {
      this.dpadPointerId = null;
      this.setDir({ left: false, right: false, up: false, down: false });
    };

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.dpadPointerId !== null) return;
      this.dpadPointerId = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      updateFromPoint(e.clientX, e.clientY);
    });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.dpadPointerId) return;
      e.preventDefault();
      updateFromPoint(e.clientX, e.clientY);
    });

    zone.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.dpadPointerId) return;
      end();
    });
    zone.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this.dpadPointerId) return;
      end();
    });
  }

  private bindActionButtons(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('#btn-zone .act-btn');
    btns.forEach((btn) => {
      const role = btn.dataset.btn as 'punch' | 'kick' | 'sp1' | 'sp2' | undefined;
      if (!role) return;

      const press = (e: PointerEvent) => {
        e.preventDefault();
        btn.classList.add('active');
        this.state[role] = true;
        if (role === 'punch') this.state.punchJust = true;
        if (role === 'kick') this.state.kickJust = true;
        if (role === 'sp1') this.state.sp1Just = true;
        if (role === 'sp2') this.state.sp2Just = true;
        haptic(10);
      };
      const release = () => {
        btn.classList.remove('active');
        this.state[role] = false;
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }

  private bindSystemButtons(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('#pad-center-bar .sys-btn');
    btns.forEach((btn) => {
      const role = btn.dataset.sys as 'start' | 'target' | 'back' | undefined;
      if (!role) return;

      const press = (e: PointerEvent) => {
        e.preventDefault();
        btn.classList.add('active');
        if (role === 'start') this.state.startJust = true;
        if (role === 'target') this.state.targetJust = true;
        if (role === 'back') this.state.backJust = true;
        haptic(12);
      };
      const release = () => {
        btn.classList.remove('active');
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });
  }
}

export const touchControls = new TouchController();
