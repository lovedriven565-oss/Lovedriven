import { clamp, STEP } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import { COST, routes, type Route } from './profile';

export type Cast = 'free'|'early'|'late'|'clean'|'wide';

// Measure the approach in time, not metres. A boosted exit from the yard
// gives the same cue duration. The ring hangs 12 m beyond the lip.
const lead=.5;
const past=6;
export const beforeRelease=(o:Order,p:Route)=>o.race.z<p.fork.lip-lead*o.race.speed;
export const pastRing=(o:Order,p:Route)=>o.race.z>=p.fork.lip+past;
export function canCast(o:Order) {
  const p=routes[o.variant];
  return !!o.journey && o.rope && o.journey.pull===1 && !beforeRelease(o,p) && !pastRing(o,p);
}

export function ringInReach(o:Order,p:Route){
  const j=o.journey;
  return !!j && j.cast!=='clean' && o.race.z>=p.fork.lip-120 && !pastRing(o,p) &&
    (o.rope || o.race.z<p.fork.lip);
}

export function workRing(o:Order,p:Route,held:boolean,released:boolean,effect:(id:Effect)=>void) {
  const j=o.journey!, r=o.race;
  if(r.z<p.fork.lip-120 || r.z>=p.fork.decision || j.cast==='clean')return;
  if(!o.rope){j.pull=0;return;}
  if(pastRing(o,p)){
    j.cast='late';
    o.rope=false;
    j.pull=0;
    return;
  }
  if(held) {
    j.pull=clamp(j.pull+STEP/.36,0,1);
    j.cast='free';
    return;
  }
  if(released){
    if(canCast(o)){
      j.cast='clean';
      // The tangent at take-off gives the strongest forward impulse.
      // Keep the rider's lateral velocity and the ability to turn in air.
      const offset=(p.fork.lip-r.z)/Math.max(1,r.speed);
      j.impulse=1-.46*clamp(Math.abs(offset)/lead,0,1);
      r.speed+=j.impulse*7;
      r.boost=Math.max(r.boost,.57*j.impulse);
      effect('chain');
    } else j.cast='early';
  }
  o.rope=false;
  j.pull=0;
}

export function takeOff(o:Order,p:Route) {
  const r=o.race,j=o.journey!;
  if(r.z<p.fork.lip || r.z>=p.fork.decision || o.swung)return;
  if(j.cast!=='clean')return;
  if(!r.air || r.lip!==p.fork.lip){
    j.cast='wide';
    return;
  }
  o.swung=true;
  r.jumpLength+=16*j.impulse;
}

export function canyonCue(o:Order,p:Route) {
  const j=o.journey!,r=o.race;
  if(r.z<p.yard.merge || r.z>=p.fork.decision)return '';
  const charged=o.energy>=COST;
  if(r.z<p.fork.lip-120)return charged?'Мост через каньон · 30':'Без заряда открыта полка';
  if(o.arch)return 'Арка открыта!';
  if(o.rope)return canCast(o)?'Отпусти!':'Держи до бирюзового света';
  if(j.cast==='early')return 'Рано · идём на полку';
  if(j.cast==='late')return 'Поздно · идём на полку';
  if(j.cast==='wide')return 'Мимо трамплина · полка';
  if(j.cast==='clean' && !charged)return 'Дальний прыжок · полка';
  if(j.cast==='clean' && !r.air)return 'Дальний прыжок!';
  return '';
}
