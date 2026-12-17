import { clamp } from '../src/lanterns/course';
import { target, type Order } from '../src/lanterns/order';
import { alignedPair, receiver } from '../src/lanterns/beacon/reflector';
import { aligned } from '../src/lanterns/beacon/dynamo';
import { canCast } from '../src/lanterns/beacon/swing';
import { activeHazard } from '../src/lanterns/beacon/hazards';
import { fits, landingX } from '../src/lanterns/beacon/crane';
import { routes } from '../src/lanterns/beacon/profile';
import { millDriver } from './millDriver';
import { stopped } from '../src/lanterns/beacon/crossing';

type Target=ReturnType<typeof target>;
export type QAInput={
  steer:number;
  held:boolean;
  pressed:Target;
  tools:any;
};

// Input-only counterpart of the full-map pilot used for independent QA.
// It observes the same public order state a player can infer from the HUD,
// but never advances or rewinds the simulation itself.
export function journeyQaDriver(upper:boolean,secret=false) {
  const river=millDriver(upper?'jump':'logs');
  const p=routes.standard;
  let previous:Target=null,since=0;
  return (o:Order):QAInput=>{
    if(o.crossing) {
      const crossingInput=river(o);
      if(upper && stopped(o))crossingInput.action.command='go';
      return {steer:crossingInput.steer,held:false,pressed:null,tools:crossingInput.action};
    }
    const r=o.race,{crane,mirror}=o.journey!;
    const tools:any={};
    const t=target(o);
    if(previous!==t){previous=t;since=r.time;}
    let aim=upper?p.line(r.z+9):0;
    const hazard=activeHazard(o,p);
    if(hazard && r.z>=hazard.start+17)aim=upper && hazard.kind==='powder'?1.5:hazard.safe*5;
    let pressed:Target=null,held=false;
    if(mirror.phase==='tunnel' && r.z<p.fork.merge+145)aim=-6.35;
    if(mirror.phase==='align'){
      if(alignedPair(mirror))tools.way='tunnel';
      aim=r.x+(mirror.lit&1?-receiver.x:receiver.x)-mirror.aim;
    } else if(secret && t==='mirror' && r.time-since>.48){
      pressed=t;
    } else if(t==='contact'){
      const dynamo=o.journey!.dynamo;
      if(!dynamo.engaged)pressed=t;
      tools.released=aligned(dynamo);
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
      pressed=t;
    } else if(upper && canCast(o) && r.z>=p.fork.lip-8) {
      tools.released=true;
    } else if(upper && t!=='shield' && r.time-since>.45) {
      pressed=t;
      held=t==='pine'||t==='ring';
    }
    return {steer:clamp((aim-r.x)*.39,-1,1),held,pressed,tools};
  };
}

export function stepQa(session:{step:(steer:number,input:any,effect:(id:any)=>void)=>void},o:Order,input:QAInput) {
  session.step(input.steer,{held:input.held,pressed:input.pressed,...input.tools},()=>{});
}
