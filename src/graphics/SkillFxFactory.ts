import Phaser from 'phaser';
import { ensureVfxTextureAtlas, type VfxTextureKey } from '../core/vfx/VfxTextureAtlas';
import { inferHeavyMaterial } from '../core/vfx/LayeredSkillVfx';
import {
  getCharacterVfxConfig,
  type CustomProjShape,
  type CustomWaveStyle,
  type ProjTrajectory,
} from '../data/characterVfx';
import type { SkillDef } from '../types';

export interface ProjectileSpec {
  shape: CustomProjShape;
  trajectory: ProjTrajectory;
  hitW: number;
  hitH: number;
  yOffset: number;
  spinSpeed: number;
  palette: [string, string, string];
  scale: number;
  fighterKey: string;
}

export function inferProjectileSpec(fighterKey: string, _sk: SkillDef, isSuper: boolean): ProjectileSpec {
  const cfg = getCharacterVfxConfig(fighterKey);
  const mul = isSuper ? 1.28 : 1.0;
  return {
    shape: isSuper ? cfg.super.shape : cfg.projectile.shape,
    trajectory: cfg.projectile.trajectory,
    hitW: Math.round(cfg.projectile.hitW * mul),
    hitH: Math.round(cfg.projectile.hitH * mul),
    yOffset: cfg.projectile.yOffset,
    spinSpeed: cfg.projectile.spinSpeed,
    palette: cfg.palette,
    scale: cfg.projectile.scale * mul,
    fighterKey,
  };
}

export function inferWaveShape(fighterKey: string, _sk?: SkillDef): CustomWaveStyle {
  return getCharacterVfxConfig(fighterKey).special.waveStyle;
}

/**
 * 五层复合技能主体容器（100% 使用 VfxTextureAtlas 高精羽化纹理，彻底废除 Graphics 几何画法！）
 *   - 底层 NORMAL 深色浓烟/暗影垫底
 *   - 中层主形态高精贴图（新月刀光 / 火焰舌 / 锯齿电弧 / 星核）
 *   - 外层柔光外晕（ADD 体积光感）
 *   - 中心白炽高能星核（高频微抖动）
 */
export function createProjectileVisual(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facing: 1 | -1,
  _color: number,
  spec: ProjectileSpec,
  isSuper: boolean
): Phaser.GameObjects.Container {
  ensureVfxTextureAtlas(scene);
  const mat = inferHeavyMaterial(spec.fighterKey);
  const cont = scene.add.container(x, y).setDepth(24);
  const baseSc = (isSuper ? 0.62 : 0.46) * spec.scale;

  // 层 1：底层 NORMAL 暗烟/暗影底衬（拉出重量与立体反差）
  const smokeBg = scene.add.image(-6, 0, 'vfx_smoke_puff')
    .setTint(mat.smokeHex)
    .setAlpha(mat.element === 'shadow' ? 0.72 : 0.44)
    .setScale(baseSc * 1.15)
    .setBlendMode(Phaser.BlendModes.NORMAL);
  cont.add(smokeBg);

  // 层 2：大尺寸低透明度柔光外晕 (ADD 体积光照亮背景)
  const halo = scene.add.image(0, 0, 'vfx_soft_glow')
    .setTint(mat.haloHex)
    .setAlpha(0.42)
    .setScale(baseSc * 1.85)
    .setBlendMode(Phaser.BlendModes.ADD);
  cont.add(halo);

  // 层 3：元素对应高精主体贴图（ZERO 几何蓝半圆 / ZERO 绿拱包 / ZERO 白横条！）
  const bodyTex: VfxTextureKey =
    mat.element === 'fire' ? 'vfx_flame_wisp' :
    mat.element === 'electric' ? 'vfx_lightning_seg' :
    mat.element === 'blade' ? 'vfx_crescent_slash' :
    mat.element === 'shadow' ? 'vfx_shock_ring' :
    'vfx_crescent_slash';
  const bodyImg = scene.add.image(4, 0, bodyTex)
    .setTint(mat.bodyHex)
    .setAlpha(0.95)
    .setScale(baseSc * 1.15)
    .setRotation(mat.element === 'fire' ? Math.PI / 2 : 0)
    .setBlendMode(Phaser.BlendModes.ADD);
  cont.add(bodyImg);

  // 层 4：外圈旋转压缩能量环（增强质量感与压迫感）
  const ring = scene.add.image(-2, 0, 'vfx_shock_ring')
    .setTint(mat.haloHex)
    .setAlpha(0.75)
    .setScale(baseSc * 0.92, baseSc * 1.18)
    .setBlendMode(Phaser.BlendModes.ADD);
  cont.add(ring);

  // 层 5：白炽高频微抖动星核 (ADD)
  const core = scene.add.image(6, 0, 'vfx_core_star')
    .setTint(mat.coreHex)
    .setAlpha(1.0)
    .setScale(baseSc * 0.85)
    .setBlendMode(Phaser.BlendModes.ADD);
  cont.add(core);

  cont.setScale(facing, 1);

  scene.tweens.add({
    targets: core,
    scaleX: baseSc * 1.02,
    scaleY: baseSc * 0.78,
    angle: 180,
    duration: 95,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: ring,
    scaleX: baseSc * 1.18,
    scaleY: baseSc * 0.88,
    angle: -360,
    duration: 280,
    repeat: -1,
  });

  return cont;
}

/**
 * 已彻底移除旧版绿色拱包地波！
 * 本函数仅保留轻量签名兼容，真实重粒子喷涌由 FightScene 调用 layeredVfx.spawnGroundEruption() 驱动。
 */
export function spawnGroundWaveVisual(
  scene: Phaser.Scene,
  x: number,
  floorY: number,
  color: number,
  _shape: CustomWaveStyle,
  _fighterKey?: string
): void {
  ensureVfxTextureAtlas(scene);
  const flare = scene.add.image(x, floorY - 10, 'vfx_core_star')
    .setTint(color)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setScale(0.45)
    .setDepth(24);
  scene.tweens.add({
    targets: flare,
    scale: 1.05,
    alpha: 0,
    duration: 220,
    onComplete: () => flare.destroy(),
  });
}
