import { findCellAt, findTentacleCrossings, getCell } from '../game/index.ts';
import type { CellId, Command, TentacleId, Vec2, World } from '../game/index.ts';
import { screenToWorld, type Viewport } from '../render/viewport.ts';

/** What the player is dragging right now. The renderer uses it to draw a preview line. */
export interface DragState {
  fromCellId: CellId;
  /** Pointer position in world units. */
  pointer: Vec2;
}

/** A slash in progress: the most recent pointer positions, oldest first, in world units. */
export interface SlashState {
  trail: Vec2[];
}

export interface PointerInputOptions {
  canvas: HTMLCanvasElement;
  getWorld: () => World;
  getViewport: () => Viewport;
  /** Called with a command when the player connects or cuts. */
  dispatch: (command: Command) => void;
}

/** How many recent points of a slash are kept for drawing its trail. */
const SLASH_TRAIL_POINTS = 12;

/**
 * Translates raw pointer events into game commands:
 *   - drag from your cell to another cell        -> connect
 *   - drag anywhere else, across your tentacles  -> cut each one where you crossed it
 *
 * Pointer Events unify mouse, touch and pen, so the same code works on desktop
 * and on phones (important for the later Capacitor app). Input code decides only
 * WHAT the player meant; whether it is allowed is the game logic's job.
 */
export class PointerInput {
  private drag: DragState | null = null;
  private slash: (SlashState & { cut: Set<TentacleId> }) | null = null;
  private readonly abort = new AbortController();

  constructor(private readonly options: PointerInputOptions) {
    const { canvas } = options;
    const signal = this.abort.signal;
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        this.onDown(e);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (e) => {
        this.onMove(e);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (e) => {
        this.onUp(e);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointercancel',
      () => {
        this.drag = null;
        this.slash = null;
      },
      { signal },
    );
  }

  getDrag(): DragState | null {
    return this.drag;
  }

  getSlash(): SlashState | null {
    return this.slash;
  }

  /** Removes all listeners (useful for hot reload or switching screens). */
  dispose(): void {
    this.abort.abort();
  }

  private toWorld(e: PointerEvent): Vec2 {
    const rect = this.options.canvas.getBoundingClientRect();
    return screenToWorld(this.options.getViewport(), {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  }

  private onDown(e: PointerEvent): void {
    const point = this.toWorld(e);
    const cell = findCellAt(this.options.getWorld(), point);
    // Capture keeps delivering move/up events to the canvas even if the
    // pointer leaves it mid-drag, so a drag can never get "stuck".
    this.options.canvas.setPointerCapture(e.pointerId);
    if (cell?.owner === 'player') {
      this.drag = { fromCellId: cell.id, pointer: point };
    } else {
      this.slash = { trail: [point], cut: new Set() };
    }
  }

  private onMove(e: PointerEvent): void {
    const point = this.toWorld(e);
    if (this.drag) this.drag.pointer = point;
    if (this.slash) this.extendSlash(this.slash, point);
  }

  /**
   * Each pointer move adds a short stroke from the previous point to the new one.
   * Every one of your tentacles that the stroke crosses is cut exactly where it was
   * crossed. A tentacle is cut at most once per slash: the command is only applied at
   * the next tick, so without the set a fast second crossing would send a duplicate.
   */
  private extendSlash(slash: SlashState & { cut: Set<TentacleId> }, point: Vec2): void {
    const previous = slash.trail[slash.trail.length - 1];
    slash.trail.push(point);
    if (slash.trail.length > SLASH_TRAIL_POINTS) slash.trail.shift();
    if (!previous) return;

    const world = this.options.getWorld();
    for (const { tentacle, at } of findTentacleCrossings(world, previous, point)) {
      if (slash.cut.has(tentacle.id)) continue;
      // Only your own tentacles are offered; the game layer re-checks ownership anyway.
      if (getCell(world, tentacle.from)?.owner !== 'player') continue;
      slash.cut.add(tentacle.id);
      this.options.dispatch({ type: 'cut', tentacle: tentacle.id, at });
    }
  }

  private onUp(e: PointerEvent): void {
    this.slash = null;
    if (!this.drag) return;
    const target = findCellAt(this.options.getWorld(), this.toWorld(e));
    if (target && target.id !== this.drag.fromCellId) {
      this.options.dispatch({ type: 'connect', from: this.drag.fromCellId, to: target.id });
    }
    this.drag = null;
  }
}
