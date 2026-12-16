import type { HazardState } from './hazards';
import type { Order } from '../order';
import type { Race } from '../race';
import type { Ride } from './ride';

export interface Snapshot {
  energy:number; integrity:number; ice:boolean; iceTime:number;
  mill:boolean; arch:boolean; shortcut:boolean; iceJump:boolean;
  paid:Set<number>; race:Race; hazards:HazardState; ride:Ride;
  signals:Order['signals'];
  transitions:Record<'ice'|'mill'|'arch'|'beacon',number>;
}

export function checkpoint(o:Order):Snapshot {
  const {energy,integrity,ice,iceTime,mill,arch,shortcut,iceJump,race,paid,transitions}=o;
  return {energy,integrity,ice,iceTime,mill,arch,shortcut,iceJump,
    ride:{...o.ride},hazards:{...o.hazards},signals:{...o.signals},race:{...race,earned:new Set(race.earned)},paid:new Set(paid),transitions:{...transitions}};
}

export function recover(o:Order, saved:Snapshot) {
  // Retain elapsed time and the fixed-step counter across a retry. The
  // snapshot itself stays immutable, including on a second fall.
  const r=o.race, time=r.time;
  Object.assign(o,saved,{race:r,ride:{...saved.ride},hazards:{...saved.hazards},signals:{...saved.signals},paid:new Set(saved.paid),transitions:{...saved.transitions},
    attempt:o.attempt+1,rope:false,swung:false,fall:0,damageAt:-10,brokeAt:-10,chargedAt:-10,landedAt:-10,
    energyDelta:0,energyAt:-10});
  Object.assign(r,saved.race,{time,earned:new Set(saved.race.earned),noticeUntil:0});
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
