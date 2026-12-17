import { clamp, ease } from '../course';
import type { Order } from '../order';
import { COST, freezeFront, iceDuration, mill } from './profile';

export type MillTarget = 'lever'|'water'|'winch';
export type Passage = 'ice'|'logs'|'jump';
export type MillCommand = 'stop'|'go'|'fox'|'hint'|MillTarget;
export interface MillInput {
  // The target of a tap or hold is fixed at pointerdown.
  command?:MillCommand|null;
  hook?:MillTarget|null;
  winding?:boolean;
}

export function newCrossing() {
  return {
    brake:false, hook:null as MillTarget|null, tension:0,
    gate:0, flow:1, wheel:0, fox:false, foxTravel:0, latched:false,
    strength:0, crackedAt:-10, powered:false, winch:0, supported:false,
    crank:0, pulseAt:-10, pulseTarget:null as MillTarget|null,
    passage:null as Passage|null, failures:0, hints:0, discoveries:0,
  };
}
export type Crossing = ReturnType<typeof newCrossing>;
export const breakingTime = 1.55;
export const calmFlow = .28;

// Sample mechanisms from simulation time. A late scene load, replay or
// navigator joining mid-action sees exactly the same mechanical phase.
export function millState(o:Order) {
  const age=o.ice?Math.max(0,o.race.time-o.iceTime):0;
  const c=o.crossing;
  if(c) {
    const fracture=clamp((o.race.time-c.crackedAt)/breakingTime,0,1);
    // The failed pulse briefly crystallises the near bank, never a deck.
    const front=o.ice?freezeFront(age):fracture<1?
      mill.start+29*ease(0,.27,fracture)*(1-ease(.64,1,fracture)):0;
    return {front,closed:c.gate,wheel:c.wheel,
      lamps:o.ice?Math.round(3*c.strength):Math.min(3,Math.floor(o.energy/COST))};
  }
  const closed=ease(0,iceDuration,age);
  // Integrate the slowdown rather than multiplying the current speed by
  // absolute time, which would snap the rotor at the start of an impulse.
  const coast=age-.75*(1-Math.exp(-age/.75));
  return {
    front:o.ice?freezeFront(age):0,
    closed, wheel:-.76*(o.race.time-.68*coast),
    lamps:o.ice?1+Math.floor(2*clamp(age/iceDuration,0,1)):Math.min(3,Math.floor(o.energy/COST)),
  };
}

export function logFeed(time:number) {
  const cycle=(time*.52)%1;
  const fall=clamp((cycle-.12)/.28,0,1);
  const release=ease(.03,.13,cycle)*(1-ease(.45,.72,cycle));
  return {cycle,release,fall};
}

// A damped pendulum, triggered by the same crossing as the dock sound.
export function bellSwing(o:Order) {
  const t=o.race.time-o.rangAt;
  return t>=0 && t<5 ? .68*Math.sin(6.7*t)*Math.exp(-1.4*t) : 0;
}

export function socketState(o:Order) {
  const r=o.race;
  return {
    open:o.lit?1:ease(r.end-135,r.end-76,r.z),
    powered:o.lit?1:o.energy>=COST?ease(r.end-85,r.end-39,r.z)*.74:0,
    beam:o.lit?ease(.31,.86,r.arrival):0,
  };
}
