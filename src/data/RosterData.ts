export type SpecialType = 'spin' | 'drill' | 'rocket' | 'upper' | 'wave' | 'fire' | 'ice';

export interface AnimMap {
  idle: number[];
  walk: number[];
  run: number[];
  crouch: number[];
  jump: number[];
  punchFar: number[];
  punchClose: number[];
  kickFar: number[];
  kickClose: number[];
  crouchPunch: number[];
  crouchKick: number[];
  jumpAttack: number[];
  special: number[];
  block: number[];
  crouchBlock: number[];
  hit: number[];
  dizzy: number[];
  down: number[];
}

export interface FighterConfig {
  key: string;
  name: string;
  cnName: string;
  file: string;
  color: string;
  hp: number;
  speed: number;
  runSpeed: number;
  dmgScale: number;
  spName: string;
  spType: SpecialType;
  anims: AnimMap;
}

export const ROSTER: FighterConfig[] = [
  {
    key: 'leo', name: 'LEONARDO', cnName: '莱昂纳多', file: 'assets/leo.gif', color: '#38bdf8',
    hp: 100, speed: 2.2, runSpeed: 4.0, dmgScale: 1.0, spName: '旋风腿', spType: 'spin',
    anims: {
      idle: [0, 1, 2], walk: [9, 10, 11], run: [15, 16, 17, 18], crouch: [20], jump: [4, 5, 6],
      punchFar: [21, 22], punchClose: [26, 27], kickFar: [28, 29], kickClose: [28, 29],
      crouchPunch: [23], crouchKick: [32, 33], jumpAttack: [24, 25],
      special: [41, 42, 43], block: [19], crouchBlock: [20], hit: [44, 45], dizzy: [52, 53], down: [49, 50],
    },
  },
  {
    key: 'raph', name: 'RAPHAEL', cnName: '拉斐尔', file: 'assets/raph.gif', color: '#fb7185',
    hp: 100, speed: 2.35, runSpeed: 4.3, dmgScale: 1.08, spName: '铁头钻', spType: 'drill',
    anims: {
      idle: [0, 1, 2], walk: [24, 25, 26], run: [18, 19, 20, 21], crouch: [9], jump: [7, 8],
      punchFar: [6, 7], punchClose: [31, 32], kickFar: [3, 4], kickClose: [4, 5],
      crouchPunch: [13, 14], crouchKick: [15, 16], jumpAttack: [10, 11],
      special: [36, 37, 38], block: [27], crouchBlock: [9], hit: [42, 43], dizzy: [48, 49], down: [45, 46],
    },
  },
  {
    key: 'mikey', name: 'MICHELANGELO', cnName: '米开朗基罗', file: 'assets/mikey.png', color: '#fb923c',
    hp: 96, speed: 2.55, runSpeed: 4.6, dmgScale: 0.96, spName: '火箭飞腿', spType: 'rocket',
    anims: {
      idle: [0, 1, 2], walk: [6, 7, 8, 9], run: [10, 11, 12], crouch: [26], jump: [13, 14, 15],
      punchFar: [20, 21], punchClose: [22, 23], kickFar: [24, 25], kickClose: [25, 26],
      crouchPunch: [40, 41], crouchKick: [42], jumpAttack: [18, 19],
      special: [52, 53, 54], block: [43], crouchBlock: [44], hit: [45, 46], dizzy: [60, 61], down: [48, 49],
    },
  },
  {
    key: 'don', name: 'DONATELLO', cnName: '多纳泰罗', file: 'assets/don.gif', color: '#c084fc',
    hp: 100, speed: 2.2, runSpeed: 4.0, dmgScale: 1.05, spName: '回旋斩', spType: 'upper',
    anims: {
      idle: [0, 1, 2], walk: [24, 25, 26], run: [18, 19, 20, 21], crouch: [9], jump: [7, 8],
      punchFar: [6, 7], punchClose: [31, 32], kickFar: [3, 4], kickClose: [4, 5],
      crouchPunch: [13, 14], crouchKick: [15, 16], jumpAttack: [10, 11],
      special: [36, 37, 38], block: [27], crouchBlock: [9], hit: [42, 43], dizzy: [48, 49], down: [45, 46],
    },
  },
  {
    key: 'casey', name: 'CASEY JONES', cnName: '凯西·琼斯', file: 'assets/casey.png', color: '#e2e8f0',
    hp: 106, speed: 2.3, runSpeed: 4.2, dmgScale: 1.08, spName: '旋风球棍', spType: 'wave',
    anims: {
      idle: [0, 1], walk: [2, 3, 4], run: [8, 9, 10, 11, 12, 13], crouch: [29], jump: [14, 15, 16, 17],
      punchFar: [30, 31, 32], punchClose: [34, 35, 36], kickFar: [37, 38, 39], kickClose: [42, 43, 44],
      crouchPunch: [46, 47], crouchKick: [49, 50], jumpAttack: [57, 58, 60, 61],
      special: [70, 71, 72, 73], block: [28], crouchBlock: [29], hit: [92, 93, 94], dizzy: [90, 91], down: [96, 97],
    },
  },
  {
    key: 'hothead', name: 'HOTHEAD', cnName: '火龙', file: 'assets/hothead.gif', color: '#facc15',
    hp: 132, speed: 1.75, runSpeed: 3.1, dmgScale: 1.24, spName: '烈焰喷射', spType: 'fire',
    anims: {
      idle: [0, 1, 2], walk: [6, 7, 8, 9], run: [14, 15, 16, 17], crouch: [10], jump: [11],
      punchFar: [20, 21, 22], punchClose: [25, 26], kickFar: [32, 33, 34], kickClose: [36, 37],
      crouchPunch: [23, 24], crouchKick: [38, 39], jumpAttack: [30, 31],
      special: [46, 47, 48], block: [12], crouchBlock: [13], hit: [56, 57], dizzy: [52, 53], down: [58, 59],
    },
  },
  {
    key: 'shredder', name: 'SHREDDER', cnName: '施莱德', file: 'assets/shredder.gif', color: '#f43f5e',
    hp: 118, speed: 2.45, runSpeed: 4.5, dmgScale: 1.15, spName: '地冰波动', spType: 'ice',
    anims: {
      idle: [0, 1, 2], walk: [4, 5, 6, 7], run: [12, 13, 14, 15, 16, 17], crouch: [8], jump: [9, 10, 11],
      punchFar: [20, 21], punchClose: [22, 23], kickFar: [32, 33, 34], kickClose: [38, 39],
      crouchPunch: [24, 25], crouchKick: [37], jumpAttack: [26, 27],
      special: [46, 47, 48], block: [18], crouchBlock: [19], hit: [62, 63], dizzy: [58, 59], down: [65, 66],
    },
  },
];