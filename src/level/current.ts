import { LEVEL1 } from './level1';
import { LEVEL2 } from './level2';
import { LEVEL3 } from './level3';
import type { LevelData } from './data';

export * from './data';

const LEVELS: LevelData[] = [LEVEL1, LEVEL2, LEVEL3];
/** Which level this page is showing, from 1. Changing level loads the page again: `?level=2`. */
export const LEVEL_NO = Math.min(LEVELS.length, Math.max(1, Math.floor(+(new URLSearchParams(location.search).get('level') ?? 1)) || 1));
export const LEVEL_COUNT = LEVELS.length;
export const LEVEL = LEVELS[LEVEL_NO - 1];
