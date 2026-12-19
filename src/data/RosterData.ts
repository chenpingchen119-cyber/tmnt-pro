export type SpecialType = 'spin' | 'drill' | 'rocket' | 'upper' | 'wave' | 'fire' | 'ice';

export interface AnimMap {
  idle: number[];
  walk: number[];
  crouch: number[];
  jump: number[];
  punch: number[];
  kick: number[];
  special: number[];
  block: number[];
  hit: number[];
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
  dmgScale: number;
  spName: string;
  spType: SpecialType;
  anims: AnimMap;
}

export const ROSTER: FighterConfig[] = [
  {
    key: 'leo', name: 'LEONARDO', cnName: '莱昂纳多', file: '/assets/leo.gif', color: '#38bdf8',
    hp: 100, speed: 2.3, dmgScale: 1.0, spName: '旋风腿', spType: 'spin',
    anims: { idle: [6, 7], walk: [12, 13, 14, 15], crouch: [17], jump: [9, 10], punch: [19], kick: [22], special: [26, 27, 28], block: [20], hit: [24], down: [25] },
  },
  {
    key: 'raph', name: 'RAPHAEL', cnName: '拉斐尔', file: '/assets/raph.gif', color: '#fb7185',
    hp: 100, speed: 2.45, dmgScale: 1.08, spName: '铁头钻', spType: 'drill',
    anims: { idle: [0, 1], walk: [2, 3, 4, 5], crouch: [17], jump: [15, 16], punch: [28], kick: [10], special: [22, 23, 24, 25], block: [18], hit: [26], down: [21] },
  },
  {
    key: 'mikey', name: 'MICHELANGELO', cnName: '米开朗基罗', file: '/assets/mikey.png', color: '#fb923c',
    hp: 95, speed: 2.75, dmgScale: 0.94, spName: '火箭飞腿', spType: 'rocket',
    anims: { idle: [0, 1, 2], walk: [6, 7, 8, 9], crouch: [13], jump: [15, 16], punch: [28], kick: [19], special: [20, 22], block: [27], hit: [25], down: [26] },
  },
  {
    key: 'don', name: 'DONATELLO', cnName: '多纳泰罗', file: '/assets/don.gif', color: '#c084fc',
    hp: 100, speed: 2.25, dmgScale: 1.04, spName: '回旋斩', spType: 'upper',
    anims: { idle: [0, 1], walk: [2, 3, 4, 5], crouch: [17], jump: [15, 16], punch: [28], kick: [10], special: [22, 23, 24, 25], block: [18], hit: [26], down: [21] },
  },
  {
    key: 'casey', name: 'CASEY JONES', cnName: '凯西·琼斯', file: '/assets/casey.png', color: '#e2e8f0',
    hp: 105, speed: 2.35, dmgScale: 1.06, spName: '旋风波', spType: 'wave',
    anims: { idle: [0, 1], walk: [2, 3, 4, 5], crouch: [6], jump: [7], punch: [8], kick: [10], special: [12, 13], block: [14], hit: [15], down: [16] },
  },
  {
    key: 'hothead', name: 'HOTHEAD', cnName: '火龙', file: '/assets/hothead.gif', color: '#facc15',
    hp: 135, speed: 1.8, dmgScale: 1.25, spName: '烈焰喷射', spType: 'fire',
    anims: { idle: [0, 1, 2], walk: [6, 7, 8, 9], crouch: [5], jump: [10, 11], punch: [14, 15], kick: [16, 17], special: [22, 29], block: [12], hit: [18], down: [20] },
  },
  {
    key: 'shredder', name: 'SHREDDER', cnName: '施莱德', file: '/assets/shredder.gif', color: '#f43f5e',
    hp: 120, speed: 2.55, dmgScale: 1.15, spName: '地冰波动', spType: 'ice',
    anims: { idle: [13, 14], walk: [3, 4, 5, 6], crouch: [1], jump: [0, 2], punch: [10, 15], kick: [20, 21], special: [18, 24], block: [17], hit: [11], down: [24] },
  },
];
