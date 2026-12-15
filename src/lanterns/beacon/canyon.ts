import * as T from 'three';
import { Craft } from '../craft';
import type { Light } from './light';
import { timber, timberMaterial } from './timber';
import type { Order } from '../order';
import { barrier } from './barrier';
import type { Models } from './models';
import type { Route } from './profile';
import { pathX, surface } from './surface';

export function canyon(scene:T.Scene,p:Route,models:Models,light:Light) {
  const span=new T.Group();
  scene.add(span);
  const {deck,merge,arch:entry}=p.fork;
  const wood=timberMaterial(light);
  const x=pathX(p,entry,-6.5,true),y=surface(p,entry,-6.5,true);
  const gate=new T.Group();
  span.add(gate);
  models.place(gate,'arch',x-1.6,y+9.85,entry,25);
  const arch=barrier(gate,x,y,entry-1,8.7,light);
  const parts:T.Mesh[]=[];
  for(let z=deck;z<merge;z+=76){
    const frame=new Craft();
    for(let at=z;at<Math.min(z+76,merge);at+=9.5){
      const base=pathX(p,at,-6.5,true),height=surface(p,at,-6.5,true);
      frame.box(0x593226,base,height-.72,at,9.8,.86,1);
      const end=Math.min(at+9.5,merge);
      const dx=pathX(p,end,-6.5,true)-base,dy=surface(p,end,-6.5,true)-height;
      for(const s of [-1,1]){
        const post=base+4.35*s;
        frame.box(0x61311f,post,height-24,at,.72,52,.83);
        frame.box(0xce3b22,post,height+1.52,at,.79,.64,.87);
        frame.box(0xffce62,post,height+1.68,at-.48,.47,.29,.12,0,0,true);
        const braceDy=dy+(Math.round((at-deck)/9.5)%2?-9:9);
        frame.add(new T.BoxGeometry(.61,.71,Math.hypot(dx,braceDy,end-at)+.24),0x935835,
          post+dx*.5,height+dy*.5-6.15,(at+end)/2,0,Math.atan2(dx,end-at),Math.atan2(-braceDy,Math.hypot(dx,end-at)));
        frame.box(0xfafaff,post,height+2.17,at,.84,.42,.88);
        frame.add(new T.BoxGeometry(.21,.22,Math.hypot(dx,dy,end-at)+.24),0x935835,
          post+dx*.5,height+dy*.5+1.32,(at+end)/2,0,Math.atan2(dx,end-at),Math.atan2(-dy,Math.hypot(dx,end-at)));
      }
    }
    const part=timber(frame,wood);
    span.add(part);
    parts.push(part);
  }
  return (o:Order,reduced:boolean)=>{
    const r=o.race;
    span.visible=r.z>deck-246 && r.z<merge+18;
    if(!span.visible) return;
    gate.visible=r.z<entry+25;
    arch(o.arch,r.time-o.brokeAt,reduced);
    parts.forEach((s,i)=>s.visible=r.z>deck+76*i-210 && r.z<deck+76*(i+1)+18);
  };
}
