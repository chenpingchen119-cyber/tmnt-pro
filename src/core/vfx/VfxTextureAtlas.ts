import Phaser from 'phaser';

/**
 * 程序化高精软粒子贴图库（10 种羽化/噪点/电弧/龟裂标准纹理）
 *
 * 所有贴图均使用高分辨率离屏 <canvas> 预生成并一次性注册进 Phaser textures，
 * 边缘平滑羽化（零锯齿矩形、零硬边色块），并尝试开启 LINEAR 采样消除发光光晕的像素阶梯。
 */

export const VFX_TEXTURES = [
  'vfx_soft_glow',
  'vfx_core_star',
  'vfx_spark_streak',
  'vfx_smoke_puff',
  'vfx_crescent_slash',
  'vfx_shock_ring',
  'vfx_lightning_seg',
  'vfx_ember_dot',
  'vfx_flame_wisp',
  'vfx_ground_crack',
] as const;

export type VfxTextureKey = (typeof VFX_TEXTURES)[number];

function setLinearIfPossible(scene: Phaser.Scene, key: string): void {
  const tex = scene.textures.get(key);
  const fn = (Phaser.Textures as unknown as { FilterMode?: { LINEAR: number } }).FilterMode;
  if (tex && typeof tex.setFilter === 'function' && fn) {
    try { tex.setFilter(fn.LINEAR); } catch { /* ignore */ }
  }
}

function registerCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, canvas);
  setLinearIfPossible(scene, key);
}

/** 确定性伪随机，保证贴图每次生成一致且噪点自然 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ensureVfxTextureAtlas(scene: Phaser.Scene): void {
  // 1. vfx_soft_glow — 多层指数衰减径向柔光圆斑
  if (!scene.textures.exists('vfx_soft_glow')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 1, 64, 64, 64);
    grd.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grd.addColorStop(0.14, 'rgba(255,255,255,0.88)');
    grd.addColorStop(0.32, 'rgba(255,255,255,0.48)');
    grd.addColorStop(0.58, 'rgba(255,255,255,0.16)');
    grd.addColorStop(0.82, 'rgba(255,255,255,0.03)');
    grd.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    registerCanvas(scene, 'vfx_soft_glow', c);
  }

  // 2. vfx_core_star — 锐利十字/米字高能星核
  if (!scene.textures.exists('vfx_core_star')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'lighter';
    const drawRay = (ang: number, len: number, width: number, alpha: number) => {
      g.save(); g.translate(64, 64); g.rotate(ang);
      const rg = g.createLinearGradient(-len, 0, len, 0);
      rg.addColorStop(0, 'rgba(255,255,255,0)');
      rg.addColorStop(0.35, `rgba(255,255,255,${alpha * 0.45})`);
      rg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
      rg.addColorStop(0.65, `rgba(255,255,255,${alpha * 0.45})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath();
      g.moveTo(-len, 0);
      g.quadraticCurveTo(0, -width, len, 0);
      g.quadraticCurveTo(0, width, -len, 0);
      g.fill();
      g.restore();
    };
    drawRay(0, 62, 7.5, 1.0);
    drawRay(Math.PI / 2, 62, 7.5, 1.0);
    drawRay(Math.PI / 4, 42, 4.5, 0.72);
    drawRay(-Math.PI / 4, 42, 4.5, 0.72);
    const cg = g.createRadialGradient(64, 64, 1, 64, 64, 24);
    cg.addColorStop(0, 'rgba(255,255,255,1)');
    cg.addColorStop(0.5, 'rgba(255,255,255,0.65)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cg; g.fillRect(40, 40, 48, 48);
    registerCanvas(scene, 'vfx_core_star', c);
  }

  // 3. vfx_spark_streak — 细长针状两头尖拉伸火花
  if (!scene.textures.exists('vfx_spark_streak')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 32;
    const g = c.getContext('2d')!;
    const lg = g.createLinearGradient(0, 16, 128, 16);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.28, 'rgba(255,255,255,0.62)');
    lg.addColorStop(0.56, 'rgba(255,255,255,1.0)');
    lg.addColorStop(0.84, 'rgba(255,255,255,0.75)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, 16);
    g.quadraticCurveTo(64, 2, 128, 16);
    g.quadraticCurveTo(64, 30, 0, 16);
    g.fill();
    const core = g.createLinearGradient(20, 16, 114, 16);
    core.addColorStop(0, 'rgba(255,255,255,0)');
    core.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.beginPath();
    g.moveTo(20, 16);
    g.quadraticCurveTo(68, 10, 114, 16);
    g.quadraticCurveTo(68, 22, 20, 16);
    g.fill();
    registerCanvas(scene, 'vfx_spark_streak', c);
  }

  // 4. vfx_smoke_puff — 多层随机噪点半透明柔边烟雾/尘浪团
  if (!scene.textures.exists('vfx_smoke_puff')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    const rand = mulberry32(42077);
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.7) * 28;
      const px = 64 + Math.cos(a) * dist;
      const py = 64 + Math.sin(a) * dist;
      const r = 20 + rand() * 26;
      const grd = g.createRadialGradient(px, py, 2, px, py, r);
      const alpha = 0.08 + rand() * 0.14;
      grd.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grd.addColorStop(0.55, `rgba(235,235,240,${alpha * 0.6})`);
      grd.addColorStop(1, 'rgba(220,220,230,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(px, py, r, 0, Math.PI * 2);
      g.fill();
    }
    registerCanvas(scene, 'vfx_smoke_puff', c);
  }

  // 5. vfx_crescent_slash — 两端收尖、外弧亮内弧羽化的新月刀光/风刃
  if (!scene.textures.exists('vfx_crescent_slash')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    g.save();
    g.beginPath();
    g.moveTo(28, 12);
    g.quadraticCurveTo(126, 64, 28, 116);
    g.quadraticCurveTo(78, 64, 28, 12);
    g.closePath();
    const rg = g.createRadialGradient(42, 64, 24, 58, 64, 72);
    rg.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    rg.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    rg.addColorStop(0.76, 'rgba(255,255,255,1.0)');
    rg.addColorStop(0.92, 'rgba(255,255,255,0.45)');
    rg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = rg;
    g.fill();
    // 内侧柔化拖尾
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(255,255,255,0.88)';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(32, 16);
    g.quadraticCurveTo(116, 64, 32, 112);
    g.stroke();
    g.restore();
    registerCanvas(scene, 'vfx_crescent_slash', c);
  }

  // 6. vfx_shock_ring — 外锐内柔高能扩散冲击波圆环
  if (!scene.textures.exists('vfx_shock_ring')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(64, 64, 28, 64, 64, 62);
    rg.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    rg.addColorStop(0.40, 'rgba(255,255,255,0.18)');
    rg.addColorStop(0.68, 'rgba(255,255,255,0.86)');
    rg.addColorStop(0.80, 'rgba(255,255,255,1.0)');
    rg.addColorStop(0.88, 'rgba(255,255,255,0.28)');
    rg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
    registerCanvas(scene, 'vfx_shock_ring', c);
  }

  // 7. vfx_lightning_seg — 带发光外晕的锯齿分叉电弧
  if (!scene.textures.exists('vfx_lightning_seg')) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d')!;
    const pts: Array<[number, number]> = [[4, 32], [22, 18], [38, 44], [58, 16], [76, 42], [96, 20], [112, 36], [124, 32]];
    const drawBolt = (lw: number, alpha: number) => {
      g.strokeStyle = `rgba(255,255,255,${alpha})`;
      g.lineWidth = lw;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      // 两条小分叉
      g.beginPath(); g.moveTo(38, 44); g.lineTo(50, 56); g.lineTo(62, 54); g.stroke();
      g.beginPath(); g.moveTo(58, 16); g.lineTo(70, 6); g.lineTo(84, 9); g.stroke();
    };
    g.globalCompositeOperation = 'lighter';
    drawBolt(11, 0.22);
    drawBolt(5.5, 0.55);
    drawBolt(2.2, 1.0);
    registerCanvas(scene, 'vfx_lightning_seg', c);
  }

  // 8. vfx_ember_dot — 不规则高亮余烬/碎屑粒子
  if (!scene.textures.exists('vfx_ember_dot')) {
    const c = document.createElement('canvas'); c.width = 32; c.height = 32;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(16, 16, 2, 16, 16, 15);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.moveTo(10, 12); g.lineTo(18, 8); g.lineTo(24, 15); g.lineTo(19, 24); g.lineTo(11, 22); g.closePath();
    g.fill();
    registerCanvas(scene, 'vfx_ember_dot', c);
  }

  // 9. vfx_flame_wisp — 水滴/舌状渐变火焰纹理
  if (!scene.textures.exists('vfx_flame_wisp')) {
    const c = document.createElement('canvas'); c.width = 96; c.height = 128;
    const g = c.getContext('2d')!;
    const fg = g.createRadialGradient(48, 84, 6, 48, 68, 56);
    fg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    fg.addColorStop(0.32, 'rgba(255,255,255,0.85)');
    fg.addColorStop(0.68, 'rgba(255,255,255,0.34)');
    fg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    g.fillStyle = fg;
    g.beginPath();
    g.moveTo(48, 8);
    g.bezierCurveTo(78, 42, 92, 82, 48, 120);
    g.bezierCurveTo(4, 82, 18, 42, 48, 8);
    g.closePath();
    g.fill();
    registerCanvas(scene, 'vfx_flame_wisp', c);
  }

  // 10. vfx_ground_crack — 地面放射状龟裂与焦痕纹路
  if (!scene.textures.exists('vfx_ground_crack')) {
    const c = document.createElement('canvas'); c.width = 192; c.height = 96;
    const g = c.getContext('2d')!;
    const rand = mulberry32(99123);
    // 底层焦黑冲击暗晕
    const scorch = g.createRadialGradient(96, 48, 8, 96, 48, 84);
    scorch.addColorStop(0, 'rgba(10,10,12,0.78)');
    scorch.addColorStop(0.55, 'rgba(18,16,16,0.42)');
    scorch.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = scorch;
    g.save();
    g.scale(1, 0.5);
    g.beginPath(); g.arc(96, 96, 84, 0, Math.PI * 2); g.fill();
    g.restore();

    // 放射状粗细裂纹
    const rays = 11;
    for (let i = 0; i < rays; i++) {
      let ang = (Math.PI * 2 * i) / rays + (rand() - 0.5) * 0.25;
      let px = 96, py = 48;
      g.strokeStyle = 'rgba(0,0,0,0.88)';
      g.lineWidth = 2.6 + rand() * 1.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(px, py);
      const segs = 3 + Math.floor(rand() * 3);
      for (let s = 1; s <= segs; s++) {
        const step = 12 + rand() * 16;
        ang += (rand() - 0.5) * 0.55;
        px += Math.cos(ang) * step;
        py += Math.sin(ang) * step * 0.42;
        g.lineTo(px, py);
      }
      g.stroke();

      // 裂纹边缘微亮高光勾边，增强立体凹陷感
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.lineWidth = 0.8;
      g.stroke();
    }
    registerCanvas(scene, 'vfx_ground_crack', c);
  }
}
