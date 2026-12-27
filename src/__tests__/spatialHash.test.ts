import { describe, expect, it } from 'vitest';
import { SpatialHash, type SpatialEntity } from '../core/SpatialHash';

interface DummyNode extends SpatialEntity {
  id: string;
}

describe('SpatialHash', () => {
  it('queries entities accurately across negative and large infinite map coordinates', () => {
    const grid = new SpatialHash<DummyNode>(64);
    const a: DummyNode = { id: 'a', x: -4200, y: 7850, radius: 14, active: true };
    const b: DummyNode = { id: 'b', x: -4175, y: 7860, radius: 14, active: true };
    const far: DummyNode = { id: 'far', x: 1200, y: -3300, radius: 14, active: true };

    grid.insert(a);
    grid.insert(b);
    grid.insert(far);

    const hits = grid.queryRadius(-4190, 7855, 30);
    expect(hits.map((h) => h.id).sort()).toEqual(['a', 'b']);

    const nearest = grid.findNearest(-4205, 7850, 200);
    expect(nearest?.id).toBe('a');
  });
});
