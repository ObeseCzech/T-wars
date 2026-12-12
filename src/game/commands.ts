import { getCell } from './world.ts';
import type { Command, ConnectCommand, World } from './types.ts';

export type CommandResult = { ok: true } | { ok: false; reason: string };

/**
 * Validates a command against the current state and applies it.
 * Validation lives here, not in the input code: the rules of the game
 * must hold no matter who sends the command (mouse, touch, AI, network).
 */
export function applyCommand(world: World, command: Command): CommandResult {
  // Only one command type exists today. When a second one arrives, this becomes
  // `switch (command.type)`, and TypeScript will flag any case we forget to handle.
  return connect(world, command);
}

function connect(world: World, command: ConnectCommand): CommandResult {
  const from = getCell(world, command.from);
  const to = getCell(world, command.to);
  if (!from || !to) return { ok: false, reason: 'unknown cell' };
  if (from === to) return { ok: false, reason: 'cannot connect a cell to itself' };
  if (from.owner !== 'player') return { ok: false, reason: 'source is not yours' };
  const duplicate = world.tentacles.some((t) => t.from === from.id && t.to === to.id);
  if (duplicate) return { ok: false, reason: 'tentacle already exists' };

  world.tentacles.push({
    id: world.nextTentacleId++,
    from: from.id,
    to: to.id,
    length: 0,
    prevLength: 0,
    state: 'growing',
  });
  return { ok: true };
}
