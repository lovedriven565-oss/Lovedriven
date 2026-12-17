import { clamp, STEP } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import { COST, type Route } from './profile';

export type YardCommand='magnet'|'forest'|'deck';
type Load='swing'|'braking'|'locked'|'drop'|'miss'|'placed';
export const gap={x:-5.65, halfLength:6, height:6.5, tolerance:1.75};
const radius=6.9, rate=.96, gravity=24;
const flightTime=Math.sqrt(2*gap.height/gravity);
const swingX=(phase:number)=>-radius*Math.cos(phase);
const swingSpeed=(phase:number)=>radius*rate*Math.sin(phase);

export function newCrane(){
  return {
    route:'approach' as 'approach'|'parked'|'forest'|'deck',
    load:'swing' as Load, phase:0, elapsed:0,
    x:-radius, vx:0, height:gap.height, tension:0,
    gripping:false, powered:false, misses:0,
  };
}
export type Crane=ReturnType<typeof newCrane>;
export const canGrip=(crane:Crane)=>crane.load==='swing' || crane.load==='braking' || crane.load==='locked';
export const landingX=(crane:Crane)=>crane.x+crane.vx*flightTime;
export const fits=(offset:number)=>Math.abs(offset)<=gap.tolerance;
export const stopLine=(p:Route)=>p.yard.split-31;

export function approachYard(o:Order, p:Route, effect:(id:Effect)=>void) {
  const crane=o.journey!.crane;
  if(o.race.z<p.bends[1].end || o.race.z>p.yard.gate+12)return;
  if(crane.route!=='approach'){
    moveLoad(crane,effect);
    return;
  }
  const r=o.race, remaining=stopLine(p)-r.z;
  swing(crane);
  if(remaining>0){
    // v² = 2 a d. Slow on the approach, including a boosted exit from the pine.
    r.speed=Math.min(r.speed,Math.sqrt(2*25*remaining));
    return;
  }
  r.z=stopLine(p);
  r.speed=r.vx=r.edge=0;
  crane.route='parked';
  o.until=0;
}

function swing(c:Crane) {
  c.phase+=rate*STEP;
  c.x=swingX(c.phase);
  c.vx=swingSpeed(c.phase);
}

function moveLoad(c:Crane,effect:(id:Effect)=>void) {
  c.elapsed+=STEP;
  if(c.load==='placed') return;
  if(c.load==='miss'){
    if(c.elapsed>=1.15){
      const {route,misses}=c;
      Object.assign(c,newCrane(),{route,misses});
    }
    return;
  }
  if(c.load==='drop'){
    // Keep the trolley's horizontal velocity on release. The shadow, the
    // gap and both contact tests use the same local track coordinates.
    const dt=Math.min(STEP,flightTime-Math.max(0,c.elapsed-STEP));
    c.x+=c.vx*dt;
    c.height=Math.max(0,gap.height-gravity*c.elapsed*c.elapsed/2);
    if(c.height>0)return;
    c.elapsed=0;
    if(fits(c.x)){
      c.load='placed';
      c.x=c.vx=0;
      effect('bridge');
    } else {
      c.load='miss';
      c.misses++;
      effect('miss');
    }
    return;
  }
  if(c.load==='locked'){
    if(c.elapsed<4)return;
    c.load='swing';
  }
  const last=c.phase;
  swing(c);
  const nextCenter=Math.PI/2+Math.PI*Math.ceil((last-Math.PI/2)/Math.PI);
  if(c.load==='braking' && c.phase>=nextCenter){
    c.phase=nextCenter;
    c.elapsed=0;
    c.x=c.vx=0;
    c.load='locked';
    effect('gate');
  }
}

export function cancelGrip(c:Crane) {
  c.gripping=false;
  c.tension=0;
}

export function workCrane(o:Order,command:YardCommand|undefined,grip:boolean,held:boolean,released:boolean,
                          effect:(id:Effect)=>void) {
  const c=o.journey!.crane;
  if(c.route!=='parked')return;
  if(command==='forest' || (command==='deck' && c.load==='placed')){
    c.route=command;
    o.mill=command==='deck';
    cancelGrip(c);
    o.until=0;
    return;
  }
  if(command==='magnet' && c.load==='swing' && !c.powered && o.energy>=COST) {
    c.powered=true;
    c.load='braking';
    o.energy-=COST;
    o.transitions.mill=o.frame;
    effect('boost');
  }
  if(canGrip(c)){
    if(grip && held)c.gripping=true;
    if(c.gripping && held)c.tension=clamp(c.tension+STEP/.32,0,1);
    else {
      // Only a deliberate release opens the hook. Lost pointers, a paused
      // pilot or a stale navigator can never drop the load.
      if(released && c.tension===1){
        c.load='drop';
        c.elapsed=0;
        effect('chain');
      }
      cancelGrip(c);
    }
  }
  moveLoad(c,effect);
}
