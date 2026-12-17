import { clamp } from '../src/lanterns/course';
import { advance, target, type Order } from '../src/lanterns/order';
import { alignedPair, receiver } from '../src/lanterns/beacon/reflector';
import { aligned } from '../src/lanterns/beacon/dynamo';
import { canCast } from '../src/lanterns/beacon/swing';
import { activeHazard } from '../src/lanterns/beacon/hazards';
import { fits, landingX } from '../src/lanterns/beacon/crane';
import { routes } from '../src/lanterns/beacon/profile';
import type { JourneyInput } from '../src/lanterns/beacon/journey';
import { millDriver } from './millDriver';

// Two ordinary input sequences for the full map. No state writes, skips
// or privileged checkpoints. Use for both the simulation and the GPU survey.
export function journeyDriver(upper:boolean,secret=false) {
  const river=millDriver(upper?'jump':'logs');
  const p=routes.standard;
  let previous:ReturnType<typeof target>=null,since=0;
  return (o:Order)=>{
    if(o.crossing) {
      const {steer,action}=river(o);
      advance(o,steer,false,null,()=>{},o.attempt,action);
      return;
    }
    const r=o.race, {crane,mirror}=o.journey!;
    const tools:JourneyInput={};
    const t=target(o);
    if(previous!==t){previous=t;since=r.time;}
    let aim=upper?p.line(r.z+9):0;
    const hazard=activeHazard(o,p);
    if(hazard && r.z>=hazard.start+17)aim=upper && hazard.kind==='powder'?1.5:hazard.safe*5;
    let pressed:ReturnType<typeof target>=null, held=false;
    if(mirror.phase==='tunnel' && r.z<p.fork.merge+145)aim=-6.35;
    if(mirror.phase==='align'){
      if(alignedPair(mirror))tools.way='tunnel';
      aim=r.x+(mirror.lit&1?-receiver.x:receiver.x)-mirror.aim;
    } else if(secret && t==='mirror' && r.time-since>.48){
      pressed=t;
    } else if(t==='contact'){
      const d=o.journey!.dynamo;
      if(!d.engaged)pressed=t;
      tools.released=aligned(d);
      held=!tools.released;
    } else if(crane.route==='parked'){
      if(!upper)tools.yard='forest';
      else if(crane.load==='placed')tools.yard='deck';
      else if(t==='hoist'){
        if(!crane.gripping)pressed='hoist';
        tools.released=crane.tension===1 && fits(landingX(crane));
        held=!tools.released;
      }
    } else if(!upper && t==='shield' && r.time-since>.45) {
      // Spend the last spark protecting the cargo. A cold socket must
      // still be reachable via the charging loop.
      pressed=t;
    } else if(upper && canCast(o) && r.z>=p.fork.lip-8) {
      tools.released=true;
    } else if(upper && t!=='shield' && r.time-since>.45) {
      pressed=t;
      held=t==='pine'||t==='ring';
    }
    advance(o,clamp((aim-r.x)*.39,-1,1),held,pressed,()=>{},o.attempt,tools);
  };
}
