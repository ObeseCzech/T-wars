import type { Cell, CellId, World } from './types.ts';

export function createWorld(width: number, height: number, cells: Cell[]): World {
  return { width, height, cells, tentacles: [], nextTentacleId: 1, time: 0 };
}

export function getCell(world: World, id: CellId): Cell | undefined {
  return world.cells.find((cell) => cell.id === id);
}

/**
 * Milestone 2 sandbox board: your cell on the left, three neutral cells to grab,
 * and one enemy cell on the right. The enemy has no AI yet (Milestone 3); it only
 * regenerates, so it is a target that fights back by getting harder to capture.
 */
export function createDemoWorld(): World {
  return createWorld(960, 540, [
    { id: 1, pos: { x: 160, y: 270 }, radius: 42, owner: 'player', energy: 50 },
    { id: 2, pos: { x: 400, y: 120 }, radius: 28, owner: 'neutral', energy: 8 },
    { id: 3, pos: { x: 400, y: 420 }, radius: 28, owner: 'neutral', energy: 12 },
    { id: 4, pos: { x: 560, y: 270 }, radius: 34, owner: 'neutral', energy: 20 },
    { id: 5, pos: { x: 800, y: 270 }, radius: 40, owner: 'enemy', energy: 40 },
  ]);
}
