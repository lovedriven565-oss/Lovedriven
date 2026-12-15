import { hapticImpact, hapticNotify } from '../../utils/telegram';
import { soundEngine as sound } from '../../utils/sound';
import type { Order } from '../order';
import type { Effect } from '../race';
import { blueIce, clamp } from '../course';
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
  if(id==='warning') sound.playCountdown(false);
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
  if(id==='finish') sound.playFinish();
}

export function runners(o:Order) {
  const r=o.race;
  sound.updateCarve(clamp(r.speed/73,0,1),Math.abs(r.edge),
    r.onIce || blueIce(routes[o.variant].survey(r.z))>.4,!!r.air,r.phase==='run' && o.integrity>0);
}
