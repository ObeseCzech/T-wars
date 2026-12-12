import type { Owner } from '../game/index.ts';

// Placeholder palette for the working title. Swap freely when the art style is decided.
export const palette = {
  background: '#0b1020',
  grid: 'rgba(255, 255, 255, 0.04)',
  text: '#e8ecf8',
  dragPreview: 'rgba(232, 236, 248, 0.35)',
  /** Drag preview and cost label when the source cannot afford the tentacle. */
  unaffordable: '#ff5470',
  slash: 'rgba(255, 255, 255, 0.85)',
  clashSpark: '#fff3c4',
  owner: {
    player: '#3dd6c6',
    enemy: '#ff7a59',
    neutral: '#8a93ad',
  } satisfies Record<Owner, string>,
} as const;
