export type EnemyId =
  | 'wandering_soul'
  | 'walking_corpse'
  | 'paper_boy'
  | 'qing_jiangshi'
  | 'ghost_lantern'
  | 'night_bat'
  | 'headless_soldier'
  | 'weeping_bride'
  | 'poison_toad'
  | 'iron_corpse'
  | 'boss_paper_general'
  | 'boss_ghost_bride'
  | 'boss_green_jiangshi'
  | 'boss_tomb_general'
  | 'boss_drought_demon';

export type EnemyBehavior =
  | 'chase'
  | 'swarm_dash'
  | 'hop'
  | 'ranged'
  | 'flock'
  | 'blink'
  | 'poison_death'
  | 'boss';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  spriteKey: string;
  isBoss: boolean;
  watchIntro: number;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  xpValue: number;
  knockbackResist: number; // 0 = full knockback, 1 = immune
  behavior: EnemyBehavior;
  scale: number;
  lore: string;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  wandering_soul: {
    id: 'wandering_soul',
    name: '孤魂野鬼',
    spriteKey: 'enemy_wandering_soul',
    isBoss: false,
    watchIntro: 1,
    hp: 16,
    speed: 54,
    damage: 4,
    radius: 11,
    xpValue: 2,
    knockbackResist: 0.0,
    behavior: 'chase',
    scale: 2.2,
    lore: '荒冢无祀之孤魂，随夜雾飘荡，畏桃木与阳火。',
  },
  walking_corpse: {
    id: 'walking_corpse',
    name: '荒冢行尸',
    spriteKey: 'enemy_walking_corpse',
    isBoss: false,
    watchIntro: 1,
    hp: 30,
    speed: 48,
    damage: 6,
    radius: 13,
    xpValue: 3,
    knockbackResist: 0.2,
    behavior: 'chase',
    scale: 2.3,
    lore: '尸气未散而起立夜行，筋骨僵硬却力大无穷。',
  },
  paper_boy: {
    id: 'paper_boy',
    name: '纸扎童子',
    spriteKey: 'enemy_paper_boy',
    isBoss: false,
    watchIntro: 1,
    hp: 18,
    speed: 82,
    damage: 5,
    radius: 10,
    xpValue: 3,
    knockbackResist: 0.0,
    behavior: 'swarm_dash',
    scale: 2.1,
    lore: '竹篾糊纸点上朱砂眼，受阴风吹拂成群嬉笑扑人。',
  },
  qing_jiangshi: {
    id: 'qing_jiangshi',
    name: '清朝跳尸',
    spriteKey: 'enemy_qing_jiangshi',
    isBoss: false,
    watchIntro: 2,
    hp: 72,
    speed: 66,
    damage: 13,
    radius: 14,
    xpValue: 5,
    knockbackResist: 0.45,
    behavior: 'hop',
    scale: 2.4,
    lore: '身着前朝官服朝珠，双臂平伸蹦跳追生人气息。',
  },
  ghost_lantern: {
    id: 'ghost_lantern',
    name: '鬼火灯笼',
    spriteKey: 'enemy_ghost_lantern',
    isBoss: false,
    watchIntro: 2,
    hp: 46,
    speed: 56,
    damage: 10,
    radius: 12,
    xpValue: 5,
    knockbackResist: 0.15,
    behavior: 'ranged',
    scale: 2.2,
    lore: '白纸惨灯内燃人骨磷火，远远吐出幽绿冥火弹。',
  },
  night_bat: {
    id: 'night_bat',
    name: '夜游血蝠',
    spriteKey: 'enemy_night_bat',
    isBoss: false,
    watchIntro: 2,
    hp: 24,
    speed: 125,
    damage: 8,
    radius: 10,
    xpValue: 3,
    knockbackResist: 0.0,
    behavior: 'flock',
    scale: 2.0,
    lore: '栖于义庄梁上食尸血而生，结群掠空如腥风过境。',
  },
  headless_soldier: {
    id: 'headless_soldier',
    name: '无头阴兵',
    spriteKey: 'enemy_headless_soldier',
    isBoss: false,
    watchIntro: 3,
    hp: 135,
    speed: 60,
    damage: 16,
    radius: 15,
    xpValue: 8,
    knockbackResist: 0.65,
    behavior: 'chase',
    scale: 2.5,
    lore: '古战场残甲执戈阴卒，三更借道，刀枪难退。',
  },
  weeping_bride: {
    id: 'weeping_bride',
    name: '白衣怨女',
    spriteKey: 'enemy_weeping_bride',
    isBoss: false,
    watchIntro: 3,
    hp: 88,
    speed: 74,
    damage: 15,
    radius: 12,
    xpValue: 8,
    knockbackResist: 0.25,
    behavior: 'blink',
    scale: 2.3,
    lore: '啼哭声忽远忽近，能化黑雾瞬息闪现至活人身后。',
  },
  poison_toad: {
    id: 'poison_toad',
    name: '尸毒蟾蜍',
    spriteKey: 'enemy_poison_toad',
    isBoss: false,
    watchIntro: 3,
    hp: 105,
    speed: 55,
    damage: 14,
    radius: 14,
    xpValue: 9,
    knockbackResist: 0.4,
    behavior: 'poison_death',
    scale: 2.3,
    lore: '盘踞乱葬岗吞食腐气，毙命时炸开一滩剧毒尸水。',
  },
  iron_corpse: {
    id: 'iron_corpse',
    name: '铁甲铜尸',
    spriteKey: 'enemy_iron_corpse',
    isBoss: false,
    watchIntro: 4,
    hp: 245,
    speed: 54,
    damage: 21,
    radius: 17,
    xpValue: 14,
    knockbackResist: 0.8,
    behavior: 'chase',
    scale: 2.6,
    lore: '阴气淬炼百年，皮肉坚若生铁，唯有道门真法可破。',
  },

  // 5 Watch Bosses
  boss_paper_general: {
    id: 'boss_paper_general',
    name: '纸将军 · 红白双煞',
    spriteKey: 'boss_paper_general',
    isBoss: true,
    watchIntro: 1,
    hp: 2400,
    speed: 76,
    damage: 20,
    radius: 26,
    xpValue: 80,
    knockbackResist: 0.92,
    behavior: 'boss',
    scale: 3.0,
    lore: '一更守夜煞神，披红挂白执纸刀，挥手招来满街纸人送葬。',
  },
  boss_ghost_bride: {
    id: 'boss_ghost_bride',
    name: '鬼轿新娘 · 冥婚劫',
    spriteKey: 'boss_ghost_bride',
    isBoss: true,
    watchIntro: 2,
    hp: 14500,
    speed: 78,
    damage: 24,
    radius: 28,
    xpValue: 130,
    knockbackResist: 0.94,
    behavior: 'boss',
    scale: 3.1,
    lore: '凤冠霞帔盖红巾，唢呐声起，三道红绫拦路索命。',
  },
  boss_green_jiangshi: {
    id: 'boss_green_jiangshi',
    name: '绿尸王 · 百年毛僵',
    spriteKey: 'boss_green_jiangshi',
    isBoss: true,
    watchIntro: 3,
    hp: 30000,
    speed: 82,
    damage: 28,
    radius: 30,
    xpValue: 200,
    knockbackResist: 0.95,
    behavior: 'boss',
    scale: 3.2,
    lore: '遍生绿毛不腐不灭，三更血月下狂跳震地，尸毒弥漫十丈。',
  },
  boss_tomb_general: {
    id: 'boss_tomb_general',
    name: '镇墓将军 · 玄甲阴帅',
    spriteKey: 'boss_tomb_general',
    isBoss: true,
    watchIntro: 4,
    hp: 55000,
    speed: 84,
    damage: 32,
    radius: 32,
    xpValue: 300,
    knockbackResist: 0.97,
    behavior: 'boss',
    scale: 3.3,
    lore: '前朝镇国将军陪葬古冢化煞，统率无头阴兵铁骑冲阵。',
  },
  boss_drought_demon: {
    id: 'boss_drought_demon',
    name: '旱魃 · 千年玄棺',
    spriteKey: 'boss_drought_demon',
    isBoss: true,
    watchIntro: 5,
    hp: 105000,
    speed: 86,
    damage: 38,
    radius: 36,
    xpValue: 500,
    knockbackResist: 1.0,
    behavior: 'boss',
    scale: 3.5,
    lore: '千年古尸得日月精魄化魃，所至赤地千里。若能将祂斩于破晓前，活到天明，玄棺便可重新封印。',
  },
};

export const ENEMY_LIST: EnemyDef[] = Object.values(ENEMIES);
