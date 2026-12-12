import './style.css';
import { startLoop } from './engine/loop.ts';
import { applyCommand, createDemoWorld, update } from './game/index.ts';
import type { Command } from './game/index.ts';
import { PointerInput } from './input/pointer.ts';
import { Renderer } from './render/renderer.ts';

// Composition root: the only file that knows about every layer.
// It creates the pieces and wires them together; none of the pieces know about each other
// beyond the small interfaces they share.

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Missing <canvas id="game">');

const world = createDemoWorld();
const renderer = new Renderer(canvas, world.width, world.height);

// Commands from input are queued and applied at the start of the next fixed step,
// never in the middle of one. Input then affects the simulation at a predictable moment.
const commandQueue: Command[] = [];

const input = new PointerInput({
  canvas,
  getWorld: () => world,
  getViewport: () => renderer.getViewport(),
  dispatch: (command) => commandQueue.push(command),
});

renderer.resize();
const onResize = (): void => {
  renderer.resize();
};
window.addEventListener('resize', onResize);

const stop = startLoop({
  update: (dt) => {
    for (const command of commandQueue.splice(0)) {
      const result = applyCommand(world, command);
      if (!result.ok && import.meta.env.DEV) console.debug('Command rejected:', result.reason);
    }
    update(world, dt);
  },
  render: (alpha) => {
    renderer.render(world, input.getDrag(), alpha);
  },
});

// Vite hot module replacement: when you save a file during `npm run dev`, stop the old
// loop and listeners before the new module starts, so you never get two loops at once.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stop();
    input.dispose();
    window.removeEventListener('resize', onResize);
  });
}
