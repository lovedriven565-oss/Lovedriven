import * as T from 'three';
import { createRng } from '../data/gameData';
import { altitude, center, ground, roadY } from './course';
import { Craft } from './craft';
import type { Order } from './order';

const wood=0x713933, dark=0x39243a, trim=0xe68a40, snow=0xf7faff, lamp=0xffdf83;
function cottage(b:Craft,x:number,y:number,z:number,k:number,color:number) {
  function plank(c:number,u:number,v:number,w:number,a:number,h:number,d:number,r=0) {
    b.box(c,x+u*k,y+v*k,z+w*k,a*k,h*k,d*k,r,0,c===lamp);
  }
  plank(0x45405a,0,-1,0,8.6,6,8.4);
  plank(color,0,4,0,8,6,8);
  plank(wood,0,7,0,5.63,5.63,8,Math.PI/4);
  for(const i of [-1,1]) {
    plank(dark,i*3.85,4,-4,.42,6.4,.52);
    plank(dark,i*2.34,8.8,0,7.4,.67,10,-i*.73);
    plank(trim,i*2.34,8.8,-5.05,7.55,.23,.25,-i*.73);
    plank(snow,i*2.43,9.26,0,7.8,.69,10.25,-i*.73);
    for(const j of [2.45,5.25]) {
      plank(dark,i*2,j,-4.08,1.95,2,.24);
      plank(lamp,i*2,j,-4.23,1.45,1.55,.08);
      plank(wood,i*2,j,-4.3,.12,1.55,.09);
      plank(snow,i*2,j-1,-4.32,2.25,.19,.39);
      for (const offset of [-1.9,1.9]) {
        plank(dark,i*4.02,j,offset,.09,1.94,1.78);
        plank(lamp,i*4.1,j,offset,.09,1.53,1.47);
        plank(wood,i*4.17,j,offset,.12,.13,1.52);
        plank(snow,i*4.21,j-.96,offset,.39,.22,2.12);
      }
    }
  }
  plank(wood,0,3.7,-4,8.8,.34,.8);
  plank(trim,0,6.67,-4.1,9,.38,.43);
  plank(lamp,0,8.25,-4.11,1.3,1.3,.25,Math.PI/4);
  plank(wood,-2.55,9.65,2,1.25,3.65,1.42);
  plank(snow,-2.55,11.47,2,1.7,.43,1.88);
}

function wheel() {
  const b=new Craft();
  for(let i=0;i<20;i++) {
    const a=i*Math.PI/10, c=Math.cos(a), s=Math.sin(a);
    b.box(0xaf572b,c*6,s*6,0,1.5,.32,3,a);
    for(const side of [-1,1]) {
      b.box(wood,c*5.7,s*5.7,side*1.45,.75,1.92,.37,a);
      b.box(trim,c*5.7,s*5.7,side*1.66,.28,1.82,.1,a);
    }
    if(i%2===0) b.box(0xc36e35,c*3,s*3,0,5.8,.45,2.3,a);
  }
  b.add(new T.CylinderGeometry(1.25,1.25,4,12),dark,0,0,0,0,0,Math.PI/2);
  b.add(new T.CylinderGeometry(.79,.79,4.3,12),trim,0,0,0,0,0,Math.PI/2);
  return b.mesh();
}

function spruce(b:Craft,x:number,y:number,z:number,h:number,seed:number) {
  const green=seed>.5?0x185264:0x143955;
  for(let i=0;i<4;i++){
    const r=(.25-i*.04)*h;
    const base=y+h*(.18+.2*i);
    b.add(new T.ConeGeometry(r,.44*h,6,1,true),green,x,base,z,0,seed);
    b.add(new T.ConeGeometry(.92*r,.38*h,6,1,true),snow,x,base+.07*h,z,0,seed);
  }
}

export function village(scene:T.Scene) {
  const rng=createRng(912);
  const sections:T.Mesh[]=[];
  for(let a=0;a<3960;a+=90){
    const b=new Craft();
    for(const side of [-1,1]){
      for(let z=a+4;z<a+90;z+=10) {
        if (z>1290 && z<2640) continue;
        if (z>763 && z<933 && side===1) continue;
        if (z>120 && z<411 && side===-1) continue;
        const x=center(z),y=altitude(z);
        if (z<98 || (z>2650 && z<3860 && z%30===4)){
          if(z%30===4){
            cottage(b,x+side*(z<10?17:16),y,z+5,1+rng()*.5,side===1?0xd35225:0x34718a);
          }
        } else {
          spruce(b,x+side*(14+14*rng()),y,z,8+rng()*12,rng());
        }
        if(z<1300 && z%20===4) spruce(b,x+side*(31+17*rng()),y+4,z,14+rng()*17,rng());
        if((z<100 || z>2670 || (z>475 && z<970)) && z%20===4){
          const p=x+side*(z<80?10.5:11.6);
          b.box(wood,p,y+1.8,z,.32,4.6,.32);
          b.box(dark,p,y+4.25,z,.85,1.32,.86);
          b.box(lamp,p,y+4.25,z,1.02,.86,1.02,0,0,true);
          b.box(snow,p,y+5,z,1.24,.32,1.24);
        }
      }
    }
    if(a===810){
      const x=center(887), y=altitude(887);
      cottage(b,x+24,y-2,902,2.65,0xd86128);
      cottage(b,x+42,y+2,886,1.45,0x3f7b88);
      for(let i=0;i<12;i++) {
        b.box(wood,x+14.8+i*2,y+3,898,1,12,1);
        b.box(trim,x+14.8+i*2,y+9,898,2.1,.48,1);
      }
    }
    if(a===0 || a===810){
      const z=a?857:22;
      for(let i=-18;i<=18;i++) {
        const x=i*.72, y=altitude(z)+(a?9:6)+.012*x*x;
        b.box(dark,center(z)+x,y,z,.8,.065,.07,x*.024);
        if(i%2===0) b.add(new T.ConeGeometry(.37,.91,4),i%4===0?0xff4a2d:0x00a3aa,center(z)+x,y-.48,z,Math.PI);
        else b.add(new T.OctahedronGeometry(.21),lamp,center(z)+x,y-.15,z,0,0,0,true);
      }
    }
    const m=b.mesh();
    if(m.geometry.getAttribute('position').count) scene.add(m);
    sections.push(m);
  }
  const rotor=wheel();
  rotor.position.set(center(887)+18.7,altitude(887)+6,886);
  rotor.rotation.y=-.16;
  scene.add(rotor);
  return (z:number,time:number)=>{
    sections.forEach((mesh,i)=>mesh.visible=i*90<z+185 && (i+1)*90>z-15);
    rotor.visible=z>625 && z<910;
    rotor.rotation.z=time*.58;
  };
}

// A continuous surface follows the same lateral profile as the runners.
export function creek(scene:T.Scene) {
  const g=new T.BufferGeometry();
  const pos:number[]=[], normals:number[]=[], triangles:number[]=[];
  for(let i=0;i<=30;i++) for(let j=0;j<=28;j++) {
    const z=845+i*1.5, x=j-12;
    pos.push(center(z)+x,ground(z,Math.min(11,x))+.085,z);
    normals.push(x,roadY(z,x,false)-ground(z,x),z);
    const n=i*29+j;
    if(i&&j) triangles.push(n-30,n-1,n,n-30,n,n-29);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('profile',new T.Float32BufferAttribute(normals,3));
  g.setIndex(triangles);
  const uniforms={clock:{value:0},freeze:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 profile;
      varying vec2 st;
      varying float ice;
      uniform float freeze;
      void main(){
        st=profile.xz;
        ice=smoothstep(0.,.12,freeze-(st.y-846.)*.011-abs(st.x-4.)*.016);
        vec3 p=position;
        p.y+=profile.y*ice;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      varying float ice;
      uniform float clock;
      void main(){
        float d=abs(st.x-4.);
        float flow=sin(st.y*2.6+sin(st.x*2.+clock*3.)+.6*sin(st.y*3.-clock*4.));
        float rim=smoothstep(.91,1.,flow);
        vec3 water=mix(vec3(.012,.085,.2),vec3(.01,.51,.62),.5+.5*sin(st.x*.7+clock+st.y*.25));
        water+=rim*.16;
        float line=sin(st.y*.91+abs(st.x-4.)*1.25);
        vec3 ramp=mix(vec3(.04,.65,1.),vec3(.73,1.,1.),smoothstep(.85,.99,line));
        ramp+=smoothstep(3.,3.6,d)*.36;
        gl_FragColor=vec4(mix(water,ramp,ice*(1.-smoothstep(3.6,4.5,d))),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  scene.add(mesh);
  return (o:Order)=>{
    mesh.visible=o.race.z>640 && o.race.z<920;
    uniforms.clock.value=o.race.time;
    uniforms.freeze.value=o.ice?Math.min(1,(o.race.time-o.iceTime)*3.4+.12):0;
  };
}

export function lighthouse(scene:T.Scene) {
  const b=new Craft();
  const ring=(tint:number,y:number,r1:number,r2:number,h:number)=>
    b.add(new T.CylinderGeometry(r1,r2,h,14),tint,0,y,0);
  ring(dark,1.5,4.1,5,5);
  for(let j=0;j<5;j++) ring(j%2?0xc93430:0xfff2d5,5+4*j,3.72-j*.32,4.04-j*.32,4);
  ring(dark,23.25,3.9,2.6,1.1);
  ring(trim,24,3.95,3.95,.35);
  ring(dark,25.8,2.07,2.07,3.3);
  for(let i=0;i<10;i++) {
    const angle=i*Math.PI/5;
    b.box(dark,Math.cos(angle)*3.65,24.8,Math.sin(angle)*3.65,.18,1.6,.18);
    b.box(trim,Math.cos(angle)*2.36,25.9,Math.sin(angle)*2.36,.18,3.5,.18);
  }
  ring(dark,25.56,3.78,3.78,.18);
  ring(0xca4024,29,.28,3.54,3.55);
  ring(goldCap,31,.16,.22,1.4);
  for(let j=0;j<4;j++) b.box(dark,0,5+4*j,-3.96+j*.32,.94,1.85,.3);
  const tower=b.mesh();
  const y=altitude(3922);
  tower.position.set(center(3932)+4,y,3932);
  scene.add(tower);
  const hill=new Craft();
  hill.add(new T.CylinderGeometry(9,23,34,9),0x485773,0,-17,0);
  hill.add(new T.CylinderGeometry(8.5,10,3,9),snow,0,-1,0);
  const distant=hill.mesh();
  distant.add(tower.clone());
  distant.children[0].position.set(0,0,0);
  distant.position.set(61,1,116);
  distant.scale.set(.65,.78,.65);
  scene.add(distant);
  const lens=new T.Mesh(new T.CylinderGeometry(2.38,2.38,3.3,14),
    new T.MeshBasicMaterial({color:0xffee95,fog:false}));
  tower.add(lens);
  lens.position.y=25.93;
  const light=new T.Mesh(new T.ConeGeometry(11,125,16,1,true).rotateX(-Math.PI/2).translate(0,0,62.5),
    new T.MeshBasicMaterial({color:0xffdc78,transparent:true,opacity:.32,
      blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));
  lens.add(light);
  return (o:Order)=>{
    distant.visible=o.race.z<128;
    tower.visible=o.race.z>3640;
    lens.visible=o.lit;
    light.rotation.y=o.race.arrival*2.1;
  };
}
const goldCap=0xf8b93e;

function iceGate(scene:T.Scene, z:number, x:number, high:boolean) {
  const frame=new Craft(), barrier=new Craft();
  const h=high?13:8, width=high?4.4:5;
  for(const side of [-1,1]) {
    const u=side*width;
    frame.box(wood,u,h/2-2,0,.8,h+5,1.4);
    for(const y of [1,h-2,h]) frame.box(trim,u,y,0,1.1,.52,1.8);
    frame.box(lamp,u,h-1,-.84,.58,1,.45,0,0,true);
    frame.box(dark,u*.72,h-1.22,0,.5,4,.85,side*-.82);
    frame.box(wood,u*.54,h+.97,0,width+2,.74,2,side*-.33);
    frame.box(snow,u*.54,h+1.58,0,width+2,.66,2.34,side*-.33);
  }
  frame.box(dark,0,h,0,2*width+2,.65,2);
  for(let j=-5;j<=5;j++){
    const h1=h*(.83+.17*Math.cos(j*2.8));
    barrier.add(new T.CylinderGeometry(.28,.92,h1+1,5),j%2?0x3ebed8:0x74e4ff,
      j*width/5,h1*.5-.36,0,Math.sin(j*3.6)*.08,j);
    barrier.add(new T.ConeGeometry(.49,1.4,5),0xa8fbff,j*width/5,h-.8,0,Math.PI);
  }
  const symbol=h*.49;
  barrier.box(dark,0,symbol,-1,2.64,2.64,.35,.785);
  for(const i of [-1,1]) barrier.box(lamp,.22*i,symbol+.44*i,-1.22,.44,1.32,.1,-.54,0,true);
  barrier.box(lamp,0,symbol,-1.23,1.37,.31,.11,0,0,true);
  const gate=frame.mesh(), shards=barrier.mesh();
  gate.position.set(center(z)+x,roadY(z,x,high)-.35,z);
  gate.add(shards);
  scene.add(gate);
  return (riderZ:number,open:boolean)=>{
    gate.visible=riderZ>z-224 && riderZ<z+20;
    shards.visible=!open;
  };
}

export function sawmill(scene:T.Scene){
  const yard=new Craft();
  for (const i of [-1,1]) {
    yard.box(wood,center(1384)+i*14,altitude(1384)+6,1384,1,17,1);
    yard.box(trim,center(1384)+i*12,altitude(1384)+12,1384,.55,6,.55,-i*.85);
  }
  const gate=iceGate(scene,1380,-5,false);
  const arch=iceGate(scene,1910,-6.5,true);
  const x=center(1380),y=altitude(1380);
  cottage(yard,x+21,y-2,1392,1.9,0x90372a);
  for (const dir of [-1,1]){
    for(let i=0;i<5;i++){
      const z=1330+i*12, side=center(z)+dir*13;
      yard.box(wood,side,altitude(z)+4,z,.55,11,.65);
      yard.box(trim,side,altitude(z)+8,z,1.6,.74,12.6);
      yard.box(dark,side,altitude(z)+5,z,.39,8,.65,dir*.21);
      for(let j=0;j<3;j++) {
        const dx=j===2?0:j-.5;
        yard.add(new T.CylinderGeometry(.56,.56,10,8),0x81462c,side+dx,altitude(z)+2+(j===2?1:0),z,0,0,Math.PI/2+.12);
        yard.add(new T.CylinderGeometry(.42,.42,.09,8),0xefad53,side+dx,altitude(z)+2.61+(j===2?1:0),z-5,0,0,Math.PI/2+.12);
      }
    }
  }
  yard.box(wood,x,y+14,1384,31,1.15,2);
  yard.box(snow,x,y+14.7,1384,32,.45,2.3);
  const staticMesh=yard.mesh();
  scene.add(staticMesh);
  const lift=new Craft();
  for(const i of [-1,1]){
    lift.box(dark,i*3,1.6,0,.13,3.6,.13);
    lift.add(new T.CylinderGeometry(.62,.62,8,9),0xab5528,0,0,i*.54,Math.PI/2);
    lift.box(dark,i*3,0,0,.26,1.38,2.2);
  }
  const logs=lift.mesh();
  scene.add(logs);
  return (o:Order)=>{
    const z=o.race.z;
    staticMesh.visible=logs.visible=z>1115 && z<1420;
    logs.position.set(x+8*Math.sin(o.race.time*1.1),y+10.6,1384);
    logs.rotation.z=.07*Math.sin(o.race.time*2);
    gate(z,o.mill);
    arch(z,o.arch);
  };
}
