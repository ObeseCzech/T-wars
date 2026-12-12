// Plain data types for the game state. No classes, no browser APIs.
// Keeping state as plain data makes it easy to test, log, save to
// localStorage, or send over the network later.

export interface Vec2 {
  x: number;
  y: number;
}

export type CellId = number;
export type TentacleId = number;

/** A side that plays: issues commands, can win or lose. */
export type Faction = 'player' | 'enemy';

/** Who a cell belongs to. Neutral cells belong to nobody and never act. */
export type Owner = Faction | 'neutral';

export interface Cell {
  id: CellId;
  pos: Vec2;
  radius: number;
  owner: Owner;
  /** Current energy. Capacity and regeneration are derived from the radius (see energy.ts). */
  energy: number;
}

/**
 * A tentacle is a small state machine:
 *
 *              ┌──(meets a hostile tentacle coming the other way)──► clashing
 *              │                                                     │   │
 *   growing ───┼──(reaches target)──► attached ◄──(wins the clash)───┘   │
 *      │       │                         │                               │
 *      │       └──(runs out of energy)───┼──► retracting ◄──(cut, or source captured)
 *      └──(cut, or source captured)──────┘        │
 *                                                 └──(length 0)──► removed
 *
 *   growing    -> extends toward the target, paying 1 energy per TENTACLE_UNITS_PER_ENERGY
 *   attached   -> moves energy from source to target every tick
 *   clashing   -> pushes against a hostile tentacle that came the other way
 *   retracting -> shrinks back, refunding the energy that was invested in it
 *
 * A tentacle literally holds its energy: `invested` is always its length divided by
 * TENTACLE_UNITS_PER_ENERGY, and the renderer draws one dot per unit of energy.
 */
export type TentacleState = 'growing' | 'attached' | 'clashing' | 'retracting';

export interface Tentacle {
  id: TentacleId;
  from: CellId;
  to: CellId;
  /** Current length in world units, measured from the edge of the source cell. */
  length: number;
  /** Length at the start of the latest tick. The renderer blends between the two. */
  prevLength: number;
  state: TentacleState;
  /** Energy held by this tentacle. Refunded to the source when it retracts. */
  invested: number;
  /**
   * How far the energy dots have travelled along the tentacle, in world units. It grows
   * while energy moves toward the target and shrinks while it moves back. Only the
   * renderer reads it, but the simulation owns it, so the dots show what really happens.
   */
  travel: number;
  prevTravel: number;
}

/**
 * The far part of a tentacle after a slash. It is no longer attached to its source and
 * slides into the target, delivering its energy there: feeding a friendly cell, or
 * draining a hostile one (which can capture it).
 */
export interface SeveredPiece {
  from: CellId;
  to: CellId;
  /** Whose energy it carries, fixed at the moment of the cut. */
  owner: Faction;
  /** Distance from the source cell's edge to the back end of the piece. */
  offset: number;
  prevOffset: number;
  length: number;
  prevLength: number;
  /** Energy still carried by the piece. */
  energy: number;
}

export interface World {
  /** Size of the playfield in world units. The renderer scales it to the screen. */
  width: number;
  height: number;
  cells: Cell[];
  tentacles: Tentacle[];
  /** Pieces of slashed tentacles on their way into a target. */
  severed: SeveredPiece[];
  nextTentacleId: TentacleId;
  /** Simulated time in seconds. Advances only in fixed steps. */
  time: number;
}

/**
 * Everything the player can do is expressed as a command.
 * Input code creates commands; game logic applies them.
 * This one-way flow is what lets us replay games, add AI players
 * that issue the same commands, or add multiplayer later.
 */
export interface ConnectCommand {
  type: 'connect';
  from: CellId;
  to: CellId;
}

/**
 * Cut a tentacle at a point. The part between the source and the cut retracts and refunds
 * its energy to the source; the part beyond the cut slides into the target and delivers
 * its energy there.
 */
export interface CutCommand {
  type: 'cut';
  tentacle: TentacleId;
  /**
   * Where to cut, as a distance from the source cell's edge (clamped to the tentacle).
   * Omitted means at the tip: the whole tentacle retracts, nothing reaches the target.
   */
  at?: number;
}

/**
 * Union of all commands. The `type` field is the "discriminant": checking it
 * lets TypeScript narrow a Command to the exact interface (see applyCommand).
 */
export type Command = ConnectCommand | CutCommand;
