export const FOLK_PALETTE = {
  // Base pixel char mapping colors
  transparent: '',
  black: '#08090f',
  outline: '#12131f',
  deepNight: '#0d111c',
  slateDark: '#1b2236',
  slateMid: '#2f3a56',
  slateLight: '#526185',

  // Cinnabar & Blood
  cinnabarDark: '#7a1710',
  cinnabar: '#d93829',
  cinnabarBright: '#ff5c47',

  // Talisman Gold & Bronze
  bronzeDark: '#5e4019',
  bronze: '#a67633',
  talismanGold: '#f2c94c',
  talismanPale: '#fff0ad',

  // Daoist Robe & Wood
  peachWoodDark: '#59291b',
  peachWood: '#8f432b',
  peachWoodLight: '#bf6647',
  robeYellow: '#e0a938',
  robeAmber: '#ab741d',

  // Ghost Cyan & Jade
  jadeDark: '#134d3f',
  jade: '#1f8f73',
  ghostCyan: '#2de2b3',
  ghostPale: '#a8ffea',

  // Jiangshi & Paper
  corpseNavyDark: '#161e38',
  corpseNavy: '#263663',
  corpseSkin: '#6b8579',
  corpseGreen: '#4f8c5a',
  paperWhite: '#ebe7dc',
  paperShadow: '#b8b2a2',
  skinWarm: '#e3b38d',
  skinShadow: '#b07e5b',

  // Purple Thunder & Nether
  thunderPurple: '#9b4dff',
  thunderLight: '#d8b0ff',
  groundBase: '#111716',
  groundGrass: '#18241e',
  groundStone: '#232830',
} as const;

export interface WatchThemeColors {
  ambientTint: number;
  fogAlpha: number;
  fogColor: string;
  lanternWarmth: string;
  bloodMoon: boolean;
  lightningChance: number;
}

export const WATCH_THEMES: Record<number, WatchThemeColors> = {
  1: {
    ambientTint: 0xd8e2ff,
    fogAlpha: 0.56,
    fogColor: '#070a14',
    lanternWarmth: 'rgba(255, 196, 110, 0.16)',
    bloodMoon: false,
    lightningChance: 0,
  },
  2: {
    ambientTint: 0xbff2e4,
    fogAlpha: 0.63,
    fogColor: '#061012',
    lanternWarmth: 'rgba(242, 201, 76, 0.15)',
    bloodMoon: false,
    lightningChance: 0,
  },
  3: {
    ambientTint: 0xffb8b0,
    fogAlpha: 0.66,
    fogColor: '#170609',
    lanternWarmth: 'rgba(255, 120, 90, 0.17)',
    bloodMoon: true,
    lightningChance: 0.002,
  },
  4: {
    ambientTint: 0xc9baff,
    fogAlpha: 0.68,
    fogColor: '#090717',
    lanternWarmth: 'rgba(255, 200, 115, 0.15)',
    bloodMoon: false,
    lightningChance: 0.008,
  },
  5: {
    ambientTint: 0xffe0b8,
    fogAlpha: 0.72,
    fogColor: '#0c060c',
    lanternWarmth: 'rgba(255, 175, 85, 0.18)',
    bloodMoon: true,
    lightningChance: 0.012,
  },
};
