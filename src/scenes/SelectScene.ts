import Phaser from 'phaser';
import { ROSTER } from '../data/RosterData';
import { buildTransparentSpriteSheet, extractStageBackgrounds } from '../graphics/SpriteSlicer';
import { generateAllPixelAssets } from '../graphics/PixelFactory';
import { nesAudio } from '../audio/NESAudio';
import { onlineManager } from '../net/OnlineManager';

export class SelectScene extends Phaser.Scene {
  private p1Idx = 0;
  private p2Idx = 6;
  private stageIdx = 0;
  private stageCount = 1;
  private frameCounts: Record<string, number> = {};

  private cards: Phaser.GameObjects.Rectangle[] = [];
  private txtP1!: Phaser.GameObjects.Text;
  private txtP2!: Phaser.GameObjects.Text;
  private txtStage!: Phaser.GameObjects.Text;
  private previewP1!: Phaser.GameObjects.Sprite;
  private previewP2!: Phaser.GameObjects.Sprite;

  constructor() {
    super('SelectScene');
  }

  preload() {
    for (const r of ROSTER) {
      if (!this.textures.exists(`${r.key}_raw`)) this.load.image(`${r.key}_raw`, r.file);
    }
    if (!this.textures.exists('stages_raw')) this.load.image('stages_raw', '/assets/stages.gif');
    if (!this.textures.exists('splinter_raw')) this.load.image('splinter_raw', '/assets/splinter.gif');
  }

  create() {
    generateAllPixelAssets(this);
    for (const r of ROSTER) {
      const rects = buildTransparentSpriteSheet(this, `${r.key}_raw`, `${r.key}_nes`);
      this.frameCounts[r.key] = rects.length;
    }
    buildTransparentSpriteSheet(this, 'splinter_raw', 'splinter_nes', 10, 10, 64, 64);
    this.stageCount = extractStageBackgrounds(this, 'stages_raw', 'stages_nes').length;

    this.add.rectangle(128, 120, 256, 240, 0x090d1a);
    this.add.text(128, 13, 'TMNT: TOURNAMENT FIGHTERS', {
      fontSize: '10px', color: '#fcee0a', fontStyle: 'bold', fontFamily: 'Consolas',
    }).setOrigin(0.5);

    this.cards = [];
    ROSTER.forEach((r, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const cx = row === 0 ? 38 + col * 60 : 68 + col * 60;
      const cy = 50 + row * 46;

      const box = this.add.rectangle(cx, cy, 48, 36, 0x162038).setStrokeStyle(2, 0x334155).setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => {
        if (onlineManager.role === 'p2') this.p2Idx = i;
        else this.p1Idx = i;
        nesAudio.playSfx('select');
        this.refreshSelection();
      });
      this.cards.push(box);

      const idleFrame = Math.min(this.frameCounts[r.key] - 1, r.anims.idle[0]);
      this.add.sprite(cx, cy + 13, `${r.key}_nes`, idleFrame).setOrigin(0.5, 1).setScale(0.72);
      this.add.text(cx, cy + 18, r.cnName, { fontSize: '7px', color: '#e2e8f0', fontFamily: 'Consolas' }).setOrigin(0.5);
    });

    this.previewP1 = this.add.sprite(48, 190, 'leo_nes', 6).setOrigin(0.5, 1);
    this.previewP2 = this.add.sprite(208, 190, 'shredder_nes', 13).setOrigin(0.5, 1).setFlipX(true);

    // 可点击开战按钮（手机端直接点这里开打）
    const fightBtn = this.add.rectangle(128, 174, 68, 22, 0xff2a55).setStrokeStyle(2, 0xfcee0a).setInteractive({ useHandCursor: true });
    this.add.text(128, 174, 'FIGHT!', { fontSize: '11px', color: '#ffffff', fontStyle: 'bold', fontFamily: 'Consolas' }).setOrigin(0.5);

    this.txtP1 = this.add.text(48, 197, '', { fontSize: '8px', color: '#38bdf8', fontFamily: 'Consolas' }).setOrigin(0.5);
    this.txtP2 = this.add.text(208, 197, '', { fontSize: '8px', color: '#f43f5e', fontFamily: 'Consolas' }).setOrigin(0.5);

    this.txtStage = this.add.text(128, 214, '', { fontSize: '8px', color: '#00ff9d', fontFamily: 'Consolas' })
      .setOrigin(0.5).setInteractive({ useHandCursor: true });
    this.txtStage.on('pointerdown', () => {
      this.stageIdx = (this.stageIdx + 1) % Math.max(1, this.stageCount);
      nesAudio.playSfx('select');
      this.refreshSelection();
    });

    this.add.text(128, 230, '点头像选人 · 点场景换图 · 点FIGHT开战', { fontSize: '7px', color: '#94a3b8', fontFamily: 'Consolas' }).setOrigin(0.5);
    this.refreshSelection();

    const startFight = (override?: { p1Idx: number; p2Idx: number; stageIdx: number }) => {
      const p1 = override ? override.p1Idx : this.p1Idx;
      const p2 = override ? override.p2Idx : this.p2Idx;
      const st = override ? override.stageIdx : this.stageIdx;
      if (!override && onlineManager.role === 'p1') {
        onlineManager.sendStartMatch(p1, p2, st);
      }
      nesAudio.playSfx('confirm');
      nesAudio.startBgm();
      this.scene.start('FightScene', { p1Idx: p1, p2Idx: p2, stageIdx: st, stageCount: this.stageCount, frameCounts: this.frameCounts });
    };

    fightBtn.on('pointerdown', () => startFight());
    onlineManager.onStartMatch = (data) => startFight(data);

    const kb = this.input.keyboard!;
    kb.on('keydown-A', () => { this.p1Idx = (this.p1Idx + ROSTER.length - 1) % ROSTER.length; nesAudio.playSfx('select'); this.refreshSelection(); });
    kb.on('keydown-D', () => { this.p1Idx = (this.p1Idx + 1) % ROSTER.length; nesAudio.playSfx('select'); this.refreshSelection(); });
    kb.on('keydown-Q', () => { this.p2Idx = (this.p2Idx + ROSTER.length - 1) % ROSTER.length; nesAudio.playSfx('select'); this.refreshSelection(); });
    kb.on('keydown-E', () => { this.p2Idx = (this.p2Idx + 1) % ROSTER.length; nesAudio.playSfx('select'); this.refreshSelection(); });
    kb.on('keydown-T', () => { this.stageIdx = (this.stageIdx + 1) % Math.max(1, this.stageCount); nesAudio.playSfx('select'); this.refreshSelection(); });
    kb.on('keydown-J', () => startFight());
    kb.on('keydown-ENTER', () => startFight());
  }

  private refreshSelection() {
    this.cards.forEach((c, i) => {
      if (i === this.p1Idx) c.setStrokeStyle(2, 0xfcee0a);
      else if (i === this.p2Idx) c.setStrokeStyle(2, 0xff2a55);
      else c.setStrokeStyle(1, 0x334155);
    });
    const r1 = ROSTER[this.p1Idx], r2 = ROSTER[this.p2Idx];
    this.previewP1.setTexture(`${r1.key}_nes`, Math.min(this.frameCounts[r1.key] - 1, r1.anims.idle[0]));
    this.previewP2.setTexture(`${r2.key}_nes`, Math.min(this.frameCounts[r2.key] - 1, r2.anims.idle[0]));
    this.txtP1.setText(`P1:${r1.cnName}`);
    this.txtP2.setText(`P2:${r2.cnName}`);
    this.txtStage.setText(`场景: STAGE ${this.stageIdx + 1}/${this.stageCount} (点此换图)`);
  }
}