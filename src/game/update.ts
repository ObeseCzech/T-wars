import { TENTACLE_GROWTH_SPEED } from './constants.ts';
import { edgeDistance } from './geometry.ts';
import { getCell } from './world.ts';
import type { World } from './types.ts';

/**
 * Advances the simulation by exactly `dt` seconds.
 * The game loop always calls this with the same fixed dt, so the
 * simulation behaves identically on a 60 Hz laptop and a 144 Hz monitor.
 */
export function update(world: World, dt: number): void {
  for (const tentacle of world.tentacles) {
    tentacle.prevLength = tentacle.length;
    if (tentacle.state !== 'growing') continue;

    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) continue;

    const target = edgeDistance(from, to);
    tentacle.length = Math.min(target, tentacle.length + TENTACLE_GROWTH_SPEED * dt);
    if (tentacle.length >= target) tentacle.state = 'attached';
  }
  world.time += dt;
}
