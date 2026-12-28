#!/usr/bin/env node
/**
 * 全角色头像/立绘修复器 + 全量体检报告生成器 (覆盖全部 179 名新老角色!)
 *
 * 功能：
 *   1. 对每个 MUGEN 新角色 (public/assets/fighters/<id>)：
 *      - 从 raw_zip/_extracted/<dir> 的原版 .sff 中无损提取 9000,0 (小头像) 和 9000,1 (大立绘)，严格保留各自调色板；
 *      - 校验有效性（非纯黑/纯白/全透明、色彩数 >= 4、长宽比合理）；
 *      - 缺失或损坏/畸形时，自动从该角色 Idle 待机帧精确截取头部区域（锐利放大 + 统一暗蓝街机底框），生成 64x64 icon.png 与 120x140 portrait.png！
 *   2. 对每个老角色 (public/assets/game_sprites + public/assets/portraits)：
 *      - 检查 existing portrait；缺失或异常的 17 名角色自动从其 Idle 帧头部截取生成高清 <key>.png 与 <key>_icon.png！
 *   3. 统一更新 public/assets/fighters/roster.json（写入 icon / portrait / iconSource / portraitSource / category 字段）
 *   4. 生成完整逐人体检报告 D:\Projects\tmnt-pro\AUDIT_REPORT.md（含漫威系专项排查！）
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const EXTRACT_ROOT = path.join(ROOT, 'raw_zip', '_extracted');
const FIGHTERS_ROOT = path.join(ROOT, 'public', 'assets', 'fighters');
const LEGACY_SPRITES_ROOT = path.join(ROOT, 'public', 'assets', 'game_sprites');
const LEGACY_PORTRAITS_ROOT = path.join(ROOT, 'public', 'assets', 'portraits');
const LEGACY_VOICES_MANIFEST = path.join(ROOT, 'public', 'assets', 'audio', 'voices', 'manifest.json');
const LEGACY_MANIFEST = path.join(LEGACY_SPRITES_ROOT, 'manifest.json');
const ROSTER_PATH = path.join(FIGHTERS_ROOT, 'roster.json');
const REPORT_PATH = path.join(ROOT, 'AUDIT_REPORT.md');

// ==================== CRC32 + PNG 编解码 ====================
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const cb = Buffer.alloc(4);
  cb.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, cb]);
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePNG(buf, overridePalRGBA = null) {
  if (!buf || buf.length < 24 || buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) return null;
  let pos = 8, width = 0, height = 0, bitDepth = 8, colorType = 6, plte = null, trns = null;
  const idatParts = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
  }
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;
  if (bitDepth !== 8) return null;
  const ch = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * ch;
  let inflated;
  try { inflated = zlib.inflateSync(Buffer.concat(idatParts)); } catch { return null; }
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = inflated[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = inflated[src + x];
      const left = x >= ch ? raw[dst + x - ch] : 0;
      const up = y > 0 ? raw[dst - stride + x] : 0;
      const ul = y > 0 && x >= ch ? raw[dst - stride + x - ch] : 0;
      let o = val;
      if (f === 1) o = val + left;
      else if (f === 2) o = val + up;
      else if (f === 3) o = val + ((left + up) >> 1);
      else if (f === 4) o = val + paeth(left, up, ul);
      raw[dst + x] = o & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 3) {
      const idx = raw[i];
      if (overridePalRGBA && idx > 0 && idx * 4 + 3 < overridePalRGBA.length) {
        rgba[o] = overridePalRGBA[idx * 4]; rgba[o + 1] = overridePalRGBA[idx * 4 + 1];
        rgba[o + 2] = overridePalRGBA[idx * 4 + 2]; rgba[o + 3] = 255;
      } else if (plte && idx * 3 + 2 < plte.length) {
        rgba[o] = plte[idx * 3]; rgba[o + 1] = plte[idx * 3 + 1]; rgba[o + 2] = plte[idx * 3 + 2];
        rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    } else if (colorType === 6) {
      rgba[o] = raw[o]; rgba[o + 1] = raw[o + 1]; rgba[o + 2] = raw[o + 2]; rgba[o + 3] = raw[o + 3];
    } else if (colorType === 2) {
      rgba[o] = raw[i * 3]; rgba[o + 1] = raw[i * 3 + 1]; rgba[o + 2] = raw[i * 3 + 2]; rgba[o + 3] = 255;
    } else if (colorType === 4) {
      rgba[o] = raw[i * 2]; rgba[o + 1] = raw[i * 2]; rgba[o + 2] = raw[i * 2]; rgba[o + 3] = raw[i * 2 + 1];
    } else {
      rgba[o] = raw[i]; rgba[o + 1] = raw[i]; rgba[o + 2] = raw[i]; rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function encodePNGOptimal(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const totalPx = width * height;
  const colorMap = new Map();
  const palette = [];
  let indexedOk = true, hasTrans = false;
  const indices = new Uint8Array(totalPx);
  for (let i = 0; i < totalPx; i++) {
    const o = i * 4;
    const a = rgba[o + 3];
    let r = rgba[o], g = rgba[o + 1], b = rgba[o + 2];
    if (a === 0) { r = 0; g = 0; b = 0; hasTrans = true; }
    const key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    let idx = colorMap.get(key);
    if (idx === undefined) {
      if (palette.length >= 256) { indexedOk = false; break; }
      idx = palette.length;
      colorMap.set(key, idx);
      palette.push([r, g, b, a]);
    }
    indices[i] = idx;
  }
  if (indexedOk && palette.length > 0) {
    if (hasTrans) {
      const sorted = [...palette].sort((a, b) => a[3] - b[3]);
      const remap = new Uint8Array(palette.length);
      for (let i = 0; i < palette.length; i++) {
        const c = palette[i];
        remap[i] = sorted.findIndex((s) => s[0] === c[0] && s[1] === c[1] && s[2] === c[2] && s[3] === c[3]);
      }
      for (let i = 0; i < totalPx; i++) indices[i] = remap[indices[i]];
      palette.length = 0; palette.push(...sorted);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; ihdr[9] = 3;
    const plte = Buffer.alloc(palette.length * 3);
    for (let i = 0; i < palette.length; i++) { plte[i * 3] = palette[i][0]; plte[i * 3 + 1] = palette[i][1]; plte[i * 3 + 2] = palette[i][2]; }
    const chunks = [sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte)];
    let lastA = -1;
    for (let i = 0; i < palette.length; i++) if (palette[i][3] < 255) lastA = i;
    if (lastA >= 0) {
      const trns = Buffer.alloc(lastA + 1);
      for (let i = 0; i <= lastA; i++) trns[i] = palette[i][3];
      chunks.push(pngChunk('tRNS', trns));
    }
    const raw = Buffer.alloc((width + 1) * height);
    for (let y = 0; y < height; y++) {
      raw[y * (width + 1)] = 0;
      Buffer.from(indices.buffer, y * width, width).copy(raw, y * (width + 1) + 1);
    }
    chunks.push(pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })));
    chunks.push(pngChunk('IEND', Buffer.alloc(0)));
    return Buffer.concat(chunks);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 1;
    const srcOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[srcOff + x - 4] : 0;
      raw[y * (stride + 1) + 1 + x] = (rgba[srcOff + x] - left) & 0xff;
    }
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

// ==================== 图像有效性检测 & 锐化/裁剪 ====================
function analyzeImage(img) {
  if (!img || img.width < 12 || img.height < 12) return { valid: false, reason: 'too_small' };
  const aspect = img.width / img.height;
  if (aspect < 0.42 || aspect > 2.4) return { valid: false, reason: `bad_aspect(${img.width}x${img.height})` };
  let opaque = 0;
  const total = img.width * img.height;
  const colors = new Set();
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    if (img.rgba[o + 3] > 24) {
      opaque++;
      if (colors.size < 32) {
        const key = ((img.rgba[o] >> 3) << 10) | ((img.rgba[o + 1] >> 3) << 5) | (img.rgba[o + 2] >> 3);
        colors.add(key);
      }
    }
  }
  const ratio = opaque / total;
  if (ratio < 0.08) return { valid: false, reason: `mostly_empty(${(ratio * 100).toFixed(1)}%)` };
  if (colors.size < 4) return { valid: false, reason: `flat_color(${colors.size}cols)` };
  return { valid: true, opaqueRatio: ratio, uniqueBuckets: colors.size };
}

function cropRGBA(src, sx, sy, sw, sh) {
  const x0 = Math.max(0, Math.floor(sx));
  const y0 = Math.max(0, Math.floor(sy));
  const w = Math.max(1, Math.min(src.width - x0, Math.floor(sw)));
  const h = Math.max(1, Math.min(src.height - y0, Math.floor(sh)));
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcOff = ((y0 + y) * src.width + x0) * 4;
    src.rgba.copy(out, y * w * 4, srcOff, srcOff + w * 4);
  }
  return { width: w, height: h, rgba: out };
}

function getOpaqueBounds(img) {
  let minX = img.width, minY = img.height, maxX = -1, maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.rgba[(y * img.width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return { x: 0, y: 0, w: img.width, h: img.height };
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function fitToBoxNearest(src, targetW, targetH, bgColor = null, borderColor = null) {
  const out = Buffer.alloc(targetW * targetH * 4);
  // 可选暗蓝街机底框（用于从 Idle 帧自动截取生成的统一风格头像！）
  if (bgColor) {
    for (let y = 0; y < targetH; y++) {
      const t = y / Math.max(1, targetH - 1);
      const r = Math.round(bgColor[0] * (1 - t * 0.45));
      const g = Math.round(bgColor[1] * (1 - t * 0.35));
      const b = Math.round(bgColor[2] * (1 - t * 0.2));
      for (let x = 0; x < targetW; x++) {
        const o = (y * targetW + x) * 4;
        out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
      }
    }
  }
  const pad = borderColor ? 2 : 0;
  const availW = targetW - pad * 2;
  const availH = targetH - pad * 2;
  const scale = Math.min(availW / src.width, availH / src.height);
  const dw = Math.max(1, Math.round(src.width * scale));
  const dh = Math.max(1, Math.round(src.height * scale));
  const ox = Math.floor((targetW - dw) / 2);
  const oy = Math.floor((targetH - dh) / 2);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / dw));
      const so = (sy * src.width + sx) * 4;
      const sa = src.rgba[so + 3];
      if (sa < 16) continue;
      const doff = ((oy + y) * targetW + (ox + x)) * 4;
      if (sa >= 250 || out[doff + 3] === 0) {
        out[doff] = src.rgba[so]; out[doff + 1] = src.rgba[so + 1];
        out[doff + 2] = src.rgba[so + 2]; out[doff + 3] = sa;
      } else {
        const a = sa / 255;
        out[doff] = Math.round(src.rgba[so] * a + out[doff] * (1 - a));
        out[doff + 1] = Math.round(src.rgba[so + 1] * a + out[doff + 1] * (1 - a));
        out[doff + 2] = Math.round(src.rgba[so + 2] * a + out[doff + 2] * (1 - a));
        out[doff + 3] = 255;
      }
    }
  }
  if (borderColor) {
    for (let x = 0; x < targetW; x++) {
      for (const y of [0, targetH - 1]) {
        const o = (y * targetW + x) * 4;
        out[o] = borderColor[0]; out[o + 1] = borderColor[1]; out[o + 2] = borderColor[2]; out[o + 3] = 255;
      }
    }
    for (let y = 0; y < targetH; y++) {
      for (const x of [0, targetW - 1]) {
        const o = (y * targetW + x) * 4;
        out[o] = borderColor[0]; out[o + 1] = borderColor[1]; out[o + 2] = borderColor[2]; out[o + 3] = 255;
      }
    }
  }
  return { width: targetW, height: targetH, rgba: out };
}

function makeHeadCropFromIdleFrame(atlasImg, frameRect, mode = 'icon', accentHex = 0x38bdf8) {
  const rawFrame = cropRGBA(atlasImg, frameRect.x, frameRect.y, frameRect.w, frameRect.h);
  const b = getOpaqueBounds(rawFrame);
  const isIcon = mode === 'icon';
  const cropFracH = isIcon ? 0.48 : 0.72;
  const cropH = Math.max(16, Math.round(b.h * cropFracH));
  const cropW = isIcon ? Math.min(b.w + 8, Math.max(cropH, Math.round(b.w * 0.78))) : b.w + 4;
  const cx = b.x + b.w * 0.5;
  const sx = Math.max(0, Math.floor(cx - cropW / 2));
  const sy = Math.max(0, b.y);
  const cropped = cropRGBA(rawFrame, sx, sy, cropW, cropH);
  const br = (accentHex >> 16) & 0xff, bg = (accentHex >> 8) & 0xff, bb = accentHex & 0xff;
  return fitToBoxNearest(
    cropped,
    isIcon ? 64 : 120,
    isIcon ? 64 : 140,
    [22, 34, 68],
    [br, bg, bb]
  );
}

// ==================== 轻量 SFF 9000,0 / 9000,1 直接提取器 ====================
function decodePCXSimple(buf) {
  if (buf.length < 128 || buf[0] !== 0x0a) return null;
  const enc = buf[2], bpp = buf[3];
  const w = buf.readUInt16LE(8) - buf.readUInt16LE(4) + 1;
  const h = buf.readUInt16LE(10) - buf.readUInt16LE(6) + 1;
  const bpl = buf.readUInt16LE(66);
  if (bpp !== 8 || w <= 0 || h <= 0 || w > 1024 || h > 1024) return null;
  let pal = null, end = buf.length;
  if (buf.length >= 128 + 769 && buf[buf.length - 769] === 0x0c) {
    pal = buf.subarray(buf.length - 768);
    end = buf.length - 769;
  }
  if (!pal) return null;
  const px = new Uint8Array(w * h);
  let pos = 128;
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < bpl && pos < end) {
      let v = buf[pos++], c = 1;
      if (enc === 1 && (v & 0xc0) === 0xc0) { c = v & 0x3f; if (pos >= end) break; v = buf[pos++]; }
      for (let k = 0; k < c && x < bpl; k++, x++) if (x < w) px[y * w + x] = v;
    }
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const idx = px[i];
    if (idx === 0) continue;
    rgba[i * 4] = pal[idx * 3]; rgba[i * 4 + 1] = pal[idx * 3 + 1]; rgba[i * 4 + 2] = pal[idx * 3 + 2]; rgba[i * 4 + 3] = 255;
  }
  return { width: w, height: h, rgba };
}

function decodeRLE8(src, expected) {
  const out = new Uint8Array(expected);
  let si = 0, di = 0;
  while (si < src.length && di < expected) {
    let ch = src[si++], rl = 1;
    if ((ch & 0xc0) === 0x40) { rl = ch & 0x3f; if (si >= src.length) break; ch = src[si++]; }
    for (let k = 0; k < rl && di < expected; k++) out[di++] = ch;
  }
  return out;
}

function extract9000FromSFF(sffPath) {
  const out = { icon: null, portrait: null };
  if (!sffPath || !fs.existsSync(sffPath)) return out;
  const buf = fs.readFileSync(sffPath);
  if (buf.length < 32 || !buf.subarray(0, 11).toString('ascii').startsWith('ElecbyteSpr')) return out;
  const verHi = buf[15];
  if (verHi >= 2) {
    const spOff = buf.readUInt32LE(36), spTot = buf.readUInt32LE(40);
    const pOff = buf.readUInt32LE(44), pTot = buf.readUInt32LE(48);
    const lOff = buf.readUInt32LE(52), tOff = buf.readUInt32LE(60);
    const pals = [];
    for (let i = 0; i < pTot && pOff + (i + 1) * 16 <= buf.length; i++) {
      const o = pOff + i * 16;
      const link = buf.readUInt16LE(o + 6), dOff = buf.readUInt32LE(o + 8), dLen = buf.readUInt32LE(o + 12);
      pals.push(dLen === 0 && link < pals.length ? pals[link] : buf.subarray(lOff + dOff, lOff + dOff + dLen));
    }
    for (let i = 0; i < spTot && spOff + (i + 1) * 28 <= buf.length; i++) {
      const o = spOff + i * 28;
      const grp = buf.readUInt16LE(o), img = buf.readUInt16LE(o + 2);
      if (grp !== 9000 || (img !== 0 && img !== 1)) continue;
      const w = buf.readUInt16LE(o + 4), h = buf.readUInt16LE(o + 6);
      const fmt = buf[o + 14], dOff = buf.readUInt32LE(o + 16), dLen = buf.readUInt32LE(o + 20);
      const palIdx = buf.readUInt16LE(o + 24), flags = buf.readUInt16LE(o + 26);
      if (dLen === 0 || w === 0 || h === 0) continue;
      const base = (flags & 1) ? tOff : lOff;
      const raw = buf.subarray(base + dOff, base + dOff + dLen);
      const pal = pals[palIdx] || pals[0];
      let decoded = null;
      try {
        if (fmt === 10 || fmt === 11 || fmt === 12) decoded = decodePNG(raw.subarray(4), fmt === 10 ? pal : null);
        else if (fmt === 2 && pal) {
          const px = decodeRLE8(raw.subarray(4), w * h);
          const rgba = Buffer.alloc(w * h * 4);
          for (let j = 0; j < w * h; j++) {
            const idx = px[j]; if (idx === 0) continue;
            rgba[j * 4] = pal[idx * 4]; rgba[j * 4 + 1] = pal[idx * 4 + 1]; rgba[j * 4 + 2] = pal[idx * 4 + 2]; rgba[j * 4 + 3] = 255;
          }
          decoded = { width: w, height: h, rgba };
        }
      } catch { decoded = null; }
      if (decoded) {
        if (img === 0 && !out.icon) out.icon = decoded;
        if (img === 1 && !out.portrait) out.portrait = decoded;
      }
    }
    return out;
  }

  // SFF v1
  const total = buf.readUInt32LE(20);
  let off = buf.readUInt32LE(24);
  for (let i = 0; i < total && off > 0 && off + 32 <= buf.length; i++) {
    const nextOff = buf.readUInt32LE(off);
    const len = buf.readUInt32LE(off + 4);
    const grp = buf.readUInt16LE(off + 12);
    const img = buf.readUInt16LE(off + 14);
    if (grp === 9000 && (img === 0 || img === 1) && len > 128 && off + 32 + len <= buf.length) {
      const dec = decodePCXSimple(buf.subarray(off + 32, off + 32 + len));
      if (dec) {
        if (img === 0 && !out.icon) out.icon = dec;
        if (img === 1 && !out.portrait) out.portrait = dec;
      }
    }
    if (out.icon && out.portrait) break;
    if (nextOff <= off) break;
    off = nextOff;
  }
  return out;
}

function findSffForFolder(folderName, defFile) {
  const dir = path.join(EXTRACT_ROOT, folderName);
  if (!fs.existsSync(dir)) return null;
  let foundDef = null;
  const walk = (d, dep = 0) => {
    if (dep > 4 || foundDef) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, dep + 1);
      else if (defFile && e.name.toLowerCase() === defFile.toLowerCase()) { foundDef = p; return; }
    }
  };
  walk(dir);
  if (foundDef) {
    const txt = fs.readFileSync(foundDef, 'latin1');
    const m = txt.match(/^\s*sprite\s*=\s*([^\r\n;]+)/im);
    if (m) {
      const rel = m[1].trim().replace(/^"|"$/g, '').replace(/\\/g, '/');
      const cand = path.join(path.dirname(foundDef), rel);
      if (fs.existsSync(cand)) return cand;
      // CI fallback
      const parts = rel.split('/');
      let cur = path.dirname(foundDef);
      for (const part of parts) {
        if (!part || part === '.') continue;
        const ents = fs.readdirSync(cur);
        const h = ents.find((x) => x.toLowerCase() === part.toLowerCase());
        if (!h) { cur = null; break; }
        cur = path.join(cur, h);
      }
      if (cur && fs.existsSync(cur)) return cur;
    }
  }
  // Fallback first .sff
  let firstSff = null;
  const ws = (d, dep = 0) => {
    if (dep > 4 || firstSff) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) ws(p, dep + 1);
      else if (e.name.toLowerCase().endsWith('.sff')) { firstSff = p; return; }
    }
  };
  ws(dir);
  return firstSff;
}

// 统一归类到用户要求的 7 大分类：全部 / 街霸 / 拳皇 / 侍魂 / 漫威 / 原创 / 其他
function classifyCategory(id, displayName = '', series = '', gameTag = '') {
  const s = `${id} ${displayName} ${series} ${gameTag}`.toLowerCase();
  if (/wolverine|spiderman|hulk|ironman|captainamerica|drdoom|magneto|venom|thanos|storm|rogue|colossus|iceman|blackheart|omega_red|silversamurai|cable|cyclops|gambit|abyss|amingo|anakaris|lilith|mvc2/.test(s)) {
    return 'marvel'; // 漫威 / MvC2
  }
  if (/haohmaru|ukyo|miduki|samsho|侍魂/.test(s)) {
    return 'samsho'; // 侍魂
  }
  if (/athena|benimaru|chang|foxy|griffon|hinako|kula|mai|king|vice|kasumi|grant|marco|lynn|yuka|terry|geese|krauser|bigbear|tung|ryo|rugal|kof|snk|cvsgeese|cvsrugal|cvsg_rugal|cvsking|cvsathena|cvsbenimaru|cvskim|cvshotaru|cvshibiki/.test(s)) {
    return 'kof'; // 拳皇 / SNK
  }
  if (/sf6_|ssf2|sf2|sf_|ryu|ken|chun|guile|cammy|feilong|zangief|dhalsim|blanka|sagat|vega|bison|balrog|honda|deejay|thawk|gouki|akuma|juni|dan|karin|sakura|charlie|ingrid|cvssieger|cvsgen|cvsguy|cvsjill|街霸/.test(s)) {
    return 'streetfighter'; // 街霸
  }
  if (/leo|raph|don|mikey|casey|shredder|hothead|splinter|tmnt|rahzar|slash|激龟/.test(s)) {
    return 'original'; // 激龟原创主线
  }
  return 'other'; // 龙珠/乱马/其他
}

const BASIC_SLOTS = ['idle', 'walk', 'jump', 'crouch', 'punch_far', 'punch_close', 'kick_far', 'kick_close', 'hit', 'block', 'down'];

function checkLegacyTagMap(manifestFighter) {
  const tags = new Set((manifestFighter.tags || []).map((t) => t.name.toLowerCase()));
  const fdPath = path.join(LEGACY_SPRITES_ROOT, `${manifestFighter.key}.framedata.json`);
  if (fs.existsSync(fdPath)) {
    try {
      const fd = JSON.parse(fs.readFileSync(fdPath, 'utf8'));
      for (const k of Object.keys(fd.actions || {})) tags.add(k.toLowerCase());
    } catch { /* ignore */ }
  }
  return tags;
}

function getIdleFrameRect(atlasJson, fdActions, manifestFighter = null) {
  let idleIdx = fdActions?.idle?.[0]?.frame;
  if (idleIdx === undefined && manifestFighter?.tags) {
    const idleTag = manifestFighter.tags.find((t) => /^(idle|stand|standing)$/i.test(t.name.trim()));
    if (idleTag) idleIdx = idleTag.from;
  }
  if (idleIdx === undefined) {
    const ft = atlasJson.meta?.frameTags?.find((t) => /^(idle|stand|standing)$/i.test(t.name.trim()));
    if (ft) idleIdx = ft.from;
  }
  if (idleIdx === undefined) idleIdx = 0;
  const fr = atlasJson.frames?.find((f) => String(f.filename) === String(idleIdx)) || atlasJson.frames?.[idleIdx] || atlasJson.frames?.[0];
  return fr?.frame || null;
}

function checkAnchorDrift(actions) {
  const diffs = [];
  for (const slot of ['idle', 'walk', 'punch_far', 'kick_far']) {
    const list = actions?.[slot];
    if (!list || list.length === 0) continue;
    for (const f of list) {
      if (f.dy && Math.abs(f.dy) > 12) diffs.push(`${slot}(dy=${f.dy})`);
    }
  }
  return diffs;
}

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const legacyManifest = fs.existsSync(LEGACY_MANIFEST) ? JSON.parse(fs.readFileSync(LEGACY_MANIFEST, 'utf8')) : { fighters: [] };
  const legacyMap = new Map(legacyManifest.fighters.map((f) => [f.key, f]));
  const legacyVoices = fs.existsSync(LEGACY_VOICES_MANIFEST) ? JSON.parse(fs.readFileSync(LEGACY_VOICES_MANIFEST, 'utf8')) : { fighters: {}, aliases: {} };

  // 建立 extracted 文件夹反向映射 (outId -> folderName)
  const extDirs = fs.existsSync(EXTRACT_ROOT)
    ? fs.readdirSync(EXTRACT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const folderById = new Map();
  for (const fn of extDirs) {
    const id = fn.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    folderById.set(id, fn);
  }

  let fixedIcons = 0, fixedPortraits = 0;
  const auditRows = [];

  for (const entry of roster.fighters) {
    const cat = classifyCategory(entry.id, entry.displayName, entry.series, entry.gameTag);
    entry.category = cat;

    if (entry.source === 'mugen_v2') {
      const fDir = path.join(FIGHTERS_ROOT, entry.id);
      const metaPath = path.join(fDir, 'meta.json');
      if (!fs.existsSync(metaPath)) continue;
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const spJson = JSON.parse(fs.readFileSync(path.join(fDir, 'sprites.json'), 'utf8'));
      const spPng = decodePNG(fs.readFileSync(path.join(fDir, 'sprites.png')));
      const idleRect = spPng ? getIdleFrameRect(spJson, meta.framedata?.actions) : null;

      // 提取原版 9000,0 和 9000,1
      const folder = folderById.get(entry.id) || folderById.get(entry.id.replace(/^m2_/, ''));
      const sffPath = folder ? findSffForFolder(folder, meta.defFile) : null;
      const sff9000 = sffPath ? extract9000FromSFF(sffPath) : { icon: null, portrait: null };

      // ---- 1. 确保 icon.png (64x64) 绝对可用且清晰 ----
      const iconPath = path.join(fDir, 'icon.png');
      let iconSource = 'none';
      const v0 = analyzeImage(sff9000.icon);
      const v1 = analyzeImage(sff9000.portrait);
      if (v0.valid) {
        const fitted = fitToBoxNearest(sff9000.icon, 64, 64, null, null);
        fs.writeFileSync(iconPath, encodePNGOptimal(64, 64, fitted.rgba));
        iconSource = 'sff_9000_0';
      } else if (v1.valid) {
        const headP = cropRGBA(sff9000.portrait, 0, 0, sff9000.portrait.width, Math.min(sff9000.portrait.height, Math.round(sff9000.portrait.width * 1.05)));
        const fitted = fitToBoxNearest(headP, 64, 64, [20, 30, 58], null);
        fs.writeFileSync(iconPath, encodePNGOptimal(64, 64, fitted.rgba));
        iconSource = 'sff_9000_1_crop';
        fixedIcons++;
      } else if (spPng && idleRect) {
        const cropped = makeHeadCropFromIdleFrame(spPng, idleRect, 'icon', meta.color || 0x38bdf8);
        fs.writeFileSync(iconPath, encodePNGOptimal(64, 64, cropped.rgba));
        iconSource = 'idle_crop';
        fixedIcons++;
      }

      // ---- 2. 确保 portrait.png (120x140) 绝对可用且清晰 ----
      const portPath = path.join(fDir, 'portrait.png');
      let portraitSource = 'none';
      const existingPort = fs.existsSync(portPath) ? decodePNG(fs.readFileSync(portPath)) : null;
      const vEx = analyzeImage(existingPort);
      if (v1.valid && sff9000.portrait.width >= 44 && sff9000.portrait.height >= 44) {
        const fitted = fitToBoxNearest(sff9000.portrait, 120, 140, null, null);
        fs.writeFileSync(portPath, encodePNGOptimal(120, 140, fitted.rgba));
        portraitSource = 'sff_9000_1';
      } else if (vEx.valid && existingPort.width >= 44 && existingPort.height >= 44) {
        portraitSource = 'existing_9000';
      } else if (v0.valid && sff9000.icon.width >= 20) {
        const fitted = fitToBoxNearest(sff9000.icon, 120, 140, [20, 30, 58], [96, 165, 250]);
        fs.writeFileSync(portPath, encodePNGOptimal(120, 140, fitted.rgba));
        portraitSource = 'sff_9000_0_upscale';
        fixedPortraits++;
      } else if (spPng && idleRect) {
        const cropped = makeHeadCropFromIdleFrame(spPng, idleRect, 'portrait', meta.color || 0x38bdf8);
        fs.writeFileSync(portPath, encodePNGOptimal(120, 140, cropped.rgba));
        portraitSource = 'idle_crop';
        fixedPortraits++;
      }

      meta.hasIcon = iconSource !== 'none';
      meta.iconSource = iconSource;
      meta.hasPortrait = portraitSource !== 'none';
      meta.portraitSource = portraitSource;
      fs.writeFileSync(metaPath, JSON.stringify(meta));

      entry.icon = meta.hasIcon ? `assets/fighters/${entry.id}/icon.png` : null;
      entry.portrait = meta.hasPortrait ? `assets/fighters/${entry.id}/portrait.png` : null;
      entry.iconSource = iconSource;
      entry.portraitSource = portraitSource;

      // ---- 3. 全量体检 ----
      const acts = meta.framedata?.actions || {};
      const missingBasic = BASIC_SLOTS.filter((s) => !acts[s] || acts[s].length === 0);
      const specialsPresent = ['special_1', 'special_2'].filter((s) => acts[s] && acts[s].length > 0);
      const hasSuperAnim = Boolean(acts.super && acts.super.length > 0);
      let fxAnims = null;
      if (meta.hasFx && fs.existsSync(path.join(fDir, 'fx.json'))) {
        try { fxAnims = JSON.parse(fs.readFileSync(path.join(fDir, 'fx.json'), 'utf8')).fxAnims; } catch { /* ignore */ }
      }
      const sp1Fx = Boolean(fxAnims?.special_1?.proj || fxAnims?.special_1?.explods?.length);
      const sp2Fx = Boolean(fxAnims?.special_2?.proj || fxAnims?.special_2?.explods?.length);
      const supFx = Boolean(fxAnims?.super?.proj || fxAnims?.super?.explods?.length);
      const allFrames = Object.values(acts).flat();
      const clsn1Cnt = allFrames.filter((f) => f.clsn1?.length > 0).length;
      const clsn2Cnt = allFrames.filter((f) => f.clsn2?.length > 0).length;
      const anchorDrifts = checkAnchorDrift(acts);
      const scaleWarn = meta.renderScale < 0.45 || meta.renderScale > 1.45;
      const cmdCount = (meta.commands || []).length;

      auditRows.push({
        id: entry.id,
        name: meta.displayName,
        source: 'mugen_v2',
        category: cat,
        iconSource,
        portraitSource,
        missingBasic,
        specialsCount: specialsPresent.length,
        sp1Fx, sp2Fx,
        hasSuperAnim,
        supFx,
        cmdCount,
        audioCount: Object.keys(meta.audio || {}).length,
        frameCount: meta.frameCount,
        clsn1Cnt, clsn2Cnt,
        renderScale: meta.renderScale,
        scaleWarn,
        anchorDrifts,
      });
    } else {
      // Legacy fighter
      const mf = legacyMap.get(entry.id) || entry.manifest;
      if (!mf) continue;
      const pPath = path.join(LEGACY_PORTRAITS_ROOT, `${entry.id}.png`);
      const iPath = path.join(LEGACY_PORTRAITS_ROOT, `${entry.id}_icon.png`);
      const spJsonPath = path.join(LEGACY_SPRITES_ROOT, `${entry.id}.json`);
      const spPngPath = path.join(LEGACY_SPRITES_ROOT, `${entry.id}.png`);
      const fdPath = path.join(LEGACY_SPRITES_ROOT, `${entry.id}.framedata.json`);
      const fxPath = path.join(LEGACY_SPRITES_ROOT, `${entry.id}_fx.json`);

      let spJson = null, spPng = null, fd = null, fxData = null;
      if (fs.existsSync(spJsonPath)) try { spJson = JSON.parse(fs.readFileSync(spJsonPath, 'utf8')); } catch {}
      if (fs.existsSync(spPngPath)) try { spPng = decodePNG(fs.readFileSync(spPngPath)); } catch {}
      if (fs.existsSync(fdPath)) try { fd = JSON.parse(fs.readFileSync(fdPath, 'utf8')); } catch {}
      if (fs.existsSync(fxPath)) try { fxData = JSON.parse(fs.readFileSync(fxPath, 'utf8')); } catch {}

      const idleRect = spJson ? getIdleFrameRect(spJson, fd?.actions, mf) : null;
      const exPort = fs.existsSync(pPath) ? decodePNG(fs.readFileSync(pPath)) : null;
      const vEx = analyzeImage(exPort);
      // Force re-crop for the 17 legacy fighters that originally had NO portrait (or idle_crop), so exact idle tag frame is used!
      const FORCE_RECROP_LEGACY = new Set(['chunli','janifer','jean','marry','niny','ramma','sf_guile','sf_viga','sugico','tmnt3_don','tmnt3_leo','tmnt3_mikey','tmnt3_rahzar','tmnt3_raph','tmnt3_slash','tmnt3_super_shredder','vivian']);

      let portraitSource = 'none';
      let iconSource = 'none';
      if (vEx.valid && !FORCE_RECROP_LEGACY.has(entry.id)) {
        portraitSource = 'legacy_portrait';
        if (!fs.existsSync(iPath)) {
          const fitted = fitToBoxNearest(exPort, 64, 64, [20, 30, 58], null);
          fs.writeFileSync(iPath, encodePNGOptimal(64, 64, fitted.rgba));
          fixedIcons++;
        }
        iconSource = 'legacy_icon';
      } else if (spPng && idleRect) {
        // 自动从精确 Idle 标签帧头部截取高清头像 + 立绘！
        const ic = makeHeadCropFromIdleFrame(spPng, idleRect, 'icon', 0x38bdf8);
        const pt = makeHeadCropFromIdleFrame(spPng, idleRect, 'portrait', 0x38bdf8);
        fs.writeFileSync(iPath, encodePNGOptimal(64, 64, ic.rgba));
        fs.writeFileSync(pPath, encodePNGOptimal(120, 140, pt.rgba));
        iconSource = 'idle_crop';
        portraitSource = 'idle_crop';
        fixedIcons++;
        fixedPortraits++;
      }

      entry.icon = iconSource !== 'none' ? `assets/portraits/${entry.id}_icon.png` : null;
      entry.portrait = portraitSource !== 'none' ? `assets/portraits/${entry.id}.png` : null;
      entry.iconSource = iconSource;
      entry.portraitSource = portraitSource;
      if (entry.manifest) entry.manifest.hasPortrait = portraitSource !== 'none';

      const tags = checkLegacyTagMap(mf);
      const missingBasic = BASIC_SLOTS.filter((s) => !tags.has(s) && !(s === 'down' && tags.has('lose')));
      const specialsPresent = ['special_1', 'special_2'].filter((s) => tags.has(s));
      const hasSuperAnim = tags.has('super');
      const sp1Fx = Boolean(fxData?.fxAnims?.special_1?.proj || fxData?.fxAnims?.special_1?.explods?.length);
      const sp2Fx = Boolean(fxData?.fxAnims?.special_2?.proj || fxData?.fxAnims?.special_2?.explods?.length);
      const supFx = Boolean(fxData?.fxAnims?.super?.proj || fxData?.fxAnims?.super?.explods?.length);
      const alias = legacyVoices.aliases?.[entry.id];
      const vSlots = legacyVoices.fighters?.[entry.id] || (alias ? legacyVoices.fighters?.[alias] : null) || {};
      const allFrames = fd ? Object.values(fd.actions || {}).flat() : [];
      const clsn1Cnt = allFrames.filter((f) => f.clsn1?.length > 0).length;
      const clsn2Cnt = allFrames.filter((f) => f.clsn2?.length > 0).length;
      const anchorDrifts = fd ? checkAnchorDrift(fd.actions) : [];
      const rawH = mf.avgBodyH >= 18 ? mf.avgBodyH : Math.max(36, mf.height * 0.72);
      const estScale = Number((72 / rawH).toFixed(2));

      auditRows.push({
        id: entry.id,
        name: entry.displayName || entry.id,
        source: 'legacy',
        category: cat,
        iconSource,
        portraitSource,
        missingBasic,
        specialsCount: specialsPresent.length,
        sp1Fx, sp2Fx,
        hasSuperAnim,
        supFx,
        cmdCount: -1,
        audioCount: Object.keys(vSlots).length,
        frameCount: mf.frameCount,
        clsn1Cnt, clsn2Cnt,
        renderScale: estScale,
        scaleWarn: estScale < 0.45 || estScale > 1.45,
        anchorDrifts,
      });
    }
  }

  fs.writeFileSync(ROSTER_PATH, JSON.stringify(roster, null, 2));

  // ==================== 生成 AUDIT_REPORT.md ====================
  const total = auditRows.length;
  const noIcon = auditRows.filter((r) => r.iconSource === 'none');
  const noPort = auditRows.filter((r) => r.portraitSource === 'none');
  const cropIcon = auditRows.filter((r) => r.iconSource === 'idle_crop');
  const missBasic = auditRows.filter((r) => r.missingBasic.length > 0);
  const noSupFx = auditRows.filter((r) => !r.supFx);
  const lowAudio = auditRows.filter((r) => r.audioCount === 0);
  const scaleWarns = auditRows.filter((r) => r.scaleWarn);
  const lowCmds = auditRows.filter((r) => r.source === 'mugen_v2' && r.cmdCount < 2);
  const marvel = auditRows.filter((r) => r.category === 'marvel');
  const catCounts = {};
  for (const r of auditRows) catCounts[r.category] = (catCounts[r.category] || 0) + 1;

  const lines = [
    '# 全角色体检报告 (AUDIT_REPORT.md)',
    '',
    `> 生成时间: ${new Date().toISOString()}  |  覆盖角色总数: **${total}** (老角色 ${roster.legacyCount} + 新 MUGEN ${roster.mugenV2Count})`,
    '',
    '## 一、全局健康总览',
    '',
    '| 指标 | 数量 | 说明 |',
    '|---|---:|---|',
    `| 头像 ` + '`icon.png`' + ` 缺失 | **${noIcon.length}** | 修复后覆盖率 **${(((total - noIcon.length) / total) * 100).toFixed(1)}%** (本次自动从 Idle 截取补齐 **${fixedIcons}** 张) |`,
    `| 立绘 ` + '`portrait.png`' + ` 缺失 | **${noPort.length}** | 修复后覆盖率 **${(((total - noPort.length) / total) * 100).toFixed(1)}%** (本次补齐 **${fixedPortraits}** 张) |`,
    `| 由 Idle 自动生成的头像 | ${cropIcon.length} | 原包缺失/损坏 9000,0/1，已自动锐化截取头部+统一街机底框 |`,
    `| 基础动作不全 (缺任一槽) | **${missBasic.length}** | 含部分极简复古角色 (如 karateka/jaga) 或无 run/block tag 的老角色 |`,
    `| 缺少独立超必杀 FX (` + '`fxAnims.super`' + `) | **${noSupFx.length}** | 这些角色目前释放超杀会回退到通用/模板技能特效（**第 2 阶段重点修复!**） |`,
    `| MUGEN 出招表解析不足 (<2条) | **${lowCmds.length}** | 多为 .cmd 写法非标或日文编码，需补强 .cmd 映射 |`,
    `| 语音/音效缺失 (0条) | **${lowAudio.length}** | 当前依靠合成音色兜底 |`,
    `| ` + '`renderScale`' + ` 偏离预警 (<0.45 或 >1.45) | **${scaleWarns.length}** | 需复核体型缩放 |`,
    '',
    '### 分类分布',
    '',
    `- 街霸 (` + '`streetfighter`' + `): **${catCounts.streetfighter || 0}**`,
    `- 拳皇/SNK (` + '`kof`' + `): **${catCounts.kof || 0}**`,
    `- 漫威/MvC2 (` + '`marvel`' + `): **${catCounts.marvel || 0}**`,
    `- 侍魂 (` + '`samsho`' + `): **${catCounts.samsho || 0}**`,
    `- 激龟原创 (` + '`original`' + `): **${catCounts.original || 0}**`,
    `- 其他 (` + '`other`' + `): **${catCounts.other || 0}**`,
    '',
    '## 二、漫威系 (MvC2 / Marvel) 专项深度排查',
    '',
    `共 **${marvel.length}** 名漫威系角色：`,
    '',
    '| ID | 名称 | 头像源 | 缺基础动作 | 必杀(1/2)FX | 超杀FX | CMD指令 | 语音数 | 帧数 | Clsn1/Clsn2 | 缩放 |',
    '|---|---|---|---|---|---|---:|---:|---:|---|---:|',
  ];

  for (const r of marvel) {
    lines.push(
      `| \`${r.id}\` | ${r.name} | ${r.iconSource} | ${r.missingBasic.length ? r.missingBasic.join(',') : '齐全'} | ${r.sp1Fx ? 'Y' : '-'}/${r.sp2Fx ? 'Y' : '-'} | ${r.supFx ? 'Y' : '❌'} | ${r.cmdCount} | ${r.audioCount}/9 | ${r.frameCount} | ${r.clsn1Cnt}/${r.clsn2Cnt} | ${r.renderScale} |`
    );
  }

  lines.push(
    '',
    '## 三、重点问题汇总',
    '',
    `### 3.1 缺失独立超必杀特效 (${noSupFx.length} 人)`,
    noSupFx.map((r) => `\`${r.id}\`(${r.category})`).join(' · ') || '无',
    '',
    `### 3.2 缩放异常预警 (${scaleWarns.length} 人)`,
    scaleWarns.map((r) => `\`${r.id}\`(scale=${r.renderScale}, frames=${r.frameCount})`).join(' · ') || '无',
    '',
    `### 3.3 基础动作缺失较多 (>=3项) 的角色`,
    auditRows.filter((r) => r.missingBasic.length >= 3).map((r) => `- \`${r.id}\` (${r.name}): 缺 ${r.missingBasic.join(', ')}`).join('\n') || '- 无',
    '',
    `### 3.4 MUGEN 新角色 .cmd 指令不足 (<2条, ${lowCmds.length} 人)`,
    lowCmds.map((r) => `\`${r.id}\`(${r.cmdCount})`).join(' · ') || '无',
    '',
    '## 四、全角色逐人明细表 (179 人)',
    '',
    '| ID | 名称 | 来源 | 分类 | 头像 | 立绘 | 缺基础动作 | 必杀FX(1/2) | 超杀FX | 音效 | 帧数 | 缩放 | 锚点异常 |',
    '|---|---|---|---|---|---|---|---|---|---:|---:|---:|---|',
  );

  for (const r of auditRows) {
    lines.push(
      `| \`${r.id}\` | ${r.name} | ${r.source === 'legacy' ? '老' : '新'} | ${r.category} | ${r.iconSource} | ${r.portraitSource} | ${r.missingBasic.length ? r.missingBasic.join(',') : '✓'} | ${r.sp1Fx ? 'Y' : '-'}/${r.sp2Fx ? 'Y' : '-'} | ${r.supFx ? 'Y' : '❌'} | ${r.audioCount} | ${r.frameCount} | ${r.renderScale}${r.scaleWarn ? '⚠' : ''} | ${r.anchorDrifts.length ? r.anchorDrifts.slice(0, 2).join(',') : '✓'} |`
    );
  }

  fs.writeFileSync(REPORT_PATH, lines.join('\n'), 'utf8');
  console.log(`\n✅ PORTRAITS & ICONS FIXED: icons+${fixedIcons}, portraits+${fixedPortraits}`);
  console.log(`✅ COVERAGE: icons=${total - noIcon.length}/${total}, portraits=${total - noPort.length}/${total}`);
  console.log(`✅ AUDIT_REPORT.md generated: ${total} fighters | marvel=${marvel.length} | noSupFx=${noSupFx.length} | missBasic=${missBasic.length} | lowCmds=${lowCmds.length} | scaleWarns=${scaleWarns.length}`);
}

main();
