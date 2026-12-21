export interface TouchState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  sp1: boolean;
  sp2: boolean;
  punchJust: boolean;
  kickJust: boolean;
  sp1Just: boolean;
  sp2Just: boolean;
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
    punchJust: false,
    kickJust: false,
    sp1Just: false,
    sp2Just: false,
  };

  private initialized = false;
  private layer: HTMLElement | null = null;
  private joyZone: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;
  private toggleBtn: HTMLElement | null = null;
  private joyPointerId: number | null = null;
  private joyCenterX = 0;
  private joyCenterY = 0;
  private visible = false;

  public init(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.layer = document.getElementById('touch-layer');
    this.joyZone = document.getElementById('joy-zone');
    this.joyKnob = document.getElementById('joy-knob');
    this.toggleBtn = document.getElementById('touch-toggle');

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.setVisible(isTouch);

    this.toggleBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      this.setVisible(!this.visible);
    });

    this.bindJoystick();
    this.bindButtons();
  }

  public setVisible(show: boolean): void {
    this.visible = show;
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
    this.state.punchJust = this.state.kickJust = this.state.sp1Just = this.state.sp2Just = false;
    this.joyPointerId = null;
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
  }

  public consumeJust(): { punch: boolean; kick: boolean; sp1: boolean; sp2: boolean } {
    const res = {
      punch: this.state.punchJust,
      kick: this.state.kickJust,
      sp1: this.state.sp1Just,
      sp2: this.state.sp2Just,
    };
    this.state.punchJust = false;
    this.state.kickJust = false;
    this.state.sp1Just = false;
    this.state.sp2Just = false;
    return res;
  }

  private bindJoystick(): void {
    const zone = this.joyZone;
    if (!zone) return;

    const updateStick = (clientX: number, clientY: number) => {
      const dx = clientX - this.joyCenterX;
      const dy = clientY - this.joyCenterY;
      const maxR = 38;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      const ox = dist > 0 ? Math.cos(angle) * clamped : 0;
      const oy = dist > 0 ? Math.sin(angle) * clamped : 0;
      if (this.joyKnob) {
        this.joyKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      }
      const dead = 12;
      this.state.left = dist > dead && dx < -dead * 0.7;
      this.state.right = dist > dead && dx > dead * 0.7;
      this.state.up = dist > dead && dy < -dead * 0.9;
      this.state.down = dist > dead && dy > dead * 0.85;
    };

    const endStick = () => {
      this.joyPointerId = null;
      this.state.left = this.state.right = this.state.up = this.state.down = false;
      if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
    };

    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      const rect = zone.getBoundingClientRect();
      this.joyCenterX = rect.left + rect.width / 2;
      this.joyCenterY = rect.top + rect.height / 2;
      updateStick(e.clientX, e.clientY);
    });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    zone.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      endStick();
    });
    zone.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      endStick();
    });
  }

  private bindButtons(): void {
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
}

export const touchControls = new TouchController();
