import { edgeDistance, getCell, lerpVec } from '../game/index.ts';
import type { Cell, Tentacle, Vec2, World } from '../game/index.ts';
import type { DragState } from '../input/pointer.ts';
import { palette } from './palette.ts';
import { fitViewport, type Viewport } from './viewport.ts';

/**
 * The renderer only READS the world. It never changes game state.
 * That rule means you could delete this file and the simulation would
 * still run (useful for tests, AI training, or a headless server).
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private viewport: Viewport = { scale: 1, offsetX: 0, offsetY: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly worldWidth: number,
    private readonly worldHeight: number,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not supported in this browser');
    this.ctx = ctx;
  }

  getViewport(): Viewport {
    return this.viewport;
  }

  /**
   * Matches the canvas backing store to its on-screen size.
   * devicePixelRatio is 2 or 3 on phones and Retina displays; without this
   * multiplication everything would look blurry.
   */
  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const { clientWidth, clientHeight } = this.canvas;
    this.canvas.width = Math.round(clientWidth * dpr);
    this.canvas.height = Math.round(clientHeight * dpr);
    this.viewport = fitViewport(clientWidth, clientHeight, this.worldWidth, this.worldHeight);
  }

  render(world: World, drag: DragState | null, alpha: number): void {
    const { ctx, canvas, viewport } = this;
    const dpr = canvas.width / Math.max(canvas.clientWidth, 1);

    // Clear in raw device pixels.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // From here on we draw in world units; the transform does the scaling.
    ctx.setTransform(
      dpr * viewport.scale,
      0,
      0,
      dpr * viewport.scale,
      dpr * viewport.offsetX,
      dpr * viewport.offsetY,
    );

    this.drawGrid(world);
    for (const tentacle of world.tentacles) this.drawTentacle(world, tentacle, alpha);
    if (drag) this.drawDragPreview(world, drag);
    for (const cell of world.cells) this.drawCell(cell);
  }

  private drawGrid(world: World): void {
    const { ctx } = this;
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= world.width; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, world.height);
    }
    for (let y = 0; y <= world.height; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(world.width, y);
    }
    ctx.stroke();
  }

  private drawCell(cell: Cell): void {
    const { ctx } = this;
    const color = palette.owner[cell.owner];

    ctx.beginPath();
    ctx.arc(cell.pos.x, cell.pos.y, cell.radius, 0, Math.PI * 2);
    ctx.fillStyle = `${color}33`; // same colour, ~20% opacity
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = palette.text;
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.floor(cell.energy)), cell.pos.x, cell.pos.y);
  }

  private drawTentacle(world: World, tentacle: Tentacle, alpha: number): void {
    const from = getCell(world, tentacle.from);
    const to = getCell(world, tentacle.to);
    if (!from || !to) return;

    // Interpolation: blend the previous and current length so growth looks
    // smooth even when the screen refreshes faster than the simulation ticks.
    const length = tentacle.prevLength + (tentacle.length - tentacle.prevLength) * alpha;
    const gap = edgeDistance(from, to);
    const total = gap + from.radius + to.radius;
    if (total === 0) return;

    const start = lerpVec(from.pos, to.pos, from.radius / total);
    const tip = lerpVec(from.pos, to.pos, (from.radius + length) / total);
    const color = palette.owner[from.owner];
    const { ctx } = this;

    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    // Small beads along the tentacle, so it reads as "alive" rather than a plain line.
    const beadSpacing = 14;
    const pulse = (world.time * 40) % beadSpacing;
    ctx.fillStyle = palette.text;
    for (let d = pulse; d < length; d += beadSpacing) {
      const p = lerpVec(from.pos, to.pos, (from.radius + d) / total);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawDragPreview(world: World, drag: DragState): void {
    const from = getCell(world, drag.fromCellId);
    if (!from) return;
    this.dashedLine(from.pos, drag.pointer);
  }

  private dashedLine(a: Vec2, b: Vec2): void {
    const { ctx } = this;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = palette.dragPreview;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
}
