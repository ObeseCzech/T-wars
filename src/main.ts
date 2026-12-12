import './style.css';
import { startLoop } from './engine/loop.ts';
import { AI_PROFILES, createMatch, LEVELS, stepMatch } from './game/index.ts';
import type { Command, Difficulty, Match, MatchOptions } from './game/index.ts';
import { PointerInput } from './input/pointer.ts';
import { Renderer } from './render/renderer.ts';
import { loadProgress, markCleared } from './ui/progress.ts';
import { DIFFICULTY_LABEL, Screens } from './ui/screens.ts';

// Composition root: the only file that knows about every layer.
// It creates the pieces and wires them together; none of the pieces know about each other
// beyond the small interfaces they share.

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('Missing #game canvas or #ui element');

const CONTROLS =
  'Drag from your cell to another cell to grow a tentacle (each dot is 1 energy). ' +
  'Swipe across your tentacle to cut it: the part behind the cut returns, the part ahead hits the target.';

const params = new URLSearchParams(location.search);

/** First level you have not cleared yet. `?level=3` in the URL jumps to level 3 (for testing). */
function startingLevel(): number {
  const fromUrl = Number(params.get('level'));
  if (Number.isInteger(fromUrl) && fromUrl >= 1 && fromUrl <= LEVELS.length) return fromUrl - 1;
  const { cleared } = loadProgress();
  const next = LEVELS.findIndex((level) => !cleared.includes(level.id));
  return next === -1 ? 0 : next;
}

/** `?autoplay=hard` lets the AI play your side, so you can watch a level being played. */
function matchOptions(): MatchOptions {
  const autoplay = params.get('autoplay');
  return autoplay && autoplay in AI_PROFILES
    ? { autoplayPlayer: AI_PROFILES[autoplay as Difficulty] }
    : {};
}

// --- Game state owned by this file -------------------------------------------------------
// Screen flow:  intro ──Start──► playing ──► won ──Next──► intro (next level)
//                                   │
//                                   └──────► lost ──Try again──► playing (same level)
let levelIndex = startingLevel();
let match: Match = createMatch(levelAt(levelIndex), matchOptions());
let paused = true; // the simulation only runs while no card is open
const commandQueue: Command[] = [];

function levelAt(index: number) {
  const level = LEVELS[index];
  if (!level) throw new Error(`No level ${index}`);
  return level;
}

const renderer = new Renderer(canvas, match.world.width, match.world.height);
const screens = new Screens(uiRoot, () => {
  restart();
});

const input = new PointerInput({
  canvas,
  getWorld: () => match.world,
  getViewport: () => renderer.getViewport(),
  dispatch: (command) => {
    if (!paused) commandQueue.push(command);
  },
});

function loadLevel(index: number): void {
  levelIndex = index;
  match = createMatch(levelAt(index), matchOptions());
  commandQueue.length = 0;
  screens.setLevel(match.level, index, LEVELS.length);
}

function showIntro(): void {
  paused = true;
  const { level } = match;
  screens.show({
    eyebrow: `Level ${levelIndex + 1} of ${LEVELS.length} · ${DIFFICULTY_LABEL[level.difficulty]}`,
    title: level.name,
    lines: [level.hint, CONTROLS],
    buttons: [{ label: 'Start', primary: true, onClick: play }],
  });
}

function play(): void {
  screens.hide();
  paused = false;
}

function restart(): void {
  loadLevel(levelIndex);
  play();
}

function showResult(): void {
  paused = true;
  const seconds = Math.round(match.world.time);
  if (match.outcome === 'lost') {
    screens.show({
      eyebrow: match.level.name,
      title: 'Overrun',
      lines: [`You held out for ${seconds} seconds.`, match.level.hint],
      buttons: [{ label: 'Try again', primary: true, onClick: restart }],
    });
    return;
  }

  markCleared(match.level.id);
  const isLast = levelIndex === LEVELS.length - 1;
  screens.show({
    eyebrow: match.level.name,
    title: isLast ? 'You cleared every level' : 'Level cleared',
    lines: [
      `Won in ${seconds} seconds.`,
      isLast ? 'More levels are coming. Try beating your times.' : 'Ready for the next one?',
    ],
    buttons: [
      { label: 'Replay', onClick: restart },
      {
        label: isLast ? 'Back to level 1' : 'Next level',
        primary: true,
        onClick: () => {
          loadLevel(isLast ? 0 : levelIndex + 1);
          showIntro();
        },
      },
    ],
  });
}

const onKey = (e: KeyboardEvent): void => {
  if (e.key === 'r' || e.key === 'R') restart();
};
window.addEventListener('keydown', onKey);

renderer.resize();
const onResize = (): void => {
  renderer.resize();
};
window.addEventListener('resize', onResize);

loadLevel(levelIndex);
showIntro();

const stop = startLoop({
  update: (dt) => {
    if (paused) return;
    // Commands from input were queued and are applied at the start of this fixed step,
    // never in the middle of one, so input affects the simulation at a predictable moment.
    stepMatch(match, dt, commandQueue.splice(0), (result, actor) => {
      if (import.meta.env.DEV) console.debug(`${actor} command rejected:`, result.reason);
    });
    if (match.outcome !== 'playing') showResult();
  },
  render: (alpha) => {
    renderer.render(match.world, input.getDrag(), input.getSlash(), alpha);
  },
});

// Vite hot module replacement: when you save a file during `npm run dev`, stop the old
// loop and listeners before the new module starts, so you never get two loops at once.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stop();
    input.dispose();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey);
    uiRoot.replaceChildren();
  });
}
