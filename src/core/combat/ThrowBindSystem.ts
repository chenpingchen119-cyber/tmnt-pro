import Phaser from 'phaser';
import { getThrowBindSpec, type FighterThrowBindSpec, type ThrowStyle } from '../../data/throwBinds';
import type { FighterConfig } from '../../types';

export type ThrowStage = 'CATCH' | 'LIFT' | 'APEX_FLIP' | 'SLAM' | 'BOUNCE_RECOVER';

export interface ThrowActor {
  id: 1 | 2;
  cfg: FighterConfig;
  sprite: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  visualRot: number;
  fdFrameIdx: number;
  fdTickAccum: number;
  depthBase: number;
}

export interface ThrowStepEvents {
  biteHit?: boolean;
  slamImpact?: boolean;
  slamX?: number;
  slamY?: number;
  hitstopSec?: number;
  shakeDurMs?: number;
  shakeIntensity?: number;
  emitAfterimage?: boolean;
  finished?: boolean;
  impactFrame?: boolean;
}

export interface ActiveThrowDebug {
  stage: ThrowStage;
  source: 'mugen_targetbind' | 'procedural_5stage';
  style: ThrowStyle;
  tick: number;
  totalTicks: number;
  anchorX: number;
  anchorY: number;
  targetCenterX: number;
  targetCenterY: number;
  attDepth: number;
  defDepth: number;
  attScaleX: number;
  attScaleY: number;
  defScaleX: number;
  defScaleY: number;
  useCenterOrigin: boolean;
  defRot: number;
  attRot: number;
}

const CATCH_TICKS = 5;    // 4~6f 抓取定格
const LIFT_TICKS = 10;    // 8~12f 发力提拉
const APEX_TICKS = 12;    // 10~14f 过肩抛物弧
const SLAM_TICKS = 7;     // 6~10f 砸地冲击顿帧

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function cubicBezier2D(
  p0x: number, p0y: number,
  p1x: number, p1y: number,
  p2x: number, p2y: number,
  p3x: number, p3y: number,
  t: number
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + ttt * p3x,
    y: uuu * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + ttt * p3y,
  };
}

/** 非匀速缓动：起手干脆 -> 顶点略慢 -> 下落加速狠砸！ */
function apexEase(u: number): number {
  const t = clamp(u, 0, 1);
  if (t < 0.55) {
    // 起抛到顶点减速停滞，增强滞空张力
    const k = t / 0.55;
    return 0.48 * (1 - Math.pow(1 - k, 2.1));
  }
  // 越过顶点后猛烈加速砸落
  const k = (t - 0.55) / 0.45;
  return 0.48 + 0.52 * Math.pow(k, 1.85);
}

/**
 * 真正的街机投技逐帧同步引擎（ThrowBindSystem）
 *   - 优先读取 tools/extract-throw-binds.mjs 提取的真实 MUGEN TargetBind / SprPriority 数据（138/179）
 *   - 缺少完整原版绑定帧的角色走 5 段式物理关键帧编排（41/179 + 锁喉狂咬）
 *   - 腾空翻转期强制切换受击方轴心至胸部重心 (0.5, 0.5)，彻底杜绝绕脚底假转！
 *   - 动态切换 SprPriority Z-Index、体格自适应缩放、墙角防出界保护、squash & stretch 形变
 *   - 内置 F1 调试绘制（施投者绑定锚点黄十字 + 受击者重心连线 + 阶段读数）
 */
export class ThrowBindSystem {
  private active = false;
  private spec!: FighterThrowBindSpec;
  private att!: ThrowActor;
  private def!: ThrowActor;
  private style: ThrowStyle = 'slam';
  private floorY = 208;
  private leftWall = 28;
  private rightWall = 398;

  private tick = 0;
  private totalTicks = 38;
  private stage: ThrowStage = 'CATCH';
  private slamDone = false;
  private biteHitsLeft = 0;
  private nextBiteTick = 6;
  private throwBaseX = 0;
  private lastDebug: ActiveThrowDebug | null = null;
  private originSwapped = false;

  public isActive(): boolean {
    return this.active;
  }

  public getStage(): ThrowStage {
    return this.stage;
  }

  public getAttackerId(): 1 | 2 | null {
    return this.active ? this.att.id : null;
  }

  public getTargetId(): 1 | 2 | null {
    return this.active ? this.def.id : null;
  }

  public start(
    att: ThrowActor,
    def: ThrowActor,
    floorY: number,
    leftWall: number,
    rightWall: number,
    overrideStyle?: ThrowStyle,
    biteHits = 4
  ): ActiveThrowDebug {
    this.att = att;
    this.def = def;
    this.floorY = floorY;
    this.leftWall = leftWall;
    this.rightWall = rightWall;
    this.spec = getThrowBindSpec(att.cfg.key);
    this.style = overrideStyle ?? (this.spec.style === 'bite' ? 'bite' : this.spec.style);
    this.tick = 0;
    this.stage = 'CATCH';
    this.slamDone = false;
    this.originSwapped = false;

    if (this.style === 'bite') {
      this.biteHitsLeft = Math.max(2, biteHits);
      this.nextBiteTick = CATCH_TICKS + 4;
      this.totalTicks = CATCH_TICKS + this.biteHitsLeft * 9 + 10;
    } else {
      this.biteHitsLeft = 0;
      const stageSum = CATCH_TICKS + LIFT_TICKS + APEX_TICKS + SLAM_TICKS + 6;
      this.totalTicks = this.spec.source === 'mugen_targetbind' && this.spec.binds.length >= 3
        ? clamp(this.spec.totalTicks, 36, 52)
        : stageSum;
    }

    // 墙角保护：若施投者背靠/面向版边导致落点会甩出屏幕，平滑整体内移！
    const throwReach = Math.max(46, def.cfg.targetVisualHeight * 0.72);
    let baseX = att.x;
    if (att.facing === 1 && baseX + throwReach > rightWall - 4) {
      baseX = rightWall - 4 - throwReach;
    } else if (att.facing === -1 && baseX - throwReach < leftWall + 4) {
      baseX = leftWall + 4 + throwReach;
    }
    if (att.facing === 1 && baseX - 28 < leftWall) baseX = leftWall + 28;
    if (att.facing === -1 && baseX + 28 > rightWall) baseX = rightWall - 28;
    this.throwBaseX = baseX;
    att.x = baseX;
    att.y = floorY;
    att.vx = 0;
    att.vy = 0;
    def.vx = 0;
    def.vy = 0;
    def.facing = att.facing === 1 ? -1 : 1;

    this.lastDebug = this.computePose(0);
    this.active = true;
    return this.lastDebug;
  }

  /** 按 60Hz 固定步长推进 1 tick（约 1/60s） */
  public step(dt: number): ThrowStepEvents {
    const ev: ThrowStepEvents = {};
    if (!this.active) return ev;

    this.tick += dt * 60;
    const t = this.tick;

    // 推进真实 .air 动作帧索引（保证施投者与受击者都有连贯多帧动作，而非一张静止图！）
    this.att.fdTickAccum += dt * 60;
    this.def.fdTickAccum += dt * 60;
    const attTicks = this.spec.throwFrameTicks;
    if (attTicks.length > 0) {
      const curDur = Math.max(2, attTicks[this.att.fdFrameIdx % attTicks.length] || 4);
      if (this.att.fdTickAccum >= curDur) {
        this.att.fdTickAccum -= curDur;
        this.att.fdFrameIdx = Math.min(this.att.fdFrameIdx + 1, Math.max(0, attTicks.length - 1));
      }
    }
    const defTicks = this.spec.targetFrameTicks;
    if (defTicks.length > 0) {
      const curDur = Math.max(2, defTicks[this.def.fdFrameIdx % defTicks.length] || 4);
      if (this.def.fdTickAccum >= curDur) {
        this.def.fdTickAccum -= curDur;
        this.def.fdFrameIdx = Math.min(this.def.fdFrameIdx + 1, Math.max(0, defTicks.length - 1));
      }
    }

    if (this.style === 'bite') {
      // 锁喉狂咬吸血：前段抓定 -> 多次撕扯吸血 -> 终段甩开
      if (t < CATCH_TICKS) {
        this.stage = 'CATCH';
      } else if (this.biteHitsLeft > 0) {
        this.stage = 'LIFT';
        if (t >= this.nextBiteTick) {
          this.biteHitsLeft -= 1;
          this.nextBiteTick = t + 9;
          ev.biteHit = true;
          ev.shakeDurMs = 70;
          ev.shakeIntensity = 0.008;
        }
      } else {
        this.stage = 'BOUNCE_RECOVER';
      }
      this.lastDebug = this.computePose(t);
      if (t >= this.totalTicks) {
        this.finishClean();
        ev.finished = true;
      }
      return ev;
    }

    // 5 段式物理过肩摔 / 背摔进度映射
    const pCatchEnd = CATCH_TICKS;
    const pLiftEnd = pCatchEnd + LIFT_TICKS;
    const pApexEnd = pLiftEnd + APEX_TICKS;
    const pSlamEnd = pApexEnd + SLAM_TICKS;

    if (t < pCatchEnd) {
      this.stage = 'CATCH';
    } else if (t < pLiftEnd) {
      this.stage = 'LIFT';
    } else if (t < pApexEnd) {
      this.stage = 'APEX_FLIP';
      ev.emitAfterimage = Math.floor(t) % 2 === 0;
    } else if (t < pSlamEnd) {
      this.stage = 'SLAM';
      if (!this.slamDone) {
        this.slamDone = true;
        const slamPt = this.computePose(t);
        ev.slamImpact = true;
        ev.impactFrame = true;
        ev.slamX = slamPt.targetCenterX;
        ev.slamY = this.floorY;
        ev.hitstopSec = 0.13; // ~8 帧强顿帧！
        ev.shakeDurMs = 190;
        ev.shakeIntensity = 0.015;
      }
    } else {
      this.stage = 'BOUNCE_RECOVER';
    }

    this.lastDebug = this.computePose(t);
    if (t >= this.totalTicks) {
      this.finishClean();
      ev.finished = true;
    }
    return ev;
  }

  /** 将计算出的精确绑定坐标、胸部重心旋转、层级 SprPriority、squash & stretch 施加给 Phaser 精灵 */
  public applyVisuals(): void {
    if (!this.active || !this.lastDebug) return;
    const d = this.lastDebug;
    const att = this.att;
    const def = this.def;

    // 施投者始终脚底接地 + 发力 squash/stretch
    att.sprite.setOrigin(0.5, 1);
    att.sprite.setPosition(Math.round(att.x), Math.round(att.y));
    att.sprite.setScale(att.cfg.scale * d.attScaleX, att.cfg.scale * d.attScaleY);
    att.sprite.setRotation(d.attRot);
    att.sprite.setDepth(d.attDepth);
    att.sprite.setFlipX(att.facing === -1);

    // 受击者关键修复：腾空翻转期间切换轴心至胸部重心 (0.5, 0.5)，彻底杜绝绕脚底假转！
    def.sprite.setDepth(d.defDepth);
    def.sprite.setFlipX(def.facing === -1);
    def.sprite.setScale(def.cfg.scale * d.defScaleX, def.cfg.scale * d.defScaleY);
    if (d.useCenterOrigin) {
      this.originSwapped = true;
      def.sprite.setOrigin(0.5, 0.5);
      def.sprite.setPosition(Math.round(d.targetCenterX), Math.round(d.targetCenterY));
      def.sprite.setRotation(d.defRot);
    } else {
      this.originSwapped = false;
      def.sprite.setOrigin(0.5, 1);
      def.sprite.setPosition(Math.round(def.x), Math.round(def.y));
      def.sprite.setRotation(0);
    }
  }

  /** F1 调试层：绘制施投者绑定锚点（黄十字）与受击者重心连线 */
  public renderDebug(gfx: Phaser.GameObjects.Graphics): ActiveThrowDebug | null {
    if (!this.active || !this.lastDebug) return null;
    const d = this.lastDebug;
    // 连线：施投者锚点 <-> 受击者胸部重心
    gfx.lineStyle(1.4, 0xfacc15, 0.92);
    gfx.lineBetween(d.anchorX, d.anchorY, d.targetCenterX, d.targetCenterY);

    // 施投者绑定锚点（亮黄十字 + 外圈）
    const r = 6;
    gfx.lineStyle(1.8, 0xfde047, 1);
    gfx.lineBetween(d.anchorX - r, d.anchorY, d.anchorX + r, d.anchorY);
    gfx.lineBetween(d.anchorX, d.anchorY - r, d.anchorX, d.anchorY + r);
    gfx.strokeCircle(d.anchorX, d.anchorY, 3.5);

    // 受击者胸部重心（青色菱点）
    gfx.fillStyle(0x22d3ee, 1);
    gfx.fillCircle(d.targetCenterX, d.targetCenterY, 2.8);
    gfx.lineStyle(1, 0xffffff, 0.95);
    gfx.strokeCircle(d.targetCenterX, d.targetCenterY, 2.8);

    return d;
  }

  public getLastDebug(): ActiveThrowDebug | null {
    return this.active ? this.lastDebug : null;
  }

  /** KO / F3 / 回合重置 / 强制取消时安全复位双方原点与形变 */
  public forceReset(): void {
    if (this.att?.sprite?.active) {
      this.att.visualRot = 0;
      this.att.sprite.setRotation(0);
      this.att.sprite.setOrigin(0.5, 1);
      this.att.sprite.setScale(this.att.cfg.scale);
      this.att.sprite.setDepth(this.att.depthBase);
    }
    if (this.def?.sprite?.active) {
      this.def.visualRot = 0;
      this.def.sprite.setRotation(0);
      this.def.sprite.setOrigin(0.5, 1);
      this.def.sprite.setScale(this.def.cfg.scale);
      this.def.sprite.setDepth(this.def.depthBase);
    }
    this.active = false;
    this.originSwapped = false;
    this.lastDebug = null;
  }

  private finishClean(): void {
    const def = this.def;
    if (this.originSwapped && def?.sprite?.active) {
      def.sprite.setOrigin(0.5, 1);
    }
    if (this.att?.sprite?.active) {
      this.att.visualRot = 0;
      this.att.sprite.setRotation(0);
      this.att.sprite.setOrigin(0.5, 1);
      this.att.sprite.setScale(this.att.cfg.scale);
      this.att.sprite.setDepth(this.att.depthBase);
    }
    if (def?.sprite?.active) {
      def.visualRot = 0;
      def.sprite.setRotation(0);
      def.sprite.setOrigin(0.5, 1);
      def.sprite.setScale(def.cfg.scale);
      def.sprite.setDepth(def.depthBase);
    }
    this.active = false;
    this.originSwapped = false;
  }

  private sampleMugenBind(t: number): { dx: number; dy: number; sprPriority: number } | null {
    const binds = this.spec.binds;
    if (this.spec.source !== 'mugen_targetbind' || binds.length < 3) return null;
    const maxTick = Math.max(1, binds[binds.length - 1].tick);
    const mappedTick = (clamp(t / Math.max(1, this.totalTicks - 6), 0, 1)) * maxTick;

    let i = 0;
    while (i < binds.length - 1 && binds[i + 1].tick <= mappedTick) i++;
    const a = binds[i];
    const b = binds[Math.min(binds.length - 1, i + 1)];
    const span = Math.max(1, b.tick - a.tick);
    const u = b === a ? 0 : clamp((mappedTick - a.tick) / span, 0, 1);
    const sc = this.att.cfg.renderScale;
    // 体格自适应缩放 + 合理夹紧防止极端包体偏移甩出地板/天空
    const rawX = Phaser.Math.Linear(a.posX, b.posX, u) * sc;
    const rawY = Phaser.Math.Linear(a.posY, b.posY, u) * sc;
    return {
      dx: clamp(rawX, -58, 72),
      dy: clamp(rawY, -this.att.cfg.targetVisualHeight * 1.38, 0),
      sprPriority: a.sprPriority,
    };
  }

  private computePose(t: number): ActiveThrowDebug {
    const att = this.att;
    const def = this.def;
    const dir = att.facing;
    const attH = att.cfg.targetVisualHeight;
    const defH = def.cfg.targetVisualHeight;
    const defHalfH = defH * 0.5;
    // 体格自适应肩部绑定高度（小个子摔大块头时略抬高避免大块头卡地！）
    const shoulderY = this.floorY - Math.max(attH * 0.68, defHalfH + 10);
    const groundCenterY = this.floorY - defHalfH * 0.58; // 背部贴地平拍重心高度

    const mugenBind = this.style !== 'bite' ? this.sampleMugenBind(t) : null;

    let anchorX = att.x + dir * (attH * 0.36);
    let anchorY = this.floorY - attH * 0.58;
    let targetCenterX = def.x;
    let targetCenterY = this.floorY - defHalfH;
    let attScaleX = 1;
    let attScaleY = 1;
    let defScaleX = 1;
    let defScaleY = 1;
    let attRot = 0;
    let defRot = 0;
    let useCenterOrigin = false;
    // 动态层级 SprPriority
    let attDepth = 14;
    let defDepth = 12;

    if (this.style === 'bite') {
      const tug = Math.sin(t * 0.85) * 2.5;
      anchorX = att.x + dir * (16 + tug);
      anchorY = this.floorY - attH * 0.62;
      targetCenterX = clamp(att.x + dir * (22 + tug), this.leftWall, this.rightWall);
      targetCenterY = this.floorY - defHalfH;
      attScaleX = 1.04;
      attScaleY = 0.96;
      attRot = dir * 0.14;
      defRot = -dir * (0.18 + Math.sin(t * 0.72) * 0.08);
      useCenterOrigin = true;
      attDepth = 15;
      defDepth = 12;
      def.x = targetCenterX;
      def.y = this.floorY;
    } else if (this.stage === 'CATCH') {
      const u = clamp(t / CATCH_TICKS, 0, 1);
      anchorX = att.x + dir * (22 - 4 * u);
      anchorY = this.floorY - attH * 0.56;
      // 双方重心微微向抓握接触点挤压
      targetCenterX = clamp(att.x + dir * (26 - 6 * u), this.leftWall, this.rightWall);
      targetCenterY = this.floorY - defHalfH;
      attScaleX = 1 + 0.05 * u;
      attScaleY = 1 - 0.05 * u;
      defScaleX = 1 - 0.04 * u;
      defScaleY = 1 + 0.04 * u;
      attRot = dir * 0.06 * u;
      defRot = -dir * 0.08 * u;
      useCenterOrigin = true;
      attDepth = 14;
      defDepth = 12;
      def.x = targetCenterX;
      def.y = this.floorY;
    } else if (this.stage === 'LIFT') {
      const u = clamp((t - CATCH_TICKS) / LIFT_TICKS, 0, 1);
      const liftEase = 1 - Math.pow(1 - u, 2.2);
      // 施投者下蹲蓄力提拉（squash）
      attScaleX = 1 + 0.08 * liftEase;
      attScaleY = 1 - 0.11 * liftEase;
      attRot = dir * (0.06 + 0.10 * liftEase);
      // 肩部锚点从身前拉到头顶/肩上
      anchorX = att.x + dir * Phaser.Math.Linear(18, -4, liftEase);
      anchorY = Phaser.Math.Linear(this.floorY - attH * 0.56, shoulderY, liftEase);
      if (mugenBind) {
        const bx = clamp(att.x + dir * mugenBind.dx, this.leftWall, this.rightWall);
        const by = clamp(this.floorY + mugenBind.dy - defHalfH * 0.45, 58, this.floorY - defHalfH * 0.55);
        targetCenterX = Phaser.Math.Linear(anchorX, bx, 0.55);
        targetCenterY = Phaser.Math.Linear(anchorY, by, 0.55);
        defDepth = mugenBind.sprPriority < 0 ? 15 : 12;
      } else {
        targetCenterX = clamp(anchorX, this.leftWall, this.rightWall);
        targetCenterY = clamp(anchorY, 58, this.floorY - defHalfH * 0.5);
      }
      defRot = -dir * (0.08 + liftEase * 0.92);
      useCenterOrigin = true;
      def.x = targetCenterX;
      def.y = clamp(targetCenterY + defHalfH, 68, this.floorY);
    } else if (this.stage === 'APEX_FLIP') {
      const rawU = clamp((t - CATCH_TICKS - LIFT_TICKS) / APEX_TICKS, 0, 1);
      const u = apexEase(rawU);
      // 施投者猛然转体甩肩（stretch!）
      attScaleX = Phaser.Math.Linear(1.08, 0.96, rawU);
      attScaleY = Phaser.Math.Linear(0.89, 1.04, rawU);
      attRot = dir * Phaser.Math.Linear(0.16, -0.22, rawU);

      const startX = att.x - dir * 4;
      const startY = shoulderY;
      const endX = clamp(this.throwBaseX + dir * Math.max(46, defH * 0.72), this.leftWall + 6, this.rightWall - 6);
      const endY = groundCenterY;
      const apexY = Math.max(54, shoulderY - (this.style === 'suplex' ? 42 : 28));
      const cp1X = startX + dir * 18;
      const cp1Y = apexY;
      const cp2X = endX - dir * 10;
      const cp2Y = apexY + 8;

      const bz = cubicBezier2D(startX, startY, cp1X, cp1Y, cp2X, cp2Y, endX, endY, u);
      if (mugenBind) {
        const bx = clamp(att.x + dir * mugenBind.dx, this.leftWall + 6, this.rightWall - 6);
        const by = clamp(this.floorY + mugenBind.dy - defHalfH * 0.3, 54, groundCenterY);
        targetCenterX = Phaser.Math.Linear(bz.x, bx, 0.38);
        targetCenterY = Phaser.Math.Linear(bz.y, by, 0.38);
      } else {
        targetCenterX = bz.x;
        targetCenterY = bz.y;
      }
      anchorX = att.x + dir * Phaser.Math.Linear(-4, 24, rawU);
      anchorY = Phaser.Math.Linear(shoulderY, this.floorY - attH * 0.45, rawU);
      // 过肩翻转顶点动态切换前后遮挡 Z-Index！
      attDepth = 12;
      defDepth = 15;
      // 绕胸部重心翻转倒扣，背部朝地准备砸落！
      defRot = -dir * (1.0 + u * (Math.PI * 0.72));
      useCenterOrigin = true;
      def.x = targetCenterX;
      def.y = clamp(targetCenterY + defHalfH, 68, this.floorY);
    } else if (this.stage === 'SLAM') {
      const u = clamp((t - CATCH_TICKS - LIFT_TICKS - APEX_TICKS) / SLAM_TICKS, 0, 1);
      const endX = clamp(this.throwBaseX + dir * Math.max(46, defH * 0.72), this.leftWall + 6, this.rightWall - 6);
      targetCenterX = endX;
      targetCenterY = groundCenterY;
      anchorX = att.x + dir * 24;
      anchorY = this.floorY - attH * 0.42;
      // 砸地瞬间剧烈压扁反弹形变（squash & stretch）！
      const sq = Math.sin(u * Math.PI);
      defScaleX = 1 + 0.24 * sq;
      defScaleY = 1 - 0.28 * sq;
      defRot = -dir * (Math.PI * 0.50); // 背部平拍地面
      attRot = dir * Phaser.Math.Linear(-0.22, -0.06, u);
      attDepth = 14;
      defDepth = 12;
      useCenterOrigin = true;
      def.x = endX;
      def.y = this.floorY;
    } else {
      // BOUNCE_RECOVER：受击者弹起一小段再落回倒地帧，施投者自然回落至站立待机！
      const u = clamp((t - CATCH_TICKS - LIFT_TICKS - APEX_TICKS - SLAM_TICKS) / 6, 0, 1);
      const endX = clamp(this.throwBaseX + dir * Math.max(48, defH * 0.74), this.leftWall + 6, this.rightWall - 6);
      const bounceArc = Math.sin(u * Math.PI) * 16;
      targetCenterX = endX + dir * u * 10;
      targetCenterY = groundCenterY - bounceArc;
      anchorX = att.x + dir * 20;
      anchorY = this.floorY - attH * 0.48;
      defRot = -dir * (Math.PI * 0.50);
      attRot = dir * Phaser.Math.Linear(-0.06, 0, u);
      attScaleX = 1;
      attScaleY = 1;
      attDepth = 14;
      defDepth = 12;
      useCenterOrigin = true;
      def.x = targetCenterX;
      def.y = this.floorY - bounceArc;
    }

    att.visualRot = attRot;
    def.visualRot = defRot;

    return {
      stage: this.stage,
      source: this.spec.source,
      style: this.style,
      tick: Math.round(t),
      totalTicks: Math.round(this.totalTicks),
      anchorX,
      anchorY,
      targetCenterX,
      targetCenterY,
      attDepth,
      defDepth,
      attScaleX,
      attScaleY,
      defScaleX,
      defScaleY,
      useCenterOrigin,
      defRot,
      attRot,
    };
  }
}
