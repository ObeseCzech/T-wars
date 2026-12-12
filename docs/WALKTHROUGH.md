# Walkthrough: how this project was set up, and why

This document explains every step taken to build the game, in the order it happened. Each
step says **what** was done and **why**. Read it next to the code.

- **Part 1 (Steps 1 to 13):** project setup and Milestone 1 (loop, cells, growing a tentacle).
- **Part 2 (Steps 14 to 22):** Milestone 2, the energy rules.
- **Part 3 (Steps 23 to 32):** Milestone 3, enemy AI, winning and losing, levels.

---

# Part 1: setup and Milestone 1

## Step 1. Pick the tools

| Tool                              | Role                   | Why this one                                                                                                                                                              |
| --------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript 6.0**                | Language               | JavaScript with types. The compiler catches typos, wrong arguments and missing cases before you run the game. Pinned to 6.0 because the linter does not support TS 7 yet. |
| **HTML Canvas 2D**                | Drawing                | A bitmap you draw on with code (`arc`, `lineTo`, `fillText`). No engine, so you learn what an engine normally hides.                                                      |
| **Vite 8**                        | Dev server and bundler | Instant start, hot reload on save, and `npm run build` produces a static folder that can be hosted anywhere or wrapped as a PWA / Tauri / Capacitor app later.            |
| **Vitest 5**                      | Unit tests             | Shares Vite's config, so tests compile TypeScript the same way the game does. Fast and Jest-compatible.                                                                   |
| **ESLint 10 + typescript-eslint** | Linter                 | Finds bug patterns the compiler allows, and enforces our architecture rule (see Step 4).                                                                                  |
| **Prettier**                      | Formatter              | Decides formatting so you never have to. Diffs show logic changes, not whitespace.                                                                                        |

All of these are **devDependencies**: they are needed to build, not to play. The final game
ships zero third-party runtime code (the built JavaScript is about 6 KB).

Versions are pinned exactly (`--save-exact`) and `package-lock.json` is committed, so
`npm install` on another machine installs the same versions. Think of it like pinning a
module version in a production PowerShell script.

## Step 2. Create the scaffold (configuration files)

`create-vite` could generate this, but writing it by hand shows what each file does:

- **`package.json`**: project name, `"type": "module"` (modern `import`/`export` syntax),
  and the `scripts` you run with `npm run <name>`. `npm run check` chains typecheck, lint,
  format check and tests: the one command to run before committing.
- **`index.html`**: the page. It holds one `<canvas>` and loads `src/main.ts`. Vite
  compiles the TypeScript on the fly in dev, and bundles it on build.
- **`tsconfig.json`**: TypeScript settings. Beyond `strict`, it turns on:
  - `noUncheckedIndexedAccess`: `array[i]` is typed as "maybe undefined", because it can be.
  - `exactOptionalPropertyTypes`: an optional property and "set to undefined" are different.
  - `noUnusedLocals` / `noUnusedParameters`: dead code is an error.
  - `verbatimModuleSyntax`: type-only imports must say `import type`, so they disappear
    cleanly from the output.

  These are stricter than most tutorials. They cost a little typing now and save hours of
  debugging later.

- **`vite.config.ts`**: `base: './'` makes the built game use relative paths, so `dist/` works
  from any folder, any web sub-path, or inside a desktop/mobile wrapper. The `test` section
  configures Vitest in the same file.
- **`eslint.config.js`**: recommended + `strictTypeChecked` rules (the linter asks the
  TypeScript compiler about types), Prettier compatibility, and the architecture guard.
- **`.prettierrc.json`, `.editorconfig`, `.gitattributes`**: consistent formatting and LF line
  endings, so Windows and Linux checkouts produce identical files.
- **`.gitignore`**: keeps `node_modules/` (downloaded tools) and `dist/` (build output) out of git.
  Both can always be regenerated.
- **`.nvmrc`**: says which Node version the project expects.
- **`.vscode/extensions.json`**: VS Code suggests the right extensions when you open the folder.

## Step 3. Separate the code into layers

```
src/game/     state + rules     ← knows nothing about the browser
src/engine/   game loop         ← knows about time
src/render/   drawing           ← reads game state, never changes it
src/input/    mouse/touch       ← produces commands, never changes state directly
src/main.ts   composition root  ← the only file that knows all the others
```

Data flows one way:

```
pointer event ──► input ──► Command ──► queue ──► game logic (fixed step) ──► World state
                                                                                  │
                                       screen ◄── renderer (reads) ◄──────────────┘
```

**Why this matters for a game:**

- **Testability.** `src/game` is plain TypeScript. The tests run it in Node with no browser.
- **AI and replays.** The enemy AI (Milestone 3) will send the same `Command` objects the
  mouse does. Recording the commands and their tick numbers is a full replay of a match.
- **Portability.** The same logic can later run in a Web Worker, on a server for multiplayer,
  or inside a native wrapper. Only `render` and `input` are browser-specific.

## Step 4. Make the architecture enforce itself

Rules that live only in a document get broken. `eslint.config.js` has a block that applies
only to `src/game/**`:

- `no-restricted-imports` fails lint if game logic imports from `render`, `input` or `engine`.
- `no-restricted-globals` fails lint on `window`, `document` or `requestAnimationFrame`.

Test it yourself: add `export const x = document.title;` to any file in `src/game`, run
`npm run lint`, and see it fail. This is the code equivalent of a Conditional Access policy:
a guardrail instead of a guideline.

## Step 5. Model the game state as plain data (`src/game/types.ts`)

- `Cell`: id, position, radius, owner (`player` / `enemy` / `neutral`), energy.
- `Tentacle`: from, to, current `length`, `prevLength`, and a `state`.
- `World`: the whole game: size, cells, tentacles, simulated time.
- `Command`: a request to change the world, e.g. `{ type: 'connect', from: 1, to: 2 }`.

Plain objects instead of classes with hidden internals: they are easy to inspect in the
debugger, compare in tests, and later save with `JSON.stringify` (save games, level files).

**State machine.** A tentacle is `growing` until it reaches the target, then `attached`.
Typing `state` as a union (`'growing' | 'attached'`) means TypeScript rejects typos such as
`'atached'`, and when Milestone 2 adds `'retracting'`, the compiler points at every place that
needs to handle it. Most game entities are small state machines like this.

The world size is fixed at **960 × 540 world units**. The game logic never deals with pixels.
The renderer scales that board to whatever screen it is on (Step 9).

## Step 6. Game rules (`commands.ts`, `update.ts`, `geometry.ts`)

**`applyCommand`** validates and applies a command:

- both cells exist, they are different, the source belongs to the player, no duplicate
  tentacle. If any rule fails it returns `{ ok: false, reason }` instead of throwing. A
  rejected move is a normal event in a game, not an error.
- Validation lives in the game layer, not in input code. The rules hold no matter who sends
  the command: mouse, touch, AI or network.

**`update(world, dt)`** advances the simulation by exactly `dt` seconds:

- for each growing tentacle: `length += speed × dt`, capped at the edge-to-edge distance
  between the two cells. When it reaches it, `state = 'attached'`.
- Before changing `length` it stores `prevLength`. The renderer needs both (Step 8).

**Mutation.** `update` changes the world in place rather than returning a new copy. In
business code immutability is often preferred; in games, state changes 60 times a second and
creating thousands of objects per second makes the garbage collector pause the game. Mutate
inside the simulation, keep everything else read-only.

`geometry.ts` holds the maths: distance, "is this point inside this circle" (hit testing for
clicks), edge-to-edge distance, and linear interpolation (`lerp`) between two points.

## Step 7. The game loop (`src/engine/`)

This is the core game-dev concept.

A business app reacts to events: click, request, done. A game must also **keep running with
no input**: tentacles grow, energy regenerates, the enemy thinks. So every game has a loop:

```
forever:
    read input
    update the simulation
    draw the screen
```

In the browser we don't write `while (true)` (it would freeze the tab). Instead we call
`requestAnimationFrame(callback)`, which asks the browser to call us once just before the next
screen refresh, about 60 times a second. Each callback schedules the next one.

**The problem: frame rate is not constant.** A 60 Hz laptop calls us every 16.7 ms, a 144 Hz
monitor every 6.9 ms, a busy machine every 40 ms. If we moved a tentacle by "3 pixels per
frame", it would grow 2.4× faster on the 144 Hz monitor. Multiplying by the elapsed time
("variable timestep") fixes speed, but results still differ slightly between machines,
collisions get missed on long frames, and replays break.

**The fix: fixed timestep with an accumulator** (`timestep.ts`). The simulation always advances
in steps of exactly 1/60 s. Real elapsed time goes into an accumulator ("time owed to the
simulation"), and we run as many whole steps as fit:

```
frame arrives, 10 ms since last frame → accumulator = 10 ms  → 0 steps (need 16.7)
frame arrives, 10 ms later            → accumulator = 20 ms  → 1 step, 3.3 ms left over
frame arrives, 40 ms later (lag)      → accumulator = 43.3 ms → 2 steps, 10 ms left over
```

Every machine runs the same number of steps per real second, with the same `dt`, so the
game behaves identically everywhere. The test `simulates the same total time regardless of
frame rate` proves it for 30, 60 and 144 Hz.

**Spiral of death.** If you switch tabs for 10 seconds, the browser pauses
`requestAnimationFrame`. On return the accumulator would demand 600 catch-up steps in one
frame. That frame takes long, so the next one owes even more, and the game freezes.
`MAX_FRAME_TIME = 0.25 s` caps how much time one frame can feed in. The game effectively
pauses while hidden, which is what players expect.

**Interpolation (`alpha`).** After the steps, some time is left over (e.g. 10 ms out of
16.7). `alpha = leftover / dt` (0.6 here) says how far we are toward the next step. On a
144 Hz screen most frames run zero steps, so without help the tentacle would visibly
"stutter" in 60 Hz jumps. The renderer draws `prevLength + (length − prevLength) × alpha`,
which blends between the last two simulated states and looks smooth at any refresh rate.

`timestep.ts` is pure maths and fully unit tested. `loop.ts` is the thin browser wrapper
around it. Same pattern as the game layer: keep the hard logic away from the platform API.

Further reading, the classic article on this: "Fix Your Timestep!" by Glenn Fiedler
(gafferongames.com).

## Step 8. Drawing (`src/render/renderer.ts`)

Each frame, the renderer:

1. **Clears** the whole canvas with the background colour. Canvas has no "objects" you move
   around; you repaint everything every frame. This is called **immediate mode** rendering.
2. **Sets a transform** so that from then on it draws in world units (960 × 540) and the
   canvas scales them to screen pixels.
3. Draws in **back-to-front order** (the "painter's algorithm"): grid, tentacles, the dashed
   drag preview, then cells on top, so tentacles appear to come out from under the cells.

**Sharp on high-DPI screens.** On a phone or Retina display `devicePixelRatio` is 2 or 3: one
CSS pixel is several physical pixels. `resize()` makes the canvas's internal bitmap that many
times larger than its CSS size, and the transform multiplies by the same ratio. Without this
the game looks blurry on every modern phone.

The renderer only **reads** the world. You could delete it and the simulation would still run.

## Step 9. Screen to world coordinates (`src/render/viewport.ts`)

The board is 16:9; a browser window can be any shape. `fitViewport` chooses one uniform scale
(so circles stay round) and centres the board with empty bars on the sides or top/bottom
("letterboxing"). `screenToWorld` does the reverse for input: it turns the pixel you clicked
into a world position. Both are pure functions with tests.

## Step 10. Input (`src/input/pointer.ts`)

- **Pointer Events** (`pointerdown/move/up/cancel`) handle mouse, touch and pen with one code
  path, so the game already works on a phone. CSS `touch-action: none` stops the browser from
  scrolling or zooming when you drag on a touchscreen.
- **Down** on a player cell starts a drag. `setPointerCapture` keeps the events coming even if
  the pointer leaves the canvas, so a drag can never get stuck.
- **Move** updates the drag position; the renderer draws the dashed preview line from it.
- **Up** over a different cell dispatches a `connect` command. Released anywhere else, the
  drag is simply cancelled.
- All listeners are registered with an `AbortController` signal, so `dispose()` removes them in
  one call.

Input decides what the player **meant**. Whether it is allowed is the game layer's decision.

## Step 11. Wire it together (`src/main.ts`)

The composition root creates the world, renderer and input, then starts the loop:

- Commands from input go into a **queue**. At the start of each fixed update the queue is
  drained and applied. Input never changes state in the middle of a simulation step, so the
  effect of a click lands on a predictable tick (important for replays and multiplayer).
- Rejected commands are logged to the console in dev mode only (`import.meta.env.DEV`).
- **Hot module replacement**: when you save a file during `npm run dev`, Vite swaps in the new
  code without reloading the page. `import.meta.hot.dispose` stops the old loop and removes the
  old listeners first, otherwise you would end up with two loops running at double speed.

## Step 12. Tests (`*.test.ts`, next to the code they test)

14 tests in three files:

- `engine/timestep.test.ts`: one step per frame at 60 Hz; carrying leftover time at 120 Hz;
  catch-up after a slow frame; the spiral-of-death clamp; same total steps at 30/60/144 Hz.
- `game/tentacle.test.ts`: connect creates a growing tentacle; invalid connects are rejected
  (self, enemy-owned source, unknown cell, duplicate); growth follows the speed constant;
  the tentacle stops exactly at the target and becomes `attached` without overshooting.
- `render/viewport.test.ts`: letterboxing and screen-to-world mapping.

Tests drive the simulation by calling `update(world, 1/60)` in a loop. No browser, no
waiting for real time: ten seconds of game time run in under a millisecond. This is the
payoff of keeping game logic pure.

The finished build was also run in headless Chrome: a scripted drag from the teal cell to
the grey cell produced the tentacle shown in the README screenshot, with no console errors.

## Step 13. Git

`git init`, then one first commit containing everything except `node_modules/` and `dist/`.
From here on, a good rhythm is: small change → `npm run check` → commit with a message that
says why.

---

# Part 2: Milestone 2, energy rules

Milestone 1 drew a tentacle. Milestone 2 turns it into a game: energy is now a resource you
earn, spend and fight over. Almost all of the work happens in `src/game`, the pure logic
layer, and almost every rule has a unit test. The renderer and input got small additions.

## Step 14. Design the rules on paper first

Before writing code, the rules were written down as plain sentences. If you cannot state a
rule in one sentence, you cannot test it either.

1. Cells you or the enemy own **regenerate** energy every second, up to a **capacity**.
   Neutral (grey) cells never regenerate.
2. Bigger cells hold more and regenerate faster. Both are derived from the radius.
3. **Growing** a tentacle costs energy per unit of length. If the cell runs dry, the tentacle
   waits and resumes when the cell has regenerated enough.
4. An **attached** tentacle moves a fixed amount of energy per second from source to target.
   Into a friendly cell it **feeds**; into any other cell it **drains**.
5. A cell drained below zero is **captured**: it changes owner, and the overshoot becomes its
   new energy.
6. A captured cell's own tentacles **retract**, and their invested energy returns to the cell
   (which now belongs to the attacker: a small reward for capturing).
7. The player can **cut** their own tentacle. It retracts and refunds everything invested.
8. A cell can have at most 3 tentacles.

**Why rule 4 drains the source.** A tentacle never creates energy, it only moves it. So a cell
with three tentacles out runs dry quickly, and from then on it can only pass on what it
regenerates. That one rule creates most of the strategy: where to spend, when to stop feeding,
when to cut. In the README screenshot the big cell sits at 0 for exactly this reason.

These rules are our own design for this game. The balance numbers were picked to make a
first capture take a few seconds, not taken from any other game.

## Step 15. Put every balance number in one place (`constants.ts`)

> Part 5 replaced `TENTACLE_FLOW_RATE` with `TRANSFER_SHARE` (Step 43) and raised
> `REGEN_PER_RADIUS` to 0.05. The table below is the Milestone 2 version.

| Constant                 | Value | Meaning                                         |
| ------------------------ | ----: | ----------------------------------------------- |
| `TENTACLE_GROWTH_SPEED`  |   180 | world units per second while growing            |
| `TENTACLE_RETRACT_SPEED` |   360 | retracting is twice as fast, mistakes are cheap |
| `TENTACLE_COST_PER_UNIT` |  0.05 | 1 energy per 20 units of tentacle               |
| `TENTACLE_FLOW_RATE`     |     3 | energy per second along an attached tentacle    |
| `MAX_TENTACLES_PER_CELL` |     3 | tentacle slots per cell                         |
| `CAPACITY_PER_RADIUS`    |     2 | a radius-40 cell holds 80                       |
| `REGEN_PER_RADIUS`       |  0.03 | a radius-40 cell regains 1.2 per second         |

**Why constants, and why derived from the radius.** Balancing a game is mostly changing
numbers and playing again. With every number named in one file, that is a one-line change,
and the tests import the same constants, so they keep checking the _rule_ (for example "the
target gains exactly `TENTACLE_FLOW_RATE` per second") instead of a hard-coded `3` that would
break the moment you tune it.

Capacity and regeneration are _computed_ from the radius (`cellCapacity`, `cellRegenRate` in
`energy.ts`) rather than stored on each cell. Less data means fewer ways for data to disagree
(a tiny cell with a huge capacity), and level files in Milestone 3 stay short: position,
size, owner, starting energy.

A quick sanity check of the numbers: the demo board's first neutral cell is 213 units away.
Reaching it costs about 11 energy and takes 1.2 seconds; it holds 8, so with a flow of 3 per
second it is yours roughly 4 seconds after you start dragging. A throwaway script that played
the whole demo board by itself took about 50 seconds to capture everything, which feels right
for a sandbox.

## Step 16. One file owns energy (`energy.ts`)

Every change to a cell's energy goes through a few small functions:

- **`addEnergy(cell, amount)`** adds, capped at capacity, and **returns how much was actually
  added**. Returning the real amount matters: when feeding a full cell, the source is charged
  only what the target accepted, so energy is never silently thrown away.
- **`regenerate(world, dt)`** gives every cell `cellRegenRate(cell) × dt`. Neutral cells have
  rate 0, so there is no special case.
- **`flow(world, source, target, dt)`** moves `min(FLOW_RATE × dt, source.energy)`. The `min`
  is rule 4: you cannot send what you do not have. Same owner: feed through `addEnergy`.
  Different owner: subtract from both, and call `capture` if the target went below zero.
- **`capture(world, cell, newOwner)`** flips the owner, turns the negative energy into the
  positive overshoot, and starts retracting the cell's own tentacles.
- **`retract(tentacle)`** just sets the state. The refund happens in `update` (next step).

**Why one file.** When a bug report says "energy appeared from nowhere", there is exactly one
file to read. It is the same idea as having one module own all writes to a database table.

**Energy conservation** is a useful property to keep in mind: apart from regeneration (energy
in) and full cells refusing feeds, energy only ever _moves_: cell to tentacle when growing,
tentacle to cell when retracting, cell to cell when flowing. The cut test checks this exactly:
after a cut, the cell has its starting energy plus regeneration, nothing lost.

## Step 17. The tick order is a rule (`update.ts`)

`update(world, dt)` now runs four phases, always in this order:

```
1. prevLength = length          (for render interpolation, Step 7)
2. regenerate all cells
3. grow / retract tentacles     (pay for growth, refund retraction)
   then remove tentacles that finished retracting
4. flow along attached tentacles (feed, drain, capture)
```

**Why the order matters.** Regenerating _before_ growing means a cell at 0 can still grow a
tentacle a tiny bit every tick, paid by that tick's regeneration. Swap the phases and the
behaviour changes subtly. Games define the order explicitly so it is the same on every machine,
every tick, which is also what makes replays and multiplayer possible later.

**Growth with a budget.** Each tick a tentacle grows by the smallest of three limits:

```ts
const step = Math.min(TENTACLE_GROWTH_SPEED * dt, remaining, affordable);
```

speed limit, distance left, and what the cell can pay for (`energy / cost per unit`). Writing
"the smallest of all limits" as one `Math.min` is a common game pattern; it is much harder to
get wrong than a chain of `if` statements. The cost goes from the cell into
`tentacle.invested`, a new field that remembers what the tentacle is "worth".

**Refunds without drift.** While retracting, the refund for each step is proportional to the
length pulled back: `invested × (step / length)`. Floating-point maths is not exact (`0.1 + 0.2`
is `0.30000000000000004` in JavaScript), so after hundreds of small steps a few millionths of
energy could be lost or gained. The last step therefore refunds _whatever is left_ in
`invested`, which makes the total exact. Similarly, `Math.max(0, energy − cost)` stops a cell
from showing `-0.0000001`, and an attaching tentacle snaps to the exact target length.

**Never delete from an array while looping over it.** Fully retracted tentacles are removed in
a separate `filter` pass after the loop. Removing element _i_ inside a `for` loop shifts every
later element one place left, so the loop silently skips the next tentacle. This bug exists in
every language; the separate pass avoids it completely.

**Capture during the flow loop** has the same problem in disguise: capturing a cell changes
its tentacles. That is why `capture` only _marks_ them as `retracting` instead of deleting
them. The flow loop skips non-attached tentacles, and phase 3 of the next tick does the rest.

## Step 18. The tentacle state machine grows a state (`types.ts`)

```
growing ──(reaches target)──► attached
   │                             │
   └──(cut, or source captured)──┴──► retracting ──(length 0)──► removed
```

Adding `'retracting'` to the `TentacleState` union is the payoff promised in Step 5: the
compiler accepted the new value only where we handled it, and the renderer can ask
`tentacle.state === 'retracting'` with autocomplete.

## Step 19. A second command, and exhaustive checking (`commands.ts`)

`Command` is now `ConnectCommand | CutCommand`. Both have a `type` field with a different
literal value. TypeScript calls this a **discriminated union**: inside `case 'cut':` it knows
the command has a `tentacle` field and no `from`/`to`.

```ts
switch (command.type) {
  case 'connect':
    return connect(world, command);
  case 'cut':
    return cut(world, command);
  default:
    return command satisfies never;
}
```

The `default` line is a compile-time safety net. `never` is the type with no values. If every
case is handled, `command` has been narrowed down to `never` there and the line compiles. Add
a third command type to the union and forget its `case`, and the build fails, pointing at this
line. The compiler keeps a to-do list for you.

New validation rules, same pattern as before (return a reason, never throw):

- connect: **`no free tentacle slots`** when the source already has 3 tentacles.
- cut: `unknown tentacle`, `tentacle is not yours`, `already retracting`.

## Step 20. Showing energy (`renderer.ts`)

- The **number** in each cell was already drawn in Milestone 1; it now changes.
- An **inner disc** shows how full the cell is. Its _area_, not its radius, is proportional to
  energy / capacity, so the radius is `r × √fill`. People judge circles by area: with a linear
  radius a half-full cell would look only a quarter covered.
- **Beads** move along the tentacle in the direction energy travels: toward the target while
  growing or attached, back toward the source while retracting. That is how the player sees
  flow without reading numbers.
- A **retracting** tentacle is thinner and faded (`globalAlpha`), wrapped in
  `ctx.save()` / `ctx.restore()` so the transparency does not leak into the next thing drawn.
  Canvas state (colour, line width, alpha) is global to the context; save/restore is how you
  keep changes local.
- Tentacle start and tip are now calculated by `tentacleSegment()` in `geometry.ts`, shared
  with hit testing (next step). One function, so what you see is exactly what you can tap.

## Step 21. Cutting with a tap (`pointer.ts`, `geometry.ts`)

> Replaced in Part 4 by slashing (Step 38). The ideas here (hit testing a line, cells
> checked first, the game re-checks ownership) carry over.

On `pointerdown` the input first looks for a cell under the pointer (start a drag, as before).
If there is no cell, it looks for a tentacle within 12 world units and sends a `cut` command.

Hit testing a line needs **distance from a point to a segment** (`distanceToSegment`):
project the point onto the line through the segment, clamp the projection to the segment's
ends, and measure the distance to that closest point. The clamp matters: without it, tapping
far beyond a tentacle's tip would still "hit" it because the infinite line passes there. The
12-unit tolerance makes a 6-unit-wide tentacle comfortable to hit with a finger.

Cells are checked first, so tapping a cell never cuts the tentacle underneath it. The input
also skips tentacles that are not yours, but that is only to avoid pointless commands; the
game layer checks ownership again (Step 6: input decides what the player _meant_, the game
decides what is _allowed_).

## Step 22. Tests for the rules (`energy.test.ts`)

18 new tests, 32 in total. Each rule from Step 14 has at least one:

- regeneration: radius-based rate; neutral cells stay still; stops at capacity.
- growth cost: exactly `cost × length` invested; stalls at 0 energy and resumes on regeneration;
  energy never goes negative.
- flow: feeding adds exactly the flow rate; a full cell refuses (source keeps its energy);
  draining a neutral cell captures it with the overshoot; an enemy that regenerates must be
  out-paced (not captured at 90 % of the predicted time, captured shortly after); a source at
  0 can only pass on its own regeneration.
- capture: the captured cell's tentacle retracts and refunds into the new owner.
- cut: full refund (energy conservation); unknown, foreign and already-retracting tentacles are
  rejected.
- slots: the fourth connect is refused.
- hit testing: point-to-segment distance with clamping; a tap beyond the tip misses.

**Testing state that commands cannot create yet.** The enemy has no AI, so no command can give
it a tentacle. The capture test simply pushes one into `world.tentacles` directly. Because the
world is plain data (Step 5), tests can build any situation they need in two lines.

**Expressing expectations through the constants**, for example
`expected = before + TENTACLE_FLOW_RATE + cellRegenRate(target)`, means the tests keep passing
when you rebalance, and fail only when a rule actually breaks.

Finally the production build was played in headless Chrome by a script: capture two neutral
cells, attack the third from both, send a tentacle at the enemy and tap it to cut it. No
console errors; the README screenshot comes from that run.

# Part 3: Milestone 3, an opponent and a goal

Milestone 2 was a sandbox: nothing fought back and nothing ended. Milestone 3 adds the two
things that make it a game: an **opponent** that plays by the same rules as you, and a
**goal** (take every enemy cell before you lose all of yours), spread over five levels that
get harder. As before, nearly all of the logic lives in `src/game` and is tested without a
browser. The browser side got a new `src/ui` folder for the screens around the board.

## Step 23. Design the opponent on paper first

The rules for the AI were written down before any code, like the energy rules in Step 14:

1. The AI **sees the same world** you see and sends the **same commands** you send
   (`connect`, `cut`). It has no secret powers: no extra energy, no faster tentacles.
2. It decides **every N seconds**, not every tick. N is its reaction time, and the main
   lever for difficulty.
3. Each decision runs a few simple rules in priority order: save cells that are about to
   fall, clean up, help cells under attack, then expand towards the best target.
4. It is **deterministic**: no random numbers. The same position always produces the same
   move.

**Why "same commands".** In Step 6 the input layer only produced commands, and
`applyCommand` decided whether they were allowed. That design now pays off: the AI is just
another source of commands, so it cannot cheat, even by accident, and every rule we tested
for the player automatically holds for the enemy.

**Why no randomness.** A random AI is harder to test (a test could pass 99 times and fail
once) and harder to debug (you cannot replay the bug). A deterministic AI can still feel
varied, because your moves change the position it reacts to. If randomness is wanted later,
the right tool is a _seeded_ random generator, which produces the same "random" sequence
for the same seed, so tests stay repeatable.

## Step 24. Commands get an actor (`commands.ts`, `types.ts`)

```ts
export type Faction = 'player' | 'enemy';
export type Owner = Faction | 'neutral';

applyCommand(world, command, actor: Faction)
```

Until now `connect` checked `from.owner !== 'player'`. Now it checks `from.owner !== actor`.
The command says **what** to do, the actor says **who** asks. Think of it as the
authenticated identity on an API call: the request body does not get to claim who sent it;
the caller (here `stepMatch`) supplies that.

`Owner` is now built from `Faction`. A cell can belong to nobody, but nobody can never
_act_, and the types say so: passing `'neutral'` as an actor does not compile.

Every existing test call got `'player'` as a third argument. The compiler listed each one,
which is the cheapest possible way to update every call site without missing one.

## Step 25. The AI is a function: world in, commands out (`ai.ts`)

```ts
planMoves(world, faction, profile): Command[]
```

`planMoves` only **reads** the world and **returns** commands. It does not change anything.
That is the same split as the renderer (reads, never writes) and it has the same benefits:
it can be tested by building a small world and checking the returned list, and it can play
either side (`faction` is a parameter). The level tests use that to let the AI play _as
you_ (Step 30).

Inside, a small `Planner` class runs the rules in order, and each rule may use up part of
the action budget (`maxActionsPerThink`):

| Rule      | When                                              | Does                                |
| --------- | ------------------------------------------------- | ----------------------------------- |
| retreat   | a cell will fall within ~2 s at the current drain | cuts its richest attack (refund)    |
| tidy      | an own→own tentacle whose target is safe          | cuts it to free the slot            |
| reinforce | an own cell is being drained                      | a safe, rich cell starts feeding it |
| expand    | a cell has a free slot and spare energy           | grows towards the best target       |

**Why the Planner remembers its own plan.** Commands are only applied after `planMoves`
returns, so the world does not yet contain the tentacles it just decided to grow. Without
a memory of the plan, two rules in the same decision could both pick the same slot or both
target the same cell. `planned` and `cut` hold the decision's own changes, and the helper
methods (`freeSlots`, `connected`, `attackersOn`) take them into account. This is the same
problem as reading your own uncommitted writes in a database transaction.

**Why "tidy" exists.** When a tentacle captures a cell, it keeps pumping energy into what
is now its own cell. That is fine for a while, but it blocks one of three slots forever.
The player learns to cut it; the AI needs a rule for it.

**Sorting by id** wherever the AI loops over cells means ties are always broken the same
way. JavaScript's `sort` is stable, so equal elements keep their original order, but making
the tie-breaker explicit means the result does not depend on the order cells happen to be in.

## Step 26. Scoring a target (`bestTarget`, `canWin`)

For each possible target the AI computes a simple ratio:

```
score = value / (growth cost + share of the target's energy + 1)

value  = target capacity              (neutral cell)
       = target capacity × aggression (player cell)
share  = target energy / (our tentacles already draining it + 1)
```

Bigger prizes score higher, expensive ones lower. Two details make it play well:

- **Focus fire.** The target's energy is _shared_ between everyone draining it. Joining an
  attack on a strong cell (energy 50, already one attacker) costs each attacker 25, which
  can beat a fresh neutral cell with 20. Ganging up on a cell with 2 energy, on the other
  hand, gains almost nothing. One formula gives both behaviours; the test
  `focus fire: joins an attack on a strong cell...` shows the decision flip.
- **The +1** avoids dividing by zero when a target is empty and growth is free.

Before a target is scored at all, two checks filter it out:

1. **Reserve.** The source must afford the growth and still keep `reserve × capacity`.
   A cell that spends everything is defenceless (Step 14, rule 4).
2. **`canWin`, a back-of-the-envelope fight.** With _n_ attackers the target loses
   `n × flow − its regen` per second, so it falls after `energy / that` seconds. The source
   must keep paying `flow` per second for that long from what it has left plus its own
   regeneration. If it would run dry first, the attack would stall halfway, so the AI does
   not start it.

   _n_ counts attackers already on the target, this one, and other own cells that could
   afford to join. Without that last part, the AI never dared to start an attack on your big
   cell (one attacker alone could not win), so a player who just sat still could never lose.
   The level tests in Step 30 caught exactly that.

**Is this "real" AI?** It is a hand-written _utility AI_: score every option, take the best.
Many commercial strategy games use the same idea with more terms. It is fast, explainable
and easy to tune, and when it does something odd you can print the scores and see why.

## Step 27. Difficulty is data (`AiProfile`, `tickAi`)

```ts
easy:   { thinkInterval: 2.5, firstThinkDelay: 4,   maxActionsPerThink: 1, reserve: 0.5,  aggression: 0.5, reinforces: false, retreats: false }
normal: { thinkInterval: 1.5, firstThinkDelay: 2.5, maxActionsPerThink: 1, reserve: 0.35, aggression: 1,   reinforces: true,  retreats: false }
hard:   { thinkInterval: 0.8, firstThinkDelay: 1.5, maxActionsPerThink: 2, reserve: 0.2,  aggression: 1.6, reinforces: true,  retreats: true  }
```

One algorithm, three sets of numbers. Easy reacts slowly, keeps half its energy back,
prefers grey cells and never defends. Hard reacts three times as fast, does two things per
decision, attacks you eagerly and saves cells about to fall. Like the balance constants in
Step 15, this keeps tuning out of the logic: "make normal a bit harder" is a number change.

**Reaction time** is a countdown, `tickAi`:

```ts
ai.cooldown -= dt;
if (ai.cooldown > 0) return [];
ai.cooldown += ai.profile.thinkInterval;
```

Note `+=` rather than `= thinkInterval`: any leftover fraction of a tick carries over, so
over a minute the AI decides exactly as often as the profile says. It is the same
accumulator idea as the game loop in Step 7. `firstThinkDelay` gives you a head start at
the beginning of every level.

## Step 28. A match: one attempt at one level (`match.ts`)

```ts
interface Match {
  level;
  world;
  ais: AiPlayer[];
  outcome: 'playing' | 'won' | 'lost';
}
```

`stepMatch(match, dt, playerCommands)` is now the one function the game loop calls. One
step always runs in this order:

```
1. apply the player's queued commands       (actor 'player')
2. each AI counts down, maybe decides; apply (actor 'enemy')
3. update(world, dt)                         (the Milestone 2 tick)
4. outcome = getOutcome(world)
```

**Winning and losing are rules, so they live in `src/game`**, not in the UI:
`getOutcome` returns `'won'` when the enemy owns no cells and `'lost'` when you own none.
Leftover tentacles do not matter: when a cell is captured its tentacles start retracting
(Step 16), so they can never capture anything again.

Once the outcome is decided, `stepMatch` returns immediately. The match is frozen, so a
late command or an extra tick cannot change a finished result.

**Rejected commands** are reported through an optional `onRejected` callback instead of
`console.debug`. The game layer is not allowed to know about consoles (Step 4); the caller
decides what to do with the information. `main.ts` logs it in dev mode, a test collects it
in an array.

## Step 29. Levels are data files (`levels/*.json`, `level.ts`)

A level is a JSON file:

```json
{
  "id": "first-light",
  "name": "First Light",
  "hint": "Grab the grey cells first: they cannot fight back. Then go for the orange one.",
  "difficulty": "easy",
  "cells": [
    { "x": 150, "y": 270, "radius": 42, "owner": "player", "energy": 50 },
    { "x": 360, "y": 140, "radius": 26, "owner": "neutral", "energy": 6 }
  ]
}
```

**Why data and not code.** Levels change far more often than rules. As data they can be
edited without touching logic, generated by a level editor later, or downloaded. The
format is short because capacity and regeneration come from the radius (Step 15).

**`levels/index.ts` decides the play order** with explicit imports. A folder scan would
also work (Vite has `import.meta.glob`), but it ties the game layer to Vite and makes the
order depend on file names. Explicit is boring and obvious, which is what you want here.

**Validate at the border (`parseLevel`).** TypeScript types an imported JSON file only
loosely: `"owner": "playr"` is just a `string`, and the typo would surface as a weird bug in
the middle of a game. `parseLevel(data: unknown)` checks every field once, when the game
starts, and throws a `LevelError` that names the file and the field:

```
04-pincer.json: cells[3].owner must be one of player, enemy, neutral
```

It also checks things types cannot express: cells inside the board, not overlapping,
energy within capacity, at least one player and one enemy cell. After that, the rest of
the code can trust the `LevelDefinition` type completely. This is the same practice as
validating a CSV import or an API payload before it reaches your database: parse at the
edge, trust inside.

Taking `unknown` instead of `any` matters: with `unknown`, TypeScript refuses to let you
read `data.cells` until you have checked that `data` is an object. The compiler forces the
validation to be written.

**Ids are stable names** (`"first-light"`), used for saved progress. Saving "cleared level
3" would break as soon as a level is inserted before it; saving `"halo"` does not.

The five levels, all original layouts:

| #   | Name         | AI     | Idea                                                 |
| --- | ------------ | ------ | ---------------------------------------------------- |
| 1   | First Light  | easy   | Learn the controls: free grey cells, one small enemy |
| 2   | The Crossing | normal | Diagonal race for a big neutral cell in the middle   |
| 3   | Halo         | normal | A ring of small cells around a huge one: focus fire  |
| 4   | Pincer       | hard   | You start in the middle, an enemy on each side       |
| 5   | Outnumbered  | hard   | Two enemy cells against your one big cell            |

## Step 30. Prove each level is fair, by simulation (`level.test.ts`)

Because a match is plain data plus pure functions, a whole level can be played inside a
unit test, at 60 ticks per simulated second, with no browser. Ten simulated minutes take a
few milliseconds. Two tests run for every level:

- **Doing nothing loses.** A match with no player commands must end `'lost'`. This proves
  the AI actually attacks. It failed at first on four of five levels: the AI took every
  grey cell and then sat there, because `canWin` only counted one attacker (Step 26).
- **The level can be won.** The AI plays your side (`createMatch(level, { autoplayPlayer })`)
  with the easy, normal and hard profiles; at least one must win. A human has a big
  advantage over this AI (you plan ahead), so "a hard AI can win it" is a fair lower bound.

During tuning a throwaway script printed a table like this (outcome and seconds):

| Level        | You do nothing | You = easy AI | You = normal AI | You = hard AI |
| ------------ | -------------- | ------------- | --------------- | ------------- |
| First Light  | lost 108 s     | won 94 s      | won 63 s        | won 40 s      |
| The Crossing | lost 91 s      | lost 83 s     | won 87 s        | won 61 s      |
| Halo         | lost 101 s     | lost 106 s    | won 79 s        | lost 83 s     |
| Pincer       | lost 46 s      | lost 69 s     | won 63 s        | won 47 s      |
| Outnumbered  | lost 59 s      | lost 65 s     | lost 68 s       | won 64 s      |

That table is how the levels were balanced. Pincer was first unwinnable even for the hard
AI; giving you more starting energy made it winnable but then easier than Outnumbered, so
the two swapped places. Notice Halo: the hard AI loses where normal wins, because it
attacks too early. "Harder" is not always "better", which is also a useful hint for you.

**The campaign tests** also check that level ids are unique and that difficulty never goes
down from one level to the next. Adding a sixth level means writing a JSON file and one
import line; the tests tell you if it is broken or unwinnable.

## Step 31. Screens around the game (`src/ui/`, `main.ts`)

**HTML over the canvas, not text drawn on the canvas.** The HUD (level name, Restart) and
the cards (Start, Level cleared, Overrun) are normal HTML elements positioned on top of the
canvas with CSS. HTML gives real buttons for free: keyboard focus, Enter and Space, screen
readers, sharp text at any zoom. The canvas stays for the board, where we need every pixel.

`Screens.show({ eyebrow, title, lines, buttons })` builds a card with
`document.createElement` and **`textContent`, never `innerHTML`**. Level names and hints
come from data files; with `textContent` a hint like `<img onerror=...>` is shown as text,
never run as code. That is the same rule as parameterised SQL queries.

**The screen flow is a small state machine**, written down in `main.ts`:

```
intro ──Start──► playing ──► won  ──Next level──► intro (next level)
                    │
                    └──────► lost ──Try again───► playing (same level)
```

A single `paused` flag implements it: while a card is open, the loop still renders (you see
the board behind the card) but skips `stepMatch`, and input commands are dropped. When the
outcome changes, `main.ts` opens the right card. **R** or the Restart button reloads the
level from its definition, which is why `createMatch` always builds a fresh world.

**Saved progress (`progress.ts`)** keeps the ids of cleared levels in `localStorage`, the
browser's small key/value store per site. It survives reloads and also works in the later
PWA and app versions. Reading is defensive: private browsing can block storage, and an
older version may have saved a different shape, so anything unexpected falls back to
"nothing cleared" instead of crashing. The key ends in `.v1` so a future format can use a
new key. On start, the game opens the first level you have not cleared.

**Testing helpers in the URL:** `?level=4` jumps to a level, `?autoplay=hard` lets the AI
play your side. The second one is the same `autoplayPlayer` option the tests use, exposed
for free: being able to watch your own AI play is the quickest way to spot silly moves.

## Step 32. Small polish and the numbers

- **Tentacle lanes (`geometry.ts`).** When two cells attack each other, both tentacles lay
  on the same line and hid each other. `tentacleLane` shifts a tentacle 5 units to its right
  when an opposite one exists, like two-way traffic. Hit testing uses the same shift, so you
  can still tap your own one.
- **`tentacleCost(from, to)`** in `energy.ts`: the AI and later the UI both need to know what
  a tentacle will cost before it is grown.
- **Tests:** 45 new, 77 in total, still under a second. New files: `ai.test.ts` (each rule,
  determinism, every AI command is accepted by `applyCommand`, reaction timing),
  `level.test.ts` (validation errors, campaign checks, the simulations), `match.test.ts`
  (outcome, freezing, rejected commands, the AI's first move).
- The production build was played in headless Chrome by a script: start level 1, drag two
  tentacles, watch level 1 won by autoplay, click Next level, lose level 5 by doing nothing,
  press R. No console errors; the README screenshot comes from that run.

---

# Part 4: Tentacle combat and cutting

After playing Milestone 3, David asked for four changes. Each one is a rule change first and
a drawing change second, so the order of work was the same as before: write the rule as a
sentence, put it in `src/game` with a test, then draw it.

1. Each **dot** on a tentacle should be **1 point** of energy.
2. When two cells attack each other, their tentacles should **meet and fight**.
3. A cell without enough energy for a long tentacle should **fail and come back**.
4. Instead of tapping a tentacle to pull it back, **drag a cutting line** across it: the
   energy goes to the source or to the target depending on where you cut.

![A slash cutting a tentacle near its source](milestone-4-slash.png)

## Step 33. The rules on paper

1. **Dots.** One energy buys `TENTACLE_UNITS_PER_ENERGY` (20) world units of tentacle, and
   the dots are drawn exactly that far apart. So the number of dots on a tentacle _is_ the
   energy stored in it. Dots slide toward the target when energy flows that way, back when
   it retracts, and stand still when nothing moves.
2. **Growth can fail.** A growing tentacle that cannot pay for its next step gives up. It
   retracts and refunds everything it held.
3. **Clash.** Two tentacles between the same two cells, going opposite ways, from different
   owners, meet head-on. Each source pushes up to the flow rate (3 per second) into the
   fight. The pushes cancel; the difference moves the meeting point toward the weaker side.
   A tentacle pushed all the way back is gone, and the winner is attached.
4. **Cut at a point.** Cutting at distance `at` from the source splits the tentacle. The
   near part retracts and refunds the source; the far part becomes a **severed piece** that
   slides into the target and delivers its energy there (feeding a friendly cell, draining
   anything else, possibly capturing it). A clashing tentacle's far part is lost in the clash.
5. The AI uses the new rules too: it **snipes** (normal and hard) and **counters** (hard).

**Choices that were not obvious**, made so the game stays readable and fair:

- _Equal pushes stand still._ A clash is not decided by who has more energy right now, but
  by who runs dry first (or gets reinforced). That keeps energy conserved and makes feeding a
  cell in a clash a real tactic. The alternative, a front that drifts by energy difference,
  would let a big cell win without paying for it.
- _Friendly tentacles do not clash._ Your own two cells feeding each other just pass in lanes.
- _You can only slash your own tentacles,_ as before. Cutting enemy tentacles would make
  defence a matter of mouse speed instead of energy.
- _A cut piece of a clashing tentacle is lost,_ instead of being pushed into the rival
  tentacle. Simpler to understand and to code; it may change after playtesting.

## Step 34. One number, two meanings (`constants.ts`)

`TENTACLE_COST_PER_UNIT = 0.05` became

```ts
export const TENTACLE_UNITS_PER_ENERGY = 20;
export const TENTACLE_COST_PER_UNIT = 1 / TENTACLE_UNITS_PER_ENERGY;
```

The value did not change, but now there is one number the renderer can use as the dot
spacing, and the cost is _derived_ from it. If someone changes it to 25, the dots get wider
apart and still mean 1 energy each. **Derive values instead of keeping two numbers in sync
by hand**: the same idea as capacity and regeneration being derived from the radius (Step 15).

A new constant, `SEVERED_SPEED = 300`, is how fast a cut piece slides into its target.

## Step 35. The state machine grows again (`types.ts`)

```
              ┌──(meets a hostile tentacle)──► clashing
              │                                 │    │
   growing ───┼──(reaches target)──► attached ◄─┘    │ (wins the clash)
      │       │                         │            │
      │       └──(runs out of energy)───┼──► retracting ◄──(cut, or source captured)
      └─────────(cut, or captured)──────┘        │
                                                 └──(length 0)──► removed
```

`'clashing'` joins the `TentacleState` union. Two new fields, `travel` and `prevTravel`,
remember how far the dots have moved. They are game state even though only the renderer
reads them, because **the simulation is the only thing that knows how much energy really
moved**. If the renderer animated the dots on its own clock (as Milestone 2 did), they would
keep moving when a source is empty. Now they stop, and the picture never lies.

Severed pieces are not tentacles: they have no slot, cannot be cut and never clash. Rather
than a fifth state with "except when severed" checks all over the code, they live in their
own list, `world.severed`, with their own small type `SeveredPiece`. **A new kind of thing
gets a new type**; a flag on an existing type spreads `if` statements everywhere.

## Step 36. Growth that can fail (`update.ts`, `grow`)

The growth step is still "the smallest of all limits" (Step 17), with one change:

```ts
const wanted = Math.min(TENTACLE_GROWTH_SPEED * dt, remaining);
const step = Math.min(wanted, affordable);
...
if (step < wanted) retract(tentacle);
```

Splitting the limits into _wanted_ (speed and distance, the tentacle's own limits) and
_affordable_ (the cell's limit) makes the new rule one comparison: if money was the limit,
the tentacle fails. The refund is the existing retract code, so a failed attempt costs time
but no energy. The drag preview shows the cost above the target and turns red when the cell
cannot afford it, so failing is a choice, not a surprise.

## Step 37. Clashing (`update.ts`, `clash`, `shove`; `world.ts`)

Two helpers in `world.ts` find the pair: `opposingTentacle` (B → A for A → B, ignoring
retracting ones) and `isHostilePair` (different owners).

**Meeting.** While growing, a tentacle with a hostile rival can only reach the rival's tip:
`reach = gap − rival.length`. When it gets there, both switch to `clashing`. This also
handles the counter-attack: if A is already attached to B, B's new tentacle has
`reach = 0`, so it clashes on the very first tick, right at B's edge, and A stops draining.

**Pushing.** Once per tick and once per pair (the tentacle with the smaller id does it, so
the pair is never resolved twice):

```ts
const pushA = Math.min(TENTACLE_FLOW_RATE * dt, fromA.energy);
const pushB = Math.min(TENTACLE_FLOW_RATE * dt, fromB.energy);
const move = (pushA - pushB) * TENTACLE_UNITS_PER_ENERGY;
```

Energy is converted to length with the same constant as growth, so moving the front 20 units
costs 1 energy, exactly like growing 20 units. `shove` makes the winner longer and the loser
shorter by the same amount, keeping `invested = length / 20` true for both. When the loser
reaches length 0 it is removed and the winner snaps to the target and attaches.

**Ending a clash** is handled in one place: at the start of each tick a clashing tentacle
checks that its rival is still clashing with it. If the rival was cut, beaten, or its cell
was captured, the survivor goes back to `growing` and carries on toward the target. One check
covers all three cases, instead of three places that each have to remember to update the
other tentacle.

## Step 38. Cutting at a point, and slashing (`commands.ts`, `geometry.ts`, `pointer.ts`)

**The command** got an optional field: `{ type: 'cut', tentacle, at? }`. Optional, because
"pull the whole thing back" (the AI's retreat) is still useful, and an omitted `at` means
the tip. The cut moves `invested × farLength / length` into a new severed piece and retracts
the rest. Energy is split, never created: the test cuts a quarter of the way along and checks
that exactly 1/4 came back and 3/4 reached the target.

**Delivery** reuses the drain rules. `flow` used to subtract from the target and call
`capture` itself; that part moved into `deliver(world, target, amount, owner)` in
`energy.ts`, which both `flow` and severed pieces use. **When a second caller needs the same
rule, extract it**, so a capture works the same whichever way the energy arrived.

**Slashing** is geometry. Each `pointermove` gives a short stroke from the previous point
to the new one. `segmentIntersection` answers "where do these two segments cross?":

```
P(t) = p1 + t·r     (the stroke,   0 ≤ t ≤ 1)
Q(u) = q1 + u·s     (the tentacle, 0 ≤ u ≤ 1)
```

Setting them equal gives two equations (x and y) with two unknowns. The 2D cross product
`r × s = r.x·s.y − r.y·s.x` solves them; if it is 0 the segments are parallel. `u` is the
fraction along the tentacle, so `at = u × length` is exactly the cut point the command needs.

`findTentacleCrossings` runs that test against every live tentacle, using the same
`tentacleSegment` (and lane shift) as the renderer, so you cut what you see. The input
remembers which tentacles this slash has already cut: commands are applied at the next tick,
and without the set a fast zig-zag could send two cuts for the same tentacle.

**Drag or slash?** Pointer down on one of your cells starts a connect drag, as before.
Anywhere else starts a slash. One gesture, two meanings, decided by where it starts, which
is easy to learn and needs no buttons.

The slash trail is the last 12 pointer positions, drawn thicker toward the newest one.

## Step 39. Teaching the AI the new rules (`ai.ts`)

Two new rules, each a profile flag so difficulty stays data (Step 27):

- **Snipe** (normal, hard): if an attached attack holds more energy than the target has
  (plus 1 for regeneration), cut it at 0. The whole tentacle slides in and captures at once
  instead of draining for several more seconds.
- **Counter** (hard): if one of its cells is being drained by a cell with less energy, send a
  tentacle back. It clashes immediately (Step 37) and, since clashes are won by the side that
  lasts longer, the richer cell should win.

**Balancing by table again.** The fairness tests from Step 30 still decide. With both rules
on for normal, The Crossing became unwinnable for every player profile. The table that
settled it (you = the AI playing your side, against each level's own AI):

| Level        | You do nothing | You = easy AI | You = normal AI | You = hard AI |
| ------------ | -------------- | ------------- | --------------- | ------------- |
| First Light  | lost 108 s     | won 94 s      | won 63 s        | won 44 s      |
| The Crossing | lost 88 s      | lost 110 s    | won 117 s       | won 116 s     |
| Halo         | lost 97 s      | lost 112 s    | won 109 s       | won 99 s      |
| Pincer       | lost 35 s      | lost 30 s     | lost 53 s       | won 70 s      |
| Outnumbered  | lost 54 s      | lost 72 s     | lost 117 s      | won 57 s      |

So normal snipes but does not counter, and hard does both. No level files needed changing;
only the Outnumbered hint now talks about slashing instead of tapping. Interesting detail:
Halo, which the hard AI used to lose, is now won by it. Sniping finishes the ring of small
cells faster, so the hard AI no longer overextends.

## Step 40. Drawing the new rules (`renderer.ts`)

- **Dots** (`drawDots`): positions are `phase + k × 20` along the tentacle, where `phase` is
  `travel` modulo 20. `%` in JavaScript keeps the sign of the left side (`-3 % 20` is `-3`),
  so the code adds 20 and takes `%` again to get a positive phase while retracting.
- **Clash spark** (`drawSpark`): a pale disc whose radius wobbles with `sin(time)` at the
  meeting point. Drawn by only one tentacle of the pair, so it is not drawn twice.
- **Lanes** (`tentacleLane`): hostile opposite tentacles now stay on one line (they meet
  head-on); friendly ones, or one that is retracting, still keep to their own side.
- **Severed pieces** (`drawSevered`): the same line and dots, using the piece's `offset` as
  both its start and its dot travel, so the dots ride along with it.
- **Cost label and red preview**: `tentacleCost` (added in Step 32 for the AI) now also serves
  the UI. Same function, so what the preview promises is what the rules charge.
- **`blend`**: interpolation (Step 7) is now needed for length, travel and offset, so the
  formula became a small helper instead of three copies.

**Tests:** 93 in total. New file `combat.test.ts` covers dots (energy = length / 20; dots
travel 20 units per energy flowed), every clash case (meet in the middle, standstill with
both bleeding, the side that runs dry loses, counter-attack against an attached tentacle,
rival cut, friendly tentacles never clash), cutting at a point (exact split, capture by a
cut, feeding a friend, clashing cut loses the far part) and the slash geometry. The growth
test that used to check "stalls and resumes" now checks "fails, retracts and refunds". The
old tap hit-testing tests were removed with the code they tested.

The production build was played in headless Chrome by a script: grow a tentacle, hover the
far enemy to see the cost label, slash near the source and watch the piece slide into the
target, then watch hard-AI autoplay until a clash appeared. No console errors; the two
screenshots above come from that run.

---

# Part 5: Every dot is a point, and slower transfer

David played Part 4 and sent a screenshot: a chain of his cells, all showing **0**, with
5 or 6 dots on each tentacle. Two pieces of feedback:

1. Each white dot on a tentacle should represent 1 point taken from the cell.
2. Sending should be slower, so a cell that sends energy somewhere still slowly gains
   points itself.

![A cell feeding another one and still gaining](milestone-5-feeding.png)

## Step 41. Reading the bug report

The dots in the screenshot were actually right: a tentacle 120 units long holds 6 energy
and showed 5 to 6 dots. What looked wrong was everything around them. The cells sat at 0
because each tentacle moved 3 energy per second, more than any cell regenerates (a radius-40
cell made 1.2 per second). A sending cell was always empty, so the player never saw the
points "leave" the cell and become dots. Two fixes followed from that:

- the dot count had to be **exactly** the energy, never 5 on one frame and 6 on the next;
- the **transfer rate had to drop below regeneration**, which is a rule change, not a drawing
  change.

A lesson worth keeping: _the symptom a player describes is real, but the cause is often one
layer away from where they point_. Check the numbers before you change the picture.

## Step 42. Exactly one dot per point (`render/dots.ts`)

Part 4 put dots 20 units apart, sliding with `travel`. Because a dot slides off the tip
before the next one enters at the source, the count flickered between `n` and `n + 1`.

The new rule: draw exactly `Math.round(energy)` dots, spread evenly over the length, and let
a dot that slides off one end come back in at the other (modulo arithmetic again). The maths
moved into its own small function, `dotPositions(length, travel, energy)`, which returns plain
numbers. **Pure functions can be tested without a canvas**: `dots.test.ts` checks the count,
that every dot stays on the tentacle while sliding both ways, and the even spacing. The
renderer only turns those numbers into circles.

While a tentacle grows, the energy shown is scaled to the interpolated length, so the dots
appear one at a time, as each point is paid.

## Step 43. Transfer is a share of regeneration (`constants.ts`, `energy.ts`)

`TENTACLE_FLOW_RATE = 3` (the same for every cell) was replaced by

```ts
export const TRANSFER_SHARE = 0.6;
export function tentacleRate(cell: Cell): number {
  return cellRegenRate(cell) * TRANSFER_SHARE;
}
```

and `REGEN_PER_RADIUS` went from 0.03 to 0.05 (a radius-40 cell now regains 2 per second and
sends 1.2 per second down each tentacle). Why this shape:

- **Below 1 means the cell keeps growing.** With one tentacle out a cell keeps 40 % of its
  regeneration. With two out it sends 120 %, so it slowly empties: spreading thin has a cost
  you can see.
- **Bigger cells hit harder.** The rate comes from the radius, so size matters in every
  fight, not just in storage.
- **One tentacle cannot take an equal enemy** (it sends 0.6 of what the enemy regenerates);
  two can (1.2). That turns "gang up on the cells you need" (the Halo hint) into a real rule,
  and there is a test that says exactly this.
- **Clashes are decided by size now.** Both sides push with their rate; a cell no longer runs
  dry from one clash, so the bigger cell wins, and equal cells hold each other until one side
  attacks from somewhere else. The AI's counter rule changed to match: it counters only from a
  cell that pushes harder than the attacker.

Raising regeneration at the same time keeps matches from dragging: transfer is a share of a
bigger number. The AI's estimates (`canWin`, `pressureOn`) now ask `tentacleRate` instead of
reading a constant, which is the payoff of having one function own the rule.

## Step 44. Rebalancing, again by table

Several unit tests encoded the old balance: "one tentacle captures an enemy cell" is simply
false now. Those tests were rewritten to state the new rule (one tentacle cannot, two can),
or given cells big enough to make their point. A test should describe a rule; when the rule
changes on purpose, the test changes with it.

The fairness simulation (Step 30) showed one level broken: Pincer was lost by every AI
playing your side. You now start it with 84 energy instead of 70, and the two enemies with
30 instead of 36. The final table (you = the AI playing your side):

| Level        | You do nothing | You = easy AI | You = normal AI | You = hard AI |
| ------------ | -------------- | ------------- | --------------- | ------------- |
| First Light  | lost 115 s     | won 87 s      | won 55 s        | won 33 s      |
| The Crossing | lost 75 s      | lost 73 s     | won 149 s       | won 58 s      |
| Halo         | lost 83 s      | lost 83 s     | won 85 s        | won 66 s      |
| Pincer       | lost 49 s      | lost 32 s     | won 85 s        | won 65 s      |
| Outnumbered  | lost 60 s      | lost 98 s     | lost 56 s       | won 51 s      |

**Tests:** 96. The production build was checked in headless Chrome: a cell feeding a captured
neighbour went from 46 to 49 while sending, and the tentacle showed exactly as many dots as
its energy. No console errors.

---

## What to try next (to learn by changing things)

**Part 5 exercises**

1. Set `TRANSFER_SHARE` to `1.2` and play. Cells drain again while sending. Which tests fail?
   Read their names: they tell you which rules you broke.
2. Give each cell type its own share (big cells generous, small cells stingy) by changing
   only `tentacleRate`. Nothing else in the game should need to change. Does it?
3. Show the tentacle's energy as a number next to its middle, using `dotPositions` as a
   model for a small, tested helper.

**Part 4 exercises**

1. Set `TENTACLE_UNITS_PER_ENERGY` to `10` and play. Tentacles are cheaper and the dots
   closer together. Run `npm test`: which tests still pass, and why do they?
2. In `clash`, make the push depend on how full the source is
   (`tentacleRate(fromA) * dt * (energy / capacity)`). Play a clash. Do you like it more?
   Which test in `combat.test.ts` fails, and is the test or the rule wrong now?
3. Let a clashing tentacle's cut piece hit the rival tentacle (shorten it) instead of being
   lost. Write the test first.
4. Give `easy` the snipe rule and re-run the fairness tests. Does First Light get harder?

**Milestone 3 exercises**

1. Open `http://localhost:5173/?level=3&autoplay=easy` and watch the easy AI lose Halo. Then
   try `autoplay=normal`. Pause the game in DevTools (F8) at an odd move and work out which
   rule in `planMoves` produced it.
2. Make your own level: copy `01-first-light.json` to `06-mine.json`, change it, add it to
   `levels/index.ts`, run `npm test`. Put two cells on top of each other on purpose and read
   the error. Then make the level unwinnable (give the enemy far more energy) and see which
   test catches it.
3. Change `normal.thinkInterval` in `AI_PROFILES` from `1.5` to `0.5` and play level 2.
   Then run `npm test`: did any level become unwinnable?
4. In `canWin`, remove `joiners` from the attacker count and run the tests. Read which ones
   fail, and connect it to the story in Step 30.
5. Give the AI a new rule in `Planner`, for example "never attack a cell bigger than mine"
   or "always keep one slot free". Write the test first in `ai.test.ts`, watch it fail,
   then implement it.

<details>
<summary>Milestone 2 exercises (still worth doing)</summary>

1. Change `TENTACLE_FLOW_RATE` to `6` in `src/game/constants.ts` and play. Then run `npm test`:
   everything still passes, because the tests use the constant. Now change the `min` in
   `flow()` to ignore `source.energy` and see which tests fail, and why.
2. Make neutral cells regenerate too (`cellRegenRate` in `energy.ts`). How does it change the
   opening moves?
3. In `update.ts`, swap phases 2 and 3 (grow before regenerate) and run the tests. One of them
   notices. Work out which, and why the order matters.
4. Add a fourth command, for example `{ type: 'cutAll', cell: CellId }`. Add it to the
   `Command` union only, run `npm run typecheck`, and read the error the `satisfies never`
   line produces. Then implement it.

</details>

<details>
<summary>Milestone 1 exercises (still worth doing)</summary>

1. Change `TENTACLE_GROWTH_SPEED` in `src/game/constants.ts` and watch the dev server update.
   Then run `npm test` and see which test fails and why.
2. Add a cell to a level file in `src/game/levels/` and connect to it.
3. Set `FIXED_DT` to `1 / 10` in `src/engine/timestep.ts`. The simulation now ticks only
   10 times a second, yet growth still looks smooth, thanks to interpolation. Then pass `1`
   instead of `alpha` to `renderer.render` in `main.ts` and watch the 10 Hz jumps appear.
4. Read `update.ts` and think about Milestone 2: where would energy regeneration go?

</details>
