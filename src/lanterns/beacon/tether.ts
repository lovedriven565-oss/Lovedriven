import { clamp, ease } from '../course';
import type { Race } from '../race';
import type { Route } from './profile';

export type Hook = 'pine' | 'ring';

export function anchor(p:Route,hook:Hook) {
  return hook==='pine' ? {x: 12.7,y: 5.2,z:p.pine} : {x:-6.5,y:11,z:p.fork.lip+12};
}

// Anchor on the inside of the turn, then gradually pull the nose towards
// the tangent. The rider keeps some authority while the rope is taut.
export function tension(r:Race,p:Route,hook:Hook,steer:number) {
  const aim = hook === 'pine' ? 9.2 - 11*ease(p.pine-18,p.pine+30,r.z) : p.line(p.fork.lip);
  return clamp((aim-r.x)*.46-r.vx*.028+steer*.24,-1,1);
}
