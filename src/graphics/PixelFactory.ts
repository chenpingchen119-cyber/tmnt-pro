import Phaser from 'phaser';

export interface FighterPalette {
  outline: string;
  skinDark: string;
  skin: string;
  skinLight: string;
  shellDark: string;
  shell: string;
  accentDark: string;
  accent: string;
  accentLight: string;
  metal: string;
}

export const LEO_PALETTE: FighterPalette = {
  outline: '#0d1117',
  skinDark: '#265c2e',
  skin: '#439641',
  skinLight: '#76c959',
  shellDark: '#4a3518',
  shell: '#7a5926',
  accentDark: '#0b4fa3',
  accent: '#1e88ff',
  accentLight: '#75c4ff',
  metal: '#cbd5e1',
};

export const SHREDDER_PALETTE: FighterPalette = {
  outline: '#09090f',
  skinDark: '#242938',
  skin: '#3d465e',
  skinLight: '#647294',
  shellDark: '#3b0a57',
  shell: '#6b189c',
  accentDark: '#525e70',
  accent: '#94a3b8',
  accentLight: '#e2e8f0',
  metal: '#f8fafc',
};

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

/**
 * 为角色生成 8 帧标准 16-bit 像素精灵表 (每帧 64x64)
 * 0:IDLE1, 1:IDLE2, 2:WALK1, 3:WALK2, 4:PUNCH, 5:KICK, 6:SPECIAL, 7:HIT/BLOCK
 */
function createFighterSheet(scene: Phaser.Scene, key: string, pal: FighterPalette, isShredder: boolean) {
  if (scene.textures.exists(key)) return;
  const fw = 64, fh = 64, frames = 8;
  const canvasTex = scene.textures.createCanvas(key, fw * frames, fh);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;

  for (let f = 0; f < frames; f++) {
    const ox = f * fw;
    const bob = f === 1 ? 1 : (f === 2 ? -1 : 0);
    const lean = f === 4 || f === 5 ? 3 : (f === 7 ? -4 : 0);

    // 1. 脚底接地阴影
    px(ctx, ox + 20, 58, 24, 4, 'rgba(0,0,0,0.45)');

    // 2. 龟壳 / 施莱德紫披风
    if (isShredder) {
      px(ctx, ox + 12 + lean, 24 + bob, 14, 28, pal.outline);
      px(ctx, ox + 13 + lean, 25 + bob, 11, 25, pal.shell);
      px(ctx, ox + 14 + lean, 26 + bob, 4, 22, pal.shellDark);
    } else {
      px(ctx, ox + 16 + lean, 24 + bob, 14, 22, pal.outline);
      px(ctx, ox + 17 + lean, 25 + bob, 11, 20, pal.shell);
      px(ctx, ox + 18 + lean, 26 + bob, 4, 18, pal.shellDark);
    }

    // 3. 双腿 (行走/踢腿动态)
    const lLegX = f === 2 ? 22 : (f === 3 ? 28 : 23);
    const rLegX = f === 2 ? 33 : (f === 3 ? 27 : 32);

    // 后腿
    px(ctx, ox + lLegX, 44, 7, 15, pal.outline);
    px(ctx, ox + lLegX + 1, 45, 5, 13, pal.skinDark);
    px(ctx, ox + lLegX + 1, 52, 6, 6, pal.accentDark); // 护胫/战靴

    // 前腿 (第 5 帧为飞踢，第 6 帧为旋风腿/地冰踏步)
    if (f === 5) {
      px(ctx, ox + 32, 37, 24, 8, pal.outline);
      px(ctx, ox + 33, 38, 22, 6, pal.skin);
      px(ctx, ox + 46, 38, 9, 6, pal.accent);
      // 像素残影 Smear Frame
      px(ctx, ox + 54, 36, 8, 10, 'rgba(255,255,255,0.65)');
    } else {
      px(ctx, ox + rLegX, 44, 7, 15, pal.outline);
      px(ctx, ox + rLegX + 1, 45, 5, 13, pal.skin);
      px(ctx, ox + rLegX + 1, 52, 6, 6, pal.accent);
    }

    // 4. 躯干与胸甲
    px(ctx, ox + 22 + lean, 24 + bob, 18, 22, pal.outline);
    px(ctx, ox + 23 + lean, 25 + bob, 16, 20, pal.skin);
    px(ctx, ox + 24 + lean, 26 + bob, 6, 18, pal.skinDark);
    px(ctx, ox + 31 + lean, 26 + bob, 7, 10, pal.skinLight);
    // 腰带
    px(ctx, ox + 22 + lean, 40 + bob, 18, 4, pal.outline);
    px(ctx, ox + 23 + lean, 41 + bob, 16, 2, pal.accent);

    // 5. 头部与头盔/眼罩
    px(ctx, ox + 23 + lean, 10 + bob, 16, 15, pal.outline);
    px(ctx, ox + 24 + lean, 11 + bob, 14, 13, isShredder ? pal.accent : pal.skin);
    px(ctx, ox + 25 + lean, 12 + bob, 12, 4, isShredder ? pal.accentLight : pal.skinLight);
    // 眼罩 / 面甲
    px(ctx, ox + 24 + lean, 15 + bob, 15, 4, pal.accent);
    px(ctx, ox + 32 + lean, 16 + bob, 3, 2, '#ffffff'); // 锐利白眼
    // 飘动头带 / 头盔尖刺
    if (isShredder) {
      px(ctx, ox + 29 + lean, 6 + bob, 4, 5, pal.metal);
      px(ctx, ox + 22 + lean, 22 + bob, 6, 4, pal.metal); // 肩甲刺
    } else {
      const tailY = f % 2 === 0 ? 15 : 17;
      px(ctx, ox + 14 + lean, tailY + bob, 10, 3, pal.accent);
      px(ctx, ox + 10 + lean, tailY + 2 + bob, 6, 2, pal.accentDark);
    }

    // 6. 前臂与出拳 (第 4 帧直拳带残影，第 6 帧必杀蓄力/挥斩)
    if (f === 4) {
      px(ctx, ox + 34, 26 + bob, 22, 8, pal.outline);
      px(ctx, ox + 35, 27 + bob, 19, 6, pal.skinLight);
      px(ctx, ox + 48, 27 + bob, 7, 6, pal.accent);
      px(ctx, ox + 55, 25 + bob, 7, 10, 'rgba(255,255,255,0.75)');
    } else if (f === 6) {
      px(ctx, ox + 10, 22 + bob, 44, 12, pal.accentLight);
      px(ctx, ox + 14, 25 + bob, 36, 6, '#ffffff');
    } else {
      px(ctx, ox + 30 + lean, 27 + bob, 11, 8, pal.outline);
      px(ctx, ox + 31 + lean, 28 + bob, 9, 6, pal.skinLight);
      px(ctx, ox + 36 + lean, 28 + bob, 4, 6, pal.accent);
    }
  }

  // 注册帧切片
  for (let f = 0; f < frames; f++) {
    canvasTex.add(f, 0, f * fw, 0, fw, fh);
  }
  canvasTex.refresh();
}

/** 生成 4 层视差纽约屋顶像素贴图与特效贴图 */
export function generateAllPixelAssets(scene: Phaser.Scene) {
  createFighterSheet(scene, 'leo', LEO_PALETTE, false);
  createFighterSheet(scene, 'shredder', SHREDDER_PALETTE, true);

  // 地冰锥像素特效 (24x36)
  if (!scene.textures.exists('ice_spike')) {
    const t = scene.textures.createCanvas('ice_spike', 24, 36)!;
    const c = t.getContext();
    px(c, 8, 4, 8, 32, '#0b3b5c');
    px(c, 10, 2, 4, 34, '#00f3ff');
    px(c, 4, 16, 16, 20, '#38bdf8');
    px(c, 11, 6, 3, 28, '#ffffff');
    t.refresh();
  }

  // 远景夜空 + 像素满月 (480x270)
  if (!scene.textures.exists('bg_sky')) {
    const t = scene.textures.createCanvas('bg_sky', 480, 270)!;
    const c = t.getContext();
    const bands = ['#070b1a', '#0c132b', '#131d40', '#1d2754', '#2a2d66'];
    bands.forEach((col, i) => px(c, 0, i * 42, 480, 44, col));
    // 像素满月
    px(c, 360, 26, 36, 36, '#fef08a');
    px(c, 356, 32, 44, 24, '#fef08a');
    px(c, 366, 22, 24, 44, '#fef08a');
    px(c, 372, 34, 8, 8, '#fde047');
    px(c, 382, 46, 6, 6, '#fde047');
    t.refresh();
  }

  // 中远景高楼群 (640x200)
  if (!scene.textures.exists('bg_city')) {
    const t = scene.textures.createCanvas('bg_city', 640, 200)!;
    const c = t.getContext();
    const heights = [110, 150, 90, 175, 130, 160, 95, 145, 120, 165];
    heights.forEach((h, i) => {
      const bx = i * 64;
      px(c, bx + 4, 200 - h, 56, h, '#0f172a');
      px(c, bx + 6, 200 - h + 2, 52, h - 2, '#172038');
      // 霓虹像素窗格
      for (let wy = 200 - h + 10; wy < 185; wy += 12) {
        for (let wx = bx + 12; wx < bx + 52; wx += 10) {
          if ((wx + wy + i) % 3 !== 0) px(c, wx, wy, 5, 6, (wx + i) % 5 === 0 ? '#38bdf8' : '#facc15');
        }
      }
    });
    t.refresh();
  }

  // 近景屋顶水塔与霓虹灯牌 (720x120)
  if (!scene.textures.exists('bg_mid')) {
    const t = scene.textures.createCanvas('bg_mid', 720, 120)!;
    const c = t.getContext();
    // 铁栏杆
    px(c, 0, 88, 720, 4, '#334155');
    for (let x = 0; x < 720; x += 24) px(c, x, 88, 3, 32, '#1e293b');
    // 像素霓虹灯牌
    px(c, 120, 32, 86, 32, '#090d16');
    px(c, 122, 34, 82, 28, '#ec4899');
    px(c, 126, 38, 74, 20, '#1e1b4b');
    px(c, 134, 44, 58, 8, '#00f3ff');
    // 木质水塔
    px(c, 480, 20, 56, 48, '#5c3a21');
    px(c, 476, 12, 64, 10, '#3d2514');
    px(c, 486, 68, 6, 40, '#1e293b');
    px(c, 524, 68, 6, 40, '#1e293b');
    t.refresh();
  }

  // 屋顶透视水泥地板 (800x60)
  if (!scene.textures.exists('bg_floor')) {
    const t = scene.textures.createCanvas('bg_floor', 800, 60)!;
    const c = t.getContext();
    px(c, 0, 0, 800, 4, '#64748b');
    px(c, 0, 4, 800, 56, '#1e293b');
    for (let x = 0; x < 800; x += 40) {
      px(c, x, 4, 2, 56, '#0f172a');
      px(c, x + 2, 4, 1, 56, '#334155');
    }
    t.refresh();
  }
}