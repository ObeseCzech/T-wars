import { describe, expect, it } from 'vitest';
import { fitViewport, screenToWorld } from './viewport.ts';

describe('viewport', () => {
  it('letterboxes a 16:9 world inside a square screen', () => {
    const vp = fitViewport(1000, 1000, 960, 540);
    expect(vp.scale).toBeCloseTo(1000 / 960);
    expect(vp.offsetX).toBeCloseTo(0);
    expect(vp.offsetY).toBeCloseTo((1000 - 540 * vp.scale) / 2);
  });

  it('maps the screen centre back to the world centre', () => {
    const vp = fitViewport(1920, 1200, 960, 540);
    const p = screenToWorld(vp, { x: 960, y: 600 });
    expect(p.x).toBeCloseTo(480);
    expect(p.y).toBeCloseTo(270);
  });
});
