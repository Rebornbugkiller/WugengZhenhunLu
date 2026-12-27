import { describe, expect, it } from 'vitest';
import {
  MAX_WEAPON_SLOTS,
  findAvailableEvolution,
  generateLevelUpChoices,
} from '../combat/WeaponSystem';
import type { PassiveId } from '../config/passives';
import type { WeaponId } from '../config/weapons';

describe('WeaponSystem Evolution & Slot Constraints', () => {
  it('does not evolve a weapon below level 8 even if matching passive is owned', () => {
    const weapons = new Map<WeaponId, number>([['peach_sword', 7]]);
    const passives = new Map<PassiveId, number>([['cinnabar', 1]]);
    expect(findAvailableEvolution(weapons, passives)).toBeNull();
  });

  it('evolves level 8 base weapon with matching passive into super weapon', () => {
    const weapons = new Map<WeaponId, number>([['peach_sword', 8]]);
    const passives = new Map<PassiveId, number>([['cinnabar', 1]]);
    const evo = findAvailableEvolution(weapons, passives);
    expect(evo).toEqual({
      from: 'peach_sword',
      to: 'crimson_sword',
      passive: 'cinnabar',
    });
  });

  it('never offers unowned weapons once 6 weapon slots are full', () => {
    const weapons = new Map<WeaponId, number>([
      ['peach_sword', 2],
      ['fire_talisman', 1],
      ['soul_bell', 3],
      ['bagua_mirror', 1],
      ['ink_line', 2],
      ['coin_sword', 1],
    ]);
    expect(weapons.size).toBe(MAX_WEAPON_SLOTS);
    const passives = new Map<PassiveId, number>();

    for (let i = 0; i < 20; i++) {
      const choices = generateLevelUpChoices(weapons, passives, 3);
      for (const c of choices) {
        if (c.kind === 'weapon') {
          expect(weapons.has(c.id as WeaponId)).toBe(true);
        }
      }
    }
  });

  it('never re-offers the base weapon after its evolved super weapon is already equipped', () => {
    const weapons = new Map<WeaponId, number>([['crimson_sword', 1]]);
    const passives = new Map<PassiveId, number>([['cinnabar', 1]]);

    for (let i = 0; i < 25; i++) {
      const choices = generateLevelUpChoices(weapons, passives, 3);
      expect(choices.some((c) => c.id === 'peach_sword')).toBe(false);
    }
  });
});
