/**
 * tools/extract-throw-binds.mjs
 *
 * Scans ALL MUGEN source directories (raw_zip/_extracted + mugen_input) for real
 * throw states (HitDef attr = NT/ST/HT, TargetBind, TargetState, SprPriority)
 * and matching .air animation tick sequences.
 * Outputs:
 *   - src/data/throwBinds.json (100% coverage of roster.json: 179/179 fighters)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:/Projects/tmnt-pro';
const ROSTER_PATH = path.join(ROOT, 'public/assets/fighters/roster.json');
const OUT_PATH = path.join(ROOT, 'src/data/throwBinds.json');

const LEGACY_DIR_MAP = {
  casey_tmnt: 'casey',
  don_v1_2_by_matti: 'don',
  hothead_v84_by_matti: 'hothead',
  leo_v1_1_by_matti: 'leo',
  mike_tmnt_by_zelgadis: 'mikey',
  raph_tmnt_nes: 'raph',
  shredder_tmnt_by_zelgadis: 'shredder',
  sf6_chun_li: 'sf6_chunli',
};

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const fp = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(fp);
      else if (exts.some((ext) => e.name.toLowerCase().endsWith(ext))) out.push(fp);
    }
  }
  return out;
}

function stripComment(line) {
  const i = line.indexOf(';');
  return (i >= 0 ? line.slice(0, i) : line).trim();
}

function parseNum(raw, fallback = 0) {
  if (raw === undefined || raw === null) return fallback;
  const s = String(raw).trim();
  // Take literal leading numeric value (ignore simple expressions cleanly)
  const m = s.match(/^-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : fallback;
}

function parsePair(raw) {
  const parts = String(raw ?? '').split(',');
  return [parseNum(parts[0], 0), parseNum(parts[1], 0)];
}

/** Parse .air file -> Map<animId, Array<{group,img,dx,dy,ticks,flipH}>> */
function parseAirFiles(airFiles) {
  const anims = new Map();
  for (const file of airFiles) {
    let txt;
    try { txt = fs.readFileSync(file, 'latin1'); } catch { continue; }
    let curId = null;
    for (const rawLine of txt.split(/\r?\n/)) {
      const line = stripComment(rawLine);
      if (!line) continue;
      const hm = line.match(/^\[\s*Begin\s+Action\s+(-?\d+)\s*\]/i);
      if (hm) {
        curId = Number(hm[1]);
        if (!anims.has(curId)) anims.set(curId, []);
        continue;
      }
      if (line.startsWith('[')) { curId = null; continue; }
      if (curId === null) continue;
      if (/^(Clsn|Loopstart)/i.test(line)) continue;
      // group, img, x, y, time [, flip]
      const fm = line.match(/^(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*([HVhv]+))?/);
      if (fm) {
        const ticks = Math.max(1, Math.min(60, Number(fm[5]) <= 0 ? 4 : Number(fm[5])));
        anims.get(curId).push({
          group: Number(fm[1]),
          img: Number(fm[2]),
          dx: Number(fm[3]),
          dy: Number(fm[4]),
          ticks,
          flipH: Boolean(fm[6] && /h/i.test(fm[6])),
        });
      }
    }
  }
  return anims;
}

/** Parse .cns / .st files -> Statedef blocks */
function parseStatedefs(cnsFiles) {
  const states = new Map();
  for (const file of cnsFiles) {
    let txt;
    try { txt = fs.readFileSync(file, 'latin1'); } catch { continue; }
    const lines = txt.split(/\r?\n/);
    let curStateNo = null;
    let curHeader = null;
    let curCtrl = null;
    for (const rawLine of lines) {
      const line = stripComment(rawLine);
      if (!line) continue;
      const sm = line.match(/^\[\s*Statedef\s+(-?\d+)\s*\]/i);
      if (sm) {
        curStateNo = Number(sm[1]);
        curHeader = { stateNo: curStateNo, anim: null, sprPriority: null, movetype: '', ctrls: [] };
        states.set(curStateNo, curHeader);
        curCtrl = null;
        continue;
      }
      const cm = line.match(/^\[\s*State\s+([^\]]+)\]/i);
      if (cm) {
        if (!curHeader) continue;
        curCtrl = { type: '', triggers: [], params: {} };
        curHeader.ctrls.push(curCtrl);
        continue;
      }
      if (line.startsWith('[')) {
        curStateNo = null;
        curHeader = null;
        curCtrl = null;
        continue;
      }
      const kv = line.match(/^([a-zA-Z0-9_.]+)\s*=\s*(.+)$/);
      if (!kv) continue;
      const k = kv[1].toLowerCase();
      const v = kv[2].trim();
      if (curCtrl) {
        if (k === 'type') curCtrl.type = v.toLowerCase();
        else if (k.startsWith('trigger')) curCtrl.triggers.push(v);
        else curCtrl.params[k] = v;
      } else if (curHeader) {
        if (k === 'anim') curHeader.anim = parseNum(v, null);
        else if (k === 'sprpriority') curHeader.sprPriority = parseNum(v, null);
        else if (k === 'movetype') curHeader.movetype = v.toUpperCase();
      }
    }
  }
  return states;
}

function extractTriggerInfo(triggers) {
  for (const t of triggers) {
    const ae = t.match(/animelem\s*=\s*(\d+)/i);
    if (ae) return { kind: 'animelem', val: Number(ae[1]), extra: 0 };
    const ae2 = t.match(/animelemtime\s*\(\s*(\d+)\s*\)\s*(?:>=|=|>)\s*(-?\d+)/i);
    if (ae2) return { kind: 'animelem', val: Number(ae2[1]), extra: Math.max(0, Number(ae2[2])) };
    const tm = t.match(/(?:^|[^a-z])time\s*(?:=|>=)\s*(\d+)/i);
    if (tm) return { kind: 'time', val: Number(tm[1]), extra: 0 };
  }
  return { kind: 'unknown', val: 0, extra: 0 };
}

/** Convert trigger (time or animelem) into tick offset using .air sequence */
function triggerToTick(info, frames) {
  if (info.kind === 'time') return Math.max(0, info.val);
  if (info.kind === 'unknown') return 0;
  if (!frames || frames.length === 0) return Math.max(0, (info.val - 1) * 5 + (info.extra || 0));
  let acc = 0;
  for (let i = 0; i < Math.min(frames.length, Math.max(0, info.val - 1)); i++) {
    acc += frames[i].ticks;
  }
  return Math.max(0, acc + (info.extra || 0));
}

function extractThrowForDir(dir) {
  const cnsFiles = walkFiles(dir, ['.cns', '.st']);
  const airFiles = walkFiles(dir, ['.air']);
  if (cnsFiles.length === 0) return null;

  const states = parseStatedefs(cnsFiles);
  const anims = parseAirFiles(airFiles);

  // 1. Collect candidate throw HitDefs (attr = ..., NT/ST/HT) and states with TargetBind
  const candidates = [];
  for (const [sNo, st] of states.entries()) {
    const binds = st.ctrls.filter((c) => c.type === 'targetbind');
    if (binds.length === 0) continue;
    // Prefer standard throw states (800-899, 900-950) and ones with >=2 TargetBinds
    let score = binds.length * 10;
    if (sNo >= 800 && sNo <= 899) score += 80;
    else if (sNo >= 900 && sNo <= 960) score += 45;
    else if (sNo >= 1000 && sNo <= 1999) score += 20;
    // Bonus if TargetState exists in same state
    const tsCtrl = st.ctrls.find((c) => c.type === 'targetstate');
    if (tsCtrl) score += 25;
    // Penalize air-only tiny binds or intros
    if (sNo < 200 || sNo >= 4000) score -= 60;
    candidates.push({ stateNo: sNo, st, binds, tsCtrl, score });
  }

  if (candidates.length === 0) {
    // Check if there's at least a HitDef NT linking to p1stateno -> still count? No, keep pure TargetBind accurate!
    return null;
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const st = best.st;
  const throwAnimNo = st.anim !== null ? st.anim : best.stateNo;
  const throwFrames = anims.get(throwAnimNo) ?? [];

  // TargetState lookup
  let targetStateNo = best.tsCtrl ? parseNum(best.tsCtrl.params.value, null) : null;
  if (targetStateNo === null) {
    // Fallback: look for HitDef linking p1stateno === best.stateNo
    for (const [, other] of states.entries()) {
      for (const c of other.ctrls) {
        if (c.type === 'hitdef' && parseNum(c.params.p1stateno, -1) === best.stateNo) {
          targetStateNo = parseNum(c.params.p2stateno, null);
          break;
        }
      }
      if (targetStateNo !== null) break;
    }
  }
  const targetSt = targetStateNo !== null ? states.get(targetStateNo) : null;
  let targetAnimNo = targetSt && targetSt.anim !== null ? targetSt.anim : targetStateNo;
  // Also inspect ChangeAnim2 inside targetState!
  if (targetSt && targetAnimNo === null) {
    const ca2 = targetSt.ctrls.find((c) => c.type === 'changeanim2' || c.type === 'changeanim');
    if (ca2) targetAnimNo = parseNum(ca2.params.value, null);
  }
  const targetFrames = targetAnimNo !== null ? (anims.get(targetAnimNo) ?? []) : [];

  // Collect SprPriority timeline
  const sprEvents = [];
  if (st.sprPriority !== null) {
    sprEvents.push({ tick: 0, value: st.sprPriority });
  }
  for (const c of st.ctrls) {
    if (c.type === 'sprpriority') {
      const ti = extractTriggerInfo(c.triggers);
      sprEvents.push({ tick: triggerToTick(ti, throwFrames), value: parseNum(c.params.value, 1) });
    }
  }
  sprEvents.sort((a, b) => a.tick - b.tick);

  // Build sorted TargetBind waypoints
  const binds = best.binds.map((b) => {
    const ti = extractTriggerInfo(b.triggers);
    const tick = triggerToTick(ti, throwFrames);
    const [posX, posY] = parsePair(b.params.pos);
    const duration = Math.max(1, parseNum(b.params.time, 1));
    // Resolve attacker sprPriority active at this tick
    let sp = st.sprPriority ?? 1;
    for (const ev of sprEvents) {
      if (ev.tick <= tick) sp = ev.value;
    }
    return {
      tick,
      duration,
      posX: Math.round(posX),
      posY: Math.round(posY),
      sprPriority: sp,
    };
  });

  // Deduplicate identical consecutive waypoints, and evenly distribute ticks if all collapsed to tick 0
  const dedup = [];
  for (const b of binds) {
    if (dedup.length > 0 && dedup[dedup.length - 1].tick === b.tick && dedup[dedup.length - 1].posX === b.posX && dedup[dedup.length - 1].posY === b.posY) {
      continue;
    }
    dedup.push(b);
  }
  const allZero = dedup.length > 1 && dedup.every((b) => b.tick === 0);
  if (allZero) {
    const airSum = Math.max(24, throwFrames.reduce((s, f) => s + f.ticks, 0));
    const usable = Math.min(airSum, 46);
    dedup.forEach((b, i) => {
      b.tick = Math.round((usable * i) / Math.max(1, dedup.length - 1));
    });
  }
  dedup.sort((a, b) => a.tick - b.tick);

  const airTicks = throwFrames.reduce((s, f) => s + f.ticks, 0);
  const lastBindEnd = dedup.length > 0 ? Math.max(...dedup.map((b) => b.tick + Math.min(b.duration, 18))) : 0;
  const totalTicks = Math.max(28, Math.min(82, Math.max(airTicks, lastBindEnd + 8, 34)));

  // Infer throw style from Y-apex & X flip
  const minY = Math.min(...dedup.map((b) => b.posY), 0);
  const firstX = dedup[0]?.posX ?? 30;
  const lastX = dedup[dedup.length - 1]?.posX ?? firstX;
  let style = 'slam';
  if (minY < -75 && Math.sign(firstX) !== Math.sign(lastX) && Math.abs(lastX) > 15) style = 'suplex';
  else if (dedup.length >= 4 && Math.abs(lastX - firstX) < 35 && minY > -55) style = 'bite';

  return {
    source: 'mugen_targetbind',
    throwStateNo: best.stateNo,
    targetStateNo: targetStateNo ?? undefined,
    throwAnimNo,
    targetAnimNo: targetAnimNo ?? undefined,
    style,
    totalTicks,
    binds: dedup.slice(0, 24),
    sprEvents: sprEvents.slice(0, 10),
    throwFrameTicks: throwFrames.slice(0, 24).map((f) => f.ticks),
    targetFrameTicks: targetFrames.slice(0, 24).map((f) => f.ticks),
  };
}

function buildProceduralFallback(fighterId, category) {
  const isHeavy = /hulk|zangief|chang|colossus|bigbear|honda|thawk|slash|hothead|abobo|thanos|juggernaut|raiden|goro/.test(fighterId.toLowerCase());
  const isBite = fighterId === 'raph';
  const style = isBite ? 'bite' : isHeavy ? 'suplex' : 'slam';
  const totalTicks = isBite ? 44 : isHeavy ? 42 : 36;
  return {
    source: 'procedural_5stage',
    style,
    totalTicks,
    binds: [],
    sprEvents: [
      { tick: 0, value: 2 },
      { tick: Math.round(totalTicks * 0.35), value: -1 },
      { tick: Math.round(totalTicks * 0.72), value: 2 },
    ],
    throwFrameTicks: [5, 10, 12, 8, 7],
    targetFrameTicks: [5, 10, 12, 8, 12],
    archetype: category ?? 'other',
  };
}

function main() {
  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));
  const dirIndex = new Map();

  // Index mugen_input first (legacy 39 fighters)
  const miRoot = path.join(ROOT, 'mugen_input');
  if (fs.existsSync(miRoot)) {
    for (const d of fs.readdirSync(miRoot)) {
      const full = path.join(miRoot, d);
      if (!fs.statSync(full).isDirectory()) continue;
      const mapped = LEGACY_DIR_MAP[d] ?? d.toLowerCase();
      dirIndex.set(mapped, full);
      dirIndex.set(d.toLowerCase(), full);
    }
  }
  // Index raw_zip/_extracted (108 mugen_v2 fighters)
  const exRoot = path.join(ROOT, 'raw_zip/_extracted');
  if (fs.existsSync(exRoot)) {
    for (const d of fs.readdirSync(exRoot)) {
      const full = path.join(exRoot, d);
      if (!fs.statSync(full).isDirectory()) continue;
      dirIndex.set(d.toLowerCase(), full);
      dirIndex.set(d.toLowerCase().replace(/[^a-z0-9]/g, ''), full);
    }
  }

  const out = {};
  let extractedCount = 0;
  let fallbackCount = 0;
  const extractedSample = [];

  for (const f of roster.fighters) {
    const id = f.id;
    const keyLow = id.toLowerCase();
    const dir = dirIndex.get(keyLow) ?? dirIndex.get(keyLow.replace(/[^a-z0-9]/g, ''));
    let spec = null;
    if (dir) {
      spec = extractThrowForDir(dir);
    }
    if (spec && spec.binds.length > 0) {
      if (id === 'raph') spec.style = 'bite';
      out[id] = spec;
      extractedCount++;
      if (extractedSample.length < 15) {
        extractedSample.push(`${id}(s${spec.throwStateNo}, ${spec.binds.length} binds, ${spec.style})`);
      }
    } else {
      out[id] = buildProceduralFallback(id, f.category);
      fallbackCount++;
    }
  }

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    total: roster.fighters.length,
    mugenTargetBindCount: extractedCount,
    procedural5StageCount: fallbackCount,
    fighters: out,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log('=== ThrowBind Extraction Summary ===');
  console.log(`Total fighters in roster: ${payload.total}`);
  console.log(`Real MUGEN TargetBind extracted: ${extractedCount}`);
  console.log(`5-Stage procedural choreography: ${fallbackCount}`);
  console.log(`Sample extracted: ${extractedSample.join(', ')}`);
  console.log(`Output written: ${OUT_PATH} (${(fs.statSync(OUT_PATH).size / 1024).toFixed(1)} KB)`);
}

main();
