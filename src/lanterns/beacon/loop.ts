import { clamp, ease } from '../course';
import type { Route } from './profile';
import { axis, grade } from './surface';

export const radius = 30;
export const circumference = 2*Math.PI*radius;
export const loopStart = (p:Route) => p.end-62;

// Tangent circle. Keep the main course station fixed during the turn. The
// extra arc length, local steering and camera all use the same metre sample.
export function loopPose(p:Route,distance:number,x:number) {
  const z=loopStart(p);
  const a=distance/radius;
  const yaw=Math.atan2(axis(p,z+1)-axis(p,z-1),2);
  const forward=(radius-x)*Math.sin(a), left=radius-(radius-x)*Math.cos(a);
  const worldZ=z-left*Math.sin(yaw)+forward*Math.cos(yaw);
  const slope=(grade(p,worldZ+1)-grade(p,worldZ-1))*.5;
  const worldX=axis(p,z)+left*Math.cos(yaw)+forward*Math.sin(yaw);
  // Both ends overlap the snow at the tangent. Keep the decking flush with
  // the straight route until it is clear of the main runners.
  const blend=ease(.65,10,Math.abs(worldX-axis(p,worldZ)));
  const height=1.6*(1-Math.cos(a));
  return {
    x:worldX,
    z:worldZ,
    y:grade(p,worldZ)+blend*(height+.22*ease(0,8,Math.min(distance,circumference-distance))
      + Math.max(0,Math.abs(x)-4)**2*.038),
    yaw:yaw+a, pitch:-Math.atan(1.6*Math.sin(a)/radius+slope*Math.cos(a+yaw)),
  };
}

export function remaining(r:{z:number;end:number;detour:number}) {
  return r.end-r.z + (r.detour>0 ? circumference-clamp(r.detour,0,circumference) : 0);
}
