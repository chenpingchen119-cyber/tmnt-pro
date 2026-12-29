import Phaser from 'phaser';
import { musicEngine } from '../audio/MusicEngine';
import { voiceManager } from '../audio/VoiceManager';
import { UI_FONT, ARCADE_FONT } from '../ui/CrispText';
import type { FighterConfig, FightInitData, StageConfig } from '../types';
import { preloadFightersStrict, releaseUnusedFighters } from '../utils/FighterAssetLoader';
import { GAME_REGISTRY } from './BootScene';

const W = 852;
const H = 480;

/**
 * 街机级 VS 战前加载场景：
 *   - 100% 预载双方全部精灵图集、FX 特效帧、判定框数据与原版语音音效后才进入 FightScene！
 *   - 实时显示真实进度条、百分比、当前正在加载的资源名
 *   - 内置超时重试与错误隔离，绝不卡死
 */
export class VsLoadingScene extends Phaser.Scene {
  private initData!: FightInitData;
  private barFill!: Phaser.GameObjects.Rectangle;
  private pctTxt!: Phaser.GameObjects.Text;
  private fileTxt!: Phaser.GameObjects.Text;
  private warnTxt!: Phaser.GameObjects.Text;

  constructor() {
    super('VsLoadingScene');
  }

  init(data: FightInitData): void {
    this.initData = data;
  }

  create(): void {
    const roster: FighterConfig[] = this.registry.get(GAME_REGISTRY.ROSTER) ?? [];
    const stages: StageConfig[] = this.registry.get(GAME_REGISTRY.STAGES) ?? [];
    const p1 = roster.find((r) => r.key === this.initData.p1Key) ?? roster[0];
    const p2 = roster.find((r) => r.key === this.initData.p2Key) ?? roster[1] ?? roster[0];
    const st = stages.find((s) => s.key === this.initData.stageKey);

    this.cameras.main.setBackgroundColor('#04081e');

    // 舞台底图暗化预览
    if (st && this.textures.exists(st.key)) {
      const bg = this.add.image(W / 2, H / 2, st.key).setAlpha(0.28);
      bg.setScale(Math.max(W / bg.width, H / bg.height));
    }

    // 对角街机闪电分割背景
    const g = this.add.graphics();
    g.fillStyle(0x0b2559, 0.55);
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(W * 0.54, 0); g.lineTo(W * 0.42, H); g.lineTo(0, H); g.closePath();
    g.fillPath();
    g.fillStyle(0x521024, 0.55);
    g.beginPath();
    g.moveTo(W * 0.54, 0); g.lineTo(W, 0); g.lineTo(W, H); g.lineTo(W * 0.42, H); g.closePath();
    g.fillPath();
    g.lineStyle(4, 0xfde047, 0.85);
    g.lineBetween(W * 0.54, 0, W * 0.42, H);

    // 双方高清立绘
    const drawSide = (cfg: FighterConfig, x: number, isP2: boolean) => {
      const accent = isP2 ? 0xf87171 : 0x38bdf8;
      this.add.rectangle(x, 195, 224, 240, 0x050b24, 0.86).setStrokeStyle(3, accent);
      const pKey = `portrait_${cfg.key}`;
      const iKey = `icon_${cfg.key}`;
      const texKey = this.textures.exists(pKey) ? pKey : this.textures.exists(iKey) ? iKey : null;
      if (texKey) {
        const img = this.add.image(x, 182, texKey).setFlipX(isP2);
        img.setScale(Math.min(185 / img.width, 195 / img.height));
      }
      this.add.text(x, 294, cfg.displayName, {
        fontFamily: UI_FONT, fontSize: '20px', fontStyle: 'bold', color: '#f8fafc', stroke: '#000', strokeThickness: 4,
      }).setOrigin(0.5);
      this.add.text(x, 318, `${isP2 ? '2P' : '1P'} · ${cfg.gameTag} · HP ${cfg.hp}`, {
        fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: isP2 ? '#fca5a5' : '#7dd3fc',
      }).setOrigin(0.5);
    };

    drawSide(p1, 200, false);
    drawSide(p2, W - 200, true);

    // 中央炫酷 VS 徽章 + 模式标签
    const modeTags: string[] = [];
    if (this.initData.mode === 'team3v3') modeTags.push('3v3 车轮战');
    else if (this.initData.mode === 'survival') modeTags.push(`无尽生存 · 第 ${(this.initData.survivalStreak ?? 0) + 1} 战`);
    if (this.initData.noProjectiles) modeTags.push('纯近战(禁波)');
    if (modeTags.length > 0) {
      this.add.text(W / 2, 118, modeTags.join('  ·  '), {
        fontFamily: UI_FONT, fontSize: '12px', fontStyle: 'bold', color: '#fef08a', backgroundColor: '#0f172add', padding: { x: 10, y: 3 },
      }).setOrigin(0.5).setDepth(10);
    }

    const vsTxt = this.add.text(W / 2, 195, 'VS', {
      fontFamily: ARCADE_FONT, fontSize: '64px', fontStyle: 'italic bold', color: '#fde047', stroke: '#dc2626', strokeThickness: 8,
    }).setOrigin(0.5).setDepth(10);
    this.tweens.add({ targets: vsTxt, scale: 1.09, duration: 480, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    if (st) {
      this.add.text(W / 2, 336, `舞台: ${st.displayName}`, {
        fontFamily: UI_FONT, fontSize: '12px', fontStyle: 'bold', color: '#cbd5e1', stroke: '#000', strokeThickness: 2,
      }).setOrigin(0.5);
    }

    // 底部真实进度条面板
    const barW = 580;
    const barX = (W - barW) / 2;
    const barY = 392;
    this.add.rectangle(W / 2, 405, barW + 44, 88, 0x030718, 0.92).setStrokeStyle(2, 0x38bdf8, 0.9);
    this.add.rectangle(barX, barY, barW, 18, 0x0f172a).setOrigin(0, 0.5).setStrokeStyle(1.5, 0x475569);
    this.barFill = this.add.rectangle(barX + 2, barY, 2, 14, 0x38bdf8).setOrigin(0, 0.5);

    this.pctTxt = this.add.text(barX + barW, barY - 22, '0%', {
      fontFamily: UI_FONT, fontSize: '14px', fontStyle: 'bold', color: '#fde047', stroke: '#000', strokeThickness: 2,
    }).setOrigin(1, 0.5);

    this.add.text(barX, barY - 22, '完整预载角色帧 · 特效 · 判定框 · 原版音效', {
      fontFamily: UI_FONT, fontSize: '12px', fontStyle: 'bold', color: '#e2e8f0',
    }).setOrigin(0, 0.5);

    this.fileTxt = this.add.text(barX, barY + 24, '正在初始化预载队列 ...', {
      fontFamily: UI_FONT, fontSize: '11px', color: '#7dd3fc',
    }).setOrigin(0, 0.5);

    this.warnTxt = this.add.text(W / 2, 456, '', {
      fontFamily: UI_FONT, fontSize: '10px', color: '#fca5a5',
    }).setOrigin(0.5);

    // 开始 100% 完整预加载！
    this.runPreload(p1, p2, roster, barW);
  }

  private async runPreload(p1: FighterConfig, p2: FighterConfig, roster: FighterConfig[], barW: number): Promise<void> {
    musicEngine.unlock();
    voiceManager.ensureContext();

    // 释放上一局无关角色的资源缓存（防止长玩内存膨胀）
    releaseUnusedFighters(this, [p1.key, p2.key], roster);

    const res = await preloadFightersStrict(this, [p1, p2], (info) => {
      if (!this.scene.isActive('VsLoadingScene')) return;
      this.barFill.width = Math.max(4, Math.floor(((barW - 4) * info.percent) / 100));
      this.barFill.setFillStyle(info.percent >= 100 ? 0x22c55e : 0x38bdf8);
      this.pctTxt.setText(`${info.percent}%`);
      this.fileTxt.setText(`加载中 (${info.done}/${info.total}): ${info.currentFile}`);
      if (info.errors.length > 0) {
        this.warnTxt.setText(`已自动跳过 ${info.errors.length} 个缺失/超时可选资源 (${info.errors[info.errors.length - 1]})`);
      }
    });

    if (!this.scene.isActive('VsLoadingScene')) return;
    this.barFill.width = barW - 4;
    this.barFill.setFillStyle(0x22c55e);
    this.pctTxt.setText('100%');
    this.fileTxt.setText(res.errors.length > 0 ? `预载完成 (隔离 ${res.errors.length} 个异常资源) — 即将开战!` : '全部资源 100% 就绪 — READY!');

    this.time.delayedCall(220, () => {
      if (this.scene.isActive('VsLoadingScene')) {
        this.scene.start('FightScene', this.initData);
      }
    });
  }
}
