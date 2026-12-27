#!/usr/bin/env node
/**
 * M.U.G.E.N 角色包 -> Phaser (tmnt-pro) 全自动转换器（零外部依赖，纯 Node.js）
 *
 * 完整特性：
 *   - SFF v1 (ElecbyteSpr v1.01) 二进制解码（PCX RLE、共享调色板、链接帧）
 *   - 自动读取 .def 的 Pal.Defaults 首选 .act 调色板（自动反序匹配 M.U.G.E.N 约定）
 *   - 自动提取官方 (9000, 1) 大立绘（回退 9000,0）到 public/assets/portraits/<key>.png
 *   - .air 动作解析：精确 1/60s tick 时长、axisX/axisY 轴心、dx/dy 位移、H/V 翻转、Clsn1/Clsn2 判定框
 *   - 自动更新 public/assets/game_sprites/manifest.json（含 hasFrameData / hasPortrait）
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
  super: [3000, 3010, 3100, 1000],
  hit: [5000, 5010, 5020],
  dizzy: [5300, 5000],
  down: [5050, 5070, 5100, 5110],
  getup: [5120],
  win: [181, 180, 182],
  lose: [5150, 5110],
};

// 激龟快打 7 人专属精准 Action ID 映射（源自原版 M.U.G.E.N .cmd/.cns 真实状态）
const CHAR_ACTION_OVERRIDES = {
  leo: {
    special_1: [1000],       // 苍蓝气功弹
    special_2: [1100],       // 旋风回旋踢
    super: [1200, 1100],     // 疾风龙卷斩
    throw: [810, 800],       // 过肩摔
  },
  raph: {
    special_1: [1100, 1000], // 烈焰叉突刺
    special_2: [840, 802],   // 锁喉狂咬（真实吸血动作！）
    super: [2000, 2100],     // 猩红超级连环刺
    throw: [840, 802],       // 吸血咬人投
  },
  don: {
    special_1: [1000, 1100], // 紫光滑铲突
    special_2: [1100, 1200], // 腾空震棍击
    super: [1300, 1200],     // 震荡地波
    throw: [810, 800],       // 长棍撑摔
  },
  mikey: {
    special_1: [1200, 1210], // 火焰水平飞冲
    special_2: [1210, 1000], // 橙光月牙波
    super: [2000, 2100],     // 彗星超冲撞
    throw: [830, 801],       // 过肩抱摔
  },
  casey: {
    special_1: [1000],       // 高能曲棍球
    special_2: [1050],       // 翻身棒击 / 螺旋棍
    super: [2000, 2100],     // 全垒打超级冲击
    throw: [810, 800],       // 背摔
  },
  shredder: {
    special_1: [1000],       // 极寒地冰
    special_2: [1050],       // 闪电掌突
    super: [2000, 2050, 2100], // 超级地冰风暴 (Super Geyser)
    throw: [810, 800],       // 铁爪摔投
  },
  hothead: {
    special_1: [1111, 1300], // 熔岩龙息波
    special_2: [1500, 1300], // 地狱火柱
    super: [1600, 1500],     // 天火燎原
    throw: [810, 800],       // 巨龙抱摔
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

// ==================== RGBA 等比缩放（用于把 3D 高清 SF6 大帧压至清晰轻巧尺寸） ====================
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

// ==================== 读取 M.U.G.E.N .act 调色板（反序 255 -> 0） ====================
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
  for (let i = 0; i < width * height; i++) {
    const idx = pixels[i];
    const o = i * 4;
    if (idx === 0) {
      rgba[o] = 0; rgba[o + 1] = 0; rgba[o + 2] = 0; rgba[o + 3] = 0;
    } else {
      const po = idx * 3;
      rgba[o] = palette[po];
      rgba[o + 1] = palette[po + 1];
      rgba[o + 2] = palette[po + 2];
      rgba[o + 3] = 255;
    }
  }

  return { width, height, rgba, palette: embeddedPalette || fallbackPalette };
}

// ==================== SFF v1 解析器 ====================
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

    // 仅对角色本体（group != 9000 且使用主共享色板或 0..5999）应用默认 .act 色板
    const isPortrait = group === 9000;
    const useAct = !isPortrait && actPalette && (samePalette || (group === 0 && image === 0) || group < 6000);

    let decoded = null;
    if (length === 0) {
      const target = list[linkIndex];
      if (target) {
        decoded = { width: target.width, height: target.height, rgba: target.rgba, palette: target.palette };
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
      ? { group, image, axisX, axisY, width: decoded.width, height: decoded.height, rgba: decoded.rgba, palette: decoded.palette }
      : { group, image, axisX, axisY, width: 1, height: 1, rgba: Buffer.alloc(4), palette: lastPalette };

    list.push(entry);
    const key = `${group},${image}`;
    if (!sprites.has(key)) sprites.set(key, entry);

    offset = nextOffset;
  }

  return sprites;
}

// ==================== .air 动画 & Clsn 碰撞框解析器 ====================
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

    const frameMatch = line.match(/^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*([HVhv]+))?/);
    if (frameMatch) {
      readingTarget = null;
      const group = Number(frameMatch[1]);
      const image = Number(frameMatch[2]);
      const dx = Number(frameMatch[3]);
      const dy = Number(frameMatch[4]);
      const ticks = Number(frameMatch[5]);
      const flipStr = (frameMatch[6] || '').toUpperCase();
      if (group >= 0 && image >= 0) {
        actions.get(curAction).push({
          group,
          image,
          dx,
          dy,
          ticks: ticks <= 0 ? 4 : Math.min(60, ticks),
          flipH: flipStr.includes('H'),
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

// ==================== 递归查找主 .def（自动跳过 intro/ending.def） ====================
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

  // 优先读取 Pal.Defaults 的第一号色板（例如 Ryu 的 4=act001.act 白道服！）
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
  };
}

// ==================== 导出单个 M.U.G.E.N 角色 ====================
export function importMugenChar(charDir, customKey = null, updateManifest = true) {
  const key = (customKey || path.basename(charDir)).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const meta = findCharDef(charDir);
  if (!meta) throw new Error(`No character .def with sprite/anim in ${charDir}`);
  if (!meta.sffPath || !fs.existsSync(meta.sffPath)) throw new Error(`Missing .sff: ${meta.sffPath}`);
  if (!meta.airPath || !fs.existsSync(meta.airPath)) throw new Error(`Missing .air: ${meta.airPath}`);

  const actPal = loadActPalette(meta.palPath);
  const sprites = parseSFFv1(meta.sffPath, actPal);
  const airActions = parseAIR(meta.airPath);

  // 提取官方 (9000,1) 大立绘（回退 9000,0），过高时等比压缩至 160px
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

  // 只打包映射动作引用到的帧（优先使用角色专属 Action ID 覆盖表）
  const usedKeys = new Set();
  const slotFrames = {};
  const actionMap = { ...DEFAULT_ACTION_MAP, ...(CHAR_ACTION_OVERRIDES[key] || {}) };
  for (const [slot, candidateIds] of Object.entries(actionMap)) {
    let chosen = null;
    for (const id of candidateIds) {
      const list = airActions.get(id);
      if (list && list.length > 0 && list.some((f) => sprites.has(`${f.group},${f.image}`))) {
        const filtered = list.filter((f) => {
          const sp = sprites.get(`${f.group},${f.image}`);
          return sp && sp.width >= 4 && sp.height >= 4;
        });
        if (filtered.length > 0) {
          chosen = filtered.slice(0, slot === 'super' ? 16 : 14);
          break;
        }
      }
    }
    if (!chosen || chosen.length === 0) continue;
    slotFrames[slot] = chosen;
    for (const f of chosen) usedKeys.add(`${f.group},${f.image}`);
  }

  if (usedKeys.size === 0) throw new Error(`No usable actions in ${meta.airPath}`);

  // 检测是否属于高分辨率 3D 渲染角色（idle 高度 > 165px 时自动等比缩放到 128px，保持轴心与判定框 100% 同步！）
  const idleRaw = slotFrames.idle || [];
  let rawIdleH = 80;
  if (idleRaw.length > 0) {
    const hs = idleRaw.map((f) => sprites.get(`${f.group},${f.image}`).height).sort((a, b) => a - b);
    rawIdleH = hs[Math.floor(hs.length / 2)];
  }
  const spriteScale = rawIdleH > 165 ? 128 / rawIdleH : 1;

  // 紧凑 Shelf Packing（支持 3D 帧自动缩放瘦身）
  const orderedSprites = [...usedKeys].map((k) => {
    const orig = sprites.get(k);
    if (spriteScale < 1) {
      const nw = Math.max(1, Math.round(orig.width * spriteScale));
      const nh = Math.max(1, Math.round(orig.height * spriteScale));
      return {
        key: k,
        sp: {
          ...orig,
          width: nw,
          height: nh,
          axisX: Math.round(orig.axisX * spriteScale),
          axisY: Math.round(orig.axisY * spriteScale),
          rgba: resizeRGBA(orig.rgba, orig.width, orig.height, nw, nh),
        },
      };
    }
    return { key: k, sp: orig };
  });
  const scaledSpriteMap = new Map(orderedSprites.map((o) => [o.key, o.sp]));
  orderedSprites.sort((a, b) => b.sp.height - a.sp.height);
  const pad = 2;
  const maxRowW = 1024;
  let curX = pad, curY = pad, rowH = 0, atlasW = 0;
  const placed = new Map();
  const spriteIndexMap = new Map();
  let nextIdx = 0;

  for (const item of orderedSprites) {
    const { width: w, height: h } = item.sp;
    if (curX + w + pad > maxRowW && curX > pad) {
      curX = pad;
      curY += rowH + pad;
      rowH = 0;
    }
    placed.set(item.key, { x: curX, y: curY, w, h, sp: item.sp, idx: nextIdx });
    spriteIndexMap.set(item.key, nextIdx);
    nextIdx++;
    curX += w + pad;
    if (curX > atlasW) atlasW = curX;
    if (h > rowH) rowH = h;
  }
  const atlasH = curY + rowH + pad;

  const atlasRGBA = Buffer.alloc(atlasW * atlasH * 4);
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

  const framedataActions = {};
  const scBox = (b) => b.map((v) => Math.round(v * spriteScale));
  for (const [slot, frames] of Object.entries(slotFrames)) {
    framedataActions[slot] = frames.map((f) => {
      const idx = spriteIndexMap.get(`${f.group},${f.image}`);
      const sp = scaledSpriteMap.get(`${f.group},${f.image}`);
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

  let avgBodyH = Math.round(rawIdleH * spriteScale);

  fs.mkdirSync(SPRITES_DIR, { recursive: true });
  const pngBuf = encodePNG(atlasW, atlasH, atlasRGBA);
  fs.writeFileSync(path.join(SPRITES_DIR, `${key}.png`), pngBuf);
  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.json`),
    JSON.stringify({ frames: atlasFrames, meta: { app: 'mugen-import', size: { w: atlasW, h: atlasH }, pivots } })
  );
  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.framedata.json`),
    JSON.stringify({ version: 1, key, displayName: meta.displayName, actions: framedataActions })
  );

  const entry = {
    key,
    width: Math.max(...orderedSprites.map((o) => o.sp.width)),
    height: Math.max(...orderedSprites.map((o) => o.sp.height)),
    frameCount: orderedSprites.length,
    avgBodyH,
    hasFx: false,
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

  console.log(`✅ ${key.padEnd(14)} | "${meta.displayName}" | frames=${String(orderedSprites.length).padStart(3)} | acts=${String(Object.keys(slotFrames).length).padStart(2)} | avgH=${String(avgBodyH).padStart(3)} | portrait=${hasPortrait ? 'YES' : 'no '} | png=${Math.round(pngBuf.length / 1024)}KB`);
  return entry;
}

// 批量映射：把 7 位 TMNT 升级到原 key（真实 MUGEN 帧数据替代静态切图！），26 位 CvS2 保持 cvs* key
const BATCH_KEY_MAP = {
  casey_tmnt: 'casey',
  don_v1_2_by_matti: 'don',
  hothead_v84_by_matti: 'hothead',
  leo_v1_1_by_matti: 'leo',
  mike_tmnt_by_zelgadis: 'mikey',
  raph_tmnt_nes: 'raph',
  shredder_tmnt_by_zelgadis: 'shredder',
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
    console.log(`\n🎉 BATCH DONE! ok=${ok} fail=${fail} totalFightersInManifest=${manifest.fighters.length}`);
  }
}
