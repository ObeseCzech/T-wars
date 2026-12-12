import type { Vec2 } from '../game/index.ts';

/**
 * The game world has a fixed logical size (e.g. 960x540). Screens do not.
 * A viewport describes how world units map to screen pixels: uniform scale
 * so circles stay round, plus an offset that centres the board ("letterboxing").
 */
export interface Viewport {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function fitViewport(
  screenWidth: number,
  screenHeight: number,
  worldWidth: number,
  worldHeight: number,
): Viewport {
  const scale = Math.min(screenWidth / worldWidth, screenHeight / worldHeight);
  return {
    scale,
    offsetX: (screenWidth - worldWidth * scale) / 2,
    offsetY: (screenHeight - worldHeight * scale) / 2,
  };
}

/** Converts a point in CSS pixels (from a pointer event) into world units. */
export function screenToWorld(viewport: Viewport, point: Vec2): Vec2 {
  return {
    x: (point.x - viewport.offsetX) / viewport.scale,
    y: (point.y - viewport.offsetY) / viewport.scale,
  };
}
