import Phaser from 'phaser';
import './style.css';
import { musicEngine } from './audio/MusicEngine';
import { sfx } from './audio/Sfx';
import { voiceManager } from './audio/VoiceManager';
import { BootScene } from './scenes/BootScene';
import { FightScene } from './scenes/FightScene';
import { SelectScene } from './scenes/SelectScene';
import { touchControls } from './ui/TouchControls';

touchControls.init();
musicEngine.initUI();

// 全平台首次交互自动解锁背景音乐、音效与角色语音
const unlockAllAudio = () => {
  sfx.unlock();
  musicEngine.unlock();
  voiceManager.ensureContext();
};
window.addEventListener('pointerdown', unlockAllAudio, { once: false, passive: true });
window.addEventListener('touchstart', unlockAllAudio, { once: false, passive: true });
window.addEventListener('keydown', unlockAllAudio, { once: false, passive: true });

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-container',
  width: 852,
  height: 480,
  backgroundColor: '#050712',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  input: {
    activePointers: 4,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 852,
    height: 480,
  },
  scene: [BootScene, SelectScene, FightScene],
});
