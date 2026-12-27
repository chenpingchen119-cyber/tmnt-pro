import Phaser from 'phaser';
import { buildRosterFromManifest, buildStagesFromManifest } from '../data/RosterData';
import { addCrispText } from '../ui/CrispText';
import type { FighterConfig, ManifestData, StageConfig } from '../types';
import { queueManifestAssets, registerFighterAssets } from '../utils/SpriteLoader';

export const GAME_REGISTRY = {
  ROSTER: 'roster',
  STAGES: 'stages',
};

export class BootScene extends Phaser.Scene {
  private barFill!: Phaser.GameObjects.Rectangle;
  private statusText!: Phaser.GameObjects.Text;

  constructor() {
    super('BootScene');
  }

  preload(): void {
    this.cameras.main.setZoom(2).centerOn(213, 120);
    const cx = 213;
    const cy = 120;
    addCrispText(this, cx, cy - 28, '激龟快打 PRO · 全明星街机加载中', 13, {
      color: '#fde047',
      stroke: '#000',
      strokeThickness: 2,
    }).setOrigin(0.5);

    this.add.rectangle(cx, cy, 244, 12, 0x0f172a).setStrokeStyle(1, 0x38bdf8);
    this.barFill = this.add.rectangle(cx - 120, cy, 0, 8, 0x38bdf8).setOrigin(0, 0.5);
    this.statusText = addCrispText(this, cx, cy + 18, '读取 manifest.json ...', 9, {
      color: '#e2e8f0',
      stroke: '#000',
      strokeThickness: 1,
    }).setOrigin(0.5);

    this.load.json('game_manifest', 'assets/game_sprites/manifest.json');
  }

  create(): void {
    if (!this.cache.json.exists('game_manifest')) {
      this.showMissingHint();
      return;
    }

    const manifest = this.cache.json.get('game_manifest') as ManifestData;
    if (!manifest || !Array.isArray(manifest.fighters) || manifest.fighters.length === 0) {
      this.showMissingHint();
      return;
    }

    const roster: FighterConfig[] = buildRosterFromManifest(manifest);
    const stages: StageConfig[] = buildStagesFromManifest(manifest);

    this.load.on('progress', (v: number) => {
      this.barFill.width = Math.floor(240 * v);
      this.statusText.setText(`加载全明星角色与场景 ${Math.floor(v * 100)}%`);
    });
    this.load.once('complete', () => {
      // 注册全 71 角色通用的两套高清 M.U.G.E.N 命中爆炸精灵（cvsryu 7005 星芒 + sf6_guile 1007 冲击爆裂！）
      for (const sk of ['shared_proj_hit_cvs', 'shared_proj_hit_sf6']) {
        const imgK = `${sk}_img`;
        const jsonK = `${sk}_json`;
        if (this.textures.exists(imgK) && this.cache.json.exists(jsonK) && !this.textures.exists(sk)) {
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
        }
      }
      for (const cfg of roster) {
        registerFighterAssets(this, cfg);
      }
      this.registry.set(GAME_REGISTRY.ROSTER, roster);
      this.registry.set(GAME_REGISTRY.STAGES, stages);
      this.scene.start('SelectScene');
    });

    queueManifestAssets(this, manifest);
    this.load.image('shared_proj_hit_cvs_img', 'assets/game_sprites/shared_proj_hit_cvs.png');
    this.load.json('shared_proj_hit_cvs_json', 'assets/game_sprites/shared_proj_hit_cvs.json');
    this.load.image('shared_proj_hit_sf6_img', 'assets/game_sprites/shared_proj_hit_sf6.png');
    this.load.json('shared_proj_hit_sf6_json', 'assets/game_sprites/shared_proj_hit_sf6.json');
    this.load.start();
  }

  private showMissingHint(): void {
    this.statusText.setColor('#ff7b7b');
    this.statusText.setAlign('center');
    this.statusText.setText(
      '未找到 public/assets/game_sprites/manifest.json\n请先运行 Aseprite 导出脚本后刷新浏览器'
    );
  }
}
