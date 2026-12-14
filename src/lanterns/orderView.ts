import * as T from 'three';
import { center, FORK, ground } from './course';
import { village, lighthouse, sawmill } from './mill';
import { creek } from './millCreek';
import { Craft } from './craft';
import type { Order } from './order';

export function decorateOrder(current: () => Order) {
  return (scene: T.Scene, sled: T.Group) => {
    function box(parent: T.Object3D, color: number, w: number, h: number, d: number,
      x: number, y: number, z: number) {
      const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), new T.MeshBasicMaterial({color}));
      mesh.position.set(x,y,z);
      parent.add(mesh);
      return mesh;
    }
    const town=village(scene);
    const stream=creek(scene);
    const casing=new Craft();
    const gold=0xffb649,iron=0x253451;
    casing.box(iron,0,0,0,.98,.44,.44);
    for(const i of [-1,1]){
      casing.box(0xa43127,i*.36,0,0,.29,.46,.48);
      casing.box(gold,i*.5,0,0,.07,.5,.5);
      casing.box(gold,i*.28,.26,0,.06,.26,.1);
      for(let j=-1;j<=1;j++) casing.box(iron,i*.37,j*.09,-.25,.15,.04,.03);
    }
    casing.box(0x773523,0,.37,0,.65,.08,.12);
    casing.add(new T.CylinderGeometry(.27,.27,.19,18),gold,0,0,-.26,0,0,Math.PI/2);
    casing.add(new T.CylinderGeometry(.212,.212,.08,18),0xd7ffff,0,0,-.37,0,0,Math.PI/2,true);
    const pack=casing.mesh();
    sled.add(pack);
    pack.position.set(0,.59,-.93);
    const eye=new T.Mesh(new T.SphereGeometry(.118,10,8),new T.MeshBasicMaterial({color:0x09233e}));
    pack.add(eye);
    box(eye,0xffffff,.042,.04,.03,.045,.04,-.1);
    const cells=[-1,0,1].map(i=>box(pack,iron,.13,.055,.27,i*.157,.245,0));
    const gates=sawmill(scene);
    const anchors = [1150,FORK.lip].map((z,i) => {
      const ring = new T.Mesh(new T.TorusGeometry(1.7,.33,5,16),new T.MeshBasicMaterial({color:0xffac29}));
      ring.position.set(center(z)+(i?-7:10),ground(z,0)+(i?10:5),z);
      scene.add(ring);
      return ring;
    });
    const rope = box(scene,0xffc344,.13,.13,1,0,0,0);
    const top = new T.Vector3();
    const tower=lighthouse(scene);
    return () => {
      const o = current();
      const z = o.race.z;
      cells.forEach((m,i) => m.material.color.setHex(o.energy >= 30*(i+1) ? 0xffcc41 : 0x51647e));
      town(z,o.race.time);
      stream(o);
      pack.rotation.z=o.race.vx*.012+o.race.pressure*.035*Math.sin(o.race.time*37);
      eye.position.set(o.race.vx*.003,o.race.air?.06:0,-.427);
      gates(o);
      rope.visible = o.rope;
      if (o.rope) {
        const end = anchors[z < 1200 ? 0 : 1].position;
        top.copy(sled.position).y += 1;
        rope.position.lerpVectors(top,end,.5);
        rope.scale.z = top.distanceTo(end);
        rope.lookAt(end);
      }
      tower(o);
    };
  };
}
