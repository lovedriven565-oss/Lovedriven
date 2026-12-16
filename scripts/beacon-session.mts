import assert from 'node:assert/strict';
import { STEP, clamp } from '../src/lanterns/course.ts';
import { activeHazard } from '../src/lanterns/beacon/hazards.ts';
import { routes, type Variant } from '../src/lanterns/beacon/profile.ts';
import { OrderSession, type CrewMessage } from '../src/lanterns/beacon/session.ts';
import { controls } from '../src/lanterns/beacon/controls.ts';
import { nextSignal,signalSide } from '../src/lanterns/beacon/signals.ts';
import { checkpoint, recover } from '../src/lanterns/beacon/checkpoint.ts';
import { target } from '../src/lanterns/order.ts';
import { connectCrew, type CrewPort } from '../src/lanterns/localCrew.ts';

const noop=()=>{};
function seats(z:number,energy=60,variant:Variant='standard'){
  const host=new OrderSession(variant),nav=new OrderSession(variant);
  host.start(0,100);
  host.current.energy=energy;
  Object.assign(host.current.race,{z,speed:48});
  function sync(){return nav.follow(structuredClone(host.snapshot()));}
  sync();
  return {host,nav,sync};
}

{
  const {host,nav,sync}=seats(805);
  const frost=nav.command(true,'ice');
  assert.equal(host.receive({...frost,seq:NaN}),false);
  assert.equal(host.receive({...frost,frame:1}),false);
  assert.ok(host.receive(frost));
  assert.ok(host.receive(nav.command(false,null,true)));
  host.step(0,null,noop);
  assert.equal(host.current.energy,60,'cancel before step');
  assert.equal(host.receive(frost),false,'out of order duplicate');
  assert.ok(host.receive(nav.command(true,'ice')));
  assert.ok(host.receive(nav.command(false,null)));
  host.step(0,null,noop);
  assert.equal(host.current.energy,30,'tap and release in the same frame');
  assert.equal(host.current.transitions.ice,2);
  assert.equal(host.receive(nav.command(true,'ice')),false);
  const behind=structuredClone(host.snapshot());
  sync();
  assert.equal(nav.follow(behind),false);
  host.start(0,100);
  assert.equal(host.receive(frost),false,'restart invalidates old epoch');
  assert.ok(nav.follow(structuredClone(host.snapshot())));
  assert.equal(nav.current.energy,0);
}

{
  const {host,nav,sync}=seats(routes.standard.pine-87,0);
  const grab=nav.command(true,'pine');
  assert.ok(host.receive(grab));
  host.step(0,null,noop);
  assert.ok(host.current.rope);
  assert.ok(host.pause(101));
  assert.equal(host.current.rope,false);
  const before=host.current.frame;
  host.step(0,null,noop);
  assert.equal(host.current.frame,before);
  assert.ok(host.resume());
  assert.equal(host.receive({...grab,seq:1000}),false);
  sync();
  assert.ok(host.receive(nav.command(true,'pine')));
  host.step(0,null,noop);
  assert.ok(host.current.rope);
  // Disconnect without a pointerup. Release the rope in simulation time.
  for(let i=0;i<Math.ceil(.83/STEP);i++)host.step(0,null,noop);
  assert.equal(host.current.rope,false);
  assert.equal(target(host.current),'pine');
  assert.equal(host.receive(nav.command(true,'pine')),false,'packet is older than half a second');
  sync();
  assert.ok(host.receive(nav.command(true,'pine')));
  host.step(0,null,noop);
  assert.ok(host.current.rope);
  assert.ok(host.receive(nav.command(false,null,true)));
  host.step(0,null,noop);
  assert.equal(host.current.rope,false);
}

{
  const {host,nav,sync}=seats(390);
  assert.equal(target(host.current),'shield');
  const stale=nav.command(true,'shield');
  host.current.hazards.next=1;
  host.current.race.z=2320;
  assert.equal(target(host.current),'shield');
  assert.equal(host.receive(stale),false);
  sync();
  const old=nav.command(true,'shield');
  const save=checkpoint(host.current);
  recover(host.current,save);
  assert.equal(host.receive(old),false,'a restored attempt must reject queued actions');
  host.step(0,null,noop);
  assert.equal(host.current.energy,60);
  sync();
  assert.ok(host.receive(nav.command(true,'shield')));
  host.step(0,null,noop);
  assert.equal(host.current.energy,30);
  assert.ok(host.current.hazards.protected);
}

function ports(){
  function makePort():CrewPort {
    return {onmessage:null,postMessage:noop,close:noop};
  }
  const left=makePort(),right=makePort();
  function send(to:CrewPort,data:CrewMessage){
    to.onmessage?.(new MessageEvent('message',{data:structuredClone(data)}));
  }
  left.postMessage=m=>send(right,m);
  right.postMessage=m=>send(left,m);
  return [left,right];
}

// Use the real pilot and navigator adapters, including command heartbeats.
// The pilot and solo session must produce identical events, snapshots,
// landmarks and charge at every step for the same pair of thumbs.
for(const variant of ['standard','long'] as const){
  const route=routes[variant];
  const {host,nav}=seats(0,0,variant);
  const solo=new OrderSession(variant);
  host.start(2,110);
  solo.start(2,110);
  const [pilot,partner]=ports();
  const pad=controls(()=>nav.current,'navigator',(held,t,cancel)=>partner.postMessage(nav.command(held,t,cancel)));
  const disconnect=connectCrew(pilot,host,false,controls(()=>host.current,'pilot',noop));
  const leave=connectCrew(partner,nav,true,pad);
  const soloPad=controls(()=>solo.current,'solo',noop);
  const crewEvents:string[]=[],soloEvents:string[]=[];
  let previous:ReturnType<typeof target>=null,since=0;
  for(let tick=0;tick<23000 && host.current.race.phase!=='result';tick++){
    const o=host.current,r=o.race;
    if(tick%6===0){
      pilot.postMessage(host.snapshot());
      const t=target(nav.current);
      if(previous!==t){
        since=tick;
        previous=t;
        pad.release();
        soloPad.release();
      }
      if(t && t!=='shield' && tick-since===36){
        pad.press();
        soloPad.press();
      }
    }
    const hazard=activeHazard(o,route);
    const signal=nextSignal(o,route);
    const aim=hazard?hazard.safe*5:signal?signalSide(signal)*5:route.line(r.z+9);
    const steer=clamp((aim-r.x)*.42,-1,1);
    host.step(steer,null,e=>crewEvents.push(e));
    solo.step(steer,soloPad.input,e=>soloEvents.push(e));
    if(tick%12===0)assert.deepEqual(host.current,solo.current,'different state at tick '+tick);
  }
  assert.deepEqual(host.current,solo.current);
  assert.deepEqual(crewEvents,soloEvents);
  assert.ok(host.current.lit && host.current.iceJump && host.current.shortcut && host.current.race.crossed);
  assert.equal(host.current.race.phase,'result');
  assert.equal(host.current.signals.correct,route.signals.length);
  assert.equal(host.current.integrity,100);
  console.log(variant,host.current.race.time.toFixed(2)+'s',host.current.hazards.dodges+' dodges',
    host.current.signals.correct+' lights, identical solo and split control');
  disconnect();
  leave();
}
