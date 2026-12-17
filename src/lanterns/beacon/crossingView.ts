import * as T from 'three';
import { Craft } from '../craft';
import { clamp, ease } from '../course';
import type { Order } from '../order';
import type { Light } from './light';
import type { Models } from './models';
import { mill, type Route } from './profile';
import { crossing as site, crossingSurface, frozenLine, grade, pathX, snow } from './surface';
import { timber, timberMaterial } from './timber';
import type { MillTarget } from './mechanisms';

export type Pins=Record<MillTarget,{x:number;y:number}>;

// The torn bridge ends are solid all the time. The middle span consists
// of bound tree trunks resting in the same sockets tested in stepPassage.
function bridge(p:Route,fixed:Craft,bundle:Craft){
  const {timberX:x,timberHalf:w,gapStart,gapEnd}=site;
  const at=(z:number)=>pathX(p,z,x);
  const deck=(z:number)=>crossingSurface(p,z,x,'logs');
  for(const near of [true,false]){
    const edge=near?gapStart:gapEnd, sign=near?-1:1;
    for(let i=0;i<10;i++){
      const z=edge+sign*(i+.5)*.9;
      // Sample all four corners where the snowy bank meets the first
      // planks. Rectangular horizontal steps left daylight under the sled.
      const board=new T.BoxGeometry(2*w,.34,.89);
      const pos=board.attributes.position;
      for(let j=0;j<pos.count;j++) {
        const dx=x+pos.getX(j),mark=z+pos.getZ(j);
        const h=crossingSurface(p,mark,dx,'logs');
        pos.setXYZ(j,pathX(p,mark,dx),h+pos.getY(j)-.17,mark);
      }
      board.computeVertexNormals();
      fixed.add(board,i%2?0xa6663c:0x81452c,0,0,0);
    }
    for(const side of [-1,1]){
      const z=edge+sign*.8;
      fixed.box(0x653622,at(z)+w*side,deck(z)-.84,z,.48,4.6,.6);
      fixed.box(0xd44429,at(z)+w*side,deck(z)+1.16,z,.52,.56,.63);
      fixed.box(0xffe6c6,at(z)+w*side,deck(z)+1.53,z,.67,.23,.78);
      fixed.box(0x5e3421,at(z)+w*side,deck(z)+.74,z+sign*.49,.3,.35,3.8,.34*side,sign*.15);
    }
    fixed.box(0x4c2b21,at(edge),deck(edge)-.86,edge,2*w+.8,.65,1.3);
  }
  for(const z of [gapStart+4,gapEnd-4]){
    fixed.box(0x502e29,at(z)-12,deck(z)+3,z,1.12,19,1.1);
    fixed.box(0x783c21,at(z)-7,deck(z)+12,z,12.3,.81,1.15);
    fixed.box(0xe4f7ff,at(z)-7,deck(z)+12.55,z,12.8,.32,1.33);
    fixed.box(0x8c4c2e,at(z)-9.8,deck(z)+9.4,z,7,.65,.7,.76);
  }
  // Three sections follow the bend. All move together in a single draw.
  const span=(gapEnd-gapStart)/3;
  for(let i=0;i<3;i++){
    const a=gapStart+i*span,b=a+span,dx=at(b)-at(a),dy=deck(b)-deck(a);
    const length=Math.hypot(span,dx,dy);
    for(let j=0;j<6;j++){
      const trunk=new T.CylinderGeometry(.423,.425,length+.18,7).rotateX(Math.PI/2);
      bundle.add(trunk,j%2?0x995227:0xc07b40,(at(a)+at(b))*.5+(j-2.5)*.818,
        (deck(a)+deck(b))*.5-.4,(a+b)*.5,0,Math.atan2(dx,span),Math.asin(-dy/length));
    }
    for(const z of [a+4,b-4]){
      bundle.box(0x48342b,at(z),deck(z)-.39,z,w*2+.1,.87,.23);
      bundle.box(0xf5b953,at(z),deck(z)+.04,z,w*2,.05,.18,0,0,true);
    }
  }
}

function takeoff(p:Route,b:Craft){
  // The packed side path ends in a pair of striped stakes. Matching
  // pennants on the landing make the desired angle legible in flight.
  for(const near of [true,false]){
    const x=near?site.rampX:site.landingX;
    const w=near?site.rampHalf:site.landingHalf;
    const z=near?mill.start-.15:mill.lip+.8;
    const y=near?crossingSurface(p,z,x,'snow'):snow(p,z,x);
    for(const side of [-1,1]) {
      const px=pathX(p,z,x+side*w);
      b.box(0x64371d,px,y-.75,z,.26,6.1,.25);
      b.box(0x066c85,px,y+1.9,z,.32,1.35,.32);
      for(const h of [1.32,1.86,2.4])b.box(0xbbfffb,px,y+h,z,.35,.17,.35);
      b.box(0xffc460,px+side*.82,y+2.25,z,1.57,.79,.095,.15*side,.08,true);
    }
  }
  // A trampled strip of harder snow reads as the runway behind the far
  // pennants: others have landed here before. A second pair of pennants
  // deeper into the shelf draws the corridor direction in the air.
  for(const z of [mill.lip+8.6]){
    const y=snow(p,z,site.landingX);
    for(const side of [-1,1]){
      const px=pathX(p,z,site.landingX+side*site.landingHalf);
      b.box(0x64371d,px,y-.75,z,.24,5.2,.23);
      b.box(0x066c85,px,y+1.62,z,.3,1.15,.3);
      for(const h of [1.1,1.55])b.box(0xbbfffb,px,y+h,z,.32,.16,.32);
      b.box(0xffc460,px+side*.72,y+1.92,z,1.38,.68,.09,.15*side,.08,true);
    }
  }
  for(let z=site.rampStart;z<mill.start;z+=2) {
    for(const s of [-1,1]){
      const x=site.rampX+s*.98;
      const y=crossingSurface(p,z+1,x,'snow');
      const dx=pathX(p,z+2,x)-pathX(p,z,x);
      const dy=crossingSurface(p,z+2,x,'snow')-crossingSurface(p,z,x,'snow');
      b.add(new T.BoxGeometry(.21,.14,Math.hypot(2,dx,dy)+.08),0x0f8192,
        pathX(p,z+1,x),y+.055,z+1,0,Math.atan2(dx,2),-Math.atan2(dy,Math.hypot(dx,2)),true);
    }
    // Exposed timber backing on the side facing the broken bridge.
    const side=site.rampX+site.rampHalf;
    const top=crossingSurface(p,z+1,side,'snow');
    const support=top-snow(p,z+1,side);
    if(support>.32){
      b.box(0x714026,pathX(p,z+1,side+.13),top-support*.5-.4,z+1,.33,support+.32,2.1);
      b.box(0x452a24,pathX(p,z+1,side+.36),top-support*.5-.34,z+1,.26,support+.32,.37);
    }
  }
  // Packed landing strip conforming to the shelf. Its edges darken where
  // runners have gouged the snow, so the corridor is visible at speed.
  for(const piece of [
    {x:site.landingX,w:site.landingHalf*2-.5,c:0xcfe6f2,e:0},
    {x:site.landingX-site.landingHalf+.34,w:.3,c:0x9db9ca,e:0},
    {x:site.landingX+site.landingHalf-.34,w:.3,c:0x9db9ca,e:0},
  ]){
    const rows=12,strip=new T.PlaneGeometry(piece.w,16,1,rows).rotateX(-Math.PI/2);
    const pos=strip.attributes.position;
    for(let j=0;j<pos.count;j++){
      const zl=mill.lip+1+pos.getZ(j)+8;
      const xl=piece.x+pos.getX(j);
      pos.setXYZ(j,pathX(p,zl,xl),snow(p,zl,xl)+.045,zl);
    }
    strip.computeVertexNormals();
    b.add(strip,piece.c,0,0,0);
  }
}
export function crossingView(scene:T.Scene,sled:T.Group,p:Route,models:Models,light:Light,pins?:Pins){
  const group=new T.Group();
  scene.add(group);
  const wood=timberMaterial(light);
  const fixed=new Craft(),bundle=new Craft(),arm=new Craft();
  bridge(p,fixed,bundle);
  takeoff(p,fixed);
  const {leverZ:lz,drumZ:wz}=site;
  const lx=pathX(p,lz,site.leverX),ly=grade(p,lz);
  const wx=pathX(p,wz,site.drumX),wy=grade(p,wz);
  const drive=models.place(group,'winch',wx,wy+3.1,wz,5.6,Math.PI-.41);
  fixed.box(0x653920,wx,wy-.28,wz,5.6,3.8,3.9);
  fixed.box(0x784226,wx,wy+1.53,wz,6.1,.38,4.2);
  fixed.box(0x39211a,wx+1.48,wy+.48,wz-2.02,1.85,1.78,.52);
  const socket=new T.Mesh(new T.TorusGeometry(.61,.14,5,14),new T.MeshBasicMaterial({color:0xaa7753}));
  socket.position.set(wx+1.48,wy+.48,wz-2.36);
  group.add(socket);
  fixed.box(0x492a22,lx,ly+.52,lz,1.3,5.93,1.28);
  fixed.box(0xffbf51,lx,ly+2.63,lz,1.52,1,1.53);
  fixed.box(0x783c23,lx+1.83,ly+1.5,lz-.82,5.7,.3,4.8);
  // A low catwalk for the fox between the bank and the gate.
  for(let z=mill.start;z<lz;z+=3) {
    const x=pathX(p,z+1.5,site.leverX+1.55);
    fixed.box(0x79502f,x,grade(p,z+1.5)+.74,z+1.5,1.86,.42,3.4,0,.37);
    fixed.box(0x462e20,x,grade(p,z+1.5)-.38,z+1.5,.4,2.4,.42);
  }
  arm.box(0xc23219,0,1.58,0,.52,3.72,.49);
  arm.box(0x341e1c,0,0,0,1.15,.84,.83);
  arm.add(new T.TorusGeometry(.91,.215,6,16),0xffb335,0,4.1,0,0,0,0,true);
  const lever=arm.mesh(),logs=timber(bundle,wood);
  lever.position.set(lx,ly+2.94,lz-.87);
  lever.rotation.order='YXZ';
  lever.rotation.y=.35;
  group.add(timber(fixed,wood),lever,logs);
  const lines=new T.InstancedMesh(new T.CylinderGeometry(.085,.085,1,5,1,true).rotateX(Math.PI*.5),
    new T.MeshBasicMaterial({color:0x5d3525}),4);
  lines.frustumCulled=false;
  group.add(lines);
  const cord=new T.Mesh(new T.CylinderGeometry(.085,.11,1,6,1,true).rotateX(Math.PI*.5),
    new T.MeshBasicMaterial({color:0xffc241}));
  group.add(cord);
  const a=new T.Vector3(),b=new T.Vector3(),link=new T.Object3D();
  const anchors={
    lever:new T.Vector3(),
    winch:new T.Vector3(wx,wy+3.2,wz-1.42),
    water:new T.Vector3(pathX(p,mill.start+8,frozenLine(mill.start+8)),grade(p,mill.start+8),mill.start+8),
  };
  let drum:T.Object3D|undefined;
  return (o:Order,camera:T.Camera)=>{
    const c=o.crossing!;
    const z=o.race.z;
    group.visible=z>mill.start-148 && z<mill.lip+23;
    if(!group.visible)return;
    const drop=ease(0,1,c.winch);
    socket.material.color.setHex(c.powered?0x7dffff:0xaa7753);
    lever.rotation.z=.12-1.69*c.gate;
    lever.localToWorld(anchors.lever.set(0,3.3,0));
    // The hoist first carries the suspended bundle over the gap, then
    // pays out the cable. The collision activates only at the bottom.
    logs.position.set(-9.8*(1-ease(0,.71,drop)),6.5*(1-ease(.28,1,drop)),0);
    drum??=drive.getObjectByName('drum');
    if(drum)drum.rotation.x=c.winch*19;
    let count=0;
    if(!c.supported)for(const mark of [site.gapStart+4,site.gapEnd-4]){
      const x=pathX(p,mark,site.timberX);
      const y=crossingSurface(p,mark,site.timberX,'logs');
      for(const side of [-1,1]){
        a.set(x-1+logs.position.x,y+11.72,mark);
        b.set(x+site.timberHalf*side,y-.32,mark).add(logs.position);
        link.position.lerpVectors(a,b,.5);
        link.lookAt(b);
        link.scale.z=a.distanceTo(b);
        link.updateMatrix();
        lines.setMatrixAt(count++,link.matrix);
      }
    }
    lines.visible=!c.supported;
    if(lines.visible)lines.instanceMatrix.needsUpdate=true;
    cord.visible=!!c.hook;
    if(c.hook){
      sled.localToWorld(a.set(c.hook==='winch'?-.44:.44,.94,-.87));
      b.copy(anchors[c.hook]);
      cord.position.lerpVectors(a,b,.5);
      cord.lookAt(b);
      cord.scale.z=a.distanceTo(b);
      cord.material.color.setHex(c.tension>.88?0xffdc7d:0xc57931);
    }
    if(!pins || !c.brake)return;
    camera.updateMatrixWorld();
    for(const key of ['lever','water','winch'] as const){
      a.copy(anchors[key]);
      // Shift the label to the pivot as the fox reaches the handle.
      // The actual cable stays attached to the end of the lever.
      if(key==='lever' && c.foxTravel>0)a.lerp(lever.getWorldPosition(b),ease(.5,.95,c.foxTravel));
      a.project(camera);
      pins[key].x=clamp((1+a.x)*50,3,97);
      pins[key].y=clamp((1-a.y)*50,8,90);
    }
  };
}
