import { ease, windowAt } from './course';
import type { Race } from './race';

export function glideSpeed(r: Race) {
  if (r.fastGlide) {
    // Let the player settle onto a line before the ramp. Coast through the last gate.
    const slope = 4 * windowAt(r.z, 1480, 1705, 65) + 4 * windowAt(r.z, 1970, 2330, 70);
    const launch = 14 * windowAt(r.z, 1740, 1970, 65);
    const spark = 9 * ease(0, 0.65, r.boost);
    const skill = 6 * ease(0, 0.55, Math.max(r.pulse, r.surge));
    return 35 + slope + launch + spark + skill - 7 * ease(0, 0.5, r.skid);
  }

  // Rolling hills, a short rush over the lip and a gentle run into the village.
  const hill = 4 * windowAt(r.z, 1510, 1705, 65) + 5 * windowAt(r.z, 2020, 2260, 90);
  const lip = 12 * windowAt(r.z, 1750, 1960, 58);
  const home = 6 * ease(2310, 2390, r.z);
  // Keep the fork readable. Carry speed over the gap, ease off before the next gate.
  const carry = r.is54
    ? 2 * windowAt(r.z, 1480, 1705, 48) + 7 * windowAt(r.z, 1760, 1960, 44)
      + 2.5 * windowAt(r.z, 1960, 2340, 60)
    : 0;
  const reward = r.winterRun ? 5 * ease(0, 0.6, Math.max(r.pulse, r.surge)) : 0;
  return reward + 25 + hill + lip + carry - home + 7 * ease(0, 0.7, r.boost) - 6 * ease(0, 0.5, r.skid);
}
