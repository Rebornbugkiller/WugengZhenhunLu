import { Sprite, Texture } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PixelBaker } from '../art/PixelBaker';
import { PickupManager } from '../combat/PickupManager';
import { PlayerEntity } from '../combat/PlayerEntity';
import { InputController } from '../core/InputController';
import { SaveManager } from '../core/SaveManager';

const baker = { getTexture: () => Texture.EMPTY } as unknown as PixelBaker;
const move = { moving: true, x: 1, y: 0, facingX: 1, facingY: 0 };
const free = (x: number, y: number) => ({ x, y });

function hero() {
  const save = new SaveManager();
  const getTexture = vi.fn(() => Texture.EMPTY);
  const p = new PlayerEntity({ getTexture } as unknown as PixelBaker, 'lin_jiu', save);
  const body = p.container.children.find((c) => c instanceof Sprite && c.texture === Texture.EMPTY) as Sprite;
  return { p, body, save, getTexture };
}

describe('hero motion', () => {
  it('gives blade preparation and contact priority over overlapping passive casts', () => {
    const { p, body, getTexture, save } = hero();
    p.prepareSlash(0.9);
    p.beginCast();
    expect(getTexture).toHaveBeenLastCalledWith('hero_lin_jiu', 1);
    expect(body.x).toBeLessThan(0);
    p.beginCast(true);
    expect(getTexture).toHaveBeenLastCalledWith('hero_lin_jiu', 6);
    expect(body.x).toBeGreaterThan(0);
    expect(p.x).toBe(0);
    p.update(0.05, move, save, free);
    expect(p.x).toBeCloseTo(0.05 * p.stats.moveSpeed);
    expect(p.container.x).toBe(p.x);
    p.update(0.2, move, save, () => ({ x: p.x, y: p.y }));
    p.update(0.2, move, save, () => ({ x: p.x, y: p.y }));
    expect(getTexture).toHaveBeenLastCalledWith('hero_lin_jiu', 0);
  });

  it('reacts to incoming direction without changing position, invulnerability or the next run', () => {
    const { p, body, save, getTexture } = hero();
    expect(p.takeDamage(10, -40, 0)).toBe(10);
    expect(body.x).toBeGreaterThan(0);
    expect(p.x).toBe(0);
    expect(p.takeDamage(5, 50, 0)).toBe(0);
    expect(body.x).toBeGreaterThan(0);
    p.beginCast(true);
    expect(getTexture).toHaveBeenLastCalledWith('hero_lin_jiu', 7);
    p.reduceFlash = p.reduceShake = true;
    p.reset('chen_asi', save);
    expect(body.x).toBe(0);
    expect(p.takeDamage(5, 50, 0)).toBe(5);
    expect(getTexture).toHaveBeenLastCalledWith('hero_chen_asi', 7);
    expect(body.x).toBe(0);
    expect(body.rotation).toBe(0);
    expect(body.tint).toBe(0xffffff);
  });
});

it('curves soul art while retaining travel timing, then clears the trail on pool reuse', () => {
  const pickups = new PickupManager(baker);
  const callbacks = {
    onXp: vi.fn(),
    onCoin: vi.fn(),
    onHealRice: vi.fn(),
    onMagnetBanner: vi.fn(),
    onShockwaveBell: vi.fn(),
    onFireWine: vi.fn(),
    onChest: vi.fn(),
  };
  const gem = pickups.spawn('soul_small', 64, 0, 4);
  const update = () => pickups.update(0.05, 0, 0, 72, callbacks);
  update();
  expect(gem.x).toBeCloseTo(64 - (240 + 950 * 0.05) * 0.05);
  expect(gem.y).toBe(0);
  expect(gem.sprite.y).not.toBe(0);
  expect(gem.glow.x).toBeGreaterThan(gem.x);
  update();
  expect(callbacks.onXp).not.toHaveBeenCalled();
  update();
  expect(callbacks.onXp).toHaveBeenCalledWith(4);
  const chest = pickups.spawn('chest', 64, 0);
  expect(chest).toBe(gem);
  expect(chest.glow.rotation).toBe(0);
  expect(chest.sprite.rotation).toBe(0);
  expect(chest.flightLength).toBe(0);
  pickups.reset();
  expect(pickups.container.children[0].children.every((c) => !c.visible)).toBe(true);
});

describe('movement input', () => {
  afterEach(() => vi.unstubAllGlobals());
  function controls() {
    const events = new EventTarget();
    vi.stubGlobal('window', events);
    const active = vi.fn(() => true);
    const canvas = new EventTarget();
    const input = new InputController(canvas as HTMLElement, undefined, undefined, active);
    const key = (code: string, type = 'keydown', repeat = false) =>
      events.dispatchEvent(Object.assign(new Event(type), { code, repeat }));
    return { events, active, canvas, input, key };
  }

  it('responds immediately to reversals and resumes a still-held opposite key', () => {
    const { input, key } = controls();
    key('KeyD');
    key('ArrowLeft');
    expect(input.getMoveVector().x).toBe(-1);
    key('ArrowLeft', 'keyup');
    expect(input.getMoveVector().x).toBe(1);
    key('ArrowUp');
    expect(input.getMoveVector().y).toBeCloseTo(-Math.SQRT1_2);
  });

  it('blocks held menu keys, preserves aim when paused and resets it on restart', () => {
    const { input, key, active, events } = controls();
    key('KeyA');
    expect(input.getMoveVector().facingX).toBe(-1);
    events.dispatchEvent(new Event('blur'));
    active.mockReturnValue(false);
    key('KeyD');
    active.mockReturnValue(true);
    key('KeyD', 'keydown', true);
    expect(input.getMoveVector()).toMatchObject({ moving: false, facingX: -1 });
    input.resetAll(true);
    expect(input.getMoveVector()).toMatchObject({ moving: false, facingX: 1 });
  });

  it('ends a drag when capture is lost and ignores another pointer', () => {
    const { canvas, input, events } = controls();
    const pointer = (type: string, x: number, id = 1) =>
      Object.assign(new Event(type), {
        pointerId: id,
        pointerType: 'mouse',
        clientX: x,
        clientY: 45,
        button: 0,
        buttons: 1,
      });
    canvas.dispatchEvent(pointer('pointerdown', 0));
    events.dispatchEvent(pointer('pointermove', 120));
    events.dispatchEvent(pointer('pointerup', 120, 2));
    expect(input.getMoveVector().x).toBe(1);
    events.dispatchEvent(pointer('pointermove', 14));
    expect(input.getMoveVector().x).toBe(-1);
    canvas.dispatchEvent(pointer('lostpointercapture', 14));
    expect(input.getMoveVector().moving).toBe(false);
  });
});
