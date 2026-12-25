import Phaser from 'phaser';
import { musicEngine } from '../audio/MusicEngine';
import { sfx } from '../audio/Sfx';
import { pollHardwareGamepad } from '../input/CommandBuffer';
import { ARCADE_FONT, UI_FONT } from '../ui/CrispText';
import { touchControls } from '../ui/TouchControls';
import { GAME_REGISTRY } from './BootScene';
import type { FighterConfig, FightInitData, StageConfig } from '../types';
import { resolveAnimKey } from '../utils/SpriteLoader';

// 原生 852x480 超清街机选人界面 —— 参照《超级街霸 2：新挑战者》经典布局
const W = 852;
const H = 480;
const COLS = 13;
const CELL_W = 39;
const CELL_H = 40;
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
  private repeatTimer = 0;
  private heldDir: { dx: number; dy: number } = { dx: 0, dy: 0 };

  private p1PortraitImg!: Phaser.GameObjects.Image;
  private p2PortraitImg!: Phaser.GameObjects.Image;
  private p1AnimSprite!: Phaser.GameObjects.Sprite;
  private p2AnimSprite!: Phaser.GameObjects.Sprite;
  private p1NameTxt!: Phaser.GameObjects.Text;
  private p2NameTxt!: Phaser.GameObjects.Text;
  private p1TagTxt!: Phaser.GameObjects.Text;
  private p2TagTxt!: Phaser.GameObjects.Text;
  private p1SkillTxt!: Phaser.GameObjects.Text;
  private p2SkillTxt!: Phaser.GameObjects.Text;
  private p1PanelFrame!: Phaser.GameObjects.Rectangle;
  private p2PanelFrame!: Phaser.GameObjects.Rectangle;
  private p1ActiveBadge!: Phaser.GameObjects.Text;
  private p2ActiveBadge!: Phaser.GameObjects.Text;
  private stageThumb!: Phaser.GameObjects.Image;
  private stageTxt!: Phaser.GameObjects.Text;
  private modeTxt!: Phaser.GameObjects.Text;
  private diffTxt!: Phaser.GameObjects.Text;
  private p1CursorGfx!: Phaser.GameObjects.Graphics;
  private p2CursorGfx!: Phaser.GameObjects.Graphics;
  private cellPositions: Array<{ x: number; y: number }> = [];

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
    tab: Phaser.Input.Keyboard.Key;
  };

  constructor() {
    super('SelectScene');
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#030848');
    musicEngine.playPhase('select');
    this.roster = this.registry.get(GAME_REGISTRY.ROSTER) ?? [];
    this.stages = this.registry.get(GAME_REGISTRY.STAGES) ?? [];
    if (this.roster.length === 0) return;

    // 默认选中 Warusaki3 隆(CvS2) vs Matti 莱昂纳多（双真·MUGEN 帧数据巅峰对决！）
    const cvsRyuIdx = this.roster.findIndex((r) => r.key === 'cvsryu');
    const ryuIdx = this.roster.findIndex((r) => r.key === 'ssf2_ryu');
    const leoIdx = this.roster.findIndex((r) => r.key === 'leo');
    const shredIdx = this.roster.findIndex((r) => r.key === 'shredder');
    this.p1Idx = cvsRyuIdx >= 0 ? cvsRyuIdx : ryuIdx >= 0 ? ryuIdx : leoIdx >= 0 ? leoIdx : 0;
    this.p2Idx = leoIdx >= 0 && leoIdx !== this.p1Idx ? leoIdx : shredIdx >= 0 ? shredIdx : Math.min(1, this.roster.length - 1);

    // 默认选中超酷的古烈空军基地舞台
    const guileStageIdx = this.stages.findIndex((s) => s.key.includes('ssf2_guile'));
    if (guileStageIdx >= 0) this.stageIdx = guileStageIdx;
    this.pickingP2 = false;
    this.repeatTimer = 0;
    this.heldDir = { dx: 0, dy: 0 };

    this.drawSuperArcadeBackground();
    this.buildHeader();
    this.buildSidePanels();
    this.buildRosterGrid();
    this.buildStageAndControlsBar();
    this.bindInputs();

    this.refreshUI();
  }

  private drawSuperArcadeBackground(): void {
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x04095c, 0x04095c, 0x02042e, 0x02042e, 1);
    bg.fillRect(0, 0, W, H);

    // 仿 SSF2 经典的 "SUPER + 地球线框" 底纹
    const wmGroup = this.add.graphics();
    wmGroup.lineStyle(1.5, 0x1a38a8, 0.24);
    for (let row = 0; row < 4; row++) {
      const y = 62 + row * 120;
      for (let col = 0; col < 5; col++) {
        const x = 60 + col * 190 + (row % 2 === 1 ? 85 : 0);
        if ((col + row) % 2 === 0) {
          wmGroup.strokeCircle(x, y, 36);
          wmGroup.strokeEllipse(x, y, 42, 72);
          wmGroup.strokeEllipse(x, y, 72, 26);
          wmGroup.lineBetween(x - 36, y, x + 36, y);
        } else {
          this.add.text(x, y, 'SUPER', {
            fontFamily: ARCADE_FONT,
            fontSize: '34px',
            fontStyle: 'italic bold',
            color: '#1b3fb5',
          }).setOrigin(0.5).setAlpha(0.18);
        }
      }
    }

    // 底部水平网格光带
    bg.lineStyle(1, 0x3b82f6, 0.22);
    bg.lineBetween(24, 342, W - 24, 342);
    bg.lineBetween(24, 434, W - 24, 434);
  }

  private buildHeader(): void {
    // 顶部经典街机标题条
    this.add.rectangle(W / 2, 28, W - 40, 48, 0x060b3d, 0.85).setStrokeStyle(1.5, 0x38bdf8, 0.5);
    this.add.text(W / 2, 22, '激龟快打 × 超级街霸 2  ·  全明星选人', {
      fontFamily: UI_FONT,
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#fde047',
      stroke: '#b91c1c',
      strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(W / 2, 43, `PLAYER SELECT · ${this.roster.length} 名全明星角色 / ${this.stages.length} 大经典舞台 · 含 M.U.G.E.N 真帧数据`, {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#93c5fd',
    }).setOrigin(0.5);

    // 紧贴网格左上/右上的超大复古立体 1P / 2P 标志
    this.add.text(168, 70, '1P', {
      fontFamily: ARCADE_FONT,
      fontSize: '24px',
      fontStyle: 'italic bold',
      color: '#ff5a36',
      stroke: '#fde047',
      strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(W - 168, 70, '2P', {
      fontFamily: ARCADE_FONT,
      fontSize: '24px',
      fontStyle: 'italic bold',
      color: '#38bdf8',
      stroke: '#fde047',
      strokeThickness: 4,
    }).setOrigin(0.5);
  }

  private buildSidePanels(): void {
    // 左侧 Picture P1 & 右侧 Picture P2（仿 SSF2 亮青色圆角边框大头像框）
    const p1X = 76;
    const p2X = W - 76;
    const panelY = 188;
    const panelW = 136;
    const panelH = 216;

    this.p1PanelFrame = this.add.rectangle(p1X, panelY, panelW, panelH, 0x0b2c5c, 0.92)
      .setStrokeStyle(3, 0x38bdf8)
      .setInteractive({ useHandCursor: true });
    this.p2PanelFrame = this.add.rectangle(p2X, panelY, panelW, panelH, 0x0b2c5c, 0.92)
      .setStrokeStyle(3, 0xf87171)
      .setInteractive({ useHandCursor: true });

    this.p1PanelFrame.on('pointerdown', () => {
      sfx.unlock();
      this.pickingP2 = false;
      sfx.cursor();
      this.refreshUI();
    });
    this.p2PanelFrame.on('pointerdown', () => {
      sfx.unlock();
      this.pickingP2 = true;
      sfx.cursor();
      this.refreshUI();
    });

    // 头像区底衬（亮天青渐变感，贴合 SSF2 Picture P1 / P2 风格）
    this.add.rectangle(p1X, 152, 124, 124, 0x16a3d6, 0.32).setStrokeStyle(1.5, 0x7dd3fc, 0.7);
    this.add.rectangle(p2X, 152, 124, 124, 0x16a3d6, 0.32).setStrokeStyle(1.5, 0xfca5a5, 0.7);

    this.p1PortraitImg = this.add.image(p1X, 212, '__DEFAULT').setOrigin(0.5, 1).setVisible(false);
    this.p2PortraitImg = this.add.image(p2X, 212, '__DEFAULT').setOrigin(0.5, 1).setFlipX(true).setVisible(false);

    this.p1AnimSprite = this.add.sprite(p1X, 210, this.roster[this.p1Idx].key, '0').setOrigin(0.5, 1);
    this.p2AnimSprite = this.add.sprite(p2X, 210, this.roster[this.p2Idx].key, '0').setOrigin(0.5, 1).setFlipX(true);

    // 选中状态角标
    this.p1ActiveBadge = this.add.text(p1X, 94, '▼ 选择中', {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#0f172a',
      backgroundColor: '#fde047',
      padding: { x: 6, y: 2 },
    }).setOrigin(0.5);

    this.p2ActiveBadge = this.add.text(p2X, 94, '▼ 选择中', {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#0f172a',
      backgroundColor: '#fde047',
      padding: { x: 6, y: 2 },
    }).setOrigin(0.5);

    // 名字 & 出处标签 & 必杀技
    this.p1NameTxt = this.add.text(p1X, 232, '', {
      fontFamily: UI_FONT,
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5);
    this.p2NameTxt = this.add.text(p2X, 232, '', {
      fontFamily: UI_FONT,
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5);

    this.p1TagTxt = this.add.text(p1X, 252, '', {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#7dd3fc',
    }).setOrigin(0.5);
    this.p2TagTxt = this.add.text(p2X, 252, '', {
      fontFamily: UI_FONT,
      fontSize: '10px',
      fontStyle: 'bold',
      color: '#fca5a5',
    }).setOrigin(0.5);

    this.p1SkillTxt = this.add.text(p1X, 274, '', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#e2e8f0',
      align: 'center',
      lineSpacing: 3,
    }).setOrigin(0.5);
    this.p2SkillTxt = this.add.text(p2X, 274, '', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#e2e8f0',
      align: 'center',
      lineSpacing: 3,
    }).setOrigin(0.5);

    // 底部切换按钮（点击可明确指定选 P1 还是 P2）
    const mkTargetBtn = (x: number, label: string, color: number, onClick: () => void) => {
      const r = this.add.rectangle(x, 314, 128, 26, 0x0f172a, 0.94)
        .setStrokeStyle(1.5, color)
        .setInteractive({ useHandCursor: true });
      this.add.text(x, 314, label, {
        fontFamily: UI_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#f8fafc',
      }).setOrigin(0.5);
      r.on('pointerdown', () => {
        sfx.unlock();
        onClick();
      });
    };
    mkTargetBtn(p1X, '切换选择 P1', 0x38bdf8, () => {
      this.pickingP2 = false;
      sfx.cursor();
      this.refreshUI();
    });
    mkTargetBtn(p2X, '切换选择 P2', 0xf87171, () => {
      this.pickingP2 = true;
      sfx.cursor();
      this.refreshUI();
    });
  }

  private buildRosterGrid(): void {
    const gridW = COLS * CELL_W + (COLS - 1) * GAP;
    const rows = Math.ceil(this.roster.length / COLS);
    const gridH = rows * CELL_H + (rows - 1) * GAP;
    const startX = Math.floor((W - gridW) / 2);
    const startY = 86;

    // 网格外框（仿 SSF2 黄金边框紧凑人物表）
    this.add.rectangle(W / 2, startY + gridH / 2, gridW + 10, gridH + 10, 0x020624, 0.92)
      .setStrokeStyle(2, 0xfacc15, 0.75);

    this.cellPositions = [];
    this.roster.forEach((cfg, idx) => {
      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      const x = startX + col * (CELL_W + GAP) + CELL_W / 2;
      const y = startY + row * (CELL_H + GAP) + CELL_H / 2;
      this.cellPositions.push({ x, y });

      const bgTint =
        cfg.gameTag === 'CvS2' ? 0x2c1b52 :
        cfg.gameTag === 'SSF2' ? 0x1e295e :
        cfg.gameTag === 'BOSS' ? 0x3b1230 :
        0x0f1b38;
      const box = this.add.rectangle(x, y, CELL_W, CELL_H, bgTint, 0.96)
        .setStrokeStyle(1, cfg.manifest.hasFrameData ? 0x38bdf8 : cfg.color, 0.85)
        .setInteractive({ useHandCursor: true });

      const pKey = `portrait_${cfg.key}`;
      if (cfg.manifest.hasPortrait && this.textures.exists(pKey)) {
        const img = this.add.image(x, y - 3, pKey);
        const sc = Math.min((CELL_W - 4) / img.width, (CELL_H - 12) / img.height);
        img.setScale(sc);
      } else {
        const idleAnim = this.anims.get(resolveAnimKey(cfg, 'IDLE'));
        const idleFrame = idleAnim?.frames?.[0]?.textureFrame !== undefined ? String(idleAnim.frames[0].textureFrame) : '0';
        const mini = this.add.sprite(x, y + 9, cfg.key, idleFrame).setOrigin(0.5, 1);
        const sc = Math.min(0.60, Math.max(0.32, 26 / Math.max(24, cfg.manifest.avgBodyH || cfg.manifest.height)));
        mini.setScale(sc);
      }

      // 清晰角色短名条
      this.add.rectangle(x, y + CELL_H / 2 - 5, CELL_W - 2, 10, 0x000000, 0.78);
      const rawShort = cfg.displayName.replace(/\(.*\)/, '').replace('超级施莱德', '超施莱德').replace('二阶堂红丸', '红丸').replace('春日野樱', '樱').replace('神月卡琳', '卡琳');
      const shortName = rawShort.length > 4 ? rawShort.slice(0, 4) : rawShort;
      this.add.text(x, y + CELL_H / 2 - 5, shortName, {
        fontFamily: UI_FONT,
        fontSize: rawShort.length >= 4 ? '7px' : '8px',
        fontStyle: 'bold',
        color: '#f8fafc',
      }).setOrigin(0.5);

      box.on('pointerdown', () => {
        sfx.unlock();
        const wasSame = this.pickingP2 ? this.p2Idx === idx : this.p1Idx === idx;
        if (!this.pickingP2) this.p1Idx = idx;
        else this.p2Idx = idx;
        sfx.cursor();
        this.refreshUI();
        if (wasSame) this.confirmStep();
      });
    });

    // SSF2 风格的 1P / 2P 四角括号游标
    this.p1CursorGfx = this.add.graphics().setDepth(20);
    this.p2CursorGfx = this.add.graphics().setDepth(21);
  }

  private drawBracketCursor(gfx: Phaser.GameObjects.Graphics, cx: number, cy: number, color: number, label: string, labelSide: 'top' | 'bottom'): void {
    gfx.clear();
    const hw = CELL_W / 2 + 1;
    const hh = CELL_H / 2 + 1;
    const len = 10;
    gfx.lineStyle(3, color, 1);
    // 左上
    gfx.lineBetween(cx - hw, cy - hh, cx - hw + len, cy - hh);
    gfx.lineBetween(cx - hw, cy - hh, cx - hw, cy - hh + len);
    // 右上
    gfx.lineBetween(cx + hw, cy - hh, cx + hw - len, cy - hh);
    gfx.lineBetween(cx + hw, cy - hh, cx + hw, cy - hh + len);
    // 左下
    gfx.lineBetween(cx - hw, cy + hh, cx - hw + len, cy + hh);
    gfx.lineBetween(cx - hw, cy + hh, cx - hw, cy + hh - len);
    // 右下
    gfx.lineBetween(cx + hw, cy + hh, cx + hw - len, cy + hh);
    gfx.lineBetween(cx + hw, cy + hh, cx + hw, cy + hh - len);
    // 细内框
    gfx.lineStyle(1, color, 0.5);
    gfx.strokeRect(cx - hw, cy - hh, hw * 2, hh * 2);
    void label;
    void labelSide;
  }

  private buildStageAndControlsBar(): void {
    // 仿 SSF2 底部 STAGE SELECT & ATTACK LEVEL 区域
    const barY = 386;

    // 舞台缩略预览
    this.add.rectangle(116, barY, 134, 68, 0x050b2a, 0.92).setStrokeStyle(2, 0x38bdf8, 0.85);
    this.stageThumb = this.add.image(116, barY, '__DEFAULT').setVisible(false);

    const mkBtn = (x: number, y: number, w: number, h: number, label: string, border: number, fill = 0x0c1638, onClick: () => void) => {
      const r = this.add.rectangle(x, y, w, h, fill, 0.94)
        .setStrokeStyle(2, border)
        .setInteractive({ useHandCursor: true });
      const t = this.add.text(x, y, label, {
        fontFamily: UI_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#000000',
        strokeThickness: 2,
      }).setOrigin(0.5);
      r.on('pointerdown', () => {
        sfx.unlock();
        onClick();
      });
      return t;
    };

    // 场地选择按钮
    this.add.text(204, 358, 'STAGE SELECT · 战斗舞台', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#fde047',
    });
    this.stageTxt = mkBtn(318, 392, 232, 34, '', 0x34d399, 0x0b2538, () => this.cycleStage(1));

    // 对战模式
    this.add.text(456, 358, 'MODE', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#7dd3fc',
    });
    this.modeTxt = mkBtn(504, 392, 114, 34, '', 0x60a5fa, 0x0f1f46, () => {
      this.twoPlayer = !this.twoPlayer;
      sfx.cursor();
      this.refreshUI();
    });

    // 难度（Attack Level 星级）
    this.add.text(574, 358, 'ATTACK LEVEL', {
      fontFamily: UI_FONT,
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#fbbf24',
    });
    this.diffTxt = mkBtn(632, 392, 116, 34, '', 0xfbbf24, 0x2c1b0c, () => {
      this.difficulty = ((this.difficulty + 1) % 3) as 0 | 1 | 2;
      sfx.cursor();
      this.refreshUI();
    });

    // 超大醒目 开始战斗 按钮
    const startRect = this.add.rectangle(764, 392, 134, 46, 0xdc2626, 0.96)
      .setStrokeStyle(3, 0xfde047)
      .setInteractive({ useHandCursor: true });
    const startLabel = this.add.text(764, 392, '▶ 开始战斗\nEnter / START', {
      fontFamily: UI_FONT,
      fontSize: '13px',
      fontStyle: 'bold',
      color: '#fef08a',
      align: 'center',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5);
    this.tweens.add({
      targets: [startRect, startLabel],
      scale: 1.04,
      duration: 620,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    startRect.on('pointerdown', () => this.confirmStep());

    // 底部操作提示条（含经典搓招与物理手柄提示）
    this.add.text(W / 2, 456, '出招: ↓↘→+拳(必杀) · →↓↘+拳/↓↙←+脚(特技) · 满气↓↘→×2+拳(超杀)  |  支持键盘/触控/USB手柄', {
      fontFamily: UI_FONT,
      fontSize: '10.5px',
      fontStyle: 'bold',
      color: '#cbd5e1',
      stroke: '#000',
      strokeThickness: 2,
    }).setOrigin(0.5);
  }

  private bindInputs(): void {
    const kb = this.input.keyboard!;
    const KC = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      left: kb.addKey(KC.A),
      right: kb.addKey(KC.D),
      up: kb.addKey(KC.W),
      down: kb.addKey(KC.S),
      enter: kb.addKey(KC.ENTER),
      j: kb.addKey(KC.J),
      space: kb.addKey(KC.SPACE),
      q: kb.addKey(KC.Q),
      e: kb.addKey(KC.E),
      tab: kb.addKey(KC.TAB),
    };
    kb.addKey(KC.LEFT).on('down', () => this.moveCursor(-1, 0));
    kb.addKey(KC.RIGHT).on('down', () => this.moveCursor(1, 0));
    kb.addKey(KC.UP).on('down', () => this.moveCursor(0, -1));
    kb.addKey(KC.DOWN).on('down', () => this.moveCursor(0, 1));
  }

  private cycleStage(delta: number): void {
    if (this.stages.length === 0) return;
    this.stageIdx = (this.stageIdx + delta + this.stages.length) % this.stages.length;
    sfx.cursor();
    this.refreshUI();
  }

  private moveCursor(dx: number, dy: number): void {
    sfx.unlock();
    const cur = this.pickingP2 ? this.p2Idx : this.p1Idx;
    const total = this.roster.length;
    let next = cur;
    if (dx !== 0) {
      next = (cur + dx + total) % total;
    } else if (dy !== 0) {
      next = cur + dy * COLS;
      if (next < 0) next = total - 1;
      if (next >= total) next = cur % COLS;
    }
    if (this.pickingP2) this.p2Idx = next;
    else this.p1Idx = next;
    sfx.cursor();
    this.refreshUI();
  }

  private confirmStep(): void {
    sfx.unlock();
    sfx.confirm();
    touchControls.consumeJust();
    const data: FightInitData = {
      p1Key: this.roster[this.p1Idx].key,
      p2Key: this.roster[this.p2Idx].key,
      stageKey: this.stages[this.stageIdx]?.key ?? '',
      twoPlayer: this.twoPlayer,
      difficulty: this.difficulty,
    };
    this.scene.start('FightScene', data);
  }

  private updateSidePreview(
    cfg: FighterConfig,
    portrait: Phaser.GameObjects.Image,
    sprite: Phaser.GameObjects.Sprite,
    isP2: boolean
  ): void {
    const pKey = `portrait_${cfg.key}`;
    if (cfg.manifest.hasPortrait && this.textures.exists(pKey)) {
      portrait.setTexture(pKey).setVisible(true).setFlipX(isP2);
      const sc = Math.min(126 / portrait.width, 118 / portrait.height);
      portrait.setScale(sc);
      sprite.setVisible(false);
    } else {
      portrait.setVisible(false);
      sprite.setVisible(true).setFlipX(isP2);
      const idleKey = resolveAnimKey(cfg, 'IDLE');
      const idleFrame = this.anims.get(idleKey)?.frames?.[0]?.textureFrame;
      if (this.textures.exists(cfg.key)) {
        sprite.setTexture(cfg.key, idleFrame !== undefined ? String(idleFrame) : '0');
        sprite.setScale(Math.min(2.15, Math.max(1.25, 102 / Math.max(24, cfg.manifest.avgBodyH || cfg.manifest.height))));
      }
      sprite.play(idleKey, true);
    }
  }

  private refreshUI(): void {
    const p1 = this.roster[this.p1Idx];
    const p2 = this.roster[this.p2Idx];
    const pos1 = this.cellPositions[this.p1Idx];
    const pos2 = this.cellPositions[this.p2Idx];

    if (pos1) this.drawBracketCursor(this.p1CursorGfx, pos1.x, pos1.y, 0x38bdf8, '1P', 'top');
    if (pos2) this.drawBracketCursor(this.p2CursorGfx, pos2.x, pos2.y, 0xf87171, '2P', 'bottom');

    this.p1PanelFrame.setStrokeStyle(this.pickingP2 ? 2 : 4, this.pickingP2 ? 0x38bdf8 : 0x7dd3fc);
    this.p2PanelFrame.setStrokeStyle(this.pickingP2 ? 4 : 2, this.pickingP2 ? 0xfca5a5 : 0xf87171);
    this.p1ActiveBadge.setVisible(!this.pickingP2);
    this.p2ActiveBadge.setVisible(this.pickingP2);

    this.updateSidePreview(p1, this.p1PortraitImg, this.p1AnimSprite, false);
    this.updateSidePreview(p2, this.p2PortraitImg, this.p2AnimSprite, true);

    this.p1NameTxt.setText(p1.displayName);
    this.p2NameTxt.setText(p2.displayName);
    this.p1TagTxt.setText(`[${p1.gameTag}${p1.manifest.hasFrameData ? '·真帧' : ''}] HP ${p1.hp}`);
    this.p2TagTxt.setText(`[${p2.gameTag}${p2.manifest.hasFrameData ? '·真帧' : ''}] HP ${p2.hp}`);
    this.p1SkillTxt.setText(`必杀：${p1.skills.special_1.name}\n特技：${p1.skills.special_2.name}`);
    this.p2SkillTxt.setText(`必杀：${p2.skills.special_1.name}\n特技：${p2.skills.special_2.name}`);

    const st = this.stages[this.stageIdx];
    this.stageTxt.setText(`◀ ${st?.displayName ?? '默认道场'} ▶`);
    if (st && this.textures.exists(st.key)) {
      this.stageThumb.setTexture(st.key).setVisible(true);
      const sc = Math.max(128 / this.stageThumb.width, 62 / this.stageThumb.height);
      this.stageThumb.setScale(sc);
      this.stageThumb.setCrop(
        Math.max(0, (this.stageThumb.width - 128 / sc) / 2),
        Math.max(0, (this.stageThumb.height - 62 / sc) / 2),
        Math.min(this.stageThumb.width, 128 / sc),
        Math.min(this.stageThumb.height, 62 / sc)
      );
    } else {
      this.stageThumb.setVisible(false);
    }

    this.modeTxt.setText(this.twoPlayer ? '双人同屏' : '单人 vs AI');
    this.diffTxt.setText(['★☆☆ 简单', '★★☆ 普通', '★★★ 困难'][this.difficulty]);
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    const tj = touchControls.consumeJust();
    const gp = pollHardwareGamepad(0);

    // 键盘 / 触控方向单步
    if (Phaser.Input.Keyboard.JustDown(this.keys.left) || tj.left) this.moveCursor(-1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.right) || tj.right) this.moveCursor(1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.up) || tj.up) this.moveCursor(0, -1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.down) || tj.down) this.moveCursor(0, 1);

    // 触控十字键 + 物理手柄长按连发移动
    const ts = touchControls.state;
    const dx = ts.right || gp.right ? 1 : ts.left || gp.left ? -1 : 0;
    const dy = ts.down || gp.down ? 1 : ts.up || gp.up ? -1 : 0;
    if (dx !== 0 || dy !== 0) {
      if (dx === this.heldDir.dx && dy === this.heldDir.dy) {
        this.repeatTimer += dt;
        if (this.repeatTimer >= 0.34) {
          this.repeatTimer = 0.22;
          this.moveCursor(dx, dy);
        }
      } else {
        this.heldDir = { dx, dy };
        this.repeatTimer = 0;
        if (gp.left || gp.right || gp.up || gp.down) this.moveCursor(dx, dy);
      }
    } else {
      this.heldDir = { dx: 0, dy: 0 };
      this.repeatTimer = 0;
    }

    // 切舞台
    if (Phaser.Input.Keyboard.JustDown(this.keys.q)) this.cycleStage(-1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) || tj.kick || tj.back || gp.kickJust || gp.backJust) this.cycleStage(1);

    // 切换当前选人目标 P1 / P2
    if (Phaser.Input.Keyboard.JustDown(this.keys.tab) || tj.target || tj.sp2 || gp.sp2Just) {
      this.pickingP2 = !this.pickingP2;
      sfx.cursor();
      this.refreshUI();
    }

    // 确认选人 / 开始战斗
    if (
      Phaser.Input.Keyboard.JustDown(this.keys.enter) ||
      Phaser.Input.Keyboard.JustDown(this.keys.j) ||
      Phaser.Input.Keyboard.JustDown(this.keys.space) ||
      tj.start ||
      tj.punch ||
      tj.sp1 ||
      gp.startJust ||
      gp.punchJust ||
      gp.sp1Just
    ) {
      this.confirmStep();
    }
  }
}
