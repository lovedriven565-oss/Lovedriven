import { Craft } from './craft';
import * as T from 'three';
import type { Models } from './beacon/models';
import { halo } from './beacon/glow';
import { mill, type Route } from './beacon/profile';
import { grade, pathX } from './beacon/surface';

export function waterMill(scene:T.Scene,p:Route,models:Models) {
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
  for (const [x,v,w] of [[-.19,.052,.283],[.035,.052,.283],[.082,-.28,.261],[.22,.175,-.048]]) {
    halo(house,x,v,w,.172).material.opacity=.34;
  }
  for(const [offset,x,s] of [[-32,15.1,8],[-19,15.2,7.3],[15,15.4,7.9]]) {
    models.place(group,'rocks',pathX(p,z+offset,x),grade(p,z+offset)+s*.125,z+offset,s,offset*.13);
  }
  const markers=new Craft();
  for(const dz of [6,29,55]){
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
  const lamp=halo(group,axle.x-2,axle.y+4,axle.z-3,16);
  lamp.material.opacity=.065;
  return (riderZ:number,time:number)=>{
    group.visible=riderZ>z-191 && riderZ<z+39;
    if(group.visible) wheel.rotation.x=-time*.76;
  };
}
