import type { Cell, CellId, Tentacle, World } from './types.ts';

export function createWorld(width: number, height: number, cells: Cell[]): World {
  return { width, height, cells, tentacles: [], severed: [], nextTentacleId: 1, time: 0 };
}

export function getCell(world: World, id: CellId): Cell | undefined {
  return world.cells.find((cell) => cell.id === id);
}

/**
 * The live tentacle going the other way between the same two cells (B -> A for A -> B),
 * if there is one. Retracting tentacles do not count: they are already leaving.
 */
export function opposingTentacle(world: World, tentacle: Tentacle): Tentacle | undefined {
  return world.tentacles.find(
    (t) => t.from === tentacle.to && t.to === tentacle.from && t.state !== 'retracting',
  );
}

/**
 * Two tentacles fight when they run between the same cells in opposite directions and
 * their sources belong to different owners. Friendly ones simply pass each other.
 */
export function isHostilePair(world: World, a: Tentacle, b: Tentacle): boolean {
  const ownerA = getCell(world, a.from)?.owner;
  const ownerB = getCell(world, b.from)?.owner;
  return ownerA !== undefined && ownerB !== undefined && ownerA !== ownerB;
}
