import { MAX_TENTACLES_PER_CELL } from './constants.ts';
import { cellCapacity, cellRegenRate, tentacleCost, tentacleRate } from './energy.ts';
import { getCell } from './world.ts';
import type { Cell, Command, Faction, Tentacle, World } from './types.ts';

// The computer opponent.
//
// The AI is a pure function of the world: it LOOKS at the state and RETURNS commands.
// It never changes the world itself. Its commands go through applyCommand exactly like
// the human's, so it cannot cheat, and the same code can play either side (the level
// tests use that to let the AI play as you and prove each level can be won).
//
// It is deliberately simple: a handful of rules, each scored with plain arithmetic.
// No randomness, so the same position always gives the same move. That makes the AI
// testable, and a level plays out the same way every time you make the same moves.

/** Knobs that turn one AI into an easy, normal or hard opponent. */
export interface AiProfile {
  /** Seconds between decisions: the AI's reaction time. */
  thinkInterval: number;
  /** Seconds before the very first decision, so the player gets a head start. */
  firstThinkDelay: number;
  /** Most commands per decision. Two means it can expand and defend at the same time. */
  maxActionsPerThink: number;
  /** Share of capacity a cell keeps in reserve and will not spend on new tentacles (0..1). */
  reserve: number;
  /** How much more attractive attacking the opponent is than taking neutral cells. */
  aggression: number;
  /** Sends energy from safe cells into cells that are under attack. */
  reinforces: boolean;
  /** Cuts its own attacks to get the energy back when a cell is about to fall. */
  retreats: boolean;
  /**
   * Cuts an attack right next to its own cell when the energy held in the tentacle is
   * enough to capture the target in one go (the whole tentacle slides into the target).
   */
  snipes: boolean;
  /**
   * Answers an attack with a tentacle back at the attacker, which turns the drain into a
   * clash, when the attacked cell pushes harder than the attacker and should win it.
   */
  counters: boolean;
}

export type Difficulty = 'easy' | 'normal' | 'hard';

export const AI_PROFILES: Record<Difficulty, AiProfile> = {
  easy: {
    thinkInterval: 2.5,
    firstThinkDelay: 4,
    maxActionsPerThink: 1,
    reserve: 0.5,
    aggression: 0.5,
    reinforces: false,
    retreats: false,
    snipes: false,
    counters: false,
  },
  normal: {
    thinkInterval: 1.5,
    firstThinkDelay: 2.5,
    maxActionsPerThink: 1,
    reserve: 0.35,
    aggression: 1,
    reinforces: true,
    retreats: false,
    snipes: true,
    counters: false,
  },
  hard: {
    thinkInterval: 0.8,
    firstThinkDelay: 1.5,
    maxActionsPerThink: 2,
    reserve: 0.2,
    aggression: 1.6,
    reinforces: true,
    retreats: true,
    snipes: true,
    counters: true,
  },
};

/** The little bit of memory an AI player keeps between ticks: when to think next. */
export interface AiPlayer {
  faction: Faction;
  profile: AiProfile;
  /** Seconds until the next decision. */
  cooldown: number;
}

export function createAiPlayer(faction: Faction, profile: AiProfile): AiPlayer {
  return { faction, profile, cooldown: profile.firstThinkDelay };
}

/**
 * Called every fixed step. Counts the cooldown down and, when it runs out, returns the
 * commands for this decision. Most ticks it returns an empty list.
 */
export function tickAi(ai: AiPlayer, world: World, dt: number): Command[] {
  ai.cooldown -= dt;
  if (ai.cooldown > 0) return [];
  ai.cooldown += ai.profile.thinkInterval;
  return planMoves(world, ai.faction, ai.profile);
}

/**
 * One decision. The rules run in priority order, and each can use up actions:
 *   1. retreat:   a cell about to fall cuts its attacks to get the energy back
 *   2. snipe:     an attack holding enough energy to capture is cut at the base
 *   3. tidy:      cut feeding tentacles that are no longer needed, to free slots
 *   4. counter:   a bigger cell under attack sends a tentacle back, starting a clash
 *   5. reinforce: a safe cell feeds a cell that is under attack
 *   6. expand:    the best affordable target anywhere on the board
 */
export function planMoves(world: World, faction: Faction, profile: AiProfile): Command[] {
  const plan = new Planner(world, faction);
  const budget = profile.maxActionsPerThink;

  if (profile.retreats) plan.retreat(budget);
  if (profile.snipes) plan.snipe(budget);
  plan.tidy(budget);
  if (profile.counters) plan.counter(budget);
  if (profile.reinforces) plan.reinforce(budget);
  plan.expand(budget, profile);
  return plan.commands;
}

/**
 * Holds one decision's working state. Planned connections are recorded straight away,
 * so two rules in the same decision never pick the same slot or the same target twice.
 */
class Planner {
  readonly commands: Command[] = [];
  private readonly planned: { from: number; to: number }[] = [];
  private readonly cut = new Set<number>();
  private readonly mine: Cell[];

  constructor(
    private readonly world: World,
    private readonly faction: Faction,
  ) {
    // Sorted by id, so ties are always broken the same way.
    this.mine = world.cells.filter((c) => c.owner === faction).sort((a, b) => a.id - b.id);
  }

  retreat(budget: number): void {
    for (const cell of this.mine) {
      if (this.commands.length >= budget) return;
      const pressure = this.pressureOn(cell);
      // Falls within 2 seconds at the current rate, and has attacks it could pull back.
      if (pressure <= 0 || cell.energy > pressure * 2) continue;
      const attacks = this.outgoing(cell).filter((t) => this.ownerOf(t.to) !== this.faction);
      const richest = attacks.sort((a, b) => b.invested - a.invested)[0];
      if (richest) this.cutTentacle(richest);
    }
  }

  snipe(budget: number): void {
    for (const cell of this.mine) {
      for (const tentacle of this.outgoing(cell)) {
        if (this.commands.length >= budget) return;
        if (tentacle.state !== 'attached') continue;
        const target = getCell(this.world, tentacle.to);
        if (!target || target.owner === this.faction) continue;
        // The +1 margin covers the target's regeneration while the piece slides in.
        if (tentacle.invested > target.energy + 1) this.cutTentacle(tentacle, 0);
      }
    }
  }

  counter(budget: number): void {
    for (const cell of this.mine) {
      if (this.commands.length >= budget) return;
      if (this.freeSlots(cell) <= 0) continue;
      const attacker = this.world.tentacles
        .filter((t) => t.to === cell.id && t.state === 'attached')
        .map((t) => getCell(this.world, t.from))
        .find((c) => c !== undefined && c.owner !== this.faction && !this.connected(cell, c));
      // In a clash each side pushes with its tentacle rate, so the bigger cell wins it.
      if (attacker && tentacleRate(cell) > tentacleRate(attacker)) this.connect(cell, attacker);
    }
  }

  tidy(budget: number): void {
    for (const cell of this.mine) {
      for (const tentacle of this.outgoing(cell)) {
        if (this.commands.length >= budget) return;
        const target = getCell(this.world, tentacle.to);
        // A feeding tentacle (usually a finished capture) whose target is safe again.
        if (target?.owner === this.faction && this.pressureOn(target) <= 0) {
          this.cutTentacle(tentacle);
        }
      }
    }
  }

  reinforce(budget: number): void {
    const threatened = this.mine.filter((c) => this.pressureOn(c) > 0);
    for (const target of threatened) {
      if (this.commands.length >= budget) return;
      const helper = this.mine
        .filter(
          (c) =>
            c !== target &&
            this.pressureOn(c) <= 0 &&
            this.freeSlots(c) > 0 &&
            !this.connected(c, target) &&
            c.energy - tentacleCost(c, target) > cellCapacity(c) * 0.3,
        )
        .sort((a, b) => b.energy - a.energy)[0];
      if (helper) this.connect(helper, target);
    }
  }

  expand(budget: number, profile: AiProfile): void {
    // Richest cells act first: they can afford the longest reach.
    const sources = [...this.mine].sort((a, b) => b.energy - a.energy || a.id - b.id);
    for (const source of sources) {
      if (this.commands.length >= budget) return;
      if (this.freeSlots(source) <= 0) continue;
      const best = this.bestTarget(source, profile);
      if (best) this.connect(source, best);
    }
  }

  /**
   * Scores every possible target for one source: value divided by cost, where cost is
   * the energy to grow there plus the energy needed to empty the target.
   * A target is skipped if the source cannot afford it while keeping its reserve, or
   * if the source would run dry before the target falls.
   */
  private bestTarget(source: Cell, profile: AiProfile): Cell | undefined {
    let best: Cell | undefined;
    let bestScore = 0;
    const spendable = source.energy - cellCapacity(source) * profile.reserve;

    for (const target of this.world.cells) {
      if (target.owner === this.faction || this.connected(source, target)) continue;
      const growth = tentacleCost(source, target);
      if (growth > spendable) continue;
      if (!this.canWin(source, target, growth, spendable)) continue;

      const value = cellCapacity(target) * (target.owner === 'neutral' ? 1 : profile.aggression);
      // The target's energy is shared among everyone draining it. So joining an attack
      // on a strong cell is cheap for each attacker (focus fire), while ganging up on a
      // weak cell gains little. The +1 avoids dividing by zero for an empty target.
      const share = target.energy / (this.attackersOn(target) + 1);
      const score = value / (growth + share + 1);
      if (score > bestScore) {
        best = target;
        bestScore = score;
      }
    }
    return best;
  }

  /**
   * Back-of-the-envelope fight. Every attacker drains `flow` per second and the target
   * regenerates, so it falls after `energy / (attackers * flow - regen)` seconds. The
   * attackers are our tentacles already on it, this one, and our other cells that could
   * afford to join (they may join in later decisions, see `share` in bestTarget).
   * This source must keep paying `flow` per second for that long, from what it has left
   * after growing plus its own regeneration. If it would run dry first, skip the target.
   */
  private canWin(source: Cell, target: Cell, growth: number, spendable: number): boolean {
    const joiners = this.mine.filter(
      (c) =>
        c !== source &&
        this.freeSlots(c) > 0 &&
        !this.connected(c, target) &&
        tentacleCost(c, target) < c.energy,
    ).length;
    const attackers = this.attackersOn(target) + 1 + joiners;
    // Every attacker is assumed to hit as hard as this source (a fair average).
    const rate = tentacleRate(source);
    const netDrain = attackers * rate - cellRegenRate(target);
    if (netDrain <= 0 || spendable <= 0) return false;
    const seconds = target.energy / netDrain;
    const sourceBudget = source.energy - growth + cellRegenRate(source) * seconds;
    return sourceBudget >= rate * seconds;
  }

  /** Net energy per second that hostile attached tentacles take from a cell. */
  private pressureOn(cell: Cell): number {
    const attackers = this.world.tentacles.filter(
      (t) => t.to === cell.id && t.state === 'attached' && this.ownerOf(t.from) !== cell.owner,
    );
    const incoming = attackers.reduce((sum, t) => {
      const from = getCell(this.world, t.from);
      return sum + (from ? tentacleRate(from) : 0);
    }, 0);
    return incoming - cellRegenRate(cell);
  }

  private attackersOn(target: Cell): number {
    return (
      this.world.tentacles.filter(
        (t) => t.to === target.id && !this.cut.has(t.id) && this.ownerOf(t.from) === this.faction,
      ).length + this.planned.filter((p) => p.to === target.id).length
    );
  }

  /** Live tentacles of a cell, ignoring retracting ones and ones cut in this decision. */
  private outgoing(cell: Cell): Tentacle[] {
    return this.world.tentacles.filter(
      (t) => t.from === cell.id && t.state !== 'retracting' && !this.cut.has(t.id),
    );
  }

  private freeSlots(cell: Cell): number {
    // Retracting tentacles still occupy a slot until they are gone (applyCommand counts them).
    const used = this.world.tentacles.filter((t) => t.from === cell.id).length;
    return MAX_TENTACLES_PER_CELL - used - this.planned.filter((p) => p.from === cell.id).length;
  }

  private connected(from: Cell, to: Cell): boolean {
    return (
      this.world.tentacles.some((t) => t.from === from.id && t.to === to.id) ||
      this.planned.some((p) => p.from === from.id && p.to === to.id)
    );
  }

  private ownerOf(id: number): Cell['owner'] | undefined {
    return getCell(this.world, id)?.owner;
  }

  private connect(from: Cell, to: Cell): void {
    this.planned.push({ from: from.id, to: to.id });
    this.commands.push({ type: 'connect', from: from.id, to: to.id });
  }

  /** Cuts at `at` (distance from the source); omitted means the whole tentacle comes back. */
  private cutTentacle(tentacle: Tentacle, at?: number): void {
    this.cut.add(tentacle.id);
    this.commands.push(
      at === undefined
        ? { type: 'cut', tentacle: tentacle.id }
        : { type: 'cut', tentacle: tentacle.id, at },
    );
  }
}
