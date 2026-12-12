# Filament (working title)

An original real-time strategy game about cells that grow energy and reach for each other
with tentacles. Built from scratch in **TypeScript + HTML Canvas**, bundled with **Vite**,
no game engine, so every part of the game is code you can read.

![Milestone 4: a clash between two tentacles](docs/milestone-4-clash.png)

**Play it in the browser:** <https://obeseczech.github.io/T-wars/> (updated on every merge
to `main`, see [docs/DEPLOY.md](docs/DEPLOY.md)).

## Requirements

- **Node.js 22.12 or newer** (LTS). Check with `node -v`. Install from <https://nodejs.org>
  or with `winget install OpenJS.NodeJS.LTS` on Windows.
- **Git**.
- Recommended editor: **VS Code**. It will offer the extensions listed in
  `.vscode/extensions.json` (ESLint, Prettier, Vitest) when you open the folder.

## Run it

```bash
npm install        # once, downloads the dev tools into node_modules/
npm run dev        # starts the dev server, open the URL it prints (http://localhost:5173)
```

**How to play:** take every orange (enemy) cell before the enemy takes all of yours.
Five levels, from easy to hard; the game remembers which ones you have cleared.

- **Drag** from one of your teal cells to any other cell to grow a tentacle. Growing costs
  energy (the number in the cell), and every dot on a tentacle is exactly 1 energy. While
  you drag, the cost is shown above the target; red means you cannot afford it yet, and a
  tentacle that runs out of energy on the way gives up and comes back.
- An attached tentacle pumps energy: into your own cells it **feeds** them, into grey
  (neutral) or orange (enemy) cells it **drains** them. At zero the cell becomes yours.
  Each tentacle sends 60 % of what its cell regenerates, so a cell with one tentacle out
  still slowly gains points. Bigger cells send more; an enemy cell as big as yours needs
  two tentacles to take.
- When two enemies send tentacles at each other, they meet and **clash**: both sides push
  with their tentacle's rate, so the bigger cell pushes the smaller one back. Two cells of
  the same size hold each other; break the stalemate by attacking from somewhere else.
- **Swipe** across one of your tentacles to cut it there. The part behind the cut flows
  back into your cell; the part ahead of the cut slides into the target (it feeds a friendly
  cell or hits an enemy one). Cut near your cell for a strike, near the tip for a refund.
- Bigger cells hold more energy and regenerate faster. Neutral cells never regenerate.
- The enemy plays by exactly the same rules. **R** or the Restart button restarts the level.

**Testing helpers** (add to the URL): `?level=3` jumps to level 3, `?autoplay=hard` lets the
computer play your side so you can watch a level (`easy`, `normal` or `hard`).

## Scripts

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `npm run dev`        | Dev server with hot reload: save a file, the browser updates.   |
| `npm run build`      | Type-checks, then builds an optimised static site into `dist/`. |
| `npm run preview`    | Serves `dist/` locally, to test the production build.           |
| `npm test`           | Runs the unit tests once.                                       |
| `npm run test:watch` | Re-runs tests on every save.                                    |
| `npm run typecheck`  | TypeScript compiler, no output files, errors only.              |
| `npm run lint`       | ESLint: bug patterns and architecture rules.                    |
| `npm run format`     | Prettier rewrites files into the house style.                   |
| `npm run check`      | Everything above that verifies. Run it before every commit.     |

## Project layout

```
src/
  game/      Pure game logic: state, rules, AI, levels. No browser APIs (lint enforces it).
    levels/  One JSON file per level, plus index.ts with the play order.
  engine/    The game loop and fixed-timestep math.
  render/    Draws the world onto the canvas. Reads state, never changes it.
  input/     Turns mouse/touch into game commands.
  ui/        HTML screens over the canvas (HUD, start/win/lose cards) and saved progress.
  main.ts    Wires the layers together.
docs/        Walkthrough, deploy notes and screenshots.
.github/     CI workflow: checks every PR, publishes main to GitHub Pages.
```

See [docs/DEPLOY.md](docs/DEPLOY.md) for how CI and publishing work.

See [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) for a step-by-step explanation of how and why
the project is built this way.

## Roadmap

1. **Milestone 1 (done):** loop, two cells, drag to grow a tentacle.
2. **Milestone 2 (done):** energy rules: regeneration, tentacle cost, feeding, attacking,
   capture, cutting.
3. **Milestone 3 (done):** enemy AI with three difficulties, win and lose screens, five
   levels stored as JSON files, saved progress.
4. Later: PWA (installable, offline), then optionally Tauri (desktop) or Capacitor (mobile).
