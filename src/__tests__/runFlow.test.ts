import { expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { PlayerEntity } from '../combat/PlayerEntity';
import { PickupManager } from '../combat/PickupManager';
import { WaveDirector } from '../combat/WaveDirector';
import { WeaponSystem } from '../combat/WeaponSystem';
import { BASE_WEAPON_IDS, EVOLUTIONS } from '../config/weapons';
import { PASSIVE_LIST } from '../config/passives';
import { GameApp, type GameState } from '../core/GameApp';
import { SaveManager } from '../core/SaveManager';
import { SpatialHash } from '../core/SpatialHash';
import type { ModalViews } from '../ui/ModalViews';
import { LandmarkManager } from '../world/LandmarkManager';

// Run production GameApp ticks with real pickup order, enemies, combat, wave
// timing, and persistence. Replace only the host, rendering and input devices.
function fixture() {
  const disk = new Map<string, string>();
  const storage = {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => {
      disk.set(k, v);
    },
  };
  const save = new SaveManager(storage);
  const baker = {
    getTexture: () => Texture.EMPTY,
    getWhiteTexture: () => Texture.EMPTY,
  } as unknown as PixelBaker;
  const noop = () => {};
  const audio = new Proxy({} as FolkAudioEngine, { get: () => noop });
  const modals = {
    showLevelUp: vi.fn<ModalViews['showLevelUp']>(),
    showEvolution: vi.fn<ModalViews['showEvolution']>(),
    showChestReward: vi.fn<ModalViews['showChestReward']>(),
    showPause: vi.fn<ModalViews['showPause']>(),
    showRunEnd: vi.fn<ModalViews['showRunEnd']>(),
    hide: noop,
  };
  const spatial = new SpatialHash<EnemyInstance>();
  const enemies = new EnemyManager(baker, spatial);
  const player = new PlayerEntity(baker, 'lin_jiu', save);
  const director = new WaveDirector();
  const pickups = new PickupManager(baker);
  const game = new GameApp(save, audio, baker);
  const showDawn = vi.fn();
  const showEnhancement = vi.fn();
  const releasePointer = vi.fn();
  Object.assign(game, {
    app: { screen: { width: 1280, height: 720 } },
    atmosphere: {
      screenOverlayContainer: {},
      reset: noop,
      spawnDamageText: noop,
      triggerShake: noop,
      playerHurt: noop,
      triggerDawnSweep: noop,
      update: () => ({ shakeOffsetX: 0, shakeOffsetY: 0 }),
    },
    input: {
      resetAll: noop,
      releasePointer,
      getJoystickVisual: noop,
      getMoveVector: () => ({ moving: false, facingX: 1, facingY: 0, x: 0, y: 0 }),
    },
    infiniteMap: { reset: noop, update: noop },
    pickups,
    player,
    director,
    enemies,
    spatial,
    weapons: new WeaponSystem(),
    landmarks: new LandmarkManager(baker),
    ui: {
      modals,
      hub: { hide: noop, show: noop },
      hud: { show: noop, hide: noop, showBanner: noop, showDawn, showEnhancement, update: noop },
    },
  });
  game.startRun('lin_jiu');
  const driver = game as unknown as {
    tick(dt: number): void;
    state: GameState;
    togglePause(): void;
    runCoins: number;
  };
  const tick = (dt = 1 / 60) => driver.tick(dt);
  const reload = () => new SaveManager(storage).state;
  const killDemon = () => {
    const demon = enemies.spawnEnemy('boss_drought_demon', 400, 0);
    enemies.damageEnemy(demon, demon.hp, 0, 0, 0);
  };
  const dawn = () => {
    director.elapsedSec = 1199.99;
    director.currentWatch = 5;
    tick();
  };
  return {
    save,
    modals,
    driver,
    player,
    director,
    enemies,
    pickups,
    tick,
    reload,
    killDemon,
    dawn,
    showDawn,
    showEnhancement,
    releasePointer,
  };
}

it('resolves XP first, rechecks both chests, records each selected branch and grants each payout once', () => {
  const { driver, modals, save, player, director, pickups, tick, reload } = fixture();
  for (let i = 0; i < 6; i++) player.addOrUpgradeWeapon('peach_sword', save);
  for (let i = 0; i < 8; i++) player.addOrUpgradeWeapon('fire_talisman', save);
  player.addOrUpgradePassive('cinnabar', save);
  player.addOrUpgradePassive('seal', save);
  pickups.spawn('chest', 0, 0);
  pickups.spawnSoulGem(0, 0, player.xpToNext);
  pickups.spawn('chest', 0, 0);
  tick();
  expect(driver.state).toBe('LEVEL_UP');
  const elapsed = director.elapsedSec;
  expect(modals.showEvolution).not.toHaveBeenCalled();
  const [{ choices, onPick }] = modals.showLevelUp.mock.calls[0];
  onPick(choices.find((c) => c.id === 'peach_sword')!);
  expect(driver.state).toBe('CHEST');
  const [recipes, first] = modals.showEvolution.mock.calls[0];
  expect(recipes.map((r) => r.from)).toEqual(['peach_sword', 'fire_talisman']);
  first(recipes[1], 'ember_seal');
  expect(reload().unlockedEvolutions).toEqual(['ember_seal']);
  tick();
  const [loot1] = modals.showChestReward.mock.calls[0];
  loot1.onClose();
  expect(driver.runCoins).toBe(loot1.coinsGained);
  const [remaining, second] = modals.showEvolution.mock.calls[1];
  expect(remaining.map((r) => r.from)).toEqual(['peach_sword']);
  second(remaining[0], 'crimson_sword');
  const [loot2] = modals.showChestReward.mock.calls[1];
  tick();
  expect(director.elapsedSec).toBe(elapsed);
  loot2.onClose();
  expect(driver.state).toBe('PLAYING');
  tick();
  expect(player.weaponOrder).toEqual(['crimson_sword', 'ember_seal']);
  expect(modals.showChestReward).toHaveBeenCalledTimes(2);
  expect(driver.runCoins).toBe(loot1.coinsGained + loot2.coinsGained);
  expect(reload().unlockedEvolutions).toEqual(['ember_seal', 'crimson_sword']);
  driver.togglePause();
  modals.showPause.mock.calls[0][0].onAbandonRun();
  expect(reload().coins).toBe(driver.runCoins);
  expect(modals.showRunEnd.mock.calls[0][0].newlyUnlockedCharacters).toContain('liu_popo');
});

for (const r of EVOLUTIONS) {
  for (const branch of [r.to, r.alternate]) {
    it('persists only the selected branch after reopening the save — ' + branch, () => {
      const { save, player, pickups, tick, reload, modals } = fixture();
      for (let i = player.weapons.get(r.from) ?? 0; i < 8; i++) player.addOrUpgradeWeapon(r.from, save);
      player.addOrUpgradePassive(r.passive, save);
      pickups.spawn('chest', 0, 0);
      tick();
      const [choices, select] = modals.showEvolution.mock.calls[0];
      expect(choices).toEqual([r]);
      select(choices[0], branch);
      const loaded = reload();
      expect(loaded.unlockedEvolutions).toEqual([branch]);
      expect(loaded.discoveredWeapons).toContain(branch);
      expect(loaded.discoveredWeapons).not.toContain(branch === r.to ? r.alternate : r.to);
      expect(loaded.unlockedCharacters).toContain('liu_popo');
    });
  }
}

it('saves the dawn victory before presentation and never treats the sweep as a kill', () => {
  const { enemies, driver, showDawn, dawn, tick, modals, reload, killDemon } = fixture();
  enemies.spawnEnemy('boss_drought_demon', 90, 0);
  dawn();
  expect(driver.state).toBe('DAWN_SWEEP');
  expect(showDawn).toHaveBeenCalledWith(false);
  expect(reload()).toMatchObject({ victories: 1, sealedVictories: 0, coins: 120 });
  tick(5);
  const [normal] = modals.showRunEnd.mock.calls[0];
  expect(normal).toMatchObject({ victory: true, sealed: false, abandoned: false });
  expect(reload().coins).toBe(120);
  normal.onRetry();
  killDemon();
  dawn();
  expect(showDawn).toHaveBeenCalledWith(true);
  expect(reload()).toMatchObject({ victories: 2, sealedVictories: 1, coins: 240 });
  tick(5);
  const [seal] = modals.showRunEnd.mock.calls[1];
  expect(seal).toMatchObject({ victory: true, sealed: true, abandoned: false });
  expect(reload().coins).toBe(240);
  seal.onRetry();
  dawn();
  tick(5);
  expect(modals.showRunEnd.mock.calls[2][0].sealed).toBe(false);
  expect(reload()).toMatchObject({ victories: 3, sealedVictories: 1, coins: 360 });
});

it('denies the ending after death or withdrawal despite a demon kill', () => {
  const { player, enemies, modals, driver, tick, reload, killDemon } = fixture();
  killDemon();
  player.hp = 1;
  enemies.spawnEnemy('walking_corpse', 1, 0);
  tick();
  expect(driver.state).toBe('ENDED');
  const [defeat] = modals.showRunEnd.mock.calls[0];
  expect(defeat).toMatchObject({ victory: false, sealed: false, abandoned: false });
  expect(defeat.finalBlow).toEqual({ cause: '荒冢行尸', damage: 6 });
  defeat.onRetry();
  killDemon();
  driver.togglePause();
  modals.showPause.mock.calls[0][0].onAbandonRun();
  expect(modals.showRunEnd.mock.calls[1][0]).toMatchObject({
    victory: false,
    sealed: false,
    abandoned: true,
    finalBlow: undefined,
  });
  expect(reload()).toMatchObject({ victories: 0, sealedVictories: 0 });
});

it('includes the last simultaneous burn kill in the death screen and saved totals', () => {
  const { player, enemies, modals, tick, reload } = fixture();
  player.hp = 1;
  const burning = enemies.spawnEnemy('wandering_soul', 125, 0);
  burning.burnTimer = 1;
  burning.burnDps = 1400;
  enemies.spawnEnemy('walking_corpse', 1, 0);
  tick();
  expect(enemies.totalRunKills).toBe(1);
  expect(modals.showRunEnd.mock.calls[0][0].kills).toBe(1);
  expect(reload().totalKills).toBe(1);
});

it('banks burst XP, waits for active play and ignores time spent choosing or paused', () => {
  const { player, director, driver, modals, tick } = fixture();
  player.addXp(400);
  const firstCost = player.xpToNext;
  tick();
  expect(driver.state).toBe('LEVEL_UP');
  expect(player.level).toBe(2);
  expect(player.xp).toBe(400 - firstCost);
  const clock = director.elapsedSec;
  const secondCost = player.xpToNext;
  tick(60);
  expect(player.levelDelay).toBe(12);
  const pick = modals.showLevelUp.mock.calls[0][0];
  pick.onReroll();
  const reroll = modals.showLevelUp.mock.calls[1][0];
  expect(reroll.level).toBe(2);
  reroll.onPick(reroll.choices[0]);
  expect(driver.state).toBe('PLAYING');
  driver.togglePause();
  tick(30);
  driver.togglePause();
  expect(director.elapsedSec).toBe(clock);
  expect(player.levelDelay).toBe(12);
  expect(player.levelProgress).toBe(0);
  for (let i = 0; i < 239; i++) tick(0.05);
  expect(driver.state).toBe('PLAYING');
  expect(player.levelProgress).toBeGreaterThan(0.99);
  expect(modals.showLevelUp).toHaveBeenCalledTimes(2);
  tick(0.05);
  expect(driver.state).toBe('LEVEL_UP');
  expect(player.level).toBe(3);
  expect(player.xp).toBeGreaterThanOrEqual(400 - firstCost - secondCost);
  expect(modals.showLevelUp).toHaveBeenCalledTimes(3);
  expect(director.elapsedSec - clock).toBeCloseTo(12);
});

it('limits a bottomless bank to five decisions in the first minute, then clears it on reset', () => {
  const { player, save } = fixture();
  player.addXp(1e6);
  const times: number[] = [];
  for (let i = 0; i < 1200; i++) if (player.advanceLevel(0.05)) times.push(i / 20);
  expect(times).toEqual([0, 12, 24, 36, 48]);
  player.reset('talisman_master', save);
  expect(player.level).toBe(1);
  expect(player.xp).toBe(0);
  expect(player.levelProgress).toBe(0);
  expect(player.levelDelay).toBe(0);
  expect(player.advanceLevel(1)).toBe(false);
});

it('does not give free levels when the time floor expires and no XP was earned', () => {
  const { player } = fixture();
  player.addXp(player.xpToNext);
  expect(player.advanceLevel(0.02)).toBe(true);
  expect(player.advanceLevel(23)).toBe(false);
  expect(player.levelProgress).toBe(0);
  player.addXp(player.xpToNext / 2);
  expect(player.levelProgress).toBeCloseTo(0.5);
  player.addXp(player.xpToNext / 2);
  expect(player.advanceLevel(0.05)).toBe(true);
});

it.each([true, false])('automatically collects supplies at full build, injured=%s', (injured) => {
  const { player, save, driver, modals, tick } = fixture();
  for (const r of EVOLUTIONS.slice(0, 6)) {
    for (let i = 0; i < 8; i++) player.addOrUpgradeWeapon(r.from, save);
    for (let i = 0; i < 5; i++) player.addOrUpgradePassive(r.passive, save);
  }
  player.hp = player.stats.maxHp - (injured ? 60 : 0);
  player.addXp(player.xpToNext);
  tick();
  expect(driver.state).toBe('PLAYING');
  expect(player.level).toBe(2);
  expect(modals.showLevelUp).not.toHaveBeenCalled();
  expect(player.hp).toBe(player.stats.maxHp - (injured ? 15 : 0));
  expect(driver.runCoins).toBe(injured ? 0 : 35);
});

it('only enables auto-enhancement by request, keeping a fresh item and the current draw manual', () => {
  const { player, modals, tick, pickups, reload, driver, showEnhancement } = fixture();
  expect(reload().settings.autoEnhance).toBe(false);
  pickups.spawnSoulGem(0, 0, player.xpToNext);
  tick();
  const [prompt] = modals.showLevelUp.mock.calls[0];
  prompt.auto!.change(true);
  expect(reload().settings.autoEnhance).toBe(true);
  expect(driver.state).toBe('LEVEL_UP');
  prompt.onPick(prompt.choices[0]);
  expect(driver.state).toBe('PLAYING');
  player.levelDelay = 0;
  pickups.spawnSoulGem(0, 0, player.xpToNext);
  tick();
  expect(modals.showLevelUp.mock.calls).toHaveLength(2);
  expect(showEnhancement).not.toHaveBeenCalled();
  const [second] = modals.showLevelUp.mock.calls[1];
  second.onPick(second.choices[0]);
  driver.togglePause();
  const [pause] = modals.showPause.mock.calls[0];
  expect(pause.auto!.enabled).toBe(true);
  pause.auto!.change(false);
  expect(reload().settings.autoEnhance).toBe(false);
});

it.each([false, true])(
  'upgrades only the starter with a hand of owned gear and preserves a same-frame chest %s',
  (withChest) => {
    const { player, save, modals, tick, pickups, driver, showEnhancement, releasePointer, reload, director } =
      fixture();
    save.setAutoEnhance(true);
    for (const [index, id] of BASE_WEAPON_IDS.slice(0, 6).entries()) {
      for (let i = player.weapons.get(id) ?? 0; i < (index < 3 ? 7 : 8); i++) player.addOrUpgradeWeapon(id, save);
    }
    for (const def of PASSIVE_LIST.slice(0, 6))
      for (let i = 0; i < def.maxLevel; i++) player.addOrUpgradePassive(def.id, save);
    expect(player.weapons.get('peach_sword')).toBe(7);
    const rerolls = player.rerollsLeft;
    pickups.spawnSoulGem(0, 0, player.xpToNext);
    if (withChest) pickups.spawn('chest', 0, 0);
    tick();
    expect(player.weapons.get('peach_sword')).toBe(8);
    expect(player.rerollsLeft).toBe(rerolls);
    expect(showEnhancement).toHaveBeenCalledTimes(1);
    expect(showEnhancement).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'peach_sword', nextLevel: 8 }),
      director.elapsedSec,
    );
    expect(modals.showLevelUp).not.toHaveBeenCalled();
    if (withChest) {
      expect(driver.state).toBe('CHEST');
      const [recipes] = modals.showEvolution.mock.calls[0];
      expect(recipes.map((r) => r.from)).toContain('peach_sword');
      expect(reload().unlockedEvolutions).toEqual([]);
    } else {
      expect(driver.state).toBe('PLAYING');
      expect(releasePointer).not.toHaveBeenCalled();
      const t = director.elapsedSec;
      tick();
      expect(director.elapsedSec).toBeGreaterThan(t);
      driver.togglePause();
      modals.showPause.mock.calls[0][0].onAbandonRun();
      expect(modals.showRunEnd.mock.calls[0][0].autoCount).toBe(1);
    }
  },
);
