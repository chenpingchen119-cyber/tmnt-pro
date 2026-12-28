#!/usr/bin/env node
/**
 * M.U.G.E.N 全量可断点续跑批量提取器 (v4 — 纯 Node.js 零外部依赖)
 *
 * 支持特性：
 *   - SFF v1 (ElecbyteSpr 1.0.1.0) + SFF v2 (2.0.0.0 / 2.0.1.0: Raw / RLE8 / RLE5 / LZ5 / PNG8 / PNG24 / PNG32)
 *   - 无损 8-bit 索引 PNG 编码 (PLTE + tRNS，体积锐减 60~80%，像素零失真！超过 256 色自动回退 32-bit RGBA PNG)
 *   - 严格还原原版 .act 调色板（立绘 9000,1 与 FX 特效保留自身原始色板）
 *   - 严格解析 .air 真实 Ticks (60Hz)、Axis X/Y 脚底基准 (0.5, 1.0) 及 Clsn1/Clsn2 判定框（含 Default 与逐帧覆盖）
 *   - 严格解析 .snd 角色语音/受击/KO/技能音效（压缩为轻量 12kHz 8-bit mono WAV）
 *   - 严格解析 .def / .cmd / .cns（血量、移速、重力、出招表、飞行道具速度偏移、伤害硬直、攻击高度 H/L/A）
 *   - 按真实像素比例校准 renderScale（大块头更高、矮小更矮），并严格等比缩放 Clsn1/Clsn2/Pushbox
 *   - 支持断点续跑 (--only a,b / --limit 5 / --force / --rebuild-roster)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const EXTRACT_ROOT = path.join(ROOT, 'raw_zip', '_extracted');
const OUT_ROOT = path.join(ROOT, 'public', 'assets', 'fighters');
const ROSTER_PATH = path.join(OUT_ROOT, 'roster.json');
const FAILED_LOG = path.join(ROOT, 'raw_zip', 'failed.log');
const LEGACY_MANIFEST = path.join(ROOT, 'public', 'assets', 'game_sprites', 'manifest.json');
const TARGET_SR = 12000;

const DEFAULT_ACTION_MAP = {
  idle: [0],
  walk: [20],
  walk_back: [21, 20],
  run: [100, 20],
  crouch: [11, 10],
  jump: [41, 42, 40],
  block: [120, 130, 140, 150],
  crouch_block: [131, 151, 121],
  punch_far: [200, 210, 220],
  punch_close: [210, 220, 205, 200],
  kick_far: [230, 240, 250],
  kick_close: [240, 250, 235, 230],
  crouch_punch: [400, 410, 420],
  crouch_kick: [430, 440, 450],
  jump_atk: [600, 630, 640, 610],
  throw: [800, 810, 820],
  special_1: [1000, 1010, 1020, 1050],
  special_2: [1100, 1200, 1050, 1020, 1000],
  super: [3000, 3050, 3100, 3010, 3200, 3300, 2000, 1000],
  hit: [5000, 5010, 5020],
  dizzy: [5300, 5000],
  down: [5050, 5070, 5100, 5110],
  getup: [5120],
  win: [181, 180, 182],
  lose: [5150, 5110],
};

const SLOT_MAX_SEC = {
  punch: 0.45,
  kick: 0.50,
  hurt: 0.55,
  special_1: 1.05,
  special_2: 1.15,
  super: 1.65,
  intro: 1.85,
  win: 1.85,
  ko: 1.35,
};

// ==================== 工具函数：大小写不敏感路径查找 ====================
function resolveCI(base, rel) {
  if (!rel) return null;
  const clean = rel.trim().replace(/^"|"$/g, '').replace(/\\/g, '/').replace(/^\.\//, '');
  const direct = path.join(base, clean);
  if (fs.existsSync(direct)) return direct;
  const parts = clean.split('/').filter(Boolean);
  let cur = base;
  for (const part of parts) {
    let ents;
    try { ents = fs.readdirSync(cur); } catch { return null; }
    const hit = ents.find((x) => x.toLowerCase() === part.toLowerCase());
    if (!hit) return null;
    cur = path.join(cur, hit);
  }
  return fs.existsSync(cur) ? cur : null;
}

function readTextSafe(filePath) {
  const buf = fs.readFileSync(filePath);
  // UTF-8 BOM
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  return buf.toString('latin1');
}

function readTextSmart(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  const u8 = buf.toString('utf8');
  if (!u8.includes('\uFFFD')) return u8;
  return buf.toString('latin1');
}

function appendFail(msg) {
  try {
    fs.appendFileSync(FAILED_LOG, `${msg}\n`, 'utf8');
  } catch { /* ignore */ }
}

function listFiles(dir, extRe, skipRe = null, maxDepth = 4) {
  const out = [];
  function walk(d, dep) {
    if (dep > maxDepth) return;
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const ent of ents) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p, dep + 1);
      else if (extRe.test(ent.name) && (!skipRe || !skipRe.test(ent.name))) out.push(p);
    }
  }
  walk(dir, 0);
  return out;
}

// ==================== CRC32 + 无损 PNG 编码（自动 8-bit 索引化） ====================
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
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNGOptimal(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const totalPx = width * height;

  // 尝试无损 8-bit Indexed PNG (color type 3 + PLTE + tRNS) —— 对 MUGEN 256 色精灵压缩比极其恐怖且 100% 无损！
  const colorMap = new Map();
  const palette = []; // [r,g,b,a]
  let indexedOk = true;
  let hasTrans = false;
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
    // 把透明色放前面让 tRNS 尽量短
    if (hasTrans) {
      const sorted = [...palette].sort((a, b) => a[3] - b[3]);
      const remap = new Uint8Array(palette.length);
      for (let oldI = 0; oldI < palette.length; oldI++) {
        const c = palette[oldI];
        const newI = sorted.findIndex((s) => s[0] === c[0] && s[1] === c[1] && s[2] === c[2] && s[3] === c[3]);
        remap[oldI] = newI;
      }
      for (let i = 0; i < totalPx; i++) indices[i] = remap[indices[i]];
      palette.length = 0;
      palette.push(...sorted);
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 3; // indexed color

    const plte = Buffer.alloc(palette.length * 3);
    for (let i = 0; i < palette.length; i++) {
      plte[i * 3] = palette[i][0];
      plte[i * 3 + 1] = palette[i][1];
      plte[i * 3 + 2] = palette[i][2];
    }
    const chunks = [sig, pngChunk('IHDR', ihdr), pngChunk('PLTE', plte)];

    let lastAlphaIdx = -1;
    for (let i = 0; i < palette.length; i++) if (palette[i][3] < 255) lastAlphaIdx = i;
    if (lastAlphaIdx >= 0) {
      const trns = Buffer.alloc(lastAlphaIdx + 1);
      for (let i = 0; i <= lastAlphaIdx; i++) trns[i] = palette[i][3];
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

  // 回退 32-bit RGBA PNG (color type 6) + Sub 滤波
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 1; // Sub filter
    const srcOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const cur = rgba[srcOff + x];
      const left = x >= 4 ? rgba[srcOff + x - 4] : 0;
      raw[rowOff + 1 + x] = (cur - left) & 0xff;
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ==================== 简易 PNG 解码器（供 SFF v2 PNG8/24/32 使用） ====================
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePNG(buf, overridePalRGBA = null) {
  if (buf.length < 24 || buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) {
    throw new Error('Invalid PNG');
  }
  let pos = 8;
  let width = 0, height = 0, bitDepth = 8, colorType = 6;
  let plte = null, trns = null;
  const idatParts = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
  }
  if (width <= 0 || height <= 0 || bitDepth !== 8) {
    throw new Error(`Unsupported PNG: ${width}x${height} bpp=${bitDepth} ct=${colorType}`);
  }
  const ch = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * ch;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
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
      let out = val;
      if (f === 1) out = val + left;
      else if (f === 2) out = val + up;
      else if (f === 3) out = val + ((left + up) >> 1);
      else if (f === 4) out = val + paethPredictor(left, up, ul);
      raw[dst + x] = out & 0xff;
    }
  }

  const rgba = Buffer.alloc(width * height * 4);
  const rgbaOwn = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 3) {
      const idx = raw[i];
      if (idx === 0) continue; // MUGEN index 0 = transparent
      if (overridePalRGBA && idx * 4 + 3 < overridePalRGBA.length) {
        rgba[o] = overridePalRGBA[idx * 4];
        rgba[o + 1] = overridePalRGBA[idx * 4 + 1];
        rgba[o + 2] = overridePalRGBA[idx * 4 + 2];
        rgba[o + 3] = 255;
      } else if (plte && idx * 3 + 2 < plte.length) {
        rgba[o] = plte[idx * 3];
        rgba[o + 1] = plte[idx * 3 + 1];
        rgba[o + 2] = plte[idx * 3 + 2];
        rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
      if (plte && idx * 3 + 2 < plte.length) {
        rgbaOwn[o] = plte[idx * 3];
        rgbaOwn[o + 1] = plte[idx * 3 + 1];
        rgbaOwn[o + 2] = plte[idx * 3 + 2];
        rgbaOwn[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else {
        rgba.copy(rgbaOwn, o, o, o + 4);
      }
    } else if (colorType === 6) {
      rgba[o] = raw[o]; rgba[o + 1] = raw[o + 1]; rgba[o + 2] = raw[o + 2]; rgba[o + 3] = raw[o + 3];
      rgbaOwn[o] = raw[o]; rgbaOwn[o + 1] = raw[o + 1]; rgbaOwn[o + 2] = raw[o + 2]; rgbaOwn[o + 3] = raw[o + 3];
    } else if (colorType === 2) {
      rgba[o] = raw[i * 3]; rgba[o + 1] = raw[i * 3 + 1]; rgba[o + 2] = raw[i * 3 + 2]; rgba[o + 3] = 255;
      rgbaOwn[o] = rgba[o]; rgbaOwn[o + 1] = rgba[o + 1]; rgbaOwn[o + 2] = rgba[o + 2]; rgbaOwn[o + 3] = 255;
    } else if (colorType === 4) {
      const v = raw[i * 2], a = raw[i * 2 + 1];
      rgba[o] = v; rgba[o + 1] = v; rgba[o + 2] = v; rgba[o + 3] = a;
      rgbaOwn[o] = v; rgbaOwn[o + 1] = v; rgbaOwn[o + 2] = v; rgbaOwn[o + 3] = a;
    } else {
      const v = raw[i];
      rgba[o] = v; rgba[o + 1] = v; rgba[o + 2] = v; rgba[o + 3] = 255;
      rgbaOwn[o] = v; rgbaOwn[o + 1] = v; rgbaOwn[o + 2] = v; rgbaOwn[o + 3] = 255;
    }
  }
  return { width, height, rgba, rgbaOwn };
}

// ==================== 像素等比缩放（锐利最近邻 or 区域平均） ====================
function resizeRGBA(srcRGBA, sw, sh, dw, dh, nearest = false) {
  if (dw === sw && dh === sh) return srcRGBA;
  const out = Buffer.alloc(dw * dh * 4);
  const scaleX = sw / dw;
  const scaleY = sh / dh;
  if (nearest) {
    for (let y = 0; y < dh; y++) {
      const sy = Math.min(sh - 1, Math.floor(y * scaleY));
      for (let x = 0; x < dw; x++) {
        const sx = Math.min(sw - 1, Math.floor(x * scaleX));
        const so = (sy * sw + sx) * 4;
        const doff = (y * dw + x) * 4;
        out[doff] = srcRGBA[so]; out[doff + 1] = srcRGBA[so + 1];
        out[doff + 2] = srcRGBA[so + 2]; out[doff + 3] = srcRGBA[so + 3];
      }
    }
    return out;
  }
  for (let y = 0; y < dh; y++) {
    const sy0 = Math.floor(y * scaleY);
    const sy1 = Math.min(sh, Math.max(sy0 + 1, Math.floor((y + 1) * scaleY)));
    for (let x = 0; x < dw; x++) {
      const sx0 = Math.floor(x * scaleX);
      const sx1 = Math.min(sw, Math.max(sx0 + 1, Math.floor((x + 1) * scaleX)));
      let r = 0, g = 0, b = 0, a = 0, cnt = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          const o = (sy * sw + sx) * 4;
          const pa = srcRGBA[o + 3];
          if (pa > 0) { r += srcRGBA[o] * pa; g += srcRGBA[o + 1] * pa; b += srcRGBA[o + 2] * pa; a += pa; }
          cnt++;
        }
      }
      const doff = (y * dw + x) * 4;
      if (a > 0) {
        out[doff] = Math.min(255, Math.round(r / a));
        out[doff + 1] = Math.min(255, Math.round(g / a));
        out[doff + 2] = Math.min(255, Math.round(b / a));
        out[doff + 3] = Math.min(255, Math.round(a / cnt));
      }
    }
  }
  return out;
}

// ==================== 黑底发光 FX 检测与软化 ====================
function detectBlackBgAdditive(rgba, w, h) {
  if (w < 4 || h < 4) return false;
  let opaqueCount = 0, nearBlackCount = 0, brightCount = 0, cornerBlack = 0;
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1]];
  for (const [cx, cy] of corners) {
    const o = (cy * w + cx) * 4;
    if (rgba[o + 3] > 200 && rgba[o] < 24 && rgba[o + 1] < 24 && rgba[o + 2] < 24) cornerBlack++;
  }
  for (let i = 0; i < w * h; i += 2) {
    const o = i * 4;
    if (rgba[o + 3] > 180) {
      opaqueCount++;
      const lum = rgba[o] + rgba[o + 1] + rgba[o + 2];
      if (lum < 48) nearBlackCount++;
      else if (lum > 420) brightCount++;
    }
  }
  if (opaqueCount === 0) return false;
  return (cornerBlack >= 3 && brightCount > 8) || (nearBlackCount / opaqueCount > 0.35 && brightCount > 12);
}

function softenForAdditive(rgba) {
  const out = Buffer.from(rgba);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; continue; }
    if (Math.max(out[i], out[i + 1], out[i + 2]) < 14) {
      out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 0;
    }
  }
  return out;
}

// ==================== 读取 .act 调色板（反序 255 -> 0） ====================
function loadActPalette(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const b = fs.readFileSync(filePath);
  if (b.length < 768) return null;
  const pal = Buffer.alloc(768);
  for (let i = 0; i < 256; i++) {
    const src = (255 - i) * 3;
    const dst = i * 3;
    pal[dst] = b[src];
    pal[dst + 1] = b[src + 1];
    pal[dst + 2] = b[src + 2];
  }
  return pal;
}

// ==================== PCX 256色解码器 ====================
function decodePCX(buf, fallbackPalette = null, overridePalette = null) {
  if (buf.length < 128 || buf[0] !== 0x0a) throw new Error('Invalid PCX header');
  const encoding = buf[2];
  const bpp = buf[3];
  const xMin = buf.readUInt16LE(4);
  const yMin = buf.readUInt16LE(6);
  const xMax = buf.readUInt16LE(8);
  const yMax = buf.readUInt16LE(10);
  const width = xMax - xMin + 1;
  const height = yMax - yMin + 1;
  const bytesPerLine = buf.readUInt16LE(66);
  if (bpp !== 8 || width <= 0 || height <= 0 || width > 2048 || height > 2048) {
    throw new Error(`Unsupported PCX: bpp=${bpp}, size=${width}x${height}`);
  }
  let embeddedPalette = null;
  let dataEnd = buf.length;
  if (buf.length >= 128 + 769 && buf[buf.length - 769] === 0x0c) {
    embeddedPalette = buf.subarray(buf.length - 768);
    dataEnd = buf.length - 769;
  }
  const palette = overridePalette || embeddedPalette || fallbackPalette || Buffer.alloc(768);
  const pixels = new Uint8Array(width * height);
  let pos = 128;
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < bytesPerLine && pos < dataEnd) {
      let val = buf[pos++];
      let count = 1;
      if (encoding === 1 && (val & 0xc0) === 0xc0) {
        count = val & 0x3f;
        if (pos >= dataEnd) break;
        val = buf[pos++];
      }
      for (let k = 0; k < count && x < bytesPerLine; k++, x++) {
        if (x < width) pixels[y * width + x] = val;
      }
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  const rgbaOwn = embeddedPalette ? Buffer.alloc(width * height * 4) : null;
  for (let i = 0; i < width * height; i++) {
    const idx = pixels[i];
    if (idx === 0) continue;
    const o = i * 4;
    const po = idx * 3;
    rgba[o] = palette[po]; rgba[o + 1] = palette[po + 1]; rgba[o + 2] = palette[po + 2]; rgba[o + 3] = 255;
    if (rgbaOwn) {
      rgbaOwn[o] = embeddedPalette[po]; rgbaOwn[o + 1] = embeddedPalette[po + 1];
      rgbaOwn[o + 2] = embeddedPalette[po + 2]; rgbaOwn[o + 3] = 255;
    }
  }
  return { width, height, rgba, rgbaOwn, palette: embeddedPalette || fallbackPalette };
}

// ==================== SFF v2 解压缩器（RLE8 / RLE5 / LZ5） ====================
function decodeRLE8(src, expectedLen) {
  const out = new Uint8Array(expectedLen);
  let si = 0, di = 0;
  while (si < src.length && di < expectedLen) {
    let ch = src[si++];
    let runLen = 1;
    if ((ch & 0xc0) === 0x40) {
      runLen = ch & 0x3f;
      if (si >= src.length) break;
      ch = src[si++];
    }
    for (let k = 0; k < runLen && di < expectedLen; k++) out[di++] = ch;
  }
  return out;
}

function decodeRLE5(src, expectedLen) {
  const out = new Uint8Array(expectedLen);
  let si = 0, di = 0;
  while (si < src.length && di < expectedLen) {
    const rl = src[si++];
    const dl = src[si++];
    let color = 0;
    if (dl & 0x80) {
      color = src[si++];
    }
    const runLen = rl + 1;
    for (let k = 0; k < runLen && di < expectedLen; k++) out[di++] = color;
    const extraCount = dl & 0x7f;
    for (let k = 0; k < extraCount && si < src.length && di < expectedLen; k++) {
      const b = src[si++];
      const cr = (b >> 5) + 1;
      const cv = b & 0x1f;
      for (let j = 0; j < cr && di < expectedLen; j++) out[di++] = cv;
    }
  }
  return out;
}

function decodeLZ5(src, expectedLen) {
  const out = new Uint8Array(expectedLen);
  let si = 0, di = 0;
  let ctrlByte = 0, ctrlBits = 0;
  let recycle = 0, recycleBits = 0;
  while (si < src.length && di < expectedLen) {
    if (ctrlBits === 0) {
      ctrlByte = src[si++];
      ctrlBits = 8;
    }
    if ((ctrlByte & 1) === 0) {
      // Short/Long RLE
      const b = src[si++];
      if ((b & 0xe0) === 0) {
        // Long RLE
        const len = src[si++] + 8;
        const col = b & 0x1f;
        for (let k = 0; k < len && di < expectedLen; k++) out[di++] = col;
      } else {
        // Short RLE
        const len = b >> 5;
        const col = b & 0x1f;
        for (let k = 0; k < len && di < expectedLen; k++) out[di++] = col;
      }
    } else {
      // Short/Long LZ copy
      const b1 = src[si++];
      if ((b1 & 0xc0) === 0) {
        // Long LZ
        const b2 = src[si++];
        const offset = (((b1 & 0x3f) << 8) | b2) + 1;
        const len = src[si++] + 3;
        for (let k = 0; k < len && di < expectedLen; k++) {
          out[di] = di >= offset ? out[di - offset] : 0;
          di++;
        }
      } else {
        // Short LZ
        recycle = (recycle << 2) | (b1 >> 6);
        recycleBits += 2;
        let len = 0;
        let offset = 0;
        if (recycleBits >= 8) {
          offset = (recycle & 0xff) + 1;
          len = (b1 & 0x3f) + 1;
          recycle = 0;
          recycleBits = 0;
        } else {
          const b2 = src[si++];
          offset = b2 + 1;
          len = (b1 & 0x3f) + 1;
        }
        for (let k = 0; k < len && di < expectedLen; k++) {
          out[di] = di >= offset ? out[di - offset] : 0;
          di++;
        }
      }
    }
    ctrlByte >>= 1;
    ctrlBits--;
  }
  return out;
}

function indexedToRGBA(pixels, w, h, palRGBA) {
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const idx = pixels[i];
    if (idx === 0) continue;
    const o = i * 4;
    const po = idx * 4;
    if (palRGBA && po + 2 < palRGBA.length) {
      rgba[o] = palRGBA[po];
      rgba[o + 1] = palRGBA[po + 1];
      rgba[o + 2] = palRGBA[po + 2];
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

// ==================== 统一 SFF v1 / v2 解析器 ====================
function parseSFF(filePath, actPalette = null) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 12).toString('ascii').replace(/\0+$/, '');
  if (!sig.startsWith('ElecbyteSpr')) throw new Error(`Not SFF: ${sig}`);
  const verHi = buf[15];
  if (verHi >= 2) return parseSFFv2(buf, actPalette);
  return parseSFFv1(buf, actPalette);
}

function parseSFFv1(buf, actPalette = null) {
  const totalImages = buf.readUInt32LE(20);
  const firstSubOffset = buf.readUInt32LE(24);
  const sprites = new Map();
  const list = [];
  let offset = firstSubOffset;
  let lastPalette = null;

  for (let i = 0; i < totalImages && offset > 0 && offset + 32 <= buf.length; i++) {
    const nextOffset = buf.readUInt32LE(offset);
    const length = buf.readUInt32LE(offset + 4);
    const axisX = buf.readInt16LE(offset + 8);
    const axisY = buf.readInt16LE(offset + 10);
    const group = buf.readUInt16LE(offset + 12);
    const image = buf.readUInt16LE(offset + 14);
    const linkIndex = buf.readUInt16LE(offset + 16);
    const samePalette = buf[offset + 18] === 1;

    const isPortrait = group === 9000;
    const useAct = !isPortrait && actPalette && (samePalette || (group === 0 && image === 0) || group < 6000);

    let decoded = null;
    if (length === 0) {
      const target = list[linkIndex];
      if (target) {
        decoded = { width: target.width, height: target.height, rgba: target.rgba, rgbaOwn: target.rgbaFx, palette: target.palette };
      }
    } else {
      const pcxStart = offset + 32;
      const pcxEnd = Math.min(buf.length, pcxStart + length);
      const pcxBuf = buf.subarray(pcxStart, pcxEnd);
      try {
        decoded = decodePCX(pcxBuf, samePalette ? lastPalette : null, useAct ? actPalette : null);
        if (!isPortrait && decoded.palette && (!samePalette || !lastPalette)) {
          lastPalette = decoded.palette;
        }
      } catch {
        decoded = null;
      }
    }

    const entry = decoded
      ? {
          group, image, axisX, axisY,
          width: decoded.width, height: decoded.height,
          rgba: decoded.rgba,
          rgbaFx: decoded.rgbaOwn || decoded.rgba,
          samePalette,
          palette: decoded.palette,
        }
      : { group, image, axisX, axisY, width: 1, height: 1, rgba: Buffer.alloc(4), rgbaFx: Buffer.alloc(4), samePalette: true, palette: lastPalette };

    list.push(entry);
    const key = `${group},${image}`;
    if (!sprites.has(key)) sprites.set(key, entry);
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }
  return sprites;
}

function parseSFFv2(buf, actPalette = null) {
  const spriteOffset = buf.readUInt32LE(36);
  const totalSprites = buf.readUInt32LE(40);
  const paletteOffset = buf.readUInt32LE(44);
  const totalPalettes = buf.readUInt32LE(48);
  const ldataOffset = buf.readUInt32LE(52);
  const tdataOffset = buf.readUInt32LE(60);

  // 读取调色板表（16 bytes/node）
  const palNodes = [];
  const palBuffers = [];
  for (let i = 0; i < totalPalettes && paletteOffset + (i + 1) * 16 <= buf.length; i++) {
    const o = paletteOffset + i * 16;
    const numcols = buf.readUInt16LE(o + 4);
    const linkIndex = buf.readUInt16LE(o + 6);
    const dataOffset = buf.readUInt32LE(o + 8);
    const dataLength = buf.readUInt32LE(o + 12);
    palNodes.push({ numcols, linkIndex, dataOffset, dataLength });
    if (dataLength === 0 && linkIndex < palBuffers.length) {
      palBuffers.push(palBuffers[linkIndex]);
    } else if (ldataOffset + dataOffset + dataLength <= buf.length) {
      palBuffers.push(buf.subarray(ldataOffset + dataOffset, ldataOffset + dataOffset + dataLength));
    } else {
      palBuffers.push(Buffer.alloc(1024));
    }
  }

  // 把可选 .act 转 RGBA (1024 bytes)
  let actPalRGBA = null;
  if (actPalette) {
    actPalRGBA = Buffer.alloc(1024);
    for (let i = 0; i < 256; i++) {
      actPalRGBA[i * 4] = actPalette[i * 3];
      actPalRGBA[i * 4 + 1] = actPalette[i * 3 + 1];
      actPalRGBA[i * 4 + 2] = actPalette[i * 3 + 2];
      actPalRGBA[i * 4 + 3] = 255;
    }
  }

  const sprites = new Map();
  const list = [];

  for (let i = 0; i < totalSprites && spriteOffset + (i + 1) * 28 <= buf.length; i++) {
    const o = spriteOffset + i * 28;
    const group = buf.readUInt16LE(o);
    const image = buf.readUInt16LE(o + 2);
    const width = buf.readUInt16LE(o + 4);
    const height = buf.readUInt16LE(o + 6);
    const axisX = buf.readInt16LE(o + 8);
    const axisY = buf.readInt16LE(o + 10);
    const linkIndex = buf.readUInt16LE(o + 12);
    const fmt = buf[o + 14];
    const dataOffset = buf.readUInt32LE(o + 16);
    const dataLength = buf.readUInt32LE(o + 20);
    const palIndex = buf.readUInt16LE(o + 24);
    const flags = buf.readUInt16LE(o + 26);

    const baseData = (flags & 1) ? tdataOffset : ldataOffset;
    const ownPal = palBuffers[palIndex] || palBuffers[0] || Buffer.alloc(1024);
    const isPortrait = group === 9000;
    const palForBody = (!isPortrait && palIndex === 0 && actPalRGBA) ? actPalRGBA : ownPal;

    let entry = null;
    if (dataLength === 0 && linkIndex < list.length) {
      const target = list[linkIndex];
      entry = { group, image, axisX, axisY, width: target.width, height: target.height, rgba: target.rgba, rgbaFx: target.rgbaFx, samePalette: palIndex === 0, palette: null };
    } else if (width > 0 && height > 0 && width <= 2048 && height <= 2048 && baseData + dataOffset + dataLength <= buf.length) {
      const rawChunk = buf.subarray(baseData + dataOffset, baseData + dataOffset + dataLength);
      try {
        let w = width, h = height, rgba, rgbaFx;
        if (fmt === 0) {
          rgba = indexedToRGBA(rawChunk, w, h, palForBody);
          rgbaFx = indexedToRGBA(rawChunk, w, h, ownPal);
        } else if (fmt === 2) {
          const payload = rawChunk.subarray(4);
          const px = decodeRLE8(payload, w * h);
          rgba = indexedToRGBA(px, w, h, palForBody);
          rgbaFx = indexedToRGBA(px, w, h, ownPal);
        } else if (fmt === 3) {
          const payload = rawChunk.subarray(4);
          const px = decodeRLE5(payload, w * h);
          rgba = indexedToRGBA(px, w, h, palForBody);
          rgbaFx = indexedToRGBA(px, w, h, ownPal);
        } else if (fmt === 4) {
          const payload = rawChunk.subarray(4);
          const px = decodeLZ5(payload, w * h);
          rgba = indexedToRGBA(px, w, h, palForBody);
          rgbaFx = indexedToRGBA(px, w, h, ownPal);
        } else if (fmt === 10 || fmt === 11 || fmt === 12) {
          const pngBuf = rawChunk.subarray(4);
          const dec = decodePNG(pngBuf, fmt === 10 && !isPortrait ? palForBody : null);
          w = dec.width; h = dec.height; rgba = dec.rgba; rgbaFx = dec.rgbaOwn;
        }
        if (rgba) {
          entry = { group, image, axisX, axisY, width: w, height: h, rgba, rgbaFx: rgbaFx || rgba, samePalette: palIndex === 0, palette: null };
        }
      } catch { /* fallback placeholder */ }
    }

    if (!entry) {
      entry = { group, image, axisX, axisY, width: 1, height: 1, rgba: Buffer.alloc(4), rgbaFx: Buffer.alloc(4), samePalette: true, palette: null };
    }
    list.push(entry);
    const key = `${group},${image}`;
    if (!sprites.has(key)) sprites.set(key, entry);
  }
  return sprites;
}

// ==================== .air 动画解析（保留精确 Ticks / Axis / Clsn1 / Clsn2） ====================
function parseAIR(filePath) {
  const text = readTextSafe(filePath);
  const lines = text.split(/\r?\n/);
  const actions = new Map();
  let curAction = null;
  let clsn1Default = [];
  let clsn2Default = [];
  let pendingClsn1 = null;
  let pendingClsn2 = null;
  let readingTarget = null;

  for (const rawLine of lines) {
    const line = rawLine.split(';')[0].trim();
    if (!line) continue;

    const beginMatch = line.match(/^\[\s*Begin\s+Action\s+(\d+)\s*\]/i);
    if (beginMatch) {
      curAction = Number(beginMatch[1]);
      actions.set(curAction, []);
      clsn1Default = [];
      clsn2Default = [];
      pendingClsn1 = null;
      pendingClsn2 = null;
      readingTarget = null;
      continue;
    }
    if (curAction === null) continue;

    const clsnDefMatch = line.match(/^Clsn([12])Default\s*:\s*(\d+)/i);
    if (clsnDefMatch) {
      const arr = [];
      if (clsnDefMatch[1] === '1') clsn1Default = arr;
      else clsn2Default = arr;
      readingTarget = arr;
      continue;
    }
    const clsnMatch = line.match(/^Clsn([12])\s*:\s*(\d+)/i);
    if (clsnMatch) {
      const arr = [];
      if (clsnMatch[1] === '1') pendingClsn1 = arr;
      else pendingClsn2 = arr;
      readingTarget = arr;
      continue;
    }
    const boxMatch = line.match(/^Clsn[12]\[\d+\]\s*=\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/i);
    if (boxMatch && readingTarget) {
      const x1 = Number(boxMatch[1]), y1 = Number(boxMatch[2]);
      const x2 = Number(boxMatch[3]), y2 = Number(boxMatch[4]);
      readingTarget.push([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
      continue;
    }
    if (/^Loopstart/i.test(line)) continue;

    const frameMatch = line.match(/^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*([HVhv]+))?(?:\s*,\s*(A1|AS\d+D\d+|A|S))?/i);
    if (frameMatch) {
      readingTarget = null;
      const group = Number(frameMatch[1]);
      const image = Number(frameMatch[2]);
      const dx = Number(frameMatch[3]);
      const dy = Number(frameMatch[4]);
      const ticks = Number(frameMatch[5]);
      const flipStr = (frameMatch[6] || '').toUpperCase();
      const transStr = (frameMatch[7] || '').toUpperCase();
      if (group >= 0 && image >= 0) {
        actions.get(curAction).push({
          group, image, dx, dy,
          ticks: ticks <= 0 ? 4 : Math.min(60, ticks),
          flipH: flipStr.includes('H'),
          add: transStr.startsWith('A'),
          clsn1: pendingClsn1 ? [...pendingClsn1] : [...clsn1Default],
          clsn2: pendingClsn2 ? [...pendingClsn2] : [...clsn2Default],
        });
      }
      pendingClsn1 = null;
      pendingClsn2 = null;
    }
  }
  return actions;
}

// ==================== .cmd 指令表解析 ====================
function normalizeMotion(raw) {
  let s = raw.toUpperCase().replace(/\s+/g, '').replace(/~/g, '');
  s = s.replace(/\$?DB/g, '1').replace(/\$?DF/g, '3').replace(/\$?UB/g, '7').replace(/\$?UF/g, '9');
  s = s.replace(/\$?D/g, '2').replace(/\$?U/g, '8').replace(/\$?B/g, '4').replace(/\$?F/g, '6');
  s = s.replace(/[XYZ]/g, 'P').replace(/[ABC]/g, 'K');
  return s.replace(/,/g, '');
}

function parseCMD(cmdPath) {
  const result = { commands: [], triggers: [] };
  if (!cmdPath || !fs.existsSync(cmdPath)) return result;
  const txt = readTextSafe(cmdPath);
  let section = '';
  let curCmd = null;
  let curTrig = null;

  const flushCmd = () => {
    if (curCmd && curCmd.name && curCmd.command) {
      result.commands.push({ name: curCmd.name, raw: curCmd.command, motion: normalizeMotion(curCmd.command) });
    }
    curCmd = null;
  };
  const flushTrig = () => {
    if (curTrig && curTrig.cmdName && curTrig.stateNo !== null) {
      result.triggers.push(curTrig);
    }
    curTrig = null;
  };

  for (const raw of txt.split(/\r?\n/)) {
    const ln = raw.split(';')[0].trim();
    if (!ln) continue;
    if (/^\[\s*Command\s*\]/i.test(ln)) { flushCmd(); flushTrig(); section = 'cmd'; curCmd = {}; continue; }
    if (/^\[\s*State\s+-1/i.test(ln)) { flushCmd(); flushTrig(); section = 'neg1'; curTrig = { cmdName: null, stateNo: null }; continue; }
    if (/^\[/.test(ln)) { flushCmd(); flushTrig(); section = ''; continue; }

    const kv = ln.match(/^([a-z0-9_.\s]+?)\s*=\s*(.+)$/i);
    if (!kv) continue;
    const k = kv[1].trim().toLowerCase();
    const v = kv[2].trim();

    if (section === 'cmd' && curCmd) {
      if (k === 'name') curCmd.name = v.replace(/^"|"$/g, '');
      else if (k === 'command') curCmd.command = v;
    } else if (section === 'neg1' && curTrig) {
      if (k === 'value') {
        const mn = v.match(/^\d+$/);
        if (mn) curTrig.stateNo = Number(mn[0]);
      } else if (k.startsWith('trigger') && /command\s*=\s*"([^"]+)"/i.test(v)) {
        const mc = v.match(/command\s*=\s*"([^"]+)"/i);
        if (mc && !curTrig.cmdName) curTrig.cmdName = mc[1];
      }
    }
  }
  flushCmd();
  flushTrig();
  return result;
}

// ==================== .cns / .st 深度解析（基础数值 + HitDef + FX 状态） ====================
function parseCNS(baseDir, defCnsFiles = []) {
  const seen = new Set();
  const cnsFiles = [];
  for (const p of defCnsFiles) {
    if (p && fs.existsSync(p) && !seen.has(p.toLowerCase())) {
      seen.add(p.toLowerCase());
      cnsFiles.push(p);
    }
  }
  for (const p of listFiles(baseDir, /\.(cns|st)$/i, /common|groove|ending|intro/i, 3)) {
    if (!seen.has(p.toLowerCase())) { seen.add(p.toLowerCase()); cnsFiles.push(p); }
  }

  const stats = {
    life: 1000,
    walkFwd: 2.4,
    walkBack: -2.2,
    runFwd: 4.8,
    runBack: -4.5,
    jumpNeutralY: -8.4,
    jumpFwdX: 2.5,
    yaccel: 0.44,
  };
  const size = {
    groundBack: 15,
    groundFront: 16,
    airBack: 12,
    airFront: 12,
    height: 60,
  };
  const states = new Map();

  for (const fp of cnsFiles) {
    let txt;
    try { txt = readTextSafe(fp); } catch { continue; }
    let section = '';
    let curState = null;
    let curCtrl = null;

    const flushCtrl = () => {
      if (!curState || !curCtrl) return;
      if (curCtrl.type === 'projectile' && curCtrl.projanim) curState.projectiles.push(curCtrl);
      else if (curCtrl.type === 'helper' && curCtrl.stateno) curState.helpers.push(curCtrl);
      else if (curCtrl.type === 'explod' && curCtrl.anim) curState.explods.push(curCtrl);
      else if (curCtrl.type === 'hitdef') curState.hitdefs.push(curCtrl);
      curCtrl = null;
    };

    for (const raw of txt.split(/\r?\n/)) {
      const ln = raw.split(';')[0].trim();
      if (!ln) continue;

      const secM = ln.match(/^\[\s*(Data|Size|Velocity|Movement)\s*\]/i);
      if (secM) { flushCtrl(); curState = null; section = secM[1].toLowerCase(); continue; }

      const ms = ln.match(/^\[\s*Statedef\s+(-?\d+)/i);
      if (ms) {
        flushCtrl(); section = '';
        const id = Number(ms[1]);
        curState = states.get(id) || { id, bodyAnim: null, projectiles: [], helpers: [], explods: [], hitdefs: [] };
        states.set(id, curState);
        continue;
      }
      if (/^\[\s*State\s+/i.test(ln)) { flushCtrl(); curCtrl = { type: '' }; continue; }
      if (/^\[/.test(ln)) { flushCtrl(); curState = null; section = ''; continue; }

      const kv = ln.match(/^([a-z0-9_.]+)\s*=\s*(.+)$/i);
      if (!kv) continue;
      const k = kv[1].toLowerCase();
      const v = kv[2].trim();
      const firstNum = () => { const m = v.match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };

      if (section === 'data' && k === 'life') { const n = firstNum(); if (n && n > 100) stats.life = n; }
      else if (section === 'size') {
        const n = firstNum();
        if (n !== null) {
          if (k === 'ground.back') size.groundBack = Math.abs(n);
          else if (k === 'ground.front') size.groundFront = Math.abs(n);
          else if (k === 'air.back') size.airBack = Math.abs(n);
          else if (k === 'air.front') size.airFront = Math.abs(n);
          else if (k === 'height') size.height = Math.abs(n);
        }
      } else if (section === 'velocity') {
        const n = firstNum();
        if (n !== null) {
          if (k === 'walk.fwd') stats.walkFwd = Math.abs(n);
          else if (k === 'walk.back') stats.walkBack = -Math.abs(n);
          else if (k === 'run.fwd') stats.runFwd = Math.abs(n);
          else if (k === 'run.back') stats.runBack = -Math.abs(n);
          else if (k === 'jump.neu') {
            const m = v.match(/,\s*(-?\d+(?:\.\d+)?)/);
            if (m) stats.jumpNeutralY = Number(m[1]);
          } else if (k === 'jump.fwd') stats.jumpFwdX = Math.abs(n);
        }
      } else if (section === 'movement' && k === 'yaccel') {
        const n = firstNum(); if (n && n > 0.05) stats.yaccel = n;
      }

      if (!curState) continue;
      if (!curCtrl) {
        if (k === 'anim' && /^\d+$/.test(v)) curState.bodyAnim = Number(v);
        continue;
      }
      if (k === 'type') curCtrl.type = v.toLowerCase();
      else if (k === 'projanim') { const m = v.match(/(\d+)/); if (m) curCtrl.projanim = Number(m[1]); }
      else if (k === 'projhitanim') { const m = v.match(/(\d+)/); if (m) curCtrl.projhitanim = Number(m[1]); }
      else if (k === 'anim') { const m = v.match(/(\d+)/); if (m && !/^f/i.test(v)) curCtrl.anim = Number(m[1]); }
      else if (k === 'stateno') { const m = v.match(/^(\d+)/); if (m) curCtrl.stateno = Number(m[1]); }
      else if (k === 'pos' || k === 'offset') {
        const m = v.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
        if (m) { curCtrl.ox = Number(m[1]); curCtrl.oy = Number(m[2]); }
      } else if (k === 'velocity') {
        const m = v.match(/(-?\d+(?:\.\d+)?)/);
        if (m) curCtrl.vx = Number(m[1]);
      } else if (k === 'scale') {
        const m = v.match(/(-?\d+(?:\.\d+)?)/);
        if (m) curCtrl.scale = Number(m[1]);
      } else if (k === 'trans') curCtrl.add = /add/i.test(v);
      else if (k === 'sprpriority') { const n = firstNum(); if (n !== null) curCtrl.layer = n; }
      else if (k === 'damage') { const n = firstNum(); if (n !== null && n > 0) curCtrl.damage = n; }
      else if (k === 'ground.type') curCtrl.groundType = v.toLowerCase();
      else if (k === 'guardflag') curCtrl.guardFlag = v.toUpperCase();
      else if (k === 'ground.hittime') { const n = firstNum(); if (n !== null) curCtrl.hitTime = n; }
      else if (k === 'guard.hittime') { const n = firstNum(); if (n !== null) curCtrl.guardTime = n; }
      else if (k === 'pausetime') { const n = firstNum(); if (n !== null) curCtrl.pauseTime = n; }
      else if (k === 'hitsound') curCtrl.hitsound = v;
    }
    flushCtrl();
  }
  return { stats, size, states };
}

// ==================== .snd 解析与压缩（12kHz 8-bit mono WAV） ====================
function parseSND(sndPath) {
  const buf = fs.readFileSync(sndPath);
  const sig = buf.subarray(0, 12).toString('ascii').replace(/\0+$/, '');
  if (!sig.startsWith('ElecbyteSnd')) throw new Error(`Not SND: ${sig}`);
  const count = buf.readUInt32LE(16);
  let off = buf.readUInt32LE(20);
  const map = new Map();
  for (let i = 0; i < count && off > 0 && off + 16 <= buf.length; i++) {
    const nextOff = buf.readUInt32LE(off);
    const len = buf.readUInt32LE(off + 4);
    const grp = buf.readInt32LE(off + 8);
    const idx = buf.readInt32LE(off + 12);
    if (len >= 44 && off + 16 + len <= buf.length) {
      const key = `${grp},${idx}`;
      if (!map.has(key)) map.set(key, buf.subarray(off + 16, off + 16 + len));
    }
    if (nextOff <= off) break;
    off = nextOff;
  }
  return map;
}

function decodeWav(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let pos = 12, audioFmt = 1, channels = 1, sampleRate = 22050, bits = 16, dataStart = -1, dataLen = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const sz = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ' && sz >= 16 && pos + 8 + sz <= buf.length) {
      audioFmt = buf.readUInt16LE(pos + 8);
      channels = buf.readUInt16LE(pos + 10);
      sampleRate = buf.readUInt32LE(pos + 12);
      bits = buf.readUInt16LE(pos + 22);
    } else if (id === 'data') {
      dataStart = pos + 8;
      dataLen = Math.min(sz, buf.length - dataStart);
      break;
    }
    pos += 8 + sz + (sz & 1);
  }
  if (audioFmt !== 1 || dataStart < 0 || dataLen <= 0 || channels < 1 || sampleRate <= 0 || (bits !== 8 && bits !== 16)) return null;
  const frameBytes = (bits / 8) * channels;
  const frames = Math.floor(dataLen / frameBytes);
  if (frames < 64) return null;
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    const base = dataStart + i * frameBytes;
    for (let c = 0; c < channels; c++) {
      sum += bits === 8 ? (buf[base + c] - 128) / 128 : buf.readInt16LE(base + c * 2) / 32768;
    }
    mono[i] = sum / channels;
  }
  return { samples: mono, sampleRate };
}

function encodeCompactWav(decoded, maxSec) {
  const { samples, sampleRate } = decoded;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
  if (peak < 0.015) return null;
  const thr = peak * 0.04;
  let start = 0; while (start < samples.length - 1 && Math.abs(samples[start]) < thr) start++;
  let end = samples.length - 1; while (end > start && Math.abs(samples[end]) < thr) end--;
  const pad = Math.floor(sampleRate * 0.015);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad);
  const trimmedLen = Math.min(end - start + 1, Math.floor(sampleRate * maxSec));
  if (trimmedLen < 120) return null;
  const outSr = Math.min(sampleRate, TARGET_SR);
  const ratio = sampleRate / outSr;
  const outLen = Math.max(64, Math.floor(trimmedLen / ratio));
  const outBuf = Buffer.alloc(44 + outLen);
  outBuf.write('RIFF', 0, 'ascii');
  outBuf.writeUInt32LE(36 + outLen, 4);
  outBuf.write('WAVE', 8, 'ascii');
  outBuf.write('fmt ', 12, 'ascii');
  outBuf.writeUInt32LE(16, 16);
  outBuf.writeUInt16LE(1, 20);
  outBuf.writeUInt16LE(1, 22);
  outBuf.writeUInt32LE(outSr, 24);
  outBuf.writeUInt32LE(outSr, 28);
  outBuf.writeUInt16LE(1, 32);
  outBuf.writeUInt16LE(8, 34);
  outBuf.write('data', 36, 'ascii');
  outBuf.writeUInt32LE(outLen, 40);
  const norm = 0.90 / peak;
  const fadeLen = Math.min(Math.floor(outLen * 0.08), Math.floor(outSr * 0.02));
  for (let i = 0; i < outLen; i++) {
    const f0 = start + i * ratio;
    const f1 = Math.min(start + trimmedLen, Math.max(f0 + 1, start + (i + 1) * ratio));
    let sum = 0, cnt = 0;
    for (let j = Math.floor(f0); j < Math.floor(f1); j++) { sum += samples[j]; cnt++; }
    let v = (cnt > 0 ? sum / cnt : samples[Math.floor(f0)]) * norm;
    if (i > outLen - fadeLen) v *= (outLen - i) / fadeLen;
    v = Math.max(-1, Math.min(1, v));
    outBuf[44 + i] = Math.round((v * 0.5 + 0.5) * 255);
  }
  return outBuf;
}

function parsePlaySndByState(baseDir) {
  const files = listFiles(baseDir, /\.(cns|st)$/i, /common|groove|ending|intro/i, 3);
  const byState = new Map();
  for (const fp of files) {
    let txt;
    try { txt = readTextSafe(fp); } catch { continue; }
    let curState = null, isPlaySnd = false;
    for (const raw of txt.split(/\r?\n/)) {
      const ln = raw.split(';')[0].trim();
      if (!ln) continue;
      const ms = ln.match(/^\[\s*Statedef\s+(-?\d+)/i);
      if (ms) { curState = Number(ms[1]); isPlaySnd = false; continue; }
      if (/^\[\s*State\s+/i.test(ln)) { isPlaySnd = false; continue; }
      if (/^type\s*=\s*playsnd/i.test(ln)) { isPlaySnd = true; continue; }
      if (isPlaySnd && curState !== null) {
        const mv = ln.match(/^value\s*=\s*(?:s)?(\d+)\s*,\s*(\d+)/i);
        if (mv) {
          if (!byState.has(curState)) byState.set(curState, []);
          byState.get(curState).push(`${mv[1]},${mv[2]}`);
          isPlaySnd = false;
        }
      }
    }
  }
  return byState;
}

function pickSoundForSlot(slot, byState, sndMap) {
  const stateLists = {
    intro: [190, 191, 192, 195],
    win: [181, 180, 182, 183],
    punch: [200, 205, 210, 220],
    kick: [230, 235, 240, 250],
    special_1: [1000, 1010, 1020, 1200],
    special_2: [1100, 1050, 1200, 1300, 840],
    super: [3000, 3050, 3100, 2000, 1600, 1300],
    hurt: [5000, 5010, 5020],
    ko: [5150, 5110, 5050],
  };
  const fallbackKeys = {
    intro: ['190,0', '191,0', '190,1', '100,0', '0,0'],
    win: ['180,0', '181,0', '180,1', '180,2'],
    punch: ['0,0', '0,1', '3,0', '200,0', '10,0'],
    kick: ['0,2', '0,3', '3,3', '230,0', '10,1'],
    special_1: ['1000,0', '1000,1', '10,0', '1100,0', '0,4'],
    special_2: ['1100,0', '1100,1', '1200,0', '1050,0', '10,1'],
    super: ['3000,0', '3000,1', '3100,0', '2000,0', '1000,0', '1600,0', '12,8'],
    hurt: ['5000,0', '5000,1', '0,10', '0,11', '11,0'],
    ko: ['11,0', '11,1', '5150,0', '5000,2'],
  };
  const isGenericSfx = (k) => { const g = Number(k.split(',')[0]); return g === 40 || g === 52 || g === 105 || g === 106; };
  const cand = [];
  for (const st of stateLists[slot] || []) {
    const list = byState.get(st);
    if (!list) continue;
    for (const k of list) if (sndMap.has(k) && !isGenericSfx(k) && !cand.includes(k)) cand.push(k);
  }
  if (['intro', 'win', 'special_1', 'special_2', 'super', 'ko'].includes(slot) && cand.length > 1) {
    cand.sort((a, b) => (sndMap.get(b)?.length || 0) - (sndMap.get(a)?.length || 0));
  }
  for (const k of cand) if (sndMap.has(k)) return k;
  for (const k of fallbackKeys[slot] || []) if (sndMap.has(k)) return k;
  return null;
}

// ==================== 智能挑选主 .def ====================
function findBestDef(dir, folderHint) {
  const candidates = [];
  const defs = listFiles(dir, /\.def$/i, /intro|ending|storyboard|readme/i, 4);
  const normHint = folderHint.toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const defPath of defs) {
    let text;
    try { text = readTextSmart(defPath); } catch { continue; }
    if (!/^\s*sprite\s*=/im.test(text) || !/^\s*anim\s*=/im.test(text)) continue;
    const baseName = path.basename(defPath, '.def').toLowerCase();
    const normBase = baseName.replace(/[^a-z0-9]/g, '');
    let score = 0;
    if (normBase === normHint) score += 100;
    else if (normHint.includes(normBase) || normBase.includes(normHint)) score += 50;
    if (/_hd|_mugen/i.test(baseName)) score -= 30;
    if (/2$|alt|ex\s|shin|evil|dark/i.test(baseName)) score -= 15;
    if (/\(normal\)/i.test(baseName)) score += 20;
    candidates.push({ defPath, baseDir: path.dirname(defPath), text, score });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  const pick = candidates[0];
  const m = (re) => { const x = pick.text.match(re); return x ? x[1].trim() : null; };

  const palDefStr = m(/pal\.defaults\s*=\s*([^\r\n;]+)/i) || '1';
  const palNumM = palDefStr.match(/(\d+)/);
  const palNum = palNumM ? Number(palNumM[1]) : 1;
  const palRe = new RegExp(`^\\s*pal${palNum}\\s*=\\s*([^\\r\\n;]+)`, 'im');
  const palVal = m(palRe) || m(/^\s*pal1\s*=\s*([^\r\n;]+)/im);

  const cnsList = [];
  for (const k of ['cns', 'st', 'st1', 'st2', 'st3', 'st4']) {
    const v = m(new RegExp(`^\\s*${k}\\s*=\\s*([^\\r\\n;]+)`, 'im'));
    if (v) {
      const rp = resolveCI(pick.baseDir, v);
      if (rp) cnsList.push(rp);
    }
  }

  return {
    displayName: (m(/displayname\s*=\s*"?([^"\r\n;]+)"?/i) || folderHint).trim(),
    author: (m(/author\s*=\s*"?([^"\r\n;]+)"?/i) || '').trim(),
    sffPath: resolveCI(pick.baseDir, m(/^\s*sprite\s*=\s*([^\r\n;]+)/im)),
    airPath: resolveCI(pick.baseDir, m(/^\s*anim\s*=\s*([^\r\n;]+)/im)),
    sndPath: resolveCI(pick.baseDir, m(/^\s*sound\s*=\s*([^\r\n;]+)/im)),
    cmdPath: resolveCI(pick.baseDir, m(/^\s*cmd\s*=\s*([^\r\n;]+)/im)),
    palPath: resolveCI(pick.baseDir, palVal),
    cnsFiles: cnsList,
    baseDir: pick.baseDir,
    defPath: pick.defPath,
  };
}

// ==================== 系列自动识别与配色 ====================
function detectSeriesAndColor(id, displayName) {
  const s = `${id} ${displayName}`.toLowerCase();
  if (/mvc2|mvc|wolverine|spiderman|hulk|ironman|captainamerica|drdoom|magneto|venom|thanos|storm|rogue|colossus|iceman|blackheart|omega_red|silversamurai|cable|anakaris|amingo|cyclops|lilith|charlie|gambit|abyss/.test(s)) {
    return { series: 'MvC2', gameTag: 'MvC2', color: 0x38bdf8, superVfxColor: 0x38bdf8 };
  }
  if (/kof|athena|benimaru|chang|foxy|griffon|hinako|kula|mai|king|vice|kasumi|grant|marco|lynn|yuka|terry|geese|gsp/.test(s)) {
    return { series: 'KOF/SNK', gameTag: 'SNK', color: 0xf97316, superVfxColor: 0xfb923c };
  }
  if (/cci|trunks|vegeta|goku|sakura/.test(s) && /cci/.test(s)) {
    return { series: 'DBZ', gameTag: '龙珠', color: 0xfacc15, superVfxColor: 0xfde047 };
  }
  if (/haohmaru|ukyo|miduki/.test(s)) {
    return { series: 'SamSho', gameTag: '侍魂', color: 0xef4444, superVfxColor: 0xf87171 };
  }
  if (/sf2|ssf2|ryu|ken|chunli|guile|cammy|feilong|zangief|dhalsim|blanka|sagat|vega|bison|balrog|honda|deejay|thawk|gouki|akuma|juni|dan/.test(s)) {
    return { series: 'SF2', gameTag: '街霸', color: 0x60a5fa, superVfxColor: 0x60a5fa };
  }
  return { series: 'Arcade', gameTag: '全明星', color: 0xa78bfa, superVfxColor: 0xc084fc };
}

function packAtlas(items, maxRowW = 1024, pad = 2) {
  const sorted = [...items].sort((a, b) => b.sp.height - a.sp.height);
  let curX = pad, curY = pad, rowH = 0, atlasW = 0;
  const placed = new Map();
  const idxMap = new Map();
  let nextIdx = 0;

  for (const item of sorted) {
    const { width: w, height: h } = item.sp;
    if (curX + w + pad > maxRowW && curX > pad) { curX = pad; curY += rowH + pad; rowH = 0; }
    placed.set(item.key, { x: curX, y: curY, w, h, sp: item.sp, idx: nextIdx });
    idxMap.set(item.key, nextIdx);
    nextIdx++;
    curX += w + pad;
    if (curX > atlasW) atlasW = curX;
    if (h > rowH) rowH = h;
  }
  const atlasH = curY + rowH + pad;
  const atlasRGBA = Buffer.alloc(Math.max(1, atlasW) * Math.max(1, atlasH) * 4);
  const atlasFrames = [];
  const pivots = {};

  for (const [, info] of placed) {
    const { x, y, w, h, sp, idx } = info;
    for (let yy = 0; yy < h; yy++) {
      sp.rgba.copy(atlasRGBA, ((y + yy) * atlasW + x) * 4, yy * w * 4, (yy + 1) * w * 4);
    }
    atlasFrames.push({
      filename: String(idx),
      frame: { x, y, w, h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w, h },
      sourceSize: { w, h },
    });
    pivots[String(idx)] = { x: sp.axisX, y: sp.axisY };
  }
  return { atlasW, atlasH, atlasRGBA, atlasFrames, pivots, idxMap };
}

function usableFrames(airActions, sprites, actId, maxFrames = 24) {
  const list = airActions.get(actId);
  if (!list || list.length === 0) return null;
  const filtered = list.filter((f) => {
    const sp = sprites.get(`${f.group},${f.image}`);
    return sp && sp.width >= 4 && sp.height >= 4;
  });
  return filtered.length > 0 ? filtered.slice(0, maxFrames) : null;
}

function isSkillFxAction(actId) {
  if (!actId || actId < 1000) return false;
  if (actId >= 8000 && actId < 9000) return false;
  if (actId >= 5000 && actId < 6999) return false;
  return true;
}

function discoverFxForSlot(slot, bodyActId, cnsStates, airActions, sprites) {
  const result = { proj: null, projHit: null, explods: [] };
  const addProj = (animId, meta = {}) => {
    const frs = usableFrames(airActions, sprites, animId, 18);
    if (!frs) return false;
    result.proj = { animId, frames: frs, meta };
    return true;
  };
  const addProjHit = (animId) => {
    const frs = usableFrames(airActions, sprites, animId, 14);
    if (!frs) return false;
    result.projHit = { animId, frames: frs };
    return true;
  };
  const addExplod = (animId, meta = {}) => {
    if (result.explods.length >= 2) return false;
    if (result.proj && result.proj.animId === animId) return false;
    if (result.explods.some((e) => e.animId === animId)) return false;
    const frs = usableFrames(airActions, sprites, animId, 18);
    if (!frs) return false;
    result.explods.push({ animId, frames: frs, meta });
    return true;
  };

  const candidateStates = slot === 'super'
    ? [bodyActId, 3000, 3050, 3100, 3200, 3300, 3400, 7300, 7400]
    : slot === 'special_1'
    ? [bodyActId, 1000, 1010, 1020, 7000, 7050]
    : [bodyActId, 1100, 1200, 1050, 7100, 7200];

  for (const sid of candidateStates) {
    if (!sid) continue;
    const st = cnsStates.get(sid);
    if (!st) continue;
    if (!result.proj) {
      for (const p of st.projectiles) {
        if (isSkillFxAction(p.projanim) && p.projanim !== 7050) {
          if (addProj(p.projanim, { vx: p.vx ? Math.abs(p.vx) * 52 : undefined, ox: p.ox, oy: p.oy, scale: p.scale, add: p.add })) {
            if (p.projhitanim && isSkillFxAction(p.projhitanim)) addProjHit(p.projhitanim);
            break;
          }
        }
      }
    }
    if (!result.proj) {
      for (const h of st.helpers) {
        if (h.stateno >= 1000 && h.stateno < 8000) {
          const hs = cnsStates.get(h.stateno);
          const ha = hs?.bodyAnim ?? h.stateno;
          if (isSkillFxAction(ha) && addProj(ha, { ox: h.ox, oy: h.oy })) {
            if (airActions.has(ha + 5)) addProjHit(ha + 5);
            break;
          }
        }
      }
    }
    for (const ex of st.explods) {
      if (isSkillFxAction(ex.anim)) addExplod(ex.anim, { ox: ex.ox, oy: ex.oy, scale: ex.scale, add: ex.add, layer: ex.layer });
    }
  }
  if (!result.proj) {
    const airFallbacks = slot === 'super'
      ? [7300, 7400, 3005, 3055, 3010, 3105, 3205]
      : slot === 'special_1'
      ? [7000, 7050, 1005, 1006, 1010, 1001]
      : [7100, 7200, 1105, 1205, 1055];
    for (const aid of airFallbacks) {
      if (addProj(aid)) {
        if (airActions.has(aid + 5)) addProjHit(aid + 5);
        break;
      }
    }
  }
  return result;
}

// 计算协调的体型缩放：标准 ~72px，重型/大块头更高 (~82-86px)，娇小/矮个子更矮 (~64-68px)
function computeVisualScale(rawIdleH) {
  let targetVisualHeight = 72;
  if (rawIdleH >= 135) targetVisualHeight = 82;      // Hulk / Colossus / Chang / Zangief / Thanos
  else if (rawIdleH >= 115) targetVisualHeight = 76; // 偏高大角色
  else if (rawIdleH <= 72) targetVisualHeight = 64;  // 矮小敏捷角色 (Sukapon / Chun-Li old / etc.)
  else if (rawIdleH <= 90) targetVisualHeight = 69;

  // 若原始帧超高（>165px 如某些 3D/HD 角色），先将图集降采至 ~128px；保持 spriteScale & renderScale 严格联动！
  const spriteScale = rawIdleH > 165 ? 128 / rawIdleH : 1;
  const scaledIdleH = Math.max(24, Math.round(rawIdleH * spriteScale));
  const renderScale = Number((targetVisualHeight / scaledIdleH).toFixed(3));
  return { spriteScale, scaledIdleH, targetVisualHeight, renderScale };
}

function summarizeMoveHitDef(state) {
  if (!state || !state.hitdefs || state.hitdefs.length === 0) return null;
  const h = state.hitdefs[0];
  let guardType = 'mid';
  if (h.guardFlag) {
    if (h.guardFlag.includes('L') && !h.guardFlag.includes('H')) guardType = 'low';
    else if (h.guardFlag.includes('H') && !h.guardFlag.includes('L')) guardType = 'high';
  }
  return {
    damage: h.damage ? Math.max(4, Math.min(40, Math.round(h.damage / 5))) : undefined,
    hitTime: h.hitTime ?? 14,
    guardTime: h.guardTime ?? 10,
    pauseTime: h.pauseTime ?? 8,
    guardType,
  };
}

// ==================== 单个角色完整提取 ====================
function extractOne(folderName, outId, force = false) {
  const charDir = path.join(EXTRACT_ROOT, folderName);
  const outDir = path.join(OUT_ROOT, outId);
  const metaPath = path.join(outDir, 'meta.json');
  const spPngPath = path.join(outDir, 'sprites.png');
  const spJsonPath = path.join(outDir, 'sprites.json');

  // 断点续跑校验
  if (!force && fs.existsSync(metaPath) && fs.existsSync(spPngPath) && fs.existsSync(spJsonPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (m && m.id === outId && m.frameCount > 0) {
        return { skipped: true, meta: m };
      }
    } catch { /* re-extract */ }
  }

  const def = findBestDef(charDir, folderName);
  if (!def) throw new Error(`No valid .def (sprite/anim) found`);
  if (!def.sffPath || !fs.existsSync(def.sffPath)) throw new Error(`Missing .sff file`);
  if (!def.airPath || !fs.existsSync(def.airPath)) throw new Error(`Missing .air file`);

  const actPal = loadActPalette(def.palPath);
  const sprites = parseSFF(def.sffPath, actPal);
  const airActions = parseAIR(def.airPath);
  const cns = parseCNS(def.baseDir, def.cnsFiles);
  const cmdData = parseCMD(def.cmdPath);

  fs.mkdirSync(outDir, { recursive: true });

  // 1. 立绘 / 头像 (比较 9000,1 与 9000,0，优先选择高清大图！) — 严格使用立绘自身调色板！
  let hasPortrait = false;
  const p1 = sprites.get('9000,1');
  const p0 = sprites.get('9000,0');
  const validP = (s) => s && s.width >= 16 && s.height >= 16;
  const pSp = validP(p1) && (!validP(p0) || p1.width * p1.height >= p0.width * p0.height) ? p1 : (validP(p0) ? p0 : null);
  if (pSp) {
    let pw = pSp.width, ph = pSp.height, pRgba = pSp.rgbaFx || pSp.rgba;
    if (ph > 140) {
      const ps = 140 / ph;
      pw = Math.max(1, Math.round(pw * ps));
      ph = 140;
      pRgba = resizeRGBA(pRgba, pSp.width, pSp.height, pw, ph, false);
    }
    fs.writeFileSync(path.join(outDir, 'portrait.png'), encodePNGOptimal(pw, ph, pRgba));
    hasPortrait = true;
  }

  // 2. 收集全部动作帧（保留原版帧率与 Clsn1/Clsn2！）
  const usedKeys = new Set();
  const slotFrames = {};
  const chosenActIds = {};
  for (const [slot, cands] of Object.entries(DEFAULT_ACTION_MAP)) {
    const cap = slot === 'super' ? 36 : (slot === 'special_1' || slot === 'special_2') ? 26 : 16;
    for (const id of cands) {
      const frs = usableFrames(airActions, sprites, id, cap);
      if (frs) {
        slotFrames[slot] = frs;
        chosenActIds[slot] = id;
        for (const f of frs) usedKeys.add(`${f.group},${f.image}`);
        break;
      }
    }
  }
  if (usedKeys.size === 0) throw new Error(`No usable action frames in ${path.basename(def.airPath)}`);

  // 计算真实待机高度 & 统一缩放比例
  const idleRaw = slotFrames.idle || [];
  let rawIdleH = 95;
  if (idleRaw.length > 0) {
    const hs = idleRaw.map((f) => sprites.get(`${f.group},${f.image}`).height).sort((a, b) => a - b);
    rawIdleH = hs[Math.floor(hs.length / 2)];
  }
  const { spriteScale, scaledIdleH, targetVisualHeight, renderScale } = computeVisualScale(rawIdleH);

  // 构建本体精灵图集（无损 8-bit 索引 PNG！）
  const bodyItems = [...usedKeys].map((k) => {
    const orig = sprites.get(k);
    if (spriteScale < 1) {
      const nw = Math.max(1, Math.round(orig.width * spriteScale));
      const nh = Math.max(1, Math.round(orig.height * spriteScale));
      return {
        key: k,
        sp: {
          ...orig, width: nw, height: nh,
          axisX: Math.round(orig.axisX * spriteScale),
          axisY: Math.round(orig.axisY * spriteScale),
          rgba: resizeRGBA(orig.rgba, orig.width, orig.height, nw, nh, true),
        },
      };
    }
    return { key: k, sp: orig };
  });
  const scaledBodyMap = new Map(bodyItems.map((o) => [o.key, o.sp]));
  const bodyPack = packAtlas(bodyItems, 1024, 2);

  const scBox = (b) => b.map((v) => Math.round(v * spriteScale));
  const framedataActions = {};
  for (const [slot, frames] of Object.entries(slotFrames)) {
    framedataActions[slot] = frames.map((f) => {
      const idx = bodyPack.idxMap.get(`${f.group},${f.image}`);
      const sp = scaledBodyMap.get(`${f.group},${f.image}`);
      return {
        frame: idx,
        ticks: f.ticks,
        dx: Math.round(f.dx * spriteScale),
        dy: Math.round(f.dy * spriteScale),
        axisX: sp.axisX,
        axisY: sp.axisY,
        flipH: f.flipH,
        clsn1: spriteScale < 1 ? f.clsn1.map(scBox) : f.clsn1,
        clsn2: spriteScale < 1 ? f.clsn2.map(scBox) : f.clsn2,
      };
    });
  }

  const spPngBuf = encodePNGOptimal(bodyPack.atlasW, bodyPack.atlasH, bodyPack.atlasRGBA);
  fs.writeFileSync(spPngPath, spPngBuf);
  fs.writeFileSync(
    spJsonPath,
    JSON.stringify({
      frames: bodyPack.atlasFrames,
      meta: { app: 'mugen-batch-v4', size: { w: bodyPack.atlasW, h: bodyPack.atlasH }, pivots: bodyPack.pivots },
    })
  );

  // 3. 真实技能 / 飞行道具 / 爆炸 FX 图集（独立原始色板 + 黑底 ADD 检测）
  let hasFx = false;
  let fxBytes = 0;
  let fxAnims = null;
  const fxSlots = {};
  const fxUsedKeys = new Set();
  for (const slot of ['special_1', 'special_2', 'super']) {
    const found = discoverFxForSlot(slot, chosenActIds[slot], cns.states, airActions, sprites);
    if (found.proj || found.explods.length > 0) {
      fxSlots[slot] = found;
      if (found.proj) for (const f of found.proj.frames) fxUsedKeys.add(`${f.group},${f.image}`);
      if (found.projHit) for (const f of found.projHit.frames) fxUsedKeys.add(`${f.group},${f.image}`);
      for (const ex of found.explods) for (const f of ex.frames) fxUsedKeys.add(`${f.group},${f.image}`);
    }
  }
  if (fxUsedKeys.size > 0) {
    const fxScaleMap = new Map();
    const fxItems = [];
    const fxAdditiveMap = new Map();
    for (const k of fxUsedKeys) {
      const orig = sprites.get(k);
      if (!orig) continue;
      let rawRgba = orig.rgbaFx || orig.rgba;
      const isBlackAdd = detectBlackBgAdditive(rawRgba, orig.width, orig.height);
      fxAdditiveMap.set(k, isBlackAdd);
      if (isBlackAdd) rawRgba = softenForAdditive(rawRgba);
      const maxDim = Math.max(orig.width, orig.height);
      const targetScale = Math.min(spriteScale < 1 ? Math.max(spriteScale, 0.45) : 1, maxDim > 180 ? 180 / maxDim : 1);
      const nw = Math.max(1, Math.round(orig.width * targetScale));
      const nh = Math.max(1, Math.round(orig.height * targetScale));
      const rgba = targetScale < 1 ? resizeRGBA(rawRgba, orig.width, orig.height, nw, nh, true) : rawRgba;
      fxScaleMap.set(k, targetScale);
      fxItems.push({
        key: k,
        sp: { width: nw, height: nh, axisX: Math.round(orig.axisX * targetScale), axisY: Math.round(orig.axisY * targetScale), rgba },
      });
    }
    if (fxItems.length > 0) {
      const fxScaledMap = new Map(fxItems.map((o) => [o.key, o.sp]));
      const fxPack = packAtlas(fxItems, 1024, 2);
      const buildFxSeq = (seq, metaInfo = {}) => ({
        animId: seq.animId,
        additive: Boolean(metaInfo.add) || seq.frames.some((f) => f.add || fxAdditiveMap.get(`${f.group},${f.image}`)),
        offsetX: metaInfo.ox !== undefined ? Math.round(metaInfo.ox * spriteScale) : undefined,
        offsetY: metaInfo.oy !== undefined ? Math.round(metaInfo.oy * spriteScale) : undefined,
        velX: metaInfo.vx,
        layer: metaInfo.layer ?? 22,
        frames: seq.frames.map((f) => {
          const k = `${f.group},${f.image}`;
          const sp = fxScaledMap.get(k);
          const fs = fxScaleMap.get(k) || 1;
          return {
            frame: fxPack.idxMap.get(k),
            ticks: f.ticks,
            dx: Math.round(f.dx * fs),
            dy: Math.round(f.dy * fs),
            axisX: sp.axisX,
            axisY: sp.axisY,
            flipH: f.flipH,
            clsn1: f.clsn1.map((b) => b.map((v) => Math.round(v * fs))),
          };
        }),
      });
      fxAnims = {};
      for (const [slot, found] of Object.entries(fxSlots)) {
        fxAnims[slot] = {};
        if (found.proj) fxAnims[slot].proj = buildFxSeq(found.proj, found.proj.meta);
        if (found.projHit) fxAnims[slot].projHit = buildFxSeq(found.projHit);
        if (found.explods.length > 0) fxAnims[slot].explods = found.explods.map((ex) => buildFxSeq(ex, ex.meta));
      }
      const fxPngBuf = encodePNGOptimal(fxPack.atlasW, fxPack.atlasH, fxPack.atlasRGBA);
      fs.writeFileSync(path.join(outDir, 'fx.png'), fxPngBuf);
      fs.writeFileSync(
        path.join(outDir, 'fx.json'),
        JSON.stringify({
          frames: fxPack.atlasFrames,
          meta: { app: 'mugen-batch-v4-fx', size: { w: fxPack.atlasW, h: fxPack.atlasH }, pivots: fxPack.pivots },
          fxAnims,
        })
      );
      hasFx = true;
      fxBytes = fxPngBuf.length;
    }
  }

  // 4. 专属语音 / 技能音效提取 (.snd -> audio/<slot>.wav)
  const audioSlots = {};
  let audioBytes = 0;
  if (def.sndPath && fs.existsSync(def.sndPath)) {
    try {
      const sndMap = parseSND(def.sndPath);
      const byState = parsePlaySndByState(def.baseDir);
      const audioDir = path.join(outDir, 'audio');
      const used = new Set();
      for (const slot of ['intro', 'win', 'punch', 'kick', 'special_1', 'special_2', 'super', 'hurt', 'ko']) {
        let sk = pickSoundForSlot(slot, byState, sndMap);
        if (!sk && ['special_1', 'special_2', 'super'].includes(slot)) {
          const alt = [...sndMap.keys()].find((k) => !used.has(k) && sndMap.get(k).length > 3500);
          if (alt) sk = alt;
        }
        if (!sk) continue;
        const dec = decodeWav(sndMap.get(sk));
        if (!dec) continue;
        const wav = encodeCompactWav(dec, SLOT_MAX_SEC[slot] || 1.0);
        if (!wav) continue;
        if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
        fs.writeFileSync(path.join(audioDir, `${slot}.wav`), wav);
        audioSlots[slot] = `audio/${slot}.wav`;
        used.add(sk);
        audioBytes += wav.length;
      }
    } catch { /* non-fatal: keep visual fighter */ }
  }

  // 5. 计算严格与 renderScale 联动的 Pushbox 尺寸与属性
  const { series, gameTag, color, superVfxColor } = detectSeriesAndColor(outId, def.displayName);
  const rawPushW = Math.max(22, (cns.size.groundBack || 15) + (cns.size.groundFront || 16));
  const pushboxW = Math.max(22, Math.min(44, Math.round(rawPushW * spriteScale * renderScale)));
  const pushboxH = Math.max(46, Math.min(78, Math.round(targetVisualHeight * 0.88)));

  // 把关键招式出招表精简写入 meta.json
  const cmdMap = new Map(cmdData.commands.map((c) => [c.name, c.motion]));
  const specialMoves = [];
  for (const tr of cmdData.triggers) {
    const mot = cmdMap.get(tr.cmdName);
    if (!mot || mot.length < 2) continue;
    if (tr.stateNo >= 1000 && tr.stateNo < 5000 && !specialMoves.some((x) => x.stateNo === tr.stateNo)) {
      specialMoves.push({ name: tr.cmdName, motion: mot, stateNo: tr.stateNo });
      if (specialMoves.length >= 10) break;
    }
  }

  const moves = {
    special_1: summarizeMoveHitDef(cns.states.get(chosenActIds.special_1 || 1000)),
    special_2: summarizeMoveHitDef(cns.states.get(chosenActIds.special_2 || 1100)),
    super: summarizeMoveHitDef(cns.states.get(chosenActIds.super || 3000)),
  };

  // 将原版 MUGEN 移速/血量换算至本游戏数值区间
  const hp = Math.max(88, Math.min(130, Math.round(cns.stats.life / 10)));
  const walkSpeed = Math.max(66, Math.min(104, Math.round(cns.stats.walkFwd * 33)));
  const runSpeed = Math.max(120, Math.min(178, Math.round(cns.stats.runFwd * 30)));
  const jumpVy = Math.max(-278, Math.min(-218, -Math.round(Math.abs(cns.stats.jumpNeutralY) * 29)));

  const meta = {
    version: 4,
    id: outId,
    displayName: def.displayName,
    author: def.author,
    series,
    gameTag,
    color,
    superVfxColor,
    source: 'mugen_v2',
    defFile: path.basename(def.defPath),
    stats: cns.stats,
    size: cns.size,
    hp,
    walkSpeed,
    runSpeed,
    jumpVy,
    spriteScale: Number(spriteScale.toFixed(4)),
    rawBodyHeight: rawIdleH,
    scaledBodyHeight: scaledIdleH,
    targetVisualHeight,
    renderScale,
    pushboxW,
    pushboxH,
    frameCount: bodyItems.length,
    hasPortrait,
    hasFx,
    hasAudio: Object.keys(audioSlots).length > 0,
    audioCount: Object.keys(audioSlots).length,
    audio: audioSlots,
    commands: specialMoves,
    moves,
    actionIds: chosenActIds,
    framedata: {
      version: 2,
      key: outId,
      displayName: def.displayName,
      spriteScale,
      actions: framedataActions,
    },
    sizeKB: Math.round((spPngBuf.length + fxBytes + audioBytes) / 1024),
  };

  fs.writeFileSync(metaPath, JSON.stringify(meta));
  return { skipped: false, meta };
}

// ==================== 生成轻量总花名册 roster.json ====================
function rebuildRoster() {
  const entries = [];
  const seenIds = new Set();

  // 1. 保留现有 71 名经典角色（SF6 3D / CvS2 / TMNT / SSF2）
  if (fs.existsSync(LEGACY_MANIFEST)) {
    const legacy = JSON.parse(fs.readFileSync(LEGACY_MANIFEST, 'utf8'));
    for (const mf of legacy.fighters || []) {
      seenIds.add(mf.key);
      entries.push({
        id: mf.key,
        source: 'legacy',
        manifest: mf,
      });
    }
  }

  // 2. 扫描所有新提取的 public/assets/fighters/<id>/meta.json
  if (fs.existsSync(OUT_ROOT)) {
    const dirs = fs.readdirSync(OUT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    for (const d of dirs) {
      const mp = path.join(OUT_ROOT, d.name, 'meta.json');
      if (!fs.existsSync(mp)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
        const rosterId = seenIds.has(m.id) ? `${m.id}_m` : m.id;
        seenIds.add(rosterId);
        entries.push({
          id: m.id,
          displayName: m.displayName,
          series: m.series,
          gameTag: m.gameTag,
          source: 'mugen_v2',
          color: m.color,
          superVfxColor: m.superVfxColor,
          hp: m.hp,
          walkSpeed: m.walkSpeed,
          runSpeed: m.runSpeed,
          jumpVy: m.jumpVy,
          renderScale: m.renderScale,
          targetVisualHeight: m.targetVisualHeight,
          rawBodyHeight: m.rawBodyHeight,
          scaledBodyHeight: m.scaledBodyHeight,
          pushboxW: m.pushboxW,
          pushboxH: m.pushboxH,
          frameCount: m.frameCount,
          portrait: m.hasPortrait ? `assets/fighters/${m.id}/portrait.png` : null,
          hasFx: m.hasFx,
          hasAudio: m.hasAudio,
          audioCount: m.audioCount,
          hasProj: Boolean(m.actionIds?.special_1),
          commands: (m.commands || []).slice(0, 4),
          moves: m.moves,
        });
      } catch { /* skip corrupt */ }
    }
  }

  const roster = {
    version: 4,
    generatedAt: new Date().toISOString(),
    total: entries.length,
    legacyCount: entries.filter((e) => e.source === 'legacy').length,
    mugenV2Count: entries.filter((e) => e.source === 'mugen_v2').length,
    fighters: entries,
  };
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  fs.writeFileSync(ROSTER_PATH, JSON.stringify(roster, null, 2));
  console.log(`\n📋 roster.json updated -> total=${roster.total} (legacy=${roster.legacyCount}, new_mugen=${roster.mugenV2Count})`);
  return roster;
}

// ==================== CLI 入口 ====================
function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const rebuildOnly = args.includes('--rebuild-roster');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : 0;
  const onlyIdx = args.indexOf('--only');
  const onlySet = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim().toLowerCase())) : null;

  if (rebuildOnly) {
    rebuildRoster();
    return;
  }

  fs.mkdirSync(OUT_ROOT, { recursive: true });
  const existingLegacyKeys = new Set();
  if (fs.existsSync(LEGACY_MANIFEST)) {
    const leg = JSON.parse(fs.readFileSync(LEGACY_MANIFEST, 'utf8'));
    for (const f of leg.fighters || []) existingLegacyKeys.add(f.key.toLowerCase());
  }

  let dirs = fs.readdirSync(EXTRACT_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b));

  if (onlySet) {
    dirs = dirs.filter((name) => onlySet.has(name.toLowerCase()));
  }
  if (limit > 0) {
    dirs = dirs.slice(0, limit);
  }

  let ok = 0, skipped = 0, fail = 0;
  const usedIds = new Set();
  for (const folderName of dirs) {
    let outId = folderName.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    // 如果和现有 71 人撞 key，加前缀避免覆盖和混淆
    if (existingLegacyKeys.has(outId)) outId = `m2_${outId}`;
    while (usedIds.has(outId)) outId = `${outId}_alt`;
    usedIds.add(outId);

    try {
      const res = extractOne(folderName, outId, force);
      if (res.skipped) {
        skipped++;
        console.log(`⏭  ${outId.padEnd(24)} (cached ${res.meta.frameCount}f, ${res.meta.sizeKB}KB)`);
      } else {
        ok++;
        const m = res.meta;
        console.log(
          `✅ ${outId.padEnd(24)} | ${m.displayName.slice(0, 14).padEnd(14)} | f=${String(m.frameCount).padStart(3)} | sc=${String(m.renderScale).padStart(5)} | fx=${m.hasFx ? 'Y' : '-'} | snd=${String(m.audioCount).padStart(1)} | ${String(m.sizeKB).padStart(4)}KB`
        );
      }
    } catch (e) {
      fail++;
      const msg = `[EXTRACT CHAR FAIL] ${folderName} -> ${e.message}`;
      console.error(`❌ ${msg}`);
      appendFail(msg);
    }
  }

  rebuildRoster();
  console.log(`\n🎉 BATCH SUMMARY: ok=${ok}, skipped=${skipped}, fail=${fail}`);
}

main();
