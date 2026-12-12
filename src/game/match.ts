import { AI_PROFILES, createAiPlayer, tickAi, type AiPlayer } from './ai.ts';
import { applyCommand, type CommandResult } from './commands.ts';
import { createLevelWorld, type LevelDefinition } from './level.ts';
import { update } from './update.ts';
import type { Command, Faction, World } from './types.ts';

// A match is one attempt at one level: the world, the AI opponent, and the result.
// Everything that happens in a match happens in stepMatch, in a fixed order, so a whole
// game can run headless in a test exactly as it runs in the browser.

export type Outcome = 'playing' | 'won' | 'lost';

export interface Match {
  level: LevelDefinition;
  world: World;
  /** Computer players. Normally just the enemy; tests can add one for the player. */
  ais: AiPlayer[];
  outcome: Outcome;
}

export interface MatchOptions {
  /** Let the AI play your side too (used by tests and handy for watching a level). */
  autoplayPlayer?: AiPlayer['profile'];
}

export function createMatch(level: LevelDefinition, options: MatchOptions = {}): Match {
  const ais = [createAiPlayer('enemy', AI_PROFILES[level.difficulty])];
  if (options.autoplayPlayer) ais.push(createAiPlayer('player', options.autoplayPlayer));
  return { level, world: createLevelWorld(level), ais, outcome: 'playing' };
}

/**
 * Win and lose, as rules: you win when the enemy owns no cells, and lose when you own none.
 * Leftover tentacles do not matter: a tentacle whose cell was captured is already retracting.
 */
export function getOutcome(world: World): Outcome {
  const owns = (faction: Faction) => world.cells.some((c) => c.owner === faction);
  if (!owns('player')) return 'lost';
  if (!owns('enemy')) return 'won';
  return 'playing';
}

/**
 * One fixed step of a match:
 *   1. apply the player's queued commands
 *   2. each AI may decide, and its commands are applied the same way
 *   3. simulate (update)
 *   4. check for a winner; once decided, the match stops changing
 *
 * `onRejected` lets the caller log commands the rules refused, without this module
 * knowing anything about consoles or screens.
 */
export function stepMatch(
  match: Match,
  dt: number,
  playerCommands: readonly Command[] = [],
  onRejected?: (result: CommandResult & { ok: false }, actor: Faction) => void,
): void {
  if (match.outcome !== 'playing') return;
  const { world } = match;

  const run = (command: Command, actor: Faction): void => {
    const result = applyCommand(world, command, actor);
    if (!result.ok) onRejected?.(result, actor);
  };

  for (const command of playerCommands) run(command, 'player');
  for (const ai of match.ais) {
    for (const command of tickAi(ai, world, dt)) run(command, ai.faction);
  }
  update(world, dt);
  match.outcome = getOutcome(world);
}
