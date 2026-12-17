import type { SnowLine } from './wave';
import { newReflector, type Exit } from './reflector';
import { newDynamo } from './dynamo';
import type { Cast } from './swing';
import { newCrane, type YardCommand } from './crane';
import type { Order } from '../order';
import { checkpoint, recover, type Snapshot } from './checkpoint';
import { passages } from './crossing';
import type { Passage } from './mechanisms';
import { crossing } from './surface';

// Existing callers pass true for the short, stand-alone mill trial.
export type Adventure = boolean | 'journey';
export interface JourneyInput {
  yard?:YardCommand;
  way?:Exit;
  released?:boolean;
}
export type Stop = 'bank' | 'pine' | 'yard' | 'canyon' | 'grotto' | 'wave';
export type Stops = Partial<Record<Stop, Snapshot>>;

export function newJourney() {
  return {
    passage: null as Passage | null,
    discoveries: 0,
    crossingEnergy: 0,
    crane:newCrane(), mirror:newReflector(), dynamo:newDynamo(),
    snow:'approach' as SnowLine, snowTime:0,
    cast:'free' as Cast, pull:0, impulse:0,
  };
}
export type Journey = ReturnType<typeof newJourney>;

// Let the last flight finish on its own trajectory, even past the survey mark.
// From here the normal runner contact and bank physics take over.
export function leaveMill(o:Order) {
  const c=o.crossing, story=o.journey, r=o.race;
  if(!story || !c || !o.stops || o.fall) return;
  if(o.saved?.crossing) o.stops.bank=o.saved;
  if(!c.passage || r.z<crossing.finish || r.air) return;
  story.passage=c.passage;
  story.discoveries=c.discoveries | (1<<passages.indexOf(c.passage));
  story.crossingEnergy=o.energy;
  o.iceJump=c.passage==='jump';
  o.crossing=null;
  r.millGround=null;
  o.saved=null;
  o.stops.pine=checkpoint(o);
}

// Stops live outside the snapshots so the navigator receives a flat set of
// choices, not a recursively growing history of previous attempts.
export function revisit(o:Order, stop:Stop) {
  const saved=o.stops?.[stop];
  if(!saved || !o.journey || !o.stops || (o.lit && o.race.phase!=='result')) return false;
  // Practice belongs to the whole attempt, outside every route snapshot.
  // An old bank save must never turn a delivered run into a new receipt.
  if(o.lit)o.practice=true;
  const discoveries=o.crossing?.discoveries ?? o.journey.discoveries;
  recover(o,saved);
  for(const key of Object.keys(o.stops) as Stop[]) {
    if(o.stops[key]!.race.z>saved.race.z) delete o.stops[key];
  }
  o.saved=stop==='bank' || stop==='canyon' ? saved : null;
  o.refuge=o.stops.grotto ?? null;
  if(o.crossing)o.crossing.discoveries=discoveries;
  o.journey.discoveries=discoveries;
  o.message='';
  o.until=0;
  o.repaired=false;
  o.loop=false;
  o.lit=false;
  o.rangAt=-10;
  o.race.phase='run';
  return true;
}
