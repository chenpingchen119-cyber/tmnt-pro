#!/usr/bin/env node
/**
 * M.U.G.E.N .snd 角色语音（台词/呼喊）& 技能音效全自动提取器（零依赖，纯 Node.js）
 *
 * 提取每个角色的专属语音与音效槽位：
 *   intro, win, punch, kick, special_1, special_2, super, hurt, ko
 * 自动压缩为轻量 Web WAV（12kHz 8-bit mono PCM，自动去静音 + 峰值归一化），
 * 输出到 public/assets/audio/voices/<key>/<slot>.wav 与 manifest.json。
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const INPUT_ROOT = path.join(ROOT, 'mugen_input');
const OUT_ROOT = path.join(ROOT, 'public', 'assets', 'audio', 'voices');
const TARGET_SR = 12000;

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

// 给非 MUGEN 角色映射同源角色语音（让 71 名角色尽可能全部拥有专属台词与技能音效！）
const VOICE_ALIASES = {
  ssf2_ryu: 'cvsryu',
  ssf2_ken: 'cvsken',
  ssf2_chunli: 'cvschunli',
  ssf2_guile: 'cvsguile',
  ssf2_cammy: 'cvscammy',
  ssf2_feilong: 'cvsfeilong',
  ssf2_zangief: 'cvszangief',
  ssf2_vega: 'cvsvega',
  ssf2_mbison: 'cvsvega',
  ssf2_sagat: 'cvsgeese',
  ssf2_balrog: 'cvssieger',
  ssf2_blanka: 'hothead',
  ssf2_deejay: 'cvsbenimaru',
  ssf2_dhalsim: 'cvsgen',
  ssf2_ehonda: 'cvszangief',
  sf_guile: 'cvsguile',
  sf_viga: 'cvsvega',
  chunli: 'cvschunli',
  tmnt3_leo: 'leo',
  tmnt3_raph: 'raph',
  tmnt3_don: 'don',
  tmnt3_mikey: 'mikey',
  tmnt3_super_shredder: 'shredder',
  tmnt3_rahzar: 'hothead',
  tmnt3_slash: 'casey',
  janifer: 'cvscammy',
  jean: 'cvskarin',
  marry: 'cvsking',
  niny: 'cvsjuni',
  ramma: 'cvssakura',
  sugico: 'cvsathena',
  vivian: 'cvshotaru',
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

function findFile(dir, extRe, skipRe = null) {
  let found = null;
  function walk(d, dep) {
    if (dep > 3 || found) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p, dep + 1);
      else if (extRe.test(ent.name) && (!skipRe || !skipRe.test(ent.name))) {
        found = p;
        return;
      }
    }
  }
  walk(dir, 0);
  return found;
}

function listFiles(dir, extRe, skipRe = null) {
  const out = [];
  function walk(d, dep) {
    if (dep > 3) return;
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p, dep + 1);
      else if (extRe.test(ent.name) && (!skipRe || !skipRe.test(ent.name))) out.push(p);
    }
  }
  walk(dir, 0);
  return out;
}

// 解析 ElecbyteSnd v1 -> Map<"group,index", Buffer(wav)>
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
      const wav = buf.subarray(off + 16, off + 16 + len);
      const key = `${grp},${idx}`;
      if (!map.has(key)) map.set(key, wav);
    }
    if (nextOff <= off) break;
    off = nextOff;
  }
  return map;
}

// 解析 WAV -> Float32Array mono [-1..1] + sampleRate
function decodeWav(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let pos = 12;
  let audioFmt = 1, channels = 1, sampleRate = 22050, bits = 16;
  let dataStart = -1, dataLen = 0;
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
  if (audioFmt !== 1 || dataStart < 0 || dataLen <= 0 || channels < 1 || sampleRate <= 0) return null;
  if (bits !== 8 && bits !== 16) return null;

  const bytesPerSample = bits / 8;
  const frameBytes = bytesPerSample * channels;
  const frames = Math.floor(dataLen / frameBytes);
  if (frames < 64) return null;

  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    const base = dataStart + i * frameBytes;
    for (let c = 0; c < channels; c++) {
      if (bits === 8) sum += (buf[base + c] - 128) / 128;
      else sum += buf.readInt16LE(base + c * 2) / 32768;
    }
    mono[i] = sum / channels;
  }
  return { samples: mono, sampleRate };
}

// 压缩并编码为 12kHz 8-bit unsigned mono PCM WAV
function encodeCompactWav(decoded, maxSec) {
  const { samples, sampleRate } = decoded;
  // 去头尾静音
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak < 0.015) return null; // 近乎纯静音

  const thr = peak * 0.04;
  let start = 0;
  while (start < samples.length - 1 && Math.abs(samples[start]) < thr) start++;
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < thr) end--;

  const pad = Math.floor(sampleRate * 0.015);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad);

  const trimmedLen = Math.min(end - start + 1, Math.floor(sampleRate * maxSec));
  if (trimmedLen < 120) return null;

  const outSr = Math.min(sampleRate, TARGET_SR);
  const ratio = sampleRate / outSr;
  const outLen = Math.max(64, Math.floor(trimmedLen / ratio));
  const outBuf = Buffer.alloc(44 + outLen);

  // RIFF/WAVE header
  outBuf.write('RIFF', 0, 'ascii');
  outBuf.writeUInt32LE(36 + outLen, 4);
  outBuf.write('WAVE', 8, 'ascii');
  outBuf.write('fmt ', 12, 'ascii');
  outBuf.writeUInt32LE(16, 16);
  outBuf.writeUInt16LE(1, 20); // PCM
  outBuf.writeUInt16LE(1, 22); // mono
  outBuf.writeUInt32LE(outSr, 24);
  outBuf.writeUInt32LE(outSr, 28); // byteRate
  outBuf.writeUInt16LE(1, 32); // blockAlign
  outBuf.writeUInt16LE(8, 34); // bitsPerSample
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

// 解析 CNS/ST 中各状态引用的 PlaySnd (group, index)
function parsePlaySndByState(charDir) {
  const files = listFiles(charDir, /\.(cns|st)$/i, /common|groove|ending|intro/i);
  const byState = new Map(); // stateId -> Array<[grp, idx]>
  for (const fp of files) {
    const txt = fs.readFileSync(fp, 'utf8');
    let curState = null;
    let isPlaySnd = false;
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
          const g = Number(mv[1]), id = Number(mv[2]);
          if (!byState.has(curState)) byState.set(curState, []);
          byState.get(curState).push(`${g},${id}`);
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

  // 1. 优先从状态机真实 PlaySnd 引用的音频里挑选（且剔除常见公共脚步/通用打击音 20,x / 40,x / 1,x / 5,x）
  const isGenericSfx = (k) => {
    const [g] = k.split(',').map(Number);
    return g === 40 || g === 52 || g === 105 || g === 106;
  };
  const cand = [];
  for (const st of stateLists[slot] || []) {
    const list = byState.get(st);
    if (!list) continue;
    for (const k of list) {
      if (sndMap.has(k) && !isGenericSfx(k) && !cand.includes(k)) cand.push(k);
    }
  }
  // 对于技能/大招，优先选择声音最长（更像角色喊招台词而不是短促“咚”声）的条目
  if (['intro', 'win', 'special_1', 'special_2', 'super', 'ko'].includes(slot) && cand.length > 1) {
    cand.sort((a, b) => (sndMap.get(b)?.length || 0) - (sndMap.get(a)?.length || 0));
  }
  for (const k of cand) {
    if (sndMap.has(k)) return k;
  }
  // 2. 回退到标准 MUGEN 编号
  for (const k of fallbackKeys[slot] || []) {
    if (sndMap.has(k)) return k;
  }
  return null;
}

function run() {
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  const dirs = fs.readdirSync(INPUT_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  const manifest = { version: 1, fighters: {}, aliases: VOICE_ALIASES };
  let totalFiles = 0;
  let totalBytes = 0;

  for (const d of dirs) {
    const key = BATCH_KEY_MAP[d.name] || d.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const dir = path.join(INPUT_ROOT, d.name);
    const sndPath = findFile(dir, /\.snd$/i);
    if (!sndPath) { console.log(`⚠️ ${key}: no .snd`); continue; }

    let sndMap;
    try {
      sndMap = parseSND(sndPath);
    } catch (e) {
      console.log(`⚠️ ${key}: ${e.message}`);
      continue;
    }

    const byState = parsePlaySndByState(dir);
    const charOut = path.join(OUT_ROOT, key);
    fs.mkdirSync(charOut, { recursive: true });
    const slots = {};
    const usedSndKeys = new Set();

    for (const slot of ['intro', 'win', 'punch', 'kick', 'special_1', 'special_2', 'super', 'hurt', 'ko']) {
      let sndKey = pickSoundForSlot(slot, byState, sndMap);
      // 尽量避免重复同一个音效文件
      if (!sndKey || (usedSndKeys.has(sndKey) && ['special_1', 'special_2', 'super'].includes(slot))) {
        // 在同组里找一个未使用的替代音
        const alt = [...sndMap.keys()].filter((k) => !usedSndKeys.has(k) && sndMap.get(k).length > 3500);
        if (alt.length > 0 && !sndKey) sndKey = alt[0];
      }
      if (!sndKey) continue;
      const rawWav = sndMap.get(sndKey);
      const dec = decodeWav(rawWav);
      if (!dec) continue;
      const packed = encodeCompactWav(dec, SLOT_MAX_SEC[slot] || 1.0);
      if (!packed) continue;
      fs.writeFileSync(path.join(charOut, `${slot}.wav`), packed);
      slots[slot] = `${key}/${slot}.wav`;
      usedSndKeys.add(sndKey);
      totalFiles++;
      totalBytes += packed.length;
    }

    manifest.fighters[key] = slots;
    console.log(`🔊 ${key.padEnd(14)} | clips=${String(Object.keys(slots).length).padStart(2)} | ${Object.keys(slots).join(',')}`);
  }

  fs.writeFileSync(path.join(OUT_ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\n🎉 SND EXTRACT DONE! fighters=${Object.keys(manifest.fighters).length} clips=${totalFiles} total=${(totalBytes / 1024 / 1024).toFixed(2)}MB`);
}

run();
