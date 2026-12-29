import Phaser from 'phaser';
import { musicEngine } from '../audio/MusicEngine';
import { sfx } from '../audio/Sfx';
import { voiceManager } from '../audio/VoiceManager';
import { getSuperVfxConfig } from '../data/superVfx';
import { LayeredSkillVfx } from '../core/vfx/LayeredSkillVfx';
import { SuperVfxManager } from '../core/vfx/SuperVfxManager';
import { ThrowBindSystem } from '../core/combat/ThrowBindSystem';
import type { VfxQuality } from '../core/vfx/vfxConfig';
import {
  createProjectileVisual,
  inferProjectileSpec,
  inferWaveShape,
  spawnGroundWaveVisual,
} from '../graphics/SkillFxFactory';
import { CommandBuffer, pollHardwareGamepad } from '../input/CommandBuffer';
import { addCrispText, UI_FONT } from '../ui/CrispText';
import { touchControls } from '../ui/TouchControls';
import { GAME_REGISTRY } from './BootScene';
import type { ActionFrameData, BoxRect, FighterConfig, FightInitData, FState, FxSeqData, GuardHeight, SkillDef } from '../types';
import { getAnimDurationSec, resolveAnimKey, resolveSlotForState } from '../utils/SpriteLoader';

const STAGE_W = 426;
const STAGE_H = 240;
const FLOOR_Y = 208;
const TOP_CEILING = 62;
const LEFT_WALL = 28;
const RIGHT_WALL = 398;
const GRAVITY = 560;
const ROUND_TIME = 99;
const ANIM_FPS_PACE = 50; // 略微放缓逐帧节奏（60 -> 50），动作更清晰耐看！
const PROJ_SPEED_SCALE = 0.78;
const MOVE_SPEED_SCALE = 0.90;
const DMG_SCALE = 0.86;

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
  fdTickAccum: number;
  fdFrameIdx: number;
  cmdBuf: CommandBuffer;
  // 抓投/锁喉狂咬吸血 (TargetBind) & 多段突进控制
  grabActive: boolean;
  grabStyle: 'slam' | 'bite';
  grabHitsLeft: number;
  grabTotalHits: number;
  grabTimer: number;
  grabPerHitDmg: number;
  grabLifesteal: number;
  dashHitsLeft: number;
  dashHitCooldown: number;
  // 职业格斗手感优化：SOCD 最后按下优先 + 120ms 输入缓冲
  lastHorizDir: -1 | 0 | 1;
  prevLeft: boolean;
  prevRight: boolean;
  bufAction: 'none' | 'punch' | 'kick' | 'sp1' | 'sp2' | 'jump';
  bufExpireAt: number;
  // 打击感与防御系统：破防条 / 弹地标记 / 后跳闪避 / 受击颤抖
  guardMeter: number;
  hasBounced: boolean;
  backTapTime: number;
  wasHoldingBack: boolean;
  shakeAmp: number;
  // 防止技能连按无限滞空/飞出屏幕 & 远程技能必发保障标记 & 摔投动态旋转
  skillCooldown: number;
  projSpawned: boolean;
  visualRot: number;
  // 打击感白闪（1~2 帧纯白）、单次命中去重 hitId、最近 10 帧输入历史
  whiteFlashTimer: number;
  attackHitId: number;
  hitTargets: Set<number>;
  inputHist: string[];
  // 反远程四大核心机制：翻滚闪避 / 精准弹反 / 发波衰减 / 墙角反弹 / 生存攻击增益
  rollTimer: number;
  rollCooldown: number;
  rollDir: 1 | -1;
  blockStartTime: number;
  prevHoldingBack: boolean;
  projHistory: number[];
  wallBouncedInCombo: boolean;
  atkMul: number;
  lastProjSpam: boolean;
  lastThrowAttemptAt: number;
  depthBase: number;
}

interface ProjectileRuntime {
  owner: 1 | 2;
  obj: Phaser.GameObjects.Container | Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  dmg: number;
  hitW: number;
  hitH: number;
  spinSpeed: number;
  life: number;
  color: number;
  isSpam?: boolean;
  reflected?: boolean;
  // 真实 M.U.G.E.N FX 图层动画控制
  fxKey?: string;
  fxSeq?: FxSeqData;
  fxHitSeq?: FxSeqData;
  fxScale?: number;
  fxFrameIdx?: number;
  fxTickAccum?: number;
}

interface ExplodRuntime {
  sprite: Phaser.GameObjects.Sprite;
  owner: FighterRuntime;
  seq: FxSeqData;
  facing: 1 | -1;
  baseX: number;
  baseY: number;
  scale: number;
  frameIdx: number;
  tickAccum: number;
  followOwner: boolean;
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
  rollJust: boolean;
}

export class FightScene extends Phaser.Scene {
  private initData!: FightInitData;
  private p1!: FighterRuntime;
  private p2!: FighterRuntime;
  private projectiles: ProjectileRuntime[] = [];
  private explods: ExplodRuntime[] = [];
  private hitstopTimer = 0;
  private roundTimer = ROUND_TIME;
  private roundNum = 1;
  private phase: 'INTRO' | 'FIGHT' | 'KO' | 'MATCH_END' = 'INTRO';
  private phaseTimer = 0;

  private hudGfx!: Phaser.GameObjects.Graphics;
  private p1GuardBar!: Phaser.GameObjects.Rectangle;
  private p2GuardBar!: Phaser.GameObjects.Rectangle;
  private p1MaxTxt!: Phaser.GameObjects.Text;
  private p2MaxTxt!: Phaser.GameObjects.Text;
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
  private hitboxKey!: Phaser.Input.Keyboard.Key;
  private showHitboxes = false;
  private hitboxGfx!: Phaser.GameObjects.Graphics;
  private debugTxt!: Phaser.GameObjects.Text;
  private superVfx!: SuperVfxManager;
  private layeredVfx!: LayeredSkillVfx;
  private camZoom = 1.0;
  private camCenterX = 213;
  private camCenterY = 120;
  private nextGlobalHitId = 1;
  private fixedAccum = 0;
  private static readonly FIXED_DT = 1 / 60;
  private controlMode: 'ai' | '2p' | 'stand_dummy' | 'guard_dummy' = 'ai';
  private isMirrorMatch = false;
  private commandListOpen = false;
  private cmdOverlay: Phaser.GameObjects.Container | null = null;
  private autoPaused = false;
  private pauseOverlay: Phaser.GameObjects.Text | null = null;
  private warnedFrames = new Set<string>();
  private visHandler: (() => void) | null = null;
  private buffModal: Phaser.GameObjects.Container | null = null;
  private p1TeamDots: Phaser.GameObjects.Arc[] = [];
  private p2TeamDots: Phaser.GameObjects.Arc[] = [];
  private throwSystem = new ThrowBindSystem();

  constructor() {
    super('FightScene');
  }

  init(data: FightInitData): void {
    this.initData = data;
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(213, 120);
    this.projectiles = [];
    this.explods = [];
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

    // 继承 3v3 车轮战或无尽生存模式的残余血量、气槽与攻击增益
    const mode = this.initData.mode ?? 'vs';
    if (mode === 'team3v3') {
      const ts = this.registry.get('tmnt_team_state') as
        | { p1Idx: number; p2Idx: number; p1CarryHp?: number; p2CarryHp?: number; p1CarryMeter?: number; p2CarryMeter?: number }
        | undefined;
      if (ts) {
        if (ts.p1CarryHp !== undefined) {
          this.p1.hp = Math.max(1, Math.min(this.p1.maxHp, Math.round(ts.p1CarryHp)));
          this.p1.trailHp = this.p1.hp;
        }
        if (ts.p2CarryHp !== undefined) {
          this.p2.hp = Math.max(1, Math.min(this.p2.maxHp, Math.round(ts.p2CarryHp)));
          this.p2.trailHp = this.p2.hp;
        }
        if (ts.p1CarryMeter !== undefined) this.p1.meter = Math.min(100, ts.p1CarryMeter);
        if (ts.p2CarryMeter !== undefined) this.p2.meter = Math.min(100, ts.p2CarryMeter);
      }
    } else if (mode === 'survival') {
      const buffs = this.initData.survivalBuffs ?? { atkMul: 1, startMeter: 0, carryHpRatio: 1 };
      this.p1.atkMul = buffs.atkMul;
      this.p1.hp = Math.max(1, Math.min(this.p1.maxHp, Math.round(this.p1.maxHp * buffs.carryHpRatio)));
      this.p1.trailHp = this.p1.hp;
      this.p1.meter = Math.min(100, buffs.startMeter);
    }

    this.buildHud();
    this.layeredVfx = new LayeredSkillVfx(this, FLOOR_Y);
    this.layeredVfx.setStageTint(this.initData.stageKey);
    const onVfxQuality = (ev: Event) => {
      const q = (ev as CustomEvent<VfxQuality>).detail;
      if (q) this.layeredVfx.setQuality(q);
    };
    window.addEventListener('tmnt-vfx-quality', onVfxQuality);
    this.superVfx = new SuperVfxManager(this);
    this.events.once('shutdown', () => {
      window.removeEventListener('tmnt-vfx-quality', onVfxQuality);
      this.superVfx.destroy();
      this.layeredVfx.destroy();
    });
    this.hitboxGfx = this.add.graphics().setDepth(48);
    this.debugTxt = this.add.text(6, 52, '', {
      fontFamily: 'monospace',
      fontSize: '7.5px',
      color: '#e2e8f0',
      backgroundColor: '#020617cc',
      padding: { x: 4, y: 2 },
    }).setDepth(52).setVisible(this.showHitboxes);
    this.camZoom = 1.0;
    this.camCenterX = 213;
    this.camCenterY = 120;
    this.bindKeyboard();

    const isBossIntro =
      this.classifyAiArchetype(c1) === 'boss' ||
      this.classifyAiArchetype(c2) === 'boss' ||
      /orochi|krauser|sagat/i.test(`${c1.key} ${c2.key} ${this.initData.stageKey}`);
    this.showBanner(`ROUND ${this.roundNum}`, '#ffd166');
    sfx.roundStart();
    musicEngine.playForStage(this.initData.stageKey, isBossIntro);
    // 预加载双方专属台词 & 技能音效并在开局播放登场语音（P1 & P2 均发声！）
    voiceManager.preloadFighters([c1.key, c2.key]).then(() => {
      if (this.scene.isActive('FightScene') && this.phase === 'INTRO') {
        voiceManager.play(c1.key, 'intro', 0.86);
        this.time.delayedCall(420, () => {
          if (this.scene.isActive('FightScene') && this.phase === 'INTRO') {
            voiceManager.play(c2.key, 'intro', 0.82);
          }
        });
      }
    });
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
    // 背景层轻微压暗约 18%，大幅拉开角色与舞台的视觉对比度！
    this.add.rectangle(STAGE_W / 2, STAGE_H / 2, STAGE_W, STAGE_H, 0x020617, 0.18).setDepth(1);
    // 顶部暗角提升血条对比度
    this.add.rectangle(STAGE_W / 2, 20, STAGE_W, 40, 0x000000, 0.24).setDepth(1);
    this.add.rectangle(STAGE_W / 2, FLOOR_Y + 18, STAGE_W, 38, 0x000000, 0.14).setDepth(1);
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
      fdTickAccum: 0,
      fdFrameIdx: 0,
      cmdBuf: new CommandBuffer(),
      grabActive: false,
      grabStyle: 'slam',
      grabHitsLeft: 0,
      grabTotalHits: 1,
      grabTimer: 0,
      grabPerHitDmg: 0,
      grabLifesteal: 0,
      dashHitsLeft: 0,
      dashHitCooldown: 0,
      lastHorizDir: 0,
      prevLeft: false,
      prevRight: false,
      bufAction: 'none',
      bufExpireAt: 0,
      guardMeter: 0,
      hasBounced: false,
      backTapTime: 0,
      wasHoldingBack: false,
      shakeAmp: 0,
      skillCooldown: 0,
      projSpawned: false,
      visualRot: 0,
      whiteFlashTimer: 0,
      attackHitId: 0,
      hitTargets: new Set<number>(),
      inputHist: [],
      rollTimer: 0,
      rollCooldown: 0,
      rollDir: facing,
      blockStartTime: -9999,
      prevHoldingBack: false,
      projHistory: [],
      wallBouncedInCombo: false,
      atkMul: 1,
      lastProjSpam: false,
      lastThrowAttemptAt: -9999,
      depthBase: id === 1 ? 12 : 11,
    };
  }

  private buildHud(): void {
    // 顶部暗渐变街机HUD底带，提升血条科技感与对比度
    const topShade = this.add.graphics().setDepth(28);
    topShade.fillGradientStyle(0x020617, 0x020617, 0x020617, 0x020617, 0.72, 0.72, 0.0, 0.0);
    topShade.fillRect(0, 0, STAGE_W, 44);

    // 两侧角色小头像框（P1 霓虹青 / P2 烈焰红）
    const addMiniAvatar = (x: number, cfg: FighterConfig, border: number, flip: boolean) => {
      this.add.rectangle(x, 18, 26, 26, 0x060d24, 0.96).setStrokeStyle(1.5, border).setDepth(31);
      const pKey = this.textures.exists(`icon_${cfg.key}`) ? `icon_${cfg.key}` : `portrait_${cfg.key}`;
      if (cfg.manifest.hasPortrait && this.textures.exists(pKey)) {
        const av = this.add.image(x, 18, pKey).setDepth(32).setFlipX(flip);
        const sc = Math.min(23 / av.width, 23 / av.height);
        av.setScale(sc);
      } else {
        const sp = this.add.sprite(x, 28, cfg.key, '0').setOrigin(0.5, 1).setDepth(32).setFlipX(flip);
        sp.setScale(Math.min(0.45, 22 / Math.max(24, cfg.manifest.avgBodyH || 50)));
      }
    };
    addMiniAvatar(17, this.p1.cfg, 0x38bdf8, false);
    addMiniAvatar(409, this.p2.cfg, 0xf87171, true);

    // 斜切平行四边形炫酷动态血条与能量槽绘制层
    this.hudGfx = this.add.graphics().setDepth(31);

    // 破防微槽（紧贴血条下方）
    this.p1GuardBar = this.add.rectangle(34, 24, 110, 2, 0x38bdf8).setOrigin(0, 0.5).setScale(0, 1).setDepth(32);
    this.p2GuardBar = this.add.rectangle(392, 24, 110, 2, 0xf97316).setOrigin(1, 0.5).setScale(0, 1).setDepth(32);

    // 角色名称 & MAX 超杀就绪闪烁标签
    addCrispText(this, 34, 1, this.p1.cfg.displayName, 8, { color: '#f8fafc', stroke: '#020617', strokeThickness: 2 }).setDepth(34);
    addCrispText(this, 392, 1, this.p2.cfg.displayName, 8, { color: '#f8fafc', stroke: '#020617', strokeThickness: 2 }).setOrigin(1, 0).setDepth(34);

    this.p1MaxTxt = addCrispText(this, 34, 30, '★ MAX 超必杀!', 6.5, { color: '#fde047', stroke: '#000', strokeThickness: 1.5 }).setDepth(34).setVisible(false);
    this.p2MaxTxt = addCrispText(this, 392, 30, '★ MAX 超必杀!', 6.5, { color: '#fde047', stroke: '#000', strokeThickness: 1.5 }).setOrigin(1, 0).setDepth(34).setVisible(false);

    // 局数胜利菱形灯（P1 & P2）
    this.p1Pips = [
      this.add.circle(172, 29, 3.2, 0x1e293b).setStrokeStyle(1, 0x7dd3fc).setDepth(33),
      this.add.circle(182, 29, 3.2, 0x1e293b).setStrokeStyle(1, 0x7dd3fc).setDepth(33),
    ];
    this.p2Pips = [
      this.add.circle(254, 29, 3.2, 0x1e293b).setStrokeStyle(1, 0xfca5a5).setDepth(33),
      this.add.circle(244, 29, 3.2, 0x1e293b).setStrokeStyle(1, 0xfca5a5).setDepth(33),
    ];

    // 3v3 车轮战剩余队员小圆点 / 无尽生存连胜徽章 / 纯近战规则标识
    const mode = this.initData.mode ?? 'vs';
    this.p1TeamDots = [];
    this.p2TeamDots = [];
    if (mode === 'team3v3') {
      const ts = (this.registry.get('tmnt_team_state') as { p1Idx: number; p2Idx: number } | undefined) ?? { p1Idx: 0, p2Idx: 0 };
      const p1Len = (this.initData.p1Team?.length ?? 3);
      const p2Len = (this.initData.p2Team?.length ?? 3);
      for (let i = 0; i < p1Len; i++) {
        const col = i < ts.p1Idx ? 0x334155 : i === ts.p1Idx ? 0xfde047 : 0x38bdf8;
        this.p1TeamDots.push(this.add.circle(136 + i * 9, 29, 3.0, col).setStrokeStyle(1, 0x0f172a).setDepth(34));
      }
      for (let i = 0; i < p2Len; i++) {
        const col = i < ts.p2Idx ? 0x334155 : i === ts.p2Idx ? 0xfde047 : 0xf87171;
        this.p2TeamDots.push(this.add.circle(290 - i * 9, 29, 3.0, col).setStrokeStyle(1, 0x0f172a).setDepth(34));
      }
      this.p1Pips.forEach((p) => p.setVisible(false));
      this.p2Pips.forEach((p) => p.setVisible(false));
    } else if (mode === 'survival') {
      const streak = this.initData.survivalStreak ?? 0;
      const best = Number(localStorage.getItem('tmnt_survival_best_v1') ?? '0') || 0;
      addCrispText(this, 213, 38, `生存第 ${streak + 1} 战 | 最高 ${best} 连胜`, 6.5, {
        color: '#fef08a', backgroundColor: '#0f172acc', padding: { x: 4, y: 1 },
      }).setOrigin(0.5).setDepth(34);
      this.p1Pips.forEach((p) => p.setVisible(false));
      this.p2Pips.forEach((p) => p.setVisible(false));
    }
    if (this.initData.noProjectiles) {
      addCrispText(this, 213, mode === 'survival' ? 49 : 39, '纯近战 (禁波)', 6.5, {
        color: '#fca5a5', backgroundColor: '#450a0acc', padding: { x: 4, y: 1 },
      }).setOrigin(0.5).setDepth(34);
    }

    // 中央八角金属计时器铭牌
    const tm = this.add.graphics().setDepth(30);
    const tracePoly = (gfx: Phaser.GameObjects.Graphics, pts: Array<[number, number]>) => {
      gfx.beginPath();
      gfx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i][0], pts[i][1]);
      gfx.closePath();
    };
    const octPts: Array<[number, number]> = [
      [199, 6], [227, 6], [233, 12], [233, 24],
      [227, 30], [199, 30], [193, 24], [193, 12],
    ];
    tm.fillStyle(0x090d1a, 0.96);
    tracePoly(tm, octPts);
    tm.fillPath();
    tm.lineStyle(1.8, 0xfacc15, 0.95);
    tracePoly(tm, octPts);
    tm.strokePath();
    this.timerTxt = addCrispText(this, 213, 18, '99', 13, { fontStyle: 'bold', color: '#fef08a', stroke: '#000', strokeThickness: 1.5 }).setOrigin(0.5).setDepth(34);

    // 提示横幅 & 连击
    this.bannerTxt = addCrispText(this, 213, 98, '', 20, {
      fontFamily: UI_FONT,
      fontStyle: 'bold',
      color: '#ffd166',
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(45);

    this.combo1Txt = addCrispText(this, 28, 70, '', 11, { fontStyle: 'bold', color: '#fde047', stroke: '#000', strokeThickness: 2 }).setDepth(35);
    this.combo2Txt = addCrispText(this, 398, 70, '', 11, { fontStyle: 'bold', color: '#fde047', stroke: '#000', strokeThickness: 2 }).setOrigin(1, 0).setDepth(35);

    // 左上角返回选人按钮（避开左下角摇杆/十字键）
    this.backBtn = addCrispText(this, 8, 36, '← 选人', 7.5, {
      color: '#f8fafc',
      backgroundColor: '#000000aa',
      padding: { x: 4, y: 2 },
    }).setOrigin(0, 0).setDepth(40).setInteractive({ useHandCursor: true });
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
      roll: kb.addKey(KC.SHIFT),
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
      roll: kb.addKey(KC.NUMPAD_FOUR),
    };
    this.escKey = kb.addKey(KC.ESC);
    this.hitboxKey = kb.addKey(KC.H);
    const f1Key = kb.addKey(KC.F1);
    const f2Key = kb.addKey(KC.F2);
    const f3Key = kb.addKey(KC.F3);
    const tabKey = kb.addKey(KC.TAB);
    kb.addCapture([KC.F1, KC.F2, KC.F3, KC.TAB]);

    this.controlMode = this.initData.twoPlayer ? '2p' : 'ai';
    this.isMirrorMatch = this.p1.cfg.key === this.p2.cfg.key;
    if (this.isMirrorMatch) {
      this.showFloatingText(213, 62, '镜像对战 · 已为 2P 自动换色区分!', '#fda4af');
    }

    // 右上角紧凑“出招表”按钮（避开满气 MAX 超必杀提示文字！）
    const cmdBtn = addCrispText(this, 396, 56, '出招表', 8, {
      color: '#fde047',
      backgroundColor: '#0f172a',
      padding: { x: 4, y: 2 },
    }).setOrigin(1, 0.5).setDepth(48).setInteractive({ useHandCursor: true });
    cmdBtn.on('pointerdown', () => this.toggleCommandList());

    // 窗口失焦 / 切后台自动暂停保护（visibilitychange）
    this.visHandler = () => {
      if (document.hidden && this.phase === 'FIGHT' && !this.commandListOpen) {
        this.setAutoPaused(true);
      }
    };
    document.addEventListener('visibilitychange', this.visHandler);
    this.events.once('shutdown', () => {
      if (this.visHandler) document.removeEventListener('visibilitychange', this.visHandler);
      this.throwSystem.forceReset();
      this.superVfx.forceReset();
      this.closeCommandList();
      this.buffModal?.destroy();
      this.buffModal = null;
    });

    f1Key.on('down', () => {
      this.showHitboxes = !this.showHitboxes;
      this.debugTxt.setVisible(this.showHitboxes);
      this.showFloatingText(213, 72, this.showHitboxes ? 'F1 调试: 开' : 'F1 调试: 关', '#fde047');
    });
    // F2 循环切换模式：AI 对战 / 双人本地 / 站立木桩 / 防御木桩
    f2Key.on('down', () => {
      type ControlMode = 'ai' | '2p' | 'stand_dummy' | 'guard_dummy';
      const order: ControlMode[] = ['ai', '2p', 'stand_dummy', 'guard_dummy'];
      const labels: Record<ControlMode, string> = {
        ai: '模式: AI 对战',
        '2p': '模式: 双人本地',
        stand_dummy: '模式: 站立木桩',
        guard_dummy: '模式: 防御木桩',
      };
      this.controlMode = order[(order.indexOf(this.controlMode as ControlMode) + 1) % order.length];
      this.initData.twoPlayer = this.controlMode === '2p';
      sfx.cursor();
      this.showFloatingText(213, 72, labels[this.controlMode as ControlMode], '#7dd3fc');
    });
    // F3 一键满血满气并重置双方位置，方便快速测试每位角色超必杀！
    f3Key.on('down', () => {
      this.throwSystem.forceReset();
      this.superVfx.forceReset();
      this.layeredVfx.clear();
      this.hitstopTimer = 0;
      this.camZoom = 1.0;
      this.projectiles.forEach((p) => p.obj.destroy());
      this.projectiles = [];
      for (const [f, x, face] of [[this.p1, 118, 1], [this.p2, 308, -1]] as Array<[FighterRuntime, number, 1 | -1]>) {
        f.x = x; f.y = FLOOR_Y; f.vx = 0; f.vy = 0; f.facing = face;
        f.hp = f.maxHp; f.trailHp = f.maxHp; f.meter = 100; f.invulnTimer = 0;
        f.grabActive = false; f.dashHitsLeft = 0; f.visualRot = 0;
        this.setState(f, 'IDLE', 0.2);
      }
      sfx.confirm();
      this.showFloatingText(213, 74, '★ F3 满血满气复位! (Shift闪避 | 命中前6f防御弹反 | L超杀) ★', '#fde047');
    });
    // Tab 键打开/关闭实时专属出招表
    tabKey.on('down', () => this.toggleCommandList());
  }

  private setAutoPaused(on: boolean): void {
    this.autoPaused = on;
    if (on) {
      if (!this.pauseOverlay) {
        this.pauseOverlay = addCrispText(this, 213, 120, '已自动暂停\n点击画面或按任意键继续', 12, {
          color: '#fde047',
          backgroundColor: '#020617ee',
          align: 'center',
          padding: { x: 14, y: 8 },
        }).setOrigin(0.5).setDepth(70).setInteractive({ useHandCursor: true });
        this.pauseOverlay.on('pointerdown', () => this.setAutoPaused(false));
      }
      this.pauseOverlay.setVisible(true);
    } else if (this.pauseOverlay) {
      this.pauseOverlay.setVisible(false);
    }
  }

  private classifyAiArchetype(cfg: FighterConfig): 'zoner' | 'rushdown' | 'grappler' | 'boss' {
    const id = cfg.key.toLowerCase();
    if (/rugal|geese|abyss|shredder|akuma|gouki|mbison|bison|thanos|miduki/.test(id)) return 'boss';
    if (/hulk|colossus|zangief|chang|hothead|bigbear|honda|thawk|slash/.test(id)) return 'grappler';
    if (/ryu|athena|cyclops|drdoom|cable|iceman|dhalsim|guile|sagat|kula|vegeta|sakura/.test(id)) return 'zoner';
    if (cfg.skills.special_1.type === 'projectile' && cfg.hp <= 104) return 'zoner';
    return 'rushdown';
  }

  private archetypeLabel(t: 'zoner' | 'rushdown' | 'grappler' | 'boss'): string {
    return t === 'zoner' ? '波动牵制型' : t === 'rushdown' ? '疾风突进型' : t === 'grappler' ? '重型霸体型' : '全能/Boss型';
  }

  private toggleCommandList(): void {
    if (this.commandListOpen) this.closeCommandList();
    else this.openCommandList();
  }

  private closeCommandList(): void {
    this.commandListOpen = false;
    if (this.cmdOverlay) {
      this.cmdOverlay.destroy();
      this.cmdOverlay = null;
    }
  }

  private openCommandList(): void {
    this.closeCommandList();
    this.commandListOpen = true;
    const dim = this.add.rectangle(213, 120, 426, 240, 0x020617, 0.84).setInteractive();
    const objs: Phaser.GameObjects.GameObject[] = [dim];
    const header = addCrispText(this, 213, 15, '双方专属出招表 (按 Tab / Esc 关闭)', 9.5, {
      color: '#fde047', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5);
    const mechHint = addCrispText(
      this,
      213,
      28,
      `闪避: Shift / 闪  |  弹反: 命中前6f防御  |  纯近战: ${this.initData.noProjectiles ? '开 (禁飞行道具)' : '关'}`,
      7,
      { color: '#5eead4', backgroundColor: '#0f172add', padding: { x: 6, y: 1.5 } }
    ).setOrigin(0.5);
    objs.push(header, mechHint);

    const drawCard = (cfg: FighterConfig, cx: number, border: number, tag: string) => {
      const sv = getSuperVfxConfig(cfg.key);
      const arch = this.archetypeLabel(this.classifyAiArchetype(cfg));
      const card = this.add.rectangle(cx, 126, 188, 178, 0x0b1228, 0.96).setStrokeStyle(1.5, border);
      objs.push(card);
      objs.push(addCrispText(this, cx, 49, `${tag} ${cfg.displayName}`, 10, { color: '#f8fafc', stroke: '#000', strokeThickness: 2 }).setOrigin(0.5));
      objs.push(addCrispText(this, cx, 63, `[${cfg.gameTag} · ${arch}]`, 7.5, { color: '#7dd3fc' }).setOrigin(0.5));
      const extraCmds = (cfg.commands ?? []).slice(0, 2).map((c) => `· ${c.name}: ${c.motion}`).join('\n');
      const lines = [
        '【基础连段推荐】',
        '轻拳(J) → 脚(K) → 必杀(L)',
        '蹲拳(↓J) → 蹲脚(↓K) → 特技(U)',
        '',
        '【必杀技】',
        `· ${cfg.skills.special_1.name}: 236P / L`,
        `· ${cfg.skills.special_2.name}: 623P·214K / U`,
        extraCmds,
        '',
        '【专属超必杀 · 耗气100%】',
        `★ ${sv.superName}`,
        `指令: 236236P / 满气按 L`,
        `类型: ${sv.structure}`,
      ].filter(Boolean).join('\n');
      objs.push(addCrispText(this, cx - 84, 76, lines, 7, { color: '#e2e8f0', lineSpacing: 2.2 }).setOrigin(0, 0));
    };

    drawCard(this.p1.cfg, 110, 0x38bdf8, '1P');
    drawCard(this.p2.cfg, 316, 0xf87171, '2P');

    const closeBtn = addCrispText(this, 213, 224, '关闭并继续战斗', 8.5, {
      color: '#0f172a', backgroundColor: '#fde047', padding: { x: 8, y: 3 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    closeBtn.on('pointerdown', () => this.closeCommandList());
    objs.push(closeBtn);

    this.cmdOverlay = this.add.container(0, 0, objs).setDepth(75);
  }

  private showBanner(text: string, color: string): void {
    this.bannerTxt.setText(text).setColor(color).setAlpha(1).setScale(0.62);
    this.tweens.add({ targets: this.bannerTxt, scale: 0.5, duration: 180, ease: 'Back.easeOut' });
  }

  private readP1Input(): InputSnap {
    const t = touchControls.state;
    const tj = touchControls.consumeJust();
    const gp = pollHardwareGamepad(0);
    // 单人模式下同时支持 WASD + 方向键，左右手都能丝滑操作！
    const allowArrows = !this.initData.twoPlayer;
    return {
      left: this.p1Keys.left.isDown || (allowArrows && this.p2Keys.left.isDown) || t.left || gp.left,
      right: this.p1Keys.right.isDown || (allowArrows && this.p2Keys.right.isDown) || t.right || gp.right,
      up: this.p1Keys.up.isDown || (allowArrows && this.p2Keys.up.isDown) || t.up || gp.up,
      down: this.p1Keys.down.isDown || (allowArrows && this.p2Keys.down.isDown) || t.down || gp.down,
      punchJust: Phaser.Input.Keyboard.JustDown(this.p1Keys.punch) || tj.punch || gp.punchJust,
      kickJust: Phaser.Input.Keyboard.JustDown(this.p1Keys.kick) || tj.kick || gp.kickJust,
      sp1Just: Phaser.Input.Keyboard.JustDown(this.p1Keys.sp1) || tj.sp1 || gp.sp1Just,
      sp2Just: Phaser.Input.Keyboard.JustDown(this.p1Keys.sp2) || tj.sp2 || gp.sp2Just,
      rollJust: Phaser.Input.Keyboard.JustDown(this.p1Keys.roll) || tj.roll,
    };
  }

  private readP2HumanInput(): InputSnap {
    const gp = pollHardwareGamepad(1);
    return {
      left: this.p2Keys.left.isDown || gp.left,
      right: this.p2Keys.right.isDown || gp.right,
      up: this.p2Keys.up.isDown || gp.up,
      down: this.p2Keys.down.isDown || gp.down,
      punchJust: Phaser.Input.Keyboard.JustDown(this.p2Keys.punch) || gp.punchJust,
      kickJust: Phaser.Input.Keyboard.JustDown(this.p2Keys.kick) || gp.kickJust,
      sp1Just: Phaser.Input.Keyboard.JustDown(this.p2Keys.sp1) || gp.sp1Just,
      sp2Just: Phaser.Input.Keyboard.JustDown(this.p2Keys.sp2) || gp.sp2Just,
      rollJust: Phaser.Input.Keyboard.JustDown(this.p2Keys.roll),
    };
  }

  private readAiInput(f: FighterRuntime, foe: FighterRuntime, dt: number): InputSnap {
    const inp: InputSnap = {
      left: false, right: false, up: false, down: false,
      punchJust: false, kickJust: false, sp1Just: false, sp2Just: false, rollJust: false,
    };
    if (this.controlMode === 'stand_dummy') return inp;
    const towardRight = foe.x > f.x;
    if (this.controlMode === 'guard_dummy') {
      if (towardRight) inp.left = true; else inp.right = true;
      if (foe.state === 'CROUCH_KICK' || foe.state === 'CROUCH_PUNCH') inp.down = true;
      return inp;
    }

    const dist = Math.abs(foe.x - f.x);
    const aggr = [0.32, 0.56, 0.78][this.initData.difficulty];
    const arch = this.classifyAiArchetype(f.cfg);
    const foeJumping = foe.y < FLOOR_Y - 14;
    const foeRecovering = foe.state === 'HIT' || foe.state === 'DOWN' || foe.state === 'SPECIAL_1' || foe.state === 'SPECIAL_2';

    f.aiTimer -= dt;
    if (f.aiTimer <= 0) {
      f.aiTimer = (arch === 'rushdown' ? 0.18 : 0.28) + Math.random() * 0.22;
      const r = Math.random();
      if (arch === 'zoner') {
        f.aiPlan = dist < 85 ? 'retreat' : dist > 165 ? 'approach' : r < 0.5 ? 'idle' : 'guard';
      } else if (arch === 'rushdown') {
        f.aiPlan = dist > 56 ? 'approach' : r < 0.22 ? 'guard' : 'approach';
      } else if (arch === 'grappler') {
        f.aiPlan = dist > 95 ? 'approach' : r < 0.52 ? 'guard' : 'approach';
      } else {
        f.aiPlan = dist > 125 ? 'approach' : dist < 44 && r < 0.35 ? 'guard' : r < 0.65 ? 'approach' : 'retreat';
      }
    }

    if (f.aiPlan === 'approach') {
      if (towardRight) inp.right = true; else inp.left = true;
    } else if (f.aiPlan === 'retreat' || f.aiPlan === 'guard') {
      if (towardRight) inp.left = true; else inp.right = true;
      if (f.aiPlan === 'guard' && Math.random() < 0.42) inp.down = true;
    }

    // 防空反应（波动型与 Boss 优先起跳/升龙对空！）
    if ((arch === 'zoner' || arch === 'boss') && foeJumping && dist < 90 && Math.random() < aggr * dt * 4.5) {
      inp.sp2Just = true;
      return inp;
    }

    // 满气确反超杀（Boss / 全能型 / 残血反击）
    if (f.meter >= 100 && ((arch === 'boss' && (foeRecovering || dist < 130)) || (f.hp < f.maxHp * 0.45 && dist < 145)) && Math.random() < aggr * dt * 2.4) {
      inp.sp1Just = true;
      return inp;
    }

    if (dist <= 52 && Math.random() < aggr * dt * (arch === 'rushdown' ? 5.6 : arch === 'grappler' ? 3.8 : 4.2)) {
      const k = Math.random();
      if (arch === 'grappler') {
        if (k < 0.35) inp.sp2Just = true;
        else if (k < 0.72) inp.kickJust = true;
        else inp.punchJust = true;
      } else if (arch === 'rushdown') {
        if (k < 0.45) inp.punchJust = true;
        else if (k < 0.76) inp.kickJust = true;
        else if (k < 0.90) inp.sp1Just = true;
        else inp.sp2Just = true;
      } else {
        if (k < 0.42) inp.punchJust = true;
        else if (k < 0.78) inp.kickJust = true;
        else inp.sp2Just = true;
      }
    } else if (dist > 78 && dist < 240 && Math.random() < aggr * dt * (arch === 'zoner' ? 3.0 : arch === 'boss' ? 2.1 : 1.15)) {
      if (Math.random() < (arch === 'zoner' ? 0.85 : 0.60)) inp.sp1Just = true;
      else inp.sp2Just = true;
    } else if (arch === 'rushdown' && dist > 60 && dist < 140 && Math.random() < aggr * dt * 0.85) {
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

  private getCurrentFrameData(f: FighterRuntime): ActionFrameData | null {
    const fd = f.cfg.frameData;
    if (!fd) return null;
    const slot = resolveSlotForState(f.cfg, f.state);
    const list = fd.actions[slot];
    if (!list || list.length === 0) return null;
    const idx = Math.max(0, Math.min(list.length - 1, f.fdFrameIdx));
    return list[idx];
  }

  private toWorldBox(f: FighterRuntime, b: BoxRect): { x1: number; y1: number; x2: number; y2: number } {
    const sc = f.cfg.scale;
    const rx1 = b[0] * sc * f.facing;
    const rx2 = b[2] * sc * f.facing;
    return {
      x1: f.x + Math.min(rx1, rx2),
      y1: f.y + b[1] * sc,
      x2: f.x + Math.max(rx1, rx2),
      y2: f.y + b[3] * sc,
    };
  }

  private getWorldPushbox(f: FighterRuntime): { x1: number; y1: number; x2: number; y2: number } {
    const hw = f.cfg.pushboxW * 0.5;
    const h = f.state === 'CROUCH' || f.state === 'CROUCH_BLOCK' || f.state === 'CROUCH_PUNCH' || f.state === 'CROUCH_KICK'
      ? f.cfg.pushboxH * 0.65
      : f.cfg.pushboxH;
    return { x1: f.x - hw, y1: f.y - h, x2: f.x + hw, y2: f.y };
  }

  private getWorldHurtboxes(f: FighterRuntime): Array<{ x1: number; y1: number; x2: number; y2: number }> {
    const af = this.getCurrentFrameData(f);
    if (af && af.clsn2 && af.clsn2.length > 0) {
      return af.clsn2.map((b) => this.toWorldBox(f, b));
    }
    const isCrouch = f.state === 'CROUCH' || f.state === 'CROUCH_BLOCK' || f.state === 'CROUCH_PUNCH' || f.state === 'CROUCH_KICK';
    const hw = f.cfg.pushboxW * 0.58;
    const h = isCrouch ? f.cfg.targetVisualHeight * 0.64 : f.cfg.targetVisualHeight * 0.94;
    return [{ x1: f.x - hw, y1: f.y - h, x2: f.x + hw, y2: f.y }];
  }

  private getWorldHitboxes(f: FighterRuntime): Array<{ x1: number; y1: number; x2: number; y2: number }> {
    const af = this.getCurrentFrameData(f);
    if (af && af.clsn1 && af.clsn1.length > 0) {
      return af.clsn1.map((b) => this.toWorldBox(f, b));
    }
    // 无原生 clsn1 帧时按 renderScale 生成严格前向 AABB 攻击框（不再使用粗暴中心距离！）
    const h = f.cfg.targetVisualHeight;
    const reach =
      f.state === 'KICK_FAR' || f.state === 'KICK_CLOSE' || f.state === 'CROUCH_KICK' ? h * 0.78 :
      f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER' ? h * 0.80 :
      h * 0.68;
    const attackStates: FState[] = [
      'PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE',
      'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK', 'THROW',
    ];
    if (attackStates.includes(f.state) || (f.activeSkill && (f.activeSkill.type === 'dash_strike' || f.activeSkill.type === 'anti_air' || f.activeSkill.type === 'grab'))) {
      const yTop = f.state === 'CROUCH_KICK' ? f.y - h * 0.34 : f.y - h * 0.78;
      const yBot = f.state === 'JUMP_ATK' ? f.y - h * 0.10 : f.state === 'CROUCH_KICK' ? f.y : f.y - h * 0.28;
      const rx1 = f.facing === 1 ? f.x : f.x - reach;
      const rx2 = f.facing === 1 ? f.x + reach : f.x;
      return [{ x1: rx1, y1: yTop, x2: rx2, y2: yBot }];
    }
    return [];
  }

  private getIntersectionCenter(
    a: { x1: number; y1: number; x2: number; y2: number },
    b: { x1: number; y1: number; x2: number; y2: number }
  ): { x: number; y: number } {
    return {
      x: (Math.max(a.x1, b.x1) + Math.min(a.x2, b.x2)) * 0.5,
      y: (Math.max(a.y1, b.y1) + Math.min(a.y2, b.y2)) * 0.5,
    };
  }

  private findHitIntersection(att: FighterRuntime, def: FighterRuntime): { x: number; y: number } | null {
    const hitboxes = this.getWorldHitboxes(att);
    const hurtboxes = this.getWorldHurtboxes(def);
    for (const hb of hitboxes) {
      for (const db of hurtboxes) {
        if (this.rectsOverlap(hb, db)) {
          return this.getIntersectionCenter(hb, db);
        }
      }
    }
    return null;
  }

  private rectsOverlap(
    a: { x1: number; y1: number; x2: number; y2: number },
    b: { x1: number; y1: number; x2: number; y2: number }
  ): boolean {
    return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
  }

  private checkAttackHit(att: FighterRuntime, def: FighterRuntime, _fallbackRangeX: number, _fallbackRangeY: number): boolean {
    return this.findHitIntersection(att, def) !== null;
  }

  private setState(f: FighterRuntime, st: FState, total?: number): void {
    const animKey = resolveAnimKey(f.cfg, st);
    const animDur = getAnimDurationSec(this, animKey, 0.25);
    const prev = f.state;
    f.state = st;
    f.stateTimer = 0;
    f.fdTickAccum = 0;
    f.fdFrameIdx = 0;
    f.stateTotal = total !== undefined ? total : Math.max(0.16, Math.min(0.65, animDur));
    f.hitDone = false;
    f.projSpawned = false;
    f.attackHitId = this.nextGlobalHitId++;
    f.hitTargets.clear();
    if (st !== 'THROW' && st !== 'THROWN') {
      f.visualRot = 0;
      f.sprite.setRotation(0);
    }
    if (st !== 'SPECIAL_1' && st !== 'SPECIAL_2' && st !== 'SUPER') {
      f.activeSkill = null;
      f.dashHitsLeft = 0;
    }
    if (st !== 'THROW' && st !== 'SPECIAL_2' && st !== 'SUPER') {
      f.grabActive = false;
    }
    if (st !== 'RUN') {
      f.isRunning = false;
    }
    // 非循环动作每次切换都强制从第 0 帧重新播放，确保连击出拳/踢腿/受击每下都有完整摆动
    const forceRestartStates: FState[] = [
      'PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE',
      'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK',
      'SPECIAL_1', 'SPECIAL_2', 'SUPER', 'THROW', 'THROWN', 'HIT', 'DOWN', 'GETUP', 'WIN', 'LOSE', 'JUMP',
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

  private spawnSharedHitBurst(x: number, y: number, color: number, fighterKey: string, isSuper = false): void {
    // 为全部 71 位角色提供统一高清 M.U.G.E.N 爆裂星芒精灵（cvsryu 7005 / sf6_guile 1007！）
    const useSf6 = fighterKey.startsWith('sf6_');
    const texKey = useSf6 && this.textures.exists('shared_proj_hit_sf6') ? 'shared_proj_hit_sf6' : 'shared_proj_hit_cvs';
    const animKey = `${texKey}:burst`;
    if (!this.textures.exists(texKey) || !this.anims.exists(animKey)) return;

    const sp = this.add.sprite(x, y, texKey, '0').setDepth(32);
    sp.setBlendMode(Phaser.BlendModes.ADD);
    sp.setTint(color === 0x000000 ? 0xffffff : color);
    sp.setScale(isSuper ? (useSf6 ? 1.08 : 1.02) : (useSf6 ? 0.80 : 0.72));
    sp.play(animKey);
    sp.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sp.destroy());
  }

  private spawnEnergyExplosion(x: number, y: number, color: number, isSuper = false, fighterKey = ''): void {
    // 1. 真实街机精灵爆裂星芒层（全 71 角色无遗漏！）
    this.spawnSharedHitBurst(x, y, color, fighterKey, isSuper);

    // 2. 叠加高能核心闪光 + 双层冲击环 + 四散火星
    const coreR = isSuper ? 16 : 10;
    const ringR = isSuper ? 26 : 16;
    const core = this.add.circle(x, y, coreR, 0xffffff, 0.88).setDepth(30);
    const halo = this.add.circle(x, y, ringR, color, 0.50).setDepth(29);
    const ring = this.add.graphics({ x, y }).setDepth(31);
    ring.lineStyle(isSuper ? 3 : 2, 0xfef08a, 0.92);
    ring.strokeCircle(0, 0, isSuper ? 13 : 8);
    ring.lineStyle(isSuper ? 2 : 1.3, color, 0.86);
    ring.strokeCircle(0, 0, isSuper ? 20 : 13);

    this.tweens.add({ targets: core, scale: isSuper ? 2.3 : 1.8, alpha: 0, duration: isSuper ? 220 : 140, onComplete: () => core.destroy() });
    this.tweens.add({ targets: halo, scale: isSuper ? 2.7 : 2.0, alpha: 0, duration: isSuper ? 280 : 190, onComplete: () => halo.destroy() });
    this.tweens.add({ targets: ring, scale: isSuper ? 2.3 : 1.8, alpha: 0, rotation: 0.35, duration: isSuper ? 240 : 180, onComplete: () => ring.destroy() });

    const shards = isSuper ? 10 : 6;
    for (let i = 0; i < shards; i++) {
      const a = (Math.PI * 2 * i) / shards + (Math.random() - 0.5) * 0.4;
      const dist = (isSuper ? 34 : 20) + Math.random() * (isSuper ? 24 : 14);
      const sz = isSuper ? 3.0 : 2.0;
      const dot = this.add.circle(x, y, sz, i % 2 === 0 ? 0xfef08a : color, 0.95).setDepth(30);
      this.tweens.add({
        targets: dot,
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        alpha: 0,
        scale: 0.4,
        duration: (isSuper ? 260 : 190) + Math.random() * 80,
        onComplete: () => dot.destroy(),
      });
    }
    this.cameras.main.shake(isSuper ? 180 : 110, isSuper ? 0.015 : 0.009);
  }

  private spawnBloodSplash(x: number, y: number, dir: 1 | -1, heavy: boolean): void {
    // 近战受击飞溅血雾/红芒（取代刺眼的全身闪白！）
    const slash = this.add.graphics({ x, y }).setDepth(29);
    slash.lineStyle(heavy ? 3 : 2, 0xdc2626, 0.95);
    slash.lineBetween(-dir * 8, -10, dir * (heavy ? 20 : 13), heavy ? 10 : 7);
    slash.lineStyle(heavy ? 2 : 1.2, 0xfca5a5, 0.9);
    slash.lineBetween(-dir * 4, -7, dir * (heavy ? 15 : 10), heavy ? 7 : 5);
    this.tweens.add({ targets: slash, scale: 1.5, alpha: 0, duration: 150, onComplete: () => slash.destroy() });

    const count = heavy ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const ang = (Math.random() - 0.5) * 1.15;
      const speed = (heavy ? 22 : 14) + Math.random() * (heavy ? 26 : 16);
      const r = 1.6 + Math.random() * (heavy ? 2.1 : 1.4);
      const col = i % 3 === 0 ? 0xfb7185 : i % 2 === 0 ? 0xef4444 : 0x991b1b;
      const drop = this.add.circle(x, y, r, col, 0.92).setDepth(29);
      this.tweens.add({
        targets: drop,
        x: x + Math.cos(ang) * speed * dir,
        y: y + Math.sin(ang) * speed + 14,
        alpha: 0,
        scale: 0.5,
        duration: 210 + Math.random() * 140,
        ease: 'Quad.easeOut',
        onComplete: () => drop.destroy(),
      });
    }
  }

  private spawnImpactSpark(x: number, y: number, heavy: boolean, isBlock = false): void {
    const g = this.add.graphics({ x, y }).setDepth(29);
    if (isBlock) {
      // 蓝色防御六边冲击波
      g.lineStyle(2, 0x7dd3fc, 0.95);
      g.strokeCircle(0, 0, 8);
      g.lineStyle(1.5, 0xffffff, 0.9);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        g.lineBetween(Math.cos(a) * 4, Math.sin(a) * 4, Math.cos(a) * 14, Math.sin(a) * 14);
      }
      this.tweens.add({ targets: g, scale: 1.85, alpha: 0, duration: 150, onComplete: () => g.destroy() });
      return;
    }

    // 街机锐利星核 + 高精羽化扩散冲击环（已废除旧版 Graphics 几何火花！）
    this.layeredVfx.spawnHeavyImpact(this.p1.cfg.key, x, y, heavy ? 'heavy' : 'light');
    g.destroy();
  }

  private triggerSuperFlash(f: FighterRuntime, title: string): void {
    // 使用独立 SuperVfxManager（“一角一套”专属 12 种招式结构 + 三色方案 + Cut-In + 专属节奏与音效层！）
    const pKey = `portrait_${f.cfg.key}`;
    const superCfg = this.superVfx.triggerSuperFlash({
      x: f.x,
      y: f.y - f.cfg.targetVisualHeight * 0.55,
      color: f.cfg.superVfxColor,
      title,
      fighterId: f.id,
      fighterKey: f.cfg.key,
      facing: f.facing,
      portraitKey: this.textures.exists(pKey) ? pKey : undefined,
      durationSec: 0.35,
    });
    const freezeSec = superCfg ? Math.max(0.24, superCfg.pacing.flashFrames / 60) : 0.35;
    const foe = f.id === 1 ? this.p2 : this.p1;
    // 严格按角色专属 spatialMode 释放（SKY_DROP 天降 / MID_TORSO 胸口平射 / RISING_ANTI_AIR 升空 / AIRBORNE_DIVE 斜下 / FULLSCREEN_AERIAL 全屏空中 / GROUND_WAVE 地波！）
    this.layeredVfx.spawnSpatialSuper({
      fighterKey: f.cfg.key,
      fighterX: f.x,
      fighterY: f.y,
      fighterHeight: f.cfg.targetVisualHeight,
      targetX: foe.x,
      facing: f.facing,
    });
    this.hitstopTimer = Math.max(this.hitstopTimer, freezeSec);
  }

  private startSkill(f: FighterRuntime, slot: 'special_1' | 'special_2' | 'super'): void {
    const rawSk = f.cfg.skills[slot];
    // 纯近战肉搏规则：开启后禁止生成任何飞行道具，转为短距近身突击/破防拳！
    const sk: SkillDef =
      this.initData.noProjectiles && rawSk.type === 'projectile'
        ? {
            ...rawSk,
            name: `${rawSk.name}·突击`,
            type: 'dash_strike',
            speed: 195,
            duration: 0.28,
            hits: 1,
          }
        : rawSk;
    const onGround = f.y >= FLOOR_Y - 2;
    // 防飞出屏幕：升龙/突进/地波/抓投必须在地面触发，严禁空中无限连按飞天！
    if (slot !== 'super' && !onGround && sk.type !== 'projectile') return;
    if (slot !== 'super' && f.skillCooldown > 0) return;

    f.activeSkill = sk;
    f.skillCooldown = slot === 'super' ? 0.35 : 0.22;
    // 起手无敌帧：升龙 8f / 超杀 12f，避免被轻拳随便打断！
    if (sk.invulnFrames && sk.invulnFrames > 0) {
      f.invulnTimer = Math.max(f.invulnTimer, sk.invulnFrames / 60);
    }
    const st: FState = slot === 'super' ? 'SUPER' : slot === 'special_1' ? 'SPECIAL_1' : 'SPECIAL_2';
    const animKey = resolveAnimKey(f.cfg, st);
    const animDur = getAnimDurationSec(this, animKey, 0.38);
    const dur =
      sk.type === 'dash_strike'
        ? Math.max((sk.duration ?? 0.32) + 0.10, Math.min(0.60, animDur))
        : sk.type === 'anti_air'
        ? 0.56
        : Math.max(0.36, Math.min(0.58, animDur));
    this.setState(f, st, dur);
    voiceManager.play(f.cfg.key, slot, slot === 'super' ? 0.96 : 0.88);
    if (slot === 'super') {
      sfx.special();
      musicEngine.playFighterMotif(f.cfg.key, false);
    }
    this.spawnDust(f.x, FLOOR_Y, 3);

    // 播放原版 M.U.G.E.N 技能附带 Explod 特效图层（统一居中对齐并约束在角色周身！）
    const fxSpec = f.cfg.fxSpec;
    const fxSlot = fxSpec?.fxAnims?.[slot];
    if (fxSpec && fxSlot?.explods && this.textures.exists(fxSpec.key)) {
      for (const ex of fxSlot.explods) {
        const clampedOx = Phaser.Math.Clamp(ex.offsetX ?? 10, -14, 34) * f.facing;
        const clampedOy = Phaser.Math.Clamp(ex.offsetY ?? -Math.round(f.cfg.targetHeight * 0.50), -Math.round(f.cfg.targetHeight * 0.85), -14);
        this.spawnExplod(f, fxSpec.key, { ...ex, offsetX: Math.abs(clampedOx), offsetY: clampedOy }, f.x + clampedOx, f.y + clampedOy, true);
      }
    }

    if (slot === 'super') {
      f.meter = 0;
      this.triggerSuperFlash(f, sk.name);
      this.cameras.main.flash(140, 255, 245, 190, false);
    } else {
      this.showFloatingText(f.x, f.y - 62, sk.name, '#7de8ff');
    }

    if (sk.type === 'anti_air') {
      f.vy = Math.max(-210, (sk.jumpVy ?? -215) * 0.86);
      f.vx = f.facing * (sk.speed ?? 88) * 0.85;
    } else if (sk.type === 'dash_strike') {
      f.vx = f.facing * Math.min(230, (sk.speed ?? 220) * 0.86);
      f.vy = -20;
      f.dashHitsLeft = Math.max(1, sk.hits ?? 1);
      f.dashHitCooldown = 0;
    } else {
      f.vx = 0;
    }
  }

  private beginGrabSequence(
    att: FighterRuntime,
    foe: FighterRuntime,
    style: 'slam' | 'bite',
    totalDmg: number,
    hits = 1,
    lifesteal = 0,
    keepState?: FState
  ): boolean {
    if (foe.invulnTimer > 0 || foe.state === 'DOWN' || foe.state === 'THROWN' || foe.y < FLOOR_Y - 18) return false;
    const nowMs = this.time.now;
    att.lastThrowAttemptAt = nowMs;

    // 拆投（Throw Tech）：双方在 7 帧（~116ms）内同时发动投技 -> 互推弹开 + 拆投火花！
    if (nowMs - foe.lastThrowAttemptAt <= 116) {
      att.lastThrowAttemptAt = -9999;
      foe.lastThrowAttemptAt = -9999;
      this.throwSystem.forceReset();
      att.grabActive = false;
      foe.grabActive = false;
      att.vx = -att.facing * 135;
      foe.vx = -foe.facing * 135;
      att.invulnTimer = 0.22;
      foe.invulnTimer = 0.22;
      this.setState(att, 'HIT', 0.20);
      this.setState(foe, 'HIT', 0.20);
      const mx = (att.x + foe.x) * 0.5;
      const my = att.y - att.cfg.targetVisualHeight * 0.55;
      this.layeredVfx.spawnParryBurst(mx, my);
      this.hitstopTimer = 0.065;
      sfx.block();
      this.cameras.main.shake(95, 0.008);
      this.showFloatingText(mx, my - 22, 'TECH! 拆投!', '#7dd3fc');
      return false;
    }

    const dur = style === 'bite' ? 0.16 * hits + 0.30 : 0.90;
    if (!keepState) this.setState(att, 'THROW', dur);
    else {
      att.stateTimer = 0;
      att.stateTotal = dur;
    }
    this.setState(foe, 'THROWN', dur + 0.15);
    att.grabActive = true;
    att.grabStyle = style;
    att.grabHitsLeft = Math.max(1, hits);
    att.grabTotalHits = Math.max(1, hits);
    att.grabTimer = 0.08;
    att.grabPerHitDmg = Math.max(2, Math.round(totalDmg / Math.max(1, hits)));
    att.grabLifesteal = lifesteal;

    const dbg = this.throwSystem.start(
      att,
      foe,
      FLOOR_Y,
      LEFT_WALL,
      RIGHT_WALL,
      style === 'bite' ? 'bite' : undefined,
      hits
    );
    // 抓取定格（Catch & Lock）：微顿帧 + vfx_core_star/shock_ring 抓握火花
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.075);
    this.layeredVfx.spawnGrabSpark(dbg.anchorX, dbg.anchorY);
    voiceManager.play(att.cfg.key, 'special_2', 0.88);
    sfx.special();
    const label = dbg.style === 'bite' ? '锁喉狂咬!' : dbg.style === 'suplex' ? '背摔!' : '过肩摔!';
    this.showFloatingText(att.x, att.y - 62, label, dbg.style === 'bite' ? '#fb7185' : '#f0abfc');
    return true;
  }

  private startThrow(att: FighterRuntime, foe: FighterRuntime): void {
    // 拉斐尔近身投技也触发招牌咬人吸血！
    if (att.cfg.key === 'raph') {
      this.beginGrabSequence(att, foe, 'bite', 16, 4, 3);
    } else {
      this.beginGrabSequence(att, foe, 'slam', 14, 1, 0);
    }
  }

  private showFloatingText(x: number, y: number, txt: string, color: string): void {
    const t = addCrispText(this, x, y, txt, 9, {
      color,
      stroke: '#000',
      strokeThickness: 1.5,
    }).setOrigin(0.5).setDepth(50);
    this.tweens.add({
      targets: t,
      y: y - 22,
      alpha: 0,
      duration: 580,
      onComplete: () => t.destroy(),
    });
  }

  private spawnExplod(
    owner: FighterRuntime,
    fxKey: string,
    seq: FxSeqData,
    baseX: number,
    baseY: number,
    followOwner: boolean
  ): void {
    if (!seq.frames || seq.frames.length === 0 || !this.textures.exists(fxKey)) return;
    const f0 = seq.frames[0];
    const sp = this.add.sprite(baseX, baseY, fxKey, String(f0.frame)).setDepth(Math.min(28, Math.max(13, 12 + (seq.layer ?? 6))));
    const fr = this.textures.getFrame(fxKey, String(f0.frame));
    const desiredH = owner.cfg.targetHeight * 0.78;
    const rawH = Math.max(16, fr?.height || 40);
    const sc = Phaser.Math.Clamp(desiredH / rawH, 0.35, 1.35);
    sp.setScale(sc);
    if (seq.additive) sp.setBlendMode(Phaser.BlendModes.ADD);
    sp.setOrigin(0.5, 0.5);
    const flip = Boolean(f0.flipH) ? owner.facing === 1 : owner.facing === -1;
    sp.setFlipX(flip);
    this.explods.push({
      sprite: sp,
      owner,
      seq,
      facing: owner.facing,
      baseX: Phaser.Math.Clamp(baseX, LEFT_WALL, RIGHT_WALL),
      baseY: Phaser.Math.Clamp(baseY, TOP_CEILING, FLOOR_Y - 12),
      scale: sc,
      frameIdx: 0,
      tickAccum: 0,
      followOwner,
    });
  }

  private updateExplods(dt: number): void {
    for (let i = this.explods.length - 1; i >= 0; i--) {
      const ex = this.explods[i];
      ex.tickAccum += dt * ANIM_FPS_PACE;
      const cur = ex.seq.frames[Math.min(ex.frameIdx, ex.seq.frames.length - 1)];
      const durTicks = Math.max(1, cur?.ticks || 3);
      if (ex.tickAccum >= durTicks) {
        ex.tickAccum -= durTicks;
        ex.frameIdx += 1;
        if (ex.frameIdx >= ex.seq.frames.length) {
          ex.sprite.destroy();
          this.explods.splice(i, 1);
          continue;
        }
      }
      const af = ex.seq.frames[ex.frameIdx];
      if (ex.sprite.frame.name !== String(af.frame)) ex.sprite.setFrame(String(af.frame));
      const flip = Boolean(af.flipH) ? ex.facing === 1 : ex.facing === -1;
      ex.sprite.setOrigin(0.5, 0.5);
      ex.sprite.setFlipX(flip);
      const px = ex.followOwner ? ex.owner.x + (ex.seq.offsetX ?? 0) * ex.facing : ex.baseX;
      const py = ex.followOwner ? ex.owner.y + (ex.seq.offsetY ?? -Math.round(ex.owner.cfg.targetHeight * 0.5)) : ex.baseY;
      ex.sprite.setPosition(
        Math.round(Phaser.Math.Clamp(px, LEFT_WALL - 8, RIGHT_WALL + 8)),
        Math.round(Phaser.Math.Clamp(py, TOP_CEILING, FLOOR_Y - 10))
      );
    }
  }

  private spawnFxProjectile(f: FighterRuntime, sk: SkillDef): void {
    if (this.initData.noProjectiles) return;
    const nowMs = this.time.now;
    f.projHistory = f.projHistory.filter((t) => nowMs - t <= 1500);
    const isSpam = f.projHistory.length >= 2;
    f.projHistory.push(nowMs);
    f.lastProjSpam = isSpam;
    if (isSpam) {
      f.stateTotal += 0.085; // 连续发波超过2次：收招硬直增加 ~5 帧
      this.showFloatingText(f.x, f.y - 68, '发波衰减!', '#cbd5e1');
    } else {
      f.meter = Math.min(100, f.meter + 3);
    }

    const isSuper = f.state === 'SUPER';
    const slotKey = f.state === 'SUPER' ? 'super' : f.state === 'SPECIAL_2' ? 'special_2' : 'special_1';
    const fxSpec = f.cfg.fxSpec;
    const fxProj = fxSpec?.fxAnims?.[slotKey]?.proj;
    const fxProjHit = fxSpec?.fxAnims?.[slotKey]?.projHit;

    // 优先使用从动作包提取的真实 M.U.G.E.N 飞行道具 / 大招波束逐帧动画（放大 30% 更震撼且严格对齐手部高度！）
    if (fxSpec && fxProj && fxProj.frames.length > 0 && this.textures.exists(fxSpec.key)) {
      const f0 = fxProj.frames[0];
      const fr = this.textures.getFrame(fxSpec.key, String(f0.frame));
      const rawH = Math.max(10, fr?.height || 36);
      const targetVisH = isSuper
        ? Math.min(82, f.cfg.targetHeight * 1.12)
        : Math.min(56, f.cfg.targetHeight * 0.78);
      const sc = Phaser.Math.Clamp(targetVisH / rawH, 0.42, 2.05);
      const visH = rawH * sc;

      // 全人物统一物理对齐：贴地波贴紧地面，标准气功/波束精准对齐角色手掌高度（绝不飞在天上！）
      const isGroundProj =
        /地冰|烈风|震荡|全垒打|冲击波|地波/.test(sk.name) ||
        f.cfg.key === 'shredder' ||
        (f.cfg.key === 'cvsgeese' && slotKey === 'special_1');
      const startX = Phaser.Math.Clamp(
        f.x + f.facing * Math.max(26, Math.round(f.cfg.targetHeight * 0.50)),
        LEFT_WALL,
        RIGHT_WALL
      );
      const startY = isGroundProj
        ? FLOOR_Y - Math.max(18, Math.round(visH * 0.44))
        : Math.max(TOP_CEILING + 8, Math.round(f.y - f.cfg.targetHeight * 0.56));

      // 掌心出手闪光环（视觉上紧紧连住手部发波瞬间！）
      const muzzle = this.add.circle(startX, startY, isSuper ? 12 : 7, sk.color, 0.85).setDepth(27);
      this.tweens.add({ targets: muzzle, scale: isSuper ? 2.6 : 1.9, alpha: 0, duration: 130, onComplete: () => muzzle.destroy() });

      const sp = this.add.sprite(startX, startY, fxSpec.key, String(f0.frame)).setDepth(isSuper ? 26 : 24);
      sp.setScale(sc);
      if (fxProj.additive) sp.setBlendMode(Phaser.BlendModes.ADD);
      sp.setOrigin(0.5, 0.5);
      const flip = Boolean(f0.flipH) ? f.facing === 1 : f.facing === -1;
      sp.setFlipX(flip);

      const hitW = fr ? Math.max(26, Math.min(76, fr.width * sc * 0.74)) : 34;
      const hitH = Math.max(22, Math.min(68, visH * 0.78));
      const baseSpeed = (fxProj.velX ?? sk.speed ?? 230) * PROJ_SPEED_SCALE;

      this.projectiles.push({
        owner: f.id,
        obj: sp,
        x: startX,
        y: startY,
        vx: f.facing * Math.max(135, Math.min(250, baseSpeed)),
        facing: f.facing,
        dmg: sk.dmg,
        hitW,
        hitH,
        spinSpeed: 0,
        life: 2.2,
        color: sk.color,
        fxKey: fxSpec.key,
        fxSeq: fxProj,
        fxHitSeq: fxProjHit,
        fxScale: sc,
        fxFrameIdx: 0,
        fxTickAccum: 0,
        isSpam,
      });
      return;
    }

    const spec = inferProjectileSpec(f.cfg.key, sk, isSuper);
    const startX = Phaser.Math.Clamp(f.x + f.facing * 26, LEFT_WALL, RIGHT_WALL);
    const startY = Math.max(TOP_CEILING + 8, Math.round(f.y - f.cfg.targetHeight * 0.56));
    const muzzle = this.add.circle(startX, startY, isSuper ? 11 : 6, sk.color, 0.85).setDepth(27);
    this.tweens.add({ targets: muzzle, scale: isSuper ? 2.4 : 1.8, alpha: 0, duration: 120, onComplete: () => muzzle.destroy() });
    const obj = createProjectileVisual(this, startX, startY, f.facing, sk.color, spec, isSuper);
    obj.setScale(f.facing * (isSuper ? 1.25 : 1.05), isSuper ? 1.25 : 1.05);

    this.projectiles.push({
      owner: f.id,
      obj,
      x: startX,
      y: startY,
      vx: f.facing * ((sk.speed ?? 225) * PROJ_SPEED_SCALE),
      facing: f.facing,
      dmg: sk.dmg,
      hitW: spec.hitW * 1.2,
      hitH: spec.hitH * 1.2,
      spinSpeed: spec.spinSpeed,
      life: 2.1,
      color: sk.color,
      isSpam,
    });
  }

  private spawnGroundWave(f: FighterRuntime, foe: FighterRuntime, sk: SkillDef): void {
    const count = sk.count ?? 4;
    const spacing = sk.spacing ?? 28;
    const delay = sk.delayMs ?? 90;
    const facing = f.facing;
    const baseX = f.x;
    const waveShape = inferWaveShape(f.cfg.key, sk);
    const hitHeight = waveShape === 'volt_pillar' ? 120 : 34;

    for (let i = 1; i <= count; i++) {
      this.time.delayedCall(i * delay, () => {
        if (this.phase !== 'FIGHT') return;
        const sx = baseX + facing * (i * spacing);
        if (sx < LEFT_WALL - 10 || sx > RIGHT_WALL + 10) return;

        // 五层复合重粒子喷涌（浓烟底衬 + 元素主柱 + 横向冲击环 + 滞留龟裂 + 重力弹跳碎石火星！）
        this.layeredVfx.spawnGroundEruption(f.cfg.key, sx, f.state === 'SUPER');

        if (Math.abs(foe.x - sx) <= 22 && foe.y >= FLOOR_Y - hitHeight && foe.invulnTimer <= 0) {
          this.layeredVfx.spawnHeavyImpact(f.cfg.key, sx, Math.min(foe.y - 24, FLOOR_Y - 22), f.state === 'SUPER' ? 'super' : 'heavy');
          this.applyHit(f, foe, Math.ceil(sk.dmg * 0.65), true, 108);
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
    unblockable = false,
    guardType: GuardHeight = 'mid',
    customSpark?: { x: number; y: number }
  ): void {
    if (this.phase !== 'FIGHT' || def.invulnTimer > 0 || def.state === 'DOWN') return;

    // 精确使用攻击框与受击框交集中心生成火花！
    const hitPt = customSpark ?? this.findHitIntersection(att, def) ?? { x: (att.x + def.x) * 0.5, y: def.y - def.cfg.targetVisualHeight * 0.55 };
    const sparkX = hitPt.x;
    const sparkY = hitPt.y;

    // 精准弹反（Parry / Just Guard）：命中前 4~6 帧（~105ms）内按下防御 -> 0 掉血/0 磨血 + 弹反硬直 + 大幅涨气！
    const nowMs = this.time.now;
    const canParryState = def.state !== 'HIT' && def.state !== 'DIZZY' && def.state !== 'THROWN' && def.state !== 'LOSE';
    if (!unblockable && canParryState && nowMs - def.blockStartTime <= 105) {
      def.blockStartTime = -9999;
      def.meter = Math.min(100, def.meter + 18);
      def.guardMeter = Math.max(0, def.guardMeter - 20);
      def.invulnTimer = Math.max(def.invulnTimer, 0.16);
      this.hitstopTimer = 0.065;
      this.layeredVfx.spawnParryBurst(sparkX, sparkY);
      sfx.parry();
      this.cameras.main.shake(90, 0.008);
      this.showFloatingText(def.x, def.y - 58, 'PARRY!', '#fde047');
      if (att.state !== 'SUPER') {
        this.setState(att, 'HIT', 0.34); // 让攻击方额外承受 8~12 帧硬直确反窗口
        att.vx = -att.facing * 52;
      }
      return;
    }

    // 区分防御高度：下段(low)需蹲防、上段/跳攻(high)需站防、中段(mid)皆可！
    const standBlock = def.state === 'BLOCK';
    const crouchBlock = def.state === 'CROUCH_BLOCK';
    const isGuarding =
      !unblockable &&
      ((guardType === 'low' && crouchBlock) ||
        (guardType === 'high' && standBlock) ||
        (guardType === 'mid' && (standBlock || crouchBlock)));
    if (isGuarding) {
      const chip = Math.max(1, Math.floor(dmg * 0.18));
      def.hp = Math.max(1, def.hp - chip);
      def.guardMeter = Math.min(100, def.guardMeter + (heavy ? 24 : 12));
      def.shakeAmp = 1.5;
      // 角落防御推力反作用：退无可退时推开进攻方！
      const defAtWall = def.x <= LEFT_WALL + 4 || def.x >= RIGHT_WALL - 4;
      if (defAtWall) att.vx = -att.facing * 72;
      else def.vx = att.facing * 62;
      def.meter = Math.min(100, def.meter + 6);
      att.meter = Math.min(100, att.meter + 5 * (att.lastProjSpam ? 0.4 : 1));
      this.hitstopTimer = heavy ? 0.05 : 0.03;
      sfx.block();
      this.spawnImpactSpark(sparkX, sparkY, heavy, true);
      if (def.guardMeter >= 100) {
        // 破防大硬直 + 棱面碎玻璃崩裂特效！
        def.guardMeter = 0;
        this.setState(def, 'DIZZY', 0.96);
        this.layeredVfx.spawnGuardCrush(sparkX, sparkY);
        sfx.crush();
        this.cameras.main.shake(175, 0.014);
        this.showFloatingText(def.x, def.y - 58, 'CRUSH!', '#f87171');
      } else {
        this.showFloatingText(def.x, def.y - 44, '格挡', '#93c5fd');
      }
      return;
    }

    // 破招检测 & 空中受击检测
    const isCounter =
      def.state === 'PUNCH_FAR' || def.state === 'PUNCH_CLOSE' ||
      def.state === 'KICK_FAR' || def.state === 'KICK_CLOSE' ||
      def.state === 'CROUCH_PUNCH' || def.state === 'CROUCH_KICK';
    const isAirHit = def.y < FLOOR_Y - 12;
    // 连段伤害递减保护 + 生存模式攻击增益
    att.combo += 1;
    att.comboTimer = 1.35;
    const scale = Math.max(0.42, 1 - (att.combo - 1) * 0.08);
    const finalDmg = Math.max(2, Math.round(dmg * DMG_SCALE * att.atkMul * (isCounter ? 1.2 : 1) * scale));

    def.hp = Math.max(0, def.hp - finalDmg);
    def.whiteFlashTimer = 0.034; // 1~2 帧纯白受击闪烁反馈
    def.flashTimer = heavy ? 0.12 : 0.09;
    def.shakeAmp = heavy || isCounter ? 3.2 : 1.8;
    const meterMul = att.lastProjSpam && customSpark ? 0.4 : 1.0;
    att.meter = Math.min(100, att.meter + (heavy ? 16 : 10) * meterMul);
    def.meter = Math.min(100, def.meter + 9);

    // 街机标准三阶顿帧：轻 3~4f / 重 6~8f / 必杀&超杀 10~12f（只冻结角色动作与物理，不冻结 UI）
    const isSuperAtt = att.state === 'SUPER';
    const isSpecialAtt = att.state === 'SPECIAL_1' || att.state === 'SPECIAL_2';
    this.hitstopTimer = isSuperAtt ? 0.185 : isSpecialAtt ? 0.165 : heavy || isCounter ? 0.118 : 0.058;
    if (heavy || isCounter || isSuperAtt || isSpecialAtt) {
      this.cameras.main.shake(isSuperAtt ? 185 : isSpecialAtt ? 140 : 105, isSuperAtt ? 0.015 : 0.009);
    }
    sfx.hit(heavy || isCounter || isSuperAtt);
    voiceManager.play(def.cfg.key, 'hurt', 0.78);

    // 街机反馈：超必杀每次命中必触发 ADD 粒子冲击圆环 + 精灵爆裂星芒 + 终结白闪；普通近战命中触发鲜红受击飞溅
    const hitColor = att.cfg.superVfxColor ?? att.activeSkill?.color ?? 0xffb703;
    if (isSuperAtt) {
      const isFinalHit = def.hp <= 0 || att.dashHitsLeft === 0;
      this.superVfx.spawnSuperHitBurst(sparkX, sparkY, hitColor, isFinalHit);
      this.spawnEnergyExplosion(sparkX, sparkY, hitColor, true, att.cfg.key);
    } else {
      this.spawnBloodSplash(sparkX, sparkY, att.facing, heavy || isCounter);
      if (heavy || isCounter) this.spawnImpactSpark(sparkX, sparkY, true, false);
    }
    if (isCounter) {
      this.showFloatingText(def.x, def.y - 66, 'COUNTER!', '#ff5a5f');
    } else if (isAirHit) {
      this.showFloatingText(def.x, def.y - 66, 'AIR HIT!', '#38bdf8');
    }
    this.showFloatingText(
      def.x,
      def.y - 52,
      `-${finalDmg}`,
      isCounter ? '#ff5a5f' : heavy ? '#fb923c' : '#fef08a'
    );

    if (def.hp <= 0) {
      this.triggerKo(att, def);
      return;
    }

    def.dizzyMeter = Math.min(100, def.dizzyMeter + (heavy ? 30 : 14));
    const defAtWall = def.x <= LEFT_WALL + 5 || def.x >= RIGHT_WALL - 5;

    // 墙角反弹（Wall Bounce）：重击或超杀把对手轰到版边时触发一次轻微弹回追击！
    if ((heavy || isSuperAtt) && defAtWall && !def.wallBouncedInCombo) {
      def.wallBouncedInCombo = true;
      def.hasBounced = false;
      this.setState(def, 'DOWN', 0.64);
      def.vx = -att.facing * 95;
      def.vy = -175;
      def.invulnTimer = 0.08; // 允许追击一套短连段
      const wx = def.x <= LEFT_WALL + 8 ? LEFT_WALL + 2 : RIGHT_WALL - 2;
      this.layeredVfx.spawnWallBounce(wx, def.y - 28, att.facing);
      sfx.wallBounce();
      this.cameras.main.shake(140, 0.012);
      this.showFloatingText(def.x, def.y - 62, 'WALL BOUNCE!', '#fb923c');
      return;
    }

    if (heavy && dmg >= 10) {
      def.dizzyMeter = 0;
      def.hasBounced = false;
      this.setState(def, 'DOWN', 0.58);
      if (defAtWall) att.vx = -att.facing * 88;
      def.vx = att.facing * Math.max(knockback, 128);
      def.vy = -168;
      def.invulnTimer = 0.44;
      this.spawnDust(def.x, FLOOR_Y, 3);
    } else if (def.dizzyMeter >= 100) {
      def.dizzyMeter = 0;
      this.setState(def, 'DIZZY', 0.95);
      def.vx = att.facing * 45;
      this.showFloatingText(def.x, def.y - 60, '眩晕!', '#facc15');
    } else {
      this.setState(def, 'HIT', heavy ? 0.28 : 0.20);
      if (defAtWall) att.vx = -att.facing * 58;
      else def.vx = att.facing * knockback;
    }
  }

  private triggerKo(winner: FighterRuntime, loser: FighterRuntime): void {
    // 强制复位投技轴心/形变与超必杀暗场/镜头缩放，防止 KO 瞬间残留穿帮或黑屏！
    this.throwSystem.forceReset();
    this.superVfx.forceReset();
    this.camZoom = 1.0;
    this.phase = 'KO';
    this.phaseTimer = 1.9;
    winner.roundsWon += 1;
    this.setState(winner, 'WIN', 2.0);
    this.setState(loser, 'LOSE', 2.0);
    loser.vx = winner.facing * 120;
    loser.vy = -175;
    sfx.ko();
    voiceManager.play(loser.cfg.key, 'ko', 0.85);
    this.cameras.main.shake(260, 0.014);
    this.showBanner('K.O.!', '#ff4d6d');
    this.updatePips();
  }

  private resetRound(): void {
    this.throwSystem.forceReset();
    this.superVfx.forceReset();
    this.layeredVfx.clear();
    this.hitstopTimer = 0;
    this.camZoom = 1.0;
    this.projectiles.forEach((p) => p.obj.destroy());
    this.projectiles = [];
    this.explods.forEach((e) => e.sprite.destroy());
    this.explods = [];
    this.roundNum += 1;
    this.roundTimer = ROUND_TIME;

    for (const [f, x, face] of [[this.p1, 118, 1], [this.p2, 308, -1]] as Array<[FighterRuntime, number, 1 | -1]>) {
      f.x = x; f.y = FLOOR_Y; f.vx = 0; f.vy = 0; f.facing = face;
      f.hp = f.maxHp; f.trailHp = f.maxHp; f.invulnTimer = 0; f.combo = 0;
      f.dizzyMeter = 0; f.isRunning = false; f.wasHoldingFwd = false;
      f.grabActive = false; f.dashHitsLeft = 0; f.visualRot = 0;
      this.setState(f, 'IDLE', 0.2);
    }
    this.phase = 'INTRO';
    this.phaseTimer = 1.15;
    const isBossMatch =
      this.classifyAiArchetype(this.p1.cfg) === 'boss' ||
      this.classifyAiArchetype(this.p2.cfg) === 'boss' ||
      /orochi|krauser|sagat/i.test(`${this.p1.cfg.key} ${this.p2.cfg.key} ${this.initData.stageKey}`);
    this.showBanner(`ROUND ${this.roundNum}`, '#ffd166');
    sfx.roundStart();
    musicEngine.playForStage(this.initData.stageKey, isBossMatch);
    voiceManager.play(this.p2.cfg.key, 'intro', 0.66);
  }

  private updatePips(): void {
    this.p1Pips.forEach((p, i) => p.setFillStyle(i < this.p1.roundsWon ? 0x38bdf8 : 0x1e293b));
    this.p2Pips.forEach((p, i) => p.setFillStyle(i < this.p2.roundsWon ? 0xf87171 : 0x1e293b));
  }

  private updateFighterLogic(f: FighterRuntime, foe: FighterRuntime, inp: InputSnap, dt: number): void {
    if (f.invulnTimer > 0) f.invulnTimer -= dt;
    if (f.whiteFlashTimer > 0) f.whiteFlashTimer -= dt;
    if (f.flashTimer > 0) f.flashTimer -= dt;
    if (f.dustCooldown > 0) f.dustCooldown -= dt;
    if (f.skillCooldown > 0) f.skillCooldown -= dt;
    if (f.rollCooldown > 0) f.rollCooldown -= dt;
    if (f.state === 'IDLE' && f.y >= FLOOR_Y - 1) f.wallBouncedInCombo = false;
    // 翻滚闪避进行中（约 14f 无敌穿波 + 4f 收招轻硬直）
    if (f.rollTimer > 0) {
      f.rollTimer -= dt;
      f.x = Phaser.Math.Clamp(f.x + f.vx * dt, LEFT_WALL, RIGHT_WALL);
      if (f.rollTimer < 4 / 60) {
        f.vx *= 0.80;
        f.visualRot *= 0.7;
      } else {
        this.superVfx.maybeEmitAfterimage(f.sprite, 0x2dd4bf);
        f.visualRot = f.rollDir * 0.24;
      }
      if (f.rollTimer <= 0) {
        f.rollTimer = 0;
        f.vx = 0;
        f.visualRot = 0;
        f.sprite.setRotation(0);
        this.setState(f, 'IDLE', 0.14);
      }
      return;
    }
    // 记录最近 10 帧输入历史（供 F1 调试层检查搓招与缓冲）
    if (this.phase === 'FIGHT') {
      const toks: string[] = [];
      if (inp.left) toks.push('←');
      if (inp.right) toks.push('→');
      if (inp.up) toks.push('↑');
      if (inp.down) toks.push('↓');
      if (inp.punchJust) toks.push('P');
      if (inp.kickJust) toks.push('K');
      if (inp.sp1Just) toks.push('L');
      if (inp.sp2Just) toks.push('U');
      const sig = toks.length ? toks.join('') : '·';
      f.inputHist.push(sig);
      if (f.inputHist.length > 10) f.inputHist.shift();
    }
    if (f.comboTimer > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0) f.combo = 0;
    }
    if (f.state !== 'HIT' && f.state !== 'DIZZY' && f.dizzyMeter > 0) {
      f.dizzyMeter = Math.max(0, f.dizzyMeter - dt * 12);
    }
    if (f.state !== 'BLOCK' && f.state !== 'CROUCH_BLOCK' && f.guardMeter > 0) {
      f.guardMeter = Math.max(0, f.guardMeter - dt * 14);
    }

    const onGround = f.y >= FLOOR_Y - 0.5;
    const lockStates: FState[] = [
      'PUNCH_FAR', 'PUNCH_CLOSE', 'KICK_FAR', 'KICK_CLOSE',
      'CROUCH_PUNCH', 'CROUCH_KICK', 'JUMP_ATK',
      'SPECIAL_1', 'SPECIAL_2', 'SUPER', 'THROW', 'THROWN', 'HIT', 'DIZZY', 'DOWN', 'GETUP', 'WIN', 'LOSE',
    ];
    const locked = lockStates.includes(f.state);
    const hasIncomingProj = this.projectiles.some((p) => p.owner !== f.id && Math.abs(p.x - f.x) < 190);
    const nowMs = this.time.now;

    // SOCD（最后按下方向优先）：快速前后拉扯、瞬防、回头反击零迟滞！
    if (inp.left && !f.prevLeft) f.lastHorizDir = -1;
    if (inp.right && !f.prevRight) f.lastHorizDir = 1;
    if (inp.left && !inp.right) f.lastHorizDir = -1;
    else if (inp.right && !inp.left) f.lastHorizDir = 1;
    else if (!inp.left && !inp.right) f.lastHorizDir = 0;
    f.prevLeft = inp.left;
    f.prevRight = inp.right;

    // 12 帧（200ms）输入缓冲窗口：提前按的拳/脚/必杀/跳跃在收招/落地第一帧立即触发！
    if (this.phase === 'FIGHT') {
      if (inp.sp1Just) { f.bufAction = 'sp1'; f.bufExpireAt = nowMs + 205; }
      else if (inp.sp2Just) { f.bufAction = 'sp2'; f.bufExpireAt = nowMs + 205; }
      else if (inp.punchJust) { f.bufAction = 'punch'; f.bufExpireAt = nowMs + 200; }
      else if (inp.kickJust) { f.bufAction = 'kick'; f.bufExpireAt = nowMs + 200; }
      else if (inp.up && !onGround) { f.bufAction = 'jump'; f.bufExpireAt = nowMs + 180; }
      if (f.bufAction !== 'none' && nowMs > f.bufExpireAt) f.bufAction = 'none';
    }

    const effectiveLeft = f.lastHorizDir === -1;
    const effectiveRight = f.lastHorizDir === 1;

    // 经典格斗搓招指令缓冲持续更新（硬直期间也能提前搓招！）
    f.cmdBuf.pushDirection(effectiveLeft, effectiveRight, inp.up, inp.down, f.facing, nowMs);
    const motion = f.cmdBuf.detectMotion(inp.punchJust, inp.kickJust, f.meter, nowMs);

    if (this.phase === 'FIGHT') {
      if (!locked) {
        f.facing = foe.x >= f.x ? 1 : -1;
        const holdingBack = (f.facing === 1 && effectiveLeft) || (f.facing === -1 && effectiveRight);
        const holdingFwd = (f.facing === 1 && effectiveRight) || (f.facing === -1 && effectiveLeft);
        const dist = Math.abs(foe.x - f.x);

        // 记录精确的防御按下边沿时间，供 4~6 帧（~105ms）精准弹反 PARRY! 使用
        if (holdingBack && !f.prevHoldingBack) {
          f.blockStartTime = nowMs;
        }
        f.prevHoldingBack = holdingBack;

        // 翻滚闪避（Roll / Dodge，穿波近身）：PC Shift / 移动端“闪”键
        if (inp.rollJust && onGround && f.rollCooldown <= 0) {
          f.rollDir = holdingBack ? (-f.facing as 1 | -1) : f.facing;
          f.rollTimer = 0.30; // ~18f 总时长：前 14f 无敌，后 4f 收招硬直
          f.rollCooldown = 0.45;
          f.invulnTimer = Math.max(f.invulnTimer, 14 / 60);
          f.vx = f.rollDir * 240;
          f.meter = Math.max(0, f.meter - 4);
          this.layeredVfx.spawnRollDust(f.x, f.rollDir);
          sfx.roll();
          this.showFloatingText(f.x, f.y - 52, '闪避!', '#5eead4');
          return;
        }

        // 双击前跑边沿检测（280ms 宽容窗口）
        if (holdingFwd && !f.wasHoldingFwd) {
          if (nowMs - f.dashLastTap < 280 && f.dashLastDir === f.facing) {
            f.isRunning = true;
            f.dashLastTap = 0;
            this.spawnDust(f.x, FLOOR_Y, 2);
          } else {
            f.dashLastTap = nowMs;
            f.dashLastDir = f.facing;
          }
        } else if (!holdingFwd) {
          f.isRunning = false;
        }
        f.wasHoldingFwd = holdingFwd;

        // 双击后撤闪避（带短暂无敌帧的 KOF/SF 疾退小跳！）
        if (onGround && holdingBack && !f.wasHoldingBack) {
          if (nowMs - f.backTapTime < 260) {
            f.backTapTime = 0;
            f.vx = -f.facing * f.cfg.runSpeed * 1.25;
            f.vy = -115;
            f.invulnTimer = 0.22;
            this.setState(f, 'JUMP', 0.30);
            this.spawnDust(f.x, FLOOR_Y, 2);
            sfx.jump();
            return;
          } else {
            f.backTapTime = nowMs;
          }
        }
        f.wasHoldingBack = holdingBack;

        // 读取即时或缓冲动作
        const useSp1 = inp.sp1Just || f.bufAction === 'sp1';
        const useSp2 = inp.sp2Just || f.bufAction === 'sp2';
        const usePunch = inp.punchJust || f.bufAction === 'punch';
        const useKick = inp.kickJust || f.bufAction === 'kick';
        const useJump = inp.up || (onGround && f.bufAction === 'jump');

        // 出招判定（严格一对一：L=必杀1 / U=特技2 / 满气L=超必杀，绝不按键劫持混淆！）
        if (motion === 'super' || (useSp1 && f.meter >= 100)) {
          f.bufAction = 'none';
          this.startSkill(f, 'super');
        } else if (motion === 'special_2' || useSp2) {
          f.bufAction = 'none';
          this.startSkill(f, 'special_2');
        } else if (motion === 'special_1' || useSp1) {
          f.bufAction = 'none';
          this.startSkill(f, 'special_1');
        } else if (usePunch) {
          f.bufAction = 'none';
          if (!onGround) {
            this.setState(f, 'JUMP_ATK');
            voiceManager.play(f.cfg.key, 'punch', 0.56);
            sfx.whiff();
          } else if (inp.down) {
            this.setState(f, 'CROUCH_PUNCH');
            voiceManager.play(f.cfg.key, 'punch', 0.56);
            sfx.whiff();
          } else if (holdingFwd && dist < 38 && foe.state !== 'DOWN') {
            this.startThrow(f, foe);
          } else {
            this.setState(f, dist < 44 ? 'PUNCH_CLOSE' : 'PUNCH_FAR');
            voiceManager.play(f.cfg.key, 'punch', 0.56);
            sfx.whiff();
          }
        } else if (useKick) {
          f.bufAction = 'none';
          if (!onGround) this.setState(f, 'JUMP_ATK');
          else if (inp.down) this.setState(f, 'CROUCH_KICK');
          else this.setState(f, dist < 46 ? 'KICK_CLOSE' : 'KICK_FAR');
          voiceManager.play(f.cfg.key, 'kick', 0.58);
          sfx.whiff();
        } else if (onGround) {
          const threatNear = (foe.state !== 'IDLE' && foe.state !== 'WALK' && foe.state !== 'WALK_BACK' && dist < 170) || hasIncomingProj;
          if (useJump) {
            f.bufAction = 'none';
            f.vy = f.cfg.jumpVy * 0.90;
            f.vx = (effectiveRight ? 1 : effectiveLeft ? -1 : 0) * f.cfg.walkSpeed * (f.isRunning ? 1.32 : 1.08);
            this.setState(f, 'JUMP', 0.72);
            this.spawnDust(f.x, FLOOR_Y, 2);
            sfx.jump();
          } else if (inp.down) {
            f.vx = 0;
            f.state = holdingBack ? 'CROUCH_BLOCK' : 'CROUCH';
          } else if (holdingBack && threatNear) {
            f.vx = -f.facing * f.cfg.walkSpeed * 0.40;
            f.state = 'BLOCK';
          } else if (effectiveLeft || effectiveRight) {
            const moveDir = effectiveRight ? 1 : -1;
            const fast = holdingFwd && f.isRunning;
            // 略微放缓前后步速，攻防拉扯更从容精准！
            f.vx = moveDir * (fast ? f.cfg.runSpeed * MOVE_SPEED_SCALE : f.cfg.walkSpeed * MOVE_SPEED_SCALE);
            f.state = fast ? 'RUN' : holdingBack ? 'WALK_BACK' : 'WALK';
            if (fast && f.dustCooldown <= 0) {
              this.spawnDust(f.x - f.facing * 8, FLOOR_Y, 1);
              f.dustCooldown = 0.14;
            }
          } else {
            f.vx = 0;
            f.state = 'IDLE';
          }
        } else {
          // 空中微调水平位移，跳踢手感更灵活
          if (effectiveLeft || effectiveRight) {
            const airTarget = (effectiveRight ? 1 : -1) * f.cfg.walkSpeed * 1.15;
            f.vx = Phaser.Math.Linear(f.vx, airTarget, Math.min(1, dt * 4.5));
          }
        }
        if (f.cfg.frameData) {
          const slot = resolveSlotForState(f.cfg, f.state);
          const list = f.cfg.frameData.actions[slot];
          if (list && list.length > 0) {
            if (f.lastPlayedState !== f.state) {
              f.fdFrameIdx = 0;
              f.fdTickAccum = 0;
            } else {
              f.fdTickAccum += dt * ANIM_FPS_PACE;
              const cur = list[Math.min(f.fdFrameIdx, list.length - 1)];
              const durTicks = Math.max(1, cur?.ticks || 4);
              if (f.fdTickAccum >= durTicks) {
                f.fdTickAccum -= durTicks;
                f.fdFrameIdx = (f.fdFrameIdx + 1) % list.length;
              }
            }
          }
        }
      } else {
        // 由 ThrowBindSystem 逐帧驱动的 5 段式投技物理引擎（支持 138/179 原版 TargetBind + 胸部重心翻转 + 动态 SprPriority！）
        if (f.grabActive) {
          f.stateTimer += dt;
          if (!this.throwSystem.isActive()) {
            f.grabActive = false;
            this.setState(f, 'IDLE', 0.16);
            return;
          }
          const ev = this.throwSystem.step(dt);

          if (ev.emitAfterimage) {
            this.superVfx.maybeEmitAfterimage(foe.sprite, 0xfde047);
          }
          if (ev.biteHit) {
            const dmg = Math.max(2, Math.round(f.grabPerHitDmg * f.atkMul));
            foe.hp = Math.max(0, foe.hp - dmg);
            foe.whiteFlashTimer = 0.032;
            foe.flashTimer = 0.09;
            f.combo += 1;
            f.comboTimer = 1.25;
            sfx.hit(true);
            this.spawnBloodSplash(foe.x, foe.y - 28, f.facing, true);
            this.cameras.main.shake(ev.shakeDurMs ?? 70, ev.shakeIntensity ?? 0.008);
            this.showFloatingText(foe.x, foe.y - 46, `-${dmg}`, '#fb7185');
            if (f.grabLifesteal > 0 && f.hp < f.maxHp) {
              const heal = Math.min(f.grabLifesteal, f.maxHp - f.hp);
              f.hp += heal;
              this.showFloatingText(f.x, f.y - 54, `+${heal} HP`, '#4ade80');
            }
            if (foe.hp <= 0) {
              f.grabActive = false;
              this.throwSystem.forceReset();
              this.triggerKo(f, foe);
              return;
            }
          }
          if (ev.slamImpact) {
            const sx = ev.slamX ?? foe.x;
            const dmg = Math.max(4, Math.round(f.grabPerHitDmg * f.atkMul));
            foe.hp = Math.max(0, foe.hp - dmg);
            foe.whiteFlashTimer = 0.04; // 1~2 帧冲击白闪
            foe.flashTimer = 0.14;
            f.combo += 1;
            f.comboTimer = 1.35;
            this.hitstopTimer = Math.max(this.hitstopTimer, ev.hitstopSec ?? 0.13);
            this.layeredVfx.spawnThrowSlamImpact(sx, f.cfg.key);
            this.spawnBloodSplash(sx, FLOOR_Y - 14, -f.facing as 1 | -1, true);
            sfx.wallBounce();
            sfx.hit(true);
            this.showFloatingText(sx, FLOOR_Y - 50, `砸地 -${dmg}!`, '#fb923c');
            if (foe.hp <= 0) {
              f.grabActive = false;
              this.throwSystem.forceReset();
              this.triggerKo(f, foe);
              return;
            }
          }
          if (ev.finished) {
            f.grabActive = false;
            this.setState(foe, 'DOWN', 0.62);
            foe.vx = f.facing * (f.grabStyle === 'bite' ? 140 : 42);
            foe.vy = f.grabStyle === 'bite' ? -135 : -82;
            foe.hasBounced = false;
            foe.invulnTimer = 0.48;
            this.setState(f, 'IDLE', 0.18);
          }
          return;
        }
        if (f.state === 'THROWN') {
          f.stateTimer += dt;
          if (!this.throwSystem.isActive() && f.stateTimer >= f.stateTotal && !foe.grabActive) {
            this.setState(f, onGround ? 'IDLE' : 'JUMP', 0.18);
          }
          return;
        }

        if (f.cfg.frameData) {
          const slot = resolveSlotForState(f.cfg, f.state);
          const list = f.cfg.frameData.actions[slot];
          if (list && list.length > 0) {
            f.fdTickAccum += dt * ANIM_FPS_PACE;
            const cur = list[Math.min(f.fdFrameIdx, list.length - 1)];
            const durTicks = Math.max(1, cur?.ticks || 4);
            if (f.fdTickAccum >= durTicks) {
              f.fdTickAccum -= durTicks;
              f.fdFrameIdx = (f.fdFrameIdx + 1) % list.length;
            }
          }
        }
        f.stateTimer += dt;

        // 普攻取消必杀 / 轻拳链踢腿（主流格斗游戏“目押/取消”丝滑手感！）
        const normalAttackStates: FState[] = ['PUNCH_FAR', 'PUNCH_CLOSE', 'CROUCH_PUNCH', 'KICK_FAR', 'KICK_CLOSE', 'CROUCH_KICK'];
        const isCancelWindow = normalAttackStates.includes(f.state) && f.stateTimer >= f.stateTotal * 0.36;
        if (isCancelWindow) {
          const bufSp1 = f.bufAction === 'sp1';
          const bufSp2 = f.bufAction === 'sp2';
          const canSpCancel = motion !== 'none' || inp.sp1Just || inp.sp2Just || bufSp1 || bufSp2;
          if (canSpCancel) {
            f.bufAction = 'none';
            if (motion === 'super' || ((inp.sp1Just || bufSp1) && f.meter >= 100)) {
              this.startSkill(f, 'super');
            } else if (motion === 'special_2' || inp.sp2Just || bufSp2) {
              this.startSkill(f, 'special_2');
            } else {
              this.startSkill(f, 'special_1');
            }
            return;
          }
          if ((f.state === 'PUNCH_FAR' || f.state === 'PUNCH_CLOSE') && (inp.kickJust || f.bufAction === 'kick') && f.hitDone) {
            f.bufAction = 'none';
            this.setState(f, 'KICK_CLOSE');
            sfx.whiff();
            return;
          }
        }
        // 远程飞行道具 & 地波必发保障（彻底与 clsn1/hitDone 解耦：地面/空中绝不丢波！）
        if ((f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER') && f.activeSkill) {
          const sk = f.activeSkill;
          const releaseAt = Math.min(0.14, f.stateTotal * 0.24);
          if (!f.projSpawned && (sk.type === 'projectile' || sk.type === 'ground_wave') && f.stateTimer >= releaseAt) {
            f.projSpawned = true;
            if (sk.type === 'projectile') this.spawnFxProjectile(f, sk);
            else this.spawnGroundWave(f, foe, sk);
          }
        }

        // 攻击判定帧窗口触发（M.U.G.E.N 角色优先使用真实 Clsn1 vs Clsn2 矩形碰撞！）
        const dist = Math.abs(foe.x - f.x);
        const yDiff = Math.abs(foe.y - f.y);
        const hasMugenClsn = this.getWorldHitboxes(f).length > 0;
        const inActiveWindow = hasMugenClsn || (f.stateTimer >= f.stateTotal * 0.28 && f.stateTimer <= f.stateTotal * 0.72);
        if (!f.hitDone && !f.hitTargets.has(foe.id) && inActiveWindow) {
          const hitPt = this.findHitIntersection(f, foe);
          if (f.state === 'PUNCH_FAR' || f.state === 'PUNCH_CLOSE' || f.state === 'CROUCH_PUNCH') {
            if (hitPt) {
              f.hitDone = true; f.hitTargets.add(foe.id);
              this.applyHit(f, foe, 7, false, 68, false, 'mid', hitPt);
            }
          } else if (f.state === 'KICK_FAR' || f.state === 'KICK_CLOSE') {
            if (hitPt) {
              f.hitDone = true; f.hitTargets.add(foe.id);
              this.applyHit(f, foe, 10, true, 92, false, 'mid', hitPt);
            }
          } else if (f.state === 'CROUCH_KICK') {
            if (hitPt) {
              f.hitDone = true; f.hitTargets.add(foe.id);
              this.applyHit(f, foe, 10, true, 98, false, 'low', hitPt);
            }
          } else if (f.state === 'JUMP_ATK') {
            if (hitPt) {
              f.hitDone = true; f.hitTargets.add(foe.id);
              this.applyHit(f, foe, 9, false, 80, false, 'high', hitPt);
            }
          } else if ((f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER') && f.activeSkill) {
            const sk = f.activeSkill;
            if (sk.type === 'grab' && hitPt) {
              f.hitDone = true;
              const ok = this.beginGrabSequence(
                f,
                foe,
                sk.grabStyle ?? 'slam',
                sk.dmg,
                sk.hits ?? 1,
                sk.lifesteal ?? 0,
                f.state
              );
              if (ok) return;
            }
          }
        }

        // 突进 / 升龙持续碰撞检测（支持原版多段连击如莱昂纳多旋风踢 / 火焰飞冲 / 闪电掌！）
        if ((f.state === 'SPECIAL_1' || f.state === 'SPECIAL_2' || f.state === 'SUPER') && f.activeSkill) {
          const sk = f.activeSkill;
          if (f.dashHitCooldown > 0) f.dashHitCooldown -= dt;
          const signedDx = (foe.x - f.x) * f.facing;
          const rangeX = sk.type === 'dash_strike' ? 54 : 52;
          const rangeY = sk.type === 'anti_air' ? 62 : 50;
          if (sk.type === 'dash_strike') {
            if (f.dashHitsLeft > 0 && f.dashHitCooldown <= 0 && signedDx >= -10 && signedDx <= rangeX && yDiff <= rangeY && foe.invulnTimer <= 0) {
              const totalH = Math.max(1, sk.hits ?? 1);
              const perDmg = Math.max(3, Math.round(sk.dmg / totalH));
              const isLast = f.dashHitsLeft === 1;
              f.dashHitsLeft -= 1;
              f.dashHitCooldown = 0.095;
              this.applyHit(f, foe, perDmg, isLast, isLast ? 132 : 42);
              if (isLast) f.vx *= 0.35;
            }
          } else if (sk.type === 'anti_air') {
            if (!f.hitDone && signedDx >= -10 && signedDx <= rangeX && yDiff <= rangeY && foe.invulnTimer <= 0) {
              f.hitDone = true;
              this.applyHit(f, foe, sk.dmg, true, 128);
              f.vx *= 0.35;
            }
          }
        }

        if (f.stateTimer >= f.stateTotal) {
          // 退出状态前最终兜底：确保远程技能/地波 100% 发出
          if (!f.projSpawned && f.activeSkill && (f.activeSkill.type === 'projectile' || f.activeSkill.type === 'ground_wave')) {
            f.projSpawned = true;
            if (f.activeSkill.type === 'projectile') this.spawnFxProjectile(f, f.activeSkill);
            else this.spawnGroundWave(f, foe, f.activeSkill);
          }
          if (f.state === 'DOWN') {
            this.setState(f, 'GETUP', 0.24);
            f.invulnTimer = 0.28;
          } else if (f.state !== 'WIN' && f.state !== 'LOSE') {
            this.setState(f, onGround ? 'IDLE' : 'JUMP', 0.2);
          }
        }
      }
    }

    // 物理积分、严格天花板与左右墙体边界（绝不飞出屏幕！）
    if (!onGround || f.vy < 0) {
      f.vy += GRAVITY * dt;
    }
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y < TOP_CEILING) {
      f.y = TOP_CEILING;
      if (f.vy < 0) f.vy = 0;
    }
    if (f.y >= FLOOR_Y) {
      const wasAir = !onGround;
      f.y = FLOOR_Y;
      // 重击倒地弹地效果（经典街机弹跳 + 尘烟！）
      if (wasAir && f.state === 'DOWN' && !f.hasBounced && f.vy > 110) {
        f.hasBounced = true;
        f.vy = -88;
        f.vx *= 0.62;
        this.spawnDust(f.x, FLOOR_Y, 4);
        sfx.hit(false);
        this.cameras.main.shake(65, 0.006);
      } else {
        f.vy = 0;
        if (wasAir) this.spawnDust(f.x, FLOOR_Y, 2);
        if (f.state === 'JUMP' || f.state === 'JUMP_ATK') {
          this.setState(f, 'IDLE', 0.15);
        }
      }
    }
    if (f.state === 'HIT' || f.state === 'DIZZY' || f.state === 'DOWN' || f.state === 'THROW' || f.state === 'WIN' || f.state === 'LOSE') {
      f.vx *= Math.pow(0.08, dt);
    }
    if (f.x <= LEFT_WALL) {
      f.x = LEFT_WALL;
      if (f.vx < 0) f.vx = 0;
    } else if (f.x >= RIGHT_WALL) {
      f.x = RIGHT_WALL;
      if (f.vx > 0) f.vx = 0;
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;

      // 五层复合重粒子高密度拖尾 + 底层暗烟反差 + 地面受光反射 + 贴地扬尘！
      const ownerF = p.owner === 1 ? this.p1 : this.p2;
      const isSuperProjTrail = p.hitH >= 48 || ownerF.state === 'SUPER';
      this.layeredVfx.emitProjectileTrail(ownerF.cfg.key, p.x, p.y, p.vx, isSuperProjTrail);

      // 真实 M.U.G.E.N 飞行道具逐帧动画（统一中心对齐，防错位/飞出边界）
      if (p.fxKey && p.fxSeq && p.obj instanceof Phaser.GameObjects.Sprite) {
        p.fxTickAccum = (p.fxTickAccum ?? 0) + dt * ANIM_FPS_PACE;
        let idx = p.fxFrameIdx ?? 0;
        const cur = p.fxSeq.frames[Math.min(idx, p.fxSeq.frames.length - 1)];
        const durTicks = Math.max(1, cur?.ticks || 3);
        if (p.fxTickAccum >= durTicks) {
          p.fxTickAccum -= durTicks;
          idx = (idx + 1) % p.fxSeq.frames.length;
          p.fxFrameIdx = idx;
        }
        const af = p.fxSeq.frames[idx];
        if (p.obj.frame.name !== String(af.frame)) p.obj.setFrame(String(af.frame));
        const flip = Boolean(af.flipH) ? p.facing === 1 : p.facing === -1;
        p.obj.setOrigin(0.5, 0.5);
        p.obj.setFlipX(flip);
        p.obj.setPosition(Math.round(p.x), Math.round(p.y));
      } else {
        p.obj.setPosition(p.x, p.y);
        if (p.spinSpeed > 0) p.obj.rotation += p.spinSpeed * dt;
      }

      const att = p.owner === 1 ? this.p1 : this.p2;
      const foe = p.owner === 1 ? this.p2 : this.p1;
      const hurtboxes = this.getWorldHurtboxes(foe);
      const pBox = {
        x1: p.x - p.hitW * 0.5,
        y1: p.y - p.hitH * 0.5,
        x2: p.x + p.hitW * 0.5,
        y2: p.y + p.hitH * 0.5,
      };
      const hit = hurtboxes.some((hb) => this.rectsOverlap(pBox, hb));

      if (hit && foe.invulnTimer <= 0 && this.phase === 'FIGHT') {
        const nowMs = this.time.now;
        // 精准弹反飞行道具（Parry / Just Guard）：0 伤害反弹飞行道具并归属弹反方！
        if (!p.reflected && nowMs - foe.blockStartTime <= 105 && foe.state !== 'HIT' && foe.state !== 'DOWN' && foe.state !== 'DIZZY') {
          foe.blockStartTime = -9999;
          p.owner = foe.id;
          p.facing = p.facing === 1 ? -1 : 1;
          p.vx = -p.vx * 1.18;
          p.dmg = Math.round(p.dmg * 1.18);
          p.life = Math.max(p.life, 1.8);
          p.reflected = true;
          if (p.obj instanceof Phaser.GameObjects.Sprite) {
            p.obj.setTint(0xfde047);
          }
          foe.meter = Math.min(100, foe.meter + 22);
          foe.guardMeter = Math.max(0, foe.guardMeter - 20);
          this.hitstopTimer = 0.065;
          this.layeredVfx.spawnParryBurst(p.x, p.y);
          sfx.parry();
          this.cameras.main.shake(95, 0.009);
          this.showFloatingText(foe.x, foe.y - 58, 'PARRY!', '#fde047');
          continue;
        }

        const isSuperProj = att.state === 'SUPER' || p.hitH >= 52;
        const hitNearFloor = p.y >= FLOOR_Y - 30;
        att.lastProjSpam = Boolean(p.isSpam);
        this.layeredVfx.spawnHeavyImpact(att.cfg.key, p.x, p.y, isSuperProj ? 'super' : 'heavy', hitNearFloor);
        this.spawnEnergyExplosion(p.x, p.y, p.color, isSuperProj, att.cfg.key);
        this.applyHit(att, foe, p.dmg, true, 108, false, 'mid', { x: p.x, y: p.y });
        att.lastProjSpam = false;
        // 同时叠加该角色专属 M.U.G.E.N 消散/爆裂动画（已全部强制 ADD 消除黑框！）
        if (p.fxKey && p.fxHitSeq && p.fxHitSeq.frames.length > 0) {
          this.spawnExplod(att, p.fxKey, p.fxHitSeq, p.x, p.y, false);
        }
        p.obj.destroy();
        this.projectiles.splice(i, 1);
      } else if (p.life <= 0 || p.x < -200 || p.x > STAGE_W + 200) {
        p.obj.destroy();
        this.projectiles.splice(i, 1);
      }
    }

    // 对波抵消检测：双方飞行道具 AABB 相交 -> 同步销毁并绽放对撞爆裂火花！
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const a = this.projectiles[i];
      if (!a) continue;
      const boxA = { x1: a.x - a.hitW * 0.5, y1: a.y - a.hitH * 0.5, x2: a.x + a.hitW * 0.5, y2: a.y + a.hitH * 0.5 };
      for (let j = i - 1; j >= 0; j--) {
        const b = this.projectiles[j];
        if (!b || a.owner === b.owner) continue;
        const boxB = { x1: b.x - b.hitW * 0.5, y1: b.y - b.hitH * 0.5, x2: b.x + b.hitW * 0.5, y2: b.y + b.hitH * 0.5 };
        if (this.rectsOverlap(boxA, boxB)) {
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          this.spawnEnergyExplosion(mx, my, 0xfef08a, true, '');
          sfx.block();
          this.showFloatingText(mx, my - 22, '对波抵消!', '#fde047');
          a.obj.destroy();
          b.obj.destroy();
          this.projectiles.splice(i, 1);
          this.projectiles.splice(j, 1);
          break;
        }
      }
    }
  }

  private setSpriteTint(sprite: Phaser.GameObjects.Sprite, mode: 'white' | 'hurt' | 'super' | 'clear'): void {
    const s = sprite as unknown as {
      setTint: (color?: number) => void;
      setTintFill?: (color?: number) => void;
      clearTint: () => void;
      setTintMode?: (mode: number) => void;
    };
    const tintModes = (Phaser as unknown as { TintModes?: { FILL: number; MULTIPLY: number } }).TintModes;
    if (mode === 'white') {
      if (tintModes && typeof s.setTintMode === 'function') {
        s.setTint(0xffffff);
        s.setTintMode(tintModes.FILL);
      } else if (typeof s.setTintFill === 'function') {
        s.setTintFill(0xffffff);
      } else {
        s.setTint(0xffffff);
      }
      return;
    }
    if (tintModes && typeof s.setTintMode === 'function') {
      s.setTintMode(tintModes.MULTIPLY);
    }
    if (mode === 'hurt') {
      s.setTint(0xff7d7d);
    } else if (mode === 'super') {
      s.setTint(0xfff08a);
    } else {
      s.clearTint();
    }
  }

  private syncVisuals(dt: number): void {
    this.hitboxGfx.clear();
    for (const f of [this.p1, this.p2]) {
      const af = this.getCurrentFrameData(f);
      const jitterX = this.hitstopTimer > 0 && f.shakeAmp > 0 ? Math.sin(this.time.now * 0.9) * f.shakeAmp : 0;
      if (this.hitstopTimer <= 0) f.shakeAmp = 0;
      if (af) {
        // 精确 M.U.G.E.N 轴心点与帧号锁定（缺失帧安全回退到 idle 第一帧，绝不隐身！）
        let frameStr = String(af.frame);
        let fr = this.textures.getFrame(f.cfg.key, frameStr);
        if (!fr || fr.name === '__MISSING') {
          const wk = `${f.cfg.key}:${frameStr}`;
          if (!this.warnedFrames.has(wk)) {
            this.warnedFrames.add(wk);
            console.warn(`[FightScene] Missing frame ${wk}, falling back to idle frame 0`);
          }
          frameStr = '0';
          fr = this.textures.getFrame(f.cfg.key, '0');
        }
        if (f.sprite.anims?.isPlaying) f.sprite.stop();
        if (f.sprite.frame?.name !== frameStr) f.sprite.setFrame(frameStr);
        const ox = fr && fr.width > 0 ? af.axisX / fr.width : 0.5;
        const oy = fr && fr.height > 0 ? af.axisY / fr.height : 1;
        const effectiveFlipX = Boolean(af.flipH) ? f.facing === 1 : f.facing === -1;
        f.sprite.setOrigin(effectiveFlipX ? 1 - ox : ox, oy);
        const clampedDrawX = Phaser.Math.Clamp(f.x + jitterX + af.dx * f.cfg.scale * f.facing, 18, STAGE_W - 18);
        const clampedDrawY = Phaser.Math.Clamp(f.y + af.dy * f.cfg.scale, TOP_CEILING, FLOOR_Y + 4);
        f.sprite.setPosition(Math.round(clampedDrawX), Math.round(clampedDrawY));
        f.sprite.setFlipX(effectiveFlipX);
        f.lastPlayedState = f.state;
      } else {
        f.sprite.setOrigin(0.5, 1);
        f.sprite.setPosition(Math.round(f.x + jitterX), Math.round(f.y));
        f.sprite.setFlipX(f.facing === -1);
      }
      f.sprite.setRotation(f.visualRot);
      f.shadow.setPosition(Math.round(f.x), FLOOR_Y - 1);
      const airRatio = Math.max(0.45, 1 - (FLOOR_Y - f.y) / 140);
      f.shadow.setScale(airRatio, 1);

      if (f.state === 'SUPER' && (Math.abs(f.vx) > 20 || f.y < FLOOR_Y - 2)) {
        this.superVfx.maybeEmitAfterimage(f.sprite, f.cfg.superVfxColor);
        this.superVfx.emitTrail(f.x, f.y - f.cfg.targetVisualHeight * 0.5, f.vx, f.cfg.superVfxColor, false);
      }

      if (f.whiteFlashTimer > 0) {
        this.setSpriteTint(f.sprite, 'white');
      } else if (f.flashTimer > 0) {
        this.setSpriteTint(f.sprite, 'hurt');
      } else if (f.state === 'SUPER') {
        this.setSpriteTint(f.sprite, 'super');
      } else if (f.id === 2 && this.isMirrorMatch) {
        // 同角色镜像对战换色区分（2P 专属暖玫瑰色调！）
        f.sprite.setTint(0xfda4af);
      } else {
        this.setSpriteTint(f.sprite, 'clear');
      }

      if (!af) {
        const animKey = resolveAnimKey(f.cfg, f.state);
        if (this.anims.exists(animKey) && f.lastPlayedState !== f.state) {
          f.sprite.play(animKey, true);
          f.lastPlayedState = f.state;
        }
      }

      // F1 / H 轻量调试判定框层：蓝=Pushbox(推挤), 绿=Hurtbox(受击), 红=Hitbox(攻击)
      if (this.showHitboxes) {
        const pb = this.getWorldPushbox(f);
        this.hitboxGfx.lineStyle(1, 0x3b82f6, 0.95);
        this.hitboxGfx.fillStyle(0x3b82f6, 0.16);
        this.hitboxGfx.fillRect(pb.x1, pb.y1, pb.x2 - pb.x1, pb.y2 - pb.y1);
        this.hitboxGfx.strokeRect(pb.x1, pb.y1, pb.x2 - pb.x1, pb.y2 - pb.y1);

        this.hitboxGfx.lineStyle(1, 0x22c55e, 0.9);
        this.hitboxGfx.fillStyle(0x22c55e, 0.14);
        for (const b of this.getWorldHurtboxes(f)) {
          this.hitboxGfx.fillRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
          this.hitboxGfx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
        }
        this.hitboxGfx.lineStyle(1, 0xef4444, 0.95);
        this.hitboxGfx.fillStyle(0xef4444, 0.22);
        for (const b of this.getWorldHitboxes(f)) {
          this.hitboxGfx.fillRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
          this.hitboxGfx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
        }
      }

      // 延迟残血黄条平滑追赶
      f.trailHp = Phaser.Math.Linear(f.trailHp, f.hp, Math.min(1, dt * 6));
    }

    // 投技激活期间：覆盖应用 ThrowBindSystem 的精确绑定点、胸部重心 (0.5, 0.5) 旋转、SprPriority Z-Index 与形变！
    if (this.throwSystem.isActive()) {
      this.throwSystem.applyVisuals();
    }

    // === 斜切霓虹街机血条与能量槽实时绘制 ===
    const p1HpRatio = Math.max(0, this.p1.hp / this.p1.maxHp);
    const p1TrailRatio = Math.max(p1HpRatio, this.p1.trailHp / this.p1.maxHp);
    const p2HpRatio = Math.max(0, this.p2.hp / this.p2.maxHp);
    const p2TrailRatio = Math.max(p2HpRatio, this.p2.trailHp / this.p2.maxHp);
    const p1M = Math.max(0, Math.min(1, this.p1.meter / 100));
    const p2M = Math.max(0, Math.min(1, this.p2.meter / 100));
    const pulseOn = Math.sin(this.time.now * 0.015) > 0;

    const g = this.hudGfx;
    g.clear();

    const traceQuad = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) => {
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.lineTo(x3, y3);
      g.lineTo(x4, y4);
      g.closePath();
    };

    const drawSkewBar = (
      xLeft: number,
      xRight: number,
      yTop: number,
      h: number,
      skew: number,
      ratio: number,
      fill: number,
      alpha = 1
    ) => {
      if (ratio <= 0.002) return;
      const w = (xRight - xLeft) * ratio;
      const isRightAnchor = skew > 0;
      const a = isRightAnchor ? xRight - w : xLeft;
      const b = isRightAnchor ? xRight : xLeft + w;
      g.fillStyle(fill, alpha);
      traceQuad(a + skew, yTop, b + skew, yTop, b, yTop + h, a, yTop + h);
      g.fillPath();
    };

    // P1 血条背景 + 延迟黄/红残血 + 主血条 + 高光玻璃边 + 刻度
    g.fillStyle(0x090d1a, 0.92);
    traceQuad(38, 12, 192, 12, 186, 21, 32, 21);
    g.fillPath();
    drawSkewBar(33, 186, 13, 7, 5, p1TrailRatio, 0xf59e0b, 0.95);
    const p1Col = p1HpRatio < 0.25 ? (pulseOn ? 0xef4444 : 0xfbbf24) : 0x22c55e;
    drawSkewBar(33, 186, 13, 7, 5, p1HpRatio, p1Col, 1);
    drawSkewBar(33, 186, 13, 2, 5, p1HpRatio, 0xffffff, 0.35);
    g.lineStyle(1.4, 0x38bdf8, 0.95);
    traceQuad(38, 12, 192, 12, 186, 21, 32, 21);
    g.strokePath();
    g.lineStyle(0.7, 0x020617, 0.45);
    for (let i = 1; i < 8; i++) {
      const tx = 33 + (153 * i) / 8;
      g.lineBetween(tx + 5, 13, tx, 20);
    }

    // P2 血条（镜像斜切）
    g.fillStyle(0x090d1a, 0.92);
    traceQuad(234, 12, 388, 12, 394, 21, 240, 21);
    g.fillPath();
    drawSkewBar(240, 393, 13, 7, -5, p2TrailRatio, 0xf59e0b, 0.95);
    const p2Col = p2HpRatio < 0.25 ? (pulseOn ? 0xef4444 : 0xfbbf24) : 0xf43f5e;
    drawSkewBar(240, 393, 13, 7, -5, p2HpRatio, p2Col, 1);
    drawSkewBar(240, 393, 13, 2, -5, p2HpRatio, 0xffffff, 0.35);
    g.lineStyle(1.4, 0xf87171, 0.95);
    traceQuad(234, 12, 388, 12, 394, 21, 240, 21);
    g.strokePath();
    g.lineStyle(0.7, 0x020617, 0.45);
    for (let i = 1; i < 8; i++) {
      const tx = 240 + (153 * i) / 8;
      g.lineBetween(tx - 5, 13, tx, 20);
    }

    // P1 / P2 超杀能量槽（满气金色闪烁！）
    g.fillStyle(0x090d1a, 0.92);
    g.fillRect(34, 27, 130, 5);
    g.fillRect(262, 27, 130, 5);
    g.fillStyle(p1M >= 1 ? (pulseOn ? 0xfde047 : 0xf59e0b) : 0x38bdf8, 1);
    g.fillRect(35, 28, Math.round(128 * p1M), 3);
    g.fillStyle(p2M >= 1 ? (pulseOn ? 0xfde047 : 0xf59e0b) : 0xe879f9, 1);
    g.fillRect(391 - Math.round(128 * p2M), 28, Math.round(128 * p2M), 3);
    g.lineStyle(1, p1M >= 1 ? 0xfde047 : 0x475569, 0.9);
    g.strokeRect(34, 27, 130, 5);
    g.lineStyle(1, p2M >= 1 ? 0xfde047 : 0x475569, 0.9);
    g.strokeRect(262, 27, 130, 5);

    this.p1MaxTxt.setVisible(p1M >= 1 && pulseOn);
    this.p2MaxTxt.setVisible(p2M >= 1 && pulseOn);
    this.p1GuardBar.setScale(Math.max(0, Math.min(1, this.p1.guardMeter / 100)), 1);
    this.p2GuardBar.setScale(Math.max(0, Math.min(1, this.p2.guardMeter / 100)), 1);

    const tSec = Math.max(0, Math.ceil(this.roundTimer));
    this.timerTxt.setText(String(tSec).padStart(2, '0')).setColor(tSec <= 15 && pulseOn ? '#ff5a5f' : '#fef08a');
    this.combo1Txt.setText(this.p1.combo >= 2 ? `${this.p1.combo} 连击!` : '');
    this.combo2Txt.setText(this.p2.combo >= 2 ? `${this.p2.combo} 连击!` : '');

    // 同步移动端“必”杀键满气发光呼吸状态 & 残血/倒计时 1.08× BGM 加速紧张感！
    touchControls.setSuperReady(this.p1.meter >= 100);
    const tense = this.phase === 'FIGHT' && (p1HpRatio < 0.25 || p2HpRatio < 0.25 || this.roundTimer < 15);
    musicEngine.setTempoMultiplier(tense ? 1.08 : 1.0);

    // 飞行道具红色 AABB 碰撞框 + F1 调试信息面板（动作状态/剩余帧/缩放/渲染尺寸/10帧输入）
    if (this.showHitboxes) {
      this.hitboxGfx.lineStyle(1.2, 0xff2a5f, 0.95);
      this.hitboxGfx.fillStyle(0xff2a5f, 0.18);
      for (const p of this.projectiles) {
        this.hitboxGfx.fillRect(p.x - p.hitW * 0.5, p.y - p.hitH * 0.5, p.hitW, p.hitH);
        this.hitboxGfx.strokeRect(p.x - p.hitW * 0.5, p.y - p.hitH * 0.5, p.hitW, p.hitH);
      }
      const p1Rem = Math.max(0, Math.ceil((this.p1.stateTotal - this.p1.stateTimer) * 60));
      const p2Rem = Math.max(0, Math.ceil((this.p2.stateTotal - this.p2.stateTimer) * 60));
      const p1W = Math.round(this.p1.sprite.displayWidth);
      const p1H = Math.round(this.p1.sprite.displayHeight);
      const p2W = Math.round(this.p2.sprite.displayWidth);
      const p2H = Math.round(this.p2.sprite.displayHeight);
      const p1Slot = resolveSlotForState(this.p1.cfg, this.p1.state);
      const p2Slot = resolveSlotForState(this.p2.cfg, this.p2.state);
      const p1Fd = this.p1.cfg.frameData?.actions[p1Slot];
      const p2Fd = this.p2.cfg.frameData?.actions[p2Slot];
      const p1Ticks = p1Fd ? (p1Fd[Math.min(this.p1.fdFrameIdx, p1Fd.length - 1)]?.ticks || 4) : 0;
      const p2Ticks = p2Fd ? (p2Fd[Math.min(this.p2.fdFrameIdx, p2Fd.length - 1)]?.ticks || 4) : 0;
      const p1Dur = p1Ticks > 0 ? `${p1Ticks}t(${Math.round(p1Ticks * 16.67)}ms)` : 'ase';
      const p2Dur = p2Ticks > 0 ? `${p2Ticks}t(${Math.round(p2Ticks * 16.67)}ms)` : 'ase';
      const p1Info = p1Fd ? `${this.p1.fdFrameIdx + 1}/${p1Fd.length}` : `${this.p1.sprite.frame?.name ?? '0'}`;
      const p2Info = p2Fd ? `${this.p2.fdFrameIdx + 1}/${p2Fd.length}` : `${this.p2.sprite.frame?.name ?? '0'}`;
      const throwDbg = this.throwSystem.renderDebug(this.hitboxGfx);
      const lines = [
        `P1 ${this.p1.cfg.key} tag=${p1Slot} f=${p1Info} ${p1Dur} rem=${p1Rem}f sc=${this.p1.cfg.renderScale} ${p1W}x${p1H}px`,
        `P2 ${this.p2.cfg.key} tag=${p2Slot} f=${p2Info} ${p2Dur} rem=${p2Rem}f sc=${this.p2.cfg.renderScale} ${p2W}x${p2H}px`,
        `INP10: ${this.p1.inputHist.join(' ')}  [60Hz Fixed | F3:满气]`,
      ];
      if (throwDbg) {
        lines.push(`THROW ${throwDbg.stage} src=${throwDbg.source} style=${throwDbg.style} t=${throwDbg.tick}/${throwDbg.totalTicks} z=${throwDbg.attDepth}/${throwDbg.defDepth} orig=${throwDbg.useCenterOrigin ? '0.5,0.5' : '0.5,1.0'}`);
      }
      this.debugTxt.setText(lines.join('\n'));
    }

    // 动态镜头缩放安全范围 [0.95, 1.00]：既保留远距/高跳微拉远镜头感，又确保顶部血条/名字/头像永不被裁切！
    const dist = Math.abs(this.p2.x - this.p1.x);
    const maxAir = Math.max(FLOOR_Y - this.p1.y, FLOOR_Y - this.p2.y);
    const desiredZoom = Phaser.Math.Clamp(1.00 - Math.max(0, dist - 140) * 0.00025 - maxAir * 0.0006, 0.95, 1.00);
    this.camZoom = Phaser.Math.Linear(this.camZoom, desiredZoom, Math.min(1, dt * 5));
    this.camCenterX = 213;
    this.camCenterY = 120;
    this.cameras.main.setZoom(2 * this.camZoom).centerOn(this.camCenterX, this.camCenterY);
  }

  update(_time: number, deltaMs: number): void {
    const rawDt = Math.min(0.05, deltaMs / 1000);
    if (Phaser.Input.Keyboard.JustDown(this.escKey) || touchControls.state.backJust) {
      touchControls.consumeJust();
      if (this.commandListOpen) {
        this.closeCommandList();
        return;
      }
      if (this.autoPaused) {
        this.setAutoPaused(false);
        return;
      }
      this.superVfx.forceReset();
      this.scene.start('SelectScene');
      return;
    }
    if (this.commandListOpen || this.autoPaused) {
      // 出招表 / 自动暂停期间冻结战斗逻辑，不丢帧、不断音！
      if (this.autoPaused && (Phaser.Input.Keyboard.JustDown(this.p1Keys.punch) || Phaser.Input.Keyboard.JustDown(this.p1Keys.kick))) {
        this.setAutoPaused(false);
      }
      return;
    }
    // 超必杀粒子、暗场定格与重粒子物理场始终流畅演进（不受冻结影响！）
    this.layeredVfx.update(rawDt);
    this.superVfx.update(rawDt);
    if (Phaser.Input.Keyboard.JustDown(this.hitboxKey)) {
      this.showHitboxes = !this.showHitboxes;
      this.debugTxt.setVisible(this.showHitboxes);
      this.showFloatingText(213, 46, this.showHitboxes ? '判定框: 开 (F1/H)' : '判定框: 关 (F1/H)', '#fde047');
    }

    // 60Hz 固定时间步长累加器（保证 60/120/144Hz 显示器与移动端逻辑帧率绝对一致！）
    this.fixedAccum = Math.min(this.fixedAccum + rawDt, FightScene.FIXED_DT * 4);
    let steps = 0;
    while (this.fixedAccum >= FightScene.FIXED_DT && steps < 4) {
      this.fixedAccum -= FightScene.FIXED_DT;
      this.stepSimulation(FightScene.FIXED_DT);
      steps++;
    }
    this.syncVisuals(rawDt);
  }

  private stepSimulation(dt: number): void {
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
      const i2 = this.controlMode === '2p' ? this.readP2HumanInput() : this.readAiInput(this.p2, this.p1, dt);

      this.updateFighterLogic(this.p1, this.p2, i1, dt);
      this.updateFighterLogic(this.p2, this.p1, i2, dt);

      // 角色推挤框（Pushbox）防重叠 + 墙角反推力（Corner Pushback，防止贴墙穿模或跳在头顶卡死！）
      const minGap = (this.p1.cfg.pushboxW + this.p2.cfg.pushboxW) * 0.5;
      const dx = this.p2.x - this.p1.x;
      if (!this.p1.grabActive && !this.p2.grabActive && Math.abs(dx) < minGap && Math.abs(this.p1.y - this.p2.y) < Math.min(this.p1.cfg.pushboxH, this.p2.cfg.pushboxH) * 0.78) {
        const dir = dx === 0 ? 1 : dx > 0 ? 1 : -1;
        const overlap = minGap - Math.abs(dx);
        const p1Pinned = this.p1.x <= LEFT_WALL + 2 || this.p1.x >= RIGHT_WALL - 2;
        const p2Pinned = this.p2.x <= LEFT_WALL + 2 || this.p2.x >= RIGHT_WALL - 2;
        if (p1Pinned && !p2Pinned) {
          this.p2.x = Phaser.Math.Clamp(this.p2.x + overlap * dir, LEFT_WALL, RIGHT_WALL);
        } else if (p2Pinned && !p1Pinned) {
          this.p1.x = Phaser.Math.Clamp(this.p1.x - overlap * dir, LEFT_WALL, RIGHT_WALL);
        } else {
          this.p1.x = Phaser.Math.Clamp(this.p1.x - overlap * 0.5 * dir, LEFT_WALL, RIGHT_WALL);
          this.p2.x = Phaser.Math.Clamp(this.p2.x + overlap * 0.5 * dir, LEFT_WALL, RIGHT_WALL);
        }
      }

      this.updateProjectiles(dt);
      this.updateExplods(dt);
      return;
    }

    if (this.phase === 'KO') {
      this.phaseTimer -= dt;
      this.updateFighterLogic(this.p1, this.p2, { left: false, right: false, up: false, down: false, punchJust: false, kickJust: false, sp1Just: false, sp2Just: false, rollJust: false }, dt);
      this.updateFighterLogic(this.p2, this.p1, { left: false, right: false, up: false, down: false, punchJust: false, kickJust: false, sp1Just: false, sp2Just: false, rollJust: false }, dt);

      if (this.phaseTimer <= 0) {
        const mode = this.initData.mode ?? 'vs';
        const p1Won = this.p1.roundsWon > this.p2.roundsWon;

        if (mode === 'team3v3') {
          const p1Team = this.initData.p1Team ?? [this.p1.cfg.key];
          const p2Team = this.initData.p2Team ?? [this.p2.cfg.key];
          const curTs = (this.registry.get('tmnt_team_state') as
            | { p1Idx: number; p2Idx: number; p1CarryHp?: number; p2CarryHp?: number; p1CarryMeter?: number; p2CarryMeter?: number }
            | undefined) ?? { p1Idx: 0, p2Idx: 0 };
          const nextP1Idx = p1Won ? curTs.p1Idx : curTs.p1Idx + 1;
          const nextP2Idx = p1Won ? curTs.p2Idx + 1 : curTs.p2Idx;

          if (nextP1Idx < p1Team.length && nextP2Idx < p2Team.length) {
            const p1CarryHp = p1Won ? Math.min(this.p1.maxHp, this.p1.hp + this.p1.maxHp * 0.15) : undefined;
            const p2CarryHp = !p1Won ? Math.min(this.p2.maxHp, this.p2.hp + this.p2.maxHp * 0.15) : undefined;
            this.registry.set('tmnt_team_state', {
              p1Idx: nextP1Idx,
              p2Idx: nextP2Idx,
              p1CarryHp,
              p2CarryHp,
              p1CarryMeter: p1Won ? Math.min(100, this.p1.meter * 0.5 + 20) : 25,
              p2CarryMeter: !p1Won ? Math.min(100, this.p2.meter * 0.5 + 20) : 25,
            });
            this.scene.start('VsLoadingScene', {
              ...this.initData,
              p1Key: p1Team[nextP1Idx],
              p2Key: p2Team[nextP2Idx],
            });
            return;
          }

          this.phase = 'MATCH_END';
          musicEngine.playPhase('victory');
          this.registry.remove('tmnt_team_state');
          const champ = p1Won ? '1P 战队' : '2P 战队';
          voiceManager.play((p1Won ? this.p1 : this.p2).cfg.key, 'win', 0.96);
          this.showBanner(`${champ} 获胜!`, '#ffd166');
          const retry = addCrispText(this, 165, 138, '再来一局', 10, { color: '#fff', backgroundColor: '#ef4444', padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          retry.on('pointerdown', () => {
            this.registry.set('tmnt_team_state', { p1Idx: 0, p2Idx: 0 });
            this.scene.start('VsLoadingScene', { ...this.initData, p1Key: p1Team[0], p2Key: p2Team[0] });
          });
          const sel = addCrispText(this, 262, 138, '返回选人', 10, { color: '#fff', backgroundColor: '#2563eb', padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          sel.on('pointerdown', () => this.scene.start('SelectScene'));
          return;
        }

        if (mode === 'survival') {
          this.phase = 'MATCH_END';
          const prevStreak = this.initData.survivalStreak ?? 0;
          const prevBest = Number(localStorage.getItem('tmnt_survival_best_v1') ?? '0') || 0;
          if (p1Won) {
            const newStreak = prevStreak + 1;
            const best = Math.max(prevBest, newStreak);
            localStorage.setItem('tmnt_survival_best_v1', String(best));
            musicEngine.playPhase('victory');
            voiceManager.play(this.p1.cfg.key, 'win', 0.94);
            this.showBanner(`第 ${newStreak} 胜! (最高 ${best})`, '#4ade80');
            this.showSurvivalBuffModal(newStreak);
          } else {
            const best = Math.max(prevBest, prevStreak);
            localStorage.setItem('tmnt_survival_best_v1', String(best));
            this.showBanner(`挑战结束 · 连胜 ${prevStreak} (最高 ${best})`, '#f87171');
            const retry = addCrispText(this, 165, 138, '重新挑战', 10, { color: '#fff', backgroundColor: '#ef4444', padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
            retry.on('pointerdown', () => this.scene.start('VsLoadingScene', {
              ...this.initData,
              survivalStreak: 0,
              survivalBuffs: { atkMul: 1, startMeter: 0, carryHpRatio: 1 },
            }));
            const sel = addCrispText(this, 262, 138, '返回选人', 10, { color: '#fff', backgroundColor: '#2563eb', padding: { x: 8, y: 4 } }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
            sel.on('pointerdown', () => this.scene.start('SelectScene'));
          }
          return;
        }

        if (this.p1.roundsWon >= 2 || this.p2.roundsWon >= 2) {
          this.phase = 'MATCH_END';
          musicEngine.playPhase('victory');
          const winner = this.p1.roundsWon >= 2 ? this.p1 : this.p2;
          const champ = winner.cfg.displayName;
          voiceManager.play(winner.cfg.key, 'win', 0.96);
          musicEngine.playFighterMotif(winner.cfg.key, true);
          this.showBanner(`${champ} 获胜!`, '#ffd166');
          const retry = addCrispText(this, 165, 138, '再来一局', 10, {
            color: '#fff',
            backgroundColor: '#ef4444',
            padding: { x: 8, y: 4 },
          }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          retry.on('pointerdown', () => this.scene.restart(this.initData));

          const sel = addCrispText(this, 262, 138, '返回选人', 10, {
            color: '#fff',
            backgroundColor: '#2563eb',
            padding: { x: 8, y: 4 },
          }).setOrigin(0.5).setDepth(50).setInteractive({ useHandCursor: true });
          sel.on('pointerdown', () => this.scene.start('SelectScene'));
        } else {
          this.resetRound();
        }
      }
      return;
    }
  }

  private showSurvivalBuffModal(newStreak: number): void {
    this.buffModal?.destroy();
    const curBuff = this.initData.survivalBuffs ?? { atkMul: 1, startMeter: 0, carryHpRatio: 1 };
    const curRatio = Math.max(0.05, this.p1.hp / this.p1.maxHp);
    const baseCarry = Math.min(1, curRatio + 0.20); // 每赢一局基础回复 20% 血量

    const dim = this.add.rectangle(213, 120, 426, 240, 0x020617, 0.72).setInteractive();
    const title = addCrispText(this, 213, 56, `连胜 ${newStreak} ! 请选择下一战增益`, 11, {
      color: '#fde047', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5);
    const objs: Phaser.GameObjects.GameObject[] = [dim, title];

    const pickBuff = (nextAtk: number, nextMeter: number, nextHpRatio: number) => {
      this.buffModal?.destroy();
      this.buffModal = null;
      const roster: FighterConfig[] = this.registry.get(GAME_REGISTRY.ROSTER) ?? [];
      const pool = roster.filter((r) => r.key !== this.p1.cfg.key);
      const nextOpp = pool[Math.floor(Math.random() * pool.length)] ?? roster[0];
      sfx.confirm();
      this.scene.start('VsLoadingScene', {
        ...this.initData,
        p2Key: nextOpp.key,
        survivalStreak: newStreak,
        survivalBuffs: {
          atkMul: nextAtk,
          startMeter: nextMeter,
          carryHpRatio: nextHpRatio,
        },
      });
    };

    const cards = [
      { label: '攻击 +10%', sub: `当前 ${(curBuff.atkMul * 100).toFixed(0)}% → ${((curBuff.atkMul + 0.1) * 100).toFixed(0)}%`, col: 0xef4444, onPick: () => pickBuff(curBuff.atkMul + 0.10, curBuff.startMeter, baseCarry) },
      { label: '开局 +35% 气', sub: `基础回血20% + 开局气槽`, col: 0xf59e0b, onPick: () => pickBuff(curBuff.atkMul, Math.min(100, curBuff.startMeter + 35), baseCarry) },
      { label: '立即回血 35%', sub: `本战后血量 → ${Math.round(Math.min(1, curRatio + 0.35) * 100)}%`, col: 0x22c55e, onPick: () => pickBuff(curBuff.atkMul, curBuff.startMeter, Math.min(1, curRatio + 0.35)) },
    ];

    cards.forEach((c, idx) => {
      const cx = 92 + idx * 121;
      const bg = this.add.rectangle(cx, 128, 108, 86, 0x0f172a, 0.96).setStrokeStyle(2, c.col).setInteractive({ useHandCursor: true });
      const t1 = addCrispText(this, cx, 114, c.label, 10, { color: '#f8fafc', stroke: '#000', strokeThickness: 1.5 }).setOrigin(0.5);
      const t2 = addCrispText(this, cx, 138, c.sub, 6.5, { color: '#cbd5e1', align: 'center', wordWrap: { width: 96 } }).setOrigin(0.5);
      bg.on('pointerdown', c.onPick);
      objs.push(bg, t1, t2);
    });

    this.buffModal = this.add.container(0, 0, objs).setDepth(80);
  }
}
