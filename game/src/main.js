// Lantern Maze — boot and the one loop: input is read every frame, the
// world advances with real elapsed time, and the renderer paints what is
// there. Screens: title, play, level-complete, win, game over.
//
// ?seed=N fixes the maze. ?shot=start|play|key|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { makeRng } from './random.js';
import {
  createWorld,
  EVENT_COMPASS,
  EVENT_EMBER,
  EVENT_KEY,
  EVENT_LEVEL,
  EVENT_OVER,
  EVENT_TORCH,
  EVENT_TRAP,
  EVENT_UNLOCK,
  EVENT_WIN,
  EVENT_WISP,
} from './world.js';
import { ACTION_COMPASS, ACTION_CONFIRM, ACTION_RESTART, createInput } from './input.js';
import {
  createRenderer,
  SCREEN_LEVEL,
  SCREEN_OVER,
  SCREEN_PLAY,
  SCREEN_TITLE,
  SCREEN_WIN,
} from './render.js';
import { createSfx } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(makeRng(seed), seed);
// Debug/test handle: playtests and the mock judge can read live state.
window.__lantern = world;
const renderer = createRenderer(canvas);
const sfx = createSfx();

function runShot(name) {
  const scene = stageShot(name, world);
  window.__shotInfo = {
    screen: scene.screen,
    level: world.state.levelIndex + 1,
    moves: world.state.moves,
    totalMoves: world.state.totalMoves,
    embers: world.state.embers,
    hearts: world.state.hearts,
    hasKey: world.state.hasKey,
    explored: world.state.explored.size,
    elapsed: Math.round(world.state.elapsed),
    player: { x: world.state.cx, y: world.state.cy },
    exit: world.state.level.exit,
  };
  let painted = 0;
  function paint() {
    // Frozen deterministic clock: the same seed always paints the same frame.
    renderer.draw(world.state, scene.screen, world.state.now);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => {
    if (screen !== SCREEN_PLAY) return;
    const level = world.state.level;
    const cs = Math.min(940 / level.cols, 712 / level.rows);
    const ox = 16 + (940 - cs * level.cols) / 2;
    const oy = 76 + (712 - cs * level.rows) / 2;
    const cellX = Math.floor((x - ox) / cs);
    const cellY = Math.floor((y - oy) / cs);
    world.clickTo(cellX, cellY);
  });
  let screen = SCREEN_TITLE;
  let levelTimer = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce('Playing. Find the green exit.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (won) sfx.win();
    else sfx.lose();
    announce(won
      ? `You escaped in ${world.state.elapsed.toFixed(0)} seconds.`
      : `Game over on level ${world.state.levelIndex + 1}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions) sfx.unlock(); // a real gesture: audio may start now
    if (actions & ACTION_COMPASS && screen === SCREEN_PLAY) {
      if (world.useCompass() & EVENT_COMPASS) sfx.compass();
      return;
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) {
      world.retryLevel();
      screen = SCREEN_PLAY;
      announce(`Level ${world.state.levelIndex + 1} restarted.`);
      return;
    }
    if (!(actions & ACTION_CONFIRM)) return;
    if (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_OVER) {
      if (screen === SCREEN_OVER) world.retryLevel();
      startGame();
    } else if (screen === SCREEN_LEVEL) {
      world.nextLevel();
      screen = SCREEN_PLAY;
      announce(`Level ${world.state.levelIndex + 1}.`);
    }
  }

  function react(events) {
    if (events & EVENT_EMBER) sfx.ember();
    if (events & EVENT_TORCH) sfx.torch();
    if (events & EVENT_KEY) sfx.key();
    if (events & EVENT_UNLOCK) sfx.unlockDoor();
    if (events & EVENT_TRAP) {
      sfx.trap();
      announce(`Trap! ${world.state.hearts} hearts left. +5 seconds.`);
    }
    if (events & EVENT_WISP) {
      sfx.trap();
      announce(`Wisp touched you! ${world.state.hearts} hearts left.`);
    }
    if (events & EVENT_LEVEL) {
      sfx.level();
      screen = SCREEN_LEVEL;
      levelTimer = 0;
      announce(`Level ${world.state.levelIndex} complete.`);
    }
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) {
      world.state.dead = true;
      endGame(false);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(now - last, 250);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      const events = world.update(dt, input.direction());
      if (events) react(events);
    } else if (screen === SCREEN_LEVEL) {
      levelTimer += dt;
      if (levelTimer > 1800) {
        world.nextLevel();
        screen = SCREEN_PLAY;
      }
    }
    renderer.draw(world.state, screen, now);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) last = performance.now();
  });

  announce('Lantern Maze. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
