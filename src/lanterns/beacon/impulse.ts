import * as T from 'three';
import { STEP } from '../course';
import type { Order } from '../order';
import { freezeFront, iceLine, iceRise, type Route } from './profile';
import { axis, crossing, crossingSurface, frozenLine, grade, pathX, surface } from './surface';
import { millState } from './mechanisms';

// One pair of filaments joins the coil to the exact object that consumed
// the spark. The same particles are reused by the stream, gates and lamp.
export function impulse(scene:T.Scene,p:Route,lens:T.Object3D) {
  const count=232;
  const seeds=new T.BufferAttribute(new Float32Array(count*3),3);
  for(let i=0;i<count;i++) seeds.setXYZ(i,i/count,i%2?1:-1,(i*.618034)%1);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',seeds);
  const source=new T.Vector3(),goal=new T.Vector3();
  const arc=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{source:{value:source},goal:{value:goal},age:{value:0},warm:{value:0}},
    transparent:true,blending:T.NormalBlending,depthWrite:false,
    vertexShader:`
      uniform vec3 source, goal;
      uniform float age;
      varying float strength;
      void main(){
        float q=age*1.75-position.x*.76;
        float u=clamp(q,0.,1.);
        float curve=sin(u*3.141592);
        float twist=u*10.-age*6.;
        float flare=(position.z-.5)*position.x;
        vec3 point=mix(source,goal,u);
        point.x+=position.y*(.98+5.*curve+flare)*sin(twist+.77)*curve;
        point.y+=curve*(2.45+position.y*1.18*cos(twist)+flare);
        float core=1.-smoothstep(.0,.13,u);
        strength=(1.-smoothstep(.74,1.,age))*(1.-position.x*.8)*step(.0,q);
        vec4 mv=modelViewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((150.+position.z*106.+core*156.)/-mv.z,2.4,64.);
      }`,
    fragmentShader:`
      uniform float warm;
      varying float strength;
      void main(){
        float radius=length(gl_PointCoord-.5);
        vec3 a=mix(vec3(.018,.54,.91),vec3(1.,.52,.053),warm);
        gl_FragColor=vec4(a+.43*exp(-radius*25.),min(1.,strength*2.35*exp(-radius*6.4)));
      }`
  }));
  arc.frustumCulled=false;
  scene.add(arc);
  return (o:Order,reduced:boolean)=>{
    arc.visible=false;
    if(reduced) return;
    const event=o.lit?'beacon':o.arch?'arch':o.mill || o.journey?.crane.powered?'mill':'ice';
    const frame=o.transitions[event],c=o.crossing;
    if(!c && frame<0) return;
    const r=o.race;
    const age=c?(r.time-c.pulseAt)/.55:o.lit?r.arrival/.76:(o.frame-frame)*STEP/.47;
    if(age>=1) return;
    arc.visible=true;
    arc.material.uniforms.age.value=age;
    arc.material.uniforms.warm.value=o.lit || c?.pulseTarget==='winch'?1:0;
    lens.getWorldPosition(source);
    if(c){
      if(c.pulseTarget==='water'){
        const z=millState(o).front||p.mill.start;
        goal.set(pathX(p,z,frozenLine(z)),crossingSurface(p,z,frozenLine(z),'ice')+.25,z);
      } else {
        const lever=c.pulseTarget==='lever';
        const z=lever?crossing.leverZ:crossing.drumZ;
        goal.set(pathX(p,z,lever?crossing.leverX:crossing.drumX),grade(p,z)+3.3,z);
      }
    } else if(event==='ice'){
      const z=freezeFront(r.time-o.iceTime);
      goal.set(pathX(p,z,iceLine(z)),grade(p,z)+iceRise(z)+.35,z);
    } else if(event==='mill'){
      const z=p.yard.gate;
      const crane=o.journey?.crane;
      goal.set(pathX(p,z,-5.7)+(crane?.x??0),surface(p,z,-5.7,false,true)+(crane?12.3:2.5),z);
    } else if(event==='arch'){
      const z=p.fork.arch;
      goal.set(pathX(p,z,-6.5,true),surface(p,z,-6.5,true)+4,z);
    } else {
      const z=p.end+53;
      goal.set(axis(p,z)+2.5,grade(p,z)+32.7,z);
    }
  };
}
