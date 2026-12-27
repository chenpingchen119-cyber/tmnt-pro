#!/usr/bin/env node
/**
 * M.U.G.E.N 角色包 -> Phaser (tmnt-pro) 全自动转换器 v3（零外部依赖，纯 Node.js）
 *
 * v3 重大升级：
 *   - 完整保留角色动作帧（super 上限 40 帧，special 上限 28 帧，不再腰斩大招！）
 *   - 自动解析 .cns / .st 中的 Projectile / Helper / Explod，精确提取角色专属真实技能与大招特效动画：
 *       * 导出 public/assets/game_sprites/<key>_fx.png + <key>_fx.json（含 fxAnims 元数据）
 *       * 保留 FX 帧自身原始调色板，不套用角色身体 .act 色板
 *       * 自动识别黑底发光特效（additive: true），配合 Phaser ADD 混合模式彻底消除黑框、还原 M.U.G.E.N 真实图层！
 *   - 自动读取 .def 的 Pal.Defaults 首选 .act 调色板（反序匹配 M.U.G.E.N 约定）
 *   - 自动提取官方 (9000,1) 大立绘（回退 9000,0）
 *   - 自动统计角色 Clsn1 攻击朝向 & 修正异常
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const INPUT_ROOT = path.join(ROOT, 'mugen_input');
const SPRITES_DIR = path.join(ROOT, 'public', 'assets', 'game_sprites');
const PORTRAITS_DIR = path.join(ROOT, 'public', 'assets', 'portraits');
const MANIFEST_PATH = path.join(SPRITES_DIR, 'manifest.json');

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
  special_2: [1100, 1050, 1200, 1020, 1000],
  super: [3000, 3050, 3100, 3010, 3200, 3300, 1000],
  hit: [5000, 5010, 5020],
  dizzy: [5300, 5000],
  down: [5050, 5070, 5100, 5110],
  getup: [5120],
  win: [181, 180, 182],
  lose: [5150, 5110],
};

// 激龟快打 7 人 + 关键角色专属精准 Action ID 映射（源自原版 M.U.G.E.N .cmd/.cns 真实状态）
const CHAR_ACTION_OVERRIDES = {
  leo: {
    special_1: [1000],
    special_2: [1100],
    super: [1200, 1100],
    throw: [810, 800],
  },
  raph: {
    special_1: [1100, 1000],
    special_2: [840, 802],
    super: [2000, 2100],
    throw: [840, 802],
  },
  don: {
    special_1: [1000],
    special_2: [630, 600, 1300],
    super: [1300, 1200],
    throw: [810, 800],
  },
  mikey: {
    special_1: [1200],
    special_2: [1210],
    super: [2100, 2000],
    throw: [830, 801],
  },
  casey: {
    special_1: [1000],
    special_2: [1050],
    super: [2000, 2100],
    throw: [810, 800],
  },
  shredder: {
    special_1: [1000],
    special_2: [1050],
    super: [2100, 2050, 2000],
    throw: [810, 800],
  },
  hothead: {
    special_1: [1111, 1300],
    special_2: [1500, 1300],
    super: [1600, 1500],
    throw: [810, 800],
  },
  sf6_ryu: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实升龙拳（原 1100 是 OD 波动拳！）
    super: [3000],
  },
  sf6_ken: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实升龙拳！
    super: [3000],
  },
  sf6_guile: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实倒跃脚刀（原 1100 是 OD 音速手刀！）
    super: [3000],
  },
  sf6_akuma: {
    special_1: [1000],
    special_2: [1100, 1050],
    super: [3000, 3050, 3100, 4000],
  },
  cvsdan: {
    special_1: [1000],
    special_2: [1100],
    super: [1400, 1220, 3000],
  },
  cvsguy: {
    special_1: [1000],
    special_2: [1100],
    super: [1220, 1200, 3000],
  },
  cvsjill: {
    special_1: [1000],
    special_2: [1100],
    super: [3000, 3010],
  },
  cvsking: {
    special_1: [1000],
    special_2: [1100],
    super: [1200, 3000],
  },
};

// 角色专属真实特效动画映射（优先于自动探测；其余角色由 CNS/AIR 自动识别！）
const CHAR_FX_OVERRIDES = {
  leo: {
    special_1: { proj: 1001, velX: 250, offsetX: 26, offsetY: -26 },
  },
  raph: {
    special_1: { proj: 1105, velX: 240, offsetX: 24, offsetY: -24 },
    super: { proj: 2010, velX: 290, offsetX: 24, offsetY: -24 },
  },
  don: {
    special_1: { proj: 1001, velX: 220, offsetX: 22, offsetY: -20 },
    super: { proj: 1301, velX: 260, offsetX: 26, offsetY: -22 },
  },
  mikey: {
    super: { proj: 2010, velX: 270, offsetX: 24, offsetY: -24 },
  },
  casey: {
    special_1: { proj: 1010, velX: 280, offsetX: 24, offsetY: -18 },
    special_2: { explods: [1055] },
    super: { proj: 2110, velX: 320, offsetX: 24, offsetY: -18 },
  },
  shredder: {
    special_1: { proj: 1010, velX: 250, offsetX: 26, offsetY: -18 },
    special_2: { explods: [1052] },
    super: { proj: 2011, velX: 220, offsetX: 28, offsetY: -6, explods: [2110, 2115] },
  },
  hothead: {
    special_1: { proj: 1301, velX: 225, offsetX: 34, offsetY: -36 },
    special_2: { explods: [1302] },
    super: { proj: 1601, velX: 250, offsetX: 34, offsetY: -36 },
  },
  cvsryu: {
    special_1: { proj: 7000, projHit: 7005, velX: 245, offsetX: 32, offsetY: -58 },
    super: { proj: 7300, projHit: 7305, velX: 300, offsetX: 38, offsetY: -58, explods: [7450] },
  },
  cvsken: {
    special_1: { proj: 7000, projHit: 7005, velX: 245, offsetX: 32, offsetY: -58 },
    special_2: { explods: [7100, 7101] },
    super: { proj: 7300, projHit: 7305, velX: 300, offsetX: 38, offsetY: -58, explods: [7100] },
  },
  sf6_ryu: {
    special_1: { proj: 1005, velX: 245, offsetX: 32, offsetY: -62 },
    super: { proj: 3005, projHit: 3006, velX: 340, offsetX: 40, offsetY: -62 },
  },
  sf6_ken: {
    special_1: { proj: 1005, velX: 245, offsetX: 32, offsetY: -62 },
    super: { proj: 3005, projHit: 3006, velX: 320, offsetX: 36, offsetY: -60 },
  },
  sf6_guile: {
    special_1: { proj: 1005, projHit: 1007, velX: 250, offsetX: 34, offsetY: -60 },
    super: { proj: 3005, projHit: 3006, velX: 270, offsetX: 38, offsetY: -60 },
  },
  sf6_chunli: {
    special_1: { proj: 1005, projHit: 1007, velX: 240, offsetX: 30, offsetY: -56 },
    super: { proj: 3005, projHit: 3006, velX: 290, offsetX: 34, offsetY: -56 },
  },
  sf6_ryu: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实升龙拳（原 1100 是 OD 波动拳！）
    super: [3000],
  },
  sf6_ken: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实升龙拳！
    super: [3000],
  },
  sf6_guile: {
    special_1: [1000],
    special_2: [1205, 1202], // 真实倒跃脚刀（原 1100 是 OD 音速手刀！）
    super: [3000],
  },
  sf6_akuma: {
    special_1: { proj: 1005, velX: 255, offsetX: 32, offsetY: -60 },
    super: { proj: 3005, velX: 320, offsetX: 36, offsetY: -60 },
  },
};

// ==================== 纯 Node PNG 编码器 ====================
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
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ==================== RGBA 等比缩放 ====================
function resizeRGBA(srcRGBA, sw, sh, dw, dh) {
  if (dw === sw && dh === sh) return srcRGBA;
  const out = Buffer.alloc(dw * dh * 4);
  const scaleX = sw / dw;
  const scaleY = sh / dh;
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
          if (pa > 0) {
            r += srcRGBA[o] * pa;
            g += srcRGBA[o + 1] * pa;
            b += srcRGBA[o + 2] * pa;
            a += pa;
          }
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

// 检测是否为黑底发光 FX 精灵（需要 Phaser BlendModes.ADD，绝不能出现黑框！）
function detectBlackBgAdditive(rgba, w, h) {
  if (w < 4 || h < 4) return false;
  let opaqueCount = 0;
  let nearBlackCount = 0;
  let brightCount = 0;
  let cornerBlack = 0;
  const corners = [
    [0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1],
    [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1],
  ];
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

// 若某 FX 图被标记为黑底发光，把纯黑/极暗透明边软化为黑（ADD 下 0 = 完全透明）
function softenForAdditive(rgba) {
  const out = Buffer.from(rgba);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; continue; }
    const m = Math.max(out[i], out[i + 1], out[i + 2]);
    if (m < 14) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 0; }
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
    const o = i * 4;
    if (idx === 0) {
      // alpha=0
    } else {
      const po = idx * 3;
      rgba[o] = palette[po];
      rgba[o + 1] = palette[po + 1];
      rgba[o + 2] = palette[po + 2];
      rgba[o + 3] = 255;
      if (rgbaOwn) {
        rgbaOwn[o] = embeddedPalette[po];
        rgbaOwn[o + 1] = embeddedPalette[po + 1];
        rgbaOwn[o + 2] = embeddedPalette[po + 2];
        rgbaOwn[o + 3] = 255;
      }
    }
  }

  return { width, height, rgba, rgbaOwn, palette: embeddedPalette || fallbackPalette };
}

// ==================== SFF v1 解析器（同时保存角色色板版与 FX 自身色板版） ====================
function parseSFFv1(filePath, actPalette = null) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 12).toString('ascii').replace(/\0+$/, '');
  if (!sig.startsWith('ElecbyteSpr')) throw new Error(`Not SFF: ${sig}`);
  const verHi = buf[15];
  if (verHi >= 2) throw new Error(`SFF v${verHi} not supported yet`);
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
        decoded = { width: target.width, height: target.height, rgba: target.rgba, rgbaOwn: target.rgbaOwn, palette: target.palette };
      }
    } else {
      const pcxStart = offset + 32;
      const pcxEnd = Math.min(buf.length, pcxStart + length);
      const pcxBuf = buf.subarray(pcxStart, pcxEnd);
      try {
        decoded = decodePCX(
          pcxBuf,
          samePalette ? lastPalette : null,
          useAct ? actPalette : null
        );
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
      : {
          group, image, axisX, axisY,
          width: 1, height: 1,
          rgba: Buffer.alloc(4),
          rgbaFx: Buffer.alloc(4),
          samePalette: true,
          palette: lastPalette,
        };

    list.push(entry);
    const key = `${group},${image}`;
    if (!sprites.has(key)) sprites.set(key, entry);
    offset = nextOffset;
  }

  return sprites;
}

// ==================== .air 动画解析器 ====================
function parseAIR(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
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
      const x1 = Number(boxMatch[1]);
      const y1 = Number(boxMatch[2]);
      const x2 = Number(boxMatch[3]);
      const y2 = Number(boxMatch[4]);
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
          group,
          image,
          dx,
          dy,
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

// ==================== CNS/ST 状态解析：自动发现 Projectile / Helper / Explod 特效 ====================
function parseCNSFxMap(charDir) {
  const cnsFiles = [];
  function walk(d, dep) {
    if (dep > 3) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full, dep + 1);
      else if (/\.(cns|st)$/i.test(ent.name) && !/common|groove|ending|intro/i.test(ent.name)) {
        cnsFiles.push(full);
      }
    }
  }
  walk(charDir, 0);

  const states = new Map(); // stateId -> { bodyAnim, projectiles:[], helpers:[], explods:[] }
  for (const fp of cnsFiles) {
    const txt = fs.readFileSync(fp, 'utf8');
    let curState = null;
    let curCtrl = null;

    const flushCtrl = () => {
      if (!curState || !curCtrl) return;
      if (curCtrl.type === 'projectile' && curCtrl.projanim) {
        curState.projectiles.push(curCtrl);
      } else if (curCtrl.type === 'helper' && curCtrl.stateno) {
        curState.helpers.push(curCtrl);
      } else if (curCtrl.type === 'explod' && curCtrl.anim) {
        curState.explods.push(curCtrl);
      }
      curCtrl = null;
    };

    for (const raw of txt.split(/\r?\n/)) {
      const ln = raw.split(';')[0].trim();
      if (!ln) continue;
      const ms = ln.match(/^\[\s*Statedef\s+(-?\d+)/i);
      if (ms) {
        flushCtrl();
        const id = Number(ms[1]);
        curState = states.get(id) || { id, bodyAnim: null, projectiles: [], helpers: [], explods: [] };
        states.set(id, curState);
        continue;
      }
      if (!curState) continue;
      const mc = ln.match(/^\[\s*State\s+/i);
      if (mc) {
        flushCtrl();
        curCtrl = { type: '' };
        continue;
      }
      const kv = ln.match(/^([a-z0-9_.]+)\s*=\s*(.+)$/i);
      if (!kv) continue;
      const k = kv[1].toLowerCase();
      const v = kv[2].trim();

      if (!curCtrl) {
        if (k === 'anim' && /^\d+$/.test(v)) curState.bodyAnim = Number(v);
        continue;
      }
      if (k === 'type') curCtrl.type = v.toLowerCase();
      else if (k === 'projanim') { const m = v.match(/(\d+)/); if (m) curCtrl.projanim = Number(m[1]); }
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
      } else if (k === 'trans') {
        curCtrl.add = /add/i.test(v);
      } else if (k === 'sprpriority') {
        const m = v.match(/(-?\d+)/);
        if (m) curCtrl.layer = Number(m[1]);
      }
    }
    flushCtrl();
  }
  return states;
}

// 递归查找主 .def（自动跳过 intro/ending.def）
function findCharDef(dir) {
  const candidates = [];
  function walk(d, depth) {
    if (depth > 3) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full, depth + 1);
      else if (ent.name.toLowerCase().endsWith('.def')) {
        const lower = ent.name.toLowerCase();
        if (lower.includes('intro') || lower.includes('ending') || lower.includes('storyboard')) continue;
        const text = fs.readFileSync(full, 'utf8');
        if (/^\s*sprite\s*=/im.test(text) && /^\s*anim\s*=/im.test(text)) {
          candidates.push({ defPath: full, baseDir: d, text });
        }
      }
    }
  }
  walk(dir, 0);
  if (candidates.length === 0) return null;
  const pick = candidates[0];
  const nameM = pick.text.match(/displayname\s*=\s*"?([^"\r\n;]+)"?/i);
  const sffM = pick.text.match(/^\s*sprite\s*=\s*([^\r\n;]+)/im);
  const airM = pick.text.match(/^\s*anim\s*=\s*([^\r\n;]+)/im);

  const defPalM = pick.text.match(/pal\.defaults\s*=\s*(\d+)/i);
  const palNum = defPalM ? Number(defPalM[1]) : 1;
  const palRe = new RegExp(`^\\s*pal${palNum}\\s*=\\s*([^\\r\\n;]+)`, 'im');
  const palM = pick.text.match(palRe) || pick.text.match(/^\s*pal1\s*=\s*([^\r\n;]+)/im);

  const sffPath = sffM ? path.join(pick.baseDir, sffM[1].trim().replace(/\\/g, '/')) : null;
  const airPath = airM ? path.join(pick.baseDir, airM[1].trim().replace(/\\/g, '/')) : null;
  const palPath = palM ? path.join(pick.baseDir, palM[1].trim().replace(/\\/g, '/')) : null;

  return {
    displayName: nameM ? nameM[1].trim() : path.basename(dir).toUpperCase(),
    sffPath,
    airPath,
    palPath,
    baseDir: pick.baseDir,
  };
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

// 过滤掉共享 Hitspark (8000..8999) 避免把通用受击火花当成大招动画
function isSkillFxAction(actId) {
  if (!actId || actId < 1000) return false;
  if (actId >= 8000 && actId < 9000) return false;
  if (actId >= 5000 && actId < 6999) return false;
  return true;
}

// 从 CNS/AIR 为某个技能槽自动匹配真实 Projectile / Explod 动画
function discoverFxForSlot(key, slot, bodyActId, cnsStates, airActions, sprites) {
  const ov = CHAR_FX_OVERRIDES[key]?.[slot];
  const result = { proj: null, projHit: null, explods: [] };

  const addProj = (animId, meta = {}) => {
    const frs = usableFrames(airActions, sprites, animId, 20);
    if (!frs) return false;
    result.proj = { animId, frames: frs, meta };
    return true;
  };
  const addProjHit = (animId) => {
    const frs = usableFrames(airActions, sprites, animId, 16);
    if (!frs) return false;
    result.projHit = { animId, frames: frs };
    return true;
  };
  const addExplod = (animId, meta = {}) => {
    if (result.explods.length >= 2) return false;
    if (result.proj && result.proj.animId === animId) return false;
    if (result.explods.some((e) => e.animId === animId)) return false;
    const frs = usableFrames(airActions, sprites, animId, 20);
    if (!frs) return false;
    result.explods.push({ animId, frames: frs, meta });
    return true;
  };

  if (ov) {
    if (ov.proj) addProj(ov.proj, { vx: ov.velX, ox: ov.offsetX, oy: ov.offsetY, scale: ov.scale, add: ov.add });
    if (ov.projHit) addProjHit(ov.projHit);
    if (ov.explods) for (const ex of ov.explods) addExplod(ex, { ox: ov.offsetX, oy: ov.offsetY, scale: ov.scale, add: ov.add });
    if (result.proj || result.explods.length > 0) return result;
  }

  // 自动扫描对应 Statedef 里的 Projectile / Helper / Explod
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
          if (addProj(p.projanim, { vx: p.vx ? Math.abs(p.vx) * 52 : undefined, ox: p.ox, oy: p.oy, scale: p.scale, add: p.add })) break;
        }
      }
    }
    if (!result.proj) {
      for (const h of st.helpers) {
        if (h.stateno >= 1000 && h.stateno < 8000) {
          const hs = cnsStates.get(h.stateno);
          const ha = hs?.bodyAnim ?? h.stateno;
          if (isSkillFxAction(ha) && addProj(ha, { ox: h.ox, oy: h.oy })) {
            // Warusaki3 常见约定：helper 命中消散动画 = ha + 5
            if (airActions.has(ha + 5)) addProjHit(ha + 5);
            break;
          }
        }
      }
    }
    for (const ex of st.explods) {
      if (isSkillFxAction(ex.anim)) {
        addExplod(ex.anim, { ox: ex.ox, oy: ex.oy, scale: ex.scale, add: ex.add, layer: ex.layer });
      }
    }
  }

  // 再做一层 AIR 常用特效编号智能兜底（如 1005 / 3005 / 7000 / 7300 / 7100 / 7200）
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

function packAtlas(items, maxRowW = 1024, pad = 2) {
  const sorted = [...items].sort((a, b) => b.sp.height - a.sp.height);
  let curX = pad, curY = pad, rowH = 0, atlasW = 0;
  const placed = new Map();
  const idxMap = new Map();
  let nextIdx = 0;

  for (const item of sorted) {
    const { width: w, height: h } = item.sp;
    if (curX + w + pad > maxRowW && curX > pad) {
      curX = pad;
      curY += rowH + pad;
      rowH = 0;
    }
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

// ==================== 导出单个 M.U.G.E.N 角色（含本体 + 真实技能 FX 图集！） ====================
export function importMugenChar(charDir, customKey = null, updateManifest = true) {
  const key = (customKey || path.basename(charDir)).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const meta = findCharDef(charDir);
  if (!meta) throw new Error(`No character .def with sprite/anim in ${charDir}`);
  if (!meta.sffPath || !fs.existsSync(meta.sffPath)) throw new Error(`Missing .sff: ${meta.sffPath}`);
  if (!meta.airPath || !fs.existsSync(meta.airPath)) throw new Error(`Missing .air: ${meta.airPath}`);

  const actPal = loadActPalette(meta.palPath);
  const sprites = parseSFFv1(meta.sffPath, actPal);
  const airActions = parseAIR(meta.airPath);
  const cnsStates = parseCNSFxMap(meta.baseDir);

  // 提取官方 (9000,1) 大立绘
  let hasPortrait = false;
  const bigP = sprites.get('9000,1') || sprites.get('9000,0');
  if (bigP && bigP.width >= 20 && bigP.height >= 20) {
    let pw = bigP.width, ph = bigP.height, pRgba = bigP.rgba;
    if (ph > 160) {
      const ps = 160 / ph;
      pw = Math.max(1, Math.round(pw * ps));
      ph = 160;
      pRgba = resizeRGBA(bigP.rgba, bigP.width, bigP.height, pw, ph);
    }
    fs.mkdirSync(PORTRAITS_DIR, { recursive: true });
    fs.writeFileSync(path.join(PORTRAITS_DIR, `${key}.png`), encodePNG(pw, ph, pRgba));
    hasPortrait = true;
  }

  // 1. 收集角色本体动作帧（不再腰斩大招：super 40帧 / special 28帧 / 其余 16帧）
  const usedKeys = new Set();
  const slotFrames = {};
  const chosenActIds = {};
  const actionMap = { ...DEFAULT_ACTION_MAP, ...(CHAR_ACTION_OVERRIDES[key] || {}) };
  for (const [slot, candidateIds] of Object.entries(actionMap)) {
    const cap = slot === 'super' ? 40 : (slot === 'special_1' || slot === 'special_2') ? 28 : 16;
    for (const id of candidateIds) {
      const chosen = usableFrames(airActions, sprites, id, cap);
      if (chosen) {
        slotFrames[slot] = chosen;
        chosenActIds[slot] = id;
        for (const f of chosen) usedKeys.add(`${f.group},${f.image}`);
        break;
      }
    }
  }
  if (usedKeys.size === 0) throw new Error(`No usable actions in ${meta.airPath}`);

  // 自动缩放大尺寸 3D 角色到标准 128px 身高
  const idleRaw = slotFrames.idle || [];
  let rawIdleH = 80;
  if (idleRaw.length > 0) {
    const hs = idleRaw.map((f) => sprites.get(`${f.group},${f.image}`).height).sort((a, b) => a - b);
    rawIdleH = hs[Math.floor(hs.length / 2)];
  }
  const spriteScale = rawIdleH > 165 ? 128 / rawIdleH : 1;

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
          rgba: resizeRGBA(orig.rgba, orig.width, orig.height, nw, nh),
        },
      };
    }
    return { key: k, sp: orig };
  });
  const scaledBodyMap = new Map(bodyItems.map((o) => [o.key, o.sp]));
  const bodyPack = packAtlas(bodyItems);

  const framedataActions = {};
  const scBox = (b) => b.map((v) => Math.round(v * spriteScale));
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

  fs.mkdirSync(SPRITES_DIR, { recursive: true });
  const pngBuf = encodePNG(bodyPack.atlasW, bodyPack.atlasH, bodyPack.atlasRGBA);
  fs.writeFileSync(path.join(SPRITES_DIR, `${key}.png`), pngBuf);
  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.json`),
    JSON.stringify({ frames: bodyPack.atlasFrames, meta: { app: 'mugen-import-v3', size: { w: bodyPack.atlasW, h: bodyPack.atlasH }, pivots: bodyPack.pivots } })
  );
  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.framedata.json`),
    JSON.stringify({ version: 2, key, displayName: meta.displayName, spriteScale, actions: framedataActions })
  );

  // 2. 提取真实技能 / 大招 FX 图集（_fx.png + _fx.json）
  let hasFx = false;
  let fxPngKB = 0;
  let fxCount = 0;
  const fxSlots = {};
  const fxUsedKeys = new Set();
  for (const slot of ['special_1', 'special_2', 'super']) {
    const found = discoverFxForSlot(key, slot, chosenActIds[slot], cnsStates, airActions, sprites);
    if (found.proj || found.explods.length > 0) {
      fxSlots[slot] = found;
      if (found.proj) for (const f of found.proj.frames) fxUsedKeys.add(`${f.group},${f.image}`);
      if (found.projHit) for (const f of found.projHit.frames) fxUsedKeys.add(`${f.group},${f.image}`);
      for (const ex of found.explods) for (const f of ex.frames) fxUsedKeys.add(`${f.group},${f.image}`);
    }
  }

  if (fxUsedKeys.size > 0) {
    // FX 帧单独缩放（最大边限制 200px，同时保留原始色板 + 自动黑底发光检测！）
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
      const targetScale = Math.min(spriteScale < 1 ? Math.max(spriteScale, 0.42) : 1, maxDim > 200 ? 200 / maxDim : 1);
      const nw = Math.max(1, Math.round(orig.width * targetScale));
      const nh = Math.max(1, Math.round(orig.height * targetScale));
      const rgba = targetScale < 1 ? resizeRGBA(rawRgba, orig.width, orig.height, nw, nh) : rawRgba;
      fxScaleMap.set(k, targetScale);
      fxItems.push({
        key: k,
        sp: {
          width: nw, height: nh,
          axisX: Math.round(orig.axisX * targetScale),
          axisY: Math.round(orig.axisY * targetScale),
          rgba,
        },
      });
    }

    const fxScaledMap = new Map(fxItems.map((o) => [o.key, o.sp]));
    const fxPack = packAtlas(fxItems);

    const buildFxSeq = (seq, metaInfo = {}) => {
      const addHint = Boolean(metaInfo.add) || seq.frames.some((f) => f.add || fxAdditiveMap.get(`${f.group},${f.image}`));
      const frames = seq.frames.map((f) => {
        const k = `${f.group},${f.image}`;
        const idx = fxPack.idxMap.get(k);
        const sp = fxScaledMap.get(k);
        const fs = fxScaleMap.get(k) || 1;
        return {
          frame: idx,
          ticks: f.ticks,
          dx: Math.round(f.dx * fs),
          dy: Math.round(f.dy * fs),
          axisX: sp.axisX,
          axisY: sp.axisY,
          flipH: f.flipH,
          clsn1: f.clsn1.map((b) => b.map((v) => Math.round(v * fs))),
        };
      });
      return {
        animId: seq.animId,
        additive: addHint,
        offsetX: metaInfo.ox !== undefined ? Math.round(metaInfo.ox * spriteScale) : undefined,
        offsetY: metaInfo.oy !== undefined ? Math.round(metaInfo.oy * spriteScale) : undefined,
        velX: metaInfo.vx,
        layer: metaInfo.layer ?? 22,
        frames,
      };
    };

    const fxAnims = {};
    for (const [slot, found] of Object.entries(fxSlots)) {
      fxAnims[slot] = {};
      if (found.proj) { fxAnims[slot].proj = buildFxSeq(found.proj, found.proj.meta); fxCount++; }
      if (found.projHit) { fxAnims[slot].projHit = buildFxSeq(found.projHit); fxCount++; }
      if (found.explods.length > 0) {
        fxAnims[slot].explods = found.explods.map((ex) => { fxCount++; return buildFxSeq(ex, ex.meta); });
      }
    }

    const fxPngBuf = encodePNG(fxPack.atlasW, fxPack.atlasH, fxPack.atlasRGBA);
    fs.writeFileSync(path.join(SPRITES_DIR, `${key}_fx.png`), fxPngBuf);
    fs.writeFileSync(
      path.join(SPRITES_DIR, `${key}_fx.json`),
      JSON.stringify({
        frames: fxPack.atlasFrames,
        meta: { app: 'mugen-import-v3-fx', size: { w: fxPack.atlasW, h: fxPack.atlasH }, pivots: fxPack.pivots },
        fxAnims,
      })
    );
    hasFx = true;
    fxPngKB = Math.round(fxPngBuf.length / 1024);
  }

  const avgBodyH = Math.round(rawIdleH * spriteScale);
  const entry = {
    key,
    width: Math.max(...bodyItems.map((o) => o.sp.width)),
    height: Math.max(...bodyItems.map((o) => o.sp.height)),
    frameCount: bodyItems.length,
    avgBodyH,
    hasFx,
    hasPortrait,
    hasFrameData: true,
    tags: [],
  };

  if (updateManifest) {
    const manifest = fs.existsSync(MANIFEST_PATH)
      ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
      : { version: 2, fighters: [], stages: [] };
    const idx = manifest.fighters.findIndex((f) => f.key === key);
    if (idx >= 0) manifest.fighters[idx] = entry;
    else manifest.fighters.push(entry);
    manifest.fighters.sort((a, b) => a.key.localeCompare(b.key));
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  }

  const supLen = slotFrames.super?.length ?? 0;
  console.log(`✅ ${key.padEnd(14)} | frames=${String(bodyItems.length).padStart(3)} | sup=${String(supLen).padStart(2)}f | FX=${hasFx ? String(fxCount).padStart(2) + '(' + String(fxPngKB).padStart(3) + 'KB)' : 'no      '} | body=${Math.round(pngBuf.length / 1024)}KB`);
  return entry;
}

const BATCH_KEY_MAP = {
  casey_tmnt: 'casey',
  don_v1_2_by_matti: 'don',
  hothead_v84_by_matti: 'hothead',
  leo_v1_1_by_matti: 'leo',
  mike_tmnt_by_zelgadis: 'mikey',
  raph_tmnt_nes: 'raph',
  shredder_tmnt_by_zelgadis: 'shredder',
  sf6_chun_li: 'sf6_chunli',
};

if (process.argv[1]?.endsWith('mugen-import.mjs')) {
  const arg = process.argv[2];
  if (arg && arg !== '--all') {
    importMugenChar(path.resolve(arg), process.argv[3] || null, true);
  } else {
    const manifest = fs.existsSync(MANIFEST_PATH)
      ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
      : { version: 2, fighters: [], stages: [] };
    const dirs = fs.readdirSync(INPUT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
    let ok = 0, fail = 0;
    for (const d of dirs) {
      const targetKey = BATCH_KEY_MAP[d.name] || d.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      try {
        const entry = importMugenChar(path.join(INPUT_ROOT, d.name), targetKey, false);
        const idx = manifest.fighters.findIndex((f) => f.key === targetKey);
        if (idx >= 0) manifest.fighters[idx] = entry;
        else manifest.fighters.push(entry);
        ok++;
      } catch (err) {
        fail++;
        console.error(`❌ ${d.name}: ${err.message}`);
      }
    }
    manifest.fighters.sort((a, b) => a.key.localeCompare(b.key));
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log(`\n🎉 v3 BATCH DONE! ok=${ok} fail=${fail} total=${manifest.fighters.length}`);
  }
}
