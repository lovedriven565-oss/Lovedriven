import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { windowLights } from './glow';
import type { Light } from './light';
import { timber, timberMaterial } from './timber';
import type { Route } from './profile';
import { beaconRestored } from './restoration';
import { axis, grade, pathX, snow } from './surface';

function lampString(batch:Craft,p:Route,z:number,glow:[number,number,number,number,number][]) {
  const base=grade(p,z)+9.35;
  const width=12.2;
  // Warm bulbs are woven into the bunting that already spans the track.
  // No new poles or black wires compete with the courier's sightline.
  for(let i=1;i<8;i++){
    const x=axis(p,z)-width+i*width*2/8;
    const sag=1.12*(1-((i/8)*2-1)**2);
    const y=base-sag;
    batch.add(new T.CylinderGeometry(.11,.16,.34,6),0xffb43f,x,y-.25,z,0,0,0,true);
    batch.box(0x4a2c1c,x,y-.06,z,.045,.2,.045);
    glow.push([x,y-.25,z-.08,2.05,.34]);
  }
}

// Permanent signs that the first delivery mattered. They are small batched
// pieces rather than a new scene: two calls when visible, none before repair.
export function restorationView(scene:T.Scene,p:Route,light:Light) {
  const group=new T.Group();
  group.visible=false;
  scene.add(group);
  const batch=new Craft();
  const glow:[number,number,number,number,number][]=[];
  for(const mark of [3690,3780]) lampString(batch,p,p.at(mark),glow);

  const z=p.at(3865);
  const x=pathX(p,z,-13.2);
  const y=snow(p,z,-13.2)+.04;
  // A repaired fish-and-tea stall beside the last houses: counter, uprights,
  // slatted striped awning and crates that were absent before the first delivery.
  batch.box(0x8a512e,x,y+1.13,z,4.3,.55,1.65);
  batch.box(0xdfeeff,x,y+1.52,z-.78,4.45,.22,.2);
  batch.box(0xb96332,x,y+1.06,z-.91,4.18,.82,.12);
  for(const sx of [-1.75,1.75]) for(const sz of [-.62,.62]) {
    batch.box(0x59321f,x+sx,y+2.65,z+sz,.28,5.3,.28);
  }
  for(let i=0;i<5;i++){
    batch.box(i%2?0xf05a38:0xffe7ad,x-1.78+i*.89,y+5.12,z,1.01,.3,2.24,(i-2)*.018);
    batch.box(i%2?0xd84a2c:0xffd99a,x-1.78+i*.89,y+4.68,z-1.12,1.01,.68,.13);
  }
  batch.box(0x7e4b2c,x-2.65,y+.58,z+1.04,1.12,1.15,1.12);
  batch.box(0x9a6338,x-2.55,y+1.55,z+.94,.86,.72,.86,0,.28);
  batch.box(0x5c7489,x+2.62,y+.49,z+.97,1.05,.98,1.05,0,-.2);
  batch.add(new T.CylinderGeometry(.24,.3,.74,7),0xffb43f,x,y+2.05,z-.72,0,0,0,true);
  batch.box(0x332016,x,y+2.55,z-.72,.09,.58,.09);
  glow.push([x,y+2.06,z-.83,3.2,.42]);

  group.add(timber(batch,timberMaterial(light)));
  windowLights(group,glow);
  return (o:Order)=>{
    const z=o.race.z;
    group.visible=beaconRestored() && z>p.quay.crest-190 && z<p.end+18;
  };
}
