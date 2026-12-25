import Phaser from 'phaser';
import { sfx } from '../audio/Sfx';
import { GAME_REGISTRY } from './BootScene';
import type { FighterConfig, FightInitData, StageConfig } from '../types';
import { resolveAnimKey } from '../utils/SpriteLoader';

const COLS = 9;
const CELL_W = 24;
const CELL_H = 22;
const GAP = 2;

export class SelectScene extends Phaser.Scene {
  private roster: FighterConfig[] = [];
  private stages: StageConfig[] = [];
  private p1Idx = 0;
  private p2Idx = 1;
  private stageIdx = 0;
  private twoPlayer = false;
  private difficulty: 0 | 1 | 2 = 1;
  private pickingP2 = false;

  private p1Preview!: Phaser.GameObjects.Sprite;
  private p2Preview!: Phaser.GameObjects.Sprite;
  private p1NameTxt!: Phaser.GameObjects.Text;
  private p2NameTxt!: Phaser.GameObjects.Text;
  private p1SkillTxt!: Phaser.GameObjects.Text;
  private p2SkillTxt!: Phaser.GameObjects.Text;
  private stageTxt!: Phaser.GameObjects.Text;
  private modeTxt!: Phaser.GameObjects.Text;
  private diffTxt!: Phaser.GameObjects.Text;
  private p1Cursor!: Phaser.GameObjects.Rectangle;
  private p2Cursor!: Phaser.GameObjects.Rectangle;
  private cellPositions: Array<{ x: number; y: number }> = [];
  private untaggedNote!: Phaser.GameObjects.Text;

  private keys!: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
    j: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    q: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
  };

  constructor() {
    super('SelectScene');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#090d1a');
    this.roster = this.registry.get(GAME_REGISTRY.ROSTER) ?? [];
    this.stages = this.registry.get(GAME_REGISTRY.STAGES) ?? [];
    if (this.roster.length === 0) return;

    const leoIdx = this.roster.findIndex((r) => r.key === 'leo');
    const shredIdx = this.roster.findIndex((r) => r.key === 'shredder');
    if (leoIdx >= 0) this.p1Idx = leoIdx;
    if (shredIdx >= 0) this.p2Idx = shredIdx;
    else this.p2Idx = Math.min(1, this.roster.length - 1);
    this.pickingP2 = false;

    // 像素网格背景装饰
    const g = this.add.graphics();
    g.fillStyle(0x111a33, 1);
    g.fillRect(0, 0, 426, 240);
    g.lineStyle(1, 0x1e2c52, 0.7);
    for (let x = 0; x <= 426; x += 24) g.lineBetween(x, 0, x, 240);
    for (let y = 0; y <= 240; y += 24) g.lineBetween(0, y, 426, y);

    // 顶部标题
    this.add.text(213, 12, '激龟快打 PRO · 全明星选人', {
      fontFamily: 'monospace',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#ffd166',
      stroke: '#000',
      strokeThickness: 2,
    }).setOrigin(0.5);

    // 左右预览区
    this.add.rectangle(49, 86, 86, 118, 0x0b1224, 0.9).setStrokeStyle(1, 0x38bdf8);
    this.add.rectangle(377, 86, 86, 118, 0x0b1224, 0.9).setStrokeStyle(1, 0xf87171);

    this.add.text(49, 34, 'P1', { fontFamily: 'monospace', fontSize: '10px', color: '#38bdf8', fontStyle: 'bold' }).setOrigin(0.5);
    this.add.text(377, 34, 'P2 / CPU', { fontFamily: 'monospace', fontSize: '10px', color: '#f87171', fontStyle: 'bold' }).setOrigin(0.5);

    this.p1Preview = this.add.sprite(49, 106, this.roster[this.p1Idx].key, this.textures.exists(this.roster[this.p1Idx].key) ? '0' : undefined).setOrigin(0.5, 1);
    this.p2Preview = this.add.sprite(377, 106, this.roster[this.p2Idx].key, this.textures.exists(this.roster[this.p2Idx].key) ? '0' : undefined).setOrigin(0.5, 1).setFlipX(true);

    this.p1NameTxt = this.add.text(49, 117, '', { fontFamily: 'monospace', fontSize: '9px', color: '#fff' }).setOrigin(0.5);
    this.p2NameTxt = this.add.text(377, 117, '', { fontFamily: 'monospace', fontSize: '9px', color: '#fff' }).setOrigin(0.5);
    this.p1SkillTxt = this.add.text(49, 132, '', { fontFamily: 'monospace', fontSize: '7px', color: '#93c5fd', align: 'center' }).setOrigin(0.5);
    this.p2SkillTxt = this.add.text(377, 132, '', { fontFamily: 'monospace', fontSize: '7px', color: '#fca5a5', align: 'center' }).setOrigin(0.5);

    // 中间选人网格
    const rows = Math.ceil(this.roster.length / COLS);
    const gridW = COLS * CELL_W + (COLS - 1) * GAP;
    const startX = Math.floor((426 - gridW) / 2);
    const startY = rows >= 4 ? 32 : 42;

    this.cellPositions = [];
    this.roster.forEach((cfg, idx) => {
      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      const x = startX + col * (CELL_W + GAP) + CELL_W / 2;
      const y = startY + row * (CELL_H + GAP) + CELL_H / 2;
      this.cellPositions.push({ x, y });

      const box = this.add.rectangle(x, y, CELL_W, CELL_H, 0x0f172a, 0.95)
        .setStrokeStyle(1, cfg.color, 0.75)
        .setInteractive({ useHandCursor: true });

      const shortName = cfg.displayName.replace(/\(.*\)/, '').slice(0, 2);
      const idleAnim = this.anims.get(resolveAnimKey(cfg, 'IDLE'));
      const idleFrame = idleAnim?.frames?.[0]?.textureFrame !== undefined ? String(idleAnim.frames[0].textureFrame) : '0';
      const mini = this.add.sprite(x, y + 9, cfg.key, idleFrame).setOrigin(0.5, 1);
      mini.setScale(Math.min(0.32, Math.max(0.18, 16 / Math.max(24, cfg.manifest.avgBodyH || cfg.manifest.height))));

      this.add.text(x, y + 9, shortName, {
        fontFamily: 'monospace',
        fontSize: '6px',
        color: '#e2e8f0',
        stroke: '#000',
        strokeThickness: 1,
      }).setOrigin(0.5, 1).setAlpha(0.88);

      box.on('pointerdown', () => {
        sfx.unlock();
        if (!this.pickingP2) {
          this.p1Idx = idx;
          sfx.cursor();
        } else {
          this.p2Idx = idx;
          sfx.cursor();
        }
        this.refreshUI();
      });
    });

    this.p1Cursor = this.add.rectangle(0, 0, CELL_W + 2, CELL_H + 2).setStrokeStyle(2, 0x38bdf8).setFillStyle(0, 0);
    this.p2Cursor = this.add.rectangle(0, 0, CELL_W + 2, CELL_H + 2).setStrokeStyle(2, 0xf87171).setFillStyle(0, 0);

    // 底部控制台（场地 / 模式 / 难度 / 开始）
    const barY = 176;
    const mkBtn = (x: number, y: number, w: number, h: number, label: string, col: number, onClick: () => void) => {
      const r = this.add.rectangle(x, y, w, h, 0x0f172a, 0.95)
        .setStrokeStyle(1, col)
        .setInteractive({ useHandCursor: true });
      const t = this.add.text(x, y, label, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#f8fafc',
      }).setOrigin(0.5);
      r.on('pointerdown', () => { sfx.unlock(); onClick(); });
      return t;
    };

    this.stageTxt = mkBtn(122, barY, 152, 18, '', 0x34d399, () => {
      if (this.stages.length > 0) {
        this.stageIdx = (this.stageIdx + 1) % this.stages.length;
        sfx.cursor();
        this.refreshUI();
      }
    });

    this.modeTxt = mkBtn(240, barY, 74, 18, '', 0x60a5fa, () => {
      this.twoPlayer = !this.twoPlayer;
      sfx.cursor();
      this.refreshUI();
    });

    this.diffTxt = mkBtn(314, barY, 64, 18, '', 0xfbbf24, () => {
      this.difficulty = ((this.difficulty + 1) % 3) as 0 | 1 | 2;
      sfx.cursor();
      this.refreshUI();
    });

    mkBtn(213, 206, 134, 24, '▶  开始战斗  (Enter/J)', 0xef4444, () => this.confirmStep());

    // 切换当前选人目标 P1 / P2
    mkBtn(49, 158, 72, 16, '点选 P1', 0x38bdf8, () => { this.pickingP2 = false; sfx.cursor(); this.refreshUI(); });
    mkBtn(377, 158, 72, 16, '点选 P2', 0xf87171, () => { this.pickingP2 = true; sfx.cursor(); this.refreshUI(); });

    this.untaggedNote = this.add.text(213, 230, '', {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#94a3b8',
    }).setOrigin(0.5);

    const kb = this.input.keyboard!;
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      j: kb.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
    };
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT).on('down', () => this.moveCursor(-1, 0));
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT).on('down', () => this.moveCursor(1, 0));
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP).on('down', () => this.moveCursor(0, -1));
    kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN).on('down', () => this.moveCursor(0, 1));

    this.refreshUI();
  }

  private moveCursor(dx: number, dy: number): void {
    sfx.unlock();
    const cur = this.pickingP2 ? this.p2Idx : this.p1Idx;
    let next = cur + dx + dy * COLS;
    if (next < 0) next = (next + this.roster.length * 4) % this.roster.length;
    if (next >= this.roster.length) next = next % this.roster.length;
    if (this.pickingP2) this.p2Idx = next;
    else this.p1Idx = next;
    sfx.cursor();
    this.refreshUI();
  }

  private confirmStep(): void {
    sfx.unlock();
    sfx.confirm();
    const data: FightInitData = {
      p1Key: this.roster[this.p1Idx].key,
      p2Key: this.roster[this.p2Idx].key,
      stageKey: this.stages[this.stageIdx]?.key ?? '',
      twoPlayer: this.twoPlayer,
      difficulty: this.difficulty,
    };
    this.scene.start('FightScene', data);
  }

  private refreshUI(): void {
    const p1 = this.roster[this.p1Idx];
    const p2 = this.roster[this.p2Idx];
    const pos1 = this.cellPositions[this.p1Idx];
    const pos2 = this.cellPositions[this.p2Idx];
    if (pos1) this.p1Cursor.setPosition(pos1.x, pos1.y);
    if (pos2) this.p2Cursor.setPosition(pos2.x, pos2.y);

    const p1IdleKey = resolveAnimKey(p1, 'IDLE');
    const p1IdleFrame = this.anims.get(p1IdleKey)?.frames?.[0]?.textureFrame;
    if (this.textures.exists(p1.key)) {
      this.p1Preview.setTexture(p1.key, p1IdleFrame !== undefined ? String(p1IdleFrame) : '0').setScale(Math.min(1.05, p1.scale * 1.05));
    }
    this.p1Preview.play(p1IdleKey, true);
    this.p1NameTxt.setText(p1.displayName);
    this.p1SkillTxt.setText(`必:${p1.skills.special_1.name}\n技:${p1.skills.special_2.name}`);

    const p2IdleKey = resolveAnimKey(p2, 'IDLE');
    const p2IdleFrame = this.anims.get(p2IdleKey)?.frames?.[0]?.textureFrame;
    if (this.textures.exists(p2.key)) {
      this.p2Preview.setTexture(p2.key, p2IdleFrame !== undefined ? String(p2IdleFrame) : '0').setScale(Math.min(1.05, p2.scale * 1.05));
    }
    this.p2Preview.play(p2IdleKey, true);
    this.p2NameTxt.setText(p2.displayName);
    this.p2SkillTxt.setText(`必:${p2.skills.special_1.name}\n技:${p2.skills.special_2.name}`);

    const stName = this.stages[this.stageIdx]?.displayName ?? '默认道场';
    this.stageTxt.setText(`◀ 场地: ${stName} ▶`);
    this.modeTxt.setText(this.twoPlayer ? '双人同屏' : '单人 vs AI');
    this.diffTxt.setText(['简单', '普通', '困难'][this.difficulty]);

    const anyTagged = p1.manifest.tags.length > 0;
    this.untaggedNote.setText(
      anyTagged
        ? 'WASD(双击跑) · J拳(近前投) · K脚 · L必杀 · U特技 · Q/E切场地'
        : '当前角色未打Tag(已启用自动猜帧) · 可在 Aseprite 打Tag后重跑导出脚本精调'
    );
  }

  update(): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.left)) this.moveCursor(-1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.right)) this.moveCursor(1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.up)) this.moveCursor(0, -1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.down)) this.moveCursor(0, 1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.q) && this.stages.length > 0) {
      this.stageIdx = (this.stageIdx - 1 + this.stages.length) % this.stages.length;
      sfx.cursor();
      this.refreshUI();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) && this.stages.length > 0) {
      this.stageIdx = (this.stageIdx + 1) % this.stages.length;
      sfx.cursor();
      this.refreshUI();
    }
    if (
      Phaser.Input.Keyboard.JustDown(this.keys.enter) ||
      Phaser.Input.Keyboard.JustDown(this.keys.j) ||
      Phaser.Input.Keyboard.JustDown(this.keys.space)
    ) {
      this.confirmStep();
    }
  }
}
