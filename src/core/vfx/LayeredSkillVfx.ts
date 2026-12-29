import Phaser from 'phaser';
import { getCharacterVfxConfig } from '../../data/characterVfx';
import { ensureVfxTextureAtlas, type VfxTextureKey } from './VfxTextureAtlas';
import {
  getStageGroundTint,
  loadVfxQuality,
  VFX_DEPTH,
  VFX_LIFETIMES,
  VFX_QUALITY_LIMITS,
  type SpatialMode,
  type VfxQuality,
} from './vfxConfig';

/**
 * 五层复合重粒子技能特效渲染器 v2（LayeredSkillVfx）
 *   - 6 类严格空间轨迹（彻底修复空中/天降/升空/平射贴地 BUG！）
 *   - 40 种高精羽化程序化纹理
 *   - PC 默认 1000 颗 / 移动端 600 颗对象池（支持 标准 / 高 / 极炫 动态切换）
 *   - 真实留存时间（弹坑/裂纹 5~8s、焦痕/冰痕 4~6s、浓烟/余烬 1.2~2.5s、尘墙 0.8~1.2s、碎石 1.0~1.8s）
 *   - 场地底色自适应 groundTint + 方向性震屏 + 严格 Z-Index 秩序
 */

export type ElementClass = 'fire' | 'electric' | 'blade' | 'wind' | 'heavy' | 'shadow';

export interface HeavyMaterial {
  element: ElementClass;
  coreHex: number;
  bodyHex: number;
  haloHex: number;
  smokeHex: number;
  gravity: number;
}

interface HeavyParticle {
  spr: Phaser.GameObjects.Image;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  bouncesLeft: number;
  bounceFactor: number;
  startScaleX: number;
  startScaleY: number;
  endScaleX: number;
  endScaleY: number;
  startAlpha: number;
  rotSpeed: number;
  alignToVel: boolean;
  isEmber: boolean;
}

interface LingeringDecal {
  spr: Phaser.GameObjects.Image;
  age: number;
  holdSec: number;
  fadeSec: number;
  startAlpha: number;
}

interface SkyDropObj {
  spr: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fighterKey: string;
  decalTex: VfxTextureKey;
  color: number;
}

function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16) || 0xffffff;
}

export function inferHeavyMaterial(fighterKey: string): HeavyMaterial {
  const cfg = getCharacterVfxConfig(fighterKey);
  const coreHex = hexToNum(cfg.palette[2]);
  const bodyHex = hexToNum(cfg.palette[0]);
  const haloHex = hexToNum(cfg.palette[1]);
  const s = `${fighterKey} ${cfg.displayName} ${cfg.projectile.shape} ${cfg.special.waveStyle} ${cfg.super.name}`.toLowerCase();

  if (/dragon_flame|fire|flame|inferno|hothead|ken|mai|dhalsim|炎|火/.test(s)) {
    return { element: 'fire', coreHex, bodyHex, haloHex, smokeHex: 0x1a1210, gravity: 780 };
  }
  if (/volt|photon_beam|lightning|thunder|ironman|cyclops|cable|storm|benimaru|blanka|raik|雷|电/.test(s)) {
    return { element: 'electric', coreHex, bodyHex, haloHex, smokeHex: 0x131a28, gravity: 900 };
  }
  if (/fang_lance|blade|slash|wolverine|silver|haohmaru|ukyo|raph|leo|sword|刃|斩/.test(s)) {
    return { element: 'blade', coreHex, bodyHex, haloHex, smokeHex: 0x1e2028, gravity: 960 };
  }
  if (/shadow_vortex|web_star|abyss|blackheart|akuma|gouki|bison|rugal|miduki|venom|暗|魔/.test(s)) {
    return { element: 'shadow', coreHex, bodyHex, haloHex, smokeHex: 0x0e0818, gravity: 660 };
  }
  if (/earth_spike|hulk|colossus|zangief|chang|grant|don|terry|heavy|shatter|震|地|岩/.test(s)) {
    return { element: 'heavy', coreHex, bodyHex, haloHex, smokeHex: 0x3b3124, gravity: 1120 };
  }
  return { element: 'wind', coreHex, bodyHex, haloHex, smokeHex: 0x2a3140, gravity: 680 };
}

export class LayeredSkillVfx {
  private scene: Phaser.Scene;
  private floorY: number;
  private quality: VfxQuality;
  private maxParticles: number;
  private pool: HeavyParticle[] = [];
  private decals: LingeringDecal[] = [];
  private skyDrops: SkyDropObj[] = [];
  private activeTempSprites: Phaser.GameObjects.GameObject[] = [];
  private groundTint = 0x9b9282;
  private spawnCursor = 0;

  constructor(scene: Phaser.Scene, floorY: number) {
    this.scene = scene;
    this.floorY = floorY;
    this.quality = loadVfxQuality();
    this.maxParticles = VFX_QUALITY_LIMITS[this.quality].maxParticles;
    ensureVfxTextureAtlas(scene);
    this.ensurePoolCapacity(this.maxParticles);
  }

  public setStageTint(stageKey: string): void {
    this.groundTint = getStageGroundTint(stageKey);
  }

  public getQuality(): VfxQuality {
    return this.quality;
  }

  public setQuality(q: VfxQuality): void {
    this.quality = q;
    this.maxParticles = VFX_QUALITY_LIMITS[q].maxParticles;
    this.ensurePoolCapacity(this.maxParticles);
  }

  private ensurePoolCapacity(target: number): void {
    while (this.pool.length < target) {
      const spr = this.scene.add.image(-999, -999, 'vfx_soft_glow');
      spr.setVisible(false).setDepth(VFX_DEPTH.PARTICLES_ADD);
      this.pool.push({
        spr, active: false, age: 0, life: 0.4, vx: 0, vy: 0,
        drag: 0.92, gravity: 0, bouncesLeft: 1, bounceFactor: 0.36,
        startScaleX: 0.2, startScaleY: 0.2, endScaleX: 0.02, endScaleY: 0.02,
        startAlpha: 1, rotSpeed: 0, alignToVel: false, isEmber: false,
      });
    }
  }

  private alloc(): HeavyParticle {
    const cap = Math.min(this.maxParticles, this.pool.length);
    for (let i = 0; i < cap; i++) {
      const idx = (this.spawnCursor + i) % cap;
      if (!this.pool[idx].active) {
        this.spawnCursor = (idx + 1) % cap;
        return this.pool[idx];
      }
    }
    let oldest: HeavyParticle | null = null;
    for (let i = 0; i < cap; i++) {
      const p = this.pool[i];
      if (p.isEmber && (!oldest || p.age > oldest.age)) oldest = p;
    }
    if (oldest) return oldest;
    const p = this.pool[this.spawnCursor % cap];
    this.spawnCursor = (this.spawnCursor + 1) % cap;
    return p;
  }

  private emit(opts: {
    tex: VfxTextureKey;
    x: number;
    y: number;
    vx: number;
    vy: number;
    tint: number;
    life: number;
    sx: number;
    sy?: number;
    ex?: number;
    ey?: number;
    alpha?: number;
    drag?: number;
    gravity?: number;
    bounces?: number;
    bounce?: number;
    rot?: number;
    rotSpeed?: number;
    alignToVel?: boolean;
    blend?: 'add' | 'normal';
    depth?: number;
    isEmber?: boolean;
  }): void {
    const p = this.alloc();
    p.active = true;
    p.age = 0;
    p.life = Math.max(0.06, opts.life);
    p.vx = opts.vx;
    p.vy = opts.vy;
    p.drag = opts.drag ?? 0.92;
    p.gravity = opts.gravity ?? 0;
    p.bouncesLeft = opts.bounces ?? (p.gravity > 0 ? 1 : 0);
    p.bounceFactor = opts.bounce ?? 0.36;
    p.startScaleX = opts.sx;
    p.startScaleY = opts.sy ?? opts.sx;
    p.endScaleX = opts.ex ?? opts.sx * 0.08;
    p.endScaleY = opts.ey ?? p.startScaleY * 0.08;
    p.startAlpha = opts.alpha ?? 0.95;
    p.rotSpeed = opts.rotSpeed ?? 0;
    p.alignToVel = Boolean(opts.alignToVel);
    p.isEmber = Boolean(opts.isEmber);

    p.spr.setTexture(opts.tex);
    p.spr.setPosition(opts.x, opts.y);
    p.spr.setTint(opts.tint);
    p.spr.setScale(p.startScaleX, p.startScaleY);
    p.spr.setAlpha(p.startAlpha);
    p.spr.setRotation(opts.alignToVel ? Math.atan2(opts.vy, opts.vx) : (opts.rot ?? 0));
    p.spr.setBlendMode(opts.blend === 'normal' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
    p.spr.setDepth(opts.depth ?? (opts.blend === 'normal' ? VFX_DEPTH.BACK_SMOKE : VFX_DEPTH.PARTICLES_ADD));
    p.spr.setVisible(true);
  }

  /** 地面留存贴花（弹坑/裂纹 5~8s，焦痕/冰痕 4~6s，上限 8 处，最后 1.5s 淡出！） */
  public spawnGroundDecal(x: number, tex: VfxTextureKey = 'vfx_ground_crack', tint = 0xffffff, scale = 0.68): void {
    while (this.decals.length >= VFX_LIFETIMES.maxCraters) {
      const old = this.decals.shift();
      old?.spr.destroy();
    }
    const isScorchOrFrost = tex === 'vfx_scorch_mark' || tex === 'vfx_frost_patch';
    const holdSec = isScorchOrFrost
      ? VFX_LIFETIMES.scorchMin + Math.random() * (VFX_LIFETIMES.scorchMax - VFX_LIFETIMES.scorchMin)
      : VFX_LIFETIMES.craterMin + Math.random() * (VFX_LIFETIMES.craterMax - VFX_LIFETIMES.craterMin);
    const spr = this.scene.add.image(x, this.floorY - 1, tex);
    spr.setOrigin(0.5, 0.54).setDepth(VFX_DEPTH.DECALS).setScale(scale, scale * 0.80).setAlpha(0.92);
    if (tint !== 0xffffff) spr.setTint(tint);
    this.decals.push({ spr, age: 0, holdSec, fadeSec: VFX_LIFETIMES.craterFade, startAlpha: 0.92 });
  }

  /** 方向性屏幕震动：横向技水平震、天降/升龙垂直震、爆炸复合震 */
  private triggerDirectionalShake(mode: SpatialMode, intensity = 0.011, duration = 220): void {
    if (mode === 'SKY_DROP' || mode === 'RISING_ANTI_AIR') {
      this.scene.cameras.main.shake(duration, new Phaser.Math.Vector2(intensity * 0.35, intensity * 1.25));
    } else if (mode === 'MID_TORSO' || mode === 'GROUND_WAVE') {
      this.scene.cameras.main.shake(duration, new Phaser.Math.Vector2(intensity * 1.2, intensity * 0.35));
    } else {
      this.scene.cameras.main.shake(duration, intensity);
    }
  }

  /**
   * 6 类空间轨迹专属超必杀舞台演出（严格禁止所有技能贴地！）
   */
  public spawnSpatialSuper(opts: {
    fighterKey: string;
    fighterX: number;
    fighterY: number;
    fighterHeight: number;
    targetX: number;
    facing: 1 | -1;
    spatialMode?: SpatialMode;
  }): SpatialMode {
    const cfg = getCharacterVfxConfig(opts.fighterKey);
    const mode: SpatialMode = opts.spatialMode ?? cfg.super.spatialMode ?? 'MID_TORSO';
    const mat = inferHeavyMaterial(opts.fighterKey);
    const { fighterX: fx, fighterY: fy, fighterHeight: fh, targetX, facing } = opts;
    const chestY = Math.max(24, fy - fh * 0.52);
    const qMul = VFX_QUALITY_LIMITS[this.quality].burstMul;
    const bodyTex = (cfg.textures?.body ?? 'vfx_crescent_slash') as VfxTextureKey;
    const accentTex = (cfg.textures?.accent ?? 'vfx_halo_arc') as VfxTextureKey;
    const decalTex = (cfg.textures?.decal ?? 'vfx_crater_pit') as VfxTextureKey;

    const addFlashSprite = (tex: VfxTextureKey, x: number, y: number, sx: number, sy: number, tint: number, rot: number, lifeMs: number, depth = VFX_DEPTH.SKY_STRIKE) => {
      const s = this.scene.add.image(x, y, tex)
        .setTint(tint)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(sx, sy)
        .setRotation(rot)
        .setDepth(depth)
        .setAlpha(0.96);
      this.activeTempSprites.push(s);
      this.scene.tweens.add({
        targets: s,
        scaleX: sx * 1.18,
        scaleY: sy * 1.06,
        alpha: 0,
        duration: lifeMs,
        ease: 'Quad.easeOut',
        onComplete: () => {
          s.destroy();
          const idx = this.activeTempSprites.indexOf(s);
          if (idx >= 0) this.activeTempSprites.splice(idx, 1);
        },
      });
    };

    if (mode === 'SKY_DROP') {
      // ★ 天降 / 陨石 / 落雷：发射点在屏幕顶部之外 (y = -110 ~ -10)，砸地那一帧才触发弹坑裂纹！
      const count = Math.round((4 + (Math.random() > 0.5 ? 2 : 0)) * qMul);
      for (let i = 0; i < count; i++) {
        const dropX = Phaser.Math.Clamp(targetX + (i - Math.floor(count / 2)) * 34 + (Math.random() - 0.5) * 18, 36, 390);
        const startY = -40 - i * 42 - Math.random() * 50;
        const dropTex: VfxTextureKey = mat.element === 'electric' ? 'vfx_chain_lightning' : 'vfx_meteor_streak';
        const spr = this.scene.add.image(dropX - facing * 45, startY, dropTex)
          .setTint(i % 2 === 0 ? mat.bodyHex : mat.coreHex)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(VFX_DEPTH.SKY_STRIKE)
          .setScale(mat.element === 'electric' ? 0.62 : 0.72, mat.element === 'electric' ? 0.92 : 0.65)
          .setRotation(mat.element === 'electric' ? 0 : (facing === 1 ? 1.12 : Math.PI - 1.12));
        this.skyDrops.push({
          spr,
          x: dropX - facing * 45,
          y: startY,
          vx: facing * (mat.element === 'electric' ? 0 : 195),
          vy: mat.element === 'electric' ? 760 : 540,
          fighterKey: opts.fighterKey,
          decalTex,
          color: mat.bodyHex,
        });
      }
      // 顶部云层闪光
      addFlashSprite('vfx_sky_pillar', targetX, 55, 1.3, 1.1, mat.haloHex, 0, 420);
      this.triggerDirectionalShake('SKY_DROP', 0.014, 340);
    } else if (mode === 'RISING_ANTI_AIR') {
      // ★ 升空 / 对空柱：跟随角色起跳向上爆发推进，绝不贴地！
      const rx = fx + facing * 14;
      addFlashSprite(bodyTex === 'vfx_crescent_vertical' ? 'vfx_crescent_vertical' : 'vfx_tornado_coil', rx, chestY - 26, 0.85, 1.18, mat.bodyHex, 0, 480);
      addFlashSprite('vfx_sky_pillar', rx, chestY - 40, 0.72, 1.05, mat.haloHex, 0, 420);
      addFlashSprite('vfx_sonic_cone', rx, chestY - 58, 0.75, 0.75, mat.coreHex, -Math.PI / 2, 340);
      const cnt = Math.round(22 * qMul);
      for (let i = 0; i < cnt; i++) {
        this.emit({
          tex: i % 3 === 0 ? 'vfx_ember_ribbon' : i % 2 === 0 ? 'vfx_flame_wisp' : 'vfx_spark_streak',
          x: rx + (Math.random() - 0.5) * 28,
          y: fy - Math.random() * 24,
          vx: (Math.random() - 0.5) * 85,
          vy: -195 - Math.random() * 210,
          tint: i % 3 === 0 ? mat.coreHex : mat.bodyHex,
          life: 0.42 + Math.random() * 0.25,
          sx: 0.36, sy: 0.55, ex: 0.06, ey: 0.14,
          drag: 0.90, alignToVel: true, depth: VFX_DEPTH.PARTICLES_ADD,
        });
      }
      this.triggerDirectionalShake('RISING_ANTI_AIR', 0.012, 260);
    } else if (mode === 'MID_TORSO') {
      // ★ 平射 / 胸口与手部高度：严格从 fighter.y - H * 0.52 发出！
      const bx = fx + facing * 28;
      const beamLen = 280;
      addFlashSprite('vfx_beam_core_layered', bx + facing * (beamLen * 0.46), chestY, beamLen / 220, 0.92, mat.bodyHex, facing === 1 ? 0 : Math.PI, 480);
      addFlashSprite('vfx_beam_core_layered', bx + facing * (beamLen * 0.46), chestY, beamLen / 220, 0.46, mat.coreHex, facing === 1 ? 0 : Math.PI, 420);
      addFlashSprite('vfx_sonic_cone', bx + facing * 12, chestY, 0.78, 0.78, mat.coreHex, facing === 1 ? 0 : Math.PI, 360);
      addFlashSprite('vfx_core_star', bx, chestY, 1.05, 1.05, mat.coreHex, 0, 340);
      const cnt = Math.round(24 * qMul);
      for (let i = 0; i < cnt; i++) {
        this.emit({
          tex: i % 3 === 0 ? 'vfx_ember_ribbon' : 'vfx_spark_streak',
          x: bx + facing * (Math.random() * 200),
          y: chestY + (Math.random() - 0.5) * 28,
          vx: facing * (140 + Math.random() * 190),
          vy: (Math.random() - 0.5) * 65,
          tint: i % 2 === 0 ? mat.coreHex : mat.bodyHex,
          life: 0.28 + Math.random() * 0.22,
          sx: 0.42, sy: 0.18, ex: 0.04, ey: 0.04,
          drag: 0.88, alignToVel: true, depth: VFX_DEPTH.PARTICLES_ADD,
        });
      }
      // 地板仅投射平射光束的受光反光（绝无贴地主体！）
      this.emit({
        tex: 'vfx_soft_glow', x: bx + facing * 110, y: this.floorY - 1, vx: 0, vy: 0,
        tint: mat.bodyHex, life: 0.44, sx: 2.2, sy: 0.20, ex: 1.4, ey: 0.08,
        alpha: 0.46, drag: 1, depth: VFX_DEPTH.GROUND_LIGHT,
      });
      this.triggerDirectionalShake('MID_TORSO', 0.012, 300);
    } else if (mode === 'AIRBORNE_DIVE') {
      // ★ 空中释放 / 斜下 30°~60° 俯冲或斜斩：空中炸开，绝不拉回地板！
      const startY = Math.min(chestY, fy - 42);
      const ang = facing === 1 ? 0.68 : Math.PI - 0.68;
      addFlashSprite('vfx_crescent_vertical', fx + facing * 34, startY + 12, 0.92, 0.92, mat.bodyHex, ang, 400);
      addFlashSprite(bodyTex, fx + facing * 48, startY + 22, 0.78, 0.78, mat.coreHex, ang, 380);
      const cnt = Math.round(22 * qMul);
      for (let i = 0; i < cnt; i++) {
        const a = ang + (Math.random() - 0.5) * 0.45;
        const spd = 160 + Math.random() * 190;
        this.emit({
          tex: i % 2 === 0 ? 'vfx_metal_sliver' : 'vfx_spark_streak',
          x: fx + facing * 22, y: startY,
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
          tint: i % 2 === 0 ? mat.coreHex : mat.bodyHex,
          life: 0.34 + Math.random() * 0.22,
          sx: 0.42, sy: 0.20, ex: 0.04, ey: 0.05,
          drag: 0.87, alignToVel: true, depth: VFX_DEPTH.PARTICLES_ADD,
        });
      }
      this.spawnHeavyImpact(opts.fighterKey, fx + facing * 64, Math.min(this.floorY - 26, startY + 28), 'super', false);
      this.triggerDirectionalShake('AIRBORNE_DIVE', 0.011, 240);
    } else if (mode === 'FULLSCREEN_AERIAL') {
      // ★ 全屏领域 / 高空弹幕雨：充满视口中上部 (y = 0 ~ groundY) 立体纵深！
      addFlashSprite('vfx_wing_burst', fx, chestY - 12, 1.05, 1.05, mat.haloHex, 0, 560);
      addFlashSprite('vfx_halo_arc', fx, chestY - 18, 0.92, 0.92, mat.coreHex, 0, 520);
      addFlashSprite(accentTex, targetX, 92, 0.98, 0.98, mat.bodyHex, 0, 520);
      const cnt = Math.round(34 * qMul);
      for (let i = 0; i < cnt; i++) {
        const px = 28 + Math.random() * 370;
        const py = 16 + Math.random() * (this.floorY - 46);
        this.emit({
          tex: i % 4 === 0 ? 'vfx_feather_glow' : i % 3 === 0 ? 'vfx_sakura_petal' : i % 2 === 0 ? 'vfx_card_glow' : 'vfx_core_star',
          x: px, y: py,
          vx: (Math.random() - 0.5) * 140,
          vy: (Math.random() - 0.5) * 90,
          tint: i % 3 === 0 ? mat.coreHex : i % 2 === 0 ? mat.bodyHex : mat.haloHex,
          life: 0.65 + Math.random() * 0.55,
          sx: 0.34, ex: 0.05, alpha: 0.92,
          drag: 0.92, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 6,
          depth: VFX_DEPTH.PARTICLES_ADD,
        });
      }
      // 地板仅做柔光反光
      this.emit({
        tex: 'vfx_soft_glow', x: 213, y: this.floorY - 1, vx: 0, vy: 0,
        tint: mat.haloHex, life: 0.65, sx: 3.6, sy: 0.24, ex: 2.2, ey: 0.08,
        alpha: 0.42, drag: 1, depth: VFX_DEPTH.GROUND_LIGHT,
      });
      this.triggerDirectionalShake('FULLSCREEN_AERIAL', 0.012, 340);
    } else {
      // ★ GROUND_WAVE：纯地波/砸地震波，主体贴合 groundY！
      this.spawnGroundEruption(opts.fighterKey, fx + facing * 48, true);
      this.spawnGroundEruption(opts.fighterKey, fx + facing * 96, true);
      this.spawnGroundDecal(fx + facing * 56, decalTex, 0xffffff, 0.95);
      this.triggerDirectionalShake('GROUND_WAVE', 0.014, 300);
    }

    return mode;
  }

  /** 飞行道具/突进技的高密度“五层重粒子拖尾” + 地面受光反射 + 贴地扬尘！ */
  public emitProjectileTrail(fighterKey: string, x: number, y: number, vx: number, isSuper: boolean): void {
    const mat = inferHeavyMaterial(fighterKey);
    const qMul = VFX_QUALITY_LIMITS[this.quality].trailMul;
    const dir = vx >= 0 ? -1 : 1;
    const hAbove = Math.max(0, this.floorY - y);
    const groundFactor = Math.max(0.14, 1 - hAbove / 128);

    // 1. 底层 NORMAL 深色浓烟/暗影垫底 (1.2~2.5s 留存)
    this.emit({
      tex: 'vfx_smoke_puff',
      x: x + dir * (4 + Math.random() * 8),
      y: y + (Math.random() - 0.5) * 14,
      vx: dir * (22 + Math.random() * 34),
      vy: mat.element === 'fire' ? -28 - Math.random() * 24 : (Math.random() - 0.5) * 18,
      tint: mat.smokeHex,
      life: VFX_LIFETIMES.smokeMin + Math.random() * (VFX_LIFETIMES.smokeMax - VFX_LIFETIMES.smokeMin) * 0.45,
      sx: isSuper ? 0.48 : 0.32,
      ex: isSuper ? 0.86 : 0.58,
      alpha: mat.element === 'shadow' ? 0.68 : 0.46,
      drag: 0.89, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 2.5,
      blend: 'normal', depth: VFX_DEPTH.BACK_SMOKE,
    });

    // 2. 柔光外晕体积光团 (ADD)
    this.emit({
      tex: 'vfx_soft_glow',
      x: x + dir * 3, y: y + (Math.random() - 0.5) * 8,
      vx: dir * 18, vy: 0, tint: mat.haloHex, life: 0.18,
      sx: isSuper ? 0.90 : 0.58, ex: 0.12, alpha: isSuper ? 0.42 : 0.30,
      drag: 0.9, blend: 'add', depth: VFX_DEPTH.PARTICLES_ADD - 2,
    });

    // 3. 元素特征高速微粒拖尾
    const count = Math.max(2, Math.round((isSuper ? 6 : 3) * qMul));
    for (let i = 0; i < count; i++) {
      const spreadY = (Math.random() - 0.5) * (isSuper ? 26 : 16);
      const tex: VfxTextureKey =
        mat.element === 'fire' ? (i === 0 ? 'vfx_flame_wisp' : 'vfx_ember_ribbon') :
        mat.element === 'electric' ? (i === 0 ? 'vfx_lightning_seg' : 'vfx_spark_streak') :
        mat.element === 'blade' ? (i === 0 ? 'vfx_crescent_slash' : 'vfx_metal_sliver') :
        (i === 0 ? 'vfx_spark_streak' : 'vfx_ember_dot');
      this.emit({
        tex, x: x + (Math.random() - 0.5) * 10, y: y + spreadY,
        vx: dir * (38 + Math.random() * 88),
        vy: mat.element === 'fire' ? -30 - Math.random() * 52 : (Math.random() - 0.5) * 68,
        tint: i % 2 === 0 ? mat.bodyHex : mat.coreHex,
        life: i === 0 ? 0.24 : 0.48 + Math.random() * 0.32,
        sx: i === 0 ? 0.34 : 0.20 + Math.random() * 0.14,
        sy: i === 0 ? 0.24 : 0.16,
        ex: 0.02, alpha: 0.92, drag: 0.89,
        gravity: mat.element === 'heavy' ? 920 : i > 0 ? 480 : 0,
        alignToVel: i > 0, isEmber: i > 0,
      });
    }

    // 4. 地面动态受光反射光斑 + 贴地扬尘 (使用 groundTint 适配场地底色!)
    if (groundFactor > 0.20) {
      this.emit({
        tex: 'vfx_soft_glow', x, y: this.floorY - 1, vx: 0, vy: 0,
        tint: mat.bodyHex, life: 0.14,
        sx: (isSuper ? 1.05 : 0.65) * groundFactor, sy: (isSuper ? 0.24 : 0.15) * groundFactor,
        ex: 0.16, ey: 0.04, alpha: 0.46 * groundFactor, drag: 1, depth: VFX_DEPTH.GROUND_LIGHT,
      });
      if (Math.random() < (isSuper ? 0.8 : 0.42)) {
        this.emit({
          tex: 'vfx_dust_wall', x: x + dir * 6, y: this.floorY - 3,
          vx: dir * (32 + Math.random() * 38), vy: -12 - Math.random() * 14,
          tint: this.groundTint, life: VFX_LIFETIMES.dustMin + Math.random() * 0.35,
          sx: 0.20, ex: 0.46, alpha: 0.36 * groundFactor, drag: 0.88,
          blend: 'normal', depth: VFX_DEPTH.SHADOW_SMOKE,
        });
      }
    }
  }

  /** 重击 / 必杀 / 超杀命中爆发（allowGroundDecal=false 时绝不强行把空中爆点贴到地板！） */
  public spawnHeavyImpact(
    fighterKey: string,
    x: number,
    y: number,
    level: 'light' | 'heavy' | 'super' = 'heavy',
    allowGroundDecal?: boolean
  ): void {
    const mat = inferHeavyMaterial(fighterKey);
    const qMul = VFX_QUALITY_LIMITS[this.quality].burstMul;
    const isSuper = level === 'super';
    const isHeavy = level === 'heavy' || isSuper;
    const nearFloor = allowGroundDecal !== undefined ? allowGroundDecal : y >= this.floorY - 36;

    // 1. 底层 NORMAL 浓烟底衬
    const smokeCnt = Math.max(2, Math.round((isSuper ? 12 : isHeavy ? 6 : 2) * qMul));
    for (let i = 0; i < smokeCnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (isSuper ? 125 : 72) * (0.4 + Math.random() * 0.8);
      this.emit({
        tex: 'vfx_smoke_puff', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 24, tint: mat.smokeHex,
        life: VFX_LIFETIMES.smokeMin + Math.random() * (VFX_LIFETIMES.smokeMax - VFX_LIFETIMES.smokeMin) * (isSuper ? 1 : 0.6),
        sx: isSuper ? 0.42 : 0.28, ex: isSuper ? 1.15 : 0.75, alpha: isSuper ? 0.76 : 0.56,
        drag: 0.84, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 3.0,
        blend: 'normal', depth: VFX_DEPTH.BACK_SMOKE,
      });
    }

    // 2. 2~3 层厚边扩散冲击波环 (0.18~0.45s)
    const rings = isSuper ? 3 : isHeavy ? 2 : 1;
    for (let r = 0; r < rings; r++) {
      this.emit({
        tex: 'vfx_shock_ring', x, y, vx: 0, vy: 0,
        tint: r === 0 ? mat.coreHex : r === 1 ? mat.bodyHex : mat.haloHex,
        life: VFX_LIFETIMES.ringMin + r * 0.11,
        sx: 0.18 + r * 0.08, ex: (isSuper ? 2.15 : 1.35) + r * 0.55,
        alpha: 0.96 - r * 0.18, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 4 - r,
      });
    }

    // 3. 高能星核闪爆 + 十字爆闪
    this.emit({
      tex: isHeavy ? 'vfx_impact_cross' : 'vfx_core_star', x, y, vx: 0, vy: 0,
      tint: mat.coreHex, life: isSuper ? 0.24 : 0.16,
      sx: isSuper ? 1.25 : 0.72, ex: 0.12, alpha: 1, drag: 1, rot: Math.random() * Math.PI,
      depth: VFX_DEPTH.PARTICLES_ADD + 6,
    });

    // 4. 放射状针状速度火花
    const sparkCnt = Math.max(4, Math.round((isSuper ? 28 : isHeavy ? 14 : 6) * qMul));
    for (let i = 0; i < sparkCnt; i++) {
      const ang = (Math.PI * 2 * i) / sparkCnt + (Math.random() - 0.5) * 0.28;
      const spd = (isSuper ? 270 : 175) * (0.55 + Math.random() * 0.95);
      this.emit({
        tex: mat.element === 'electric' && i % 4 === 0 ? 'vfx_lightning_seg' : 'vfx_spark_streak',
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        tint: i % 3 === 0 ? mat.coreHex : mat.bodyHex,
        life: 0.24 + Math.random() * 0.20,
        sx: (isSuper ? 0.48 : 0.34) * (0.8 + Math.random() * 0.6), sy: isSuper ? 0.24 : 0.16,
        ex: 0.02, ey: 0.04, alpha: 0.98, drag: 0.85, alignToVel: true,
        depth: VFX_DEPTH.PARTICLES_ADD + 3,
      });
    }

    // 5. 20~40 颗重力弹跳碎屑 (1.0~1.8s, 弹跳 1~2 次!)
    const debrisTex: VfxTextureKey =
      mat.element === 'heavy' ? 'vfx_debris_rock' :
      mat.element === 'blade' ? 'vfx_metal_sliver' :
      'vfx_ember_dot';
    const debrisCnt = Math.max(5, Math.round((isSuper ? 36 : isHeavy ? 20 : 6) * qMul));
    for (let i = 0; i < debrisCnt; i++) {
      const ang = -Math.PI * Math.random() + (Math.random() - 0.5) * 0.6;
      const spd = (isSuper ? 215 : 145) * (0.45 + Math.random() * 0.95);
      this.emit({
        tex: i % 4 === 0 ? debrisTex : 'vfx_ember_dot',
        x: x + (Math.random() - 0.5) * 12, y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - (isSuper ? 105 : 60),
        tint: i % 3 === 0 ? mat.coreHex : i % 2 === 0 ? mat.bodyHex : mat.haloHex,
        life: VFX_LIFETIMES.debrisMin + Math.random() * (VFX_LIFETIMES.debrisMax - VFX_LIFETIMES.debrisMin),
        sx: (isSuper ? 0.34 : 0.24) * (0.7 + Math.random() * 0.8), ex: 0.04,
        alpha: 0.98, drag: 0.94, gravity: mat.gravity,
        bounces: Math.random() < 0.5 ? 2 : 1, bounce: 0.38,
        rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 14,
        isEmber: true, depth: VFX_DEPTH.PARTICLES_ADD + 1,
      });
    }

    // 6. 仅真正近地或地面技才触发贴地尘墙 + 弹坑/裂纹！
    if (isHeavy && nearFloor) {
      const decalTex: VfxTextureKey = mat.element === 'fire' ? 'vfx_scorch_mark' : 'vfx_crater_pit';
      this.spawnGroundDecal(x, decalTex, 0xffffff, isSuper ? 0.96 : 0.62);
      for (const side of [-1, 1]) {
        for (let k = 0; k < (isSuper ? 3 : 2); k++) {
          this.emit({
            tex: 'vfx_dust_wall', x: x + side * (10 + k * 10), y: this.floorY - 4,
            vx: side * (85 + k * 42), vy: -18 - Math.random() * 20,
            tint: this.groundTint, life: VFX_LIFETIMES.dustMin + Math.random() * (VFX_LIFETIMES.dustMax - VFX_LIFETIMES.dustMin),
            sx: isSuper ? 0.42 : 0.28, ex: isSuper ? 0.92 : 0.62, alpha: 0.58,
            drag: 0.86, blend: 'normal', depth: VFX_DEPTH.SHADOW_SMOKE,
          });
        }
      }
    }
  }

  /** 纯地波/砸地喷涌（仅用于 GROUND_WAVE！） */
  public spawnGroundEruption(fighterKey: string, x: number, isSuper = false): void {
    const mat = inferHeavyMaterial(fighterKey);
    const decalTex: VfxTextureKey = mat.element === 'fire' ? 'vfx_scorch_mark' : 'vfx_ground_crack';
    this.spawnGroundDecal(x, decalTex, 0xffffff, isSuper ? 0.78 : 0.54);

    for (let i = 0; i < (isSuper ? 6 : 4); i++) {
      this.emit({
        tex: 'vfx_dust_wall', x: x + (Math.random() - 0.5) * 18, y: this.floorY - 5,
        vx: (Math.random() - 0.5) * 95, vy: -30 - Math.random() * 44,
        tint: this.groundTint, life: VFX_LIFETIMES.dustMin + Math.random() * 0.4,
        sx: 0.34, ex: 0.84, alpha: 0.64, drag: 0.85, rot: Math.random() * 0.2 - 0.1,
        blend: 'normal', depth: VFX_DEPTH.SHADOW_SMOKE,
      });
    }

    const pillarTex: VfxTextureKey =
      mat.element === 'electric' ? 'vfx_chain_lightning' :
      mat.element === 'blade' ? 'vfx_crescent_vertical' :
      'vfx_flame_wisp';
    for (let i = 0; i < 4; i++) {
      this.emit({
        tex: pillarTex, x: x + (Math.random() - 0.5) * 10, y: this.floorY - 14 - i * 14,
        vx: (Math.random() - 0.5) * 28, vy: -140 - i * 28,
        tint: i === 0 ? mat.coreHex : i % 2 === 0 ? mat.bodyHex : mat.haloHex,
        life: 0.30 + Math.random() * 0.14, sx: isSuper ? 0.54 : 0.40, sy: isSuper ? 0.74 : 0.54,
        ex: 0.08, ey: 0.88, alpha: 0.94, drag: 0.86, depth: VFX_DEPTH.PARTICLES_ADD,
      });
    }
    this.emit({
      tex: 'vfx_shock_ring', x, y: this.floorY - 2, vx: 0, vy: 0, tint: mat.bodyHex,
      life: 0.28, sx: 0.24, sy: 0.10, ex: isSuper ? 1.48 : 1.08, ey: 0.28, alpha: 0.94, drag: 1,
      depth: VFX_DEPTH.PARTICLES_ADD,
    });
    for (let i = 0; i < (isSuper ? 16 : 10); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.emit({
        tex: i % 3 === 0 ? 'vfx_debris_rock' : 'vfx_ember_dot',
        x: x + (Math.random() - 0.5) * 12, y: this.floorY - 6,
        vx: side * (45 + Math.random() * 110), vy: -145 - Math.random() * 155,
        tint: i % 2 === 0 ? mat.coreHex : this.groundTint,
        life: VFX_LIFETIMES.debrisMin + Math.random() * 0.65,
        sx: 0.26 + Math.random() * 0.14, ex: 0.04, alpha: 0.95, drag: 0.94,
        gravity: mat.gravity, bounces: 2, bounce: 0.42, isEmber: true, depth: VFX_DEPTH.PARTICLES_ADD + 1,
      });
    }
  }

  public update(dt: number): void {
    // 1. 更新天降物体 (SKY_DROP)：仅在真正砸到 floorY 的那一帧触发弹坑/裂纹/尘墙！
    for (let i = this.skyDrops.length - 1; i >= 0; i--) {
      const sd = this.skyDrops[i];
      sd.x += sd.vx * dt;
      sd.y += sd.vy * dt;
      sd.spr.setPosition(sd.x, sd.y);
      this.emit({
        tex: 'vfx_ember_ribbon', x: sd.x, y: sd.y - 16, vx: -sd.vx * 0.2, vy: -90,
        tint: sd.color, life: 0.22, sx: 0.28, sy: 0.20, ex: 0.04, alpha: 0.85,
        drag: 0.9, alignToVel: true, depth: VFX_DEPTH.SKY_STRIKE - 1,
      });
      if (sd.y >= this.floorY - 8) {
        this.spawnGroundDecal(sd.x, sd.decalTex, 0xffffff, 0.82);
        this.spawnHeavyImpact(sd.fighterKey, sd.x, this.floorY - 8, 'super', true);
        sd.spr.destroy();
        this.skyDrops.splice(i, 1);
      }
    }

    // 2. 更新对象池重粒子（重力 + 1~2 次弹跳 + 空气急刹阻力！）
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.spr.setVisible(false);
        continue;
      }
      const t = p.age / p.life;
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.vy += p.gravity * dt;

      let nx = p.spr.x + p.vx * dt;
      let ny = p.spr.y + p.vy * dt;

      if (p.gravity > 0 && ny >= this.floorY - 2) {
        ny = this.floorY - 2;
        if (p.bouncesLeft > 0 && Math.abs(p.vy) > 45) {
          p.vy = -Math.abs(p.vy) * p.bounceFactor;
          p.vx *= 0.65;
          p.bouncesLeft--;
        } else {
          p.vy = 0;
          p.vx *= 0.80;
        }
      }

      p.spr.setPosition(nx, ny);
      const easeOut = 1 - Math.pow(1 - t, 2.2);
      p.spr.setScale(
        p.startScaleX + (p.endScaleX - p.startScaleX) * easeOut,
        p.startScaleY + (p.endScaleY - p.startScaleY) * easeOut
      );
      p.spr.setAlpha(p.startAlpha * (1 - Math.pow(t, 1.8)));
      if (p.alignToVel && (Math.abs(p.vx) > 2 || Math.abs(p.vy) > 2)) {
        p.spr.setRotation(Math.atan2(p.vy, p.vx));
      } else if (p.rotSpeed !== 0) {
        p.spr.rotation += p.rotSpeed * dt;
      }
    }

    // 3. 更新滞留地面弹坑/焦痕/龟裂贴花 (最后 1.5s 平滑淡出!)
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.holdSec + d.fadeSec) {
        d.spr.destroy();
        this.decals.splice(i, 1);
      } else if (d.age > d.holdSec) {
        d.spr.setAlpha(d.startAlpha * (1 - (d.age - d.holdSec) / d.fadeSec));
      }
    }
  }

  /** 翻滚闪避贴地扬尘与速度残影（零 Graphics 几何占位！） */
  public spawnRollDust(x: number, facing: 1 | -1): void {
    for (let i = 0; i < 4; i++) {
      this.emit({
        tex: i % 2 === 0 ? 'vfx_dust_wall' : 'vfx_smoke_puff',
        x: x - facing * (6 + i * 6),
        y: this.floorY - 4,
        vx: -facing * (45 + i * 24),
        vy: -14 - Math.random() * 18,
        tint: this.groundTint,
        life: 0.38 + Math.random() * 0.22,
        sx: 0.24, ex: 0.56, alpha: 0.58, drag: 0.86,
        blend: 'normal', depth: VFX_DEPTH.SHADOW_SMOKE,
      });
    }
    this.emit({
      tex: 'vfx_speed_needle', x: x - facing * 10, y: this.floorY - 26,
      vx: -facing * 120, vy: 0, tint: 0xe0f2fe, life: 0.20,
      sx: 0.65, sy: 0.55, ex: 0.1, alpha: 0.85, drag: 0.88,
      rot: facing === 1 ? 0 : Math.PI, depth: VFX_DEPTH.PARTICLES_ADD,
    });
  }

  /** 精准弹反 PARRY! 金白星芒 + 扩散冲击环 */
  public spawnParryBurst(x: number, y: number): void {
    this.emit({
      tex: 'vfx_core_star', x, y, vx: 0, vy: 0, tint: 0xfffbeb,
      life: 0.26, sx: 1.25, ex: 0.15, alpha: 1, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 6,
    });
    this.emit({
      tex: 'vfx_shock_ring', x, y, vx: 0, vy: 0, tint: 0xfde047,
      life: 0.28, sx: 0.22, ex: 1.75, alpha: 0.98, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 5,
    });
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
      const spd = 175 + Math.random() * 145;
      this.emit({
        tex: 'vfx_spark_streak', x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        tint: i % 2 === 0 ? 0xfef08a : 0xffffff, life: 0.26 + Math.random() * 0.14,
        sx: 0.42, sy: 0.20, ex: 0.02, alpha: 0.98, drag: 0.86, alignToVel: true,
        depth: VFX_DEPTH.PARTICLES_ADD + 4,
      });
    }
  }

  /** 破防 CRUSH! 棱面碎玻璃崩裂 */
  public spawnGuardCrush(x: number, y: number): void {
    this.emit({
      tex: 'vfx_shock_ring', x, y, vx: 0, vy: 0, tint: 0xf87171,
      life: 0.34, sx: 0.25, ex: 1.85, alpha: 0.95, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 5,
    });
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 165;
      this.emit({
        tex: 'vfx_glass_shatter', x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 65,
        tint: i % 2 === 0 ? 0xfca5a5 : 0xe0f2fe, life: 0.72 + Math.random() * 0.48,
        sx: 0.30 + Math.random() * 0.18, ex: 0.06, alpha: 0.95, drag: 0.93,
        gravity: 860, bounces: 1, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 16,
        isEmber: true, depth: VFX_DEPTH.PARTICLES_ADD + 3,
      });
    }
  }

  /** 墙角反弹 Wall Bounce! */
  public spawnWallBounce(x: number, y: number, facing: 1 | -1): void {
    this.emit({
      tex: 'vfx_shock_ring', x, y, vx: 0, vy: 0, tint: 0xfde047,
      life: 0.28, sx: 0.16, sy: 0.36, ex: 0.72, ey: 1.48, alpha: 0.95, drag: 1,
      depth: VFX_DEPTH.PARTICLES_ADD + 4,
    });
    for (let i = 0; i < 14; i++) {
      this.emit({
        tex: i % 2 === 0 ? 'vfx_debris_rock' : 'vfx_dust_wall', x, y: y + (Math.random() - 0.5) * 28,
        vx: -facing * (80 + Math.random() * 120), vy: (Math.random() - 0.5) * 120,
        tint: i % 2 === 0 ? this.groundTint : 0xfef08a,
        life: 0.55 + Math.random() * 0.45, sx: 0.26, ex: 0.05, alpha: 0.90, drag: 0.92,
        gravity: i % 2 === 0 ? 820 : -20, bounces: 1, isEmber: true, depth: VFX_DEPTH.PARTICLES_ADD + 2,
      });
    }
  }

  /** 投技抓取定格星芒火花（Catch & Lock） */
  public spawnGrabSpark(x: number, y: number): void {
    this.emit({
      tex: 'vfx_core_star', x, y, vx: 0, vy: 0, tint: 0xfffbeb,
      life: 0.20, sx: 0.95, ex: 0.12, alpha: 1, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 6,
    });
    this.emit({
      tex: 'vfx_shock_ring', x, y, vx: 0, vy: 0, tint: 0xfde047,
      life: 0.22, sx: 0.18, ex: 1.15, alpha: 0.92, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 5,
    });
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.2;
      const spd = 95 + Math.random() * 85;
      this.emit({
        tex: 'vfx_spark_streak', x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        tint: i % 2 === 0 ? 0xfef08a : 0xffffff, life: 0.20 + Math.random() * 0.10,
        sx: 0.30, sy: 0.16, ex: 0.02, alpha: 0.95, drag: 0.85, alignToVel: true,
        depth: VFX_DEPTH.PARTICLES_ADD + 4,
      });
    }
  }

  /** 投技砸地强冲击（Slam Impact）：弹坑 + 裂纹 + 两侧尘墙 + 重力弹跳碎石！ */
  public spawnThrowSlamImpact(x: number, fighterKey: string): void {
    const mat = inferHeavyMaterial(fighterKey);
    // 滞留弹坑 & 辐射裂纹 + 垂直方向性震屏
    this.spawnGroundDecal(x, 'vfx_crater_pit', this.groundTint, 0.88);
    this.spawnGroundDecal(x, 'vfx_ground_crack', 0x1e1b18, 0.96);
    this.triggerDirectionalShake('SKY_DROP', 0.015, 200);
    // 双侧贴地横向尘墙
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < 5; i++) {
        this.emit({
          tex: 'vfx_dust_wall', x: x + side * (8 + i * 10), y: this.floorY - 5,
          vx: side * (55 + i * 28), vy: -16 - Math.random() * 24,
          tint: this.groundTint, life: VFX_LIFETIMES.dustMin + Math.random() * 0.4,
          sx: 0.30, ex: 0.72, alpha: 0.68, drag: 0.86,
          blend: 'normal', depth: VFX_DEPTH.SHADOW_SMOKE,
        });
      }
    }
    // 冲击波环 & 核心闪爆
    this.emit({
      tex: 'vfx_shock_ring', x, y: this.floorY - 6, vx: 0, vy: 0, tint: 0xfef08a,
      life: 0.30, sx: 0.22, sy: 0.12, ex: 1.95, ey: 0.78, alpha: 0.96, drag: 1,
      depth: VFX_DEPTH.PARTICLES_ADD + 4,
    });
    this.emit({
      tex: 'vfx_impact_cross', x, y: this.floorY - 8, vx: 0, vy: 0, tint: mat.coreHex,
      life: 0.20, sx: 0.95, ex: 0.12, alpha: 0.98, drag: 1, depth: VFX_DEPTH.PARTICLES_ADD + 5,
    });
    // 重力弹跳碎石
    for (let i = 0; i < 20; i++) {
      const ang = -Math.PI * (0.12 + Math.random() * 0.76);
      const spd = 120 + Math.random() * 145;
      this.emit({
        tex: i % 3 === 0 ? 'vfx_debris_rock' : 'vfx_ember_dot',
        x: x + (Math.random() - 0.5) * 18, y: this.floorY - 4,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 45,
        tint: i % 3 === 0 ? this.groundTint : mat.bodyHex,
        life: VFX_LIFETIMES.debrisMin + Math.random() * 0.65,
        sx: i % 3 === 0 ? 0.30 : 0.20, ex: 0.05, alpha: 0.96, drag: 0.94,
        gravity: 960, bounces: 2, bounce: 0.42,
        rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 14,
        isEmber: true, depth: VFX_DEPTH.PARTICLES_ADD + 2,
      });
    }
  }

  public clear(): void {
    for (const p of this.pool) { p.active = false; p.spr.setVisible(false); }
    for (const d of this.decals) d.spr.destroy();
    this.decals = [];
    for (const sd of this.skyDrops) sd.spr.destroy();
    this.skyDrops = [];
    for (const o of this.activeTempSprites) if (o.active) o.destroy();
    this.activeTempSprites = [];
  }

  public destroy(): void {
    this.clear();
    for (const p of this.pool) p.spr.destroy();
    this.pool = [];
  }
}
