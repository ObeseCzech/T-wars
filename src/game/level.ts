import { AI_PROFILES, type Difficulty } from './ai.ts';
import { cellCapacity } from './energy.ts';
import { distance } from './geometry.ts';
import { createWorld } from './world.ts';
import type { Cell, Owner, World } from './types.ts';

// Levels are data, not code. Each one is a small JSON file in ./levels/, and this file
// turns that JSON into a World. Data files can be edited without touching the rules,
// produced later by a level editor, or downloaded, so they are treated like any input
// from outside: checked field by field before the game trusts them.

/** Every level uses the same playfield; the renderer letterboxes it to any screen. */
export const LEVEL_WIDTH = 960;
export const LEVEL_HEIGHT = 540;

export interface CellSpec {
  x: number;
  y: number;
  radius: number;
  owner: Owner;
  energy: number;
}

export interface LevelDefinition {
  /** Stable identifier, used for saved progress. Never rename it once released. */
  id: string;
  name: string;
  /** One line shown before the level starts. */
  hint: string;
  difficulty: Difficulty;
  cells: CellSpec[];
}

/** Builds a fresh World for a level. Cell ids are 1, 2, 3... in file order. */
export function createLevelWorld(level: LevelDefinition): World {
  const cells: Cell[] = level.cells.map((spec, index) => ({
    id: index + 1,
    pos: { x: spec.x, y: spec.y },
    radius: spec.radius,
    owner: spec.owner,
    energy: spec.energy,
  }));
  return createWorld(LEVEL_WIDTH, LEVEL_HEIGHT, cells);
}

/** Thrown with a message that says which file and field is wrong. */
export class LevelError extends Error {
  override name = 'LevelError';
}

const OWNERS: readonly Owner[] = ['player', 'enemy', 'neutral'];
const MIN_RADIUS = 14;
const MAX_RADIUS = 60;
/** Cells need room for a tentacle and a finger between them. */
const MIN_GAP = 12;

/**
 * Checks untyped JSON and returns a typed level, or throws a LevelError.
 *
 * JSON imports are typed only loosely (`owner` comes back as `string`, not `Owner`), and a
 * typo in a file would otherwise surface as a strange bug mid-game. Checking once at the
 * border means the rest of the code can trust the type completely.
 */
export function parseLevel(data: unknown, source = 'level'): LevelDefinition {
  const fail = (message: string): never => {
    throw new LevelError(`${source}: ${message}`);
  };
  if (!isRecord(data)) return fail('must be a JSON object');

  const id = requireString(data, 'id', fail);
  const name = requireString(data, 'name', fail);
  const hint = requireString(data, 'hint', fail);
  const difficulty = requireString(data, 'difficulty', fail);
  if (!(difficulty in AI_PROFILES)) {
    fail(`difficulty must be one of ${Object.keys(AI_PROFILES).join(', ')}`);
  }
  if (!Array.isArray(data.cells)) return fail('cells must be an array');

  const cells = data.cells.map((raw: unknown, i): CellSpec => {
    const where = `cells[${i}]`;
    if (!isRecord(raw)) return fail(`${where} must be an object`);
    const owner = raw.owner;
    if (typeof owner !== 'string' || !OWNERS.includes(owner as Owner)) {
      return fail(`${where}.owner must be one of ${OWNERS.join(', ')}`);
    }
    const cell: CellSpec = {
      x: requireNumber(raw, 'x', fail, where),
      y: requireNumber(raw, 'y', fail, where),
      radius: requireNumber(raw, 'radius', fail, where),
      owner: owner as Owner,
      energy: requireNumber(raw, 'energy', fail, where),
    };
    if (cell.radius < MIN_RADIUS || cell.radius > MAX_RADIUS) {
      fail(`${where}.radius must be between ${MIN_RADIUS} and ${MAX_RADIUS}`);
    }
    const inside =
      cell.x - cell.radius >= 0 &&
      cell.y - cell.radius >= 0 &&
      cell.x + cell.radius <= LEVEL_WIDTH &&
      cell.y + cell.radius <= LEVEL_HEIGHT;
    if (!inside) fail(`${where} must lie fully inside ${LEVEL_WIDTH}x${LEVEL_HEIGHT}`);
    const capacity = cellCapacity({ id: 0, pos: { x: 0, y: 0 }, ...cell });
    if (cell.energy < 0 || cell.energy > capacity) {
      fail(`${where}.energy must be between 0 and its capacity (${capacity})`);
    }
    return cell;
  });

  cells.forEach((a, i) => {
    cells.slice(i + 1).forEach((b, j) => {
      const gap = distance(a, b) - a.radius - b.radius;
      if (gap < MIN_GAP) fail(`cells[${i}] and cells[${i + 1 + j}] overlap or touch`);
    });
  });
  if (!cells.some((c) => c.owner === 'player')) fail('needs at least one player cell');
  if (!cells.some((c) => c.owner === 'enemy')) fail('needs at least one enemy cell');

  return { id, name, hint, difficulty: difficulty as Difficulty, cells };
}

type Fail = (message: string) => never;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(obj: Record<string, unknown>, key: string, fail: Fail): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.trim() === '') return fail(`${key} must be a text`);
  return value;
}

function requireNumber(obj: Record<string, unknown>, key: string, fail: Fail, where: string) {
  const value = obj[key];
  // Number.isFinite rejects NaN and Infinity as well as non-numbers.
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail(`${where}.${key} must be a number`);
  }
  return value;
}
