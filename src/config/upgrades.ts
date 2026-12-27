export type UpgradeId =
  | 'vitality'
  | 'might'
  | 'armor'
  | 'regen'
  | 'agility'
  | 'magnet'
  | 'haste'
  | 'area'
  | 'amount'
  | 'reroll';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
}

export const TEMPLE_UPGRADES: Record<UpgradeId, UpgradeDef> = {
  vitality: {
    id: 'vitality',
    name: '吐纳养气',
    desc: '每级初始最大气血 +15',
    maxLevel: 5,
    baseCost: 40,
    costStep: 35,
  },
  might: {
    id: 'might',
    name: '朱砂开光',
    desc: '每级所有法器伤害 +6%',
    maxLevel: 5,
    baseCost: 50,
    costStep: 45,
  },
  armor: {
    id: 'armor',
    name: '护体金光',
    desc: '每级受到的鬼怪伤害减免 +1',
    maxLevel: 3,
    baseCost: 80,
    costStep: 90,
  },
  regen: {
    id: 'regen',
    name: '生生造化',
    desc: '每级每秒恢复 +0.35 生命值',
    maxLevel: 4,
    baseCost: 55,
    costStep: 50,
  },
  agility: {
    id: 'agility',
    name: '神行禹步',
    desc: '每级角色移动速度 +5%',
    maxLevel: 4,
    baseCost: 45,
    costStep: 40,
  },
  magnet: {
    id: 'magnet',
    name: '招魂纳气',
    desc: '每级阴魂拾取范围 +16%',
    maxLevel: 4,
    baseCost: 35,
    costStep: 30,
  },
  haste: {
    id: 'haste',
    name: '急急律令',
    desc: '每级法器施展冷却 -4%',
    maxLevel: 4,
    baseCost: 75,
    costStep: 65,
  },
  area: {
    id: 'area',
    name: '浩然乾坤',
    desc: '每级法器与阵法范围 +7%',
    maxLevel: 4,
    baseCost: 60,
    costStep: 55,
  },
  amount: {
    id: 'amount',
    name: '分身化影',
    desc: '所有投射法器数量永久 +1',
    maxLevel: 1,
    baseCost: 320,
    costStep: 320,
  },
  reroll: {
    id: 'reroll',
    name: '改命灵符',
    desc: '每级单局可重掷升级选项次数 +1',
    maxLevel: 4,
    baseCost: 50,
    costStep: 50,
  },
};

export const UPGRADE_LIST: UpgradeDef[] = Object.values(TEMPLE_UPGRADES);

export function getUpgradeCost(def: UpgradeDef, currentLevel: number): number {
  return def.baseCost + currentLevel * def.costStep;
}
