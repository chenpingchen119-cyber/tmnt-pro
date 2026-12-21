import Phaser from 'phaser';
import { buildRosterFromManifest, buildStagesFromManifest } from '../data/RosterData';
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
    const cx = 213;
    const cy = 120;
    this.add.text(cx, cy - 28, '激龟快打 PRO · 全明星加载中', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#7de8ff',
    }).setOrigin(0.5);

    this.add.rectangle(cx, cy, 244, 12, 0x1e293b).setStrokeStyle(1, 0x38bdf8);
    this.barFill = this.add.rectangle(cx - 120, cy, 0, 8, 0x38bdf8).setOrigin(0, 0.5);
    this.statusText = this.add.text(cx, cy + 18, '读取 manifest.json ...', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#cbd5e1',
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
      this.statusText.setText(`加载角色与场景 ${Math.floor(v * 100)}%`);
    });
    this.load.once('complete', () => {
      for (const cfg of roster) {
        registerFighterAssets(this, cfg);
      }
      this.registry.set(GAME_REGISTRY.ROSTER, roster);
      this.registry.set(GAME_REGISTRY.STAGES, stages);
      this.scene.start('SelectScene');
    });

    queueManifestAssets(this, manifest);
    this.load.start();
  }

  private showMissingHint(): void {
    this.statusText.setColor('#ff7b7b');
    this.statusText.setAlign('center');
    this.statusText.setText(
      '未找到 public/assets/game_sprites/manifest.json\n请先在 Aseprite 运行 Export_All_To_Phaser.lua\n然后刷新浏览器即可进入游戏'
    );
  }
}
