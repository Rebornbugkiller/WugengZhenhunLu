export type HitKind = 'slash' | 'pierce' | 'lightning' | 'fire' | 'spirit' | 'bell';
export type UiCue = 'focus' | 'confirm' | 'back';
type BarrageCue = 'jadeDraw' | 'jadeRain' | 'inkFlick' | 'inkFlare';
export type Foley = HitKind | UiCue | BarrageCue | 'coin' | 'hurt' | 'fracture' | 'crit' | 'seal' | 'paper';
export const FOLEY_RATE = 32000;

// Bake short mono sounds on first use. A pitched body and one or more filtered
// transients then cost a single buffer source, even on a crowded battlefield.
export function renderFoley(kind: Foley) {
  const samples = new Float32Array(FOLEY_RATE / 2);
  const ms = FOLEY_RATE / 1000;
  const step = (Math.PI * 2) / FOLEY_RATE;
  let length = 0;
  let seed = 107;
  // A private noise sequence keeps sound effects out of the combat RNG.
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return seed / 2147483648;
  }
  // All times are in milliseconds. The pitch falls most sharply at contact.
  function ring(hz: number, gain: number, duration: number, at = 0, startHz = hz) {
    const end = Math.min(samples.length, (at + duration) * ms);
    length = Math.max(length, end);
    const decay = Math.exp(-6 / (duration * ms));
    const glide = decay * decay;
    let phase = 0,
      offset = startHz - hz;
    for (let i = at * ms; i < end; i++) {
      samples[i] += Math.sin(phase) * gain;
      phase += (hz + offset) * step;
      offset *= glide;
      gain *= decay;
    }
  }
  // Two one-pole filters isolate the grain of paper, steel, wood or embers.
  function grit(hz: number, gain: number, duration: number, at = 0, attack = 1) {
    const end = Math.min(samples.length, (at + duration) * ms);
    length = Math.max(length, end);
    const decay = Math.exp(-5 / (duration * ms));
    const fast = 1 - Math.exp(-step * hz * 2);
    const slow = 1 - Math.exp(-step * hz * 0.5);
    let hi = 0,
      lo = 0;
    for (let i = at * ms; i < end; i++) {
      const white = noise();
      hi += fast * (white - hi);
      lo += slow * (white - lo);
      samples[i] += (hi - lo) * gain * Math.min(1, (i - at * ms) / (attack * ms));
      gain *= decay;
    }
  }
  // A falling band of air, fast approach and slow retreat. Render the whole
  // volley into the cached one-shot, regardless of how many missiles it spawns.
  function rush(hz: number, gain: number, duration: number, at: number) {
    const base = at * ms;
    const size = Math.min(duration * ms, samples.length - base);
    length = Math.max(length, base + size);
    let hi = 0,
      lo = 0;
    for (let i = 0; i < size; i++) {
      const white = noise();
      const u = i / size;
      const cutoff = step * hz * (1 - u * 0.82);
      hi += (white - hi) * cutoff;
      lo += (white - lo) * cutoff * 0.33;
      samples[base + i] += (hi - lo) * gain * 9.48 * u * (1 - u) ** 3;
    }
  }
  switch (kind) {
    case 'slash': // 桃木剑，木裂声后留一层刃风
      ring(110, 0.56, 132, 0, 365);
      grit(2420, 1.35, 67);
      ring(706, 0.22, 68, 3, 885);
      grit(750, 1.25, 146, 3, 8);
      break;
    case 'pierce':
      grit(3540, 1.52, 39);
      ring(137, 0.44, 105, 2, 490);
      ring(1519, 0.2, 176, 0, 1780);
      ring(2477, 0.08, 119, 3);
      break;
    case 'lightning':
      grit(3100, 1.85, 30);
      grit(1350, 1.16, 67, 17);
      grit(3770, 0.62, 38, 49);
      ring(82, 0.49, 218, 3, 374);
      break;
    case 'fire':
      ring(78, 0.54, 194, 0, 213);
      grit(680, 2, 215, 0, 4);
      grit(2450, 0.88, 42, 14);
      grit(3150, 0.52, 64, 46);
      break;
    case 'spirit':
      ring(104, 0.41, 198, 0, 374);
      ring(590, 0.17, 215, 4, 351);
      ring(607, 0.11, 216, 9, 349);
      grit(1560, 1.1, 121, 1, 4);
      break;
    case 'bell':
      ring(196, 0.39, 194, 0, 405);
      ring(734, 0.21, 302);
      ring(750, 0.12, 202);
      ring(1730, 0.105, 220);
      grit(1765, 1.04, 40);
      break;
    case 'fracture': // 阴骨散落
      grit(1320, 1.55, 69);
      ring(315, 0.32, 88, 2, 1320);
      for (const at of [15, 33, 69, 102]) {
        grit(2320, 0.79, 36, at);
        ring(620 + at * 13, 0.12, 52, at);
      }
      break;
    case 'crit':
      ring(92, 0.63, 163, 0, 499);
      ring(1790, 0.18, 230);
      ring(2676, 0.11, 165);
      grit(3314, 1.4, 58);
      grit(1711, 0.86, 91, 21);
      break;
    case 'seal': // 鬼王伏诛，沉印落下后铜器余振
      ring(67, 0.61, 449, 0, 208);
      ring(155, 0.24, 348, 18, 461);
      grit(1150, 1.86, 172);
      ring(525, 0.17, 455, 44);
      ring(521, 0.13, 440, 53);
      ring(1278, 0.09, 342, 42);
      break;
    case 'hurt': // Short double impact, distinct from metallic enemy hits.
      ring(81, 0.68, 219, 0, 346);
      ring(121, 0.34, 171, 1, 224);
      grit(940, 1.35, 166);
      ring(68, 0.52, 243, 103, 135);
      grit(530, 0.95, 165, 104, 7);
      break;
    case 'coin':
      for (const at of [0, 45]) {
        ring(1457 + 7 * at, 0.32, 156, at);
        ring(2636 + 9 * at, 0.15, 115, at);
        grit(2205, 0.62, 35, at);
      }
      break;
    case 'paper':
      grit(2400, 1.42, 88, 0, 8);
      grit(1201, 1.71, 159, 29, 10);
      ring(1091, 0.11, 83, 32, 736);
      break;
    case 'jadeDraw': // 青玉剑离鞘，短促的玉鸣与剑风
      ring(867, 0.28, 216, 0, 811);
      ring(1987, 0.085, 139, 2, 1821);
      grit(2360, 0.8, 89, 0, 4);
      rush(2390, 1.15, 164, 16);
      rush(1480, 0.86, 170, 54);
      break;
    case 'jadeRain': // 剑阵齐开，数股剑气依次穿空
      ring(147, 0.47, 217, 0, 397);
      ring(862, 0.2, 375);
      ring(870, 0.12, 394);
      ring(1987, 0.086, 252, 3);
      grit(1831, 1.11, 112, 1, 3);
      rush(2670, 1.32, 211, 4);
      rush(1870, 1.22, 255, 77);
      rush(2180, 0.85, 276, 161);
      ring(644, 0.093, 278, 205, 1310);
      break;
    case 'inkFlick': // 符纸弹开，朱砂引火
      grit(2620, 1.02, 45, 0, 1);
      grit(1940, 1.07, 62, 19, 3);
      rush(1490, 1.22, 123, 4);
      ring(176, 0.31, 114, 38, 450);
      grit(622, 1.85, 172, 43, 4);
      grit(2560, 0.44, 41, 90);
      break;
    case 'inkFlare': // 朱印顿落，纸焰腾起后留有火星
      ring(277, 0.42, 99, 0, 558);
      grit(1985, 1.2, 45);
      grit(2360, 1.03, 70, 18, 3);
      rush(1690, 1.13, 132, 13);
      ring(75, 0.49, 336, 39, 228);
      ring(152, 0.22, 183, 44, 356);
      rush(930, 1.65, 307, 49);
      rush(673, 1.55, 316, 167);
      for (const at of [111, 137, 194, 262, 327]) grit(2270, 0.66 - at / 780, 53, at);
      break;
    case 'focus':
      grit(1940, 0.99, 36);
      ring(925, 0.41, 63, 0, 1500);
      ring(2020, 0.11, 52);
      break;
    case 'confirm':
      ring(433, 0.45, 112, 0, 617);
      grit(1540, 1.09, 61);
      ring(1175, 0.24, 243, 19);
      ring(2614, 0.07, 126, 19);
      break;
    case 'back':
      ring(306, 0.43, 128, 0, 719);
      grit(1100, 1.12, 104);
      ring(306, 0.18, 98, 51, 451);
      break;
  }
  // Leave headroom for layered hits. Taper both edges so loopback devices
  // with a different hardware sample rate never reproduce a step at the cut.
  let peak = 1;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  for (let i = 0; i < length; i++)
    samples[i] *= (0.9 / peak) * Math.min(1, i / 10, (length - 1 - i) / (ms * 3));
  return samples.slice(0, length);
}
