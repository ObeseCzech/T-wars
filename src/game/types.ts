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
 *   growing ──(reaches target)──► attached
 *      │                             │
 *      └──(cut, or source captured)──┴──► retracting ──(length 0)──► removed
 *
 *   growing    -> extends toward the target, paying energy per unit of length
 *   attached   -> moves energy from source to target every tick
 *   retracting -> shrinks back, refunding the energy that was invested in it
 */
export type TentacleState = 'growing' | 'attached' | 'retracting';

export interface Tentacle {
  id: TentacleId;
  from: CellId;
  to: CellId;
  /** Current length in world units, measured from the edge of the source cell. */
  length: number;
  /** Length at the start of the latest tick. The renderer blends between the two. */
  prevLength: number;
  state: TentacleState;
  /** Energy paid to grow this tentacle so far. Refunded to the source when it retracts. */
  invested: number;
}

export interface World {
  /** Size of the playfield in world units. The renderer scales it to the screen. */
  width: number;
  height: number;
  cells: Cell[];
  tentacles: Tentacle[];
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

/** Pull a tentacle back. Its invested energy returns to the source cell. */
export interface CutCommand {
  type: 'cut';
  tentacle: TentacleId;
}

/**
 * Union of all commands. The `type` field is the "discriminant": checking it
 * lets TypeScript narrow a Command to the exact interface (see applyCommand).
 */
export type Command = ConnectCommand | CutCommand;
