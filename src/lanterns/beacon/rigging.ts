import * as T from 'three';
import { Craft } from '../craft';
import { ease } from '../course';
import type { Order } from '../order';
import { halo } from './glow';
import type { Models } from './models';
import { pathX, snow } from './surface';
import type { Route } from './profile';
import { canCast } from './swing';
import { anchor } from './tether';

export function rigging(scene:T.Scene,sled:T.Group,p:Route,models:Models) {
  const anchors=(['pine','ring'] as const).map(hook=>{
    const loc=anchor(p,hook), {z,x}=loc;
    const tree=hook==='pine';
    const group=new T.Group();
    scene.add(group);
    const y=snow(p,z,tree?10:x);
    group.position.set(pathX(p,z,x),y,z);
    const frame=new Craft();
    if(tree){
      // The trunk sits outside the playable shoulder. Match the metal eye
      // on the supplied pine to the rope end.
      models.place(group,'pine',1.42,12.56,2.08,25.3,Math.PI+.54);
    } else {
      for(const s of [-1,1]){
        frame.box(0x482623,12.5*s+6.5,5,0,.94,20,1.3);
        frame.box(0xa63722,12.5*s+6.5,12.6,0,1.01,2.7,1.4);
        frame.box(0xe4f6ff,12.5*s+6.5,15,0,1.35,.8,1.66);
        frame.box(0x84472b,9.1*s+6.5,11,0,8,.61,.8,-s*.72);
      }
      frame.box(0x713925,6.5,14,0,27,1.14,1.38);
      frame.box(0xdeedff,6.5,14.73,0,27,.56,1.56);
      frame.box(0x442f30,0,13,0,.38,1.84,.42);
      group.add(frame.mesh());
    }
    const ring=new T.Mesh(new T.TorusGeometry(tree?.783:1.75,tree?.168:.28,7,24),
      new T.MeshStandardMaterial({color:0xffae26,emissive:0xfd6414,metalness:.28,roughness:.36}));
    ring.position.set(0,loc.y,0);
    if(tree) ring.rotation.y=.54;
    group.add(ring);
    const glow=halo(group,0,loc.y,-.32,5.2);
    const end=group.position.clone().add(ring.position);
    if(!tree) end.y-=1.68;
    return {group,ring,glow,end,y:loc.y};
  });
  const line=new T.Mesh(new T.CylinderGeometry(.062,.066,1,7,1,true).rotateX(Math.PI*.5),
    new T.MeshStandardMaterial({color:0xffd98f,emissive:0x9a5515}));
  scene.add(line);
  const from=new T.Vector3();
  return (o:Order,reduced:boolean)=>{
    const r=o.race;
    const ready=canCast(o);
    const active=anchors[r.z<p.pine+30?0:1];
    for(const a of anchors){
      a.group.visible=r.z>a.end.z-181 && r.z<a.end.z+24;
      const latched=o.rope && a===active;
      if(a===anchors[1]){
        // The released eye folds up against the crossbeam. Otherwise the
        // chase camera passes through its bottom edge just after launch.
        const swing=1.52*ease(p.fork.lip+(o.journey?6:0),p.fork.lip+12,r.z);
        a.ring.rotation.x=swing;
        a.ring.position.set(0,a.y+1.75*(1-Math.cos(swing)),-1.75*Math.sin(swing));
        a.glow.visible=r.z<p.fork.lip+3;
      }
      a.ring.material.emissive.setHex(ready?0x79ffff:latched && !o.journey?0x2fe3ff:0xf4610a);
      a.glow.material.color.setHex(ready || (latched && !o.journey)?0x6fffff:0xffa525);
      a.glow.material.opacity=ready?.66:latched?.25:reduced?.17:.17+.045*Math.cos(r.time*5);
    }
    line.material.emissive.setHex(ready?0x31fff2:0x9a5515);
    line.visible=o.rope;
    if(o.rope){
      from.set(active===anchors[0]?.51:-.51,.91,-.76);
      sled.localToWorld(from);
      line.position.lerpVectors(from,active.end,.5);
      line.scale.z=from.distanceTo(active.end);
      line.lookAt(active.end);
    }
  };
}
