import { OrderSession } from '../src/lanterns/beacon/session';
import { millDriver } from '../tests/millDriver';
import { mill } from '../src/lanterns/beacon/profile';
import { crossing, frozenLine } from '../src/lanterns/beacon/surface';
import { clamp } from '../src/lanterns/course';

// Fast deterministic companion to tests/browser/mill-input-matrix.spec.ts. It uses the same
// fixed-step session and the same human-style input schedules, so a reviewer
// can reproduce the expected outcomes without waiting for WebGL.
type Passage='ice'|'logs'|'jump';
type Style='cautious'|'hurried'|'panic';
const quiet=()=>{};
const panic=[10,10,-9,-9,10,10,-9,9,10,-9];
function input(tools={}){return {held:false,pressed:null,...tools}}
function driveToBank(s:OrderSession){
  const o=s.current,drive=millDriver('jump');
  for(let n=0;o.race.z<748&&n<5000;n++){const next=drive(o);s.step(next.steer,next.action,quiet)}
  for(let n=0;!o.crossing?.brake&&n<500;n++)s.step(0,input({command:'stop'}),quiet);
  for(let n=0;o.race.speed&&n<1000;n++)s.step(0,input(),quiet);
}
export function probe(passage:Passage,style:Style){
  const s=new OrderSession('standard',true,false);s.start(0,100);driveToBank(s);
  const o=s.current,c=o.crossing!,r=o.race;
  const step=(n:number,tools={},aim=0)=>{
    for(let i=0;i<n;i++)s.step(clamp((aim-r.x)*.39,-1,1),input(tools),quiet);
  };
  const cross=(correct:(z:number)=>number,panicFrom=mill.start,late=false)=>{
    for(let n=0;r.phase!=='result'&&!o.fall&&n<1800;n++){
      let aim=correct(r.z);
      if(style==='panic'&&r.z>=panicFrom)aim=panic[Math.floor(n/17)%panic.length];
      else if(late)aim=r.z<810?0:crossing.rampX;
      else if(passage==='jump')aim=style==='cautious'?(r.z<mill.start?crossing.rampX:0):aim;
      step(1,{},aim);
    }
  };
  if(passage==='ice'){
    if(style==='hurried'){
      step(66,{hook:'lever'});step(1,{command:'water'});step(100);
    }else{
      step(240,{hook:'lever'});step(1,{command:'fox'});step(190);step(1,{command:'water'});step(70);step(1,{command:'go'});
      cross(z=>frozenLine(z+3));
    }
  }else if(passage==='logs'){
    step(1,{command:'winch'});
    step(style==='hurried'?96:320,{hook:'winch'});
    step(1,{command:'go'});
    cross(()=>crossing.timberX);
  }else{
    step(1,{command:'go'});
    cross(()=>0,800,style==='hurried');
  }
  return {passage,style,z:+r.z.toFixed(1),x:+r.x.toFixed(2),result:r.phase==='result'?'success':o.fall?'fall':'unfinished',
    discovered:c.passage,message:o.message,energy:o.energy,gate:+c.gate.toFixed(2),flow:+c.flow.toFixed(2),winch:+c.winch.toFixed(2),supported:c.supported,ice:o.ice};
}
if(import.meta.url===process.argv[1]||process.argv[1]?.endsWith('mill-style-probe.mts')){
  const rows=(['ice','logs','jump'] as Passage[]).flatMap(passage=>(['cautious','hurried','panic'] as Style[]).map(style=>probe(passage,style)));
  console.table(rows);
}
