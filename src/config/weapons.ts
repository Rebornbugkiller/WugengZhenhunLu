import type { ElementType } from './wuxing';
import type { PassiveId } from './passives';

export type BaseWeaponId =
  | 'peach_sword'
  | 'fire_talisman'
  | 'soul_bell'
  | 'bagua_mirror'
  | 'ink_line'
  | 'coin_sword'
  | 'rice_jar'
  | 'soul_chain';

export type EvolvedWeaponId =
  | 'crimson_sword'
  | 'thunder_law'
  | 'nine_palace_bell'
  | 'heaven_mirror'
  | 'sky_net'
  | 'myriad_coin_sword'
  | 'samadhi_lotus'
  | 'reaper_chain'
  | 'sword_rain'
  | 'ember_seal'
  | 'echo_bell'
  | 'solar_mirror'
  | 'fuse_wire'
  | 'returning_coins'
  | 'hearth_ward'
  | 'vortex_chain';

export type WeaponId = BaseWeaponId | EvolvedWeaponId;

export interface WeaponLevelStats {
  damage: number;
  cooldown: number;
  area: number;
  count: number;
  duration: number;
  pierce: number;
  speed: number;
  knockback: number;
  description: string;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  element: ElementType;
  iconKey: string;
  isEvolved: boolean;
  evolvesFrom?: BaseWeaponId;
  requiredPassive?: PassiveId;
  evolvesTo?: EvolvedWeaponId;
  alternate?: EvolvedWeaponId;
  lore: string;
  levels: WeaponLevelStats[];
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  peach_sword: {
    id: 'peach_sword',
    name: '桃木辟邪剑',
    element: 'wood',
    iconKey: 'icon_peach_sword',
    isEvolved: false,
    requiredPassive: 'cinnabar',
    alternate: 'sword_rain',
    evolvesTo: 'crimson_sword',
    lore: '取百年向阳老桃木削制，朝行进方向斩出浩然剑气。',
    levels: [
      { damage: 24, cooldown: 1.02, area: 1.08, count: 1, duration: 0.26, pierce: 99, speed: 0, knockback: 24, description: '向前挥剑，一次砍退一片怪' },
      { damage: 30, cooldown: 0.98, area: 1.18, count: 1, duration: 0.26, pierce: 99, speed: 0, knockback: 26, description: '挥剑能砍得更远，每剑伤害 +6' },
      { damage: 30, cooldown: 1.15, area: 1.15, count: 2, duration: 0.25, pierce: 99, speed: 0, knockback: 26, description: '前后同时挥剑，出手比之前稍慢' },
      { damage: 38, cooldown: 1.08, area: 1.3, count: 2, duration: 0.25, pierce: 99, speed: 0, knockback: 28, description: '每剑伤害 +8，能把怪推得更远' },
      { damage: 45, cooldown: 0.98, area: 1.35, count: 2, duration: 0.25, pierce: 99, speed: 0, knockback: 30, description: '挥剑更快，每剑伤害 +7' },
      { damage: 48, cooldown: 0.95, area: 1.45, count: 3, duration: 0.28, pierce: 99, speed: 0, knockback: 32, description: '侧面多砍一剑，每剑伤害 +3' },
      { damage: 60, cooldown: 0.88, area: 1.55, count: 3, duration: 0.28, pierce: 99, speed: 0, knockback: 34, description: '三面都能砍得更远，每剑伤害 +12' },
      { damage: 74, cooldown: 0.82, area: 1.7, count: 3, duration: 0.3, pierce: 99, speed: 0, knockback: 38, description: '每剑伤害 +14，挥得更快、砍得更远' },
    ],
  },
  crimson_sword: {
    id: 'crimson_sword',
    name: '赤霄天师剑',
    element: 'wood',
    iconKey: 'icon_crimson_sword',
    isEvolved: true,
    evolvesFrom: 'peach_sword',
    requiredPassive: 'cinnabar',
    lore: '百年朱砂浸染剑身，化作赤霄离火剑芒，斩鬼摄魄反哺生机。',
    levels: [
      { damage: 118, cooldown: 0.68, area: 2.15, count: 4, duration: 0.36, pierce: 999, speed: 340, knockback: 46, description: '四面挥剑，命中有 15% 几率回 1 点血' },
    ],
  },

  fire_talisman: {
    id: 'fire_talisman',
    name: '镇尸阳火符',
    element: 'fire',
    iconKey: 'icon_fire_talisman',
    isEvolved: false,
    requiredPassive: 'seal',
    alternate: 'ember_seal',
    evolvesTo: 'thunder_law',
    lore: '黄纸朱砂敕令阳火，自动索敌飞射最近邪祟并炸裂。',
    levels: [
      { damage: 18, cooldown: 1.05, area: 1.0, count: 1, duration: 1.6, pierce: 1, speed: 420, knockback: 12, description: '火符追着最近的怪飞，击中后炸开' },
      { damage: 21, cooldown: 0.98, area: 1.05, count: 2, duration: 1.6, pierce: 1, speed: 440, knockback: 12, description: '多发 1 张火符，优先分头追怪' },
      { damage: 27, cooldown: 0.92, area: 1.15, count: 2, duration: 1.6, pierce: 1, speed: 450, knockback: 14, description: '火符炸得更广，每张伤害 +6' },
      { damage: 30, cooldown: 0.86, area: 1.15, count: 3, duration: 1.6, pierce: 1, speed: 460, knockback: 14, description: '每次多发 1 张火符，每张伤害 +3' },
      { damage: 36, cooldown: 0.8, area: 1.25, count: 3, duration: 1.7, pierce: 2, speed: 480, knockback: 16, description: '每张符能多打 1 只怪，再炸一次' },
      { damage: 40, cooldown: 0.75, area: 1.3, count: 4, duration: 1.7, pierce: 2, speed: 500, knockback: 16, description: '每次多发 1 张火符，飞得更快' },
      { damage: 48, cooldown: 0.7, area: 1.4, count: 4, duration: 1.7, pierce: 2, speed: 520, knockback: 18, description: '每张火符伤害 +8，发得更快' },
      { damage: 56, cooldown: 0.62, area: 1.5, count: 5, duration: 1.8, pierce: 2, speed: 540, knockback: 20, description: '每次多发 1 张火符，每张伤害 +8' },
    ],
  },
  thunder_law: {
    id: 'thunder_law',
    name: '五雷天心正法',
    element: 'fire',
    iconKey: 'icon_thunder_law',
    isEvolved: true,
    evolvesFrom: 'fire_talisman',
    requiredPassive: 'seal',
    lore: '天师宝印引九天紫霄神雷入符，符到雷落，万邪俱灭。',
    levels: [
      { damage: 98, cooldown: 0.56, area: 1.85, count: 7, duration: 1.8, pierce: 3, speed: 620, knockback: 24, description: '闪电在怪群中连跳，每次都炸伤周围的怪' },
    ],
  },

  soul_bell: {
    id: 'soul_bell',
    name: '引魂三清铃',
    element: 'metal',
    iconKey: 'icon_soul_bell',
    isEvolved: false,
    requiredPassive: 'incense',
    alternate: 'echo_bell',
    evolvesTo: 'nine_palace_bell',
    lore: '黄铜三清法铃化作护身金音法球环绕旋转，震退近身僵尸。',
    levels: [
      { damage: 14, cooldown: 3.6, area: 1.0, count: 2, duration: 2.3, pierce: 999, speed: 2.9, knockback: 26, description: '2 个铜铃绕着你转，撞开靠近的怪' },
      { damage: 17, cooldown: 3.5, area: 1.12, count: 3, duration: 2.5, pierce: 999, speed: 3.1, knockback: 28, description: '多 1 个铜铃，能撞到更远的怪' },
      { damage: 22, cooldown: 3.4, area: 1.15, count: 3, duration: 2.8, pierce: 999, speed: 3.3, knockback: 30, description: '铜铃多转 0.3 秒，每次撞击伤害 +5' },
      { damage: 25, cooldown: 3.3, area: 1.25, count: 4, duration: 3.0, pierce: 999, speed: 3.5, knockback: 32, description: '多 1 个铜铃，转得更快' },
      { damage: 32, cooldown: 3.2, area: 1.32, count: 4, duration: 3.3, pierce: 999, speed: 3.8, knockback: 35, description: '铜铃持续护身，每次撞击伤害 +7' },
      { damage: 35, cooldown: 3.1, area: 1.4, count: 5, duration: 3.5, pierce: 999, speed: 4.0, knockback: 38, description: '多 1 个铜铃，每次撞击伤害 +3' },
      { damage: 43, cooldown: 3.0, area: 1.48, count: 5, duration: 3.7, pierce: 999, speed: 4.3, knockback: 40, description: '铜铃转得更快，每次撞击伤害 +8' },
      { damage: 50, cooldown: 2.9, area: 1.55, count: 6, duration: 3.9, pierce: 999, speed: 4.6, knockback: 44, description: '多 1 个铜铃，每次撞击伤害 +7' },
    ],
  },
  nine_palace_bell: {
    id: 'nine_palace_bell',
    name: '九宫镇魂铃阵',
    element: 'metal',
    iconKey: 'icon_nine_palace_bell',
    isEvolved: true,
    evolvesFrom: 'soul_bell',
    requiredPassive: 'incense',
    lore: '灵香凝结九宫八卦音障，内外双环金铃永续飞旋，万鬼莫近。',
    levels: [
      { damage: 68, cooldown: 1.5, area: 1.75, count: 8, duration: 999, pierce: 999, speed: 5.4, knockback: 52, description: '两圈铜铃反向转动，不停撞开靠近的怪' },
    ],
  },

  bagua_mirror: {
    id: 'bagua_mirror',
    name: '八卦照妖镜',
    element: 'earth',
    iconKey: 'icon_bagua_mirror',
    isEvolved: false,
    requiredPassive: 'compass',
    alternate: 'solar_mirror',
    evolvesTo: 'heaven_mirror',
    lore: '古铜凸面八卦镜折射天罡金光，照射扇形区域使妖鬼迟缓显形。',
    levels: [
      { damage: 24, cooldown: 1.42, area: 1.0, count: 1, duration: 0.45, pierce: 999, speed: 0, knockback: 16, description: '照向怪多的地方，让照到的怪减速 25%' },
      { damage: 30, cooldown: 1.4, area: 1.18, count: 1, duration: 0.5, pierce: 999, speed: 0, knockback: 18, description: '镜光照得更远，每次伤害 +6' },
      { damage: 34, cooldown: 1.38, area: 1.25, count: 2, duration: 0.5, pierce: 999, speed: 0, knockback: 20, description: '镜光从 1 道变 2 道，每次伤害 +4' },
      { damage: 44, cooldown: 1.34, area: 1.35, count: 2, duration: 0.55, pierce: 999, speed: 0, knockback: 22, description: '镜光伤害 +10，照得更频繁' },
      { damage: 52, cooldown: 1.32, area: 1.5, count: 2, duration: 0.6, pierce: 999, speed: 0, knockback: 24, description: '镜光照得更远，每次伤害 +8' },
      { damage: 56, cooldown: 1.29, area: 1.55, count: 3, duration: 0.6, pierce: 999, speed: 0, knockback: 26, description: '同时照向 3 个方向，每次伤害 +4' },
      { damage: 68, cooldown: 1.24, area: 1.7, count: 3, duration: 0.65, pierce: 999, speed: 0, knockback: 28, description: '镜光伤害 +12，照得更远、更久' },
      { damage: 82, cooldown: 1.18, area: 1.85, count: 4, duration: 0.7, pierce: 999, speed: 0, knockback: 32, description: '同时照向 4 个方向，每次伤害 +14' },
    ],
  },
  heaven_mirror: {
    id: 'heaven_mirror',
    name: '昊天乾坤镜',
    element: 'earth',
    iconKey: 'icon_heaven_mirror',
    isEvolved: true,
    evolvesFrom: 'bagua_mirror',
    requiredPassive: 'compass',
    lore: '罗盘定乾坤，神镜悬顶化作四道十字轮转金光柱横扫荒野。',
    levels: [
      { damage: 95, cooldown: 0.85, area: 2.3, count: 4, duration: 0.8, pierce: 999, speed: 2.2, knockback: 36, description: '4 道镜光绕你不停旋转，扫伤四周的怪' },
    ],
  },

  ink_line: {
    id: 'ink_line',
    name: '鲁班墨斗线',
    element: 'wood',
    iconKey: 'icon_ink_line',
    isEvolved: false,
    requiredPassive: 'sandals',
    alternate: 'fuse_wire',
    evolvesTo: 'sky_net',
    lore: '浸泡公鸡血与黑墨的鲁班弹线，在地面张开缚鬼朱墨丝网。',
    levels: [
      { damage: 19, cooldown: 1.7, area: 1.0, count: 1, duration: 2.6, pierce: 999, speed: 0, knockback: 6, description: '脚下拉起墨线，踩线的怪持续掉血并减速' },
      { damage: 22, cooldown: 1.66, area: 1.15, count: 2, duration: 2.8, pierce: 999, speed: 0, knockback: 6, description: '多铺 1 条墨线，每次伤害 +3' },
      { damage: 24, cooldown: 1.63, area: 1.25, count: 2, duration: 3.1, pierce: 999, speed: 0, knockback: 8, description: '墨线多留 0.3 秒，每次伤害 +2' },
      { damage: 27, cooldown: 1.59, area: 1.35, count: 3, duration: 3.3, pierce: 999, speed: 0, knockback: 8, description: '多铺 1 条墨线，每条都更长' },
      { damage: 34, cooldown: 1.56, area: 1.45, count: 3, duration: 3.6, pierce: 999, speed: 0, knockback: 10, description: '墨线每次伤害 +7，铺得更快' },
      { damage: 38, cooldown: 1.51, area: 1.55, count: 4, duration: 3.9, pierce: 999, speed: 0, knockback: 10, description: '多铺 1 条墨线，每次伤害 +4' },
      { damage: 46, cooldown: 1.46, area: 1.68, count: 4, duration: 4.2, pierce: 999, speed: 0, knockback: 12, description: '墨线拉得更长，每次伤害 +8' },
      { damage: 55, cooldown: 1.36, area: 1.8, count: 5, duration: 4.5, pierce: 999, speed: 0, knockback: 14, description: '多铺 1 条墨线，每次伤害 +9' },
    ],
  },
  sky_net: {
    id: 'sky_net',
    name: '天罗地网阵',
    element: 'wood',
    iconKey: 'icon_sky_net',
    isEvolved: true,
    evolvesFrom: 'ink_line',
    requiredPassive: 'sandals',
    lore: '步步生阵，足迹所至朱墨交织成巨型八卦天罗杀阵，困杀百鬼。',
    levels: [
      { damage: 78, cooldown: 1.9, area: 2.2, count: 6, duration: 5.0, pierce: 999, speed: 0, knockback: 18, description: '脚下铺一张大网，网里的怪持续掉血并减速 65%' },
    ],
  },

  coin_sword: {
    id: 'coin_sword',
    name: '子母铜钱剑',
    element: 'metal',
    iconKey: 'icon_coin_sword',
    isEvolved: false,
    requiredPassive: 'coins',
    alternate: 'returning_coins',
    evolvesTo: 'myriad_coin_sword',
    lore: '百枚古铜钱以红绳编扎成剑，破空飞射洞穿整列阴魂。',
    levels: [
      { damage: 26, cooldown: 1.35, area: 1.0, count: 1, duration: 2.0, pierce: 4, speed: 470, knockback: 18, description: '瞄准最近的怪射出飞剑，一剑能打 4 只怪' },
      { damage: 30, cooldown: 1.3, area: 1.05, count: 2, duration: 2.0, pierce: 4, speed: 490, knockback: 18, description: '多射 1 把飞剑，向两侧散开' },
      { damage: 38, cooldown: 1.22, area: 1.12, count: 2, duration: 2.1, pierce: 6, speed: 510, knockback: 20, description: '每剑能多打 2 只怪，伤害 +8' },
      { damage: 42, cooldown: 1.16, area: 1.15, count: 3, duration: 2.1, pierce: 6, speed: 530, knockback: 20, description: '每次多射 1 把飞剑，出手更快' },
      { damage: 52, cooldown: 1.08, area: 1.22, count: 3, duration: 2.2, pierce: 8, speed: 550, knockback: 22, description: '每剑能多打 2 只怪，伤害 +10' },
      { damage: 56, cooldown: 1.02, area: 1.25, count: 4, duration: 2.2, pierce: 8, speed: 570, knockback: 22, description: '每次多射 1 把飞剑，每剑伤害 +4' },
      { damage: 68, cooldown: 0.95, area: 1.32, count: 4, duration: 2.3, pierce: 10, speed: 590, knockback: 24, description: '每剑能多打 2 只怪，伤害 +12' },
      { damage: 80, cooldown: 0.88, area: 1.4, count: 5, duration: 2.4, pierce: 12, speed: 620, knockback: 26, description: '每次多射 1 把飞剑，每剑伤害 +12' },
    ],
  },
  myriad_coin_sword: {
    id: 'myriad_coin_sword',
    name: '八方金钱剑',
    element: 'metal',
    iconKey: 'icon_myriad_coin_sword',
    isEvolved: true,
    evolvesFrom: 'coin_sword',
    requiredPassive: 'coins',
    lore: '五帝皇气化金剑，八方散射，斩鬼亦生财。',
    levels: [
      { damage: 105, cooldown: 0.6, area: 1.6, count: 8, duration: 2.5, pierce: 16, speed: 700, knockback: 28, description: '向四周射出穿透飞剑，杀怪更容易掉铜钱' },
    ],
  },

  rice_jar: {
    id: 'rice_jar',
    name: '糯米阳火坛',
    element: 'fire',
    iconKey: 'icon_rice_jar',
    isEvolved: false,
    requiredPassive: 'gourd',
    alternate: 'hearth_ward',
    evolvesTo: 'samadhi_lotus',
    lore: '盛满生糯米与烈酒的陶坛，砸地爆开形成拔除尸毒的阳火领域。',
    levels: [
      { damage: 16, cooldown: 2.4, area: 1.0, count: 1, duration: 2.6, pierce: 999, speed: 300, knockback: 8, description: '朝怪多的地方扔火坛，落地后持续烧怪' },
      { damage: 21, cooldown: 2.3, area: 1.2, count: 1, duration: 2.9, pierce: 999, speed: 310, knockback: 8, description: '火圈扩大 20%，每次灼烧伤害 +5' },
      { damage: 24, cooldown: 2.2, area: 1.25, count: 2, duration: 3.0, pierce: 999, speed: 320, knockback: 10, description: '多扔 1 个火坛，灼烧伤害 +3' },
      { damage: 31, cooldown: 2.05, area: 1.38, count: 2, duration: 3.3, pierce: 999, speed: 330, knockback: 10, description: '火圈多烧 0.3 秒，每次伤害 +7' },
      { damage: 35, cooldown: 1.95, area: 1.45, count: 3, duration: 3.5, pierce: 999, speed: 340, knockback: 12, description: '每轮多扔 1 个火坛，间隔更短' },
      { damage: 43, cooldown: 1.82, area: 1.58, count: 3, duration: 3.8, pierce: 999, speed: 350, knockback: 12, description: '火圈变大，每次灼烧伤害 +8' },
      { damage: 48, cooldown: 1.72, area: 1.65, count: 4, duration: 4.0, pierce: 999, speed: 360, knockback: 14, description: '多扔 1 个火坛，灼烧伤害 +5' },
      { damage: 58, cooldown: 1.58, area: 1.8, count: 4, duration: 4.4, pierce: 999, speed: 380, knockback: 16, description: '火圈多烧 0.4 秒，每次伤害 +10' },
    ],
  },
  samadhi_lotus: {
    id: 'samadhi_lotus',
    name: '三昧真火莲台',
    element: 'fire',
    iconKey: 'icon_samadhi_lotus',
    isEvolved: true,
    evolvesFrom: 'rice_jar',
    requiredPassive: 'gourd',
    lore: '净水化青莲，真火焚幽冥，火海自己游走向尸潮最密处吞噬万鬼。',
    levels: [
      { damage: 84, cooldown: 1.25, area: 2.25, count: 4, duration: 5.2, pierce: 999, speed: 400, knockback: 18, description: '火圈自动追着怪群移动，烧伤沿途的怪' },
    ],
  },

  soul_chain: {
    id: 'soul_chain',
    name: '阴司勾魂锁',
    element: 'water',
    iconKey: 'icon_soul_chain',
    isEvolved: false,
    requiredPassive: 'jade',
    alternate: 'vortex_chain',
    evolvesTo: 'reaper_chain',
    lore: '仿黑白无常缉拿恶鬼的寒铁锁链，大范围横抽并将鬼怪聚拢震伤。',
    levels: [
      { damage: 28, cooldown: 1.65, area: 1.0, count: 1, duration: 0.3, pierce: 999, speed: 0, knockback: -18, description: '向前甩出锁链，打伤沿路的怪并拉向你' },
      { damage: 34, cooldown: 1.58, area: 1.15, count: 2, duration: 0.3, pierce: 999, speed: 0, knockback: -20, description: '身后多甩 1 条锁链，每击伤害 +6' },
      { damage: 44, cooldown: 1.48, area: 1.25, count: 2, duration: 0.32, pierce: 999, speed: 0, knockback: -22, description: '锁链甩得更远，每击伤害 +10' },
      { damage: 52, cooldown: 1.38, area: 1.38, count: 2, duration: 0.32, pierce: 999, speed: 0, knockback: -24, description: '锁链甩得更快，每击伤害 +8' },
      { damage: 58, cooldown: 1.32, area: 1.45, count: 3, duration: 0.34, pierce: 999, speed: 0, knockback: -26, description: '侧面多甩 1 条锁链，每击伤害 +6' },
      { damage: 70, cooldown: 1.24, area: 1.58, count: 3, duration: 0.34, pierce: 999, speed: 0, knockback: -28, description: '每击伤害 +12，能把怪拉得更近' },
      { damage: 78, cooldown: 1.16, area: 1.7, count: 4, duration: 0.36, pierce: 999, speed: 0, knockback: -30, description: '四面同时甩出锁链，每击伤害 +8' },
      { damage: 92, cooldown: 1.06, area: 1.85, count: 4, duration: 0.38, pierce: 999, speed: 0, knockback: -32, description: '锁链甩得更快、更远，每击伤害 +14' },
    ],
  },
  reaper_chain: {
    id: 'reaper_chain',
    name: '无常索命链',
    element: 'water',
    iconKey: 'icon_reaper_chain',
    isEvolved: true,
    evolvesFrom: 'soul_chain',
    requiredPassive: 'jade',
    lore: '阴司敕命，一见生财，天下太平。锁链横扫处残魂直接勾灭。',
    levels: [
      { damage: 135, cooldown: 0.82, area: 2.35, count: 4, duration: 0.42, pierce: 999, speed: 0, knockback: -36, description: '横扫四面，小怪剩血不超过 20% 就直接击杀' },
    ],
  },
  sword_rain: {
    id: 'sword_rain',
    name: '万剑诛邪阵',
    element: 'wood',
    iconKey: 'icon_sword_rain',
    isEvolved: true,
    evolvesFrom: 'peach_sword',
    requiredPassive: 'cinnabar',
    lore: '丹朱开眼，飞剑越群而过，专取阵中魁首。',
    levels: [
      { damage: 75, cooldown: 0.78, area: 1, count: 3, duration: 1.1, pierce: 1, speed: 860, knockback: 9, description: '飞剑越过小怪追击鬼王，没鬼王就打最近的怪' },
    ],
  },
  ember_seal: {
    id: 'ember_seal',
    name: '三叠焚心印',
    element: 'fire',
    iconKey: 'icon_ember_seal',
    isEvolved: true,
    evolvesFrom: 'fire_talisman',
    requiredPassive: 'seal',
    lore: '聚火为印，三叠成劫。余烬留在亡魂消散之处。',
    levels: [
      { damage: 114, cooldown: 0.37, area: 1.7, count: 3, duration: 0.45, pierce: 1, speed: 0, knockback: 22, description: '盯住强敌贴符，满 3 张或敌人倒下时引爆' },
    ],
  },
  echo_bell: {
    id: 'echo_bell',
    name: '荡魔长鸣钟',
    element: 'metal',
    iconKey: 'icon_echo_bell',
    isEvolved: true,
    evolvesFrom: 'soul_bell',
    requiredPassive: 'incense',
    lore: '清音穿林，百步之外鬼行亦止。',
    levels: [
      { damage: 135, cooldown: 1.55, area: 1.65, count: 1, duration: 0.62, pierce: 999, speed: 0, knockback: 44, description: '钟声向外震开，让沿途的小怪停下 0.6 秒' },
    ],
  },
  solar_mirror: {
    id: 'solar_mirror',
    name: '烛幽聚光镜',
    element: 'earth',
    iconKey: 'icon_solar_mirror',
    isEvolved: true,
    evolvesFrom: 'bagua_mirror',
    requiredPassive: 'compass',
    lore: '镜面归一，凝为一线日芒，照骨焚魂。',
    levels: [
      { damage: 52, cooldown: 0.23, area: 1.8, count: 1, duration: 0.24, pierce: 999, speed: 0, knockback: 0, description: '盯住一个强敌照射，伤害最高升到 3 倍' },
    ],
  },
  fuse_wire: {
    id: 'fuse_wire',
    name: '引雷伏丝',
    element: 'wood',
    iconKey: 'icon_fuse_wire',
    isEvolved: true,
    evolvesFrom: 'ink_line',
    requiredPassive: 'sandals',
    lore: '行云布线，伏雷于丝，追者自投。',
    levels: [
      { damage: 196, cooldown: 0.36, area: 1.85, count: 1, duration: 6.5, pierce: 999, speed: 0, knockback: 30, description: '边走边留雷线，怪一碰就炸伤周围一片' },
    ],
  },
  returning_coins: {
    id: 'returning_coins',
    name: '子母回锋剑',
    element: 'metal',
    iconKey: 'icon_returning_coins',
    isEvolved: true,
    evolvesFrom: 'coin_sword',
    requiredPassive: 'coins',
    lore: '母钱系子，射出复归，折返时再斩一路。',
    levels: [
      { damage: 87, cooldown: 0.74, area: 1.55, count: 5, duration: 1.6, pierce: 14, speed: 690, knockback: 15, description: '飞剑向前散开，飞回来还能再打一次' },
    ],
  },
  hearth_ward: {
    id: 'hearth_ward',
    name: '护命离火坛',
    element: 'fire',
    iconKey: 'icon_hearth_ward',
    isEvolved: true,
    evolvesFrom: 'rice_jar',
    requiredPassive: 'gourd',
    lore: '以坛为炉，以身为炷。寸步之内，生人安泰。',
    levels: [
      { damage: 91, cooldown: 2.45, area: 2.2, count: 1, duration: 3.6, pierce: 999, speed: 0, knockback: 16, description: '脚下火圈持续烧怪，站在圈内少受 35% 伤害' },
    ],
  },
  vortex_chain: {
    id: 'vortex_chain',
    name: '酆都摄魂引',
    element: 'water',
    iconKey: 'icon_vortex_chain',
    isEvolved: true,
    evolvesFrom: 'soul_chain',
    requiredPassive: 'jade',
    lore: '寒锁定幽关，将四散游魂一并拘回。',
    levels: [
      { damage: 147, cooldown: 1.18, area: 2.1, count: 1, duration: 0.5, pierce: 999, speed: 0, knockback: -125, description: '把前方小怪拉到一起，聚拢后再打一次' },
    ],
  },
};

export const BASE_WEAPON_IDS: BaseWeaponId[] = [
  'peach_sword',
  'fire_talisman',
  'soul_bell',
  'bagua_mirror',
  'ink_line',
  'coin_sword',
  'rice_jar',
  'soul_chain',
];

export interface EvolutionRecipe {
  from: BaseWeaponId;
  to: EvolvedWeaponId;
  alternate: EvolvedWeaponId;
  passive: PassiveId;
}

export const EVOLUTIONS: EvolutionRecipe[] = BASE_WEAPON_IDS.map((from) => {
  const { evolvesTo: to, alternate, requiredPassive: passive } = WEAPONS[from];
  if (!to || !alternate || !passive) throw new Error('缺少法器进阶配方 ' + from);
  return { from, to, alternate, passive };
});

export const EVOLVED_WEAPON_IDS: EvolvedWeaponId[] = EVOLUTIONS.flatMap(
  ({ to, alternate }) => [to, alternate],
);
