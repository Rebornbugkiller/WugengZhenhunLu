import type { ElementType } from './wuxing';
import type { BaseWeaponId } from './weapons';

export type PassiveId =
  | 'cinnabar'
  | 'seal'
  | 'incense'
  | 'compass'
  | 'sandals'
  | 'coins'
  | 'gourd'
  | 'jade';

export interface PassiveStatMods {
  damagePct?: number;
  cooldownPct?: number;
  durationPct?: number;
  areaPct?: number;
  moveSpeedPct?: number;
  amountPerLevel?: number;
  regenPerSec?: number;
  maxHpFlat?: number;
  armor?: number;
  coinGainPct?: number;
}

export interface PassiveDef {
  id: PassiveId;
  name: string;
  element: ElementType;
  iconKey: string;
  maxLevel: number;
  evolvesWeapon: BaseWeaponId;
  lore: string;
  levelDesc: string;
  modsPerLevel: PassiveStatMods;
}

export const PASSIVES: Record<PassiveId, PassiveDef> = {
  cinnabar: {
    id: 'cinnabar',
    name: '百年朱砂',
    element: 'fire',
    iconKey: 'icon_cinnabar',
    maxLevel: 5,
    evolvesWeapon: 'peach_sword',
    lore: '辰州古矿极品阳砂，辟百邪、壮剑威。',
    levelDesc: '所有法器的伤害提高 10%',
    modsPerLevel: { damagePct: 0.1 },
  },
  seal: {
    id: 'seal',
    name: '天师法印',
    element: 'metal',
    iconKey: 'icon_seal',
    maxLevel: 5,
    evolvesWeapon: 'fire_talisman',
    lore: '阳平治都功印拓本，号令雷霆，急急如律令。',
    levelDesc: '法器两次出手的间隔缩短 7%',
    modsPerLevel: { cooldownPct: 0.07 },
  },
  incense: {
    id: 'incense',
    name: '犀角灵香',
    element: 'wood',
    iconKey: 'icon_incense',
    maxLevel: 5,
    evolvesWeapon: 'soul_bell',
    lore: '奇楠沉木混犀角粉所制，青烟凝而不散，通达幽冥。',
    levelDesc: '火圈、墨线等持续时间延长 16%',
    modsPerLevel: { durationPct: 0.16 },
  },
  compass: {
    id: 'compass',
    name: '乾坤罗盘',
    element: 'earth',
    iconKey: 'icon_compass',
    maxLevel: 5,
    evolvesWeapon: 'bagua_mirror',
    lore: '天池定针，二十四山分金定穴，法威扩及四方。',
    levelDesc: '法器的攻击范围扩大 12%',
    modsPerLevel: { areaPct: 0.12 },
  },
  sandals: {
    id: 'sandals',
    name: '神行草鞋',
    element: 'water',
    iconKey: 'icon_sandals',
    maxLevel: 5,
    evolvesWeapon: 'ink_line',
    lore: '戴宗甲马符绑缚芒鞋，夜走荒山如履平地。',
    levelDesc: '移动速度提高 10%，更容易躲开怪',
    modsPerLevel: { moveSpeedPct: 0.1 },
  },
  coins: {
    id: 'coins',
    name: '招财五帝钱',
    element: 'metal',
    iconKey: 'icon_coins',
    maxLevel: 2,
    evolvesWeapon: 'coin_sword',
    lore: '顺治至嘉庆五朝盛世铜钱，既旺财运亦化煞气。',
    levelDesc: '飞剑、火符等多射 1 发，捡钱多 15%',
    modsPerLevel: { amountPerLevel: 1, coinGainPct: 0.15 },
  },
  gourd: {
    id: 'gourd',
    name: '净水葫芦',
    element: 'water',
    iconKey: 'icon_gourd',
    maxLevel: 5,
    evolvesWeapon: 'rice_jar',
    lore: '盛满无根天水与杨枝甘露，涤荡尸毒、固本培元。',
    levelDesc: '每秒自动回复 0.6 点血',
    modsPerLevel: { regenPerSec: 0.6 },
  },
  jade: {
    id: 'jade',
    name: '辟邪古玉',
    element: 'earth',
    iconKey: 'icon_jade',
    maxLevel: 5,
    evolvesWeapon: 'soul_chain',
    lore: '温润和田古玉蝉，贴身佩戴可挡阴煞鬼爪。',
    levelDesc: '血量上限 +18，护甲 +1',
    modsPerLevel: { maxHpFlat: 18, armor: 1 },
  },
};

export const PASSIVE_LIST: PassiveDef[] = Object.values(PASSIVES);
