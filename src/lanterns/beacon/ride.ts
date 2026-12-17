import { blueIce, clamp, ease, STEP, windowAt } from '../course';
import type { Race } from '../race';
import type { Route } from './profile';

// Transitions use the same authored metres as the decking and ice shader.
// The grip response is a rate, in inverse seconds. It never multiplies
// screen-space drag distances or changes which side a turn selects.
export function boardwalk(mark:number,x:number){
  return windowAt(mark,3600,3715,14)*(1-ease(9,11,Math.abs(x)));
}

export function boards(r:Race,p:Route) {
  if(r.millGround==='logs')return 1;
  if(r.detour || r.upper || (r.high && r.z>=p.fork.deck))return 1;
  return boardwalk(p.survey(r.z),r.x);
}

export function contact(r:Race,p:Route) {
  if(r.air)return 'air';
  if(r.ford)return 'water';
  if(r.onIce || blueIce(p.survey(r.z))>.4)return 'ice';
  if(boards(r,p)>.5)return 'wood';
  return 'snow';
}

export function traction(r:Race,p:Route,snowRate:number) {
  if(r.ford)return snowRate*1.32;
  // Narrow banks on the mill ramp still catch a sharp countersteer.
  if(r.onIce)return snowRate*.71;
  return snowRate*(1-.18*boards(r,p));
}

export function newRide(){
  return {lean:0,turnRate:0,heave:0,liftRate:0,pitch:0,pitchRate:0};
}
export type Ride=ReturnType<typeof newRide>;

// The seat and frame have different inertia. Integrate both in the shared
// fixed step, including the first contact after flight. The renderer can
// scale these secondary motions down without changing steering or airtime.
export function suspend(ride:Ride,r:Race,p:Route,landed:boolean,hit:boolean){
  const moving=r.phase==='run'?clamp(r.speed/38,0,1):0;
  const surface=contact(r,p);
  const distance=r.z+r.detour;
  const drift=surface==='ice'?.71:surface==='air'?.45:1;
  const body=clamp(-r.edge*.124-r.vx*.0046,-.212,.212)*drift*moving;
  const pitch=surface==='air'?-.093:clamp(-.032-r.pulse*.085+r.skid*.058,-.12,.098)*moving;
  const bump=surface==='wood'?.015*Math.sin(distance*1.43)
    :surface==='water'?.028*Math.sin(distance*.36+r.x)
    :surface==='snow'?.014*Math.sin(distance*.53)+.01*Math.sin(distance*.92+r.x*.23):0;
  if(landed){
    const kick=clamp(r.speed/55,.58,1.15);
    ride.liftRate-=3.95*kick;
    ride.pitchRate+=1.46*kick;
  }
  if(hit){
    ride.pitchRate+=2.8;
    ride.turnRate+=r.x>0?1.45:-1.45;
  }
  ride.turnRate+=STEP*(149*(body-ride.lean)-17.3*ride.turnRate);
  ride.lean+=STEP*ride.turnRate;
  ride.pitchRate+=STEP*(162*(pitch-ride.pitch)-15.2*ride.pitchRate);
  ride.pitch+=STEP*ride.pitchRate;
  ride.liftRate+=STEP*(620*(moving*bump-ride.heave)-25*ride.liftRate);
  ride.heave+=STEP*ride.liftRate;
}
