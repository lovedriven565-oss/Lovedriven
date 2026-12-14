import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { createRng } from '../data/gameData';
import { loadNormalizedGlbScene } from '../engine/glbAssets';
import { createSnowParticleTexture } from '../engine/proceduralTextures';
import { clamp, mix, roadX, roadY, windowAt } from './course';
import {
  FINALE_GLIDE_END,
  FINALE_LANTERNS,
  FINALE_LIP,
  lightRoadX,
  PURSUIT_BARRICADE,
  PURSUIT_ICE_PATCHES,
  TRAIN_HAZARDS,
  TRAIN_PASSENGERS,
  type PlaygroundMode,
} from './playground';
import { riderY, type Race } from './race';

function tangent(z: number) {
  return Math.atan2(roadX(z + 2, 0, false) - roadX(z - 2, 0, false), 4);
}

function place(object: THREE.Object3D, z: number, x: number, yOffset = 0, high = false) {
  object.position.set(roadX(z, x, high), roadY(z, x, high) + yOffset, z);
  object.rotation.y = tangent(z);
}

function strip(
  start: number,
  end: number,
  centerX: (z: number) => number,
  halfWidth: number,
  yOffset: number,
  material: THREE.Material,
  step = 4,
) {
  const rows = Math.max(2, Math.ceil((end - start) / step));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const z = mix(start, end, row / rows);
    const x = centerX(z);
    for (const side of [-1, 1]) {
      const lx = x + side * halfWidth;
      positions.push(roadX(z, lx, false), roadY(z, lx, false) + yOffset, z);
      uvs.push(side < 0 ? 0 : 1, z / 20);
    }
    if (row) {
      const i = row * 2;
      indices.push(i - 2, i - 1, i, i - 2, i, i + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function materials() {
  return {
    wood: new THREE.MeshLambertMaterial({ color: 0x8f4b25 }),
    darkWood: new THREE.MeshLambertMaterial({ color: 0x40251a }),
    runner: new THREE.MeshLambertMaterial({ color: 0xd7f5ff }),
    coat: new THREE.MeshLambertMaterial({ color: 0xd6422c }),
    coatBlue: new THREE.MeshLambertMaterial({ color: 0x2477c9 }),
    skin: new THREE.MeshLambertMaterial({ color: 0xffd4aa }),
    gold: new THREE.MeshBasicMaterial({ color: 0xffd66e }),
    snow: new THREE.MeshLambertMaterial({ color: 0xeef8ff }),
  };
}

function miniSled(mats: ReturnType<typeof materials>, coat: THREE.Material, accent = 0xffd66e) {
  const group = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 1.65), mats.wood);
  hull.position.y = 0.42;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.34), mats.darkWood);
  nose.position.set(0, 0.52, 0.92);
  nose.rotation.x = -0.28;
  group.add(hull, nose);
  for (const side of [-1, 1]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 1.95), mats.runner);
    runner.position.set(side * 0.48, 0.18, 0);
    group.add(runner);
  }
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.48, 4, 8), coat);
  body.position.set(0, 0.91, -0.12);
  body.rotation.x = 0.24;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), mats.skin);
  head.position.set(0, 1.31, 0.02);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), new THREE.MeshBasicMaterial({ color: accent }));
  lamp.position.set(-0.38, 0.64, 0.76);
  group.add(body, head, lamp);
  return group;
}

function waitingPassenger(mats: ReturnType<typeof materials>, risky: boolean) {
  const group = new THREE.Group();
  const coat = risky ? mats.coatBlue : mats.coat;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.68, 4, 10), coat);
  body.position.y = 0.88;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), mats.skin);
  head.position.y = 1.48;
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mats.gold);
  lamp.position.set(0.37, 0.9, 0.18);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.88, 0.035, 6, 28),
    new THREE.MeshBasicMaterial({ color: risky ? 0x86f7ff : 0xffd66e, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.09;
  group.add(body, head, lamp, ring);
  return group;
}

function fallbackGuardian() {
  const group = new THREE.Group();
  const ice = new THREE.MeshLambertMaterial({ color: 0x79dff2, emissive: 0x073c54, emissiveIntensity: 0.45 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.88, 1.5, 5, 10), ice);
  body.position.y = 1.45;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 9), ice);
  head.position.set(0, 2.65, 0.18);
  group.add(body, head);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.35, 7), ice);
    arm.position.set(side * 0.96, 1.38, 0.2);
    arm.rotation.z = side * 0.5;
    group.add(arm);
  }
  return group;
}

export async function buildPlaygroundScene(scene: THREE.Scene, mode: PlaygroundMode) {
  if (!mode.enabled) return null;
  const root = new THREE.Group();
  scene.add(root);
  const mats = materials();
  const rng = createRng(5707);
  const snowTexture = createSnowParticleTexture();

  const [guardianAsset, barricadeAsset, chainSledAsset, chainRiderAsset, passengerAsset] = await Promise.all([
    mode.pursuit ? loadNormalizedGlbScene('/models/ice_guardian.glb', 3.8) : null,
    mode.pursuit ? loadNormalizedGlbScene('/models/snow_barricade.glb', 2.2) : null,
    mode.train ? loadNormalizedGlbScene('/models/sled_hero.glb', 0.58) : null,
    mode.train ? loadNormalizedGlbScene('/models/hero_rider.glb', 0.76) : null,
    mode.train ? loadNormalizedGlbScene('/models/village_spectator.glb', 1.02) : null,
  ]);

  const passengerNodes: THREE.Group[] = [];
  if (mode.train) {
    for (const passenger of TRAIN_PASSENGERS) {
      const node = new THREE.Group();
      if (passengerAsset) {
        const person = skeletonClone(passengerAsset.object);
        person.rotation.y = Math.PI;
        node.add(person);
      } else {
        node.add(waitingPassenger(mats, passenger.risky));
      }
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.9, 0.035, 6, 28),
        new THREE.MeshBasicMaterial({ color: passenger.risky ? 0x86f7ff : 0xffd66e, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.09;
      node.add(ring);
      place(node, passenger.z, passenger.x, 0.02);
      passengerNodes.push(node);
      root.add(node);
    }
  }

  const hazardNodes: THREE.Group[] = [];
  if (mode.train) {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const flagMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });
    for (const hazard of TRAIN_HAZARDS) {
      const group = new THREE.Group();
      const rock = new THREE.Mesh(rockGeo, mats.snow);
      rock.scale.set(hazard.radius * 0.9, hazard.radius * 0.62, hazard.radius * 0.82);
      rock.position.y = hazard.radius * 0.42;
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.75, 5), flagMat);
      flag.position.set(0, hazard.radius + 0.72, 0);
      group.add(rock, flag);
      place(group, hazard.z, hazard.x, 0.01);
      hazardNodes.push(group);
      root.add(group);
    }
  }

  const patchMeshes: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }> = [];
  if (mode.pursuit) {
    for (const patch of PURSUIT_ICE_PATCHES) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x55dcff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = strip(patch.start, patch.end, () => patch.x, patch.halfWidth, 0.18, material, 3);
      patchMeshes.push({ mesh, material });
      root.add(mesh);
    }
  }

  let barricade: THREE.Object3D | null = null;
  if (mode.pursuit) {
    if (barricadeAsset) {
      barricade = barricadeAsset.object;
    } else {
      const fallback = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 0.9), mats.snow);
        block.position.set((i - 2) * 0.92, 0.42 + (i % 2) * 0.22, 0);
        fallback.add(block);
      }
      barricade = fallback;
    }
    place(barricade, PURSUIT_BARRICADE.z, PURSUIT_BARRICADE.x, 0.02);
    root.add(barricade);
  }

  const guardian = guardianAsset?.object ?? fallbackGuardian();
  const guardianMaterials: THREE.Material[] = [];
  guardian.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      const material = object.material.clone();
      material.transparent = true;
      material.opacity = 0;
      material.depthWrite = false;
      object.material = material;
      guardianMaterials.push(material);
    }
  });
  const guardianMixer = guardianAsset?.animations.length ? new THREE.AnimationMixer(guardian) : null;
  if (guardianAsset?.animations.length) guardianMixer?.clipAction(guardianAsset.animations[0]).play();
  guardian.visible = false;
  root.add(guardian);
  const guardianLight = new THREE.PointLight(0x72eaff, 0, 12);
  guardian.add(guardianLight);

  const omenSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 5; i++) {
    const material = new THREE.SpriteMaterial({
      map: snowTexture,
      color: 0x9beeff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    omenSprites.push(sprite);
    root.add(sprite);
  }

  const powderSprites: Array<{ sprite: THREE.Sprite; seed: number; side: number }> = [];
  for (let i = 0; i < 18; i++) {
    const material = new THREE.SpriteMaterial({
      map: snowTexture,
      color: i % 3 ? 0xffffff : 0xcfeeff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    powderSprites.push({ sprite, seed: rng(), side: i % 2 ? 1 : -1 });
    root.add(sprite);
  }

  const sledNodes = Array.from({ length: 6 }, (_, i) => {
    const node = new THREE.Group();
    if (chainSledAsset && chainRiderAsset) {
      const sled = chainSledAsset.object.clone(true);
      sled.rotation.y = Math.PI / 2;
      sled.scale.y *= 0.75;
      const rider = skeletonClone(chainRiderAsset.object);
      rider.position.set(0, 0.26, -0.16);
      node.add(sled, rider);
    } else {
      node.add(miniSled(mats, i % 2 ? mats.coatBlue : mats.coat, i % 2 ? 0x83f7ff : 0xffd66e));
    }
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 8, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0x83f7ff : 0xffd66e }),
    );
    lamp.position.set(-0.34, 0.5, 0.52);
    node.add(lamp);
    node.scale.setScalar(0.72);
    node.visible = false;
    root.add(node);
    return node;
  });
  const ropePositions = new Float32Array(6 * 2 * 3);
  const ropeGeometry = new THREE.BufferGeometry();
  ropeGeometry.setAttribute('position', new THREE.BufferAttribute(ropePositions, 3));
  const rope = new THREE.LineSegments(
    ropeGeometry,
    new THREE.LineBasicMaterial({ color: 0xffd996, transparent: true, opacity: 0.72 }),
  );
  rope.frustumCulled = false;
  rope.visible = false;
  root.add(rope);

  const wallSprites: Array<{ sprite: THREE.Sprite; seed: number; x: number }> = [];
  for (let i = 0; i < 9; i++) {
    const material = new THREE.SpriteMaterial({
      map: snowTexture,
      color: 0xf4fbff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    wallSprites.push({ sprite, seed: rng(), x: (i - 4) * 1.65 });
    root.add(sprite);
  }

  const lanternNodes: Array<{
    group: THREE.Group;
    crystal: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
    ring: THREE.Mesh;
  }> = [];
  if (mode.finale) {
    for (const lantern of FINALE_LANTERNS) {
      const group = new THREE.Group();
      const material = new THREE.MeshStandardMaterial({
        color: 0x91f7ff,
        emissive: 0x0e7490,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.15,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), material);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.035, 6, 32),
        new THREE.MeshBasicMaterial({ color: 0x9cf8ff, transparent: true, opacity: 0.56, depthWrite: false }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.9;
      group.add(crystal, ring);
      place(group, lantern.z, lantern.x, 1.35);
      lanternNodes.push({ group, crystal, ring });
      root.add(group);
    }
  }

  const lightMaterial = new THREE.MeshBasicMaterial({
    color: 0x24d7ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lightCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe69a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lightRibbon = strip(FINALE_LIP, FINALE_GLIDE_END, lightRoadX, 2.45, 1.72, lightMaterial, 1.5);
  const lightCore = strip(FINALE_LIP, FINALE_GLIDE_END, lightRoadX, 0.28, 1.81, lightCoreMaterial, 1.5);
  const edgeMaterial = new THREE.MeshBasicMaterial({
    color: 0x9df9ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const leftEdge = strip(FINALE_LIP, FINALE_GLIDE_END, (z) => lightRoadX(z) + 2.35, 0.11, 1.86, edgeMaterial, 1.5);
  const rightEdge = strip(FINALE_LIP, FINALE_GLIDE_END, (z) => lightRoadX(z) - 2.35, 0.11, 1.86, edgeMaterial, 1.5);
  root.add(lightRibbon, lightCore, leftEdge, rightEdge);

  const lightPointCount = 90;
  const lightPositions = new Float32Array(lightPointCount * 3);
  for (let i = 0; i < lightPointCount; i++) {
    const z = mix(FINALE_LIP, FINALE_GLIDE_END, i / (lightPointCount - 1));
    const x = lightRoadX(z) + (rng() - 0.5) * 4.4;
    lightPositions[i * 3] = roadX(z, x, false);
    lightPositions[i * 3 + 1] = roadY(z, x, false) + 0.7 + rng() * 2.8;
    lightPositions[i * 3 + 2] = z;
  }
  const lightPointsGeometry = new THREE.BufferGeometry();
  lightPointsGeometry.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
  const lightPointsMaterial = new THREE.PointsMaterial({
    color: 0xb7fbff,
    map: snowTexture,
    size: 0.42,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lightPoints = new THREE.Points(lightPointsGeometry, lightPointsMaterial);
  lightPoints.frustumCulled = false;
  root.add(lightPoints);

  function updateTrain(r: Race, clock: number) {
    const train = r.playground?.train;
    if (!train) {
      rope.visible = false;
      sledNodes.forEach((node) => { node.visible = false; });
      passengerNodes.forEach((node) => { node.visible = false; });
      hazardNodes.forEach((node) => { node.visible = false; });
      return;
    }

    passengerNodes.forEach((node, i) => {
      const passenger = train.passengers[i];
      node.visible = !!passenger && !passenger.taken && !passenger.missed && passenger.z > r.z - 34 && passenger.z < r.z + 285;
      if (node.visible) {
        const ring = node.children[node.children.length - 1];
        ring.scale.setScalar(1 + 0.12 * Math.sin(clock * 5 + i));
        node.position.y = roadY(passenger.z, passenger.x, false) + 0.03 + 0.055 * Math.sin(clock * 4 + i);
      }
    });
    hazardNodes.forEach((node, i) => {
      node.visible = Math.abs(TRAIN_HAZARDS[i].z - r.z) < 260;
    });

    const byId = new Map<number, typeof train.chain[number]>();
    for (const link of train.chain) byId.set(link.id, link);
    for (const link of train.lostLinks) byId.set(link.id, link);
    sledNodes.forEach((node, id) => {
      const link = byId.get(id);
      if (!link || link.z < -10 || link.lostAge > 7 || Math.abs(link.z - r.z) > 95) {
        node.visible = false;
        return;
      }
      node.visible = true;
      node.position.set(roadX(link.z, link.x, link.high), link.y + 0.035, link.z);
      const wobble = link.lost ? Math.min(1.2, link.lostAge * 2.4) : 0;
      node.rotation.set(
        wobble * 0.55,
        tangent(link.z) - link.swing * 0.11,
        clamp(-link.swing * 0.32, -0.55, 0.55) + wobble * Math.sin(clock * 8 + id) * 0.3,
        'YXZ',
      );
    });

    let segments = 0;
    if (train.chain.length) {
      let px = roadX(r.z, r.x, r.high);
      let py = riderY(r) + 0.42;
      let pz = r.z - 0.72;
      for (const link of train.chain) {
        const lx = roadX(link.z, link.x, link.high);
        const ly = link.y + 0.44;
        const lz = link.z + 0.7;
        ropePositions[segments * 6] = px;
        ropePositions[segments * 6 + 1] = py;
        ropePositions[segments * 6 + 2] = pz;
        ropePositions[segments * 6 + 3] = lx;
        ropePositions[segments * 6 + 4] = ly;
        ropePositions[segments * 6 + 5] = lz;
        segments++;
        px = lx;
        py = ly;
        pz = lz - 1.25;
      }
    }
    rope.visible = segments > 0;
    ropeGeometry.setDrawRange(0, segments * 2);
    ropeGeometry.attributes.position.needsUpdate = true;
  }

  function updatePursuit(r: Race, clock: number, dt: number) {
    const pursuit = r.playground?.pursuit;
    const active = !!pursuit?.started && !pursuit.finished && pursuit.threat > 0.1;
    guardian.visible = active;
    if (pursuit && active) {
      const side = pursuit.pursuerX >= r.x ? 1 : -1;
      const z = r.z + mix(9, 3.2, pursuit.threat);
      const x = r.x + side * mix(5.8, 2.25, pursuit.threat);
      place(guardian, z, x, 0.03);
      guardian.rotation.y += Math.PI;
      guardian.position.y += Math.abs(Math.sin(clock * 7)) * 0.14 * pursuit.threat;
      guardian.scale.setScalar(0.5 + pursuit.threat * 0.28);
      for (const material of guardianMaterials) material.opacity = 0.14 + pursuit.threat * 0.46;
      guardianLight.intensity = 2 + pursuit.threat * 12;
      guardianMixer?.update(dt);
    }

    patchMeshes.forEach(({ mesh, material }, i) => {
      const patch = pursuit?.patches[i];
      mesh.visible = !patch || Math.abs((PURSUIT_ICE_PATCHES[i].start + PURSUIT_ICE_PATCHES[i].end) / 2 - r.z) < 300;
      material.opacity = patch?.pursuerSprung ? 0.16 : 0.34 + 0.08 * Math.sin(clock * 3 + i);
    });
    if (barricade) barricade.visible = Math.abs(PURSUIT_BARRICADE.z - r.z) < 310;

    omenSprites.forEach((sprite, i) => {
      const threat = pursuit?.started && !pursuit.finished ? pursuit.threat : 0;
      sprite.visible = threat > 0.2;
      if (!pursuit || !sprite.visible) return;
      const spread = 1.8 + i * 0.62;
      const z = r.z + 2.8 + (i % 2) * 1.1;
      const x = r.x + (i - 2) * 0.42 * spread;
      sprite.position.set(roadX(z, x, r.high), roadY(z, x, r.high) + 0.5 + i * 0.18, z);
      const scale = (1.2 + i * 0.42) * (0.7 + threat);
      sprite.scale.set(scale * 1.8, scale, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = 0.18 * threat * (1 - i * 0.11);
    });
  }

  function updateAvalanche(r: Race, clock: number) {
    const avalanche = r.playground?.avalanche;
    const active = !!avalanche?.started && !avalanche.finished;
    const threat = active ? avalanche.threat : 0;
    powderSprites.forEach(({ sprite, seed, side }, i) => {
      sprite.visible = active && threat > 0.06;
      if (!sprite.visible || !avalanche) return;
      const laneOffset = 5 + seed * 78 - threat * 19;
      const z = r.z + laneOffset;
      const edge = mix(10.4, 2.7, threat) + seed * 1.35;
      const x = side * edge + Math.sin(clock * (0.7 + seed) + i) * (0.8 + threat * 1.2);
      const y = roadY(z, clamp(x, -10, 10), false) + 0.8 + seed * 4.2;
      sprite.position.set(roadX(z, clamp(x, -10, 10), false), y, z);
      const scale = (7 + seed * 11) * (0.45 + threat * 0.9);
      sprite.scale.set(scale * 1.4, scale, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = threat * (0.14 + seed * 0.18) * windowAt(z, r.z - 12, r.z + 92, 20);
    });

    wallSprites.forEach(({ sprite, seed, x }, i) => {
      const distance = avalanche?.distance ?? 99;
      const visible = active && distance < 14;
      sprite.visible = visible;
      if (!visible || !avalanche) return;
      const pressure = clamp((14 - distance) / 12, 0, 1);
      const z = r.z - distance + 1.2 + seed * 3.2;
      const lx = x * (0.8 + pressure * 0.5) + Math.sin(clock * (1.1 + seed) + i) * 0.8;
      sprite.position.set(roadX(z, lx, r.high), roadY(z, lx, r.high) + 0.4 + seed * 3.4 + pressure * 1.2, z);
      const scale = 4.5 + seed * 7 + pressure * 8;
      sprite.scale.set(scale * 1.45, scale, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = pressure * (0.12 + seed * 0.15);
    });
  }

  function updateFinale(r: Race, clock: number) {
    const finale = r.playground?.finale;
    lanternNodes.forEach((node, i) => {
      const lantern = finale?.lanterns[i];
      const source = FINALE_LANTERNS[i];
      node.group.visible = !!lantern && source.z > r.z - 32 && source.z < r.z + 285;
      if (!lantern || !node.group.visible) return;
      node.group.rotation.y += 0.018;
      node.group.position.y = roadY(source.z, source.x, false) + 1.35 + Math.sin(clock * 3.4 + i) * 0.13;
      const material = node.crystal.material;
      if (lantern.hit) {
        material.color.set(0xffe59a);
        material.emissive.set(0xff9d2e);
        material.emissiveIntensity = 1.8;
      } else if (lantern.missed) {
        material.color.set(0x395b74);
        material.emissive.set(0x071522);
        material.emissiveIntensity = 0.25;
      }
      node.ring.scale.setScalar(1 + 0.11 * Math.sin(clock * 4.5 + i));
    });

    const hits = finale?.hits ?? 0;
    const charged = clamp(hits / 2, 0, 1);
    const near = windowAt(r.z, FINALE_LIP - 190, FINALE_GLIDE_END + 45, 45);
    const active = finale?.gliding ? 1 : 0;
    const unlocked = finale?.unlocked ? 1 : 0;
    lightMaterial.opacity = near * (0.018 * charged + unlocked * 0.055 + active * 0.095) * (0.82 + 0.18 * Math.sin(clock * 5));
    lightCoreMaterial.opacity = near * (unlocked * 0.15 + active * 0.3) * (0.84 + 0.16 * Math.sin(clock * 7));
    edgeMaterial.opacity = near * (unlocked * 0.2 + active * 0.34) * (0.84 + 0.16 * Math.sin(clock * 6));
    lightPointsMaterial.opacity = near * (unlocked * 0.24 + active * 0.42);
    lightRibbon.visible = lightCore.visible = leftEdge.visible = rightEdge.visible = lightPoints.visible = lightMaterial.opacity > 0.004 || lightCoreMaterial.opacity > 0.004;
  }

  function update(r: Race, clock: number, dt: number) {
    updateTrain(r, clock);
    updatePursuit(r, clock, dt);
    updateAvalanche(r, clock);
    updateFinale(r, clock);
  }

  function dispose() {
    guardianAsset?.dispose();
    barricadeAsset?.dispose();
    chainSledAsset?.dispose();
    chainRiderAsset?.dispose();
    passengerAsset?.dispose();
    root.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.LineSegments) {
        object.geometry?.dispose();
        const matsToDispose = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of matsToDispose) material?.dispose();
      }
      if (object instanceof THREE.Sprite) object.material.dispose();
    });
    snowTexture.dispose();
    scene.remove(root);
  }

  return { update, dispose };
}
