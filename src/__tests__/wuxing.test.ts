import { describe, expect, it } from 'vitest';
import { computeWuXingState, previewNewSynergies } from '../combat/WuXingSynergy';

describe('WuXingSynergy (五行相生与五气朝元)', () => {
  it('does not activate any synergy with only a single element', () => {
    const state = computeWuXingState(['wood', 'wood']);
    expect(state.counts.wood).toBe(2);
    expect(state.activeSynergies).toHaveLength(0);
    expect(state.bonuses.taijiPulse).toBe(false);
  });

  it('activates 木生火 (薪火相传) when wood and fire are equipped', () => {
    const state = computeWuXingState(['wood', 'fire']);
    expect(state.activeSynergies.map((s) => s.id)).toEqual(['wood_fire']);
    expect(state.bonuses.areaPct).toBeCloseTo(0.2);
    expect(state.bonuses.burnDpsRatio).toBeCloseTo(0.25);
  });

  it('previews newly unlocked synergies accurately before picking an upgrade', () => {
    const newlyLit = previewNewSynergies(['wood', 'earth'], 'fire');
    // Adding fire connects both 木生火 (wood+fire) and 火生土 (fire+earth)!
    expect(newlyLit.map((s) => s.id).sort()).toEqual(['fire_earth', 'wood_fire']);
  });

  it('activates all 5 generating pairs AND 五气朝元 when all 5 elements are present', () => {
    const state = computeWuXingState(['metal', 'wood', 'water', 'fire', 'earth']);
    expect(state.activeSynergies).toHaveLength(6);
    expect(state.bonuses.taijiPulse).toBe(true);
    expect(state.bonuses.damagePct).toBeGreaterThan(0.4);
  });
});

describe('specialization', () => {
  it('requires three of the selected element, replaces only the pulse, and is reversible', () => {
    const before = computeWuXingState(['fire', 'fire', 'wood'], 'fire');
    expect(before.activeSynergies.map((s) => s.id)).toEqual(['wood_fire']);
    const mixed: Parameters<typeof computeWuXingState>[0] = [
      'fire',
      'fire',
      'fire',
      'wood',
      'water',
      'metal',
      'earth',
    ];
    const state = computeWuXingState(mixed, 'fire');
    expect(state.activeSynergies).toHaveLength(6);
    expect(state.activeSynergies.map((s) => s.id)).toContain('focus_fire');
    expect(state.bonuses.taijiPulse).toBe(false);
    expect(state.bonuses.burnDpsRatio).toBe(0.45);
    expect(computeWuXingState(mixed, null).bonuses.taijiPulse).toBe(true);
  });
});
