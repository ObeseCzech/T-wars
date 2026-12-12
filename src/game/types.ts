// Plain data types for the game state. No classes, no browser APIs.
// Keeping state as plain data makes it easy to test, log, save to
// localStorage, or send over the network later.

export interface Vec2 {
  x: number;
  y: number;
}

export type CellId = number;
export type TentacleId = number;

export type Owner = 'player' | 'enemy' | 'neutral';

export interface Cell {
  id: CellId;
  pos: Vec2;
  radius: number;
  owner: Owner;
  /** Not simulated yet; energy rules arrive in Milestone 2. */
  energy: number;
}

/**
 * A tentacle is a small state machine:
 *   growing  -> it extends toward the target every tick
 *   attached -> it has reached the target cell
 * Later milestones add states such as "retracting" and "cut".
 */
export type TentacleState = 'growing' | 'attached';

export interface Tentacle {
  id: TentacleId;
  from: CellId;
  to: CellId;
  /** Current length in world units, measured from the edge of the source cell. */
  length: number;
  /** Length at the start of the latest tick. The renderer blends between the two. */
  prevLength: number;
  state: TentacleState;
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

/** Union of all commands. Grows as features arrive, e.g. `ConnectCommand | CutCommand`. */
export type Command = ConnectCommand;
