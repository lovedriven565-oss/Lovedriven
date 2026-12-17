import type { CrewMessage, OrderSession } from './beacon/session';
import type { controls } from './beacon/controls';
import { reachableHook } from './beacon/crossing';
import type { Adventure } from './beacon/journey';
import type { Variant } from './beacon/profile';

export interface CrewPort {
  postMessage(data:CrewMessage):void;
  onmessage:((event:MessageEvent<CrewMessage>)=>void)|null;
  close():void;
}

export function localCrew(room:string,variant:Variant,adventure:Adventure=false):CrewPort {
  const mode=adventure==='journey'?'journey':adventure?'adventure':'delivery';
  return new BroadcastChannel(mode+':'+room+':'+variant);
}

export function connectCrew(port:CrewPort,session:OrderSession,navigatorSeat:boolean,
                            pad:ReturnType<typeof controls>) {
  let heartbeat=-1;
  port.onmessage=({data})=>{
    if(!navigatorSeat){
      if(data?.type==='input')session.receive(data);
      return;
    }
    const previous=session.current,epoch=session.epoch;
    if(data?.type!=='snapshot' || !session.follow(data))return;
    if(epoch!==session.epoch || previous.attempt!==session.current.attempt ||
       previous.journey?.mirror.phase!==session.current.journey?.mirror.phase ||
       previous.journey?.dynamo.phase!==session.current.journey?.dynamo.phase ||
       previous.journey?.crane.route!==session.current.journey?.crane.route ||
       (pad.input.hook && !reachableHook(session.current,pad.input.hook)) ||
       session.current.race.phase!=='run'){
      pad.clear(true);
      heartbeat=-1;
    }
    if(pad.input.held && session.current.frame-heartbeat>=18){
      heartbeat=session.current.frame;
      port.postMessage(session.command(true,null));
    }
  };
  return ()=>{
    if(navigatorSeat)pad.clear();
    port.onmessage=null;
    port.close();
  };
}
