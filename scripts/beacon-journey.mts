import assert from 'node:assert/strict';
import { OrderSession } from '../src/lanterns/beacon/session';
import { passages, stopped } from '../src/lanterns/beacon/crossing';
import { crossing } from '../src/lanterns/beacon/surface';
import { routes } from '../src/lanterns/beacon/profile';
import { controls } from '../src/lanterns/beacon/controls';
import { fits, landingX, stopLine } from '../src/lanterns/beacon/crane';
import { advance, target } from '../src/lanterns/order';
import { journeyDriver } from '../tests/journeyDriver';
import { exit, mirrorStop, receiver } from '../src/lanterns/beacon/reflector';
import { aligned, cableLength, shipAnswer } from '../src/lanterns/beacon/dynamo';
import { millDriver } from '../tests/millDriver';
import { replayGoal } from '../src/lanterns/beacon/replay';

const quiet=()=>{};
const idle=()=>({held:false,pressed:null});
const pilot=new OrderSession('standard','journey');
const navigator=new OrderSession('standard','journey');
const course=routes.standard;
pilot.start(0,1);
const o=pilot.current, r=o.race;
assert.equal(r.end,course.end);
assert.ok(!pilot.retryStop('yard',3));

for(const line of passages) {
  const drive=millDriver(line);
  const attempt=o.attempt;
  for(let n=0;o.crossing && n<6000;n++){
    const {steer,action}=drive(o);
    if(line==='jump' && stopped(o))action.command='go';
    pilot.step(steer,action,quiet);
  }
  assert.equal(o.crossing,null);
  assert.equal(o.journey!.passage,line);
  assert.equal(o.energy,line==='jump'?60:30);
  assert.equal(o.journey!.crossingEnergy,o.energy);
  assert.equal(o.attempt,attempt);
  assert.equal(r.phase,'run');
  assert.equal(r.millGround,null);
  assert.equal(r.air,0);
  assert.ok(r.z>=crossing.finish && r.z<1000);
  assert.equal(o.lit,false);
  assert.ok(navigator.follow(structuredClone(pilot.snapshot())));
  assert.equal(navigator.current.journey!.passage,line);
  assert.ok(!new OrderSession('standard',true).follow(pilot.snapshot()));
  const afterMill=r.z;
  for(let n=0;r.z<1212 && n<1500;n++)pilot.step(0,idle(),quiet);
  assert.ok(o.stops!.yard);
  assert.equal(o.integrity,100);
  assert.ok(pilot.retryStop('pine',10));
  assert.equal(r.z,afterMill);
  assert.equal(o.journey!.passage,line);
  assert.equal(o.stops!.yard,undefined);
  assert.equal(o.paid.size,1);
  advance(o,0,false,null,quiet,attempt);
  assert.equal(r.z,afterMill,'discard input from the previous attempt');
  if(line!=='jump'){
    assert.ok(pilot.retryStop('bank',20));
    assert.ok(stopped(o));
    assert.equal(o.energy,60);
    assert.equal(o.journey!.passage,null);
    assert.equal(o.stops!.pine,undefined);
  }
  console.log(line,'→ pine, yard and retry OK');
}
assert.equal(o.journey!.discoveries,7);

const pad=controls(()=>o,'solo',quiet);
const step=()=>pilot.step(0,pad.input,quiet);
function run(n:number){for(let i=0;i<n;i++)step();}
function until(condition:()=>boolean,limit=2200){
  for(let i=0;i<limit&&!condition();i++)step();
  assert.ok(condition(),JSON.stringify({z:r.z,time:r.time,crane:o.journey?.crane}));
}
const parked=()=>o.journey!.crane.route==='parked';
until(parked);
assert.equal(r.z,stopLine(course));
assert.equal(r.speed,0);
assert.equal(target(o),'hoist');
pad.press(12);
run(62);
pad.release(true);
step();
assert.equal(o.journey!.crane.load,'swing','lost touch leaves load on cable');
pad.press();
run(100);
pilot.pause(100);
const frozen=structuredClone(o.journey);
pad.clear();
run(120);
assert.deepEqual(o.journey,frozen);
assert.ok(pilot.resume());
assert.equal(o.journey!.crane.tension,0);
pad.press();
run(70);
until(()=>Math.abs(landingX(o.journey!.crane))>3);
pad.release();
run(95);
assert.equal(o.journey!.crane.load,'miss');
assert.equal(o.journey!.crane.misses,1);
assert.ok(!o.mill);
pad.yard('deck');
step();
assert.ok(parked());
until(()=>target(o)==='hoist');
assert.equal(o.energy,60);
pad.yard('magnet');
step();
pad.yard('magnet');
step();
assert.equal(o.energy,30,'magnet must only charge once');
until(()=>o.journey!.crane.load==='locked');
pad.press();
run(70);
pad.release();
run(100);
assert.equal(o.journey!.crane.load,'placed');
pad.yard('deck');
until(()=>r.z>course.yard.gate);
assert.ok(r.upper && o.shortcut);
assert.equal(o.energy,30,'no toll for the old barrier');
assert.ok(pilot.retryStop('yard',200));
assert.equal(o.energy,60);
assert.equal(o.journey!.crane.route,'approach');
assert.equal(o.journey!.crane.misses,0);
until(parked);
o.energy=0;
pad.yard('magnet');
step();
assert.equal(o.journey!.crane.load,'swing');
assert.equal(o.journey!.crane.powered,false);
pad.press();
run(50);
until(()=>fits(landingX(o.journey!.crane)));
pad.release();
run(100);
assert.equal(o.journey!.crane.load,'placed','manual drop works at zero charge');
pad.yard('deck');
until(()=>r.z>1720);
assert.equal(o.energy,0);
assert.equal(o.shortcut,true);
assert.ok(pilot.retryStop('yard',300));
until(parked);
pad.yard('forest');
until(()=>r.z>1720);
assert.equal(o.shortcut,false);
assert.equal(o.integrity,100);
assert.equal(o.energy,60);
assert.equal(o.lit,false);
assert.ok(o.stops!.canyon);
console.log('Crane · cancel, pause, miss, locked and manual drops, lower bypass, immutable retries OK');

// In a paired run the pilot chooses the lane and spends charge. Only the
// navigator can pull and release the hook, including after a lost heartbeat.
const team=new OrderSession('standard','journey',true);
team.start(0,500);
const drive=millDriver('jump');
for(let i=0;i<6000 && team.current.journey!.crane.route!=='parked';i++){
  if(team.current.crossing){
    const {steer,action}=drive(team.current);
    team.step(steer,action,quiet);
  } else team.step(0,idle(),quiet);
}
const load=team.current.journey!.crane;
const readyToDrop=()=>load.tension===1 && load.load==='locked';
assert.equal(load.route,'parked');
const mate=new OrderSession('standard','journey',true);
assert.ok(mate.follow(structuredClone(team.snapshot())));
assert.ok(team.receive(mate.command(true,'hoist')));
for(let i=0;i<130;i++)team.step(0,idle(),quiet);
assert.equal(load.tension,0);
assert.equal(load.load,'swing');
assert.ok(mate.follow(structuredClone(team.snapshot())));
assert.ok(team.receive(mate.command(true,'hoist')));
team.step(0,{...idle(),yard:'magnet'},quiet);
for(let i=0;i<550 && !readyToDrop();i++){
  if(i%18===0){
    assert.ok(mate.follow(structuredClone(team.snapshot())));
    assert.ok(team.receive(mate.command(true,null)));
  }
  team.step(0,idle(),quiet);
}
assert.equal(load.load,'locked');
assert.ok(team.receive(mate.command(false,null)));
for(let i=0;i<100;i++)team.step(0,idle(),quiet);
assert.equal(load.load,'placed');
team.step(0,{...idle(),yard:'deck'},quiet);
assert.equal(load.route,'deck');
console.log('Crew · heartbeat expiry and coordinated release OK');

// A release has meaning at the canyon. Running the same saved approach
// with a different thumb gesture must change both flight and landing.
function canyon(when:'early'|'clean'|'late'|'cancel'|'pause'|'empty'|'decline'){
  assert.ok(pilot.retryStop('canyon',700));
  pad.clear();
  if(when==='empty')o.energy=0;
  const before=o.energy;
  until(()=>target(o)==='ring');
  pad.press(15);
  until(()=>r.z>=course.fork.lip+(when==='early'?-30:when==='late'?10:-9));
  if(when==='pause'){
    pilot.pause(800);
    pad.clear();
    assert.ok(pilot.resume());
  }
  pad.release(when==='cancel');
  until(()=>r.z>=course.fork.lip+12);
  const good=when==='clean'||when==='empty'||when==='decline';
  assert.equal(o.swung,good,when);
  assert.equal(r.jumpLength>120,good,when);
  assert.equal(target(o)==='arch',good,when);
  if(when!=='decline')pad.press();
  step();
  pad.release();
  until(()=>r.z>=course.fork.deck+56);
  assert.equal(r.crossed,when==='clean',when);
  assert.equal(o.energy,before-(when==='clean'?30:0),when);
  assert.equal(o.journey!.cast,good?'clean':when==='cancel'||when==='pause'?'free':when);
  assert.equal(o.integrity,100);
  assert.equal(o.fall,0);
}
for(const when of ['early','late','cancel','clean','pause','empty','decline'] as const)canyon(when);

assert.ok(pilot.retryStop('canyon',900));
pad.clear();
until(()=>target(o)==='ring');
pad.press();
until(()=>r.z>=course.fork.lip-10);
pad.release();
for(let i=0;!o.fall && i<340;i++)pilot.step(-1,pad.input,quiet);
assert.ok(o.fall,'a deliberate hard turn off the lower shelf');
const oldAttempt=o.attempt;
const fellAt=r.time;
until(()=>o.attempt>oldAttempt,360);
assert.ok(r.time-fellAt<3);
assert.ok(Math.abs(r.z-course.fork.lip+154)<1);
assert.equal(o.energy,60);
assert.equal(o.journey!.cast,'free');
assert.ok(!o.swung && !o.rope);
console.log('Canyon · early, late, lost pointer, pause, clean cast, free shelf and recovery OK');

for(const upper of [false,true]){
  const final=new OrderSession('standard','journey');
  final.start(0,2000);
  const ride=journeyDriver(upper);
  const order=final.current, race=order.race;
  for(let n=0;n<20000 && target(order)!=='contact';n++)ride(order);
  assert.equal(target(order),'contact');
  assert.equal(race.z,course.end-cableLength);
  assert.equal(order.loop,!upper);
  assert.equal(order.shortcut,upper);
  assert.equal(order.journey!.snow,upper?'sprint':'shelter');
  assert.equal(race.crossed,upper);
  assert.equal(order.integrity,100);
  assert.equal(order.energy,upper?90:30);
  const before=order.energy;
  const dyn=order.journey!.dynamo;
  const action=controls(()=>order,'solo',quiet);
  let answers=0, finishes=0;
  function wait(steps:number){
    for(let i=0;i<steps;i++)final.step(0,action.input,id=>{
      if(id==='finish')finishes++;
      if(id==='bell'){
        assert.ok(race.arrival>=shipAnswer && order.lit);
        answers++;
      }
    });
  }
  action.press(5);
  wait(45);
  action.release();
  wait(1);
  assert.equal(dyn.misses,1);
  assert.equal(order.energy,before);
  action.press(6);
  wait(158);
  assert.ok(aligned(dyn));
  action.release(true);
  wait(12);
  assert.equal(dyn.phase,'parked');
  assert.equal(dyn.misses,1);
  action.press(9);
  wait(150);
  assert.ok(final.pause(2400));
  action.clear();
  assert.ok(final.resume());
  assert.equal(dyn.wind,0);
  assert.equal(race.speed,0);
  assert.equal(order.lit,false);
  assert.equal(order.energy,before);
  action.press(8);
  wait(157);
  action.release();
  wait(1);
  assert.equal(dyn.phase,'connected');
  assert.equal(order.lit,false);
  wait(145);
  assert.equal(finishes,1);
  assert.equal(race.phase,'arrival');
  assert.ok(order.lit && order.transitions.beacon>0);
  assert.equal(order.energy,before-30);
  assert.equal(answers,0);
  wait(800);
  assert.equal(race.phase,'result');
  assert.equal(answers,1);
  assert.equal(finishes,1);
  assert.equal(order.energy,before-30);
  assert.equal(replayGoal(order)?.stop,'bank');
  const mastery=structuredClone(order);
  mastery.journey!.discoveries=7;
  assert.equal(replayGoal(mastery)?.stop,'grotto');
  mastery.journey!.mirror.phase='tunnel';
  mastery.journey!.snow='shelter';
  assert.equal(replayGoal(mastery)?.stop,'wave');
  mastery.journey!.snow='sprint';
  mastery.shortcut=false;
  assert.equal(replayGoal(mastery)?.stop,'yard');
  assert.ok(final.retryStop('wave',2600));
  assert.ok(order.practice && !order.lit);
  assert.equal(order.journey!.dynamo.phase,'approach');
  assert.equal(order.race.arrival,0);
  assert.equal(order.transitions.beacon,-1);
  assert.equal(order.loop,false);
  assert.equal(order.rangAt,-10);
  const old=order.attempt;
  assert.ok(final.retryStop('bank',2601));
  assert.ok(stopped(order) && order.practice);
  assert.ok(order.attempt>old && !order.stops!.wave);
  final.start(0,2602);
  assert.ok(!final.current.practice && !final.current.lit);
  console.log(upper?'Bridge':'Shelf + loop','→ manual contact, retry, single debit, answer OK');
}

// The lower shelf is a genuine exploration route. Use the same approach
// three times and leave either way, including when the coil is empty.
const visit=new OrderSession('standard','journey');
visit.start(0,3200);
const courier=visit.current,river=journeyDriver(false);
const mirrorPad=controls(()=>courier,'solo',quiet);
const mirror=()=>courier.journey!.mirror;
for(let n=0;n<15000 && target(courier)!=='mirror';n++)river(courier);
assert.equal(target(courier),'mirror');
assert.ok(courier.stops!.grotto);
function rideTo(test:()=>boolean){
  for(let n=0;n<2400 && !test();n++)visit.step(mirrorPad.steer(),mirrorPad.input,quiet);
  assert.ok(test(),JSON.stringify({mirror:mirror(),z:courier.race.z}));
}
rideTo(()=>courier.race.z>=course.fork.merge);
assert.equal(mirror().phase,'idle');
assert.equal(courier.hazards.next,1);
for(const solve of [false,true]){
  assert.ok(visit.retryStop('grotto',3300));
  courier.energy=0;
  rideTo(()=>target(courier)==='mirror');
  mirrorPad.press();
  mirrorPad.release();
  rideTo(()=>mirror().phase==='align');
  assert.equal(courier.race.z,mirrorStop(course));
  assert.equal(courier.race.speed,0);
  mirrorPad.way('tunnel');
  visit.step(0,mirrorPad.input,quiet);
  assert.equal(mirror().phase,'align','unlit crystals cannot open the tunnel');
  if(solve) {
    // Simulate the controller converting a pointer distance into a ray
    // target. Check drag polarity on a narrow portrait screen.
    for(const dir of [1,-1]){
      const x=mirrorPad.cursor();
      mirrorPad.input.drag={id:1,x,origin:160,aim:x};
      mirrorPad.move(1,160-(dir*receiver.x-x)*320/24,320);
      rideTo(()=>mirror().focus>.07);
      assert.ok(visit.pause(3400));
      mirrorPad.clear();
      const saved=structuredClone(mirror());
      for(let n=0;n<100;n++)visit.step(0,mirrorPad.input,quiet);
      assert.deepEqual(mirror(),saved);
      assert.ok(visit.resume());
      rideTo(()=>mirror().lit===(dir===1?1:3));
    }
  }
  mirrorPad.way(solve?'tunnel':'road');
  rideTo(()=>courier.race.z>=course.fork.merge);
  assert.equal(mirror().phase,solve?'tunnel':'road');
  assert.equal(courier.energy,0);
  assert.equal(courier.hazards.next,solve?2:1);
}
rideTo(()=>courier.race.z>exit(course));
assert.equal(courier.integrity,100);
assert.equal(courier.hazards.dodges,0);
assert.equal(courier.hazards.blocks,0);
assert.equal(courier.energy,0);
assert.ok(visit.retryStop('grotto',3500));
assert.equal(mirror().lit,0);
assert.equal(courier.hazards.next,1);
console.log('Reflector · optional stop, two lenses, pointer aim, pause, ice gallery and rollback OK');

// Snow is timed from the control point, never from wall time. Compare
// identical launches and change only steering or shield input.
const winter=new OrderSession('standard','journey');
winter.start(0,4000);
const w=winter.current,wr=w.race;
const toRidge=journeyDriver(true);
for(let n=0;n<15000 && !w.stops!.wave;n++)toRidge(w);
assert.ok(w.stops!.wave);
const sparkAtRidge=w.energy;
const beforeStorm=wr.time;
function slope(goal:()=>boolean,direction=0){
  for(let n=0;n<1450 && !goal();n++)winter.step(direction,idle(),quiet);
  assert.ok(goal(),JSON.stringify({z:wr.z,age:w.journey!.snowTime,line:w.journey!.snow}));
}
slope(()=>wr.z>=2870);
assert.ok(winter.pause(4400));
const age=w.journey!.snowTime;
for(let n=0;n<300;n++)winter.step(0,idle(),quiet);
assert.equal(w.journey!.snowTime,age);
assert.ok(winter.resume());
slope(()=>!!w.fall);
assert.equal(w.journey!.snow,'buried');
const covered=wr.time,attempt=w.attempt;
assert.ok(covered-beforeStorm>5.6);
slope(()=>w.attempt>attempt);
assert.ok(wr.time-covered<1.2 && wr.z>=2710 && wr.z<2711);
assert.ok(w.journey!.snowTime<.02);
assert.equal(w.integrity,100);
assert.equal(w.energy,sparkAtRidge);
slope(()=>target(w)==='shield');
winter.step(0,{pressed:'shield',held:true},quiet);
slope(()=>wr.z>=2963);
assert.equal(w.journey!.snow,'shield');
assert.equal(w.energy,sparkAtRidge-30);
assert.ok(winter.retryStop('wave',4600));
assert.equal(w.energy,sparkAtRidge);
slope(()=>wr.z>=2963,-1);
assert.equal(w.journey!.snow,'shelter');
assert.equal(w.integrity,100);
assert.equal(w.energy,sparkAtRidge);
console.log('Avalanche · racing the front, pausing, burial, short recovery, shield and safe gallery OK');
