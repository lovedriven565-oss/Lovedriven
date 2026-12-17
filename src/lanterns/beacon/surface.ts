import { altitude, center, clamp, ease, mix, rampHalfWidth, windowAt } from '../course';
import { iceLine, iceRise, iceWidth, mill, type Route } from './profile';

// The centreline and all surface samples are shared by the road builder,
// the shadow, the chase rig and the fixed-step simulation. X+ is screen left.
export function axis(p:Route,z:number) {
  const mark = p.survey(z);
  let lateral = center(mark);
  for (const [a,b] of p.extensions) {
    if (z > a && z < b) lateral += 15*Math.sin(2*Math.PI*(z-a)/(b-a))*windowAt(z,a,b,76);
  }
  return lateral;
}
export function grade(p:Route,z:number) {
  // Ease out of the last descent onto a flat headland. This lets the
  // moored boat and the pier share one horizontal water plane.
  const {crest,foot}=p.quay;
  if(z>crest){
    const t=Math.min(z-crest,foot-crest);
    z=crest+t*(1-.5*t/(foot-crest));
  }
  const mark=p.survey(z);
  return altitude(mark) - .145*(z-mark);
}
export function split(p:Route,z:number) {
  return windowAt(z,p.fork.decision,p.fork.merge,78);
}
export function pathX(p:Route,z:number,x:number,high=false) {
  // Give the unpowered shelf room to clear the left pier before the arch.
  const {decision,merge}=p.fork;
  const shelf=18*ease(decision,decision+75,z)*(1-ease(merge-144,merge,z));
  return axis(p,z)+x+(high?0:shelf);
}
export function snow(p:Route,z:number,x:number) {
  const b=p.bank(z);
  const bank=b && b.side*x>0 ? (b.start===p.bends[1].start?1.7:4.6)*windowAt(z,b.start,b.end,65) : 0;
  const stream=windowAt(z,mill.start-22,mill.lip+40,22);
  const side=Math.max(0,(Math.abs(x)-4)/7) *
    (x>0 ? 1-windowAt(z,p.end-117,p.end-6,17) : 1);
  const quay=x<0 ? 1-windowAt(z,p.quay.crest,p.quay.last,52)*.94 : 1;
  return grade(p,z) - 8*split(p,z) + (1.5+bank)*side**2*(1-stream)*quay
    - .72*stream*ease(.5,5,-x);
}
export function yardHeight(p:Route,z:number) {
  return 6.8*windowAt(z,p.yard.split,p.yard.merge,60);
}

// Survey coordinates of the experimental crossing. The speed run keeps its
// original ford and raised ice lip. Positive x faces the mill (screen left).
export const crossing = {
  approach: mill.start-100, bank: mill.start-42, finish: mill.lip+36,
  timberX: -4.25, timberHalf: 2.45, gapStart: mill.start+9, gapEnd: mill.lip-9,
  rampX: -8.75, rampHalf: 1.8, rampStart: mill.start-26,
  landingX: 1.8, landingHalf: 3.65,
  leverZ: mill.start+21, leverX: 10.1, drumZ: mill.start+20, drumX: -10.4,
};
export type MillGround = 'snow'|'logs'|'ice'|'water'|'flight';
export const rampLane = (x:number) => Math.abs(x-crossing.rampX)<=crossing.rampHalf;
export const timberLane = (x:number) => Math.abs(x-crossing.timberX)<=crossing.timberHalf;
export const timberGap = (z:number) => z>crossing.gapStart && z<crossing.gapEnd;
// Keep the ice clear of the broken planks, even if both paths are open.
export const frozenLine = (z:number) => Math.max(iceLine(z),crossing.timberX+crossing.timberHalf+iceWidth+.28);
export function rampHeight(z:number,x:number) {
  const shoulder=1-ease(crossing.rampHalf,crossing.rampHalf+.46,Math.abs(x-crossing.rampX));
  return 3.55*shoulder*clamp((z-crossing.rampStart)/(mill.start-crossing.rampStart),0,1)**2;
}
export function crossingSurface(p:Route,z:number,x:number,ground:MillGround) {
  if (ground==='water') return snow(p,z,x)-.22;
  if (z<crossing.rampStart) return surface(p,z,x);
  if (z<mill.start || (z===mill.start && ground==='snow')) return snow(p,z,x)+rampHeight(z,x);
  if (z>mill.lip) return snow(p,z,x);
  const blend=windowAt(z,mill.start,mill.lip,5);
  if (ground==='logs') return mix(snow(p,z,x),grade(p,z)+.4,blend);
  if (ground==='ice') return mix(snow(p,z,x),grade(p,z)+.31,blend);
  return snow(p,z,x);
}
export function jumpY(p:Route,z:number,lipY:number,length:number) {
  const progress=clamp((z-mill.start)/length,0,1);
  const rise=lipY-grade(p,mill.start);
  // Ballistic height relative to the downhill tangent. The same takeoff
  // slope and effective gravity determine the range in the simulation.
  return grade(p,z)+(1-progress)*(rise+(rise+.31*length)*progress);
}
export function surface(p:Route,z:number,x:number,high=false,upper=false,ice=false) {
  if (high) {
    const edge = Math.max(0,(Math.abs(x)-4)/7);
    return grade(p,z)+2*split(p,z)+1.5*edge**2*ease(p.fork.merge-40,p.fork.merge,z);
  }
  let y=snow(p,z,x);
  if (z >= mill.start && z <= mill.lip) {
    if (ice && Math.abs(x-iceLine(z)) <= iceWidth) return grade(p,z)+iceRise(z);
    return y;
  }
  if (upper && z>=p.yard.split && z<p.yard.merge) return y+yardHeight(p,z);
  for(const lip of p.ramps) {
    if (lip===mill.lip || lip===p.yard.gate || z>lip || z<lip-24) continue;
    const edge=Math.abs(x-p.line(lip));
    y+=1.6*(1-ease(rampHalfWidth,rampHalfWidth+1,edge))*((z-lip+24)/24)**2;
  }
  return y;
}

export function flightY(p:Route, lip:number, length:number, startY:number, z:number, x:number, high:boolean) {
  const end=lip+length;
  const progress=clamp((z-lip)/length,0,1);
  const bridge=lip===p.fork.lip;
  const landing=bridge && !high
    ? mix(surface(p,end,x,true),surface(p,end,x),ease(p.fork.decision,end,z))
    : surface(p,end,x,high);
  return mix(startY,landing,progress)+(bridge?8:6)*4*progress*(1-progress);
}
