import {
  SEVERED_SPEED,
  TENTACLE_COST_PER_UNIT,
  TENTACLE_GROWTH_SPEED,
  TENTACLE_RETRACT_SPEED,
  TENTACLE_UNITS_PER_ENERGY,
} from './constants.ts';
import { addEnergy, deliver, flow, regenerate, retract, tentacleRate } from './energy.ts';
import { edgeDistance } from './geometry.ts';
import { getCell, isHostilePair, opposingTentacle } from './world.ts';
import type { Cell, SeveredPiece, Tentacle, World } from './types.ts';

/**
 * Advances the simulation by exactly `dt` seconds.
 * The game loop always calls this with the same fixed dt, so the
 * simulation behaves identically on a 60 Hz laptop and a 144 Hz monitor.
 *
 * One tick runs in a fixed order. The order is part of the rules:
 *   1. remember previous values (for render interpolation)
 *   2. cells regenerate
 *   3. movement: tentacles grow (or fail, or meet a rival), retract, and severed
 *      pieces slide into their targets; finished ones are removed
 *   4. energy moves: attached tentacles feed or drain, clashing pairs push
 */
export function update(world: World, dt: number): void {
  for (const tentacle of world.tentacles) {
    tentacle.prevLength = tentacle.length;
    tentacle.prevTravel = tentacle.travel;
  }
  for (const piece of world.severed) {
    piece.prevOffset = piece.offset;
    piece.prevLength = piece.length;
  }

  regenerate(world, dt);

  for (const tentacle of world.tentacles) {
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;
    // A clash ends when the rival is gone (cut, beaten, or its cell was captured).
    // The survivor simply carries on growing toward its target.
    if (tentacle.state === 'clashing' && !clashRival(world, tentacle)) tentacle.state = 'growing';
    if (tentacle.state === 'growing') grow(world, tentacle, from, to, dt);
    else if (tentacle.state === 'retracting') shrink(tentacle, from, dt);
  }
  for (const piece of world.severed) slide(world, piece, dt);

  // Remove finished things in a separate pass. Deleting from an array while looping
  // over it is a classic bug (the loop skips the next element).
  world.tentacles = world.tentacles.filter((t) => !(t.state === 'retracting' && t.length <= 0));
  world.severed = world.severed.filter((p) => p.length > 0);

  for (const tentacle of world.tentacles) {
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;
    if (tentacle.state === 'attached') {
      const moved = flow(world, from, to, dt);
      tentacle.travel += moved * TENTACLE_UNITS_PER_ENERGY;
    } else if (tentacle.state === 'clashing') {
      const rival = clashRival(world, tentacle);
      // Each pair is resolved once per tick, by the tentacle with the smaller id.
      if (rival && tentacle.id < rival.id) clash(world, tentacle, rival, dt);
    }
  }

  world.time += dt;
}

/** The hostile tentacle this one is clashing with, if the clash is still on. */
function clashRival(world: World, tentacle: Tentacle): Tentacle | undefined {
  const rival = opposingTentacle(world, tentacle);
  return rival?.state === 'clashing' && isHostilePair(world, tentacle, rival) ? rival : undefined;
}

/**
 * Grows a tentacle by the smallest of three limits: its speed, the distance left, and
 * what the source can pay for. Three outcomes:
 *   - the source could not pay for a full step: the tentacle fails and retracts
 *     (refunding everything), like a rope that was too short;
 *   - it reached a hostile tentacle coming the other way: both start clashing;
 *   - it reached the target cell: attached.
 */
function grow(world: World, tentacle: Tentacle, from: Cell, to: Cell, dt: number): void {
  const gap = edgeDistance(from, to);
  const opposite = opposingTentacle(world, tentacle);
  const rival = opposite && isHostilePair(world, tentacle, opposite) ? opposite : undefined;
  // With a rival on the way, the tip meets the rival's tip instead of the target cell.
  const reach = Math.max(0, gap - (rival?.length ?? 0));
  const remaining = Math.max(0, reach - tentacle.length);
  const wanted = Math.min(TENTACLE_GROWTH_SPEED * dt, remaining);
  const affordable = from.energy / TENTACLE_COST_PER_UNIT;
  const step = Math.min(wanted, affordable);

  if (step > 0) {
    const cost = step * TENTACLE_COST_PER_UNIT;
    // Math.max guards against floating-point dust such as -0.0000000001.
    from.energy = Math.max(0, from.energy - cost);
    tentacle.invested += cost;
    tentacle.length += step;
    tentacle.travel += step;
  }
  if (step < wanted) {
    retract(tentacle);
    return;
  }
  if (step >= remaining) {
    // Snap to the exact meeting point so rounding never leaves a visible gap.
    tentacle.length = reach;
    if (rival) {
      tentacle.state = 'clashing';
      rival.state = 'clashing';
    } else {
      tentacle.state = 'attached';
    }
  }
}

/**
 * Shrinks a retracting tentacle and refunds the energy stored in the part that
 * was pulled back. The last step refunds whatever is left, so rounding errors
 * never make energy appear or disappear.
 */
function shrink(tentacle: Tentacle, from: Cell, dt: number): void {
  const step = Math.min(TENTACLE_RETRACT_SPEED * dt, tentacle.length);
  const refund =
    step >= tentacle.length ? tentacle.invested : tentacle.invested * (step / tentacle.length);
  tentacle.length -= step;
  tentacle.travel -= step;
  tentacle.invested -= refund;
  addEnergy(from, refund);
}

/**
 * Moves a severed piece toward its target. The part that has slid into the cell
 * delivers its share of the energy; the last bit delivers whatever is left.
 */
function slide(world: World, piece: SeveredPiece, dt: number): void {
  const from = getCell(world, piece.from);
  const to = getCell(world, piece.to);
  if (!from || !to) {
    piece.length = 0;
    return;
  }
  const gap = edgeDistance(from, to);
  piece.offset += SEVERED_SPEED * dt;
  const inside = piece.offset + piece.length - gap;
  if (inside <= 0) return;

  const portion = Math.min(inside, piece.length);
  const amount = portion >= piece.length ? piece.energy : piece.energy * (portion / piece.length);
  piece.energy -= amount;
  piece.length -= portion;
  piece.offset = gap - piece.length;
  deliver(world, to, amount, piece.owner);
}

/**
 * Two hostile tentacles push against each other. Each source pays its tentacle rate into
 * the fight; the pushes cancel out, and the difference moves the meeting point toward the
 * weaker side. The rate comes from regeneration, so a bigger cell pushes harder. Between
 * equal cells the front stands still and both bleed energy, so the clash is decided by who
 * runs dry first, or who gets reinforced.
 */
function clash(world: World, a: Tentacle, b: Tentacle, dt: number): void {
  const fromA = getCell(world, a.from);
  const fromB = getCell(world, b.from);
  if (!fromA || !fromB) return;
  const pushA = Math.min(tentacleRate(fromA) * dt, fromA.energy);
  const pushB = Math.min(tentacleRate(fromB) * dt, fromB.energy);
  fromA.energy -= pushA;
  fromB.energy -= pushB;
  // The dots keep flowing into the front, where they are destroyed.
  a.travel += pushA * TENTACLE_UNITS_PER_ENERGY;
  b.travel += pushB * TENTACLE_UNITS_PER_ENERGY;

  const move = (pushA - pushB) * TENTACLE_UNITS_PER_ENERGY;
  if (move > 0) shove(world, a, b, move);
  else if (move < 0) shove(world, b, a, -move);
}

/**
 * Moves the clash front `move` units toward the loser. The winner's tentacle gets longer
 * (and holds more energy), the loser's gets shorter by the same amount. A loser pushed
 * all the way back is gone, and the winner is attached to the loser's cell.
 */
function shove(world: World, winner: Tentacle, loser: Tentacle, move: number): void {
  const shift = Math.min(move, loser.length);
  winner.length += shift;
  winner.invested += shift * TENTACLE_COST_PER_UNIT;
  winner.travel += shift;
  loser.length -= shift;
  loser.invested = Math.max(0, loser.invested - shift * TENTACLE_COST_PER_UNIT);
  if (loser.length > 0) return;

  loser.length = 0;
  loser.invested = 0;
  retract(loser);
  const from = getCell(world, winner.from);
  const to = getCell(world, winner.to);
  if (from && to) winner.length = edgeDistance(from, to);
  winner.state = 'attached';
}
