import * as THREE from 'three';
import { FORK, roadX, roadY } from './course';
import { gates, sprintGates, gatePose } from './slalom';
import { carvedPost } from './woodcraft';
import type { Race } from './race';

export function gateView(scene: THREE.Scene) {
  const timber = new THREE.MeshLambertMaterial({ vertexColors: true });
  const posts = new THREE.InstancedMesh(carvedPost(false), timber, 24);
  const guardians = new THREE.InstancedMesh(carvedPost(true), timber, 2);
  const lamps = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.17, 0.145, 0.45, 8),
    new THREE.MeshBasicMaterial({ toneMapped: false }), 26,
  );
  // The collectible follows the moving gate on either branch.
  const sparks = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.47),
    new THREE.MeshBasicMaterial({ color: 0xffc33e, toneMapped: false }), 8,
  );
  const meshes = [posts, guardians, lamps, sparks];
  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
  }
  const part = new THREE.Object3D();
  const tint = new THREE.Color();
  function pair(z: number, x: number, width: number, high: boolean, gold: boolean, fox = false) {
    const mesh = fox ? guardians : posts;
    const scale = fox ? 1.44 : high ? 0.78 : 1;
    for (const side of [-1, 1]) {
      const edge = x + side * (width + (fox ? 0.15 : 0.18));
      const px = roadX(z, edge, high);
      const y = roadY(z, edge, high);
      part.position.set(px, y, z);
      part.scale.setScalar(scale);
      part.rotation.y = side < 0 ? 0 : Math.PI;
      part.updateMatrix();
      mesh.setMatrixAt(mesh.count++, part.matrix);
      part.position.set(px - side * 0.83 * scale, y + 2.63 * scale, z);
      part.updateMatrix();
      lamps.setMatrixAt(lamps.count, part.matrix);
      lamps.setColorAt(lamps.count++, tint.setHex(gold ? 0xffb52b : 0xfff1bf));
    }
  }
  return (r: Race) => {
    for (const mesh of meshes) mesh.count = 0;
    const deck = FORK.deck + 6;
    if (r.z > deck - 260 && r.z < deck + (r.is54 ? 1 : 10)) pair(deck, -6.5, 4.12, true, true, true);
    const list = r.sprint ? sprintGates : gates;
    for (let i = Math.max(0, r.nextGate - 1); r.slalom && i < list.length && list[i].z < r.z + 250; i++) {
      const g = list[i];
      if (g.z < r.z - (r.winter ? 1 : 10)) continue;
      for (const high of g.fork ? [false, true] : [false]) {
        const { x, width } = gatePose(g, high, r.time);
        if (r.winter && g.z > r.z) {
          part.position.set(roadX(g.z,x,high),roadY(g.z,x,high)+1.4,g.z);
          part.rotation.set(0,r.time*2,0);
          part.scale.setScalar(1 + 0.15*Math.sin(r.time*4));
          part.updateMatrix();
          sparks.setMatrixAt(sparks.count++,part.matrix);
        }
        pair(g.z, x, width, high, (r.streak + i - r.nextGate) % 3 === 2);
      }
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  };
}
