import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands.ts';
import { TENTACLE_COST_PER_UNIT, TENTACLE_UNITS_PER_ENERGY } from './constants.ts';
import { cellRegenRate, tentacleRate } from './energy.ts';
import {
  findTentacleCrossings,
  segmentIntersection,
  TENTACLE_LANE_OFFSET,
  tentacleLane,
} from './geometry.ts';
import { update } from './update.ts';
import { createWorld, getCell } from './world.ts';
import type { Cell, Faction, Owner, Tentacle, World } from './types.ts';

// Tests for the Milestone 4 rules: energy dots, clashing tentacles and slashing.

const DT = 1 / 60;

function runFor(world: World, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) update(world, DT);
}

function cell(id: number, x: number, owner: Owner, energy: number, radius = 20): Cell {
  return { id, pos: { x, y: 100 }, radius, owner, energy };
}

/** Cell 1 at x=100 and cell 2 at x=300, both radius 20: an edge-to-edge gap of 160. */
function pair(owner1: Owner, energy1: number, owner2: Owner, energy2: number): World {
  return createWorld(800, 600, [cell(1, 100, owner1, energy1), cell(2, 300, owner2, energy2)]);
}

function get(world: World, id: number): Cell {
  const found = getCell(world, id);
  if (!found) throw new Error(`no cell ${id}`);
  return found;
}

function tentacleFrom(world: World, from: number): Tentacle | undefined {
  return world.tentacles.find((t) => t.from === from);
}

function connect(world: World, from: number, to: number, actor: Faction): void {
  expect(applyCommand(world, { type: 'connect', from, to }, actor)).toEqual({ ok: true });
}

/** Runs until `done` is true, failing the test after `seconds` of simulated time. */
function runUntil(world: World, done: () => boolean, seconds = 60): void {
  for (let i = 0; i < seconds / DT && !done(); i++) update(world, DT);
  expect(done()).toBe(true);
}

describe('energy dots', () => {
  it('a tentacle holds exactly one energy per TENTACLE_UNITS_PER_ENERGY of length', () => {
    const world = pair('player', 40, 'neutral', 1000);
    connect(world, 1, 2, 'player');
    for (let i = 0; i < 40; i++) {
      update(world, DT);
      const t = tentacleFrom(world, 1);
      expect(t?.invested).toBeCloseTo((t?.length ?? 0) / TENTACLE_UNITS_PER_ENERGY);
    }
  });

  it('dots travel by TENTACLE_UNITS_PER_ENERGY for every energy that flows', () => {
    const world = pair('player', 60, 'neutral', 1000);
    connect(world, 1, 2, 'player');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached');
    const before = tentacleFrom(world, 1)?.travel ?? 0;
    runFor(world, 1);
    const travelled = (tentacleFrom(world, 1)?.travel ?? 0) - before;
    const rate = tentacleRate(get(world, 1));
    expect(travelled).toBeCloseTo(rate * TENTACLE_UNITS_PER_ENERGY, 0);
  });
});

describe('clashing tentacles', () => {
  it('meet in the middle when two hostile cells attack each other at once', () => {
    const world = pair('player', 60, 'enemy', 60);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'enemy');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'clashing');
    const a = tentacleFrom(world, 1);
    const b = tentacleFrom(world, 2);
    expect(b?.state).toBe('clashing');
    // Within one tick of growth of the middle (the tentacles grow in turn each tick).
    expect(Math.abs((a?.length ?? 0) - 80)).toBeLessThanOrEqual(3);
    expect((a?.length ?? 0) + (b?.length ?? 0)).toBeCloseTo(160);
  });

  it('hold the front between equal cells, each paying its rate into the fight', () => {
    // Below capacity (40), so regeneration is not capped away.
    const world = pair('player', 35, 'enemy', 35);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'enemy');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'clashing');
    const front = tentacleFrom(world, 1)?.length ?? 0;
    const energy = get(world, 1).energy;
    runFor(world, 2);
    expect(tentacleFrom(world, 1)?.length).toBeCloseTo(front);
    const source = get(world, 1);
    const expected = energy + (cellRegenRate(source) - tentacleRate(source)) * 2;
    expect(get(world, 1).energy).toBeCloseTo(expected, 1);
  });

  it('the bigger cell pushes harder: the smaller is pushed back, the winner attaches', () => {
    const world = createWorld(800, 600, [
      cell(1, 100, 'player', 60, 30),
      cell(2, 310, 'enemy', 30),
    ]);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'enemy');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'clashing');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached');
    expect(tentacleFrom(world, 1)?.length).toBeCloseTo(160); // 210 apart, radii 30 + 20
    // The loser's tentacle was pushed all the way back and is gone.
    runFor(world, DT);
    expect(tentacleFrom(world, 2)).toBeUndefined();
    // The winner's tentacle holds the energy of its full length.
    expect(tentacleFrom(world, 1)?.invested).toBeCloseTo(160 * TENTACLE_COST_PER_UNIT);
  });

  it('a counter-attack meets an attached tentacle and stops its drain', () => {
    const world = pair('player', 60, 'enemy', 60);
    connect(world, 1, 2, 'player');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached');
    connect(world, 2, 1, 'enemy');
    update(world, DT);
    expect(tentacleFrom(world, 1)?.state).toBe('clashing');
    expect(tentacleFrom(world, 2)?.state).toBe('clashing');
  });

  it('end when the rival is cut: the survivor grows on and attaches', () => {
    const world = pair('player', 60, 'enemy', 60);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'enemy');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'clashing');
    const rival = tentacleFrom(world, 2);
    expect(applyCommand(world, { type: 'cut', tentacle: rival?.id ?? -1 }, 'enemy').ok).toBe(true);
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached', 5);
  });

  it('never happen between friendly cells: both tentacles attach', () => {
    const world = pair('player', 60, 'player', 60);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'player');
    runFor(world, 2);
    expect(world.tentacles.map((t) => t.state)).toEqual(['attached', 'attached']);
  });
});

describe('cutting at a point', () => {
  /** Player cell 1 attached to cell 2, which has `targetEnergy` and does not regenerate. */
  function attachedTo(targetOwner: Owner, targetEnergy: number): World {
    const world = pair('player', 30, targetOwner, targetEnergy);
    connect(world, 1, 2, 'player');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached');
    return world;
  }

  it('returns the part behind the cut and delivers the part ahead to the target', () => {
    const world = attachedTo('neutral', 1000);
    const tentacle = tentacleFrom(world, 1);
    const invested = tentacle?.invested ?? 0;
    const source = get(world, 1).energy;
    const target = get(world, 2).energy;
    // Cut a quarter of the way along: 1/4 returns, 3/4 hits the target.
    const cut = { type: 'cut' as const, tentacle: tentacle?.id ?? -1, at: 40 };
    expect(applyCommand(world, cut, 'player')).toEqual({ ok: true });
    expect(world.severed).toHaveLength(1);
    runFor(world, 2);
    expect(world.tentacles).toHaveLength(0);
    expect(world.severed).toHaveLength(0);
    const regen = cellRegenRate(get(world, 1)) * 2;
    expect(get(world, 1).energy).toBeCloseTo(source + invested * 0.25 + regen, 5);
    expect(get(world, 2).energy).toBeCloseTo(target - invested * 0.75, 5);
  });

  it('a cut next to the source can capture the target with the delivered energy', () => {
    const world = attachedTo('neutral', 5);
    // The flow is draining it too, so give it a top-up to make the cut decide it.
    get(world, 2).energy = 6;
    const tentacle = tentacleFrom(world, 1);
    applyCommand(world, { type: 'cut', tentacle: tentacle?.id ?? -1, at: 0 }, 'player');
    runFor(world, 1);
    // 8 energy delivered into a cell holding 6: captured with 2 left over, plus a little
    // regeneration since it became ours.
    expect(get(world, 2).owner).toBe('player');
    expect(get(world, 2).energy).toBeGreaterThan(2 - 1e-9);
    expect(get(world, 2).energy).toBeLessThan(2 + cellRegenRate(get(world, 2)));
  });

  it('feeds a friendly target with the part ahead of the cut', () => {
    const world = attachedTo('player', 10);
    const before = get(world, 2).energy;
    const tentacle = tentacleFrom(world, 1);
    applyCommand(world, { type: 'cut', tentacle: tentacle?.id ?? -1, at: 0 }, 'player');
    runFor(world, 1);
    expect(get(world, 2).energy).toBeGreaterThan(before + 7);
  });

  it('loses the part ahead of the cut when the tentacle is clashing', () => {
    const world = pair('player', 60, 'enemy', 60);
    connect(world, 1, 2, 'player');
    connect(world, 2, 1, 'enemy');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'clashing');
    const tentacle = tentacleFrom(world, 1);
    applyCommand(world, { type: 'cut', tentacle: tentacle?.id ?? -1, at: 40 }, 'player');
    expect(world.severed).toHaveLength(0);
    expect(tentacleFrom(world, 1)?.length).toBe(40);
  });
});

describe('slash geometry', () => {
  it('finds where two segments cross, and nothing for parallel or short ones', () => {
    const hit = segmentIntersection(
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 4, y: -5 },
      { x: 4, y: 5 },
    );
    expect(hit?.t).toBeCloseTo(0.4);
    expect(hit?.u).toBeCloseTo(0.5);
    expect(
      segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 }),
    ).toBeUndefined();
    expect(
      segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 4, y: 1 }, { x: 4, y: 5 }),
    ).toBeUndefined();
  });

  it('reports which tentacle a stroke crossed and how far along', () => {
    const world = pair('player', 60, 'neutral', 1000);
    connect(world, 1, 2, 'player');
    runUntil(world, () => tentacleFrom(world, 1)?.state === 'attached');
    // The tentacle runs from x=120 to x=280 along y=100. A vertical stroke at x=160.
    const hits = findTentacleCrossings(world, { x: 160, y: 80 }, { x: 160, y: 120 });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.at).toBeCloseTo(40);
    // A stroke beyond the tip of a shorter tentacle misses.
    expect(findTentacleCrossings(world, { x: 300, y: 80 }, { x: 300, y: 120 })).toHaveLength(0);
  });

  it('keeps hostile opposing tentacles on one line and friendly ones in lanes', () => {
    const hostile = pair('player', 60, 'enemy', 60);
    connect(hostile, 1, 2, 'player');
    connect(hostile, 2, 1, 'enemy');
    const [a] = hostile.tentacles;
    expect(a && tentacleLane(hostile, a)).toBe(0);

    const friendly = pair('player', 60, 'player', 60);
    connect(friendly, 1, 2, 'player');
    connect(friendly, 2, 1, 'player');
    const [b] = friendly.tentacles;
    expect(b && tentacleLane(friendly, b)).toBe(TENTACLE_LANE_OFFSET);
  });
});
