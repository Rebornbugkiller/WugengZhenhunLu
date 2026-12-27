import { it, expect } from 'vitest';
import { SaveManager, SAVE_STORAGE_KEY } from '../core/SaveManager';
import { CHARACTER_LIST, CHARACTERS } from '../config/characters';

function store() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

it('offers both ranged heroes from the first night and preserves the original unlock conditions', () => {
  const game = new SaveManager(store());
  expect(CHARACTER_LIST).toHaveLength(6);
  expect(game.state.unlockedCharacters).toEqual(['lin_jiu', 'sword_immortal', 'talisman_master']);
  expect(CHARACTERS.sword_immortal).toMatchObject({
    name: '沈惊鸿',
    startingWeapon: 'coin_sword',
    spriteKey: 'hero_sword_immortal',
  });
  expect(CHARACTERS.talisman_master).toMatchObject({
    name: '陆绛雪',
    startingWeapon: 'fire_talisman',
    spriteKey: 'hero_talisman_master',
  });
  expect(game.recordEvolution('myriad_coin_sword')).toEqual(['liu_popo']);
  expect(game.recordEvolution('thunder_law')).toEqual([]);
  expect(
    game.recordRunEnd({
      coinsEarned: 0,
      killsByEnemy: { wandering_soul: 500 },
      survivalSec: 480,
      victory: false,
    }).newlyUnlockedCharacters,
  ).toEqual(['chen_asi', 'zhuge_qing']);
  expect(new Set(game.state.unlockedCharacters)).toEqual(new Set(CHARACTER_LIST.map((c) => c.id)));
});

it('extends a four-hero profile in memory and preserves the original file as the first backup', () => {
  const db = store();
  const legacy = {
    coins: 1267,
    totalKills: 983,
    bestSurvivalSec: 1200,
    victories: 1,
    sealedVictories: 1,
    unlockedCharacters: ['lin_jiu', 'chen_asi', 'zhuge_qing', 'liu_popo'],
    discoveredWeapons: ['peach_sword', 'ink_line', 'sword_rain'],
    unlockedEvolutions: ['sword_rain'],
    discoveredPassives: ['cinnabar'],
    upgrades: { vitality: 2 },
    bestiaryKills: { boss_drought_demon: 1 },
    settings: { reduceShake: true, musicVolume: 0.25 },
  };
  const raw = JSON.stringify(legacy);
  db.setItem(SAVE_STORAGE_KEY, raw);
  const game = new SaveManager(db);
  expect(db.getItem(SAVE_STORAGE_KEY)).toBe(raw);
  expect(db.getItem(SAVE_STORAGE_KEY + '_backup')).toBeNull();
  const expanded = {
    ...legacy,
    unlockedCharacters: [...legacy.unlockedCharacters, 'sword_immortal', 'talisman_master'],
  };
  expect(game.state).toMatchObject(expanded);
  game.persist();
  expect(db.getItem(SAVE_STORAGE_KEY + '_backup')).toBe(raw);
  expect(new SaveManager(db).state).toMatchObject(expanded);
  db.setItem(SAVE_STORAGE_KEY, '{');
  expect(new SaveManager(db).state).toMatchObject(expanded);
});

it('requires victory and the demon kill in one run, and keeps the seal after restart', () => {
  const db = store(),
    game = new SaveManager(db);
  const kill = { coinsEarned: 1, survivalSec: 1150, killsByEnemy: { boss_drought_demon: 1 }, victory: false };
  game.recordRunEnd(kill);
  game.recordRunEnd({ ...kill, killsByEnemy: {}, survivalSec: 1200, victory: true });
  expect(game.state.sealedVictories).toBe(0);
  game.recordRunEnd({ ...kill, victory: true, survivalSec: 1200 });
  expect(new SaveManager(db).state).toMatchObject({ victories: 2, sealedVictories: 1, coins: 3 });
});
it('loads legacy progress, recovers a corrupt latest save, and reports failed writes', () => {
  const db = store();
  db.setItem(SAVE_STORAGE_KEY, JSON.stringify({ coins: 48, unlockedCharacters: ['zhuge_qing'] }));
  const game = new SaveManager(db);
  expect(game.state.unlockedCharacters).toContain('zhuge_qing');
  game.recordEvolution('sword_rain');
  game.updateAudioSettings({ musicVolume: 0.25 });
  db.setItem(SAVE_STORAGE_KEY, '{');
  const recovered = new SaveManager(db);
  expect(recovered.state.unlockedEvolutions).toEqual(['sword_rain']);
  expect(recovered.state.coins).toBe(48);
  db.setItem = () => {
    throw Error('Disk full');
  };
  recovered.persist();
  expect(recovered.error).toContain('失败');
});
it('unlocks the geomancer at eight minutes', () => {
  const game = new SaveManager(store());
  const run = { coinsEarned: 0, survivalSec: 479.99, killsByEnemy: {}, victory: false };
  game.recordRunEnd(run);
  expect(game.state.unlockedCharacters).not.toContain('zhuge_qing');
  game.recordRunEnd({ ...run, survivalSec: 480 });
  expect(game.state.unlockedCharacters).toContain('zhuge_qing');
});
