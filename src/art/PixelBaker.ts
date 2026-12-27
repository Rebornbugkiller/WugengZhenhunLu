import { CanvasSource, Rectangle, Texture } from 'pixi.js';

export interface BakedSpriteSet {
  frames: Texture[];
  whiteFrames: Texture[];
  dataUrl: string;
  width: number;
  height: number;
}

const split = (names: string, prefix = '') => names.split(' ').map((n) => prefix + n);
const twins = (s: string) => {
  const row = split(s);
  return [...row, ...row];
};
const pair = (first: string, second: string) => [
  ...Array<string>(8).fill('hero_' + first),
  ...Array<string>(8).fill('hero_' + second),
];

const atlas: Record<string, [number, string[]]> = {
  tiles: [3, split('village town tomb', 'tile_')],
  scenery: [
    3,
    split(
      'scenery_dead_tree scenery_tombstone scenery_house scenery_coffin scenery_palace scenery_palanquin scenery_statue scenery_bronze prop_jar prop_lantern landmark_shrine landmark_stele',
    ),
  ],
  heroes1: [4, pair('lin_jiu', 'chen_asi')],
  heroes2: [4, pair('zhuge_qing', 'liu_popo')],
  heroes3: [4, pair('sword_immortal', 'talisman_master')],
  ghosts1: [
    5,
    twins(
      'enemy_wandering_soul enemy_walking_corpse enemy_paper_boy enemy_qing_jiangshi enemy_ghost_lantern',
    ),
  ],
  ghosts2: [
    5,
    twins('enemy_night_bat enemy_headless_soldier enemy_weeping_bride enemy_poison_toad enemy_iron_corpse'),
  ],
  kings: [
    5,
    twins('boss_paper_general boss_ghost_bride boss_green_jiangshi boss_tomb_general boss_drought_demon'),
  ],
  gear: [
    4,
    split(
      'peach_sword fire_talisman soul_bell bagua_mirror ink_line coin_sword rice_jar soul_chain cinnabar seal incense compass sandals coins gourd jade',
      'icon_',
    ),
  ],
  alchemy: [
    4,
    split(
      'crimson_sword thunder_law nine_palace_bell heaven_mirror sky_net myriad_coin_sword samadhi_lotus reaper_chain sword_rain ember_seal echo_bell solar_mirror fuse_wire returning_coins hearth_ward vortex_chain',
      'icon_',
    ),
  ],
  relics: [3, split('coin rice banner bell wine chest', 'pickup_')],
};

function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

async function loadImage(name: string) {
  const image = new Image();
  image.src = './paint/' + name + '.png';
  await image.decode();
  return image;
}

// Select the least occupied gutter near each ideal cell boundary. Bounding
// rectangles stay in source pixels. All frames on one sheet share a GPU upload.
function cuts(counts: Uint32Array, n: number) {
  const step = counts.length / n;
  const result = [0];
  for (let i = 1; i < n; i++) {
    let best = Infinity,
      cut = 0;
    for (let x = Math.round(step * (i - 0.17)); x <= step * (i + 0.17); x++) {
      const score = counts[x] + counts[x + 1] + counts[x - 1] + 0.055 * Math.abs(x - step * i);
      if (score < best) {
        best = score;
        cut = x;
      }
    }
    result.push(cut);
  }
  return [...result, counts.length];
}

export class PixelBaker {
  private cache = new Map<string, BakedSpriteSet>();
  async bakeAll() {
    await Promise.all(
      Object.entries(atlas).map(async ([name, [columns, keys]]) => {
        const img = await loadImage(name);
        const w = img.width,
          h = img.height;
        const canvas = surface(w, h);
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        const base = new CanvasSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true });
        const isGhost = name.startsWith('ghosts') || name === 'kings';
        let light = base;
        if (isGhost) {
          const copy = surface(w, h),
            c = copy.getContext('2d')!;
          c.drawImage(img, 0, 0);
          c.globalCompositeOperation = 'source-atop';
          c.fillStyle = 'rgba(255,224,185,.57)';
          c.fillRect(0, 0, w, h);
          light = new CanvasSource({ resource: copy, scaleMode: 'linear', autoGenerateMipmaps: true });
        }
        const opaque = name === 'tiles';
        const data = ctx.getImageData(0, 0, w, h).data;
        const rows = new Uint32Array(h);
        const alpha = (x: number, y: number) => data[(x + w * y) * 4 + 3];
        if (!opaque) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha(x, y) > 100) rows[y]++;
        const yc = cuts(rows, keys.length / columns);
        for (let r = 0; r < yc.length - 1; r++) {
          const counts = new Uint32Array(w);
          if (!opaque)
            for (let y = yc[r]; y < yc[r + 1]; y++)
              for (let x = 0; x < w; x++) if (alpha(x, y) > 100) counts[x]++;
          const xc =
            name === 'relics' ? (r === 0 ? [0, 480, 1010, w] : [0, 470, 942, w]) : cuts(counts, columns);
          for (let c = 0; c < columns; c++) {
            const key = keys[r * columns + c];
            let left = xc[c],
              right = xc[c + 1],
              top = yc[r],
              bottom = yc[r + 1];
            if (name === 'relics' && c === 0) {
              if (r === 0) bottom = 450;
              else top = 450;
            }
            if (!opaque) {
              const occupied = new Uint32Array(h);
              for (let y = top; y < bottom; y++)
                for (let x = left; x < right; x++) if (alpha(x, y) > 65) occupied[y]++;
              while (left < right - 1 && counts[left] < 3) left++;
              while (right > left + 1 && counts[right - 1] < 3) right--;
              while (top < bottom - 1 && occupied[top] < 3) top++;
              while (bottom > top + 1 && occupied[bottom - 1] < 3) bottom--;
              left = Math.max(xc[c], left - 2);
              right = Math.min(xc[c + 1], right + 2);
              top = Math.max(yc[r], top - 2);
              bottom = Math.min(yc[r + 1], bottom + 2);
            } else {
              left += 3;
              right -= 3;
            }
            const frame = new Rectangle(left, top, right - left, bottom - top);
            const texture = new Texture({ source: base, frame });
            const set =
              this.cache.get(key) ??
              ({
                frames: [],
                whiteFrames: [],
                width: frame.width,
                height: frame.height,
                dataUrl: '',
              } as BakedSpriteSet);
            set.frames.push(texture);
            set.whiteFrames.push(isGhost ? new Texture({ source: light, frame }) : texture);
            this.cache.set(key, set);
          }
        }
      }),
    );
    for (const [tier, ink] of [
      ['small', '#67ffe3'],
      ['mid', '#89afff'],
      ['high', '#ef99ff'],
    ]) {
      const canvas = surface(64, 72);
      const ctx = canvas.getContext('2d')!;
      const glow = ctx.createRadialGradient(32, 40, 2, 32, 40, 32);
      glow.addColorStop(0, ink);
      glow.addColorStop(1, ink + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 64, 72);
      ctx.beginPath();
      ctx.moveTo(36, 3);
      ctx.bezierCurveTo(39, 29, 58, 35, 44, 55);
      ctx.bezierCurveTo(23, 74, 4, 45, 20, 31);
      ctx.quadraticCurveTo(34, 18, 36, 3);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillStyle = '#f1fff5';
      ctx.beginPath();
      ctx.ellipse(32, 43, 8, 12, 0.14, 0, 2 * Math.PI);
      ctx.fill();
      const texture = Texture.from(canvas);
      this.cache.set('soul_gem_' + tier, {
        frames: [texture],
        whiteFrames: [texture],
        dataUrl: '',
        width: 64,
        height: 72,
      });
    }
  }

  getSpriteSet(key: string) {
    const set = this.cache.get(key);
    if (!set) throw Error('缺少图集条目 ' + key);
    return set;
  }
  getTexture(key: string, i = 0) {
    const a = this.getSpriteSet(key).frames;
    return a[i % a.length];
  }
  getWhiteTexture(key: string, i = 0) {
    const a = this.getSpriteSet(key).whiteFrames;
    return a[i % a.length];
  }
  getIconUrl(key: string) {
    const s = this.getSpriteSet(key);
    if (!s.dataUrl) {
      const t = s.frames[0],
        f = t.frame,
        k = Math.min(1, 192 / Math.max(f.width, f.height));
      const canvas = surface(Math.round(f.width * k), Math.round(f.height * k));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        t.source.resource as HTMLCanvasElement,
        f.x,
        f.y,
        f.width,
        f.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      s.dataUrl = canvas.toDataURL();
    }
    return s.dataUrl;
  }
}
