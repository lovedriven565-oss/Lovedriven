import * as THREE from 'three';
import { ease, roadX, roadY } from './course';
import type { Race } from './race';

// Distance drives the encounter so a pause or replay needs no separate timer.
export function winterWildlife(scene: THREE.Scene, hare?: THREE.Group) {
  if (hare) scene.add(hare);
  const position = new THREE.BufferAttribute(new Float32Array(24 * 3), 3);
  const snow = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', position),
    new THREE.PointsMaterial({ size: 0.085, color: 0xe7f5ff, transparent: true, depthWrite: false }),
  );
  snow.frustumCulled = false;
  scene.add(snow);
  return (r: Race) => {
    if (hare) {
      const forest = r.z > 1900;
      const d = r.z - (forest ? 2020 : 1490);
      hare.visible = (!forest || !r.high) && d >= -10 && d < 90;
      if (hare.visible) {
        const t = Math.max(0, d);
        const side = forest ? 1 : -1;
        const x = side * (4 + 11 * ease(24, 76, t));
        const z = r.z - d + 44 + t * 0.32;
        const hop = (t / 13) % 1;
        hare.position.set(roadX(z,x,false), roadY(z,x,false) + 1.65 * hop * (1-hop), z);
        hare.rotation.set((hop - 0.5) * 0.48, side * (0.15 + 0.72 * ease(22,45,t)), 0, 'YXZ');
      }
    }
    const spray = Math.min(1, Math.abs(r.vx) / 10);
    snow.visible = r.phase === 'run' && !r.air && !r.high && spray > 0.08;
    if (!snow.visible) return;
    snow.material.opacity = 0.65 * spray;
    for (let i = 0; i < position.count; i++) {
      const age = (r.time * 3 + i * 0.618) % 1;
      const z = r.z - 0.6 - 4 * age;
      const x = r.x + (i % 2 ? 1 : -1) * (0.45 + age) - r.vx * age * 0.15;
      position.setXYZ(i, roadX(z,x,false), roadY(z,x,false) + 0.13 + age*(1-age)*(2+Math.sin(i)), z);
    }
    position.needsUpdate = true;
  };
}
