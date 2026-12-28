import Phaser from 'phaser';
import { getCharacterVfxConfig } from '../../data/characterVfx';
import { ensureVfxTextureAtlas, type VfxTextureKey } from './VfxTextureAtlas';

/**
 * 五层复合重粒子技能特效渲染器（LayeredSkillVfx）
 *
 * 物理特性：
 *   - 450 颗全局上限对象池（超出自动回收最早余烬，桌面稳定、手机不卡）
 *   - 爆发式初速度 + 强空气阻力 (drag) 制造“空气炸开一瞬”顿挫感
 *   - 碎屑/熔渣/冰渣/金属火星带真实重力 (gravityY: 600~1100) + 地面一次弹跳 + 滚动摩擦
 *   - 双混合模式明暗反差：底层 NORMAL 深色浓烟/焦黑余烬 + 中心 ADD 过曝高亮
 *   - 地面动态光斑反射 + 贴地气浪尘土 + 滞留 0.8~2.0s 的龟裂纹路/余烬/浓烟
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
  bounced: boolean;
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

const MAX_PARTICLES = 450;
const MAX_DECALS = 14;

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
    return { element: 'fire', coreHex, bodyHex, haloHex, smokeHex: 0x1a1210, gravity: 760 };
  }
  if (/volt|photon_beam|lightning|thunder|ironman|cyclops|cable|storm|benimaru|blanka|raik|雷|电/.test(s)) {
    return { element: 'electric', coreHex, bodyHex, haloHex, smokeHex: 0x131a28, gravity: 880 };
  }
  if (/fang_lance|blade|slash|wolverine|silver|haohmaru|ukyo|raph|leo|sword|刃|斩/.test(s)) {
    return { element: 'blade', coreHex, bodyHex, haloHex, smokeHex: 0x1e2028, gravity: 940 };
  }
  if (/shadow_vortex|web_star|abyss|blackheart|akuma|gouki|bison|rugal|miduki|venom|暗|魔/.test(s)) {
    return { element: 'shadow', coreHex, bodyHex, haloHex, smokeHex: 0x0e0818, gravity: 640 };
  }
  if (/earth_spike|hulk|colossus|zangief|chang|grant|don|terry|heavy|shatter|震|地|岩/.test(s)) {
    return { element: 'heavy', coreHex, bodyHex, haloHex, smokeHex: 0x3b3124, gravity: 1080 };
  }
  return { element: 'wind', coreHex, bodyHex, haloHex, smokeHex: 0x2a3140, gravity: 660 };
}

export class LayeredSkillVfx {
  private scene: Phaser.Scene;
  private floorY: number;
  private pool: HeavyParticle[] = [];
  private decals: LingeringDecal[] = [];
  private spawnCursor = 0;

  constructor(scene: Phaser.Scene, floorY: number) {
    this.scene = scene;
    this.floorY = floorY;
    ensureVfxTextureAtlas(scene);
    this.initPool();
  }

  private initPool(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const spr = this.scene.add.image(-999, -999, 'vfx_soft_glow');
      spr.setVisible(false).setDepth(26);
      this.pool.push({
        spr,
        active: false,
        age: 0,
        life: 0.4,
        vx: 0,
        vy: 0,
        drag: 0.92,
        gravity: 0,
        bounced: false,
        bounceFactor: 0.36,
        startScaleX: 0.2,
        startScaleY: 0.2,
        endScaleX: 0.02,
        endScaleY: 0.02,
        startAlpha: 1,
        rotSpeed: 0,
        alignToVel: false,
        isEmber: false,
      });
    }
  }

  private alloc(preferRecycleEmber = true): HeavyParticle {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.spawnCursor + i) % MAX_PARTICLES;
      if (!this.pool[idx].active) {
        this.spawnCursor = (idx + 1) % MAX_PARTICLES;
        return this.pool[idx];
      }
    }
    // 对象池满：优先回收最早的余烬粒子
    if (preferRecycleEmber) {
      let oldest: HeavyParticle | null = null;
      for (const p of this.pool) {
        if (p.isEmber && (!oldest || p.age > oldest.age)) oldest = p;
      }
      if (oldest) return oldest;
    }
    const p = this.pool[this.spawnCursor];
    this.spawnCursor = (this.spawnCursor + 1) % MAX_PARTICLES;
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
    p.bounced = false;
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
    p.spr.setDepth(opts.depth ?? (opts.blend === 'normal' ? 23 : 27));
    p.spr.setVisible(true);
  }

  /** 在地面生成滞留 0.8~2.0s 的龟裂/焦痕贴花 */
  public spawnGroundCrack(x: number, tint = 0xffffff, scale = 0.65, holdSec = 1.15): void {
    while (this.decals.length >= MAX_DECALS) {
      const old = this.decals.shift();
      old?.spr.destroy();
    }
    const spr = this.scene.add.image(x, this.floorY - 1, 'vfx_ground_crack');
    spr.setOrigin(0.5, 0.55).setDepth(7).setScale(scale, scale * 0.82).setAlpha(0.92);
    if (tint !== 0xffffff) spr.setTint(tint);
    this.decals.push({ spr, age: 0, holdSec, fadeSec: 0.75, startAlpha: 0.92 });
  }

  /** 飞行道具/突进技的高密度“五层重粒子拖尾” + 地面受光反射 + 贴地扬尘！ */
  public emitProjectileTrail(fighterKey: string, x: number, y: number, vx: number, isSuper: boolean): void {
    const mat = inferHeavyMaterial(fighterKey);
    const dir = vx >= 0 ? -1 : 1;
    const hAbove = Math.max(0, this.floorY - y);
    const groundFactor = Math.max(0.18, 1 - hAbove / 120);

    // 1. 底层 NORMAL 深色浓烟/暗影垫底（拉出极强明暗重量反差！）
    this.emit({
      tex: 'vfx_smoke_puff',
      x: x + dir * (4 + Math.random() * 8),
      y: y + (Math.random() - 0.5) * 14,
      vx: dir * (22 + Math.random() * 34),
      vy: mat.element === 'fire' ? -28 - Math.random() * 24 : (Math.random() - 0.5) * 18,
      tint: mat.smokeHex,
      life: 0.42 + Math.random() * 0.28,
      sx: isSuper ? 0.48 : 0.32,
      ex: isSuper ? 0.82 : 0.56,
      alpha: mat.element === 'shadow' ? 0.68 : 0.46,
      drag: 0.89,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 2.5,
      blend: 'normal',
      depth: 22,
    });

    // 2. 柔光外晕体积光团 (ADD)
    this.emit({
      tex: 'vfx_soft_glow',
      x: x + dir * 3,
      y: y + (Math.random() - 0.5) * 8,
      vx: dir * 18,
      vy: 0,
      tint: mat.haloHex,
      life: 0.16,
      sx: isSuper ? 0.88 : 0.56,
      ex: 0.12,
      alpha: isSuper ? 0.42 : 0.30,
      drag: 0.9,
      blend: 'add',
      depth: 25,
    });

    // 3. 元素特征高速微粒拖尾（单次 3~6 颗，持续堆叠出 60~120 颗重粒子！）
    const count = isSuper ? 6 : 3;
    for (let i = 0; i < count; i++) {
      const spreadY = (Math.random() - 0.5) * (isSuper ? 26 : 16);
      if (mat.element === 'fire') {
        this.emit({
          tex: i === 0 ? 'vfx_flame_wisp' : 'vfx_ember_dot',
          x: x + (Math.random() - 0.5) * 10,
          y: y + spreadY,
          vx: dir * (30 + Math.random() * 65),
          vy: -35 - Math.random() * 55,
          tint: i % 2 === 0 ? mat.bodyHex : mat.coreHex,
          life: i === 0 ? 0.28 : 0.52 + Math.random() * 0.28,
          sx: i === 0 ? 0.28 : 0.18 + Math.random() * 0.16,
          ex: 0.02,
          alpha: 0.9,
          drag: 0.90,
          gravity: i === 0 ? -40 : 620,
          rot: Math.random() * Math.PI * 2,
          isEmber: i > 0,
        });
      } else if (mat.element === 'electric') {
        this.emit({
          tex: i === 0 ? 'vfx_lightning_seg' : 'vfx_spark_streak',
          x: x + (Math.random() - 0.5) * 16,
          y: y + spreadY,
          vx: dir * (55 + Math.random() * 90),
          vy: (Math.random() - 0.5) * 85,
          tint: i === 0 ? mat.coreHex : mat.bodyHex,
          life: 0.14 + Math.random() * 0.14,
          sx: i === 0 ? 0.34 : 0.26,
          sy: i === 0 ? 0.24 : 0.16,
          ex: 0.02,
          alpha: 0.95,
          drag: 0.86,
          alignToVel: i > 0,
          rot: i === 0 ? (Math.random() - 0.5) * 1.4 : 0,
        });
      } else if (mat.element === 'blade') {
        this.emit({
          tex: i === 0 ? 'vfx_crescent_slash' : 'vfx_spark_streak',
          x: x + dir * 4,
          y: y + spreadY * 0.8,
          vx: dir * (70 + Math.random() * 95),
          vy: (Math.random() - 0.5) * 70,
          tint: i === 0 ? mat.bodyHex : mat.coreHex,
          life: 0.18 + Math.random() * 0.12,
          sx: i === 0 ? 0.36 : 0.30,
          sy: i === 0 ? 0.36 : 0.14,
          ex: 0.02,
          alpha: 0.9,
          drag: 0.88,
          alignToVel: i > 0,
        });
      } else {
        this.emit({
          tex: i === 0 ? 'vfx_spark_streak' : 'vfx_ember_dot',
          x: x + (Math.random() - 0.5) * 12,
          y: y + spreadY,
          vx: dir * (42 + Math.random() * 80),
          vy: (Math.random() - 0.5) * 58,
          tint: i % 2 === 0 ? mat.coreHex : mat.bodyHex,
          life: 0.24 + Math.random() * 0.24,
          sx: i === 0 ? 0.28 : 0.16 + Math.random() * 0.12,
          sy: i === 0 ? 0.14 : 0.16,
          ex: 0.02,
          alpha: 0.88,
          drag: 0.89,
          gravity: mat.element === 'heavy' ? 880 : 320,
          alignToVel: i === 0,
          isEmber: i > 0,
        });
      }
    }

    // 4. 地面受光反射光斑 + 被气流掀起的贴地尘土（低空掠过交互感！）
    if (groundFactor > 0.25) {
      this.emit({
        tex: 'vfx_soft_glow',
        x,
        y: this.floorY - 1,
        vx: 0,
        vy: 0,
        tint: mat.bodyHex,
        life: 0.12,
        sx: (isSuper ? 0.95 : 0.62) * groundFactor,
        sy: (isSuper ? 0.22 : 0.14) * groundFactor,
        ex: 0.15,
        ey: 0.04,
        alpha: 0.48 * groundFactor,
        drag: 1,
        depth: 8,
      });
      if (Math.random() < (isSuper ? 0.85 : 0.45)) {
        this.emit({
          tex: 'vfx_smoke_puff',
          x: x + dir * 6,
          y: this.floorY - 3,
          vx: dir * (28 + Math.random() * 35),
          vy: -14 - Math.random() * 18,
          tint: 0x8a8275,
          life: 0.36 + Math.random() * 0.2,
          sx: 0.18,
          ex: 0.42,
          alpha: 0.34 * groundFactor,
          drag: 0.88,
          blend: 'normal',
          depth: 9,
        });
      }
    }
  }

  /**
   * ⑤ 重击 / 必杀 / 超杀命中爆发（满屏重粒子 + 2~3 层厚冲击波 + 20~40 颗重力弹跳碎屑 + 浓烟底衬 + 滞留龟裂！）
   */
  public spawnHeavyImpact(
    fighterKey: string,
    x: number,
    y: number,
    level: 'light' | 'heavy' | 'super' = 'heavy'
  ): void {
    const mat = inferHeavyMaterial(fighterKey);
    const isSuper = level === 'super';
    const isHeavy = level === 'heavy' || isSuper;

    // 1. 底层厚重黑烟/暗影垫底 (NORMAL 混合 — 压出强立体明暗反差！)
    const smokeCnt = isSuper ? 12 : isHeavy ? 6 : 2;
    for (let i = 0; i < smokeCnt; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (isSuper ? 120 : 70) * (0.4 + Math.random() * 0.8);
      this.emit({
        tex: 'vfx_smoke_puff',
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 24,
        tint: mat.smokeHex,
        life: (isSuper ? 1.15 : 0.72) + Math.random() * 0.45,
        sx: isSuper ? 0.42 : 0.28,
        ex: isSuper ? 1.15 : 0.75,
        alpha: isSuper ? 0.76 : 0.56,
        drag: 0.84,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 3.0,
        blend: 'normal',
        depth: 24,
      });
    }

    // 2. 2~3 层不同扩散速度的厚边缘冲击波环
    const rings = isSuper ? 3 : isHeavy ? 2 : 1;
    for (let r = 0; r < rings; r++) {
      this.emit({
        tex: 'vfx_shock_ring',
        x, y, vx: 0, vy: 0,
        tint: r === 0 ? mat.coreHex : r === 1 ? mat.bodyHex : mat.haloHex,
        life: 0.22 + r * 0.11,
        sx: 0.18 + r * 0.08,
        ex: (isSuper ? 2.1 : 1.35) + r * 0.55,
        alpha: 0.95 - r * 0.18,
        drag: 1,
        depth: 33 - r,
      });
    }

    // 3. 白炽米字星核闪爆
    this.emit({
      tex: 'vfx_core_star',
      x, y, vx: 0, vy: 0,
      tint: mat.coreHex,
      life: isSuper ? 0.24 : 0.14,
      sx: isSuper ? 1.25 : 0.72,
      ex: 0.12,
      alpha: 1,
      drag: 1,
      rot: Math.random() * Math.PI,
      depth: 35,
    });

    // 4. 放射状针状速度火花（爆发初速 → 强阻力急刹！）
    const sparkCnt = isSuper ? 28 : isHeavy ? 14 : 6;
    for (let i = 0; i < sparkCnt; i++) {
      const ang = (Math.PI * 2 * i) / sparkCnt + (Math.random() - 0.5) * 0.28;
      const spd = (isSuper ? 260 : 175) * (0.55 + Math.random() * 0.95);
      this.emit({
        tex: mat.element === 'electric' && i % 4 === 0 ? 'vfx_lightning_seg' : 'vfx_spark_streak',
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        tint: i % 3 === 0 ? mat.coreHex : mat.bodyHex,
        life: 0.26 + Math.random() * 0.22,
        sx: (isSuper ? 0.48 : 0.34) * (0.8 + Math.random() * 0.6),
        sy: isSuper ? 0.26 : 0.18,
        ex: 0.02,
        ey: 0.04,
        alpha: 0.98,
        drag: 0.85,
        alignToVel: true,
        depth: 32,
      });
    }

    // 5. 20~40 颗受重力影响 + 地面一次弹跳的高亮碎屑/熔渣/冰渣/金属碎片！
    const debrisCnt = isSuper ? 36 : isHeavy ? 20 : 6;
    for (let i = 0; i < debrisCnt; i++) {
      const ang = -Math.PI * Math.random() + (Math.random() - 0.5) * 0.6;
      const spd = (isSuper ? 210 : 145) * (0.45 + Math.random() * 0.95);
      this.emit({
        tex: 'vfx_ember_dot',
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isSuper ? 95 : 55),
        tint: i % 3 === 0 ? mat.coreHex : i % 2 === 0 ? mat.bodyHex : mat.haloHex,
        life: (isSuper ? 1.25 : 0.85) + Math.random() * 0.65,
        sx: (isSuper ? 0.34 : 0.24) * (0.7 + Math.random() * 0.8),
        ex: 0.04,
        alpha: 0.98,
        drag: 0.94,
        gravity: mat.gravity,
        bounce: 0.38,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
        isEmber: true,
        depth: 30,
      });
    }

    // 6. 贴地气浪尘墙 + 滞留地面龟裂/焦痕
    if (isHeavy) {
      this.spawnGroundCrack(x, mat.element === 'electric' ? 0x60a5fa : mat.element === 'fire' ? 0x451a03 : 0x111111, isSuper ? 0.95 : 0.60, isSuper ? 1.65 : 1.0);
      for (const side of [-1, 1]) {
        for (let k = 0; k < (isSuper ? 4 : 2); k++) {
          this.emit({
            tex: 'vfx_smoke_puff',
            x: x + side * (10 + k * 8),
            y: this.floorY - 4,
            vx: side * (85 + k * 42),
            vy: -18 - Math.random() * 24,
            tint: 0x9b9282,
            life: 0.55 + Math.random() * 0.3,
            sx: isSuper ? 0.38 : 0.24,
            ex: isSuper ? 0.82 : 0.54,
            alpha: 0.52,
            drag: 0.86,
            blend: 'normal',
            depth: 10,
          });
        }
      }
    }
  }

  /**
   * 替代旧版绿色拱包地波：重型喷涌火柱 / 雷柱 / 碎岩 / 冰晶 / 暗影裂隙！
   */
  public spawnGroundEruption(fighterKey: string, x: number, isSuper = false): void {
    const mat = inferHeavyMaterial(fighterKey);

    // 1. 地面放射裂纹与焦痕（滞留 1.0~1.8s！）
    this.spawnGroundCrack(x, 0x0a0a0c, isSuper ? 0.72 : 0.48, isSuper ? 1.5 : 0.95);

    // 2. 底部 NORMAL 浓烟爆发垫底
    for (let i = 0; i < (isSuper ? 6 : 4); i++) {
      this.emit({
        tex: 'vfx_smoke_puff',
        x: x + (Math.random() - 0.5) * 18,
        y: this.floorY - 6,
        vx: (Math.random() - 0.5) * 90,
        vy: -35 - Math.random() * 50,
        tint: mat.smokeHex,
        life: 0.72 + Math.random() * 0.42,
        sx: 0.34,
        ex: 0.84,
        alpha: 0.68,
        drag: 0.85,
        rot: Math.random() * Math.PI * 2,
        blend: 'normal',
        depth: 22,
      });
    }

    // 3. 喷涌主柱（按元素使用 flame_wisp / lightning_seg / crescent_slash / soft_glow — 绝非绿色拱包！）
    const pillarTex: VfxTextureKey =
      mat.element === 'electric' ? 'vfx_lightning_seg' :
      mat.element === 'blade' ? 'vfx_crescent_slash' :
      mat.element === 'fire' ? 'vfx_flame_wisp' :
      'vfx_flame_wisp';

    for (let i = 0; i < 4; i++) {
      this.emit({
        tex: pillarTex,
        x: x + (Math.random() - 0.5) * 10,
        y: this.floorY - 12 - i * 14,
        vx: (Math.random() - 0.5) * 28,
        vy: -135 - i * 28,
        tint: i === 0 ? mat.coreHex : i % 2 === 0 ? mat.bodyHex : mat.haloHex,
        life: 0.28 + Math.random() * 0.14,
        sx: isSuper ? 0.52 : 0.38,
        sy: isSuper ? 0.72 : 0.52,
        ex: 0.08,
        ey: 0.85,
        alpha: 0.94,
        drag: 0.86,
        rot: mat.element === 'electric' ? Math.PI / 2 : (Math.random() - 0.5) * 0.35,
        depth: 27,
      });
    }

    // 4. 贴地扩散横向冲击环 + 重力弹跳碎石火星
    this.emit({
      tex: 'vfx_shock_ring',
      x, y: this.floorY - 2, vx: 0, vy: 0,
      tint: mat.bodyHex,
      life: 0.28,
      sx: 0.24, sy: 0.10,
      ex: isSuper ? 1.45 : 1.05, ey: 0.28,
      alpha: 0.92,
      drag: 1,
      depth: 26,
    });
    for (let i = 0; i < (isSuper ? 16 : 10); i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.emit({
        tex: 'vfx_ember_dot',
        x: x + (Math.random() - 0.5) * 12,
        y: this.floorY - 6,
        vx: side * (45 + Math.random() * 110),
        vy: -140 - Math.random() * 150,
        tint: i % 2 === 0 ? mat.coreHex : mat.bodyHex,
        life: 0.95 + Math.random() * 0.55,
        sx: 0.24 + Math.random() * 0.14,
        ex: 0.04,
        alpha: 0.95,
        drag: 0.94,
        gravity: mat.gravity,
        bounce: 0.42,
        isEmber: true,
        depth: 29,
      });
    }
  }

  public update(dt: number): void {
    // 更新 450 颗对象池重粒子（物理重力 + 地面一次弹跳 + 空气急刹阻力！）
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

      // 真实地面一次弹跳与滚动摩擦
      if (p.gravity > 0 && ny >= this.floorY - 2) {
        ny = this.floorY - 2;
        if (!p.bounced && Math.abs(p.vy) > 45) {
          p.vy = -Math.abs(p.vy) * p.bounceFactor;
          p.vx *= 0.65;
          p.bounced = true;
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

    // 更新滞留地面龟裂贴花 (0.8~2.0s 缓慢淡出)
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.holdSec + d.fadeSec) {
        d.spr.destroy();
        this.decals.splice(i, 1);
      } else if (d.age > d.holdSec) {
        const ft = (d.age - d.holdSec) / d.fadeSec;
        d.spr.setAlpha(d.startAlpha * (1 - ft));
      }
    }
  }

  public clear(): void {
    for (const p of this.pool) {
      p.active = false;
      p.spr.setVisible(false);
    }
    for (const d of this.decals) d.spr.destroy();
    this.decals = [];
  }

  public destroy(): void {
    this.clear();
    for (const p of this.pool) p.spr.destroy();
    this.pool = [];
  }
}
