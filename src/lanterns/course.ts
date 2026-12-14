export const FINISH = 3900;
export const SPRINT = { start: 1480, end: 2390 };
export const FORK = { lip: 1810, decision: 1890, deck: 1910, merge: 2250 };
export const HALF = 11;
export const STEP = 1 / 120;
export const MILL_RAMP = 890;

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function ease(a: number, b: number, z: number) {
  const t = clamp((z - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function windowAt(z: number, a: number, b: number, fade: number) {
  return ease(a, a + fade, z) * (1 - ease(b - fade, b, z));
}

// The chase camera looks towards +Z. Positive lateral coordinates are screen left.
export function center(z: number) {
  return (
    28 * Math.sin(z / 128) +
    15 * Math.sin(z / 67) +
    31 * windowAt(z, 530, 1010, 188) -
    25 * windowAt(z, 1040, 1480, 165) +
    16 * Math.sin((z - 2700) / 52) * windowAt(z, 2650, 3650, 170)
  );
}

export function altitude(z: number) {
  return (
    -z * 0.145 +
    3.6 * Math.sin(z / 71) -
    58 * ease(200, 400, z) -
    20 * ease(1160, 1300, z) -
    33 * ease(3430, 3620, z) -
    15 * ease(2380, 2540, z) +
    0.145 * Math.max(0, z - 3850)
  );
}

export function forkWidth(z: number) {
  return windowAt(z, FORK.decision, FORK.merge, 78);
}

export function bypass(z: number) {
  return 18 * windowAt(z, FORK.decision, FORK.merge, 142);
}

export const banks = [
  { start: 540, end: 782, side: -1 },
  { start: 1010, end: 1210, side: 1 },
  { start: 1520, end: 1720, side: -1 },
  { start: 2730, end: 2910, side: 1 },
  { start: 3170, end: 3390, side: -1 },
];

export function bankAt(z: number) {
  return banks.find((b) => z >= b.start && z < b.end);
}

// Side channel under the firs. Its lip fades out before the second bank.
export function foxChannel(z: number, x: number) {
  return windowAt(z, 780, 1000, 68) * ease(1, 6, -x);
}
export const blueIce = (z: number) => windowAt(z, 2360, 2750, 65);
export const grotto = (z: number) => windowAt(z, 2340, 2650, 55);

export function ground(z: number, x: number) {
  const bank = bankAt(z);
  const extra = bank && x * bank.side > 0 ? 4.6 * windowAt(z, bank.start, bank.end, 65) : 0;
  const edge = Math.max(0, (Math.abs(x) - 4) / 7);
  return altitude(z) - 4.5 * foxChannel(z,x) - 8 * forkWidth(z) + (1.5 + extra) * edge * edge;
}

export const jumps = [270, MILL_RAMP, 1380, FORK.lip, 2440, 3030, 3570];
export function guide(z: number) {
  if (z < 395) return -2.4 * windowAt(z, 0, 395, 120);
  const bank = bankAt(z);
  if (bank) return 9 * bank.side * windowAt(z, bank.start, bank.end, 85);
  if (z >= 1720 && z < FORK.merge + 65) return -6.5 * windowAt(z, 1720, FORK.merge + 65, 65);
  return (
    4.6 * Math.sin(z / 49) * windowAt(z, 395, 540, 60) +
    4 * windowAt(z, 790, 1000, 80) -
    4 * windowAt(z, 1220, 1510, 115) +
    4 * windowAt(z, 2250, 2650, 140) -
    3 * windowAt(z, 2920, 3160, 100) +
    3.5 * windowAt(z, 3400, 3800, 130)
  );
}

export function laneZName(z: number) {
  if (z < 420) return 'Над облаками';
  if (z > 775 && z < 1000) return 'Лисья тропа';
  if (z < 1325) return 'Лесной вираж';
  if (z < 1670) return 'Водопад';
  if (z < 2300) return 'Лисий мост';
  if (z < 2630) return 'Синий грот';
  if (z < 2770) return 'Ледяная река';
  if (z > 3750) return 'Первый маяк';
  return 'Огни деревни';
}

export const lights = [
  105, 175, 244, 455, 596, 662, 698, 866, 1096, 1140, 1360, 1598, 1640, 1760, 1800, 1990, 2110, 2405, 2630,
  2815, 2850, 3000, 3255, 3310, 3530, 3740, 3830,
];

export const rampHalfWidth = 3.5;
export function rampHeight(z: number, x: number) {
  for (const lip of jumps) {
    if (z <= lip && z >= lip - 24) {
      const edge = Math.abs(x - guide(lip));
      const bevel = 1 - ease(rampHalfWidth, rampHalfWidth + 1, edge);
      return 1.6 * bevel * ((z - lip + 24) / 24) ** 2;
    }
  }
  return 0;
}

export function roadX(z: number, x: number, high: boolean) {
  return center(z) + x + (high ? 0 : bypass(z));
}

export function roadY(z: number, x: number, high: boolean) {
  if (!high) return ground(z, x) + rampHeight(z, x);
  const edge = Math.max(0, (Math.abs(x) - 4) / 7);
  return altitude(z) + 2 * forkWidth(z) + 1.5 * edge * edge * ease(FORK.merge - 40, FORK.merge, z);
}

export function limitX(z: number, x: number, high: boolean) {
  if (high) return clamp(x, -10, -3);
  return clamp(x, -10.5 + 10 * forkWidth(z), 10.5);
}
