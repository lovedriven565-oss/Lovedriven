import { clamp, ease } from './course';
import { gatePose, gates, sprintGates } from './slalom';
import type { Race } from './race';

// Brake the sideways motion before the target, so short swipes settle without a correction.
export function dragSteer(r: Race, target: number) {
  const offset = target - r.x;
  if (!r.glide) return clamp(offset * 0.39, -1, 1);
  return clamp((offset - r.vx * (r.air ? 0.14 : 0.09)) * 0.34, -1, 1);
}

export function approachSteer(r: Race, steer: number) {
  // Assist only an approach already aimed at the opening. The player chooses the route.
  const upcoming = r.glide && !r.air && Math.abs(r.x) > 0.6 ? (r.sprint ? sprintGates : gates)[r.nextGate] : undefined;
  if (upcoming && upcoming.z - r.z < 32 && Math.abs(steer) < 0.22) {
    const target = gatePose(upcoming, r.high, r.time);
    const dx = target.x - r.x;
    if (Math.abs(dx) < target.width + 1.05) {
      // The narrow bridge gates move while the player holds a straight line.
      const bridge = r.is54 && r.high && upcoming.fork;
      const correction = bridge ? clamp(dx * 0.16, -0.21, 0.21) : clamp(dx * 0.095, -0.18, 0.18);
      steer += correction * ease(32, 8, upcoming.z - r.z);
    }
  }
  return steer;
}
