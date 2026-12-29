export interface TouchState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  sp1: boolean;
  sp2: boolean;
  roll: boolean;
  leftJust: boolean;
  rightJust: boolean;
  upJust: boolean;
  downJust: boolean;
  punchJust: boolean;
  kickJust: boolean;
  sp1Just: boolean;
  sp2Just: boolean;
  rollJust: boolean;
  startJust: boolean;
  targetJust: boolean;
  backJust: boolean;
}

function haptic(ms = 6): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported devices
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
    roll: false,
    leftJust: false,
    rightJust: false,
    upJust: false,
    downJust: false,
    punchJust: false,
    kickJust: false,
    sp1Just: false,
    sp2Just: false,
    rollJust: false,
    startJust: false,
    targetJust: false,
    backJust: false,
  };

  private initialized = false;
  private layer: HTMLElement | null = null;
  private dpadZone: HTMLElement | null = null;
  private dpadThumb: HTMLElement | null = null;
  private toggleBtn: HTMLElement | null = null;
  private sp1Btn: HTMLElement | null = null;
  private dpadPointerId: number | null = null;
  private dpadOriginX = 0;
  private dpadOriginY = 0;
  private visible = false;
  private superReady = false;
  private activeBtnPointers = new Map<number, HTMLElement>();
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
    this.dpadThumb = document.querySelector('#dpad-zone .dpad-center');
    this.toggleBtn = document.getElementById('touch-toggle');
    this.sp1Btn = document.querySelector('#btn-zone .btn-sp1');
    this.dpadArms = {
      up: document.querySelector('#dpad-zone .dpad-up'),
      down: document.querySelector('#dpad-zone .dpad-down'),
      left: document.querySelector('#dpad-zone .dpad-left'),
      right: document.querySelector('#dpad-zone .dpad-right'),
    };

    // 通过 (pointer: coarse) 检测移动端：PC 默认隐藏（顶部保留切换按钮），移动端默认显示并启用 8 向摇杆！
    const isCoarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const isTouchMobile = isCoarse || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth <= 1024);
    if (this.layer) {
      this.layer.classList.toggle('is-mobile', isTouchMobile);
      this.layer.classList.toggle('is-pc', !isTouchMobile);
    }
    this.setVisible(isTouchMobile);
    this.setSuperReady(false);

    this.toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      haptic(6);
      this.setVisible(!this.visible);
    });

    this.bindDpad();
    this.bindActionButtons();
    this.bindSystemButtons();

    const modeBtn = document.getElementById('pad-mode-btn');
    if (isTouchMobile && this.dpadZone && modeBtn) {
      this.dpadZone.classList.add('stick-mode');
      modeBtn.textContent = '悬浮摇杆';
    }
    modeBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      const stick = this.dpadZone?.classList.toggle('stick-mode') ?? false;
      modeBtn.textContent = stick ? '悬浮摇杆' : '十字键';
      haptic(8);
    });

    window.addEventListener('blur', () => this.resetAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAll();
    });
  }

  public setSuperReady(ready: boolean): void {
    if (this.superReady === ready && this.sp1Btn) return;
    this.superReady = ready;
    if (!this.sp1Btn) return;
    this.sp1Btn.classList.toggle('super-ready', ready);
    this.sp1Btn.classList.toggle('meter-low', !ready);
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
    this.state.punch = this.state.kick = this.state.sp1 = this.state.sp2 = this.state.roll = false;
    this.state.leftJust = this.state.rightJust = this.state.upJust = this.state.downJust = false;
    this.state.punchJust = this.state.kickJust = this.state.sp1Just = this.state.sp2Just = this.state.rollJust = false;
    this.state.startJust = this.state.targetJust = this.state.backJust = false;
    this.dpadPointerId = null;
    this.activeBtnPointers.clear();
    if (this.dpadThumb) this.dpadThumb.style.transform = 'translate(0px, 0px)';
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
    roll: boolean;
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
      roll: this.state.rollJust,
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
    this.state.rollJust = false;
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
      if (dir.left || dir.right || dir.up || dir.down) haptic(5);
      this.syncDpadVisuals();
    }
  }

  private syncDpadVisuals(): void {
    this.dpadArms.up?.classList.toggle('active', this.state.up);
    this.dpadArms.down?.classList.toggle('active', this.state.down);
    this.dpadArms.left?.classList.toggle('active', this.state.left);
    this.dpadArms.right?.classList.toggle('active', this.state.right);
  }

  /**
   * 极速低延迟 8 向方向键：
   *   - 小死区 (8px)，轻触即响应
   *   - 加宽左右纯水平扇区 (±32°)，大幅减少走位/防御时误跳！
   *   - 实时跟手拇指滑点 + 动态漂移防跑偏（拖动超过最大半径后中心微跟随，搓半圆极其丝滑！）
   */
  private bindDpad(): void {
    const zone = this.dpadZone;
    if (!zone) return;

    const updateFromPoint = (clientX: number, clientY: number) => {
      let dx = clientX - this.dpadOriginX;
      let dy = clientY - this.dpadOriginY;
      const dist = Math.hypot(dx, dy);

      // 拇指超出最大半径时动态微调锚点，反向急停/搓招瞬间跟手！
      const maxR = 46;
      if (dist > maxR) {
        const pull = dist - maxR;
        const ang = Math.atan2(dy, dx);
        this.dpadOriginX += Math.cos(ang) * pull;
        this.dpadOriginY += Math.sin(ang) * pull;
        dx = clientX - this.dpadOriginX;
        dy = clientY - this.dpadOriginY;
      }

      const showR = Math.min(Math.hypot(dx, dy), 26);
      const showAng = Math.atan2(dy, dx);
      if (this.dpadThumb) {
        this.dpadThumb.style.transform = `translate(${(Math.cos(showAng) * showR).toFixed(1)}px, ${(Math.sin(showAng) * showR).toFixed(1)}px)`;
      }

      const d2 = Math.hypot(dx, dy);
      if (d2 < 8) {
        this.setDir({ left: false, right: false, up: false, down: false });
        return;
      }

      // 职业格斗扇区：纯左右 ±32°（防止走位误跳），斜角 32°~60° 同时触发双方向
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      this.setDir({
        right: deg > -58 && deg < 58,
        left: deg > 122 || deg < -122,
        down: deg > 32 && deg < 148,
        up: deg < -32 && deg > -148,
      });
    };

    const end = () => {
      this.dpadPointerId = null;
      if (this.dpadThumb) this.dpadThumb.style.transform = 'translate(0px, 0px)';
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
      // 以控件中心为基准，立即根据首次触碰位置响应方向
      const rect = zone.getBoundingClientRect();
      this.dpadOriginX = rect.left + rect.width / 2;
      this.dpadOriginY = rect.top + rect.height / 2;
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

  /**
   * 零断触动作键：
   *   - 使用 pointerId + setPointerCapture，手指微滑不会误断触发！
   *   - 支持多指同时按（如一边跳一边出拳、连按拳脚）
   */
  private bindActionButtons(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('#btn-zone .act-btn');
    btns.forEach((btn) => {
      const role = btn.dataset.btn as 'punch' | 'kick' | 'sp1' | 'sp2' | 'roll' | undefined;
      if (!role) return;

      const press = (e: PointerEvent) => {
        e.preventDefault();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.activeBtnPointers.set(e.pointerId, btn);
        btn.classList.add('active');
        this.state[role] = true;
        if (role === 'punch') this.state.punchJust = true;
        if (role === 'kick') this.state.kickJust = true;
        if (role === 'sp1') this.state.sp1Just = true;
        if (role === 'sp2') this.state.sp2Just = true;
        if (role === 'roll') this.state.rollJust = true;
        haptic(8);
      };

      const release = (e: PointerEvent) => {
        if (!this.activeBtnPointers.has(e.pointerId)) return;
        this.activeBtnPointers.delete(e.pointerId);
        btn.classList.remove('active');
        this.state[role] = false;
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  private bindSystemButtons(): void {
    const btns = document.querySelectorAll<HTMLButtonElement>('#pad-center-bar .sys-btn');
    btns.forEach((btn) => {
      const role = btn.dataset.sys as 'start' | 'target' | 'back' | undefined;
      if (!role) return;

      const press = (e: PointerEvent) => {
        e.preventDefault();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        btn.classList.add('active');
        if (role === 'start') this.state.startJust = true;
        if (role === 'target') this.state.targetJust = true;
        if (role === 'back') this.state.backJust = true;
        haptic(10);
      };
      const release = () => {
        btn.classList.remove('active');
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });
  }
}

export const touchControls = new TouchController();
