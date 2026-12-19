import Phaser from 'phaser';
import { ROSTER, type FighterConfig } from '../data/RosterData';
import { NESInput } from '../input/NESInput';
import { nesAudio } from '../audio/NESAudio';
import { onlineManager } from '../net/OnlineManager';

type FState =
  | 'IDLE' | 'WALK' | 'RUN' | 'CROUCH' | 'JUMP'
  | 'PUNCH_FAR' | 'PUNCH_CLOSE' | 'KICK_FAR' | 'KICK_CLOSE'
  | 'CROUCH_PUNCH' | 'CROUCH_KICK' | 'JUMP_ATK' | 'SPECIAL'
  | 'BLOCK' | 'CROUCH_BLOCK' | 'HIT' | 'DIZZY' | 'DOWN';

type HitLevel = 'HIGH' | 'MID' | 'LOW';

interface Fighter {
  cfg: FighterConfig;
  texKey: string;
  frameCount: number;
  sprite: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  maxHp: number;
  trailHp: number;
  stun: number;
  state: FState;
  stateFrame: number;
  stateTotal: number;
  hitUsed: boolean;
  hasBall: boolean;
  combo: number;
  comboTimer: number;
}

const WORLD_W = 320;
const FLOOR_Y = 216;

export class FightScene extends Phaser.Scene {
  private p1Idx = 0;
  private p2Idx = 6;
  private stageIdx = 0;
  private stageCount = 1;
  private frameCounts: Record<string, number> = {};

  private p1!: Fighter;
  private p2!: Fighter;
  private nesInput!: NESInput;

  private stageBg!: Phaser.GameObjects.Image;
  private hudGfx!: Phaser.GameObjects.Graphics;
  private txtTimer!: Phaser.GameObjects.Text;
  private txtBanner!: Phaser.GameObjects.Text;
  private txtCombo!: Phaser.GameObjects.Text;
  private txtStars!: Phaser.GameObjects.Text;

  private keyBack!: Phaser.Input.Keyboard.Key;
  private keyDebug!: Phaser.Input.Keyboard.Key;
  private keyMute!: Phaser.Input.Keyboard.Key;
  private debugGroup?: Phaser.GameObjects.Container;

  private splinterSpr?: Phaser.GameObjects.Sprite;
  private projectiles: { spr: Phaser.GameObjects.Arc | Phaser.GameObjects.Image; owner: Fighter; vx: number; dmg: number; life: number; heavy: boolean }[] = [];
  private energyBall?: { spr: Phaser.GameObjects.Arc; x: number; y: number; vy: number };
  private ballTimer = 60 * 11;

  private roundNum = 1;
  private p1Wins = 0;
  private p2Wins = 0;
  private roundOverTimer = 0;
  private hitstop = 0;
  private slowMo = 0;
  private roundTimer = 99 * 60;
  private aiCd = 0;
  private bannerFrames = 85;
  private acc = 0;

  constructor() {
    super('FightScene');
  }

  init(data: { p1Idx?: number; p2Idx?: number; stageIdx?: number; stageCount?: number; frameCounts?: Record<string, number> }) {
    this.p1Idx = data.p1Idx ?? 0;
    this.p2Idx = data.p2Idx ?? 6;
    this.stageIdx = data.stageIdx ?? 0;
    this.stageCount = data.stageCount ?? 1;
    this.frameCounts = data.frameCounts ?? {};
    this.roundNum = 1;
    this.p1Wins = 0;
    this.p2Wins = 0;
  }

  create() {
    this.stageBg = this.add.image(160, 120, 'stages_nes', this.stageIdx % Math.max(1, this.stageCount)).setDepth(0);
    this.stageBg.setScale(Math.max(WORLD_W / this.stageBg.width, 240 / this.stageBg.height));

    this.cameras.main.setBounds(0, 0, WORLD_W, 240);
    this.nesInput = new NESInput(this);

    const kb = this.input.keyboard!;
    this.keyBack = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.keyDebug = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F1);
    this.keyMute = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);

    const c1 = ROSTER[this.p1Idx], c2 = ROSTER[this.p2Idx];
    this.hudGfx = this.add.graphics().setScrollFactor(0).setDepth(50);
    this.add.text(10, 22, c1.name, { fontSize: '8px', color: c1.color, fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 }).setScrollFactor(0).setDepth(51);
    this.add.text(246, 22, c2.name, { fontSize: '8px', color: c2.color, fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 }).setOrigin(1, 0).setScrollFactor(0).setDepth(51);
    this.add.text(128, 233, 'WASD移动(双击前跑) J拳 K脚 L必杀 ESC选人', {
      fontSize: '7px', color: '#ffffff', fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(51);

    this.txtTimer = this.add.text(128, 14, '99', { fontSize: '12px', color: '#fcee0a', fontStyle: 'bold', fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(51);
    this.txtStars = this.add.text(128, 28, '', { fontSize: '8px', color: '#fcee0a', fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 })
      .setOrigin(0.5).setScrollFactor(0).setDepth(51);
    this.txtCombo = this.add.text(12, 38, '', { fontSize: '10px', color: '#fcee0a', fontStyle: 'bold', fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 })
      .setScrollFactor(0).setDepth(51);
    this.txtBanner = this.add.text(128, 108, '', {
      fontSize: '14px', color: '#fcee0a', fontStyle: 'bold', stroke: '#000000', strokeThickness: 3, fontFamily: 'Consolas',
    }).setOrigin(0.5).setScrollFactor(0).setDepth(60);

    this.startRound();
  }

  private startRound() {
    this.p1?.sprite.destroy();
    this.p2?.sprite.destroy();
    this.projectiles.forEach((p) => p.spr.destroy());
    this.projectiles = [];
    this.energyBall?.spr.destroy();
    this.energyBall = undefined;

    this.p1 = this.spawnFighter(ROSTER[this.p1Idx], 90, 1);
    this.p2 = this.spawnFighter(ROSTER[this.p2Idx], 230, -1);

    this.roundTimer = 99 * 60;
    this.ballTimer = 60 * 11;
    this.roundOverTimer = 0;
    this.hitstop = 0;
    this.slowMo = 0;
    this.txtBanner.setText(`ROUND ${this.roundNum} - FIGHT!`).setVisible(true);
    this.bannerFrames = 80;
    this.txtStars.setText(`P1:${'★'.repeat(this.p1Wins)}   P2:${'★'.repeat(this.p2Wins)}`);
    nesAudio.playSfx('ball');
  }

  private spawnFighter(cfg: FighterConfig, x: number, facing: number): Fighter {
    const texKey = `${cfg.key}_nes`;
    const fc = Math.max(1, this.frameCounts[cfg.key] ?? 1);
    const spr = this.add.sprite(x, FLOOR_Y, texKey, Math.min(fc - 1, cfg.anims.idle[0])).setOrigin(0.5, 1).setDepth(20);
    return {
      cfg, texKey, frameCount: fc, sprite: spr,
      x, y: FLOOR_Y, vx: 0, vy: 0, facing,
      hp: cfg.hp, maxHp: cfg.hp, trailHp: cfg.hp, stun: 0,
      state: 'IDLE', stateFrame: 0, stateTotal: 1, hitUsed: false, hasBall: false, combo: 0, comboTimer: 0,
    };
  }

  private setState(f: Fighter, st: FState, duration = 1) {
    f.state = st;
    f.stateFrame = duration;
    f.stateTotal = Math.max(1, duration);
    f.hitUsed = false;
  }

  update(_time: number, delta: number) {
    if (Phaser.Input.Keyboard.JustDown(this.keyBack)) {
      nesAudio.stopBgm();
      this.scene.start('SelectScene');
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyMute)) nesAudio.muted = !nesAudio.muted;
    if (Phaser.Input.Keyboard.JustDown(this.keyDebug)) this.toggleFrameInspector();

    this.acc += Math.min(50, delta);
    while (this.acc >= 1000 / 60) {
      this.step60Hz();
      this.acc -= 1000 / 60;
    }
    this.syncVisuals();
  }

  private step60Hz() {
    // 联机 P2 / 观战模式
    if (onlineManager.role === 'p2' || onlineManager.role === 'spec') {
      if (onlineManager.role === 'p2') {
        const cmd = this.nesInput.poll(this.p2.facing, this.time.now);
        onlineManager.sendP2Input({
          left: cmd.left, right: cmd.right, up: cmd.up, down: cmd.down,
          punch: cmd.punchJustDown, kick: cmd.kickJustDown,
          sp: cmd.spJustDown || cmd.qcbKick, dash: cmd.dashForward,
        });
      }
      const snap = onlineManager.latestSnap;
      if (snap) {
        Object.assign(this.p1, snap.p1);
        Object.assign(this.p2, snap.p2);
        this.roundTimer = snap.timer;
        this.txtTimer.setText(String(Math.ceil(this.roundTimer / 60)).padStart(2, '0'));
        this.txtStars.setText(`P1:${'★'.repeat(snap.p1Wins)}   P2:${'★'.repeat(snap.p2Wins)}`);
        this.txtBanner.setText(snap.banner).setVisible(snap.bannerFrames > 0);
      }
      return;
    }

    if (this.hitstop > 0) { this.hitstop--; return; }
    if (this.slowMo > 0) { this.slowMo--; if (this.slowMo % 2 === 0) return; }
    if (this.bannerFrames > 0) {
      this.bannerFrames--;
      this.txtBanner.setVisible(this.bannerFrames > 0);
    }

    if (this.roundOverTimer > 0) {
      this.roundOverTimer--;
      if (this.roundOverTimer === 0) {
        if (this.p1.hp >= this.p2.hp) this.p1Wins++; else this.p2Wins++;
        if (this.p1Wins >= 2 || this.p2Wins >= 2) {
          nesAudio.stopBgm();
          this.scene.start('SelectScene');
        } else {
          this.roundNum++;
          this.startRound();
        }
      }
      return;
    }

    this.roundTimer = Math.max(0, this.roundTimer - 1);
    this.txtTimer.setText(String(Math.ceil(this.roundTimer / 60)).padStart(2, '0'));
    if (this.roundTimer === 0) {
      this.txtBanner.setText('TIME OVER!').setVisible(true);
      this.bannerFrames = 90;
      this.roundOverTimer = 95;
      return;
    }

    if (!this.energyBall && !this.p1.hasBall && !this.p2.hasBall) {
      this.ballTimer--;
      if (this.ballTimer <= 0) {
        this.spawnSplinterDrop(70 + Math.random() * (WORLD_W - 140));
        this.ballTimer = 60 * 16;
      }
    } else if (this.energyBall && this.energyBall.y < FLOOR_Y - 8) {
      this.energyBall.y = Math.min(FLOOR_Y - 8, this.energyBall.y + this.energyBall.vy);
      this.energyBall.spr.setPosition(this.energyBall.x, this.energyBall.y);
    }

    const cmd = this.nesInput.poll(this.p1.facing, this.time.now);
    const spTriggered = cmd.qcbKick || cmd.chargeForwardPunch || cmd.chargeDownUpKick || cmd.spJustDown;
    const p1Inp = { left: cmd.left, right: cmd.right, up: cmd.up, down: cmd.down, punch: cmd.punchJustDown, kick: cmd.kickJustDown, sp: spTriggered, dash: cmd.dashForward };
    const p2Inp = onlineManager.role === 'p1' ? onlineManager.p2Input : this.computeAI(this.p2, this.p1);

    this.stepFighter(this.p1, this.p2, p1Inp, p2Inp);
    this.stepFighter(this.p2, this.p1, p2Inp, p1Inp);
    this.stepProjectiles(p1Inp, p2Inp);

    if (onlineManager.role === 'p1' && this.roundTimer % 2 === 0) {
      onlineManager.sendSnap({
        p1Idx: this.p1Idx, p2Idx: this.p2Idx, stageIdx: this.stageIdx,
        p1: { x: this.p1.x, y: this.p1.y, facing: this.p1.facing, hp: this.p1.hp, maxHp: this.p1.maxHp, trailHp: this.p1.trailHp, state: this.p1.state, hasBall: this.p1.hasBall, combo: this.p1.combo },
        p2: { x: this.p2.x, y: this.p2.y, facing: this.p2.facing, hp: this.p2.hp, maxHp: this.p2.maxHp, trailHp: this.p2.trailHp, state: this.p2.state, hasBall: this.p2.hasBall, combo: this.p2.combo },
        timer: this.roundTimer, p1Wins: this.p1Wins, p2Wins: this.p2Wins, roundNum: this.roundNum,
        banner: this.txtBanner.text, bannerFrames: this.bannerFrames,
        ball: this.energyBall ? { x: this.energyBall.x, y: this.energyBall.y } : null,
      });
    }
  }

  private spawnSplinterDrop(dropX: number) {
    this.splinterSpr?.destroy();
    this.splinterSpr = this.add.sprite(-20, 48, 'splinter_nes', 0).setDepth(30);
    this.tweens.add({
      targets: this.splinterSpr, x: WORLD_W + 30, duration: 2400,
      onComplete: () => { this.splinterSpr?.destroy(); this.splinterSpr = undefined; },
    });
    this.time.delayedCall(900, () => {
      if (!this.scene.isActive() || this.energyBall) return;
      const spr = this.add.circle(dropX, 52, 7, 0xfcee0a).setStrokeStyle(2, 0xff4500).setDepth(24);
      this.energyBall = { spr, x: dropX, y: 52, vy: 1.6 };
      this.txtBanner.setText('SPLINTER DROP!').setVisible(true);
      this.bannerFrames = 60;
      nesAudio.playSfx('ball');
    });
  }

  private stepFighter(
    f: Fighter,
    opp: Fighter,
    inp: { left: boolean; right: boolean; up: boolean; down: boolean; punch: boolean; kick: boolean; sp: boolean; dash: boolean },
    oppInp: { left: boolean; right: boolean; down: boolean }
  ) {
    if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 0.5);
    if (f.comboTimer > 0) { f.comboTimer--; if (f.comboTimer === 0) f.combo = 0; }
    if (f.stun > 0 && f.state !== 'DIZZY') f.stun = Math.max(0, f.stun - 0.12);

    const grounded = f.y >= FLOOR_Y;
    if (grounded && (f.state === 'IDLE' || f.state === 'WALK' || f.state === 'RUN' || f.state === 'CROUCH')) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (this.energyBall && this.energyBall.y >= FLOOR_Y - 12 && Math.abs(f.x - this.energyBall.x) < 22 && Math.abs(f.y - FLOOR_Y) < 15) {
      f.hasBall = true;
      this.energyBall.spr.destroy();
      this.energyBall = undefined;
      this.txtBanner.setText(`${f.cfg.cnName} 超必杀就绪!`).setVisible(true);
      this.bannerFrames = 55;
      nesAudio.playSfx('ball');
    }

    const isAttacking = ['PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE', 'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK', 'SPECIAL'].includes(f.state);
    const locked = isAttacking || ['HIT', 'BLOCK', 'CROUCH_BLOCK', 'DIZZY', 'DOWN'].includes(f.state);
    const canCancel = isAttacking && f.state !== 'SPECIAL' && f.hitUsed && inp.sp;

    if (!locked || canCancel) {
      const dist = Math.abs(f.x - opp.x);
      const forwardHeld = (f.facing === 1 && inp.right) || (f.facing === -1 && inp.left);

      if (!grounded) {
        // 空中跳攻（原版高段压制）
        if (inp.punch || inp.kick) {
          this.setState(f, 'JUMP_ATK', 18);
          nesAudio.playSfx('whiff');
        }
      } else if (inp.sp) {
        this.castSpecial(f);
      } else if (inp.punch) {
        if (inp.down) {
          this.setState(f, 'CROUCH_PUNCH', 13); f.vx = 0;
        } else if (forwardHeld && dist < 28 && opp.state !== 'DOWN') {
          // 近身前+拳：过肩摔投技（不可防御）
          this.setState(f, 'PUNCH_CLOSE', 18); f.hitUsed = true;
          this.applyHit(f, opp, oppInp, Math.round(16 * f.cfg.dmgScale), 'MID', true, true);
        } else {
          this.setState(f, dist < 34 ? 'PUNCH_CLOSE' : 'PUNCH_FAR', 14); f.vx = 0;
        }
        nesAudio.playSfx('whiff');
      } else if (inp.kick) {
        if (inp.down) {
          // 下段扫堂腿（必须蹲防，命中倒地）
          this.setState(f, 'CROUCH_KICK', 20); f.vx = f.facing * 2.8;
        } else {
          this.setState(f, dist < 34 ? 'KICK_CLOSE' : 'KICK_FAR', 17); f.vx = f.facing * 0.6;
        }
        nesAudio.playSfx('whiff');
      } else if (inp.up) {
        f.vy = -8.8;
        f.vx = inp.left ? -f.cfg.speed * 1.15 : (inp.right ? f.cfg.speed * 1.15 : 0);
        this.setState(f, 'JUMP', 1);
      } else if (inp.down) {
        f.state = 'CROUCH'; f.vx = 0;
      } else if (inp.dash || (f.state === 'RUN' && forwardHeld)) {
        // 双击前冲刺奔跑
        f.state = 'RUN'; f.vx = f.facing * f.cfg.runSpeed;
      } else if (inp.left) {
        f.state = 'WALK'; f.vx = -f.cfg.speed;
      } else if (inp.right) {
        f.state = 'WALK'; f.vx = f.cfg.speed;
      } else {
        f.state = 'IDLE'; f.vx = 0;
      }
    } else {
      f.stateFrame--;
      if (grounded) f.vx *= f.state === 'SPECIAL' ? 0.93 : 0.82;
      if (f.stateFrame <= 0) {
        if (f.state === 'DIZZY') f.stun = 0;
        f.state = f.y < FLOOR_Y ? 'JUMP' : 'IDLE';
      }
    }

    f.x = Phaser.Math.Clamp(f.x + f.vx, 20, WORLD_W - 20);
    f.y += f.vy;
    if (f.y < FLOOR_Y) f.vy += 0.48;
    else {
      f.y = FLOOR_Y; f.vy = 0;
      if (f.state === 'JUMP' || f.state === 'JUMP_ATK') f.state = 'IDLE';
    }

    if (Math.abs(f.x - opp.x) < 20 && Math.abs(f.y - opp.y) < 32) {
      f.x += f.x < opp.x ? -1 : 1;
    }

    // 攻击判定窗口（前摇结束后的 Active 帧才生效）
    const elapsed = f.stateTotal - f.stateFrame;
    if (!f.hitUsed && isAttacking && elapsed >= 3 && elapsed <= f.stateTotal - 3) {
      const range = f.state.includes('KICK') ? 40 : (f.state === 'SPECIAL' ? 38 : 33);
      const inFront = (f.facing === 1 && opp.x >= f.x - 4 && opp.x - f.x < range) || (f.facing === -1 && opp.x <= f.x + 4 && f.x - opp.x < range);
      if (inFront && Math.abs(f.y - opp.y) < 36 && opp.state !== 'DOWN') {
        f.hitUsed = true;
        const level: HitLevel = f.state === 'CROUCH_KICK' ? 'LOW' : (f.state === 'JUMP_ATK' ? 'HIGH' : 'MID');
        const heavy = f.state === 'CROUCH_KICK' || f.state === 'SPECIAL';
        const base = f.state === 'SPECIAL' ? 16 : (f.state.includes('KICK') ? 11 : 8);
        this.applyHit(f, opp, oppInp, Math.round(base * f.cfg.dmgScale), level, heavy, false);
      }
    }
  }

  private castSpecial(f: Fighter) {
    this.setState(f, 'SPECIAL', 24);
    nesAudio.playSfx('special');

    if (f.hasBall) {
      f.hasBall = false; f.hitUsed = true;
      const ball = this.add.circle(f.x + f.facing * 20, f.y - 24, 10, 0xfcee0a).setStrokeStyle(2, 0xff2a55).setDepth(28);
      this.projectiles.push({ spr: ball, owner: f, vx: f.facing * 5.2, dmg: 28, life: 70, heavy: true });
      return;
    }

    const sp = f.cfg.spType;
    if (sp === 'spin' || sp === 'drill' || sp === 'rocket') {
      f.vx = f.facing * (sp === 'rocket' ? 5.6 : 4.5);
    } else if (sp === 'upper') {
      f.vy = -7.5; f.vx = f.facing * 2.0;
    } else if (sp === 'wave' || sp === 'fire') {
      f.hitUsed = true;
      const col = sp === 'fire' ? 0xff4500 : 0x38bdf8;
      const proj = this.add.circle(f.x + f.facing * 22, f.y - 24, sp === 'fire' ? 9 : 7, col).setStrokeStyle(2, 0xffffff).setDepth(26);
      this.projectiles.push({ spr: proj, owner: f, vx: f.facing * 4.2, dmg: Math.round(14 * f.cfg.dmgScale), life: 60, heavy: true });
    } else if (sp === 'ice') {
      f.hitUsed = true;
      for (let i = 1; i <= 4; i++) {
        this.time.delayedCall(i * 95, () => {
          if (!this.scene.isActive()) return;
          const sx = Phaser.Math.Clamp(f.x + f.facing * (i * 26), 16, WORLD_W - 16);
          const spr = this.add.image(sx, FLOOR_Y, 'ice_spike').setOrigin(0.5, 1).setScale(0.8).setDepth(25);
          this.projectiles.push({ spr, owner: f, vx: 0, dmg: 14, life: 16, heavy: true });
        });
      }
    }
  }

  private stepProjectiles(p1Inp: { left: boolean; right: boolean; down: boolean }, p2Inp: { left: boolean; right: boolean; down: boolean }) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.spr.x += p.vx;
      p.life--;
      const target = p.owner === this.p1 ? this.p2 : this.p1;
      const targetInp = target === this.p1 ? p1Inp : p2Inp;
      if (target.state !== 'DOWN' && Math.abs(p.spr.x - target.x) < 18 && Math.abs(p.spr.y - (target.y - 16)) < 26) {
        this.applyHit(p.owner, target, targetInp, p.dmg, 'MID', p.heavy, false);
        p.spr.destroy();
        this.projectiles.splice(i, 1);
        continue;
      }
      if (p.life <= 0 || p.spr.x < -20 || p.spr.x > WORLD_W + 20) {
        p.spr.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private applyHit(
    atk: Fighter,
    def: Fighter,
    defInp: { left: boolean; right: boolean; down: boolean },
    dmg: number,
    level: HitLevel,
    heavy: boolean,
    unblockable: boolean
  ) {
    const holdingBack = def.facing === 1 ? defInp.left : defInp.right;
    const canGuard = !unblockable && def.y >= FLOOR_Y && ['IDLE', 'WALK', 'CROUCH', 'BLOCK', 'CROUCH_BLOCK'].includes(def.state);
    const blocked = canGuard && holdingBack && (
      (level === 'MID') ||
      (level === 'LOW' && defInp.down) ||
      (level === 'HIGH' && !defInp.down)
    );

    if (blocked) {
      def.hp = Math.max(1, def.hp - Math.max(1, Math.round(dmg * 0.18)));
      this.setState(def, defInp.down ? 'CROUCH_BLOCK' : 'BLOCK', 11);
      def.vx = atk.facing * 2.4;
      this.hitstop = 3;
      nesAudio.playSfx('block');
      return;
    }

    def.hp = Math.max(0, def.hp - dmg);
    def.stun += heavy ? 32 : 18;
    atk.combo++; atk.comboTimer = 70;

    if (def.hp <= 0) {
      this.setState(def, 'DOWN', 99);
      def.vx = atk.facing * 4.5; def.vy = -5.2;
      this.slowMo = 40;
      this.roundOverTimer = 110;
      this.txtBanner.setText(`K.O.! ${atk.cfg.cnName} 胜出`).setVisible(true);
      this.bannerFrames = 110;
      nesAudio.playSfx('ko');
    } else if (def.stun >= 100 && def.state !== 'DIZZY') {
      // 原版连击眩晕（Dizzy）
      this.setState(def, 'DIZZY', 95);
      def.vx = atk.facing * 2.2;
      this.txtBanner.setText('DIZZY!').setVisible(true);
      this.bannerFrames = 55;
      nesAudio.playSfx('heavy');
    } else {
      this.setState(def, heavy ? 'DOWN' : 'HIT', heavy ? 24 : 13);
      def.vx = atk.facing * (heavy ? 4.6 : 2.8);
      if (heavy) def.vy = -4.2;
      nesAudio.playSfx(heavy ? 'heavy' : 'hit');
    }

    this.hitstop = heavy ? 6 : 4;
    this.cameras.main.shake(heavy ? 150 : 75, heavy ? 0.014 : 0.006);
  }

  private computeAI(ai: Fighter, target: Fighter) {
    const out = { left: false, right: false, up: false, down: false, punch: false, kick: false, sp: false, dash: false };
    if (this.aiCd > 0) this.aiCd--;
    if (this.energyBall && this.energyBall.y >= FLOOR_Y - 20) {
      if (this.energyBall.x < ai.x - 10) out.left = true;
      else if (this.energyBall.x > ai.x + 10) out.right = true;
      return out;
    }
    const dx = target.x - ai.x, dist = Math.abs(dx);
    if (dist > 42) {
      if (dx > 0) out.right = true; else out.left = true;
      if (dist > 60 && dist < 135 && this.aiCd === 0 && Math.random() < 0.025) { out.sp = true; this.aiCd = 70; }
    } else if (this.aiCd === 0) {
      const r = Math.random();
      if (r < 0.05) { out.punch = true; this.aiCd = 20; }
      else if (r < 0.09) { out.kick = true; out.down = Math.random() < 0.35; this.aiCd = 28; }
      else if (r < 0.11) { out.sp = true; this.aiCd = 65; }
    }
    return out;
  }

  private syncVisuals() {
    for (const f of [this.p1, this.p2]) {
      f.sprite.setPosition(Math.round(f.x), Math.round(f.y));
      f.sprite.setFlipX(f.facing < 0);
      f.sprite.setTint(f.state === 'DIZZY' ? 0xfef08a : (f.hasBall ? 0x99f6e4 : 0xffffff));

      const a = f.cfg.anims;
      const map: Record<FState, number[]> = {
        IDLE: a.idle, WALK: a.walk, RUN: a.run, CROUCH: a.crouch, JUMP: a.jump,
        PUNCH_FAR: a.punchFar, PUNCH_CLOSE: a.punchClose, KICK_FAR: a.kickFar, KICK_CLOSE: a.kickClose,
        CROUCH_PUNCH: a.crouchPunch, CROUCH_KICK: a.crouchKick, JUMP_ATK: a.jumpAttack,
        SPECIAL: a.special, BLOCK: a.block, CROUCH_BLOCK: a.crouchBlock,
        HIT: a.hit, DIZZY: a.dizzy, DOWN: a.down,
      };
      const arr = map[f.state] ?? a.idle;
      let idx = 0;
      if (['IDLE', 'WALK', 'RUN', 'DIZZY', 'JUMP'].includes(f.state)) {
        const ms = f.state === 'RUN' ? 75 : (f.state === 'WALK' ? 115 : 220);
        idx = Math.floor(this.time.now / ms) % arr.length;
      } else {
        // 攻击/受击动作按进度依次播放 前摇 -> 判定 -> 收招
        const progress = 1 - f.stateFrame / f.stateTotal;
        idx = Math.min(arr.length - 1, Math.floor(progress * arr.length));
      }
      f.sprite.setFrame(Math.min(f.frameCount - 1, arr[idx]));
    }

    const midX = (this.p1.x + this.p2.x) / 2;
    this.cameras.main.scrollX = Phaser.Math.Linear(this.cameras.main.scrollX, Phaser.Math.Clamp(midX - 128, 0, WORLD_W - 256), 0.14);

    const g = this.hudGfx;
    g.clear();
    const bw = 96, bh = 8, y = 10;
    g.fillStyle(0x220a10).fillRect(10, y, bw, bh);
    g.fillStyle(0xfcee0a).fillRect(10 + bw * (1 - this.p1.trailHp / this.p1.maxHp), y, bw * (this.p1.trailHp / this.p1.maxHp), bh);
    g.fillStyle(0x00ff9d).fillRect(10 + bw * (1 - this.p1.hp / this.p1.maxHp), y, bw * (this.p1.hp / this.p1.maxHp), bh);
    g.lineStyle(1, 0xffffff).strokeRect(10, y, bw, bh);

    g.fillStyle(0x220a10).fillRect(246 - bw, y, bw, bh);
    g.fillStyle(0xfcee0a).fillRect(246 - bw, y, bw * (this.p2.trailHp / this.p2.maxHp), bh);
    g.fillStyle(0xff2a55).fillRect(246 - bw, y, bw * (this.p2.hp / this.p2.maxHp), bh);
    g.lineStyle(1, 0xffffff).strokeRect(246 - bw, y, bw, bh);

    this.txtCombo.setText(this.p1.combo >= 2 ? `${this.p1.combo} HITS!` : '');
  }

  private toggleFrameInspector() {
    if (this.debugGroup) { this.debugGroup.destroy(); this.debugGroup = undefined; return; }
    const c = this.add.container(0, 0).setScrollFactor(0).setDepth(100);
    c.add(this.add.rectangle(128, 120, 250, 210, 0x050814, 0.92).setStrokeStyle(1, 0x00f3ff));
    const maxShow = Math.min(this.p1.frameCount, 30);
    for (let i = 0; i < maxShow; i++) {
      const sx = 24 + (i % 6) * 40, sy = 56 + Math.floor(i / 6) * 38;
      c.add(this.add.image(sx, sy, this.p1.texKey, i).setOrigin(0.5, 1).setScale(0.65));
      c.add(this.add.text(sx, sy + 2, String(i), { fontSize: '7px', color: '#fcee0a', fontFamily: 'Consolas' }).setOrigin(0.5, 0));
    }
    this.debugGroup = c;
  }
}