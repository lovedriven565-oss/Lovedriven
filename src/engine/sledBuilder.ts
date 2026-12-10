import * as THREE from 'three';
import { SLED_SKINS } from '../data/gameData';
import { SledSkinId } from '../types/game';
import {
  createContactShadowTexture,
  createHullDetailTexture,
  createHullNormalTexture,
} from './proceduralTextures';

export interface SledRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  riderGroup: THREE.Group;
  scarfSegments: THREE.Mesh[];
  boosterGlows: THREE.Mesh[];
  boosterFlames: THREE.Mesh[];
  boosterNozzles: THREE.Mesh[];
  shadowPlane: THREE.Mesh;
  dispose: () => void;
}

export function buildPlayerSled(skinId: SledSkinId, maxAnisotropy: number): SledRig {
  const skin = SLED_SKINS[skinId];
  const disposables: Array<{ dispose: () => void }> = [];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const hullTex = createHullDetailTexture(skinId, maxAnisotropy);
  const hullNormalTex = createHullNormalTexture(skinId, maxAnisotropy);
  disposables.push(hullTex, hullNormalTex);

  const runnerMat = new THREE.MeshPhysicalMaterial({
    color: skin.runnerColor,
    metalness: 0.96,
    roughness: 0.1,
    clearcoat: 0.85,
  });
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: skin.hullColor,
    map: hullTex,
    normalMap: hullNormalTex,
    normalScale: new THREE.Vector2(0.42, 0.42),
    metalness: skin.hullMetalness,
    roughness: skin.hullRoughness,
    clearcoat: 0.95,
    clearcoatRoughness: 0.1,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: skin.accentColor,
    metalness: 0.4,
    roughness: 0.24,
    clearcoat: 0.6,
  });
  const parkaMat = new THREE.MeshStandardMaterial({
    color: skin.parkaColor,
    roughness: 0.72,
    metalness: 0.04,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: skin.scarfColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.9,
    roughness: 0.06,
    clearcoat: 1.0,
    iridescence: 0.5,
  });
  const windshieldMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    metalness: 0.15,
    roughness: 0.08,
    transparent: true,
    opacity: 0.45,
    clearcoat: 1.0,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.55,
    metalness: 0.28,
  });
  const headLedMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x7dd3fc,
    emissiveIntensity: 1.4,
    roughness: 0.15,
  });
  const boosterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.5,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(
    runnerMat,
    hullMat,
    accentMat,
    parkaMat,
    scarfMat,
    visorMat,
    windshieldMat,
    darkTrimMat,
    headLedMat,
    boosterMat,
    flameMat
  );

  // 1. Twin curved steel runners sitting flush at y = 0
  const runnerShape = new THREE.Shape();
  runnerShape.moveTo(-1.35, 0.02);
  runnerShape.lineTo(1.08, 0.02);
  runnerShape.quadraticCurveTo(1.46, 0.04, 1.58, 0.38);
  runnerShape.lineTo(1.46, 0.43);
  runnerShape.quadraticCurveTo(1.33, 0.14, 1.04, 0.12);
  runnerShape.lineTo(-1.3, 0.12);
  runnerShape.closePath();

  const runnerGeo = new THREE.ExtrudeGeometry(runnerShape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  runnerGeo.rotateY(-Math.PI / 2);
  disposables.push(runnerGeo);

  [-0.48, 0.48].forEach((rx) => {
    const runner = new THREE.Mesh(runnerGeo, runnerMat);
    runner.position.set(rx + 0.037, 0, 0);
    runner.castShadow = true;
    bodyGroup.add(runner);
  });

  // 2. Suspension struts
  const strutGeo = new THREE.BoxGeometry(0.98, 0.08, 0.12);
  disposables.push(strutGeo);
  [-0.74, 0.05, 0.76].forEach((sz) => {
    const strut = new THREE.Mesh(strutGeo, darkTrimMat);
    strut.position.set(0, 0.18, sz);
    strut.castShadow = true;
    bodyGroup.add(strut);
  });

  // 3. Sculpted aerodynamic sled hull
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.48, -1.28);
  hullShape.lineTo(0.48, -1.28);
  hullShape.lineTo(0.44, 0.65);
  hullShape.quadraticCurveTo(0.34, 1.36, 0, 1.52);
  hullShape.quadraticCurveTo(-0.34, 1.36, -0.44, 0.65);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.045,
    bevelSegments: 3,
  });
  hullGeo.rotateX(Math.PI / 2);
  disposables.push(hullGeo);

  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.position.set(0, 0.39, 0);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 4. Aero racing stripe, front LED bar, side grab rails & tinted windshield
  const cowlGeo = new THREE.BoxGeometry(0.24, 0.11, 1.6);
  const ledGeo = new THREE.BoxGeometry(0.36, 0.05, 0.08);
  const railGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.25, 8);
  railGeo.rotateX(Math.PI / 2);
  const shieldGeo = new THREE.CylinderGeometry(0.34, 0.42, 0.32, 12, 1, true, -0.8, 1.6);
  disposables.push(cowlGeo, ledGeo, railGeo, shieldGeo);

  const stripe = new THREE.Mesh(cowlGeo, accentMat);
  stripe.position.set(0, 0.41, 0.25);
  bodyGroup.add(stripe);

  const noseLed = new THREE.Mesh(ledGeo, headLedMat);
  noseLed.position.set(0, 0.35, 1.48);
  bodyGroup.add(noseLed);

  // Reinforced front bumper arc + rear brake LED bar + cockpit steering yoke
  const bumperGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 16, Math.PI);
  const tailLedGeo = new THREE.BoxGeometry(0.46, 0.045, 0.05);
  const tailLedMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });
  const handlePostGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.34, 8);
  const handleBarGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8);
  handleBarGeo.rotateZ(Math.PI / 2);
  disposables.push(bumperGeo, tailLedGeo, tailLedMat, handlePostGeo, handleBarGeo);

  const bumper = new THREE.Mesh(bumperGeo, darkTrimMat);
  bumper.position.set(0, 0.28, 1.26);
  bumper.rotation.x = Math.PI / 2;
  bodyGroup.add(bumper);

  const tailLed = new THREE.Mesh(tailLedGeo, tailLedMat);
  tailLed.position.set(0, 0.42, -1.29);
  bodyGroup.add(tailLed);

  const handlePost = new THREE.Mesh(handlePostGeo, darkTrimMat);
  handlePost.position.set(0, 0.54, 0.28);
  handlePost.rotation.x = -0.35;
  bodyGroup.add(handlePost);

  const handleBar = new THREE.Mesh(handleBarGeo, runnerMat);
  handleBar.position.set(0, 0.69, 0.2);
  bodyGroup.add(handleBar);

  [-0.49, 0.49].forEach((sx) => {
    const rail = new THREE.Mesh(railGeo, runnerMat);
    rail.position.set(sx, 0.44, -0.15);
    bodyGroup.add(rail);
  });

  const shield = new THREE.Mesh(shieldGeo, windshieldMat);
  shield.position.set(0, 0.56, 0.85);
  shield.rotation.x = -0.55;
  bodyGroup.add(shield);

  // 5. Rear twin thermo-boosters + additive volumetric flame cones
  const nozzleGeo = new THREE.CylinderGeometry(0.085, 0.115, 0.36, 12);
  nozzleGeo.rotateX(Math.PI / 2);
  const glowGeo = new THREE.CircleGeometry(0.08, 12);
  const flameGeo = new THREE.ConeGeometry(0.14, 1.35, 10, 1, true);
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -0.68);
  disposables.push(nozzleGeo, glowGeo, flameGeo);

  const boosterGlows: THREE.Mesh[] = [];
  const boosterFlames: THREE.Mesh[] = [];
  const boosterNozzles: THREE.Mesh[] = [];
  [-0.25, 0.25].forEach((bx) => {
    const nozzle = new THREE.Mesh(nozzleGeo, darkTrimMat);
    nozzle.position.set(bx, 0.34, -1.3);
    nozzle.castShadow = true;
    bodyGroup.add(nozzle);
    boosterNozzles.push(nozzle);

    const glow = new THREE.Mesh(glowGeo, boosterMat);
    glow.position.set(bx, 0.34, -1.49);
    glow.rotation.y = Math.PI;
    bodyGroup.add(glow);
    boosterGlows.push(glow);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(bx, 0.34, -1.48);
    bodyGroup.add(flame);
    boosterFlames.push(flame);
  });

  // 6. Rider Group (torso, shoulders, helmet, iridescent visor, animated scarf)
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.43, -0.15);
  bodyGroup.add(riderGroup);

  const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.44, 6, 12);
  const headGeo = new THREE.SphereGeometry(0.215, 16, 12);
  const visorGeo = new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI, 0.32, 0.72);
  const armGeo = new THREE.CapsuleGeometry(0.075, 0.42, 4, 8);
  disposables.push(torsoGeo, headGeo, visorGeo, armGeo);

  const torso = new THREE.Mesh(torsoGeo, parkaMat);
  torso.position.set(0, 0.34, 0.05);
  torso.rotation.x = 0.5;
  torso.castShadow = true;
  riderGroup.add(torso);

  const helmet = new THREE.Mesh(headGeo, accentMat);
  helmet.position.set(0, 0.75, 0.35);
  helmet.castShadow = true;
  riderGroup.add(helmet);

  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.75, 0.36);
  visor.rotation.y = -Math.PI / 2;
  riderGroup.add(visor);

  // Helmet aero crest + goggle strap band
  const crestGeo = new THREE.BoxGeometry(0.06, 0.06, 0.28);
  const strapGeo = new THREE.TorusGeometry(0.218, 0.018, 6, 18);
  strapGeo.rotateX(Math.PI / 2);
  disposables.push(crestGeo, strapGeo);

  const crest = new THREE.Mesh(crestGeo, scarfMat);
  crest.position.set(0, 0.96, 0.32);
  riderGroup.add(crest);

  const strap = new THREE.Mesh(strapGeo, darkTrimMat);
  strap.position.set(0, 0.76, 0.35);
  riderGroup.add(strap);

  [-0.26, 0.26].forEach((ax) => {
    const arm = new THREE.Mesh(armGeo, parkaMat);
    arm.position.set(ax * 0.9, 0.4, 0.32);
    arm.rotation.x = 1.05;
    arm.rotation.z = ax > 0 ? 0.24 : -0.24;
    arm.castShadow = true;
    riderGroup.add(arm);
  });

  const scarfGeo = new THREE.BoxGeometry(0.14, 0.05, 0.34);
  disposables.push(scarfGeo);
  const scarfSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(scarfGeo, scarfMat);
    seg.position.set(0, 0.58 - i * 0.03, 0.1 - i * 0.29);
    riderGroup.add(seg);
    scarfSegments.push(seg);
  }

  // 7. Ground contact shadow plane
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.85, 3.35);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(shadowTex, shadowGeo, shadowMat);

  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  return {
    root,
    bodyGroup,
    riderGroup,
    scarfSegments,
    boosterGlows,
    boosterFlames,
    boosterNozzles,
    shadowPlane,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface GhostSledRig {
  root: THREE.Group;
  labelSprite: THREE.Sprite;
  dispose: () => void;
}

export function buildGhostSled(label: string, isFriend: boolean, colorHex: number): GhostSledRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();

  const ghostMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: isFriend ? 0.95 : 0.55,
    transparent: true,
    opacity: isFriend ? 0.64 : 0.44,
    roughness: 0.2,
    metalness: 0.35,
    depthWrite: false,
  });
  disposables.push(ghostMat);

  const hullGeo = new THREE.BoxGeometry(0.88, 0.22, 2.45);
  const riderGeo = new THREE.CapsuleGeometry(0.22, 0.45, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.19, 10, 8);
  disposables.push(hullGeo, riderGeo, headGeo);

  const hull = new THREE.Mesh(hullGeo, ghostMat);
  hull.position.y = 0.22;
  root.add(hull);

  const rider = new THREE.Mesh(riderGeo, ghostMat);
  rider.position.set(0, 0.64, -0.08);
  rider.rotation.x = 0.45;
  root.add(rider);

  const head = new THREE.Mesh(headGeo, ghostMat);
  head.position.set(0, 1.0, 0.18);
  root.add(head);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isFriend ? 'rgba(234, 88, 12, 0.92)' : 'rgba(8, 17, 33, 0.82)';
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 46, 12);
  ctx.fill();
  ctx.strokeStyle = isFriend ? '#fed7aa' : '#38bdf8';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 15), 128, 32);

  const labelTex = new THREE.CanvasTexture(canvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const spriteMat = new THREE.SpriteMaterial({
    map: labelTex,
    transparent: true,
    depthTest: true,
  });
  disposables.push(labelTex, spriteMat);

  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, 1.82, 0);
  sprite.scale.set(1.62, 0.41, 1);
  root.add(sprite);

  return {
    root,
    labelSprite: sprite,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface OnlineRivalRig {
  rig: SledRig;
  setEmote: (emoji: string | null) => void;
  dispose: () => void;
}

export function buildOnlineRivalSled(
  label: string,
  skinId: SledSkinId,
  maxAnisotropy: number
): OnlineRivalRig {
  const rig = buildPlayerSled(skinId, maxAnisotropy);
  const disposables: Array<{ dispose: () => void }> = [];

  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
  });
  disposables.push(tex, spriteMat);

  let currentEmote: string | null = null;
  const drawPlate = (emote: string | null) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.92)';
    ctx.beginPath();
    ctx.roundRect(14, 10, 272, 50, 14);
    ctx.fill();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#060b16';
    ctx.font = 'bold 23px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = emote ? `${emote} ${label.slice(0, 12)}` : `LIVE · ${label.slice(0, 13)}`;
    ctx.fillText(text, 150, 36);
    tex.needsUpdate = true;
  };

  drawPlate(null);
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, 1.95, 0);
  sprite.scale.set(1.9, 0.46, 1);
  rig.root.add(sprite);

  return {
    rig,
    setEmote: (emoji: string | null) => {
      if (emoji === currentEmote) return;
      currentEmote = emoji;
      drawPlate(emoji);
    },
    dispose: () => {
      rig.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}

