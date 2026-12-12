import { describe, expect, it } from 'vitest';
import { applyCommand } from './commands.ts';
import { TENTACLE_GROWTH_SPEED } from './constants.ts';
import { edgeDistance } from './geometry.ts';
import { update } from './update.ts';
import { createWorld } from './world.ts';
import type { Cell, World } from './types.ts';

const DT = 1 / 60;

function makeWorld(): World {
  const cells: Cell[] = [
    { id: 1, pos: { x: 100, y: 100 }, radius: 20, owner: 'player', energy: 40 },
    { id: 2, pos: { x: 400, y: 100 }, radius: 20, owner: 'neutral', energy: 10 },
  ];
  return createWorld(800, 600, cells);
}

function runFor(world: World, seconds: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) update(world, DT);
}

describe('connect command', () => {
  it('creates a growing tentacle from a player cell', () => {
    const world = makeWorld();
    expect(applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player')).toEqual({
      ok: true,
    });
    expect(world.tentacles).toHaveLength(1);
    expect(world.tentacles[0]).toMatchObject({ from: 1, to: 2, length: 0, state: 'growing' });
  });

  it.each([
    { from: 1, to: 1, reason: 'cannot connect a cell to itself' },
    { from: 2, to: 1, reason: 'source is not yours' },
    { from: 1, to: 99, reason: 'unknown cell' },
  ])('rejects $from -> $to ($reason)', ({ from, to, reason }) => {
    const world = makeWorld();
    expect(applyCommand(world, { type: 'connect', from, to }, 'player')).toEqual({
      ok: false,
      reason,
    });
    expect(world.tentacles).toHaveLength(0);
  });

  it('rejects a duplicate tentacle', () => {
    const world = makeWorld();
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    const second = applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    expect(second.ok).toBe(false);
    expect(world.tentacles).toHaveLength(1);
  });
});

describe('tentacle growth', () => {
  it('grows at TENTACLE_GROWTH_SPEED per second', () => {
    const world = makeWorld();
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    runFor(world, 0.5);
    expect(world.tentacles[0]?.length).toBeCloseTo(TENTACLE_GROWTH_SPEED * 0.5);
    expect(world.tentacles[0]?.state).toBe('growing');
  });

  it('stops exactly at the target cell and becomes attached', () => {
    const world = makeWorld();
    applyCommand(world, { type: 'connect', from: 1, to: 2 }, 'player');
    runFor(world, 10); // far longer than needed

    const [a, b] = world.cells as [Cell, Cell];
    const tentacle = world.tentacles[0];
    expect(tentacle?.state).toBe('attached');
    expect(tentacle?.length).toBe(edgeDistance(a, b)); // 300 - 20 - 20 = 260, no overshoot
  });
});
