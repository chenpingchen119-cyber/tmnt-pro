import Phaser from 'phaser';

/**
 * 街机级超必杀技（Super）独立粒子特效与演出系统（60 FPS 对象池 + ADD 发光叠加）
 *
 * 特性：
 *   1. 程序化生成软光晕、火花拖尾、冲击环、菱形碎片纹理（零外链、零方块感）
 *   2. 固定对象池复用（MAX_PARTICLES / MAX_GHOSTS），连放百次超杀零内存泄漏
 *   3. 超必杀暗场定格（Super Flash ~0.35s / 21f）：纯黑遮罩 + 径向闪光圈 + 放射速度线 + 向内坍缩聚能光点 + 斜切立绘条
 *   4. 招式主体拖尾粒子（飞行道具 & 突进/升空持续喷射火花与尾焰）
 *   5. 角色残影拖尾（每隔 2 帧克隆半透明带色残影，0.25s 平滑淡出）
 *   6. 多段命中爆裂冲击环 + 终结白闪 + 衰减震屏
 */

interface PooledParticle {
  spr: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  startAlpha: number;
  drag: number;
  attractX?: number;
  attractY?: number;
  rotSpeed: number;
}

interface PooledGhost {
  spr: Phaser.GameObjects.Image;
  active: boolean;
  life: number;
  maxLife: number;
  startAlpha: number;
}

const MAX_PARTICLES = 180;
const MAX_GHOSTS = 24;
const STAGE_W = 426;
const STAGE_H = 240;

export class SuperVfxManager {
  private scene: Phaser.Scene;
  private particles: PooledParticle[] = [];
  private ghosts: PooledGhost[] = [];
  private flashScrim!: Phaser.GameObjects.Rectangle;
  private speedLines!: Phaser.GameObjects.Graphics;
  private burstRing!: Phaser.GameObjects.Image;
  private screenFlash!: Phaser.GameObjects.Rectangle;
  private flashTimer = 0;
  private flashDuration = 0.35;
  private gatherX = 213;
  private gatherY = 140;
  private gatherColor = 0xfde047;
  private gatherAccum = 0;
  private ghostFrameCounter = 0;
  private activeCutInObjects: Phaser.GameObjects.GameObject[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.ensureProceduralTextures();
    this.buildPools();
    this.buildFlashLayers();
  }

  private ensureProceduralTextures(): void {
    const tex = this.scene.textures;

    // 1. 软光晕能量球 (64x64)
    if (!tex.exists('svfx_glow')) {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.28, 'rgba(255,255,255,0.82)');
      grd.addColorStop(0.62, 'rgba(255,255,255,0.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      tex.addCanvas('svfx_glow', c);
    }

    // 2. 拉长火花拖尾 (48x12)
    if (!tex.exists('svfx_spark')) {
      const c = document.createElement('canvas');
      c.width = 48; c.height = 12;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(24, 6, 1, 24, 6, 24);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.72)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.save();
      g.scale(1, 0.28);
      g.fillStyle = grd;
      g.beginPath();
      g.arc(24, 21, 23, 0, Math.PI * 2);
      g.fill();
      g.restore();
      tex.addCanvas('svfx_spark', c);
    }

    // 3. 羽化扩散冲击圆环 (96x96)
    if (!tex.exists('svfx_ring')) {
      const c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(48, 48, 30, 48, 48, 47);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.92)');
      grd.addColorStop(0.7, 'rgba(255,255,255,0.4)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 96, 96);
      tex.addCanvas('svfx_ring', c);
    }

    // 4. 菱形能量碎片 (24x24)
    if (!tex.exists('svfx_shard')) {
      const c = document.createElement('canvas');
      c.width = 24; c.height = 24;
      const g = c.getContext('2d')!;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(12, 1); g.lineTo(22, 12); g.lineTo(12, 23); g.lineTo(2, 12);
      g.closePath();
      g.fill();
      tex.addCanvas('svfx_shard', c);
    }
  }

  private buildPools(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const spr = this.scene.add.image(-100, -100, 'svfx_glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(34)
        .setVisible(false);
      this.particles.push({
        spr,
        active: false,
        vx: 0, vy: 0,
        life: 0, maxLife: 0.3,
        startScale: 0.5, endScale: 0,
        startAlpha: 1,
        drag: 0.94,
        rotSpeed: 0,
      });
    }

    for (let i = 0; i < MAX_GHOSTS; i++) {
      const spr = this.scene.add.image(-100, -100, '__DEFAULT')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(10)
        .setVisible(false);
      this.ghosts.push({
        spr,
        active: false,
        life: 0,
        maxLife: 0.25,
        startAlpha: 0.55,
      });
    }
  }

  private buildFlashLayers(): void {
    // 暗场定格遮罩：压暗背景突出释放者（depth=10 在角色本体 11/12 之下！）
    this.flashScrim = this.scene.add.rectangle(STAGE_W / 2, STAGE_H / 2, STAGE_W + 40, STAGE_H + 40, 0x020617, 0.72)
      .setDepth(9)
      .setVisible(false);
    this.speedLines = this.scene.add.graphics().setDepth(9).setVisible(false);
    this.burstRing = this.scene.add.image(213, 140, 'svfx_ring')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(27)
      .setVisible(false);
    // 终结白屏闪光层
    this.screenFlash = this.scene.add.rectangle(STAGE_W / 2, STAGE_H / 2, STAGE_W + 40, STAGE_H + 40, 0xffffff, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(46)
      .setVisible(false);
  }

  private allocParticle(): PooledParticle | null {
    for (let i = 0; i < this.particles.length; i++) {
      if (!this.particles[i].active) return this.particles[i];
    }
    return this.particles[0]; // 满载时复用最老槽位，绝不溢出
  }

  private spawnParticle(opts: {
    tex: 'svfx_glow' | 'svfx_spark' | 'svfx_ring' | 'svfx_shard';
    x: number;
    y: number;
    vx: number;
    vy: number;
    color: number;
    life: number;
    startScale: number;
    endScale: number;
    alpha?: number;
    drag?: number;
    rotation?: number;
    rotSpeed?: number;
    attractX?: number;
    attractY?: number;
    depth?: number;
  }): void {
    const p = this.allocParticle();
    if (!p) return;
    p.active = true;
    p.spr.setTexture(opts.tex);
    p.spr.setPosition(opts.x, opts.y);
    p.spr.setTint(opts.color);
    p.spr.setRotation(opts.rotation ?? 0);
    p.spr.setScale(opts.startScale);
    p.spr.setAlpha(opts.alpha ?? 1);
    p.spr.setDepth(opts.depth ?? 34);
    p.spr.setVisible(true);
    p.vx = opts.vx;
    p.vy = opts.vy;
    p.life = 0;
    p.maxLife = Math.max(0.05, opts.life);
    p.startScale = opts.startScale;
    p.endScale = opts.endScale;
    p.startAlpha = opts.alpha ?? 1;
    p.drag = opts.drag ?? 0.94;
    p.rotSpeed = opts.rotSpeed ?? 0;
    p.attractX = opts.attractX;
    p.attractY = opts.attractY;
  }

  /** 是否处于超必杀暗场定格演出期 */
  public get isFlashing(): boolean {
    return this.flashTimer > 0;
  }

  /**
   * ① 触发超必杀暗场定格（~21 帧 / 0.35s）
   *    背景压暗 + 径向闪光圈 + 放射速度线 + 向内坍缩光点 + 斜切立绘条
   */
  public triggerSuperFlash(opts: {
    x: number;
    y: number;
    color: number;
    title: string;
    fighterId: 1 | 2;
    portraitKey?: string;
    durationSec?: number;
  }): void {
    const dur = opts.durationSec ?? 0.35;
    this.flashTimer = dur;
    this.flashDuration = dur;
    this.gatherX = opts.x;
    this.gatherY = opts.y;
    this.gatherColor = opts.color;
    this.gatherAccum = 0;

    this.flashScrim.setAlpha(0.72).setVisible(true);
    this.burstRing.setPosition(opts.x, opts.y).setTint(opts.color).setScale(0.25).setAlpha(1).setVisible(true);
    this.speedLines.setVisible(true).setAlpha(0.95);
    this.drawSpeedLines(opts.x, opts.y, opts.color, 0);

    // 释放瞬间初始向内坍缩光球（蓄力聚能）
    for (let i = 0; i < 20; i++) {
      const ang = (Math.PI * 2 * i) / 20 + Math.random() * 0.25;
      const dist = 56 + Math.random() * 58;
      this.spawnParticle({
        tex: i % 3 === 0 ? 'svfx_spark' : 'svfx_glow',
        x: opts.x + Math.cos(ang) * dist,
        y: opts.y + Math.sin(ang) * dist,
        vx: -Math.cos(ang) * (dist / 0.28),
        vy: -Math.sin(ang) * (dist / 0.28),
        color: i % 2 === 0 ? opts.color : 0xffffff,
        life: 0.28 + Math.random() * 0.08,
        startScale: 0.34,
        endScale: 0.08,
        alpha: 0.95,
        rotation: ang + Math.PI,
        attractX: opts.x,
        attractY: opts.y,
        drag: 0.98,
        depth: 33,
      });
    }

    // 清理旧的 Cut-In 横幅
    this.clearCutIn();
    const dir = opts.fighterId === 1 ? 1 : -1;
    const bandY = 104;
    const band = this.scene.add.rectangle(STAGE_W / 2, bandY, STAGE_W + 40, 48, opts.fighterId === 1 ? 0x0c4a6e : 0x7f1d1d, 0.88)
      .setStrokeStyle(2, opts.color)
      .setDepth(41);
    const barLines = this.scene.add.graphics().setDepth(42);
    barLines.lineStyle(1.4, 0xffffff, 0.65);
    for (let i = 0; i < 7; i++) {
      const ly = bandY - 19 + i * 6.2;
      barLines.lineBetween(0, ly, STAGE_W, ly);
    }
    this.activeCutInObjects.push(band, barLines);

    if (opts.portraitKey && this.scene.textures.exists(opts.portraitKey)) {
      const cutImg = this.scene.add.image(dir === 1 ? -40 : STAGE_W + 40, bandY, opts.portraitKey)
        .setDepth(43)
        .setFlipX(dir === -1);
      cutImg.setScale(Math.min(62 / cutImg.height, 84 / cutImg.width));
      this.scene.tweens.add({
        targets: cutImg,
        x: dir === 1 ? 102 : STAGE_W - 102,
        duration: 130,
        ease: 'Back.easeOut',
      });
      this.activeCutInObjects.push(cutImg);
    }

    const titleTxt = this.scene.add.text(STAGE_W / 2 + dir * 24, bandY, `★ ${opts.title}! ★`, {
      fontFamily: '"Microsoft YaHei", sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#fef08a',
      stroke: '#020617',
      strokeThickness: 4,
    }).setOrigin(0.5).setDepth(44);
    this.activeCutInObjects.push(titleTxt);

    this.scene.tweens.add({
      targets: [...this.activeCutInObjects],
      alpha: 0,
      duration: 240,
      delay: Math.max(120, dur * 1000 - 40),
      onComplete: () => this.clearCutIn(),
    });
  }

  private clearCutIn(): void {
    for (const o of this.activeCutInObjects) {
      if (o.active) o.destroy();
    }
    this.activeCutInObjects = [];
  }

  private drawSpeedLines(cx: number, cy: number, color: number, phase: number): void {
    const g = this.speedLines;
    g.clear();
    const count = 24;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + phase * 0.6;
      const inner = 26 + ((i * 13 + phase * 90) % 28);
      const outer = 240 + (i % 3) * 35;
      g.lineStyle(i % 2 === 0 ? 1.8 : 1.0, i % 3 === 0 ? 0xffffff : color, i % 2 === 0 ? 0.55 : 0.35);
      g.lineBetween(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner, cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
    }
  }

  /** ② 招式主体/飞行道具持续粒子尾焰与火星飞溅 */
  public emitTrail(x: number, y: number, vx: number, color: number, heavy = false): void {
    const dir = vx >= 0 ? -1 : 1;
    const count = heavy ? 2 : 1;
    for (let i = 0; i < count; i++) {
      this.spawnParticle({
        tex: i === 0 ? 'svfx_glow' : 'svfx_spark',
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 16,
        vx: dir * (40 + Math.random() * 80),
        vy: (Math.random() - 0.5) * 55,
        color: Math.random() < 0.35 ? 0xffffff : color,
        life: 0.16 + Math.random() * 0.14,
        startScale: heavy ? 0.42 : 0.28,
        endScale: 0.04,
        alpha: 0.85,
        rotation: Math.atan2(0, dir) + (Math.random() - 0.5) * 0.4,
        drag: 0.90,
      });
    }
  }

  /** ③ 多段命中爆裂（冲击圆环 + 放射火花 + 终结白屏闪光） */
  public spawnSuperHitBurst(x: number, y: number, color: number, isFinal = false): void {
    // 扩散双圆环
    this.spawnParticle({
      tex: 'svfx_ring',
      x, y, vx: 0, vy: 0,
      color,
      life: isFinal ? 0.34 : 0.24,
      startScale: 0.25,
      endScale: isFinal ? 1.85 : 1.25,
      alpha: 0.95,
      drag: 1,
      depth: 35,
    });
    this.spawnParticle({
      tex: 'svfx_glow',
      x, y, vx: 0, vy: 0,
      color: 0xffffff,
      life: 0.16,
      startScale: isFinal ? 1.4 : 0.9,
      endScale: 0.2,
      alpha: 0.95,
      drag: 1,
      depth: 36,
    });

    // 放射火花与碎片
    const n = isFinal ? 18 : 10;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.3;
      const spd = (isFinal ? 120 : 85) + Math.random() * (isFinal ? 160 : 110);
      this.spawnParticle({
        tex: i % 3 === 0 ? 'svfx_shard' : 'svfx_spark',
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: i % 2 === 0 ? color : 0xffffff,
        life: 0.22 + Math.random() * 0.18,
        startScale: isFinal ? 0.72 : 0.52,
        endScale: 0.05,
        alpha: 0.98,
        rotation: ang,
        rotSpeed: (Math.random() - 0.5) * 6,
        drag: 0.91,
        depth: 35,
      });
    }

    // 终结段微弱白屏闪光
    this.screenFlash.setAlpha(isFinal ? 0.62 : 0.28).setVisible(true);
    this.scene.cameras.main.shake(isFinal ? 220 : 130, isFinal ? 0.018 : 0.011);
  }

  /** ④ 角色残影拖尾（每隔 2 帧克隆一张带色调残影，0.25s 内平滑淡出） */
  public maybeEmitAfterimage(sprite: Phaser.GameObjects.Sprite, color: number, force = false): void {
    this.ghostFrameCounter++;
    if (!force && this.ghostFrameCounter % 2 !== 0) return;
    if (!sprite.texture || !sprite.frame) return;

    let slot = this.ghosts.find((g) => !g.active);
    if (!slot) slot = this.ghosts[0];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.25;
    slot.startAlpha = 0.52;
    slot.spr
      .setTexture(sprite.texture.key, sprite.frame.name)
      .setPosition(sprite.x, sprite.y)
      .setOrigin(sprite.originX, sprite.originY)
      .setScale(sprite.scaleX, sprite.scaleY)
      .setFlipX(sprite.flipX)
      .setRotation(sprite.rotation)
      .setTint(color)
      .setAlpha(0.52)
      .setDepth(Math.max(9, sprite.depth - 1))
      .setVisible(true);
  }

  /** 每帧更新（暗场定格冻结角色期间也保持流畅演出！） */
  public update(dt: number): void {
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const prog = 1 - this.flashTimer / Math.max(0.01, this.flashDuration);
      this.burstRing.setScale(0.25 + prog * 2.55).setAlpha(Math.max(0, 1 - prog));
      this.flashScrim.setAlpha(0.72 * Math.max(0.15, 1 - prog * 0.65));
      this.drawSpeedLines(this.gatherX, this.gatherY, this.gatherColor, prog * 3);
      this.gatherAccum += dt;
      if (this.gatherAccum >= 0.03) {
        this.gatherAccum = 0;
        const ang = Math.random() * Math.PI * 2;
        const dist = 62 + Math.random() * 44;
        this.spawnParticle({
          tex: 'svfx_glow',
          x: this.gatherX + Math.cos(ang) * dist,
          y: this.gatherY + Math.sin(ang) * dist,
          vx: -Math.cos(ang) * (dist / 0.18),
          vy: -Math.sin(ang) * (dist / 0.18),
          color: this.gatherColor,
          life: 0.2,
          startScale: 0.28,
          endScale: 0.06,
          alpha: 0.9,
          attractX: this.gatherX,
          attractY: this.gatherY,
          drag: 0.98,
          depth: 33,
        });
      }
      if (this.flashTimer <= 0) {
        this.flashScrim.setVisible(false);
        this.speedLines.setVisible(false);
        this.burstRing.setVisible(false);
      }
    }

    if (this.screenFlash.visible) {
      const na = this.screenFlash.alpha - dt * 3.8;
      if (na <= 0.01) {
        this.screenFlash.setAlpha(0).setVisible(false);
      } else {
        this.screenFlash.setAlpha(na);
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.spr.setVisible(false);
        continue;
      }
      const t = p.life / p.maxLife;
      if (p.attractX !== undefined && p.attractY !== undefined) {
        const dx = p.attractX - p.spr.x;
        const dy = p.attractY - p.spr.y;
        p.vx += dx * 18 * dt;
        p.vy += dy * 18 * dt;
      }
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.spr.x += p.vx * dt;
      p.spr.y += p.vy * dt;
      p.spr.rotation += p.rotSpeed * dt;
      p.spr.setScale(Phaser.Math.Linear(p.startScale, p.endScale, t));
      p.spr.setAlpha(p.startAlpha * (1 - t));
    }

    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (!g.active) continue;
      g.life += dt;
      if (g.life >= g.maxLife) {
        g.active = false;
        g.spr.setVisible(false);
        continue;
      }
      const t = g.life / g.maxLife;
      g.spr.setAlpha(g.startAlpha * (1 - t));
    }
  }

  public destroy(): void {
    this.clearCutIn();
    for (const p of this.particles) p.spr.destroy();
    for (const g of this.ghosts) g.spr.destroy();
    this.flashScrim.destroy();
    this.speedLines.destroy();
    this.burstRing.destroy();
    this.screenFlash.destroy();
  }
}
