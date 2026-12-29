/**
 * tools/build-bgm-playlist.mjs
 *
 * Collects verified arcade MP3 BGM tracks from local extracted sources
 * into public/assets/audio/bgm/ with clean ASCII filenames (strictly relative
 * ./assets/audio/bgm/... URLs for Vite base: './' & GitHub Pages).
 * Also validates MP3 headers & generates public/assets/audio/bgm/playlist.json.
 *
 * NOTE: Does NOT touch public/assets/audio/voices/ or put character SFX/voices into BGM.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:/Projects/tmnt-pro';
const OUT_DIR = path.join(ROOT, 'public/assets/audio/bgm');
const PLAYLIST_PATH = path.join(OUT_DIR, 'playlist.json');

const CURATED_TRACKS = [
  // === 选人 / 主菜单 (select) ===
  {
    id: 'tmnt_intro',
    title: '激龟快打 · 热血开场',
    src: 'mugen_input/hothead_v84_by_matti/intro.mp3',
    dest: 'tmnt_intro.mp3',
    phase: 'select',
  },
  {
    id: 'sf2_select_ken',
    title: '街霸2 · 肯的旋律(选人)',
    src: 'raw_zip/_extracted/sf2ryu__1/stage/kenbg.mp3',
    dest: 'sf2_ken_select.mp3',
    phase: 'select',
  },
  // === 普通战斗 (fight) ===
  {
    id: 'sf2_ryu',
    title: '街霸2 · 隆之朱雀城',
    src: 'raw_zip/_extracted/ssf2xryu/stage/ryubg.mp3',
    dest: 'sf2_ryu.mp3',
    phase: 'fight',
    match: 'ryu|dojo|japan|suzaku',
  },
  {
    id: 'sf2_ken',
    title: '街霸2 · 肯之港口',
    src: 'raw_zip/_extracted/ssf2xryu/stage/kenbg.mp3',
    dest: 'sf2_ken.mp3',
    phase: 'fight',
    match: 'ken|harbor|port|mikey',
  },
  {
    id: 'sf2_guile',
    title: '街霸2 · 古烈空军基地',
    src: 'raw_zip/_extracted/sf2guile/stage/guilebg.mp3',
    dest: 'sf2_guile.mp3',
    phase: 'fight',
    match: 'guile|air',
  },
  {
    id: 'sf2_chunli',
    title: '街霸2 · 春丽不夜街',
    src: 'raw_zip/_extracted/ssf2xchunli/stage/chunlibg.mp3',
    dest: 'sf2_chunli.mp3',
    phase: 'fight',
    match: 'chun|china|fei',
  },
  {
    id: 'sf2_blanka',
    title: '街霸2 · 丛林之战',
    src: 'raw_zip/_extracted/sf2blanka/stage/blankabg.mp3',
    dest: 'sf2_blanka.mp3',
    phase: 'fight',
    match: 'blanka|brazil|jungle',
  },
  {
    id: 'sf2_zangief',
    title: '街霸2 · 钢铁工厂',
    src: 'raw_zip/_extracted/sf2zangief/stage/zangiefbg.mp3',
    dest: 'sf2_zangief.mp3',
    phase: 'fight',
    match: 'zangief|factory|ussr|don|subway',
  },
  {
    id: 'sf2_dhalsim',
    title: '街霸2 · 神庙烈火',
    src: 'raw_zip/_extracted/ssf2xdhalsim/stage/dhalsimbg.mp3',
    dest: 'sf2_dhalsim.mp3',
    phase: 'fight',
    match: 'dhalsim|india|temple',
  },
  {
    id: 'snk_terry',
    title: '饿狼传说 · 特瑞主题',
    src: 'raw_zip/_extracted/terry2/stage/terrybg.mp3',
    dest: 'snk_terry.mp3',
    phase: 'fight',
    match: 'terry|southtown|casey|garage',
  },
  {
    id: 'snk_ryo',
    title: '龙虎之拳 · 坂崎亮主题',
    src: 'raw_zip/_extracted/gspryo/stage/ryobg.mp3',
    dest: 'snk_ryo.mp3',
    phase: 'fight',
    match: 'ryo|leo|canal',
  },
  {
    id: 'snk_tung',
    title: '饿狼传说 · 唐福禄',
    src: 'raw_zip/_extracted/gsptung/stage/tungbg.mp3',
    dest: 'snk_tung.mp3',
    phase: 'fight',
    match: 'tung|raph|roof',
  },
  {
    id: 'arcade_ranma',
    title: '格斗乱马 · 街道决战',
    src: 'raw_zip/_extracted/ranma/stage/stage.mp3',
    dest: 'arcade_ranma.mp3',
    phase: 'fight',
  },
  {
    id: 'arcade_yuka',
    title: '格斗夜战 · 霓虹竞技场',
    src: 'raw_zip/_extracted/yuka/stage/yukabg.mp3',
    dest: 'arcade_yuka.mp3',
    phase: 'fight',
  },
  // === BOSS 战 (boss) ===
  {
    id: 'boss_gouki',
    title: 'BOSS · 豪鬼刹那杀意',
    src: 'raw_zip/_extracted/ssf2xryu/stage/goukibg.mp3',
    dest: 'boss_gouki.mp3',
    phase: 'boss',
    match: 'gouki|akuma',
  },
  {
    id: 'boss_bison',
    title: 'BOSS · 影罗帝国决战',
    src: 'raw_zip/_extracted/sf2vega/stage/vegabg.mp3',
    dest: 'boss_bison.mp3',
    phase: 'boss',
    match: 'bison|vega|shredder|castle',
  },
  {
    id: 'boss_sagat',
    title: 'BOSS · 帝王沙加特',
    src: 'raw_zip/_extracted/sf2sagat/stage/sagatbg.mp3',
    dest: 'boss_sagat.mp3',
    phase: 'boss',
    match: 'sagat|hothead|lava',
  },
  {
    id: 'boss_geese',
    title: 'BOSS · 吉斯高塔(SNK)',
    src: 'raw_zip/_extracted/gspgeese__1/stage/geesebg.mp3',
    dest: 'boss_geese.mp3',
    phase: 'boss',
    match: 'geese|rugal|orochi',
  },
  {
    id: 'boss_krauser',
    title: 'BOSS · 克劳萨安魂曲',
    src: 'raw_zip/_extracted/gspkrauser/stage/krauserbg.mp3',
    dest: 'boss_krauser.mp3',
    phase: 'boss',
    match: 'krauser|abyss|thanos|miduki',
  },
  // === 结算 / 胜利画面 (victory) ===
  {
    id: 'win_tmnt_ending',
    title: '激龟快打 · 通关凯旋',
    src: 'mugen_input/hothead_v84_by_matti/ending.mp3',
    dest: 'win_tmnt_ending.mp3',
    phase: 'victory',
  },
  {
    id: 'win_akuma_ending',
    title: '街霸 · 胜者余韵',
    src: 'mugen_input/sf6_akuma/Akuma/Ending_Akuma.mp3',
    dest: 'win_akuma_ending.mp3',
    phase: 'victory',
  },
  {
    id: 'win_sf2_ending',
    title: '街霸2 · 冠军结局',
    src: 'raw_zip/_extracted/sf2ryu__1/char/ending.mp3',
    dest: 'win_sf2_ending.mp3',
    phase: 'victory',
  },
];

function isValidMp3(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 16 * 1024) return false;
  // ID3v2 header or MPEG sync frame (0xFF 0xE0..0xFF)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  for (let i = 0; i < Math.min(buf.length - 1, 2048); i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0) return true;
  }
  return false;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const entries = [];
let totalBytes = 0;

for (const t of CURATED_TRACKS) {
  const absSrc = path.join(ROOT, t.src);
  if (!fs.existsSync(absSrc)) {
    console.warn(`SKIP (missing): ${t.src}`);
    continue;
  }
  if (!isValidMp3(absSrc)) {
    console.warn(`SKIP (invalid mp3): ${t.src}`);
    continue;
  }
  const absDest = path.join(OUT_DIR, t.dest);
  fs.copyFileSync(absSrc, absDest);
  const bytes = fs.statSync(absDest).size;
  totalBytes += bytes;
  entries.push({
    id: t.id,
    title: t.title,
    url: `./assets/audio/bgm/${t.dest}`,
    phase: t.phase,
    ...(t.match ? { match: t.match } : {}),
    sizeKB: Math.round(bytes / 1024),
    loop: t.phase !== 'victory',
  });
}

const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  loudnessNormalization: 'client-rms-target-16dbfs',
  totalTracks: entries.length,
  totalMB: Number((totalBytes / 1024 / 1024).toFixed(2)),
  tracks: entries,
};

fs.writeFileSync(PLAYLIST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
console.log(`=== BGM Playlist Built ===`);
console.log(`Tracks copied: ${entries.length} (${manifest.totalMB} MB)`);
console.log(`Select: ${entries.filter((e) => e.phase === 'select').length}`);
console.log(`Fight:  ${entries.filter((e) => e.phase === 'fight').length}`);
console.log(`Boss:   ${entries.filter((e) => e.phase === 'boss').length}`);
console.log(`Victory:${entries.filter((e) => e.phase === 'victory').length}`);
console.log(`Manifest: ${PLAYLIST_PATH}`);
