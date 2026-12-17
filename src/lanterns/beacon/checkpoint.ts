import type { Journey } from './journey';
import type { HazardState } from './hazards';
import type { Order } from '../order';
import type { Race } from '../race';
import type { Ride } from './ride';
import { newCrossing, type Crossing } from './mechanisms';
import { crossing } from './surface';

export interface Snapshot {
  energy:number; integrity:number; ice:boolean; iceTime:number;
  mill:boolean; arch:boolean; shortcut:boolean; iceJump:boolean;
  paid:Set<number>; race:Race; hazards:HazardState; ride:Ride;
  signals:Order['signals'];
  crossing:Crossing|null;
  journey:Journey|null;
  transitions:Record<'ice'|'mill'|'arch'|'beacon',number>;
}

function copyJourney(journey:Journey|null) {
  return journey && {...journey,crane:{...journey.crane},mirror:{...journey.mirror},dynamo:{...journey.dynamo}};
}

export function checkpoint(o:Order):Snapshot {
  const {energy,integrity,ice,iceTime,mill,arch,shortcut,iceJump,race,paid,transitions}=o;
  return {energy,integrity,ice,iceTime,mill,arch,shortcut,iceJump,
    journey:copyJourney(o.journey),
    crossing:o.crossing && {...o.crossing},
    ride:{...o.ride},hazards:{...o.hazards},signals:{...o.signals},race:{...race,earned:new Set(race.earned)},paid:new Set(paid),transitions:{...transitions}};
}

export function recover(o:Order, saved:Snapshot) {
  // Retain elapsed time and the fixed-step counter across a retry. The
  // snapshot itself stays immutable, including on a second fall.
  const r=o.race, time=r.time;
  Object.assign(o,saved,{race:r,journey:copyJourney(saved.journey),crossing:saved.crossing && {...saved.crossing},ride:{...saved.ride},hazards:{...saved.hazards},signals:{...saved.signals},paid:new Set(saved.paid),transitions:{...saved.transitions},
    attempt:o.attempt+1,rope:false,swung:false,fall:0,damageAt:-10,brokeAt:-10,chargedAt:-10,landedAt:-10,
    energyDelta:0,energyAt:-10});
  Object.assign(r,saved.race,{time,earned:new Set(saved.race.earned),noticeUntil:0});
}

// The return point is upstream of every tool. Keep the earned bend, never
// a half-paid mechanism, a held pointer or the velocity of the last fall.
export function saveBank(o:Order) {
  const saved=o.saved=checkpoint(o);
  Object.assign(saved.race,{z:crossing.bank,x:0,vx:0,edge:0,speed:0,boost:0,pulse:0,
    pressure:0,bankReady:false,releaseWindow:false,fallDepth:0});
  saved.crossing={...newCrossing(),brake:true};
}

export function returnToBank(o:Order) {
  if(!o.saved?.crossing || !o.crossing)return false;
  const {failures,hints,discoveries}=o.crossing;
  recover(o,o.saved);
  Object.assign(o.crossing,{failures,hints,discoveries});
  o.message='';
  o.until=0;
  o.race.phase='run';
  return true;
}

export const repairPenalty=8;

export function canRepair(o:Order) {
  return o.integrity===0 && o.race.phase==='result' && !o.repaired && !!o.refuge;
}

// A repair is a retry of the entire dangerous section. Neither spark
// pickups nor shield uses in that section survive the rollback.
export function repair(o:Order) {
  if(!canRepair(o) || !o.refuge) return false;
  recover(o,o.refuge);
  o.repaired=true;
  o.race.time+=repairPenalty;
  o.message='Ремонт · +'+repairPenalty+' с';
  o.until=o.race.time+1;
  return true;
}
