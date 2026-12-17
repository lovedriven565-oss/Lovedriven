import { clamp, STEP } from '../course';
import type { Order } from '../order';
import type { Obstacle } from './hazards';
import type { Route } from './profile';

export type SnowLine='approach'|'sprint'|'shelter'|'shield'|'buried';
export const snowStart=(p:Route)=>p.at(2710);
export const slideWidth=16;

// A slab accelerates down the slope after the last cavern. A perfect
// release reaches the open line in ~4.7 s. A straight run needs ~5.8 s.
// Its leading edge and the rendered snow share this displacement.
export function slide(age:number){
  return clamp((age-.6)/5.04,0,1)**1.55;
}
export function clearance(age:number){
  return slideWidth*(1-slide(age));
}
export function forecast(o:Order,h:Obstacle) {
  if(!o.journey || h.kind!=='powder')return 0;
  const r=o.race;
  return clearance(o.journey.snowTime+(h.z-r.z)/Math.max(1,r.speed));
}
export function snowLine(o:Order,h:Obstacle,x:number,part:number):SnowLine {
  if(o.hazards.protected)return 'shield';
  if(x<=-h.margin)return 'shelter';
  const elapsed=o.journey!.snowTime-(1-part)*STEP;
  return x<=clearance(elapsed)-h.margin?'sprint':'buried';
}

export function snowCue(o:Order,p:Route) {
  const j=o.journey!,r=o.race;
  if(j.snow==='buried')return 'Снег накрыл сани';
  if(j.snow!=='approach' && r.time-o.hazards.lastAt<1.6){
    if(j.snow==='shelter')return 'Под навесом!';
    if(j.snow==='sprint')return 'Быстрее лавины!';
    if(j.snow==='shield')return 'Щит принял удар';
  }
  if(r.z<snowStart(p) || r.z>p.bends[3].end)return '';
  if(o.until>r.time)return o.message;
  if(r.releaseWindow)return 'Отпусти!';
  if(r.bankReady)return 'Держи дугу…';
  if(r.z<p.bends[3].start+57)return '← Дуга    ·    Навес →';
  return '';
}
