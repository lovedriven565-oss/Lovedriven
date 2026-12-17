import assert from 'node:assert/strict';
import { OrderSession } from '../src/lanterns/beacon/session';
import { passages, stopped } from '../src/lanterns/beacon/crossing';
import { crossing } from '../src/lanterns/beacon/surface';
import { routes } from '../src/lanterns/beacon/profile';
import { advance } from '../src/lanterns/order';
import { millDriver } from '../tests/millDriver';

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
