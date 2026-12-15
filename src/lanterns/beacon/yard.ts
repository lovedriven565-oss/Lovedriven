import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { barrier } from './barrier';
import { halo } from './glow';
import type { Light } from './light';
import { timber as woodwork, timberMaterial } from './timber';
import type { Models } from './models';
import type { Route } from './profile';
import { pathX, grade, surface } from './surface';

export function sawmill(scene:T.Scene,p:Route,models:Models,light:Light) {
  const yard=new T.Group();
  scene.add(yard);
  const {gate,split,merge}=p.yard;
  const x=pathX(p,gate,-5.7),y=surface(p,gate,-5.7,false,true);
  const block=barrier(yard,x,y,gate,9.8,light);
  models.place(yard,'yard',pathX(p,gate,-23),grade(p,gate)+10.8,gate+8,37,3.04);
  const b=new Craft();
  for(const side of [-1,1]){
    b.box(0x4c3021,x+side*5.1,y+2,gate,.69,12,.82);
    b.box(0xffd36b,x+side*5.1,y+5.25,gate-.44,.47,1.34,.32,0,0,true);
    halo(yard,x+side*5.1,y+5.25,gate-.64,6);
  }
  b.box(0x623622,x,y+7.13,gate,11.8,1.16,.83);
  b.box(0xeff8ff,x,y+7.86,gate,12,.4,1.12);
  for(let z=split+15;z<merge-14;z+=13){
    const mid=pathX(p,z,-5.6);
    const deck=surface(p,z,-5.6,false,true);
    b.box(0x583027,mid,deck-.6,z,11,.86,1);
    for(const side of [-1,1]){
      const at=mid+side*4.86;
      b.box(0x693822,at,deck-4,z,.58,11,.76);
      b.box(0xb82e1c,at,deck+.98,z,.62,.56,.81);
      b.box(0xeff8ff,at,deck+1.53,z,.72,.24,.89);
    }
  }
  // A pair of skids catches the dropped logs. The box ends are bolted
  // to the feed deck so the falling trunks never hang over the player.
  for(const s of [-1,1]){
    const rail=x-12+3.46*s;
    b.box(0x643a23,rail,y+4.21,gate-15,.52,.62,18);
    b.box(0xc5ddf0,rail,y+4.54,gate-15,.54,.11,17.92);
    for(const z of [gate-23,gate-15,gate-7]){
      b.box(0x603320,rail,y-2.4,z,.7,13.4,.74);
      b.box(0x331e18,rail,y+3.25,z,.83,.44,.88);
    }
    b.box(0x8c4a26,rail,y+8.23,gate-25,.52,8.78,.6);
    b.box(0xdcf8ff,rail,y+12.75,gate-25,.72,.44,.79);
  }
  for(const z of [gate-23,gate-15,gate-7])
    b.box(0x543325,x-12,y+3.87,z,9.8,.61,.8);
  b.box(0x553826,x-12,y+12.17,gate-25,8.8,.44,.78);
  yard.add(woodwork(b,timberMaterial(light)));
  const timber=new T.InstancedMesh(new T.CylinderGeometry(.74,.78,9,10).rotateZ(Math.PI/2),
    new T.ShaderMaterial({
      uniforms:light.uniforms,
      vertexShader:`
        varying vec3 wood,n;
        void main(){
          wood=position;
          n=mat3(instanceMatrix)*normal;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 wood,n;
        uniform sampler2D grain;
        void main(){
          vec3 a=texture2D(grain,vec2(wood.x*.09,wood.y+wood.z)).rgb;
          float rings=sin(76.*length(wood.yz)+a.g*4.);
          vec3 bark=vec3(.236,.088,.035)*(.21+.94*a.g);
          if(abs(n.x)>.7) bark=vec3(.75,.35,.14)*(.82+.21*rings);
          vec3 c=bark*(.66+.48*n.y+.32*n.x);
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`
    }),5);
  timber.frustumCulled=false;
  yard.add(timber);
  const log=new T.Object3D();
  return (o:Order,reduced:boolean)=>{
    const r=o.race;
    yard.visible=r.z>split-190 && r.z<merge+17;
    if(!yard.visible) return;
    block(o.mill,r.time-o.brokeAt,reduced);
    for(let i=0;i<5;i++){
      const t=(i*.2+(reduced?.04:r.time*.52))%1;
      log.position.set(x-12,y+5.27+Math.max(0,6.6-112*t*t),gate-25+17*t);
      log.rotation.x=t*10;
      log.updateMatrix();
      timber.setMatrixAt(i,log.matrix);
    }
    timber.instanceMatrix.needsUpdate=true;
  };
}
