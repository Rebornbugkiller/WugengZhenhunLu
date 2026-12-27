import { Sprite, Texture } from 'pixi.js';

let falloff: Texture | undefined;

/** Shared soft alpha profile for contact shadows, ghost lights and lantern spill. */
export function softLight(color: number, width: number, height: number, alpha: number): Sprite {
  if (!falloff && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const fade = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(0.45, '#ffffff6f');
    fade.addColorStop(1, '#ffffff00');
    context.fillStyle = fade;
    context.fillRect(0, 0, 128, 128);
    falloff = Texture.from(canvas);
  }
  const sprite = new Sprite(falloff ?? Texture.WHITE);
  sprite.anchor.set(0.5);
  sprite.tint = color;
  sprite.alpha = alpha;
  sprite.width = width;
  sprite.height = height;
  return sprite;
}
