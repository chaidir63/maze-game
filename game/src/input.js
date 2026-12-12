// Lantern Maze — keyboard + mouse input. Held keys give a steering
// direction; one-shot presses (start, restart, compass) are queued as bit
// flags and taken once by the loop, so a press between two frames is never
// lost and never counted twice. Clicking a tile asks the world to walk there.
export const ACTION_CONFIRM = 1;
export const ACTION_RESTART = 2;
export const ACTION_COMPASS = 4;

const DIRS = {
  ArrowUp: { dx: 0, dy: -1 },
  KeyW: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
  KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  KeyA: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  KeyD: { dx: 1, dy: 0 },
};
const CONFIRM = new Set(['Space', 'Enter']);
const RESTART = new Set(['KeyR']);
const COMPASS = new Set(['KeyC']);

export function createInput(target, onClickTile) {
  const held = new Set();
  let actions = 0;

  function heldDirection() {
    // Last pressed key wins: scan the held set in insertion order, reversed.
    const keys = [...held].reverse();
    for (const code of keys) if (DIRS[code]) return DIRS[code];
    return null;
  }

  window.addEventListener('keydown', (event) => {
    if (DIRS[event.code]) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
      event.preventDefault();
    } else if (COMPASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_COMPASS;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => held.clear());

  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    const scaleX = target.width / rect.width;
    const scaleY = target.height / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    actions |= ACTION_CONFIRM;
    if (onClickTile) onClickTile(x, y);
  });

  return {
    direction() { return heldDirection(); },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
