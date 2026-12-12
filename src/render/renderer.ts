import {
  cellCapacity,
  findCellAt,
  getCell,
  lerpVec,
  TENTACLE_UNITS_PER_ENERGY,
  tentacleCost,
  tentacleLane,
  tentacleSegment,
} from '../game/index.ts';
import type { Cell, SeveredPiece, Tentacle, Vec2, World } from '../game/index.ts';
import type { DragState, SlashState } from '../input/pointer.ts';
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

  render(world: World, drag: DragState | null, slash: SlashState | null, alpha: number): void {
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
    for (const piece of world.severed) this.drawSevered(world, piece, alpha);
    if (drag) this.drawDragPreview(world, drag);
    for (const cell of world.cells) this.drawCell(cell);
    if (drag) this.drawCostLabel(world, drag);
    if (slash) this.drawSlash(slash);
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

    // Interpolation: blend the previous and current values so movement looks
    // smooth even when the screen refreshes faster than the simulation ticks.
    const length = blend(tentacle.prevLength, tentacle.length, alpha);
    const travel = blend(tentacle.prevTravel, tentacle.travel, alpha);
    const segment = tentacleSegment(from, to, length, tentacleLane(world, tentacle));
    if (!segment || length <= 0) return;
    const { start, tip } = segment;

    const color = palette.owner[from.owner];
    const retracting = tentacle.state === 'retracting';
    const { ctx } = this;

    ctx.save();
    // A retracting tentacle is drawn thinner and faded, so a cut is visible at a glance.
    ctx.globalAlpha = retracting ? 0.45 : 1;
    this.strokeLine(start, tip, color, retracting ? 4 : 6);
    this.drawDots(start, tip, length, travel);
    ctx.restore();

    // The meeting point of a clash. Drawn by one tentacle of the pair only.
    if (tentacle.state === 'clashing' && this.isFirstOfPair(world, tentacle)) {
      this.drawSpark(tip, world.time);
    }
  }

  private drawSevered(world: World, piece: SeveredPiece, alpha: number): void {
    const from = getCell(world, piece.from);
    const to = getCell(world, piece.to);
    if (!from || !to) return;
    const length = blend(piece.prevLength, piece.length, alpha);
    const offset = blend(piece.prevOffset, piece.offset, alpha);
    const segment = tentacleSegment(from, to, length, 0, offset);
    if (!segment || length <= 0) return;
    this.strokeLine(segment.start, segment.tip, palette.owner[piece.owner], 5);
    // The piece's dots ride along with it, so `offset` is their travel.
    this.drawDots(segment.start, segment.tip, length, offset);
  }

  /**
   * One dot per unit of energy. Dots sit TENTACLE_UNITS_PER_ENERGY apart, and that is
   * exactly the length one energy buys, so the number of dots on a tentacle is the energy
   * it holds. `travel` slides them: toward the target while energy flows that way, back
   * toward the source while retracting, and not at all when nothing moves.
   */
  private drawDots(start: Vec2, tip: Vec2, length: number, travel: number): void {
    const { ctx } = this;
    const spacing = TENTACLE_UNITS_PER_ENERGY;
    // `%` in JavaScript keeps the sign, so add one spacing to make the phase positive.
    const phase = ((travel % spacing) + spacing) % spacing;
    ctx.fillStyle = palette.text;
    for (let d = phase; d < length; d += spacing) {
      const p = lerpVec(start, tip, d / length);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawSpark(at: Vec2, time: number): void {
    const { ctx } = this;
    // A flickering burst; the radius wobbles with time so the clash looks alive.
    const radius = 7 + Math.sin(time * 30) * 2;
    ctx.save();
    ctx.fillStyle = palette.clashSpark;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private isFirstOfPair(world: World, tentacle: Tentacle): boolean {
    const rival = world.tentacles.find((t) => t.from === tentacle.to && t.to === tentacle.from);
    return !rival || tentacle.id < rival.id;
  }

  private drawDragPreview(world: World, drag: DragState): void {
    const from = getCell(world, drag.fromCellId);
    if (!from) return;
    const target = findCellAt(world, drag.pointer);
    const short = target && target !== from && tentacleCost(from, target) > from.energy;
    this.dashedLine(from.pos, drag.pointer, short ? palette.unaffordable : palette.dragPreview);
  }

  /**
   * While you hover a target, shows what the tentacle will cost (in dots). Red means the
   * cell does not have that much yet: the tentacle would run out of energy on the way.
   */
  private drawCostLabel(world: World, drag: DragState): void {
    const from = getCell(world, drag.fromCellId);
    const target = findCellAt(world, drag.pointer);
    if (!from || !target || target === from) return;
    const cost = Math.ceil(tentacleCost(from, target));
    const { ctx } = this;
    ctx.fillStyle = cost > from.energy ? palette.unaffordable : palette.text;
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`-${String(cost)}`, drag.pointer.x, drag.pointer.y - target.radius - 6);
  }

  /** The slash trail: a line that gets thicker toward the newest point. */
  private drawSlash(slash: SlashState): void {
    const { ctx } = this;
    const { trail } = slash;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = palette.slash;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      if (!a || !b) continue;
      ctx.lineWidth = 1 + (4 * i) / trail.length;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private strokeLine(a: Vec2, b: Vec2, color: string, width: number): void {
    const { ctx } = this;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  private dashedLine(a: Vec2, b: Vec2, color: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
}

/** Linear blend between the previous tick's value and the current one. */
function blend(previous: number, current: number, alpha: number): number {
  return previous + (current - previous) * alpha;
}
