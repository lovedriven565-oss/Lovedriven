import { clamp, STEP } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import type { Route } from './profile';

export type Exit='road'|'tunnel';
type Phase='idle'|'reeling'|'align'|Exit;
type Feedback=(id:Effect)=>void;

// X is positive on the left. Aim is the hit coordinate on the receiver
// plane. A full pull moves it 8.6 metres per second, with a damped stop.
export const receiver={offset:43,x:6.25,radius:1.55,dwell:.31};
export function newReflector(){
  return {phase:'idle' as Phase,aim:0,v:0,lit:0,focus:0};
}
export type Reflector=ReturnType<typeof newReflector>;
export const caught=(m:Reflector)=>Math.abs(Math.abs(m.aim)-receiver.x)<=receiver.radius;
export const sideBit=(x:number)=>x>0?1:2;
export const alignedPair=(m:Reflector)=>m.lit===3;
export const mirrorStop=(p:Route)=>p.fork.merge-3;
export const mouth=(p:Route)=>p.fork.merge+63;
export const exit=(p:Route)=>p.fork.merge+145;
export function nearReflector(o:Order,p:Route){
  const r=o.race;
  return o.journey?.mirror.phase==='idle' && !r.crossed && r.z>=p.fork.merge-160 && r.z<p.fork.merge-56;
}

export function approachReflector(o:Order,p:Route){
  const r=o.race,m=o.journey!.mirror;
  if(m.phase==='reeling'){
    const left=mirrorStop(p)-r.z;
    if(left>0)r.speed=Math.min(r.speed,Math.sqrt(2*21*left));
    else {
      r.z=mirrorStop(p);
      r.speed=r.vx=r.edge=0;
      m.phase='align';
      o.until=0;
    }
  }
  // The chosen ice gallery has solid side rails under the hanging ice.
  if(m.phase==='tunnel' && r.z>=mouth(p) && r.z<exit(p)){
    const x=clamp(r.x,-9.6,-3.15);
    if(r.x!==x)r.vx=0;
    r.x=x;
  }
}

export function guideToGallery(o:Order,p:Route,steer:number) {
  const m=o.journey!.mirror,r=o.race;
  if(m.phase==='reeling')return clamp(-r.x*.44,-1,1);
  if(m.phase==='tunnel' && r.z<exit(p)){
    if(r.z<mouth(p))return clamp((-6.35-r.x)*.44+steer*.24,-1,1);
    if(!steer)return clamp((-6.35-r.x)*.44,-1,1);
  }
  return steer;
}

export function turnMirror(o:Order,steer:number,way:Exit|undefined,effect:Feedback) {
  const m=o.journey!.mirror;
  if(m.phase!=='align')return;
  if(way==='road' || (way==='tunnel' && alignedPair(m))){
    m.phase=way;
    if(way==='tunnel'){
      // The first ice fall is over the roof. It is not a dodge or shield
      // use and cannot award either the normal combo or a second charge.
      o.hazards.next++;
      o.race.boost=1.62;
      effect('bridge');
    }
    return;
  }
  if(alignedPair(m))return;
  m.v+=(steer*8.6-m.v)*(steer?10:15)*STEP;
  m.aim=clamp(m.aim+m.v*STEP,-10.25,10.25);
  const bit=sideBit(m.aim);
  if(!caught(m) || (m.lit&bit) || Math.abs(m.v)>3){
    m.focus=0;
    return;
  }
  m.focus+=STEP;
  if(m.focus>=receiver.dwell){
    m.lit|=bit;
    m.focus=m.v=0;
    effect(alignedPair(m)?'chain':'gate');
  }
}
