import {
  CAPACITY_PER_RADIUS,
  REGEN_PER_RADIUS,
  TENTACLE_COST_PER_UNIT,
  TRANSFER_SHARE,
} from './constants.ts';
import { edgeDistance } from './geometry.ts';
import type { Cell, Tentacle, World } from './types.ts';

// Energy rules. Everything that changes a cell's energy goes through this file,
// so there is exactly one place to read (and test) how energy moves.

/** Maximum energy a cell can hold. Bigger cells hold more. */
export function cellCapacity(cell: Cell): number {
  return cell.radius * CAPACITY_PER_RADIUS;
}

/** Energy per second the cell regains on its own. Neutral cells do not regenerate. */
export function cellRegenRate(cell: Cell): number {
  return cell.owner === 'neutral' ? 0 : cell.radius * REGEN_PER_RADIUS;
}

/**
 * Energy per second that one tentacle of this cell moves (feeding, draining or pushing in a
 * clash). It is a share of the cell's own regeneration, so bigger cells hit harder, and a
 * cell with one tentacle out keeps gaining (1 - TRANSFER_SHARE) of its regeneration.
 */
export function tentacleRate(cell: Cell): number {
  return cellRegenRate(cell) * TRANSFER_SHARE;
}

/** Energy it costs to grow a tentacle all the way from one cell to another. */
export function tentacleCost(from: Cell, to: Cell): number {
  return edgeDistance(from, to) * TENTACLE_COST_PER_UNIT;
}

/**
 * Adds energy, capped at capacity. Returns how much was actually added,
 * so callers can tell whether a full cell refused part of it.
 */
export function addEnergy(cell: Cell, amount: number): number {
  const added = Math.min(amount, cellCapacity(cell) - cell.energy);
  if (added <= 0) return 0;
  cell.energy += added;
  return added;
}

/** Step 1 of a tick: every owned cell regenerates. */
export function regenerate(world: World, dt: number): void {
  for (const cell of world.cells) addEnergy(cell, cellRegenRate(cell) * dt);
}

/**
 * Moves energy along one attached tentacle for one tick.
 *
 * - Same owner: the target is fed. A full target accepts nothing, and then
 *   the source keeps its energy (no silent waste).
 * - Different owner: the target is drained. If that pushes it below zero, the
 *   target is captured and the overshoot becomes its new energy.
 *
 * The source can never send more than it has, so a cell at 0 can only pass on
 * what it regenerates. That is what makes stored energy a strategic resource.
 * Returns the energy that actually moved (the renderer moves the dots by that much).
 */
export function flow(world: World, source: Cell, target: Cell, dt: number): number {
  const wanted = Math.min(tentacleRate(source) * dt, source.energy);
  if (wanted <= 0) return 0;

  if (source.owner === target.owner) {
    const accepted = addEnergy(target, wanted);
    source.energy -= accepted;
    return accepted;
  }

  source.energy -= wanted;
  strike(world, target, wanted, source.owner);
  return wanted;
}

/**
 * Energy arriving at a cell from outside: from a tentacle or a severed piece.
 * A friendly cell is fed (up to capacity); any other cell is drained, and captured if
 * that takes it below zero. Returns the energy the cell actually absorbed.
 */
export function deliver(world: World, target: Cell, amount: number, owner: Cell['owner']): number {
  if (amount <= 0) return 0;
  if (target.owner === owner) return addEnergy(target, amount);
  strike(world, target, amount, owner);
  return amount;
}

/** Drains a cell that is not the attacker's, capturing it if it drops below zero. */
function strike(world: World, target: Cell, amount: number, attacker: Cell['owner']): void {
  target.energy -= amount;
  if (target.energy < 0) capture(world, target, attacker);
}

/**
 * Flips a cell to a new owner. Its energy below zero is the attacker's overshoot,
 * so it becomes positive. The captured cell's own tentacles start retracting; their
 * invested energy flows back into the cell, which now belongs to the attacker.
 */
export function capture(world: World, cell: Cell, newOwner: Cell['owner']): void {
  cell.owner = newOwner;
  cell.energy = Math.min(-cell.energy, cellCapacity(cell));
  for (const tentacle of world.tentacles) {
    if (tentacle.from === cell.id) retract(tentacle);
  }
}

/** Starts pulling a tentacle back. The update step refunds its energy as it shrinks. */
export function retract(tentacle: Tentacle): void {
  tentacle.state = 'retracting';
}
