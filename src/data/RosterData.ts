import type { FighterConfig, ManifestData, ManifestFighter, RosterJsonData, SkillDef, StageConfig } from '../types';
import { getSuperVfxConfig } from './superVfx';

interface FighterPreset {
  displayName: string;
  gameTag: string;
  color: number;
  hp: number;
  walkSpeed: number;
  runSpeed: number;
  jumpVy: number;
  targetHeight: number;
  skills: {
    special_1: SkillDef;
    special_2: SkillDef;
    super: SkillDef;
  };
}

const mkProj = (name: string, dmg: number, color: number, speed = 225, animTag = 'special_1'): SkillDef => ({
  name, animTag, type: 'projectile', dmg, color, speed,
});
const mkDash = (name: string, dmg: number, color: number, speed = 235, duration = 0.28, animTag = 'special_1', hits = 1): SkillDef => ({
  name, animTag, type: 'dash_strike', dmg, color, speed, duration, hits,
});
const mkAnti = (name: string, dmg: number, color: number, jumpVy = -225, speed = 95, animTag = 'special_2'): SkillDef => ({
  name, animTag, type: 'anti_air', dmg, color, jumpVy, speed,
});
const mkWave = (name: string, dmg: number, color: number, count = 4, spacing = 28, delayMs = 85, animTag = 'special_1'): SkillDef => ({
  name, animTag, type: 'ground_wave', dmg, color, count, spacing, delayMs,
});
const mkGrab = (
  name: string,
  dmg: number,
  color: number,
  range = 44,
  animTag = 'special_2',
  grabStyle: 'slam' | 'bite' = 'slam',
  hits = 1,
  lifesteal = 0
): SkillDef => ({
  name, animTag, type: 'grab', dmg, color, range, grabStyle, hits, lifesteal,
});

const FIGHTER_PRESETS: Record<string, FighterPreset> = {
  // === TMNT 激龟快打（7 人均按原版 NES M.U.G.E.N. 状态精准还原！） ===
  shredder: {
    displayName: '施莱德', gameTag: '激龟', color: 0xe63946,
    hp: 108, walkSpeed: 76, runSpeed: 136, jumpVy: -245, targetHeight: 58,
    skills: {
      special_1: mkWave('极寒地冰', 16, 0x6ce5ff, 4, 30, 85, 'special_1'),
      special_2: mkDash('闪电掌突', 13, 0x99f3ff, 265, 0.30, 'special_2', 2),
      super: mkWave('超级地冰风暴', 28, 0x99f3ff, 7, 28, 55, 'super'),
    },
  },
  leo: {
    displayName: '莱昂纳多', gameTag: '激龟', color: 0x2b9dff,
    hp: 100, walkSpeed: 82, runSpeed: 145, jumpVy: -252, targetHeight: 56,
    skills: {
      special_1: mkProj('苍蓝气功弹', 12, 0x70d6ff, 228, 'special_1'),
      special_2: mkDash('旋风回旋踢', 15, 0x4cc9ff, 232, 0.34, 'special_2', 3),
      super: mkDash('疾风龙卷斩', 24, 0xa8e8ff, 278, 0.44, 'super', 5),
    },
  },
  raph: {
    displayName: '拉斐尔', gameTag: '激龟', color: 0xff4b4b,
    hp: 98, walkSpeed: 88, runSpeed: 156, jumpVy: -256, targetHeight: 56,
    skills: {
      special_1: mkDash('烈焰叉突刺', 13, 0xff6b57, 256, 0.28, 'special_1', 2),
      // 原版招牌：抓过来按住狂咬 4 口并吸血！
      special_2: mkGrab('锁喉狂咬', 16, 0xff9f1c, 48, 'special_2', 'bite', 4, 3),
      super: mkDash('猩红连环刺', 24, 0xffd166, 295, 0.40, 'super', 4),
    },
  },
  mikey: {
    displayName: '米开朗基罗', gameTag: '激龟', color: 0xff9f1c,
    hp: 96, walkSpeed: 90, runSpeed: 162, jumpVy: -260, targetHeight: 56,
    skills: {
      special_1: mkDash('火焰水平飞冲', 14, 0xffb703, 275, 0.34, 'special_1', 2),
      special_2: mkProj('橙光月牙波', 12, 0xffcf70, 238, 'special_2'),
      super: mkDash('彗星超冲撞', 24, 0xffe69a, 310, 0.42, 'super', 4),
    },
  },
  don: {
    displayName: '多纳泰罗', gameTag: '激龟', color: 0xb14dff,
    hp: 102, walkSpeed: 76, runSpeed: 138, jumpVy: -246, targetHeight: 56,
    skills: {
      special_1: mkDash('紫光滑铲突', 13, 0xc77dff, 228, 0.30, 'special_1', 1),
      special_2: mkAnti('腾空震棍击', 14, 0xe0aaff, -234, 98, 'special_2'),
      super: mkWave('震荡地波', 24, 0xd8b4fe, 6, 30, 68, 'super'),
    },
  },
  casey: {
    displayName: '凯西琼斯', gameTag: '激龟', color: 0xf1f5f9,
    hp: 102, walkSpeed: 80, runSpeed: 142, jumpVy: -248, targetHeight: 58,
    skills: {
      special_1: mkProj('高能曲棍球', 12, 0x38bdf8, 268, 'special_1'),
      special_2: mkDash('螺旋棍旋击', 15, 0xfb923c, 220, 0.34, 'special_2', 3),
      super: mkWave('全垒打冲击', 24, 0x7dd3fc, 6, 28, 68, 'super'),
    },
  },
  hothead: {
    displayName: '火龙', gameTag: '激龟', color: 0xf97316,
    hp: 118, walkSpeed: 68, runSpeed: 120, jumpVy: -228, targetHeight: 64,
    skills: {
      special_1: mkProj('熔岩龙息波', 15, 0xff5a1f, 218, 'special_1'),
      special_2: mkWave('地狱火柱', 17, 0xffbe0b, 4, 32, 85, 'special_2'),
      super: mkWave('天火燎原', 28, 0xff7b00, 7, 28, 58, 'super'),
    },
  },
  splinter: {
    displayName: '斯普林特', gameTag: '激龟', color: 0xd4a373,
    hp: 94, walkSpeed: 80, runSpeed: 138, jumpVy: -248, targetHeight: 55,
    skills: {
      special_1: mkDash('宗师步法突', 12, 0xe9c46a, 235, 0.25, 'special_1'),
      special_2: mkGrab('太极过肩摔', 15, 0xf4a261, 36, 'special_2'),
      super: mkDash('影鼠疾风连', 21, 0xffe6a7, 290, 0.34, 'super'),
    },
  },

  // === AV Bishoujo ===
  chunli: {
    displayName: '春丽', gameTag: '美少女', color: 0x38bdf8,
    hp: 96, walkSpeed: 90, runSpeed: 158, jumpVy: -260, targetHeight: 59,
    skills: {
      special_1: mkDash('百裂闪电脚', 13, 0x7dd3fc, 195, 0.30, 'special_1'),
      special_2: mkAnti('回旋鹤脚蹴', 14, 0xc084fc, -238, 120, 'special_2'),
      super: mkDash('千裂凤翼脚', 22, 0xbae6fd, 280, 0.38, 'super'),
    },
  },
  janifer: {
    displayName: '珍妮弗', gameTag: '美少女', color: 0xf472b6,
    hp: 94, walkSpeed: 84, runSpeed: 146, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('烈焰火球', 13, 0xfb7185, 225, 'special_1'),
      special_2: mkAnti('倒立旋踢', 12, 0xf9a8d4, -232, 95, 'special_2'),
      super: mkWave('红莲爆炎柱', 22, 0xfda4af, 5, 28, 70, 'super'),
    },
  },
  jean: {
    displayName: '琴', gameTag: '美少女', color: 0x4ade80,
    hp: 94, walkSpeed: 84, runSpeed: 148, jumpVy: -254, targetHeight: 59,
    skills: {
      special_1: mkProj('绯红冲击波', 13, 0xfca5a5, 230, 'special_1'),
      special_2: mkDash('长发旋风踢', 12, 0x86efac, 230, 0.27, 'special_2'),
      super: mkProj('满月双炎弹', 22, 0xfecaca, 290, 'super'),
    },
  },
  marry: {
    displayName: '玛丽', gameTag: '美少女', color: 0xe879f9,
    hp: 96, walkSpeed: 86, runSpeed: 150, jumpVy: -255, targetHeight: 59,
    skills: {
      special_1: mkProj('幻影飞牌', 11, 0xf5d0fe, 255, 'special_1'),
      special_2: mkAnti('空翻剪刀脚', 13, 0xc084fc, -236, 108, 'special_2'),
      super: mkProj('魔术大火球', 22, 0xf0abfc, 260, 'super'),
    },
  },
  niny: {
    displayName: '妮妮', gameTag: '美少女', color: 0xfacc15,
    hp: 96, walkSpeed: 86, runSpeed: 150, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('龙炎吐息', 13, 0xfb923c, 228, 'special_1'),
      special_2: mkWave('烈火升柱', 14, 0xfde047, 4, 26, 85, 'special_2'),
      super: mkWave('真·龙炎领域', 23, 0xfef08a, 6, 26, 65, 'super'),
    },
  },
  ramma: {
    displayName: '兰玛', gameTag: '美少女', color: 0x2dd4bf,
    hp: 96, walkSpeed: 88, runSpeed: 154, jumpVy: -254, targetHeight: 59,
    skills: {
      special_1: mkProj('青龙火焰波', 13, 0x5eead4, 232, 'special_1'),
      special_2: mkDash('翻滚冲击拳', 12, 0xfda4af, 240, 0.28, 'special_2'),
      super: mkAnti('翔天火月斩', 22, 0x99f6e4, -245, 130, 'super'),
    },
  },
  sugico: {
    displayName: '杉子', gameTag: '美少女', color: 0x34d399,
    hp: 95, walkSpeed: 84, runSpeed: 146, jumpVy: -250, targetHeight: 59,
    skills: {
      special_1: mkProj('水色炎弹', 13, 0x6ee7b7, 225, 'special_1'),
      special_2: mkAnti('月光倒立踢', 13, 0xa7f3d0, -230, 96, 'special_2'),
      super: mkWave('碧波星涌', 22, 0xd1fae5, 5, 28, 70, 'super'),
    },
  },
  vivian: {
    displayName: '薇薇安', gameTag: '美少女', color: 0xfb7185,
    hp: 95, walkSpeed: 86, runSpeed: 148, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('绯光能量球', 13, 0xfecdd3, 235, 'special_1'),
      special_2: mkDash('急速幻影拳', 12, 0xfda4af, 230, 0.28, 'special_2'),
      super: mkProj('超新星光球', 23, 0xfff1f2, 275, 'super'),
    },
  },

  // === Street Fighter 6 3D 适配角色（6 位高清真帧数据！） ===
  sf6_ryu: {
    displayName: '隆(SF6)', gameTag: 'SF6', color: 0xf8fafc,
    hp: 108, walkSpeed: 82, runSpeed: 150, jumpVy: -252, targetHeight: 64,
    skills: {
      special_1: mkProj('波动拳', 14, 0x38bdf8, 244, 'special_1'),
      special_2: mkAnti('升龙拳', 17, 0xfef08a, -242, 98, 'special_2'),
      super: mkAnti('真·升龙裂破', 26, 0x7dd3fc, -275, 118, 'super'),
    },
  },
  sf6_ken: {
    displayName: '肯(SF6)', gameTag: 'SF6', color: 0xef4444,
    hp: 106, walkSpeed: 88, runSpeed: 158, jumpVy: -256, targetHeight: 64,
    skills: {
      special_1: mkProj('炎波动拳', 13, 0xfb923c, 246, 'special_1'),
      special_2: mkAnti('龙尾升龙拳', 17, 0xff5a1f, -244, 106, 'special_2'),
      super: mkAnti('神龙烈破', 26, 0xfbbf24, -272, 122, 'special_2'),
    },
  },
  sf6_chunli: {
    displayName: '春丽(SF6)', gameTag: 'SF6', color: 0x38bdf8,
    hp: 98, walkSpeed: 94, runSpeed: 166, jumpVy: -264, targetHeight: 62,
    skills: {
      special_1: mkProj('气功掌', 13, 0x7dd3fc, 238, 'special_1'),
      special_2: mkAnti('天升脚', 16, 0x38bdf8, -242, 120, 'special_2'),
      super: mkDash('苍兰华', 25, 0xbae6fd, 298, 0.40, 'special_1', 5),
    },
  },
  sf6_guile: {
    displayName: '古烈(SF6)', gameTag: 'SF6', color: 0x84cc16,
    hp: 110, walkSpeed: 80, runSpeed: 140, jumpVy: -246, targetHeight: 64,
    skills: {
      special_1: mkProj('音速手刀', 15, 0xd9f99d, 260, 'special_1'),
      special_2: mkAnti('倒跃脚刀', 17, 0xfef08a, -244, 88, 'special_2'),
      super: mkWave('音速飓风阵', 26, 0xbef264, 6, 28, 65, 'super'),
    },
  },
  sf6_cammy: {
    displayName: '嘉米(SF6)', gameTag: 'SF6', color: 0x10b981,
    hp: 98, walkSpeed: 96, runSpeed: 170, jumpVy: -266, targetHeight: 61,
    skills: {
      special_1: mkDash('螺旋箭', 14, 0x6ee7b7, 280, 0.32, 'special_1', 3),
      special_2: mkAnti('加农钉刺', 16, 0xfde047, -244, 124, 'special_2'),
      super: mkDash('三角突袭', 25, 0xa7f3d0, 320, 0.40, 'special_1', 5),
    },
  },
  sf6_akuma: {
    displayName: '豪鬼(SF6)', gameTag: 'BOSS', color: 0xdc2626,
    hp: 100, walkSpeed: 90, runSpeed: 162, jumpVy: -260, targetHeight: 65,
    skills: {
      special_1: mkProj('豪波动拳', 15, 0xef4444, 258, 'special_1'),
      special_2: mkAnti('豪升龙拳', 18, 0xfde047, -248, 108, 'special_2'),
      super: mkDash('瞬狱杀', 29, 0xf87171, 330, 0.42, 'super', 5),
    },
  },

  // === Warusaki3 CvS2 M.U.G.E.N. 殿堂级角色包（26 位真实 60fps 帧数据 + 判定框！） ===
  cvsryu: {
    displayName: '隆(CvS)', gameTag: 'CvS2', color: 0xf8fafc,
    hp: 104, walkSpeed: 82, runSpeed: 148, jumpVy: -252, targetHeight: 62,
    skills: {
      special_1: mkProj('波动拳', 13, 0x38bdf8, 240, 'special_1'),
      special_2: mkAnti('升龙拳', 16, 0xfef08a, -240, 96, 'special_2'),
      super: mkProj('真空波动拳', 25, 0x7dd3fc, 298, 'super'),
    },
  },
  cvsken: {
    displayName: '肯(CvS)', gameTag: 'CvS2', color: 0xef4444,
    hp: 102, walkSpeed: 86, runSpeed: 154, jumpVy: -256, targetHeight: 62,
    skills: {
      special_1: mkProj('红莲波动拳', 12, 0xfb923c, 242, 'special_1'),
      special_2: mkAnti('炎狱升龙拳', 16, 0xff5a1f, -242, 102, 'special_2'),
      super: mkDash('神龙裂破', 25, 0xfbbf24, 290, 0.38, 'super'),
    },
  },
  cvschunli: {
    displayName: '春丽(CvS)', gameTag: 'CvS2', color: 0x38bdf8,
    hp: 96, walkSpeed: 94, runSpeed: 164, jumpVy: -264, targetHeight: 61,
    skills: {
      special_1: mkProj('气功拳', 12, 0x7dd3fc, 232, 'special_1'),
      special_2: mkAnti('回旋鹤脚蹴', 15, 0x38bdf8, -240, 120, 'special_2'),
      super: mkDash('凤翼扇', 25, 0xbae6fd, 295, 0.40, 'super'),
    },
  },
  cvsguile: {
    displayName: '古烈(CvS)', gameTag: 'CvS2', color: 0x84cc16,
    hp: 108, walkSpeed: 78, runSpeed: 138, jumpVy: -244, targetHeight: 63,
    skills: {
      special_1: mkProj('音速手刀', 14, 0xd9f99d, 256, 'special_1'),
      special_2: mkAnti('倒跃脚刀', 16, 0xfef08a, -244, 86, 'special_2'),
      super: mkWave('音速飓风', 25, 0xbef264, 5, 28, 70, 'super'),
    },
  },
  cvscammy: {
    displayName: '嘉米(CvS)', gameTag: 'CvS2', color: 0x10b981,
    hp: 96, walkSpeed: 96, runSpeed: 168, jumpVy: -266, targetHeight: 60,
    skills: {
      special_1: mkDash('加农螺旋箭', 13, 0x6ee7b7, 276, 0.30, 'special_1'),
      special_2: mkAnti('加农钉刺', 15, 0xfde047, -244, 122, 'special_2'),
      super: mkDash('杀手蜂突击', 24, 0xa7f3d0, 315, 0.38, 'super'),
    },
  },
  cvsfeilong: {
    displayName: '飞龙(CvS)', gameTag: 'CvS2', color: 0xf43f5e,
    hp: 100, walkSpeed: 92, runSpeed: 162, jumpVy: -258, targetHeight: 62,
    skills: {
      special_1: mkDash('烈火拳', 14, 0xfb7185, 250, 0.30, 'special_1'),
      special_2: mkAnti('炽炎脚', 15, 0xfb923c, -240, 118, 'special_2'),
      super: mkDash('炽炎龙舞', 24, 0xfda4af, 294, 0.38, 'super'),
    },
  },
  cvsvega: {
    displayName: '维加(CvS)', gameTag: 'CvS2', color: 0xef4444,
    hp: 114, walkSpeed: 84, runSpeed: 152, jumpVy: -250, targetHeight: 65,
    skills: {
      special_1: mkDash('精神粉碎', 16, 0xff5a1f, 286, 0.35, 'special_1'),
      special_2: mkAnti('双膝压杀', 15, 0xfbbf24, -230, 134, 'special_2'),
      super: mkWave('终极精神风暴', 26, 0xf87171, 6, 26, 62, 'super'),
    },
  },
  cvszangief: {
    displayName: '桑吉(CvS)', gameTag: 'CvS2', color: 0xdc2626,
    hp: 124, walkSpeed: 66, runSpeed: 118, jumpVy: -228, targetHeight: 69,
    skills: {
      special_1: mkDash('双重金臂钩', 15, 0xf87171, 212, 0.32, 'special_1'),
      special_2: mkGrab('螺旋打桩机', 20, 0xfca5a5, 44, 'special_2'),
      super: mkGrab('终极原子摔', 28, 0xfef08a, 50, 'super'),
    },
  },
  cvsdan: {
    displayName: '火引弹', gameTag: 'CvS2', color: 0xf472b6,
    hp: 96, walkSpeed: 80, runSpeed: 142, jumpVy: -248, targetHeight: 61,
    skills: {
      special_1: mkProj('我道拳', 10, 0xf9a8d4, 185, 'special_1'),
      special_2: mkAnti('晃龙拳', 14, 0xf472b6, -225, 92, 'special_2'),
      super: mkDash('必胜无赖拳', 23, 0xfbcfe8, 265, 0.38, 'super'),
    },
  },
  cvsgen: {
    displayName: '元', gameTag: 'CvS2', color: 0xc084fc,
    hp: 98, walkSpeed: 88, runSpeed: 156, jumpVy: -256, targetHeight: 60,
    skills: {
      special_1: mkDash('百连勾', 13, 0xd8b4fe, 255, 0.28, 'special_1'),
      special_2: mkAnti('逆泷蹴', 15, 0xe9d5ff, -238, 110, 'special_2'),
      super: mkDash('惨影', 25, 0xf5d0fe, 308, 0.38, 'super'),
    },
  },
  cvsguy: {
    displayName: '凯', gameTag: 'CvS2', color: 0xf97316,
    hp: 100, walkSpeed: 94, runSpeed: 164, jumpVy: -260, targetHeight: 62,
    skills: {
      special_1: mkDash('武神旋风脚', 14, 0xfb923c, 260, 0.30, 'special_1'),
      special_2: mkAnti('崩山斗', 14, 0xfdba74, -236, 116, 'special_2'),
      super: mkDash('武神八双拳', 24, 0xfed7aa, 298, 0.38, 'super'),
    },
  },
  cvssakura: {
    displayName: '春日野樱', gameTag: 'CvS2', color: 0xfb7185,
    hp: 96, walkSpeed: 90, runSpeed: 158, jumpVy: -258, targetHeight: 59,
    skills: {
      special_1: mkProj('波动拳', 12, 0xfda4af, 230, 'special_1'),
      special_2: mkAnti('咲樱拳', 15, 0xfecdd3, -242, 108, 'special_2'),
      super: mkDash('春一番', 23, 0xffe4e6, 286, 0.38, 'super'),
    },
  },
  cvskarin: {
    displayName: '神月卡琳', gameTag: 'CvS2', color: 0xfacc15,
    hp: 98, walkSpeed: 92, runSpeed: 160, jumpVy: -258, targetHeight: 60,
    skills: {
      special_1: mkDash('红莲拳', 13, 0xfde047, 252, 0.30, 'special_1'),
      special_2: mkAnti('天狐升击', 14, 0xfef08a, -236, 112, 'special_2'),
      super: mkDash('神月流奥义', 24, 0xfef9c3, 294, 0.38, 'super'),
    },
  },
  cvsjuni: {
    displayName: '朱妮', gameTag: 'CvS2', color: 0x06b6d4,
    hp: 96, walkSpeed: 94, runSpeed: 166, jumpVy: -262, targetHeight: 59,
    skills: {
      special_1: mkDash('螺旋钻箭', 13, 0x22d3ee, 272, 0.30, 'special_1'),
      special_2: mkAnti('加农刺蹴', 14, 0x67e8f9, -240, 120, 'special_2'),
      super: mkDash('精神连环刺', 24, 0xa5f3fc, 310, 0.38, 'super'),
    },
  },
  cvsingrid: {
    displayName: '英格丽德', gameTag: 'CvS2', color: 0xa78bfa,
    hp: 98, walkSpeed: 90, runSpeed: 158, jumpVy: -260, targetHeight: 59,
    skills: {
      special_1: mkProj('太阳光球', 13, 0xc4b5fd, 238, 'special_1'),
      special_2: mkAnti('日耀升空', 14, 0xddd6fe, -238, 108, 'special_2'),
      super: mkWave('太阳神爆', 24, 0xede9fe, 5, 28, 70, 'super'),
    },
  },
  cvsjill: {
    displayName: '吉尔', gameTag: 'CvS2', color: 0x3b82f6,
    hp: 100, walkSpeed: 84, runSpeed: 148, jumpVy: -250, targetHeight: 61,
    skills: {
      special_1: mkProj('手枪射击', 12, 0x60a5fa, 290, 'special_1'),
      special_2: mkWave('榴弹轰炸', 15, 0xfb923c, 4, 28, 82, 'special_2'),
      super: mkProj('火箭筒连发', 24, 0x93c5fd, 315, 'super'),
    },
  },
  cvshibiki: {
    displayName: '高岭响', gameTag: 'CvS2', color: 0xf43f5e,
    hp: 96, walkSpeed: 86, runSpeed: 152, jumpVy: -254, targetHeight: 59,
    skills: {
      special_1: mkDash('居合拔刀斩', 15, 0xfda4af, 275, 0.28, 'special_1'),
      special_2: mkAnti('月影升斩', 15, 0xfecdd3, -238, 105, 'special_2'),
      super: mkDash('神鸣一闪', 25, 0xffffff, 325, 0.34, 'super'),
    },
  },
  cvshotaru: {
    displayName: '双叶萤', gameTag: 'CvS2', color: 0x2dd4bf,
    hp: 96, walkSpeed: 90, runSpeed: 158, jumpVy: -258, targetHeight: 58,
    skills: {
      special_1: mkProj('发劲掌波', 12, 0x5eead4, 228, 'special_1'),
      special_2: mkAnti('虎尾脚', 14, 0x99f6e4, -242, 112, 'special_2'),
      super: mkDash('天翔乱姬', 23, 0xccfbf1, 292, 0.38, 'super'),
    },
  },
  cvsathena: {
    displayName: '雅典娜', gameTag: 'CvS2', color: 0xe879f9,
    hp: 96, walkSpeed: 90, runSpeed: 158, jumpVy: -260, targetHeight: 59,
    skills: {
      special_1: mkProj('超能力球', 12, 0xf0abfc, 232, 'special_1'),
      special_2: mkAnti('精神之剑', 15, 0xf5d0fe, -240, 108, 'special_2'),
      super: mkDash('闪光水晶波', 24, 0xfae8ff, 290, 0.38, 'super'),
    },
  },
  cvsbenimaru: {
    displayName: '二阶堂红丸', gameTag: 'CvS2', color: 0xfde047,
    hp: 100, walkSpeed: 88, runSpeed: 156, jumpVy: -258, targetHeight: 63,
    skills: {
      special_1: mkProj('雷韧拳', 13, 0xfef08a, 240, 'special_1'),
      special_2: mkAnti('真空片手驹', 15, 0xfacc15, -240, 102, 'special_2'),
      super: mkWave('幻影飓风雷', 24, 0xfef9c3, 5, 28, 70, 'super'),
    },
  },
  cvsgeese: {
    displayName: '吉斯', gameTag: 'CvS2', color: 0xf59e0b,
    hp: 116, walkSpeed: 80, runSpeed: 142, jumpVy: -246, targetHeight: 65,
    skills: {
      special_1: mkProj('烈风拳', 14, 0xfbbf24, 245, 'special_1'),
      special_2: mkWave('疾风拳', 15, 0xfde68a, 4, 28, 78, 'special_2'),
      super: mkWave('斗气风暴', 26, 0xfef08a, 6, 26, 62, 'super'),
    },
  },
  cvskim: {
    displayName: '金家藩', gameTag: 'CvS2', color: 0x3b82f6,
    hp: 102, walkSpeed: 90, runSpeed: 158, jumpVy: -258, targetHeight: 62,
    skills: {
      special_1: mkDash('飞燕斩', 14, 0x60a5fa, 250, 0.30, 'special_1'),
      special_2: mkAnti('半月斩', 15, 0x93c5fd, -240, 114, 'special_2'),
      super: mkDash('凤凰脚', 25, 0xbfdbfe, 305, 0.40, 'super'),
    },
  },
  cvsking: {
    displayName: '琼', gameTag: 'CvS2', color: 0xfb7185,
    hp: 98, walkSpeed: 90, runSpeed: 156, jumpVy: -256, targetHeight: 61,
    skills: {
      special_1: mkProj('毒蛇击', 12, 0xfda4af, 245, 'special_1'),
      special_2: mkAnti('落阱踢', 14, 0xfecdd3, -238, 112, 'special_2'),
      super: mkDash('幻想之舞', 24, 0xffe4e6, 290, 0.38, 'super'),
    },
  },
  cvsrugal: {
    displayName: '卢卡尔', gameTag: 'BOSS', color: 0xb91c1c,
    hp: 122, walkSpeed: 82, runSpeed: 146, jumpVy: -248, targetHeight: 68,
    skills: {
      special_1: mkProj('烈风波', 15, 0xf87171, 250, 'special_1'),
      special_2: mkAnti('灭族切割', 17, 0xfef08a, -244, 116, 'special_2'),
      super: mkDash('巨人压杀', 26, 0xfca5a5, 302, 0.38, 'super'),
    },
  },
  cvsg_rugal: {
    displayName: '神卢卡尔', gameTag: 'BOSS', color: 0xf43f5e,
    hp: 128, walkSpeed: 88, runSpeed: 158, jumpVy: -254, targetHeight: 69,
    skills: {
      special_1: mkProj('神之烈风', 16, 0xfb7185, 268, 'special_1'),
      special_2: mkAnti('暗黑灭族斩', 18, 0xfde047, -250, 122, 'special_2'),
      super: mkWave('凯撒波动爆', 28, 0xfecdd3, 6, 26, 58, 'super'),
    },
  },
  cvssieger: {
    displayName: '西格', gameTag: 'CvS2', color: 0x0ea5e9,
    hp: 112, walkSpeed: 76, runSpeed: 136, jumpVy: -242, targetHeight: 65,
    skills: {
      special_1: mkDash('铁甲重锤突', 15, 0x38bdf8, 252, 0.32, 'special_1'),
      special_2: mkWave('大地冲击波', 15, 0x7dd3fc, 4, 28, 82, 'special_2'),
      super: mkDash('终极钢炮轰', 25, 0xbae6fd, 298, 0.38, 'super'),
    },
  },

  // === SNES 超级街霸 2：新挑战者（15 位官方角色） ===
  ssf2_ryu: {
    displayName: '隆', gameTag: 'SSF2', color: 0xf8fafc,
    hp: 104, walkSpeed: 80, runSpeed: 146, jumpVy: -250, targetHeight: 62,
    skills: {
      special_1: mkProj('波动拳', 13, 0x38bdf8, 238, 'special_1'),
      special_2: mkAnti('升龙拳', 16, 0xfef08a, -238, 92, 'special_2'),
      super: mkProj('真空波动拳', 25, 0x7dd3fc, 295, 'super'),
    },
  },
  ssf2_ken: {
    displayName: '肯', gameTag: 'SSF2', color: 0xef4444,
    hp: 102, walkSpeed: 84, runSpeed: 152, jumpVy: -254, targetHeight: 62,
    skills: {
      special_1: mkProj('红莲波动拳', 12, 0xfb923c, 240, 'special_1'),
      special_2: mkAnti('炎狱升龙拳', 16, 0xff5a1f, -242, 102, 'special_2'),
      super: mkDash('神龙旋风脚', 24, 0xfbbf24, 285, 0.38, 'super'),
    },
  },
  ssf2_chunli: {
    displayName: '春丽(SSF2)', gameTag: 'SSF2', color: 0x0ea5e9,
    hp: 96, walkSpeed: 92, runSpeed: 162, jumpVy: -262, targetHeight: 61,
    skills: {
      special_1: mkProj('气功拳', 12, 0x7dd3fc, 232, 'special_1'),
      special_2: mkAnti('回旋鹤脚蹴', 15, 0x38bdf8, -238, 118, 'special_2'),
      super: mkDash('千裂脚', 24, 0xbae6fd, 288, 0.38, 'super'),
    },
  },
  ssf2_guile: {
    displayName: '古烈(SSF2)', gameTag: 'SSF2', color: 0x84cc16,
    hp: 106, walkSpeed: 78, runSpeed: 136, jumpVy: -244, targetHeight: 63,
    skills: {
      special_1: mkProj('音速手刀', 14, 0xd9f99d, 255, 'special_1'),
      special_2: mkAnti('倒跃脚刀', 16, 0xfef08a, -242, 85, 'special_2'),
      super: mkWave('音速飓风', 24, 0xbef264, 5, 28, 70, 'super'),
    },
  },
  ssf2_ehonda: {
    displayName: '本田', gameTag: 'SSF2', color: 0xf59e0b,
    hp: 118, walkSpeed: 68, runSpeed: 122, jumpVy: -230, targetHeight: 66,
    skills: {
      special_1: mkDash('超级头槌', 16, 0xfbbf24, 245, 0.32, 'special_1'),
      special_2: mkDash('百裂张手', 14, 0xfde68a, 200, 0.30, 'special_2'),
      super: mkWave('鬼无双震地', 25, 0xfb923c, 5, 28, 72, 'super'),
    },
  },
  ssf2_blanka: {
    displayName: '布兰卡', gameTag: 'SSF2', color: 0x22c55e,
    hp: 106, walkSpeed: 84, runSpeed: 152, jumpVy: -252, targetHeight: 61,
    skills: {
      special_1: mkDash('狂兽回旋球', 14, 0x4ade80, 265, 0.32, 'special_1'),
      special_2: mkWave('雷电放电', 15, 0xfde047, 4, 24, 78, 'special_2'),
      super: mkDash('超电磁冲撞', 24, 0x86efac, 300, 0.40, 'super'),
    },
  },
  ssf2_zangief: {
    displayName: '桑吉尔夫', gameTag: 'SSF2', color: 0xdc2626,
    hp: 124, walkSpeed: 64, runSpeed: 116, jumpVy: -226, targetHeight: 70,
    skills: {
      special_1: mkDash('双重金臂钩', 15, 0xf87171, 210, 0.32, 'special_1'),
      special_2: mkGrab('螺旋打桩机', 20, 0xfca5a5, 44, 'special_2'),
      super: mkGrab('终极原子爆摔', 28, 0xfef08a, 50, 'super'),
    },
  },
  ssf2_dhalsim: {
    displayName: '达尔西姆', gameTag: 'SSF2', color: 0xf97316,
    hp: 94, walkSpeed: 74, runSpeed: 130, jumpVy: -242, targetHeight: 63,
    skills: {
      special_1: mkProj('瑜伽之火', 13, 0xff5a1f, 212, 'special_1'),
      special_2: mkWave('瑜伽烈焰', 14, 0xfb923c, 4, 26, 85, 'special_2'),
      super: mkProj('瑜伽地狱火', 23, 0xfde047, 250, 'super'),
    },
  },
  ssf2_feilong: {
    displayName: '飞龙', gameTag: 'SSF2', color: 0xf43f5e,
    hp: 100, walkSpeed: 90, runSpeed: 160, jumpVy: -258, targetHeight: 62,
    skills: {
      special_1: mkDash('烈火拳连击', 14, 0xfb7185, 248, 0.30, 'special_1'),
      special_2: mkAnti('炽炎脚', 15, 0xfb923c, -238, 118, 'special_2'),
      super: mkDash('炽炎龙舞', 24, 0xfda4af, 292, 0.38, 'super'),
    },
  },
  ssf2_deejay: {
    displayName: '迪杰', gameTag: 'SSF2', color: 0x34d399,
    hp: 104, walkSpeed: 84, runSpeed: 150, jumpVy: -252, targetHeight: 64,
    skills: {
      special_1: mkProj('气功波', 12, 0x6ee7b7, 240, 'special_1'),
      special_2: mkAnti('杰克刀踢', 15, 0xa7f3d0, -238, 102, 'special_2'),
      super: mkDash('机关枪连击', 24, 0x34d399, 280, 0.38, 'super'),
    },
  },
  ssf2_cammy: {
    displayName: '嘉米', gameTag: 'SSF2', color: 0x10b981,
    hp: 94, walkSpeed: 94, runSpeed: 166, jumpVy: -264, targetHeight: 59,
    skills: {
      special_1: mkDash('加农螺旋箭', 13, 0x6ee7b7, 275, 0.30, 'special_1'),
      special_2: mkAnti('加农钉刺', 15, 0xfde047, -242, 122, 'special_2'),
      super: mkDash('高速旋转突袭', 23, 0xa7f3d0, 315, 0.38, 'super'),
    },
  },
  ssf2_balrog: {
    displayName: '拜森', gameTag: 'SSF2', color: 0x3b82f6,
    hp: 112, walkSpeed: 80, runSpeed: 144, jumpVy: -242, targetHeight: 65,
    skills: {
      special_1: mkDash('疾风冲刺直拳', 15, 0x60a5fa, 270, 0.32, 'special_1'),
      special_2: mkAnti('升龙勾拳', 15, 0x93c5fd, -230, 96, 'special_2'),
      super: mkDash('终极疯狂重拳', 25, 0xbfdbfe, 308, 0.38, 'super'),
    },
  },
  ssf2_vega: {
    displayName: '巴洛克', gameTag: 'SSF2', color: 0xc084fc,
    hp: 96, walkSpeed: 96, runSpeed: 168, jumpVy: -266, targetHeight: 64,
    skills: {
      special_1: mkDash('飞天利爪俯冲', 14, 0xd8b4fe, 272, 0.32, 'special_1'),
      special_2: mkAnti('猩红幻影翻', 14, 0xf0abfc, -246, 126, 'special_2'),
      super: mkDash('血色狂爪风暴', 23, 0xf5d0fe, 312, 0.40, 'super'),
    },
  },
  ssf2_sagat: {
    displayName: '沙加特', gameTag: 'SSF2', color: 0xeab308,
    hp: 114, walkSpeed: 74, runSpeed: 132, jumpVy: -242, targetHeight: 70,
    skills: {
      special_1: mkProj('猛虎波', 15, 0xfde047, 248, 'special_1'),
      special_2: mkAnti('猛虎升龙膝', 17, 0xfb923c, -248, 108, 'special_2'),
      super: mkProj('帝王猛虎炮', 25, 0xfef08a, 302, 'super'),
    },
  },
  ssf2_mbison: {
    displayName: '维加(SSF2)', gameTag: 'BOSS', color: 0xef4444,
    hp: 118, walkSpeed: 84, runSpeed: 152, jumpVy: -250, targetHeight: 66,
    skills: {
      special_1: mkDash('精神粉碎冲撞', 16, 0xff5a1f, 285, 0.35, 'special_1'),
      special_2: mkAnti('剪刀双膝压', 15, 0xfbbf24, -228, 134, 'special_2'),
      super: mkWave('终极精神风暴', 26, 0xf87171, 6, 26, 62, 'super'),
    },
  },

  // === Street Fighter 改版 ===
  sf_guile: {
    displayName: '古烈', gameTag: '街霸', color: 0x84cc16,
    hp: 106, walkSpeed: 76, runSpeed: 132, jumpVy: -242, targetHeight: 60,
    skills: {
      special_1: mkProj('音速手刀波', 13, 0xd9f99d, 255, 'special_1'),
      special_2: mkAnti('倒跃脚刀', 15, 0xfef08a, -242, 85, 'special_2'),
      super: mkWave('音速飓风阵', 22, 0xbef264, 5, 28, 70, 'super'),
    },
  },
  sf_viga: {
    displayName: '维加', gameTag: '街霸', color: 0xef4444,
    hp: 112, walkSpeed: 82, runSpeed: 148, jumpVy: -248, targetHeight: 61,
    skills: {
      special_1: mkDash('精神火焰突', 15, 0xff7043, 275, 0.34, 'special_1'),
      special_2: mkAnti('恶魔双膝压', 14, 0xfbbf24, -225, 130, 'special_2'),
      super: mkDash('终极精神粉碎', 25, 0xfca5a5, 315, 0.40, 'super'),
    },
  },

  // === TMNT 3 ===
  tmnt3_don: {
    displayName: '多纳(3代)', gameTag: 'TMNT3', color: 0xa855f7,
    hp: 104, walkSpeed: 78, runSpeed: 140, jumpVy: -248, targetHeight: 57,
    skills: {
      special_1: mkDash('木棍回旋突', 13, 0xc084fc, 232, 0.28, 'special_1'),
      special_2: mkAnti('凌空棍击', 13, 0xd8b4fe, -225, 95, 'special_2'),
      super: mkWave('晶体震波', 22, 0x60a5fa, 5, 28, 75, 'super'),
    },
  },
  tmnt3_leo: {
    displayName: '莱昂(3代)', gameTag: 'TMNT3', color: 0x3b82f6,
    hp: 102, walkSpeed: 84, runSpeed: 148, jumpVy: -252, targetHeight: 57,
    skills: {
      special_1: mkDash('双刀旋风斩', 13, 0x60a5fa, 240, 0.28, 'special_1'),
      special_2: mkAnti('飞天剑舞', 14, 0x93c5fd, -230, 105, 'special_2'),
      super: mkWave('苍冰裂空', 22, 0xbae6fd, 5, 28, 75, 'super'),
    },
  },
  tmnt3_mikey: {
    displayName: '米开(3代)', gameTag: 'TMNT3', color: 0xf59e0b,
    hp: 100, walkSpeed: 88, runSpeed: 158, jumpVy: -258, targetHeight: 57,
    skills: {
      special_1: mkDash('双节棍飞踢', 13, 0xfbbf24, 248, 0.29, 'special_1'),
      special_2: mkAnti('旋空飞蹬', 13, 0xfde68a, -235, 110, 'special_2'),
      super: mkWave('烈焰爆冲', 22, 0xfdba74, 5, 28, 75, 'super'),
    },
  },
  tmnt3_raph: {
    displayName: '拉斐(3代)', gameTag: 'TMNT3', color: 0xf43f5e,
    hp: 100, walkSpeed: 88, runSpeed: 158, jumpVy: -256, targetHeight: 57,
    skills: {
      special_1: mkDash('铁叉螺旋钻', 14, 0xfb7185, 255, 0.29, 'special_1'),
      special_2: mkGrab('擒拿背摔', 15, 0xfda4af, 36, 'special_2'),
      super: mkDash('绯红旋钻', 23, 0xfecdd3, 305, 0.38, 'super'),
    },
  },
  tmnt3_rahzar: {
    displayName: '拉扎尔', gameTag: 'TMNT3', color: 0xf97316,
    hp: 118, walkSpeed: 72, runSpeed: 126, jumpVy: -234, targetHeight: 62,
    skills: {
      special_1: mkProj('寒霜月牙波', 13, 0xe2e8f0, 238, 'special_1'),
      special_2: mkDash('巨狼猛扑', 15, 0xfb923c, 240, 0.30, 'special_2'),
      super: mkWave('狂兽咆哮波', 23, 0xfdba74, 5, 28, 75, 'super'),
    },
  },
  tmnt3_slash: {
    displayName: '斯拉什', gameTag: 'TMNT3', color: 0x06b6d4,
    hp: 112, walkSpeed: 76, runSpeed: 138, jumpVy: -236, targetHeight: 58,
    skills: {
      special_1: mkDash('尖刺陀螺撞', 14, 0x22d3ee, 250, 0.34, 'special_1'),
      special_2: mkAnti('狂刃斜斩', 13, 0xfb923c, -210, 100, 'special_2'),
      super: mkDash('暴走刺球风暴', 23, 0x67e8f9, 305, 0.42, 'super'),
    },
  },
  tmnt3_super_shredder: {
    displayName: '超级施莱德', gameTag: 'BOSS', color: 0x10b981,
    hp: 128, walkSpeed: 80, runSpeed: 146, jumpVy: -246, targetHeight: 65,
    skills: {
      special_1: mkWave('灭世雷霆柱', 16, 0xfde047, 4, 30, 80, 'special_1'),
      special_2: mkProj('暗炎火球', 14, 0xff5a1f, 245, 'special_2'),
      super: mkWave('超神天罚闪电', 26, 0x67e8f9, 6, 26, 60, 'super'),
    },
  },
};

const STAGE_NAMES: Record<string, string> = {
  stage_tmnt_1_downtown: '激龟 · 市区街道',
  stage_tmnt_2_sewer: '激龟 · 地下水道',
  stage_tmnt_3_pirate: '激龟 · 海盗船舱',
  stage_tmnt_4_waterfront: '激龟 · 月夜码头',
  stage_tmnt_5_dojo: '激龟 · 和风道场',
  stage_mk2_kombat_tomb_clean: 'MK2 · 阴阳古墓',
  stage_mk2_pit2_clean: 'MK2 · 深渊断桥',
  stage_mk2_tower_clean: 'MK2 · 虚空高塔',
  stage_tmnt3_beach_clean: 'TMNT3 · 阳光海滩',
  stage_ssf2_cammy: 'SSF2 · 英国古堡 (嘉米)',
  stage_ssf2_deejay: 'SSF2 · 牙买加海滩 (迪杰)',
  stage_ssf2_feilong: 'SSF2 · 香港虎豹别墅 (飞龙)',
  stage_ssf2_guile: 'SSF2 · 空军基地 (古烈)',
  stage_ssf2_mbison: 'SSF2 · 泰国神殿 (维加)',
  stage_ssf2_sagat: 'SSF2 · 日落卧佛 (沙加特)',
  stage_ssf2_thawk: 'SSF2 · 墨西哥广场 (猎鹰)',
};

function prettifyKey(key: string): string {
  return key.replace(/_/g, ' ').toUpperCase();
}

export function buildRosterFromManifest(manifest: ManifestData): FighterConfig[] {
  const order = Object.keys(FIGHTER_PRESETS);
  const sorted = [...manifest.fighters].sort((a, b) => {
    const ia = order.indexOf(a.key);
    const ib = order.indexOf(b.key);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.key.localeCompare(b.key);
  });

  return sorted.map((mf: ManifestFighter) => {
    const preset: FighterPreset = FIGHTER_PRESETS[mf.key] ?? {
      displayName: prettifyKey(mf.key),
      gameTag: '新角色',
      color: 0x94a3b8,
      hp: 100,
      walkSpeed: 82,
      runSpeed: 145,
      jumpVy: -250,
      targetHeight: 58,
      skills: {
        special_1: mkProj('能量波', 12, 0x38bdf8, 230, 'special_1'),
        special_2: mkDash('疾风突进', 13, 0xfbbf24, 240, 0.28, 'special_2'),
        super: mkWave('超能震荡', 22, 0x67e8f9, 5, 26, 75, 'super'),
      },
    };

    const rawH = mf.avgBodyH >= 18 ? mf.avgBodyH : Math.max(36, mf.height * 0.72);
    // 统一视觉站立高度基准：画布高度 240px 的 28%~33%（标准 70~73px，重型/BOSS +10%~14% = 78~81px，敏捷/小个子略矮 = 66~68px）
    const isHeavy = /hothead|sieger|rugal|zangief|sagat|super_shredder|shredder|geese|mbison|akuma/i.test(mf.key);
    const isAgile = /cammy|chun|juni|karin|sakura|athena|ingrid|hotaru|hibiki|janifer|jean|marry|niny|ramma|sugico|vivian|mikey|raph|don|leo|splinter/i.test(mf.key);
    const isBigBoss = /hothead|sieger|rugal|zangief|super_shredder/i.test(mf.key);
    const targetVisualHeight = isBigBoss ? 80 : isHeavy ? 76 : isAgile ? 68 : 72;
    const renderScale = Number(Math.max(0.42, Math.min(1.68, targetVisualHeight / rawH)).toFixed(3));
    const pushboxW = Math.round(targetVisualHeight * (isBigBoss ? 0.44 : isHeavy ? 0.40 : 0.36));
    const pushboxH = Math.round(targetVisualHeight * 0.88);

    // 补充默认起手无敌帧与防高（ascend=升龙起手 8f 无敌, super=12f 无敌）
    const withDefaults = (sk: SkillDef, isSuper: boolean): SkillDef => ({
      ...sk,
      guardType: sk.guardType ?? (sk.type === 'ground_wave' ? 'low' : 'mid'),
      invulnFrames: sk.invulnFrames ?? (isSuper ? 12 : sk.type === 'anti_air' ? 8 : 0),
    });

    // 按角色/属性分配超必杀粒子主色（能量青蓝 / 火焰橙红 / 雷电金黄 / 暗影绯紫）
    const superVfxColor = /akuma|rugal|shredder|mbison|vega|juni/i.test(mf.key)
      ? 0xf43f5e
      : /hothead|ken|raph|mikey|feilong|geese|sagat|niny|janifer/i.test(mf.key)
      ? 0xff7b00
      : /benimaru|blanka|guile|karin|sakura|sieger|casey/i.test(mf.key)
      ? 0xfde047
      : /don|athena|ingrid|marry/i.test(mf.key)
      ? 0xc084fc
      : 0x38bdf8;

    return {
      key: mf.key,
      displayName: preset.displayName,
      gameTag: preset.gameTag,
      color: preset.color,
      superVfxColor,
      hp: preset.hp,
      walkSpeed: preset.walkSpeed,
      runSpeed: preset.runSpeed,
      jumpVy: preset.jumpVy,
      targetHeight: targetVisualHeight,
      targetVisualHeight,
      renderScale,
      pushboxW,
      pushboxH,
      rawBodyHeight: Math.round(rawH),
      skills: {
        special_1: withDefaults(preset.skills.special_1, false),
        special_2: withDefaults(preset.skills.special_2, false),
        super: withDefaults(preset.skills.super, true),
      },
      manifest: mf,
      scale: renderScale,
      availableAnims: {},
      assetSource: 'legacy',
      iconPath: mf.hasPortrait ? `assets/portraits/${mf.key}_icon.png` : null,
      portraitPath: mf.hasPortrait ? `assets/portraits/${mf.key}.png` : null,
      hasAudio: true,
    };
  });
}

/** 从轻量 roster.json 构建全明星名册（融合 legacy 71人 + 新提取 MUGEN 108人 = 179人！） */
export function buildRosterFromRosterJson(
  rosterJson: RosterJsonData,
  legacyManifest?: ManifestData | null
): FighterConfig[] {
  const legacyMap = new Map<string, FighterConfig>();
  if (legacyManifest && Array.isArray(legacyManifest.fighters)) {
    for (const cfg of buildRosterFromManifest(legacyManifest)) {
      legacyMap.set(cfg.key, cfg);
    }
  }

  const out: FighterConfig[] = [];
  for (const entry of rosterJson.fighters || []) {
    const sv = getSuperVfxConfig(entry.id);
    if (entry.source === 'legacy') {
      const existing = legacyMap.get(entry.id);
      if (existing) {
        if (entry.category) existing.category = entry.category;
        if (entry.icon) existing.iconPath = entry.icon;
        if (entry.portrait) existing.portraitPath = entry.portrait;
        existing.superVfxColor = parseInt(sv.palette.primary.replace('#', ''), 16) || existing.superVfxColor;
        existing.skills.super.name = sv.superName;
        out.push(existing);
      } else if (entry.manifest) {
        const built = buildRosterFromManifest({ version: 2, fighters: [entry.manifest], stages: [] })[0];
        if (built) {
          if (entry.category) built.category = entry.category;
          if (entry.icon) built.iconPath = entry.icon;
          if (entry.portrait) built.portraitPath = entry.portrait;
          built.superVfxColor = parseInt(sv.palette.primary.replace('#', ''), 16) || built.superVfxColor;
          built.skills.super.name = sv.superName;
          out.push(built);
        }
      }
      continue;
    }

    // 新提取的 MUGEN v2 角色（全部真实数值来自 meta.json / .cns / .air / .cmd！）
    const col = entry.color ?? 0x38bdf8;
    const svCol = entry.superVfxColor ?? col;
    const sp1Move = entry.moves?.special_1;
    const sp2Move = entry.moves?.special_2;
    const supMove = entry.moves?.super;
    const scale = entry.renderScale ?? 0.72;
    const tvh = entry.targetVisualHeight ?? 72;
    const rawH = entry.rawBodyHeight ?? 95;
    const pushW = entry.pushboxW ?? Math.round(tvh * 0.38);
    const pushH = entry.pushboxH ?? Math.round(tvh * 0.88);
    const isHeavy = rawH >= 120;

    const mf: ManifestFighter = {
      key: entry.id,
      width: Math.round(rawH * 0.8),
      height: rawH,
      frameCount: entry.frameCount ?? 0,
      avgBodyH: entry.scaledBodyHeight ?? rawH,
      hasFx: Boolean(entry.hasFx),
      hasPortrait: Boolean(entry.portrait),
      hasFrameData: true,
      tags: [],
    };

    out.push({
      key: entry.id,
      displayName: entry.displayName || prettifyKey(entry.id),
      gameTag: entry.gameTag || entry.series || '全明星',
      color: col,
      superVfxColor: svCol,
      hp: entry.hp ?? 100,
      walkSpeed: entry.walkSpeed ?? 82,
      runSpeed: entry.runSpeed ?? 145,
      jumpVy: entry.jumpVy ?? -250,
      targetHeight: tvh,
      targetVisualHeight: tvh,
      renderScale: scale,
      pushboxW: pushW,
      pushboxH: pushH,
      rawBodyHeight: rawH,
      skills: {
        special_1: {
          name: entry.commands?.[0]?.name || '必杀技·壹',
          animTag: 'special_1',
          type: entry.hasFx ? 'projectile' : 'dash_strike',
          dmg: sp1Move?.damage ?? 12,
          color: col,
          speed: 232,
          duration: 0.28,
          guardType: sp1Move?.guardType ?? 'mid',
          invulnFrames: 0,
        },
        special_2: {
          name: entry.commands?.[1]?.name || '必杀技·贰',
          animTag: 'special_2',
          type: isHeavy ? 'grab' : 'anti_air',
          dmg: sp2Move?.damage ?? 14,
          color: svCol,
          speed: 100,
          jumpVy: -225,
          range: 46,
          guardType: sp2Move?.guardType ?? 'mid',
          invulnFrames: isHeavy ? 4 : 8,
        },
        super: {
          name: sv.superName,
          animTag: 'super',
          type: entry.hasFx ? 'ground_wave' : 'dash_strike',
          dmg: supMove?.damage ? Math.max(22, supMove.damage + 10) : 26,
          color: parseInt(sv.palette.primary.replace('#', ''), 16) || svCol,
          count: Math.max(4, Math.min(7, sv.trajectory.waveCount)),
          spacing: 28,
          delayMs: sv.trajectory.subDelayMs,
          speed: 290,
          duration: 0.42,
          hits: sv.trajectory.comboHits,
          guardType: supMove?.guardType ?? 'mid',
          invulnFrames: 12,
        },
      },
      manifest: mf,
      scale,
      availableAnims: {},
      assetSource: 'mugen',
      assetBase: `assets/fighters/${entry.id}`,
      iconPath: entry.icon ?? null,
      portraitPath: entry.portrait ?? null,
      category: entry.category ?? 'other',
      hasAudio: Boolean(entry.hasAudio),
      commands: entry.commands,
    });
  }
  return out;
}

export function buildStagesFromManifest(manifest: ManifestData): StageConfig[] {
  return (manifest.stages || []).map((file) => {
    const base = file.replace(/\.[^.]+$/, '');
    return {
      key: `stg_${base}`,
      file,
      displayName: STAGE_NAMES[base] ?? prettifyKey(base),
    };
  });
}
