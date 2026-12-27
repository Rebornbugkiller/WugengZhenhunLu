import type { EnemyId } from './enemies';

export const TOTAL_SURVIVAL_SECONDS = 20 * 60;

export interface SpawnWeight {
  enemyId: EnemyId;
  weight: number;
}

export interface WatchStageConfig {
  watch: number; // 1..5
  startSec: number;
  endSec: number;
  name: string;
  hourLabel: string;
  motto: string;
  spawnPerSec: number;
  minAlive: number;
  maxAlive: number;
  hpMultiplier: number;
  pool: SpawnWeight[];
}

export interface TimedWaveEvent {
  id: string;
  timeSec: number;
  type: 'boss' | 'ring_ambush' | 'bat_flock';
  enemyId: EnemyId;
  count: number;
  bannerTitle?: string;
  bannerSub?: string;
}

export const WATCH_STAGES: WatchStageConfig[] = [
  {
    watch: 1,
    startSec: 0,
    endSec: 240,
    name: '一更 · 戌亥初夜',
    hourLabel: '戌末亥初',
    motto: '天干物燥，小心火烛',
    spawnPerSec: 4.2,
    minAlive: 22,
    maxAlive: 120,
    hpMultiplier: 1.0,
    pool: [
      { enemyId: 'wandering_soul', weight: 48 },
      { enemyId: 'walking_corpse', weight: 34 },
      { enemyId: 'paper_boy', weight: 18 },
    ],
  },
  {
    watch: 2,
    startSec: 240,
    endSec: 480,
    name: '二更 · 子时阴盛',
    hourLabel: '子夜阴风',
    motto: '子夜阴风起，生人勿回头',
    spawnPerSec: 7.5,
    minAlive: 52,
    maxAlive: 230,
    hpMultiplier: 1.2,
    pool: [
      { enemyId: 'walking_corpse', weight: 25 },
      { enemyId: 'paper_boy', weight: 22 },
      { enemyId: 'qing_jiangshi', weight: 28 },
      { enemyId: 'ghost_lantern', weight: 7 },
      { enemyId: 'night_bat', weight: 10 },
    ],
  },
  {
    watch: 3,
    startSec: 480,
    endSec: 720,
    name: '三更 · 血月鬼门',
    hourLabel: '三更半夜',
    motto: '三更鬼门开，百鬼夜行来',
    spawnPerSec: 12.0,
    minAlive: 95,
    maxAlive: 380,
    hpMultiplier: 1.45,
    pool: [
      { enemyId: 'qing_jiangshi', weight: 24 },
      { enemyId: 'ghost_lantern', weight: 6 },
      { enemyId: 'headless_soldier', weight: 24 },
      { enemyId: 'weeping_bride', weight: 20 },
      { enemyId: 'poison_toad', weight: 18 },
    ],
  },
  {
    watch: 4,
    startSec: 720,
    endSec: 960,
    name: '四更 · 丑寅惊雷',
    hourLabel: '丑末寅初',
    motto: '四更阴气极，古冢起玄甲',
    spawnPerSec: 16.5,
    minAlive: 145,
    maxAlive: 550,
    hpMultiplier: 1.75,
    pool: [
      { enemyId: 'qing_jiangshi', weight: 16 },
      { enemyId: 'headless_soldier', weight: 26 },
      { enemyId: 'weeping_bride', weight: 18 },
      { enemyId: 'poison_toad', weight: 16 },
      { enemyId: 'iron_corpse', weight: 24 },
    ],
  },
  {
    watch: 5,
    startSec: 960,
    endSec: 1200,
    name: '五更 · 黎明至暗',
    hourLabel: '破晓前夕',
    motto: '五更天将晓，万鬼争命时',
    spawnPerSec: 22.0,
    minAlive: 210,
    maxAlive: 750,
    hpMultiplier: 2.1,
    pool: [
      { enemyId: 'paper_boy', weight: 15 },
      { enemyId: 'headless_soldier', weight: 25 },
      { enemyId: 'weeping_bride', weight: 20 },
      { enemyId: 'iron_corpse', weight: 30 },
      { enemyId: 'ghost_lantern', weight: 5 },
    ],
  },
];

export const TIMED_EVENTS: TimedWaveEvent[] = [
  {
    id: 'paper_ambush_1',
    timeSec: 75,
    type: 'ring_ambush',
    enemyId: 'paper_boy',
    count: 20,
    bannerTitle: '纸人出殡',
    bannerSub: '纸童合围，从举幡缺口突围。',
  },
  {
    id: 'boss_watch_1',
    timeSec: 240,
    type: 'boss',
    enemyId: 'boss_paper_general',
    count: 1,
    bannerTitle: '二更梆响 · 纸煞拦路',
    bannerSub: '纸将军举幡召魂，从纸阵缺口冲出。',
  },
  {
    id: 'bat_flock_2',
    timeSec: 360,
    type: 'bat_flock',
    enemyId: 'night_bat',
    count: 26,
  },
  {
    id: 'boss_watch_2',
    timeSec: 480,
    type: 'boss',
    enemyId: 'boss_ghost_bride',
    count: 1,
    bannerTitle: '三更血月 · 鬼轿迎亲',
    bannerSub: '鬼轿新娘以红绫封路，迅速转入侧巷。',
  },
  {
    id: 'blood_moon_ring',
    timeSec: 590,
    type: 'ring_ambush',
    enemyId: 'qing_jiangshi',
    count: 28,
    bannerTitle: '血月尸围',
    bannerSub: '群尸跃起时，迎着缺口穿行。',
  },
  {
    id: 'boss_watch_3',
    timeSec: 720,
    type: 'boss',
    enemyId: 'boss_green_jiangshi',
    count: 1,
    bannerTitle: '四更惊雷 · 毛僵出棺',
    bannerSub: '绿尸王腾空震地，避开朱砂落印。',
  },
  {
    id: 'soldier_ring_4',
    timeSec: 840,
    type: 'ring_ambush',
    enemyId: 'headless_soldier',
    count: 30,
    bannerTitle: '阴兵借道',
    bannerSub: '无头甲士列阵合围！',
  },
  {
    id: 'boss_watch_4',
    timeSec: 960,
    type: 'boss',
    enemyId: 'boss_tomb_general',
    count: 1,
    bannerTitle: '五更至暗 · 古冢开封',
    bannerSub: '镇墓将军发兵冲阵，横移躲开锋线。',
  },
  {
    id: 'boss_final_5',
    timeSec: 1120,
    type: 'boss',
    enemyId: 'boss_drought_demon',
    count: 1,
    bannerTitle: '终极尸劫 · 玄棺裂地',
    bannerSub: '旱魃裂地，避开火线撑到天亮。击杀后存活至破晓可封棺镇魃。',
  },
];

export function getWatchStageAtTime(elapsedSec: number): WatchStageConfig {
  const clamped = Math.max(0, Math.min(TOTAL_SURVIVAL_SECONDS - 0.01, elapsedSec));
  for (const stage of WATCH_STAGES) {
    if (clamped >= stage.startSec && clamped < stage.endSec) {
      return stage;
    }
  }
  return WATCH_STAGES[WATCH_STAGES.length - 1];
}
