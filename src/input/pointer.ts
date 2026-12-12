import { findCellAt, findTentacleAt, getCell } from '../game/index.ts';
import type { CellId, Command, Vec2, World } from '../game/index.ts';
import { screenToWorld, type Viewport } from '../render/viewport.ts';

/** What the player is dragging right now. The renderer uses it to draw a preview line. */
export interface DragState {
  fromCellId: CellId;
  /** Pointer position in world units. */
  pointer: Vec2;
}

export interface PointerInputOptions {
  canvas: HTMLCanvasElement;
  getWorld: () => World;
  getViewport: () => Viewport;
  /** Called with a command when a drag ends on a valid-looking target. */
  dispatch: (command: Command) => void;
}

/** How close (in world units) a tap must land to a tentacle to count as hitting it. */
const TENTACLE_HIT_TOLERANCE = 12;

/**
 * Translates raw pointer events into game commands:
 *   - drag from your cell to another cell -> connect
 *   - tap on one of your tentacles         -> cut
 *
 * Pointer Events unify mouse, touch and pen, so the same code works on desktop
 * and on phones (important for the later Capacitor app). Input code decides only
 * WHAT the player meant; whether it is allowed is the game logic's job.
 */
export class PointerInput {
  private drag: DragState | null = null;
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
      },
      { signal },
    );
  }

  getDrag(): DragState | null {
    return this.drag;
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
    const world = this.options.getWorld();
    const cell = findCellAt(world, point);
    if (!cell) {
      this.tryCut(world, point);
      return;
    }
    if (cell.owner !== 'player') return;
    // Capture keeps delivering move/up events to the canvas even if the
    // pointer leaves it mid-drag, so a drag can never get "stuck".
    this.options.canvas.setPointerCapture(e.pointerId);
    this.drag = { fromCellId: cell.id, pointer: point };
  }

  /**
   * Cells are checked first, so a tap on a cell never cuts a tentacle underneath it.
   * Only your own tentacles are offered; the game layer re-checks ownership anyway.
   */
  private tryCut(world: World, point: Vec2): void {
    const tentacle = findTentacleAt(world, point, TENTACLE_HIT_TOLERANCE);
    if (!tentacle || tentacle.state === 'retracting') return;
    if (getCell(world, tentacle.from)?.owner !== 'player') return;
    this.options.dispatch({ type: 'cut', tentacle: tentacle.id });
  }

  private onMove(e: PointerEvent): void {
    if (!this.drag) return;
    this.drag.pointer = this.toWorld(e);
  }

  private onUp(e: PointerEvent): void {
    if (!this.drag) return;
    const target = findCellAt(this.options.getWorld(), this.toWorld(e));
    if (target && target.id !== this.drag.fromCellId) {
      this.options.dispatch({ type: 'connect', from: this.drag.fromCellId, to: target.id });
    }
    this.drag = null;
  }
}
