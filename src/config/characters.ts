import type { BaseWeaponId } from './weapons';

export type CharacterId =
  'lin_jiu' | 'chen_asi' | 'zhuge_qing' | 'liu_popo' | 'sword_immortal' | 'talisman_master';

export const STARTING_CHARACTERS = [
  'lin_jiu',
  'sword_immortal',
  'talisman_master',
] as const satisfies readonly CharacterId[];

export interface CharacterDef {
  id: CharacterId;
  name: string;
  title: string;
  spriteKey: string;
  startingWeapon: BaseWeaponId;
  traitName: string;
  traitDesc: string;
  unlockDesc: string;
  baseStats: {
    maxHp: number;
    moveSpeed: number;
    pickupRadius: number;
    damagePct: number;
    cooldownPct: number;
    areaPct: number;
    durationPct: number;
    bonusAmount: number;
    luck: number;
    xpGainPct: number;
    landmarkRateBonus: number;
  };
  damagePerFiveLevels?: number;
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  lin_jiu: {
    id: 'lin_jiu',
    name: '林九',
    title: '茅山一眉道长',
    spriteKey: 'hero_lin_jiu',
    startingWeapon: 'peach_sword',
    traitName: '正气凛然',
    traitDesc: '血量较高，出手间隔缩短 10%。每升 5 级，所有法器伤害提高 6%。',
    unlockDesc: '初始可用',
    baseStats: {
      maxHp: 130,
      moveSpeed: 148,
      pickupRadius: 90,
      damagePct: 0,
      cooldownPct: 0.1,
      areaPct: 0,
      durationPct: 0,
      bonusAmount: 0,
      luck: 0,
      xpGainPct: 0,
      landmarkRateBonus: 0,
    },
    damagePerFiveLevels: 0.06,
  },
  chen_asi: {
    id: 'chen_asi',
    name: '陈阿四',
    title: '湘西赶尸匠',
    spriteKey: 'hero_chen_asi',
    startingWeapon: 'soul_bell',
    traitName: '借阴行路',
    traitDesc: '拾魂范围增加 45%，移速与击杀所得经验增加 15%。',
    unlockDesc: '累计斩鬼 500 只后解锁',
    baseStats: {
      maxHp: 105,
      moveSpeed: 170,
      pickupRadius: 105,
      damagePct: 0,
      cooldownPct: 0,
      areaPct: 0,
      durationPct: 0,
      bonusAmount: 0,
      luck: 0.1,
      xpGainPct: 0.15,
      landmarkRateBonus: 0,
    },
  },
  zhuge_qing: {
    id: 'zhuge_qing',
    name: '诸葛青',
    title: '阴阳风水师',
    spriteKey: 'hero_zhuge_qing',
    startingWeapon: 'bagua_mirror',
    traitName: '寻龙点穴',
    traitDesc: '攻击范围增加 22%，福缘增加 30%，土地庙与镇魔碑出现加快 25%。',
    unlockDesc: '单局存活进入三更（满 08:00）解锁',
    baseStats: {
      maxHp: 100,
      moveSpeed: 146,
      pickupRadius: 80,
      damagePct: 0.05,
      cooldownPct: 0,
      areaPct: 0.22,
      durationPct: 0,
      bonusAmount: 0,
      luck: 0.3,
      xpGainPct: 0,
      landmarkRateBonus: 0.25,
    },
  },
  liu_popo: {
    id: 'liu_popo',
    name: '柳婆婆',
    title: '冥器扎纸匠',
    spriteKey: 'hero_liu_popo',
    startingWeapon: 'ink_line',
    traitName: '点睛通灵',
    traitDesc: '投射物数量增加 1，持续时间延长 25%。初始气血仅有 90。',
    unlockDesc: '开宝箱完成首次法器进阶后解锁',
    baseStats: {
      maxHp: 90,
      moveSpeed: 144,
      pickupRadius: 78,
      damagePct: 0,
      cooldownPct: 0,
      areaPct: 0,
      durationPct: 0.25,
      bonusAmount: 1,
      luck: 0.15,
      xpGainPct: 0,
      landmarkRateBonus: 0,
    },
  },
  sword_immortal: {
    id: 'sword_immortal',
    name: '沈惊鸿',
    title: '御剑剑仙',
    spriteKey: 'hero_sword_immortal',
    startingWeapon: 'coin_sword',
    traitName: '万剑归宗',
    traitDesc: '剑雨穿透成排邪祟。剑意蓄满，自动施展万剑归宗。炼化铜钱剑后仍可御剑。',
    unlockDesc: '初始可用',
    baseStats: {
      maxHp: 96,
      moveSpeed: 162,
      pickupRadius: 104,
      damagePct: 0,
      cooldownPct: 0.05,
      areaPct: 0,
      durationPct: 0,
      bonusAmount: 0,
      luck: 0,
      xpGainPct: 0,
      landmarkRateBonus: 0,
    },
  },
  talisman_master: {
    id: 'talisman_master',
    name: '陆绛雪',
    title: '符箓天师',
    spriteKey: 'hero_talisman_master',
    startingWeapon: 'fire_talisman',
    traitName: '万符天火',
    traitDesc: '灵符追踪敌人，接连爆开。符力蓄满，自动施展万符天火。炼化阳火符后依然有效。',
    unlockDesc: '初始可用',
    baseStats: {
      maxHp: 100,
      moveSpeed: 150,
      pickupRadius: 98,
      damagePct: 0,
      cooldownPct: 0,
      areaPct: 0.12,
      durationPct: 0,
      bonusAmount: 0,
      luck: 0,
      xpGainPct: 0,
      landmarkRateBonus: 0,
    },
  },
};

export const CHARACTER_LIST: CharacterDef[] = Object.values(CHARACTERS);
