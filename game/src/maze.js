// Lantern Maze — maze generation and placement.
// One job: build the labyrinth (seeded recursive backtracker on an odd grid)
// and place the exit, key, torches, embers, traps and wisps. No drawing,
// no input, no sound: pure data the world steps through.
import { LEVELS } from './config.js';
import { shuffle } from './random.js';

export const WALL = 1;
export const FLOOR = 0;

const DIRS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

export function keyOf(x, y) {
  return `${x},${y}`;
}

/** Breadth-first distances from (sx, sy) over floor cells. */
export function bfsDistances(grid, cols, rows, sx, sy) {
  const dist = new Map();
  const queue = [{ x: sx, y: sy }];
  dist.set(keyOf(sx, sy), 0);
  while (queue.length > 0) {
    const cur = queue.shift();
    const d = dist.get(keyOf(cur.x, cur.y));
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === WALL) continue;
      if (dist.has(keyOf(nx, ny))) continue;
      dist.set(keyOf(nx, ny), d + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest path (list of cells, start excluded) or null when unreachable. */
export function bfsPath(grid, cols, rows, from, to, blocked) {
  const prev = new Map();
  const queue = [from];
  prev.set(keyOf(from.x, from.y), null);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.x === to.x && cur.y === to.y) {
      const path = [];
      let node = cur;
      while (node && !(node.x === from.x && node.y === from.y)) {
        path.unshift(node);
        node = prev.get(keyOf(node.x, node.y));
      }
      return path;
    }
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (grid[ny][nx] === WALL) continue;
      if (blocked && blocked(nx, ny)) continue;
      if (prev.has(keyOf(nx, ny))) continue;
      prev.set(keyOf(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

function carveMaze(rng, cols, rows) {
  const grid = Array.from({ length: rows }, () => Array(cols).fill(WALL));
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = FLOOR;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const dir of shuffle(rng, DIRS)) {
      const nx = cur.x + dir.dx * 2;
      const ny = cur.y + dir.dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === WALL) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = options[0];
    grid[cur.y + next.dir.dy][cur.x + next.dir.dx] = FLOOR;
    grid[next.ny][next.nx] = FLOOR;
    stack.push({ x: next.nx, y: next.ny });
  }
  // Knock a few extra loops in so the maze is a maze, not a single corridor:
  // a wrong turn should cost time, not strand the player.
  const loops = Math.floor((cols * rows) / 60);
  for (let i = 0; i < loops; i++) {
    const x = 1 + Math.floor(rng() * (cols - 2));
    const y = 1 + Math.floor(rng() * (rows - 2));
    if (grid[y][x] === WALL) grid[y][x] = FLOOR;
  }
  return grid;
}

/**
 * Generate one level. Returns the grid plus every placed thing:
 * start, exit (farthest reachable cell from start), key (far from both when
 * the exit is locked), embers, torches, traps and wisp patrol paths.
 */
export function generateLevel(rng, levelIndex) {
  const def = LEVELS[levelIndex];
  const { cols, rows } = def;
  const grid = carveMaze(rng, cols, rows);
  const start = { x: 1, y: 1 };
  const dist = bfsDistances(grid, cols, rows, start.x, start.y);

  // Exit: the farthest reachable floor cell from the start.
  let exit = start;
  let best = -1;
  for (const [k, d] of dist) {
    if (d > best) {
      best = d;
      const [x, y] = k.split(',').map(Number);
      exit = { x, y };
    }
  }

  const taken = new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y)]);
  const nearStart = (x, y) => Math.abs(x - start.x) + Math.abs(y - start.y) <= 2;

  function freeCell(farFrom) {
    const candidates = [];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        if (grid[y][x] !== FLOOR) continue;
        if (taken.has(keyOf(x, y))) continue;
        if (nearStart(x, y)) continue;
        if (farFrom && Math.abs(x - farFrom.x) + Math.abs(y - farFrom.y) < 4) continue;
        candidates.push({ x, y });
      }
    }
    if (candidates.length === 0) return null;
    const cell = candidates[Math.floor(rng() * candidates.length)];
    taken.add(keyOf(cell.x, cell.y));
    return cell;
  }

  // Key: far from the exit so fetching it is a real detour.
  let key = null;
  if (def.locked) key = freeCell(exit);

  const embers = [];
  for (let i = 0; i < def.embers; i++) {
    const cell = freeCell(null);
    if (cell) embers.push({ ...cell, taken: false });
  }
  const torches = [];
  for (let i = 0; i < def.torches; i++) {
    const cell = freeCell(null);
    if (cell) torches.push({ ...cell, taken: false });
  }
  const traps = [];
  for (let i = 0; i < def.traps; i++) {
    const cell = freeCell(exit);
    if (cell) traps.push({ ...cell, armed: true });
  }

  // Wisps patrol a real corridor path: pick two distant floor cells and walk
  // the shortest route between them, back and forth, forever.
  const wisps = [];
  for (let i = 0; i < def.wisps; i++) {
    const a = freeCell(null);
    const b = freeCell(a);
    if (!a || !b) continue;
    const path = bfsPath(grid, cols, rows, a, b, null);
    if (path && path.length > 4) {
      wisps.push({ path: [a, ...path], index: 0, dir: 1, t: 0 });
    }
  }

  return { def, grid, cols, rows, start, exit, key, embers, torches, traps, wisps };
}
