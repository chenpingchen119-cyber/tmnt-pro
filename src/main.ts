import Phaser from 'phaser';
import { SelectScene } from './scenes/SelectScene';
import { FightScene } from './scenes/FightScene';
import { onlineManager } from './net/OnlineManager';

onlineManager.initUI();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: 256,
  height: 240,
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [SelectScene, FightScene],
});