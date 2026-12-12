import {
  TENTACLE_COST_PER_UNIT,
  TENTACLE_GROWTH_SPEED,
  TENTACLE_RETRACT_SPEED,
} from './constants.ts';
import { addEnergy, flow, regenerate } from './energy.ts';
import { edgeDistance } from './geometry.ts';
import { getCell } from './world.ts';
import type { Cell, Tentacle, World } from './types.ts';

/**
 * Advances the simulation by exactly `dt` seconds.
 * The game loop always calls this with the same fixed dt, so the
 * simulation behaves identically on a 60 Hz laptop and a 144 Hz monitor.
 *
 * One tick runs in a fixed order. The order is part of the rules:
 *   1. remember previous lengths (for render interpolation)
 *   2. cells regenerate
 *   3. tentacles grow or retract (paying or refunding energy)
 *   4. attached tentacles move energy (feeding, attacking, capturing)
 */
export function update(world: World, dt: number): void {
  for (const tentacle of world.tentacles) tentacle.prevLength = tentacle.length;

  regenerate(world, dt);

  for (const tentacle of world.tentacles) {
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;
    if (tentacle.state === 'growing') grow(tentacle, from, to, dt);
    else if (tentacle.state === 'retracting') shrink(tentacle, from, dt);
  }
  // Remove fully retracted tentacles in a separate pass. Deleting from an array
  // while looping over it is a classic bug (the loop skips the next element).
  world.tentacles = world.tentacles.filter((t) => !(t.state === 'retracting' && t.length <= 0));

  for (const tentacle of world.tentacles) {
    if (tentacle.state !== 'attached') continue;
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (from && to) flow(world, from, to, dt);
  }

  world.time += dt;
}

/**
 * Grows a tentacle as far as the source can pay for this tick.
 * With no energy the tentacle simply waits, and resumes once the cell regenerates.
 */
function grow(tentacle: Tentacle, from: Cell, to: Cell, dt: number): void {
  const remaining = edgeDistance(from, to) - tentacle.length;
  const affordable = from.energy / TENTACLE_COST_PER_UNIT;
  const step = Math.min(TENTACLE_GROWTH_SPEED * dt, remaining, affordable);

  if (step > 0) {
    const cost = step * TENTACLE_COST_PER_UNIT;
    // Math.max guards against floating-point dust such as -0.0000000001.
    from.energy = Math.max(0, from.energy - cost);
    tentacle.invested += cost;
    tentacle.length += step;
  }
  if (step >= remaining) {
    // Snap to the exact target so tiny rounding errors never leave a visible gap.
    tentacle.length = edgeDistance(from, to);
    tentacle.state = 'attached';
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
  tentacle.invested -= refund;
  addEnergy(from, refund);
}
