import type { Difficulty, LevelDefinition } from '../game/index.ts';

// The menus and messages around the game: a heads-up display (HUD) at the top and one
// overlay card in the middle for "start level", "you won" and "you lost".
//
// These are plain HTML elements on top of the canvas, not drawn on the canvas. HTML gives
// us real buttons for free: keyboard focus, Enter and Space, screen readers, crisp text at
// any zoom. The canvas is for the game board, where we need full control of every pixel.

export interface ScreenButton {
  label: string;
  onClick: () => void;
  /** The main action: highlighted and focused, so Enter triggers it. */
  primary?: boolean;
}

export interface CardContent {
  eyebrow: string;
  title: string;
  lines: string[];
  buttons: ScreenButton[];
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

/** Shorthand for creating an element with a class and text. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  // textContent, never innerHTML: level names come from data files, and text set this
  // way can never be interpreted as HTML or script.
  node.textContent = text;
  return node;
}

export class Screens {
  private readonly hudLevel = el('span', 'hud-level');
  private readonly overlay = el('div', 'overlay');
  private readonly card = el('div', 'card');

  constructor(root: HTMLElement, onRestart: () => void) {
    const hud = el('div', 'hud');
    const restart = el('button', 'hud-button', 'Restart');
    restart.type = 'button';
    restart.title = 'Restart this level (R)';
    restart.addEventListener('click', onRestart);
    hud.append(this.hudLevel, restart);

    this.card.setAttribute('role', 'dialog');
    this.card.setAttribute('aria-live', 'polite');
    this.overlay.append(this.card);
    root.append(hud, this.overlay);
  }

  setLevel(level: LevelDefinition, index: number, total: number): void {
    this.hudLevel.textContent = `${index + 1}/${total} · ${level.name} · ${DIFFICULTY_LABEL[level.difficulty]}`;
  }

  isOpen(): boolean {
    return !this.overlay.hidden;
  }

  show(content: CardContent): void {
    this.card.replaceChildren(
      el('p', 'card-eyebrow', content.eyebrow),
      el('h1', 'card-title', content.title),
      ...content.lines.map((line) => el('p', 'card-line', line)),
    );
    const row = el('div', 'card-buttons');
    for (const button of content.buttons) {
      const node = el('button', button.primary ? 'button primary' : 'button', button.label);
      node.type = 'button';
      node.addEventListener('click', button.onClick);
      row.append(node);
    }
    this.card.append(row);
    this.overlay.hidden = false;
    row.querySelector<HTMLButtonElement>('.primary')?.focus();
  }

  hide(): void {
    this.overlay.hidden = true;
  }
}
