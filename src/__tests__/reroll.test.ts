import { Texture } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import type { PixelBaker } from '../art/PixelBaker';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { PlayerEntity } from '../combat/PlayerEntity';
import { drawLevelUpChoices, getLevelUpPool, type LevelUpChoice } from '../combat/WeaponSystem';
import { PASSIVE_LIST } from '../config/passives';
import { BASE_WEAPON_IDS, WEAPONS, type WeaponId } from '../config/weapons';
import { GameApp } from '../core/GameApp';
import { SaveManager } from '../core/SaveManager';
import { ModalViews } from '../ui/ModalViews';

function checkSwap(before: readonly LevelUpChoice[], after: readonly LevelUpChoice[], changed: number) {
  const old = new Set(before.map((c) => c.id));
  expect(after).toHaveLength(before.length);
  expect(new Set(after.map((c) => c.id)).size).toBe(before.length);
  expect(after.filter((c) => !old.has(c.id))).toHaveLength(changed);
  // A retained card must not move to a different number key.
  after.forEach((c, i) => {
    if (old.has(c.id)) expect(c.id).toBe(before[i].id);
  });
}

it('changes the maximum possible number of cards on consecutive rerolls', () => {
  const weapons = new Map<WeaponId, number>([['peach_sword', 7]]);
  const all = getLevelUpPool(weapons, new Map(), null);
  const ids = all.map((c) => c.id);
  for (let count = 1; count <= all.length; count++) {
    const pool = all.slice(0, count);
    const rng = () => 0.999; // An ordinary reshuffle alone would return the same hand.
    let current = drawLevelUpChoices(pool, weapons, 3, rng);
    for (let n = 0; n < 5; n++) {
      const next = drawLevelUpChoices(pool, weapons, 3, rng, current);
      checkSwap(current, next, Math.min(3, Math.max(0, count - 3)));
      current = next;
    }
    expect(pool.map((c) => c.id)).toEqual(ids.slice(0, count));
  }
});

it('keeps a path to evolution without reinserting a discarded card', () => {
  const weapons = new Map<WeaponId, number>([['peach_sword', 7]]);
  const pool = getLevelUpPool(weapons, new Map(), null);
  const previous = pool.slice(0, 3);
  const fresh = drawLevelUpChoices(pool, weapons, 3, () => 0.999, previous);
  checkSwap(previous, fresh, 3);
  expect(fresh.some((c) => c.id === 'cinnabar')).toBe(true);

  // If another equipped weapon is available, prefer its upgrade instead.
  weapons.set('soul_chain', 7);
  const other = getLevelUpPool(weapons, new Map(), null);
  const next = drawLevelUpChoices(other, weapons, 3, () => 0.999, other.slice(0, 3));
  checkSwap(other.slice(0, 3), next, 3);
  expect(next.some((c) => c.id === 'soul_chain')).toBe(true);
});

it('keeps the equipped upgrade in its original slot when only two cards can change', () => {
  const weapons = new Map<WeaponId, number>([['peach_sword', 7]]);
  const pool = getLevelUpPool(weapons, new Map(), null).slice(0, 5);
  const previous = [pool[2], pool[0], pool[1]];
  const next = drawLevelUpChoices(pool, weapons, 3, () => 0.1, previous);
  checkSwap(previous, next, 2);
  expect(next[1].id).toBe('peach_sword');
});

it('counts only eligible upgrades after evolution and the seal cap', () => {
  const weapons = new Map<WeaponId, number>([['crimson_sword', 1]]);
  const pool = getLevelUpPool(weapons, new Map([['seal', 4]]), 'water', 0);
  const ids = pool.map((c) => c.id);
  expect(ids).not.toContain('seal');
  expect(ids).not.toContain('peach_sword');
  expect(ids).not.toContain('crimson_sword');
  expect(getLevelUpPool(weapons, new Map(), null, 0).some((c) => c.id === 'seal')).toBe(true);
});

// Five equipped weapons leave exactly three new ones. Lower a weapon by one
// level for each extra eligible option, avoiding any dependency on the shuffle.
function fixture(extra: number) {
  const noop = () => {};
  const save = new SaveManager({ getItem: () => null, setItem: noop });
  const baker = { getTexture: () => Texture.EMPTY } as unknown as PixelBaker;
  const player = new PlayerEntity(baker, 'lin_jiu', save);
  const game = new GameApp(save, new Proxy({} as FolkAudioEngine, { get: () => noop }), baker);
  for (const [index, id] of BASE_WEAPON_IDS.slice(0, 5).entries()) {
    const level = WEAPONS[id].levels.length - (index < extra ? 1 : 0);
    for (let i = player.weapons.get(id) ?? 0; i < level; i++) player.addOrUpgradeWeapon(id, save);
  }
  for (const def of PASSIVE_LIST.slice(0, 6)) {
    for (let i = 0; i < def.maxLevel; i++) player.addOrUpgradePassive(def.id, save);
  }
  player.rerollsLeft = 2;
  const show = vi.fn<ModalViews['showLevelUp']>();
  Object.assign(game, {
    player,
    state: 'PLAYING',
    pendingLevelUps: 1,
    input: { releasePointer: noop },
    ui: { modals: { showLevelUp: show, hide: noop } },
  });
  (game as unknown as { nextReward(): void }).nextReward();
  return { player, show };
}

it('never spends a reroll when exactly three eligible cards remain', () => {
  const { player, show } = fixture(0);
  const [first] = show.mock.calls[0];
  expect(first.choices).toHaveLength(3);
  expect(first.rerollChanges).toBe(0);
  first.onReroll();
  expect(player.rerollsLeft).toBe(2);
  expect(show).toHaveBeenCalledTimes(1);
});

it('disables the R shortcut in the modal for a complete three-card pool', () => {
  const { show } = fixture(0);
  const modal = Object.create(ModalViews.prototype) as ModalViews;
  const panel = vi.fn();
  Object.assign(modal, {
    img: () => '',
    panel,
    root: { querySelector: () => ({}), querySelectorAll: () => [] },
  });
  modal.showLevelUp(show.mock.calls[0][0]);
  const actions = panel.mock.calls[0][3];
  expect(actions).toMatch(/data-reroll[^>]*disabled/);
  expect(actions).toContain('已列出全部选项');
});

it.each([1, 2, 3])('replaces %i cards and ignores stale or exhausted reroll callbacks', (changes) => {
  const { player, show } = fixture(changes);
  const [first] = show.mock.calls[0];
  expect(first.rerollChanges).toBe(changes);
  first.onReroll();
  first.onReroll();
  const levels = [...player.weapons];
  first.onPick(first.choices[0]);
  expect([...player.weapons]).toEqual(levels);
  const [second] = show.mock.calls[1];
  expect(player.rerollsLeft).toBe(1);
  checkSwap(first.choices, second.choices, changes);
  second.onReroll();
  const [third] = show.mock.calls[2];
  checkSwap(second.choices, third.choices, changes);
  expect(player.rerollsLeft).toBe(0);
  third.onReroll();
  expect(show).toHaveBeenCalledTimes(3);
});
