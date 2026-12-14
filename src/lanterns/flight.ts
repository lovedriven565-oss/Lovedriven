import { clamp, ease, FORK, mix, roadY } from './course';
import type { Race } from './race';

export function jumpLength(lip: number, compact: boolean) {
  if (lip !== FORK.lip) return 92;
  // Touch down on solid decking, after the route has been decided.
  return compact ? FORK.deck + 6 - lip : 120;
}

export function canBrace(r: Race) {
  return r.slalom && r.air > 0 && !r.brace && r.spin >= r.flips - 0.04 &&
    r.lip + r.jumpLength - r.z <= r.speed * (r.winter ? 0.8 : 0.43);
}

export function riderY(r: Race) {
  if (!r.air) return roadY(r.z, r.x, r.high) + r.edgeDrop;
  const progress = clamp((r.z - r.lip) / r.jumpLength, 0, 1);
  const height = r.playground?.finale?.gliding ? 10 : r.lip !== FORK.lip ? 6 : r.is54 ? 4.2 : 8;
  // Aim for the deck while airborne. Blend down to the bypass after a miss.
  const end = r.lip + r.jumpLength;
  const landing =
    r.lip === FORK.lip && !r.high
      ? mix(roadY(end, r.x, true), roadY(end, r.x, false), ease(FORK.decision, end, r.z))
      : roadY(end, r.x, r.high);
  return mix(roadY(r.lip, r.takeoffX, false), landing, progress) + height * 4 * progress * (1 - progress);
}
