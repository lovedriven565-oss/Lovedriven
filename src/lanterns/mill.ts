import { Craft } from './craft';
import * as T from 'three';
import type { Models } from './beacon/models';
import { windowLights } from './beacon/glow';
import { mill, type Route } from './beacon/profile';
import { crossing, grade, pathX } from './beacon/surface';
import type { Order } from './order';
import { millState } from './beacon/mechanisms';

// Water in the authored chute follows its local floor. The sheet clears
// the lip on a ballistic path. Closing the sluice drains it from the back.
function millRun(flume:T.Group) {
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let i=0;i<=26;i++){
    const u=i/18;
    const spill=Math.max(0,u-1);
    for(const side of [-1,1]){
      positions.push(side*(.079+spill*.047),.146-.016*u-1.11*spill*spill,-.43+.925*u);
      uv.push(side,u);
    }
    if(i>0){
      const a=i*2;
      indices.push(a-2,a-1,a,a,a-1,a+1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  const water=new T.Mesh(g,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time:{value:0},closed:{value:0}},
    vertexShader:`
      varying vec2 st;
      uniform float time;
      void main(){
        vec3 p=position;
        st=uv;
        p.y+=.004*sin(uv.y*46.-time*9.+uv.x*2.7);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float time,closed;
      void main(){
        if(st.y<closed*1.52)discard;
        float ripple=sin(st.x*11.+st.y*37.-time*6.4)*sin(st.x*6.-st.y*17.+time*3.);
        float edges=smoothstep(.72,.93,abs(st.x));
        float foam=clamp(.17+edges*.48+smoothstep(.98,1.31,st.y)*.45+.32*ripple,0.,1.);
        gl_FragColor=vec4(mix(vec3(.026,.18,.26),vec3(.87,.97,1.),foam),1.);
        #include <colorspace_fragment>
      }`
  }));
  flume.add(water);
  return (time:number,closed:number)=>{
    water.visible=closed<1 && flume.children.length>1;
    water.material.uniforms.time.value=time;
    water.material.uniforms.closed.value=closed;
  };
}

export function waterMill(scene:T.Scene,p:Route,models:Models,adventure=false) {
  const group=new T.Group();
  scene.add(group);
  const z=mill.wheel, y=grade(p,z);
  const scale=34, yaw=2.53;
  const house=models.place(group,'mill',0,0,0,scale,yaw);
  models.materials.get('mill')!.uniforms.streamLevel.value=y;
  const wheel=house.getObjectByName('wheel')!;
  // Position by axle so a change of yaw keeps the blades in the current.
  const axle=new T.Vector3(pathX(p,z,22.3),y+scale*.17,z);
  house.position.copy(axle).sub(wheel.position.clone().multiplyScalar(scale).applyQuaternion(house.quaternion));
  const windows:[number,number,number,number,number][]=[];
  for (const [x,v,w] of [[-.19,.052,.283],[.035,.052,.283],[.082,-.28,.261],[.22,.175,-.048]]) {
    const point=house.localToWorld(new T.Vector3(x,v,w));
    windows.push([point.x,point.y,point.z,.172*scale,.34]);
  }
  windows.push([axle.x-2,axle.y+4,axle.z-3,16,.065]);
  windowLights(group,windows);
  if(!adventure)for(const [offset,x,s] of [[-32,16.9,6.1],[15,15.4,7.9]]) {
    models.place(group,'rocks',pathX(p,z+offset,x),grade(p,z+offset)+s*.125,z+offset,s,offset*.13);
  }
  const markers=new Craft();
  // The headrace and its steel guides remain outside the playable edge.
  const gateZ=adventure?crossing.leverZ+3:z-4, gateY=grade(p,gateZ), gateX=pathX(p,gateZ,14.55);
  const door=models.place(group,'sluice',gateX,gateY+4.1,gateZ,4.92,Math.PI+.32);
  const winch=adventure?null:models.place(group,'winch',gateX-.38,gateY+8.14,gateZ-.16,3.6,Math.PI+.32);
  const flume=models.place(group,'chute',gateX+1.52,gateY+.78,gateZ-7.22,15.2,Math.PI-.21);
  flume.rotation.x=-.082;
  const stream=millRun(flume);
  for(const side of [-1,1]){
    const x=gateX+side*2.35,at=gateZ-side*.78;
    markers.box(0x593321,x,gateY+2.74,at,.66,9.12,.84);
    markers.box(0xd89655,x,gateY+6.32,at,.77,.45,.93);
    markers.box(0xeff8ff,x,gateY+7.4,at,.97,.28,1.15);
  }
  markers.box(0x4c3021,gateX,gateY+6.78,gateZ,6.02,.57,1.28,0,.32);
  const cable=new T.Mesh(new T.CylinderGeometry(.064,.064,1,6),new T.MeshBasicMaterial({color:0xb1895f}));
  group.add(cable);
  const signalZ=mill.start+6;
  if(!adventure)models.place(group,'signal',pathX(p,signalZ,11.93),grade(p,signalZ)+3.79,signalZ,8.05,Math.PI+.56);
  let drum:T.Object3D|undefined;
  if(!adventure)for(const dz of [6,29,55]){
    const at=mill.start+dz;
    for(const side of [-1,1]){
      const x=pathX(p,at,-6.57+3.18*side),base=grade(p,at)-.83;
      markers.box(0x482724,x,base+.34,at,.21,2.1,.21);
      markers.box(0xa6361c,x,base+1.23,at,.24,.68,.24);
      markers.box(0xffdd94,x,base+1.42,at,.26,.23,.26,0,0,true);
      markers.box(0xe4eff7,x,base+1.61,at,.32,.13,.32);
    }
  }
  group.add(markers.mesh());
  return (order:Order,reduced:boolean)=>{
    const r=order.race;
    group.visible=r.z>z-191 && r.z<z+39;
    if(!group.visible)return;
    const {closed,wheel:angle,lamps}=millState(order);
    const drop=reduced && !adventure?Number(order.ice):closed;
    stream(reduced?0:r.time,drop);
    wheel.rotation.x=reduced?0:angle;
    door.position.y=gateY+4.1-3.04*drop;
    cable.visible=door.children.length>0;
    const pulley=gateY+(adventure?6.78:8.17);
    cable.scale.y=pulley-door.position.y-2.14;
    cable.position.set(gateX,pulley-cable.scale.y*.5,gateZ-.14);
    drum??=winch?.getObjectByName('drum');
    if(drum)drum.rotation.x=drop*4.5;
    for(const key of ['signal','lenses'] as const){
      const paint=models.materials.get(key);
      if(!paint)continue;
      paint.uniforms.cells.value=lamps;
      paint.uniforms.live.value=order.ice?1:0;
    }
  };
}
