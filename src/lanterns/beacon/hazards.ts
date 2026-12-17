import { snowLine } from './wave';
import { clamp } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import type { Route } from './profile';

type Kind='ice'|'powder';
type Side=1|-1;
export interface Obstacle {
  kind:Kind;
  safe:Side;
  z:number;
  start:number;
  damage:number;
  margin:number;
}

export function hazardLayout(at:(mark:number)=>number,extended:boolean) {
  const events:Obstacle[]=[];
  function add(z:number,kind:Kind,safe:Side){
    const previous=events.at(-1);
    const start=Math.max(previous?previous.z+12:0,z-(kind==='ice'?120:108));
    events.push({kind,safe,z,start,damage:kind==='ice'?35:15,margin:kind==='ice'?1.25:.9});
  }
  // Screen left has positive X. First teach the lateral move on soft snow.
  add(at(430),'powder',1);
  add(at(2378),'ice',1);
  add(at(2516),'ice',-1);
  if(extended) add((at(2516)+at(2643))/2,'ice',1);
  add(at(2643),'ice',extended?-1:1);
  add(at(2962),'powder',extended?1:-1);
  return events;
}

export const newHazards=()=>({
  next:0, warned:false, protected:false, shieldAt:-10,
  last:'none' as 'none'|'dodge'|'hit'|'shield',
  lastAt:-10, dodges:0, hits:0, blocks:0, chain:0, bestChain:0,
});
export type HazardState=ReturnType<typeof newHazards>;

export function activeHazard(o:Order,p:Route) {
  const h=p.hazards[o.hazards.next];
  return h && o.integrity>0 && o.race.z>=h.start && o.race.z<h.z ? h : null;
}

export function inPass(h:Obstacle,x:number) {
  return h.safe*x>=h.margin;
}

export function hazardHint(h:Obstacle) {
  return (h.kind==='ice'?'Сосульки! ':'Обвал! ')+(h.safe>0?'Уходи влево ←':'Уходи вправо →');
}

// Resolve a single sweep through the collision plane. The renderer never
// awards a dodge, so a dropped frame or a paused WebView can't change a hit.
export function stepHazards(o:Order,p:Route,oldZ:number,oldX:number,effect:(id:Effect)=>void) {
  const state=o.hazards;
  const h=p.hazards[state.next];
  const r=o.race;
  if(!h || r.z<h.start) return;
  if(!state.warned){
    state.warned=true;
    effect('warning');
  }
  if(r.z<h.z || oldZ>=h.z) return;
  const part=clamp((h.z-oldZ)/Math.max(1e-6,r.z-oldZ),0,1);
  const x=oldX+(r.x-oldX)*part;
  const wave=o.journey && h.kind==='powder'?snowLine(o,h,x,part):null;
  if(wave)o.journey!.snow=wave;
  state.next++;
  state.warned=false;
  state.lastAt=r.time;
  if(state.protected){
    state.protected=false;
    state.blocks++;
    state.chain=0;
    state.last='shield';
    return;
  }
  if(wave==='sprint' || inPass(h,x)){
    state.dodges++;
    state.chain++;
    state.bestChain=Math.max(state.bestChain,state.chain);
    state.last='dodge';
    r.boost=Math.max(r.boost,.38+.14*Math.min(3,state.chain));
    effect('dodge');
    return;
  }
  state.last='hit';
  state.hits++;
  state.chain=0;
  o.damageAt=r.time;
  o.integrity=Math.max(0,o.integrity-h.damage);
  r.skid=1.1;
  r.speed=o.integrity>0?Math.max(23,r.speed-12):0;
  effect('miss');
}
