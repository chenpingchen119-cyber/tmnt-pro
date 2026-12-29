import Phaser from 'phaser';
import './style.css';
import { musicEngine } from './audio/MusicEngine';
import { sfx } from './audio/Sfx';
import { voiceManager } from './audio/VoiceManager';
import { cycleVfxQuality, loadVfxQuality, VFX_QUALITY_LIMITS } from './core/vfx/vfxConfig';
import { BootScene } from './scenes/BootScene';
import { FightScene } from './scenes/FightScene';
import { SelectScene } from './scenes/SelectScene';
import { VsLoadingScene } from './scenes/VsLoadingScene';
import { touchControls } from './ui/TouchControls';

touchControls.init();
musicEngine.initUI();

// 强制全屏按键（兼容桌面 Chrome/Edge/Firefox 与移动端 WebKit）
const fsBtn = document.getElementById('fs-toggle');
const isFullscreen = () =>
  Boolean(document.fullscreenElement || (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement);
const syncFsBtn = () => {
  if (!fsBtn) return;
  const active = isFullscreen();
  fsBtn.textContent = active ? '🗗 退出' : '⛶ 全屏';
  fsBtn.classList.toggle('on', active);
};
fsBtn?.addEventListener('click', (e) => {
  e.preventDefault();
  const docEl = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  if (!isFullscreen()) {
    const req = docEl.requestFullscreen?.() ?? docEl.webkitRequestFullscreen?.();
    if (req && typeof (req as Promise<void>).catch === 'function') (req as Promise<void>).catch(() => {});
  } else {
    const ex = doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
    if (ex && typeof (ex as Promise<void>).catch === 'function') (ex as Promise<void>).catch(() => {});
  }
});
document.addEventListener('fullscreenchange', syncFsBtn);
document.addEventListener('webkitfullscreenchange', syncFsBtn);
syncFsBtn();

// 特效画质档位开关（标准 600 / 高 1000 / 极炫 1200），持久化到 localStorage
const vfxBtn = document.getElementById('vfx-toggle');
const syncVfxBtn = () => {
  if (!vfxBtn) return;
  const q = loadVfxQuality();
  vfxBtn.textContent = VFX_QUALITY_LIMITS[q].label;
  vfxBtn.classList.toggle('on', q !== 'standard');
};
vfxBtn?.addEventListener('click', (e) => {
  e.preventDefault();
  const next = cycleVfxQuality(loadVfxQuality());
  syncVfxBtn();
  window.dispatchEvent(new CustomEvent('tmnt-vfx-quality', { detail: next }));
});
syncVfxBtn();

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
  scene: [BootScene, SelectScene, VsLoadingScene, FightScene],
});
