import * as THREE from 'three';
import {
  TRACK_HALF_WIDTH,
  TrackCurveParams,
  trackCenterX,
  trackElevationY,
} from '../data/gameData';
import { VillageNodeId } from '../types/game';

export interface VillageRestorationScene {
  group: THREE.Group;
  dispose: () => void;
}

export function buildVillageRestorationScene(
  nodeIds: VillageNodeId[],
  curve: TrackCurveParams,
  trackLength: number,
  shadowsEnabled: boolean
): VillageRestorationScene {
  const group = new THREE.Group();
  group.name = 'village-restoration';

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const sphereGeo = new THREE.SphereGeometry(1, 12, 8);
  const coneGeo = new THREE.ConeGeometry(1, 1, 8);
  const geometries = [boxGeo, cylinderGeo, sphereGeo, coneGeo];

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c3f21, roughness: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3f2417, roughness: 0.82 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.58 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0x92400e,
    emissiveIntensity: 0.28,
    roughness: 0.42,
  });
  const warmLightMat = new THREE.MeshStandardMaterial({
    color: 0xffd38a,
    emissive: 0xffa62b,
    emissiveIntensity: 1.7,
    roughness: 0.24,
  });
  const fireMat = new THREE.MeshStandardMaterial({
    color: 0xff8a3d,
    emissive: 0xff5a1f,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xffb45f,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.28,
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 0.65,
  });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.62 });
  const materials = [woodMat, darkWoodMat, stoneMat, snowMat, pineMat, redMat, goldMat, warmLightMat, fireMat, haloMat, iceMat, clothMat];

  const addMesh = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0]
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rotation);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const groundY = (z: number, lateral: number) => {
    const bank = Math.pow(Math.min(Math.abs(lateral), TRACK_HALF_WIDTH * 1.9) / TRACK_HALF_WIDTH, 2.4) * 1.95;
    return trackElevationY(z, curve) + bank;
  };

  const worldPosition = (z: number, lateral: number, yOffset = 0): [number, number, number] => [
    trackCenterX(z, curve) + lateral,
    groundY(z, lateral) + yOffset,
    z,
  ];

  const addAt = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    z: number,
    lateral: number,
    yOffset: number,
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0]
  ) => addMesh(parent, geometry, material, worldPosition(z, lateral, yOffset), scale, rotation);

  const has = (id: VillageNodeId) => nodeIds.includes(id);
  const finishZ = trackLength - 10;

  if (has('lit_lanterns')) {
    [-52, -30, -8, 12].forEach((offset, index) => {
      const z = finishZ + offset;
      const side = index % 2 === 0 ? -1 : 1;
      const lateral = side * (TRACK_HALF_WIDTH + 2.4);
      addAt(group, cylinderGeo, darkWoodMat, z, lateral, 1.75, [0.11, 3.5, 0.11]);
      addAt(group, sphereGeo, warmLightMat, z, lateral - side * 0.55, 3.45, [0.36, 0.36, 0.36]);
      addAt(group, sphereGeo, haloMat, z, lateral - side * 0.55, 3.45, [0.72, 0.72, 0.72]);
    });
  }

  if (has('cocoa_stall')) {
    const z = finishZ - 14;
    const lateral = -(TRACK_HALF_WIDTH + 2.3);
    addAt(group, boxGeo, woodMat, z, lateral, 0.72, [4.3, 1.42, 1.7]);
    addAt(group, boxGeo, redMat, z, lateral, 2.58, [4.85, 0.3, 2.3], [0, 0, 0.08]);
    addAt(group, boxGeo, redMat, z - 1.02, lateral, 2.08, [4.9, 0.72, 0.16]);
    [-1.85, 1.85].forEach((dx) => {
      addAt(group, cylinderGeo, darkWoodMat, z - 0.76, lateral + dx, 1.35, [0.09, 2.7, 0.09]);
    });
    [-0.9, 0, 0.9].forEach((dx) => {
      addAt(group, cylinderGeo, warmLightMat, z - 0.55, lateral + dx, 1.55, [0.16, 0.28, 0.16]);
    });
    addAt(group, boxGeo, snowMat, z, lateral, 2.83, [4.55, 0.16, 2.1]);
  }

  if (has('bridge_repair')) {
    const z = finishZ - 45;
    const lateral = TRACK_HALF_WIDTH + 5.4;
    for (let i = 0; i < 5; i++) {
      addAt(group, boxGeo, woodMat, z + i * 0.72 - 1.45, lateral, 0.38 + Math.sin((i / 4) * Math.PI) * 0.35, [0.58, 0.18, 3.8], [0, 0, 0.04]);
    }
    addAt(group, boxGeo, darkWoodMat, z, lateral - 1.8, 0.98, [3.8, 0.18, 0.16]);
    addAt(group, boxGeo, darkWoodMat, z, lateral + 1.8, 0.98, [3.8, 0.18, 0.16]);
  }

  if (has('tree_decor')) {
    const z = finishZ - 2;
    const lateral = -(TRACK_HALF_WIDTH + 5.8);
    addAt(group, cylinderGeo, darkWoodMat, z, lateral, 0.55, [0.22, 1.1, 0.22]);
    addAt(group, coneGeo, pineMat, z, lateral, 2.05, [1.75, 3.1, 1.75]);
    addAt(group, coneGeo, snowMat, z, lateral, 3.0, [1.1, 1.45, 1.1]);
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.4;
      addMesh(
        group,
        sphereGeo,
        i % 2 === 0 ? goldMat : warmLightMat,
        [
          trackCenterX(z, curve) + lateral + Math.cos(angle) * 0.95,
          groundY(z, lateral) + 1.55 + i * 0.22,
          z + Math.sin(angle) * 0.95,
        ],
        [0.13, 0.13, 0.13]
      );
    }
  }

  if (has('resident_returns')) {
    const z = finishZ - 13;
    const lateral = TRACK_HALF_WIDTH + 4.7;
    [-0.65, 0.65].forEach((offset, index) => {
      addAt(group, cylinderGeo, index === 0 ? redMat : clothMat, z + offset, lateral + offset * 0.5, 0.88, [0.28, 1.15, 0.28]);
      addAt(group, sphereGeo, snowMat, z + offset, lateral + offset * 0.5, 1.58, [0.25, 0.25, 0.25]);
    });
  }

  if (has('tower_bell')) {
    const z = finishZ + 8;
    const lateral = TRACK_HALF_WIDTH + 8.2;
    addAt(group, boxGeo, stoneMat, z, lateral, 2.2, [2.2, 4.4, 2.2]);
    addAt(group, boxGeo, woodMat, z, lateral, 4.65, [2.7, 0.55, 2.7]);
    addAt(group, coneGeo, redMat, z, lateral, 5.6, [1.9, 1.55, 1.9]);
    addAt(group, sphereGeo, goldMat, z, lateral, 4.05, [0.45, 0.45, 0.45]);
    addAt(group, sphereGeo, warmLightMat, z, lateral - 0.9, 2.45, [0.28, 0.34, 0.2]);
  }

  if (has('firewood_stack')) {
    const z = finishZ - 31;
    const lateral = TRACK_HALF_WIDTH + 3.8;
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 4 - row; i++) {
        addAt(
          group,
          cylinderGeo,
          woodMat,
          z + i * 0.42 - row * 0.18,
          lateral,
          0.24 + row * 0.32,
          [0.15, 1.15, 0.15],
          [Math.PI / 2, 0, 0]
        );
      }
    }
  }

  if (has('market_awning')) {
    const z = finishZ - 39;
    const lateral = -(TRACK_HALF_WIDTH + 8.8);
    addAt(group, boxGeo, woodMat, z, lateral, 0.62, [3.0, 1.2, 1.55]);
    addAt(group, boxGeo, clothMat, z, lateral, 2.05, [3.5, 0.24, 2.0], [0, 0, -0.08]);
    addAt(group, sphereGeo, goldMat, z - 0.65, lateral, 1.35, [0.24, 0.24, 0.24]);
    addAt(group, sphereGeo, redMat, z + 0.15, lateral, 1.35, [0.24, 0.24, 0.24]);
  }

  if (has('star_garland')) {
    const z = finishZ - 5;
    const left = -(TRACK_HALF_WIDTH + 1.7);
    const right = TRACK_HALF_WIDTH + 1.7;
    addAt(group, cylinderGeo, darkWoodMat, z, left, 2.1, [0.1, 4.2, 0.1]);
    addAt(group, cylinderGeo, darkWoodMat, z, right, 2.1, [0.1, 4.2, 0.1]);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const lateral = left + (right - left) * t;
      const sag = Math.sin(t * Math.PI) * -0.65;
      addAt(group, sphereGeo, i % 2 === 0 ? warmLightMat : iceMat, z, lateral, 4.05 + sag, [0.14, 0.14, 0.14]);
    }
  }

  if (has('bench_circle')) {
    const z = finishZ + 7;
    const lateral = -(TRACK_HALF_WIDTH + 5.7);
    addAt(group, cylinderGeo, stoneMat, z, lateral, 0.22, [0.9, 0.44, 0.9]);
    addAt(group, coneGeo, fireMat, z, lateral, 0.88, [0.48, 1.0, 0.48]);
    [-1.9, 1.9].forEach((offset) => {
      addAt(group, boxGeo, woodMat, z + offset, lateral, 0.42, [1.55, 0.24, 0.52], [0, 0.15 * Math.sign(offset), 0]);
      [-0.55, 0.55].forEach((dx) => {
        addAt(group, cylinderGeo, darkWoodMat, z + offset, lateral + dx, 0.16, [0.07, 0.32, 0.07]);
      });
    });
  }

  if (has('rink_lights')) {
    const z = finishZ + 6;
    const lateral = TRACK_HALF_WIDTH + 6.2;
    addAt(group, cylinderGeo, iceMat, z, lateral, 0.08, [2.4, 0.08, 1.55]);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      addMesh(
        group,
        sphereGeo,
        warmLightMat,
        [
          trackCenterX(z, curve) + lateral + Math.cos(angle) * 2.2,
          groundY(z, lateral) + 0.55,
          z + Math.sin(angle) * 1.45,
        ],
        [0.13, 0.13, 0.13]
      );
    }
  }

  if (has('village_square')) {
    const z = finishZ + 28;
    const lateral = -8.5;
    addAt(group, cylinderGeo, stoneMat, z, lateral, 0.2, [1.35, 0.4, 1.35]);
    addAt(group, coneGeo, fireMat, z, lateral, 1.02, [0.72, 1.55, 0.72]);
    [lateral - 5.2, lateral + 5.2].forEach((postLateral) => {
      addAt(group, cylinderGeo, darkWoodMat, z, postLateral, 2.0, [0.1, 4.0, 0.1]);
    });
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const postLateral = lateral - 5.2 + 10.4 * t;
      addAt(group, sphereGeo, i % 2 === 0 ? goldMat : warmLightMat, z, postLateral, 3.8 - Math.sin(t * Math.PI) * 0.5, [0.15, 0.15, 0.15]);
    }
  }

  return {
    group,
    dispose: () => {
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}
