import { describe, expect, it } from 'vitest';
import { TIMED_EVENTS, getWatchStageAtTime } from '../config/timeline';
import { SaveManager, type StorageLike } from '../core/SaveManager';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('Five-Watches Timeline & SaveManager', () => {
  it('maps 0..1200s cleanly across the 5 watches of the night', () => {
    expect(getWatchStageAtTime(0).watch).toBe(1);
    expect(getWatchStageAtTime(239.9).watch).toBe(1);
    expect(getWatchStageAtTime(240).watch).toBe(2);
    expect(getWatchStageAtTime(480).watch).toBe(3);
    expect(getWatchStageAtTime(720).watch).toBe(4);
    expect(getWatchStageAtTime(960).watch).toBe(5);
    expect(getWatchStageAtTime(1199).watch).toBe(5);

    const bossEvents = TIMED_EVENTS.filter((e) => e.type === 'boss');
    expect(bossEvents.map(e => e.timeSec)).toEqual([240, 480, 720, 960, 1120]);
  });

  it('buys upgrades, refunds 100% of coins on reset, and unlocks characters on milestones', () => {
    const mem = new MemoryStorage();
    const save = new SaveManager(mem);

    save.recordRunEnd({
      coinsEarned: 500,
      killsByEnemy: { wandering_soul: 520 },
      survivalSec: 480,
      victory: false,
    });

    expect(save.state.coins).toBe(500);
    // 520 kills unlocks 陈阿四 (>=500), 480s survival unlocks 诸葛青 (>=480s)
    expect(save.state.unlockedCharacters).toContain('chen_asi');
    expect(save.state.unlockedCharacters).toContain('zhuge_qing');

    expect(save.buyUpgrade('vitality')).toBe(true);
    expect(save.buyUpgrade('might')).toBe(true);
    expect(save.getUpgradeLevel('vitality')).toBe(1);
    expect(save.state.coins).toBeLessThan(500);

    const refunded = save.refundAllUpgrades();
    expect(refunded).toBeGreaterThan(0);
    expect(save.getUpgradeLevel('vitality')).toBe(0);
    expect(save.state.coins).toBe(500);
  });
});
