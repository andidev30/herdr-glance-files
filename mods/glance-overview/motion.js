// The office's clock. Animation is stepped, pixel-art style: main.js advances `tick` four times a
// second while `on` (someone works and the window is in front), and each moving piece derives its
// pose from it. One timer and a redraw at 4 fps cost far less than smooth loops, which redraw at 60.
export const motion = { on: true, tick: 0 };
export const TICK_MS = 250;

/** n-step cycle: 0..n-1, or 0 while still. */
export const step = (n, offset = 0) => motion.on ? (motion.tick + offset) % n : 0;
/** Back and forth over 0..n-1 (0, 1, … n-1, … 1, 0, …), or 0 while still. */
export const sweep = (n, offset = 0) => {
  if (!motion.on || n < 2) return 0;
  const p = 2 * (n - 1), i = (motion.tick + offset) % p;
  return i < n ? i : p - i;
};
