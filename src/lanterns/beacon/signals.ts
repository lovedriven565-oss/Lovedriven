import { clamp } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import type { Route } from './profile';

type Count=1|2|3;
export type Signal={
  start:number;
  z:number;
  left:Count;
  right:Count;
  requested:Count;
};

// Suspended lanterns use the longer approaches. No central upright, so
// missing the optional code never blocks the delivery or breaks the cargo.
export function signalLayout(at:(mark:number)=>number,extended:boolean):Signal[]{
  if(!extended)return [];
  function gate(mark:number,left:Count,right:Count,requested:Count):Signal{
    const z=at(mark);
    return {start:z-145,z,left,right,requested};
  }
  return [gate(1262,2,1,2),gate(2295,3,1,1),gate(3464,3,2,3)];
}

// Every delivered long order changes the keeper's message. An accident
// keeps the same code, including across repairs and a full retry.
const messages=[0,5,3,6,1,7,2,4];
export function newSignals(deliveries=0){
  return {next:0,correct:0,lights:0,code:messages[deliveries%messages.length]};
}

function decode(gate:Signal,state:ReturnType<typeof newSignals>){
  if(!(state.code & (1<<state.next)))return gate;
  return {...gate,requested:gate.requested===gate.left?gate.right:gate.left};
}

export const signalSide=(s:Signal)=>s.left===s.requested?1:-1;

export function nextSignal(o:Order,p:Route) {
  const s=p.signals[o.signals.next];
  return s && o.race.z>=s.start && o.race.z<s.z?decode(s,o.signals):null;
}

export function signalHint(s:Signal) {
  return ['','Под один фонарь','Под два фонаря','Под три фонаря'][s.requested];
}

export function stepSignals(o:Order,p:Route,oldZ:number,oldX:number,effect:(id:Effect)=>void) {
  const state=o.signals;
  const gate=p.signals[state.next],r=o.race;
  if(!gate || r.z<gate.z || oldZ>=gate.z)return;
  const u=clamp((gate.z-oldZ)/Math.max(1e-6,r.z-oldZ),0,1);
  const x=oldX+(r.x-oldX)*u;
  const lit=x*signalSide(decode(gate,state))>=.65;
  if(lit){
    state.lights|=1<<state.next;
    state.correct++;
    r.boost=Math.max(r.boost,.78);
    effect('spark');
  }
  state.next++;
  const count=state.correct+'/'+p.signals.length;
  o.message=lit?'Огни гавани · '+count:'Сигнал пропущен · '+count;
  o.until=r.time+1.5;
}
