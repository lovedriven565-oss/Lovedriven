import * as THREE from 'three';

export const GLB_ASSET_PATHS = {
  sledHero: '/models/sled_hero.glb',
  alpineChalet: '/models/alpine_chalet.glb',
  canyonGate: '/models/canyon_gate.glb',
  finishArch: '/models/finish_arch.glb',
  snowyPineHero: '/models/snowy_pine_hero.glb',
  heroRider: '/models/hero_rider.glb',
  frozenWaterfall: '/models/frozen_waterfall.glb',
  clockTower: '/models/clock_tower.glb',
  iceBridge: '/models/ice_bridge.glb',
  cocoaFire: '/models/cocoa_fire.glb',
  finishPodium: '/models/finish_podium.glb',
  crystalCluster: '/models/crystal_cluster.glb',
  iceGuardian: '/models/ice_guardian.glb',
  villageSpectator: '/models/village_spectator.glb',
  snowFoxMascot: '/models/snow_fox_mascot.glb',
  villageLantern: '/models/village_lantern.glb',
  snowman: '/models/snowman.glb',
  snowBarricade: '/models/snow_barricade.glb',
  marketStall: '/models/market_stall.glb',
  villageTree: '/models/village_tree.glb',
  skiLiftTower: '/models/ski_lift_tower.glb',
  treeGrove: '/models/tree_grove.glb',
  villageClutter: '/models/village_clutter.glb',
} as const;

type SharedGltfLoader = InstanceType<typeof import('three/addons/loaders/GLTFLoader.js').GLTFLoader>;
let sharedLoaderPromise: Promise<SharedGltfLoader> | null = null;

export function getSharedGltfLoader(): Promise<SharedGltfLoader> {
  sharedLoaderPromise ??= Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    return loader;
  });
  return sharedLoaderPromise;
}

/**
 * Loads an optional .glb model (e.g. generated in Mesh AI / Meshy),
 * normalizes its pivot so bottom-center sits at (0, 0, 0),
 * scales uniformly to `targetHeight`, and enables shadows.
 * Returns null gracefully if the file is not present.
 */
export async function loadNormalizedGlbModel(
  url: string,
  targetHeight: number
): Promise<THREE.Group | null> {
  try {
    const probe = await fetch(url, { method: 'HEAD' });
    if (!probe.ok) return null;

    const loader = await getSharedGltfLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    if (!root) return null;

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const safeHeight = Math.max(0.001, size.y);
    const scale = targetHeight / safeHeight;

    const container = new THREE.Group();
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    container.add(root);
    return container;
  } catch {
    return null;
  }
}

export interface NormalizedGlbScene {
  object: THREE.Group;
  animations: THREE.AnimationClip[];
  dispose: () => void;
}

export async function loadNormalizedGlbScene(
  url: string,
  targetHeight: number,
  optional = true
): Promise<NormalizedGlbScene | null> {
  try {
    if (optional && !(await fetch(url, { method: 'HEAD' })).ok) return null;

    const loader = await getSharedGltfLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    if (!root) return null;

    root.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = targetHeight / Math.max(0.001, size.y);
    const container = new THREE.Group();
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    container.add(root);

    return {
      object: container,
      animations: gltf.animations,
      dispose: () => disposeGlbObject(container),
    };
  } catch {
    return null;
  }
}

export interface NormalizedGlbMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  dispose: () => void;
}

export async function loadNormalizedGlbMesh(
  url: string,
  targetHeight: number
): Promise<NormalizedGlbMesh | null> {
  const container = await loadNormalizedGlbModel(url, targetHeight);
  if (!container) return null;

  container.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  container.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshes.push(child as THREE.Mesh);
    }
  });
  const sourceMesh = meshes[0];
  if (!sourceMesh || Array.isArray(sourceMesh.material)) {
    disposeGlbObject(container);
    return null;
  }

  return {
    geometry: sourceMesh.geometry,
    material: sourceMesh.material,
    localMatrix: sourceMesh.matrixWorld.clone(),
    dispose: () => disposeGlbObject(container),
  };
}

export function disposeGlbObject(root: THREE.Object3D, releaseImages=false): void {
  // Cloned meshes may share an image. Only the owner of the whole scene
  // may close its bitmaps, and only after their last use.
  const images=new Set<ImageBitmap>();
  const textures=new Set<THREE.Texture>();
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat) => {
        if (!mat) return;
        const std = mat as THREE.MeshStandardMaterial;
        for(const map of [std.map,std.normalMap,std.roughnessMap,std.metalnessMap,std.emissiveMap,std.aoMap]){
          if(map)textures.add(map);
        }
        mat.dispose();
      });
    }
  });
  textures.forEach(texture=>{
    if(releaseImages && typeof ImageBitmap!=='undefined' && texture.image instanceof ImageBitmap)
      images.add(texture.image);
    texture.dispose();
  });
  images.forEach(image=>image.close());
}
