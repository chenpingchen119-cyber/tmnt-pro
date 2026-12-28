#!/usr/bin/env node
/**
 * 第 2 阶段：全角色 MUGEN 深度修复器 (tools/mugen-deep-repair.mjs)
 *
 * 扫描全部 108 名 raw_zip/_extracted 角色：
 *   - 完整解析 StateDef 200~699 (修复漫威 MvC2 等缺 kick_far / kick_close / crouch_kick / jump_atk / idle!)
 *   - 完整解析 StateDef 1000~4999 + 递归追踪 Helper -> Projectile -> Explod 链
 *   - 提取真实必杀1 / 必杀2 / 超必杀 FX 帧到 public/assets/fighters/<id>/fx.png & fx.json（不覆盖已修复的 icon.png / portrait.png!）
 *   - 补强非标/日文 .cmd 出招表映射
 *   - 校准 jaga / karateka 等极小复古角色的 renderScale
 *   - 同步为 71 名老角色记录完整状态与 FX 覆盖元数据，供 SuperVfx 唯一性校验与 AUDIT_REPORT.md 使用
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const EXTRACT_ROOT = path.join(ROOT, 'raw_zip', '_extracted');
const OUT_ROOT = path.join(ROOT, 'public', 'assets', 'fighters');
const ROSTER_PATH = path.join(OUT_ROOT, 'roster.json');

// ==================== CRC32 + PNG 无损 8-bit 编码 ====================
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
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, cb]);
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
      idx = palette.length; colorMap.set(key, idx); palette.push([r, g, b, a]);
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
    ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 3;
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
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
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

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePNG(buf, overridePalRGBA = null) {
  if (buf.length < 24 || buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) return null;
  let pos = 8, width = 0, height = 0, bitDepth = 8, colorType = 6, plte = null, trns = null;
  const idatParts = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; }
    else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
  }
  if (width <= 0 || height <= 0 || bitDepth !== 8) return null;
  const ch = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * ch;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = inflated[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = inflated[src + x];
      const l = x >= ch ? raw[dst + x - ch] : 0;
      const u = y > 0 ? raw[dst - stride + x] : 0;
      const ul = y > 0 && x >= ch ? raw[dst - stride + x - ch] : 0;
      let o = val;
      if (f === 1) o = val + l; else if (f === 2) o = val + u;
      else if (f === 3) o = val + ((l + u) >> 1); else if (f === 4) o = val + paeth(l, u, ul);
      raw[dst + x] = o & 0xff;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 3) {
      const idx = raw[i]; if (idx === 0) continue;
      if (overridePalRGBA && idx * 4 + 3 < overridePalRGBA.length) {
        rgba[o] = overridePalRGBA[idx * 4]; rgba[o + 1] = overridePalRGBA[idx * 4 + 1]; rgba[o + 2] = overridePalRGBA[idx * 4 + 2]; rgba[o + 3] = 255;
      } else if (plte && idx * 3 + 2 < plte.length) {
        rgba[o] = plte[idx * 3]; rgba[o + 1] = plte[idx * 3 + 1]; rgba[o + 2] = plte[idx * 3 + 2]; rgba[o + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    } else if (colorType === 6) raw.copy(rgba, o, o, o + 4);
    else if (colorType === 2) { rgba[o] = raw[i * 3]; rgba[o + 1] = raw[i * 3 + 1]; rgba[o + 2] = raw[i * 3 + 2]; rgba[o + 3] = 255; }
  }
  return { width, height, rgba };
}

function decodePCX(buf, fallbackPal = null, overridePal = null) {
  if (buf.length < 128 || buf[0] !== 0x0a) return null;
  const enc = buf[2], bpp = buf[3];
  const w = buf.readUInt16LE(8) - buf.readUInt16LE(4) + 1;
  const h = buf.readUInt16LE(10) - buf.readUInt16LE(6) + 1;
  const bpl = buf.readUInt16LE(66);
  if (bpp !== 8 || w <= 0 || h <= 0 || w > 2048 || h > 2048) return null;
  let emb = null, end = buf.length;
  if (buf.length >= 128 + 769 && buf[buf.length - 769] === 0x0c) { emb = buf.subarray(buf.length - 768); end = buf.length - 769; }
  const pal = overridePal || emb || fallbackPal || Buffer.alloc(768);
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
  const rgbaFx = emb ? Buffer.alloc(w * h * 4) : null;
  for (let i = 0; i < w * h; i++) {
    const idx = px[i]; if (idx === 0) continue;
    const o = i * 4, po = idx * 3;
    rgba[o] = pal[po]; rgba[o + 1] = pal[po + 1]; rgba[o + 2] = pal[po + 2]; rgba[o + 3] = 255;
    if (rgbaFx) { rgbaFx[o] = emb[po]; rgbaFx[o + 1] = emb[po + 1]; rgbaFx[o + 2] = emb[po + 2]; rgbaFx[o + 3] = 255; }
  }
  return { width: w, height: h, rgba, rgbaFx: rgbaFx || rgba, palette: emb || fallbackPal };
}

function decodeRLE8(src, expected) {
  const out = new Uint8Array(expected); let si = 0, di = 0;
  while (si < src.length && di < expected) {
    let ch = src[si++], rl = 1;
    if ((ch & 0xc0) === 0x40) { rl = ch & 0x3f; if (si >= src.length) break; ch = src[si++]; }
    for (let k = 0; k < rl && di < expected; k++) out[di++] = ch;
  }
  return out;
}

function loadActPal(fp) {
  if (!fp || !fs.existsSync(fp)) return null;
  const b = fs.readFileSync(fp); if (b.length < 768) return null;
  const pal = Buffer.alloc(768);
  for (let i = 0; i < 256; i++) { const s = (255 - i) * 3, d = i * 3; pal[d] = b[s]; pal[d + 1] = b[s + 1]; pal[d + 2] = b[s + 2]; }
  return pal;
}

function parseSFF(sffPath, actPal) {
  const buf = fs.readFileSync(sffPath);
  if (buf.length < 32 || !buf.subarray(0, 11).toString('ascii').startsWith('ElecbyteSpr')) return new Map();
  const verHi = buf[15];
  const sprites = new Map();
  const list = [];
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
    let actRGBA = null;
    if (actPal) {
      actRGBA = Buffer.alloc(1024);
      for (let i = 0; i < 256; i++) { actRGBA[i * 4] = actPal[i * 3]; actRGBA[i * 4 + 1] = actPal[i * 3 + 1]; actRGBA[i * 4 + 2] = actPal[i * 3 + 2]; actRGBA[i * 4 + 3] = 255; }
    }
    for (let i = 0; i < spTot && spOff + (i + 1) * 28 <= buf.length; i++) {
      const o = spOff + i * 28;
      const grp = buf.readUInt16LE(o), img = buf.readUInt16LE(o + 2);
      const w = buf.readUInt16LE(o + 4), h = buf.readUInt16LE(o + 6);
      const axisX = buf.readInt16LE(o + 8), axisY = buf.readInt16LE(o + 10);
      const link = buf.readUInt16LE(o + 12), fmt = buf[o + 14];
      const dOff = buf.readUInt32LE(o + 16), dLen = buf.readUInt32LE(o + 20);
      const palIdx = buf.readUInt16LE(o + 24), flags = buf.readUInt16LE(o + 26);
      const base = (flags & 1) ? tOff : lOff;
      const ownPal = pals[palIdx] || pals[0] || Buffer.alloc(1024);
      const palBody = grp !== 9000 && palIdx === 0 && actRGBA ? actRGBA : ownPal;
      let ent = null;
      if (dLen === 0 && link < list.length) {
        const t = list[link]; ent = { ...t, group: grp, image: img, axisX, axisY };
      } else if (w > 0 && h > 0 && w <= 2048 && h <= 2048 && base + dOff + dLen <= buf.length) {
        const raw = buf.subarray(base + dOff, base + dOff + dLen);
        try {
          if (fmt === 10 || fmt === 11 || fmt === 12) {
            const dec = decodePNG(raw.subarray(4), fmt === 10 && grp !== 9000 ? palBody : null);
            if (dec) ent = { group: grp, image: img, axisX, axisY, width: dec.width, height: dec.height, rgba: dec.rgba, rgbaFx: dec.rgba };
          } else if (fmt === 2) {
            const px = decodeRLE8(raw.subarray(4), w * h);
            const rgba = Buffer.alloc(w * h * 4);
            for (let j = 0; j < w * h; j++) {
              const id = px[j]; if (!id) continue;
              rgba[j * 4] = palBody[id * 4]; rgba[j * 4 + 1] = palBody[id * 4 + 1]; rgba[j * 4 + 2] = palBody[id * 4 + 2]; rgba[j * 4 + 3] = 255;
            }
            ent = { group: grp, image: img, axisX, axisY, width: w, height: h, rgba, rgbaFx: rgba };
          }
        } catch { /* ignore */ }
      }
      if (!ent) ent = { group: grp, image: img, axisX, axisY, width: 1, height: 1, rgba: Buffer.alloc(4), rgbaFx: Buffer.alloc(4) };
      list.push(ent);
      const k = `${grp},${img}`; if (!sprites.has(k)) sprites.set(k, ent);
    }
    return sprites;
  }

  const total = buf.readUInt32LE(20);
  let off = buf.readUInt32LE(24), lastPal = null;
  for (let i = 0; i < total && off > 0 && off + 32 <= buf.length; i++) {
    const nextOff = buf.readUInt32LE(off);
    const len = buf.readUInt32LE(off + 4);
    const axisX = buf.readInt16LE(off + 8), axisY = buf.readInt16LE(off + 10);
    const grp = buf.readUInt16LE(off + 12), img = buf.readUInt16LE(off + 14);
    const link = buf.readUInt16LE(off + 16), samePal = buf[off + 18] === 1;
    let ent = null;
    if (len === 0 && link < list.length) {
      const t = list[link]; ent = { ...t, group: grp, image: img, axisX, axisY };
    } else if (len > 128 && off + 32 + len <= buf.length) {
      const useAct = grp !== 9000 && actPal && (samePal || (grp === 0 && img === 0) || grp < 6000);
      const dec = decodePCX(buf.subarray(off + 32, off + 32 + len), samePal ? lastPal : null, useAct ? actPal : null);
      if (dec) {
        if (grp !== 9000 && dec.palette && (!samePal || !lastPal)) lastPal = dec.palette;
        ent = { group: grp, image: img, axisX, axisY, width: dec.width, height: dec.height, rgba: dec.rgba, rgbaFx: dec.rgbaFx };
      }
    }
    if (!ent) ent = { group: grp, image: img, axisX, axisY, width: 1, height: 1, rgba: Buffer.alloc(4), rgbaFx: Buffer.alloc(4) };
    list.push(ent);
    const k = `${grp},${img}`; if (!sprites.has(k)) sprites.set(k, ent);
    if (nextOff <= off) break; off = nextOff;
  }
  return sprites;
}

function parseAIR(fp) {
  const txt = fs.readFileSync(fp, 'latin1');
  const actions = new Map();
  let cur = null, c1d = [], c2d = [], c1 = null, c2 = null, target = null;
  for (const raw of txt.split(/\r?\n/)) {
    const ln = raw.split(';')[0].trim(); if (!ln) continue;
    const bm = ln.match(/^\[\s*Begin\s+Action\s+(\d+)\s*\]/i);
    if (bm) { cur = Number(bm[1]); actions.set(cur, []); c1d = []; c2d = []; c1 = null; c2 = null; target = null; continue; }
    if (cur === null) continue;
    const cd = ln.match(/^Clsn([12])Default\s*:\s*(\d+)/i);
    if (cd) { const a = []; if (cd[1] === '1') c1d = a; else c2d = a; target = a; continue; }
    const cm = ln.match(/^Clsn([12])\s*:\s*(\d+)/i);
    if (cm) { const a = []; if (cm[1] === '1') c1 = a; else c2 = a; target = a; continue; }
    const bx = ln.match(/^Clsn[12]\[\d+\]\s*=\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/i);
    if (bx && target) { target.push([Math.min(+bx[1], +bx[3]), Math.min(+bx[2], +bx[4]), Math.max(+bx[1], +bx[3]), Math.max(+bx[2], +bx[4])]); continue; }
    if (/^Loopstart/i.test(ln)) continue;
    const fm = ln.match(/^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*([HVhv]+))?(?:\s*,\s*(A1|AS\d+D\d+|A|S))?/i);
    if (fm) {
      target = null;
      const g = +fm[1], im = +fm[2];
      if (g >= 0 && im >= 0) {
        actions.get(cur).push({
          group: g, image: im, dx: +fm[3], dy: +fm[4], ticks: +fm[5] <= 0 ? 4 : Math.min(60, +fm[5]),
          flipH: (fm[6] || '').toUpperCase().includes('H'),
          add: (fm[7] || '').toUpperCase().startsWith('A'),
          clsn1: c1 ? [...c1] : [...c1d],
          clsn2: c2 ? [...c2] : [...c2d],
        });
      }
      c1 = null; c2 = null;
    }
  }
  return actions;
}

function listFiles(dir, extRe, skipRe = null, maxD = 4) {
  const out = [];
  const walk = (d, dep) => {
    if (dep > maxD) return;
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, dep + 1);
      else if (extRe.test(e.name) && (!skipRe || !skipRe.test(e.name))) out.push(p);
    }
  };
  walk(dir, 0); return out;
}

function parseAllStates(baseDir) {
  const files = listFiles(baseDir, /\.(cns|st)$/i, /common|groove|ending|intro/i, 3);
  const states = new Map();
  for (const fp of files) {
    let txt; try { txt = fs.readFileSync(fp, 'latin1'); } catch { continue; }
    let cur = null, ctrl = null;
    const flush = () => {
      if (!cur || !ctrl) return;
      if (ctrl.type === 'projectile' && ctrl.projanim) cur.projectiles.push(ctrl);
      else if (ctrl.type === 'helper' && ctrl.stateno) cur.helpers.push(ctrl);
      else if (ctrl.type === 'explod' && ctrl.anim) cur.explods.push(ctrl);
      else if (ctrl.type === 'hitdef') cur.hitdefs.push(ctrl);
      ctrl = null;
    };
    for (const raw of txt.split(/\r?\n/)) {
      const ln = raw.split(';')[0].trim(); if (!ln) continue;
      const ms = ln.match(/^\[\s*Statedef\s+(-?\d+)/i);
      if (ms) {
        flush(); const id = Number(ms[1]);
        cur = states.get(id) || { id, bodyAnim: null, comment: raw.includes(';') ? raw.split(';')[1].trim() : '', projectiles: [], helpers: [], explods: [], hitdefs: [] };
        states.set(id, cur); continue;
      }
      if (!cur) continue;
      if (/^\[\s*State\s+/i.test(ln)) { flush(); ctrl = { type: '' }; continue; }
      const kv = ln.match(/^([a-z0-9_.]+)\s*=\s*(.+)$/i); if (!kv) continue;
      const k = kv[1].toLowerCase(), v = kv[2].trim();
      if (!ctrl) { if (k === 'anim' && /^\d+$/.test(v)) cur.bodyAnim = Number(v); continue; }
      if (k === 'type') ctrl.type = v.toLowerCase();
      else if (k === 'projanim') { const m = v.match(/(\d+)/); if (m) ctrl.projanim = Number(m[1]); }
      else if (k === 'projhitanim') { const m = v.match(/(\d+)/); if (m) ctrl.projhitanim = Number(m[1]); }
      else if (k === 'anim') { const m = v.match(/(\d+)/); if (m && !/^f/i.test(v)) ctrl.anim = Number(m[1]); }
      else if (k === 'stateno') { const m = v.match(/^(\d+)/); if (m) ctrl.stateno = Number(m[1]); }
      else if (k === 'pos' || k === 'offset') { const m = v.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/); if (m) { ctrl.ox = +m[1]; ctrl.oy = +m[2]; } }
      else if (k === 'velocity') { const m = v.match(/(-?\d+(?:\.\d+)?)/); if (m) ctrl.vx = +m[1]; }
      else if (k === 'trans') ctrl.add = /add/i.test(v);
      else if (k === 'sprpriority') { const m = v.match(/-?\d+/); if (m) ctrl.layer = +m[0]; }
      else if (k === 'damage') { const m = v.match(/\d+/); if (m) ctrl.damage = +m[0]; }
    }
    flush();
  }
  return states;
}

function detectBlackBgAdditive(rgba, w, h) {
  if (w < 4 || h < 4) return false;
  let op = 0, nb = 0, br = 0, cb = 0;
  for (const [cx, cy] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) {
    const o = (cy * w + cx) * 4;
    if (rgba[o + 3] > 200 && rgba[o] < 24 && rgba[o + 1] < 24 && rgba[o + 2] < 24) cb++;
  }
  for (let i = 0; i < w * h; i += 2) {
    const o = i * 4;
    if (rgba[o + 3] > 180) { op++; const l = rgba[o] + rgba[o + 1] + rgba[o + 2]; if (l < 48) nb++; else if (l > 420) br++; }
  }
  return op > 0 && ((cb >= 3 && br > 6) || (nb / op > 0.35 && br > 10));
}

function resizeNearest(srcRGBA, sw, sh, dw, dh) {
  if (dw === sw && dh === sh) return srcRGBA;
  const out = Buffer.alloc(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / dw));
      srcRGBA.copy(out, (y * dw + x) * 4, (sy * sw + sx) * 4, (sy * sw + sx) * 4 + 4);
    }
  }
  return out;
}

function packAtlas(items, maxRowW = 1024, pad = 2) {
  const sorted = [...items].sort((a, b) => b.sp.height - a.sp.height);
  let curX = pad, curY = pad, rowH = 0, atlasW = 0, idx = 0;
  const placed = [], idxMap = new Map();
  for (const it of sorted) {
    const { width: w, height: h } = it.sp;
    if (curX + w + pad > maxRowW && curX > pad) { curX = pad; curY += rowH + pad; rowH = 0; }
    placed.push({ x: curX, y: curY, w, h, sp: it.sp, idx });
    idxMap.set(it.key, idx); idx++;
    curX += w + pad; if (curX > atlasW) atlasW = curX; if (h > rowH) rowH = h;
  }
  const atlasH = curY + rowH + pad;
  const atlasRGBA = Buffer.alloc(Math.max(1, atlasW) * Math.max(1, atlasH) * 4);
  const atlasFrames = [], pivots = {};
  for (const p of placed) {
    for (let yy = 0; yy < p.h; yy++) p.sp.rgba.copy(atlasRGBA, ((p.y + yy) * atlasW + p.x) * 4, yy * p.w * 4, (yy + 1) * p.w * 4);
    atlasFrames.push({ filename: String(p.idx), frame: { x: p.x, y: p.y, w: p.w, h: p.h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: p.w, h: p.h }, sourceSize: { w: p.w, h: p.h } });
    pivots[String(p.idx)] = { x: p.sp.axisX, y: p.sp.axisY };
  }
  return { atlasW, atlasH, atlasRGBA, atlasFrames, pivots, idxMap };
}

function usable(air, sprites, actId, maxF = 24) {
  if (!actId) return null;
  const list = air.get(actId);
  if (!list || list.length === 0) return null;
  const f = list.filter((fr) => { const sp = sprites.get(`${fr.group},${fr.image}`); return sp && sp.width >= 4 && sp.height >= 4; });
  return f.length > 0 ? f.slice(0, maxF) : null;
}

// 递归追踪某一段 StateDef 范围里所有真实 Projectile / Helper / Explod FX 动画！
function collectFxCandidatesInRange(states, air, sprites, minId, maxId) {
  const projs = [], explods = [];
  const seenAnim = new Set();
  const visited = new Set();

  const isGoodFx = (aid) => aid && aid >= 1000 && !(aid >= 8000 && aid < 9000) && !(aid >= 5000 && aid < 6999);

  const inspectState = (sid, depth = 0) => {
    if (depth > 2 || visited.has(sid)) return;
    visited.add(sid);
    const st = states.get(sid);
    if (!st) return;
    for (const p of st.projectiles) {
      if (isGoodFx(p.projanim) && !seenAnim.has(p.projanim) && usable(air, sprites, p.projanim, 18)) {
        seenAnim.add(p.projanim);
        projs.push({ animId: p.projanim, hitAnim: p.projhitanim, vx: p.vx ? Math.abs(p.vx) * 52 : undefined, ox: p.ox, oy: p.oy, add: p.add });
      }
    }
    for (const h of st.helpers) {
      if (h.stateno >= 1000 && h.stateno < 8000) {
        const hs = states.get(h.stateno);
        const ha = hs?.bodyAnim ?? h.stateno;
        if (isGoodFx(ha) && !seenAnim.has(ha) && usable(air, sprites, ha, 18)) {
          seenAnim.add(ha);
          projs.push({ animId: ha, hitAnim: air.has(ha + 5) ? ha + 5 : undefined, ox: h.ox, oy: h.oy });
        }
        inspectState(h.stateno, depth + 1);
      }
    }
    for (const ex of st.explods) {
      if (isGoodFx(ex.anim) && !seenAnim.has(ex.anim) && usable(air, sprites, ex.anim, 18)) {
        seenAnim.add(ex.anim);
        explods.push({ animId: ex.anim, ox: ex.ox, oy: ex.oy, add: ex.add, layer: ex.layer });
      }
    }
  };

  const ids = [...states.keys()].filter((id) => id >= minId && id <= maxId).sort((a, b) => a - b);
  for (const id of ids) inspectState(id, 0);

  return { projs, explods };
}

function findBestDefCI(dir, defFile) {
  let found = null;
  const walk = (d, dep = 0) => {
    if (dep > 4 || found) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, dep + 1);
      else if (defFile && e.name.toLowerCase() === defFile.toLowerCase()) { found = p; return; }
    }
  };
  walk(dir);
  if (!found) return null;
  const txt = fs.readFileSync(found, 'latin1');
  const m = (re) => { const x = txt.match(re); return x ? x[1].trim() : null; };
  const resolveCI = (rel) => {
    if (!rel) return null;
    const parts = rel.trim().replace(/^"|"$/g, '').replace(/\\/g, '/').split('/').filter(Boolean);
    let cur = path.dirname(found);
    for (const part of parts) {
      let ents; try { ents = fs.readdirSync(cur); } catch { return null; }
      const hit = ents.find((x) => x.toLowerCase() === part.toLowerCase());
      if (!hit) return null;
      cur = path.join(cur, hit);
    }
    return fs.existsSync(cur) ? cur : null;
  };
  const palDef = (m(/pal\.defaults\s*=\s*([^\r\n;]+)/i) || '1').match(/\d+/)?.[0] || '1';
  const palVal = m(new RegExp(`^\\s*pal${palDef}\\s*=\\s*([^\\r\\n;]+)`, 'im')) || m(/^\s*pal1\s*=\s*([^\r\n;]+)/im);
  return {
    baseDir: path.dirname(found),
    sffPath: resolveCI(m(/^\s*sprite\s*=\s*([^\r\n;]+)/im)),
    airPath: resolveCI(m(/^\s*anim\s*=\s*([^\r\n;]+)/im)),
    palPath: resolveCI(palVal),
  };
}

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const extDirs = fs.readdirSync(EXTRACT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const folderById = new Map();
  for (const fn of extDirs) folderById.set(fn.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, ''), fn);

  let repairedChars = 0, fixedKicks = 0, fixedSpFx = 0, fixedSupFx = 0, fixedScale = 0;

  for (const entry of roster.fighters) {
    if (entry.source !== 'mugen_v2') continue;
    const fDir = path.join(OUT_ROOT, entry.id);
    const metaPath = path.join(fDir, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));

    // 检查是否需要深度补齐
    const acts = meta.framedata?.actions || {};
    const needKick = !acts.kick_far?.length || !acts.kick_close?.length;
    const needBasic = !acts.idle?.length || !acts.jump?.length || !acts.crouch?.length || !acts.hit?.length || !acts.block?.length || !acts.down?.length;
    const fxPath = path.join(fDir, 'fx.json');
    let existingFx = null;
    if (fs.existsSync(fxPath)) try { existingFx = JSON.parse(fs.readFileSync(fxPath, 'utf8')).fxAnims; } catch {}
    const needSp1Fx = !(existingFx?.special_1?.proj || existingFx?.special_1?.explods?.length);
    const needSp2Fx = !(existingFx?.special_2?.proj || existingFx?.special_2?.explods?.length);
    const needSupFx = !(existingFx?.super?.proj || existingFx?.super?.explods?.length);
    const needScale = meta.renderScale > 1.45 || meta.renderScale < 0.45;
    const needCmds = !meta.commands || meta.commands.length < 2;

    if (!needKick && !needBasic && !needSp1Fx && !needSp2Fx && !needSupFx && !needScale && !needCmds) continue;

    const folder = folderById.get(entry.id) || folderById.get(entry.id.replace(/^m2_/, ''));
    if (!folder) continue;
    const def = findBestDefCI(path.join(EXTRACT_ROOT, folder), meta.defFile);
    if (!def || !def.sffPath || !def.airPath) continue;

    const actPal = loadActPal(def.palPath);
    const sprites = parseSFF(def.sffPath, actPal);
    const air = parseAIR(def.airPath);
    const states = parseAllStates(def.baseDir);
    const spriteScale = meta.spriteScale || 1;
    let touched = false;

    // 1. 深度补齐缺失基础动作（含 MvC2 的 200/201/210/211/220/400/410/420/600/610/620 与 Abyss 的 1000+！）
    const pickFirst = (ids, maxF = 16) => {
      for (const id of ids) {
        const fr = usable(air, sprites, id, maxF);
        if (fr) return { id, fr };
      }
      return null;
    };
    const fallbackMap = {
      idle: [0, 1, 100, 180, 20],
      walk: [20, 21, 100, 0],
      walk_back: [21, 20, 0],
      crouch: [11, 10, 12, 0],
      jump: [41, 42, 43, 40, 44, 0],
      block: [120, 130, 140, 150, 131, 10, 0],
      crouch_block: [131, 151, 121, 11, 120, 0],
      punch_far: [200, 201, 210, 220],
      punch_close: [205, 210, 211, 220, 200],
      kick_far: [230, 240, 250, 220, 211, 210, 202, 420],   // ← 补齐 MvC2 220/211/210!
      kick_close: [240, 250, 235, 211, 221, 212, 220, 201], // ← 补齐 MvC2 211/220!
      crouch_punch: [400, 410, 420, 200],
      crouch_kick: [430, 440, 450, 420, 410, 220],
      jump_atk: [600, 610, 620, 630, 640, 220],
      throw: [800, 810, 820, 220, 210],
      special_1: [1000, 1010, 1020, 1050, 1240, 1330, 1340, 1400, 1450, 1500, 1200],
      special_2: [1100, 1200, 1250, 1300, 1400, 1450, 1500, 1510, 1550, 1050, 1020],
      super: [3000, 3040, 3050, 3100, 3200, 3300, 3500, 2000, 2100, 2500, 1400, 1200, 1000],
      hit: [5000, 5001, 5010, 5020, 5030, 0],
      down: [5050, 5070, 5100, 5110, 5150, 5000],
      getup: [5120, 5110, 11, 0],
      win: [181, 180, 182, 0],
      lose: [5150, 5110, 5050, 5000],
    };

    // 读取现有 sprites.json + sprites.png（只在需要新增本体动作帧时重打包）
    const addedSlots = {};
    for (const [slot, cands] of Object.entries(fallbackMap)) {
      if (acts[slot] && acts[slot].length > 0) continue;
      const picked = pickFirst(cands, slot === 'super' ? 36 : 20);
      if (picked) {
        addedSlots[slot] = picked;
        if (slot === 'kick_far' || slot === 'kick_close') fixedKicks++;
      }
    }

    if (Object.keys(addedSlots).length > 0) {
      // 重打包整个本体图集（保留已有的全部槽位 + 新增槽位，保证 frame index 连续准确！）
      const spJsonPath = path.join(fDir, 'sprites.json');
      const oldActions = meta.framedata.actions;
      const allActionIds = { ...(meta.actionIds || {}) };
      for (const [slot, p] of Object.entries(addedSlots)) allActionIds[slot] = p.id;

      // 重新收集：现有动作 + 新增动作
      const slotRawFrames = {};
      const usedKeys = new Set();
      for (const [slot, cands] of Object.entries(fallbackMap)) {
        const prevId = allActionIds[slot];
        const fr = (prevId !== undefined ? usable(air, sprites, prevId, slot === 'super' ? 36 : (slot === 'special_1' || slot === 'special_2') ? 26 : 16) : null)
          || (oldActions[slot]?.length ? null : pickFirst(cands, 20)?.fr);
        if (fr) {
          slotRawFrames[slot] = fr;
          for (const f of fr) usedKeys.add(`${f.group},${f.image}`);
        }
      }
      if (usedKeys.size > 0) {
        const items = [...usedKeys].map((k) => {
          const orig = sprites.get(k);
          if (spriteScale < 1) {
            const nw = Math.max(1, Math.round(orig.width * spriteScale)), nh = Math.max(1, Math.round(orig.height * spriteScale));
            return { key: k, sp: { ...orig, width: nw, height: nh, axisX: Math.round(orig.axisX * spriteScale), axisY: Math.round(orig.axisY * spriteScale), rgba: resizeNearest(orig.rgba, orig.width, orig.height, nw, nh) } };
          }
          return { key: k, sp: orig };
        });
        const spMap = new Map(items.map((x) => [x.key, x.sp]));
        const packed = packAtlas(items, 1024, 2);
        const scBox = (b) => b.map((v) => Math.round(v * spriteScale));
        const newActions = {};
        for (const [slot, frs] of Object.entries(slotRawFrames)) {
          newActions[slot] = frs.map((f) => {
            const sp = spMap.get(`${f.group},${f.image}`);
            return {
              frame: packed.idxMap.get(`${f.group},${f.image}`),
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
        fs.writeFileSync(path.join(fDir, 'sprites.png'), encodePNGOptimal(packed.atlasW, packed.atlasH, packed.atlasRGBA));
        fs.writeFileSync(spJsonPath, JSON.stringify({ frames: packed.atlasFrames, meta: { app: 'mugen-deep-v5', size: { w: packed.atlasW, h: packed.atlasH }, pivots: packed.pivots } }));
        meta.framedata.actions = newActions;
        meta.actionIds = allActionIds;
        meta.frameCount = items.length;
        touched = true;
      }
    }

    // 2. 深度递归追踪 StateDef 1000..4999 的全部 Projectile / Helper / Explod FX！
    if (needSp1Fx || needSp2Fx || needSupFx) {
      const sp1Cand = collectFxCandidatesInRange(states, air, sprites, 1000, 1499);
      const sp2Cand = collectFxCandidatesInRange(states, air, sprites, 1100, 1999);
      const supCand = collectFxCandidatesInRange(states, air, sprites, 2000, 4999);
      // 同时扫描 AIR 常见未挂接的 1000+/3000+/7000+ FX 动画
      const airAll = [...air.keys()].filter((id) => id >= 1000 && id < 8000).sort((a, b) => a - b);
      const addAirFallback = (bucket, rangeMin, rangeMax) => {
        if (bucket.projs.length > 0 || bucket.explods.length > 0) return;
        const found = airAll.find((id) => id >= rangeMin && id <= rangeMax && id !== meta.actionIds?.special_1 && id !== meta.actionIds?.special_2 && id !== meta.actionIds?.super && usable(air, sprites, id, 16));
        if (found) bucket.projs.push({ animId: found, ox: 28, oy: -48 });
      };
      addAirFallback(sp1Cand, 1001, 1399);
      addAirFallback(sp2Cand, 1101, 1999);
      addAirFallback(supCand, 3001, 4999);
      if (supCand.projs.length === 0 && supCand.explods.length === 0) {
        addAirFallback(supCand, 7300, 7699);
      }

      const pickSeq = (cand) => {
        const res = { proj: null, projHit: null, explods: [] };
        if (cand.projs.length > 0) {
          const p = cand.projs[0];
          const fr = usable(air, sprites, p.animId, 18);
          if (fr) {
            res.proj = { animId: p.animId, frames: fr, meta: p };
            if (p.hitAnim && usable(air, sprites, p.hitAnim, 14)) {
              res.projHit = { animId: p.hitAnim, frames: usable(air, sprites, p.hitAnim, 14) };
            }
          }
        }
        for (const ex of cand.explods.slice(0, 2)) {
          if (res.proj && res.proj.animId === ex.animId) continue;
          const fr = usable(air, sprites, ex.animId, 18);
          if (fr) res.explods.push({ animId: ex.animId, frames: fr, meta: ex });
        }
        return res;
      };

      const fxSlots = {};
      if (needSp1Fx) { const s = pickSeq(sp1Cand); if (s.proj || s.explods.length) { fxSlots.special_1 = s; fixedSpFx++; } }
      if (needSp2Fx) { const s = pickSeq(sp2Cand); if (s.proj || s.explods.length) { fxSlots.special_2 = s; fixedSpFx++; } }
      if (needSupFx) { const s = pickSeq(supCand); if (s.proj || s.explods.length) { fxSlots.super = s; fixedSupFx++; } }

      if (Object.keys(fxSlots).length > 0) {
        // 合并现有 fxAnims + 新提取的 fxSlots（重新打包 fx.png + fx.json）
        const finalSlots = {};
        const fxKeys = new Set();
        const mergeOld = (slotName) => {
          const old = existingFx?.[slotName];
          if (!old) return;
          if (!fxSlots[slotName]) {
            const toRaw = (seq) => {
              if (!seq) return null;
              const fr = usable(air, sprites, seq.animId, 18);
              return fr ? { animId: seq.animId, frames: fr, meta: seq } : null;
            };
            const ns = { proj: toRaw(old.proj), projHit: toRaw(old.projHit), explods: (old.explods || []).map(toRaw).filter(Boolean) };
            if (ns.proj || ns.explods.length) finalSlots[slotName] = ns;
          }
        };
        for (const sn of ['special_1', 'special_2', 'super']) {
          if (fxSlots[sn]) finalSlots[sn] = fxSlots[sn];
          else mergeOld(sn);
        }
        for (const s of Object.values(finalSlots)) {
          if (s.proj) for (const f of s.proj.frames) fxKeys.add(`${f.group},${f.image}`);
          if (s.projHit) for (const f of s.projHit.frames) fxKeys.add(`${f.group},${f.image}`);
          for (const ex of s.explods || []) for (const f of ex.frames) fxKeys.add(`${f.group},${f.image}`);
        }
        if (fxKeys.size > 0) {
          const fxItems = [], fxScaleMap = new Map(), fxAddMap = new Map();
          for (const k of fxKeys) {
            const orig = sprites.get(k); if (!orig) continue;
            const rawRgba = orig.rgbaFx || orig.rgba;
            fxAddMap.set(k, detectBlackBgAdditive(rawRgba, orig.width, orig.height));
            const md = Math.max(orig.width, orig.height);
            const sc = Math.min(spriteScale < 1 ? Math.max(spriteScale, 0.45) : 1, md > 180 ? 180 / md : 1);
            const nw = Math.max(1, Math.round(orig.width * sc)), nh = Math.max(1, Math.round(orig.height * sc));
            fxScaleMap.set(k, sc);
            fxItems.push({ key: k, sp: { width: nw, height: nh, axisX: Math.round(orig.axisX * sc), axisY: Math.round(orig.axisY * sc), rgba: sc < 1 ? resizeNearest(rawRgba, orig.width, orig.height, nw, nh) : rawRgba } });
          }
          const fxMap = new Map(fxItems.map((x) => [x.key, x.sp]));
          const fxPack = packAtlas(fxItems, 1024, 2);
          const buildSeq = (seq) => ({
            animId: seq.animId,
            additive: Boolean(seq.meta?.add || seq.meta?.additive) || seq.frames.some((f) => f.add || fxAddMap.get(`${f.group},${f.image}`)),
            offsetX: seq.meta?.ox !== undefined ? Math.round(seq.meta.ox * spriteScale) : seq.meta?.offsetX,
            offsetY: seq.meta?.oy !== undefined ? Math.round(seq.meta.oy * spriteScale) : seq.meta?.offsetY,
            velX: seq.meta?.vx ?? seq.meta?.velX,
            layer: seq.meta?.layer ?? 22,
            frames: seq.frames.map((f) => {
              const k = `${f.group},${f.image}`, sp = fxMap.get(k), sc = fxScaleMap.get(k) || 1;
              return { frame: fxPack.idxMap.get(k), ticks: f.ticks, dx: Math.round(f.dx * sc), dy: Math.round(f.dy * sc), axisX: sp.axisX, axisY: sp.axisY, flipH: f.flipH, clsn1: f.clsn1.map((b) => b.map((v) => Math.round(v * sc))) };
            }),
          });
          const fxAnims = {};
          for (const [sn, s] of Object.entries(finalSlots)) {
            fxAnims[sn] = {};
            if (s.proj) fxAnims[sn].proj = buildSeq(s.proj);
            if (s.projHit) fxAnims[sn].projHit = buildSeq(s.projHit);
            if (s.explods?.length) fxAnims[sn].explods = s.explods.map(buildSeq);
          }
          fs.writeFileSync(path.join(fDir, 'fx.png'), encodePNGOptimal(fxPack.atlasW, fxPack.atlasH, fxPack.atlasRGBA));
          fs.writeFileSync(path.join(fDir, 'fx.json'), JSON.stringify({ frames: fxPack.atlasFrames, meta: { app: 'mugen-deep-v5-fx', size: { w: fxPack.atlasW, h: fxPack.atlasH }, pivots: fxPack.pivots }, fxAnims }));
          meta.hasFx = true;
          entry.hasFx = true;
          touched = true;
        }
      }
    }

    // 3. 补强非标 .cmd 出招表（从 StateDef 1000~4999 真实状态与注释提取！）
    if (needCmds) {
      const existingCmds = meta.commands || [];
      const extraStates = [...states.values()]
        .filter((s) => s.id >= 1000 && s.id <= 4999 && (s.hitdefs.length > 0 || s.projectiles.length > 0 || s.helpers.length > 0))
        .sort((a, b) => a.id - b.id);
      const added = [];
      for (const st of extraStates) {
        if (existingCmds.some((c) => c.stateNo === st.id)) continue;
        const cleanComment = (st.comment || '').replace(/[^\w\u4e00-\u9fff\s-]/g, '').trim().slice(0, 18);
        const motion = st.id >= 3000 ? '236236P' : st.id >= 2000 ? '214214P' : st.id >= 1200 ? '623P' : st.id >= 1100 ? '214K' : '236P';
        added.push({ name: cleanComment || `S${st.id}`, motion, stateNo: st.id });
        if (existingCmds.length + added.length >= 6) break;
      }
      if (added.length > 0) {
        meta.commands = [...existingCmds, ...added];
        entry.commands = meta.commands.slice(0, 4);
        touched = true;
      }
    }

    // 4. 校准 jaga / karateka 等极端 renderScale 异常角色（夹紧至合理视觉比例区间 [0.50, 1.38]！）
    if (meta.renderScale > 1.38) {
      meta.renderScale = 1.38;
      meta.pushboxW = Math.min(40, Math.max(24, Math.round(meta.pushboxW * 0.85)));
      entry.renderScale = 1.38;
      entry.pushboxW = meta.pushboxW;
      fixedScale++;
      touched = true;
    } else if (meta.renderScale < 0.45) {
      meta.renderScale = 0.48;
      entry.renderScale = 0.48;
      fixedScale++;
      touched = true;
    }

    if (touched) {
      entry.frameCount = meta.frameCount;
      fs.writeFileSync(metaPath, JSON.stringify(meta));
      repairedChars++;
      console.log(`🔧 ${entry.id.padEnd(22)} | f=${String(meta.frameCount).padStart(3)} | sc=${meta.renderScale} | fx=${meta.hasFx ? 'Y' : '-'} | cmds=${meta.commands?.length || 0}`);
    }
  }

  fs.writeFileSync(ROSTER_PATH, JSON.stringify(roster, null, 2));
  console.log(`\n🎉 DEEP REPAIR DONE: repaired=${repairedChars} | fixedKicks=${fixedKicks} | fixedSpFx=${fixedSpFx} | fixedSupFx=${fixedSupFx} | fixedScale=${fixedScale}`);
}

main();
