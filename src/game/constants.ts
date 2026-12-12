// Balance numbers. Every tunable rule lives here, so "make the game faster" or
// "make attacks stronger" is a one-line change, and the tests read the same values.
// These are our own numbers, chosen for this game; expect to tune them once levels exist.

/** Tentacle growth speed in world units per second. */
export const TENTACLE_GROWTH_SPEED = 180;

/** Retracting is faster than growing, so cutting a mistake is cheap in time. */
export const TENTACLE_RETRACT_SPEED = 360;

/** Energy it costs to grow one world unit of tentacle (1 energy per 20 units). */
export const TENTACLE_COST_PER_UNIT = 0.05;

/** Energy an attached tentacle moves from source to target, per second. */
export const TENTACLE_FLOW_RATE = 3;

/** How many tentacles one cell may have at the same time. */
export const MAX_TENTACLES_PER_CELL = 3;

/** Energy capacity per world unit of radius: a radius-40 cell holds 80. */
export const CAPACITY_PER_RADIUS = 2;

/** Regeneration per second per world unit of radius: a radius-40 cell regains 1.2/s. */
export const REGEN_PER_RADIUS = 0.03;
