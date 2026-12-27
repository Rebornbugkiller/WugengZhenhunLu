export type RegionId = 'village' | 'town' | 'tomb';

export interface Region {
  id: RegionId;
  name: string;
  x: number;
  y: number;
  color: string;
}

// Keeping all three places in one world coordinate space also means a chest retains
// its coordinates after the scenery around it has been streamed out and back in.
export const REGIONS: Region[] = [
  { id: 'village', name: '荒村义庄', x: 0, y: 0, color: '#aee5d1' },
  { id: 'town', name: '冥婚古镇', x: 4096, y: 0, color: '#ffab93' },
  { id: 'tomb', name: '阴兵古冢', x: 2048, y: -3548, color: '#b5d4fa' },
];

export function regionAt(x: number, y: number): Region {
  let nearest = REGIONS[0];
  let minDist = Infinity;
  for (const r of REGIONS) {
    const d = (x - r.x) ** 2 + (y - r.y) ** 2;
    if (d < minDist) {
      nearest = r;
      minDist = d;
    }
  }
  return nearest;
}

// Weights sum to one even at the three-way junction. Use them for sound and
// spawn composition as well as the ground so no system changes abruptly.
export function regionWeights(x: number, y: number): number[] {
  const distances = REGIONS.map(r => Math.hypot(x - r.x, y - r.y));
  const nearest = Math.min(...distances);
  let sum = 0;
  for (let i = 0; i < distances.length; i++) {
    const t = Math.max(0, 1 - (distances[i] - nearest) / 900);
    distances[i] = t * t * (3 - 2 * t);
    sum += distances[i];
  }
  return distances.map(w => w / sum);
}

export const ROADS = REGIONS.map((a, i) => {
  const b = REGIONS[(i + 1) % REGIONS.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return { a, length, dx: (b.x - a.x) / length, dy: (b.y - a.y) / length };
});

export function roadDistance(x: number, y: number): number {
  let nearest = Infinity;
  for (const { a, length, dx, dy } of ROADS) {
    const along = Math.min(length, Math.max(0, (x - a.x) * dx + (y - a.y) * dy));
    nearest = Math.min(nearest, Math.hypot(x - a.x - dx * along, y - a.y - dy * along));
  }
  return nearest;
}
