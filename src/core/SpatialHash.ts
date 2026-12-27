export interface SpatialEntity {
  x: number;
  y: number;
  radius: number;
  active: boolean;
}

export class SpatialHash<T extends SpatialEntity> {
  private readonly cellSize: number;
  private readonly buckets = new Map<number, T[]>();
  private readonly activeKeys: number[] = [];

  constructor(cellSize = 64) {
    this.cellSize = cellSize;
  }

  private hashKey(cx: number, cy: number): number {
    // Bias by 32768 cells (~2 million px around origin) to handle negative coordinates cleanly
    return (((cx + 32768) & 0xffff) << 16) | ((cy + 32768) & 0xffff);
  }

  clear(): void {
    for (let i = 0; i < this.activeKeys.length; i++) {
      const bucket = this.buckets.get(this.activeKeys[i]);
      if (bucket) {
        bucket.length = 0;
      }
    }
    this.activeKeys.length = 0;
  }

  insert(entity: T): void {
    if (!entity.active) return;
    const cx = Math.floor(entity.x / this.cellSize);
    const cy = Math.floor(entity.y / this.cellSize);
    const key = this.hashKey(cx, cy);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    if (bucket.length === 0) {
      this.activeKeys.push(key);
    }
    bucket.push(entity);
  }

  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    const pad = radius + this.cellSize * 0.6;
    const minCx = Math.floor((x - pad) / this.cellSize);
    const maxCx = Math.floor((x + pad) / this.cellSize);
    const minCy = Math.floor((y - pad) / this.cellSize);
    const maxCy = Math.floor((y + pad) / this.cellSize);

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.hashKey(cx, cy));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!item.active) continue;
          const dx = item.x - x;
          const dy = item.y - y;
          const limit = radius + item.radius;
          if (dx * dx + dy * dy <= limit * limit) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  findNearest(x: number, y: number, maxRange: number, exclude?: Set<T>): T | null {
    const minCx = Math.floor((x - maxRange) / this.cellSize);
    const maxCx = Math.floor((x + maxRange) / this.cellSize);
    const minCy = Math.floor((y - maxRange) / this.cellSize);
    const maxCy = Math.floor((y + maxRange) / this.cellSize);

    let best: T | null = null;
    let bestDistSq = maxRange * maxRange;

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets.get(this.hashKey(cx, cy));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (!item.active) continue;
          if (exclude && exclude.has(item)) continue;
          const dx = item.x - x;
          const dy = item.y - y;
          const dSq = dx * dx + dy * dy;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            best = item;
          }
        }
      }
    }
    return best;
  }
}
