import * as THREE from 'three';
import {
  TRACK_CONFIGS,
  TRACK_HALF_WIDTH,
  TrackCurveParams,
  computeZoneProgress,
  createRng,
  getTrackCurveParams,
  hashSeed,
  iceRutOffsetX,
  trackCenterX,
  trackElevationY,
} from '../data/gameData';
import { TrackModeId } from '../types/game';
import {
  createFinishBannerTexture,
  createRacingClubBannerTexture,
  createGlacialIceAlbedoTexture,
  createGlacialIceNormalTexture,
  createGlacialIceRoughnessTexture,
  createIceRutTexture,
  createRockAlbedoTexture,
  createRockNormalTexture,
  createSnowAlbedoTexture,
  createSnowNormalTexture,
  createSnowRoughnessTexture,
  createTimberAlbedoTexture,
  createTimberNormalTexture,
} from './proceduralTextures';

export interface ObstacleRock {
  z: number;
  x: number;
  radius: number;
  hit: boolean;
  nearMissed?: boolean;
}

export interface SpeedGate {
  z: number;
  x: number;
  halfWidth: number;
  passed: boolean;
}

export interface JumpRamp {
  z: number;
  x: number;
  width: number;
  length: number;
  height: number;
}

export interface CollectibleItem {
  id: number;
  kind: 'coin' | 'crystal';
  z: number;
  x: number;
  y: number;
  collected: boolean;
  meshIndex: number;
  falling?: boolean;
  ceilingY?: number;
  fallPhase?: number;
}

export interface BoostPad {
  z: number;
  x: number;
  halfWidth: number;
  triggeredCooldown: number;
}

export interface RollingBoulder {
  z: number;
  baseCx: number;
  amp: number;
  speed: number;
  phase: number;
  radius: number;
  x: number;
  y: number;
  hit: boolean;
  nearMissed: boolean;
  mesh: THREE.Mesh;
}

export interface HeroPinePlacement {
  matrix: THREE.Matrix4;
  sourceIndex: number;
}

export interface TrackWorld {
  group: THREE.Group;
  curve: TrackCurveParams;
  trackLength: number;
  rocks: ObstacleRock[];
  ramps: JumpRamp[];
  speedGates: SpeedGate[];
  boostPads: BoostPad[];
  rollingBoulders: RollingBoulder[];
  collectibles: CollectibleItem[];
  coinInstanced: THREE.InstancedMesh;
  crystalInstanced: THREE.InstancedMesh;
  heroPinePlacements: HeroPinePlacement[];
  proceduralPineMeshes: THREE.InstancedMesh[];
  finishArchMatrix: THREE.Matrix4;
  canyonGateMatrix: THREE.Matrix4;
  frozenWaterfallMatrix: THREE.Matrix4;
  clockTowerMatrix: THREE.Matrix4;
  iceBridgeMatrix: THREE.Matrix4;
  cocoaFireMatrix: THREE.Matrix4;
  finishPodiumMatrix: THREE.Matrix4;
  crystalClusterMatrices: THREE.Matrix4[];
  iceGuardianMatrix: THREE.Matrix4;
  expeditionIceBridgeMatrices: THREE.Matrix4[];
  grabGlacierMatrices: THREE.Matrix4[];
  grabMountainRangeMatrices: THREE.Matrix4[];
  grabCanyonWallMatrices: THREE.Matrix4[];
  grabCliffFaceMatrices: THREE.Matrix4[];
  grabCaveEntranceMatrices: THREE.Matrix4[];
  grabRockArchMatrices: THREE.Matrix4[];
  grabIcebergMatrices: THREE.Matrix4[];
  grabWaterfallMatrices: THREE.Matrix4[];
  grabSnowDriftMatrices: THREE.Matrix4[];
  alpineGrandFirMatrices: THREE.Matrix4[];
  alpineWindsweptPineMatrices: THREE.Matrix4[];
  alpineSnowbankMatrices: THREE.Matrix4[];
  alpineRockOutcropMatrices: THREE.Matrix4[];
  alpineIceCrystalMatrices: THREE.Matrix4[];
  alpineFootbridgeMatrices: THREE.Matrix4[];
  alpineGuesthouseMatrices: THREE.Matrix4[];
  alpineEvergreenChaletMatrices: THREE.Matrix4[];
  crystalTunnelMatrices: THREE.Matrix4[];
  crystalTunnelGateMatrices: THREE.Matrix4[];
  icicleDrops: Array<{ x: number; y: number; z: number; meshIndex: number; phase: number }>;
  icicleInstanced: THREE.InstancedMesh | null;
  spectatorMatrices: THREE.Matrix4[];
  snowFoxMatrix: THREE.Matrix4;
  alpineChaletMatrices: THREE.Matrix4[];
  villageLanternMatrices: THREE.Matrix4[];
  snowmanMatrices: THREE.Matrix4[];
  snowBarricadeMatrices: THREE.Matrix4[];
  marketStallMatrices: THREE.Matrix4[];
  villageTreeMatrices: THREE.Matrix4[];
  skiLiftTowerMatrices: THREE.Matrix4[];
  treeGroveMatrices: THREE.Matrix4[];
  villageClutterMatrices: THREE.Matrix4[];
  proceduralFinishArchMeshes: THREE.Mesh[];
  crystalLightAnchors: THREE.Vector3[];
  lanternLightAnchors: THREE.Vector3[];
  terrainYOffsetAt: (z: number, localX: number) => number;
  dispose: () => void;
}

export function buildTrackWorld(
  seedStr: string,
  trackId: TrackModeId,
  maxAnisotropy: number,
  isSoftwareGl = false
): TrackWorld {
  const cfg = TRACK_CONFIGS[trackId];
  const trackLength = cfg.length;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const curve = getTrackCurveParams(seedStr, trackId);
  const unitSmoothstep = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
  };
  const expeditionLakeOpennessAt = (z: number) =>
    trackId === 'expedition' ? unitSmoothstep((z - 1450) / 200) * (1 - unitSmoothstep((z - 2075) / 185)) : 0;
  const rng = createRng(hashSeed(`${seedStr}_${trackId}_props`));

  const crystalLightAnchors: THREE.Vector3[] = [];
  const lanternLightAnchors: THREE.Vector3[] = [];
  const heroPinePlacements: HeroPinePlacement[] = [];

  // Shared PBR Texture Maps (SRGB albedos + NoColorSpace normals/roughness)
  const snowTex = createSnowAlbedoTexture(maxAnisotropy);
  const snowNormalTex = createSnowNormalTexture(maxAnisotropy);
  const snowRoughnessTex = createSnowRoughnessTexture(maxAnisotropy);

  const glacialAlbedoTex = createGlacialIceAlbedoTexture(maxAnisotropy);
  const glacialNormalTex = createGlacialIceNormalTexture(maxAnisotropy);
  const glacialRoughnessTex = createGlacialIceRoughnessTexture(maxAnisotropy);

  const rockAlbedoTex = createRockAlbedoTexture(maxAnisotropy);
  const rockNormalTex = createRockNormalTexture(maxAnisotropy);

  const timberAlbedoTex = createTimberAlbedoTexture(maxAnisotropy);
  const timberNormalTex = createTimberNormalTexture(maxAnisotropy);

  disposables.push(
    snowTex,
    snowNormalTex,
    snowRoughnessTex,
    glacialAlbedoTex,
    glacialNormalTex,
    glacialRoughnessTex,
    rockAlbedoTex,
    rockNormalTex,
    timberAlbedoTex,
    timberNormalTex
  );

  // 1. Continuous 3-Zone Morphing Alpine Valley Terrain Mesh
  const zSegments = isSoftwareGl ? 400 : 620;
  const xSegments = isSoftwareGl ? 30 : 44;
  const totalWidth = 132;
  const zStart = -55;
  const zEnd = trackLength + 220;

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const colorSnow = new THREE.Color(cfg.snowCenterColor);
  const colorBank = new THREE.Color(cfg.snowBankColor);
  const colorRidge = new THREE.Color(cfg.snowRidgeColor);

  const canyonCenterCol = new THREE.Color(trackId === 'aurora' ? 0x99e9f2 : 0xdcf7ff);
  const canyonBankCol = new THREE.Color(0x4cb5d9);
  const canyonWallCol = new THREE.Color(0x0d3654);

  const villageCenterCol = new THREE.Color(0xf6f0eb);
  const villageBankCol = new THREE.Color(0x8ba3c9);
  const villageRidgeCol = new THREE.Color(0x2d344a);

  const tmpCenter = new THREE.Color();
  const tmpBank = new THREE.Color();
  const tmpRidge = new THREE.Color();
  const tmpColor = new THREE.Color();

  for (let iz = 0; iz <= zSegments; iz++) {
    const zFrac = iz / zSegments;
    const z = zStart + zFrac * (zEnd - zStart);
    const cx = trackCenterX(Math.max(0, z), curve);
    const cy = trackElevationY(z, curve);

    const zp = computeZoneProgress(Math.max(0, z), trackLength, cfg.zoneCutoffs);

    tmpCenter.setRGB(
      colorSnow.r * zp.plateauWeight + canyonCenterCol.r * zp.canyonWeight + villageCenterCol.r * zp.villageWeight,
      colorSnow.g * zp.plateauWeight + canyonCenterCol.g * zp.canyonWeight + villageCenterCol.g * zp.villageWeight,
      colorSnow.b * zp.plateauWeight + canyonCenterCol.b * zp.canyonWeight + villageCenterCol.b * zp.villageWeight
    );

    tmpBank.setRGB(
      colorBank.r * zp.plateauWeight + canyonBankCol.r * zp.canyonWeight + villageBankCol.r * zp.villageWeight,
      colorBank.g * zp.plateauWeight + canyonBankCol.g * zp.canyonWeight + villageBankCol.g * zp.villageWeight,
      colorBank.b * zp.plateauWeight + canyonBankCol.b * zp.canyonWeight + villageBankCol.b * zp.villageWeight
    );

    tmpRidge.setRGB(
      colorRidge.r * zp.plateauWeight + canyonWallCol.r * zp.canyonWeight + villageRidgeCol.r * zp.villageWeight,
      colorRidge.g * zp.plateauWeight + canyonWallCol.g * zp.canyonWeight + villageRidgeCol.g * zp.villageWeight,
      colorRidge.b * zp.plateauWeight + canyonWallCol.b * zp.canyonWeight + villageRidgeCol.b * zp.villageWeight
    );

    for (let ix = 0; ix <= xSegments; ix++) {
      const xFrac = ix / xSegments;
      const localX = (xFrac - 0.5) * totalWidth;
      const absX = Math.abs(localX);

      let yOffset = 0;
      if (absX <= TRACK_HALF_WIDTH) {
        const tNorm = absX / TRACK_HALF_WIDTH;
        yOffset = Math.pow(tNorm, 2.4) * 1.95;
        tmpColor.copy(tmpCenter).lerp(tmpBank, tNorm * 0.36);
        const corduroyShade = Math.sin(localX * 0.82) * 0.026;
        const driftShade = Math.sin(z * 0.105 + localX * 0.28) * 0.034;
        const centerReadability = 0.9 + corduroyShade + driftShade;
        tmpColor.multiplyScalar(centerReadability);
      } else {
        const cliffDist = absX - TRACK_HALF_WIDTH;
        const undulation = Math.sin(z * 0.065 + ix * 1.1) * 0.7;
        const crag = Math.sin(z * 0.14 + ix * 2.1) * 0.85;

        const plateauY = 1.95 + Math.pow(cliffDist * 0.24, 1.38) * 3.1 + undulation;
        const lakeOpenness = expeditionLakeOpennessAt(z);
        const canyonY =
          1.95 +
          Math.pow(cliffDist * 0.38, 1.52) * 6.4 * (1 - lakeOpenness * 0.86) +
          crag * (1 - lakeOpenness * 0.7);
        const villageY =
          1.95 +
          Math.min(3.4, cliffDist * 0.34) +
          Math.max(0, cliffDist - 12) * 0.52 +
          undulation * 0.45;

        yOffset =
          plateauY * zp.plateauWeight +
          canyonY * zp.canyonWeight +
          villageY * zp.villageWeight;

        tmpColor.copy(tmpBank).lerp(tmpRidge, Math.min(1, cliffDist / 20));
      }

      positions.push(cx + localX, cy + yOffset, z);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
      if (absX <= TRACK_HALF_WIDTH) {
        uvs.push(xFrac * 2.5, zFrac);
      } else {
        uvs.push(localX < 0 ? 0 : 2.5, 0);
      }
    }
  }

  for (let iz = 0; iz < zSegments; iz++) {
    for (let ix = 0; ix < xSegments; ix++) {
      const a = iz * (xSegments + 1) + ix;
      const b = a + 1;
      const c = a + (xSegments + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  terrainGeo.setIndex(indices);
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    normalMap: snowNormalTex,
    normalScale: new THREE.Vector2(0.36, 0.36),
    roughnessMap: snowRoughnessTex,
    vertexColors: true,
    roughness: trackId === 'aurora' ? 0.78 : 0.84,
    metalness: 0.02,
    envMapIntensity: 0.55,
  });
  disposables.push(terrainGeo, terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  if (trackId === 'expedition') {
    const lakeStartZ = 1510;
    const lakeEndZ = 2145;
    const lakeStep = 18;
    const lakeHalfWidth = 13.2;
    const lakePositions: number[] = [];
    const lakeUvs: number[] = [];
    const lakeIndices: number[] = [];
    const lakeRows = Math.ceil((lakeEndZ - lakeStartZ) / lakeStep);

    const lakeColumnFractions = [-1, -0.5, 0, 0.5, 1];
    const lakeColumnCount = lakeColumnFractions.length;
    for (let row = 0; row <= lakeRows; row++) {
      const z = Math.min(lakeEndZ, lakeStartZ + row * lakeStep);
      const cx = trackCenterX(z, curve);
      const cy = trackElevationY(z, curve);
      lakeColumnFractions.forEach((fraction, column) => {
        const lateral = fraction * lakeHalfWidth;
        const edgeLift = Math.pow(Math.abs(lateral) / TRACK_HALF_WIDTH, 2.4) * 1.95;
        lakePositions.push(cx + lateral, cy + edgeLift + 0.09, z);
        lakeUvs.push(column / (lakeColumnCount - 1), (z - lakeStartZ) / (lakeEndZ - lakeStartZ));
      });
    }
    for (let row = 0; row < lakeRows; row++) {
      for (let column = 0; column < lakeColumnCount - 1; column++) {
        const a = row * lakeColumnCount + column;
        const b = a + 1;
        const c = a + lakeColumnCount;
        const d = c + 1;
        lakeIndices.push(a, c, b, b, c, d);
      }
    }

    const lakeCanvas = document.createElement('canvas');
    lakeCanvas.width = 256;
    lakeCanvas.height = 1024;
    const lakeCtx = lakeCanvas.getContext('2d');
    if (lakeCtx) {
      const gradient = lakeCtx.createLinearGradient(0, 0, 256, 0);
      gradient.addColorStop(0, '#42b9e8');
      gradient.addColorStop(0.5, '#a9efff');
      gradient.addColorStop(1, '#2796cf');
      lakeCtx.fillStyle = gradient;
      lakeCtx.fillRect(0, 0, 256, 1024);
      const crackRng = createRng(hashSeed(`${seedStr}_expedition_lake_cracks`));
      lakeCtx.strokeStyle = 'rgba(255,255,255,0.78)';
      lakeCtx.lineWidth = 1.8;
      for (let i = 0; i < 58; i++) {
        const x = 24 + crackRng() * 208;
        const y = crackRng() * 1024;
        lakeCtx.beginPath();
        lakeCtx.moveTo(x, y);
        lakeCtx.lineTo(x + (crackRng() - 0.5) * 54, y + 18 + crackRng() * 46);
        if (crackRng() > 0.45) lakeCtx.lineTo(x + (crackRng() - 0.5) * 74, y + 58 + crackRng() * 60);
        lakeCtx.stroke();
      }
      lakeCtx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let i = 0; i < 90; i++) {
        lakeCtx.beginPath();
        lakeCtx.ellipse(crackRng() * 256, crackRng() * 1024, 5 + crackRng() * 24, 1 + crackRng() * 4, crackRng() * Math.PI, 0, Math.PI * 2);
        lakeCtx.fill();
      }
    }
    const lakeTex = new THREE.CanvasTexture(lakeCanvas);
    lakeTex.wrapS = THREE.ClampToEdgeWrapping;
    lakeTex.wrapT = THREE.ClampToEdgeWrapping;
    lakeTex.anisotropy = Math.min(8, maxAnisotropy);
    lakeTex.colorSpace = THREE.SRGBColorSpace;

    const lakeGeo = new THREE.BufferGeometry();
    lakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(lakePositions, 3));
    lakeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lakeUvs, 2));
    lakeGeo.setIndex(lakeIndices);
    lakeGeo.computeVertexNormals();
    const lakeMat = new THREE.MeshPhysicalMaterial({
      map: lakeTex,
      color: 0x65d8ff,
      transparent: false,
      opacity: 1,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.65,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.35,
      emissive: 0x2aa8d0,
      emissiveIntensity: 0.32,
      side: THREE.DoubleSide,
    });
    disposables.push(lakeGeo, lakeMat, lakeTex);
    const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
    lakeMesh.receiveShadow = true;
    group.add(lakeMesh);
  }

  // 2. Distant Monumental Alpine Mountain Peaks flanking the valley (with PBR granite)
  const peakCount = isSoftwareGl ? 54 : 78;
  const peakRockGeo = new THREE.ConeGeometry(34, 68, 7);
  peakRockGeo.translate(0, 34, 0);
  const peakSnowGeo = new THREE.ConeGeometry(16.5, 31, 7);
  peakSnowGeo.translate(0, 53, 0);

  const peakRockMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0x20324f : 0x52657e,
    map: rockAlbedoTex,
    normalMap: rockNormalTex,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    metalness: 0.06,
  });
  const peakSnowMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0x99d5ff : 0xeaf2ff,
    normalMap: snowNormalTex,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.65,
    metalness: 0.04,
  });
  disposables.push(peakRockGeo, peakSnowGeo, peakRockMat, peakSnowMat);

  const peakRockInst = new THREE.InstancedMesh(peakRockGeo, peakRockMat, peakCount);
  const peakSnowInst = new THREE.InstancedMesh(peakSnowGeo, peakSnowMat, peakCount);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < peakCount; i++) {
    const z = -120 + (i / peakCount) * (trackLength + 480);
    const side = i % 2 === 0 ? 1 : -1;
    const cx = trackCenterX(Math.max(0, Math.min(trackLength, z)), curve);
    const cy = trackElevationY(z, curve);
    const dist = 62 + rng() * 54;
    const scale = 0.85 + rng() * 0.95;

    dummy.position.set(cx + side * dist, cy - 8, z);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(scale * 1.15, scale, scale * 1.15);
    dummy.updateMatrix();
    peakRockInst.setMatrixAt(i, dummy.matrix);
    peakSnowInst.setMatrixAt(i, dummy.matrix);
  }
  peakRockInst.computeBoundingSphere();
  peakSnowInst.computeBoundingSphere();
  group.add(peakRockInst, peakSnowInst);

  // 3. Gleaming Carved Ice Rut Ribbon (with glacial normal map & clearcoat)
  const rutSegs = 560;
  const rutHalfW = 2.15;
  const rutPos: number[] = [];
  const rutUvs: number[] = [];
  const rutIdx: number[] = [];

  for (let i = 0; i <= rutSegs; i++) {
    const f = i / rutSegs;
    const z = f * (trackLength + 40);
    const cx = trackCenterX(z, curve);
    const rx = iceRutOffsetX(z, curve);
    const worldX = cx + rx;
    const y =
      trackElevationY(z, curve) +
      0.08 +
      Math.pow(Math.abs(rx) / TRACK_HALF_WIDTH, 2.4) * 1.95;

    rutPos.push(worldX - rutHalfW, y, z);
    rutPos.push(worldX + rutHalfW, y, z);
    rutUvs.push(0, f);
    rutUvs.push(1, f);

    if (i < rutSegs) {
      const base = i * 2;
      rutIdx.push(base, base + 2, base + 1);
      rutIdx.push(base + 1, base + 2, base + 3);
    }
  }

  const rutGeo = new THREE.BufferGeometry();
  rutGeo.setAttribute('position', new THREE.Float32BufferAttribute(rutPos, 3));
  rutGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rutUvs, 2));
  rutGeo.setIndex(rutIdx);
  rutGeo.computeVertexNormals();

  const rutTex = createIceRutTexture(maxAnisotropy);
  const rutMat = new THREE.MeshPhysicalMaterial({
    map: rutTex,
    normalMap: glacialNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    emissive: trackId === 'aurora' ? 0x2dd4bf : 0x0ea5e9,
    emissiveIntensity: trackId === 'aurora' || trackId === 'canyon' ? 0.34 : 0.24,
    transparent: true,
    opacity: 0.93,
    roughness: 0.06,
    metalness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(rutGeo, rutTex, rutMat);

  const rutMesh = new THREE.Mesh(rutGeo, rutMat);
  rutMesh.receiveShadow = true;
  group.add(rutMesh);

  // 4. 3-Tier Snow-Dusted Alpine Pine Trees (mostly Zone 1 Plateau + sparse Village outskirts)
  const maxTrees = isSoftwareGl ? 200 : 320;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.3, 7);
  trunkGeo.translate(0, 1.15, 0);
  const cone1Geo = new THREE.ConeGeometry(1.9, 3.3, 8);
  cone1Geo.translate(0, 2.9, 0);
  const cone2Geo = new THREE.ConeGeometry(1.42, 2.9, 8);
  cone2Geo.translate(0, 4.45, 0);
  const cone3Geo = new THREE.ConeGeometry(0.95, 2.4, 8);
  cone3Geo.translate(0, 5.8, 0);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4a3222,
    map: timberAlbedoTex,
    normalMap: timberNormalTex,
    roughness: 0.9,
  });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1a4736, roughness: 0.78 });
  const snowCapPineMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0xbae6fd : 0xe2efff,
    roughness: 0.68,
  });
  disposables.push(trunkGeo, cone1Geo, cone2Geo, cone3Geo, trunkMat, pineMat, snowCapPineMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const cone1Inst = new THREE.InstancedMesh(cone1Geo, pineMat, maxTrees);
  const cone2Inst = new THREE.InstancedMesh(cone2Geo, pineMat, maxTrees);
  const cone3Inst = new THREE.InstancedMesh(cone3Geo, snowCapPineMat, maxTrees);
  cone1Inst.castShadow = true;
  cone2Inst.castShadow = true;
  cone3Inst.castShadow = true;

  const tintColor = new THREE.Color();
  let placedTrees = 0;
  for (let i = 0; i < maxTrees * 2 && placedTrees < maxTrees; i++) {
    const z = (i / (maxTrees * 2)) * (trackLength + 80) + (rng() - 0.5) * 12;
    const zp = computeZoneProgress(Math.max(0, z), trackLength, cfg.zoneCutoffs);
    // Keep dense pines out of the deep ice canyon interior, allow outer ridge trees in village
    if (zp.canyonWeight > 0.55) continue;

    const side = i % 2 === 0 ? 1 : -1;
    const minOff = zp.villageWeight > 0.35 ? TRACK_HALF_WIDTH + 13.0 : TRACK_HALF_WIDTH + 2.2;
    const offset = minOff + rng() * 22;
    const cx = trackCenterX(Math.max(0, z), curve);
    const wx = cx + side * offset;
    const cliffDist = offset - TRACK_HALF_WIDTH;
    const wy =
      trackElevationY(z, curve) +
      (zp.villageWeight > 0.35
        ? 1.95 + Math.min(3.4, cliffDist * 0.34) + Math.max(0, cliffDist - 12) * 0.52
        : 1.85 + Math.pow(cliffDist * 0.24, 1.38) * 2.75);
    const scale = 0.88 + rng() * 0.62;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();

    const maxHeroPines = isSoftwareGl ? 16 : 48;
    if (
      heroPinePlacements.length < maxHeroPines &&
      placedTrees % 2 === 0 &&
      offset < TRACK_HALF_WIDTH + 8
    ) {
      heroPinePlacements.push({ matrix: dummy.matrix.clone(), sourceIndex: placedTrees });
    }

    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    cone1Inst.setMatrixAt(placedTrees, dummy.matrix);
    cone2Inst.setMatrixAt(placedTrees, dummy.matrix);
    cone3Inst.setMatrixAt(placedTrees, dummy.matrix);

    tintColor.setHSL(0.42 + (rng() - 0.5) * 0.04, 0.44, 0.19 + rng() * 0.08);
    cone1Inst.setColorAt(placedTrees, tintColor);
    cone2Inst.setColorAt(placedTrees, tintColor);
    placedTrees++;
  }
  trunkInst.count = placedTrees;
  cone1Inst.count = placedTrees;
  cone2Inst.count = placedTrees;
  cone3Inst.count = placedTrees;
  trunkInst.computeBoundingSphere();
  cone1Inst.computeBoundingSphere();
  cone2Inst.computeBoundingSphere();
  cone3Inst.computeBoundingSphere();
  group.add(trunkInst, cone1Inst, cone2Inst, cone3Inst);

  // =========================================================================
  // ZONE 2 BIOME: Ice Canyon Cliffs, Translucent Glacial Arches & Crystal Caves
  // =========================================================================
  const glacialIceMat = new THREE.MeshPhysicalMaterial({
    map: glacialAlbedoTex,
    normalMap: glacialNormalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: glacialRoughnessTex,
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 0.42,
    transparent: true,
    opacity: 0.92,
  });
  const crystalShardMat = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.45,
    roughness: 0.08,
    metalness: 0.12,
    clearcoat: 1.0,
    iridescence: 0.65,
  });
  const crystalBaseMat = new THREE.MeshStandardMaterial({
    color: 0x2a3b4e,
    map: rockAlbedoTex,
    normalMap: rockNormalTex,
    roughness: 0.88,
  });
  disposables.push(glacialIceMat, crystalShardMat, crystalBaseMat);

  // 4A. Faceted Glacial Ice Spires & Canyon Buttresses flanking Zone 2
  const spireMax = trackId === 'expedition' ? (isSoftwareGl ? 42 : 72) : isSoftwareGl ? 88 : 152;
  const spireGeo = new THREE.ConeGeometry(3.4, 15.5, 6);
  spireGeo.translate(0, 7.2, 0);
  disposables.push(spireGeo);

  const spireInst = new THREE.InstancedMesh(spireGeo, glacialIceMat, spireMax);
  spireInst.castShadow = true;
  spireInst.receiveShadow = true;

  let spireIdx = 0;
  const [c1Frac, c2Frac] = cfg.zoneCutoffs;
  const canyonStartZ = c1Frac * trackLength;
  const canyonEndZ = c2Frac * trackLength;
  const canyonSpan = Math.max(180, canyonEndZ - canyonStartZ);
  const canyonGateZ = canyonStartZ + 110;

  const estimateTerrainYOffset = (z: number, localX: number) => {
    const absX = Math.abs(localX);
    if (absX <= TRACK_HALF_WIDTH) {
      return Math.pow(absX / TRACK_HALF_WIDTH, 2.4) * 1.95;
    }

    const zp = computeZoneProgress(Math.max(0, z), trackLength, cfg.zoneCutoffs);
    const xFrac = localX / totalWidth + 0.5;
    const ix = xFrac * xSegments;
    const cliffDist = absX - TRACK_HALF_WIDTH;
    const undulation = Math.sin(z * 0.065 + ix * 1.1) * 0.7;
    const crag = Math.sin(z * 0.14 + ix * 2.1) * 0.85;

    const plateauY = 1.95 + Math.pow(cliffDist * 0.24, 1.38) * 3.1 + undulation;
    const lakeOpenness = expeditionLakeOpennessAt(z);
    const canyonRelief = Math.pow(cliffDist * 0.38, 1.52) * 6.4 * (1 - lakeOpenness * 0.86);
    const canyonY = 1.95 + canyonRelief + crag * (1 - lakeOpenness * 0.7);
    const villageY =
      1.95 +
      Math.min(3.4, cliffDist * 0.34) +
      Math.max(0, cliffDist - 12) * 0.52 +
      undulation * 0.45;

    return plateauY * zp.plateauWeight + canyonY * zp.canyonWeight + villageY * zp.villageWeight;
  };

  const trackTangentYaw = (z: number) =>
    Math.atan((trackCenterX(z + 2, curve) - trackCenterX(z - 2, curve)) / 4);

  const makeScenicMatrix = (z: number, side: 1 | -1, outsideOffset: number, yOffset = 0) => {
    const cx = trackCenterX(z, curve);
    const trackYaw = trackTangentYaw(z);
    const lateralX = -side * (TRACK_HALF_WIDTH + outsideOffset);
    const yaw = trackYaw + side * Math.PI * 0.5;
    const matrix = new THREE.Matrix4().makeRotationY(yaw);
    matrix.setPosition(
      cx + lateralX * Math.cos(trackYaw),
      trackElevationY(z, curve) + estimateTerrainYOffset(z, lateralX) + yOffset,
      z - lateralX * Math.sin(trackYaw)
    );
    return matrix;
  };

  const canyonGateMatrix = makeScenicMatrix(canyonGateZ, 1, 8.5, 0.2);

  for (let i = 0; i < spireMax; i++) {
    const z = canyonStartZ - 20 + (i / spireMax) * (canyonSpan + 40);
    if (trackId === 'expedition' && z > 1490 && z < 2160) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = TRACK_HALF_WIDTH + 1.4 + rng() * 11.5;
    const cx = trackCenterX(z, curve);
    const wx = cx + side * offset;
    const cliffDist = offset - TRACK_HALF_WIDTH;
    const wy = trackElevationY(z, curve) + 1.8 + Math.pow(cliffDist * 0.36, 1.45) * 4.2;
    const scaleY = 0.85 + rng() * 0.95;
    const scaleXZ = 0.75 + rng() * 0.75;

    dummy.position.set(wx, wy - 1.5, z);
    dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, -side * (0.1 + rng() * 0.14));
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();
    spireInst.setMatrixAt(spireIdx++, dummy.matrix);
  }
  spireInst.count = spireIdx;
  spireInst.computeBoundingSphere();
  group.add(spireInst);

  // 4B. Glowing Cave Crystal Clusters lining canyon walls (Composite: granite base + twin shards)
  const clusterMax = isSoftwareGl ? 42 : 70;
  const cBaseGeo = new THREE.DodecahedronGeometry(1.05, 0);
  const shardMainGeo = new THREE.ConeGeometry(0.45, 3.1, 5);
  shardMainGeo.translate(0, 1.55, 0);
  const shardSideGeo = new THREE.ConeGeometry(0.32, 2.2, 5);
  shardSideGeo.translate(0, 1.1, 0);
  disposables.push(cBaseGeo, shardMainGeo, shardSideGeo);

  const cBaseInst = new THREE.InstancedMesh(cBaseGeo, crystalBaseMat, clusterMax);
  const shardMainInst = new THREE.InstancedMesh(shardMainGeo, crystalShardMat, clusterMax);
  const shardSideInst = new THREE.InstancedMesh(shardSideGeo, crystalShardMat, clusterMax);

  let clusterIdx = 0;
  for (let i = 0; i < clusterMax; i++) {
    const z = canyonStartZ + 12 + (i / clusterMax) * (canyonSpan - 24);
    const side = i % 2 === 0 ? 1 : -1;
    const offset = TRACK_HALF_WIDTH + 0.5 + rng() * 3.8;
    const cx = trackCenterX(z, curve);
    const wx = cx + side * offset;
    const wy = trackElevationY(z, curve) + 2.1 + rng() * 1.4;
    const sc = 0.85 + rng() * 0.55;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(sc * 1.1, sc * 0.75, sc);
    dummy.updateMatrix();
    cBaseInst.setMatrixAt(clusterIdx, dummy.matrix);

    dummy.position.set(wx, wy + 0.25, z);
    dummy.rotation.set((rng() - 0.5) * 0.28, rng() * Math.PI, -side * (0.28 + rng() * 0.18));
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    shardMainInst.setMatrixAt(clusterIdx, dummy.matrix);

    dummy.position.set(wx - side * 0.35, wy + 0.15, z + 0.4);
    dummy.rotation.set(0.35, rng() * Math.PI, -side * 0.52);
    dummy.scale.set(sc * 0.9, sc * 0.9, sc * 0.9);
    dummy.updateMatrix();
    shardSideInst.setMatrixAt(clusterIdx, dummy.matrix);

    tintColor.setHex(i % 3 === 0 ? 0x38bdf8 : i % 3 === 1 ? 0x2dd4bf : 0xa78bfa);
    shardMainInst.setColorAt(clusterIdx, tintColor);
    shardSideInst.setColorAt(clusterIdx, tintColor);

    if (i % 3 === 0) {
      crystalLightAnchors.push(new THREE.Vector3(wx - side * 2.2, wy + 1.8, z));
    }
    clusterIdx++;
  }
  cBaseInst.count = clusterIdx;
  shardMainInst.count = clusterIdx;
  shardSideInst.count = clusterIdx;
  cBaseInst.computeBoundingSphere();
  shardMainInst.computeBoundingSphere();
  shardSideInst.computeBoundingSphere();
  group.add(cBaseInst, shardMainInst, shardSideInst);

  // 4C. Monumental Ice Cave Spanning Arches inside Zone 2
  const iceBridgeZ = canyonStartZ + canyonSpan * 0.58;
  const iceArchCount = trackId === 'canyon' ? 10 : trackId === 'expedition' ? 0 : 6;
  const icePillarGeo = new THREE.CylinderGeometry(1.7, 2.7, 13.5, 7);
  const iceBeamGeo = new THREE.BoxGeometry(34, 3.2, 4.4);
  const icicleGeo = new THREE.ConeGeometry(0.45, 2.6, 5);
  const archCrystalGeo = new THREE.OctahedronGeometry(0.95, 0);
  disposables.push(icePillarGeo, iceBeamGeo, icicleGeo, archCrystalGeo);

  for (let i = 0; i < iceArchCount; i++) {
    const az = canyonStartZ + ((i + 0.5) / iceArchCount) * canyonSpan;
    if (Math.abs(az - iceBridgeZ) < 70) continue;
    const cx = trackCenterX(az, curve);
    const cy = trackElevationY(az, curve);

    const caveArch = new THREE.Group();
    caveArch.position.set(cx, cy, az);

    [-15.4, 15.4].forEach((px, pIdx) => {
      const pillar = new THREE.Mesh(icePillarGeo, glacialIceMat);
      pillar.position.set(px, 8.9, 0);
      pillar.scale.y = 1.45;
      pillar.rotation.z = pIdx === 0 ? -0.14 : 0.14;
      pillar.castShadow = true;
      caveArch.add(pillar);

      const node = new THREE.Mesh(archCrystalGeo, crystalShardMat);
      node.position.set(px + (pIdx === 0 ? 1.8 : -1.8), 4.8, 0);
      caveArch.add(node);
    });

    const span = new THREE.Mesh(iceBeamGeo, glacialIceMat);
    span.position.set(0, 17.4, 0);
    span.castShadow = true;
    caveArch.add(span);

    // Hanging icicles underneath the arch ceiling
    for (let k = -3; k <= 3; k++) {
      const icicle = new THREE.Mesh(icicleGeo, glacialIceMat);
      icicle.position.set(k * 3.8, 14.8 - Math.abs(k % 2) * 0.4, (k % 2) * 0.8);
      icicle.rotation.x = Math.PI;
      caveArch.add(icicle);
    }

    crystalLightAnchors.push(new THREE.Vector3(cx, cy + 7.5, az));
    group.add(caveArch);
  }

  // =========================================================================
  // ZONE 3 BIOME: Alpine Timber Village, Warm Lanterns & Wooden Slalom Arches
  // =========================================================================
  const frozenWaterfallMatrix = makeScenicMatrix(
    canyonStartZ + canyonSpan * 0.48,
    1,
    5.8,
    0.15
  );

  const iceBridgeMatrix = new THREE.Matrix4().makeRotationY(trackTangentYaw(iceBridgeZ));
  iceBridgeMatrix.setPosition(
    trackCenterX(iceBridgeZ, curve),
    trackElevationY(iceBridgeZ, curve) + 5.5,
    iceBridgeZ
  );

  const scaleScenicMatrix = (matrix: THREE.Matrix4, scale: number) =>
    matrix.clone().multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  const makeTrackCenteredMatrix = (z: number, yOffset = 0, scale = 1, yaw = 0) => {
    const matrix = new THREE.Matrix4().makeRotationY(yaw);
    matrix.setPosition(trackCenterX(z, curve), trackElevationY(z, curve) + yOffset, z);
    return scale === 1 ? matrix : scaleScenicMatrix(matrix, scale);
  };

  const isExpedition = trackId === 'expedition';
  const expeditionIceBridgeMatrices = isExpedition ? [makeTrackCenteredMatrix(3300, 5.5)] : [];

  const grabGlacierMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1845, 1, 9.5, -3.2), 0.88),
        scaleScenicMatrix(makeScenicMatrix(2075, -1, 10.5, -3.4), 1),
      ]
    : [];
  const grabMountainRangeMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(720, 1, 58, -9), 1.05),
        scaleScenicMatrix(makeScenicMatrix(3840, 1, 68, -10), 1.18),
      ]
    : [];
  const grabCanyonWallMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1265, 1, 0.5, -1.3), 1),
        scaleScenicMatrix(makeScenicMatrix(1335, -1, 0.8, -1.3), 0.94),
        scaleScenicMatrix(makeScenicMatrix(1410, 1, 0.7, -1.3), 1.06),
        scaleScenicMatrix(makeScenicMatrix(1485, -1, 0.5, -1.3), 0.98),
      ]
    : [];
  const grabCliffFaceMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1240, -1, 2.2, -1.1), 0.92),
        scaleScenicMatrix(makeScenicMatrix(1375, 1, 2.3, -1.1), 1),
        scaleScenicMatrix(makeScenicMatrix(2680, -1, 1.8, -1.1), 1.08),
        scaleScenicMatrix(makeScenicMatrix(3180, 1, 2.2, -1.1), 0.95),
      ]
    : [];
  const grabCaveEntranceMatrices = isExpedition ? [] : [];
  const grabRockArchMatrices = isExpedition ? [makeTrackCenteredMatrix(3060, -0.35)] : [];
  const grabIcebergMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1730, 1, 1.5, -1.5), 0.9),
        scaleScenicMatrix(makeScenicMatrix(1950, -1, 1.2, -1.6), 1),
        scaleScenicMatrix(makeScenicMatrix(2090, 1, 2.4, -1.7), 0.78),
      ]
    : [];
  const grabWaterfallMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(2925, 1, 2.6, -6.8), 1),
        scaleScenicMatrix(makeScenicMatrix(3200, -1, 3.5, -7.0), 0.84),
      ]
    : [];
  const crystalTunnelMatrices: THREE.Matrix4[] = [];
  const crystalTunnelGateMatrices: THREE.Matrix4[] = [];
  const icicleDrops: Array<{ x: number; y: number; z: number; meshIndex: number; phase: number }> = [];
  let icicleInstanced: THREE.InstancedMesh | null = null;
  if (isExpedition) {
    crystalTunnelGateMatrices.push(makeTrackCenteredMatrix(2234, -1.5, 1, trackTangentYaw(2234)));
    crystalTunnelGateMatrices.push(makeTrackCenteredMatrix(2620, -1.5, 1, trackTangentYaw(2620)));

    const tubeZ0 = 2230;
    const tubeZ1 = 2628;
    const ringStep = 5;
    const radialSegs = 22;
    const halfW = 10.8;
    const archH = 9.8;
    const tubePositions: number[] = [];
    const tubeUvs: number[] = [];
    const tubeIndices: number[] = [];
    const ringCount = Math.floor((tubeZ1 - tubeZ0) / ringStep) + 1;
    for (let r = 0; r < ringCount; r++) {
      const z = tubeZ0 + r * ringStep;
      const tcx = trackCenterX(z, curve);
      const tcy = trackElevationY(z, curve);
      for (let s = 0; s <= radialSegs; s++) {
        const theta = (s / radialSegs) * Math.PI;
        const lx = Math.cos(theta) * halfW;
        const hy = Math.sin(theta) * archH;
        tubePositions.push(tcx + lx, tcy + hy - 0.45, z);
        tubeUvs.push((s / radialSegs) * 4, z / 14);
      }
    }
    for (let r = 0; r < ringCount - 1; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = r * (radialSegs + 1) + s;
        const b = a + radialSegs + 1;
        tubeIndices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const tubeGeo = new THREE.BufferGeometry();
    tubeGeo.setAttribute('position', new THREE.Float32BufferAttribute(tubePositions, 3));
    tubeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tubeUvs, 2));
    tubeGeo.setIndex(tubeIndices);
    tubeGeo.computeVertexNormals();
    const tubeMat = new THREE.MeshPhysicalMaterial({
      map: glacialAlbedoTex,
      normalMap: glacialNormalTex,
      color: 0x8fc8ee,
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.55,
      emissive: 0x10486e,
      emissiveIntensity: 0.42,
      side: THREE.DoubleSide,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    tubeMesh.receiveShadow = true;
    tubeMesh.frustumCulled = false;
    group.add(tubeMesh);
    disposables.push(tubeGeo, tubeMat);

    const icicleGeo = new THREE.ConeGeometry(0.26, 1.9, 6);
    icicleGeo.rotateX(Math.PI);
    const icicleMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfefff,
      emissive: 0x4fb2e8,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      clearcoat: 0.9,
    });
    const icicleCount = 14;
    icicleInstanced = new THREE.InstancedMesh(icicleGeo, icicleMat, icicleCount);
    icicleInstanced.frustumCulled = false;
    const icicleRng = createRng(hashSeed(`${seedStr}_icicles`));
    const dummyIci = new THREE.Object3D();
    for (let i = 0; i < icicleCount; i++) {
      const z = 2262 + i * 24 + icicleRng() * 10;
      const lateral = (icicleRng() - 0.5) * 9;
      const ceilFrac = Math.max(0.25, 1 - (lateral / halfW) * (lateral / halfW));
      const topY =
        trackElevationY(z, curve) + Math.sqrt(ceilFrac) * archH - 1.3;
      const x = trackCenterX(z, curve) + lateral;
      dummyIci.position.set(x, topY, z);
      dummyIci.rotation.set(0, 0, 0);
      dummyIci.updateMatrix();
      icicleInstanced.setMatrixAt(i, dummyIci.matrix);
      icicleDrops.push({ x, y: topY, z, meshIndex: i, phase: icicleRng() });
    }
    group.add(icicleInstanced);
    disposables.push(icicleGeo, icicleMat);
  }

  const grabSnowDriftMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(420, -1, 0.7, -0.28), 0.9),
        scaleScenicMatrix(makeScenicMatrix(910, 1, 0.7, -0.28), 1.1),
        scaleScenicMatrix(makeScenicMatrix(1560, 1, 0.9, -0.3), 1),
        scaleScenicMatrix(makeScenicMatrix(1975, -1, 0.8, -0.3), 1.15),
        scaleScenicMatrix(makeScenicMatrix(2360, 1, 0.7, -0.3), 0.9),
        scaleScenicMatrix(makeScenicMatrix(2860, -1, 0.8, -0.3), 1.05),
        scaleScenicMatrix(makeScenicMatrix(3500, 1, 0.7, -0.3), 1),
        scaleScenicMatrix(makeScenicMatrix(4040, -1, 0.8, -0.3), 0.92),
      ]
    : [];
  const expeditionGrandFirPlacements: Array<[number, 1 | -1, number, number]> = [
    [140, -1, 1.2, 1],
    [210, 1, 1.8, 0.85],
    [285, -1, 3.2, 1.1],
    [355, 1, 0.9, 0.9],
    [445, -1, 1.6, 1],
    [520, 1, 2.6, 0.85],
    [610, -1, 1.1, 1.1],
    [690, 1, 1.5, 0.95],
    [770, -1, 2.2, 1.05],
    [875, 1, 0.9, 0.92],
    [950, -1, 1.7, 1],
    [1035, 1, 2.4, 0.9],
    [1120, -1, 1.1, 1.08],
    [1185, 1, 1.9, 0.95],
    [3740, -1, 3.4, 0.9],
  ];
  const alpineGrandFirMatrices = isExpedition
    ? expeditionGrandFirPlacements.map(([z, side, offset, scale]) =>
        scaleScenicMatrix(makeScenicMatrix(z, side, offset, -0.25), scale)
      )
    : [];
  const alpineWindsweptPineMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(515, 1, 1.1, -0.2), 0.9),
        scaleScenicMatrix(makeScenicMatrix(1015, -1, 1.2, -0.2), 1),
        scaleScenicMatrix(makeScenicMatrix(3445, 1, 1.6, -0.2), 1.1),
        scaleScenicMatrix(makeScenicMatrix(3685, -1, 2.4, -0.2), 0.95),
        scaleScenicMatrix(makeScenicMatrix(4110, 1, 2.2, -0.2), 1.05),
      ]
    : [];
  const alpineSnowbankMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(735, -1, 0.4, -0.18), 0.95),
        scaleScenicMatrix(makeScenicMatrix(1545, -1, 0.5, -0.2), 1.1),
        scaleScenicMatrix(makeScenicMatrix(1785, 1, 0.5, -0.2), 1),
        scaleScenicMatrix(makeScenicMatrix(2185, -1, 0.6, -0.2), 0.92),
        scaleScenicMatrix(makeScenicMatrix(3255, 1, 0.5, -0.2), 1.08),
        scaleScenicMatrix(makeScenicMatrix(3925, -1, 0.5, -0.2), 1),
      ]
    : [];
  const alpineRockOutcropMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1185, 1, 1.1, -0.4), 1),
        scaleScenicMatrix(makeScenicMatrix(1515, -1, 1.4, -0.4), 1.12),
        scaleScenicMatrix(makeScenicMatrix(2635, 1, 1.2, -0.4), 1),
        scaleScenicMatrix(makeScenicMatrix(3360, -1, 1.2, -0.4), 0.92),
      ]
    : [];
  const alpineIceCrystalMatrices = isExpedition
    ? [
        scaleScenicMatrix(makeScenicMatrix(1615, -1, 1.3, -0.25), 0.9),
        scaleScenicMatrix(makeScenicMatrix(1995, 1, 1.2, -0.25), 1.05),
        scaleScenicMatrix(makeScenicMatrix(2295, -1, 1.1, -0.25), 1),
        scaleScenicMatrix(makeScenicMatrix(2475, 1, 1.1, -0.25), 0.9),
        scaleScenicMatrix(makeScenicMatrix(3085, -1, 1.4, -0.25), 1.12),
      ]
    : [];
  const alpineFootbridgeMatrices = isExpedition ? [makeTrackCenteredMatrix(3975, 4.8, 1, 0)] : [];
  const alpineGuesthouseMatrices = isExpedition
    ? [scaleScenicMatrix(makeScenicMatrix(3940, 1, 4.8, -1.8), 1)]
    : [];
  const alpineEvergreenChaletMatrices = isExpedition
    ? [scaleScenicMatrix(makeScenicMatrix(4015, -1, 4.2, -1.7), 1)]
    : [];

  const crystalClusterMatrices = [
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ + canyonSpan * 0.16, 1, 3.2, -0.34), 1),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ + canyonSpan * 0.3, -1, 2.8, -0.34), 0.86),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ + canyonSpan * 0.43, 1, 3.7, -0.34), 1.12),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ + canyonSpan * 0.69, -1, 3.3, -0.34), 0.94),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ + canyonSpan * 0.94, 1, 2.9, -0.34), 0.9),
  ];
  const iceGuardianMatrix = makeScenicMatrix(
    canyonStartZ + canyonSpan * 0.84,
    1,
    3.1,
    0.2
  );

  const villageStartZ = c2Frac * trackLength;
  const villageEndZ = trackLength - 45;
  const villageSpan = Math.max(200, villageEndZ - villageStartZ);
  const clockTowerMatrix = makeScenicMatrix(villageStartZ + 72, -1, 4.4, 0.2);
  const cocoaFireMatrix = makeScenicMatrix(villageStartZ + 240, 1, 4.8, 0.1);
  const finishPodiumMatrix = makeScenicMatrix(trackLength - 92, 1, 4.8, 0.15);
  const spectatorMatrices = [
    makeScenicMatrix(trackLength - 90, 1, 3.1, 0.05),
    makeScenicMatrix(trackLength - 64, 1, 4.1, 0.05),
    makeScenicMatrix(villageStartZ + 244, 1, 2.8, 0.05),
  ];
  const snowFoxMatrix = makeScenicMatrix(villageStartZ + 236, 1, 2.25, 0.03);
  const alpineChaletMatrices = [
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.55, -1, 11.5, -0.15), 1),
  ];
  const villageLanternMatrices = [
    scaleScenicMatrix(makeScenicMatrix(villageStartZ + 26, -1, 1.8, 0.02), 1),
    scaleScenicMatrix(makeScenicMatrix(villageStartZ + 228, 1, 3.4, 0.02), 0.92),
    scaleScenicMatrix(makeScenicMatrix(trackLength - 105, 1, 3.6, 0.02), 1.04),
  ];
  const snowmanMatrices = [
    scaleScenicMatrix(makeScenicMatrix(villageStartZ + 214, 1, 5.1, 0.02), 1),
    scaleScenicMatrix(makeScenicMatrix(trackLength - 70, -1, 3.6, 0.02), 0.92),
  ];
  const snowBarricadeMatrices = [
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.75, 1, 1.7, 0.02), 1),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.9, -1, 1.6, 0.02), 0.92),
    scaleScenicMatrix(makeScenicMatrix(villageStartZ + 96, 1, 1.8, 0.02), 1.05),
  ];
  const marketStallMatrices = [
    scaleScenicMatrix(makeScenicMatrix(villageStartZ + 150, -1, 4.9, -0.55), 1),
  ];
  const villageTreeMatrices = [
    scaleScenicMatrix(makeScenicMatrix(trackLength - 30, 1, 5.7, 0.02), 1),
  ];
  const skiLiftTowerMatrices = [
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.3, 1, 7.5, -6.2), 1),
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.82, 1, 8.0, -6.2), 0.94),
  ];
  const treeGroveMatrices = [
    scaleScenicMatrix(makeScenicMatrix(canyonStartZ * 0.42, -1, 9.0, -0.8), 1),
  ];
  const villageClutterMatrices = [
    scaleScenicMatrix(makeScenicMatrix(trackLength - 132, -1, 4.2, -0.4), 1),
  ];

  const timberMat = new THREE.MeshStandardMaterial({
    map: timberAlbedoTex,
    normalMap: timberNormalTex,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.78,
    metalness: 0.05,
  });
  const roofDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3b2618,
    normalMap: timberNormalTex,
    roughness: 0.85,
  });
  const roofSnowMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    normalMap: snowNormalTex,
    roughness: 0.65,
  });
  const warmGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffdca8,
    emissive: 0xff9f2e,
    emissiveIntensity: 1.85,
    roughness: 0.18,
  });
  const stoneChimneyMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    map: rockAlbedoTex,
    normalMap: rockNormalTex,
    roughness: 0.9,
  });
  const lanternHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffb84d,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(
    timberMat,
    roofDarkMat,
    roofSnowMat,
    warmGlassMat,
    stoneChimneyMat,
    lanternHaloMat
  );

  // 5A. Composite Alpine Timber Chalets flanking Zone 3 (5 InstancedMesh parts)
  const chaletMax = isSoftwareGl ? 26 : 42;
  const chaletBodyGeo = new THREE.BoxGeometry(6.8, 4.4, 7.8);
  chaletBodyGeo.translate(0, 2.2, 0);
  const chaletRoofGeo = new THREE.ConeGeometry(6.2, 3.6, 4);
  chaletRoofGeo.rotateY(Math.PI / 4);
  chaletRoofGeo.translate(0, 6.0, 0);
  const chaletSnowRoofGeo = new THREE.ConeGeometry(6.35, 1.9, 4);
  chaletSnowRoofGeo.rotateY(Math.PI / 4);
  chaletSnowRoofGeo.translate(0, 6.95, 0);
  const chaletWinGeo = new THREE.BoxGeometry(7.02, 1.5, 4.8);
  chaletWinGeo.translate(0, 2.35, 0);
  const chimneyGeo = new THREE.BoxGeometry(1.1, 2.6, 1.1);
  chimneyGeo.translate(1.8, 6.9, -1.6);
  const chaletSmokeGeo = new THREE.SphereGeometry(0.95, 8, 6);
  chaletSmokeGeo.translate(1.9, 9.2, -1.5);
  const chaletSmokeMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const firewoodGeo = new THREE.BoxGeometry(1.4, 0.85, 2.2);
  firewoodGeo.translate(4.1, 0.42, 0.8);
  disposables.push(
    chaletBodyGeo,
    chaletRoofGeo,
    chaletSnowRoofGeo,
    chaletWinGeo,
    chimneyGeo,
    chaletSmokeGeo,
    chaletSmokeMat,
    firewoodGeo
  );

  const chaletBodyInst = new THREE.InstancedMesh(chaletBodyGeo, timberMat, chaletMax);
  const chaletRoofInst = new THREE.InstancedMesh(chaletRoofGeo, roofDarkMat, chaletMax);
  const chaletSnowInst = new THREE.InstancedMesh(chaletSnowRoofGeo, roofSnowMat, chaletMax);
  const chaletWinInst = new THREE.InstancedMesh(chaletWinGeo, warmGlassMat, chaletMax);
  const chaletChimneyInst = new THREE.InstancedMesh(chimneyGeo, stoneChimneyMat, chaletMax);
  const chaletSmokeInst = new THREE.InstancedMesh(chaletSmokeGeo, chaletSmokeMat, chaletMax);
  const chaletWoodInst = new THREE.InstancedMesh(firewoodGeo, roofDarkMat, chaletMax);
  chaletBodyInst.castShadow = true;
  chaletRoofInst.castShadow = true;

  for (let i = 0; i < chaletMax; i++) {
    const z = villageStartZ + 18 + (i / chaletMax) * (villageSpan - 30);
    const side = i % 2 === 0 ? 1 : -1;
    const offset = TRACK_HALF_WIDTH + 6.2 + rng() * 5.2;
    const cx = trackCenterX(z, curve);
    const wx = cx + side * offset;
    const cliffDist = offset - TRACK_HALF_WIDTH;
    const wy =
      trackElevationY(z, curve) +
      1.95 +
      Math.min(3.4, cliffDist * 0.34) +
      Math.max(0, cliffDist - 12) * 0.52;
    const sc = 0.88 + rng() * 0.34;

    dummy.position.set(wx, wy - 0.5, z);
    dummy.rotation.set(0, side > 0 ? -0.14 : 0.14, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();

    chaletBodyInst.setMatrixAt(i, dummy.matrix);
    chaletRoofInst.setMatrixAt(i, dummy.matrix);
    chaletSnowInst.setMatrixAt(i, dummy.matrix);
    chaletWinInst.setMatrixAt(i, dummy.matrix);
    chaletChimneyInst.setMatrixAt(i, dummy.matrix);
    chaletSmokeInst.setMatrixAt(i, dummy.matrix);
    chaletWoodInst.setMatrixAt(i, dummy.matrix);
  }
  chaletBodyInst.computeBoundingSphere();
  chaletRoofInst.computeBoundingSphere();
  chaletSnowInst.computeBoundingSphere();
  chaletWinInst.computeBoundingSphere();
  chaletChimneyInst.computeBoundingSphere();
  chaletSmokeInst.computeBoundingSphere();
  chaletWoodInst.computeBoundingSphere();
  group.add(
    chaletBodyInst,
    chaletRoofInst,
    chaletSnowInst,
    chaletWinInst,
    chaletChimneyInst,
    chaletSmokeInst,
    chaletWoodInst
  );

  // 5B. Alpine Street Lantern Posts & Timber Fence Rails lining Zone 3 track edges
  const lampCount = isSoftwareGl ? 34 : 54;
  const lampPostGeo = new THREE.CylinderGeometry(0.14, 0.18, 4.1, 8);
  lampPostGeo.translate(0, 2.05, 0);
  const lampArmGeo = new THREE.BoxGeometry(1.1, 0.14, 0.14);
  lampArmGeo.translate(0.45, 3.95, 0);
  const lampGlobeGeo = new THREE.SphereGeometry(0.32, 10, 8);
  lampGlobeGeo.translate(0.9, 3.65, 0);
  const lampHaloGeo = new THREE.SphereGeometry(0.95, 10, 8);
  lampHaloGeo.translate(0.9, 3.65, 0);
  const fenceGeo = new THREE.BoxGeometry(0.18, 0.72, 6.2);
  fenceGeo.translate(0, 0.55, 0);
  disposables.push(lampPostGeo, lampArmGeo, lampGlobeGeo, lampHaloGeo, fenceGeo);

  const lampPostInst = new THREE.InstancedMesh(lampPostGeo, timberMat, lampCount);
  const lampArmInst = new THREE.InstancedMesh(lampArmGeo, timberMat, lampCount);
  const lampGlobeInst = new THREE.InstancedMesh(lampGlobeGeo, warmGlassMat, lampCount);
  const lampHaloInst = new THREE.InstancedMesh(lampHaloGeo, lanternHaloMat, lampCount);
  const fenceInst = new THREE.InstancedMesh(fenceGeo, timberMat, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const z = villageStartZ + 8 + (i / lampCount) * (villageSpan - 12);
    const side = i % 2 === 0 ? 1 : -1;
    const localX = side * (TRACK_HALF_WIDTH + 0.75);
    const cx = trackCenterX(z, curve);
    const wx = cx + localX;
    const wy = trackElevationY(z, curve) + 1.95;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0, side > 0 ? Math.PI : 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();

    lampPostInst.setMatrixAt(i, dummy.matrix);
    lampArmInst.setMatrixAt(i, dummy.matrix);
    lampGlobeInst.setMatrixAt(i, dummy.matrix);
    lampHaloInst.setMatrixAt(i, dummy.matrix);
    fenceInst.setMatrixAt(i, dummy.matrix);

    if (i % 3 === 0) {
      lanternLightAnchors.push(new THREE.Vector3(wx - side * 0.9, wy + 3.65, z));
    }
  }
  lampPostInst.computeBoundingSphere();
  lampArmInst.computeBoundingSphere();
  lampGlobeInst.computeBoundingSphere();
  lampHaloInst.computeBoundingSphere();
  fenceInst.computeBoundingSphere();
  group.add(lampPostInst, lampArmInst, lampGlobeInst, lampHaloInst, fenceInst);

  // 5C. Spanning Carved Wooden Village Archways with Hanging Lanterns & Alpine Pennants
  const villageArchCount = trackId === 'village' ? 8 : 5;
  const vPostGeo = new THREE.BoxGeometry(0.85, 8.8, 0.85);
  const vBeamGeo = new THREE.BoxGeometry(31.5, 1.05, 1.15);
  const vRoofCapGeo = new THREE.BoxGeometry(32.2, 0.42, 1.45);
  const vHangLanternGeo = new THREE.CylinderGeometry(0.32, 0.24, 0.68, 8);
  const vHangHaloGeo = new THREE.SphereGeometry(1.15, 10, 8);
  const pennantGeo = new THREE.ConeGeometry(0.45, 0.95, 3);
  const pennantTealMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.55 });
  const pennantGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  disposables.push(
    vPostGeo,
    vBeamGeo,
    vRoofCapGeo,
    vHangLanternGeo,
    vHangHaloGeo,
    pennantGeo,
    pennantTealMat,
    pennantGoldMat
  );

  const archPostInst = new THREE.InstancedMesh(vPostGeo, timberMat, villageArchCount * 2);
  const archBeamInst = new THREE.InstancedMesh(vBeamGeo, timberMat, villageArchCount);
  const archSnowInst = new THREE.InstancedMesh(vRoofCapGeo, roofSnowMat, villageArchCount);
  const archLanternInst = new THREE.InstancedMesh(vHangLanternGeo, warmGlassMat, villageArchCount * 2);
  const archHaloInst = new THREE.InstancedMesh(vHangHaloGeo, lanternHaloMat, villageArchCount * 2);
  const archTealPennantInst = new THREE.InstancedMesh(pennantGeo, pennantTealMat, villageArchCount * 5);
  const archGoldPennantInst = new THREE.InstancedMesh(pennantGeo, pennantGoldMat, villageArchCount * 6);
  archPostInst.castShadow = true;
  archBeamInst.castShadow = true;

  let archPostIdx = 0;
  let archBeamIdx = 0;
  let archSnowIdx = 0;
  let archLanternIdx = 0;
  let archHaloIdx = 0;
  let archTealPennantIdx = 0;
  let archGoldPennantIdx = 0;
  const writeArchInstance = (
    instanced: THREE.InstancedMesh,
    index: number,
    baseX: number,
    baseY: number,
    baseZ: number,
    localX: number,
    localY: number,
    localZ: number,
    rotateX = 0
  ) => {
    dummy.position.set(baseX + localX, baseY + localY, baseZ + localZ);
    dummy.rotation.set(rotateX, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    instanced.setMatrixAt(index, dummy.matrix);
  };

  for (let i = 0; i < villageArchCount; i++) {
    const az = villageStartZ + ((i + 0.55) / villageArchCount) * (villageSpan - 30);
    const cx = trackCenterX(az, curve);
    const cy = trackElevationY(az, curve);

    [-14.6, 14.6].forEach((px) => {
      writeArchInstance(archPostInst, archPostIdx++, cx, cy, az, px, 5.2, 0);
    });
    writeArchInstance(archBeamInst, archBeamIdx++, cx, cy, az, 0, 9.2, 0);
    writeArchInstance(archSnowInst, archSnowIdx++, cx, cy, az, 0, 9.85, 0);
    [-7.5, 7.5].forEach((lx) => {
      writeArchInstance(archLanternInst, archLanternIdx++, cx, cy, az, lx, 8.2, 0);
      writeArchInstance(archHaloInst, archHaloIdx++, cx, cy, az, lx, 8.2, 0);
    });

    for (let p = -5; p <= 5; p++) {
      const instanced = p % 2 === 0 ? archTealPennantInst : archGoldPennantInst;
      const index = p % 2 === 0 ? archTealPennantIdx++ : archGoldPennantIdx++;
      writeArchInstance(instanced, index, cx, cy, az, p * 2.1, 8.25, 0.4, Math.PI);
    }

    lanternLightAnchors.push(new THREE.Vector3(cx, cy + 7.2, az));
  }

  [
    archPostInst,
    archBeamInst,
    archSnowInst,
    archLanternInst,
    archHaloInst,
    archTealPennantInst,
    archGoldPennantInst,
  ].forEach((instanced) => {
    instanced.computeBoundingSphere();
    group.add(instanced);
  });

  // 5. Slalom Gate Flags lining track shoulders (Plateau + outer guides)
  const gateCount = 108;
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8);
  poleGeo.translate(0, 1.3, 0);
  const flagGeo = new THREE.BoxGeometry(0.92, 0.54, 0.04);
  flagGeo.translate(0.38, 2.25, 0);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: trackId === 'aurora' || trackId === 'canyon' ? 0x1e293b : 0x000000,
    roughness: 0.5,
  });
  disposables.push(poleGeo, flagGeo, poleMat, flagMat);

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, gateCount);
  const flagInst = new THREE.InstancedMesh(flagGeo, flagMat, gateCount);
  poleInst.castShadow = true;

  for (let i = 0; i < gateCount; i++) {
    const z = 50 + (i / gateCount) * (trackLength - 90);
    const side = i % 2 === 0 ? 1 : -1;
    const localX = side * (TRACK_HALF_WIDTH - 1.4);
    const cx = trackCenterX(z, curve);
    const wx = cx + localX;
    const wy = trackElevationY(z, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0, side > 0 ? Math.PI : 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    flagInst.setMatrixAt(i, dummy.matrix);

    tintColor.setHex(i % 2 === 0 ? 0xfacc15 : 0x0ea5e9);
    flagInst.setColorAt(i, tintColor);
  }
  poleInst.computeBoundingSphere();
  flagInst.computeBoundingSphere();
  group.add(poleInst, flagInst);

  // 5D. Fox Alpine Racing Club start gate — lightweight procedural identity piece
  const startGateZ = 42;
  const startGateCx = trackCenterX(startGateZ, curve);
  const startGateY = trackElevationY(startGateZ, curve);
  const startGate = new THREE.Group();
  startGate.position.set(startGateCx, startGateY, startGateZ);
  startGate.rotation.y = trackTangentYaw(startGateZ);

  const clubPostGeo = new THREE.CylinderGeometry(0.34, 0.44, 6.6, 10);
  const clubPostMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.34,
    metalness: 0.28,
    clearcoat: 0.45,
  });
  const clubCapGeo = new THREE.SphereGeometry(0.48, 10, 8);
  const clubBeamGeo = new THREE.BoxGeometry(27.5, 0.72, 0.9);
  const clubBeamMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xb45309,
    emissiveIntensity: 0.18,
    roughness: 0.32,
    metalness: 0.18,
  });
  const clubBannerTex = createRacingClubBannerTexture(maxAnisotropy);
  const clubBannerGeo = new THREE.PlaneGeometry(20.5, 2.35);
  const clubBannerMat = new THREE.MeshStandardMaterial({
    map: clubBannerTex,
    emissive: 0xffffff,
    emissiveMap: clubBannerTex,
    emissiveIntensity: 0.28,
    roughness: 0.34,
    side: THREE.DoubleSide,
  });
  const startLineGeo = new THREE.PlaneGeometry(24.5, 0.72);
  startLineGeo.rotateX(-Math.PI / 2);
  const startLineMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  disposables.push(
    clubPostGeo,
    clubPostMat,
    clubCapGeo,
    clubBeamGeo,
    clubBeamMat,
    clubBannerTex,
    clubBannerGeo,
    clubBannerMat,
    startLineGeo,
    startLineMat
  );

  [-13.1, 13.1].forEach((px) => {
    const post = new THREE.Mesh(clubPostGeo, clubPostMat);
    post.position.set(px, 3.3, 0);
    post.castShadow = !isSoftwareGl;
    startGate.add(post);

    const cap = new THREE.Mesh(clubCapGeo, clubBeamMat);
    cap.position.set(px, 6.85, 0);
    startGate.add(cap);
  });

  const clubBeam = new THREE.Mesh(clubBeamGeo, clubBeamMat);
  clubBeam.position.set(0, 6.55, 0);
  clubBeam.castShadow = !isSoftwareGl;
  startGate.add(clubBeam);

  const clubBanner = new THREE.Mesh(clubBannerGeo, clubBannerMat);
  clubBanner.position.set(0, 5.35, -0.54);
  clubBanner.rotation.y = Math.PI;
  startGate.add(clubBanner);

  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.position.set(0, 0.13, 0);
  startGate.add(startLine);
  group.add(startGate);

  // 6. Ski Jump Ramps
  const ramps: JumpRamp[] = [];
  const rampGeo = new THREE.BoxGeometry(4.4, 0.65, 6.4);
  const rampMat = new THREE.MeshPhysicalMaterial({
    color: 0x0369a1,
    emissive: 0x0284c7,
    emissiveIntensity: trackId === 'aurora' || trackId === 'canyon' ? 0.75 : 0.4,
    roughness: 0.25,
    metalness: 0.25,
    clearcoat: 0.7,
  });
  const rampTrimGeo = new THREE.BoxGeometry(4.55, 0.18, 0.72);
  const rampTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  const railGeo = new THREE.BoxGeometry(0.18, 0.38, 6.45);
  const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  disposables.push(rampGeo, rampMat, rampTrimGeo, rampTrimMat, railGeo, railMat);

  const rampPlacements: Array<{ x: number; y: number; z: number }> = [];
  for (let rz = 270; rz < trackLength - 180; rz += cfg.rampSpacing) {
    if (trackId === 'expedition' && rz > 2200 && rz < 2640) continue;
    const cx = trackCenterX(rz, curve);
    const rx = (rng() - 0.5) * 11;
    const wx = cx + rx;
    const wy = trackElevationY(rz, curve) + Math.pow(Math.abs(rx) / TRACK_HALF_WIDTH, 2.4) * 1.95;

    rampPlacements.push({ x: wx, y: wy + 0.18, z: rz });
    ramps.push({
      z: rz,
      x: wx,
      width: 4.5,
      length: 6.5,
      height: 1.5,
    });
  }

  const rampDeckInst = new THREE.InstancedMesh(rampGeo, rampMat, rampPlacements.length);
  const rampRailInst = new THREE.InstancedMesh(railGeo, railMat, rampPlacements.length * 2);
  const rampLipInst = new THREE.InstancedMesh(rampTrimGeo, rampTrimMat, rampPlacements.length * 3);
  rampDeckInst.castShadow = true;
  rampDeckInst.receiveShadow = true;

  const rampBase = new THREE.Object3D();
  const rampLocalMatrix = new THREE.Matrix4();
  const writeRampInstance = (
    instanced: THREE.InstancedMesh,
    index: number,
    placement: { x: number; y: number; z: number },
    localX: number,
    localY: number,
    localZ: number
  ) => {
    rampBase.position.set(placement.x, placement.y, placement.z);
    rampBase.rotation.set(-0.32, 0, 0);
    rampBase.scale.set(1, 1, 1);
    rampBase.updateMatrix();
    rampLocalMatrix.identity().setPosition(localX, localY, localZ);
    instanced.setMatrixAt(index, rampBase.matrix.clone().multiply(rampLocalMatrix));
  };

  let rampRailIdx = 0;
  let rampLipIdx = 0;
  rampPlacements.forEach((placement, index) => {
    writeRampInstance(rampDeckInst, index, placement, 0, 0, 0);
    [-2.2, 2.2].forEach((sx) => {
      writeRampInstance(rampRailInst, rampRailIdx++, placement, sx, 0.36, 0);
    });
    [-1.4, 0.6, 2.65].forEach((cz) => {
      writeRampInstance(rampLipInst, rampLipIdx++, placement, 0, 0.33, cz);
    });
  });

  [rampDeckInst, rampRailInst, rampLipInst].forEach((instanced) => {
    instanced.computeBoundingSphere();
    group.add(instanced);
  });

  // 7. Snow-Capped PBR Granite Boulders
  const rocks: ObstacleRock[] = [];
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 1);
  const rockCapGeo = new THREE.SphereGeometry(0.88, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: rockAlbedoTex,
    normalMap: rockNormalTex,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.85,
    metalness: 0.08,
  });
  const rockCapMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0xaed7f5 : 0xdbe7f3,
    normalMap: snowNormalTex,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.68,
    metalness: 0.02,
  });

  const rockCount = cfg.rockCount;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const rockCapInst = new THREE.InstancedMesh(rockCapGeo, rockCapMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockCapInst.castShadow = true;

  const hazardChevronShape = new THREE.Shape();
  hazardChevronShape.moveTo(-0.95, -0.58);
  hazardChevronShape.lineTo(0.58, 0);
  hazardChevronShape.lineTo(-0.95, 0.58);
  hazardChevronShape.lineTo(-0.34, 0);
  hazardChevronShape.closePath();
  const hazardChevronGeo = new THREE.ShapeGeometry(hazardChevronShape);
  const hazardChevronMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const hazardChevronInst = new THREE.InstancedMesh(hazardChevronGeo, hazardChevronMat, rockCount * 2);
  hazardChevronInst.renderOrder = 2;
  const hazardChevronCandidates: { z: number; localX: number; direction: number }[] = [];
  let placedHazardChevrons = 0;

  disposables.push(rockGeo, rockCapGeo, rockMat, rockCapMat, hazardChevronGeo, hazardChevronMat);

  let placedRocks = 0;
  for (let attempt = 0; attempt < 420 && placedRocks < rockCount; attempt++) {
    const z = 620 + rng() * (trackLength - 720);
    if (ramps.some((r) => Math.abs(r.z - z) < 28)) continue;
    if (Math.abs(z - canyonGateZ) < 38) continue;
    if (trackId === 'expedition' && z > 2215 && z < 2635) continue;

    const cx = trackCenterX(z, curve);
    const rutX = iceRutOffsetX(z, curve);
    let localX = (rng() - 0.5) * (TRACK_HALF_WIDTH * 1.65);
    if (Math.abs(localX - rutX) < 2.2) {
      localX += localX >= rutX ? 3.2 : -3.2;
    }
    const wx = cx + localX;
    const wy = trackElevationY(z, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;
    const scale = 0.85 + rng() * 0.55;

    dummy.position.set(wx, wy + 0.55 * scale, z);
    dummy.rotation.set(rng() * 0.3, rng() * Math.PI * 2, rng() * 0.3);
    dummy.scale.set(scale * 1.15, scale * 0.85, scale);
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);

    dummy.position.set(wx, wy + 0.86 * scale, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(scale * 0.82, scale * 0.46, scale * 0.74);
    dummy.updateMatrix();
    rockCapInst.setMatrixAt(placedRocks, dummy.matrix);

    tintColor.setHex(rng() > 0.4 ? 0xbcc9d8 : 0x9fb1c4);
    rockInst.setColorAt(placedRocks, tintColor);

    const safeDirection = localX > 0 ? -1 : 1;
    const safeLocalX = THREE.MathUtils.clamp(
      localX + safeDirection * 4.8,
      -TRACK_HALF_WIDTH + 2.2,
      TRACK_HALF_WIDTH - 2.2
    );
    [68, 42].forEach((warningOffset) => {
      hazardChevronCandidates.push({
        z: z - warningOffset,
        localX: safeLocalX,
        direction: safeDirection,
      });
    });

    rocks.push({
      z,
      x: wx,
      radius: 1.08 * scale,
      hit: false,
      nearMissed: false,
    });
    placedRocks++;
  }
  hazardChevronCandidates.forEach((candidate) => {
    const markerCx = trackCenterX(candidate.z, curve);
    const markerWorldX = markerCx + candidate.localX;
    const blockedByRock = rocks.some(
      (rock) =>
        Math.abs(rock.z - candidate.z) < 2.4 &&
        Math.abs(rock.x - markerWorldX) < rock.radius + 2.0
    );
    if (blockedByRock) return;

    const markerY =
      trackElevationY(candidate.z, curve) +
      Math.pow(Math.abs(candidate.localX) / TRACK_HALF_WIDTH, 2.4) * 1.95 +
      0.09;
    dummy.position.set(markerWorldX, markerY, candidate.z);
    dummy.rotation.set(-Math.PI / 2, trackTangentYaw(candidate.z), 0);
    dummy.scale.set(candidate.direction * 1.65, 1.35, 1);
    dummy.updateMatrix();
    hazardChevronInst.setMatrixAt(placedHazardChevrons, dummy.matrix);
    placedHazardChevrons += 1;
  });

  rockInst.count = placedRocks;
  rockCapInst.count = placedRocks;
  hazardChevronInst.count = placedHazardChevrons;
  rockInst.computeBoundingSphere();
  rockCapInst.computeBoundingSphere();
  hazardChevronInst.computeBoundingSphere();
  group.add(rockInst, rockCapInst, hazardChevronInst);

  // 8. Gold FROST Coins & Cyan Crystals
  const collectibles: CollectibleItem[] = [];
  const coinGeo = new THREE.TorusGeometry(0.42, 0.12, 10, 24);
  const coinMat = new THREE.MeshPhysicalMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: trackId === 'aurora' ? 0.85 : 0.55,
    metalness: 0.9,
    roughness: 0.14,
    clearcoat: 0.8,
  });

  const crystalGeo = new THREE.OctahedronGeometry(0.52, 0);
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: trackId === 'aurora' ? 0x2dd4bf : 0x38bdf8,
    emissive: trackId === 'aurora' ? 0x0d9488 : 0x0284c7,
    emissiveIntensity: trackId === 'aurora' || trackId === 'canyon' ? 1.15 : 0.75,
    metalness: 0.25,
    roughness: 0.08,
    clearcoat: 1.0,
    iridescence: 0.6,
  });

  const maxCoins = 104;
  const maxCrystals = 40;
  const coinInstanced = new THREE.InstancedMesh(coinGeo, coinMat, maxCoins);
  const crystalInstanced = new THREE.InstancedMesh(crystalGeo, crystalMat, maxCrystals);
  disposables.push(coinGeo, coinMat, crystalGeo, crystalMat);

  let coinIdx = 0;
  let crystalIdx = 0;

  for (let z = 95; z < trackLength - 80 && coinIdx < maxCoins; z += 42) {
    const cx = trackCenterX(z, curve);
    const nearRamp = ramps.find((r) => Math.abs(r.z + 10 - z) < 12);
    const localX = nearRamp ? nearRamp.x - cx : iceRutOffsetX(z, curve) + (rng() - 0.5) * 3.5;
    const wx = cx + localX;
    const baseY = trackElevationY(z, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;
    const wy = nearRamp ? baseY + 3.4 : baseY + 0.95;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coinInstanced.setMatrixAt(coinIdx, dummy.matrix);

    collectibles.push({
      id: collectibles.length,
      kind: 'coin',
      z,
      x: wx,
      y: wy,
      collected: false,
      meshIndex: coinIdx,
    });
    coinIdx++;
  }

  const inExpeditionCave = (z: number) => trackId === 'expedition' && z >= 2230 && z <= 2630;

  for (let z = 210; z < trackLength - 120 && crystalIdx < maxCrystals; z += 320) {
    if (inExpeditionCave(z)) continue;
    const cx = trackCenterX(z, curve);
    const localX = iceRutOffsetX(z, curve);
    const wx = cx + localX;
    const wy = trackElevationY(z, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95 + 1.1;

    dummy.position.set(wx, wy, z);
    dummy.rotation.set(0.3, 0, 0.2);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crystalInstanced.setMatrixAt(crystalIdx, dummy.matrix);

    collectibles.push({
      id: collectibles.length,
      kind: 'crystal',
      z,
      x: wx,
      y: wy,
      collected: false,
      meshIndex: crystalIdx,
    });
    crystalIdx++;
  }

  if (trackId === 'expedition') {
    for (let z = 2260; z <= 2605 && crystalIdx < maxCrystals; z += 26) {
      const cx = trackCenterX(z, curve);
      const localX = Math.sin(z * 0.11) * 3.9;
      const wx = cx + localX;
      const groundY =
        trackElevationY(z, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;
      const wy = groundY + 1.3;

      dummy.position.set(wx, wy, z);
      dummy.rotation.set(0.3, 0, 0.2);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crystalInstanced.setMatrixAt(crystalIdx, dummy.matrix);

      collectibles.push({
        id: collectibles.length,
        kind: 'crystal',
        z,
        x: wx,
        y: wy,
        collected: false,
        meshIndex: crystalIdx,
        falling: true,
        ceilingY: groundY + 5.6,
        fallPhase: (z % 104) / 26,
      });
      crystalIdx++;
    }
  }

  coinInstanced.count = coinIdx;
  crystalInstanced.count = crystalIdx;
  coinInstanced.frustumCulled = false;
  crystalInstanced.frustumCulled = false;
  group.add(coinInstanced, crystalInstanced);

  // 9. Grand Alpine Finish Pavilion («ФИНИШ · ЛЕДЯНОЙ ЖЕЛОБ»)
  const finCx = trackCenterX(trackLength, curve);
  const finY = trackElevationY(trackLength, curve);
  const archGroup = new THREE.Group();
  archGroup.position.set(finCx, finY, trackLength);
  const finishArchMatrix = new THREE.Matrix4().makeTranslation(finCx, finY, trackLength);
  const proceduralFinishArchMeshes: THREE.Mesh[] = [];

  const postGeo = new THREE.CylinderGeometry(0.45, 0.54, 9.2, 12);
  const postMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.3,
    metalness: 0.32,
    clearcoat: 0.55,
  });
  const bannerTex = createFinishBannerTexture(maxAnisotropy);
  const bannerGeo = new THREE.BoxGeometry(27, 2.7, 0.8);
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissive: 0xffffff,
    emissiveMap: bannerTex,
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  const finLineGeo = new THREE.PlaneGeometry(25, 1.8);
  finLineGeo.rotateX(-Math.PI / 2);
  const finLineMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const standGeo = new THREE.BoxGeometry(4.2, 3.4, 16);
  const beaconGeo = new THREE.SphereGeometry(0.55, 10, 8);
  disposables.push(
    postGeo,
    postMat,
    bannerTex,
    bannerGeo,
    bannerMat,
    finLineGeo,
    finLineMat,
    standGeo,
    beaconGeo
  );

  [-13, 13].forEach((px) => {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(px, 4.6, 0);
    post.castShadow = true;
    archGroup.add(post);
    proceduralFinishArchMeshes.push(post);

    const beacon = new THREE.Mesh(beaconGeo, warmGlassMat);
    beacon.position.set(px, 9.4, 0);
    archGroup.add(beacon);
    proceduralFinishArchMeshes.push(beacon);

    const stand = new THREE.Mesh(standGeo, timberMat);
    stand.position.set(px * 1.38, 2.2, -3.5);
    stand.castShadow = true;
    archGroup.add(stand);
  });
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(0, 8.2, 0);
  archGroup.add(banner);
  proceduralFinishArchMeshes.push(banner);

  const finLine = new THREE.Mesh(finLineGeo, finLineMat);
  finLine.position.set(0, 0.14, 0);
  archGroup.add(finLine);

  group.add(archGroup);

  // 10. Slalom Speed Gates
  const speedGates: SpeedGate[] = [];
  const sgPillarGeo = new THREE.CylinderGeometry(0.14, 0.18, 3.6, 10);
  const sgCrossGeo = new THREE.BoxGeometry(5.0, 0.28, 0.24);
  const sgMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0x2dd4bf : 0x22d3ee,
    emissive: trackId === 'aurora' ? 0x14b8a6 : 0x06b6d4,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  disposables.push(sgPillarGeo, sgCrossGeo, sgMat);

  for (let gz = 370; gz <= trackLength - 220; gz += 340) {
    const cx = trackCenterX(gz, curve);
    const localX = (rng() - 0.5) * 14;
    const wx = cx + localX;
    const wy = trackElevationY(gz, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;

    const gateGroup = new THREE.Group();
    gateGroup.position.set(wx, wy, gz);

    [-2.4, 2.4].forEach((px) => {
      const p = new THREE.Mesh(sgPillarGeo, sgMat);
      p.position.set(px, 1.8, 0);
      gateGroup.add(p);
    });
    const topBar = new THREE.Mesh(sgCrossGeo, sgMat);
    topBar.position.set(0, 3.6, 0);
    gateGroup.add(topBar);

    group.add(gateGroup);
    speedGates.push({ z: gz, x: wx, halfWidth: 2.55, passed: false });
  }

  // 11. Turbo Ice Boost Pads (glowing cyan-gold chevron plates)
  const boostPads: BoostPad[] = [];
  const padGeo = new THREE.PlaneGeometry(3.25, 4.8);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.05,
    roughness: 0.1,
    metalness: 0.3,
    transparent: true,
    opacity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const padChevronGeo = new THREE.BoxGeometry(1.55, 0.08, 0.28);
  const padChevronMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
  });
  disposables.push(padGeo, padMat, padChevronGeo, padChevronMat);

  for (let bz = 210; bz < trackLength - 190; bz += trackId === 'canyon' ? 300 : 360) {
    const cx = trackCenterX(bz, curve);
    const rutX = iceRutOffsetX(bz, curve);
    const sideDir = rutX >= 0 ? -1 : 1;
    const localX = THREE.MathUtils.clamp(
      sideDir * (4.5 + rng() * 4.5),
      -TRACK_HALF_WIDTH + 3,
      TRACK_HALF_WIDTH - 3
    );
    const wx = cx + localX;
    const wy = trackElevationY(bz, curve) + Math.pow(Math.abs(localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;

    const padGroup = new THREE.Group();
    padGroup.position.set(wx, wy + 0.1, bz);
    padGroup.rotation.x = cfg.slope;

    const plate = new THREE.Mesh(padGeo, padMat);
    padGroup.add(plate);

    [-1.25, 0, 1.25].forEach((cz) => {
      [-1, 1].forEach((side) => {
        const bar = new THREE.Mesh(padChevronGeo, padChevronMat);
        bar.position.set(side * 0.52, 0.06, cz);
        bar.rotation.y = side * 0.58;
        padGroup.add(bar);
      });
    });

    group.add(padGroup);
    boostPads.push({ z: bz, x: wx, halfWidth: 2.1, triggeredCooldown: 0 });
  }

  // 12. Dynamic Rolling Snow Boulders (moving obstacles across the slope)
  const rollingBoulders: RollingBoulder[] = [];
  const snowballGeo = new THREE.IcosahedronGeometry(1.32, 1);
  const snowballMat = new THREE.MeshStandardMaterial({
    color: trackId === 'aurora' ? 0xdbeafe : 0xf8fafc,
    normalMap: snowNormalTex,
    normalScale: new THREE.Vector2(0.55, 0.55),
    emissive: trackId === 'aurora' ? 0x1e3a8a : 0x000000,
    emissiveIntensity: 0.25,
    roughness: 0.72,
    metalness: 0.04,
  });
  const snowballBandGeo = new THREE.TorusGeometry(1.24, 0.09, 6, 32);
  snowballBandGeo.rotateX(Math.PI / 2);
  const snowballBandMat = new THREE.MeshStandardMaterial({
    color: 0x155e75,
    emissive: 0x0891b2,
    emissiveIntensity: 0.55,
    roughness: 0.38,
    metalness: 0.12,
  });
  disposables.push(snowballGeo, snowballMat, snowballBandGeo, snowballBandMat);

  const rollingCount =
    trackId === 'peak' ? 10 : trackId === 'canyon' || trackId === 'aurora' ? 8 : 6;
  for (let i = 0; i < rollingCount; i++) {
    const rz = 620 + (i / rollingCount) * (trackLength - 820);
    if (ramps.some((r) => Math.abs(r.z - rz) < 35)) continue;
    if (Math.abs(rz - canyonGateZ) < 45) continue;
    if (trackId === 'expedition' && rz > 2200 && rz < 2640) continue;
    const cx = trackCenterX(rz, curve);
    const wy = trackElevationY(rz, curve);
    const mesh = new THREE.Mesh(snowballGeo, snowballMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const iceBand = new THREE.Mesh(snowballBandGeo, snowballBandMat);
    iceBand.rotation.z = (i % 3) * 0.42 - 0.42;
    mesh.add(iceBand);
    mesh.position.set(cx, wy + 1.25, rz);
    group.add(mesh);

    rollingBoulders.push({
      z: rz,
      baseCx: cx,
      amp: 7.5 + rng() * 3.5,
      speed: (1.35 + rng() * 0.7) * (trackId === 'peak' ? 1.2 : 1.0),
      phase: rng() * Math.PI * 2,
      radius: 1.32,
      x: cx,
      y: wy + 1.25,
      hit: false,
      nearMissed: false,
      mesh,
    });
  }

  return {
    group,
    curve,
    trackLength,
    rocks,
    ramps,
    speedGates,
    boostPads,
    rollingBoulders,
    collectibles,
    coinInstanced,
    crystalInstanced,
    heroPinePlacements,
    proceduralPineMeshes: [trunkInst, cone1Inst, cone2Inst, cone3Inst],
    finishArchMatrix,
    canyonGateMatrix,
    frozenWaterfallMatrix,
    clockTowerMatrix,
    iceBridgeMatrix,
    cocoaFireMatrix,
    finishPodiumMatrix,
    crystalClusterMatrices,
    iceGuardianMatrix,
    expeditionIceBridgeMatrices,
    grabGlacierMatrices,
    grabMountainRangeMatrices,
    grabCanyonWallMatrices,
    grabCliffFaceMatrices,
    grabCaveEntranceMatrices,
    grabRockArchMatrices,
    grabIcebergMatrices,
    grabWaterfallMatrices,
    grabSnowDriftMatrices,
    alpineGrandFirMatrices,
    alpineWindsweptPineMatrices,
    alpineSnowbankMatrices,
    alpineRockOutcropMatrices,
    alpineIceCrystalMatrices,
    alpineFootbridgeMatrices,
    alpineGuesthouseMatrices,
    alpineEvergreenChaletMatrices,
    crystalTunnelMatrices,
    crystalTunnelGateMatrices,
    icicleDrops,
    icicleInstanced,
    spectatorMatrices,
    snowFoxMatrix,
    alpineChaletMatrices,
    villageLanternMatrices,
    snowmanMatrices,
    snowBarricadeMatrices,
    marketStallMatrices,
    villageTreeMatrices,
    skiLiftTowerMatrices,
    treeGroveMatrices,
    villageClutterMatrices,
    proceduralFinishArchMeshes,
    crystalLightAnchors,
    lanternLightAnchors,
    terrainYOffsetAt: estimateTerrainYOffset,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
