import assert from 'node:assert/strict';
import { clamp, STEP } from '../src/lanterns/course';
import { OrderSession } from '../src/lanterns/beacon/session';
import { millState, type MillInput } from '../src/lanterns/beacon/mechanisms';
import { crossing, crossingSurface, frozenLine, jumpY, rampLane, timberLane } from '../src/lanterns/beacon/surface';
import { iceWidth, mill, routes } from '../src/lanterns/beacon/profile';
import { passages, stopped } from '../src/lanterns/beacon/crossing';
import { millDriver } from '../tests/millDriver';

const quiet=()=>{};
function run(s:OrderSession,frames:number,tools:MillInput={},steer=0) {
  for(let i=0;i<frames;i++)s.step(steer,{held:false,pressed:null,...tools},quiet);
}
function until(s:OrderSession,test:()=>boolean,limit=4000) {
  for(let i=0;i<limit && !test();i++)run(s,1);
  assert.ok(test(),'unreachable state at '+s.current.race.z);
}
function begin(paired=false) {
  const s=new OrderSession('standard',true,paired);
  s.start(0,100);
  return s;
}

for(const line of passages){
  const s=begin(),o=s.current,c=o.crossing!,r=o.race;
  const drive=millDriver(line);
  for(let n=0;r.phase!=='result' && n<6000;n++){
    const {steer,action}=drive(o);
    s.step(steer,action,quiet);
    assert.ok(!o.fall,line+' fell at '+r.z+' '+o.message);
    if(r.millGround==='flight'){
      assert.ok(r.jumpLength>=mill.lip-mill.start);
      assert.ok(jumpY(routes.standard,r.z,r.launchY,r.jumpLength)>crossingSurface(routes.standard,r.z,r.x,'water'));
    }
    if(r.millGround==='ice')assert.equal(c.strength,1);
    if(r.millGround==='logs' && r.z>=crossing.gapStart)assert.ok(c.supported);
  }
  assert.equal(r.phase,'result');
  assert.equal(r.z,crossing.finish);
  assert.equal(c.passage,line);
  assert.equal(o.energy,line==='jump'?60:30);
  assert.equal(o.lit,false);
  assert.equal(o.transitions.beacon,-1);
  assert.equal(o.attempt,0);
  assert.equal(c.discoveries,1<<passages.indexOf(line));
  console.log(line,r.time.toFixed(2)+'s',o.energy,'left');
  assert.ok(s.retryBank(150));
  assert.equal(o.energy,60);
  assert.equal(o.paid.size,1);
  assert.equal(o.crossing!.discoveries,c.discoveries);
  assert.equal(o.attempt,1);
  assert.ok(stopped(o));
  assert.equal(o.crossing!.strength,0);
  assert.equal(o.crossing!.gate,0);
  assert.equal(o.crossing!.winch,0);
  assert.equal(o.crossing!.latched,false);
  assert.equal(o.crossing!.supported,false);
  assert.equal(o.crossing!.passage,null);
  assert.equal(o.ice,false);
  assert.equal(o.race.air,0);
  assert.equal(o.race.millGround,'snow');
}

for(let z=mill.start;z<=mill.lip;z++)assert.ok(!timberLane(frozenLine(z)-iceWidth));
for(let x=-10.5;x<=10.5;x+=.05){
  assert.ok(!rampLane(x) || !timberLane(x));
  const y=crossingSurface(routes.standard,mill.start,x,'snow');
  const last=crossingSurface(routes.standard,mill.start-.01,x,'snow');
  assert.ok(Math.abs(y-last)<.01,'launch lip jumps away from the packed track');
}

// Passive steering must neither succeed nor run out of ways to play.
const s=begin(),o=s.current,r=o.race;
until(s,()=>!!o.fall);
const fell=r.time;
until(s,()=>stopped(o),200);
assert.ok(r.time-fell<2);
assert.equal(o.energy,0);
assert.equal(o.attempt,1);
assert.equal(o.crossing!.failures,1);
run(s,1,{command:'hint'});
assert.equal(o.crossing!.hints,0);
run(s,1,{command:'water'});
assert.equal(o.ice,false);
run(s,95,{winding:true});
run(s,1);
assert.equal(o.crossing!.crank,0);
run(s,400,{winding:true});
assert.equal(o.energy,30);
run(s,1,{command:'water'});
run(s,48);
assert.equal(o.energy,0);
assert.ok(millState(o).front>mill.start);
assert.equal(o.crossing!.gate,0);
assert.equal(o.crossing!.strength,0);
assert.equal(o.ice,false);
run(s,1,{command:'hint'});
assert.equal(o.crossing!.hints,1);
run(s,200,{winding:true});
assert.equal(millState(o).front,0);
run(s,1,{command:'lever'});
assert.equal(o.energy,0);
assert.equal(o.crossing!.gate,0);
assert.ok(s.retryBank(200));
assert.equal(o.crossing!.failures,3);
assert.equal(o.attempt,2);
assert.equal(o.energy,0);
run(s,200,{hook:'winch'});
assert.equal(o.crossing!.winch,0);
run(s,200,{winding:true});
run(s,1,{command:'winch'});
run(s,95,{hook:'winch'});
assert.ok(o.crossing!.winch>0 && !o.crossing!.supported);
run(s,1,{command:'go'});
until(s,()=>!!o.fall,600);
assert.equal(o.lit,false);
until(s,()=>stopped(o),200);

// A tug is reversible. High current can destroy a previously solid road.
run(s,65,{hook:'lever'});
assert.ok(o.crossing!.gate>0);
run(s,125);
assert.equal(o.crossing!.gate,0);
run(s,235,{hook:'lever'});
assert.ok(o.crossing!.flow<.28);
run(s,200,{hook:'lever',winding:true});
run(s,1,{command:'water',hook:'lever'});
run(s,90,{hook:'lever'});
assert.equal(o.crossing!.strength,1);
run(s,420);
assert.equal(o.crossing!.strength,0);
assert.equal(o.ice,false);
assert.ok(s.retryBank(210));
run(s,1,{command:'go'});
until(s,()=>r.z>807);
for(let f=0;f<460&&!o.fall;f++)run(s,1,{},Math.max(-1,(-8.6-r.x)*.39));
assert.ok(o.fall && r.jumpLength<mill.lip-mill.start,'short jump must wash out');
assert.equal(o.message,'Не хватило разгона');
until(s,()=>stopped(o),200);
// A clean centred run-up at full speed flies true on its own: the canted
// lip angles the sled onto the shelf. What still costs the crossing is
// missing the narrow ramp lane or arriving without speed.
run(s,1,{command:'go'});
for(let f=0;f<700&&r.phase!=='result'&&!o.fall;f++)run(s,1,{},clamp((crossing.rampX-r.x)*.39,-1,1));
assert.ok(!o.fall,'a clean run-up must not wash out: '+(o.message||'none'));
assert.equal(r.phase,'result');
assert.equal(o.crossing!.passage,'jump');
assert.equal(r.jumpLength>=mill.lip-mill.start,true);
assert.ok(s.retryBank(215));
assert.equal(o.crossing!.discoveries,1<<passages.indexOf('jump'));
assert.equal(o.ice,false);
// A spend is idempotent while its destination is already powered.
run(s,190,{winding:true});
run(s,1,{command:'winch'});
run(s,190,{winding:true});
run(s,2,{command:'winch'});
assert.equal(o.energy,30);
run(s,300,{hook:'winch'});
assert.equal(o.crossing!.supported,true);
run(s,600);
assert.ok(stopped(o) && o.crossing!.supported);
const stamp=o.frame;
assert.ok(s.pause(220));
run(s,60,{command:'go',hook:'lever',winding:true});
assert.equal(o.frame,stamp);
assert.ok(s.resume());
assert.equal(o.crossing!.hook,null);
assert.equal(o.crossing!.gate,0);
assert.ok(s.retryBank(230));
assert.equal(o.energy,0);
assert.equal(o.crossing!.supported,false);
assert.ok(Math.abs(r.time-o.frame*STEP)<STEP*2);

// Holding the crank across the very first spend must not grant a free
// second pulse on the next tick. A new charge takes another full turn.
for(let i=0;i<200 && !o.energy;i++)run(s,1,{winding:true});
assert.equal(o.energy,30);
run(s,1,{winding:true,command:'winch'});
assert.equal(o.energy,0);
assert.equal(o.crossing!.powered,true);
run(s,175,{winding:true});
assert.equal(o.energy,0);
run(s,6,{winding:true});
assert.equal(o.energy,30);

// The navigator sends only the rope. A previous attempt, an old frame,
// a duplicate and a heartbeat after a cancellation must not acquire it.
const pilot=begin(true),nav=begin(true),p=pilot.current;
const sync=()=>assert.ok(nav.follow(structuredClone(pilot.snapshot())));
const send=(hook:'lever'|'winch'|null,held=true,cancel=false)=>{
  sync();
  return pilot.receive(nav.command(held,null,cancel,hook));
};
assert.equal(send('lever'),false);
until(pilot,()=>p.race.z>=crossing.bank);
run(pilot,1,{command:'stop'});
until(pilot,()=>stopped(p));
run(pilot,1,{command:'fox',hook:'lever'});
assert.equal(p.crossing!.fox,false);
assert.equal(p.crossing!.hook,null);
sync();
const stale=nav.command(true,null,false,'lever');
run(pilot,90);
assert.equal(pilot.receive(stale),false);
assert.ok(send('lever'));
run(pilot,45);
assert.equal(p.crossing!.hook,'lever');
assert.ok(send(null,false,true));
run(pilot,1);
assert.equal(p.crossing!.hook,null);
assert.equal(send(null),false);
assert.ok(send('lever'));
run(pilot,120);
assert.equal(p.crossing!.hook,null);
sync();
const beforePause=nav.command(true,null,false,'lever');
pilot.pause(260);
assert.ok(pilot.resume());
assert.equal(pilot.receive(beforePause),false);
sync();
const beforeReset=nav.command(true,null,false,'lever');
pilot.retryBank(300);
assert.equal(pilot.receive(beforeReset),false);
sync();
const pull=nav.command(true,null,false,'lever');
assert.ok(pilot.receive(pull));
assert.equal(pilot.receive(pull),false);
for(let f=0;f<2000 && p.race.phase==='run';f++) {
  if(f%30===0 && p.race.z<mill.lip)assert.ok(send(null));
  const command=f===285?'water':f===394?'go':null;
  const steer=clamp((frozenLine(p.race.z+3)-p.race.x)*.39,-1,1);
  pilot.step(steer,{held:false,pressed:null,command,winding:f<210},quiet);
  assert.ok(!p.fall);
}
assert.equal(p.race.phase,'arrival');
assert.equal(p.crossing!.passage,'ice');
assert.equal(p.energy,0);
sync();
assert.deepEqual(nav.current,p);
assert.equal(new OrderSession('standard').follow(pilot.snapshot()),false);
// Falling returns via a checkpoint within the same epoch. Even a fresh
// frame and sequence must not let an old attempt restart a hold.
assert.ok(pilot.retryBank(340));
sync();
const abandoned=nav.command(true,null,false,'lever');
run(pilot,1,{command:'go'});
until(pilot,()=>!!p.fall,600);
until(pilot,()=>stopped(p),200);
assert.equal(pilot.receive({...abandoned,frame:p.frame}),false);
assert.ok(send('lever'));
run(pilot,2);
assert.equal(p.crossing!.hook,'lever');
console.log('Bank retries, missed charge, fracture, short and off-axis jumps, cancellation and split controls OK');
