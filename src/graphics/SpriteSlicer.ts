import Phaser from 'phaser';

export interface FrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 泛洪去底 + 自动擦除 1~2px 辅助分割线（修复 casey.png / hothead.gif）+ 连通域精确切帧
 */
export function buildTransparentSpriteSheet(
  scene: Phaser.Scene,
  rawKey: string,
  targetKey: string,
  minW = 14,
  minH = 20,
  maxW = 98,
  maxH = 98
): FrameRect[] {
  if (scene.textures.exists(targetKey)) {
    scene.textures.remove(targetKey);
  }

  const srcImg = scene.textures.get(rawKey).getSourceImage() as HTMLImageElement;
  const w = srcImg.width;
  const h = srcImg.height;

  const canvasTex = scene.textures.createCanvas(targetKey, w, h);
  if (!canvasTex) return [];

  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(srcImg, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1. 边缘 BFS 泛洪去底（取左上角像素为底色）
  const bgR = data[0], bgG = data[1], bgB = data[2];
  const isBg = (idx: number) => {
    if (data[idx + 3] < 10) return true;
    return Math.abs(data[idx] - bgR) <= 14 && Math.abs(data[idx + 1] - bgG) <= 14 && Math.abs(data[idx + 2] - bgB) <= 14;
  };

  const bgVisited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const pushBg = (x: number, y: number) => {
    const p = y * w + x;
    if (bgVisited[p] || !isBg(p * 4)) return;
    bgVisited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < w; x++) { pushBg(x, 0); pushBg(x, h - 1); }
  for (let y = 0; y < h; y++) { pushBg(0, y); pushBg(w - 1, y); }

  while (head < tail) {
    const p = queue[head++];
    data[p * 4 + 3] = 0;
    const x = p % w, y = (p - x) / w;
    if (x > 0) pushBg(x - 1, y);
    if (x < w - 1) pushBg(x + 1, y);
    if (y > 0) pushBg(x, y - 1);
    if (y < h - 1) pushBg(x, y + 1);
  }

  // 2. 擦除长水平/垂直细分割线（如 casey.png 脚底紫色基线、hothead.gif 连线）
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x <= w; x++) {
      const solid = x < w && data[(y * w + x) * 4 + 3] > 20;
      if (solid) {
        run++;
      } else {
        if (run >= 95) {
          // 连续超过 95px 的水平线视为辅助线，直接擦除
          for (let rx = x - run; rx < x; rx++) {
            data[(y * w + rx) * 4 + 3] = 0;
          }
        }
        run = 0;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y <= h; y++) {
      const solid = y < h && data[(y * w + x) * 4 + 3] > 20;
      if (solid) {
        run++;
      } else {
        if (run >= 95) {
          for (let ry = y - run; ry < y; ry++) {
            data[(ry * w + x) * 4 + 3] = 0;
          }
        }
        run = 0;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // 3. 连通域聚类
  const compVisited = new Uint8Array(w * h);
  const rawBoxes: FrameRect[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const startPos = y * w + x;
      if (compVisited[startPos] || data[startPos * 4 + 3] <= 20) continue;

      let minX = x, maxX = x, minY = y, maxY = y;
      head = 0; tail = 0;
      compVisited[startPos] = 1;
      queue[tail++] = startPos;

      while (head < tail) {
        const p = queue[head++];
        const cx = p % w, cy = (p - cx) / w;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= w) continue;
            const np = ny * w + nx;
            if (!compVisited[np] && data[np * 4 + 3] > 20) {
              compVisited[np] = 1;
              queue[tail++] = np;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // 过滤掉小文字碎片和超大头像框
      if (bw >= minW && bh >= minH && bw <= maxW && bh <= maxH) {
        // 对于对称图集（don / raph），只保留右半边朝右的帧，避免左右鬼畜翻转
        if ((rawKey === 'don_raw' || rawKey === 'raph_raw') && (minX + bw / 2) < w * 0.48) {
          continue;
        }
        rawBoxes.push({ x: minX, y: minY, w: bw, h: bh });
      }
    }
  }

  // 按“从上到下（行容差 24px），从左到右”排序
  rawBoxes.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 24) return a.y - b.y;
    return a.x - b.x;
  });

  rawBoxes.forEach((box, idx) => {
    canvasTex.add(idx, 0, box.x, box.y, box.w, box.h);
  });

  if (rawBoxes.length === 0) {
    canvasTex.add(0, 0, 0, 0, Math.min(w, 40), Math.min(h, 48));
    rawBoxes.push({ x: 0, y: 0, w: Math.min(w, 40), h: Math.min(h, 48) });
  }

  canvasTex.refresh();
  return rawBoxes;
}

/** 从 stages.gif 中切出所有 FC 原版大场景 */
export function extractStageBackgrounds(scene: Phaser.Scene, rawKey: string, targetKey: string): FrameRect[] {
  if (scene.textures.exists(targetKey)) scene.textures.remove(targetKey);
  const srcImg = scene.textures.get(rawKey).getSourceImage() as HTMLImageElement;
  const w = srcImg.width, h = srcImg.height;
  const canvasTex = scene.textures.createCanvas(targetKey, w, h);
  if (!canvasTex) return [];
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(srcImg, 0, 0);

  const data = ctx.getImageData(0, 0, w, h).data;
  const bgR = data[0], bgG = data[1], bgB = data[2];
  const isNotBg = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 10) return false;
    return Math.abs(data[i] - bgR) > 10 || Math.abs(data[i + 1] - bgG) > 10 || Math.abs(data[i + 2] - bgB) > 10;
  };

  const rowActive = new Uint8Array(h);
  for (let y = 0; y < h; y++) {
    let count = 0;
    for (let x = 0; x < w; x += 4) if (isNotBg(x, y)) count++;
    if (count > 30) rowActive[y] = 1;
  }

  const rows: { y0: number; y1: number }[] = [];
  let inR = false, r0 = 0;
  for (let y = 0; y < h; y++) {
    if (rowActive[y] && !inR) { inR = true; r0 = y; }
    else if (!rowActive[y] && inR) { inR = false; if (y - r0 >= 110) rows.push({ y0: r0, y1: y - 1 }); }
  }
  if (inR && h - r0 >= 110) rows.push({ y0: r0, y1: h - 1 });

  const rects: FrameRect[] = [];
  for (const row of rows) {
    const colActive = new Uint8Array(w);
    for (let x = 0; x < w; x++) {
      let count = 0;
      for (let y = row.y0; y <= row.y1; y += 4) if (isNotBg(x, y)) count++;
      if (count > 12) colActive[x] = 1;
    }
    let inC = false, c0 = 0;
    for (let x = 0; x < w; x++) {
      if (colActive[x] && !inC) { inC = true; c0 = x; }
      else if (!colActive[x] && inC) {
        inC = false;
        if (x - c0 >= 180) {
          canvasTex.add(rects.length, 0, c0, row.y0, x - c0, row.y1 - row.y0 + 1);
          rects.push({ x: c0, y: row.y0, w: x - c0, h: row.y1 - row.y0 + 1 });
        }
      }
    }
    if (inC && w - c0 >= 180) {
      canvasTex.add(rects.length, 0, c0, row.y0, w - c0, row.y1 - row.y0 + 1);
      rects.push({ x: c0, y: row.y0, w: w - c0, h: row.y1 - row.y0 + 1 });
    }
  }

  if (rects.length === 0) {
    canvasTex.add(0, 0, 0, 0, Math.min(w, 256), Math.min(h, 240));
    rects.push({ x: 0, y: 0, w: Math.min(w, 256), h: Math.min(h, 240) });
  }
  canvasTex.refresh();
  return rects;
}