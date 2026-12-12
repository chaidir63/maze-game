// Lantern Maze — game state and rules, with no drawing and no browser in it:
// the maze, the lantern-bearer, pickups, traps, wisps, timer, moves, hearts
// and level flow. update() advances animation and hazards; moveTo() steps
// the player one tile (or along a click path) through the real rules, so the
// screenshot autopilot and a human player share exactly one code path.
import { COMPASS_USES, LEVELS, MAX_HEARTS, MOVE_MS, TRAP_TIME_PENALTY } from './config.js';
import { bfsPath, generateLevel, keyOf } from './maze.js';

export const EVENT_NONE = 0;
export const EVENT_EMBER = 1;
export const EVENT_TORCH = 2;
export const EVENT_KEY = 4;
export const EVENT_TRAP = 8;
export const EVENT_WISP = 16;
export const EVENT_UNLOCK = 32;
export const EVENT_LEVEL = 64;
export const EVENT_WIN = 128;
export const EVENT_OVER = 256;
export const EVENT_BUMP = 512;
export const EVENT_COMPASS = 1024;

export function createWorld(rng, seed) {
  const state = {
    seed,
    levelIndex: 0,
    level: null, // generated level data (grid, exit, pickups, ...)
    px: 1, py: 1, // player position in float cell coords (for easing)
    cx: 1, cy: 1, // player cell
    fromX: 1, fromY: 1, // easing start cell
    moveT: 1, // 0..1 progress of the current step (1 = arrived)
    moving: false,
    path: [], // click-to-move queue of cells
    queued: null, // keyboard direction waiting for the current step
    explored: new Set(),
    hearts: MAX_HEARTS,
    embers: 0,
    hasKey: false,
    compassUses: COMPASS_USES,
    compassUntil: 0, // ms timestamp while the compass arrow shows
    lightBonus: 0,
    moves: 0,
    elapsed: 0, // seconds, counts up while playing
    totalMoves: 0,
    totalEmbers: 0,
    shake: 0,
    invulnerableUntil: 0,
    now: 0, // ms clock the world owns (so shots can freeze it)
    finished: false, // whole run won
    dead: false,
    levelDoneAt: 0,
  };

  function lightRadius() {
    return state.level.def.light + state.lightBonus;
  }

  /** Snap the eased visual position onto the logical cell (screenshot mode). */
  function snap() {
    state.px = state.cx;
    state.py = state.cy;
    state.moveT = 1;
    state.moving = false;
  }

  function markExplored(cx, cy) {
    const r = Math.ceil(lightRadius());
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= state.level.cols || y >= state.level.rows) continue;
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r + 2) continue;
        state.explored.add(keyOf(x, y));
      }
    }
  }

  function loadLevel(index) {
    state.levelIndex = index;
    state.level = generateLevel(rng, index);
    state.cx = state.level.start.x;
    state.cy = state.level.start.y;
    state.px = state.cx;
    state.py = state.cy;
    state.fromX = state.cx;
    state.fromY = state.cy;
    state.moveT = 1;
    state.moving = false;
    state.path = [];
    state.queued = null;
    state.explored = new Set();
    state.hasKey = false;
    state.lightBonus = 0;
    state.moves = 0;
    state.compassUntil = 0;
    state.shake = 0;
    markExplored(state.cx, state.cy);
  }

  function reset() {
    state.hearts = MAX_HEARTS;
    state.embers = 0;
    state.compassUses = COMPASS_USES;
    state.moves = 0;
    state.elapsed = 0;
    state.totalMoves = 0;
    state.totalEmbers = 0;
    state.finished = false;
    state.dead = false;
    state.levelDoneAt = 0;
    loadLevel(0);
  }

  function isFloor(x, y) {
    const l = state.level;
    return x >= 0 && y >= 0 && x < l.cols && y < l.rows && l.grid[y][x] === 0;
  }

  /** Resolve everything standing on the player's cell. Returns event flags. */
  function resolveCell() {
    const l = state.level;
    let events = EVENT_NONE;
    const k = keyOf(state.cx, state.cy);
    for (const e of l.embers) {
      if (!e.taken && e.x === state.cx && e.y === state.cy) {
        e.taken = true;
        state.embers += 1;
        state.totalEmbers += 1;
        events |= EVENT_EMBER;
      }
    }
    for (const t of l.torches) {
      if (!t.taken && t.x === state.cx && t.y === state.cy) {
        t.taken = true;
        state.lightBonus += 1.2;
        events |= EVENT_TORCH;
      }
    }
    if (l.key && !state.hasKey && l.key.x === state.cx && l.key.y === state.cy) {
      state.hasKey = true;
      events |= EVENT_KEY;
    }
    for (const trap of l.traps) {
      if (trap.armed && trap.x === state.cx && trap.y === state.cy) {
        trap.armed = false;
        if (state.now >= state.invulnerableUntil) {
          state.hearts -= 1;
          state.elapsed += TRAP_TIME_PENALTY;
          state.shake = 1;
          state.invulnerableUntil = state.now + 1200;
          events |= EVENT_TRAP;
          if (state.hearts <= 0) events |= EVENT_OVER;
        }
      }
    }
    // Exit: locked until the key is carried (level 1 is open).
    if (state.cx === l.exit.x && state.cy === l.exit.y) {
      if (l.def.locked && !state.hasKey) {
        events |= EVENT_BUMP; // rattles the locked gate
      } else {
        if (l.def.locked) events |= EVENT_UNLOCK;
        if (state.levelIndex + 1 >= LEVELS.length) {
          state.finished = true;
          events |= EVENT_WIN;
        } else {
          events |= EVENT_LEVEL;
        }
      }
    }
    return events;
  }

  /**
   * Step one tile in (dx, dy). Returns event flags; EVENT_BUMP when a wall
   * (or a locked gate) stops the move. Instant: the renderer eases the
   * visual position toward the new cell.
   */
  function stepTile(dx, dy) {
    if (state.finished || state.dead) return EVENT_NONE;
    const nx = state.cx + dx;
    const ny = state.cy + dy;
    if (!isFloor(nx, ny)) return EVENT_BUMP;
    state.fromX = state.cx;
    state.fromY = state.cy;
    state.cx = nx;
    state.cy = ny;
    state.moveT = 0;
    state.moving = true;
    state.moves += 1;
    state.totalMoves += 1;
    markExplored(nx, ny);
    return resolveCell();
  }

  function nextLevel() {
    state.levelDoneAt = 0;
    loadLevel(state.levelIndex + 1);
  }

  function retryLevel() {
    state.hearts = MAX_HEARTS;
    state.dead = false;
    loadLevel(state.levelIndex);
  }

  function useCompass() {
    if (state.compassUses <= 0 || state.finished || state.dead) return EVENT_NONE;
    state.compassUses -= 1;
    state.compassUntil = state.now + 3000;
    return EVENT_COMPASS;
  }

  /** Click-to-move: BFS around walls (traps cost a detour, never a block). */
  function clickTo(x, y) {
    if (!isFloor(x, y) || state.finished || state.dead) return;
    const avoidTraps = (tx, ty) => {
      for (const trap of state.level.traps) {
        if (trap.armed && trap.x === tx && trap.y === ty) return true;
      }
      return false;
    };
    let path = bfsPath(state.level.grid, state.level.cols, state.level.rows,
      { x: state.cx, y: state.cy }, { x, y }, avoidTraps);
    if (!path) {
      path = bfsPath(state.level.grid, state.level.cols, state.level.rows,
        { x: state.cx, y: state.cy }, { x, y }, null);
    }
    if (path) state.path = path;
  }

  /**
   * Advance time: easing, click-path walking, wisp patrols, wisp touch,
   * compass expiry, shake decay. `dir` is the held keyboard direction
   * {dx, dy} or null. Returns event flags.
   */
  function update(dtMs, dir) {
    let events = EVENT_NONE;
    state.now += dtMs;
    if (state.finished || state.dead) return events;
    state.elapsed += dtMs / 1000;

    if (state.moving) {
      state.moveT += dtMs / MOVE_MS;
      if (state.moveT >= 1) {
        state.moveT = 1;
        state.moving = false;
        state.px = state.cx;
        state.py = state.cy;
      } else {
        state.px = state.fromX + (state.cx - state.fromX) * ease(state.moveT);
        state.py = state.fromY + (state.cy - state.fromY) * ease(state.moveT);
      }
    }

    if (!state.moving) {
      if (state.path.length > 0) {
        const next = state.path[0];
        const e = stepTile(next.x - state.cx, next.y - state.cy);
        events |= e;
        if (e & EVENT_BUMP) state.path = [];
        else state.path.shift();
      } else if (dir) {
        const e = stepTile(dir.dx, dir.dy);
        events |= e;
        if (e & EVENT_BUMP) state.queued = null;
      } else if (state.queued) {
        const q = state.queued;
        state.queued = null;
        const e = stepTile(q.dx, q.dy);
        events |= e;
      }
    }

    // Wisp patrol: drift along its corridor loop; touch costs a heart.
    for (const w of state.level.wisps) {
      w.t += dtMs;
      const stepMs = 420;
      while (w.t >= stepMs) {
        w.t -= stepMs;
        w.index += w.dir;
        if (w.index >= w.path.length - 1) { w.index = w.path.length - 1; w.dir = -1; }
        if (w.index <= 0) { w.index = 0; w.dir = 1; }
      }
      const cell = w.path[w.index];
      if (cell.x === state.cx && cell.y === state.cy && state.now >= state.invulnerableUntil) {
        state.hearts -= 1;
        state.shake = 1;
        state.invulnerableUntil = state.now + 1500;
        events |= EVENT_WISP;
        if (state.hearts <= 0) events |= EVENT_OVER;
      }
    }

    if (state.shake > 0) state.shake = Math.max(0, state.shake - dtMs / 350);
    return events;
  }

  function ease(t) {
    return t * t * (3 - 2 * t); // smoothstep: quick start, soft arrival
  }

  function exploredCount() {
    return state.explored.size;
  }

  function exitDistance() {
    const l = state.level;
    return Math.abs(l.exit.x - state.cx) + Math.abs(l.exit.y - state.cy);
  }

  function exitDirection() {
    const l = state.level;
    const dx = l.exit.x - state.cx;
    const dy = l.exit.y - state.cy;
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west';
    return dy > 0 ? 'south' : 'north';
  }

  reset();
  return {
    state, reset, loadLevel, update, stepTile, clickTo, useCompass,
    nextLevel, retryLevel, lightRadius, exploredCount, exitDistance,
    exitDirection, isFloor, snap,
  };
}
