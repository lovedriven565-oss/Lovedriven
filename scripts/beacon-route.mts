import assert from 'node:assert/strict';
import { advance, newOrder, target, type Order } from '../src/lanterns/order.ts';
import { clamp, STEP } from '../src/lanterns/course.ts';
import { riderY } from '../src/lanterns/race.ts';
import { iceGeometry } from '../src/lanterns/millCreek.ts';
import { bellSwing, logFeed, millState, socketState } from '../src/lanterns/beacon/mechanisms.ts';
import { contact, traction } from '../src/lanterns/beacon/ride.ts';
import { freezeFront, iceDuration, iceLine, iceRise, iceWidth, mill, routes, type Variant } from '../src/lanterns/beacon/profile.ts';
import { axis, grade, surface } from '../src/lanterns/beacon/surface.ts';
import { circumference, loopPose, loopStart } from '../src/lanterns/beacon/loop.ts';
import { activeHazard, inPass } from '../src/lanterns/beacon/hazards.ts';
import { canRepair, repair, repairPenalty } from '../src/lanterns/beacon/checkpoint.ts';
import { controls } from '../src/lanterns/beacon/controls.ts';
import { OrderSession } from '../src/lanterns/beacon/session.ts';
import { RideMeter } from '../src/lanterns/beacon/metrics.ts';
import { nextSignal, signalSide } from '../src/lanterns/beacon/signals.ts';
import { complete, goals, recordKey } from '../src/lanterns/beacon/logbook.ts';

const noop = () => {};
const close = (x:number,y:number,epsilon=1e-5) =>
  assert.ok(Math.abs(x-y)<epsilon, `${x} differs from ${y} by ≥ ${epsilon}`);
function prepare(variant:Variant, z=0, energy=0, speed=0, x=0) {
  const o=newOrder(variant);
  Object.assign(o.race,{phase:'run',z,speed,x});
  o.energy=energy;
  return o;
}

type Goal=ReturnType<typeof target>;
type Pilot=(o:Order)=>[number,Goal,boolean?];
const coast:Pilot=()=>[0,null];
const cautious:Pilot=o=>{
  const h=activeHazard(o,routes[o.variant]);
  return [h?clamp((5*h.safe-o.race.x)*.45,-1,1):0,null];
};
const full:Pilot=o=>{
  if(activeHazard(o,routes[o.variant]))return cautious(o);
  const r=o.race,t=target(o);
  return [clamp((routes[o.variant].line(r.z+9)-r.x)*.45,-1,1),t,t==='pine'||t==='ring'];
};
const save:Pilot=o=>{
  const [steer,t]=full(o);
  const {split,merge}=routes[o.variant].yard;
  const bypass=o.race.z>split-115 && o.race.z<merge;
  return [bypass?clamp((5-o.race.x)*.45,-1,1):steer,t==='ice'?t:null];
};

function update(o:Order,pilot:Pilot=coast) {
  const [steer,t,held]=pilot(o);
  advance(o,steer,!!held,t,noop);
}
function until(o:Order,z:number,pilot:Pilot=coast) {
  for(let i=0;o.race.z<z && i<24000;i++) update(o,pilot);
  assert.ok(o.race.z>=z,`blocked at ${o.race.z}, expected ${z}`);
}

function testMap(variant:Variant) {
  const p=routes[variant];
  assert.equal(p.end,variant==='standard'?3900:5520);
  assert.equal(p.stages.length,10);
  let edge=0;
  for(const s of p.stages){
    assert.equal(s.start,edge);
    assert.ok(s.start<s.end);
    edge=s.end;
  }
  assert.equal(edge,p.end);
  for(let z=0;z<=p.end;z+=.5){
    close(p.at(p.survey(z)),z);
    assert.ok(p.survey(z+.1)>p.survey(z));
    assert.ok(Math.abs(axis(p,z+.5)-axis(p,z))<.55);
    assert.ok(Math.abs(p.line(z+.5)-p.line(z))<.2,'guide at '+z);
    assert.ok(Number.isFinite(surface(p,z,p.line(z))));
  }
  for(const z of p.extensions.flat()) {
    close((axis(p,z)-axis(p,z-.01))/.01,(axis(p,z+.01)-axis(p,z))/.01,.003);
  }
  const geo=iceGeometry(p),pos=geo.getAttribute('position'),uv=geo.getAttribute('uv');
  for(let i=0;i<pos.count;i++) {
    const z=pos.getZ(i),x=pos.getX(i)-axis(p,z);
    assert.ok(z>=mill.start&&z<=mill.lip);
    close(x,iceLine(z)+uv.getX(i)*iceWidth,1e-4);
    if(uv.getY(i)===0) {
      close(pos.getY(i),grade(p,z)+iceRise(z),1e-4);
      close(pos.getY(i),surface(p,z,iceLine(z)+uv.getX(i)*iceWidth*.99999,false,false,true),1e-4);
    } else assert.ok(pos.getY(i)<grade(p,z));
  }
  geo.dispose();
}

function testMechanisms(){
  const o=prepare('standard',778,60,54,1);
  o.race.time=16;
  const before=millState(o);
  assert.equal(before.lamps,2);
  assert.equal(before.front,0);
  advance(o,0,false,'ice',noop);
  assert.equal(o.energy,30);
  assert.equal(millState(o).lamps,1);
  close(millState(o).wheel,before.wheel-.76*STEP,.0001);
  let state=millState(o);
  for(let i=0;i<100;i++){
    advance(o,0,false,null,noop);
    const next=millState(o);
    assert.ok(next.closed>=state.closed && next.front>=state.front);
    assert.ok(next.wheel<state.wheel && state.wheel-next.wheel<=.77*STEP);
    assert.deepEqual(next,millState(structuredClone(o)));
    state=next;
  }
  assert.equal(state.front,mill.lip);
  assert.equal(state.closed,1);
  assert.equal(state.lamps,3);
  assert.equal(logFeed(0).fall,0);
  assert.equal(logFeed(.24/.52).release,1);
  assert.equal(logFeed(.4/.52).fall,1);
  assert.equal(logFeed(.75/.52).release,0);
  for(const p of Object.values(routes)){
    const f=prepare(p.variant,p.quay.bell-1,30,51,0);
    const pos=f.race;
    assert.deepEqual(socketState(f),{beam:0,open:0,powered:0});
    let rings=0;
    const note=(id:string)=>{if(id==='bell') rings++};
    for(let i=0;i<36;i++)advance(f,0,false,null,note);
    assert.equal(rings,1);
    assert.ok(bellSwing(f)>.34);
    until(f,p.end-31);
    const active=socketState(f);
    assert.equal(active.open,1);
    assert.ok(active.powered>0 && !active.beam);
    until(f,p.end);
    assert.ok(f.lit && !f.energy);
    assert.equal(socketState(f).beam,0);
    while(pos.phase==='arrival')advance(f,0,false,null,note);
    assert.deepEqual(socketState(f),{beam:1,open:1,powered:1});
    assert.equal(rings,1);
    assert.equal(bellSwing(f),0);
  }
}

function testRide(variant:Variant){
  const p=routes[variant];
  const o=prepare(variant,160,0,45,0);
  const r=o.race;
  assert.equal(contact(r,p),'snow');
  const snow=traction(r,p,8);
  for(let i=0;i<42;i++)advance(o,1,false,null,noop);
  assert.ok(o.ride.lean<-.12,'rider shifts weight independently');
  const pose=structuredClone(o.ride);
  r.phase='paused';
  for(let i=0;i<24;i++)advance(o,-1,false,null,noop);
  assert.deepEqual(o.ride,pose);
  r.phase='run';
  for(let i=0;i<75;i++)advance(o,-1,false,null,noop);
  assert.ok(o.ride.lean>.12,'weight transfer after reversal');
  r.z=p.at(3665);
  r.x=0;
  const wood=traction(r,p,8);
  assert.equal(contact(r,p),'wood');
  r.z=p.at(2465);
  assert.equal(contact(r,p),'ice');
  r.z=mill.start+1;
  r.ford=true;
  const water=traction(r,p,8);
  assert.equal(contact(r,p),'water');
  r.ford=false;
  r.onIce=true;
  assert.equal(contact(r,p),'ice');
  assert.ok(water>snow && snow>wood && wood>traction(r,p,8));

  const jump=prepare(variant,mill.lip-108,60,55,0);
  advance(jump,0,false,'ice',noop);
  until(jump,mill.lip+5);
  assert.equal(contact(jump.race,p),'air');
  until(jump,mill.landing);
  let drop=0;
  for(let i=0;i<72;i++){
    update(jump);
    drop=Math.min(drop,jump.ride.heave);
  }
  assert.ok(drop<-.045 && drop>-.12,'landing absorbs a bounded impulse');
  assert.ok(Math.abs(jump.ride.heave)<.028,'suspension settles');
}

function testMill() {
  assert.equal(freezeFront(-1),mill.start);
  assert.equal(freezeFront(iceDuration),mill.lip);
  close(freezeFront(iceDuration*.5),(mill.start+mill.lip)*.5);
  for(const speed of [38,50,65]){
    for(const energy of [0,29,30,60]){
      const o=prepare('standard',mill.lip-speed*1.5,energy,speed,4);
      assert.equal(target(o),'ice');
      let pulses=0;
      for(let i=0;i<4;i++) advance(o,0,false,'ice',id=>{if(id==='boost') pulses++});
      const paid=energy>=30;
      assert.equal(o.energy,energy-(paid?30:0));
      assert.equal(o.ice,paid);
      assert.equal(pulses,paid?1:0);
      assert.equal(o.transitions.ice,paid?1:-1);
      const r=o.race;
      while(r.z<mill.lip) {
        update(o);
        if(r.onIce) {
          assert.ok(paid && Math.min(mill.lip,r.z)<=freezeFront(r.time-o.iceTime));
          if(!r.air) close(riderY(r),grade(routes.standard,r.z)+iceRise(r.z));
        }
      }
      assert.equal(!!r.air,paid);
      assert.equal(o.iceJump,paid);
      if(paid) {
        close(r.launchY,grade(routes.standard,mill.lip)+iceRise(mill.lip));
        assert.equal(r.lip,mill.lip);
        assert.equal(r.jumpLength,mill.landing-mill.lip);
      } else assert.ok(r.ford);
      until(o,mill.landing);
      assert.equal(r.air,0);
      assert.equal(r.ford,false);
      close(riderY(r),surface(routes.standard,r.z,r.x));
      assert.equal(o.integrity,100);
    }
    const late=prepare('standard',mill.lip-20,60,speed,4);
    advance(late,0,false,'ice',noop);
    assert.equal(late.energy,60);
    assert.equal(late.ice,false);
  }
  const miss=prepare('standard',790,60,55,0);
  advance(miss,0,false,'ice',noop);
  until(miss,mill.lip,()=>[-1,null]);
  assert.ok(miss.ice&&!miss.iceJump&&!miss.race.air);
  const edge=prepare('standard',820,60,52,1);
  advance(edge,0,false,'ice',noop);
  until(edge,mill.lip-15);
  until(edge,mill.lip,()=>[-1,null]);
  assert.ok(edge.iceJump && Math.abs(edge.race.x-iceLine(mill.lip))<iceWidth);
}

function testYard(variant:Variant) {
  const p=routes[variant],{gate,split,merge}=p.yard;
  for(const open of [false,true]) {
    const o=prepare(variant,split-69,60,47,-5);
    assert.equal(target(o),'mill');
    if(open) {
      advance(o,0,false,'mill',noop);
      advance(o,0,false,'mill',noop);
    }
    until(o,gate);
    assert.equal(o.integrity,open?100:85);
    assert.equal(o.energy,open?30:60);
    assert.equal(o.race.upper,open);
    assert.equal(o.shortcut,open);
    until(o,split+70);
    const rise=riderY(o.race)-surface(p,o.race.z,o.race.x);
    close(rise,open?6.8:0);
    until(o,merge);
    assert.ok(!o.race.upper);
    close(riderY(o.race),surface(p,o.race.z,o.race.x));
  }
  const bypass=prepare(variant,split-42,30,46,5);
  until(bypass,merge);
  assert.equal(bypass.integrity,100);
  assert.equal(bypass.energy,30);
}

function testRopeAndCheckpoint(variant:Variant) {
  const p=routes[variant],{lip,decision}=p.fork;
  for(const [hook,mark] of [['pine',p.pine],['ring',lip]] as const) {
    const o=prepare(variant,mark-64,0,45,0);
    assert.equal(target(o),hook);
    advance(o,0,true,hook,noop);
    assert.ok(o.rope);
    assert.equal(o.energy,0);
    advance(o,0,false,null,noop);
    assert.ok(!o.rope);
    advance(o,0,true,hook,noop);
    o.race.phase='paused';
    const z=o.race.z;
    advance(o,0,false,null,noop);
    assert.equal(o.race.z,z);
    o.race.phase='run';
    until(o,mark,()=>[0,null,true]);
    assert.ok(!o.rope);
    if(hook==='ring'){
      assert.ok(o.swung);
      advance(o,0,false,'arch',noop);
      assert.ok(!o.arch);
      until(o,decision+60);
      assert.ok(!o.race.high&&!o.fall);
    }
  }
  const o=prepare(variant);
  until(o,lip,full);
  assert.ok(o.swung&&o.saved);
  const snapshot=o.saved!;
  assert.equal(snapshot.energy,30);
  for(let attempt=0;attempt<2;attempt++){
    if(attempt) until(o,lip,full);
    assert.equal(target(o),'arch');
    for(let i=0;i<600&&!o.fall;i++) advance(o,-1,false,null,noop);
    assert.ok(o.fall>0);
    const when=o.race.time;
    for(let i=0;i<360&&o.fall;i++) update(o);
    assert.ok(o.race.time-when>2&&o.race.time-when<3);
    assert.equal(o.attempt,attempt+1);
    assert.equal(o.race.z,snapshot.race.z);
    assert.equal(o.race.speed,snapshot.race.speed);
    assert.equal(o.energy,snapshot.energy);
    assert.equal(o.integrity,snapshot.integrity);
    assert.deepEqual(o.ride,snapshot.ride);
    assert.notEqual(o.ride,snapshot.ride);
    assert.deepEqual(o.paid,snapshot.paid);
    assert.notEqual(o.paid,snapshot.paid);
    assert.ok(!o.rope&&!o.arch&&!o.race.fallDepth);
  }
  until(o,lip,full);
  advance(o,0,false,'arch',noop,o.attempt-1);
  assert.ok(!o.arch && o.energy===30);
  advance(o,0,false,'arch',noop);
  advance(o,0,false,'arch',noop);
  assert.equal(o.energy,0);
  until(o,decision+57);
  assert.ok(o.race.crossed && o.race.high && !o.race.air);
}

function testFinish(variant:Variant) {
  const p=routes[variant],start=loopStart(p);
  const a=loopPose(p,0,0),b=loopPose(p,circumference,0);
  close(a.x,b.x);
  close(a.y,b.y);
  close(a.z,b.z);
  close(a.z,start);
  close(a.y,surface(p,start,0));
  close(a.x,axis(p,start));
  for (const energy of [0,30,60]){
    const o=prepare(variant,start-16,energy,50);
    let loop=0,finishes=0,startCharge=energy;
    for(let i=0;i<2400 && o.race.phase!=='result';i++) {
      const z=o.race.z;
      advance(o,0,false,null,id=>{if(id==='finish') finishes++});
      if(o.race.detour){
        assert.ok(o.race.detour>loop);
        loop=o.race.detour;
      }
      assert.ok(o.race.z>=z);
      if(o.energy>startCharge) {
        assert.equal(startCharge,0);
        close(loop,circumference/2,.5);
        startCharge=o.energy;
      }
    }
    assert.equal(finishes,1);
    assert.equal(o.loop,energy===0);
    assert.equal(o.energy,Math.max(0,energy-30));
    assert.ok(o.lit&&o.race.phase==='result');
  }
}

function testHazards(variant:Variant) {
  const p=routes[variant];
  for(const [index,h] of p.hazards.entries()){
    assert.ok(h.z-h.start>=100,'short warning '+h.z);
    assert.ok(!index || h.start>p.hazards[index-1].z);
    for(const speed of [38,55,65]){
      // Start on the wrong side, react after 0.45s and counter-steer.
      const o=prepare(variant,h.start,0,speed,-9*h.safe);
      o.hazards.next=index;
      let warned=0;
      while(o.race.z<h.z){
        const steer=o.race.time<.45?0:clamp((h.safe*5-o.race.x)*.4,-1,1);
        advance(o,steer,false,null,id=>{if(id==='warning')warned++});
      }
      assert.equal(warned,1);
      assert.equal(o.integrity,100);
      assert.equal(o.hazards.dodges,1);
      assert.ok(inPass(h,o.race.x));
    }
    for(const energy of [0,29,30,60]){
      const o=prepare(variant,h.start+1,energy,50,0);
      o.hazards.next=index;
      assert.equal(target(o),energy<30?null:'shield');
      advance(o,0,false,'shield',noop);
      advance(o,0,false,'shield',noop);
      until(o,h.z+2);
      assert.equal(o.energy,energy<30?energy:energy-30);
      assert.equal(o.integrity,energy<30?100-h.damage:100);
      assert.equal(o.hazards.blocks,energy<30?0:1);
      assert.equal(o.hazards.hits,energy<30?1:0);
      assert.ok(!o.hazards.protected);
      assert.equal(target(o),null);
    }
  }
  function crash(o:Order){
    for(let i=0;o.race.phase==='run'&&i<20000;i++) update(o);
    assert.equal(o.race.phase,'result');
    assert.equal(o.integrity,0);
    assert.equal(o.lit,false);
    assert.ok(o.refuge);
  }
  const o=prepare(variant);
  crash(o);
  assert.ok(canRepair(o));
  const when=o.race.time;
  assert.ok(repair(o));
  assert.equal(o.repaired,true);
  assert.equal(o.race.time,when+repairPenalty);
  assert.equal(o.race.z,o.refuge!.race.z);
  assert.equal(o.integrity,o.refuge!.integrity);
  assert.equal(o.energy,o.refuge!.energy);
  assert.equal(o.hazards.next,1);
  assert.notEqual(o.hazards,o.refuge!.hazards);
  assert.ok(!repair(o));
  crash(o);
  assert.ok(!canRepair(o) && !repair(o));
  const rescue=prepare(variant);
  crash(rescue);
  repair(rescue);
  until(rescue,p.end,cautious);
  assert.ok(rescue.lit && rescue.repaired);
  assert.equal(rescue.hazards.hits,1);
}

function simulate(variant:Variant,pilot:Pilot) {
  const p=routes[variant],o=prepare(variant),r=o.race;
  const timeline:string[]=[];
  for(let i=0;i<20000&&!o.lit;i++){
    const z=r.z;
    update(o,pilot);
    assert.ok(o.energy>=0&&o.energy<=100&&o.integrity>0);
    for(const point of [mill.lip,p.pine,p.yard.gate,p.fork.lip,p.fork.merge,p.bends[4].start,p.end]){
      if(z<point&&r.z>=point)timeline.push(point+'m/'+r.time.toFixed(2)+'s/'+o.energy);
    }
  }
  assert.ok(o.lit);
  assert.equal(o.loop,pilot===cautious);
  assert.equal(o.iceJump,pilot!==cautious);
  assert.equal(o.mill,pilot===full);
  assert.equal(o.shortcut,pilot===full);
  assert.equal(o.race.crossed,pilot===full);
  assert.equal(o.paid.size,pilot===cautious?0:3);
  assert.equal(o.hazards.dodges,p.hazards.length);
  assert.equal(o.hazards.blocks,0);
  assert.equal(o.integrity,100);
  console.log(variant,pilot.name,timeline.join(' '));
  return o;
}

function testSignals(){
  assert.equal(routes.standard.signals.length,0);
  const p=routes.long;
  assert.equal(p.signals.length,3);
  assert.equal(goals('long').length,6);
  for(const [index,s] of p.signals.entries()){
    assert.ok(s.left!==s.right && [s.left,s.right].includes(s.requested));
    assert.ok(!p.hazards.some(h=>s.start<h.z && s.z>h.start));
    const side=signalSide(s);
    for(const dir of [-1,0,1]){
      const o=prepare('long',s.start,60,55,0);
      o.signals.next=index;
      let sparks=0;
      const watch=(id:string)=>{if(id==='spark')sparks++};
      assert.equal(nextSignal(o,p),s);
      while(o.race.z<s.z+6)advance(o,dir,false,null,watch);
      assert.equal(o.signals.correct,dir===side?1:0);
      assert.equal(o.signals.lights,dir===side?1<<index:0);
      assert.equal(o.energy,60);
      assert.equal(o.integrity,100);
      assert.equal(sparks,dir===side?1:0);
      assert.equal(o.signals.next,index+1);
      assert.equal(nextSignal(o,p),null);
    }
  }
  const codes=new Set<string>();
  for(let n=0;n<8;n++){
    const run=newOrder('long',n);
    const marks=[];
    for(const [index,s] of p.signals.entries()){
      run.race.phase='run';
      run.race.speed=45;
      run.race.z=s.z-.1;
      const active=nextSignal(run,p)!;
      marks.push(active.requested);
      run.race.x=signalSide(active)*5;
      update(run);
      assert.equal(run.signals.correct,index+1);
    }
    codes.add(marks.join(''));
  }
  assert.equal(codes.size,8);
  const route=prepare('long');
  const solve:Pilot=o=>{
    const gate=nextSignal(o,p);
    if(!gate || o.race.z<gate.start+30)return full(o);
    return [clamp((signalSide(gate)*5-o.race.x)*.45,-1,1),null];
  };
  until(route,p.end,solve);
  assert.ok(route.lit && route.signals.lights===7 && route.signals.correct===3);
  assert.ok(route.saved?.signals.correct===1 && route.refuge?.signals.correct===1);
  assert.ok(goals('long').at(-1)?.won(route));
  assert.ok(complete(route,{best:85,runs:1,stamps:[true,true,true,true,true]}).book.stamps.every(Boolean));
}

function testInput(){
  const o=prepare('standard',790,60,45);
  const c=controls(()=>o,'solo',noop);
  c.input.drag={id:1,x:0,origin:175,aim:0};
  c.move(2,340,390);
  assert.equal(c.steer(),0);
  c.move(1,80,390);
  assert.equal(c.steer(),1);
  c.press(2);
  assert.equal(c.input.pressed,'ice');
  c.pointerEnd({pointerId:2,type:'pointercancel'} as PointerEvent);
  assert.equal(c.input.pressed,null);
  assert.equal(c.steer(),1);
  c.press(3);
  c.pointerEnd({pointerId:1,type:'pointerup'} as PointerEvent);
  assert.equal(c.steer(),0);
  assert.ok(c.input.held);
  c.pointerEnd({pointerId:3,type:'pointerup'} as PointerEvent);
  assert.ok(!c.input.held && c.input.pressed==='ice');
  c.clear();
  assert.ok(!c.input.pressed && !o.rope);

  const drive=new OrderSession('standard');
  drive.current=o;
  drive.epoch=111;
  const nav=new OrderSession('standard');
  nav.follow(structuredClone(drive.snapshot()));
  const tap=nav.command(true,'ice');
  assert.equal(drive.receive({...tap,epoch:109}),false);
  drive.step(0,null,noop);
  assert.equal(o.energy,60);
  assert.equal(drive.receive(tap),true);
  assert.equal(drive.receive(tap),false);
  drive.step(0,null,noop);
  const spentAt=o.race.time;
  drive.step(0,null,noop);
  assert.equal(o.energy,30);
  assert.equal(o.energyDelta,-30);
  assert.equal(o.energyAt,spentAt);
  const meter=new RideMeter();
  for(let i=0;i<20;i++)meter.sample(i===0?78:16,145+i,{triangles:39000+i,calls:31});
  assert.equal(meter.p95,16);
  assert.equal(meter.slow,1);
  assert.equal(meter.peakAt,145);
  assert.equal(meter.triangles,39019);
  meter.reset();
  assert.equal(meter.fps,0);
  assert.equal(meter.p95,0);
}

testSignals();
testInput();
testMill();
testMechanisms();
assert.notEqual(recordKey('standard'),recordKey('long'));
for(const variant of ['standard','long'] as const) {
  testMap(variant);
  testRide(variant);
  testHazards(variant);
  testYard(variant);
  testRopeAndCheckpoint(variant);
  testFinish(variant);
  const quick=simulate(variant,full), safe=simulate(variant,save), slow=simulate(variant,cautious);
  assert.ok(quick.race.time<safe.race.time && safe.race.time<slow.race.time);
  const first=complete(quick,{best:0,runs:0,stamps:[]});
  assert.deepEqual(first.book.stamps.slice(0,5),[true,true,true,false,true]);
  assert.equal(first.book.stamps.length,goals(variant).length);
  const second=complete(safe,first.book);
  assert.deepEqual(second.book.stamps.slice(0,5),[true,true,true,true,true]);
  assert.equal(second.book.best,quick.race.time);
  assert.equal(second.book.runs,2);
}
