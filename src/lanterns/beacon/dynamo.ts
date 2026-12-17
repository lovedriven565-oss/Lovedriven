import { ease, STEP } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import { COST } from './profile';

// The sled comes to rest one cable length before the contact. Leave the
// last few metres for the runners to pass under the lifting arms.
export const cableLength=12;
export const shipAnswer=3.12;
export const endOfStory=5.8;
export function shipPose(age:number,reduced:boolean) {
  const run=reduced?0:ease(shipAnswer,6.6,age)*8.2;
  const heading=2.34;
  return {x:34+run*Math.sin(heading),z:3.2+run*Math.cos(heading),heading};
}
export const contactBand={from:.61,to:.91};
const sweep=1.84;
type Feedback=(id:Effect)=>void;

export function newDynamo(){
  return {
    phase:'approach' as 'approach'|'parked'|'connected',
    engaged:false, wind:0, misses:0,
  };
}
export type Dynamo=ReturnType<typeof newDynamo>;
export function needle(d:Dynamo){
  const u=(d.wind/sweep)%2;
  return u<1?u:2-u;
}
export function aligned(d:Dynamo){
  const value=needle(d);
  return value>=contactBand.from && value<=contactBand.to;
}
export function cancelWind(d:Dynamo){
  d.engaged=false;
  d.wind=0;
}

export function approachSocket(o:Order) {
  const r=o.race,d=o.journey!.dynamo;
  if(r.z<r.end-61 || r.detour || o.energy<COST || d.phase!=='approach')return;
  const left=r.end-cableLength-r.z;
  if(left>0) {
    r.speed=Math.min(r.speed,Math.sqrt(2*24*left));
    return;
  }
  r.speed=r.vx=r.edge=0;
  r.z=r.end-cableLength;
  d.phase='parked';
  o.until=0;
}

export function wind(o:Order,pressed:boolean,held:boolean,released:boolean,effect:Feedback) {
  const d=o.journey!.dynamo;
  if(d.phase!=='parked')return;
  if(pressed && held)d.engaged=true;
  if(!d.engaged)return;
  if(held){
    d.wind+=STEP;
    return;
  }
  if(released){
    if(aligned(d) && o.energy>=COST) {
      // Only a completed connection can start the last glide. The debit,
      // light and delivery still share one finish-line transaction.
      d.phase='connected';
      o.race.speed=8;
      effect('gate');
      d.engaged=false;
      return;
    }
    d.misses++;
    effect('warning');
  }
  cancelWind(d);
}

export function homecoming(o:Order,effect:Feedback){
  const r=o.race;
  const then=r.arrival;
  r.arrival+=STEP;
  if(then<shipAnswer && r.arrival>=shipAnswer)effect('bell');
  if(r.arrival>=endOfStory)r.phase='result';
}
