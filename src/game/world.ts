import type { Cell, CellId, World } from './types.ts';

export function createWorld(width: number, height: number, cells: Cell[]): World {
  return { width, height, cells, tentacles: [], nextTentacleId: 1, time: 0 };
}

export function getCell(world: World, id: CellId): Cell | undefined {
  return world.cells.find((cell) => cell.id === id);
}
