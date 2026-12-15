import * as T from 'three';
import { clamp } from '../course';
import type { Order } from '../order';
import type { Models } from './models';
import { COST, type Route } from './profile';
import { impulse } from './impulse';

// The three indicators and the blue lens are part of the authored texture.
// Add a luminous moving pupil and two streams of sparks from the runners.
export function cargo(scene:T.Scene,sled:T.Group,models:Models,p:Route) {
  const box=models.place(sled,'generator',0,.63,-.99,.99);
  box.scale.y=.869;
  const shader=models.materials.get('generator')!;
  const eye=new T.Mesh(new T.SphereGeometry(.062,12,8),new T.MeshBasicMaterial({color:0x9fffff}));
  box.add(eye);
  const coil=new T.Mesh(new T.TorusGeometry(.117,.012,5,20),new T.MeshBasicMaterial({color:0x00ddff}));
  coil.position.set(-.188,-.024,.375);
  box.add(coil);
  const flash=impulse(scene,p,eye);
  const particles=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(80*3),3);
  particles.setAttribute('position',pos);
  const sparks=new T.Points(particles,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{power:{value:0}},
    vertexShader:`
      uniform float power;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=3.+6.*power;
      }`,
    fragmentShader:`
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(1.,.51,.053,1.-smoothstep(.0,.5,d));
      }`
  }));
  sparks.frustumCulled=false;
  sled.add(sparks);
  return (o:Order,reduced:boolean)=>{
    const r=o.race,t=r.time;
    const charged=t-o.chargedAt;
    const transfer=clamp(charged/.64,0,1);
    const impact=Math.max(0,1-(t-Math.max(o.landedAt,o.damageAt))*2.5);
    box.rotation.z=reduced?0:r.vx*.008+r.pressure*.023*Math.sin(t*37)+impact*.08*Math.sin(t*31);
    box.position.y=.63-(reduced?0:impact*.068);
    const power=Math.max(r.pressure*.7,1-transfer);
    shader.uniforms.cells.value=Math.floor(o.energy/COST);
    shader.uniforms.live.value=power;
    eye.position.set(-.188-r.vx*.0016,-.024+(r.air?.034:0)-impact*.032,.388);
    coil.scale.setScalar(1+power*.22);
    flash(o,reduced);
    sparks.visible=!reduced && (transfer<1 || r.pressure>0);
    if(!sparks.visible) return;
    sparks.material.uniforms.power.value=power;
    for(let i=0;i<pos.count;i++){
      const side=i%2?1:-1;
      const u=transfer===1?(t*2.7+i*.618)%1:clamp(transfer*1.6-.6*i/pos.count,0,1);
      const x=side*(.56+.11*Math.sin(i*7+u*5))*(1-u)+.19*u;
      pos.setXYZ(i,x,.13+u*.58+.12*Math.sin(i)*Math.sin(u*3.14),-2.95+u*1.51);
    }
    pos.needsUpdate=true;
  };
}
