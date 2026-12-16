import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import type { Route } from './profile';
import type { Light } from './light';
import { grade, axis, pathX } from './surface';
import { timber, timberMaterial } from './timber';
import { halo } from './glow';
import type { Models } from './models';

function lamp(b:Craft,x:number,y:number,z:number){
  b.add(new T.CylinderGeometry(.71,.64,1.53,9),0xffbd36,x,y,z,0,0,0,true);
  b.add(new T.CylinderGeometry(.56,.85,.39,9),0x642e1c,x,y+.94,z);
  b.add(new T.CylinderGeometry(.47,.67,.23,9),0xf0f6ff,x,y+1.23,z);
  b.add(new T.CylinderGeometry(.72,.53,.35,9),0x792715,x,y-.92,z);
  for(const s of [-1,1]) b.box(0x743712,x+s*.55,y,z-.32,.089,1.62,.12);
}

// Each bracket is a physical row of lamps. A narrow pennant marks the
// centre without placing a post on the route through the snow.
export function signalView(scene:T.Scene,p:Route,light:Light,models:Models) {
  const wood=timberMaterial(light);
  const gates=p.signals.map(({left,right,z})=>{
    const gate=new T.Group();
    gate.position.set(axis(p,z),grade(p,z),z);
    const b=new Craft();
    for(const side of [-1,1]){
      const x=side*11.75;
      b.box(0x6a3821,x,4,0,.81,12.8,.85);
      b.box(0xfafcff,x,10.64,0,1.06,.53,1.12);
      b.box(0x894026,x-side*1.63,7.36,0,5.25,.62,.48,-side*.75);
      for(let j=0;j<3;j++) b.box(j===1?0xf9cd7e:0xab2417,x,3+j*.56,0,.91,.56,.94);
      const n=side>0?left:right;
      for(let i=0;i<n;i++){
        const dx=side*5.48+2.55*(i-(n-1)/2);
        b.box(0x2b221d,dx,8.52,0,.12,1.51,.12);
        lamp(b,dx,6.53,0);
        halo(gate,dx,6.53,-.85,3.75,0xffab2f).material.opacity=.49;
      }
    }
    b.box(0x653625,0,9.43,0,26.8,.96,1.15);
    b.box(0xe9f8ff,0,10.06,0,27.1,.38,1.34);
    b.box(0x82170f,0,7.03,0,1.15,4.73,.27);
    b.box(0xfbe1a6,0,6.55,-.16,.71,.71,.07,Math.PI*.25);
    gate.add(timber(b,wood));
    scene.add(gate);
    return gate;
  });
  const harbour=new T.Group();
  scene.add(harbour);
  const buoys=Array.from({length:3},(_,i)=>{
    const z=p.quay.pier-33-10*i;
    const x=pathX(p,z,-15.7-2.1*i);
    const y=grade(p,p.quay.foot)-1.2;
    const buoy=models.place(harbour,'buoy',x,y+1.72,z,5.24,i*1.3);
    const bulb=new T.Mesh(new T.SphereGeometry(.081,8,6),new T.MeshBasicMaterial({color:0xffe595}));
    bulb.position.set(-.016,.402,0);
    halo(bulb,0,0,0,.98,0xffac37).material.opacity=.49;
    buoy.add(bulb);
    return {buoy,bulb,y};
  });
  return (o:Order,reduced:boolean)=>{
    const {z}=o.race;
    gates.forEach((g,i)=>g.visible=z>p.signals[i].z-204 && z<p.signals[i].z+15);
    harbour.visible=z>p.quay.pier-173 && z<p.quay.pier-12;
    if(harbour.visible) buoys.forEach(({bulb,buoy,y},i)=>{
      bulb.visible=!p.signals.length || !!(o.signals.lights&(1<<i));
      const sway=reduced?0:Math.sin(o.race.time*2.35+i*1.8);
      buoy.position.y=y+1.72+sway*.17;
      buoy.rotation.z=sway*.065;
    });
  };
}
