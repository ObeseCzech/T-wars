import { describe, expect, it } from 'vitest';
import { createMatch, getOutcome, stepMatch } from './match.ts';
import { parseLevel } from './level.ts';
import { createWorld } from './world.ts';
import type { Cell, Owner } from './types.ts';

const DT = 1 / 60;

function cell(id: number, owner: Owner): Cell {
  return { id, pos: { x: id * 100, y: 100 }, radius: 20, owner, energy: 10 };
}

const level = parseLevel({
  id: 'duel',
  name: 'Duel',
  hint: '-',
  difficulty: 'easy',
  cells: [
    { x: 100, y: 270, radius: 45, owner: 'player', energy: 60 },
    { x: 260, y: 270, radius: 20, owner: 'enemy', energy: 1 },
  ],
});

describe('getOutcome', () => {
  it.each([
    [['player', 'enemy', 'neutral'], 'playing'],
    [['player', 'neutral'], 'won'],
    [['enemy', 'neutral'], 'lost'],
  ] as const)('%j -> %s', (owners, outcome) => {
    const world = createWorld(
      960,
      540,
      owners.map((o, i) => cell(i + 1, o)),
    );
    expect(getOutcome(world)).toBe(outcome);
  });
});

describe('stepMatch', () => {
  it('applies player commands, detects the win, then stops changing', () => {
    const match = createMatch(level);
    stepMatch(match, DT, [{ type: 'connect', from: 1, to: 2 }]);
    expect(match.world.tentacles).toHaveLength(1);

    for (let i = 0; i < 600 && match.outcome === 'playing'; i++) stepMatch(match, DT);
    expect(match.outcome).toBe('won');

    const frozenAt = match.world.time;
    stepMatch(match, DT, [{ type: 'connect', from: 2, to: 1 }]);
    expect(match.world.time).toBe(frozenAt);
  });

  it('reports commands the rules refuse, with who sent them', () => {
    const match = createMatch(level);
    const rejected: string[] = [];
    stepMatch(match, DT, [{ type: 'connect', from: 2, to: 1 }], (result, actor) => {
      rejected.push(`${actor}: ${result.reason}`);
    });
    expect(rejected).toEqual(['player: source is not yours']);
  });

  it('gives the enemy AI its commands after its first-move delay', () => {
    const match = createMatch(level);
    // A rich enemy next to an almost empty player cell: an attack it will surely make.
    const [player, enemy] = match.world.cells as [Cell, Cell];
    player.energy = 1;
    player.radius = 20;
    enemy.radius = 60; // big enough that one tentacle out-paces the player's regeneration
    enemy.energy = 100;
    const enemyTentacles = () => match.world.tentacles.filter((t) => t.from === 2).length;
    const enemyAi = match.ais[0];
    if (!enemyAi) throw new Error('match has no enemy AI');
    const delay = enemyAi.profile.firstThinkDelay;
    for (let t = 0; t < delay - 0.1; t += DT) stepMatch(match, DT);
    expect(enemyTentacles()).toBe(0);
    for (let t = 0; t < 0.2; t += DT) stepMatch(match, DT);
    expect(enemyTentacles()).toBe(1);
  });
});
