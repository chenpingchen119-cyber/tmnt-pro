import Phaser from 'phaser';
import './style.css';
import { sfx } from './audio/Sfx';
import { BootScene } from './scenes/BootScene';
import { FightScene } from './scenes/FightScene';
import { SelectScene } from './scenes/SelectScene';
import { touchControls } from './ui/TouchControls';

touchControls.init();

// iOS Safari / 移动端首次点击自动解锁音效
window.addEventListener('pointerdown', () => sfx.unlock(), { once: false, passive: true });
window.addEventListener('keydown', () => sfx.unlock(), { once: false, passive: true });

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 426,
  height: 240,
  backgroundColor: '#06070d',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  input: {
    activePointers: 4,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 426,
    height: 240,
  },
  scene: [BootScene, SelectScene, FightScene],
});
