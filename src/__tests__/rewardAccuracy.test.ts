import { expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { PlayerEntity, getRequiredXpForLevel } from '../combat/PlayerEntity';
import { PASSIVES } from '../config/passives';
import { WEAPONS, type BaseWeaponId } from '../config/weapons';
import { GameApp, type GameState } from '../core/GameApp';
import { SaveManager } from '../core/SaveManager';
import type { ModalViews } from '../ui/ModalViews';

// Exercise the actual run reset and reward paths without the renderer or a browser.
function fixture() {
  const noop = () => {};
  const save = new SaveManager({ getItem: () => null, setItem: noop });
  const baker = { getTexture: () => Texture.EMPTY } as unknown as PixelBaker;
  const player = new PlayerEntity(baker, 'lin_jiu', save);
  const game = new GameApp(save, new Proxy({} as FolkAudioEngine, { get: () => noop }), baker);
  const showLevelUp = vi.fn<ModalViews['showLevelUp']>();
  Object.assign(game, {
    player,
    atmosphere: { screenOverlayContainer: {}, reset: noop, spawnDamageText: noop },
    enemies: { reset: noop },
    pickups: { reset: noop },
    weapons: { reset: noop, container: {} },
    director: { reset: noop },
    infiniteMap: { reset: noop, update: noop },
    landmarks: { reset: noop, seedInitialProps: noop },
    input: { resetAll: noop, releasePointer: noop },
    ui: {
      modals: { hide: noop, showLevelUp },
      hub: { hide: noop },
      hud: { show: noop, showBanner: noop },
    },
  });
  game.startRun('lin_jiu');
  const driver = game as unknown as {
    runCoins: number;
    collectCoins(value: number): void;
    pendingLevelUps: number;
    presentNextLevelUp(): void;
    state: GameState;
  };
  const reward = () => {
    driver.pendingLevelUps = 1;
    driver.presentNextLevelUp();
  };
  return { game, player, save, driver, showLevelUp, reward };
}

it.each([1, 2])('credits the full five-emperor coin bonus on small drops at level %i', (level) => {
  const { player, save, driver } = fixture();
  for (let i = 0; i < level; i++) player.addOrUpgradePassive('coins', save);
  for (let i = 0; i < 100; i++) driver.collectCoins(2);
  expect(driver.runCoins).toBe(level === 1 ? 230 : 260);
  for (let i = 0; i < 100; i++) driver.collectCoins(5);
  expect(driver.runCoins).toBe(level === 1 ? 805 : 910);
});

it('resets fractional coin credit when the next night starts', () => {
  const { game, player, save, driver } = fixture();
  const twoDrops = () => {
    player.addOrUpgradePassive('coins', save);
    driver.collectCoins(2);
    driver.collectCoins(2);
    return driver.runCoins;
  };
  const first = twoDrops();
  expect(Number.isInteger(first)).toBe(true);
  game.startRun('lin_jiu');
  expect(driver.runCoins).toBe(0);
  expect(twoDrops()).toBe(first);
});

it('keeps the unpaid fraction when the coin bonus changes mid-run', () => {
  const { player, save, driver } = fixture();
  player.addOrUpgradePassive('coins', save);
  driver.collectCoins(2);
  driver.collectCoins(2);
  expect(driver.runCoins).toBe(4); // 4.60
  player.addOrUpgradePassive('coins', save);
  driver.collectCoins(2);
  expect(driver.runCoins).toBe(7); // 4.60 + 2.60
});

it.each([false, true])('levels Chen exactly on the last 2-XP gem, water/wood bonus=%s', (pair) => {
  const { player, save } = fixture();
  player.reset('chen_asi', save);
  if (pair) {
    player.addOrUpgradeWeapon('peach_sword', save);
    player.addOrUpgradePassive('gourd', save);
  }
  player.level = 39;
  player.xpToNext = getRequiredXpForLevel(player.level);
  // Ten gems give exactly 23 XP at +15%, or 26 at +30%. Repeated floating-point
  // addition used to leave Chen at 915.9999999999995/916 until one more pickup.
  player.xp = player.xpToNext - (pair ? 26 : 23);
  for (let i = 0; i < 9; i++) player.addXp(2);
  expect(player.advanceLevel(1 / 60)).toBe(false);
  player.addXp(2);
  expect(player.advanceLevel(1 / 60)).toBe(true);
  expect(player.level).toBe(40);
  expect(player.xp).toBe(0);
});

// Water focus and metal + water can push the seal to the attack-speed cap.
// Use a legal six-by-six build so the seal is the only remaining decision.
function lateBuild(sealLevel: number) {
  const f = fixture();
  const { player, save } = f;
  const weapons: BaseWeaponId[] = [
    'peach_sword',
    'fire_talisman',
    'soul_bell',
    'bagua_mirror',
    'coin_sword',
    'soul_chain',
  ];
  for (const id of weapons) {
    const def = WEAPONS[id];
    for (let i = player.weapons.get(id) ?? 0; i < def.levels.length; i++) player.addOrUpgradeWeapon(id, save);
  }
  for (const id of ['cinnabar', 'seal', 'gourd', 'sandals', 'coins', 'compass'] as const) {
    const max = id === 'seal' ? sealLevel : PASSIVES[id].maxLevel;
    for (let i = 0; i < max; i++) player.addOrUpgradePassive(id, save);
  }
  return f;
}

it('applies Lin’s five-level damage bonus even when full equipment skips the modal', () => {
  const { player, save, reward, driver, showLevelUp } = lateBuild(5);
  player.level = 69;
  player.xpToNext = getRequiredXpForLevel(player.level);
  player.xp = player.xpToNext;
  player.recomputeStats(save);
  const before = player.stats.damageMultiplier;
  expect(player.advanceLevel(1 / 60)).toBe(true);
  reward();
  expect(player.level).toBe(70);
  expect(player.stats.damageMultiplier).toBeCloseTo(before + 0.06);
  expect(showLevelUp).not.toHaveBeenCalled();
  expect(driver.runCoins).toBe(35);
  expect(driver.state).toBe('PLAYING');
});

it.each([
  [0, 7],
  [4, 2],
])('shows the actual seal gain at temple haste %i', (haste, gain) => {
  const { player, save, reward, showLevelUp } = lateBuild(4);
  save.state.upgrades.haste = haste;
  player.recomputeStats(save);
  const before = player.stats.cooldownMultiplier;
  expect(player.sealGainPct()).toBeCloseTo(gain);
  reward();
  const [{ choices, onPick }] = showLevelUp.mock.calls[0];
  expect(choices).toHaveLength(1);
  expect(choices[0].id).toBe('seal');
  expect(choices[0].description).toContain(gain + '%');
  expect(choices[0].intervalReduction).toEqual(haste ? [66, 68] : [50, 57]);
  onPick(choices[0]);
  expect((before - player.stats.cooldownMultiplier) * 100).toBeCloseTo(gain);
});

it('skips an already-owned seal when the final upgrade would give no benefit', () => {
  const { player, save, reward, driver, showLevelUp } = lateBuild(4);
  expect(player.setFocus('water', save)).toBe(true);
  expect(player.sealGainPct()).toBe(0);
  reward();
  expect(showLevelUp).not.toHaveBeenCalled();
  expect(player.passives.get('seal')).toBe(4);
  expect(driver.runCoins).toBe(35);
  expect(driver.pendingLevelUps).toBe(0);
  expect(driver.state).toBe('PLAYING');
});
