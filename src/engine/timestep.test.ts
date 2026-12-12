import { describe, expect, it } from 'vitest';
import { FIXED_DT, MAX_FRAME_TIME, planSteps } from './timestep.ts';

describe('planSteps (fixed timestep)', () => {
  it('runs one step per 1/60 s frame on a 60 Hz screen', () => {
    const plan = planSteps(0, FIXED_DT);
    expect(plan.steps).toBe(1);
    expect(plan.accumulator).toBeCloseTo(0);
  });

  it('runs a step only every other frame on a 120 Hz screen, carrying time over', () => {
    const first = planSteps(0, 1 / 120);
    expect(first.steps).toBe(0);
    expect(first.alpha).toBeCloseTo(0.5);

    const second = planSteps(first.accumulator, 1 / 120);
    expect(second.steps).toBe(1);
  });

  it('catches up with several steps after a slow frame', () => {
    expect(planSteps(0, 3 * FIXED_DT).steps).toBe(3);
  });

  it('clamps huge frame times to avoid the spiral of death', () => {
    const plan = planSteps(0, 10); // e.g. the tab was hidden for 10 s
    expect(plan.steps).toBe(Math.floor(MAX_FRAME_TIME / FIXED_DT));
  });

  it('simulates the same total time regardless of frame rate', () => {
    const simulate = (hz: number): number => {
      let acc = 0;
      let steps = 0;
      for (let i = 0; i < hz; i++) {
        const plan = planSteps(acc, 1 / hz);
        acc = plan.accumulator;
        steps += plan.steps;
      }
      return steps;
    };
    // One real second at 30, 60 and 144 Hz should all give 60 simulation steps.
    expect(simulate(30)).toBe(60);
    expect(simulate(60)).toBe(60);
    expect(simulate(144)).toBe(60);
  });
});
