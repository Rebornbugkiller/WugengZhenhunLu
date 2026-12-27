import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import { softLight } from './lighting';
import { NightAir } from './NightAir';
import { REGIONS, ROADS, regionAt, regionWeights, roadDistance, type RegionId } from './regions';

interface Obstacle {
  x: number;
  y: number;
  radius: number;
  halfSpan: number;
  artHalfWidth: number;
  artHeight: number;
}

interface MapChunk {
  cx: number;
  cy: number;
  objects: Container[];
  obstacles: Obstacle[];
}

const CHUNK = 512;
const TILE = 896;
const TAU = Math.PI * 2;
const ART = {
  dead_tree: [205, 22, 0], tombstone: [70, 13, 0], house: [176, 30, 46], coffin: [73, 15, 22],
  palace: [203, 30, 46], palanquin: [112, 20, 6], statue: [156, 19, 0], bronze: [106, 22, 8],
};
type Decoration = keyof typeof ART;
type Placement = [Decoration, number, number, number];
const DISTRICTS: Record<RegionId, Placement[]> = {
  village: [
    ['house', -306, -97, 1.2], ['dead_tree', 434, -72, 1.14],
    ['coffin', 329, 223, 1.22], ['tombstone', -382, 211, 1.08],
    ['tombstone', -453, 188, 0.79], ['tombstone', -355, 171, 0.62],
    ['dead_tree', -603, 43, 0.75], ['coffin', 61, 387, 0.9],
  ],
  town: [
    ['palace', -398, -121, 1.04], ['palace', 321, -106, 1.18],
    ['palanquin', 223, 167, 1.04], ['palanquin', -452, 201, 0.84],
    ['dead_tree', -110, 371, 1.13], ['palace', 536, 312, 1],
  ],
  tomb: [
    ['statue', -253, -89, 1.24], ['statue', 253, -89, 1.24],
    ['statue', -376, 125, 1], ['statue', 376, 125, 1],
    ['bronze', 0, -169, 1.12], ['coffin', -27, 248, 1.37],
    ['tombstone', -392, 230, 0.84], ['tombstone', 392, 230, 0.84],
  ],
};

function noise(x: number, y: number, salt: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// A thin worn cart track, with soft borders and pebbles. This texture is
// generated once and laid along each of the three unobstructed inter-district roads.
function trail(): Texture {
  if (typeof document === 'undefined') return Texture.EMPTY;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 352;
  const ctx = canvas.getContext('2d')!;
  const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
  shade.addColorStop(0, '#ba937000');
  shade.addColorStop(0.32, '#ac9f8640');
  shade.addColorStop(0.52, '#cab59720');
  shade.addColorStop(0.7, '#a896773e');
  shade.addColorStop(1, '#be9a7100');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 1800; i++) {
    const x = noise(1, i, 2) * 1024;
    const y = 176 + (i % 2 ? -1 : 1) * (45 + noise(1, i, 3) * 92);
    const w = noise(1, i, 4) ** 4 * 10 + 0.7;
    ctx.fillStyle = i % 3 ? '#15131055' : '#cfbf9e75';
    ctx.fillRect(x, y, w, Math.min(w, 2.2));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 55; i++) {
      const y = 176 + side * (79 + noise(3, i, 1) * 18);
      ctx.strokeStyle = i % 4 ? '#14130d1a' : '#d8bea122';
      ctx.lineWidth = 1 + noise(3, i, 2) * 3;
      const x = noise(3, side, i) * 1024;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 130 + noise(1, side, i) * 142, y + 2.5);
      ctx.stroke();
    }
  }
  return Texture.from(canvas);
}

export class InfiniteMap {
  readonly groundContainer = new Container();
  private readonly floors = REGIONS.map(() => new Container());
  private readonly scenery = new Container();
  private readonly air = new NightAir();
  private readonly active = new Map<string, MapChunk>();
  private prevCX = NaN;
  private prevCY = NaN;
  private prevTX = NaN;
  private prevTY = NaN;

  constructor(private readonly baker: PixelBaker) {
    for (const [index, region] of REGIONS.entries()) {
      const texture = baker.getTexture('tile_' + region.id);
      const layer = this.floors[index];
      for (let i = 0; i < 15; i++) {
        const tile = new Sprite(texture);
        tile.anchor.set(0.5);
        layer.addChild(tile);
      }
      this.groundContainer.addChild(layer);
    }
    const path = trail();
    for (const { a, length, dx, dy } of ROADS) {
      for (let i = 0; i < 8; i++) {
        const piece = new Sprite(path);
        piece.anchor.set(0.5);
        piece.rotation = Math.atan2(dy, dx);
        piece.position.set(a.x + dx * (i + 0.5) * length / 8, a.y + dy * (i + 0.5) * length / 8);
        piece.scale.set((i % 2 ? -1 : 1) * length / 8 / path.width, 142 / path.height);
        piece.alpha = 0.62;
        this.groundContainer.addChild(piece);
      }
    }
    for (const region of REGIONS) {
      const medallion = this.seal();
      medallion.position.set(region.x, region.y);
      this.groundContainer.addChild(medallion);
    }
    this.scenery.sortableChildren = true;
    this.groundContainer.addChild(this.scenery, this.air.container);
  }

  private seal(): Graphics {
    const g = new Graphics();
    const ink = { color: 0xcaa36b, width: 2, alpha: 0.34 };
    g.circle(0, 0, 121).stroke(ink).circle(0, 0, 117).stroke({ ...ink, width: 1 })
      .circle(0, 0, 80).stroke(ink);
    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      for (let j = 0; j < 3; j++) {
        const r = 89 + j * 9;
        const parts = (i & (1 << j)) ? [[-23, 23]] : [[-23, -4], [4, 23]];
        for (const [l, h] of parts) {
          g.moveTo(dx * r - dy * l, dy * r + dx * l).lineTo(dx * r - dy * h, dy * r + dx * h)
            .stroke({ ...ink, width: 4.5 });
        }
      }
    }
    g.scale.y = 0.8;
    return g;
  }

  reset(): void {
    this.air.reset();
    for (const chunk of this.active.values()) this.release(chunk);
    this.active.clear();
    this.prevCX = this.prevCY = this.prevTX = this.prevTY = NaN;
  }

  private release(chunk: MapChunk): void {
    for (const obj of chunk.objects) obj.destroy({ children: true });
  }

  private updateFloors(x: number, y: number, blend: number[]): void {
    const tx = Math.round(x / TILE), ty = Math.round(y / TILE);
    let covered = 0;
    for (const [i, layer] of this.floors.entries()) {
      // Source-over compositing requires division by accumulated coverage.
      covered += blend[i];
      layer.visible = blend[i] > 0;
      layer.alpha = covered ? blend[i] / covered : 0;
      if (this.prevTX === tx && this.prevTY === ty) continue;
      for (const [j, tile] of (layer.children as Sprite[]).entries()) {
        const cx = tx + j % 5 - 2, cy = ty + Math.floor(j / 5) - 1;
        tile.position.set(cx * TILE, cy * TILE);
        tile.scale.set((cx % 2 ? -1 : 1) * TILE / tile.texture.width,
          (cy % 2 ? -1 : 1) * TILE / tile.texture.height);
      }
    }
    this.prevTX = tx;
    this.prevTY = ty;
  }

  update(playerX: number, playerY: number, dt = 0): void {
    const blend = regionWeights(playerX, playerY);
    this.updateFloors(playerX, playerY, blend);
    this.air.update(dt, playerX, playerY, blend);
    const cx = Math.floor(playerX / CHUNK), cy = Math.floor(playerY / CHUNK);
    if (cx === this.prevCX && cy === this.prevCY) return;
    this.prevCX = cx;
    this.prevCY = cy;
    for (const [key, chunk] of this.active) {
      if (Math.abs(chunk.cx - cx) > 3 || Math.abs(chunk.cy - cy) > 2) {
        this.release(chunk);
        this.active.delete(key);
      }
    }
    for (let i = cx - 3; i <= cx + 3; i++) {
      for (let j = cy - 2; j <= cy + 2; j++) {
        const key = i + ',' + j;
        if (!this.active.has(key)) this.active.set(key, this.buildChunk(i, j));
      }
    }
  }

  resolveObstaclePush(x: number, y: number, radius: number): { x: number; y: number } {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cy - 1; j <= cy + 1; j++) {
        const chunk = this.active.get(i + ',' + j);
        if (!chunk) continue;
        for (const obj of chunk.obstacles) {
          const dx = x - Math.max(obj.x - obj.halfSpan, Math.min(x, obj.x + obj.halfSpan));
          const dy = y - obj.y;
          const d2 = dx * dx + dy * dy;
          const limit = obj.radius + radius;
          if (d2 >= limit * limit) continue;
          if (d2 < 0.0001) { y += limit; continue; }
          const push = limit / Math.sqrt(d2) - 1;
          x += dx * push;
          y += dy * push;
        }
      }
    }
    return { x, y };
  }

  // A house blocks movement at its foundation, but props should avoid the
  // whole painted facade. Otherwise a jar behind a house looks glued to the roof.
  isClearForProp(x: number, y: number, halfWidth: number, height: number): boolean {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cy - 1; j <= cy + 1; j++) {
        const chunk = this.active.get(i + ',' + j);
        if (!chunk) continue;
        for (const obj of chunk.obstacles) {
          if (Math.abs(x - obj.x) > obj.artHalfWidth + halfWidth) continue;
          if (y + 16 > obj.y - obj.artHeight * 0.88 && y - height < obj.y + obj.artHeight * 0.12) return false;
        }
      }
    }
    return true;
  }

  private buildChunk(cx: number, cy: number): MapChunk {
    const chunk: MapChunk = { cx, cy, objects: [], obstacles: [] };
    for (const r of REGIONS) {
      for (const [kind, dx, dy, scale] of DISTRICTS[r.id]) {
        const x = dx + r.x, y = dy + r.y;
        if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) this.place(chunk, kind, x, y, scale);
      }
    }

    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const local = regionAt(x0 + CHUNK / 2, y0 + CHUNK / 2).id;
    const count = local === 'tomb' ? 2 : local === 'town' ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const roll = (n: number) => noise(cx, cy, i * 12 + n);
      let x = x0 + 95 + 320 * roll(1), y = y0 + 75 + 360 * roll(2);
      // Rows of houses carve narrower alleys in town. In the tomb district
      // the centre of every parcel is intentionally kept open for charges.
      if (local === 'town') {
        x = x0 + 121 + (i % 2) * 270 + roll(3) * 29;
        y = y0 + 102 + Math.floor(i / 2) * 254 + roll(4) * 45;
      }
      if (REGIONS.some(r => Math.abs(x - r.x) < 580 && Math.abs(y - r.y) < 348)) continue;
      const type = roll(5);
      const kind: Decoration = local === 'town' ?
        (type < 0.35 ? 'palace' : type < 0.58 ? 'palanquin' : type < 0.82 ? 'house' : 'dead_tree') :
        local === 'tomb' ? (type < 0.48 ? 'statue' : type < 0.71 ? 'bronze' : 'tombstone') :
        (type < 0.28 ? 'dead_tree' : type < 0.56 ? 'tombstone' : type < 0.82 ? 'coffin' : 'house');
      const scale = 0.73 + roll(6) * 0.35;
      if (roadDistance(x, y) < 96 + (ART[kind][1] + ART[kind][2]) * scale) continue;
      if (chunk.obstacles.some(o => Math.hypot(x - o.x, y - o.y) < 148)) continue;
      this.place(chunk, kind, x, y, scale);
    }
    return chunk;
  }

  private place(chunk: MapChunk, kind: Decoration, x: number, y: number, scale: number): void {
    const [h, radius, halfSpan] = ART[kind];
    const height = h * scale;
    const group = new Container();
    group.position.set(x, y);
    group.zIndex = y;
    const sprite = new Sprite(this.baker.getTexture('scenery_' + kind));
    sprite.anchor.set(0.5, 0.88);
    const s = height / sprite.texture.height;
    sprite.scale.set(noise(x, y, 77) > 0.5 ? -s : s, s);
    sprite.tint = kind === 'palace' ? 0xe1d9d9 : 0xc3cfdc;
    group.addChild(softLight(0x030708, Math.max(58, sprite.width * 1.46), height * 0.44, 0.91), sprite);
    if (kind === 'palace' || kind === 'palanquin') {
      const lantern = softLight(0xef4824, sprite.width * 1.42, height * 0.92, 0.15);
      lantern.y = -height * 0.27;
      group.addChild(lantern);
    } else if (kind === 'statue' || kind === 'tombstone') {
      const ghost = softLight(0x4ce6c4, 64, 54, 0.19);
      ghost.position.set(-sprite.width * 0.44, -9);
      group.addChild(ghost);
    }
    chunk.objects.push(group);
    this.scenery.addChild(group);
    chunk.obstacles.push({
      x, y, radius: radius * scale, halfSpan: halfSpan * scale, artHalfWidth: sprite.width / 2, artHeight: height,
    });
  }
}
