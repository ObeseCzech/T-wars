import type { Cell, Vec2, World } from './types.ts';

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
