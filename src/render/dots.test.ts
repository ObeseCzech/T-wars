import { describe, expect, it } from 'vitest';
import { dotPositions } from './dots.ts';

describe('dotPositions', () => {
  it('draws exactly one dot per point of energy', () => {
    expect(dotPositions(120, 0, 6)).toHaveLength(6);
    expect(dotPositions(120, 7, 6)).toHaveLength(6);
    expect(dotPositions(120, 0, 5.6)).toHaveLength(6); // rounded, like the cell's number
    expect(dotPositions(120, 0, 0.4)).toEqual([]);
  });

  it('keeps every dot on the tentacle while they slide, in both directions', () => {
    for (const travel of [-45, -3, 0, 13, 999]) {
      for (const d of dotPositions(100, travel, 4)) {
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThan(100);
      }
    }
  });

  it('spreads the dots evenly', () => {
    expect(dotPositions(100, 10, 4)).toEqual([10, 35, 60, 85]);
  });
});
