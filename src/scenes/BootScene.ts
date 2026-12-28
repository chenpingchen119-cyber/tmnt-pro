import Phaser from 'phaser';
import { buildRosterFromManifest, buildRosterFromRosterJson, buildStagesFromManifest } from '../data/RosterData';
import { UI_FONT, ARCADE_FONT } from '../ui/CrispText';
import type { FighterConfig, ManifestData, RosterJsonData, StageConfig } from '../types';

export const GAME_REGISTRY = {
  ROSTER: 'roster',
  STAGES: 'stages',
};

const W = 852;
const H = 480;

/**
 * 稳定性优先启动加载场景：
 *   - 真实进度条 + 百分比 + 当前正在加载的资源名
 *   - 内置单文件失败隔离与错误提示（绝不卡死在加载页！）
 */
export class BootScene extends Phaser.Scene {
  private barFill!: Phaser.GameObjects.Rectangle;
  private pctText!: Phaser.GameObjects.Text;
  private fileText!: Phaser.GameObjects.Text;
  private warnText!: Phaser.GameObjects.Text;
  private failedFiles: string[] = [];

  constructor() {
    super('BootScene');
  }

  preload(): void {
    this.cameras.main.setBackgroundColor('#04081d');
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x04081d, 0x04081d, 0x101c44, 0x101c44, 1);
    bg.fillRect(0, 0, W, H);
    bg.lineStyle(1, 0x1e3a8a, 0.3);
    for (let x = 0; x < W; x += 40) bg.lineBetween(x, 0, x, H);
    for (let y = 0; y < H; y += 40) bg.lineBetween(0, y, W, y);

    this.add.text(W / 2, 165, '激龟快打 PRO · 全明星街机', {
      fontFamily: ARCADE_FONT,
      fontSize: '34px',
      fontStyle: 'italic bold',
      color: '#fde047',
      stroke: '#dc2626',
      strokeThickness: 6,
    }).setOrigin(0.5);

    this.add.text(W / 2, 206, '正在初始化引擎与总花名册 ...', {
      fontFamily: UI_FONT,
      fontSize: '13px',
      color: '#93c5fd',
    }).setOrigin(0.5);

    const barW = 500;
    this.add.rectangle(W / 2, 260, barW + 8, 22, 0x0f172a).setStrokeStyle(2, 0x38bdf8);
    this.barFill = this.add.rectangle(W / 2 - barW / 2 + 2, 260, 4, 16, 0x38bdf8).setOrigin(0, 0.5);

    this.pctText = this.add.text(W / 2 + barW / 2, 236, '0%', {
      fontFamily: UI_FONT,
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#fde047',
    }).setOrigin(1, 0.5);

    this.fileText = this.add.text(W / 2, 290, '读取 assets/fighters/roster.json ...', {
      fontFamily: UI_FONT,
      fontSize: '12px',
      color: '#cbd5e1',
    }).setOrigin(0.5);

    this.warnText = this.add.text(W / 2, 320, '', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      color: '#fca5a5',
    }).setOrigin(0.5);

    this.load.on('fileprogress', (file: Phaser.Loader.File) => {
      this.fileText.setText(`加载中: ${file.src || file.key}`);
    });
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.failedFiles.push(file.key);
      this.warnText.setText(`已跳过异常资源 (${this.failedFiles.length}): ${file.key}`);
    });
    this.load.on('progress', (v: number) => {
      const pct = Math.min(100, Math.round(v * 100));
      this.barFill.width = Math.max(4, Math.floor((barW - 4) * v));
      this.pctText.setText(`${pct}%`);
    });

    this.load.json('fighters_roster', 'assets/fighters/roster.json');
    this.load.json('game_manifest', 'assets/game_sprites/manifest.json');
  }

  create(): void {
    const manifest = this.cache.json.exists('game_manifest')
      ? (this.cache.json.get('game_manifest') as ManifestData)
      : null;
    const rosterJson = this.cache.json.exists('fighters_roster')
      ? (this.cache.json.get('fighters_roster') as RosterJsonData)
      : null;

    let roster: FighterConfig[] = [];
    if (rosterJson && Array.isArray(rosterJson.fighters) && rosterJson.fighters.length > 0) {
      roster = buildRosterFromRosterJson(rosterJson, manifest);
    } else if (manifest && Array.isArray(manifest.fighters) && manifest.fighters.length > 0) {
      roster = buildRosterFromManifest(manifest);
    } else {
      this.showMissingHint();
      return;
    }

    const stages: StageConfig[] = manifest ? buildStagesFromManifest(manifest) : [];
    const barW = 500;
    this.failedFiles = [];

    this.load.removeAllListeners('progress');
    this.load.removeAllListeners('fileprogress');
    this.load.removeAllListeners('loaderror');
    this.load.on('fileprogress', (file: Phaser.Loader.File) => {
      this.fileText.setText(`加载舞台与通用特效: ${file.key}`);
    });
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.failedFiles.push(file.key);
      this.warnText.setText(`已隔离跳过异常文件 (${this.failedFiles.length}): ${file.key}`);
    });
    this.load.on('progress', (v: number) => {
      const pct = Math.min(100, Math.round(v * 100));
      this.barFill.width = Math.max(4, Math.floor((barW - 4) * v));
      this.pctText.setText(`${pct}%`);
    });

    const enterSelect = () => {
      for (const sk of ['shared_proj_hit_cvs', 'shared_proj_hit_sf6']) {
        const imgK = `${sk}_img`;
        const jsonK = `${sk}_json`;
        if (this.textures.exists(imgK) && this.cache.json.exists(jsonK) && !this.textures.exists(sk)) {
          try {
            const raw = this.cache.json.get(jsonK) as {
              frames: Array<{ filename: string; frame: { x: number; y: number; w: number; h: number } }>;
              meta?: object;
              seq?: Array<{ frame: number; ticks: number }>;
            };
            const img = this.textures.get(imgK).getSourceImage() as HTMLImageElement;
            this.textures.addAtlasJSONArray(sk, img, {
              frames: raw.frames.map((fr, idx) => ({ ...fr, filename: String(idx) })),
              meta: raw.meta ?? {},
            });
            if (raw.seq && raw.seq.length > 0 && !this.anims.exists(`${sk}:burst`)) {
              this.anims.create({
                key: `${sk}:burst`,
                frames: raw.seq.map((s) => ({
                  key: sk,
                  frame: String(s.frame),
                  duration: Math.max(18, Math.round(s.ticks * 20)),
                })),
                repeat: 0,
              });
            }
          } catch { /* ignore */ }
        }
      }
      this.registry.set(GAME_REGISTRY.ROSTER, roster);
      this.registry.set(GAME_REGISTRY.STAGES, stages);
      this.scene.start('SelectScene');
    };

    // 超时保底：即使某张舞台图卡死，最多 12 秒也必须放行进入选人界面！
    const guardTimer = this.time.delayedCall(12000, () => {
      if (this.scene.isActive('BootScene')) enterSelect();
    });

    this.load.once('complete', () => {
      guardTimer.remove(false);
      enterSelect();
    });

    for (const stFile of manifest?.stages || []) {
      const base = stFile.replace(/\.[^.]+$/, '');
      const stKey = `stg_${base}`;
      if (!this.textures.exists(stKey)) {
        this.load.image(stKey, `assets/game_stages/${stFile}`);
      }
    }
    this.load.image('shared_proj_hit_cvs_img', 'assets/game_sprites/shared_proj_hit_cvs.png');
    this.load.json('shared_proj_hit_cvs_json', 'assets/game_sprites/shared_proj_hit_cvs.json');
    this.load.image('shared_proj_hit_sf6_img', 'assets/game_sprites/shared_proj_hit_sf6.png');
    this.load.json('shared_proj_hit_sf6_json', 'assets/game_sprites/shared_proj_hit_sf6.json');
    this.load.start();
  }

  private showMissingHint(): void {
    this.fileText.setColor('#ff7b7b');
    this.fileText.setAlign('center');
    this.fileText.setText(
      '未找到 public/assets/fighters/roster.json\n请先运行 tools/mugen-batch-extract.mjs 后刷新页面'
    );
  }
}
