import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands.ts';
import { MAX_TENTACLES_PER_CELL, TENTACLE_COST_PER_UNIT, TRANSFER_SHARE } from './constants.ts';
import { cellCapacity, cellRegenRate, tentacleRate } from './energy.ts';
import { update } from './update.ts';
import { createWorld, getCell } from './world.ts';
import type { Cell, Owner, World } from './types.ts';

const DT = 1 / 60;

function runFor(world: World, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) update(world, DT);
}

function cell(id: number, x: number, owner: Owner, energy: number, radius = 20): Cell {
  return { id, pos: { x, y: 100 }, radius, owner, energy };
}

/** Player cell 1 at x=100, target cell 2 at x=300: an edge-to-edge gap of 160 units. */
function duel(targetOwner: Owner, playerEnergy: number, targetEnergy: number): World {
  return createWorld(800, 600, [
    cell(1, 100, 'player', playerEnergy),
    cell(2, 300, targetOwner, targetEnergy),
  ]);
}

function get(world: World, id: number): Cell {
  const found = getCell(world, id);
  if (!found) throw new Error(`no cell ${id}`);
  return found;
}

/** Connects 1 -> 2 and runs (up to 60 simulated seconds) until the tentacle is attached. */
function connectAndAttach(world: World): void {
  expect(applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player')).toEqual({ ok: true });
  const state = () => world.tentacles.find((t) => t.from === 1 && t.to === 2)?.state;
  for (let i = 0; i < 3600 && state() !== 'attached'; i++) update(world, DT);
  expect(state()).toBe('attached');
}

describe('regeneration', () => {
  it('owned cells regenerate at their radius-based rate', () => {
    const world = duel('enemy', 0, 0);
    runFor(world, 2);
    const player = get(world, 1);
    expect(player.energy).toBeCloseTo(cellRegenRate(player) * 2);
    expect(get(world, 2).energy).toBeCloseTo(cellRegenRate(get(world, 2)) * 2);
  });

  it('neutral cells do not regenerate', () => {
    const world = duel('neutral', 0, 5);
    runFor(world, 5);
    expect(get(world, 2).energy).toBe(5);
  });

  it('stops at capacity', () => {
    const world = duel('neutral', 0, 0);
    runFor(world, 600);
    const player = get(world, 1);
    expect(player.energy).toBe(cellCapacity(player));
  });
});

describe('growing costs energy', () => {
  it('charges TENTACLE_COST_PER_UNIT for every unit grown', () => {
    const world = duel('neutral', 40, 10);
    connectAndAttach(world);
    const tentacle = world.tentacles[0];
    // Gap 160 units -> 8 energy invested in the tentacle.
    expect(tentacle?.invested).toBeCloseTo(160 * TENTACLE_COST_PER_UNIT);
  });

  it('fails and retracts when the source runs out on the way, refunding everything', () => {
    // 3 energy buys 60 units, but the gap is 160: the tentacle cannot make it.
    const world = duel('neutral', 3, 10);
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    let longest = 0;
    for (let i = 0; i < 60 && world.tentacles[0]?.state !== 'retracting'; i++) {
      update(world, DT);
      longest = Math.max(longest, world.tentacles[0]?.length ?? 0);
    }
    expect(world.tentacles[0]?.state).toBe('retracting');
    expect(longest).toBeLessThan(160);
    expect(get(world, 1).energy).toBeGreaterThanOrEqual(0); // never negative

    runFor(world, 1);
    expect(world.tentacles).toHaveLength(0);
    const player = get(world, 1);
    // Paid out and fully refunded: only regeneration changed the total. A tick or two
    // of regeneration is spent on growth that is refunded too, hence the loose check.
    expect(player.energy).toBeGreaterThan(3);
    expect(player.energy).toBeLessThanOrEqual(3 + cellRegenRate(player) * 1.5 + 1e-9);
  });
});

describe('attached tentacles move energy', () => {
  it('feed a friendly cell', () => {
    const world = duel('player', 40, 0);
    connectAndAttach(world);
    const before = get(world, 2).energy;
    runFor(world, 1);
    // Target gains the flow plus its own regeneration.
    const expected = before + tentacleRate(get(world, 1)) + cellRegenRate(get(world, 2));
    expect(get(world, 2).energy).toBeCloseTo(expected, 5);
  });

  it('do not waste energy into a full friendly cell', () => {
    const world = duel('player', 30, 40); // radius 20 -> capacity 40, target is full
    connectAndAttach(world);
    const sourceBefore = get(world, 1).energy;
    runFor(world, 1);
    expect(get(world, 2).energy).toBe(40);
    // The source only regenerated; nothing left it.
    expect(get(world, 1).energy).toBeCloseTo(sourceBefore + cellRegenRate(get(world, 1)), 5);
  });

  it('drain a neutral cell and capture it, keeping the overshoot', () => {
    const world = duel('neutral', 30, 1);
    connectAndAttach(world);
    const rate = tentacleRate(get(world, 1));
    runFor(world, 1 / rate + 0.5); // a bit more than the 1 energy needed
    const target = get(world, 2);
    expect(target.owner).toBe('player');
    expect(target.energy).toBeGreaterThan(0);
  });

  it('one tentacle cannot beat an equal enemy cell, two can', () => {
    // A tentacle carries only part of its cell's regeneration, so against a cell of the same
    // size one attacker never catches up. Two attackers together out-pace it.
    expect(TRANSFER_SHARE).toBeLessThan(1);
    expect(2 * TRANSFER_SHARE).toBeGreaterThan(1);
    const world = createWorld(800, 600, [
      cell(1, 100, 'player', 30),
      cell(2, 300, 'enemy', 5),
      { ...cell(3, 300, 'player', 30), pos: { x: 300, y: 300 } },
    ]);
    connectAndAttach(world);
    runFor(world, 20);
    expect(get(world, 2).owner).toBe('enemy');

    applyCommand(world, { type: 'connect', from: 3, to: 2 }, 'player');
    const enemy = get(world, 2);
    const net = 2 * tentacleRate(get(world, 1)) - cellRegenRate(enemy);
    runFor(world, enemy.energy / net + 3); // +3 s for the second tentacle to grow
    expect(get(world, 2).owner).toBe('player');
  });

  it('a sending cell still gains energy slowly', () => {
    const world = duel('neutral', 10, 1000);
    connectAndAttach(world);
    const source = get(world, 1);
    const before = source.energy;
    runFor(world, 2);
    const gained = source.energy - before;
    expect(gained).toBeGreaterThan(0);
    expect(gained).toBeCloseTo((cellRegenRate(source) - tentacleRate(source)) * 2, 5);
  });
});

describe('capture', () => {
  it("retracts the captured cell's own tentacles and refunds them to the new owner", () => {
    const world = createWorld(800, 600, [
      cell(1, 100, 'player', 40, 60), // big: its tentacle out-paces the enemy's regeneration
      cell(2, 300, 'enemy', 0),
      cell(3, 500, 'neutral', 1000),
    ]);
    // Give the enemy cell a tentacle of its own. Building the state directly is
    // quicker than playing enemy commands, and tests may do that.
    world.tentacles.push({
      id: 99,
      from: 2,
      to: 3,
      length: 160,
      prevLength: 160,
      state: 'attached',
      invested: 8,
      travel: 0,
      prevTravel: 0,
    });
    world.nextTentacleId = 100;

    connectAndAttach(world);
    runFor(world, 3);
    expect(get(world, 2).owner).toBe('player');
    // The enemy's old tentacle is gone, its 8 energy returned to cell 2.
    expect(world.tentacles.find((t) => t.id === 99)).toBeUndefined();
    expect(get(world, 2).energy).toBeGreaterThan(8);
  });
});

describe('cut command', () => {
  it('retracts the tentacle and refunds every unit of invested energy', () => {
    // Start below capacity (40) so neither regeneration nor the refund gets capped.
    const world = duel('neutral', 20, 1000);
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    runFor(world, 0.5); // growing, not attached yet: no flow has happened
    const tentacle = world.tentacles[0];
    expect(tentacle?.state).toBe('growing');
    const id = tentacle?.id ?? -1;

    expect(applyCommand(world, { type: 'cut', tentacle: id }, 'player')).toEqual({ ok: true });
    runFor(world, 2);
    expect(world.tentacles).toHaveLength(0);
    const player = get(world, 1);
    // Everything paid for the tentacle came back: only regeneration changed the total.
    expect(player.energy).toBeCloseTo(20 + cellRegenRate(player) * 2.5, 5);
  });

  it.each([{ tentacle: 42, reason: 'unknown tentacle' }])(
    'rejects cutting $tentacle ($reason)',
    ({ tentacle, reason }) => {
      const world = duel('neutral', 40, 10);
      expect(applyCommand(world, { type: 'cut', tentacle }, 'player')).toEqual({
        ok: false,
        reason,
      });
    },
  );

  it("rejects cutting someone else's tentacle", () => {
    const world = duel('enemy', 40, 10);
    world.tentacles.push({
      id: 7,
      from: 2,
      to: 1,
      length: 50,
      prevLength: 50,
      state: 'growing',
      invested: 2.5,
      travel: 0,
      prevTravel: 0,
    });
    expect(applyCommand(world, { type: 'cut', tentacle: 7 }, 'player')).toEqual({
      ok: false,
      reason: 'tentacle is not yours',
    });
  });

  it('rejects cutting a tentacle that is already retracting', () => {
    const world = duel('neutral', 40, 10);
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    applyCommand(world, { type: 'cut', tentacle: 1 }, 'player');
    expect(applyCommand(world, { type: 'cut', tentacle: 1 }, 'player').ok).toBe(false);
  });
});

describe('tentacle slots', () => {
  it(`allows at most ${MAX_TENTACLES_PER_CELL} tentacles per cell`, () => {
    const targets = Array.from({ length: MAX_TENTACLES_PER_CELL + 1 }, (_, i) =>
      cell(i + 2, 200 + i * 60, 'neutral', 10),
    );
    const world = createWorld(800, 600, [cell(1, 100, 'player', 80, 40), ...targets]);
    const results = targets.map((t) =>
      applyCommand(world, { type: 'connect', from: 1, to: t.id }, 'player'),
    );
    expect(results.slice(0, -1).every((r) => r.ok)).toBe(true);
    expect(results.at(-1)).toEqual({ ok: false, reason: 'no free tentacle slots' });
  });
});
