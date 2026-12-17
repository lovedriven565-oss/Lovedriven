import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { canGrip, fits, gap, landingX } from './crane';
import type { Light } from './light';
import type { Route } from './profile';
import { pathX, surface } from './surface';
import { timber, timberMaterial } from './timber';

// Bake the bridge against the actual road profile. Its runners and its
// supports share the end points of the two cut edges of the upper road.
function logDeck(p:Route) {
  const b=new Craft();
  const {gate}=p.yard;
  const near=gate-gap.halfLength, far=gate+gap.halfLength;
  const length=gap.halfLength*2;
  for(let i=-5;i<=5;i++){
    const dx=gap.x+i*.94;
    const trunk=new T.CylinderGeometry(.49,.49,length+.42,8,4).rotateX(Math.PI/2);
    const points=trunk.getAttribute('position');
    for(let j=0;j<points.count;j++) {
      const z=gate+points.getZ(j);
      points.setXYZ(j,pathX(p,z,dx)+points.getX(j),
        surface(p,z,dx,false,true)+points.getY(j)-.4,z);
    }
    trunk.computeVertexNormals();
    b.add(trunk,i%2?0xa35a2c:0xc78242,0,0,0);
  }
  for(const z of [near+1.6,far-1.6]) {
    const x=pathX(p,z,gap.x),y=surface(p,z,gap.x,false,true);
    b.box(0x513122,x,y-.92,z,10.65,.36,.66);
    for(const side of [-1,1]){
      b.box(0xe06924,x+4.8*side,y+.32,z,.61,.8,.68,0,0,true);
      b.box(0xffecc4,x+4.8*side,y+.8,z,.68,.22,.71);
    }
  }
  return b;
}

export function craneView(parent:T.Group,fixed:Craft,p:Route,light:Light) {
  const {gate}=p.yard;
  const x=pathX(p,gate,gap.x),y=surface(p,gate,gap.x,false,true);
  const wood=timberMaterial(light);
  const load=timber(logDeck(p),wood);
  const rig=new Craft();
  const marks=new Craft();
  for(const side of [-1,1]){
    const seat=gate+side*gap.halfLength;
    const sx=pathX(p,seat,gap.x),sy=surface(p,seat,gap.x,false,true);
    fixed.box(0x502e20,sx,sy-1.06,seat,11.3,.97,1.3);
    fixed.box(0xeaa02d,sx,sy-.39,seat,10.7,.32,.49,0,0,true);
    for(const edge of [-1,1]){
      fixed.box(0x704126,sx+edge*5,sy-3.63,seat,.77,7.65,.83);
      fixed.box(0xf89721,sx+edge*5,sy+.3,seat,.82,.6,.87,0,0,true);
      fixed.box(0xdfffff,sx+edge*5,sy+.79,seat,.9,.42,.89);
    }
    // The crane straddles both roads. Uprights stay outside the sled lanes.
    const gx=pathX(p,gate,side*12.3);
    fixed.box(0x59311b,gx,y+4.1,gate,1.2,18.3,1.5);
    fixed.box(0xba391f,gx,y+10.3,gate,1.31,2.4,1.56);
    fixed.box(0xffda73,gx,y+11.44,gate,1.36,.74,1.63,0,0,true);
    fixed.box(0x68351b,gx-side*1.63,y+11.21,gate,.76,5.55,.93,side*.73);
    const z=seat-side*1.6;
    for(const edge of [-1,1]){
      const ax=pathX(p,z,gap.x)+edge*4.8;
      const ay=surface(p,z,gap.x,false,true)+.52;
      // Endpoints are the actual suspension lugs and wheel carriage.
      const end=new T.Vector3(x+edge*1.24,y+12.05,gate-side*.35);
      const start=new T.Vector3(ax,ay+gap.height,z);
      const d=end.clone().sub(start),mid=start.lerp(end,.5);
      rig.add(new T.CylinderGeometry(.073,.073,d.length(),5,1,true).rotateX(Math.PI/2),
        0x39211b,mid.x,mid.y,mid.z,0,Math.atan2(d.x,d.z),-Math.atan2(d.y,Math.hypot(d.x,d.z)));
    }
    marks.box(0xffffff,sx,sy+.29,seat-side*.25,3.55,.27,.54,0,0,true);
    marks.box(0xffffff,x+side*1.57,y+12.3,gate-.94,.49,.59,.63,0,0,true);
  }
  fixed.box(0x553423,x+4.5,y+13,gate,28.8,1.2,1.65);
  fixed.box(0xfff5e1,x+4.5,y+13.74,gate,29,.37,1.74);
  fixed.box(0x281e19,x+4.5,y+12.7,gate-.86,28.8,.22,.1);
  rig.box(0xac321c,x,y+12.34,gate,3.02,1.28,2.3);
  rig.box(0x44332f,x,y+11.74,gate,2.62,.39,1.8);
  for(const dx of [-.9,.9]){
    rig.add(new T.CylinderGeometry(.54,.54,.42,8),0x241d1c,x+dx,y+12.88,gate-1.09,0,0,Math.PI/2);
    rig.add(new T.CylinderGeometry(.25,.25,.5,8),0xf9aa3c,x+dx,y+12.88,gate-1.14,0,0,Math.PI/2,true);
  }
  // A pair of moving chevrons casts the two feet of the load onto the
  // receiving beam. Aiming accounts for drift during the free fall.
  const sight=new Craft();
  const edge=gate-gap.halfLength;
  const edgeY=surface(p,edge,gap.x,false,true);
  for(const sign of [-1,1]){
    sight.box(0xffffff,sign*.59,.54,0,1.52,.23,.36,sign*.64);
    sight.box(0xffffff,sign*.59,.92,0,1.52,.23,.36,sign*.64);
  }
  const pointer=sight.mesh();
  const carriage=timber(rig,wood);
  const lights=marks.mesh();
  const line=new T.Mesh(new T.CylinderGeometry(.054,.054,1,6,1,true).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:0xffbb4e}));
  const from=new T.Vector3(),to=new T.Vector3();
  parent.add(load,carriage,lights,line,pointer);
  return (o:Order)=>{
    const c=o.journey!.crane;
    const mounted=canGrip(c);
    const missed=c.load==='miss';
    carriage.visible=mounted;
    carriage.position.x=c.x;
    load.visible=!missed || c.elapsed<.56;
    load.position.set(c.x,missed?-12*c.elapsed*c.elapsed:c.height,0);
    lights.visible=o.race.z<gate+3;
    const aligned=fits(landingX(c));
    lights.material.color.setHex(c.load==='placed' || (mounted && aligned)?0x63ffe1:0xffad43);
    pointer.visible=c.gripping;
    if(pointer.visible){
      pointer.position.set(pathX(p,edge,gap.x)+landingX(c),edgeY+.37,edge-.5);
      pointer.material.color.setHex(aligned && c.tension===1?0x63ffe1:0xffad43);
    }
    line.visible=c.gripping;
    if(line.visible){
      const r=o.race;
      from.set(pathX(p,r.z,r.x),surface(p,r.z,r.x)+.73,r.z+1);
      to.set(x+c.x,y+12.15,gate-1.16);
      line.position.lerpVectors(from,to,.5);
      line.scale.z=from.distanceTo(to);
      line.lookAt(to);
      line.material.color.setHex(aligned && c.tension===1?0x73fff0:0xffb544);
    }
  };
}
