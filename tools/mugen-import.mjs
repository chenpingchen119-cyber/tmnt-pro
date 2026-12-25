#!/usr/bin/env node
/**
 * M.U.G.E.N 角色包 -> Phaser 3 (tmnt-pro) 自动转换器（零外部依赖，纯 Node.js 内置模块）
 *
 * 支持：
 *   - SFF v1 (ElecbyteSpr v1.01) 二进制解码（含 PCX RLE 解压、256色独立/共享调色板、链接帧）
 *   - 完整保留每帧精确轴心点 (axisX / axisY)
 *   - .air 动作文件解析（精确 1/60s tick 帧时长、Clsn1 攻击框、Clsn2 受击框、dx/dy 位移、H/V 翻转）
 *   - 自动导出 PNG 图集 + Phaser JSON + .framedata.json + 自动更新 manifest.json
 *
 * 用法：
 *   1. 把解压后的 M.U.G.E.N 角色文件夹放入：mugen_input/<角色key>/
 *   2. 运行：npm run import:mugen
 *      或指定单个目录：node tools/mugen-import.mjs mugen_input/ryu
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const INPUT_ROOT = path.join(ROOT, 'mugen_input');
const SPRITES_DIR = path.join(ROOT, 'public', 'assets', 'game_sprites');
const MANIFEST_PATH = path.join(SPRITES_DIR, 'manifest.json');

// 常见 M.U.G.E.N 标准 Action ID -> tmnt-pro 动作槽位映射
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
  special_1: [1000, 1010, 1020],
  special_2: [1100, 1050, 1200, 1000],
  super: [3000, 3010, 3100, 1000],
  hit: [5000, 5010, 5020],
  dizzy: [5300, 5000],
  down: [5050, 5070, 5100, 5110],
  getup: [5120],
  win: [181, 180, 182],
  lose: [5150, 5110],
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ==================== PCX 256色解码器（SFF v1 内嵌格式） ====================
function decodePCX(buf, sharedPalette = null) {
  if (buf.length < 128 || buf[0] !== 0x0a) {
    throw new Error('Invalid PCX header');
  }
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
    throw new Error(`Unsupported PCX format: bpp=${bpp}, size=${width}x${height}`);
  }

  // 检测尾部 256 色调色板（0x0C + 768 bytes）
  let palette = sharedPalette;
  let dataEnd = buf.length;
  if (buf.length >= 128 + 769 && buf[buf.length - 769] === 0x0c) {
    palette = buf.subarray(buf.length - 768);
    dataEnd = buf.length - 769;
  }
  if (!palette || palette.length < 768) {
    palette = Buffer.alloc(768);
  }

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

  // M.U.G.E.N 约定索引 0 为透明色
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

  return { width, height, rgba, palette };
}

// ==================== SFF v1 解析器 ====================
function parseSFFv1(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 12).toString('ascii').replace(/\0+$/, '');
  if (!sig.startsWith('ElecbyteSpr')) {
    throw new Error(`Not a valid MUGEN SFF file: ${sig}`);
  }
  const verLo3 = buf[12];
  const verHi = buf[15];
  if (verHi >= 2) {
    throw new Error(`SFF v${verHi} detected. This converter natively supports SFF v1 (use Fighter Factory to save as SFF v1).`);
  }
  const totalImages = buf.readUInt32LE(20);
  const firstSubOffset = buf.readUInt32LE(24);
  void verLo3;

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

    let decoded;
    if (length === 0) {
      // 链接帧：复用之前某帧图像，仅替换轴心
      const target = list[linkIndex];
      if (target) {
        decoded = { width: target.width, height: target.height, rgba: target.rgba, palette: target.palette };
      }
    } else {
      const pcxStart = offset + 32;
      const pcxEnd = Math.min(buf.length, pcxStart + length);
      const pcxBuf = buf.subarray(pcxStart, pcxEnd);
      decoded = decodePCX(pcxBuf, samePalette ? lastPalette : null);
      if (decoded.palette && (!samePalette || !lastPalette)) {
        lastPalette = decoded.palette;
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
  let readingTarget = null; // { arr, expected }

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
      const kind = clsnDefMatch[1];
      const count = Number(clsnDefMatch[2]);
      const arr = [];
      if (kind === '1') clsn1Default = arr;
      else clsn2Default = arr;
      readingTarget = { arr, expected: count };
      continue;
    }

    const clsnMatch = line.match(/^Clsn([12])\s*:\s*(\d+)/i);
    if (clsnMatch) {
      const kind = clsnMatch[1];
      const count = Number(clsnMatch[2]);
      const arr = [];
      if (kind === '1') pendingClsn1 = arr;
      else pendingClsn2 = arr;
      readingTarget = { arr, expected: count };
      continue;
    }

    const boxMatch = line.match(/^Clsn[12]\[\d+\]\s*=\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/i);
    if (boxMatch && readingTarget) {
      const x1 = Number(boxMatch[1]);
      const y1 = Number(boxMatch[2]);
      const x2 = Number(boxMatch[3]);
      const y2 = Number(boxMatch[4]);
      readingTarget.arr.push([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
      continue;
    }

    if (/^Loopstart/i.test(line)) {
      continue;
    }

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
          ticks: ticks <= 0 ? 4 : ticks,
          flipH: flipStr.includes('H'),
          flipV: flipStr.includes('V'),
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

// ==================== .def 元数据解析器 ====================
function parseDEF(dir) {
  const files = fs.readdirSync(dir);
  const defFile = files.find((f) => f.toLowerCase().endsWith('.def'));
  let displayName = path.basename(dir).toUpperCase();
  let sffRel = files.find((f) => f.toLowerCase().endsWith('.sff'));
  let airRel = files.find((f) => f.toLowerCase().endsWith('.air'));

  if (defFile) {
    const text = fs.readFileSync(path.join(dir, defFile), 'utf8');
    const nameM = text.match(/displayname\s*=\s*"?([^"\r\n]+)"?/i);
    if (nameM) displayName = nameM[1].trim();
    const sffM = text.match(/^\s*sprite\s*=\s*([^\r\n;]+)/im);
    if (sffM) sffRel = sffM[1].trim().replace(/\\/g, '/');
    const airM = text.match(/^\s*anim\s*=\s*([^\r\n;]+)/im);
    if (airM) airRel = airM[1].trim().replace(/\\/g, '/');
  }

  return {
    displayName,
    sffPath: sffRel ? path.join(dir, sffRel) : null,
    airPath: airRel ? path.join(dir, airRel) : null,
  };
}

// ==================== 打包导出单个角色 ====================
export function importMugenChar(charDir, customKey = null) {
  const key = (customKey || path.basename(charDir)).toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const meta = parseDEF(charDir);
  if (!meta.sffPath || !fs.existsSync(meta.sffPath)) throw new Error(`Missing .sff in ${charDir}`);
  if (!meta.airPath || !fs.existsSync(meta.airPath)) throw new Error(`Missing .air in ${charDir}`);

  const sprites = parseSFFv1(meta.sffPath);
  const airActions = parseAIR(meta.airPath);

  // 只打包实际被映射动作引用到的帧，保持图集超精简
  const usedKeys = new Set();
  const slotFrames = {};
  const tagList = [];

  for (const [slot, candidateIds] of Object.entries(DEFAULT_ACTION_MAP)) {
    let chosen = null;
    for (const id of candidateIds) {
      const list = airActions.get(id);
      if (list && list.length > 0 && list.some((f) => sprites.has(`${f.group},${f.image}`))) {
        chosen = list.filter((f) => sprites.has(`${f.group},${f.image}`));
        break;
      }
    }
    if (!chosen || chosen.length === 0) continue;
    slotFrames[slot] = chosen;
    for (const f of chosen) usedKeys.add(`${f.group},${f.image}`);
  }

  if (usedKeys.size === 0) {
    throw new Error(`No matching actions found in ${meta.airPath}`);
  }

  // 行打包（shelf packing）生成紧凑 PNG 图集
  const orderedSprites = [...usedKeys].map((k) => ({ key: k, sp: sprites.get(k) }));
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
    // exact MUGEN pivot relative to frame top-left
    pivots[String(idx)] = { x: sp.axisX, y: sp.axisY };
  }

  // 构建 60fps 帧数据 JSON（保留真实 ticks、axis/dx/dy、Clsn1/Clsn2！）
  const framedataActions = {};
  for (const [slot, frames] of Object.entries(slotFrames)) {
    framedataActions[slot] = frames.map((f) => {
      const idx = spriteIndexMap.get(`${f.group},${f.image}`);
      const sp = sprites.get(`${f.group},${f.image}`);
      return {
        frame: idx,
        ticks: f.ticks,
        dx: f.dx,
        dy: f.dy,
        axisX: sp.axisX,
        axisY: sp.axisY,
        flipH: f.flipH,
        clsn1: f.clsn1,
        clsn2: f.clsn2,
      };
    });
  }

  // 估算站立高度（取 idle 帧平均高）
  const idleList = slotFrames.idle || [];
  let avgBodyH = 60;
  if (idleList.length > 0) {
    const hs = idleList.map((f) => sprites.get(`${f.group},${f.image}`).height).sort((a, b) => a - b);
    avgBodyH = hs[Math.floor(hs.length / 2)];
  }

  fs.mkdirSync(SPRITES_DIR, { recursive: true });
  const pngBuf = encodePNG(atlasW, atlasH, atlasRGBA);
  fs.writeFileSync(path.join(SPRITES_DIR, `${key}.png`), pngBuf);

  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.json`),
    JSON.stringify({ frames: atlasFrames, meta: { app: 'mugen-import', size: { w: atlasW, h: atlasH }, pivots } }, null, 2)
  );

  fs.writeFileSync(
    path.join(SPRITES_DIR, `${key}.framedata.json`),
    JSON.stringify({ version: 1, key, displayName: meta.displayName, actions: framedataActions }, null, 2)
  );

  // 更新 manifest.json
  const manifest = fs.existsSync(MANIFEST_PATH)
    ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
    : { version: 2, fighters: [], stages: [] };

  const entry = {
    key,
    width: Math.max(...orderedSprites.map((o) => o.sp.width)),
    height: Math.max(...orderedSprites.map((o) => o.sp.height)),
    frameCount: orderedSprites.length,
    avgBodyH,
    hasFx: false,
    hasPortrait: fs.existsSync(path.join(ROOT, 'public', 'assets', 'portraits', `${key}.png`)),
    hasFrameData: true,
    tags: tagList,
  };

  const existIdx = manifest.fighters.findIndex((f) => f.key === key);
  if (existIdx >= 0) manifest.fighters[existIdx] = entry;
  else manifest.fighters.push(entry);
  manifest.fighters.sort((a, b) => a.key.localeCompare(b.key));
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));

  console.log(`✅ Imported MUGEN char "${key}" (${meta.displayName}): ${orderedSprites.length} unique frames, ${Object.keys(slotFrames).length} actions, avgBodyH=${avgBodyH}, atlas=${atlasW}x${atlasH}`);
  return entry;
}

// CLI entry
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mugen-import.mjs')) {
  const arg = process.argv[2];
  if (arg) {
    importMugenChar(path.resolve(arg));
  } else {
    if (!fs.existsSync(INPUT_ROOT)) {
      fs.mkdirSync(INPUT_ROOT, { recursive: true });
      console.log(`Created ${INPUT_ROOT}. Put unzipped M.U.G.E.N character folders inside (each with .def, .sff, .air) and re-run.`);
      process.exit(0);
    }
    const dirs = fs.readdirSync(INPUT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (dirs.length === 0) {
      console.log(`No character folders found in ${INPUT_ROOT}. Put unzipped M.U.G.E.N character folders inside and re-run.`);
      process.exit(0);
    }
    for (const d of dirs) {
      try {
        importMugenChar(path.join(INPUT_ROOT, d.name));
      } catch (err) {
        console.error(`❌ Failed ${d.name}:`, err.message);
      }
    }
  }
}
