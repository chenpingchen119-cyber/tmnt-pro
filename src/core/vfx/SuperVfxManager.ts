import Phaser from 'phaser';
import { audioBus } from '../../audio/AudioBus';
import { getSuperVfxConfig, type ParticleMotif, type SuperVfxConfig } from '../../data/superVfx';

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
  private activeConfig: SuperVfxConfig | null = null;
  private activeChoreoObjects: Phaser.GameObjects.GameObject[] = [];
  private sfxCtx: AudioContext | null = null;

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

  private hexToNum(hex: string): number {
    return parseInt(hex.replace('#', ''), 16) || 0x38bdf8;
  }

  private texForMotif(motif: ParticleMotif): 'svfx_glow' | 'svfx_spark' | 'svfx_ring' | 'svfx_shard' {
    switch (motif) {
      case 'slash_crescents':
      case 'wind_blades':
      case 'metal_shards':
        return 'svfx_spark';
      case 'energy_rings':
      case 'cosmic_orbs':
        return 'svfx_ring';
      case 'ice_shards':
      case 'rock_debris':
      case 'holy_crosses':
      case 'feathers':
      case 'sakura_petals':
      case 'star_flares':
        return 'svfx_shard';
      default:
        return 'svfx_glow';
    }
  }

  private playLayerSfx(cfg: SuperVfxConfig): void {
    if (audioBus.prefs.sfxMuted) return;
    try {
      const ctx = audioBus.ensureContext();
      const dest = audioBus.getSfxDest();
      if (!ctx || !dest || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const base = cfg.audio.subBassHz;
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      const layer = cfg.audio.sfxLayer;
      osc.type = layer === 'laser' || layer === 'thunder' ? 'sawtooth' : layer === 'frost' || layer === 'void' ? 'triangle' : 'square';
      sub.type = 'sine';
      const f0 = layer === 'frost' ? 980 : layer === 'laser' ? 680 : layer === 'thunder' ? 420 : layer === 'blade' ? 760 : layer === 'quake' ? 120 : 320;
      const f1 = layer === 'laser' ? 190 : layer === 'blade' ? 140 : layer === 'quake' ? 42 : layer === 'frost' ? 1320 : 150;
      osc.frequency.setValueAtTime(f0 * cfg.audio.pitchRate, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + 0.34);
      sub.frequency.setValueAtTime(base * 2.1, now);
      sub.frequency.exponentialRampToValueAtTime(Math.max(28, base * 0.65), now + 0.42);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(gain); sub.connect(gain); gain.connect(dest);
      osc.start(now); sub.start(now);
      osc.stop(now + 0.46); sub.stop(now + 0.46);
    } catch { /* ignore audio errors */ }
  }

  /** 强制复位全部超必杀视觉状态（KO / 回合重置 / 被打断时绝不残留黑屏或缩放！） */
  public forceReset(): void {
    this.flashTimer = 0;
    this.gatherAccum = 0;
    this.activeConfig = null;
    if (this.flashScrim) this.flashScrim.setAlpha(0).setVisible(false);
    if (this.speedLines) { this.speedLines.clear(); this.speedLines.setVisible(false); }
    if (this.burstRing) this.burstRing.setAlpha(0).setVisible(false);
    if (this.screenFlash) this.screenFlash.setAlpha(0).setVisible(false);
    this.clearCutIn();
    this.clearChoreo();
  }

  private clearChoreo(): void {
    for (const o of this.activeChoreoObjects) {
      if (o.active) o.destroy();
    }
    this.activeChoreoObjects = [];
  }

  /** 根据 12 种专属结构编排独一无二的街机超杀舞台演出！ */
  private launchStructureChoreography(cfg: SuperVfxConfig, x: number, y: number, facing: 1 | -1): void {
    this.clearChoreo();
    const pCol = this.hexToNum(cfg.palette.primary);
    const sCol = this.hexToNum(cfg.palette.secondary);
    const hCol = this.hexToNum(cfg.palette.highlight);
    const dir = facing;
    const g = this.scene.add.graphics().setDepth(36);
    g.setBlendMode(Phaser.BlendModes.ADD);
    this.activeChoreoObjects.push(g);

    const drawAndFade = (drawFn: () => void, lifeMs = 460) => {
      drawFn();
      this.scene.tweens.add({
        targets: g,
        alpha: 0,
        duration: lifeMs,
        ease: 'Quad.easeOut',
        onComplete: () => { if (g.active) g.destroy(); },
      });
    };

    switch (cfg.structure) {
      case 'beam_cannon': {
        const bx = x + dir * 24;
        const endX = dir === 1 ? STAGE_W + 40 : -40;
        drawAndFade(() => {
          g.lineStyle(32, sCol, 0.55); g.lineBetween(bx, y, endX, y);
          g.lineStyle(18, pCol, 0.85); g.lineBetween(bx, y, endX, y);
          g.lineStyle(7, hCol, 0.98); g.lineBetween(bx, y, endX, y);
        }, 520);
        break;
      }
      case 'cross_slash': {
        const span = 120 + cfg.trajectory.dashDist * 0.45;
        drawAndFade(() => {
          for (let i = 0; i < 3; i++) {
            const ox = (i - 1) * 18;
            g.lineStyle(10 - i * 2, i === 1 ? hCol : pCol, 0.92);
            g.lineBetween(x + dir * 50 + ox - span * 0.5, y - span * 0.35, x + dir * 50 + ox + span * 0.5, y + span * 0.35);
            g.lineStyle(8 - i * 2, i === 1 ? hCol : sCol, 0.90);
            g.lineBetween(x + dir * 50 + ox - span * 0.5, y + span * 0.35, x + dir * 50 + ox + span * 0.5, y - span * 0.35);
          }
        }, 420);
        break;
      }
      case 'spiral_ascend': {
        drawAndFade(() => {
          for (let i = 0; i < 6; i++) {
            const ry = y + 36 - i * 22;
            const rw = 24 + i * 11;
            g.lineStyle(5 - i * 0.4, i % 2 === 0 ? pCol : sCol, 0.85);
            g.strokeEllipse(x + dir * 24, ry, rw * 2, 16);
          }
          g.lineStyle(6, hCol, 0.9);
          g.lineBetween(x + dir * 24, y + 40, x + dir * 24, 10);
        }, 480);
        break;
      }
      case 'ground_shatter': {
        drawAndFade(() => {
          const gy = 212;
          g.lineStyle(6, pCol, 0.92);
          for (let i = 0; i < 7; i++) {
            const rx = x + dir * (28 + i * 28);
            const h = 28 + (i % 3) * 32;
            g.lineBetween(rx, gy, rx + (i % 2 === 0 ? 14 : -12), gy - h);
          }
          g.lineStyle(4, hCol, 0.95);
          g.lineBetween(0, gy, STAGE_W, gy);
        }, 540);
        break;
      }
      case 'domain_nova': {
        const ring = this.scene.add.circle(x, y, 22, pCol, 0.36).setStrokeStyle(5, hCol, 0.95).setDepth(36);
        ring.setBlendMode(Phaser.BlendModes.ADD);
        this.activeChoreoObjects.push(ring);
        this.scene.tweens.add({
          targets: ring, scale: 10.5, alpha: 0, duration: 540, ease: 'Cubic.easeOut',
          onComplete: () => { if (ring.active) ring.destroy(); },
        });
        drawAndFade(() => {
          g.lineStyle(3, sCol, 0.72);
          g.strokeCircle(x, y, 95);
          g.strokeCircle(x, y, 145);
        }, 500);
        break;
      }
      case 'meteor_rain': {
        drawAndFade(() => {
          const n = Math.min(8, Math.max(4, cfg.trajectory.waveCount));
          for (let i = 0; i < n; i++) {
            const sx = 30 + (i * (STAGE_W - 60)) / Math.max(1, n - 1);
            const tx = sx + dir * 35;
            g.lineStyle(8, pCol, 0.8); g.lineBetween(sx, 0, tx, 212);
            g.lineStyle(3, hCol, 0.95); g.lineBetween(sx, 0, tx, 212);
            this.spawnParticle({ tex: this.texForMotif(cfg.particles.impactStyle), x: tx, y: 205, vx: 0, vy: -45, color: sCol, life: 0.36, startScale: 0.75, endScale: 0.1, alpha: 0.9, drag: 0.9, depth: 37 });
          }
        }, 500);
        break;
      }
      case 'barrage_fan': {
        const n = Math.min(7, Math.max(4, cfg.trajectory.waveCount));
        const spread = (cfg.trajectory.angleSpread * Math.PI) / 180;
        drawAndFade(() => {
          for (let i = 0; i < n; i++) {
            const a = ((i / Math.max(1, n - 1)) - 0.5) * Math.min(1.6, spread);
            const ex = x + dir * Math.cos(a) * 280;
            const ey = y + Math.sin(a) * 280;
            g.lineStyle(5, i % 2 === 0 ? pCol : sCol, 0.85);
            g.lineBetween(x + dir * 18, y, ex, ey);
            g.lineStyle(2, hCol, 0.95);
            g.lineBetween(x + dir * 18, y, ex, ey);
          }
        }, 440);
        break;
      }
      case 'vortex_pull': {
        drawAndFade(() => {
          const cx = x + dir * 75;
          for (let r = 24; r <= 108; r += 21) {
            g.lineStyle(3.5, r % 42 === 0 ? hCol : pCol, 0.85);
            g.strokeEllipse(cx, y, r * 2, r * 1.15);
          }
        }, 500);
        break;
      }
      case 'teleport_flurry': {
        drawAndFade(() => {
          const hits = Math.min(7, cfg.trajectory.comboHits);
          let px = x, py = y;
          for (let i = 0; i < hits; i++) {
            const nx = Phaser.Math.Clamp(x + dir * (45 + (i % 3) * 48), 40, STAGE_W - 40);
            const ny = Phaser.Math.Clamp(y - 38 + (i % 2) * 58, 60, 205);
            g.lineStyle(5, i % 2 === 0 ? pCol : sCol, 0.9);
            g.lineBetween(px, py, nx, ny);
            g.lineStyle(2, hCol, 0.98);
            g.lineBetween(px, py, nx, ny);
            px = nx; py = ny;
          }
        }, 430);
        break;
      }
      case 'chain_whip': {
        drawAndFade(() => {
          g.lineStyle(7, sCol, 0.88);
          g.beginPath();
          g.moveTo(x + dir * 12, y);
          for (let i = 1; i <= 7; i++) {
            const wx = x + dir * (12 + i * 34);
            const wy = y + Math.sin(i * 1.6) * 28;
            g.lineTo(wx, wy);
          }
          g.strokePath();
          g.lineStyle(2.5, hCol, 0.98);
          g.strokePath();
        }, 460);
        break;
      }
      case 'sonic_crescent': {
        drawAndFade(() => {
          for (let i = 0; i < 4; i++) {
            const ox = x + dir * (38 + i * 44);
            g.lineStyle(7 - i, i % 2 === 0 ? pCol : hCol, 0.88);
            g.beginPath();
            g.arc(ox, y, 26 + i * 11, dir === 1 ? -1.1 : Math.PI - 1.1, dir === 1 ? 1.1 : Math.PI + 1.1);
            g.strokePath();
          }
        }, 460);
        break;
      }
      case 'clone_rush':
      default: {
        drawAndFade(() => {
          for (let i = 0; i < 4; i++) {
            const ry = y - 24 + i * 16;
            g.lineStyle(6, i % 2 === 0 ? pCol : sCol, 0.82);
            g.lineBetween(x - dir * 18, ry, x + dir * (160 + i * 28), ry);
            g.lineStyle(2, hCol, 0.95);
            g.lineBetween(x - dir * 18, ry, x + dir * (160 + i * 28), ry);
          }
        }, 460);
        break;
      }
    }

    if (cfg.pacing.chromaticSplit > 0) {
      const tintL = this.scene.add.rectangle(STAGE_W / 2 - cfg.pacing.chromaticSplit, STAGE_H / 2, STAGE_W, STAGE_H, 0xff0044, 0.14).setDepth(39);
      const tintR = this.scene.add.rectangle(STAGE_W / 2 + cfg.pacing.chromaticSplit, STAGE_H / 2, STAGE_W, STAGE_H, 0x00ffff, 0.14).setDepth(39);
      tintL.setBlendMode(Phaser.BlendModes.ADD); tintR.setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({ targets: [tintL, tintR], alpha: 0, duration: 220, onComplete: () => { tintL.destroy(); tintR.destroy(); } });
    }
  }

  /**
   * ① 触发“一角一套”专属超必杀暗场定格 + 专属 Cut-In + 专属结构编排 + 专属 5 层粒子 + 专属音效！
   */
  public triggerSuperFlash(opts: {
    x: number;
    y: number;
    color: number;
    title: string;
    fighterId: 1 | 2;
    fighterKey?: string;
    facing?: 1 | -1;
    portraitKey?: string;
    durationSec?: number;
  }): SuperVfxConfig | null {
    const cfg = opts.fighterKey ? getSuperVfxConfig(opts.fighterKey) : null;
    this.activeConfig = cfg;

    const primary = cfg ? this.hexToNum(cfg.palette.primary) : opts.color;
    const secondary = cfg ? this.hexToNum(cfg.palette.secondary) : opts.color;
    const highlight = cfg ? this.hexToNum(cfg.palette.highlight) : 0xffffff;
    const dur = cfg ? Math.max(0.24, cfg.pacing.flashFrames / 60) : (opts.durationSec ?? 0.35);
    const titleStr = cfg ? cfg.superName : opts.title;

    this.flashTimer = dur;
    this.flashDuration = dur;
    this.gatherX = opts.x;
    this.gatherY = opts.y;
    this.gatherColor = primary;
    this.gatherAccum = 0;

    this.flashScrim.setAlpha(0.74).setVisible(true);
    this.burstRing.setPosition(opts.x, opts.y).setTint(primary).setScale(0.25).setAlpha(1).setVisible(true);
    this.speedLines.setVisible(true).setAlpha(0.95);
    this.drawSpeedLines(opts.x, opts.y, secondary, 0);

    const chargeTex = cfg ? this.texForMotif(cfg.particles.chargeStyle) : 'svfx_glow';
    for (let i = 0; i < 24; i++) {
      const ang = (Math.PI * 2 * i) / 24 + Math.random() * 0.2;
      const dist = 58 + Math.random() * 62;
      this.spawnParticle({
        tex: i % 3 === 0 ? 'svfx_spark' : chargeTex,
        x: opts.x + Math.cos(ang) * dist,
        y: opts.y + Math.sin(ang) * dist,
        vx: -Math.cos(ang) * (dist / 0.28),
        vy: -Math.sin(ang) * (dist / 0.28),
        color: i % 3 === 0 ? highlight : i % 2 === 0 ? primary : secondary,
        life: 0.26 + Math.random() * 0.08,
        startScale: 0.36,
        endScale: 0.08,
        alpha: 0.96,
        rotation: ang + Math.PI,
        attractX: opts.x,
        attractY: opts.y,
        drag: 0.98,
        depth: 33,
      });
    }

    this.clearCutIn();
    const dir = opts.fighterId === 1 ? 1 : -1;
    const bandY = cfg?.cutIn.bandStyle === 'horizontal_split' ? 92 : 108;
    const bandAngle = cfg ? Phaser.Math.DegToRad(cfg.cutIn.bannerAngle * 0.28) : 0;
    const band = this.scene.add.rectangle(STAGE_W / 2, bandY, STAGE_W + 90, 50, secondary, 0.88)
      .setStrokeStyle(2.5, primary)
      .setRotation(bandAngle)
      .setDepth(41);
    const barLines = this.scene.add.graphics().setDepth(42).setRotation(bandAngle);
    barLines.lineStyle(1.4, highlight, 0.72);
    for (let i = 0; i < 6; i++) {
      const ly = bandY - 19 + i * 7.2;
      barLines.lineBetween(-20, ly, STAGE_W + 20, ly);
    }
    this.activeCutInObjects.push(band, barLines);

    if (opts.portraitKey && this.scene.textures.exists(opts.portraitKey)) {
      const cutImg = this.scene.add.image(dir === 1 ? -40 : STAGE_W + 40, bandY, opts.portraitKey)
        .setDepth(43)
        .setFlipX(dir === -1);
      cutImg.setScale(Math.min(68 / cutImg.height, 92 / cutImg.width));
      this.scene.tweens.add({
        targets: cutImg,
        x: dir === 1 ? 96 : STAGE_W - 96,
        duration: 120,
        ease: 'Back.easeOut',
      });
      this.activeCutInObjects.push(cutImg);
    }

    const titleTxt = this.scene.add.text(STAGE_W / 2 + dir * 24, bandY - 4, `★ ${titleStr}! ★`, {
      fontFamily: '"Microsoft YaHei", sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: cfg?.palette.highlight ?? '#fef08a',
      stroke: '#020617',
      strokeThickness: 4,
    }).setOrigin(0.5).setRotation(bandAngle).setDepth(44);
    this.activeCutInObjects.push(titleTxt);

    if (cfg?.subtitle) {
      const subTxt = this.scene.add.text(STAGE_W / 2 + dir * 24, bandY + 14, cfg.subtitle.toUpperCase(), {
        fontFamily: 'Impact, "Microsoft YaHei", sans-serif',
        fontSize: '9px',
        color: '#f8fafc',
        stroke: '#020617',
        strokeThickness: 2,
      }).setOrigin(0.5).setRotation(bandAngle).setDepth(44);
      this.activeCutInObjects.push(subTxt);
    }

    if (cfg) {
      this.launchStructureChoreography(cfg, opts.x, opts.y, opts.facing ?? dir);
      this.playLayerSfx(cfg);
      this.scene.cameras.main.shake(cfg.pacing.shakeDuration, cfg.pacing.shakeIntensity);
    }

    this.scene.tweens.add({
      targets: [...this.activeCutInObjects],
      alpha: 0,
      duration: 240,
      delay: Math.max(120, dur * 1000 - 40),
      onComplete: () => this.clearCutIn(),
    });
    return cfg;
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
    this.clearChoreo();
    if (this.sfxCtx) {
      this.sfxCtx.close().catch(() => {});
      this.sfxCtx = null;
    }
    for (const p of this.particles) p.spr.destroy();
    for (const g of this.ghosts) g.spr.destroy();
    this.flashScrim.destroy();
    this.speedLines.destroy();
    this.burstRing.destroy();
    this.screenFlash.destroy();
  }
}
