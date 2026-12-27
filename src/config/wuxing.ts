export type ElementType = 'metal' | 'wood' | 'water' | 'fire' | 'earth';

export const ELEMENT_ORDER: ElementType[] = ['wood', 'fire', 'earth', 'metal', 'water'];

export const ELEMENT_META: Record<
  ElementType,
  { name: string; short: string; color: string; hex: number; cssClass: string }
> = {
  metal: {
    name: '金',
    short: '金',
    color: '#f0d068',
    hex: 0xf0d068,
    cssClass: 'el-metal',
  },
  wood: {
    name: '木',
    short: '木',
    color: '#54d169',
    hex: 0x54d169,
    cssClass: 'el-wood',
  },
  water: {
    name: '水',
    short: '水',
    color: '#4ab3ff',
    hex: 0x4ab3ff,
    cssClass: 'el-water',
  },
  fire: {
    name: '火',
    short: '火',
    color: '#ff5c47',
    hex: 0xff5c47,
    cssClass: 'el-fire',
  },
  earth: {
    name: '土',
    short: '土',
    color: '#d49b54',
    hex: 0xd49b54,
    cssClass: 'el-earth',
  },
};

export type SynergyId =
  | 'wood_fire'
  | 'fire_earth'
  | 'earth_metal'
  | 'metal_water'
  | 'water_wood'
  | 'five_elements'
  | `focus_${ElementType}`;

export interface SynergyBonuses {
  damagePct: number;
  areaPct: number;
  cooldownPct: number;
  armor: number;
  knockbackPct: number;
  pierce: number;
  critChance: number;
  slowPct: number;
  burnDpsRatio: number;
  pickupPct: number;
  regenPerSec: number;
  xpGainPct: number;
  taijiPulse: boolean;
}

export interface SynergyDef {
  id: SynergyId;
  name: string;
  formulaLabel: string;
  requiredElements: ElementType[];
  description: string;
  bonuses: Partial<SynergyBonuses>;
}

export const WUXING_SYNERGIES: SynergyDef[] = [
  {
    id: 'wood_fire',
    name: '薪火相传',
    formulaLabel: '木生火',
    requiredElements: ['wood', 'fire'],
    description: '攻击范围 +20%，附带每秒 25% 的灼烧伤害',
    bonuses: {
      areaPct: 0.2,
      burnDpsRatio: 0.25,
    },
  },
  {
    id: 'fire_earth',
    name: '阳炎镇煞',
    formulaLabel: '火生土',
    requiredElements: ['fire', 'earth'],
    description: '护甲 +3，击退力 +30%，伤害 +12%',
    bonuses: {
      armor: 3,
      knockbackPct: 0.3,
      damagePct: 0.12,
    },
  },
  {
    id: 'earth_metal',
    name: '金石穿云',
    formulaLabel: '土生金',
    requiredElements: ['earth', 'metal'],
    description: '飞剑、火符多穿 2 只怪，暴击率 +14%',
    bonuses: {
      pierce: 2,
      critChance: 0.14,
    },
  },
  {
    id: 'metal_water',
    name: '寒铁流霜',
    formulaLabel: '金生水',
    requiredElements: ['metal', 'water'],
    description: '出手间隔缩短 12%，命中让怪减速 24%',
    bonuses: {
      cooldownPct: 0.12,
      slowPct: 0.24,
    },
  },
  {
    id: 'water_wood',
    name: '灵泉滋荣',
    formulaLabel: '水生木',
    requiredElements: ['water', 'wood'],
    description: '吸魂范围 +35%，每秒回 0.8 点血，经验 +15%',
    bonuses: {
      pickupPct: 0.35,
      regenPerSec: 0.8,
      xpGainPct: 0.15,
    },
  },
  {
    id: 'five_elements',
    name: '五气朝元',
    formulaLabel: '金木水火土齐聚',
    requiredElements: ['metal', 'wood', 'water', 'fire', 'earth'],
    description: '伤害 +32%，每 8 秒震伤并推开周围的怪',
    bonuses: {
      damagePct: 0.32,
      taijiPulse: true,
    },
  },
];

export const FOCUS_REQUIRED = 3;

function focusDef(
  element: ElementType,
  name: string,
  description: string,
  bonuses: Partial<SynergyBonuses>,
): SynergyDef {
  return {
    id: `focus_${element}`,
    name,
    formulaLabel: `${ELEMENT_META[element].name}行专精`,
    requiredElements: [element],
    description,
    bonuses,
  };
}

/** Choose exactly one school in place of the five-element pulse. Pair bonuses persist. */
export const FOCUS: Record<ElementType, SynergyDef> = {
  metal: focusDef('metal', '百炼成锋', '暴击率 +26%，飞剑、火符多穿 4 只怪', {
    critChance: 0.26,
    pierce: 4,
  }),
  wood: focusDef('wood', '枯木逢春', '每秒回 1.6 点血，吸魂范围 +45%，伤害 +18%', {
    regenPerSec: 1.6,
    pickupPct: 0.45,
    damagePct: 0.18,
  }),
  fire: focusDef('fire', '星火燎原', '每秒附加 45% 灼烧伤害，火会传给附近的怪', {
    burnDpsRatio: 0.45,
  }),
  water: focusDef('water', '寒潭凝霜', '出手间隔缩短 18%，命中的怪减速 46%', {
    cooldownPct: 0.18,
    slowPct: 0.46,
  }),
  earth: focusDef('earth', '山岳镇形', '护甲 +4，攻击范围 +35%，伤害 +18%', {
    armor: 4,
    areaPct: 0.35,
    damagePct: 0.18,
  }),
};
