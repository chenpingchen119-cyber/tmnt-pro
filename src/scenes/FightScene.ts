import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { touchControls } from '../ui/TouchControls';
import { GAME_REGISTRY } from './BootScene';
import type { FighterConfig, FightInitData, FState, SkillDef } from '../types';
import { getAnimDurationSec, resolveAnimKey } from '../utils/SpriteLoader';

const STAGE_W = 426;
const STAGE_H = 240;
const FLOOR_Y = 208;
const LEFT_WALL = 22;
const RIGHT_WALL = 404;
const GRAVITY = 680;
const ROUND_TIME = 99;

interface FighterRuntime {
  id: 1 | 2;
  cfg: FighterConfig;
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  trailHp: number;
  meter: number;
  roundsWon: number;
  state: FState;
  stateTimer: number;
  stateTotal: number;
  hitDone: boolean;
  invulnTimer: number;
  combo: number;
  comboTimer: number;
  activeSkill: SkillDef | null;
  flashTimer: number;
  dashLastTap: number;
  dashLastDir: -1 | 0 | 1;
  wasHoldingFwd: boolean;
  isRunning: boolean;
  dizzyMeter: number;
  aiTimer: number;
  aiPlan: 'approach' | 'retreat' | 'idle' | 'guard';
  lastPlayedState: FState | null;
  dustCooldown: number;
}

interface ProjectileRuntime {
  owner: 1 | 2;
  obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Arc;
  x: number;
  y: number;
  vx: number;
  dmg: number;
  radius: number;
  life: number;
  color: number;
}

interface InputSnap {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punchJust: boolean;
  kickJust: boolean;
  sp1Just: boolean;
  sp2Just: boolean;
}

export class FightScene extends Phaser.Scene {
  private initData!: FightInitData;
  private p1!: FighterRuntime;
  private p2!: FighterRuntime;
  private projectiles: ProjectileRuntime[] = [];
  private hitstopTimer = 0;
  private roundTimer = ROUND_TIME;
  private roundNum = 1;
  private phase: 'INTRO' | 'FIGHT' | 'KO' | 'MATCH_END' = 'INTRO';
  private phaseTimer = 0;

  private p1HpBar!: Phaser.GameObjects.Rectangle;
  private p1TrailBar!: Phaser.GameObjects.Rectangle;
  private p2HpBar!: Phaser.GameObjects.Rectangle;
  private p2TrailBar!: Phaser.GameObjects.Rectangle;
  private p1MeterBar!: Phaser.GameObjects.Rectangle;
  private p2MeterBar!: Phaser.GameObjects.Rectangle;
  private p1Pips: Phaser.GameObjects.Arc[] = [];
  private p2Pips: Phaser.GameObjects.Arc[] = [];
  private timerTxt!: Phaser.GameObjects.Text;
  private bannerTxt!: Phaser.GameObjects.Text;
  private combo1Txt!: Phaser.GameObjects.Text;
  private combo2Txt!: Phaser.GameObjects.Text;
  private backBtn!: Phaser.GameObjects.Text;

  private p1Keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private p2Keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private escKey!: Phaser.Input.Keyboard.Key;

  constructor() {
    super('FightScene');
  }

  init(data: FightInitData): void {
    this.initData = data;
  }

  create(): void {
    this.projectiles = [];
    this.hitstopTimer = 0;
    this.roundNum = 1;
    this.roundTimer = ROUND_TIME;
    this.phase = 'INTRO';
    this.phaseTimer = 1.25;

    this.drawStage();

    const roster: FighterConfig[] = this.registry.get(GAME_REGISTRY.ROSTER) ?? [];
    const c1 = roster.find((r) => r.key === this.initData.p1Key) ?? roster[0];
    const c2 = roster.find((r) => r.key === this.initData.p2Key) ?? roster[Math.min(1, roster.length - 1)];

    this.p1 = this.spawnFighter(1, c1, 118, 1);
    this.p2 = this.spawnFighter(2, c2, 308, -1);

    this.buildHud();
    this.bindKeyboard();

    this.showBanner(`ROUND ${this.roundNum}`, '#ffd166');
    sfx.roundStart();
  }

  private drawStage(): void {
    const stKey = this.initData.stageKey;
    if (stKey && this.textures.exists(stKey)) {
      const bg = this.add.image(STAGE_W / 2, STAGE_H / 2, stKey);
      const scaleX = STAGE_W / bg.width;
      const scaleY = STAGE_H / bg.height;
      const sc = Math.max(scaleX, scaleY);
      bg.setScale(sc).setDepth(0);
    } else {
      // 复古霓虹道场兜底背景
      const g = this.add.graphics().setDepth(0);
      g.fillGradientStyle(0x0f172a, 0x0f172a, 0x3b1d5e, 0x3b1d5e, 1);
      g.fillRect(0, 0, STAGE_W, FLOOR_Y - 12);
      g.fillStyle(0x1f2937, 1);
      g.fillRect(0, FLOOR_Y - 12, STAGE_W, STAGE_H - FLOOR_Y + 12);
      g.lineStyle(1, 0x475569, 0.65);
      for (let x = 0; x < STAGE_W; x += 28) g.lineBetween(x, FLOOR_Y - 12, x, STAGE_H);
      g.lineBetween(0, FLOOR_Y, STAGE_W, FLOOR_Y);
    }
    // 顶部暗角提升血条对比度
    this.add.rectangle(STAGE_W / 2, 20, STAGE_W, 40, 0x000000, 0.34).setDepth(1);
    this.add.rectangle(STAGE_W / 2, FLOOR_Y + 18, STAGE_W, 38, 0x000000, 0.16).setDepth(1);
  }

  private spawnFighter(id: 1 | 2, cfg: FighterConfig, x: number, facing: 1 | -1): FighterRuntime {
    const shadow = this.add.ellipse(x, FLOOR_Y - 1, 30, 7, 0x000000, 0.42).setDepth(8);
    const idleKey = resolveAnimKey(cfg, 'IDLE');
    const idleFrame = this.anims.get(idleKey)?.frames?.[0]?.textureFrame;
    const sprite = this.add.sprite(x, FLOOR_Y, cfg.key, idleFrame !== undefined ? String(idleFrame) : '0').setOrigin(0.5, 1).setDepth(id === 1 ? 12 : 11);
    sprite.setScale(cfg.scale);
    sprite.setFlipX(facing === -1);
    sprite.play(idleKey, true);

    return {
      id,
      cfg,
      sprite,
      shadow,
      x,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      facing,
      hp: cfg.hp,
      maxHp: cfg.hp,
      trailHp: cfg.hp,
      meter: 0,
      roundsWon: 0,
      state: 'IDLE',
      stateTimer: 0,
      stateTotal: 0.2,
      hitDone: false,
      invulnTimer: 0,
      combo: 0,
      comboTimer: 0,
      activeSkill: null,
      flashTimer: 0,
      dashLastTap: 0,
      dashLastDir: 0,
      wasHoldingFwd: false,
      isRunning: false,
      dizzyMeter: 0,
      aiTimer: 0.3,
      aiPlan: 'approach',
      lastPlayedState: 'IDLE',
      dustCooldown: 0,
    };
  }

  private buildHud(): void {
    const barW = 158;
    // P1 血条（从右向左掉血）
    this.add.rectangle(20 + barW / 2, 17, barW + 2, 11, 0x000000).setStrokeStyle(1, 0xe2e8f0).setDepth(30);
    this.p1TrailBar = this.add.rectangle(20 + barW, 17, barW, 7, 0xfacc15).setOrigin(1, 0.5).setDepth(31);
    this.p1HpBar = this.add.rectangle(20 + barW, 17, barW, 7, 0x22c55e).setOrigin(1, 0.5).setDepth(32);

    // P2 血条（从左向右掉血）
    this.add.rectangle(406 - barW / 2, 17, barW + 2, 11, 0x000000).setStrokeStyle(1, 0xe2e8f0).setDepth(30);
    this.p2TrailBar = this.add.rectangle(406 - barW, 17, barW, 7, 0xfacc15).setOrigin(0, 0.5).setDepth(31);
    this.p2HpBar = this.add.rectangle(406 - barW, 17, barW, 7, 0xef4444).setOrigin(0, 0.5).setDepth(32);

    // 能量条（固定基础宽度 122，用 scaleX 缩放避免右对齐溢出边框）
    this.add.rectangle(20 + 62, 28, 124, 5, 0x111827).setStrokeStyle(1, 0x475569).setDepth(30);
    this.p1MeterBar = this.add.rectangle(21, 28, 122, 3, 0x38bdf8).setOrigin(0, 0.5).setScale(0, 1).setDepth(31);

    this.add.rectangle(406 - 62, 28, 124, 5, 0x111827).setStrokeStyle(1, 0x475569).setDepth(30);
    this.p2MeterBar = this.add.rectangle(405, 28, 122, 3, 0xf472b6).setOrigin(1, 0.5).setScale(0, 1).setDepth(31);

    // 名字
    this.add.text(20, 2, this.p1.cfg.displayName, { fontFamily: 'monospace', fontSize: '7px', color: '#fff', stroke: '#000', strokeThickness: 2 }).setDepth(33);
    this.add.text(406, 2, this.p2.cfg.displayName, { fontFamily: 'monospace', fontSize: '7px', color: '#fff', stroke: '#000', strokeThickness: 2 }).setOrigin(1, 0).setDepth(33);

    // 局数点
    this.p1Pips = [
      this.add.circle(162, 28, 3, 0x1e293b).setStrokeStyle(1, 0xffffff).setDepth(32),
      this.add.circle(172, 28, 3, 0x1e293b).setStrokeStyle(1, 0xffffff).setDepth(32),
    ];
    this.p2Pips = [
      this.add.circle(264, 28, 3, 0x1e293b).setStrokeStyle(1, 0xffffff).setDepth(32),
      this.add.circle(254, 28, 3, 0x1e293b).setStrokeStyle(1, 0xffffff).setDepth(32),
    ];

    // 计时器
    this.add.rectangle(213, 18, 32, 22, 0x090d1a, 0.9).setStrokeStyle(1, 0xfacc15).setDepth(30);
    this.timerTxt = this.add.text(213, 18, '99', { fontFamily: 'monospace', fontSize: '14px', fontStyle: 'bold', color: '#fef08a' }).setOrigin(0.5).setDepth(33);

    // 提示横幅 & 连击
    this.bannerTxt = this.add.text(213, 98, '', {
      fontFamily: 'monospace',
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#ffd166',
      stroke: '#000000',
      strokeThickness: 4,
    }).setOrigin(0.5).setDepth(45);

    this.combo1Txt = this.add.text(30, 56, '', { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#fde047', stroke: '#000', strokeThickness: 2 }).setDepth(35);
    this.combo2Txt = this.add.text(396, 56, '', { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#fde047', stroke: '#000', strokeThickness: 2 }).setOrigin(1, 0).setDepth(35);

    // 左上角返回选人按钮（方便手机直接点）
    this.backBtn = this.add.text(8, 228, '← 选人', {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#cbd5e1',
      backgroundColor: '#00000088',
      padding: { x: 4, y: 2 },
    }).setOrigin(0, 1).setDepth(40).setInteractive({ useHandCursor: true });
    this.backBtn.on('pointerdown', () => {
      sfx.unlock();
      this.scene.start('SelectScene');
    });
  }

  private bindKeyboard(): void {
    const kb = this.input.keyboard!;
    const KC = Phaser.Input.Keyboard.KeyCodes;
    this.p1Keys = {
      left: kb.addKey(KC.A),
      right: kb.addKey(KC.D),
      up: kb.addKey(KC.W),
      down: kb.addKey(KC.S),
      punch: kb.addKey(KC.J),
      kick: kb.addKey(KC.K),
      sp1: kb.addKey(KC.L),
      sp2: kb.addKey(KC.U),
    };
    this.p2Keys = {
      left: kb.addKey(KC.LEFT),
      right: kb.addKey(KC.RIGHT),
      up: kb.addKey(KC.UP),
      down: kb.addKey(KC.DOWN),
      punch: kb.addKey(KC.NUMPAD_ONE),
      kick: kb.addKey(KC.NUMPAD_TWO),
      sp1: kb.addKey(KC.NUMPAD_THREE),
      sp2: kb.addKey(KC.NUMPAD_ZERO),
    };
    this.escKey = kb.addKey(KC.ESC);
  }

  private showBanner(text: string, color: string): void {
    this.bannerTxt.setText(text).setColor(color).setAlpha(1).setScale(1.2);
    this.tweens.add({ targets: this.bannerTxt, scale: 1, duration: 180, ease: 'Back.easeOut' });
  }

  private readP1Input(): InputSnap {
    const t = touchControls.state;
    const tj = touchControls.consumeJust();
    return {
      left: this.p1Keys.left.isDown || t.left,
      right: this.p1Keys.right.isDown || t.right,
      up: this.p1Keys.up.isDown || t.up,
      down: this.p1Keys.down.isDown || t.down,
      punchJust: Phaser.Input.Keyboard.JustDown(this.p1Keys.punch) || tj.punch,
      kickJust: Phaser.Input.Keyboard.JustDown(this.p1Keys.kick) || tj.kick,
      sp1Just: Phaser.Input.Keyboard.JustDown(this.p1Keys.sp1) || tj.sp1,
      sp2Just: Phaser.Input.Keyboard.JustDown(this.p1Keys.sp2) || tj.sp2,
    };
  }

  private readP2HumanInput(): InputSnap {
    return {
      left: this.p2Keys.left.isDown,
      right: this.p2Keys.right.isDown,
      up: this.p2Keys.up.isDown,
      down: this.p2Keys.down.isDown,
      punchJust: Phaser.Input.Keyboard.JustDown(this.p2Keys.punch),
      kickJust: Phaser.Input.Keyboard.JustDown(this.p2Keys.kick),
      sp1Just: Phaser.Input.Keyboard.JustDown(this.p2Keys.sp1),
      sp2Just: Phaser.Input.Keyboard.JustDown(this.p2Keys.sp2),
    };
  }

  private readAiInput(f: FighterRuntime, foe: FighterRuntime, dt: number): InputSnap {
    const inp: InputSnap = {
      left: false, right: false, up: false, down: false,
      punchJust: false, kickJust: false, sp1Just: false, sp2Just: false,
    };
    const dist = Math.abs(foe.x - f.x);
    const aggr = [0.42, 0.72, 0.96][this.initData.difficulty];

    f.aiTimer -= dt;
    if (f.aiTimer <= 0) {
      f.aiTimer = 0.18 + Math.random() * 0.25;
      const r = Math.random();
      if (dist > 135) f.aiPlan = r < 0.75 ? 'approach' : 'idle';
      else if (dist < 42) f.aiPlan = r < 0.28 ? 'guard' : r < 0.46 ? 'retreat' : 'idle';
      else f.aiPlan = r < 0.52 ? 'approach' : r < 0.72 ? 'retreat' : 'guard';
    }

    const towardRight = foe.x > f.x;
    if (f.aiPlan === 'approach') {
      if (towardRight) inp.right = true; else inp.left = true;
    } else if (f.aiPlan === 'retreat' || f.aiPlan === 'guard') {
      if (towardRight) inp.left = true; else inp.right = true;
      if (f.aiPlan === 'guard' && Math.random() < 0.35) inp.down = true;
    }

    // 攻击与必杀决策
    if (dist <= 52 && Math.random() < aggr * dt * 4.2) {
      const k = Math.random();
      if (k < 0.42) inp.punchJust = true;
      else if (k < 0.78) inp.kickJust = true;
      else if (k < 0.90) inp.sp2Just = true;
      else inp.sp1Just = true;
    } else if (dist > 78 && dist < 210 && Math.random() < aggr * dt * 1.45) {
      if (Math.random() < 0.65) inp.sp1Just = true;
      else inp.sp2Just = true;
    } else if (dist > 45 && dist < 130 && Math.random() < aggr * dt * 0.55) {
      inp.up = true;
    }
    return inp;
  }

  private spawnDust(x: number, y: number, count = 2): void {
    for (let i = 0; i < count; i++) {
      const dx = (Math.random() - 0.5) * 14;
      const p = this.add.circle(x + dx, y - 2, 2 + Math.random() * 2, 0xe2e8f0, 0.55).setDepth(9);
      this.tweens.add({
        targets: p,
        y: y - 8 - Math.random() * 5,
        x: p.x + dx * 0.6,
        alpha: 0,
        scale: 1.4,
        duration: 210,
        onComplete: () => p.destroy(),
      });
    }
  }

  private setState(f: FighterRuntime, st: FState, total?: number): void {
    const animKey = resolveAnimKey(f.cfg, st);
    const animDur = getAnimDurationSec(this, animKey, 0.25);
    const prev = f.state;
    f.state = st;
    f.stateTimer = 0;
    f.stateTotal = total !== undefined ? total : Math.max(0.16, Math.min(0.65, animDur));
    f.hitDone = false;
    if (st !== 'SPECIAL_1' && st !== 'SPECIAL_2' && st !== 'SUPER') {
      f.activeSkill = null;
    }
    if (st !== 'RUN') {
      f.isRunning = false;
    }
    // 非循环动作每次切换都强制从第 0 帧重新播放，确保连击出拳/踢腿/受击每下都有完整摆动
    const forceRestartStates: FState[] = [
      'PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE',
      'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK',
      'SPECIAL_1', 'SPECIAL_2', 'SUPER', 'THROW', 'HIT', 'DOWN', 'GETUP', 'WIN', 'LOSE', 'JUMP',
    ];
    if (this.anims.exists(animKey)) {
      if (forceRestartStates.includes(st) || prev !== st) {
        f.sprite.play(animKey, false);
      } else {
        f.sprite.play(animKey, true);
      }
      f.lastPlayedState = st;
    }
  }

  private startSkill(f: FighterRuntime, slot: 'special_1' | 'special_2' | 'super'): void {
    const sk = f.cfg.skills[slot];
    f.activeSkill = sk;
    const st: FState = slot === 'super' ? 'SUPER' : slot === 'special_1' ? 'SPECIAL_1' : 'SPECIAL_2';
    const animKey = resolveAnimKey(f.cfg, st);
    const animDur = getAnimDurationSec(this, animKey, 0.34);
    const dur =
      sk.type === 'dash_strike'
        ? Math.max((sk.duration ?? 0.30) + 0.08, Math.min(0.55, animDur))
        : sk.type === 'anti_air'
        ? 0.54
        : Math.max(0.32, Math.min(0.52, animDur));
    this.setState(f, st, dur);
    sfx.special();
    this.spawnDust(f.x, FLOOR_Y, 3);

    if (slot === 'super') {
      f.meter = 0;
      this.cameras.main.flash(180, 255, 255, 255, false);
      this.showFloatingText(f.x, f.y - 68, sk.name + '!', '#ffe66d');
    } else {
      this.showFloatingText(f.x, f.y - 62, sk.name, '#7de8ff');
    }

    if (sk.type === 'anti_air') {
      f.vy = sk.jumpVy ?? -230;
      f.vx = f.facing * (sk.speed ?? 100);
    } else if (sk.type === 'dash_strike') {
      f.vx = f.facing * (sk.speed ?? 240);
      f.vy = -40;
    } else {
      f.vx = 0;
    }
  }

  private startThrow(att: FighterRuntime, foe: FighterRuntime): void {
    if (foe.invulnTimer > 0 || foe.state === 'DOWN' || foe.y < FLOOR_Y - 12) return;
    this.setState(att, 'THROW', 0.42);
    att.vx = 0;
    sfx.special();
    this.showFloatingText(att.x, att.y - 60, '投技!', '#f0abfc');
    // 过肩摔：对方瞬间被抛起击倒
    this.applyHit(att, foe, 13, true, 165, true);
  }

  private showFloatingText(x: number, y: number, txt: string, color: string): void {
    const t = this.add.text(x, y, txt, {
      fontFamily: 'monospace',
      fontSize: '9px',
      fontStyle: 'bold',
      color,
      stroke: '#000',
      strokeThickness: 2,
    }).setOrigin(0.5).setDepth(50);
    this.tweens.add({
      targets: t,
      y: y - 22,
      alpha: 0,
      duration: 580,
      onComplete: () => t.destroy(),
    });
  }

  private spawnFxProjectile(f: FighterRuntime, sk: SkillDef): void {
    const startX = f.x + f.facing * 24;
    const startY = f.y - 30;
    const fxKey = `${f.cfg.key}_fx`;
    let obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Arc;
    if (this.anims.exists(`${fxKey}:play`)) {
      const sp = this.add.sprite(startX, startY, fxKey, '0').setDepth(22);
      sp.setScale(f.state === 'SUPER' ? 1.25 : 0.9);
      sp.setFlipX(f.facing === -1);
      sp.play(`${fxKey}:play`);
      obj = sp;
    } else {
      const orb = this.add.circle(startX, startY, f.state === 'SUPER' ? 11 : 7, sk.color, 0.95)
        .setStrokeStyle(2, 0xffffff).setDepth(22);
      obj = orb;
    }

    this.projectiles.push({
      owner: f.id,
      obj,
      x: startX,
      y: startY,
      vx: f.facing * (sk.speed ?? 230),
      dmg: sk.dmg,
      radius: f.state === 'SUPER' ? 16 : 12,
      life: 1.8,
      color: sk.color,
    });
  }

  private spawnGroundWave(f: FighterRuntime, foe: FighterRuntime, sk: SkillDef): void {
    const count = sk.count ?? 4;
    const spacing = sk.spacing ?? 26;
    const delay = sk.delayMs ?? 90;
    const facing = f.facing;
    const baseX = f.x;

    for (let i = 1; i <= count; i++) {
      this.time.delayedCall(i * delay, () => {
        if (this.phase !== 'FIGHT') return;
        const sx = baseX + facing * (i * spacing);
        if (sx < LEFT_WALL - 10 || sx > RIGHT_WALL + 10) return;

        const spike = this.add.rectangle(sx, FLOOR_Y - 12, 14, 24, sk.color, 0.9)
          .setStrokeStyle(1, 0xffffff).setDepth(21);
        this.tweens.add({
          targets: spike,
          scaleY: 1.6,
          alpha: 0,
          duration: 240,
          onComplete: () => spike.destroy(),
        });

        if (Math.abs(foe.x - sx) <= 22 && foe.y >= FLOOR_Y - 26 && foe.invulnTimer <= 0) {
          this.applyHit(f, foe, Math.ceil(sk.dmg * 0.6), true, 105);
        }
      });
    }
  }

  private applyHit(
    att: FighterRuntime,
    def: FighterRuntime,
    dmg: number,
    heavy: boolean,
    knockback: number,
    unblockable = false
  ): void {
    if (this.phase !== 'FIGHT' || def.invulnTimer > 0 || def.state === 'DOWN') return;

    const isGuarding = !unblockable && (def.state === 'BLOCK' || def.state === 'CROUCH_BLOCK');
    if (isGuarding) {
      const chip = Math.max(1, Math.floor(dmg * 0.2));
      def.hp = Math.max(1, def.hp - chip);
      def.vx = att.facing * 55;
      def.meter = Math.min(100, def.meter + 6);
      att.meter = Math.min(100, att.meter + 5);
      sfx.block();
      this.showFloatingText(def.x, def.y - 42, '格挡', '#93c5fd');
      return;
    }

    def.hp = Math.max(0, def.hp - dmg);
    def.flashTimer = 0.10;
    att.meter = Math.min(100, att.meter + (heavy ? 16 : 10));
    def.meter = Math.min(100, def.meter + 9);
    att.combo += 1;
    att.comboTimer = 1.1;

    this.hitstopTimer = heavy ? 0.065 : 0.035;
    if (heavy) this.cameras.main.shake(110, 0.009);
    sfx.hit(heavy);

    // 击中火花
    const sparkX = (att.x + def.x) * 0.5;
    const sparkY = def.y - 30;
    const sp = this.add.star(sparkX, sparkY, 5, 4, heavy ? 13 : 8, heavy ? 0xffd166 : 0xffffff).setDepth(28);
    this.tweens.add({ targets: sp, alpha: 0, scale: 1.5, duration: 130, onComplete: () => sp.destroy() });
    this.showFloatingText(def.x, def.y - 52, `-${dmg}`, heavy ? '#fb923c' : '#fef08a');

    if (def.hp <= 0) {
      this.triggerKo(att, def);
      return;
    }

    def.dizzyMeter = Math.min(100, def.dizzyMeter + (heavy ? 32 : 16));

    if (heavy && dmg >= 10) {
      def.dizzyMeter = 0;
      this.setState(def, 'DOWN', 0.56);
      def.vx = att.facing * Math.max(knockback, 128);
      def.vy = -155;
      def.invulnTimer = 0.48;
      this.spawnDust(def.x, FLOOR_Y, 3);
    } else if (def.dizzyMeter >= 100) {
      def.dizzyMeter = 0;
      this.setState(def, 'DIZZY', 0.95);
      def.vx = att.facing * 45;
      this.showFloatingText(def.x, def.y - 60, '眩晕!', '#facc15');
    } else {
      this.setState(def, 'HIT', heavy ? 0.28 : 0.19);
      def.vx = att.facing * knockback;
    }
  }

  private triggerKo(winner: FighterRuntime, loser: FighterRuntime): void {
    this.phase = 'KO';
    this.phaseTimer = 1.9;
    winner.roundsWon += 1;
    this.setState(winner, 'WIN', 2.0);
    this.setState(loser, 'LOSE', 2.0);
    loser.vx = winner.facing * 120;
    loser.vy = -175;
    sfx.ko();
    this.cameras.main.shake(260, 0.014);
    this.showBanner('K.O.!', '#ff4d6d');
    this.updatePips();
  }

  private resetRound(): void {
    this.projectiles.forEach((p) => p.obj.destroy());
    this.projectiles = [];
    this.roundNum += 1;
    this.roundTimer = ROUND_TIME;

    for (const [f, x, face] of [[this.p1, 118, 1], [this.p2, 308, -1]] as Array<[FighterRuntime, number, 1 | -1]>) {
      f.x = x; f.y = FLOOR_Y; f.vx = 0; f.vy = 0; f.facing = face;
      f.hp = f.maxHp; f.trailHp = f.maxHp; f.invulnTimer = 0; f.combo = 0;
      f.dizzyMeter = 0; f.isRunning = false; f.wasHoldingFwd = false;
      this.setState(f, 'IDLE', 0.2);
    }
    this.phase = 'INTRO';
    this.phaseTimer = 1.15;
    this.showBanner(`ROUND ${this.roundNum}`, '#ffd166');
    sfx.roundStart();
  }

  private updatePips(): void {
    this.p1Pips.forEach((p, i) => p.setFillStyle(i < this.p1.roundsWon ? 0x38bdf8 : 0x1e293b));
    this.p2Pips.forEach((p, i) => p.setFillStyle(i < this.p2.roundsWon ? 0xf87171 : 0x1e293b));
  }

  private updateFighterLogic(f: FighterRuntime, foe: FighterRuntime, inp: InputSnap, dt: number): void {
    if (f.invulnTimer > 0) f.invulnTimer -= dt;
    if (f.flashTimer > 0) f.flashTimer -= dt;
    if (f.dustCooldown > 0) f.dustCooldown -= dt;
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) f.combo = 0;
    }
    if (f.state !== 'HIT' && f.state !== 'DIZZY' && f.dizzyMeter > 0) {
      f.dizzyMeter = Math.max(0, f.dizzyMeter - dt * 12);
    }

    const onGround = f.y >= FLOOR_Y - 0.5;
    const lockStates: FState[] = [
      'PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE',
      'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK',
      'SPECIAL_1', 'SPECIAL_2', 'SUPER', 'THROW', 'HIT', 'DIZZY', 'DOWN', 'GETUP', 'WIN', 'LOSE',
    ];
    const locked = lockStates.includes(f.state);
    const hasIncomingProj = this.projectiles.some((p) => p.owner !== f.id && Math.abs(p.x - f.x) < 160);

    if (this.phase === 'FIGHT') {
      if (!locked) {
        f.facing = foe.x >= f.x ? 1 : -1;
        const holdingBack = (f.facing === 1 && inp.left) || (f.facing === -1 && inp.right);
        const holdingFwd = (f.facing === 1 && inp.right) || (f.facing === -1 && inp.left);
        const dist = Math.abs(foe.x - f.x);

        // 双击前跑边沿检测（松开前方向后停止奔跑）
        if (holdingFwd && !f.wasHoldingFwd) {
          const now = this.time.now;
          if (now - f.dashLastTap < 250 && f.dashLastDir === f.facing) {
            f.isRunning = true;
            f.dashLastTap = 0;
            this.spawnDust(f.x, FLOOR_Y, 2);
          } else {
            f.dashLastTap = now;
            f.dashLastDir = f.facing;
          }
        } else if (!holdingFwd) {
          f.isRunning = false;
        }
        f.wasHoldingFwd = holdingFwd;

        // 出招判定（自动贴合该角色实际动画时长）
        if (inp.sp1Just) {
          if (f.meter >= 100) this.startSkill(f, 'super');
          else if (inp.down || holdingFwd) this.startSkill(f, 'special_2');
          else this.startSkill(f, 'special_1');
        } else if (inp.sp2Just) {
          this.startSkill(f, 'special_2');
        } else if (inp.punchJust) {
          if (!onGround) {
            this.setState(f, 'JUMP_ATK');
            sfx.whiff();
          } else if (inp.down) {
            this.setState(f, 'CROUCH_PUNCH');
            sfx.whiff();
          } else if (holdingFwd && dist < 34 && foe.state !== 'DOWN') {
            this.startThrow(f, foe);
          } else {
            this.setState(f, dist < 44 ? 'PUNCH_CLOSE' : 'PUNCH_FAR');
            sfx.whiff();
          }
        } else if (inp.kickJust) {
          if (!onGround) this.setState(f, 'JUMP_ATK');
          else if (inp.down) this.setState(f, 'CROUCH_KICK');
          else this.setState(f, dist < 46 ? 'KICK_CLOSE' : 'KICK_FAR');
          sfx.whiff();
        } else if (onGround) {
          const threatNear = (foe.state !== 'IDLE' && foe.state !== 'WALK' && foe.state !== 'WALK_BACK' && dist < 130) || hasIncomingProj;
          if (inp.up) {
            f.vy = f.cfg.jumpVy;
            f.vx = (inp.right ? 1 : inp.left ? -1 : 0) * f.cfg.walkSpeed * (f.isRunning ? 1.45 : 1.15);
            this.setState(f, 'JUMP', 0.65);
            this.spawnDust(f.x, FLOOR_Y, 2);
            sfx.jump();
          } else if (inp.down) {
            f.vx = 0;
            f.state = holdingBack ? 'CROUCH_BLOCK' : 'CROUCH';
          } else if (holdingBack && threatNear) {
            f.vx = -f.facing * f.cfg.walkSpeed * 0.4;
            f.state = 'BLOCK';
          } else if (inp.left || inp.right) {
            const moveDir = inp.right ? 1 : -1;
            const fast = holdingFwd && f.isRunning;
            f.vx = moveDir * (fast ? f.cfg.runSpeed : f.cfg.walkSpeed);
            f.state = fast ? 'RUN' : holdingBack ? 'WALK_BACK' : 'WALK';
            if (fast && f.dustCooldown <= 0) {
              this.spawnDust(f.x - f.facing * 8, FLOOR_Y, 1);
              f.dustCooldown = 0.14;
            }
          } else {
            f.vx = 0;
            f.state = 'IDLE';
          }
        }
      } else {
        f.stateTimer += dt;
        // 攻击判定帧窗口触发（30% ~ 72% 期间只要命中即结算，手感更扎实）
        const dist = Math.abs(foe.x - f.x);
        const yDiff = Math.abs(foe.y - f.y);
        const inActiveWindow = f.stateTimer >= f.stateTotal * 0.28 && f.stateTimer <= f.stateTotal * 0.72;
        if (!f.hitDone && inActiveWindow) {
          if (f.state === 'PUNCH_FAR' || f.state === 'PUNCH_CLOSE' || f.state === 'CROUCH_PUNCH') {
            if (dist <= 54 && yDiff <= 38) {
              f.hitDone = true;
              this.applyHit(f, foe, 7, false, 68);
            }
          } else if (f.state === 'KICK_FAR' || f.state === 'KICK_CLOSE') {
            if (dist <= 60 && yDiff <= 40) {
              f.hitDone = true;
              this.applyHit(f, foe, 10, true, 92);
            }
          } else if (f.state === 'CROUCH_KICK') {
            if (dist <= 60 && yDiff <= 32) {
              f.hitDone = true;
              this.applyHit(f, foe, 10, true, 98);
            }
          } else if (f.state === 'JUMP_ATK') {
            if (dist <= 58 && yDiff <= 50) {
              f.hitDone = true;
              this.applyHit(f, foe, 9, false, 80);
            }
          } else if ((f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER') && f.activeSkill) {
            const sk = f.activeSkill;
            if (sk.type === 'projectile') {
              f.hitDone = true;
              this.spawnFxProjectile(f, sk);
            } else if (sk.type === 'ground_wave') {
              f.hitDone = true;
              this.spawnGroundWave(f, foe, sk);
            } else if (sk.type === 'grab') {
              if (dist <= (sk.range ?? 42) + 14 && yDiff <= 36) {
                f.hitDone = true;
                this.applyHit(f, foe, sk.dmg, true, 160, true);
              }
            }
          }
        }

        // 突进 / 升龙持续碰撞检测
        if ((f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER') && f.activeSkill) {
          const sk = f.activeSkill;
          if (!f.hitDone && (sk.type === 'dash_strike' || sk.type === 'anti_air') && dist <= 50 && yDiff <= 50 && foe.invulnTimer <= 0) {
            f.hitDone = true;
            this.applyHit(f, foe, sk.dmg, true, 125);
            f.vx *= 0.35;
          }
        }

        if (f.stateTimer >= f.stateTotal) {
          if (f.state === 'DOWN') {
            this.setState(f, 'GETUP', 0.24);
            f.invulnTimer = 0.28;
          } else if (f.state !== 'WIN' && f.state !== 'LOSE') {
            this.setState(f, onGround ? 'IDLE' : 'JUMP', 0.2);
          }
        }
      }
    }

    // 物理积分与地面边界
    if (!onGround || f.vy < 0) {
      f.vy += GRAVITY * dt;
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y >= FLOOR_Y) {
      const wasAir = !onGround;
      f.y = FLOOR_Y;
      f.vy = 0;
      if (wasAir) this.spawnDust(f.x, FLOOR_Y, 2);
      if (f.state === 'JUMP' || f.state === 'JUMP_ATK') {
        this.setState(f, 'IDLE', 0.15);
      }
    }
    if (f.state === 'HIT' || f.state === 'DIZZY' || f.state === 'DOWN' || f.state === 'THROW' || f.state === 'WIN' || f.state === 'LOSE') {
      f.vx *= Math.pow(0.08, dt);
    }
    f.x = Phaser.Math.Clamp(f.x, LEFT_WALL, RIGHT_WALL);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.obj.setPosition(p.x, p.y);

      const att = p.owner === 1 ? this.p1 : this.p2;
      const foe = p.owner === 1 ? this.p2 : this.p1;
      const hit = Math.abs(foe.x - p.x) <= p.radius + 14 && Math.abs(foe.y - 26 - p.y) <= p.radius + 26;

      if (hit && foe.invulnTimer <= 0 && this.phase === 'FIGHT') {
        this.applyHit(att, foe, p.dmg, true, 105);
        p.obj.destroy();
        this.projectiles.splice(i, 1);
      } else if (p.life <= 0 || p.x < -30 || p.x > STAGE_W + 30) {
        p.obj.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private setSpriteTint(sprite: Phaser.GameObjects.Sprite, mode: 'flash' | 'super' | 'clear'): void {
    const s = sprite as unknown as {
      setTint: (color?: number) => void;
      clearTint: () => void;
      setTintFill: (color?: number) => void;
      setTintMode?: (mode: number) => void;
    };
    const tintModes = (Phaser as unknown as { TintModes?: { FILL: number; MULTIPLY: number } }).TintModes;
    if (mode === 'flash') {
      if (tintModes && typeof s.setTintMode === 'function') {
        s.setTint(0xffffff);
        s.setTintMode(tintModes.FILL);
      } else {
        s.setTintFill(0xffffff);
      }
    } else if (mode === 'super') {
      if (tintModes && typeof s.setTintMode === 'function') {
        s.setTintMode(tintModes.MULTIPLY);
      }
      s.setTint(0xfff08a);
    } else {
      if (tintModes && typeof s.setTintMode === 'function') {
        s.setTintMode(tintModes.MULTIPLY);
      }
      s.clearTint();
    }
  }

  private syncVisuals(dt: number): void {
    for (const f of [this.p1, this.p2]) {
      f.sprite.setPosition(Math.round(f.x), Math.round(f.y));
      f.sprite.setFlipX(f.facing === -1);
      f.shadow.setPosition(Math.round(f.x), FLOOR_Y - 1);
      const airRatio = Math.max(0.45, 1 - (FLOOR_Y - f.y) / 140);
      f.shadow.setScale(airRatio, 1);

      if (f.flashTimer > 0) {
        this.setSpriteTint(f.sprite, 'flash');
      } else if (f.state === 'SUPER') {
        this.setSpriteTint(f.sprite, 'super');
      } else {
        this.setSpriteTint(f.sprite, 'clear');
      }

      const animKey = resolveAnimKey(f.cfg, f.state);
      if (this.anims.exists(animKey) && f.lastPlayedState !== f.state) {
        f.sprite.play(animKey, true);
        f.lastPlayedState = f.state;
      }

      // 延迟残血黄条平滑追赶
      f.trailHp = Phaser.Math.Linear(f.trailHp, f.hp, Math.min(1, dt * 6));
    }

    const p1HpRatio = Math.max(0, this.p1.hp / this.p1.maxHp);
    const p1TrailRatio = Math.max(p1HpRatio, this.p1.trailHp / this.p1.maxHp);
    const p2HpRatio = Math.max(0, this.p2.hp / this.p2.maxHp);
    const p2TrailRatio = Math.max(p2HpRatio, this.p2.trailHp / this.p2.maxHp);
    this.p1HpBar.setScale(p1HpRatio, 1);
    this.p1TrailBar.setScale(p1TrailRatio, 1);
    this.p2HpBar.setScale(p2HpRatio, 1);
    this.p2TrailBar.setScale(p2TrailRatio, 1);

    this.p1MeterBar.setScale(Math.max(0, Math.min(1, this.p1.meter / 100)), 1);
    this.p2MeterBar.setScale(Math.max(0, Math.min(1, this.p2.meter / 100)), 1);
    this.p1MeterBar.setFillStyle(this.p1.meter >= 100 ? 0xfacc15 : 0x38bdf8);
    this.p2MeterBar.setFillStyle(this.p2.meter >= 100 ? 0xfacc15 : 0xf472b6);

    this.timerTxt.setText(String(Math.max(0, Math.ceil(this.roundTimer))).padStart(2, '0'));
    this.combo1Txt.setText(this.p1.combo >= 2 ? `${this.p1.combo} 连击!` : '');
    this.combo2Txt.setText(this.p2.combo >= 2 ? `${this.p2.combo} 连击!` : '');
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    if (Phaser.Input.Keyboard.JustDown(this.escKey)) {
      this.scene.start('SelectScene');
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.phase === 'INTRO') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.45 && this.bannerTxt.text !== 'FIGHT!') {
        this.showBanner('FIGHT!', '#22c55e');
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'FIGHT';
        this.bannerTxt.setText('');
      }
      this.syncVisuals(dt);
      return;
    }

    if (this.phase === 'FIGHT') {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.roundTimer = 0;
        if (this.p1.hp >= this.p2.hp) this.triggerKo(this.p1, this.p2);
        else this.triggerKo(this.p2, this.p1);
      }

      const i1 = this.readP1Input();
      const i2 = this.initData.twoPlayer ? this.readP2HumanInput() : this.readAiInput(this.p2, this.p1, dt);

      this.updateFighterLogic(this.p1, this.p2, i1, dt);
      this.updateFighterLogic(this.p2, this.p1, i2, dt);

      // 角色推开避免重叠
      const minGap = 24;
      const dx = this.p2.x - this.p1.x;
      if (Math.abs(dx) < minGap && Math.abs(this.p1.y - this.p2.y) < 36) {
        const push = (minGap - Math.abs(dx)) * 0.5 * (dx >= 0 ? 1 : -1);
        this.p1.x = Phaser.Math.Clamp(this.p1.x - push, LEFT_WALL, RIGHT_WALL);
        this.p2.x = Phaser.Math.Clamp(this.p2.x + push, LEFT_WALL, RIGHT_WALL);
      }

      this.updateProjectiles(dt);
      this.syncVisuals(dt);
      return;
    }

    if (this.phase === 'KO') {
      this.phaseTimer -= dt;
      this.updateFighterLogic(this.p1, this.p2, { left: false, right: false, up: false, down: false, punchJust: false, kickJust: false, sp1Just: false, sp2Just: false }, dt);
      this.updateFighterLogic(this.p2, this.p1, { left: false, right: false, up: false, down: false, punchJust: false, kickJust: false, sp1Just: false, sp2Just: false }, dt);
      this.syncVisuals(dt);

      if (this.phaseTimer <= 0) {
        if (this.p1.roundsWon >= 2 || this.p2.roundsWon >= 2) {
          this.phase = 'MATCH_END';
          const champ = this.p1.roundsWon >= 2 ? this.p1.cfg.displayName : this.p2.cfg.displayName;
          this.showBanner(`${champ} 获胜!`, '#ffd166');
          const retry = this.add.text(165, 138, '再来一局', {
            fontFamily: 'monospace', fontSize: '10px', color: '#fff',
            backgroundColor: '#ef4444', padding: { x: 8, y: 4 },
          }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          retry.on('pointerdown', () => this.scene.restart(this.initData));

          const sel = this.add.text(262, 138, '返回选人', {
            fontFamily: 'monospace', fontSize: '10px', color: '#fff',
            backgroundColor: '#2563eb', padding: { x: 8, y: 4 },
          }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          sel.on('pointerdown', () => this.scene.start('SelectScene'));
        } else {
          this.resetRound();
        }
      }
      return;
    }

    if (this.phase === 'MATCH_END') {
      this.syncVisuals(dt);
    }
  }
}
