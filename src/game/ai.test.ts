import { describe, expect, it } from 'vitest';
import { AI_PROFILES, createAiPlayer, planMoves, tickAi, type AiProfile } from './ai.ts';
import { applyCommand } from './commands.ts';
import { createWorld } from './world.ts';
import type { Cell, Owner, Tentacle, World } from './types.ts';

function cell(id: number, x: number, owner: Owner, energy: number, radius = 30, y = 270): Cell {
  return { id, pos: { x, y }, radius, owner, energy };
}

function attached(id: number, from: number, to: number): Tentacle {
  return {
    id,
    from,
    to,
    length: 100,
    prevLength: 100,
    state: 'attached',
    invested: 5,
    travel: 0,
    prevTravel: 0,
  };
}

/** A test profile: one action per decision, no reserve, no defence, no aggression bonus. */
const plain: AiProfile = {
  ...AI_PROFILES.normal,
  reserve: 0,
  reinforces: false,
  retreats: false,
  snipes: false,
  counters: false,
};

describe('planMoves: expanding', () => {
  it('takes the cheapest valuable neutral first', () => {
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 60),
      cell(2, 250, 'neutral', 5), // close and cheap
      cell(3, 800, 'neutral', 5), // same value, much further away
    ]);
    expect(planMoves(world, 'enemy', plain)).toEqual([{ type: 'connect', from: 1, to: 2 }]);
  });

  it('prefers a bigger prize when the cost is similar', () => {
    const world = createWorld(960, 540, [
      cell(1, 480, 'enemy', 60),
      cell(2, 300, 'neutral', 10, 20),
      cell(3, 660, 'neutral', 10, 40),
    ]);
    expect(planMoves(world, 'enemy', plain)).toEqual([{ type: 'connect', from: 1, to: 3 }]);
  });

  it('keeps its reserve instead of spending everything', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'enemy', 30), cell(2, 400, 'neutral', 1)]);
    // Growing to cell 2 costs about 12. Capacity is 60, so a 50 % reserve leaves nothing.
    expect(planMoves(world, 'enemy', { ...plain, reserve: 0.5 })).toEqual([]);
    expect(planMoves(world, 'enemy', plain)).toHaveLength(1);
  });

  it('does not start a fight it cannot finish', () => {
    // A small cell alone against a full big one would run dry halfway.
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 20, 20),
      cell(2, 300, 'player', 100, 50),
    ]);
    expect(planMoves(world, 'enemy', plain)).toEqual([]);
  });

  it('never targets its own cells or repeats an existing tentacle', () => {
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 60),
      cell(2, 250, 'enemy', 60),
      cell(3, 400, 'neutral', 5),
    ]);
    world.tentacles.push(attached(1, 1, 3), attached(2, 2, 3));
    expect(planMoves(world, 'enemy', plain)).toEqual([]);
  });

  it('respects maxActionsPerThink, one new tentacle per cell per decision', () => {
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 60),
      cell(2, 100, 'enemy', 50, 30, 450),
      cell(3, 250, 'neutral', 5),
      cell(4, 250, 'neutral', 5, 30, 450),
    ]);
    expect(planMoves(world, 'enemy', { ...plain, maxActionsPerThink: 5 })).toEqual([
      { type: 'connect', from: 1, to: 3 },
      { type: 'connect', from: 2, to: 4 },
    ]);
    expect(planMoves(world, 'enemy', plain)).toHaveLength(1);
  });

  it('weighs attacking the opponent by aggression', () => {
    const world = createWorld(960, 540, [
      cell(1, 480, 'enemy', 60, 60), // big enough to out-pace the player cell alone
      cell(2, 330, 'neutral', 5),
      cell(3, 630, 'player', 5),
    ]);
    const timid = planMoves(world, 'enemy', { ...plain, aggression: 0.5 });
    const bold = planMoves(world, 'enemy', { ...plain, aggression: 2 });
    expect(timid).toEqual([{ type: 'connect', from: 1, to: 2 }]);
    expect(bold).toEqual([{ type: 'connect', from: 1, to: 3 }]);
  });
  it('focus fire: joins an attack on a strong cell instead of opening a new front', () => {
    const make = () =>
      createWorld(960, 540, [
        cell(1, 700, 'enemy', 0),
        cell(2, 300, 'enemy', 60),
        cell(3, 500, 'player', 50, 25), // two attackers out-pace it, one does not
        cell(4, 300, 'neutral', 20, 20, 90), // weaker prize at the same distance
      ]);
    // Alone, the neutral cell is the better deal.
    expect(planMoves(make(), 'enemy', plain)).toEqual([{ type: 'connect', from: 2, to: 4 }]);
    // Once cell 1 is already draining the player cell, joining in halves the cost.
    const sieged = make();
    sieged.tentacles.push(attached(1, 1, 3));
    expect(planMoves(sieged, 'enemy', plain)).toEqual([{ type: 'connect', from: 2, to: 3 }]);
  });
});

describe('planMoves: sniping', () => {
  it('cuts an attack at the base when the tentacle alone can capture the target', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'enemy', 30), cell(2, 400, 'player', 3)]);
    world.tentacles.push(attached(4, 1, 2)); // holds 5 energy, target has 3
    const moves = planMoves(world, 'enemy', { ...plain, snipes: true });
    expect(moves[0]).toEqual({ type: 'cut', tentacle: 4, at: 0 });
  });

  it('keeps draining when the tentacle holds too little to capture', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'enemy', 30), cell(2, 400, 'player', 20)]);
    world.tentacles.push(attached(4, 1, 2));
    const moves = planMoves(world, 'enemy', { ...plain, snipes: true });
    expect(moves.some((m) => m.type === 'cut')).toBe(false);
  });
});

/** Cell 2 of a world (throws if it is missing, which would be a broken test). */
function get2(world: World): Cell {
  const found = world.cells.find((c) => c.id === 2);
  if (!found) throw new Error('no cell 2');
  return found;
}

describe('planMoves: defending', () => {
  /** Enemy cell 2 is under attack from player cells 3 and 4; enemy cell 1 is safe and rich. */
  function siege(energyOf2: number): World {
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 60),
      cell(2, 400, 'enemy', energyOf2),
      cell(3, 700, 'player', 60, 50),
      cell(4, 700, 'player', 60, 50, 450),
      cell(5, 400, 'neutral', 50, 20, 60),
    ]);
    world.tentacles.push(attached(1, 3, 2), attached(2, 4, 2));
    return world;
  }

  it('reinforces a cell under attack from a safe cell', () => {
    const world = siege(40);
    const moves = planMoves(world, 'enemy', { ...plain, reinforces: true });
    expect(moves[0]).toEqual({ type: 'connect', from: 1, to: 2 });
  });

  it('retreats: a cell about to fall cuts its attack and takes the energy back', () => {
    const world = siege(3);
    world.tentacles.push(attached(9, 2, 5));
    const moves = planMoves(world, 'enemy', { ...plain, retreats: true });
    expect(moves[0]).toEqual({ type: 'cut', tentacle: 9 });
  });

  it('counters: a cell bigger than its attacker sends a tentacle back to clash', () => {
    const world = siege(80);
    get2(world).radius = 55; // bigger than the attackers (50), so it pushes harder
    const moves = planMoves(world, 'enemy', { ...plain, counters: true });
    expect(moves[0]).toEqual({ type: 'connect', from: 2, to: 3 });
  });

  it('does not counter an attacker that would win the clash', () => {
    const world = siege(40);
    const moves = planMoves(world, 'enemy', { ...plain, counters: true });
    expect(moves.some((m) => m.type === 'connect' && m.from === 2)).toBe(false);
  });

  it('tidies up feeding tentacles once the target is safe', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'enemy', 30), cell(2, 400, 'enemy', 30)]);
    world.tentacles.push(attached(5, 1, 2));
    expect(planMoves(world, 'enemy', plain)).toEqual([{ type: 'cut', tentacle: 5 }]);
  });
});

describe('the AI plays by the same rules', () => {
  it('every command it plans is accepted by applyCommand', () => {
    const world = createWorld(960, 540, [
      cell(1, 100, 'enemy', 60),
      cell(2, 300, 'neutral', 5),
      cell(3, 500, 'neutral', 8),
      cell(4, 800, 'player', 20),
    ]);
    for (const command of planMoves(world, 'enemy', AI_PROFILES.hard)) {
      expect(applyCommand(world, command, 'enemy')).toEqual({ ok: true });
    }
  });

  it('plays either side', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'player', 60), cell(2, 250, 'neutral', 5)]);
    expect(planMoves(world, 'player', plain)).toEqual([{ type: 'connect', from: 1, to: 2 }]);
    expect(planMoves(world, 'enemy', plain)).toEqual([]); // owns nothing, does nothing
  });

  it('is deterministic: same position, same plan', () => {
    const make = () =>
      createWorld(960, 540, [
        cell(1, 100, 'enemy', 60),
        cell(2, 300, 'neutral', 5),
        cell(3, 300, 'neutral', 5, 30, 400),
      ]);
    expect(planMoves(make(), 'enemy', AI_PROFILES.hard)).toEqual(
      planMoves(make(), 'enemy', AI_PROFILES.hard),
    );
  });
});

describe('tickAi: reaction time', () => {
  it('waits firstThinkDelay, then decides every thinkInterval', () => {
    const world = createWorld(960, 540, [cell(1, 100, 'enemy', 60), cell(2, 250, 'neutral', 5)]);
    const profile = { ...plain, firstThinkDelay: 1, thinkInterval: 0.5 };
    const ai = createAiPlayer('enemy', profile);
    const decisionsAt: number[] = [];
    for (let tick = 1; tick <= 120; tick++) {
      // The commands are not applied, so every decision plans the same connect again.
      // We only record WHEN it decides.
      if (tickAi(ai, world, 1 / 60).length > 0) decisionsAt.push(tick);
    }
    expect(decisionsAt).toEqual([60, 90, 120]);
  });
});
