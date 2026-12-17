import { stopped } from '../src/lanterns/beacon/crossing';
import { type MillInput, type Passage } from '../src/lanterns/beacon/mechanisms';
import { mill, routes } from '../src/lanterns/beacon/profile';
import { crossing, frozenLine } from '../src/lanterns/beacon/surface';
import { clamp } from '../src/lanterns/course';
import type { Order } from '../src/lanterns/order';

// Feed only normal inputs. The budget survey and simulation tests take
// the same lines, including a one-thumb handoff to the fox.
export function millDriver(line:Passage) {
  let parkedAt=-1;
  return (o:Order) => {
    const r=o.race;
    const tools:MillInput={};
    let aim=r.z<750?routes.standard.line(r.z+11):0;
    if(line==='jump') {
      if(r.z>=750)aim=r.z<mill.start-3?crossing.rampX:r.z<mill.start?-6.65:0;
    } else if(r.z>=crossing.bank){
      if(parkedAt<0)tools.command='stop';
      if(stopped(o)){
        if(parkedAt<0)parkedAt=o.frame;
        const frame=o.frame-parkedAt;
        if(line==='ice'){
          if(frame>=20 && frame<240)tools.hook='lever';
          if(frame===258)tools.command='fox';
          if(frame===430)tools.command='water';
          if(frame===555)tools.command='go';
        } else {
          if(frame===40)tools.command='winch';
          if(frame>=110 && frame<430)tools.hook='winch';
          if(frame===450)tools.command='go';
        }
      } else if(parkedAt>=0)aim=line==='ice'?frozenLine(r.z+3):crossing.timberX;
    }
    const steer=clamp((aim-r.x)*.39,-1,1);
    return {steer,action:{held:false,pressed:null,...tools}};
  };
}
