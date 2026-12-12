// Lantern Maze — all canvas drawing: maze, lantern light, player, HUD,
// minimap, side panel, compass arrow and every screen. Drawing only: the
// world's state and the current screen in, pixels out. The 1280x800 logical
// view is scaled to the window and centred.
import { COLORS, FONT, HUD_H, MAZE, PANEL, VIEW } from './config.js';
import { WALL } from './maze.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_LEVEL = 'level';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // Offscreen canvas for the darkness overlay (a radial hole is punched out
  // around the lantern each frame).
  const dark = document.createElement('canvas');
  dark.width = VIEW.W;
  dark.height = VIEW.H;
  const dctx = dark.getContext('2d');
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.W, canvas.height / VIEW.H);
    view.x = (canvas.width - VIEW.W * view.scale) / 2;
    view.y = (canvas.height - VIEW.H * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px ${FONT}`);
    ctx.font = fonts.get(key);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function fmtTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function cellSize(level) {
    return Math.min(MAZE.w / level.cols, MAZE.h / level.rows);
  }

  function mazeOrigin(level) {
    const cs = cellSize(level);
    return {
      cs,
      ox: MAZE.x + (MAZE.w - cs * level.cols) / 2,
      oy: MAZE.y + (MAZE.h - cs * level.rows) / 2,
    };
  }

  function drawMaze(state, timeMs) {
    const level = state.level;
    const { cs, ox, oy } = mazeOrigin(level);
    const shake = state.shake * 6;
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    ctx.save();
    ctx.translate(sx, sy);

    // Floor.
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        if (level.grid[y][x] === WALL) continue;
        ctx.fillStyle = (x + y) % 2 === 0 ? COLORS.floor : COLORS.floorAlt;
        ctx.fillRect(ox + x * cs, oy + y * cs, cs + 0.5, cs + 0.5);
      }
    }
    // Walls: raised indigo blocks with a lit top edge so corridors read at a glance.
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        if (level.grid[y][x] !== WALL) continue;
        const px = ox + x * cs;
        const py = oy + y * cs;
        ctx.fillStyle = COLORS.wallEdge;
        ctx.fillRect(px, py, cs + 0.5, cs + 0.5);
        ctx.fillStyle = COLORS.wall;
        ctx.fillRect(px + 1, py + 1, cs - 1, cs - 1);
        ctx.fillStyle = COLORS.wallTop;
        ctx.fillRect(px + 1, py + 1, cs - 2, Math.max(2, cs * 0.12));
      }
    }

    // Exit portal: glowing green, a light column and an EXIT label — the
    // goal must be findable at a glance, even in the dark.
    const ex = ox + (level.exit.x + 0.5) * cs;
    const ey = oy + (level.exit.y + 0.5) * cs;
    const pulse = 0.75 + 0.25 * Math.sin(timeMs / 280);
    const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, cs * 1.6);
    glow.addColorStop(0, 'rgba(57,255,136,0.85)');
    glow.addColorStop(0.5, 'rgba(31,214,122,0.35)');
    glow.addColorStop(1, 'rgba(31,214,122,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(ex - cs * 1.6, ey - cs * 1.6, cs * 3.2, cs * 3.2);
    ctx.fillStyle = COLORS.exit;
    ctx.beginPath();
    ctx.arc(ex, ey, cs * 0.3 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.exit;
    ctx.lineWidth = Math.max(2, cs * 0.06);
    ctx.beginPath();
    ctx.arc(ex, ey, cs * 0.42 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    if (level.def.locked && !state.hasKey) {
      // Locked gate: gold bars across the portal.
      ctx.strokeStyle = COLORS.key;
      ctx.lineWidth = Math.max(2, cs * 0.09);
      ctx.beginPath();
      ctx.moveTo(ex - cs * 0.3, ey - cs * 0.3);
      ctx.lineTo(ex + cs * 0.3, ey + cs * 0.3);
      ctx.moveTo(ex + cs * 0.3, ey - cs * 0.3);
      ctx.lineTo(ex - cs * 0.3, ey + cs * 0.3);
      ctx.stroke();
    }
    text('EXIT', ex, oy + level.exit.y * cs - 4, Math.max(11, cs * 0.42), COLORS.exit, 'center', 800);

    // Pickups.
    for (const e of level.embers) {
      if (e.taken) continue;
      const cx = ox + (e.x + 0.5) * cs;
      const cy = oy + (e.y + 0.5) * cs;
      const flick = 0.8 + 0.2 * Math.sin(timeMs / 200 + e.x * 3);
      ctx.fillStyle = COLORS.ember;
      ctx.globalAlpha = flick;
      ctx.beginPath();
      ctx.arc(cx, cy, cs * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (const t of level.torches) {
      if (t.taken) continue;
      const cx = ox + (t.x + 0.5) * cs;
      const cy = oy + (t.y + 0.5) * cs;
      ctx.fillStyle = '#7a5230';
      ctx.fillRect(cx - cs * 0.05, cy - cs * 0.1, cs * 0.1, cs * 0.3);
      const flame = 0.85 + 0.15 * Math.sin(timeMs / 130 + t.y);
      ctx.fillStyle = COLORS.torch;
      ctx.beginPath();
      ctx.arc(cx, cy - cs * 0.18, cs * 0.16 * flame, 0, Math.PI * 2);
      ctx.fill();
    }
    if (level.key && !state.hasKey) {
      const cx = ox + (level.key.x + 0.5) * cs;
      const cy = oy + (level.key.y + 0.5) * cs;
      const bob = Math.sin(timeMs / 300) * cs * 0.06;
      ctx.strokeStyle = COLORS.key;
      ctx.lineWidth = Math.max(2, cs * 0.09);
      ctx.beginPath();
      ctx.arc(cx - cs * 0.08, cy + bob, cs * 0.13, 0, Math.PI * 2);
      ctx.moveTo(cx + cs * 0.05, cy + bob);
      ctx.lineTo(cx + cs * 0.28, cy + bob);
      ctx.moveTo(cx + cs * 0.18, cy + bob);
      ctx.lineTo(cx + cs * 0.18, cy + bob + cs * 0.1);
      ctx.stroke();
    }
    for (const trap of level.traps) {
      if (!trap.armed) continue;
      const cx = ox + (trap.x + 0.5) * cs;
      const cy = oy + (trap.y + 0.5) * cs;
      ctx.fillStyle = COLORS.trapHot;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const tx = cx + (i - 1) * cs * 0.22;
        ctx.moveTo(tx - cs * 0.09, cy + cs * 0.18);
        ctx.lineTo(tx, cy - cs * 0.2);
        ctx.lineTo(tx + cs * 0.09, cy + cs * 0.18);
      }
      ctx.fill();
    }
    // Patrolling wisps: pale drifting ghosts.
    for (const w of level.wisps) {
      const cell = w.path[w.index];
      const cx = ox + (cell.x + 0.5) * cs;
      const cy = oy + (cell.y + 0.5) * cs + Math.sin(timeMs / 240) * cs * 0.06;
      ctx.fillStyle = COLORS.wisp;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, cs * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(cx, cy + cs * 0.1, cs * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b1030';
      ctx.beginPath();
      ctx.arc(cx - cs * 0.09, cy - cs * 0.04, cs * 0.045, 0, Math.PI * 2);
      ctx.arc(cx + cs * 0.09, cy - cs * 0.04, cs * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    // The planned click path, drawn faintly so the player can see the route.
    if (state.path.length > 0) {
      ctx.fillStyle = 'rgba(255,179,71,0.35)';
      for (const cell of state.path) {
        ctx.beginPath();
        ctx.arc(ox + (cell.x + 0.5) * cs, oy + (cell.y + 0.5) * cs, cs * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player: a lantern-bearer — warm cloak dot with a flame above it.
    const px = ox + (state.px + 0.5) * cs;
    const py = oy + (state.py + 0.5) * cs;
    const blink = state.now < state.invulnerableUntil && Math.floor(state.now / 120) % 2 === 0;
    if (!blink) {
      const halo = ctx.createRadialGradient(px, py, 2, px, py, cs * 0.9);
      halo.addColorStop(0, 'rgba(255,207,110,0.9)');
      halo.addColorStop(1, 'rgba(255,179,71,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(px - cs, py - cs, cs * 2, cs * 2);
      ctx.fillStyle = COLORS.player;
      ctx.beginPath();
      ctx.arc(px, py + cs * 0.08, cs * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath();
      ctx.arc(px, py - cs * 0.18, cs * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Compass: an arrow + distance to the exit while it is active.
    if (state.now < state.compassUntil) {
      const dx = level.exit.x - state.cx;
      const dy = level.exit.y - state.cy;
      const angle = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(px, py - cs * 0.8);
      ctx.rotate(angle);
      ctx.fillStyle = COLORS.exit;
      ctx.beginPath();
      ctx.moveTo(cs * 0.5, 0);
      ctx.lineTo(-cs * 0.2, -cs * 0.18);
      ctx.lineTo(-cs * 0.2, cs * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      text(`${Math.abs(dx) + Math.abs(dy)} steps`, px, py - cs * 1.1, Math.max(12, cs * 0.4), COLORS.exit, 'center', 700);
    }

    ctx.restore();

    // Darkness: everything outside the lantern radius goes near-black, with
    // a soft warm falloff. The maze under the light stays fully readable.
    const lightPx = (state.level.def.light + state.lightBonus) * cs;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, VIEW.W, VIEW.H);
    dctx.fillStyle = 'rgba(3,5,16,0.94)';
    dctx.fillRect(0, 0, VIEW.W, VIEW.H);
    dctx.globalCompositeOperation = 'destination-out';
    const grad = dctx.createRadialGradient(px, py, lightPx * 0.25, px, py, lightPx);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.7, 'rgba(0,0,0,0.92)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = grad;
    dctx.beginPath();
    dctx.arc(px, py, lightPx, 0, Math.PI * 2);
    dctx.fill();
    ctx.drawImage(dark, 0, 0);
  }

  function drawHud(state, screen) {
    ctx.fillStyle = COLORS.hudBg;
    ctx.fillRect(0, 0, VIEW.W, HUD_H);
    ctx.fillStyle = COLORS.hudLine;
    ctx.fillRect(0, HUD_H - 2, VIEW.W, 2);
    text('LANTERN MAZE', 20, 42, 28, COLORS.accent, 'left', 800);
    const level = state.levelIndex + 1;
    let x = 300;
    const item = (label, value, color) => {
      text(label, x, 42, 22, COLORS.dimText, 'left', 700);
      const w = ctx.measureText(label).width;
      text(value, x + w + 8, 42, 22, color || COLORS.text, 'left', 800);
      x += w + 8 + ctx.measureText(value).width + 34;
    };
    item('LEVEL', `${level}/5`);
    item('TIME', fmtTime(state.elapsed));
    // On the win screen the HUD counts the whole run, like the overlay
    // beneath it; during play it counts the current level.
    item('MOVES', String(screen === SCREEN_WIN ? state.totalMoves : state.moves));
    item('EMBERS', String(state.embers), COLORS.ember);
    const hearts = '♥'.repeat(state.hearts) + '♡'.repeat(Math.max(0, 3 - state.hearts));
    text(hearts, x, 42, 24, COLORS.danger, 'left', 800);
    x += ctx.measureText(hearts).width + 34;
    if (state.hasKey) item('KEY', 'YES', COLORS.key);
    else if (state.level.def.locked) item('KEY', '—', COLORS.dimText);
    item('COMPASS', `${state.compassUses}x`, COLORS.exit);
  }

  function drawMinimap(state) {
    const level = state.level;
    const px = PANEL.x;
    const py = PANEL.y;
    const pw = PANEL.w;
    ctx.fillStyle = COLORS.hudBg;
    ctx.fillRect(px, py, pw, 300);
    ctx.strokeStyle = COLORS.hudLine;
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, 300);
    text('MINIMAP — explored', px + 14, py + 28, 17, COLORS.dimText, 'left', 700);
    const mapSize = Math.min(pw - 28, 240);
    const mcs = mapSize / Math.max(level.cols, level.rows);
    const mx = px + (pw - mcs * level.cols) / 2;
    const my = py + 44 + (240 - mcs * level.rows) / 2;
    // Unexplored stays black; explored floor fills in amber as you go.
    ctx.fillStyle = COLORS.minimapUnexplored;
    ctx.fillRect(mx, my, mcs * level.cols, mcs * level.rows);
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        if (!state.explored.has(`${x},${y}`)) continue;
        ctx.fillStyle = level.grid[y][x] === WALL ? COLORS.minimapWall : COLORS.minimapFloor;
        ctx.fillRect(mx + x * mcs, my + y * mcs, mcs + 0.5, mcs + 0.5);
      }
    }
    const total = level.cols * level.rows;
    const pct = Math.round((state.explored.size / total) * 100);
    text(`${pct}% explored`, px + 14, py + 292, 15, COLORS.dimText, 'left', 700);
    // Exit marker (only once its cell is explored) and the player dot.
    if (state.explored.has(`${level.exit.x},${level.exit.y}`)) {
      ctx.fillStyle = COLORS.exit;
      ctx.beginPath();
      ctx.arc(mx + (level.exit.x + 0.5) * mcs, my + (level.exit.y + 0.5) * mcs, Math.max(3, mcs * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = COLORS.player;
    ctx.beginPath();
    ctx.arc(mx + (state.cx + 0.5) * mcs, my + (state.cy + 0.5) * mcs, Math.max(3, mcs * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3d0';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawPanel(state) {
    const level = state.level;
    const px = PANEL.x;
    const py = PANEL.y + 316;
    const pw = PANEL.w;
    ctx.fillStyle = COLORS.hudBg;
    ctx.fillRect(px, py, pw, PANEL.h - 316);
    ctx.strokeStyle = COLORS.hudLine;
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, PANEL.h - 316);
    const lines = [
      ['GOAL', level.def.locked && !state.hasKey
        ? 'Find the golden key, then reach the green EXIT.'
        : 'Reach the glowing green EXIT portal.'],
      ['LIGHT', `Lantern radius ${level.def.light + state.lightBonus} tiles — torches widen it.`],
      ['DANGER', level.def.wisps > 0
        ? 'Spike traps cost a heart +5s. Wisps patrol — do not touch them.'
        : 'Spike traps cost a heart +5s. Dead ends may hide them.'],
      ['CONTROLS', 'WASD / arrows to move · click a tile to walk there'],
      ['', 'C compass · R restart level · Enter start'],
    ];
    let y = py + 30;
    for (const [label, body] of lines) {
      if (label) text(label, px + 14, y, 16, COLORS.accent, 'left', 800);
      y += 22;
      // Simple word wrap for the body text.
      const words = body.split(' ');
      let line = '';
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > pw - 28 && line) {
          text(line, px + 14, y, 15, COLORS.text, 'left');
          y += 20;
          line = word;
        } else line = test;
      }
      if (line) { text(line, px + 14, y, 15, COLORS.text, 'left'); y += 20; }
      y += 12;
    }
  }

  function drawOverlay(title, lines, prompt, accent) {
    ctx.fillStyle = 'rgba(4,6,18,0.55)';
    ctx.fillRect(0, HUD_H, VIEW.W, VIEW.H - HUD_H);
    const w = 640;
    const h = 150 + lines.length * 36;
    const x = (VIEW.W - w) / 2;
    const y = (VIEW.H - h) / 2;
    ctx.fillStyle = COLORS.hudBg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent || COLORS.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    text(title, VIEW.W / 2, y + 64, 44, accent || COLORS.accent, 'center', 800);
    lines.forEach((line, i) => text(line, VIEW.W / 2, y + 112 + i * 36, 22, COLORS.text, 'center'));
    text(prompt, VIEW.W / 2, y + h - 28, 22, COLORS.accent, 'center', 700);
  }

  function draw(state, screen, timeMs) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawMaze(state, timeMs);
    drawHud(state, screen);
    drawMinimap(state);
    drawPanel(state);
    if (screen === SCREEN_TITLE) {
      drawOverlay('LANTERN MAZE', [
        'You are a lantern-bearer escaping a dark labyrinth.',
        'Find the golden key, dodge the spikes, reach the green EXIT.',
        '5 levels. The dark grows. Your light is all you have.',
      ], 'Click or press Enter to begin');
    } else if (screen === SCREEN_LEVEL) {
      drawOverlay(`LEVEL ${state.levelIndex} COMPLETE`, [
        `Time ${fmtTime(state.elapsed)}   ·   Moves ${state.moves}   ·   Embers ${state.embers}`,
        'The next maze is bigger, darker, and less forgiving.',
      ], 'Press Enter for the next level', COLORS.exit);
    } else if (screen === SCREEN_WIN) {
      drawOverlay('YOU ESCAPED!', [
        `All 5 levels cleared in ${fmtTime(state.elapsed)}`,
        `Total moves ${state.totalMoves}   ·   Embers collected ${state.totalEmbers}`,
        state.totalEmbers >= 40 ? 'A true lantern legend — nearly every ember found.' : 'The labyrinth bows to your light.',
      ], 'Press Enter to play again', COLORS.exit);
    } else if (screen === SCREEN_OVER) {
      drawOverlay('THE DARK WINS', [
        `You fell on level ${state.levelIndex + 1}.`,
        `Embers ${state.totalEmbers}   ·   Moves ${state.totalMoves}`,
        'Your lantern guttered out — but the maze is still there.',
      ], 'Press R to retry the level', COLORS.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
