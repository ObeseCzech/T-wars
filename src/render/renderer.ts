import { cellCapacity, getCell, lerpVec, tentacleLane, tentacleSegment } from '../game/index.ts';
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

    // Inner disc whose AREA is proportional to how full the cell is. Area, not radius:
    // the eye judges circles by area, so a half-full cell should look half-covered.
    const fill = Math.min(1, cell.energy / cellCapacity(cell));
    if (fill > 0) {
      ctx.beginPath();
      ctx.arc(cell.pos.x, cell.pos.y, (cell.radius - 2) * Math.sqrt(fill), 0, Math.PI * 2);
      ctx.fillStyle = `${color}66`; // ~40% opacity
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cell.pos.x, cell.pos.y, cell.radius, 0, Math.PI * 2);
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
    const segment = tentacleSegment(from, to, length, tentacleLane(world, tentacle));
    if (!segment || length <= 0) return;
    const { start, tip } = segment;

    const color = palette.owner[from.owner];
    const retracting = tentacle.state === 'retracting';
    const { ctx } = this;

    ctx.save();
    // A retracting tentacle is drawn thinner and faded, so a cut is visible at a glance.
    ctx.globalAlpha = retracting ? 0.45 : 1;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = retracting ? 4 : 6;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    // Beads travel along the tentacle in the direction energy moves: toward the target
    // while growing or attached, back toward the source while retracting. Moving beads
    // on an attached tentacle are how the player "sees" the energy flow.
    const beadSpacing = 14;
    const travel = (world.time * 40) % beadSpacing;
    const pulse = retracting ? beadSpacing - travel : travel;
    ctx.fillStyle = palette.text;
    for (let d = pulse; d < length; d += beadSpacing) {
      const p = lerpVec(start, tip, d / length);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
