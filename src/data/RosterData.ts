import type { FighterConfig, ManifestData, ManifestFighter, SkillDef, StageConfig } from '../types';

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
const mkDash = (name: string, dmg: number, color: number, speed = 235, duration = 0.28, animTag = 'special_1'): SkillDef => ({
  name, animTag, type: 'dash_strike', dmg, color, speed, duration,
});
const mkAnti = (name: string, dmg: number, color: number, jumpVy = -225, speed = 95, animTag = 'special_2'): SkillDef => ({
  name, animTag, type: 'anti_air', dmg, color, jumpVy, speed,
});
const mkWave = (name: string, dmg: number, color: number, count = 4, spacing = 26, delayMs = 90, animTag = 'special_1'): SkillDef => ({
  name, animTag, type: 'ground_wave', dmg, color, count, spacing, delayMs,
});
const mkGrab = (name: string, dmg: number, color: number, range = 36, animTag = 'special_2'): SkillDef => ({
  name, animTag, type: 'grab', dmg, color, range,
});

const FIGHTER_PRESETS: Record<string, FighterPreset> = {
  // === TMNT 激龟快打 ===
  shredder: {
    displayName: '施莱德', gameTag: '激龟', color: 0xe63946,
    hp: 108, walkSpeed: 76, runSpeed: 136, jumpVy: -245, targetHeight: 58,
    skills: {
      special_1: mkWave('极寒地冰', 14, 0x6ce5ff, 4, 26, 95, 'special_1'),
      special_2: mkProj('赤影气波', 12, 0xff8a3d, 235, 'special_2'),
      super: mkWave('绝对零度风暴', 22, 0x99f3ff, 6, 26, 65, 'special_1'),
    },
  },
  leo: {
    displayName: '莱昂纳多', gameTag: '激龟', color: 0x2b9dff,
    hp: 100, walkSpeed: 82, runSpeed: 145, jumpVy: -252, targetHeight: 56,
    skills: {
      special_1: mkDash('旋风回旋踢', 12, 0x4cc9ff, 225, 0.30, 'special_1'),
      special_2: mkProj('苍蓝气功弹', 11, 0x70d6ff, 220, 'special_2'),
      super: mkDash('疾风龙卷斩', 21, 0xa8e8ff, 285, 0.38, 'special_1'),
    },
  },
  raph: {
    displayName: '拉斐尔', gameTag: '激龟', color: 0xff4b4b,
    hp: 98, walkSpeed: 88, runSpeed: 156, jumpVy: -256, targetHeight: 56,
    skills: {
      special_1: mkDash('烈焰叉突刺', 12, 0xff6b57, 250, 0.25, 'special_1'),
      special_2: mkGrab('锁喉狂咬', 15, 0xff9f1c, 38, 'special_2'),
      super: mkDash('猩红连环刺', 22, 0xffd166, 295, 0.36, 'special_1'),
    },
  },
  mikey: {
    displayName: '米开朗基罗', gameTag: '激龟', color: 0xff9f1c,
    hp: 96, walkSpeed: 90, runSpeed: 162, jumpVy: -260, targetHeight: 56,
    skills: {
      special_1: mkDash('火焰水平飞冲', 13, 0xffb703, 258, 0.29, 'special_1'),
      special_2: mkProj('橙光月牙波', 11, 0xffcf70, 235, 'special_2'),
      super: mkDash('彗星超冲撞', 22, 0xffe69a, 305, 0.38, 'special_1'),
    },
  },
  don: {
    displayName: '多纳泰罗', gameTag: '激龟', color: 0xb14dff,
    hp: 102, walkSpeed: 76, runSpeed: 138, jumpVy: -246, targetHeight: 56,
    skills: {
      special_1: mkDash('紫光滑铲突', 12, 0xc77dff, 220, 0.28, 'special_1'),
      special_2: mkAnti('腾空震棍击', 13, 0xe0aaff, -230, 90, 'special_2'),
      super: mkWave('震荡地波', 21, 0xd8b4fe, 5, 28, 75, 'special_1'),
    },
  },
  casey: {
    displayName: '凯西琼斯', gameTag: '激龟', color: 0xf1f5f9,
    hp: 102, walkSpeed: 80, runSpeed: 142, jumpVy: -248, targetHeight: 58,
    skills: {
      special_1: mkProj('高能曲棍球', 12, 0x38bdf8, 250, 'special_1'),
      special_2: mkAnti('翻身棒击', 14, 0xfb923c, -230, 105, 'special_2'),
      super: mkWave('全垒打冲击', 22, 0x7dd3fc, 5, 26, 75, 'special_1'),
    },
  },
  hothead: {
    displayName: '火龙', gameTag: '激龟', color: 0xf97316,
    hp: 118, walkSpeed: 68, runSpeed: 120, jumpVy: -228, targetHeight: 64,
    skills: {
      special_1: mkProj('熔岩龙息波', 14, 0xff5a1f, 210, 'special_1'),
      special_2: mkWave('地狱火柱', 15, 0xffbe0b, 4, 28, 95, 'special_2'),
      super: mkWave('天火燎原', 24, 0xff7b00, 6, 26, 65, 'special_2'),
    },
  },
  splinter: {
    displayName: '斯普林特', gameTag: '激龟', color: 0xd4a373,
    hp: 94, walkSpeed: 80, runSpeed: 138, jumpVy: -248, targetHeight: 55,
    skills: {
      special_1: mkDash('宗师步法突', 12, 0xe9c46a, 235, 0.25, 'special_1'),
      special_2: mkGrab('太极过肩摔', 15, 0xf4a261, 36, 'special_2'),
      super: mkDash('影鼠疾风连', 21, 0xffe6a7, 290, 0.34, 'special_1'),
    },
  },

  // === AV Bishoujo ===
  chunli: {
    displayName: '春丽', gameTag: '美少女', color: 0x38bdf8,
    hp: 96, walkSpeed: 90, runSpeed: 158, jumpVy: -260, targetHeight: 59,
    skills: {
      special_1: mkDash('百裂闪电脚', 13, 0x7dd3fc, 195, 0.30, 'special_1'),
      special_2: mkAnti('回旋鹤脚蹴', 14, 0xc084fc, -238, 120, 'special_2'),
      super: mkDash('千裂凤翼脚', 22, 0xbae6fd, 280, 0.38, 'special_1'),
    },
  },
  janifer: {
    displayName: '珍妮弗', gameTag: '美少女', color: 0xf472b6,
    hp: 94, walkSpeed: 84, runSpeed: 146, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('烈焰火球', 13, 0xfb7185, 225, 'special_1'),
      special_2: mkAnti('倒立旋踢', 12, 0xf9a8d4, -232, 95, 'special_2'),
      super: mkWave('红莲爆炎柱', 22, 0xfda4af, 5, 28, 70, 'special_1'),
    },
  },
  jean: {
    displayName: '琴', gameTag: '美少女', color: 0x4ade80,
    hp: 94, walkSpeed: 84, runSpeed: 148, jumpVy: -254, targetHeight: 59,
    skills: {
      special_1: mkProj('绯红冲击波', 13, 0xfca5a5, 230, 'special_1'),
      special_2: mkDash('长发旋风踢', 12, 0x86efac, 230, 0.27, 'special_2'),
      super: mkProj('满月双炎弹', 22, 0xfecaca, 290, 'special_1'),
    },
  },
  marry: {
    displayName: '玛丽', gameTag: '美少女', color: 0xe879f9,
    hp: 96, walkSpeed: 86, runSpeed: 150, jumpVy: -255, targetHeight: 59,
    skills: {
      special_1: mkProj('幻影飞牌', 11, 0xf5d0fe, 255, 'special_1'),
      special_2: mkAnti('空翻剪刀脚', 13, 0xc084fc, -236, 108, 'special_2'),
      super: mkProj('魔术大火球', 22, 0xf0abfc, 260, 'special_1'),
    },
  },
  niny: {
    displayName: '妮妮', gameTag: '美少女', color: 0xfacc15,
    hp: 96, walkSpeed: 86, runSpeed: 150, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('龙炎吐息', 13, 0xfb923c, 228, 'special_1'),
      special_2: mkWave('烈火升柱', 14, 0xfde047, 4, 26, 85, 'special_2'),
      super: mkWave('真·龙炎领域', 23, 0xfef08a, 6, 26, 65, 'special_2'),
    },
  },
  ramma: {
    displayName: '兰玛', gameTag: '美少女', color: 0x2dd4bf,
    hp: 96, walkSpeed: 88, runSpeed: 154, jumpVy: -254, targetHeight: 59,
    skills: {
      special_1: mkProj('青龙火焰波', 13, 0x5eead4, 232, 'special_1'),
      special_2: mkDash('翻滚冲击拳', 12, 0xfda4af, 240, 0.28, 'special_2'),
      super: mkAnti('翔天火月斩', 22, 0x99f6e4, -245, 130, 'special_2'),
    },
  },
  sugico: {
    displayName: '杉子', gameTag: '美少女', color: 0x34d399,
    hp: 95, walkSpeed: 84, runSpeed: 146, jumpVy: -250, targetHeight: 59,
    skills: {
      special_1: mkProj('水色炎弹', 13, 0x6ee7b7, 225, 'special_1'),
      special_2: mkAnti('月光倒立踢', 13, 0xa7f3d0, -230, 96, 'special_2'),
      super: mkWave('碧波星涌', 22, 0xd1fae5, 5, 28, 70, 'special_1'),
    },
  },
  vivian: {
    displayName: '薇薇安', gameTag: '美少女', color: 0xfb7185,
    hp: 95, walkSpeed: 86, runSpeed: 148, jumpVy: -252, targetHeight: 59,
    skills: {
      special_1: mkProj('绯光能量球', 13, 0xfecdd3, 235, 'special_1'),
      special_2: mkDash('急速幻影拳', 12, 0xfda4af, 230, 0.28, 'special_2'),
      super: mkProj('超新星光球', 23, 0xfff1f2, 275, 'special_1'),
    },
  },

  // === Street Fighter 改版 ===
  sf_guile: {
    displayName: '古烈', gameTag: '街霸', color: 0x84cc16,
    hp: 106, walkSpeed: 76, runSpeed: 132, jumpVy: -242, targetHeight: 60,
    skills: {
      special_1: mkProj('音速手刀波', 13, 0xd9f99d, 255, 'special_1'),
      special_2: mkAnti('倒跃脚刀', 15, 0xfef08a, -242, 85, 'special_2'),
      super: mkWave('音速飓风阵', 22, 0xbef264, 5, 28, 70, 'special_1'),
    },
  },
  sf_viga: {
    displayName: '维加', gameTag: '街霸', color: 0xef4444,
    hp: 112, walkSpeed: 82, runSpeed: 148, jumpVy: -248, targetHeight: 61,
    skills: {
      special_1: mkDash('精神火焰突', 15, 0xff7043, 275, 0.34, 'special_1'),
      special_2: mkAnti('恶魔双膝压', 14, 0xfbbf24, -225, 130, 'special_2'),
      super: mkDash('终极精神粉碎', 25, 0xfca5a5, 315, 0.40, 'special_1'),
    },
  },

  // === TMNT 3 ===
  tmnt3_don: {
    displayName: '多纳(3代)', gameTag: 'TMNT3', color: 0xa855f7,
    hp: 104, walkSpeed: 78, runSpeed: 140, jumpVy: -248, targetHeight: 57,
    skills: {
      special_1: mkDash('木棍回旋突', 13, 0xc084fc, 232, 0.28, 'special_1'),
      special_2: mkAnti('凌空棍击', 13, 0xd8b4fe, -225, 95, 'special_2'),
      super: mkWave('晶体震波', 22, 0x60a5fa, 5, 28, 75, 'special_1'),
    },
  },
  tmnt3_leo: {
    displayName: '莱昂(3代)', gameTag: 'TMNT3', color: 0x3b82f6,
    hp: 102, walkSpeed: 84, runSpeed: 148, jumpVy: -252, targetHeight: 57,
    skills: {
      special_1: mkDash('双刀旋风斩', 13, 0x60a5fa, 240, 0.28, 'special_1'),
      special_2: mkAnti('飞天剑舞', 14, 0x93c5fd, -230, 105, 'special_2'),
      super: mkWave('苍冰裂空', 22, 0xbae6fd, 5, 28, 75, 'special_1'),
    },
  },
  tmnt3_mikey: {
    displayName: '米开(3代)', gameTag: 'TMNT3', color: 0xf59e0b,
    hp: 100, walkSpeed: 88, runSpeed: 158, jumpVy: -258, targetHeight: 57,
    skills: {
      special_1: mkDash('双节棍飞踢', 13, 0xfbbf24, 248, 0.29, 'special_1'),
      special_2: mkAnti('旋空飞蹬', 13, 0xfde68a, -235, 110, 'special_2'),
      super: mkWave('烈焰爆冲', 22, 0xfdba74, 5, 28, 75, 'special_1'),
    },
  },
  tmnt3_raph: {
    displayName: '拉斐(3代)', gameTag: 'TMNT3', color: 0xf43f5e,
    hp: 100, walkSpeed: 88, runSpeed: 158, jumpVy: -256, targetHeight: 57,
    skills: {
      special_1: mkDash('铁叉螺旋钻', 14, 0xfb7185, 255, 0.29, 'special_1'),
      special_2: mkGrab('擒拿背摔', 15, 0xfda4af, 36, 'special_2'),
      super: mkDash('绯红旋钻', 23, 0xfecdd3, 305, 0.38, 'special_1'),
    },
  },
  tmnt3_rahzar: {
    displayName: '拉扎尔', gameTag: 'TMNT3', color: 0xf97316,
    hp: 118, walkSpeed: 72, runSpeed: 126, jumpVy: -234, targetHeight: 62,
    skills: {
      special_1: mkProj('寒霜月牙波', 13, 0xe2e8f0, 238, 'special_1'),
      special_2: mkDash('巨狼猛扑', 15, 0xfb923c, 240, 0.30, 'special_2'),
      super: mkWave('狂兽咆哮波', 23, 0xfdba74, 5, 28, 75, 'special_1'),
    },
  },
  tmnt3_slash: {
    displayName: '斯拉什', gameTag: 'TMNT3', color: 0x06b6d4,
    hp: 112, walkSpeed: 76, runSpeed: 138, jumpVy: -236, targetHeight: 58,
    skills: {
      special_1: mkDash('尖刺陀螺撞', 14, 0x22d3ee, 250, 0.34, 'special_1'),
      special_2: mkAnti('狂刃斜斩', 13, 0xfb923c, -210, 100, 'special_2'),
      super: mkDash('暴走刺球风暴', 23, 0x67e8f9, 305, 0.42, 'special_1'),
    },
  },
  tmnt3_super_shredder: {
    displayName: '超级施莱德', gameTag: 'BOSS', color: 0x10b981,
    hp: 128, walkSpeed: 80, runSpeed: 146, jumpVy: -246, targetHeight: 65,
    skills: {
      special_1: mkWave('灭世雷霆柱', 16, 0xfde047, 4, 30, 80, 'special_1'),
      special_2: mkProj('暗炎火球', 14, 0xff5a1f, 245, 'special_2'),
      super: mkWave('超神天罚闪电', 26, 0x67e8f9, 6, 26, 60, 'special_1'),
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
        super: mkWave('超能震荡', 22, 0x67e8f9, 5, 26, 75, 'special_1'),
      },
    };

    const rawH = mf.avgBodyH >= 18 ? mf.avgBodyH : Math.max(36, mf.height * 0.72);
    const scale = Math.max(0.55, Math.min(1.35, preset.targetHeight / rawH));

    return {
      key: mf.key,
      displayName: preset.displayName,
      gameTag: preset.gameTag,
      color: preset.color,
      hp: preset.hp,
      walkSpeed: preset.walkSpeed,
      runSpeed: preset.runSpeed,
      jumpVy: preset.jumpVy,
      targetHeight: preset.targetHeight,
      skills: preset.skills,
      manifest: mf,
      scale,
      availableAnims: {},
    };
  });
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
