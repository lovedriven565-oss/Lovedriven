import { FORK, SPRINT } from './course';

// Only cue turns with room to change edges before the next ramp or bank.
// Positive X is screen-left. The bridge and bypass have mirrored turns.
export function exitDirection(z: number, high: boolean, sprint: boolean) {
  switch (z) {
    case 130:
    case 460: return -1;
    case 2000: return high ? 1 : -1;
    case 2330: return sprint ? -1 : 0;
    case 2600:
    case 3740: return 1;
    default: return 0;
  }
}

export const gates = [
  [130, 4, 0], [242, -3, 0], [460, 5, 1.5],
  [664, -8, 0], [854, 4, 1], [1106, 8, 0], [1305, -5, 2],
  [1612, -8, 0], [2000, -8.3, 0.4], [2140, -4.7, 0.4], [2330, 5, 1.5],
  [2600, -5, 2], [2825, 8, 0], [3000, -3, 1],
  [3270, -8, 0], [3450, 6, 2], [3552, 2, 0], [3740, -4, 2], [3840, 4, 0],
].map(([z, x, swing]) => ({
  z, x, swing, fork: z > FORK.deck && z < FORK.merge,
  sprint: z > SPRINT.start && z < SPRINT.end,
}));

export const sprintGates = gates.filter(g => g.sprint);
export type Gate = typeof gates[number];

export function gatePose(g: Gate, high: boolean, time: number) {
  const offset = g.swing * Math.sin(time * 2.2 + g.z);
  if (g.fork && !high) return { x: (g.x < -6 ? 8 : 2) + offset, width: 2.05 };
  return { x: g.x + offset, width: g.fork ? 1.65 : 2.5 };
}
