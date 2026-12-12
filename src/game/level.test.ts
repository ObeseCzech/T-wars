import { describe, expect, it } from 'vitest';
import { cellCapacity } from './energy.ts';
import { createLevelWorld, LevelError, parseLevel } from './level.ts';
import { LEVELS } from './levels/index.ts';
import { AI_PROFILES, type Difficulty } from './ai.ts';
import { createMatch, stepMatch } from './match.ts';

const valid = {
  id: 'test',
  name: 'Test',
  hint: 'A hint.',
  difficulty: 'easy',
  cells: [
    { x: 100, y: 100, radius: 30, owner: 'player', energy: 20 },
    { x: 400, y: 100, radius: 30, owner: 'enemy', energy: 20 },
  ],
};

/** A copy of the valid level with one cell field changed. */
function withCell(index: number, patch: Record<string, unknown>): unknown {
  return { ...valid, cells: valid.cells.map((c, i) => (i === index ? { ...c, ...patch } : c)) };
}

describe('parseLevel', () => {
  it('accepts a valid level and builds a world with ids 1, 2, 3...', () => {
    const level = parseLevel(valid);
    const world = createLevelWorld(level);
    expect(world.cells.map((c) => [c.id, c.owner])).toEqual([
      [1, 'player'],
      [2, 'enemy'],
    ]);
  });

  it.each([
    ['not an object', [], 'must be a JSON object'],
    ['missing name', { ...valid, name: undefined }, 'name must be a text'],
    ['unknown difficulty', { ...valid, difficulty: 'brutal' }, 'difficulty must be one of'],
    ['typo in owner', withCell(0, { owner: 'playr' }), 'cells[0].owner must be one of'],
    ['text instead of number', withCell(1, { x: '400' }), 'cells[1].x must be a number'],
    ['outside the board', withCell(1, { x: 950 }), 'must lie fully inside'],
    ['too much energy', withCell(0, { energy: 61 }), 'between 0 and its capacity (60)'],
    ['overlapping cells', withCell(1, { x: 150 }), 'cells[0] and cells[1] overlap'],
    ['no enemy', withCell(1, { owner: 'neutral' }), 'needs at least one enemy cell'],
  ])('rejects %s', (_, data, message) => {
    expect(() => parseLevel(data, 'my-level.json')).toThrow(LevelError);
    // The message names the file first, then the problem.
    expect(() => parseLevel(data, 'my-level.json')).toThrow(/^my-level\.json: /);
    expect(() => parseLevel(data, 'my-level.json')).toThrow(message);
  });
});

describe('the campaign', () => {
  it('has unique level ids (saved progress depends on them)', () => {
    const ids = LEVELS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gets harder, never easier', () => {
    const rank: Record<Difficulty, number> = { easy: 0, normal: 1, hard: 2 };
    const ranks = LEVELS.map((l) => rank[l.difficulty]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  it('starts every cell within its capacity', () => {
    for (const level of LEVELS) {
      for (const cell of createLevelWorld(level).cells) {
        expect(cell.energy).toBeLessThanOrEqual(cellCapacity(cell));
      }
    }
  });

  // The two tests below play whole levels headless, at 60 ticks per simulated second.
  // That is ~36 000 ticks per level and still runs in well under a second.
  const DT = 1 / 60;
  const play = (match: ReturnType<typeof createMatch>, seconds: number) => {
    for (let t = 0; t < seconds && match.outcome === 'playing'; t += DT) stepMatch(match, DT);
    return match.outcome;
  };

  it.each(LEVELS.map((l) => [l.id, l] as const))(
    '%s: the enemy attacks, so doing nothing loses',
    (_, level) => {
      expect(play(createMatch(level), 600)).toBe('lost');
    },
  );

  it.each(LEVELS.map((l) => [l.id, l] as const))(
    '%s: can be won (the AI, playing your side, beats it)',
    (_, level) => {
      const profiles: Difficulty[] = ['easy', 'normal', 'hard'];
      const winners = profiles.filter(
        (p) => play(createMatch(level, { autoplayPlayer: AI_PROFILES[p] }), 600) === 'won',
      );
      expect(winners.length).toBeGreaterThan(0);
    },
  );
});
