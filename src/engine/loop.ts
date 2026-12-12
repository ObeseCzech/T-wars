import { FIXED_DT, planSteps } from './timestep.ts';

export interface LoopCallbacks {
  /** Advance the simulation by exactly `dt` seconds. */
  update: (dt: number) => void;
  /** Draw the current state. `alpha` (0..1) allows smoothing between two simulation steps. */
  render: (alpha: number) => void;
}

/**
 * Starts the game loop and returns a function that stops it.
 *
 * requestAnimationFrame asks the browser to call us right before the next screen
 * repaint. It pauses automatically in background tabs, which saves battery; the
 * MAX_FRAME_TIME clamp in planSteps handles the big time jump when the tab returns.
 */
export function startLoop({ update, render }: LoopCallbacks): () => void {
  let accumulator = 0;
  let lastTime: number | undefined;
  let handle = 0;

  const frame = (now: number): void => {
    // `now` is in milliseconds; the simulation works in seconds.
    const frameTime = lastTime === undefined ? 0 : (now - lastTime) / 1000;
    lastTime = now;

    const plan = planSteps(accumulator, frameTime);
    accumulator = plan.accumulator;
    for (let i = 0; i < plan.steps; i++) update(FIXED_DT);
    render(plan.alpha);

    handle = requestAnimationFrame(frame);
  };

  handle = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(handle);
  };
}
