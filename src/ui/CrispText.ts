import Phaser from 'phaser';

export const UI_FONT = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif';
export const ARCADE_FONT = '"Arial Black", "Impact", "Microsoft YaHei", "PingFang SC", sans-serif';

/**
 * 在 852x480 画布上的 2x 缩放场景中创建超清中文/英文文本：
 * 通过将 fontSize 放大 2 倍再 setScale(0.5)，让每个汉字拥有 4 倍真实像素点，告别发糊发虚！
 */
export function addCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size: number,
  style: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text {
  const strokeThickness = typeof style.strokeThickness === 'number' ? style.strokeThickness * 2 : 0;
  const padding = style.padding
    ? {
        x: ((style.padding as { x?: number }).x ?? 0) * 2,
        y: ((style.padding as { y?: number }).y ?? 0) * 2,
      }
    : undefined;

  const t = scene.add.text(x, y, text, {
    fontFamily: style.fontFamily ?? UI_FONT,
    fontStyle: style.fontStyle ?? 'bold',
    color: style.color ?? '#ffffff',
    stroke: style.stroke ?? '#000000',
    align: style.align ?? 'left',
    backgroundColor: style.backgroundColor,
    ...style,
    fontSize: `${Math.round(size * 2)}px`,
    strokeThickness,
    ...(padding ? { padding } : {}),
  });
  t.setScale(0.5);
  return t;
}
