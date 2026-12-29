import Phaser from 'phaser';
import { musicEngine } from '../audio/MusicEngine';
import { sfx } from '../audio/Sfx';
import { voiceManager } from '../audio/VoiceManager';
import { pollHardwareGamepad } from '../input/CommandBuffer';
import { ARCADE_FONT, UI_FONT } from '../ui/CrispText';
import { touchControls } from '../ui/TouchControls';
import { GAME_REGISTRY } from './BootScene';
import type { FighterCategory, FighterConfig, FightInitData, GamePlayMode, StageConfig } from '../types';
import { loadThumbnailsForFighters } from '../utils/FighterAssetLoader';
import { resolveAnimKey } from '../utils/SpriteLoader';

// 原生 852x480 超清街机选人界面 —— 支持分类筛选 + 分页，轻松容纳 71+ 全明星角色！
const W = 852;
const H = 480;
const COLS = 12;
const ROWS = 4;
const PER_PAGE = COLS * ROWS; // 48 per page, 格子更大更清晰！
const CELL_W = 42;
const CELL_H = 44;
const GAP = 3;

type CategoryId = 'ALL' | FighterCategory;

const CATEGORIES: Array<{ id: CategoryId; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'streetfighter', label: '街霸' },
  { id: 'kof', label: '拳皇' },
  { id: 'samsho', label: '侍魂' },
  { id: 'marvel', label: '漫威' },
  { id: 'original', label: '原创' },
  { id: 'other', label: '其他' },
];

function matchCategory(cfg: FighterConfig, cat: CategoryId): boolean {
  if (cat === 'ALL') return true;
  return (cfg.category ?? 'other') === cat;
}

export class SelectScene extends Phaser.Scene {
  private roster: FighterConfig[] = [];
  private stages: StageConfig[] = [];
  private filteredIndices: number[] = [];
  private category: CategoryId = 'ALL';
  private page = 0;

  private p1Idx = 0;
  private p2Idx = 1;
  private stageIdx = 0;
  private twoPlayer = false;
  private difficulty: 0 | 1 | 2 = 1;
  private playMode: GamePlayMode = 'vs';
  private noProjectiles = false;
  private p1Team: number[] = [];
  private p2Team: number[] = [];
  private modeTabBgs = new Map<GamePlayMode, Phaser.GameObjects.Rectangle>();
  private modeTabTxts = new Map<GamePlayMode, Phaser.GameObjects.Text>();
  private noProjBg!: Phaser.GameObjects.Rectangle;
  private noProjTxt!: Phaser.GameObjects.Text;
  private randBtnTxt!: Phaser.GameObjects.Text;
  private teamP1Txt!: Phaser.GameObjects.Text;
  private teamP2Txt!: Phaser.GameObjects.Text;
  private survivalBestTxt!: Phaser.GameObjects.Text;
  private pickingP2 = false;
  private repeatTimer = 0;
  private heldDir: { dx: number; dy: number } = { dx: 0, dy: 0 };

  private gridContainer!: Phaser.GameObjects.Container;
  private tabBgs = new Map<CategoryId, Phaser.GameObjects.Rectangle>();
  private tabTxts = new Map<CategoryId, Phaser.GameObjects.Text>();
  private pageTxt!: Phaser.GameObjects.Text;
  private prevPageBtn!: Phaser.GameObjects.Rectangle;
  private nextPageBtn!: Phaser.GameObjects.Rectangle;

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
  private cellMap = new Map<number, { x: number; y: number }>();
  private searchQuery = '';
  private searchEl: HTMLInputElement | null = null;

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

    // 默认展示：SF6 3D 隆 vs NES 真帧莱昂纳多（跨世代巅峰对决！）
    const sf6Ryu = this.roster.findIndex((r) => r.key === 'sf6_ryu');
    const cvsRyu = this.roster.findIndex((r) => r.key === 'cvsryu');
    const leoIdx = this.roster.findIndex((r) => r.key === 'leo');
    this.p1Idx = sf6Ryu >= 0 ? sf6Ryu : cvsRyu >= 0 ? cvsRyu : 0;
    this.p2Idx = leoIdx >= 0 && leoIdx !== this.p1Idx ? leoIdx : Math.min(1, this.roster.length - 1);

    const guileStageIdx = this.stages.findIndex((s) => s.key.includes('ssf2_guile'));
    if (guileStageIdx >= 0) this.stageIdx = guileStageIdx;

    // 默认 3v3 队列（3 名不重复角色）
    this.p1Team = [this.p1Idx];
    this.p2Team = [this.p2Idx];
    for (let i = 0; i < this.roster.length && this.p1Team.length < 3; i++) {
      if (!this.p1Team.includes(i)) this.p1Team.push(i);
    }
    for (let i = this.roster.length - 1; i >= 0 && this.p2Team.length < 3; i--) {
      if (!this.p2Team.includes(i)) this.p2Team.push(i);
    }

    this.category = 'ALL';
    this.page = 0;
    this.pickingP2 = false;
    this.repeatTimer = 0;
    this.heldDir = { dx: 0, dy: 0 };

    this.drawSuperArcadeBackground();
    this.buildHeaderAndTabs();
    this.buildSidePanels();

    this.gridContainer = this.add.container(0, 0).setDepth(10);
    this.p1CursorGfx = this.add.graphics().setDepth(20);
    this.p2CursorGfx = this.add.graphics().setDepth(21);

    this.buildStageAndControlsBar();
    this.mountSearchInput();
    this.bindInputs();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unmountSearchInput();
    });

    this.applyCategory('ALL', true);
  }

  private mountSearchInput(): void {
    this.unmountSearchInput();
    const el = document.createElement('input');
    el.id = 'roster-search';
    el.type = 'search';
    el.placeholder = '🔍 搜索角色 (如 ryu / 漫威 / wolverine / 春丽)...';
    el.style.cssText = [
      'position:fixed',
      'left:50%',
      'top:44px',
      'transform:translateX(-50%)',
      'z-index:40',
      'width:min(280px, 56vw)',
      'height:24px',
      'padding:0 10px',
      'border-radius:12px',
      'border:1px solid rgba(56,189,248,0.85)',
      'background:rgba(4,10,32,0.88)',
      'color:#f8fafc',
      'font-size:12px',
      'outline:none',
      'box-shadow:0 2px 10px rgba(0,0,0,0.45)',
    ].join(';');
    el.addEventListener('input', () => {
      this.searchQuery = el.value.trim().toLowerCase();
      this.applyCategory(this.category, false);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        el.value = '';
        this.searchQuery = '';
        el.blur();
        this.applyCategory(this.category, false);
      } else if (e.key === 'Enter') {
        el.blur();
      }
      e.stopPropagation();
    });
    document.body.appendChild(el);
    this.searchEl = el;
  }

  private unmountSearchInput(): void {
    if (this.searchEl) {
      this.searchEl.remove();
      this.searchEl = null;
    }
    const stale = document.getElementById('roster-search');
    if (stale) stale.remove();
  }

  private drawSuperArcadeBackground(): void {
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x04095c, 0x04095c, 0x02042e, 0x02042e, 1);
    bg.fillRect(0, 0, W, H);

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

    bg.lineStyle(1, 0x3b82f6, 0.22);
    bg.lineBetween(24, 342, W - 24, 342);
    bg.lineBetween(24, 434, W - 24, 434);
  }

  private buildHeaderAndTabs(): void {
    this.add.rectangle(W / 2, 26, W - 40, 44, 0x060b3d, 0.88).setStrokeStyle(1.5, 0x38bdf8, 0.5);
    this.add.text(W / 2, 20, '激龟快打 × 街霸6 × CvS2  ·  全明星选人', {
      fontFamily: UI_FONT,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#fde047',
      stroke: '#b91c1c',
      strokeThickness: 4,
    }).setOrigin(0.5);
    this.add.text(W / 2, 39, `PLAYER SELECT · ${this.roster.length} 名角色 / ${this.stages.length} 大舞台 · 含 SF6 3D & M.U.G.E.N 真帧数据`, {
      fontFamily: UI_FONT,
      fontSize: '9.5px',
      fontStyle: 'bold',
      color: '#93c5fd',
    }).setOrigin(0.5);

    // 立体 1P / 2P 标志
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

    // 分类筛选标签条（放在网格正上方，1P 与 2P 之间！）
    const tabW = 64;
    const tabGap = 4;
    const totalW = CATEGORIES.length * tabW + (CATEGORIES.length - 1) * tabGap;
    const sx = Math.floor((W - totalW) / 2);
    CATEGORIES.forEach((cat, i) => {
      const x = sx + i * (tabW + tabGap) + tabW / 2;
      const cnt = this.roster.filter((c) => matchCategory(c, cat.id)).length;
      const r = this.add.rectangle(x, 68, tabW, 22, 0x0f1b38, 0.96)
        .setStrokeStyle(1.5, 0x3b82f6)
        .setInteractive({ useHandCursor: true });
      const t = this.add.text(x, 68, `${cat.label}(${cnt})`, {
        fontFamily: UI_FONT,
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#cbd5e1',
      }).setOrigin(0.5);
      r.on('pointerdown', () => {
        sfx.unlock();
        sfx.cursor();
        this.applyCategory(cat.id, false);
      });
      this.tabBgs.set(cat.id, r);
      this.tabTxts.set(cat.id, t);
    });

    // 翻页控件（网格正下方，留出空间给模式切换条）
    this.prevPageBtn = this.add.rectangle(W / 2 - 58, 293, 62, 19, 0x0f1b38, 0.95)
      .setStrokeStyle(1.5, 0x38bdf8)
      .setInteractive({ useHandCursor: true });
    this.add.text(W / 2 - 58, 293, '◀ 上页', {
      fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#e2e8f0',
    }).setOrigin(0.5);
    this.prevPageBtn.on('pointerdown', () => {
      const totalPages = Math.max(1, Math.ceil(this.filteredIndices.length / PER_PAGE));
      if (totalPages <= 1) return;
      this.page = (this.page - 1 + totalPages) % totalPages;
      sfx.cursor();
      this.rebuildGrid();
      this.refreshUI();
    });

    this.pageTxt = this.add.text(W / 2, 293, '1 / 1', {
      fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: '#fde047',
    }).setOrigin(0.5);

    this.nextPageBtn = this.add.rectangle(W / 2 + 58, 293, 62, 19, 0x0f1b38, 0.95)
      .setStrokeStyle(1.5, 0x38bdf8)
      .setInteractive({ useHandCursor: true });
    this.add.text(W / 2 + 58, 293, '下页 ▶', {
      fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#e2e8f0',
    }).setOrigin(0.5);
    this.nextPageBtn.on('pointerdown', () => {
      const totalPages = Math.max(1, Math.ceil(this.filteredIndices.length / PER_PAGE));
      if (totalPages <= 1) return;
      this.page = (this.page + 1) % totalPages;
      sfx.cursor();
      this.rebuildGrid();
      this.refreshUI();
    });

    // 3v3 战队预览文字 & 生存模式最高连胜
    this.teamP1Txt = this.add.text(154, 293, '', {
      fontFamily: UI_FONT, fontSize: '9px', fontStyle: 'bold', color: '#7dd3fc',
    }).setOrigin(0, 0.5);
    this.teamP2Txt = this.add.text(W - 154, 293, '', {
      fontFamily: UI_FONT, fontSize: '9px', fontStyle: 'bold', color: '#fca5a5',
    }).setOrigin(1, 0.5);
    this.survivalBestTxt = this.add.text(154, 293, '', {
      fontFamily: UI_FONT, fontSize: '9.5px', fontStyle: 'bold', color: '#fde047',
    }).setOrigin(0, 0.5);

    // 玩法模式切换条 + 纯近战(禁波)开关 + 随机选人/组队按钮（紧凑置于 y=322）
    const modeDefs: Array<{ id: GamePlayMode; label: string; w: number }> = [
      { id: 'vs', label: '1v1 VS', w: 72 },
      { id: 'team3v3', label: '3v3 车轮', w: 80 },
      { id: 'survival', label: '无尽生存', w: 80 },
    ];
    let mx = 186;
    for (const md of modeDefs) {
      const cx = mx + md.w / 2;
      const bg = this.add.rectangle(cx, 322, md.w, 22, 0x0f1b38, 0.96)
        .setStrokeStyle(1.5, 0x3b82f6)
        .setInteractive({ useHandCursor: true });
      const tx = this.add.text(cx, 322, md.label, {
        fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#cbd5e1',
      }).setOrigin(0.5);
      bg.on('pointerdown', () => {
        sfx.unlock();
        sfx.cursor();
        this.playMode = md.id;
        if (md.id === 'survival') this.pickingP2 = false;
        this.refreshUI();
      });
      this.modeTabBgs.set(md.id, bg);
      this.modeTabTxts.set(md.id, tx);
      mx += md.w + 8;
    }

    this.noProjBg = this.add.rectangle(mx + 56, 322, 112, 22, 0x1e293b, 0.96)
      .setStrokeStyle(1.5, 0x64748b)
      .setInteractive({ useHandCursor: true });
    this.noProjTxt = this.add.text(mx + 56, 322, '纯近战(禁波): 关', {
      fontFamily: UI_FONT, fontSize: '9.5px', fontStyle: 'bold', color: '#cbd5e1',
    }).setOrigin(0.5);
    this.noProjBg.on('pointerdown', () => {
      sfx.unlock();
      sfx.cursor();
      this.noProjectiles = !this.noProjectiles;
      this.refreshUI();
    });
    mx += 112 + 8;

    const randBg = this.add.rectangle(mx + 56, 322, 112, 22, 0x312e81, 0.96)
      .setStrokeStyle(1.5, 0xa78bfa)
      .setInteractive({ useHandCursor: true });
    this.randBtnTxt = this.add.text(mx + 56, 322, '🎲 随机选人', {
      fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#fef08a',
    }).setOrigin(0.5);
    randBg.on('pointerdown', () => {
      sfx.unlock();
      sfx.confirm();
      this.randomizeSelection();
    });

    // 网格外框底衬
    const gridW = COLS * CELL_W + (COLS - 1) * GAP;
    const gridH = ROWS * CELL_H + (ROWS - 1) * GAP;
    this.add.rectangle(W / 2, 88 + gridH / 2, gridW + 10, gridH + 10, 0x020624, 0.9)
      .setStrokeStyle(2, 0xfacc15, 0.72);
  }

  private buildSidePanels(): void {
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

    this.p1PanelFrame.on('pointerdown', () => { sfx.unlock(); this.pickingP2 = false; sfx.cursor(); this.refreshUI(); });
    this.p2PanelFrame.on('pointerdown', () => { sfx.unlock(); this.pickingP2 = true; sfx.cursor(); this.refreshUI(); });

    this.add.rectangle(p1X, 152, 126, 126, 0x061b3a, 0.85).setStrokeStyle(2, 0x38bdf8, 0.95);
    this.add.rectangle(p2X, 152, 126, 126, 0x2d0b1e, 0.85).setStrokeStyle(2, 0xf87171, 0.95);

    // 动态光环衬底 + 半透明立绘背景 + 实景动态待机/出招人物剪影！
    const p1Aura = this.add.circle(p1X, 154, 48, 0x38bdf8, 0.16);
    const p2Aura = this.add.circle(p2X, 154, 48, 0xf87171, 0.16);
    this.tweens.add({ targets: [p1Aura, p2Aura], scale: 1.18, alpha: 0.08, duration: 900, yoyo: true, repeat: -1 });

    this.p1PortraitImg = this.add.image(p1X, 212, '__DEFAULT').setOrigin(0.5, 1).setAlpha(0.42).setVisible(false);
    this.p2PortraitImg = this.add.image(p2X, 212, '__DEFAULT').setOrigin(0.5, 1).setAlpha(0.42).setFlipX(true).setVisible(false);

    // 脚下霓虹投影台
    this.add.ellipse(p1X, 206, 86, 14, 0x38bdf8, 0.35);
    this.add.ellipse(p2X, 206, 86, 14, 0xf87171, 0.35);

    this.p1AnimSprite = this.add.sprite(p1X, 208, this.roster[this.p1Idx].key, '0').setOrigin(0.5, 1).setDepth(6);
    this.p2AnimSprite = this.add.sprite(p2X, 208, this.roster[this.p2Idx].key, '0').setOrigin(0.5, 1).setFlipX(true).setDepth(6);

    this.p1ActiveBadge = this.add.text(p1X, 94, '▼ 选择中', {
      fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#0f172a', backgroundColor: '#fde047', padding: { x: 6, y: 2 },
    }).setOrigin(0.5);
    this.p2ActiveBadge = this.add.text(p2X, 94, '▼ 选择中', {
      fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#0f172a', backgroundColor: '#fde047', padding: { x: 6, y: 2 },
    }).setOrigin(0.5);

    this.p1NameTxt = this.add.text(p1X, 232, '', {
      fontFamily: UI_FONT, fontSize: '17px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 3,
    }).setOrigin(0.5);
    this.p2NameTxt = this.add.text(p2X, 232, '', {
      fontFamily: UI_FONT, fontSize: '17px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 3,
    }).setOrigin(0.5);

    this.p1TagTxt = this.add.text(p1X, 252, '', { fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#7dd3fc' }).setOrigin(0.5);
    this.p2TagTxt = this.add.text(p2X, 252, '', { fontFamily: UI_FONT, fontSize: '10px', fontStyle: 'bold', color: '#fca5a5' }).setOrigin(0.5);

    this.p1SkillTxt = this.add.text(p1X, 274, '', { fontFamily: UI_FONT, fontSize: '10.5px', fontStyle: 'bold', color: '#e2e8f0', align: 'center', lineSpacing: 3 }).setOrigin(0.5);
    this.p2SkillTxt = this.add.text(p2X, 274, '', { fontFamily: UI_FONT, fontSize: '10.5px', fontStyle: 'bold', color: '#e2e8f0', align: 'center', lineSpacing: 3 }).setOrigin(0.5);

    const mkTargetBtn = (x: number, label: string, color: number, onClick: () => void) => {
      const r = this.add.rectangle(x, 314, 128, 26, 0x0f172a, 0.94).setStrokeStyle(1.5, color).setInteractive({ useHandCursor: true });
      this.add.text(x, 314, label, { fontFamily: UI_FONT, fontSize: '12px', fontStyle: 'bold', color: '#f8fafc' }).setOrigin(0.5);
      r.on('pointerdown', () => { sfx.unlock(); onClick(); });
    };
    mkTargetBtn(p1X, '切换选择 P1', 0x38bdf8, () => { this.pickingP2 = false; sfx.cursor(); this.refreshUI(); });
    mkTargetBtn(p2X, '切换选择 P2', 0xf87171, () => { this.pickingP2 = true; sfx.cursor(); this.refreshUI(); });
  }

  private applyCategory(cat: CategoryId, initial: boolean): void {
    this.category = cat;
    const q = this.searchQuery;
    this.filteredIndices = [];
    this.roster.forEach((cfg, idx) => {
      if (!matchCategory(cfg, cat)) return;
      if (q) {
        const hay = `${cfg.key} ${cfg.displayName} ${cfg.gameTag} ${cfg.category ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      this.filteredIndices.push(idx);
    });
    if (this.filteredIndices.length === 0 && !q) {
      this.filteredIndices = this.roster.map((_, i) => i);
    }

    // 高亮激活标签
    for (const c of CATEGORIES) {
      const active = c.id === cat;
      this.tabBgs.get(c.id)?.setFillStyle(active ? 0x1d4ed8 : 0x0f1b38, 0.96);
      this.tabBgs.get(c.id)?.setStrokeStyle(active ? 2 : 1.5, active ? 0xfde047 : 0x3b82f6);
      this.tabTxts.get(c.id)?.setColor(active ? '#fde047' : '#cbd5e1');
    }

    // 自动跳到包含当前选人角色的那一页
    const focusIdx = this.pickingP2 ? this.p2Idx : this.p1Idx;
    const posInFiltered = this.filteredIndices.indexOf(focusIdx);
    this.page = posInFiltered >= 0 ? Math.floor(posInFiltered / PER_PAGE) : 0;
    if (!initial && posInFiltered < 0 && this.filteredIndices.length > 0) {
      if (this.pickingP2) this.p2Idx = this.filteredIndices[0];
      else this.p1Idx = this.filteredIndices[0];
    }

    this.rebuildGrid();
    this.refreshUI();
  }

  private rebuildGrid(): void {
    this.gridContainer.removeAll(true);
    this.cellMap.clear();

    const totalPages = Math.max(1, Math.ceil(this.filteredIndices.length / PER_PAGE));
    if (this.page >= totalPages) this.page = 0;
    this.pageTxt.setText(`${this.page + 1} / ${totalPages}`);
    const multiPage = totalPages > 1;
    this.prevPageBtn.setAlpha(multiPage ? 1 : 0.35);
    this.nextPageBtn.setAlpha(multiPage ? 1 : 0.35);

    const gridW = COLS * CELL_W + (COLS - 1) * GAP;
    const startX = Math.floor((W - gridW) / 2);
    const startY = 88;
    const slice = this.filteredIndices.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    if (slice.length === 0) {
      const emptyTxt = this.add.text(W / 2, 180, '未找到匹配角色，请更换关键词或清空搜索', {
        fontFamily: UI_FONT, fontSize: '14px', fontStyle: 'bold', color: '#94a3b8',
      }).setOrigin(0.5);
      this.gridContainer.add(emptyTxt);
      return;
    }
    const pageFighters = slice.map((idx) => this.roster[idx]);
    // 安全批量加载当前页小头像与立绘（超时重试+错误隔离，完成后自动刷新！）
    loadThumbnailsForFighters(this, [...pageFighters, this.roster[this.p1Idx], this.roster[this.p2Idx]], () => {
      if (this.scene.isActive('SelectScene') && this.gridContainer?.active) {
        this.rebuildGrid();
        this.refreshUI();
      }
    });

    slice.forEach((rosterIdx, slotIdx) => {
      const cfg = this.roster[rosterIdx];
      const col = slotIdx % COLS;
      const row = Math.floor(slotIdx / COLS);
      const x = startX + col * (CELL_W + GAP) + CELL_W / 2;
      const y = startY + row * (CELL_H + GAP) + CELL_H / 2;
      this.cellMap.set(rosterIdx, { x, y });

      const bgTint =
        cfg.category === 'marvel' ? 0x0c3c6e :
        cfg.category === 'kof' ? 0x4c2411 :
        cfg.category === 'samsho' ? 0x4a1628 :
        cfg.category === 'streetfighter' ? 0x16385e :
        cfg.category === 'original' ? 0x183d2e :
        0x1f2544;
      const box = this.add.rectangle(x, y, CELL_W, CELL_H, bgTint, 0.96)
        .setStrokeStyle(1, cfg.manifest.hasFrameData ? 0x38bdf8 : cfg.color, 0.85)
        .setInteractive({ useHandCursor: true });
      this.gridContainer.add(box);

      const iKey = `icon_${cfg.key}`;
      const pKey = `portrait_${cfg.key}`;
      if (this.textures.exists(iKey)) {
        const img = this.add.image(x, y - 3, iKey);
        const sc = Math.min((CELL_W - 4) / img.width, (CELL_H - 12) / img.height);
        img.setScale(sc);
        this.gridContainer.add(img);
      } else if (this.textures.exists(pKey)) {
        const img = this.add.image(x, y - 3, pKey);
        const sc = Math.min((CELL_W - 4) / img.width, (CELL_H - 12) / img.height);
        img.setScale(sc);
        this.gridContainer.add(img);
      } else if (this.textures.exists(cfg.key)) {
        const idleAnim = this.anims.get(resolveAnimKey(cfg, 'IDLE'));
        const idleFrame = idleAnim?.frames?.[0]?.textureFrame !== undefined ? String(idleAnim.frames[0].textureFrame) : '0';
        const mini = this.add.sprite(x, y + 10, cfg.key, idleFrame).setOrigin(0.5, 1);
        const sc = Math.min(0.62, Math.max(0.32, 28 / Math.max(24, cfg.manifest.avgBodyH || cfg.manifest.height)));
        mini.setScale(sc);
        this.gridContainer.add(mini);
      } else {
        const ph = this.add.text(x, y - 4, cfg.displayName.slice(0, 2), {
          fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: '#93c5fd',
        }).setOrigin(0.5);
        this.gridContainer.add(ph);
      }

      const nameBg = this.add.rectangle(x, y + CELL_H / 2 - 5, CELL_W - 2, 10, 0x000000, 0.78);
      const rawShort = cfg.displayName
        .replace(/\(.*\)/, '')
        .replace('超级施莱德', '超施莱德')
        .replace('二阶堂红丸', '红丸')
        .replace('春日野樱', '樱')
        .replace('神月卡琳', '卡琳');
      const shortName = rawShort.length > 4 ? rawShort.slice(0, 4) : rawShort;
      const nameTxt = this.add.text(x, y + CELL_H / 2 - 5, shortName, {
        fontFamily: UI_FONT,
        fontSize: rawShort.length >= 4 ? '7.5px' : '8.5px',
        fontStyle: 'bold',
        color: '#f8fafc',
      }).setOrigin(0.5);
      this.gridContainer.add([nameBg, nameTxt]);

      box.on('pointerdown', () => {
        sfx.unlock();
        const wasSame = this.pickingP2 ? this.p2Idx === rosterIdx : this.p1Idx === rosterIdx;
        if (!this.pickingP2) {
          this.p1Idx = rosterIdx;
          if (this.playMode === 'team3v3') this.pushToTeam(this.p1Team, rosterIdx);
        } else {
          this.p2Idx = rosterIdx;
          if (this.playMode === 'team3v3') this.pushToTeam(this.p2Team, rosterIdx);
        }
        sfx.cursor();
        this.refreshUI();
        if (wasSame && this.playMode !== 'team3v3') this.confirmStep();
      });
    });
  }

  private drawBracketCursor(gfx: Phaser.GameObjects.Graphics, cx: number, cy: number, color: number): void {
    const hw = CELL_W / 2 + 1;
    const hh = CELL_H / 2 + 1;
    const len = 10;
    gfx.lineStyle(3, color, 1);
    gfx.lineBetween(cx - hw, cy - hh, cx - hw + len, cy - hh);
    gfx.lineBetween(cx - hw, cy - hh, cx - hw, cy - hh + len);
    gfx.lineBetween(cx + hw, cy - hh, cx + hw - len, cy - hh);
    gfx.lineBetween(cx + hw, cy - hh, cx + hw, cy - hh + len);
    gfx.lineBetween(cx - hw, cy + hh, cx - hw + len, cy + hh);
    gfx.lineBetween(cx - hw, cy + hh, cx - hw, cy + hh - len);
    gfx.lineBetween(cx + hw, cy + hh, cx + hw - len, cy + hh);
    gfx.lineBetween(cx + hw, cy + hh, cx + hw, cy + hh - len);
    gfx.lineStyle(1, color, 0.55);
    gfx.strokeRect(cx - hw, cy - hh, hw * 2, hh * 2);
  }

  private buildStageAndControlsBar(): void {
    const barY = 388;
    this.add.rectangle(116, barY, 134, 68, 0x050b2a, 0.92).setStrokeStyle(2, 0x38bdf8, 0.85);
    this.stageThumb = this.add.image(116, barY, '__DEFAULT').setVisible(false);

    const mkBtn = (x: number, y: number, w: number, h: number, label: string, border: number, fill = 0x0c1638, onClick: () => void) => {
      const r = this.add.rectangle(x, y, w, h, fill, 0.94).setStrokeStyle(2, border).setInteractive({ useHandCursor: true });
      const t = this.add.text(x, y, label, { fontFamily: UI_FONT, fontSize: '13px', fontStyle: 'bold', color: '#f8fafc', stroke: '#000', strokeThickness: 2 }).setOrigin(0.5);
      r.on('pointerdown', () => { sfx.unlock(); onClick(); });
      return t;
    };

    this.add.text(204, 358, 'STAGE SELECT · 战斗舞台', { fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: '#fde047' });
    this.stageTxt = mkBtn(318, 392, 232, 34, '', 0x34d399, 0x0b2538, () => this.cycleStage(1));

    this.add.text(456, 358, 'MODE', { fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: '#7dd3fc' });
    this.modeTxt = mkBtn(504, 392, 114, 34, '', 0x60a5fa, 0x0f1f46, () => {
      this.twoPlayer = !this.twoPlayer;
      sfx.cursor();
      this.refreshUI();
    });

    this.add.text(574, 358, 'ATTACK LEVEL', { fontFamily: UI_FONT, fontSize: '11px', fontStyle: 'bold', color: '#fbbf24' });
    this.diffTxt = mkBtn(632, 392, 116, 34, '', 0xfbbf24, 0x2c1b0c, () => {
      this.difficulty = ((this.difficulty + 1) % 3) as 0 | 1 | 2;
      sfx.cursor();
      this.refreshUI();
    });

    const startRect = this.add.rectangle(764, 392, 134, 46, 0xdc2626, 0.96).setStrokeStyle(3, 0xfde047).setInteractive({ useHandCursor: true });
    const startLabel = this.add.text(764, 392, '▶ 开始战斗\nEnter / START', {
      fontFamily: UI_FONT, fontSize: '13px', fontStyle: 'bold', color: '#fef08a', align: 'center', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5);
    this.tweens.add({ targets: [startRect, startLabel], scale: 1.04, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    startRect.on('pointerdown', () => this.confirmStep());

    this.add.text(W / 2, 456, '出招: ↓↘→+拳(必杀) · →↓↘+拳/↓↙←+脚(特技) · 满气↓↘→×2+拳(超杀)  |  支持键盘/触控十字&摇杆/USB手柄', {
      fontFamily: UI_FONT, fontSize: '10.5px', fontStyle: 'bold', color: '#cbd5e1', stroke: '#000', strokeThickness: 2,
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
    const list = this.filteredIndices;
    if (list.length === 0) return;
    const curRosterIdx = this.pickingP2 ? this.p2Idx : this.p1Idx;
    let pos = list.indexOf(curRosterIdx);
    if (pos < 0) pos = 0;

    if (dx !== 0) pos = (pos + dx + list.length) % list.length;
    else if (dy !== 0) {
      pos += dy * COLS;
      if (pos < 0) pos = list.length - 1;
      if (pos >= list.length) pos = pos % COLS;
      if (pos >= list.length) pos = list.length - 1;
    }

    const nextRosterIdx = list[pos];
    if (this.pickingP2) this.p2Idx = nextRosterIdx;
    else this.p1Idx = nextRosterIdx;

    const neededPage = Math.floor(pos / PER_PAGE);
    if (neededPage !== this.page) {
      this.page = neededPage;
      this.rebuildGrid();
    }
    sfx.cursor();
    voiceManager.play(this.roster[nextRosterIdx].key, 'punch', 0.50);
    this.refreshUI();
  }

  private pushToTeam(team: number[], rosterIdx: number): void {
    const existing = team.indexOf(rosterIdx);
    if (existing >= 0) team.splice(existing, 1);
    team.unshift(rosterIdx);
    if (team.length > 3) team.length = 3;
    while (team.length < 3) {
      const pick = Math.floor(Math.random() * this.roster.length);
      if (!team.includes(pick) || this.roster.length < 3) team.push(pick);
    }
  }

  private pickDistinctRandom(count: number): number[] {
    const pool = this.roster.map((_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, Math.min(count, pool.length));
  }

  private randomizeSelection(): void {
    if (this.roster.length === 0) return;
    if (this.playMode === 'team3v3') {
      const picks = this.pickDistinctRandom(6);
      this.p1Team = picks.slice(0, 3);
      this.p2Team = picks.slice(3, 6);
      while (this.p2Team.length < 3) this.p2Team.push(picks[this.p2Team.length % picks.length]);
      this.p1Idx = this.p1Team[0];
      this.p2Idx = this.p2Team[0];
    } else if (this.playMode === 'survival') {
      const picks = this.pickDistinctRandom(2);
      this.p1Idx = picks[0];
      this.p2Idx = picks[1] ?? picks[0];
    } else {
      const picks = this.pickDistinctRandom(2);
      if (!this.pickingP2) this.p1Idx = picks[0];
      else this.p2Idx = picks[0];
      if (this.p1Idx === this.p2Idx && picks[1] !== undefined) this.p2Idx = picks[1];
    }
    this.refreshUI();
  }

  private confirmStep(): void {
    sfx.unlock();
    sfx.confirm();
    touchControls.consumeJust();

    const p1 = this.roster[this.p1Idx];
    const p2 = this.roster[this.p2Idx];
    if (!p1 || !p2) return;

    this.unmountSearchInput();
    const p1TeamKeys = this.p1Team.slice(0, 3).map((i) => this.roster[i]?.key ?? p1.key);
    const p2TeamKeys = this.p2Team.slice(0, 3).map((i) => this.roster[i]?.key ?? p2.key);
    const survivalOpp = this.playMode === 'survival'
      ? (this.roster.filter((r) => r.key !== p1.key)[Math.floor(Math.random() * Math.max(1, this.roster.length - 1))] ?? p2)
      : p2;

    if (this.playMode === 'team3v3') {
      this.registry.set('tmnt_team_state', { p1Idx: 0, p2Idx: 0 });
    } else {
      this.registry.remove('tmnt_team_state');
    }

    const data: FightInitData = {
      p1Key: this.playMode === 'team3v3' ? p1TeamKeys[0] : p1.key,
      p2Key: this.playMode === 'team3v3' ? p2TeamKeys[0] : survivalOpp.key,
      stageKey: this.stages[this.stageIdx]?.key ?? '',
      twoPlayer: this.playMode === 'survival' ? false : this.twoPlayer,
      difficulty: this.difficulty,
      mode: this.playMode,
      noProjectiles: this.noProjectiles,
      p1Team: this.playMode === 'team3v3' ? p1TeamKeys : undefined,
      p2Team: this.playMode === 'team3v3' ? p2TeamKeys : undefined,
      survivalStreak: 0,
      survivalBuffs: this.playMode === 'survival' ? { atkMul: 1, startMeter: 0, carryHpRatio: 1 } : undefined,
    };
    // 进入专用的 VS 战前加载界面：100% 预载完成双方的全部精灵/特效/判定框/语音音效后才进入战斗！
    this.scene.start('VsLoadingScene', data);
  }

  private updateSidePreview(cfg: FighterConfig, portrait: Phaser.GameObjects.Image, sprite: Phaser.GameObjects.Sprite, isP2: boolean, burstPose = false): void {
    const pKey = `portrait_${cfg.key}`;
    const hasAtlas = this.textures.exists(cfg.key) && Object.keys(cfg.availableAnims).length > 0;
    if (this.textures.exists(pKey)) {
      portrait.setTexture(pKey).setVisible(true).setFlipX(isP2).setAlpha(hasAtlas ? 0.36 : 0.96);
      portrait.setScale(Math.min(126 / portrait.width, 132 / portrait.height));
    } else {
      portrait.setVisible(false);
    }

    // 懒加载模式下：若角色图集已在内存中，播放炫酷动态待机/起手式；否则清晰显示高清立绘，不触发 170+ 图集下载！
    if (hasAtlas) {
      sprite.setVisible(true).setFlipX(isP2);
      const idleKey = resolveAnimKey(cfg, 'IDLE');
      const poseKey = resolveAnimKey(cfg, burstPose ? 'SPECIAL_1' : 'IDLE');
      const playKey = this.anims.exists(poseKey) ? poseKey : idleKey;
      const firstFrame = this.anims.get(playKey)?.frames?.[0]?.textureFrame;
      sprite.setTexture(cfg.key, firstFrame !== undefined ? String(firstFrame) : '0');
      const sc = Math.min(1.65, Math.max(0.68, 92 / Math.max(36, cfg.manifest.avgBodyH || cfg.manifest.height)));
      sprite.setScale(sc);
      if (burstPose) {
        sprite.setY(202);
        this.tweens.add({ targets: sprite, y: 208, duration: 180, ease: 'Back.easeOut' });
      }
      sprite.play(playKey, true);
      if (burstPose && playKey !== idleKey) {
        sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
          if (sprite.active && this.scene.isActive('SelectScene')) {
            sprite.play(idleKey, true);
          }
        });
      }
    } else {
      sprite.setVisible(false);
    }
  }

  private refreshUI(): void {
    const p1 = this.roster[this.p1Idx];
    const p2 = this.roster[this.p2Idx];

    this.p1CursorGfx.clear();
    this.p2CursorGfx.clear();
    const pos1 = this.cellMap.get(this.p1Idx);
    const pos2 = this.cellMap.get(this.p2Idx);
    if (pos1) this.drawBracketCursor(this.p1CursorGfx, pos1.x, pos1.y, 0x38bdf8);
    if (pos2) this.drawBracketCursor(this.p2CursorGfx, pos2.x, pos2.y, 0xf87171);

    this.p1PanelFrame.setStrokeStyle(this.pickingP2 ? 2 : 4, this.pickingP2 ? 0x38bdf8 : 0x7dd3fc);
    this.p2PanelFrame.setStrokeStyle(this.pickingP2 ? 4 : 2, this.pickingP2 ? 0xfca5a5 : 0xf87171);
    this.p1ActiveBadge.setVisible(!this.pickingP2);
    this.p2ActiveBadge.setVisible(this.pickingP2);

    this.updateSidePreview(p1, this.p1PortraitImg, this.p1AnimSprite, false, !this.pickingP2);
    this.updateSidePreview(p2, this.p2PortraitImg, this.p2AnimSprite, true, this.pickingP2);

    this.p1NameTxt.setText(p1.displayName);
    this.p2NameTxt.setText(p2.displayName);
    this.p1TagTxt.setText(`[${p1.gameTag}${p1.manifest.hasFrameData ? '·真帧' : ''}] HP ${p1.hp}`);
    this.p2TagTxt.setText(`[${p2.gameTag}${p2.manifest.hasFrameData ? '·真帧' : ''}] HP ${p2.hp}`);
    this.p1SkillTxt.setText(`技1:${p1.skills.special_1.name} · 技2:${p1.skills.special_2.name}\n★超杀:${p1.skills.super.name}`).setFontSize('9px').setColor('#fde68a');
    this.p2SkillTxt.setText(`技1:${p2.skills.special_1.name} · 技2:${p2.skills.special_2.name}\n★超杀:${p2.skills.super.name}`).setFontSize('9px').setColor('#fde68a');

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

    // 刷新模式标签、纯近战开关、随机按钮及 3v3/生存 状态条
    for (const [id, bg] of this.modeTabBgs.entries()) {
      const act = id === this.playMode;
      bg.setFillStyle(act ? 0x0e7490 : 0x0f1b38, 0.96);
      bg.setStrokeStyle(act ? 2 : 1.5, act ? 0xfde047 : 0x3b82f6);
      this.modeTabTxts.get(id)?.setColor(act ? '#fde047' : '#cbd5e1');
    }
    this.noProjBg.setFillStyle(this.noProjectiles ? 0x991b1b : 0x1e293b, 0.96);
    this.noProjBg.setStrokeStyle(1.5, this.noProjectiles ? 0xfca5a5 : 0x64748b);
    this.noProjTxt.setText(`纯近战(禁波): ${this.noProjectiles ? '开' : '关'}`).setColor(this.noProjectiles ? '#fef08a' : '#cbd5e1');
    this.randBtnTxt.setText(this.playMode === 'team3v3' ? '🎲 随机组队' : '🎲 随机选人');

    const short = (idx: number) =>
      (this.roster[idx]?.displayName ?? '?')
        .replace(/\(.*$/, '')
        .replace(/\s+/g, '')
        .slice(0, 3);
    if (this.playMode === 'team3v3') {
      this.teamP1Txt.setText(`1P队: ${this.p1Team.slice(0, 3).map(short).join('/')}`);
      this.teamP2Txt.setText(`2P队: ${this.p2Team.slice(0, 3).map(short).join('/')}`);
      this.survivalBestTxt.setText('');
    } else if (this.playMode === 'survival') {
      const best = Number(localStorage.getItem('tmnt_survival_best_v1') ?? '0') || 0;
      this.teamP1Txt.setText('');
      this.teamP2Txt.setText('');
      this.survivalBestTxt.setText(`最高连胜: ${best}`);
    } else {
      this.teamP1Txt.setText('');
      this.teamP2Txt.setText('');
      this.survivalBestTxt.setText('');
    }
  }

  update(_time: number, deltaMs: number): void {
    // 若用户正在搜索框打字，暂停键盘选人热键避免误触！
    if (document.activeElement === this.searchEl) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const tj = touchControls.consumeJust();
    const gp = pollHardwareGamepad(0);

    if (Phaser.Input.Keyboard.JustDown(this.keys.left) || tj.left) this.moveCursor(-1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.right) || tj.right) this.moveCursor(1, 0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.up) || tj.up) this.moveCursor(0, -1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.down) || tj.down) this.moveCursor(0, 1);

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

    if (Phaser.Input.Keyboard.JustDown(this.keys.q)) this.cycleStage(-1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) || tj.kick || tj.back || gp.kickJust || gp.backJust) this.cycleStage(1);

    if (Phaser.Input.Keyboard.JustDown(this.keys.tab) || tj.target || tj.sp2 || gp.sp2Just) {
      this.pickingP2 = !this.pickingP2;
      sfx.cursor();
      this.refreshUI();
    }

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
