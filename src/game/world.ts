import type { Cell, CellId, World } from './types.ts';

export function createWorld(width: number, height: number, cells: Cell[]): World {
  return { width, height, cells, tentacles: [], nextTentacleId: 1, time: 0 };
}

export function getCell(world: World, id: CellId): Cell | undefined {
  return world.cells.find((cell) => cell.id === id);
}

/** Milestone 1 board: one player cell, one neutral cell. */
export function createDemoWorld(): World {
  return createWorld(960, 540, [
    { id: 1, pos: { x: 260, y: 270 }, radius: 42, owner: 'player', energy: 20 },
    { id: 2, pos: { x: 700, y: 270 }, radius: 36, owner: 'neutral', energy: 10 },
  ]);
}
