import { onlineManager } from '../net/OnlineManager';
import Phaser from 'phaser';
import { ROSTER, type FighterConfig } from '../data/RosterData';
import { NESInput } from '../input/NESInput';
import { nesAudio } from '../audio/NESAudio';

type FState = 'IDLE' | 'WALK' | 'CROUCH' | 'JUMP' | 'PUNCH' | 'KICK' | 'SPECIAL' | 'HIT' | 'BLOCK' | 'DOWN';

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
  state: FState;
  stateFrame: number;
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

  private keyQuickSp!: Phaser.Input.Keyboard.Key;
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
    const scale = Math.max(WORLD_W / this.stageBg.width, 240 / this.stageBg.height);
    this.stageBg.setScale(scale);

    this.cameras.main.setBounds(0, 0, WORLD_W, 240);
    this.nesInput = new NESInput(this);

    const kb = this.input.keyboard!;
    this.keyQuickSp = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.keyBack = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.keyDebug = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F1);
    this.keyMute = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);

    const c1 = ROSTER[this.p1Idx], c2 = ROSTER[this.p2Idx];
    this.hudGfx = this.add.graphics().setScrollFactor(0).setDepth(50);
    this.add.text(10, 22, c1.name, { fontSize: '8px', color: c1.color, fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 }).setScrollFactor(0).setDepth(51);
    this.add.text(246, 22, c2.name, { fontSize: '8px', color: c2.color, fontFamily: 'Consolas', stroke: '#000', strokeThickness: 2 }).setOrigin(1, 0).setScrollFactor(0).setDepth(51);
    this.add.text(128, 233, 'WASD移动 J拳 K脚 L必杀 M静音 ESC选人 F1帧表', {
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
    this.txtStars.setText(`P1:${'★'.repeat(this.p1Wins)}   CPU:${'★'.repeat(this.p2Wins)}`);
    nesAudio.playSfx('ball');
  }

  private spawnFighter(cfg: FighterConfig, x: number, facing: number): Fighter {
    const texKey = `${cfg.key}_nes`;
    const fc = Math.max(1, this.frameCounts[cfg.key] ?? 1);
    const spr = this.add.sprite(x, FLOOR_Y, texKey, Math.min(fc - 1, cfg.anims.idle[0])).setOrigin(0.5, 1).setDepth(20);
    return {
      cfg, texKey, frameCount: fc, sprite: spr,
      x, y: FLOOR_Y, vx: 0, vy: 0, facing,
      hp: cfg.hp, maxHp: cfg.hp, trailHp: cfg.hp,
      state: 'IDLE', stateFrame: 0, hitUsed: false, hasBall: false, combo: 0, comboTimer: 0,
    };
  }

  update(_time: number, delta: number) {
    if (Phaser.Input.Keyboard.JustDown(this.keyBack)) {
      nesAudio.stopBgm();
      this.scene.start('SelectScene');
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyMute)) {
      nesAudio.muted = !nesAudio.muted;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyDebug)) {
      this.toggleFrameInspector();
    }

    this.acc += Math.min(50, delta);
    while (this.acc >= 1000 / 60) {
      this.step60Hz();
      this.acc -= 1000 / 60;
    }
    this.syncVisuals();
  }

  private step60Hz() {
    // 联机 P2 / 观战：发送 P2 按键并直接同步房主快照
    if (onlineManager.role === 'p2' || onlineManager.role === 'spec') {
      if (onlineManager.role === 'p2') {
        const cmd = this.nesInput.poll(this.p2.facing, this.time.now);
        onlineManager.sendP2Input({
          left: cmd.left,
          right: cmd.right,
          up: cmd.up,
          down: cmd.down,
          punch: cmd.punchJustDown,
          kick: cmd.kickJustDown,
          sp: cmd.spJustDown || cmd.qcbKick,
          dash: cmd.dashForward,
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
        if (snap.ball) {
          if (!this.energyBall) {
            const spr = this.add.circle(snap.ball.x, snap.ball.y, 7, 0xfcee0a).setStrokeStyle(2, 0xff4500).setDepth(24);
            this.energyBall = { spr, x: snap.ball.x, y: snap.ball.y, vy: 0 };
          } else {
            this.energyBall.x = snap.ball.x;
            this.energyBall.y = snap.ball.y;
            this.energyBall.spr.setPosition(snap.ball.x, snap.ball.y);
          }
        } else if (this.energyBall) {
          this.energyBall.spr.destroy();
          this.energyBall = undefined;
        }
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

    // 斯普林特空投能量球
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
    const spTriggered = cmd.qcbKick || cmd.chargeForwardPunch || cmd.chargeDownUpKick || Phaser.Input.Keyboard.JustDown(this.keyQuickSp);

    this.stepFighter(this.p1, this.p2, {
      left: cmd.left, right: cmd.right, up: cmd.up, down: cmd.down,
      punch: cmd.punchJustDown, kick: cmd.kickJustDown, sp: spTriggered, dash: cmd.dashForward,
    });
    const p2Inp = onlineManager.role === 'p1' ? onlineManager.p2Input : this.computeAI(this.p2, this.p1);
    this.stepFighter(this.p2, this.p1, p2Inp);
    this.stepProjectiles();

    if (onlineManager.role === 'p1' && this.roundTimer % 2 === 0) {
      onlineManager.sendSnap({
        p1Idx: this.p1Idx,
        p2Idx: this.p2Idx,
        stageIdx: this.stageIdx,
        p1: {
          x: this.p1.x, y: this.p1.y, facing: this.p1.facing,
          hp: this.p1.hp, maxHp: this.p1.maxHp, trailHp: this.p1.trailHp,
          state: this.p1.state, hasBall: this.p1.hasBall, combo: this.p1.combo,
        },
        p2: {
          x: this.p2.x, y: this.p2.y, facing: this.p2.facing,
          hp: this.p2.hp, maxHp: this.p2.maxHp, trailHp: this.p2.trailHp,
          state: this.p2.state, hasBall: this.p2.hasBall, combo: this.p2.combo,
        },
        timer: this.roundTimer,
        p1Wins: this.p1Wins,
        p2Wins: this.p2Wins,
        roundNum: this.roundNum,
        banner: this.txtBanner.text,
        bannerFrames: this.bannerFrames,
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
    inp: { left: boolean; right: boolean; up: boolean; down: boolean; punch: boolean; kick: boolean; sp: boolean; dash: boolean }
  ) {
    if (f.trailHp > f.hp) f.trailHp = Math.max(f.hp, f.trailHp - 0.5);
    if (f.comboTimer > 0) { f.comboTimer--; if (f.comboTimer === 0) f.combo = 0; }
    if (f.state === 'IDLE' || f.state === 'WALK' || f.state === 'CROUCH') {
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

    const canCancel = (f.state === 'PUNCH' || f.state === 'KICK') && f.hitUsed && inp.sp;
    const locked = ['PUNCH', 'KICK', 'SPECIAL', 'HIT', 'BLOCK', 'DOWN'].includes(f.state);

    if (!locked || canCancel) {
      if (inp.sp) {
        this.castSpecial(f);
      } else if (inp.punch) {
        // 近身按拳触发原版过肩摔投技！
        const holdingDir = inp.left || inp.right;
        if (holdingDir && Math.abs(f.x - opp.x) < 28 && Math.abs(f.y - opp.y) < 16 && opp.state !== 'DOWN') {
          f.state = 'PUNCH'; f.stateFrame = 18; f.hitUsed = true;
          this.applyHit(f, opp, Math.round(15 * f.cfg.dmgScale), true, true);
        } else {
          f.state = 'PUNCH'; f.stateFrame = 13; f.hitUsed = false; f.vx = 0;
          nesAudio.playSfx('whiff');
        }
      } else if (inp.kick) {
        f.state = 'KICK'; f.stateFrame = 18; f.hitUsed = false;
        f.vx = inp.down ? f.facing * 3.6 : f.facing * 0.9; // 下蹲滑铲
        nesAudio.playSfx('whiff');
      } else if (inp.up && f.y >= FLOOR_Y) {
        f.vy = -8.6; f.state = 'JUMP';
      } else if (inp.down && f.y >= FLOOR_Y) {
        f.state = 'CROUCH'; f.vx = 0;
      } else if (inp.dash && f.y >= FLOOR_Y) {
        f.vx = f.facing * (f.cfg.speed * 2.1); f.state = 'WALK';
      } else if (inp.left) {
        f.vx = -f.cfg.speed; if (f.y >= FLOOR_Y) f.state = 'WALK';
      } else if (inp.right) {
        f.vx = f.cfg.speed; if (f.y >= FLOOR_Y) f.state = 'WALK';
      } else {
        f.vx = 0; if (f.y >= FLOOR_Y) f.state = 'IDLE';
      }
    } else {
      f.stateFrame--;
      f.vx *= f.state === 'SPECIAL' ? 0.94 : 0.82;
      if (f.stateFrame <= 0) f.state = f.y < FLOOR_Y ? 'JUMP' : 'IDLE';
    }

    f.x = Phaser.Math.Clamp(f.x + f.vx, 20, WORLD_W - 20);
    f.y += f.vy;
    if (f.y < FLOOR_Y) f.vy += 0.5;
    else { f.y = FLOOR_Y; f.vy = 0; if (f.state === 'JUMP') f.state = 'IDLE'; }

    if (Math.abs(f.x - opp.x) < 20 && Math.abs(f.y - opp.y) < 32) {
      f.x += f.x < opp.x ? -1 : 1;
    }

    if (!f.hitUsed && (f.state === 'PUNCH' || f.state === 'KICK' || f.state === 'SPECIAL')) {
      const range = f.state === 'PUNCH' ? 32 : (f.state === 'KICK' ? 38 : 36);
      const inFront = (f.facing === 1 && opp.x >= f.x && opp.x - f.x < range) || (f.facing === -1 && opp.x <= f.x && f.x - opp.x < range);
      if (inFront && Math.abs(f.y - opp.y) < 34) {
        f.hitUsed = true;
        const base = f.state === 'PUNCH' ? 8 : (f.state === 'KICK' ? 12 : 16);
        this.applyHit(f, opp, Math.round(base * f.cfg.dmgScale), f.state === 'SPECIAL', false);
      }
    }
  }

  private castSpecial(f: Fighter) {
    f.state = 'SPECIAL';
    f.stateFrame = 24;
    f.hitUsed = false;
    nesAudio.playSfx('special');

    if (f.hasBall) {
      f.hasBall = false;
      f.hitUsed = true;
      const ball = this.add.circle(f.x + f.facing * 20, f.y - 24, 10, 0xfcee0a).setStrokeStyle(2, 0xff2a55).setDepth(28);
      this.projectiles.push({ spr: ball, owner: f, vx: f.facing * 5.2, dmg: 28, life: 70, heavy: true });
      return;
    }

    const sp = f.cfg.spType;
    if (sp === 'spin' || sp === 'drill' || sp === 'rocket') {
      f.vx = f.facing * (sp === 'rocket' ? 5.6 : 4.6);
    } else if (sp === 'upper') {
      f.vy = -7.5; f.vx = f.facing * 2.2;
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

  private stepProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.spr.x += p.vx;
      p.life--;
      const target = p.owner === this.p1 ? this.p2 : this.p1;
      if (target.state !== 'DOWN' && Math.abs(p.spr.x - target.x) < 18 && Math.abs(p.spr.y - (target.y - 16)) < 26) {
        this.applyHit(p.owner, target, p.dmg, p.heavy, false);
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

  private applyHit(atk: Fighter, def: Fighter, dmg: number, heavy: boolean, unblockable: boolean) {
    const holdingBack = def === this.p1
      ? (def.facing === 1 ? this.input.keyboard!.addKey('A').isDown : this.input.keyboard!.addKey('D').isDown)
      : Math.random() < 0.28;

    if (!unblockable && (def.state === 'IDLE' || def.state === 'WALK' || def.state === 'CROUCH' || def.state === 'BLOCK') && def.y >= FLOOR_Y && holdingBack) {
      def.hp = Math.max(1, def.hp - Math.max(1, Math.round(dmg * 0.2)));
      def.state = 'BLOCK'; def.stateFrame = 10; def.vx = atk.facing * 2.5;
      this.hitstop = 3;
      nesAudio.playSfx('block');
      return;
    }

    def.hp = Math.max(0, def.hp - dmg);
    def.state = heavy || def.hp <= 0 ? 'DOWN' : 'HIT';
    def.stateFrame = heavy ? 22 : 12;
    def.vx = atk.facing * (heavy ? 5 : 3);
    if (heavy || def.hp <= 0) def.vy = -4.5;

    atk.combo++; atk.comboTimer = 70;
    this.hitstop = heavy ? 6 : 4;
    this.cameras.main.shake(heavy ? 160 : 80, heavy ? 0.015 : 0.007);
    nesAudio.playSfx(def.hp <= 0 ? 'ko' : (heavy ? 'heavy' : 'hit'));

    for (let i = 0; i < 8; i++) {
      const r = this.add.rectangle(def.x, def.y - 24, 3, 3, heavy ? 0xfcee0a : 0xff2a55).setDepth(35);
      const a = Math.random() * Math.PI * 2;
      this.tweens.add({ targets: r, x: def.x + Math.cos(a) * 18, y: def.y - 24 + Math.sin(a) * 18, alpha: 0, duration: 180, onComplete: () => r.destroy() });
    }

    if (def.hp <= 0) {
      this.slowMo = 40;
      this.roundOverTimer = 110;
      this.txtBanner.setText(`K.O.! ${atk.cfg.cnName} 胜出`).setVisible(true);
      this.bannerFrames = 110;
    }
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
    if (dist > 44) {
      if (dx > 0) out.right = true; else out.left = true;
      if (dist > 58 && dist < 135 && this.aiCd === 0 && Math.random() < 0.03) { out.sp = true; this.aiCd = 70; }
    } else if (this.aiCd === 0) {
      const r = Math.random();
      if (r < 0.055) { out.punch = true; this.aiCd = 20; }
      else if (r < 0.1) { out.kick = true; this.aiCd = 28; }
      else if (r < 0.12) { out.sp = true; this.aiCd = 65; }
    }
    return out;
  }

  private syncVisuals() {
    for (const f of [this.p1, this.p2]) {
      f.sprite.setPosition(Math.round(f.x), Math.round(f.y));
      f.sprite.setFlipX(f.facing < 0);
      f.sprite.setTint(f.hasBall ? 0xfef08a : 0xffffff);

      const a = f.cfg.anims;
      const pick = (arr: number[], ms = 180) => Math.min(f.frameCount - 1, arr[Math.floor(this.time.now / ms) % arr.length]);
      let frame = pick(a.idle, 260);
      if (f.state === 'WALK') frame = pick(a.walk, 100);
      else if (f.state === 'CROUCH') frame = pick(a.crouch);
      else if (f.state === 'JUMP') frame = pick(a.jump, 160);
      else if (f.state === 'PUNCH') frame = pick(a.punch, 90);
      else if (f.state === 'KICK') frame = pick(a.kick, 100);
      else if (f.state === 'SPECIAL') frame = pick(a.special, 70);
      else if (f.state === 'BLOCK') frame = pick(a.block);
      else if (f.state === 'HIT') frame = pick(a.hit);
      else if (f.state === 'DOWN') frame = pick(a.down);
      f.sprite.setFrame(frame);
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
