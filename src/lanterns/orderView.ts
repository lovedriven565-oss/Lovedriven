import * as T from 'three';
import { center, FINISH, FORK, ground, guide, roadY } from './course';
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
    box(sled,0x263550,1.25,.72,.64,0,.65,-1.05);
    const cells = [-1,0,1].map(i => box(sled,0xffaf32,.29,.38,.06,i*.36,.67,-1.39));
    const stream = Array.from({length: 8}, (_,i) => {
      const z = 862 + i*4;
      return box(scene,0x1579b0,8,.23,4.5,center(z)+guide(890),roadY(z,guide(890),false)+.17,z);
    });
    const wall = box(scene,0x84deff,10,5,3,center(1380)-5,ground(1380,-5)+2,1380);
    const arch = box(scene,0x92dfff,8,12,2,center(1910)-6,roadY(1910,-6,true)+5,1910);
    const anchors = [1150,FORK.lip].map((z,i) => {
      const ring = new T.Mesh(new T.TorusGeometry(1.7,.33,5,16),new T.MeshBasicMaterial({color:0xffac29}));
      ring.position.set(center(z)+(i?-7:10),ground(z,0)+(i?10:5),z);
      scene.add(ring);
      return ring;
    });
    const rope = box(scene,0xffc344,.13,.13,1,0,0,0);
    const top = new T.Vector3();
    const beam = box(scene,0xffde78,110,1.6,3,center(FINISH),ground(FINISH,0)+11,FINISH+5);
    return () => {
      const o = current();
      const z = o.race.z;
      cells.forEach((m,i) => m.material.color.setHex(o.energy >= 30*(i+1) ? 0xffcc41 : 0x51647e));
      stream.forEach((m,i) => {
        m.visible = z > 620 && z < 920;
        m.material.color.setHex(o.ice ? (i%2 ? 0xafffff : 0x70eaff) : 0x1579b0);
      });
      wall.visible = !o.mill && z > 1140 && z < 1390;
      arch.visible = !o.arch && z > 1690 && z < 1920;
      rope.visible = o.rope;
      if (o.rope) {
        const end = anchors[z < 1200 ? 0 : 1].position;
        top.copy(sled.position).y += 1;
        rope.position.lerpVectors(top,end,.5);
        rope.scale.z = top.distanceTo(end);
        rope.lookAt(end);
      }
      beam.visible = o.lit;
      beam.rotation.y = o.race.arrival * 1.6;
    };
  };
}
