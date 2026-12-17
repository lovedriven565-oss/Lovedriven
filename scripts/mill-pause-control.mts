import { OrderSession } from '../src/lanterns/beacon/session';
import { millDriver } from '../tests/millDriver';
import { mill } from '../src/lanterns/beacon/profile';
import { crossing } from '../src/lanterns/beacon/surface';
import { clamp } from '../src/lanterns/course';

// Deterministic control for the browser pause-in-flight case. It does not
// prove rendering/input delivery; it isolates the physics consequence of the
// same steering schedules with and without a pause.
const quiet=()=>{};
const input=(tools={})=>({held:false,pressed:null,...tools});
function prep(){
  const s=new OrderSession('standard',true,false);s.start(0,100);
  const o=s.current,drive=millDriver('jump');
  for(let n=0;o.race.z<735&&n<5000;n++){const next=drive(o);s.step(next.steer,next.action,quiet)}
  for(let n=0;!o.crossing?.brake&&n<500;n++)s.step(0,input({command:'stop'}),quiet);
  for(let n=0;o.race.speed&&n<1000;n++)s.step(0,input(),quiet);
  return s;
}
type Mode='continuous'|'release-no-pause'|'release-no-input'|'pause-correction'|'pause-no-input'|'pause-late-correction'|'pause-short-correction';
export function pauseControl(mode:Mode,trigger=mill.start+12){
  const s=prep(),o=s.current,r=o.race;
  s.step(0,input({command:'go'}),quiet);
  let interrupted=false,since=0,startX=0,state:Record<string,number>={};
  for(let n=0;r.phase!=='result'&&!o.fall&&n<1800;n++){
    let aim=r.z<mill.start?crossing.rampX:0;
    let steer=clamp((aim-r.x)*.39,-1,1);
    if(!interrupted&&r.z>=trigger){
      interrupted=true;startX=r.x;
      state={triggerZ:+r.z.toFixed(1),triggerX:+r.x.toFixed(2),vx:+r.vx.toFixed(2),speed:+r.speed.toFixed(1)};
      if(mode.startsWith('pause')){s.pause(1000);s.resume()}
    }
    if(interrupted){
      since++;
      const corrected=clamp((Math.min(10.4,startX+10)-r.x)*.39,-1,1);
      if(mode==='release-no-pause')steer=since<=78?0:corrected; // 0.65 s of ordinary flight without a finger
      else if(mode==='release-no-input'||mode==='pause-no-input')steer=0;
      else if(mode==='pause-late-correction')steer=since<=15?0:corrected; // 0.125 s reaction after resume
      else if(mode==='pause-short-correction')steer=since<=78?corrected:0;
      else if(mode==='pause-correction')steer=corrected;
    }
    s.step(steer,input(),quiet);
  }
  return {mode,...state,z:+r.z.toFixed(1),x:+r.x.toFixed(2),result:r.phase==='result'?'success':o.fall?'fall':'unfinished',message:o.message};
}
if(import.meta.url===process.argv[1]||process.argv[1]?.endsWith('mill-pause-control.mts')){
  console.table((['continuous','release-no-pause','release-no-input','pause-correction','pause-late-correction','pause-short-correction','pause-no-input'] as Mode[]).map(mode=>pauseControl(mode)));
}
