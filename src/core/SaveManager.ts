import { STARTING_CHARACTERS, type CharacterId } from '../config/characters';
import type { EnemyId } from '../config/enemies';
import { TEMPLE_UPGRADES, getUpgradeCost, type UpgradeId } from '../config/upgrades';
import type { EvolvedWeaponId, WeaponId } from '../config/weapons';
import type { PassiveId } from '../config/passives';

export const SAVE_STORAGE_KEY = 'wugeng_zhenhun_save_v1';

export interface SaveData {
  coins: number;
  totalKills: number;
  bestSurvivalSec: number;
  victories: number;
  sealedVictories: number;
  unlockedCharacters: CharacterId[];
  upgrades: Partial<Record<UpgradeId, number>>;
  bestiaryKills: Partial<Record<EnemyId, number>>;
  discoveredWeapons: WeaponId[];
  discoveredPassives: PassiveId[];
  unlockedEvolutions: EvolvedWeaponId[];
  settings: {
    masterVolume: number;
    bgmEnabled: boolean;
    sfxEnabled: boolean;
    musicVolume: number;
    effectsVolume: number;
    reduceFlash: boolean;
    reduceShake: boolean;
    autoEnhance: boolean;
    muted: boolean;
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createDefaultSaveData(): SaveData {
  return {
    coins: 0,
    totalKills: 0,
    bestSurvivalSec: 0,
    victories: 0,
    sealedVictories: 0,
    unlockedCharacters: [...STARTING_CHARACTERS],
    upgrades: {},
    bestiaryKills: {},
    discoveredWeapons: ['peach_sword'],
    discoveredPassives: [],
    unlockedEvolutions: [],
    settings: {
      masterVolume: 0.7,
      bgmEnabled: true,
      sfxEnabled: true,
      musicVolume: 0.62,
      effectsVolume: 0.78,
      reduceFlash: false,
      reduceShake: false,
      autoEnhance: false,
      muted: false,
    },
  };
}

export class SaveManager {
  private data: SaveData;
  private readonly storage: StorageLike | null;

  private previous = '';
  error = '';
  constructor(customStorage?: StorageLike) {
    try {
      this.storage = customStorage ?? (typeof window === 'undefined' ? null : window.localStorage);
    } catch {
      this.storage = null;
    }
    this.data = this.load();
  }

  private load(): SaveData {
    const fallback = createDefaultSaveData();
    if (!this.storage) {
      this.error = '无法访问本地存档，本次进度仅在当前窗口有效。';
      return fallback;
    }
    for (const key of [SAVE_STORAGE_KEY, SAVE_STORAGE_KEY + '_backup']) {
      try {
        const raw = this.storage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error();
        for (const field of ['coins', 'totalKills', 'bestSurvivalSec', 'victories', 'sealedVictories'] as const) {
          const n = parsed[field];
          if (n !== undefined && (!Number.isFinite(n) || n < 0)) throw Error();
        }
        for (const field of [
          'unlockedCharacters',
          'discoveredWeapons',
          'discoveredPassives',
          'unlockedEvolutions',
        ] as const) {
          if (parsed[field] && !Array.isArray(parsed[field])) throw Error();
        }
        if (
          parsed.bestiaryKills &&
          Object.values(parsed.bestiaryKills).some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0)
        )
          throw Error();
        const settings = { ...fallback.settings };
        for (const k of Object.keys(settings) as (keyof SaveData['settings'])[]) {
          const v = parsed.settings?.[k];
          if (typeof v === 'boolean' && typeof settings[k] === 'boolean') Object.assign(settings, { [k]: v });
          if (typeof v === 'number' && typeof settings[k] === 'number')
            Object.assign(settings, { [k]: Math.max(0, Math.min(1, v)) });
        }
        const upgrades: SaveData['upgrades'] = {};
        for (const d of Object.values(TEMPLE_UPGRADES)) {
          const n = parsed.upgrades?.[d.id];
          if (n && Number.isInteger(n) && n > 0) upgrades[d.id] = Math.min(n, d.maxLevel);
        }
        this.previous = raw;
        if (key !== SAVE_STORAGE_KEY) this.error = '已从备用存档恢复上一次有效进度。';
        return {
          ...fallback,
          ...parsed,
          settings,
          upgrades,
          // Grant the current starting roster on read without rewriting an older save or its backup.
          unlockedCharacters: [...new Set([...(parsed.unlockedCharacters ?? []), ...STARTING_CHARACTERS])],
          discoveredWeapons: [...new Set<WeaponId>(['peach_sword', ...(parsed.discoveredWeapons ?? [])])],
          bestiaryKills: { ...parsed.bestiaryKills },
          discoveredPassives: [...new Set(parsed.discoveredPassives ?? [])],
          unlockedEvolutions: [...new Set(parsed.unlockedEvolutions ?? [])],
        };
      } catch {
        this.error = '本地存档无法读取，请检查存储空间。';
      }
    }
    return fallback;
  }

  persist(): void {
    if (!this.storage) return;
    try {
      const raw = JSON.stringify(this.data);
      if (raw === this.previous && !this.error) return;
      this.storage.setItem(SAVE_STORAGE_KEY + '_backup', this.previous || raw);
      this.storage.setItem(SAVE_STORAGE_KEY, raw);
      this.previous = raw;
      this.error = '';
    } catch {
      this.error = '存档写入失败，已保留上次进度。请检查磁盘空间。';
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('save-status'));
  }

  get state(): SaveData {
    return this.data;
  }

  getUpgradeLevel(id: UpgradeId): number {
    return this.data.upgrades[id] ?? 0;
  }

  buyUpgrade(id: UpgradeId): boolean {
    const def = TEMPLE_UPGRADES[id];
    const current = this.getUpgradeLevel(id);
    if (current >= def.maxLevel) return false;
    const cost = getUpgradeCost(def, current);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.upgrades[id] = current + 1;
    this.persist();
    return true;
  }

  refundAllUpgrades(): number {
    let refunded = 0;
    for (const [key, level] of Object.entries(this.data.upgrades)) {
      const def = TEMPLE_UPGRADES[key as UpgradeId];
      if (!def || !level) continue;
      for (let lv = 0; lv < level; lv++) {
        refunded += getUpgradeCost(def, lv);
      }
    }
    this.data.upgrades = {};
    this.data.coins += refunded;
    this.persist();
    return refunded;
  }

  recordWeaponDiscovered(id: WeaponId): void {
    if (!this.data.discoveredWeapons.includes(id)) {
      this.data.discoveredWeapons.push(id);
    }
  }

  recordPassiveDiscovered(id: PassiveId): void {
    if (!this.data.discoveredPassives.includes(id)) {
      this.data.discoveredPassives.push(id);
    }
  }

  recordEvolution(id: EvolvedWeaponId): CharacterId[] {
    const newlyUnlocked: CharacterId[] = [];
    if (!this.data.unlockedEvolutions.includes(id)) {
      this.data.unlockedEvolutions.push(id);
    }
    this.recordWeaponDiscovered(id);
    if (!this.data.unlockedCharacters.includes('liu_popo')) {
      this.data.unlockedCharacters.push('liu_popo');
      newlyUnlocked.push('liu_popo');
    }
    this.persist();
    return newlyUnlocked;
  }

  recordRunEnd(params: {
    coinsEarned: number;
    killsByEnemy: Partial<Record<EnemyId, number>>;
    survivalSec: number;
    victory: boolean;
  }): { newlyUnlockedCharacters: CharacterId[] } {
    this.data.coins += Math.max(0, Math.floor(params.coinsEarned));
    let runKills = 0;
    for (const [enemyId, count] of Object.entries(params.killsByEnemy)) {
      if (!count) continue;
      runKills += count;
      const eid = enemyId as EnemyId;
      this.data.bestiaryKills[eid] = (this.data.bestiaryKills[eid] ?? 0) + count;
    }
    this.data.totalKills += runKills;
    if (params.survivalSec > this.data.bestSurvivalSec) {
      this.data.bestSurvivalSec = params.survivalSec;
    }
    if (params.victory) {
      this.data.victories += 1;
      if ((params.killsByEnemy.boss_drought_demon ?? 0) > 0) this.data.sealedVictories++;
    }

    const newlyUnlockedCharacters: CharacterId[] = [];
    if (this.data.totalKills >= 500 && !this.data.unlockedCharacters.includes('chen_asi')) {
      this.data.unlockedCharacters.push('chen_asi');
      newlyUnlockedCharacters.push('chen_asi');
    }
    if (this.data.bestSurvivalSec >= 480 && !this.data.unlockedCharacters.includes('zhuge_qing')) {
      this.data.unlockedCharacters.push('zhuge_qing');
      newlyUnlockedCharacters.push('zhuge_qing');
    }
    if (this.data.unlockedEvolutions.length > 0 && !this.data.unlockedCharacters.includes('liu_popo')) {
      this.data.unlockedCharacters.push('liu_popo');
      newlyUnlockedCharacters.push('liu_popo');
    }

    this.persist();
    return { newlyUnlockedCharacters };
  }

  setAutoEnhance(enabled: boolean) {
    this.data.settings.autoEnhance = enabled;
    this.persist();
  }

  updateAudioSettings(partial: Partial<SaveData['settings']>): void {
    this.data.settings = {
      ...this.data.settings,
      ...partial,
    };
    this.persist();
  }
}
