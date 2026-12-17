import { clamp, STEP } from '../course';
import { advance, newOrder, target, type Order } from '../order';
import type { Effect } from '../race';
import { repair, returnToBank } from './checkpoint';
import { reachableHook } from './crossing';
import type { MillInput, MillTarget } from './mechanisms';
import { cancelWind } from './dynamo';
import { cancelGrip } from './crane';
import { revisit, type Adventure, type JourneyInput, type Stop } from './journey';
import type { Variant } from './profile';

type Action = { released?:boolean; held:boolean; pressed:ReturnType<typeof target>; hook?:MillTarget|null };
export type CrewCommand = Action & {
  type:'input'; epoch:number; attempt:number; seq:number; frame:number;
  hazard:number; cancel:boolean;
};
export type Snapshot = {type:'snapshot'; epoch:number; revision:number; ack:number; order:Order};
export type CrewMessage = CrewCommand | Snapshot;

const commandAge=Math.round(.5/STEP);
const holdTimeout=Math.round(.8/STEP);
const idle=():Action=>({held:false,pressed:null});

// One order, one simulation clock. The solo player's second thumb and a
// navigator feed the same action slot. Neither transport nor renderer can
// spend a spark, trigger a mechanism or advance a second copy of the race.
export class OrderSession {
  current:Order;
  epoch=0;
  revision=0;
  private sequence=0;
  private lastInput=-1;
  private remote=idle();

  constructor(variant:Variant,readonly adventure:Adventure=false,readonly paired=false) {
    this.current=newOrder(variant,0,adventure);
  }

  private clearRemote() {
    if(this.current.journey){
      cancelGrip(this.current.journey.crane);
      if(this.current.journey.dynamo.phase==='parked')cancelWind(this.current.journey.dynamo);
      this.current.journey.pull=0;
    }
    this.lastInput=-1;
    this.remote=idle();
    this.current.rope=false;
    const c=this.current.crossing;
    if(c){
      c.hook=null;
      c.tension=0;
      c.crank=0;
    }
  }

  private invalidate(now:number) {
    this.epoch=Math.max(this.epoch+1,now);
    this.sequence=this.revision=0;
    this.clearRemote();
  }

  reset(deliveries:number,now:number) {
    const discoveries=this.current.crossing?.discoveries ?? this.current.journey?.discoveries;
    this.current=newOrder(this.current.variant,deliveries,this.adventure);
    if(this.current.crossing)this.current.crossing.discoveries=discoveries??0;
    this.invalidate(now);
  }

  start(deliveries:number,now:number) {
    this.reset(deliveries,now);
    this.current.race.phase='run';
  }

  retryBank(now:number) {
    if(!returnToBank(this.current))return false;
    this.invalidate(now);
    return true;
  }

  retryStop(stop:Stop,now:number) {
    if(!revisit(this.current,stop))return false;
    this.invalidate(now);
    return true;
  }

  pause(now:number) {
    const o=this.current;
    if(o.race.phase!=='run' || !o.integrity)return false;
    o.race.phase='paused';
    this.invalidate(now);
    return true;
  }

  resume() {
    const o=this.current;
    if(o.race.phase!=='paused' && !repair(o))return false;
    this.clearRemote();
    o.race.phase='run';
    return true;
  }

  command(held:boolean,pressed:Action['pressed'],cancel=false,hook?:MillTarget|null):CrewCommand {
    const o=this.current;
    return {type:'input',epoch:this.epoch,attempt:o.attempt,frame:o.frame,seq:++this.sequence,
      hazard:o.hazards.next,held,pressed,cancel,...(hook?{hook}:{})};
  }

  receive(input:CrewCommand) {
    const o=this.current;
    if(input?.type!=='input' || input.epoch!==this.epoch || input.attempt!==o.attempt ||
       o.race.phase!=='run' || typeof input.held!=='boolean' || typeof input.cancel!=='boolean' ||
       !Number.isSafeInteger(input.seq) || input.seq<=this.sequence ||
       !Number.isSafeInteger(input.frame) || input.frame<0 || input.frame>o.frame)return false;
    if(input.held) {
      // A shield addressed to one avalanche may never protect against the next.
      if(o.frame-input.frame>commandAge || input.cancel ||
         (input.pressed==='shield' && input.hazard!==o.hazards.next))return false;
      if(input.hook!=null){
        if(!this.paired || input.pressed!==null || !reachableHook(o,input.hook))return false;
        this.remote.hook=input.hook;
      } else if(input.pressed!==null){
        if(input.pressed!==target(o))return false;
        this.remote.pressed=input.pressed;
      } else if(!this.remote.held)return false; // a keepalive cannot start a hold
    } else {
      if(input.pressed!==null || input.hook!=null)return false;
      this.remote.released=this.remote.held && !input.cancel && o.frame-input.frame<=commandAge;
      this.remote.hook=null;
      // Preserve a fast tap until its next step. A cancellation discards it.
      if(input.cancel || this.remote.pressed==='pine' || this.remote.pressed==='ring')
        this.remote.pressed=null;
    }
    this.sequence=input.seq;
    this.lastInput=o.frame;
    this.remote.held=input.held;
    return true;
  }

  step(steer:number,local:(Action & MillInput & JourneyInput)|null,effect:(id:Effect)=>void) {
    const o=this.current;
    if(this.remote.held && o.frame-this.lastInput>holdTimeout)this.clearRemote();
    const action=this.paired && !o.crossing ? this.remote : local ?? this.remote;
    const generation=o.attempt, route=o.journey?.crane.route, crossing=o.crossing;
    const dock=o.journey?.dynamo.phase,mirror=o.journey?.mirror.phase;
    // At the mill the pilot keeps steering, brake and generator. The
    // navigator supplies a live tether in place of the solo fox's latch.
    const tools=o.crossing && this.paired?{
      hook:this.remote.hook, winding:local?.winding,
      command:local?.command==='fox'?null:local?.command,
    }:local;
    const commands=o.journey && !o.crossing
      ? {yard:local?.yard, way:local?.way, released:action.released}
      : tools;
    advance(o,Number.isFinite(steer)?clamp(steer,-1,1):0,action.held,action.pressed,effect,generation,commands??undefined);
    if(local?.way)local.way=undefined;
    if(local?.yard)local.yard=undefined;
    action.released=false;
    if(local?.command)local.command=null;
    action.pressed=null;
    if(generation!==o.attempt || o.race.phase!=='run' ||
       route!==o.journey?.crane.route || dock!==o.journey?.dynamo.phase || mirror!==o.journey?.mirror.phase || (crossing && !o.crossing))this.clearRemote();
  }

  snapshot():Snapshot {
    return {type:'snapshot',epoch:this.epoch,revision:++this.revision,ack:this.sequence,order:this.current};
  }

  // The receiving seat never ticks the simulation. Message order is checked
  // separately from the physics frame, which stops during pause and arrival.
  follow(snapshot:Snapshot) {
    if(snapshot?.type!=='snapshot' || !Number.isSafeInteger(snapshot.epoch) ||
       !Number.isSafeInteger(snapshot.revision) || !Number.isSafeInteger(snapshot.ack) ||
       snapshot.epoch<this.epoch || (snapshot.epoch===this.epoch && snapshot.revision<=this.revision) ||
       snapshot.order?.variant!==this.current.variant || !snapshot.order.race ||
       !!snapshot.order.journey!==(this.adventure==='journey') ||
       (!snapshot.order.journey && !!snapshot.order.crossing!==this.adventure))return false;
    const reset=snapshot.epoch!==this.epoch || snapshot.order.attempt!==this.current.attempt;
    this.sequence=reset?snapshot.ack:Math.max(this.sequence,snapshot.ack);
    this.epoch=snapshot.epoch;
    this.revision=snapshot.revision;
    this.current=snapshot.order;
    return true;
  }
}
