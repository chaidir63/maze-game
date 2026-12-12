// Lantern Maze — the screenshot scenes behind ?shot=start|play|key|end.
// Each one plays the real rules forward from a fresh world, steered by a
// BFS autopilot that walks the actual maze (collecting embers, fetching the
// key, dodging traps where a detour exists), so the frame is what a real
// game looks like and the same seed always gives the same frame.
import { LEVELS } from './config.js';
import { bfsPath, keyOf } from './maze.js';
import { SCREEN_LEVEL, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const DIRS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

/** Cells with an armed trap: the autopilot routes around them when it can. */
function trapSet(level) {
  const set = new Set();
  for (const t of level.traps) if (t.armed) set.add(keyOf(t.x, t.y));
  return set;
}

/** Walk the world along `path` instantly, one real stepTile at a time. */
function walkPath(world, path) {
  for (const cell of path) {
    const dx = cell.x - world.state.cx;
    const dy = cell.y - world.state.cy;
    const events = world.stepTile(dx, dy);
    // Arriving on the exit ends the level; stop walking.
    if (events & 64 || events & 128) return events; // EVENT_LEVEL | EVENT_WIN
    if (events & 256) return events; // EVENT_OVER
  }
  return 0;
}

/** BFS path to `target`, avoiding armed traps when a detour exists. */
function route(world, target) {
  const l = world.state.level;
  const traps = trapSet(l);
  const blocked = (x, y) => traps.has(keyOf(x, y));
  const from = { x: world.state.cx, y: world.state.cy };
  return bfsPath(l.grid, l.cols, l.rows, from, target, blocked)
    || bfsPath(l.grid, l.cols, l.rows, from, target, null);
}

/** Nearest reachable ember, or null. */
function nearestEmber(world) {
  const l = world.state.level;
  let best = null;
  let bestLen = Infinity;
  for (const e of l.embers) {
    if (e.taken) continue;
    const path = route(world, e);
    if (path && path.length < bestLen) { bestLen = path.length; best = { cell: e, path }; }
  }
  return best;
}

/**
 * Play the current level to its exit: collect a few embers on the way,
 * fetch the key first when the gate is locked, then walk to the exit.
 * `maxSteps` caps the walk (for the mid-run play scene).
 */
function playLevel(world, maxSteps, collectEmbers) {
  let steps = 0;
  const l = world.state.level;
  // Key first when locked.
  if (l.def.locked && !world.state.hasKey && l.key) {
    const path = route(world, l.key);
    if (path) {
      const capped = maxSteps ? path.slice(0, Math.max(0, maxSteps - steps)) : path;
      const events = walkPath(world, capped);
      steps += capped.length;
      if (events & (64 | 128 | 256)) return events;
      if (maxSteps && steps >= maxSteps) return 0;
    }
  }
  if (collectEmbers) {
    // Grab up to 3 nearby embers before heading for the exit.
    for (let i = 0; i < 3; i++) {
      const found = nearestEmber(world);
      if (!found) break;
      if (maxSteps && steps + found.path.length > maxSteps) break;
      const events = walkPath(world, found.path);
      steps += found.path.length;
      if (events & (64 | 128 | 256)) return events;
    }
  }
  const path = route(world, l.exit);
  if (path) {
    const capped = maxSteps ? path.slice(0, Math.max(0, maxSteps - steps)) : path;
    const events = walkPath(world, capped);
    steps += capped.length;
    if (events & (64 | 128 | 256)) return events;
  }
  return 0;
}

/** Deterministic clock for a shot: ~0.9s of play per step taken. */
function setShotClock(world) {
  world.state.elapsed = world.state.totalMoves * 0.9;
  world.state.now = world.state.elapsed * 1000;
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: title over a fresh maze. play: mid-run, minimap partly filled,
 * HUD counting. key: holding the key, one step from the locked exit.
 * end: the win screen after clearing all five levels.
 */
export function stageShot(name, world) {
  world.reset();
  let screen = SCREEN_TITLE;
  if (name === 'start' || !name) {
    screen = SCREEN_TITLE;
  } else if (name === 'play') {
    // Mid-run on level 2 (19x13): level 1 is too small to leave the minimap
    // partly filled — its light radius reveals almost the whole maze — so
    // finish level 1 first, then play 30 real steps into level 2.
    playLevel(world, 0, false);
    if (world.state.levelIndex === 0) world.nextLevel();
    playLevel(world, 30, true);
    setShotClock(world);
    screen = SCREEN_PLAY;
  } else if (name === 'key') {
    // Level 2 is the first locked level: finish level 1, then walk to the
    // key and stop one tile short of the locked exit.
    playLevel(world, 0, true);
    if (world.state.levelIndex === 0) world.nextLevel();
    const l = world.state.level;
    const keyPath = route(world, l.key);
    if (keyPath) walkPath(world, keyPath);
    const exitPath = route(world, l.exit);
    if (exitPath && exitPath.length > 1) walkPath(world, exitPath.slice(0, exitPath.length - 1));
    setShotClock(world);
    screen = SCREEN_PLAY;
  } else if (name === 'end') {
    // Clear every level for real, collecting embers on the way.
    for (let level = 0; level < LEVELS.length; level++) {
      const events = playLevel(world, 0, true);
      if (events & 128) break; // EVENT_WIN
      if (events & 64) world.nextLevel(); // EVENT_LEVEL
      else break;
    }
    setShotClock(world);
    screen = world.state.finished ? SCREEN_WIN : SCREEN_OVER;
  }
  // The autopilot steps instantly (no easing frames run), so snap the
  // visual position onto the logical cell before the frame is painted.
  world.snap();
  return { screen };
}
