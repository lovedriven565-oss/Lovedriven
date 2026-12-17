import { hapticImpact, hapticNotify } from '../../utils/telegram';
import { soundEngine as sound } from '../../utils/sound';
import type { Order } from '../order';
import type { Effect } from '../race';
import { blueIce, clamp, windowAt } from '../course';
import { routes } from './profile';

const key='sanki:beacon:muted';
export function readMuted(){
  try {return localStorage.getItem(key)==='1';}
  catch {return sound.isMuted();}
}
export function mute(value:boolean){
  sound.setMuted(value);
  try {localStorage.setItem(key,value?'1':'0');}
  catch { /* Audio remains controllable in private WebViews. */ }
}

export function feedback(o:Order,id:Effect) {
  if(o.journey && (id==='bell' && (o.lit || o.race.z<120) || id==='village')){
    sound.playShipHorn(o.lit);
    return;
  }
  if(id==='warning' && o.journey?.dynamo.phase==='parked'){
    sound.playLandingSnow();
    return;
  }
  if(id==='warning'){
    if(o.crossing || routes[o.variant].hazards[o.hazards.next]?.kind==='ice')sound.playIceCrack();
    else sound.playSnowSlide();
  }
  if(id==='bell')sound.playHarbourBell();
  if((o.crossing || o.journey) && id==='chain')sound.playGate();
  if(id==='splash')sound.playSplash();
  if(id==='spark') sound.playGate(o.signals.correct);
  if(id==='dodge') sound.playCoin(o.hazards.chain);
  if(id==='carve') sound.playCoin();
  if(!sound.isMuted()){
    if(id==='boost' || id==='carve') hapticImpact('light');
    if(id==='miss') hapticImpact('medium');
    if(id==='finish') hapticNotify('success');
  }
  if(id==='boost') {
    if(o.transitions.ice===o.frame || o.hazards.protected) sound.playFrostWave();
    else sound.playCrystal();
  }
  if(id==='jump') sound.playJump();
  if(id==='miss') sound.playCrash();
  if(id==='land'||id==='bridge') sound.playLandingSnow();
  if(id==='gate') sound.playGate();
  if(id==='finish') {sound.playHarbourBell();sound.playFinish();}
}

export function runners(o:Order) {
  const r=o.race;
  const mark=routes[o.variant].survey(r.z);
  const running=r.phase==='run' && o.integrity>0;
  const wheel=windowAt(mark,724,960,103);
  const stream=wheel*(o.crossing?.flow??1)*(r.ford?.98:r.onIce?.49:.71)+.81*windowAt(mark,2150,2340,82);
  const surf=.27*windowAt(mark,3540,3770,74);
  const foam=.46+wheel*.31*Math.sin(r.time*10.64)+.12*Math.sin(r.time*3.35);
  sound.updateWater(running?stream+surf:0,foam);
  sound.updateCarve(clamp(r.speed/73,0,1),Math.abs(r.edge),
    r.onIce || blueIce(mark)>.4,!!r.air,running);
}
