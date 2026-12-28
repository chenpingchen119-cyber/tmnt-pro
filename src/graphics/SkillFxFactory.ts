import Phaser from 'phaser';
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
  };
}

export function inferWaveShape(fighterKey: string, _sk?: SkillDef): CustomWaveStyle {
  return getCharacterVfxConfig(fighterKey).special.waveStyle;
}

function paintRadialBloom(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string, alpha = 1): void {
  const g = ctx.createRadialGradient(cx, cy, Math.max(1, r * 0.08), cx, cy, r);
  g.addColorStop(0, col);
  g.addColorStop(0.38, col);
  g.addColorStop(0.72, hexAlpha(col, 0.35 * alpha));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function hexAlpha(hex: string, a: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16) || 0xffffff;
  const r = (n >> 16) & 255;
  const gr = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${gr},${b},${a})`;
}

/**
 * 为 16 种专属形态按角色三色方案动态生成羽化软光晕 CanvasTexture（彻底告别蓝球白条！）
 */
function ensureCustomProjTexture(
  scene: Phaser.Scene,
  shape: CustomProjShape,
  palette: [string, string, string]
): string {
  const [primary, secondary, highlight] = palette;
  const texKey = `cvfx_${shape}_${primary.replace('#', '')}_${secondary.replace('#', '')}`;
  if (scene.textures.exists(texKey)) return texKey;

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.globalCompositeOperation = 'lighter';

  switch (shape) {
    case 'photon_beam': {
      const grad = ctx.createLinearGradient(8, cy, size - 6, cy);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.28, hexAlpha(secondary, 0.85));
      grad.addColorStop(0.68, hexAlpha(primary, 0.96));
      grad.addColorStop(1, highlight);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(6, cy);
      ctx.quadraticCurveTo(cx, cy - 20, size - 8, cy);
      ctx.quadraticCurveTo(cx, cy + 20, 6, cy);
      ctx.fill();
      paintRadialBloom(ctx, size - 22, cy, 24, primary, 0.9);
      paintRadialBloom(ctx, size - 20, cy, 12, highlight, 1);
      break;
    }
    case 'twin_crescent': {
      for (const offset of [-8, 8]) {
        ctx.save();
        ctx.translate(cx + offset * 0.4, cy);
        const cg = ctx.createRadialGradient(-4, 0, 12, 0, 0, 34);
        cg.addColorStop(0, 'rgba(0,0,0,0)');
        cg.addColorStop(0.55, hexAlpha(primary, 0.9));
        cg.addColorStop(0.82, highlight);
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = cg;
        ctx.lineWidth = 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 30, 0, -1.25, 1.25);
        ctx.stroke();
        ctx.restore();
      }
      paintRadialBloom(ctx, cx + 10, cy, 18, secondary, 0.72);
      break;
    }
    case 'fang_lance': {
      const lg = ctx.createLinearGradient(8, cy, size - 6, cy);
      lg.addColorStop(0, 'rgba(0,0,0,0)');
      lg.addColorStop(0.4, hexAlpha(secondary, 0.8));
      lg.addColorStop(0.8, primary);
      lg.addColorStop(1, highlight);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(8, cy);
      ctx.lineTo(cx - 8, cy - 22);
      ctx.lineTo(size - 6, cy);
      ctx.lineTo(cx - 8, cy + 22);
      ctx.closePath();
      ctx.fill();
      paintRadialBloom(ctx, cx + 18, cy, 22, primary, 0.85);
      paintRadialBloom(ctx, cx + 22, cy, 10, highlight, 1);
      break;
    }
    case 'dragon_flame': {
      paintRadialBloom(ctx, cx - 12, cy, 28, secondary, 0.78);
      paintRadialBloom(ctx, cx + 6, cy, 30, primary, 0.9);
      for (let i = 0; i < 6; i++) {
        const wy = cy + Math.sin(i * 1.4) * 14;
        const wx = 18 + i * 10;
        ctx.fillStyle = hexAlpha(i % 2 === 0 ? primary : secondary, 0.65);
        ctx.beginPath();
        ctx.moveTo(wx - 12, wy);
        ctx.quadraticCurveTo(wx, wy - 14, wx + 18, wy);
        ctx.quadraticCurveTo(wx, wy + 12, wx - 12, wy);
        ctx.fill();
      }
      paintRadialBloom(ctx, cx + 14, cy, 15, highlight, 1);
      break;
    }
    case 'frost_prism': {
      paintRadialBloom(ctx, cx, cy, 34, secondary, 0.62);
      for (const ang of [0, 0.42, -0.42]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = hexAlpha(ang === 0 ? primary : secondary, 0.85);
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(-4, -9);
        ctx.lineTo(36, 0);
        ctx.lineTo(-4, 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      paintRadialBloom(ctx, cx + 6, cy, 13, highlight, 1);
      break;
    }
    case 'volt_arc': {
      paintRadialBloom(ctx, cx, cy, 36, secondary, 0.7);
      for (let b = 0; b < 3; b++) {
        ctx.strokeStyle = b === 1 ? highlight : primary;
        ctx.lineWidth = b === 1 ? 3 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(10, cy + (b - 1) * 10);
        for (let s = 1; s <= 5; s++) {
          ctx.lineTo(10 + s * 15, cy + Math.sin(s * 2.1 + b * 1.7) * 18);
        }
        ctx.stroke();
      }
      paintRadialBloom(ctx, cx + 12, cy, 16, highlight, 0.95);
      break;
    }
    case 'star_chakram': {
      paintRadialBloom(ctx, cx, cy, 30, secondary, 0.6);
      const spikes = 6;
      ctx.fillStyle = primary;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (Math.PI * i) / spikes;
        const r = i % 2 === 0 ? 36 : 12;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      paintRadialBloom(ctx, cx, cy, 14, highlight, 1);
      break;
    }
    case 'shadow_vortex': {
      paintRadialBloom(ctx, cx, cy, 38, secondary, 0.8);
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = hexAlpha(i % 2 === 0 ? primary : highlight, 0.75);
        ctx.lineWidth = 4 - i * 0.6;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 32 - i * 6, 22 - i * 4, i * 0.6, 0, Math.PI * 1.7);
        ctx.stroke();
      }
      paintRadialBloom(ctx, cx, cy, 12, primary, 0.9);
      break;
    }
    case 'petal_spiral': {
      paintRadialBloom(ctx, cx, cy, 32, secondary, 0.58);
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 * i) / 5;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
        ctx.rotate(a);
        ctx.fillStyle = hexAlpha(i % 2 === 0 ? primary : highlight, 0.9);
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      paintRadialBloom(ctx, cx, cy, 10, highlight, 1);
      break;
    }
    case 'web_star': {
      paintRadialBloom(ctx, cx, cy, 30, secondary, 0.65);
      ctx.strokeStyle = highlight;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
        ctx.stroke();
      }
      for (const r of [12, 22, 30]) {
        ctx.strokeStyle = hexAlpha(primary, 0.85);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      paintRadialBloom(ctx, cx, cy, 9, highlight, 1);
      break;
    }
    case 'shield_aura': {
      paintRadialBloom(ctx, cx, cy, 34, primary, 0.72);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.ellipse(cx, cy, 26, 26, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = highlight;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(cx, cy, 17, 17, 0, 0, Math.PI * 2); ctx.stroke();
      paintRadialBloom(ctx, cx, cy, 12, highlight, 0.95);
      break;
    }
    case 'holy_flare': {
      paintRadialBloom(ctx, cx, cy, 32, primary, 0.8);
      for (const ang of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = ang % (Math.PI / 2) === 0 ? highlight : secondary;
        ctx.beginPath();
        const len = ang % (Math.PI / 2) === 0 ? 40 : 24;
        ctx.moveTo(-len, 0); ctx.lineTo(0, -5); ctx.lineTo(len, 0); ctx.lineTo(0, 5);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      paintRadialBloom(ctx, cx, cy, 11, highlight, 1);
      break;
    }
    case 'earth_spike':
    case 'acid_orb':
    case 'skull_ember':
    case 'chi_comet':
    default: {
      // 羽化等离子彗星尾焰（多层渐变光晕 + 锐利亮核，零几何硬边！）
      const tail = ctx.createLinearGradient(6, cy, size - 16, cy);
      tail.addColorStop(0, 'rgba(0,0,0,0)');
      tail.addColorStop(0.45, hexAlpha(secondary, 0.65));
      tail.addColorStop(0.85, hexAlpha(primary, 0.92));
      tail.addColorStop(1, highlight);
      ctx.fillStyle = tail;
      ctx.beginPath();
      ctx.moveTo(4, cy);
      ctx.quadraticCurveTo(cx, cy - 28, size - 16, cy);
      ctx.quadraticCurveTo(cx, cy + 28, 4, cy);
      ctx.fill();
      paintRadialBloom(ctx, size - 26, cy, 26, primary, 0.92);
      paintRadialBloom(ctx, size - 24, cy, 14, highlight, 1);
      break;
    }
  }

  scene.textures.addCanvas(texKey, canvas);
  return texKey;
}

function ensureCustomWaveTexture(
  scene: Phaser.Scene,
  style: CustomWaveStyle,
  palette: [string, string, string]
): string {
  const [primary, secondary, highlight] = palette;
  const texKey = `cwv_${style}_${primary.replace('#', '')}`;
  if (scene.textures.exists(texKey)) return texKey;

  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'lighter';

  const colGrad = ctx.createLinearGradient(w / 2, h, w / 2, 4);
  colGrad.addColorStop(0, highlight);
  colGrad.addColorStop(0.35, primary);
  colGrad.addColorStop(0.75, hexAlpha(secondary, 0.6));
  colGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = colGrad;

  if (style === 'volt_pillar') {
    ctx.strokeStyle = primary;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    for (let y = 16; y <= h; y += 18) {
      ctx.lineTo(w / 2 + ((y / 18) % 2 === 0 ? 11 : -11), y);
    }
    ctx.stroke();
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 3;
    ctx.stroke();
    paintRadialBloom(ctx, w / 2, h - 18, 28, primary, 0.85);
  } else if (style === 'ice_crystal') {
    ctx.beginPath();
    ctx.moveTo(w / 2 - 18, h);
    ctx.lineTo(w / 2, 8);
    ctx.lineTo(w / 2 + 18, h);
    ctx.closePath();
    ctx.fill();
    paintRadialBloom(ctx, w / 2, h - 22, 24, highlight, 0.9);
  } else {
    ctx.beginPath();
    ctx.moveTo(w / 2 - 26, h);
    ctx.quadraticCurveTo(w / 2, 10, w / 2 + 26, h);
    ctx.closePath();
    ctx.fill();
    paintRadialBloom(ctx, w / 2, h - 20, 26, highlight, 0.85);
  }

  scene.textures.addCanvas(texKey, canvas);
  return texKey;
}

export function createProjectileVisual(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facing: 1 | -1,
  _color: number,
  spec: ProjectileSpec,
  isSuper: boolean
): Phaser.GameObjects.Container {
  const cont = scene.add.container(x, y).setDepth(24);
  const texKey = ensureCustomProjTexture(scene, spec.shape, spec.palette);
  const img = scene.add.image(0, 0, texKey);
  img.setBlendMode(Phaser.BlendModes.ADD);
  const sc = (isSuper ? 0.72 : 0.56) * spec.scale;
  img.setScale(sc);
  cont.add(img);
  cont.setScale(facing, 1);
  // 轻微呼吸脉动，彻底告别死板静态几何图！
  scene.tweens.add({
    targets: img,
    scaleX: sc * 1.12,
    scaleY: sc * 0.94,
    duration: 110,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  return cont;
}

export function spawnGroundWaveVisual(
  scene: Phaser.Scene,
  x: number,
  floorY: number,
  _color: number,
  shape: CustomWaveStyle,
  fighterKey?: string
): void {
  const pal: [string, string, string] = fighterKey
    ? getCharacterVfxConfig(fighterKey).palette
    : ['#fde047', '#f97316', '#fefce8'];
  const texKey = ensureCustomWaveTexture(scene, shape, pal);
  const img = scene.add.image(x, floorY + 2, texKey).setOrigin(0.5, 1).setDepth(23);
  img.setBlendMode(Phaser.BlendModes.ADD);
  img.setScale(0.75, 0.25);

  scene.tweens.add({
    targets: img,
    scaleY: shape === 'volt_pillar' ? 1.15 : 0.85,
    scaleX: 0.95,
    alpha: 0,
    duration: shape === 'volt_pillar' ? 300 : 280,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy(),
  });
}
