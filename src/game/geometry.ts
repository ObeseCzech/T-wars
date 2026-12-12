import { getCell } from './world.ts';
import type { Cell, Tentacle, Vec2, World } from './types.ts';

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function isPointInCell(point: Vec2, cell: Cell): boolean {
  return distance(point, cell.pos) <= cell.radius;
}

/** Returns the cell under a point, or undefined if the point hits empty space. */
export function findCellAt(world: World, point: Vec2): Cell | undefined {
  return world.cells.find((cell) => isPointInCell(point, cell));
}

/** The gap a tentacle has to cover: centre-to-centre distance minus both radii. */
export function edgeDistance(a: Cell, b: Cell): number {
  return Math.max(0, distance(a.pos, b.pos) - a.radius - b.radius);
}

/** Point on the segment from a to b, t = 0..1. */
export function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Shortest distance from point p to the line segment a-b. Used to hit-test tentacles. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  if (lengthSq === 0) return distance(p, a);
  // Project p onto the line, as a fraction t of the segment, then clamp to the segment.
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSq));
  return distance(p, lerpVec(a, b, t));
}

/**
 * Start (edge of the source cell) and tip of a tentacle of the given length.
 * The renderer passes an interpolated length; hit testing passes the real one.
 */
export function tentacleSegment(
  from: Cell,
  to: Cell,
  length: number,
): { start: Vec2; tip: Vec2 } | undefined {
  const total = distance(from.pos, to.pos);
  if (total === 0) return undefined;
  return {
    start: lerpVec(from.pos, to.pos, from.radius / total),
    tip: lerpVec(from.pos, to.pos, (from.radius + length) / total),
  };
}

/** Returns the tentacle closest to a point, if one is within `tolerance` world units. */
export function findTentacleAt(world: World, point: Vec2, tolerance: number): Tentacle | undefined {
  let best: Tentacle | undefined;
  let bestDistance = tolerance;
  for (const tentacle of world.tentacles) {
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;
    const segment = tentacleSegment(from, to, tentacle.length);
    if (!segment) continue;
    const d = distanceToSegment(point, segment.start, segment.tip);
    if (d <= bestDistance) {
      best = tentacle;
      bestDistance = d;
    }
  }
  return best;
}
