import { getCell, isHostilePair } from './world.ts';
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

/** How far apart two tentacles running between the same cells in opposite directions are drawn. */
export const TENTACLE_LANE_OFFSET = 5;

/**
 * When A and B have tentacles to each other, both would sit on the same line and hide one
 * another. Hostile ones are meant to meet head-on (they clash), so they stay on the line.
 * Friendly ones, or one that is retracting, keep to their own side like two-way traffic:
 * returns how far to shift this one.
 */
export function tentacleLane(world: World, tentacle: Tentacle): number {
  const opposite = world.tentacles.find((t) => t.from === tentacle.to && t.to === tentacle.from);
  if (!opposite) return 0;
  const headOn =
    tentacle.state !== 'retracting' &&
    opposite.state !== 'retracting' &&
    isHostilePair(world, tentacle, opposite);
  return headOn ? 0 : TENTACLE_LANE_OFFSET;
}

/**
 * Start and end of a stretch of tentacle between two cells, `offset` to `offset + length`
 * world units from the source's edge. For a normal tentacle offset is 0 and the end is
 * its tip; a severed piece has an offset. The renderer passes interpolated values; the
 * slash test passes the real ones. `lane` shifts the whole segment sideways (to the
 * right of its direction), see tentacleLane.
 */
export function tentacleSegment(
  from: Cell,
  to: Cell,
  length: number,
  lane = 0,
  offset = 0,
): { start: Vec2; tip: Vec2 } | undefined {
  const total = distance(from.pos, to.pos);
  if (total === 0) return undefined;
  // Unit vector pointing to the right of the direction from -> to, scaled by the lane.
  const shift = {
    x: (-(to.pos.y - from.pos.y) / total) * lane,
    y: ((to.pos.x - from.pos.x) / total) * lane,
  };
  const start = lerpVec(from.pos, to.pos, (from.radius + offset) / total);
  const tip = lerpVec(from.pos, to.pos, (from.radius + offset + length) / total);
  return {
    start: { x: start.x + shift.x, y: start.y + shift.y },
    tip: { x: tip.x + shift.x, y: tip.y + shift.y },
  };
}

/**
 * Where two segments p1-p2 and q1-q2 cross, as fractions along each (0..1), or undefined.
 *
 * Both segments are written as "start + fraction × direction". Setting them equal gives
 * two equations with two unknowns; the 2D cross product solves them. If the cross
 * product of the directions is 0 the segments are parallel and never cross at one point.
 */
export function segmentIntersection(
  p1: Vec2,
  p2: Vec2,
  q1: Vec2,
  q2: Vec2,
): { t: number; u: number } | undefined {
  const r = { x: p2.x - p1.x, y: p2.y - p1.y };
  const s = { x: q2.x - q1.x, y: q2.y - q1.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (denominator === 0) return undefined;
  const qp = { x: q1.x - p1.x, y: q1.y - p1.y };
  const t = (qp.x * s.y - qp.y * s.x) / denominator;
  const u = (qp.x * r.y - qp.y * r.x) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return undefined;
  return { t, u };
}

/**
 * Every tentacle that the slash stroke a-b crosses, with the distance from the source's
 * edge where it was crossed. Retracting tentacles are skipped: there is nothing to cut.
 */
export function findTentacleCrossings(
  world: World,
  a: Vec2,
  b: Vec2,
): { tentacle: Tentacle; at: number }[] {
  const hits: { tentacle: Tentacle; at: number }[] = [];
  for (const tentacle of world.tentacles) {
    if (tentacle.state === 'retracting' || tentacle.length <= 0) continue;
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;
    const segment = tentacleSegment(from, to, tentacle.length, tentacleLane(world, tentacle));
    if (!segment) continue;
    const hit = segmentIntersection(a, b, segment.start, segment.tip);
    if (hit) hits.push({ tentacle, at: hit.u * tentacle.length });
  }
  return hits;
}
