import { parseLevel, type LevelDefinition } from '../level.ts';
import firstLight from './01-first-light.json';
import crossing from './02-crossing.json';
import halo from './03-halo.json';
import pincer from './04-pincer.json';
import outnumbered from './05-outnumbered.json';

// The campaign, in play order. To add a level: write a JSON file next to this one,
// import it here and add it to the list. parseLevel checks it when the game starts,
// and the level tests check that it is valid and can be won.
const files: Record<string, unknown> = {
  '01-first-light.json': firstLight,
  '02-crossing.json': crossing,
  '03-halo.json': halo,
  '04-pincer.json': pincer,
  '05-outnumbered.json': outnumbered,
};

export const LEVELS: readonly LevelDefinition[] = Object.entries(files).map(([file, data]) =>
  parseLevel(data, file),
);
