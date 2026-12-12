// Lantern Maze — constants: sizes, colours, level definitions.
// One job: every tunable number lives here so balancing never touches logic.
export const VIEW = { W: 1280, H: 800 };

export const HUD_H = 64;
// Maze play area (left) and side panel (right, holds the minimap).
export const MAZE = { x: 16, y: 76, w: 940, h: 712 };
export const PANEL = { x: 972, y: 76, w: 292, h: 712 };

export const MOVE_MS = 150; // ms per tile step (smooth tile-to-tile easing)
export const COMPASS_USES = 3;
export const MAX_HEARTS = 3;
export const TRAP_TIME_PENALTY = 5; // seconds added when a spike trap bites

// Levels grow in size and shrink the lantern light. From level 2 the exit
// gate is locked and a key must be found first. Level 4 adds a patrolling
// wisp; level 5 combines everything with the smallest light.
export const LEVELS = [
  { cols: 15, rows: 11, light: 5.5, embers: 8,  torches: 2, traps: 2,  wisps: 0, locked: false },
  { cols: 19, rows: 13, light: 5.0, embers: 10, torches: 2, traps: 4,  wisps: 0, locked: true  },
  { cols: 23, rows: 15, light: 4.5, embers: 12, torches: 3, traps: 6,  wisps: 0, locked: true  },
  { cols: 27, rows: 19, light: 4.2, embers: 14, torches: 3, traps: 8,  wisps: 1, locked: true  },
  { cols: 31, rows: 21, light: 3.6, embers: 16, torches: 3, traps: 10, wisps: 2, locked: true  },
];

export const COLORS = {
  bg: '#070a1e',
  hudBg: '#0d1233',
  hudLine: '#2a3468',
  text: '#f2ead8',
  dimText: '#9aa3c7',
  accent: '#ffb347',
  floor: '#161d45',
  floorAlt: '#1a2150',
  floorSeen: '#232c5e',
  wall: '#3d478f',
  wallTop: '#5560b8',
  wallEdge: '#232a5e',
  exit: '#39ff88',
  exitGlow: '#1fd67a',
  ember: '#ff7a2f',
  torch: '#ffc93c',
  key: '#ffd94d',
  trap: '#8a93b8',
  trapHot: '#ff5a5a',
  wisp: '#aef3ff',
  player: '#ffcf6e',
  minimapWall: '#39448f',
  minimapFloor: '#8f7b3a',
  minimapUnexplored: '#05070f',
  danger: '#ff5a5a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
