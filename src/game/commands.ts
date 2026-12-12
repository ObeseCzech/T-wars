import { MAX_TENTACLES_PER_CELL } from './constants.ts';
import { retract } from './energy.ts';
import { getCell } from './world.ts';
import type { Command, ConnectCommand, CutCommand, Faction, World } from './types.ts';

export type CommandResult = { ok: true } | { ok: false; reason: string };

/**
 * Validates a command against the current state and applies it.
 * Validation lives here, not in the input code: the rules of the game
 * must hold no matter who sends the command (mouse, touch, AI, network).
 *
 * `actor` is the side issuing the command. The command says WHAT to do, the actor
 * says WHO wants it; the human and the AI go through exactly the same checks.
 */
export function applyCommand(world: World, command: Command, actor: Faction): CommandResult {
  // Inside each `case`, TypeScript knows exactly which command type we have.
  // If a new command type is added to the union and not handled here, the
  // `satisfies never` line stops compiling: the compiler finds the gap for us.
  switch (command.type) {
    case 'connect':
      return connect(world, command, actor);
    case 'cut':
      return cut(world, command, actor);
    default:
      return command satisfies never;
  }
}

function connect(world: World, command: ConnectCommand, actor: Faction): CommandResult {
  const from = getCell(world, command.from);
  const to = getCell(world, command.to);
  if (!from || !to) return { ok: false, reason: 'unknown cell' };
  if (from === to) return { ok: false, reason: 'cannot connect a cell to itself' };
  if (from.owner !== actor) return { ok: false, reason: 'source is not yours' };
  const duplicate = world.tentacles.some((t) => t.from === from.id && t.to === to.id);
  if (duplicate) return { ok: false, reason: 'tentacle already exists' };
  const used = world.tentacles.filter((t) => t.from === from.id).length;
  if (used >= MAX_TENTACLES_PER_CELL) return { ok: false, reason: 'no free tentacle slots' };

  world.tentacles.push({
    id: world.nextTentacleId++,
    from: from.id,
    to: to.id,
    length: 0,
    prevLength: 0,
    state: 'growing',
    invested: 0,
  });
  return { ok: true };
}

function cut(world: World, command: CutCommand, actor: Faction): CommandResult {
  const tentacle = world.tentacles.find((t) => t.id === command.tentacle);
  if (!tentacle) return { ok: false, reason: 'unknown tentacle' };
  if (getCell(world, tentacle.from)?.owner !== actor) {
    return { ok: false, reason: 'tentacle is not yours' };
  }
  if (tentacle.state === 'retracting') return { ok: false, reason: 'already retracting' };
  retract(tentacle);
  return { ok: true };
}
