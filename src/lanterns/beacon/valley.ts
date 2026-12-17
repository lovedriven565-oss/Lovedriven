import * as T from 'three';
import { createRng } from '../../data/gameData';
import { Craft } from '../craft';
import type { Models } from './models';
import { timber, timberMaterial } from './timber';
import { bankEdge, flank, spacing } from './road';
import { axis, grade, pathX, snow } from './surface';
import type { Route } from './profile';
import { atmosphere, type Light } from './light';
import { windowLights } from './glow';

function canopy(light:Light){
  return new T.ShaderMaterial({
    uniforms:light.uniforms,side:T.DoubleSide,
    vertexShader:`
      attribute float brightness;
      varying vec3 world;
      varying vec2 st;
      varying float sun;
      void main(){
        sun=brightness;
        world=position;
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      uniform sampler2D firs;
      varying vec3 world;
      varying vec2 st;
      varying float sun;
      void main(){
        vec4 c=texture2D(firs,st);
        if(c.a<.39) discard;
        float snow=smoothstep(.19,.62,c.b);
        vec3 shade=mix(vec3(.26,.41,.62),vec3(1.14,.91,.72),sun);
        vec3 col=c.rgb*shade;
        col+=snow*vec3(.96,.54,.24)*pow(max(0.,sun),3.)*.52;
        col*=.55+.45*smoothstep(.0,.42,st.y);
        col*=mix(vec3(1.),vec3(.21,.32,.54),dusk);
        gl_FragColor=vec4(air(col,world),1.);
        #include <colorspace_fragment>
      }`
  });
}

function forest(p:Route,start:number,span:number,random:()=>number) {
  const pos:number[]=[],uv:number[]=[],light:number[]=[],idx:number[]=[];
  for(const side of [-1,1]) {
    for(let i=0;i<38;i++){
      const z=start+random()*span, mark=p.survey(z);
      const dist=i<14 ? 3+random()*13 : 17+random()*51;
      if(side>0 && mark>3760 && mark<3910) continue;
      if(side>0 && mark>1030 && mark<1160 && dist<23) continue;
      if(side>0 && mark>827 && mark<912 && dist<33) continue;
      if(side<0 && (mark>3490 && mark<3780 || mark>1730 && mark<2250)) continue;
      if(side<0 && mark>p.survey(p.yard.gate)-45 && mark<p.survey(p.yard.gate)+33) continue;
      if(dist<10 && (mark<130 || mark>940 && mark<1040)) continue;
      if(mark>2150 && mark<2670) continue;
      if((mark<102 || mark>3190) && dist<11) continue;
      const edge=bankEdge(p,z,side);
      const x=pathX(p,z,edge+side*dist);
      const y=flank(p,z,side,dist)-1.4;
      const h=(i<14?11:19)*(1+random()*1.04);
      const w=h*(.39+random()*.23);
      const tilt=(random()-.5)*.13*h;
      const angle=(random()-.5)*.62+side*.28;
      const sun=random()*.88;
      // Crossed boughs close to the track, a single canopy in the distance.
      for(let j=0;j<(dist<13?2:1);j++){
        const yaw=angle+j*Math.PI*.5;
        const u=Math.floor(random()*2)*.5;
        const k=pos.length/3;
        for(const sy of [0,1]) for(const sx of [-.5,.5]){
          pos.push(x+Math.cos(yaw)*w*sx+sy*tilt,y+h*sy,z-Math.sin(yaw)*w*sx);
          uv.push(u+(sx+.5)*.5,sy);
          light.push(sun+sy*.27-.19);
        }
        idx.push(k,k+1,k+3,k,k+3,k+2);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('brightness',new T.Float32BufferAttribute(light,1));
  geo.setIndex(idx);
  return geo;
}

function bunting(b:Craft,p:Route,z:number,height:number) {
  const colors=[0xb42121,0xee9b31,0x126985,0xffdc97];
  for(let i=-13;i<=13;i++) {
    const y=grade(p,z)+height+.012*i*i;
    const x=axis(p,z)+i;
    b.box(0x301f18,x,y,z,1.04,.04,.05,.024*i);
    b.add(new T.ConeGeometry(.52,1.18,4),colors[(i+16)%4],x,y-.57,z,Math.PI+i*.015,.18);
  }
  for(const s of [-1,1]) b.box(0x563325,axis(p,z)+s*13,grade(p,z)+4,z,.31,height*2,.31);
}

type Lamp = {x:number;y:number;z:number;side:number};
function rails(b:Craft,p:Route,start:number,span:number,lamps:Lamp[],adventure:boolean) {
  for(const side of [-1,1]){
    for(let z=start;z<start+span;z+=9){
      const mark=p.survey(z);
      if(adventure && mark>810 && mark<909)continue;
      if(side>0 && mark>3760 && mark<3910) continue;
      if(mark>1570 && mark<2690 || mark>823 && mark<911 && side===1 ||
          mark>1075 && mark<1160 && side===1 || z>p.end-4) continue;
      const edge=side*11.46;
      const x=axis(p,z)+edge,y=snow(p,z,side*11);
      if(z%spacing===0 && !(side<0 && mark>3580 && mark<3715)) lamps.push({x,y,z,side});
      if(mark>138 && mark<480 || mark>2910 && mark<3020 || side<0 && mark>3540 && mark<3740) continue;
      const dx=axis(p,z+9)-axis(p,z),dy=snow(p,z+9,side*11)-y;
      b.box(0x5e3a32,x,y+.52,z,.52,3.55,.54);
      b.box(0xf4f8ff,x,y+2.35,z,.63,.24,.63);
      const length=Math.hypot(dx,dy,9)+.28;
      const yaw=Math.atan2(dx,9);
      const pitch=Math.atan2(-dy,Math.hypot(dx,9));
      for(const [color,h,thickness] of [[0x6a3a22,1.37,.52],[0xe4f1ff,1.7,.19]]) {
        b.add(new T.BoxGeometry(.37,thickness,length),color,x+dx/2,y+dy/2+h,z+4.5,0,yaw,pitch);
      }
    }
  }
}

function lamplight(scene:T.Scene,models:Models,lamps:Lamp[]) {
  const source=models.place(new T.Group(),'lantern',0,0,0,1).children[0] as T.Mesh;
  const posts=new T.InstancedMesh(source.geometry,source.material,6);
  posts.frustumCulled=false;
  scene.add(posts);
  const marker=new T.Object3D();
  const g=new T.BufferGeometry();
  const pts=new T.BufferAttribute(new Float32Array(6*3),3);
  g.setAttribute('position',pts);
  const lights=new T.Points(g,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(3950./-mv.z,4.,218.);
      }`,
    fragmentShader:`
      void main(){
        float d=distance(gl_PointCoord,vec2(.5));
        gl_FragColor=vec4(1.,.51,.13,exp(-11.*d)*.66+1.-smoothstep(.0,.09,d));
      }`
  }));
  lights.frustumCulled=false;
  scene.add(lights);
  return (z:number)=>{
    posts.count=0;
    for(const l of lamps) {
      if(l.z<z-9 || l.z>z+62 || posts.count>=6) continue;
      marker.position.set(l.x,l.y+2.84,l.z);
      marker.scale.setScalar(6.6);
      marker.rotation.y=l.side>0?Math.PI:0;
      marker.updateMatrix();
      pts.setXYZ(posts.count,l.x-l.side*.88,l.y+3.46,l.z-.53);
      posts.setMatrixAt(posts.count++,marker.matrix);
    }
    posts.instanceMatrix.needsUpdate=pts.needsUpdate=true;
    g.setDrawRange(0,posts.count);
    posts.visible=lights.visible=posts.count>0;
  };
}

export function valley(scene:T.Scene,p:Route,models:Models,light:Light,adventure=false,restored=false) {
  const random=createRng(781);
  const trees=canopy(light);
  const wood=timberMaterial(light);
  const groups:T.Group[]=[];
  const span=108, lamps:Lamp[]=[];
  const end=adventure?p.mill.landing+180:p.end;
  for(let start=0;start<end+span;start+=span){
    const group=new T.Group();
    group.add(new T.Mesh(forest(p,start,span,random),trees));
    const b=new Craft();
    rails(b,p,start,span,lamps,adventure);
    for(const mark of [28,504,883,1310,2720,3320,3690,3780]) {
      const z=p.at(mark);
      if(z>=start && z<start+span && !(adventure && mark===883)) bunting(b,p,z,mark===28?12.4:10);
    }
    group.add(timber(b,wood));
    scene.add(group);
    groups.push(group);
  }
  lamps.sort((a,b)=>a.z-b.z);
  const updateLamps=lamplight(scene,models,lamps);
  const houses=[18,43,69,105,143,480,692,952,1258,1535,2980,3230,3280,3355,3440,3520,3630,3710,3790,3840,3884,3932].filter(z=>z<=end+60).map((mark,i)=>{
    const z=p.at(mark),side=mark>=3500 && mark<3760 || i%2===0 && mark<3500 ? 1 : -1;
    const h=17+random()*6;
    const home=models.place(scene,'cottage',pathX(p,z,side*(12.5+h*.48)),grade(p,z)+h*.47,z,h,Math.PI+side*.87);
    return {home,z,side,h,mark,glows:undefined as T.Group|undefined};
  });
  // After the first delivery the village wakes: hearth-light in the
  // windows of every cottage the courier passes on the way down. The
  // glows are world-space siblings so the model scale cannot distort
  // them, and they cull on the same frame as their cottage.
  if(restored)for(const house of houses){
    const {z,side,h}=house;
    const cx=pathX(p,z,side*(12.5+h*.48));
    const cy=grade(p,z)+h*.47;
    // The cottage's front is local +z turned by the placement yaw, so the
    // face centre sits half the model depth along that direction. Glows
    // float a hand's width proud of the wall: any deeper and the depth
    // test swallows them, any further and they drift free of the windows.
    const fx=-side*Math.sin(.87),fz=-Math.cos(.87);
    const px=Math.cos(.87),pz=-side*Math.sin(.87);
    const wall=.45*h;
    const at=(u:number,v:number):[number,number,number]=>[cx+fx*wall+px*u,cy+v,z+fz*wall+pz*u];
    const lit:[number,number,number,number,number][]=[
      [...at(-h*.13,h*.02),h*.17,.62],
      [...at(h*.12,-h*.09),h*.14,.56],
      [...at(0,h*.24),h*.1,.48],
    ];
    const glows=new T.Group();
    windowLights(glows,lit);
    scene.add(glows);
    house.glows=glows;
  }
  return (z:number)=>{
    groups.forEach((g,i)=>g.visible=i*span<z+190 && (i+1)*span>z-16);
    updateLamps(z);
    let count=0;
    for(const h of houses){
      const visible=h.z>=z-17 && h.z<z+(adventure && h.z===952?78:156) && ++count<=(z>p.end-180?1:2);
      h.home.visible=visible;
      if(h.glows)h.glows.visible=visible;
    }
  };
}
