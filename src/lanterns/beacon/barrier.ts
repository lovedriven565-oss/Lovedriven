import * as T from 'three';
import { Craft } from '../craft';
import { timber, timberMaterial } from './timber';
import type { Light } from './light';
import { halo } from './glow';

// One draw for eight independently tumbling fragments. No per-hit allocation.
export function barrier(parent:T.Object3D,x:number,y:number,z:number,width:number,light:Light) {
  const gate=new T.Group();
  parent.add(gate);
  gate.position.set(x,y,z);
  const ice=new Craft();
  for(let i=0;i<8;i++){
    const u=(i+.5)/8;
    const h=4.4+Math.sin(i*7.9)*.86;
    ice.add(new T.CylinderGeometry(.21,width*.128,h,5),i%2?0x30cee1:0x5be4fa,
      (u-.5)*width,h/2,0,(u-.5)*.4,i);
  }
  for(const s of [-1,1]){
    ice.box(0x12304d,0,2.85,-1.36,3.8,.78,.26,s*.72);
    ice.box(0xffcd6b,0,2.85,-1.53,3.68,.37,.14,s*.72,0,true);
  }
  const obstruction=timber(ice,timberMaterial(light));
  gate.add(obstruction);
  const glow=halo(gate,0,2.8,-1.72,8,0x68edff);
  const shards=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshStandardMaterial({color:0x80e8ff,roughness:.22,emissive:0x137495}),8);
  shards.frustumCulled=false;
  gate.add(shards);
  const shard=new T.Object3D();
  return (open:boolean,age:number,reduced:boolean)=>{
    obstruction.visible=!open;
    glow.visible=!open || age<.64;
    glow.material.color.setHex(open?0xffbe53:0x3cdcff);
    glow.material.opacity=open?.85*Math.max(0,1-age/.64):.29;
    shards.visible=open && age>=0 && age<.86 && !reduced;
    if(!shards.visible) return;
    for(let i=0;i<8;i++){
      const sign=i%2?1:-1;
      const t=age/.86;
      shard.position.set(sign*(1+Math.floor(i/2)+t*8),2.2+(19+i)*age-27*age*age,(i-5)*age*2.7);
      shard.rotation.set(i+t*7,i+t*11,sign*t*7);
      shard.scale.set(.84*(1-t),2.17*(1-t),.92*(1-t));
      shard.updateMatrix();
      shards.setMatrixAt(i,shard.matrix);
    }
    shards.instanceMatrix.needsUpdate=true;
  };
}
