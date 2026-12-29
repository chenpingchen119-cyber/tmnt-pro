import Phaser from 'phaser';

/**
 * 程序化高精软粒子贴图库（40 种羽化/噪点/垂直/天降/异能标准纹理）
 *
 * 全部 40 种贴图均在初始化时使用高分辨率离屏 <canvas> 预生成并开启 LINEAR 滤波，
 * 边缘平滑羽化（零锯齿、零硬边矩形色块）。
 */

export const VFX_TEXTURES = [
  // 1-10 基础核心层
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
  // 11-24 地面留存与材质层
  'vfx_crater_pit',
  'vfx_scorch_mark',
  'vfx_frost_patch',
  'vfx_dust_wall',
  'vfx_debris_rock',
  'vfx_ice_shard',
  'vfx_metal_sliver',
  'vfx_energy_flare',
  'vfx_feather_glow',
  'vfx_sakura_petal',
  'vfx_web_burst',
  'vfx_plasma_orb',
  'vfx_speed_needle',
  'vfx_impact_cross',
  // 25-40 空中 / 天降 / 垂直 / 异能层
  'vfx_sky_pillar',
  'vfx_meteor_streak',
  'vfx_tornado_coil',
  'vfx_wing_burst',
  'vfx_crescent_vertical',
  'vfx_beam_core_layered',
  'vfx_sonic_cone',
  'vfx_card_glow',
  'vfx_shuriken_trail',
  'vfx_chain_lightning',
  'vfx_water_splash',
  'vfx_poison_bubble',
  'vfx_void_vortex',
  'vfx_ember_ribbon',
  'vfx_glass_shatter',
  'vfx_halo_arc',
] as const;

export type VfxTextureKey = (typeof VFX_TEXTURES)[number];

function setLinear(scene: Phaser.Scene, key: string): void {
  const tex = scene.textures.get(key);
  const fm = (Phaser.Textures as unknown as { FilterMode?: { LINEAR: number } }).FilterMode;
  if (tex && typeof tex.setFilter === 'function' && fm) {
    try { tex.setFilter(fm.LINEAR); } catch { /* ignore */ }
  }
}

function reg(scene: Phaser.Scene, key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
  if (scene.textures.exists(key)) return;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  scene.textures.addCanvas(key, c);
  setLinear(scene, key);
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ensureVfxTextureAtlas(scene: Phaser.Scene): void {
  // 1. vfx_soft_glow
  reg(scene, 'vfx_soft_glow', 128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 1, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.14, 'rgba(255,255,255,0.88)');
    grd.addColorStop(0.32, 'rgba(255,255,255,0.48)');
    grd.addColorStop(0.58, 'rgba(255,255,255,0.16)');
    grd.addColorStop(0.82, 'rgba(255,255,255,0.03)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  });

  // 2. vfx_core_star
  reg(scene, 'vfx_core_star', 128, 128, (g) => {
    g.globalCompositeOperation = 'lighter';
    const ray = (ang: number, len: number, width: number, a: number) => {
      g.save(); g.translate(64, 64); g.rotate(ang);
      const rg = g.createLinearGradient(-len, 0, len, 0);
      rg.addColorStop(0, 'rgba(255,255,255,0)');
      rg.addColorStop(0.38, `rgba(255,255,255,${a * 0.45})`);
      rg.addColorStop(0.5, `rgba(255,255,255,${a})`);
      rg.addColorStop(0.62, `rgba(255,255,255,${a * 0.45})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -width, len, 0); g.quadraticCurveTo(0, width, -len, 0); g.fill();
      g.restore();
    };
    ray(0, 62, 7.5, 1); ray(Math.PI / 2, 62, 7.5, 1);
    ray(Math.PI / 4, 42, 4.5, 0.72); ray(-Math.PI / 4, 42, 4.5, 0.72);
    const cg = g.createRadialGradient(64, 64, 1, 64, 64, 24);
    cg.addColorStop(0, 'rgba(255,255,255,1)'); cg.addColorStop(0.5, 'rgba(255,255,255,0.65)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = cg; g.fillRect(40, 40, 48, 48);
  });

  // 3. vfx_spark_streak
  reg(scene, 'vfx_spark_streak', 128, 32, (g) => {
    const lg = g.createLinearGradient(0, 16, 128, 16);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.3, 'rgba(255,255,255,0.65)');
    lg.addColorStop(0.6, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(0, 16); g.quadraticCurveTo(64, 2, 128, 16); g.quadraticCurveTo(64, 30, 0, 16); g.fill();
  });

  // 4. vfx_smoke_puff
  reg(scene, 'vfx_smoke_puff', 128, 128, (g) => {
    const r = rng(42077);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 28;
      const px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, rad = 20 + r() * 26;
      const grd = g.createRadialGradient(px, py, 2, px, py, rad);
      const al = 0.08 + r() * 0.14;
      grd.addColorStop(0, `rgba(255,255,255,${al})`);
      grd.addColorStop(0.6, `rgba(235,235,240,${al * 0.55})`);
      grd.addColorStop(1, 'rgba(220,220,230,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(px, py, rad, 0, Math.PI * 2); g.fill();
    }
  });

  // 5. vfx_crescent_slash
  reg(scene, 'vfx_crescent_slash', 128, 128, (g) => {
    g.beginPath(); g.moveTo(28, 12); g.quadraticCurveTo(126, 64, 28, 116); g.quadraticCurveTo(78, 64, 28, 12); g.closePath();
    const rg = g.createRadialGradient(42, 64, 24, 58, 64, 72);
    rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    rg.addColorStop(0.76, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fill();
  });

  // 6. vfx_shock_ring
  reg(scene, 'vfx_shock_ring', 128, 128, (g) => {
    const rg = g.createRadialGradient(64, 64, 28, 64, 64, 62);
    rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(0.45, 'rgba(255,255,255,0.2)');
    rg.addColorStop(0.72, 'rgba(255,255,255,0.92)'); rg.addColorStop(0.82, 'rgba(255,255,255,1)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  });

  // 7. vfx_lightning_seg
  reg(scene, 'vfx_lightning_seg', 128, 64, (g) => {
    const pts: Array<[number, number]> = [[4, 32], [22, 18], [38, 44], [58, 16], [76, 42], [96, 20], [112, 36], [124, 32]];
    g.globalCompositeOperation = 'lighter';
    for (const [lw, al] of [[11, 0.22], [5.5, 0.55], [2.2, 1.0]]) {
      g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      g.beginPath(); g.moveTo(38, 44); g.lineTo(50, 56); g.lineTo(62, 54); g.stroke();
      g.beginPath(); g.moveTo(58, 16); g.lineTo(70, 6); g.lineTo(84, 9); g.stroke();
    }
  });

  // 8. vfx_ember_dot
  reg(scene, 'vfx_ember_dot', 32, 32, (g) => {
    const grd = g.createRadialGradient(16, 16, 2, 16, 16, 15);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.72)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(10, 12); g.lineTo(18, 8); g.lineTo(24, 15); g.lineTo(19, 24); g.lineTo(11, 22); g.closePath(); g.fill();
  });

  // 9. vfx_flame_wisp
  reg(scene, 'vfx_flame_wisp', 96, 128, (g) => {
    const fg = g.createRadialGradient(48, 84, 6, 48, 68, 56);
    fg.addColorStop(0, 'rgba(255,255,255,1)'); fg.addColorStop(0.35, 'rgba(255,255,255,0.82)');
    fg.addColorStop(0.7, 'rgba(255,255,255,0.32)'); fg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fg;
    g.beginPath(); g.moveTo(48, 8); g.bezierCurveTo(78, 42, 92, 82, 48, 120); g.bezierCurveTo(4, 82, 18, 42, 48, 8); g.closePath(); g.fill();
  });

  // 10. vfx_ground_crack
  reg(scene, 'vfx_ground_crack', 192, 96, (g) => {
    const r = rng(99123);
    const sc = g.createRadialGradient(96, 48, 8, 96, 48, 84);
    sc.addColorStop(0, 'rgba(8,8,10,0.82)'); sc.addColorStop(0.55, 'rgba(18,16,16,0.44)'); sc.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sc; g.save(); g.scale(1, 0.5); g.beginPath(); g.arc(96, 96, 84, 0, Math.PI * 2); g.fill(); g.restore();
    for (let i = 0; i < 11; i++) {
      let a = (Math.PI * 2 * i) / 11 + (r() - 0.5) * 0.25, px = 96, py = 48;
      g.strokeStyle = 'rgba(0,0,0,0.9)'; g.lineWidth = 2.6 + r() * 1.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, py);
      for (let s = 0; s < 3 + Math.floor(r() * 3); s++) {
        const st = 12 + r() * 16; a += (r() - 0.5) * 0.55; px += Math.cos(a) * st; py += Math.sin(a) * st * 0.42; g.lineTo(px, py);
      }
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.20)'; g.lineWidth = 0.8; g.stroke();
    }
  });

  // 11. vfx_crater_pit — 砸地凹陷弹坑贴花
  reg(scene, 'vfx_crater_pit', 192, 96, (g) => {
    const r = rng(30111);
    const pit = g.createRadialGradient(96, 48, 12, 96, 48, 86);
    pit.addColorStop(0, 'rgba(5,5,8,0.94)'); pit.addColorStop(0.55, 'rgba(26,22,20,0.72)');
    pit.addColorStop(0.82, 'rgba(65,58,50,0.34)'); pit.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.scale(1, 0.48); g.fillStyle = pit; g.beginPath(); g.arc(96, 100, 86, 0, Math.PI * 2); g.fill(); g.restore();
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 + r() * 0.2;
      const rx = 96 + Math.cos(a) * (46 + r() * 26), ry = 48 + Math.sin(a) * (18 + r() * 10);
      g.fillStyle = 'rgba(195,185,170,0.32)';
      g.beginPath(); g.ellipse(rx, ry, 5 + r() * 6, 2.5 + r() * 3, a, 0, Math.PI * 2); g.fill();
    }
  });

  // 12. vfx_scorch_mark — 灼烧焦黑痕迹贴花
  reg(scene, 'vfx_scorch_mark', 160, 80, (g) => {
    const sc = g.createRadialGradient(80, 40, 4, 80, 40, 74);
    sc.addColorStop(0, 'rgba(0,0,0,0.90)'); sc.addColorStop(0.45, 'rgba(40,16,8,0.68)');
    sc.addColorStop(0.75, 'rgba(90,32,10,0.28)'); sc.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.scale(1, 0.5); g.fillStyle = sc; g.beginPath(); g.arc(80, 80, 74, 0, Math.PI * 2); g.fill(); g.restore();
  });

  // 13. vfx_frost_patch — 地面冰晶冻结痕
  reg(scene, 'vfx_frost_patch', 160, 80, (g) => {
    const r = rng(13031);
    const sc = g.createRadialGradient(80, 40, 6, 80, 40, 74);
    sc.addColorStop(0, 'rgba(220,248,255,0.88)'); sc.addColorStop(0.45, 'rgba(110,210,255,0.52)'); sc.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.scale(1, 0.48); g.fillStyle = sc; g.beginPath(); g.arc(80, 83, 74, 0, Math.PI * 2); g.fill(); g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.6;
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10 + r() * 0.15;
      g.beginPath(); g.moveTo(80, 40); g.lineTo(80 + Math.cos(a) * (34 + r() * 24), 40 + Math.sin(a) * (14 + r() * 9)); g.stroke();
    }
  });

  // 14. vfx_dust_wall — 贴地横向翻滚尘墙
  reg(scene, 'vfx_dust_wall', 160, 80, (g) => {
    const r = rng(14402);
    for (let i = 0; i < 18; i++) {
      const px = 22 + (i / 17) * 116 + (r() - 0.5) * 12;
      const py = 54 + (r() - 0.5) * 14;
      const rad = 16 + r() * 20;
      const grd = g.createRadialGradient(px, py, 2, px, py, rad);
      grd.addColorStop(0, 'rgba(255,255,255,0.28)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(px, py, rad, 0, Math.PI * 2); g.fill();
    }
  });

  // 15. vfx_debris_rock
  reg(scene, 'vfx_debris_rock', 40, 40, (g) => {
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(8, 18); g.lineTo(14, 6); g.lineTo(28, 9); g.lineTo(34, 22); g.lineTo(26, 34); g.lineTo(12, 31); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.moveTo(20, 18); g.lineTo(34, 22); g.lineTo(26, 34); g.lineTo(12, 31); g.closePath(); g.fill();
  });

  // 16. vfx_ice_shard
  reg(scene, 'vfx_ice_shard', 48, 48, (g) => {
    const lg = g.createLinearGradient(6, 24, 42, 24);
    lg.addColorStop(0, 'rgba(255,255,255,0.2)'); lg.addColorStop(0.65, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(4, 24); g.lineTo(18, 12); g.lineTo(44, 24); g.lineTo(18, 36); g.closePath(); g.fill();
  });

  // 17. vfx_metal_sliver
  reg(scene, 'vfx_metal_sliver', 64, 24, (g) => {
    const lg = g.createLinearGradient(0, 12, 64, 12);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(0, 12); g.lineTo(34, 4); g.lineTo(64, 12); g.lineTo(34, 20); g.closePath(); g.fill();
  });

  // 18. vfx_energy_flare
  reg(scene, 'vfx_energy_flare', 128, 128, (g) => {
    g.globalCompositeOperation = 'lighter';
    const rg = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.22, 'rgba(255,255,255,0.75)');
    rg.addColorStop(0.55, 'rgba(255,255,255,0.22)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.moveTo(0, 64); g.quadraticCurveTo(64, 56, 128, 64); g.quadraticCurveTo(64, 72, 0, 64); g.fill();
  });

  // 19. vfx_feather_glow
  reg(scene, 'vfx_feather_glow', 64, 32, (g) => {
    const grd = g.createLinearGradient(4, 16, 60, 16);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.92)'); grd.addColorStop(1, 'rgba(255,255,255,0.25)');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(4, 16); g.bezierCurveTo(22, 2, 46, 4, 60, 16); g.bezierCurveTo(46, 28, 22, 26, 4, 16); g.fill();
  });

  // 20. vfx_sakura_petal
  reg(scene, 'vfx_sakura_petal', 48, 48, (g) => {
    const grd = g.createRadialGradient(24, 24, 2, 24, 24, 20);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.75, 'rgba(255,255,255,0.78)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(24, 42); g.bezierCurveTo(6, 28, 8, 8, 20, 10); g.lineTo(24, 17); g.lineTo(28, 10); g.bezierCurveTo(40, 8, 42, 28, 24, 42); g.fill();
  });

  // 21. vfx_web_burst
  reg(scene, 'vfx_web_burst', 128, 128, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.4;
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); g.stroke();
    }
    for (const rad of [18, 34, 48]) {
      g.beginPath(); g.arc(64, 64, rad, 0, Math.PI * 2); g.stroke();
    }
  });

  // 22. vfx_plasma_orb
  reg(scene, 'vfx_plasma_orb', 128, 128, (g) => {
    const rg = g.createRadialGradient(64, 64, 4, 64, 64, 60);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    rg.addColorStop(0.65, 'rgba(255,255,255,0.28)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.ellipse(64, 64, 46, 20, (i * Math.PI) / 3, 0, Math.PI * 2); g.stroke();
    }
  });

  // 23. vfx_speed_needle
  reg(scene, 'vfx_speed_needle', 160, 16, (g) => {
    const lg = g.createLinearGradient(0, 8, 160, 8);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.75, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(0, 8); g.lineTo(126, 2); g.lineTo(160, 8); g.lineTo(126, 14); g.closePath(); g.fill();
  });

  // 24. vfx_impact_cross
  reg(scene, 'vfx_impact_cross', 128, 128, (g) => {
    g.globalCompositeOperation = 'lighter';
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      g.save(); g.translate(64, 64); g.rotate(ang);
      const lg = g.createLinearGradient(-60, 0, 60, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      g.beginPath(); g.moveTo(-60, 0); g.quadraticCurveTo(0, -10, 60, 0); g.quadraticCurveTo(0, 10, -60, 0); g.fill();
      g.restore();
    }
  });

  // ==================== 25-40 新增空中 / 天降 / 垂直 / 异能贴图 ====================

  // 25. vfx_sky_pillar — 垂直贯穿天地的渐变高能光柱/雷柱
  reg(scene, 'vfx_sky_pillar', 96, 256, (g) => {
    g.globalCompositeOperation = 'lighter';
    const hg = g.createLinearGradient(0, 0, 96, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.22, 'rgba(255,255,255,0.42)');
    hg.addColorStop(0.5, 'rgba(255,255,255,1)'); hg.addColorStop(0.78, 'rgba(255,255,255,0.42)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg; g.fillRect(0, 0, 96, 256);
    g.globalCompositeOperation = 'destination-in';
    const vg = g.createLinearGradient(0, 0, 0, 256);
    vg.addColorStop(0, 'rgba(255,255,255,0.25)'); vg.addColorStop(0.18, 'rgba(255,255,255,1)');
    vg.addColorStop(0.9, 'rgba(255,255,255,1)'); vg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = vg; g.fillRect(0, 0, 96, 256);
  });

  // 26. vfx_meteor_streak — 白炽头部与长尾拉丝的斜向流星/陨石拖尾
  reg(scene, 'vfx_meteor_streak', 192, 64, (g) => {
    g.globalCompositeOperation = 'lighter';
    const lg = g.createLinearGradient(4, 32, 176, 32);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.55, 'rgba(255,255,255,0.52)');
    lg.addColorStop(0.88, 'rgba(255,255,255,0.95)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(4, 32); g.quadraticCurveTo(132, 6, 176, 32); g.quadraticCurveTo(132, 58, 4, 32); g.fill();
    const head = g.createRadialGradient(164, 32, 2, 164, 32, 28);
    head.addColorStop(0, 'rgba(255,255,255,1)'); head.addColorStop(0.5, 'rgba(255,255,255,0.72)'); head.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = head; g.fillRect(136, 4, 56, 56);
  });

  // 27. vfx_tornado_coil — 螺旋缠绕上升的锥形龙卷风/气旋条带
  reg(scene, 'vfx_tornado_coil', 128, 192, (g) => {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const y = 172 - i * 28;
      const rx = 20 + i * 9;
      g.strokeStyle = `rgba(255,255,255,${0.85 - i * 0.08})`;
      g.lineWidth = 8 - i * 0.6;
      g.lineCap = 'round';
      g.beginPath(); g.ellipse(64, y, rx, 9 + i * 1.5, -0.14, 0, Math.PI * 1.55); g.stroke();
    }
  });

  // 28. vfx_wing_burst — 对称张开的发光羽翼/能量翼爆闪
  reg(scene, 'vfx_wing_burst', 256, 128, (g) => {
    g.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      g.save(); g.translate(128, 72); g.scale(side, 1);
      for (let i = 0; i < 5; i++) {
        const ang = -0.58 + i * 0.22;
        g.save(); g.rotate(ang);
        const lg = g.createLinearGradient(0, 0, 118 - i * 14, 0);
        lg.addColorStop(0, 'rgba(255,255,255,0.95)'); lg.addColorStop(0.6, 'rgba(255,255,255,0.48)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lg;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(54, -18, 118 - i * 14, -4); g.quadraticCurveTo(54, 14, 0, 0); g.fill();
        g.restore();
      }
      g.restore();
    }
  });

  // 29. vfx_crescent_vertical — 竖向/斜向挥砍的厚重月牙斩波
  reg(scene, 'vfx_crescent_vertical', 128, 160, (g) => {
    g.beginPath(); g.moveTo(14, 28); g.quadraticCurveTo(126, 80, 14, 132); g.quadraticCurveTo(72, 80, 14, 28); g.closePath();
    const lg = g.createLinearGradient(20, 80, 116, 80);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.55, 'rgba(255,255,255,0.72)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = lg; g.fill();
  });

  // 30. vfx_beam_core_layered — 带内芯纹理与边缘脉动的横向粗光束主体
  reg(scene, 'vfx_beam_core_layered', 256, 96, (g) => {
    g.globalCompositeOperation = 'lighter';
    const vg = g.createLinearGradient(0, 0, 0, 96);
    vg.addColorStop(0, 'rgba(255,255,255,0)'); vg.addColorStop(0.24, 'rgba(255,255,255,0.42)');
    vg.addColorStop(0.42, 'rgba(255,255,255,0.92)'); vg.addColorStop(0.5, 'rgba(255,255,255,1)');
    vg.addColorStop(0.58, 'rgba(255,255,255,0.92)'); vg.addColorStop(0.76, 'rgba(255,255,255,0.42)');
    vg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = vg; g.fillRect(0, 0, 256, 96);
    // 内部高频波纹丝
    g.strokeStyle = 'rgba(255,255,255,0.65)'; g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const y = 48 + Math.sin(x * 0.08) * 14;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  });

  // 31. vfx_sonic_cone — 超音速突破空气的锥形音爆云罩
  reg(scene, 'vfx_sonic_cone', 128, 128, (g) => {
    g.globalCompositeOperation = 'lighter';
    const lg = g.createLinearGradient(8, 64, 114, 64);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.6, 'rgba(255,255,255,0.52)'); lg.addColorStop(1, 'rgba(255,255,255,0.98)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(116, 64); g.lineTo(14, 12); g.quadraticCurveTo(54, 64, 14, 116); g.closePath(); g.fill();
  });

  // 32. vfx_card_glow — 发光能量卡牌/符咒旋转切片
  reg(scene, 'vfx_card_glow', 64, 88, (g) => {
    const grd = g.createRadialGradient(32, 44, 4, 32, 44, 44);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 88);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(14, 12, 36, 64);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.moveTo(32, 26); g.lineTo(42, 44); g.lineTo(32, 62); g.lineTo(22, 44); g.closePath(); g.fill();
  });

  // 33. vfx_shuriken_trail — 高速旋转手里剑/刀刃残影
  reg(scene, 'vfx_shuriken_trail', 96, 96, (g) => {
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(48, 48); g.rotate((i * Math.PI) / 2);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(12, -10); g.lineTo(44, 0); g.lineTo(12, 10); g.closePath(); g.fill();
      g.restore();
    }
    g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = 5;
    g.beginPath(); g.arc(48, 48, 34, 0, Math.PI * 2); g.stroke();
  });

  // 34. vfx_chain_lightning — 多级分叉的高空落雷闪电链
  reg(scene, 'vfx_chain_lightning', 96, 256, (g) => {
    g.globalCompositeOperation = 'lighter';
    const r = rng(34001);
    const pts: Array<[number, number]> = [[48, 0]];
    for (let y = 26; y <= 250; y += 28) pts.push([48 + (r() - 0.5) * 44, y]);
    pts.push([48, 256]);
    for (const [lw, al] of [[13, 0.24], [6, 0.62], [2.4, 1.0]]) {
      g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      // 三级分叉
      g.beginPath(); g.moveTo(pts[3][0], pts[3][1]); g.lineTo(pts[3][0] - 26, pts[3][1] + 42); g.lineTo(pts[3][0] - 34, pts[3][1] + 74); g.stroke();
      g.beginPath(); g.moveTo(pts[5][0], pts[5][1]); g.lineTo(pts[5][0] + 28, pts[5][1] + 38); g.lineTo(pts[5][0] + 36, pts[5][1] + 66); g.stroke();
    }
  });

  // 35. vfx_water_splash — 水花/寒流喷溅液滴
  reg(scene, 'vfx_water_splash', 96, 96, (g) => {
    const r = rng(3555);
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12 + r() * 0.2;
      const dist = 12 + r() * 26;
      const rx = 48 + Math.cos(a) * dist, ry = 48 + Math.sin(a) * dist;
      const rad = 5 + r() * 10;
      const grd = g.createRadialGradient(rx, ry, 1, rx, ry, rad);
      grd.addColorStop(0, 'rgba(255,255,255,0.92)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(rx, ry, rad, 0, Math.PI * 2); g.fill();
    }
  });

  // 36. vfx_poison_bubble — 半透明发光毒雾/酸液气泡
  reg(scene, 'vfx_poison_bubble', 64, 64, (g) => {
    const grd = g.createRadialGradient(24, 22, 2, 32, 32, 28);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(0.32, 'rgba(255,255,255,0.28)');
    grd.addColorStop(0.84, 'rgba(255,255,255,0.72)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
  });

  // 37. vfx_void_vortex — 向内吞噬旋转的黑洞/暗影漩涡
  reg(scene, 'vfx_void_vortex', 128, 128, (g) => {
    const rim = g.createRadialGradient(64, 64, 16, 64, 64, 60);
    rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(0.35, 'rgba(255,255,255,0.12)');
    rim.addColorStop(0.72, 'rgba(255,255,255,0.88)'); rim.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rim; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3.5;
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(64, 64); g.rotate((i * Math.PI) / 2);
      g.beginPath(); g.arc(12, 0, 26, 0, Math.PI * 1.15); g.stroke();
      g.restore();
    }
  });

  // 38. vfx_ember_ribbon — 飘逸弯曲的丝带状火焰/剑气拖尾
  reg(scene, 'vfx_ember_ribbon', 160, 64, (g) => {
    g.globalCompositeOperation = 'lighter';
    const lg = g.createLinearGradient(0, 32, 160, 32);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.45, 'rgba(255,255,255,0.72)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
    g.strokeStyle = lg; g.lineWidth = 14; g.lineCap = 'round';
    g.beginPath(); g.moveTo(6, 42); g.bezierCurveTo(56, 4, 108, 60, 154, 22); g.stroke();
    g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.stroke();
  });

  // 39. vfx_glass_shatter — 高光棱面碎玻璃/能量晶体崩裂片
  reg(scene, 'vfx_glass_shatter', 64, 64, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath(); g.moveTo(10, 20); g.lineTo(34, 4); g.lineTo(54, 28); g.lineTo(38, 56); g.lineTo(14, 44); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath(); g.moveTo(34, 4); g.lineTo(54, 28); g.lineTo(28, 30); g.closePath(); g.fill();
  });

  // 40. vfx_halo_arc — 角色身后/头顶浮现的神圣光环弧线
  reg(scene, 'vfx_halo_arc', 160, 160, (g) => {
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 16;
    g.beginPath(); g.arc(80, 80, 62, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.98)'; g.lineWidth = 4;
    g.beginPath(); g.arc(80, 80, 62, 0, Math.PI * 2); g.stroke();
  });
}
