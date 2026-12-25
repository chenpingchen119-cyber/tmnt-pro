import Phaser from 'phaser';
import type { SkillDef } from '../types';

export type ProjectileShape =
  | 'hadouken'
  | 'sonic_boom'
  | 'tiger_shot'
  | 'yoga_fire'
  | 'psycho_ball'
  | 'bullet'
  | 'disc'
  | 'lightning'
  | 'wind_wave'
  | 'diamond';

export type WaveShape = 'ice_spike' | 'fire_pillar' | 'thunder_column' | 'shockwave';

export interface ProjectileSpec {
  shape: ProjectileShape;
  hitW: number;
  hitH: number;
  yOffset: number;
  spinSpeed: number;
}

export function inferProjectileSpec(fighterKey: string, sk: SkillDef, isSuper: boolean): ProjectileSpec {
  const n = sk.name;
  const mul = isSuper ? 1.35 : 1;

  if (n.includes('音速')) return { shape: 'sonic_boom', hitW: 20 * mul, hitH: 14 * mul, yOffset: -30, spinSpeed: 16 };
  if (n.includes('猛虎')) return { shape: 'tiger_shot', hitW: 22 * mul, hitH: 20 * mul, yOffset: -32, spinSpeed: 0 };
  if (n.includes('瑜伽') || n.includes('龙息') || n.includes('吐息') || n.includes('炎弹') || n.includes('暗炎') || n.includes('火球'))
    return { shape: 'yoga_fire', hitW: 18 * mul, hitH: 18 * mul, yOffset: -30, spinSpeed: 4 };
  if (n.includes('手枪') || n.includes('火箭'))
    return { shape: 'bullet', hitW: 22 * mul, hitH: 8 * mul, yOffset: -34, spinSpeed: 0 };
  if (n.includes('曲棍球') || n.includes('飞牌'))
    return { shape: 'disc', hitW: 16 * mul, hitH: 10 * mul, yOffset: -28, spinSpeed: 22 };
  if (n.includes('雷韧') || n.includes('雷电'))
    return { shape: 'lightning', hitW: 20 * mul, hitH: 16 * mul, yOffset: -30, spinSpeed: 0 };
  if (n.includes('烈风') || n.includes('疾风') || n.includes('凯撒'))
    return { shape: 'wind_wave', hitW: 26 * mul, hitH: 24 * mul, yOffset: -18, spinSpeed: 0 };
  if (n.includes('毒蛇') || n.includes('月牙') || n.includes('霜'))
    return { shape: 'diamond', hitW: 18 * mul, hitH: 14 * mul, yOffset: -30, spinSpeed: 0 };
  if (n.includes('超能力') || n.includes('太阳') || n.includes('绯光') || n.includes('超新星') || fighterKey === 'cvsathena')
    return { shape: 'psycho_ball', hitW: 18 * mul, hitH: 18 * mul, yOffset: -30, spinSpeed: 8 };

  return { shape: 'hadouken', hitW: 20 * mul, hitH: 18 * mul, yOffset: -30, spinSpeed: 0 };
}

export function inferWaveShape(sk: SkillDef): WaveShape {
  const n = sk.name;
  if (n.includes('冰') || n.includes('零度') || n.includes('晶体')) return 'ice_spike';
  if (n.includes('雷') || n.includes('闪电') || n.includes('天罚') || n.includes('电')) return 'thunder_column';
  if (n.includes('火') || n.includes('炎') || n.includes('烈')) return 'fire_pillar';
  return 'shockwave';
}

export function createProjectileVisual(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facing: 1 | -1,
  color: number,
  spec: ProjectileSpec,
  isSuper: boolean
): Phaser.GameObjects.Container {
  const cont = scene.add.container(x, y).setDepth(24);
  const g = scene.add.graphics();
  const sc = isSuper ? 1.32 : 1;

  switch (spec.shape) {
    case 'hadouken': {
      // 经典街霸新月气功波 + 尾焰速度线
      g.fillStyle(color, 0.38);
      g.fillEllipse(-6, 0, 22, 16);
      g.fillStyle(color, 0.92);
      g.beginPath();
      g.arc(3, 0, 10, -Math.PI * 0.65, Math.PI * 0.65, false);
      g.closePath();
      g.fillPath();
      g.fillStyle(0xffffff, 0.95);
      g.fillEllipse(4, 0, 10, 8);
      g.lineStyle(2, 0xffffff, 0.7);
      g.lineBetween(-16, -4, -6, -4);
      g.lineBetween(-19, 0, -8, 0);
      g.lineBetween(-15, 4, -5, 4);
      break;
    }
    case 'sonic_boom': {
      // 古烈音速手刀：双刃旋风月牙回旋镖
      g.fillStyle(color, 0.92);
      g.fillEllipse(0, 0, 22, 8);
      g.lineStyle(2.5, 0xfef08a, 1);
      g.beginPath();
      g.arc(0, 0, 11, -0.5, 0.9, false);
      g.strokePath();
      g.beginPath();
      g.arc(0, 0, 11, Math.PI - 0.5, Math.PI + 0.9, false);
      g.strokePath();
      g.fillStyle(0xffffff, 0.9);
      g.fillEllipse(0, 0, 12, 3);
      break;
    }
    case 'tiger_shot': {
      // 沙加特猛虎波：锐利尖牙状高速冲击弧
      g.fillStyle(color, 0.95);
      g.beginPath();
      g.moveTo(-12, -9);
      g.lineTo(13, 0);
      g.lineTo(-12, 9);
      g.lineTo(-5, 0);
      g.closePath();
      g.fillPath();
      g.lineStyle(2, 0xffffff, 0.9);
      g.strokePath();
      g.fillStyle(0xffffff, 0.95);
      g.fillEllipse(2, 0, 10, 6);
      break;
    }
    case 'yoga_fire': {
      // 火焰舌球 + 火星粒子
      g.fillStyle(0xff4500, 0.92);
      g.beginPath();
      g.moveTo(-14, 0);
      g.lineTo(-4, -9);
      g.lineTo(10, -4);
      g.lineTo(12, 0);
      g.lineTo(10, 5);
      g.lineTo(-4, 9);
      g.closePath();
      g.fillPath();
      g.fillStyle(color, 0.95);
      g.fillEllipse(1, 0, 14, 11);
      g.fillStyle(0xfff7cc, 0.95);
      g.fillEllipse(4, 0, 8, 6);
      break;
    }
    case 'bullet': {
      // 吉尔手枪/火箭弹：细长金属弹头 + 尾迹
      g.fillStyle(0xfef08a, 0.65);
      g.fillRect(-16, -2, 14, 4);
      g.fillStyle(color, 1);
      g.fillRect(-2, -3, 12, 6);
      g.fillStyle(0xffffff, 1);
      g.fillTriangle(10, -3, 16, 0, 10, 3);
      break;
    }
    case 'disc': {
      // 曲棍球 / 飞牌
      g.fillStyle(color, 0.98);
      g.fillEllipse(0, 0, 18, 6);
      g.lineStyle(1.5, 0xffffff, 1);
      g.strokeEllipse(0, 0, 18, 6);
      g.fillStyle(0x0f172a, 0.5);
      g.fillEllipse(0, 0, 8, 2);
      break;
    }
    case 'lightning': {
      // 折线闪电能量弧
      g.lineStyle(4, color, 0.9);
      g.beginPath();
      g.moveTo(-12, -4);
      g.lineTo(-4, 5);
      g.lineTo(2, -6);
      g.lineTo(12, 2);
      g.strokePath();
      g.lineStyle(1.5, 0xffffff, 1);
      g.strokePath();
      break;
    }
    case 'wind_wave': {
      // 吉斯烈风拳：贴地高耸金色风刃波
      g.fillStyle(color, 0.5);
      g.fillTriangle(-14, 12, 4, -18, 12, 12);
      g.fillStyle(color, 0.92);
      g.beginPath();
      g.moveTo(-10, 12);
      g.lineTo(6, -15);
      g.lineTo(13, 12);
      g.closePath();
      g.fillPath();
      g.lineStyle(2, 0xffffff, 0.9);
      g.lineBetween(0, 10, 6, -14);
      break;
    }
    case 'diamond': {
      // 琼毒蛇击 / 霜月牙：菱形能量刃
      g.fillStyle(color, 0.95);
      g.beginPath();
      g.moveTo(-10, 0);
      g.lineTo(2, -7);
      g.lineTo(12, 0);
      g.lineTo(2, 7);
      g.closePath();
      g.fillPath();
      g.lineStyle(1.5, 0xffffff, 0.95);
      g.strokePath();
      break;
    }
    case 'psycho_ball':
    default: {
      // 超能力星环能量球
      g.lineStyle(2, 0xffffff, 0.75);
      g.strokeCircle(0, 0, 10);
      g.fillStyle(color, 0.9);
      g.fillCircle(0, 0, 7);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(2, -2, 3);
      break;
    }
  }

  cont.add(g);
  cont.setScale(facing * sc, sc);
  return cont;
}

export function spawnGroundWaveVisual(
  scene: Phaser.Scene,
  x: number,
  floorY: number,
  color: number,
  shape: WaveShape
): void {
  const g = scene.add.graphics({ x, y: floorY }).setDepth(23);
  if (shape === 'ice_spike') {
    // 晶莹锯齿冰柱
    g.fillStyle(color, 0.88);
    g.fillTriangle(-9, 0, 0, -34, 9, 0);
    g.fillTriangle(-14, 0, -8, -20, -2, 0);
    g.fillTriangle(2, 0, 9, -22, 14, 0);
    g.lineStyle(1.5, 0xffffff, 0.95);
    g.lineBetween(-9, 0, 0, -34);
    g.lineBetween(0, -34, 9, 0);
  } else if (shape === 'thunder_column') {
    // 从天而降的锯齿天罚雷柱
    g.fillStyle(color, 0.35);
    g.fillRect(-10, -140, 20, 140);
    g.lineStyle(3.5, color, 0.98);
    g.beginPath();
    g.moveTo(0, -140);
    g.lineTo(-7, -98);
    g.lineTo(6, -64);
    g.lineTo(-5, -30);
    g.lineTo(0, 0);
    g.strokePath();
    g.lineStyle(1.5, 0xffffff, 1);
    g.strokePath();
  } else if (shape === 'fire_pillar') {
    // 喷薄而出的烈焰火柱
    g.fillStyle(0xff4500, 0.85);
    g.fillTriangle(-12, 0, 0, -40, 12, 0);
    g.fillStyle(color, 0.92);
    g.fillTriangle(-8, 0, 0, -30, 8, 0);
    g.fillStyle(0xfff7cc, 0.95);
    g.fillTriangle(-4, 0, 0, -18, 4, 0);
  } else {
    // 震荡岩石地波
    g.fillStyle(color, 0.9);
    g.fillTriangle(-11, 0, 0, -26, 11, 0);
    g.lineStyle(1.5, 0xffffff, 0.85);
    g.strokeTriangle(-11, 0, 0, -26, 11, 0);
  }

  scene.tweens.add({
    targets: g,
    scaleY: 1.35,
    alpha: 0,
    duration: shape === 'thunder_column' ? 280 : 260,
    onComplete: () => g.destroy(),
  });
}
