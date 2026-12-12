/**
 * Fixed-timestep math, kept separate from requestAnimationFrame so it can be unit tested.
 *
 * The browser gives us frames at an unpredictable rate (60, 120, 144 Hz, or slower
 * when the machine is busy). The simulation, however, always advances in steps of
 * exactly `dt`. The "accumulator" stores leftover real time that was not yet
 * simulated. Each frame we add the elapsed time, then run as many whole steps as fit.
 */

export const FIXED_DT = 1 / 60;

/**
 * Upper bound on how much real time a single frame may feed into the simulation.
 * Without this, a long pause (switching tabs, a debugger breakpoint) would ask for
 * thousands of catch-up steps, each frame would take longer, and the game would
 * freeze. Game developers call that the "spiral of death".
 */
export const MAX_FRAME_TIME = 0.25;

export interface StepPlan {
  /** How many fixed updates to run this frame. */
  steps: number;
  /** Real time left over after those steps; carry it into the next frame. */
  accumulator: number;
  /** 0..1, how far we are between the last simulated state and the next one. */
  alpha: number;
}

export function planSteps(
  accumulator: number,
  frameTime: number,
  dt: number = FIXED_DT,
  maxFrameTime: number = MAX_FRAME_TIME,
): StepPlan {
  let acc = accumulator + Math.min(Math.max(frameTime, 0), maxFrameTime);
  let steps = 0;
  // The small epsilon prevents floating-point drift (0.1 + 0.2 !== 0.3)
  // from occasionally skipping a step that should have run.
  while (acc + 1e-9 >= dt) {
    acc -= dt;
    steps++;
  }
  acc = Math.max(acc, 0);
  return { steps, accumulator: acc, alpha: acc / dt };
}
