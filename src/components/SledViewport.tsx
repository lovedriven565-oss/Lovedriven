import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  SLED_SKINS,
  NITRO_ACTIVATION_COST,
  TRACK_CONFIGS,
  TRACK_HALF_WIDTH,
  getZoneLabel,
  getTrackPositionLabels,
  getZoneShortLabel,
  computeZoneProgress,
  iceRutOffsetX,
  trackCenterX,
  trackElevationY,
} from '../data/gameData';
import { createSnowParticleTexture } from '../engine/proceduralTextures';
import {
  GhostSledRig,
  OnlineRivalRig,
  SledRig,
  buildGhostSled,
  buildOnlineRivalSled,
  buildPlayerSled,
} from '../engine/sledBuilder';
import { GLB_ASSET_PATHS, loadNormalizedGlbMesh, loadNormalizedGlbScene } from '../engine/glbAssets';
import { TrackWorld, buildTrackWorld } from '../engine/trackWorld';
import { buildVillageRestorationScene } from '../engine/villageRestorationScene';
import {
  GamePhase,
  GhostRun,
  GhostSample,
  LiveTelemetry,
  ReplayFrame,
  RunHighlight,
  RunSummary,
  SledSkinId,
  TrackModeId,
  UpgradeLevels,
  VillageNodeId,
  ZonePhase,
} from '../types/game';
import { LiveRivalTelemetry, OnlineRaceRecoverySnapshot } from '../types/multiplayer';
import { soundEngine } from '../utils/sound';
import { hapticImpact, hapticNotify } from '../utils/telegram';

interface OnlineRivalRosterItem {
  id: string;
  name: string;
  skinId: SledSkinId;
}

interface SledViewportProps {
  phase: GamePhase;
  paused: boolean;
  runKey: number;
  trackSeed: string;
  trackId: TrackModeId;
  skinId: SledSkinId;
  upgrades: UpgradeLevels;
  restoredVillageNodes: VillageNodeId[];
  ghosts: GhostRun[];
  masterLineGhost: GhostRun | null;
  isOnlineDuel: boolean;
  onlineRecoverySnapshot?: OnlineRaceRecoverySnapshot | null;
  onlineRoster: OnlineRivalRosterItem[];
  onlineRivalsRef: React.MutableRefObject<LiveRivalTelemetry[]>;
  incomingWaveEvent: { seq: number; fromName: string } | null;
  playerName: string;
  playerHandle: string;
  playerId: string;
  previousBest: number | null;
  squadCount: number;
  starsPassActive: boolean;
  triggerActionRef: React.MutableRefObject<(() => void) | null>;
  triggerWaveRef: React.MutableRefObject<(() => void) | null>;
  replayHighlight: RunHighlight | null;
  replayActive: boolean;
  onSendTelemetry?: (data: {
    z: number;
    x: number;
    y: number;
    vx: number;
    roll: number;
    flipProgress: number;
    nitroActive: boolean;
    speedKmh: number;
  }) => void;
  onTriggerFrostWave?: () => void;
  onTelemetry: (t: LiveTelemetry) => void;
  onFinish: (summary: RunSummary) => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scaleZero = new THREE.Vector3(0, 0, 0);
const _scaleOne = new THREE.Vector3(1, 1, 1);
const SLED_EDGE_CLEARANCE = 0.85;
const PLAYABLE_HALF_WIDTH = TRACK_HALF_WIDTH - SLED_EDGE_CLEARANCE;
const EDGE_CONTACT_HEIGHT = 1.05;
const FROST_REWARD_SCALE = 0.3;

const FOX_HOST_LINES = {
  start: [
    'Спокойные руки — быстрая линия. Я слежу с опушки!',
    'Сначала услышь склон, потом жми вперёд.',
    'Голубая колея — наш короткий путь к деревне.',
  ],
  jump: [
    'Летим! Только не закрывай глаза — приземление важнее смелости.',
    'Хороший трамплин! Держи корпус ровно.',
    'В воздухе время тянется — сделай его красивым.',
  ],
  trick: [
    'Вот это сальто! Я аж усы распушил.',
    'Один оборот есть — чисто сядь, и деревня это увидит.',
    'Красиво! Люблю, когда храбрость ровная, как лёд.',
  ],
  doubleTrick: [
    'Двойное! Даже снег подо мной ахнул.',
    'Два оборота! Ты уже не гость на этой горе.',
    'Вот это хвост закрутило! Приземлись мягко.',
  ],
  landing: [
    'Идеальное приземление! Так держать.',
    'Полозья легли как по маслу — разгон твой.',
    'Мягко! Вот за это я люблю быстрые сани.',
  ],
  failedTrick: [
    'Не довернул — но сани целы. Следующий оборот начни чуть раньше.',
    'Снег поймал тебя вместо полозьев. Ничего, ритм вернём.',
  ],
  crash: [
    'Ничего, сани целы. Выдохни и возвращайся в колею.',
    'Ушибся снег больше, чем ты. Поднимайся, дальше мягче.',
    'Не беда. Хорошая линия начинается после ошибки.',
  ],
  nearMiss: [
    'Ух, рядом со мной аж снег встал дыбом!',
    'Впритирку, но красиво! Только не дразни гору слишком долго.',
    'Волосок от валуна — и всё равно линия жива!',
  ],
  nitro: [
    'Вот теперь пыхтим! Держи нос саней ровно.',
    'Термо-разгон! Слышишь, как лёд поёт?',
    'Хороший жар! Не растеряй его на бортах.',
  ],
  slipstream: [
    'Ты поймал его ветер. Сиди в тени и копи скорость.',
    'Воздушный след — это бесплатная санная дорога.',
    'Тише, тише — теперь вылетай на обгон.',
  ],
  overtake: [
    'Обгон! Хвосты у всех качнулись.',
    'Вот так, мимо и без лишнего шума.',
    'Один соперник позади. Следующий уже нервничает.',
  ],
  canyon: [
    'Каньон близко. Он любит ровные глаза и мягкие руки.',
    'Здесь не ссорься со стенами — скользи между ними.',
  ],
  village: [
    'Огни деревни! Ещё немного — и я встречу тебя у моста.',
    'Слышишь колокольчик? Дома уже близко.',
  ],
  finish: [
    'Довёз! Я знал, что у этих саней доброе сердце.',
    'Финиш! Деревня выходит посмотреть на твою линию.',
  ],
};

function sampleGhostAtTime(ghost: GhostRun, t: number): { z: number; x: number; roll: number } {
  const s = ghost.samples;
  if (s.length === 0) return { z: 0, x: 0, roll: 0 };
  if (t <= s[0].t) return s[0];
  const last = s[s.length - 1];
  if (t >= last.t) return last;

  let lo = 0;
  let hi = s.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (s[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = s[lo];
  const b = s[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const alpha = (t - a.t) / span;
  return {
    z: THREE.MathUtils.lerp(a.z, b.z, alpha),
    x: THREE.MathUtils.lerp(a.x, b.x, alpha),
    roll: THREE.MathUtils.lerp(a.roll, b.roll, alpha),
  };
}

function sampleGhostAtDistance(ghost: GhostRun, z: number): GhostSample | null {
  const monotonic: GhostSample[] = [];
  let farthestZ = -Infinity;
  ghost.samples.forEach((sample) => {
    if (sample.z >= farthestZ) {
      monotonic.push(sample);
      farthestZ = sample.z;
    }
  });
  if (monotonic.length === 0) return null;
  if (z <= monotonic[0].z) return monotonic[0];
  const last = monotonic[monotonic.length - 1];
  if (z >= last.z) return last;

  for (let i = 1; i < monotonic.length; i++) {
    const a = monotonic[i - 1];
    const b = monotonic[i];
    if (b.z >= z) {
      const span = Math.max(0.0001, b.z - a.z);
      const alpha = (z - a.z) / span;
      return {
        t: THREE.MathUtils.lerp(a.t, b.t, alpha),
        z,
        x: THREE.MathUtils.lerp(a.x, b.x, alpha),
        roll: THREE.MathUtils.lerp(a.roll, b.roll, alpha),
      };
    }
  }
  return last;
}

function sampleReplayAtTime(frames: ReplayFrame[], t: number): ReplayFrame {
  if (frames.length === 0) {
    return { t: 0, z: 0, x: 0, y: 0, roll: 0, flip: 0, speed: 0, nitro: false };
  }
  if (t <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return last;

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const alpha = (t - a.t) / Math.max(0.0001, b.t - a.t);
  return {
    t,
    z: THREE.MathUtils.lerp(a.z, b.z, alpha),
    x: THREE.MathUtils.lerp(a.x, b.x, alpha),
    y: THREE.MathUtils.lerp(a.y, b.y, alpha),
    roll: THREE.MathUtils.lerp(a.roll, b.roll, alpha),
    flip: THREE.MathUtils.lerp(a.flip, b.flip, alpha),
    speed: THREE.MathUtils.lerp(a.speed, b.speed, alpha),
    nitro: alpha < 0.5 ? a.nitro : b.nitro,
  };
}

function buildMasterLineGeometry(ghost: GhostRun, trackWorld: TrackWorld): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const dashSpacing = 2.65;
  const dashLength = 1.22;
  const halfWidth = 0.13;

  const pointAt = (z: number) => {
    const sample = sampleGhostAtDistance(ghost, z);
    if (!sample) return null;
    const lateral = THREE.MathUtils.clamp(sample.x, -TRACK_HALF_WIDTH + 0.45, TRACK_HALF_WIDTH - 0.45);
    const worldX = trackCenterX(z, trackWorld.curve) + lateral;
    const groundY =
      trackElevationY(z, trackWorld.curve) +
      Math.pow(Math.abs(lateral) / TRACK_HALF_WIDTH, 2.4) * 1.95;
    return new THREE.Vector3(worldX, groundY + 0.075, z);
  };

  for (let z = 3; z < trackWorld.trackLength - 3; z += dashSpacing) {
    const a = pointAt(z);
    const b = pointAt(Math.min(z + dashLength, trackWorld.trackLength - 2));
    if (!a || !b) continue;
    const dirX = b.x - a.x;
    const dirZ = b.z - a.z;
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.001) continue;
    const sideX = dirZ / len;
    const sideZ = -dirX / len;
    const base = positions.length / 3;

    positions.push(
      a.x - sideX * halfWidth,
      a.y,
      a.z - sideZ * halfWidth,
      a.x + sideX * halfWidth,
      a.y,
      a.z + sideZ * halfWidth,
      b.x - sideX * halfWidth,
      b.y,
      b.z - sideZ * halfWidth,
      b.x + sideX * halfWidth,
      b.y,
      b.z + sideZ * halfWidth
    );
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function createSkyDome(skyMode: 0 | 1 | 2 | 3 | 4): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uMode: { value: number };
    uCanyonMix: { value: number };
    uVillageMix: { value: number };
    uSunDir: { value: THREE.Vector3 };
  };
  dispose: () => void;
} {
  const geo = new THREE.SphereGeometry(370, 32, 22);
  const uniforms = {
    uTime: { value: 0 },
    uMode: { value: skyMode },
    uCanyonMix: { value: 0 },
    uVillageMix: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.42, 0.34, 0.84).normalize() },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform float uMode;
      uniform float uCanyonMix;
      uniform float uVillageMix;
      uniform vec3 uSunDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.2, 1.0);
        vec3 col = vec3(0.0);

        if (uMode < 0.5) {
          // Golden Glacier Sunset
          vec3 zenith = vec3(0.09, 0.21, 0.48);
          vec3 midSky = vec3(0.38, 0.65, 0.94);
          vec3 horizon = vec3(0.84, 0.90, 0.98);
          vec3 warmGlow = vec3(1.0, 0.87, 0.68);
          col = mix(horizon, midSky, smoothstep(-0.02, 0.26, h));
          col = mix(col, zenith, smoothstep(0.22, 0.78, h));
          float sunAmt = max(dot(dir, uSunDir), 0.0);
          col += warmGlow * pow(sunAmt, 7.0) * 0.42;
          col += vec3(1.0, 0.96, 0.86) * pow(sunAmt, 96.0) * 0.95;
        } else if (uMode < 1.5) {
          // Northern Lights Aurora Borealis Night
          vec3 zenith = vec3(0.02, 0.04, 0.11);
          vec3 horizon = vec3(0.05, 0.11, 0.22);
          col = mix(horizon, zenith, smoothstep(0.0, 0.72, h));

          vec2 starUv = floor(dir.xz / max(0.15, abs(dir.y) + 0.25) * 48.0);
          float st = hash(starUv);
          if (st > 0.985 && h > 0.08) {
            col += vec3(0.75, 0.88, 1.0) * (0.4 + 0.5 * sin(uTime * 2.5 + st * 40.0));
          }

          float wave = sin(dir.x * 7.5 + uTime * 0.55) * 0.14 + cos(dir.z * 5.0 - uTime * 0.35) * 0.08;
          float band = exp(-pow((h - 0.32 - wave) * 7.5, 2.0));
          float curtain = 0.55 + 0.45 * sin(dir.x * 24.0 + uTime * 1.4 + dir.z * 8.0);
          vec3 auroraGreen = vec3(0.12, 0.95, 0.68);
          vec3 auroraViolet = vec3(0.45, 0.32, 0.98);
          col += mix(auroraGreen, auroraViolet, smoothstep(0.2, 0.52, h)) * band * curtain * 0.72;
        } else if (uMode < 2.5) {
          // Adrenaline Peak High-Altitude Pink/Sapphire Twilight
          vec3 zenith = vec3(0.12, 0.11, 0.36);
          vec3 midSky = vec3(0.48, 0.34, 0.68);
          vec3 horizon = vec3(0.92, 0.84, 0.94);
          vec3 sunTint = vec3(1.0, 0.68, 0.52);
          col = mix(horizon, midSky, smoothstep(-0.02, 0.28, h));
          col = mix(col, zenith, smoothstep(0.24, 0.8, h));
          float sunAmt = max(dot(dir, uSunDir), 0.0);
          col += sunTint * pow(sunAmt, 6.0) * 0.52;
          col += vec3(1.0, 0.92, 0.82) * pow(sunAmt, 84.0) * 0.9;
        } else if (uMode < 3.5) {
          // Crystal Canyon Glacial Mist Sky
          vec3 zenith = vec3(0.03, 0.11, 0.22);
          vec3 midSky = vec3(0.10, 0.30, 0.46);
          vec3 horizon = vec3(0.55, 0.80, 0.92);
          col = mix(horizon, midSky, smoothstep(-0.02, 0.32, h));
          col = mix(col, zenith, smoothstep(0.28, 0.85, h));
        } else {
          // Evening Alpine Village Cozy Dusk
          vec3 zenith = vec3(0.06, 0.10, 0.24);
          vec3 midSky = vec3(0.22, 0.24, 0.44);
          vec3 horizon = vec3(0.65, 0.48, 0.46);
          col = mix(horizon, midSky, smoothstep(-0.02, 0.28, h));
          col = mix(col, zenith, smoothstep(0.24, 0.76, h));
          vec2 starUv = floor(dir.xz / max(0.18, abs(dir.y) + 0.28) * 44.0);
          float st = hash(starUv);
          if (st > 0.988 && h > 0.2) {
            col += vec3(0.95, 0.88, 0.78) * 0.45;
          }
        }

        // Dynamic zone atmosphere tinting
        vec3 canyonCeiling = mix(vec3(0.04, 0.16, 0.27), vec3(0.02, 0.08, 0.16), smoothstep(0.0, 0.7, h));
        col = mix(col, canyonCeiling, clamp(uCanyonMix * 0.72, 0.0, 0.82));

        vec3 villageDusk = mix(vec3(0.32, 0.22, 0.24), vec3(0.07, 0.10, 0.22), smoothstep(0.0, 0.65, h));
        col = mix(col, villageDusk, clamp(uVillageMix * 0.58, 0.0, 0.75));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

const SledViewportComponent: React.FC<SledViewportProps> = ({
  phase,
  paused,
  runKey,
  trackSeed,
  trackId,
  skinId,
  upgrades,
  restoredVillageNodes,
  ghosts,
  masterLineGhost,
  isOnlineDuel,
  onlineRecoverySnapshot,
  onlineRoster,
  onlineRivalsRef,
  incomingWaveEvent,
  playerName,
  playerHandle,
  playerId,
  previousBest,
  squadCount,
  starsPassActive,
  triggerActionRef,
  triggerWaveRef,
  replayHighlight,
  replayActive,
  onSendTelemetry,
  onTriggerFrostWave,
  onTelemetry,
  onFinish,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const propsRef = useRef({
    phase,
    paused,
    runKey,
    trackSeed,
    trackId,
    skinId,
    upgrades,
    ghosts,
    masterLineGhost,
    isOnlineDuel,
    onlineRecoverySnapshot,
    onlineRoster,
    onlineRivalsRef,
    incomingWaveEvent,
    playerName,
    playerHandle,
    playerId,
    previousBest,
    squadCount,
    starsPassActive,
    replayHighlight,
    replayActive,
    onSendTelemetry,
    onTriggerFrostWave,
    onTelemetry,
    onFinish,
  });
  propsRef.current = {
    phase,
    paused,
    runKey,
    trackSeed,
    trackId,
    skinId,
    upgrades,
    ghosts,
    masterLineGhost,
    isOnlineDuel,
    onlineRecoverySnapshot,
    onlineRoster,
    onlineRivalsRef,
    incomingWaveEvent,
    playerName,
    playerHandle,
    playerId,
    previousBest,
    squadCount,
    starsPassActive,
    replayHighlight,
    replayActive,
    onSendTelemetry,
    onTriggerFrostWave,
    onTelemetry,
    onFinish,
  };

  const rebuildSledRef = useRef<((skin: SledSkinId) => void) | null>(null);
  const resetRaceRef = useRef<(() => void) | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const restorationKey = restoredVillageNodes.join('|');

  useEffect(() => {
    rebuildSledRef.current?.(skinId);
  }, [skinId]);

  useEffect(() => {
    if (phase === 'racing') {
      resetRaceRef.current?.();
    }
  }, [phase, runKey]);

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const cfg = TRACK_CONFIGS[trackId];

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;
    const viewportSize = { width, height };

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = trackId === 'aurora' ? 1.24 : 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const horizonColor = new THREE.Color(cfg.fogColor);
    scene.background = horizonColor;
    scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);

    const skyDome = createSkyDome(cfg.skyMode);
    scene.add(skyDome.mesh);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 460);

    const hemiLight = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, trackId === 'aurora' ? 0.65 : 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
    sunLight.position.set(45, 72, 35);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
    sunLight.shadow.camera.left = -26;
    sunLight.shadow.camera.right = 26;
    sunLight.shadow.camera.top = 26;
    sunLight.shadow.camera.bottom = -26;
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 150;
    sunLight.shadow.bias = 0.00018;
    sunLight.shadow.normalBias = 0.16;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(trackId === 'aurora' ? 0x2dd4bf : 0x7dd3fc, 0.9);
    rimLight.position.set(-34, 24, -30);
    scene.add(rimLight);

    // Night & Cave Headlight SpotLight
    const headLight = new THREE.SpotLight(0xe0f2fe, cfg.zones.plateau.headlightIntensity, 74, Math.PI / 4.2, 0.48, 1.3);
    scene.add(headLight);
    scene.add(headLight.target);

    // Dynamic Local Accent Light (follows nearest crystal cluster in Canyon or warm lantern in Village)
    const zoneAccentLight = new THREE.PointLight(0x38bdf8, 0, 36, 1.45);
    scene.add(zoneAccentLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const trackWorld: TrackWorld = buildTrackWorld(
      propsRef.current.trackSeed,
      trackId,
      maxAnisotropy,
      isSoftwareGl
    );
    scene.add(trackWorld.group);

    const villageRestoration = buildVillageRestorationScene(
      restoredVillageNodes,
      trackWorld.curve,
      trackWorld.trackLength,
      !isSoftwareGl
    );
    scene.add(villageRestoration.group);

    let heroPineLoadCancelled = false;
    const heroPineInstancedMeshes: THREE.InstancedMesh[] = [];
    let disposeHeroPineAsset: (() => void) | null = null;
    void loadNormalizedGlbMesh(GLB_ASSET_PATHS.snowyPineHero, 7).then((asset) => {
      if (!asset) return;
      if (heroPineLoadCancelled || trackWorld.heroPinePlacements.length === 0) {
        asset.dispose();
        return;
      }

      const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
      trackWorld.heroPinePlacements.forEach((placement) => {
        trackWorld.proceduralPineMeshes.forEach((mesh) => {
          mesh.setMatrixAt(placement.sourceIndex, hiddenMatrix);
          mesh.instanceMatrix.needsUpdate = true;
        });
      });

      const instanceMatrix = new THREE.Matrix4();
      const chunkSize = 8;
      for (let start = 0; start < trackWorld.heroPinePlacements.length; start += chunkSize) {
        const placements = trackWorld.heroPinePlacements.slice(start, start + chunkSize);
        const instanced = new THREE.InstancedMesh(asset.geometry, asset.material, placements.length);
        placements.forEach((placement, index) => {
          instanceMatrix.copy(placement.matrix).multiply(asset.localMatrix);
          instanced.setMatrixAt(index, instanceMatrix);
        });
        instanced.castShadow = !isSoftwareGl;
        instanced.receiveShadow = true;
        instanced.computeBoundingSphere();
        scene.add(instanced);
        heroPineInstancedMeshes.push(instanced);
      }
      disposeHeroPineAsset = asset.dispose;
    });

    let finishArchLoadCancelled = false;
    let finishArchMesh: THREE.Mesh | null = null;
    let disposeFinishArchAsset: (() => void) | null = null;
    void loadNormalizedGlbMesh(GLB_ASSET_PATHS.finishArch, 15.2).then((asset) => {
      if (!asset) return;
      if (finishArchLoadCancelled) {
        asset.dispose();
        return;
      }

      const mesh = new THREE.Mesh(asset.geometry, asset.material);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(trackWorld.finishArchMatrix).multiply(asset.localMatrix);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.geometry.computeBoundingSphere();
      scene.add(mesh);
      finishArchMesh = mesh;
      disposeFinishArchAsset = asset.dispose;
      trackWorld.proceduralFinishArchMeshes.forEach((fallbackMesh) => {
        fallbackMesh.visible = false;
      });
    });

    let scenicDecorLoadCancelled = false;
    const scenicDecorEntries: Array<{ mesh: THREE.Object3D; dispose: () => void }> = [];
    const scenicDecorTimeouts: number[] = [];
    const scenicDecorLoadQueue: Array<{
      triggerZ: number;
      staggerMs: number;
      startLoad: () => void;
      scheduled: boolean;
    }> = [];
    let scenicLoaderZ = 0;

    const queueScenicDecorLoad = (
      placementMatrices: THREE.Matrix4[],
      staggerMs: number,
      startLoad: () => void
    ) => {
      if (placementMatrices.length === 0) return;
      const firstZ = Math.min(...placementMatrices.map((matrix) => matrix.elements[14]));
      scenicDecorLoadQueue.push({
        triggerZ: firstZ - 560,
        staggerMs: Math.min(1200, staggerMs),
        startLoad,
        scheduled: false,
      });
    };

    const pumpScenicDecorLoads = () => {
      scenicDecorLoadQueue.forEach((entry) => {
        if (entry.scheduled || scenicLoaderZ < entry.triggerZ) return;
        entry.scheduled = true;
        scenicDecorTimeouts.push(window.setTimeout(entry.startLoad, entry.staggerMs));
      });
    };

    const loadScenicDecor = (
      url: string,
      targetHeight: number,
      placementMatrix: THREE.Matrix4,
      widthScale = 1,
      loadDelayMs = 0
    ) => {
      const startLoad = () => {
        void loadNormalizedGlbMesh(url, targetHeight).then((asset) => {
          if (!asset) return;
          if (scenicDecorLoadCancelled) {
            asset.dispose();
            return;
          }

          const mesh = new THREE.Mesh(asset.geometry, asset.material);
          mesh.matrixAutoUpdate = false;
          mesh.matrix.copy(placementMatrix);
          if (widthScale !== 1) {
            mesh.matrix.multiply(new THREE.Matrix4().makeScale(widthScale, 1, 1));
          }
          mesh.matrix.multiply(asset.localMatrix);
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = true;
          mesh.geometry.computeBoundingSphere();
          scene.add(mesh);
          scenicDecorEntries.push({ mesh, dispose: asset.dispose });
        });
      };

      queueScenicDecorLoad([placementMatrix], loadDelayMs, startLoad);
    };

    const loadCrystalClusters = (loadDelayMs: number) => {
      const startLoad = () => {
        void loadNormalizedGlbMesh(GLB_ASSET_PATHS.crystalCluster, 3.1).then((asset) => {
          if (!asset) return;
          if (scenicDecorLoadCancelled) {
            asset.dispose();
            return;
          }

          const instanced = new THREE.InstancedMesh(
            asset.geometry,
            asset.material,
            trackWorld.crystalClusterMatrices.length
          );
          const instanceMatrix = new THREE.Matrix4();
          trackWorld.crystalClusterMatrices.forEach((placementMatrix, index) => {
            instanceMatrix.copy(placementMatrix).multiply(asset.localMatrix);
            instanced.setMatrixAt(index, instanceMatrix);
          });
          instanced.instanceMatrix.needsUpdate = true;
          instanced.frustumCulled = false;
          instanced.castShadow = !isSoftwareGl;
          instanced.receiveShadow = true;
          scene.add(instanced);
          scenicDecorEntries.push({ mesh: instanced, dispose: asset.dispose });
        });
      };
      queueScenicDecorLoad(trackWorld.crystalClusterMatrices, loadDelayMs, startLoad);
    };

    const loadInstancedScenicDecor = (
      url: string,
      targetHeight: number,
      placementMatrices: THREE.Matrix4[],
      loadDelayMs: number
    ) => {
      const startLoad = () => {
        void loadNormalizedGlbMesh(url, targetHeight).then((asset) => {
          if (!asset) return;
          if (scenicDecorLoadCancelled) {
            asset.dispose();
            return;
          }

          const instanced = new THREE.InstancedMesh(asset.geometry, asset.material, placementMatrices.length);
          const instanceMatrix = new THREE.Matrix4();
          placementMatrices.forEach((placementMatrix, index) => {
            instanceMatrix.copy(placementMatrix).multiply(asset.localMatrix);
            instanced.setMatrixAt(index, instanceMatrix);
          });
          instanced.instanceMatrix.needsUpdate = true;
          instanced.frustumCulled = false;
          instanced.castShadow = !isSoftwareGl;
          instanced.receiveShadow = true;
          scene.add(instanced);
          scenicDecorEntries.push({ mesh: instanced, dispose: asset.dispose });
        });
      };
      queueScenicDecorLoad(placementMatrices, loadDelayMs, startLoad);
    };

    let scenicShaderCompileTimeout: number | null = null;
    const scheduleScenicShaderCompile = () => {
      if (isSoftwareGl) return;
      if (scenicShaderCompileTimeout !== null) window.clearTimeout(scenicShaderCompileTimeout);
      scenicShaderCompileTimeout = window.setTimeout(() => {
        scenicShaderCompileTimeout = null;
        void renderer.compileAsync(scene, camera).catch(() => {});
      }, 120);
    };

    const loadStaticScenicSet = (
      url: string,
      targetHeight: number,
      placementMatrices: THREE.Matrix4[],
      loadDelayMs: number,
      adjustMaterial?: (mat: THREE.MeshStandardMaterial) => void
    ) => {
      const startLoad = () => {
        void loadNormalizedGlbScene(url, targetHeight).then((asset) => {
          if (!asset) return;
          if (scenicDecorLoadCancelled) {
            asset.dispose();
            return;
          }

          placementMatrices.forEach((placementMatrix, index) => {
            const object = index === 0 ? asset.object : asset.object.clone(true);
            object.matrixAutoUpdate = false;
            object.matrix.copy(placementMatrix);
            object.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                const mesh = child as THREE.Mesh;
                mesh.castShadow = !isSoftwareGl;
                mesh.receiveShadow = true;
                mesh.frustumCulled = true;
                if (adjustMaterial && index === 0) {
                  const mat = mesh.material as THREE.MeshStandardMaterial;
                  if (mat && 'emissive' in mat) adjustMaterial(mat);
                }
              }
            });
            scene.add(object);
            scenicDecorEntries.push({ mesh: object, dispose: index === 0 ? asset.dispose : () => {} });
          });
          scheduleScenicShaderCompile();
        });
      };
      if (loadDelayMs < 0) {
        startLoad();
      } else {
        queueScenicDecorLoad(placementMatrices, loadDelayMs, startLoad);
      }
    };

    if (trackId !== 'expedition') {
      loadInstancedScenicDecor(GLB_ASSET_PATHS.alpineChalet, 5.2, trackWorld.alpineChaletMatrices, 0);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.skiLiftTower, 8.4, trackWorld.skiLiftTowerMatrices, 350);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.treeGrove, 4.8, trackWorld.treeGroveMatrices, 700);
      loadScenicDecor(GLB_ASSET_PATHS.canyonGate, 11, trackWorld.canyonGateMatrix, 1.15);
    }
    if (trackId === 'expedition') {
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabGlacier, 20, trackWorld.grabGlacierMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabMountainRange, 42, trackWorld.grabMountainRangeMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabCanyonWall, 22, trackWorld.grabCanyonWallMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabCliffFace, 18, trackWorld.grabCliffFaceMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabCaveEntrance, 24, trackWorld.grabCaveEntranceMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabRockArch, 22, trackWorld.grabRockArchMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabIceberg, 13, trackWorld.grabIcebergMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabWaterfall, 26, trackWorld.grabWaterfallMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionGrabSnowDrift, 2.5, trackWorld.grabSnowDriftMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineGrandFir, 13, trackWorld.alpineGrandFirMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineWindsweptPine, 8.5, trackWorld.alpineWindsweptPineMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineSnowbank, 2.1, trackWorld.alpineSnowbankMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineRockOutcrop, 6, trackWorld.alpineRockOutcropMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineIceCrystal, 4.5, trackWorld.alpineIceCrystalMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineFootbridge, 5.2, trackWorld.alpineFootbridgeMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineGuesthouse, 9, trackWorld.alpineGuesthouseMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionAlpineChalet, 7, trackWorld.alpineEvergreenChaletMatrices, -1);
      loadStaticScenicSet(GLB_ASSET_PATHS.expeditionIceBridge, 13, trackWorld.expeditionIceBridgeMatrices, -1);
    loadStaticScenicSet(
      GLB_ASSET_PATHS.expeditionCrystalTunnelGate,
      19,
      trackWorld.crystalTunnelGateMatrices,
      -1,
      (mat) => {
        if (mat.map) {
          mat.emissive = new THREE.Color(0x2a7fbf);
          mat.emissiveMap = mat.map;
          mat.emissiveIntensity = 0.55;
          mat.color.multiplyScalar(0.5);
          mat.roughness = 0.35;
        }
      }
    );
    } else {
      loadScenicDecor(GLB_ASSET_PATHS.frozenWaterfall, 18, trackWorld.frozenWaterfallMatrix, 1, 1200);
      loadScenicDecor(GLB_ASSET_PATHS.iceBridge, 12, trackWorld.iceBridgeMatrix, 1.3, 1800);
      loadScenicDecor(GLB_ASSET_PATHS.iceGuardian, 6.4, trackWorld.iceGuardianMatrix, 1, 3000);
    }
    loadInstancedScenicDecor(GLB_ASSET_PATHS.snowBarricade, 1.15, trackWorld.snowBarricadeMatrices, 2100);
    loadCrystalClusters(2400);
    if (trackId !== 'expedition') {
      loadScenicDecor(GLB_ASSET_PATHS.clockTower, 11.5, trackWorld.clockTowerMatrix, 1, 4200);
      loadScenicDecor(GLB_ASSET_PATHS.cocoaFire, 2, trackWorld.cocoaFireMatrix, 1, 5000);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.villageLantern, 3.3, trackWorld.villageLanternMatrices, 6200);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.snowman, 1.35, trackWorld.snowmanMatrices, 6800);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.marketStall, 2.75, trackWorld.marketStallMatrices, 7200);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.villageClutter, 2.1, trackWorld.villageClutterMatrices, 7400);
      loadInstancedScenicDecor(GLB_ASSET_PATHS.villageTree, 3.7, trackWorld.villageTreeMatrices, 7600);
    }
    loadScenicDecor(GLB_ASSET_PATHS.finishPodium, 3.2, trackWorld.finishPodiumMatrix, 1, 5600);

    // Scratch colors for zero-allocation per-frame atmosphere interpolation
    const fogExp = scene.fog as THREE.FogExp2;
    const zColors = {
      pFog: new THREE.Color(cfg.zones.plateau.fogColor),
      cFog: new THREE.Color(cfg.zones.canyon.fogColor),
      vFog: new THREE.Color(cfg.zones.village.fogColor),
      tFog: new THREE.Color(),

      pSun: new THREE.Color(cfg.zones.plateau.sunColor),
      cSun: new THREE.Color(cfg.zones.canyon.sunColor),
      vSun: new THREE.Color(cfg.zones.village.sunColor),
      tSun: new THREE.Color(),

      pHemiSky: new THREE.Color(cfg.zones.plateau.hemiSky),
      cHemiSky: new THREE.Color(cfg.zones.canyon.hemiSky),
      vHemiSky: new THREE.Color(cfg.zones.village.hemiSky),
      tHemiSky: new THREE.Color(),

      pHemiGnd: new THREE.Color(cfg.zones.plateau.hemiGround),
      cHemiGnd: new THREE.Color(cfg.zones.canyon.hemiGround),
      vHemiGnd: new THREE.Color(cfg.zones.village.hemiGround),
      tHemiGnd: new THREE.Color(),

      pRim: new THREE.Color(cfg.zones.plateau.rimColor),
      cRim: new THREE.Color(cfg.zones.canyon.rimColor),
      vRim: new THREE.Color(cfg.zones.village.rimColor),
      tRim: new THREE.Color(),

      crystalGlow: new THREE.Color(0x38bdf8),
      lanternGlow: new THREE.Color(0xffa94d),
    };

    let sledRig: SledRig = buildPlayerSled(propsRef.current.skinId, maxAnisotropy);
    // Keep stand-ins hidden during countdown, then lock either hero GLBs or
    // procedural fallbacks for the whole run so slow loads never swap mid-race.
    sledRig.bodyGroup.visible = false;
    sledRig.riderGroup.visible = false;
    scene.add(sledRig.root);

    let heroSledLoadCancelled = false;
    let disposeHeroSledAsset: (() => void) | null = null;
    let heroSledObject: THREE.Group | null = null;
    let heroRiderLoadCancelled = false;
    let heroRiderMixer: THREE.AnimationMixer | null = null;
    let disposeHeroRiderAsset: (() => void) | null = null;
    let heroRiderObject: THREE.Group | null = null;
    let runSledMode: 'pending' | 'hero' | 'procedural' = 'pending';
    let runRiderMode: 'pending' | 'hero' | 'procedural' = 'pending';

    const showProceduralSled = () => {
      sledRig.bodyGroup.visible = true;
      sledRig.bodyGroup.children.forEach((child) => {
        if (child !== heroSledObject && child !== sledRig.riderGroup) child.visible = true;
      });
    };

    const showProceduralRider = () => {
      sledRig.riderGroup.visible = true;
      sledRig.riderGroup.children.forEach((child) => {
        if (child !== heroRiderObject) child.visible = true;
      });
    };

    const attachHeroSled = (skinId: SledSkinId = propsRef.current.skinId) => {
      if (!heroSledObject) return;
      if (skinId !== 'classic_wood') {
        heroSledObject.visible = false;
        runSledMode = 'procedural';
        showProceduralSled();
        return;
      }
      runSledMode = 'hero';
      sledRig.bodyGroup.visible = true;
      sledRig.bodyGroup.children.forEach((child) => {
        if (
          child !== sledRig.riderGroup &&
          child !== heroSledObject &&
          !sledRig.boosterGlows.includes(child as THREE.Mesh) &&
          !sledRig.boosterFlames.includes(child as THREE.Mesh) &&
          !sledRig.boosterNozzles.includes(child as THREE.Mesh)
        ) {
          child.visible = false;
        }
      });
      if (heroSledObject.parent !== sledRig.bodyGroup) {
        sledRig.bodyGroup.add(heroSledObject);
      }
      heroSledObject.visible = true;
      sledRig.boosterNozzles.forEach((nozzle) => {
        nozzle.scale.setScalar(0.78);
        nozzle.position.z = -1.18;
        nozzle.position.y = 0.3;
      });
      sledRig.boosterGlows.forEach((glow) => {
        glow.scale.setScalar(0.78);
        glow.position.z = -1.34;
        glow.position.y = 0.3;
      });
      sledRig.boosterFlames.forEach((flame) => {
        flame.scale.setScalar(0.82);
        flame.position.z = -1.33;
        flame.position.y = 0.3;
      });
    };

    const attachHeroRider = () => {
      if (!heroRiderObject) return;
      runRiderMode = 'hero';
      sledRig.riderGroup.visible = true;
      sledRig.riderGroup.children.forEach((child) => {
        child.visible = false;
      });
      if (heroRiderObject.parent !== sledRig.riderGroup) {
        sledRig.riderGroup.add(heroRiderObject);
      }
      heroRiderObject.visible = true;
    };

    const prepareRunAssets = () => {
      runSledMode = 'pending';
      runRiderMode = 'pending';

      if (propsRef.current.skinId === 'classic_wood') {
        if (heroSledObject) attachHeroSled();
        else sledRig.bodyGroup.visible = false;
      } else {
        runSledMode = 'procedural';
        showProceduralSled();
      }

      if (heroRiderObject) attachHeroRider();
      else sledRig.riderGroup.visible = false;
    };

    const lockRunAssetsForGo = () => {
      if (runSledMode === 'pending') {
        if (propsRef.current.skinId === 'classic_wood' && heroSledObject) attachHeroSled();
        else {
          runSledMode = 'procedural';
          showProceduralSled();
        }
      }
      if (runRiderMode === 'pending') {
        if (heroRiderObject) attachHeroRider();
        else {
          runRiderMode = 'procedural';
          showProceduralRider();
        }
      }
    };

    rebuildSledRef.current = (newSkin: SledSkinId) => {
      const oldPos = sledRig.root.position.clone();
      const oldRot = sledRig.root.rotation.clone();
      scene.remove(sledRig.root);
      sledRig.dispose();
      sledRig = buildPlayerSled(newSkin, maxAnisotropy);
      sledRig.root.position.copy(oldPos);
      sledRig.root.rotation.copy(oldRot);
      scene.add(sledRig.root);
      if (propsRef.current.phase !== 'racing') {
        runSledMode = 'pending';
        runRiderMode = 'pending';
      }
      if (runSledMode === 'procedural') showProceduralSled();
      else attachHeroSled(newSkin);
      if (runRiderMode === 'procedural') showProceduralRider();
      else attachHeroRider();
    };

    void loadNormalizedGlbScene(GLB_ASSET_PATHS.sledHero, 1).then((asset) => {
      if (!asset) {
        showProceduralSled();
        return;
      }
      if (heroSledLoadCancelled) {
        asset.dispose();
        return;
      }

      heroSledObject = asset.object;
      heroSledObject.rotation.y = Math.PI / 2;
      heroSledObject.scale.y = 0.75;
      heroSledObject.position.set(0, 0.01, -0.04);
      disposeHeroSledAsset = asset.dispose;
      if (runSledMode === 'pending') attachHeroSled();
    });

    void loadNormalizedGlbScene(GLB_ASSET_PATHS.heroRider, 1.3).then((asset) => {
      if (!asset) {
        showProceduralRider();
        return;
      }
      if (heroRiderLoadCancelled) {
        asset.dispose();
        return;
      }

      heroRiderObject = asset.object;
      heroRiderObject.position.set(0, -0.03, -0.08);
      const clip = asset.animations[0];
      if (clip) {
        heroRiderMixer = new THREE.AnimationMixer(asset.object);
        heroRiderMixer.clipAction(clip).play();
      }
      disposeHeroRiderAsset = asset.dispose;
      if (runRiderMode === 'pending') attachHeroRider();
    });

    let spectatorsLoadCancelled = false;
    let disposeSpectatorsAsset: (() => void) | null = null;
    const spectatorObjects: THREE.Object3D[] = [];
    const spectatorMixers: Array<{ mixer: THREE.AnimationMixer; placementZ: number }> = [];

    const loadSpectators = () => {
      void loadNormalizedGlbScene(GLB_ASSET_PATHS.villageSpectator, 1.35).then((asset) => {
        if (!asset) return;
        if (spectatorsLoadCancelled) {
          asset.dispose();
          return;
        }

        trackWorld.spectatorMatrices.forEach((placementMatrix, index) => {
          const spectator = cloneSkeleton(asset.object);
          spectator.matrixAutoUpdate = false;
          spectator.matrix.copy(placementMatrix);
          scene.add(spectator);
          spectatorObjects.push(spectator);

          const clip = asset.animations[index % asset.animations.length];
          if (clip) {
            const mixer = new THREE.AnimationMixer(spectator);
            const action = mixer.clipAction(clip);
            action.play();
            action.time = (clip.duration * ((index + 1) / (trackWorld.spectatorMatrices.length + 1)));
            spectatorMixers.push({ mixer, placementZ: placementMatrix.elements[14] });
          }
        });
        disposeSpectatorsAsset = asset.dispose;
      });
    };
    queueScenicDecorLoad(trackWorld.spectatorMatrices, 800, loadSpectators);

    let snowFoxLoadCancelled = false;
    let snowFoxTimeoutId: number | null = null;
    let disposeSnowFoxAsset: (() => void) | null = null;
    let snowFoxObject: THREE.Object3D | null = null;
    let snowFoxMixer: THREE.AnimationMixer | null = null;
    let snowFoxHasTransform = false;
    let snowFoxCrashesThisRun = 0;
    type SnowFoxMood = 'idle' | 'sit' | 'sniff' | 'run';
    const snowFoxActions: Partial<Record<SnowFoxMood, THREE.AnimationAction>> = {};
    let activeSnowFoxAction: THREE.AnimationAction | null = null;
    let activeSnowFoxMood: SnowFoxMood | null = null;

    const setSnowFoxMood = (mood: SnowFoxMood) => {
      if (!snowFoxMixer || activeSnowFoxMood === mood) return;
      const nextAction = snowFoxActions[mood] ?? snowFoxActions.idle ?? snowFoxActions.sniff ?? null;
      if (!nextAction) return;
      activeSnowFoxAction?.fadeOut(0.18);
      nextAction.reset().fadeIn(0.18).play();
      activeSnowFoxAction = nextAction;
      activeSnowFoxMood = mood;
    };

    const loadSnowFox = () => {
      void loadNormalizedGlbScene(GLB_ASSET_PATHS.snowFoxMascot, 0.72).then((asset) => {
        if (!asset) return;
        if (snowFoxLoadCancelled) {
          asset.dispose();
          return;
        }

        snowFoxObject = asset.object;
        snowFoxObject.matrixAutoUpdate = true;
        scene.add(snowFoxObject);

        snowFoxMixer = new THREE.AnimationMixer(snowFoxObject);
        asset.animations.forEach((clip) => {
          const lowerName = clip.name.toLowerCase();
          const mood: SnowFoxMood | null = lowerName.includes('run')
            ? 'run'
            : lowerName.includes('sit')
              ? 'sit'
              : lowerName.includes('sniff')
                ? 'sniff'
                : lowerName.includes('idle')
                  ? 'idle'
                  : null;
          if (!mood) return;
          const action = snowFoxMixer!.clipAction(clip);
          action.setLoop(THREE.LoopRepeat, Infinity);
          snowFoxActions[mood] = action;
        });
        setSnowFoxMood('idle');
        if (activeSnowFoxAction) {
          activeSnowFoxAction.time = (activeSnowFoxAction.getClip().duration || 1) * 0.22;
        }
        disposeSnowFoxAsset = asset.dispose;
      });
    };
    snowFoxTimeoutId = window.setTimeout(loadSnowFox, 6400);

    const ghostColors = [0x38bdf8, 0xa855f7, 0xfbbf24, 0xf97316];
    let ghostRigs: Array<{ ghost: GhostRun; rig: GhostSledRig; passed: boolean }> = [];
    let onlineRivalRigs: Array<{
      id: string;
      name: string;
      rig: OnlineRivalRig;
      passed: boolean;
      smoothZ: number;
      smoothX: number;
      smoothY: number;
      smoothRoll: number;
      smoothFlip: number;
      smoothVx: number;
    }> = [];

    let masterLineMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
    let masterLineKey: string | null = null;

    const disposeMasterLine = () => {
      if (!masterLineMesh) return;
      scene.remove(masterLineMesh);
      masterLineMesh.geometry.dispose();
      masterLineMesh.material.dispose();
      masterLineMesh = null;
      masterLineKey = null;
    };

    const syncMasterLine = () => {
      const ghost = propsRef.current.masterLineGhost;
      const shouldShow =
        propsRef.current.phase === 'racing' &&
        !propsRef.current.isOnlineDuel &&
        ghost !== null &&
        ghost.samples.length > 4;

      if (!shouldShow || !ghost) {
        if (masterLineMesh) masterLineMesh.visible = false;
        return;
      }

      const key = `${ghost.id}:${ghost.finishTime}:${ghost.samples.length}:${propsRef.current.trackSeed}`;
      if (key !== masterLineKey) {
        disposeMasterLine();
        const geometry = buildMasterLineGeometry(ghost, trackWorld);
        const material = new THREE.MeshBasicMaterial({
          color: 0x0284c7,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        masterLineMesh = new THREE.Mesh(geometry, material);
        masterLineMesh.frustumCulled = false;
        masterLineMesh.renderOrder = 4;
        scene.add(masterLineMesh);
        masterLineKey = key;
      }

      const lineMesh = masterLineMesh;
      if (!lineMesh) return;
      lineMesh.visible = true;
      lineMesh.material.opacity = 0.5 + Math.sin(sim.elapsedTime * 2.4) * 0.05;
    };

    const syncGhosts = () => {
      ghostRigs.forEach((g) => {
        scene.remove(g.rig.root);
        g.rig.dispose();
      });
      onlineRivalRigs.forEach((r) => {
        scene.remove(r.rig.rig.root);
        r.rig.dispose();
      });
      onlineRivalRigs = [];

      if (propsRef.current.isOnlineDuel && propsRef.current.onlineRoster.length > 0) {
        ghostRigs = [];
        onlineRivalRigs = propsRef.current.onlineRoster.map((r, idx) => {
          const rig = buildOnlineRivalSled(r.name, r.skinId, maxAnisotropy);
          const cx = trackCenterX(0, trackWorld.curve);
          const cy = trackElevationY(0, trackWorld.curve);
          const startX = (idx % 2 === 0 ? 1 : -1) * 2.2;
          rig.rig.root.position.set(cx + startX, cy + 0.04, 1.2);
          scene.add(rig.rig.root);
          return {
            id: r.id,
            name: r.name,
            rig,
            passed: false,
            smoothZ: 1.2,
            smoothX: startX,
            smoothY: cy,
            smoothRoll: 0,
            smoothFlip: 0,
            smoothVx: 0,
          };
        });
        return;
      }

      ghostRigs = propsRef.current.ghosts.map((ghost, idx) => {
        const isFriend = Boolean(ghost.isChallengedFriend);
        const col = isFriend ? 0xf97316 : ghostColors[idx % ghostColors.length];
        const rig = buildGhostSled(ghost.racerName, isFriend, col);
        scene.add(rig.root);
        return { ghost, rig, passed: false };
      });
    };
    syncGhosts();

    // Real-time twin carved runner trails
    const trailNodes = 40;
    const buildRunnerTrail = () => {
      const pos = new Float32Array(trailNodes * 2 * 3);
      const idx: number[] = [];
      for (let i = 0; i < trailNodes - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({
        color: trackId === 'aurora' ? 0x5eead4 : 0xbae6fd,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      return { geo, mat, mesh, pos };
    };
    const leftTrail = buildRunnerTrail();
    const rightTrail = buildRunnerTrail();
    const trailHistory: Array<{ lx: number; rx: number; y: number; z: number }> = [];

    // Speed Wind Streaks
    const streakCount = 44;
    const streakPos = new Float32Array(streakCount * 2 * 3);
    const streakOffsets = new Float32Array(streakCount * 3);
    for (let i = 0; i < streakCount; i++) {
      const sideSign = i % 2 === 0 ? -1 : 1;
      streakOffsets[i * 3] = sideSign * (4.4 + Math.random() * 5.4);
      streakOffsets[i * 3 + 1] = -0.35 + Math.random() * 4.6;
      streakOffsets[i * 3 + 2] = Math.random() * 24;
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streakMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.0,
    });
    const streakLines = new THREE.LineSegments(streakGeo, streakMat);
    streakLines.frustumCulled = false;
    scene.add(streakLines);

    // Snowfall, Runner Spray, and Ice-Rut Frost Sparks
    const particleCount = 360;
    const pPositions = new Float32Array(particleCount * 3);
    const pOffsets = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pOffsets[i * 3] = (Math.random() - 0.5) * 38;
      pOffsets[i * 3 + 1] = Math.random() * 17;
      pOffsets[i * 3 + 2] = 8 + Math.random() * 38;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const snowSpriteTex = createSnowParticleTexture();
    const pMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: snowSpriteTex,
      size: 0.24,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const snowParticles = new THREE.Points(pGeo, pMat);
    snowParticles.frustumCulled = false;
    scene.add(snowParticles);

    const sprayCount = 84;
    const sprayPos = new Float32Array(sprayCount * 3);
    const sprayVel = new Float32Array(sprayCount * 3);
    const sprayLife = new Float32Array(sprayCount);
    for (let i = 0; i < sprayCount; i++) sprayPos[i * 3 + 1] = -9999;
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xf0f9ff,
      map: snowSpriteTex,
      size: 0.62,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
    sprayPoints.frustumCulled = false;
    scene.add(sprayPoints);

    let sprayCursor = 0;
    const spawnSprayBurst = (
      bx: number,
      by: number,
      bz: number,
      count: number,
      radialSpread: number,
      upImpulse: number,
      forwardSpeed: number
    ) => {
      for (let k = 0; k < count; k++) {
        const idx = sprayCursor;
        sprayCursor = (sprayCursor + 1) % sprayCount;
        const angle = (k / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.45;
        sprayLife[idx] = 0.55 + Math.random() * 0.45;
        sprayPos[idx * 3] = bx + Math.cos(angle) * 0.55;
        sprayPos[idx * 3 + 1] = by + 0.18;
        sprayPos[idx * 3 + 2] = bz + Math.sin(angle) * 0.35;
        sprayVel[idx * 3] = Math.cos(angle) * radialSpread * (0.55 + Math.random() * 0.7);
        sprayVel[idx * 3 + 1] = upImpulse * (0.65 + Math.random() * 0.7);
        sprayVel[idx * 3 + 2] = Math.sin(angle) * radialSpread * 0.5 - forwardSpeed * 0.16;
      }
    };

    // Ice sparks when carving inside the carved ice groove
    const sparkCount = 40;
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkVel = new Float32Array(sparkCount * 3);
    const sparkLife = new Float32Array(sparkCount);
    for (let i = 0; i < sparkCount; i++) sparkPos[i * 3 + 1] = -9999;
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: trackId === 'aurora' ? 0x2dd4bf : 0x38bdf8,
      map: snowSpriteTex,
      size: 0.34,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    sparkPoints.frustumCulled = false;
    scene.add(sparkPoints);

    const basePixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    const renderQualityLevels = [
      { pixelRatio: basePixelRatio, snowfall: 360, streaks: 44 },
      { pixelRatio: Math.min(basePixelRatio, 1.5), snowfall: 250, streaks: 32 },
      { pixelRatio: Math.min(1, basePixelRatio), snowfall: 150, streaks: 22 },
    ];
    let renderQualityLevel = 0;
    let activeSnowfallCount = renderQualityLevels[0].snowfall;
    let activeStreakCount = renderQualityLevels[0].streaks;
    let qualityShiftCooldownSec = 0;
    let perfWindowSec = 0;
    let perfWindowFrames = 0;
    let highQualityWindowSec = 0;
    let lastUpgradeLevel = -1;
    let pendingQualityUpgradeLevel: number | null = null;
    const upgradeFailedLevels = [false, false, false];

    const applyRenderQuality = (level: number) => {
      renderQualityLevel = THREE.MathUtils.clamp(level, 0, renderQualityLevels.length - 1);
      const quality = renderQualityLevels[renderQualityLevel];
      activeSnowfallCount = quality.snowfall;
      activeStreakCount = quality.streaks;
      renderer.setPixelRatio(quality.pixelRatio);
      renderer.setSize(viewportSize.width, viewportSize.height);
      sunLight.castShadow = !isSoftwareGl && renderQualityLevel === 0;
      rimLight.visible = renderQualityLevel < 2;
      zoneAccentLight.visible = renderQualityLevel < 2;
      pGeo.setDrawRange(0, activeSnowfallCount);
      streakGeo.setDrawRange(0, activeStreakCount * 2);
      qualityShiftCooldownSec = 2.5;
    };

    const applyPendingQualityUpgrade = () => {
      if (pendingQualityUpgradeLevel === null) return;
      const targetLevel = pendingQualityUpgradeLevel;
      pendingQualityUpgradeLevel = null;
      applyRenderQuality(targetLevel);
      lastUpgradeLevel = targetLevel;
      highQualityWindowSec = 0;
    };

    const updateAdaptiveQuality = (rawDelta: number, racing: boolean) => {
      qualityShiftCooldownSec = Math.max(0, qualityShiftCooldownSec - rawDelta);
      if (isSoftwareGl || !racing || rawDelta <= 0 || rawDelta > 0.75) {
        perfWindowSec = 0;
        perfWindowFrames = 0;
        return;
      }

      perfWindowSec += rawDelta;
      perfWindowFrames += 1;
      if (perfWindowSec < 1.2) return;

      const avgFps = perfWindowFrames / perfWindowSec;
      if (avgFps < 47 && renderQualityLevel < renderQualityLevels.length - 1 && qualityShiftCooldownSec <= 0) {
        if (lastUpgradeLevel === renderQualityLevel) {
          upgradeFailedLevels[renderQualityLevel] = true;
        }
        pendingQualityUpgradeLevel = null;
        lastUpgradeLevel = -1;
        applyRenderQuality(renderQualityLevel + 1);
        highQualityWindowSec = 0;
      } else if (avgFps > 56 && renderQualityLevel > 0) {
        highQualityWindowSec += perfWindowSec;
        const targetLevel = renderQualityLevel - 1;
        if (
          highQualityWindowSec >= 5 &&
          qualityShiftCooldownSec <= 0 &&
          !upgradeFailedLevels[targetLevel]
        ) {
          pendingQualityUpgradeLevel = targetLevel;
          highQualityWindowSec = 0;
        }
      } else {
        highQualityWindowSec = 0;
      }

      perfWindowSec = 0;
      perfWindowFrames = 0;
    };

    const sim = {
      z: 0,
      localX: 0,
      vx: 0,
      speed: 0,
      y: 0,
      vy: 0,
      airborne: false,
      airTime: 0,
      hitStopTimer: 0,
      flipProgress: 0,
      flipsTarget: 0,
      flipsDoneThisJump: 0,
      roll: 0,
      camBankRoll: 0,
      visualYaw: 0,
      elapsedTime: 0,
      countdownTimer: 2.6,
      lastBeepSec: 3,
      nitroCharge: 45,
      nitroTimer: 0,
      nitroActivations: 0,
      padBoostTimer: 0,
      landingBoostTimer: 0,
      iceRutMeters: 0,
      iceRutStreakSec: 0,
      edgeRiskTimer: 0,
      edgeRiskCooldown: 0,
      edgeBumpCooldown: 0,
      edgeRiskSide: 0,
      tricksDone: 0,
      overtakes: 0,
      ghostSlipstreamOvertakes: 0,
      crashCount: 0,
      nearMissCount: 0,
      nearMissStreak: 0,
      bestNearMissStreak: 0,
      canyonTouches: 0,
      perfectLandings: 0,
      frostEarned: 0,
      crystalsEarned: 0,
      comboCount: 1,
      peakCombo: 1,
      comboDecayTimer: 0,
      wasFever: false,
      waveCharge: 30,
      incomingWaveTimer: 0,
      incomingWaveWarningTimer: 0,
      incomingWaveDirection: 0,
      lastWaveSeq: 0,
      netTelemetryTimer: 0,
      maxSpeedKmh: 0,
      crashStunTimer: 0,
      camShake: 0,
      camBounceY: 0,
      bannerEvent: null as string | null,
      bannerTimer: 0,
      foxLine: null as string | null,
      foxLineTimer: 0,
      foxLineSeq: 0,
      foxLinePriority: 0,
      samples: [] as GhostSample[],
      nextSampleTime: 0,
      nextRhythmCueTime: 7.6,
      rhythmCueCount: 0,
      finished: false,
      hudTimer: 0,
      wasInSlipstream: false,
      slipstreamAssistTimer: 0,
      slipstreamAssistGhostId: null as string | null,
      wasOnIceRut: false,
      wasOnFrozenLake: false,
      currentZonePhase: 'plateau' as ZonePhase,
      orbitAngle: 0,
    };
    let gameplayElapsed = 0;
    let pendingPerfectLanding = false;
    const FIXED_RACE_STEP = 1 / 60;
    const MAX_RACE_FRAME_TIME = FIXED_RACE_STEP * 4;
const MAX_ONLINE_RACE_STEPS_PER_FRAME = 8;
const MAX_ONLINE_RACE_CATCHUP_SECONDS = 30;
    const RACE_COUNTDOWN_SECONDS = 2.6;
    let raceStepAccumulator = 0;
    let onlineRaceClock = 0;
    const previousRenderPose = {
      z: 0,
      localX: 0,
      y: trackElevationY(0, trackWorld.curve),
      vy: 0,
      vx: 0,
      speed: 0,
      roll: 0,
      flipProgress: 0,
    };
    const captureRenderPose = () => {
      previousRenderPose.z = sim.z;
      previousRenderPose.localX = sim.localX;
      previousRenderPose.y = sim.y;
      previousRenderPose.vy = sim.vy;
      previousRenderPose.vx = sim.vx;
      previousRenderPose.speed = sim.speed;
      previousRenderPose.roll = sim.roll;
      previousRenderPose.flipProgress = sim.flipProgress;
    };
    const replayFrames: ReplayFrame[] = [];
    let replayHighlightCandidate: {
      priority: number;
      label: string;
      startTime: number;
      endTime: number;
    } | null = null;
    let replayWasActive = false;
    let replayStartedAt = 0;

    const setBanner = (msg: string, dur = 1.4) => {
      sim.bannerEvent = msg;
      sim.bannerTimer = dur;
    };

    const setFoxLine = (lines: readonly string[], dur = 3.4, priority = 1) => {
      if (sim.foxLineTimer > 0.8 && priority <= sim.foxLinePriority) return;
      sim.foxLine = lines[sim.foxLineSeq % lines.length];
      sim.foxLineSeq += 1;
      sim.foxLineTimer = dur;
      sim.foxLinePriority = priority;
    };

    const bumpCombo = () => {
      sim.comboCount = Math.min(5, sim.comboCount + 1);
      if (sim.comboCount > sim.peakCombo) sim.peakCombo = sim.comboCount;
      sim.comboDecayTimer = 4.4;
      if (sim.comboCount === 5 && !sim.wasFever) {
        sim.wasFever = true;
        soundEngine.playFever();
        hapticImpact('heavy');
        setBanner('АБСОЛЮТНЫЙ ДРАЙВ ×5!', 1.8);
      }
    };

    const awardFrost = (amount: number) => {
      const awarded = Math.max(1, Math.round(amount * FROST_REWARD_SCALE));
      sim.frostEarned += awarded;
      return awarded;
    };

    const frostSuffix = (amount: number, style: 'plain' | 'dot' | 'paren' = 'plain') => {
      if (propsRef.current.isOnlineDuel) return '';
      const label = `+${amount} FROST`;
      if (style === 'dot') return ` · ${label}`;
      if (style === 'paren') return ` (${label})`;
      return ` ${label}`;
    };

    const recordNearMiss = (countsTowardMasteryStreak = true) => {
      sim.nearMissCount += 1;
      if (!countsTowardMasteryStreak) return;
      sim.nearMissStreak += 1;
      sim.bestNearMissStreak = Math.max(sim.bestNearMissStreak, sim.nearMissStreak);
    };

    const recordCrash = () => {
      snowFoxCrashesThisRun += 1;
      sim.crashCount += 1;
      sim.nearMissStreak = 0;
      if (sim.currentZonePhase === 'canyon') {
        sim.canyonTouches += 1;
      }
    };

    const resetCollectiblesAndRocks = () => {
      trackWorld.rocks.forEach((r) => {
        r.hit = false;
        r.nearMissed = false;
      });
      trackWorld.speedGates.forEach((g) => {
        g.passed = false;
      });
      trackWorld.boostPads.forEach((p) => {
        p.triggeredCooldown = 0;
      });
      trackWorld.rollingBoulders.forEach((b) => {
        b.hit = false;
        b.nearMissed = false;
      });
      trackWorld.collectibles.forEach((c) => {
        c.collected = false;
        _mat4.compose(_vecA.set(c.x, c.y, c.z), _quat.identity(), _scaleOne);
        if (c.kind === 'coin') trackWorld.coinInstanced.setMatrixAt(c.meshIndex, _mat4);
        else trackWorld.crystalInstanced.setMatrixAt(c.meshIndex, _mat4);
      });
      trackWorld.coinInstanced.instanceMatrix.needsUpdate = true;
      trackWorld.crystalInstanced.instanceMatrix.needsUpdate = true;
    };

    resetRaceRef.current = () => {
      prepareRunAssets();
      syncGhosts();
      resetCollectiblesAndRocks();
      trailHistory.length = 0;
      leftTrail.pos.fill(0);
      rightTrail.pos.fill(0);
      leftTrail.geo.attributes.position.needsUpdate = true;
      rightTrail.geo.attributes.position.needsUpdate = true;

      const recovery = propsRef.current.onlineRecoverySnapshot;
      const hasRecovery =
        propsRef.current.isOnlineDuel &&
        recovery &&
        Number.isFinite(recovery.z) &&
        Number.isFinite(recovery.raceClockSeconds);
      const recoveryZ = hasRecovery ? THREE.MathUtils.clamp(recovery.z, 0, Math.max(0, trackWorld.trackLength - 5)) : 0;
      const recoveryLocalX = hasRecovery ? THREE.MathUtils.clamp(recovery.x, -PLAYABLE_HALF_WIDTH, PLAYABLE_HALF_WIDTH) : 0;
      const recoveryClock = hasRecovery ? THREE.MathUtils.clamp(recovery.raceClockSeconds, 0, 180) : 0;
      const recoveryGroundY =
        trackElevationY(recoveryZ, trackWorld.curve) +
        Math.pow(Math.abs(recoveryLocalX) / TRACK_HALF_WIDTH, 2.4) * 1.95;

      sim.z = recoveryZ;
      sim.localX = recoveryLocalX;
      sim.vx = hasRecovery ? THREE.MathUtils.clamp(recovery.vx, -18, 18) : 0;
      sim.speed = hasRecovery ? THREE.MathUtils.clamp(recovery.speedKmh / 3.6, 0, 80) : 0;
      sim.y = recoveryGroundY;
      sim.vy = 0;
      sim.airborne = false;
      sim.airTime = 0;
      sim.hitStopTimer = 0;
      sim.flipProgress = 0;
      sim.flipsTarget = 0;
      sim.flipsDoneThisJump = 0;
      sim.roll = hasRecovery ? THREE.MathUtils.clamp(recovery.roll, -0.85, 0.85) : 0;
      sim.camBankRoll = 0;
      sim.visualYaw = 0;
      sim.elapsedTime = Math.max(0, recoveryClock - RACE_COUNTDOWN_SECONDS);
      sim.countdownTimer = Math.max(0, RACE_COUNTDOWN_SECONDS - recoveryClock);
      sim.lastBeepSec = 3;
      sim.nitroCharge = 45;
      sim.nitroTimer = 0;
      sim.nitroActivations = 0;
      sim.padBoostTimer = 0;
      sim.landingBoostTimer = 0;
      sim.iceRutMeters = 0;
      sim.iceRutStreakSec = 0;
      sim.edgeRiskTimer = 0;
      sim.edgeRiskCooldown = 0;
      sim.edgeBumpCooldown = 0;
      sim.edgeRiskSide = 0;
      sim.tricksDone = 0;
      sim.overtakes = 0;
      sim.ghostSlipstreamOvertakes = 0;
      sim.crashCount = 0;
      sim.nearMissCount = 0;
      sim.nearMissStreak = 0;
      sim.bestNearMissStreak = 0;
      sim.canyonTouches = 0;
      sim.perfectLandings = 0;
      sim.frostEarned = 0;
      sim.crystalsEarned = 0;
      sim.comboCount = 1;
      sim.peakCombo = 1;
      sim.comboDecayTimer = 0;
      sim.wasFever = false;
      sim.waveCharge = 35;
      sim.incomingWaveTimer = 0;
      sim.incomingWaveWarningTimer = 0;
      sim.incomingWaveDirection = 0;
      sim.lastWaveSeq = propsRef.current.incomingWaveEvent?.seq || 0;
      sim.netTelemetryTimer = 0;
      sim.maxSpeedKmh = 0;
      sim.crashStunTimer = 0;
      sim.camShake = 0;
      sim.camBounceY = 0;
      sim.bannerEvent = null;
      sim.bannerTimer = 0;
      sim.foxLine = null;
      sim.foxLineTimer = 0;
      sim.foxLineSeq = 0;
      sim.foxLinePriority = 0;
      sim.samples = [{ t: sim.elapsedTime, z: sim.z, x: sim.localX, roll: sim.roll }];
      sim.nextSampleTime = sim.elapsedTime + 0.25;
      sim.nextRhythmCueTime = hasRecovery ? sim.elapsedTime + 7.6 : 7.6;
      sim.rhythmCueCount = 0;
      sim.finished = false;
      sim.hudTimer = 0;
      sim.wasInSlipstream = false;
      sim.slipstreamAssistTimer = 0;
      sim.slipstreamAssistGhostId = null;
      sim.wasOnIceRut = false;
      sim.wasOnFrozenLake = false;
      sim.currentZonePhase = 'plateau';
      gameplayElapsed = recoveryClock;
      pendingPerfectLanding = false;
      raceStepAccumulator = 0;
      onlineRaceClock = recoveryClock;
      if (sim.countdownTimer <= 0) {
        lockRunAssetsForGo();
      }
      captureRenderPose();

      const startCx = trackCenterX(sim.z, trackWorld.curve);
      const startY = trackElevationY(sim.z, trackWorld.curve);
      camera.position.set(startCx + 0.55, startY + 3.9, sim.z - 8.25);
      const startAheadY = trackElevationY(sim.z + 20, trackWorld.curve);
      camera.lookAt(
        trackCenterX(sim.z + 20, trackWorld.curve) * 0.28 + startCx * 0.72,
        startAheadY + 1.45,
        sim.z + 20
      );
      camera.fov = 60;
      camera.updateProjectionMatrix();

      replayFrames.length = 0;
      replayHighlightCandidate = null;
      replayWasActive = false;
      snowFoxCrashesThisRun = 0;
      ghostRigs.forEach((g) => {
        g.passed = false;
      });
    };

    if (propsRef.current.phase === 'racing') {
      resetRaceRef.current();
    }

    const snowFoxHomePosition = new THREE.Vector3();
    const snowFoxHomeQuaternion = new THREE.Quaternion();
    const snowFoxHomeScale = new THREE.Vector3();
    trackWorld.snowFoxMatrix.decompose(snowFoxHomePosition, snowFoxHomeQuaternion, snowFoxHomeScale);
    const snowFoxHomeEuler = new THREE.Euler().setFromQuaternion(snowFoxHomeQuaternion, 'YXZ');

    const updateSnowFoxMascot = (dt: number, elapsedGlobal: number, phase: string) => {
      if (!snowFoxObject) return;

      let targetX = snowFoxHomePosition.x;
      let targetY = snowFoxHomePosition.y;
      let targetZ = snowFoxHomePosition.z;
      let targetYaw = snowFoxHomeEuler.y;
      let mood: SnowFoxMood = elapsedGlobal % 7.5 < 4.2 ? 'idle' : 'sniff';

      const groundYAt = (z: number, lateral: number) =>
        trackElevationY(z, trackWorld.curve) +
        Math.pow(Math.abs(lateral) / TRACK_HALF_WIDTH, 2.4) * 1.95;
      const tangentYawAt = (z: number) =>
        Math.atan2(
          trackCenterX(z + 2, trackWorld.curve) - trackCenterX(z - 2, trackWorld.curve),
          4
        );
      const placeOnTrack = (z: number, lateral: number) => {
        targetX = trackCenterX(z, trackWorld.curve) + lateral;
        targetY = groundYAt(z, lateral) + 0.025;
        targetZ = z;
      };

      if (phase === 'menu') {
        const lateral = 2.35;
        const z = 2.15;
        placeOnTrack(z, lateral);
        targetYaw = Math.atan2(-lateral, -z);
        mood = elapsedGlobal % 7.5 < 4.2 ? 'idle' : 'sniff';
      } else if (phase === 'finished') {
        const comforting = snowFoxCrashesThisRun > 0;
        const lateral = THREE.MathUtils.clamp(sim.localX - (comforting ? 0.7 : 0.85), -7.2, 7.2);
        const z = trackWorld.trackLength + 5.35;
        placeOnTrack(z, lateral);
        targetYaw = tangentYawAt(z) + (lateral > sim.localX ? -0.45 : 0.45);
        mood = comforting ? 'sit' : elapsedGlobal % 6.5 < 3.4 ? 'idle' : 'sniff';
      } else if (phase === 'racing' && sim.z > trackWorld.trackLength - 170) {
        const joinProgress = THREE.MathUtils.clamp((sim.z - (trackWorld.trackLength - 170)) / 42, 0, 1);
        const desiredLateral = THREE.MathUtils.clamp(sim.localX - 3.1, -7.6, 4.6);
        const lateral = THREE.MathUtils.lerp(-8.4, desiredLateral, joinProgress);
        const z = Math.min(sim.z + THREE.MathUtils.lerp(18, 2.8, joinProgress), trackWorld.trackLength + 8);
        placeOnTrack(z, lateral);
        targetYaw = tangentYawAt(z);
        mood = 'run';
      }

      if (!snowFoxHasTransform) {
        snowFoxObject.position.set(targetX, targetY, targetZ);
        snowFoxHasTransform = true;
      } else {
        const followRate = mood === 'run' ? 7.5 : 4.5;
        snowFoxObject.position.x = THREE.MathUtils.damp(snowFoxObject.position.x, targetX, followRate, dt);
        snowFoxObject.position.y = THREE.MathUtils.damp(snowFoxObject.position.y, targetY, followRate, dt);
        snowFoxObject.position.z = THREE.MathUtils.damp(snowFoxObject.position.z, targetZ, followRate, dt);
      }
      snowFoxObject.rotation.set(0, targetYaw, 0);
      setSnowFoxMood(mood);
    };

    const input = {
      steerAxis: 0,
      leftKey: false,
      rightKey: false,
      pointerActive: false,
      activePointerId: null as number | null,
      anchorPointerX: 0,
      dragSteer: 0,
    };

    const handleTriggerAction = () => {
      if (propsRef.current.phase !== 'racing' || propsRef.current.paused || sim.countdownTimer > 0 || sim.finished) return;
      soundEngine.unlock();

      if (sim.airborne) {
        if (sim.flipsTarget < 2 && sim.flipsDoneThisJump < 2) {
          sim.flipsTarget += 1;
          sim.flipsDoneThisJump += 1;
          const isDouble = sim.flipsDoneThisJump === 2;
          setBanner(isDouble ? 'ВТОРОЙ ОБОРОТ! УСПЕЙ ДО СНЕГА' : 'САЛЬТО! ДОВЕРНИ ДО СНЕГА');
          soundEngine.playTrick(isDouble);
          hapticImpact(isDouble ? 'heavy' : 'medium');
        }
        return;
      }

      if (sim.nitroCharge >= NITRO_ACTIVATION_COST && sim.nitroTimer <= 0) {
        const boosterLevel = propsRef.current.isOnlineDuel ? 1 : propsRef.current.upgrades.booster;
        const boostDuration = 1.85 + (boosterLevel - 1) * 0.38;
        sim.nitroTimer = boostDuration;
        sim.nitroActivations += 1;
        sim.nitroCharge = Math.max(0, sim.nitroCharge - NITRO_ACTIVATION_COST);
        sim.speed += 4.5;
        sim.camShake = 0.3;
        setBanner('ТЕРМО-БУСТ!');
        setFoxLine(FOX_HOST_LINES.nitro, 2.7, 2);
        soundEngine.playBoost();
        hapticImpact('heavy');
      }
    };
    triggerActionRef.current = handleTriggerAction;

    const handleTriggerWave = () => {
      if (propsRef.current.phase !== 'racing' || propsRef.current.paused || sim.countdownTimer > 0 || sim.finished) return;
      if (sim.waveCharge < 100) return;
      soundEngine.unlock();
      sim.waveCharge = 0;
      soundEngine.playFrostWave();
      hapticImpact('heavy');
      if (propsRef.current.isOnlineDuel) {
        propsRef.current.onTriggerFrostWave?.();
        setBanner('ЛЕДЯНОЙ ИМПУЛЬС ПО СОПЕРНИКУ!', 1.5);
      } else {
        sim.padBoostTimer = Math.max(sim.padBoostTimer, 1.35);
        const bonus = awardFrost(35 * sim.comboCount);
        setBanner(`КРИО-РЫВОК! +${bonus} FROST`, 1.4);
      }
    };
    triggerWaveRef.current = handleTriggerWave;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const isSteerLeft = e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф';
      const isSteerRight = e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В';
      const isAction = e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'ц' || e.key === 'Ц';
      const isWave = e.key === 'e' || e.key === 'E' || e.key === 'у' || e.key === 'У';
      if (isSteerLeft || isSteerRight || isAction || isWave) e.preventDefault();
      if (isSteerLeft) {
        input.leftKey = true;
      }
      if (isSteerRight) {
        input.rightKey = true;
      }
      if (isAction) {
        handleTriggerAction();
      }
      if (isWave) {
        handleTriggerWave();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') {
        input.leftKey = false;
      }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
        input.rightKey = false;
      }
    };

    const canvasEl = renderer.domElement;
    const onPointerDown = (e: PointerEvent) => {
      soundEngine.unlock();
      if (input.activePointerId !== null) return;
      input.activePointerId = e.pointerId;
      input.pointerActive = true;
      input.anchorPointerX = e.clientX;
      input.dragSteer = 0;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!input.pointerActive || e.pointerId !== input.activePointerId) return;
      const offset = e.clientX - input.anchorPointerX;
      if (Math.abs(offset) > 105) {
        input.anchorPointerX = e.clientX - Math.sign(offset) * 105;
      }
      input.dragSteer = THREE.MathUtils.clamp(-offset / 78, -1.1, 1.1);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== input.activePointerId) return;
      input.activePointerId = null;
      input.pointerActive = false;
      input.dragSteer = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvasEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      viewportSize.width = w;
      viewportSize.height = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let lastFrameNow = performance.now();
    let elapsedGlobal = 0;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const updateTrailMesh = (
      trail: { geo: THREE.BufferGeometry; pos: Float32Array },
      isLeft: boolean
    ) => {
      const count = trailHistory.length;
      if (count < 2) return;
      for (let i = 0; i < trailNodes; i++) {
        const sample = trailHistory[Math.min(i, count - 1)];
        const cx = isLeft ? sample.lx : sample.rx;
        const halfW = 0.058 * (1 - (i / trailNodes) * 0.62);
        const base = i * 6;
        trail.pos[base] = cx - halfW;
        trail.pos[base + 1] = sample.y + 0.16;
        trail.pos[base + 2] = sample.z;
        trail.pos[base + 3] = cx + halfW;
        trail.pos[base + 4] = sample.y + 0.16;
        trail.pos[base + 5] = sample.z;
      }
      trail.geo.attributes.position.needsUpdate = true;
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDelta = Math.max(0, (now - lastFrameNow) / 1000);
      lastFrameNow = now;
      elapsedGlobal += rawDelta;
      const hitStopActive = sim.hitStopTimer > 0;
      if (hitStopActive) {
        sim.hitStopTimer = Math.max(0, sim.hitStopTimer - rawDelta);
      }
      const gameplayPaused =
        propsRef.current.paused && propsRef.current.phase === 'racing' && !propsRef.current.isOnlineDuel;
      const maxSimulationFrameTime = propsRef.current.isOnlineDuel ? MAX_ONLINE_RACE_CATCHUP_SECONDS : 0.05;
      const dt = Math.min(rawDelta, maxSimulationFrameTime) * (hitStopActive ? 0.18 : 1) * (gameplayPaused ? 0 : 1);
      heroRiderMixer?.update(dt);
      spectatorMixers.forEach(({ mixer, placementZ }) => {
        if (placementZ - sim.z < 240) mixer.update(dt);
      });
      skyDome.uniforms.uTime.value = elapsedGlobal;

      const { phase: curPhase, upgrades: curUpgrades, skinId: curSkinId } = propsRef.current;
      const cosmeticTrailColor = SLED_SKINS[curSkinId].trailColor;
      if (leftTrail.mat.color.getHex() !== cosmeticTrailColor) {
        leftTrail.mat.color.setHex(cosmeticTrailColor);
        rightTrail.mat.color.setHex(cosmeticTrailColor);
      }
      scenicLoaderZ = sim.z;
      pumpScenicDecorLoads();
      if (curPhase !== 'racing' || sim.countdownTimer > 0 || sim.finished) {
        applyPendingQualityUpgrade();
      }
      updateAdaptiveQuality(
        rawDelta,
        curPhase === 'racing' && sim.countdownTimer <= 0 && !sim.finished
      );
      updateSnowFoxMascot(dt, elapsedGlobal, curPhase);
      snowFoxMixer?.update(dt);
      const racersVisible = curPhase !== 'menu';
      ghostRigs.forEach((g) => {
        g.rig.root.visible = racersVisible;
      });
      onlineRivalRigs.forEach((r) => {
        r.rig.rig.root.visible = racersVisible;
      });

      // Smoothly interpolate lighting, fog, exposure, sky, and local crystal/lantern glow across the 3 zones
      const activeZ = curPhase === 'racing' ? sim.z : 0;
      const zp = computeZoneProgress(activeZ, trackWorld.trackLength, cfg.zoneCutoffs);
      skyDome.uniforms.uCanyonMix.value = zp.canyonWeight;
      skyDome.uniforms.uVillageMix.value = zp.villageWeight;

      const blendZoneRgb = (
        out: THREE.Color,
        p: THREE.Color,
        c: THREE.Color,
        v: THREE.Color
      ) => {
        out.setRGB(
          p.r * zp.plateauWeight + c.r * zp.canyonWeight + v.r * zp.villageWeight,
          p.g * zp.plateauWeight + c.g * zp.canyonWeight + v.g * zp.villageWeight,
          p.b * zp.plateauWeight + c.b * zp.canyonWeight + v.b * zp.villageWeight
        );
      };

      blendZoneRgb(zColors.tFog, zColors.pFog, zColors.cFog, zColors.vFog);
      blendZoneRgb(zColors.tSun, zColors.pSun, zColors.cSun, zColors.vSun);
      blendZoneRgb(zColors.tHemiSky, zColors.pHemiSky, zColors.cHemiSky, zColors.vHemiSky);
      blendZoneRgb(zColors.tHemiGnd, zColors.pHemiGnd, zColors.cHemiGnd, zColors.vHemiGnd);
      blendZoneRgb(zColors.tRim, zColors.pRim, zColors.cRim, zColors.vRim);

      const atmRate = 1 - Math.exp(-1.85 * dt);
      fogExp.color.lerp(zColors.tFog, atmRate);
      horizonColor.copy(fogExp.color);
      const targetFogDensity =
        cfg.zones.plateau.fogDensity * zp.plateauWeight +
        cfg.zones.canyon.fogDensity * zp.canyonWeight +
        cfg.zones.village.fogDensity * zp.villageWeight;
      fogExp.density = THREE.MathUtils.damp(fogExp.density, targetFogDensity, 1.85, dt);

      sunLight.color.lerp(zColors.tSun, atmRate);
      const targetSunInt =
        cfg.zones.plateau.sunIntensity * zp.plateauWeight +
        cfg.zones.canyon.sunIntensity * zp.canyonWeight +
        cfg.zones.village.sunIntensity * zp.villageWeight;
      sunLight.intensity = THREE.MathUtils.damp(sunLight.intensity, targetSunInt, 1.85, dt);

      hemiLight.color.lerp(zColors.tHemiSky, atmRate);
      hemiLight.groundColor.lerp(zColors.tHemiGnd, atmRate);
      const targetHemiInt =
        cfg.zones.plateau.hemiIntensity * zp.plateauWeight +
        cfg.zones.canyon.hemiIntensity * zp.canyonWeight +
        cfg.zones.village.hemiIntensity * zp.villageWeight;
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, targetHemiInt, 1.85, dt);

      rimLight.color.lerp(zColors.tRim, atmRate);

      const targetHeadInt =
        cfg.zones.plateau.headlightIntensity * zp.plateauWeight +
        cfg.zones.canyon.headlightIntensity * zp.canyonWeight +
        cfg.zones.village.headlightIntensity * zp.villageWeight;
      headLight.intensity = THREE.MathUtils.damp(headLight.intensity, targetHeadInt, 2.2, dt);

      const targetExposure =
        cfg.zones.plateau.exposure * zp.plateauWeight +
        cfg.zones.canyon.exposure * zp.canyonWeight +
        cfg.zones.village.exposure * zp.villageWeight;
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        targetExposure,
        1.85,
        dt
      );

      // Move single dynamic PointLight to nearest glowing crystal (Zone 2) or village lantern (Zone 3)
      const useLanterns = zp.villageWeight >= zp.canyonWeight;
      const anchors = useLanterns ? trackWorld.lanternLightAnchors : trackWorld.crystalLightAnchors;
      const anchorWeight = useLanterns ? zp.villageWeight : zp.canyonWeight;
      if (anchors.length > 0 && anchorWeight > 0.1) {
        let bestAnchor = anchors[0];
        let bestDist = Infinity;
        for (let i = 0; i < anchors.length; i++) {
          const d = Math.abs(anchors[i].z - (activeZ + 6));
          if (d < bestDist) {
            bestDist = d;
            bestAnchor = anchors[i];
          }
        }
        zoneAccentLight.position.lerp(bestAnchor, 1 - Math.exp(-10 * dt));
        zoneAccentLight.color.copy(useLanterns ? zColors.lanternGlow : zColors.crystalGlow);
        zoneAccentLight.intensity = THREE.MathUtils.damp(
          zoneAccentLight.intensity,
          (useLanterns ? 26 : 22) * anchorWeight * (renderQualityLevel === 1 ? 0.55 : 1),
          5,
          dt
        );
      } else {
        zoneAccentLight.intensity = THREE.MathUtils.damp(zoneAccentLight.intensity, 0, 6, dt);
      }

      if (curPhase === 'racing' && zp.phase !== sim.currentZonePhase) {
        sim.currentZonePhase = zp.phase;
        if (sim.z > 40) {
          hapticImpact('light');
          soundEngine.playZoneTransition(zp.phase);
          const zoneCallout =
            zp.phase === 'canyon'
              ? trackId === 'expedition'
                ? 'СКАЛЬНЫЙ КОРИДОР ВПЕРЕДИ'
                : 'ВХОД В ЛЕДЯНОЙ КАНЬОН'
              : zp.phase === 'village'
                ? trackId === 'expedition'
                  ? 'ВЕРШИННЫЙ ХРЕБЕТ ВПЕРЕДИ'
                  : 'ОГНИ АЛЬПИЙСКОЙ ДЕРЕВНИ'
                : getZoneLabel(trackId, zp.phase);
          setBanner(zoneCallout, 2.0);
          if (zp.phase === 'canyon') setFoxLine(FOX_HOST_LINES.canyon, 3.2, 2);
          if (zp.phase === 'village') setFoxLine(FOX_HOST_LINES.village, 3.2, 2);
        }
      }

      for (let i = 0; i < trackWorld.collectibles.length; i++) {
        const c = trackWorld.collectibles[i];
        if (c.collected) continue;
        if (Math.abs(c.z - sim.z) < 120) {
          _quat.setFromEuler(
            new THREE.Euler(c.kind === 'crystal' ? 0.35 : 0, elapsedGlobal * 2.8 + c.id, 0)
          );
          let cy = c.y + Math.sin(elapsedGlobal * 3 + c.id) * 0.14;
          if (c.falling && c.ceilingY != null) {
            const restY = c.ceilingY - 4.3;
            const cycle = ((elapsedGlobal + (c.fallPhase ?? 0) * 4.5) % 4.5 + 4.5) % 4.5;
            const fallT = Math.min(1, cycle / 3.2);
            cy = c.ceilingY - fallT * 4.3;
            if (cycle >= 3.2) cy = restY;
            c.y = cy;
          }
          if (c.falling) {
            _scaleOne.set(1.6, 1.6, 1.6);
            _mat4.compose(_vecA.set(c.x, cy, c.z), _quat, _scaleOne);
            _scaleOne.set(1, 1, 1);
          } else {
            _mat4.compose(_vecA.set(c.x, cy, c.z), _quat, _scaleOne);
          }
          if (c.kind === 'coin') trackWorld.coinInstanced.setMatrixAt(c.meshIndex, _mat4);
          else trackWorld.crystalInstanced.setMatrixAt(c.meshIndex, _mat4);
        }
      }
      trackWorld.coinInstanced.instanceMatrix.needsUpdate = true;
      trackWorld.crystalInstanced.instanceMatrix.needsUpdate = true;

      if (trackWorld.icicleInstanced && trackWorld.icicleDrops.length > 0) {
        let icicleChanged = false;
        for (const drop of trackWorld.icicleDrops) {
          if (Math.abs(drop.z - sim.z) > 140) continue;
          const cycleLen = 6.5;
          const t = (((elapsedGlobal + drop.phase * cycleLen) % cycleLen) + cycleLen) % cycleLen;
          let dy = 0;
          let squash = 1;
          if (t < 2.2) {
            dy = 0;
          } else if (t < 3.1) {
            const ft = t - 2.2;
            dy = -(ft * ft * 14);
          } else {
            dy = -14;
            squash = 0;
          }
          _vecA.set(drop.x, drop.y + dy, drop.z);
          _quat.identity();
          if (squash > 0) {
            _mat4.compose(_vecA, _quat, _scaleOne);
          } else {
            _mat4.compose(_vecA.set(0, -999, 0), _quat, _scaleZero);
          }
          trackWorld.icicleInstanced.setMatrixAt(drop.meshIndex, _mat4);
          icicleChanged = true;
        }
        if (icicleChanged) trackWorld.icicleInstanced.instanceMatrix.needsUpdate = true;
      }

      const replayClip = propsRef.current.replayActive ? propsRef.current.replayHighlight : null;
      if (replayClip && !replayWasActive) {
        replayStartedAt = elapsedGlobal;
      }
      replayWasActive = Boolean(replayClip);
      let replaySample: ReplayFrame | null = null;
      if (curPhase === 'finished' && replayClip && replayClip.frames.length > 1) {
        const duration = Math.max(0.2, replayClip.endTime - replayClip.startTime);
        const clipOffset = (elapsedGlobal - replayStartedAt) % duration;
        replaySample = sampleReplayAtTime(replayClip.frames, replayClip.startTime + clipOffset);
      }

      if (curPhase === 'menu' || curPhase === 'finished') {
        soundEngine.updateCarve(0, 0, false, false, false);
        streakMat.opacity = 0;
        sledRig.boosterFlames.forEach((f) => {
          (f.material as THREE.MeshBasicMaterial).opacity = 0;
        });

        sim.orbitAngle += dt * 0.36;
        const finishedScene = curPhase === 'finished';
        const sceneZ = replaySample?.z ?? (finishedScene ? trackWorld.trackLength + 6.8 : 0);
        const sceneLateral = replaySample?.x ?? (finishedScene ? sim.localX : 0);
        const cx = trackCenterX(sceneZ, trackWorld.curve) + sceneLateral;
        const cy =
          replaySample?.y ??
          trackElevationY(sceneZ, trackWorld.curve) +
            Math.pow(Math.abs(sceneLateral) / TRACK_HALF_WIDTH, 2.4) * 1.95;
        sledRig.root.position.set(cx, cy + 0.02, sceneZ);
        sledRig.root.rotation.set(
          cfg.slope,
          0,
          replaySample?.roll ?? (finishedScene ? sim.roll * 0.35 : 0)
        );
        sledRig.bodyGroup.rotation.set((replaySample?.flip ?? 0) * Math.PI * 2, 0, 0);
        sledRig.riderGroup.rotation.z = 0;
        sledRig.shadowPlane.visible = true;
        if (replaySample?.nitro) {
          sledRig.boosterFlames.forEach((f, idx) => {
            (f.material as THREE.MeshBasicMaterial).opacity = 0.58 + Math.sin(elapsedGlobal * 38 + idx) * 0.16;
          });
        }
        sprayMat.opacity = THREE.MathUtils.damp(sprayMat.opacity, 0, 5, dt);
        sparkMat.opacity = THREE.MathUtils.damp(sparkMat.opacity, 0, 5, dt);

        sledRig.scarfSegments.forEach((seg, idx) => {
          seg.position.x = Math.sin(elapsedGlobal * 5 + idx * 0.9) * (0.04 + idx * 0.03);
          seg.rotation.y = Math.sin(elapsedGlobal * 4 + idx) * 0.14;
        });

        if (replaySample) {
          const replaySpeedNorm = THREE.MathUtils.clamp(replaySample.speed / 68, 0, 1);
          const desiredReplayCam = _vecA.set(cx, cy + 2.45 - replaySpeedNorm * 0.45, sceneZ - 5.65);
          camera.position.lerp(desiredReplayCam, 1 - Math.exp(-8 * dt));
          camera.lookAt(cx, cy + 0.72, sceneZ + 7.5);
        } else if (finishedScene) {
          const panX = Math.sin(elapsedGlobal * 0.32) * 0.35;
          const desiredFinishCam = _vecA.set(cx + 0.2 + panX, cy + 2.35, sceneZ + 4.8);
          camera.position.lerp(desiredFinishCam, 1 - Math.exp(-3.2 * dt));
          camera.lookAt(cx, cy + 0.82, sceneZ - 5.6);
        } else {
          const camDist = 7.0;
          const menuOrbitAngle = Math.PI + Math.sin(sim.orbitAngle) * 0.22;
          camera.position.set(
            cx + Math.sin(menuOrbitAngle) * camDist,
            cy + 3.8,
            sceneZ + Math.cos(menuOrbitAngle) * camDist
          );
          const menuAheadZ = sceneZ + 26;
          camera.lookAt(
            trackCenterX(menuAheadZ, trackWorld.curve),
            trackElevationY(menuAheadZ, trackWorld.curve) + 1.2,
            menuAheadZ
          );
        }
        const targetSceneFov = replaySample
          ? 58 + THREE.MathUtils.clamp(replaySample.speed / 68, 0, 1) * 8 + (replaySample.nitro ? 5 : 0)
          : finishedScene
            ? 50
            : 54;
        camera.fov = THREE.MathUtils.damp(camera.fov, targetSceneFov, 4, dt);
        camera.updateProjectionMatrix();

        sunLight.position.set(cx + 35, cy + 48, sceneZ + 35);
        sunLight.target.position.set(cx, cy, sceneZ);
        sunLight.target.updateMatrixWorld();

        headLight.position.set(cx, cy + 0.8, sceneZ + 1.4);
        headLight.target.position.set(cx, cy - 3.5, sceneZ + 22);
        headLight.target.updateMatrixWorld();
      } else if (curPhase === 'racing') {
        if (propsRef.current.isOnlineDuel && !sim.finished) {
          onlineRaceClock += rawDelta;
        }
        raceStepAccumulator = Math.min(
          raceStepAccumulator + dt,
          propsRef.current.isOnlineDuel ? MAX_ONLINE_RACE_CATCHUP_SECONDS : MAX_RACE_FRAME_TIME
        );
        const maxRaceStepsThisFrame = propsRef.current.isOnlineDuel
          ? MAX_ONLINE_RACE_STEPS_PER_FRAME
          : Math.ceil(MAX_RACE_FRAME_TIME / FIXED_RACE_STEP);
        let raceStepsThisFrame = 0;
        while (
          raceStepAccumulator >= FIXED_RACE_STEP &&
          raceStepsThisFrame < maxRaceStepsThisFrame &&
          !sim.finished
        ) {
          raceStepsThisFrame += 1;
          raceStepAccumulator -= FIXED_RACE_STEP;
          captureRenderPose();
          const dt = FIXED_RACE_STEP;
          gameplayElapsed += dt;
        const countdownWasActive = sim.countdownTimer > 0;
        if (propsRef.current.isOnlineDuel && countdownWasActive) {
          sim.countdownTimer = Math.min(
            sim.countdownTimer,
            Math.max(0, RACE_COUNTDOWN_SECONDS - onlineRaceClock)
          );
        }
        if (sim.countdownTimer > 0) {
          sim.countdownTimer -= dt;
          const sec = Math.ceil(sim.countdownTimer);
          if (sec < sim.lastBeepSec && sec >= 1) {
            sim.lastBeepSec = sec;
            soundEngine.playCountdown(false);
            hapticImpact('light');
          }
        }
        if (countdownWasActive && sim.countdownTimer <= 0) {
          lockRunAssetsForGo();
          soundEngine.playCountdown(true);
          hapticImpact('medium');
          setBanner('ВПЕРЁД!', 1.0);
          setFoxLine(FOX_HOST_LINES.start, 3.2, 2);
        }

        const isActive = sim.countdownTimer <= 0 && !sim.finished;
        if (isActive) {
          sim.elapsedTime = propsRef.current.isOnlineDuel
            ? Math.max(0, onlineRaceClock - RACE_COUNTDOWN_SECONDS)
            : sim.elapsedTime + dt;

          let targetSteer = 0;
          if (input.leftKey) targetSteer += 1;
          if (input.rightKey) targetSteer -= 1;
          if (input.pointerActive) {
            targetSteer += input.dragSteer;
          }
          input.steerAxis = THREE.MathUtils.damp(
            input.steerAxis,
            THREE.MathUtils.clamp(targetSteer, -1, 1),
            14,
            dt
          );

          const skinSpec = SLED_SKINS[curSkinId];
          const runnerMult = propsRef.current.isOnlineDuel
            ? 1
            : 1 + (curUpgrades.runners - 1) * 0.045 + skinSpec.speedBonus;
          const edgeGrip = propsRef.current.isOnlineDuel
            ? 1
            : 1 + (curUpgrades.edges - 1) * 0.09;

          const rutOffset = iceRutOffsetX(sim.z, trackWorld.curve);
          const distFromRut = Math.abs(sim.localX - rutOffset);
          const onIceRut = !sim.airborne && distFromRut <= 2.2;
          const onFrozenLake =
            trackId === 'expedition' &&
            !sim.airborne &&
            sim.z >= 1510 &&
            sim.z <= 2145 &&
            Math.abs(sim.localX) <= 13.2;

          if (onFrozenLake && !sim.wasOnFrozenLake) {
            setBanner('ЛЁД ОЗЕРА — КАНТЫ СКОЛЬЗЯТ', 1.45);
            setFoxLine(['Здесь сани несутся дальше. Руль короче, взгляд дальше!'], 3.0, 1);
            hapticImpact('light');
          }
          sim.wasOnFrozenLake = onFrozenLake;

          if (onIceRut && sim.z > 45) {
            sim.iceRutStreakSec += dt;
            if (sim.iceRutStreakSec >= 2.2) {
              sim.iceRutStreakSec = 0;
              bumpCombo();
              awardFrost(10 * sim.comboCount);
            }
          } else {
            sim.iceRutStreakSec = 0;
          }

          if (onIceRut && !sim.wasOnIceRut) {
            hapticImpact('light');
          }
          sim.wasOnIceRut = onIceRut;

          if (sim.comboDecayTimer > 0 && !onIceRut) {
            sim.comboDecayTimer -= dt;
            if (sim.comboDecayTimer <= 0 && sim.comboCount > 1) {
              sim.comboCount = 1;
              sim.wasFever = false;
            }
          }

          // Animate rolling snow boulders across the slope
          for (let i = 0; i < trackWorld.rollingBoulders.length; i++) {
            const b = trackWorld.rollingBoulders[i];
            if (Math.abs(b.z - sim.z) < 160) {
              const offset = Math.sin(gameplayElapsed * b.speed + b.phase) * b.amp;
              const velX = Math.cos(gameplayElapsed * b.speed + b.phase) * b.amp * b.speed;
              b.x = b.baseCx + offset;
              const localOff = b.x - b.baseCx;
              b.y =
                trackElevationY(b.z, trackWorld.curve) +
                Math.pow(Math.abs(localOff) / TRACK_HALF_WIDTH, 2.4) * 1.95 +
                b.radius * 0.92;
              b.mesh.position.set(b.x, b.y, b.z);
              b.mesh.rotation.z -= (velX * dt) / b.radius;
              b.mesh.rotation.x += dt * 1.1;
            }
          }

          // Handle incoming Frost Wave PvP attack in Online Duel
          const waveEvt = propsRef.current.incomingWaveEvent;
          if (waveEvt && waveEvt.seq > sim.lastWaveSeq) {
            sim.lastWaveSeq = waveEvt.seq;
            sim.incomingWaveWarningTimer = 0.95;
            sim.incomingWaveDirection = Math.sin(sim.z * 0.37 + waveEvt.seq * 1.91) >= 0 ? 1 : -1;
            soundEngine.playNearMiss();
            hapticImpact('light');
            setBanner(`ЛЕДЯНАЯ ВОЛНА ОТ ${waveEvt.fromName} — ДЕРЖИ ЛИНИЮ!`, 1.0);
          }

          let inSlipstream = false;
          let slipTarget: string | null = null;
          let slipGhostId: string | null = null;
          let aheadCount = 0;
          let nearestAheadDz = Infinity;
          let nearestBehindDz = Infinity;

          if (onlineRivalRigs.length > 0) {
            const liveMap = new Map(propsRef.current.onlineRivalsRef.current.map((r) => [r.id, r]));
            onlineRivalRigs.forEach((r) => {
              const net = liveMap.get(r.id);
              if (net) {
                r.smoothZ = THREE.MathUtils.damp(r.smoothZ, net.z, 12, dt);
                r.smoothX = THREE.MathUtils.damp(r.smoothX, net.x, 12, dt);
                r.smoothY = THREE.MathUtils.damp(r.smoothY, net.y, 12, dt);
                r.smoothVx = THREE.MathUtils.damp(r.smoothVx, net.vx, 12, dt);
                r.smoothRoll = THREE.MathUtils.damp(r.smoothRoll, net.roll, 12, dt);
                r.smoothFlip = net.flipProgress;
                r.rig.setEmote(net.emote || null);
                r.rig.rig.boosterFlames.forEach((f, idx) => {
                  const fMat = f.material as THREE.MeshBasicMaterial;
                  fMat.opacity = net.nitroActive ? 0.72 + Math.sin(elapsedGlobal * 42 + idx) * 0.18 : 0;
                });
              }

              const rcx = trackCenterX(r.smoothZ, trackWorld.curve);
              const rWorldX = rcx + r.smoothX;
              const rGroundY =
                trackElevationY(r.smoothZ, trackWorld.curve) +
                Math.pow(Math.abs(r.smoothX) / TRACK_HALF_WIDTH, 2.4) * 1.95;
              const drawY = Math.max(rGroundY, r.smoothY);

              const rivalYaw = THREE.MathUtils.clamp(
                Math.atan2(r.smoothVx, Math.max(12, (net?.speedKmh ?? 45) / 3.6)),
                -0.32,
                0.32
              );
              r.rig.rig.root.position.set(rWorldX, drawY + 0.03, r.smoothZ);
              r.rig.rig.root.rotation.set(cfg.slope, rivalYaw, r.smoothRoll);
              r.rig.rig.bodyGroup.rotation.set(r.smoothFlip * Math.PI * 2, 0, 0);
              r.rig.rig.scarfSegments.forEach((seg, idx) => {
                seg.position.x = Math.sin(elapsedGlobal * 18 + idx * 0.9) * (0.06 + idx * 0.05);
              });

              const dz = r.smoothZ - sim.z;
              if (dz > 0) {
                aheadCount++;
                nearestAheadDz = Math.min(nearestAheadDz, dz);
              } else {
                nearestBehindDz = Math.min(nearestBehindDz, Math.abs(dz));
              }

              if (dz > 3.5 && dz < 28 && Math.abs(r.smoothX - sim.localX) < 3.0) {
                inSlipstream = true;
                slipTarget = r.name;
              }

              if (!r.passed && sim.z > r.smoothZ + 2 && sim.z > 80) {
                r.passed = true;
                sim.overtakes += 1;
                bumpCombo();
                sim.waveCharge = Math.min(100, sim.waveCharge + 35);
                const bonus = awardFrost(45 * sim.comboCount);
                setBanner(`ОБГОН ДРУГА: ${r.name}${frostSuffix(bonus)}`);
                setFoxLine(FOX_HOST_LINES.overtake, 2.8, 2);
                soundEngine.playOvertake();
                hapticNotify('success');
              } else if (r.passed && sim.z < r.smoothZ - 4) {
                r.passed = false;
              }
            });
          } else {
            const labelCandidates: Array<{ sprite: THREE.Sprite; distance: number }> = [];
            ghostRigs.forEach((g) => {
              const sample = sampleGhostAtTime(g.ghost, sim.elapsedTime);

              const gcx = trackCenterX(sample.z, trackWorld.curve);
              const gWorldX = gcx + sample.x;
              const gGroundY =
                trackElevationY(sample.z, trackWorld.curve) +
                Math.pow(Math.abs(sample.x) / TRACK_HALF_WIDTH, 2.4) * 1.95;

              const futureSample = sampleGhostAtTime(g.ghost, sim.elapsedTime + 0.12);
              const ghostForwardSpeed = Math.max(12, (futureSample.z - sample.z) / 0.12);
              const ghostYaw = THREE.MathUtils.clamp(
                Math.atan2((futureSample.x - sample.x) / 0.12, ghostForwardSpeed),
                -0.32,
                0.32
              );
              g.rig.root.position.set(gWorldX, gGroundY + 0.04, sample.z);
              g.rig.root.rotation.set(cfg.slope, ghostYaw, sample.roll);

              const dz = sample.z - sim.z;
              labelCandidates.push({
                sprite: g.rig.labelSprite,
                distance: Math.abs(dz) + Math.abs(sample.x - sim.localX) * 0.4,
              });
              if (dz > 0) {
                aheadCount++;
                nearestAheadDz = Math.min(nearestAheadDz, dz);
              } else {
                nearestBehindDz = Math.min(nearestBehindDz, Math.abs(dz));
              }

              if (dz > 3.5 && dz < 26 && Math.abs(sample.x - sim.localX) < 2.8) {
                inSlipstream = true;
                slipTarget = g.ghost.racerName;
                slipGhostId = g.ghost.id;
              }

              if (!g.passed && sim.z > sample.z + 2 && sim.z > 80) {
                g.passed = true;
                sim.overtakes += 1;
                if (sim.slipstreamAssistTimer > 0 && sim.slipstreamAssistGhostId === g.ghost.id) {
                  sim.ghostSlipstreamOvertakes += 1;
                }
                bumpCombo();
                sim.waveCharge = Math.min(100, sim.waveCharge + 25);
                const bonus = awardFrost(35 * sim.comboCount);
                setBanner(`ОБГОН: ${g.ghost.racerName}${frostSuffix(bonus)}`);
                setFoxLine(FOX_HOST_LINES.overtake, 2.8, 2);
                soundEngine.playOvertake();
                hapticNotify('success');
              }
            });
            labelCandidates
              .sort((a, b) => a.distance - b.distance)
              .forEach((candidate, index) => {
                candidate.sprite.visible = index < 2 && candidate.distance < 95;
              });
          }

          if (inSlipstream) {
            sim.slipstreamAssistTimer = 0.9;
            if (slipGhostId) sim.slipstreamAssistGhostId = slipGhostId;
          } else {
            sim.slipstreamAssistTimer = Math.max(0, sim.slipstreamAssistTimer - dt);
            if (sim.slipstreamAssistTimer === 0) sim.slipstreamAssistGhostId = null;
          }

          if (inSlipstream && !sim.wasInSlipstream && sim.z > 45) {
            sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.025);
            setFoxLine(FOX_HOST_LINES.slipstream, 2.8, 1);
            soundEngine.playSlipstream();
            hapticImpact('light');
          }
          sim.wasInSlipstream = inSlipstream;

          if (sim.elapsedTime >= sim.nextRhythmCueTime && sim.bannerTimer <= 0) {
            const currentWorldX = trackCenterX(sim.z, trackWorld.curve) + sim.localX;
            let rhythmCue: { z: number; text: string } | null = null;
            const considerCue = (z: number, text: string) => {
              const distance = z - sim.z;
              if (distance < 42 || distance > 118) return;
              if (!rhythmCue || z < rhythmCue.z) rhythmCue = { z, text };
            };
            trackWorld.ramps.forEach((ramp) => considerCue(ramp.z, 'Трамплин впереди — готовь трюк'));
            trackWorld.speedGates.forEach((gate) => {
              if (!gate.passed) considerCue(gate.z, `Ворота впереди ${gate.x < currentWorldX ? 'справа' : 'слева'}`);
            });
            trackWorld.boostPads.forEach((pad) => {
              if (pad.triggeredCooldown <= 0) considerCue(pad.z, `Турбо-плита ${pad.x < currentWorldX ? 'справа' : 'слева'}`);
            });
            trackWorld.rollingBoulders.forEach((boulder) => {
              if (!boulder.hit) considerCue(boulder.z, 'Глыба идёт по склону — держи линию');
            });

            const resolvedRhythmCue = rhythmCue as { z: number; text: string } | null;
            if (resolvedRhythmCue) {
              setBanner(resolvedRhythmCue.text, 1.35);
              sim.rhythmCueCount += 1;
              sim.nextRhythmCueTime = sim.elapsedTime + 8 + (sim.rhythmCueCount % 3) * 0.8;
            } else {
              sim.nextRhythmCueTime = sim.elapsedTime + 1.5;
            }
          }

          if (sim.nitroTimer > 0) sim.nitroTimer = Math.max(0, sim.nitroTimer - dt);
          if (sim.padBoostTimer > 0) sim.padBoostTimer = Math.max(0, sim.padBoostTimer - dt);
          if (sim.landingBoostTimer > 0) sim.landingBoostTimer = Math.max(0, sim.landingBoostTimer - dt);
          if (sim.crashStunTimer > 0) sim.crashStunTimer = Math.max(0, sim.crashStunTimer - dt);
          if (sim.edgeBumpCooldown > 0) sim.edgeBumpCooldown = Math.max(0, sim.edgeBumpCooldown - dt);
          if (sim.incomingWaveWarningTimer > 0) {
            sim.incomingWaveWarningTimer = Math.max(0, sim.incomingWaveWarningTimer - dt);
            if (sim.incomingWaveWarningTimer === 0) {
              if (sim.airborne) {
                soundEngine.playNearMiss();
                hapticImpact('light');
                setBanner('ВОЛНА ПРОШЛА ПОД САНЯМИ!', 1.1);
              } else {
                sim.incomingWaveTimer = 1.25;
                sim.camShake = 0.32;
                sim.vx += sim.incomingWaveDirection * 7.0;
                soundEngine.playFrostWave();
                hapticNotify('warning');
                setBanner('ВОЛНА НАКРЫЛА — ДЕРЖИ КАНТ!', 1.35);
              }
            }
          }
          if (sim.incomingWaveTimer > 0) sim.incomingWaveTimer = Math.max(0, sim.incomingWaveTimer - dt);
          sim.camShake = THREE.MathUtils.damp(sim.camShake, 0, 8, dt);
          sim.camBounceY = THREE.MathUtils.damp(sim.camBounceY, 0, 10, dt);

          const slopeSpeedBonus =
            trackId === 'peak'
              ? 1.07
              : trackId === 'canyon'
                ? 1.05
                : trackId === 'aurora'
                  ? 1.03
                  : trackId === 'village'
                    ? 1.02
                    : 1.0;
          const baseCruise = 54 * runnerMult * slopeSpeedBonus;
          let targetSpeed = baseCruise;
          if (onIceRut) {
            targetSpeed *= 1.28;
            sim.iceRutMeters += sim.speed * dt;
            sim.nitroCharge = Math.min(100, sim.nitroCharge + dt * 11);
          }
          if (onFrozenLake) {
            targetSpeed *= 1.08;
          }
          if (inSlipstream) {
            targetSpeed *= 1.2;
            sim.nitroCharge = Math.min(100, sim.nitroCharge + dt * 18);
          }
          if (sim.comboCount >= 5) {
            targetSpeed *= 1.1;
          }
          if (sim.nitroTimer > 0) {
            targetSpeed *= 1.32;
          }
          if (sim.padBoostTimer > 0) {
            targetSpeed *= 1.28;
          }
          if (sim.landingBoostTimer > 0) {
            targetSpeed *= 1.22;
          }
          if (sim.incomingWaveTimer > 0) {
            targetSpeed *= 0.84;
          }
          if (sim.crashStunTimer > 0) {
            targetSpeed *= 0.48;
          }
          const inCrystalTunnel =
            trackId === 'expedition' && sim.z >= 2240 && sim.z <= 2615;
          const effectiveHalfWidth = inCrystalTunnel ? 6.4 : PLAYABLE_HALF_WIDTH;
          if (Math.abs(sim.localX) > effectiveHalfWidth - 1.5) {
            targetSpeed *= 0.78;
          }

          if (targetSpeed > sim.speed) {
            const accelMps2 = sim.nitroTimer > 0 ? 36 : onIceRut || sim.padBoostTimer > 0 ? 28 : 22;
            sim.speed = Math.min(targetSpeed, sim.speed + accelMps2 * dt);
          } else {
            sim.speed = THREE.MathUtils.damp(sim.speed, targetSpeed, 5.2, dt);
          }
          sim.z += sim.speed * dt;

          const speedKmh = Math.round(sim.speed * 3.6);
          if (speedKmh > sim.maxSpeedKmh) sim.maxSpeedKmh = speedKmh;

          const steerAuthority = (onFrozenLake ? 16.2 : onIceRut ? 18.5 : 22.5) * edgeGrip;
          const lateralDrag = onFrozenLake ? 3.8 : onIceRut ? 4.2 : 6.8;
          const targetVx = input.steerAxis * steerAuthority;
          sim.vx = THREE.MathUtils.damp(sim.vx, targetVx, lateralDrag, dt);
          sim.localX += sim.vx * dt;

          const edgeSurfaceY =
            trackElevationY(sim.z, trackWorld.curve) +
            trackWorld.terrainYOffsetAt(sim.z, sim.localX);
          const touchesEdgeSurface = !sim.airborne || sim.y <= edgeSurfaceY + EDGE_CONTACT_HEIGHT;

          if (Math.abs(sim.localX) > effectiveHalfWidth && touchesEdgeSurface) {
            const edgeSide = sim.localX >= 0 ? 1 : -1;
            const impactSpeed = Math.abs(sim.vx);
            sim.localX = edgeSide * effectiveHalfWidth;
            sim.vx = -edgeSide * Math.max(impactSpeed * 0.62, 7.5);

            const collisionZonePhase = computeZoneProgress(
              sim.z,
              trackWorld.trackLength,
              cfg.zoneCutoffs
            ).phase;
            if (collisionZonePhase === 'canyon') {
              sim.canyonTouches += 1;
            }

            if (sim.edgeBumpCooldown <= 0) {
              sim.edgeBumpCooldown = 0.38;
              sim.speed *= impactSpeed > 12 ? 0.86 : 0.93;
              sim.camShake = Math.max(sim.camShake, Math.min(0.34, 0.18 + impactSpeed * 0.01));
              sim.camBounceY = -0.16;
              spawnSprayBurst(
                trackCenterX(sim.z, trackWorld.curve) + sim.localX,
                sim.y,
                sim.z,
                18,
                5.8,
                4.4,
                sim.speed
              );
              soundEngine.playLandingSnow();
              hapticImpact(impactSpeed > 12 ? 'medium' : 'light');
            }
          }

          if (sim.edgeRiskCooldown > 0) {
            sim.edgeRiskCooldown = Math.max(0, sim.edgeRiskCooldown - dt);
          }

          const worldCenter = trackCenterX(sim.z, trackWorld.curve);
          const worldX = worldCenter + sim.localX;
          const groundY =
            trackElevationY(sim.z, trackWorld.curve) +
            Math.pow(Math.abs(sim.localX) / TRACK_HALF_WIDTH, 2.4) * 1.95;

          if (!sim.airborne) {
            for (let i = 0; i < trackWorld.ramps.length; i++) {
              const ramp = trackWorld.ramps[i];
              if (
                Math.abs(sim.z - ramp.z) < ramp.length * 0.45 &&
                Math.abs(worldX - ramp.x) < ramp.width * 0.52
              ) {
                sim.airborne = true;
                sim.airTime = 0;
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.045);
                sim.vy = 12.2 + sim.speed * 0.14;
                sim.flipProgress = 0;
                sim.flipsTarget = 0;
                sim.flipsDoneThisJump = 0;
                soundEngine.playJump();
                hapticImpact('medium');
                setBanner('ПРЫЖОК! ЖМИ ТРЮК');
                setFoxLine(FOX_HOST_LINES.jump, 2.8, 1);
                break;
              }
            }
          }

          if (sim.airborne) {
            sim.airTime += dt;
            sim.vy -= 26.0 * dt;
            sim.y += sim.vy * dt;
            if (sim.flipProgress < sim.flipsTarget) {
              sim.flipProgress = Math.min(sim.flipsTarget, sim.flipProgress + dt * 2.6);
            }
            if (sim.y <= groundY) {
              sim.y = groundY;
              sim.airborne = false;
              sim.vy = 0;
              const landingAirTime = sim.airTime;
              sim.airTime = 0;
              soundEngine.playLandingSnow();
              spawnSprayBurst(worldX, groundY, sim.z, 26, 7.2, 5.2, sim.speed);
              const attemptedFlips = sim.flipsDoneThisJump;
              const completedFlipLanding =
                attemptedFlips > 0 && sim.flipProgress >= sim.flipsTarget - 0.02;
              if (completedFlipLanding) {
                const completedFlips = attemptedFlips;
                const isDouble = completedFlips === 2;
                sim.tricksDone += completedFlips;
                let bonusFrost = 0;
                for (let flipIndex = 1; flipIndex <= completedFlips; flipIndex++) {
                  bumpCombo();
                  const isSecondFlip = flipIndex === 2;
                  bonusFrost += awardFrost((isSecondFlip ? 45 : 25) * sim.comboCount);
                  sim.nitroCharge = Math.min(100, sim.nitroCharge + (isSecondFlip ? 35 : 30));
                  sim.waveCharge = Math.min(100, sim.waveCharge + (isSecondFlip ? 35 : 20));
                }
                if (!replayHighlightCandidate || completedFlips >= replayHighlightCandidate.priority) {
                  replayHighlightCandidate = {
                    priority: completedFlips,
                    label: completedFlips === 2 ? 'Лучший трюк: двойное сальто' : 'Лучший трюк: сальто 360°',
                    startTime: Math.max(0, sim.elapsedTime - landingAirTime - 0.45),
                    endTime: sim.elapsedTime + 1.05,
                  };
                }
                pendingPerfectLanding = true;
                sim.landingBoostTimer = 1.05;
                sim.camShake = 0.16;
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.06);
                soundEngine.playLandingBoost();
                setBanner(`ИДЕАЛЬНОЕ ПРИЗЕМЛЕНИЕ${frostSuffix(bonusFrost, 'dot')}`);
                setFoxLine(isDouble ? FOX_HOST_LINES.doubleTrick : FOX_HOST_LINES.trick, 2.8, 3);
              } else if (attemptedFlips > 0) {
                sim.speed *= 0.82;
                sim.comboCount = 1;
                sim.wasFever = false;
                sim.comboDecayTimer = 0;
                sim.camShake = 0.24;
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.045);
                setBanner('НЕ ДОВЕРНУЛ САЛЬТО · СКОРОСТЬ ПОТЕРЯНА');
                setFoxLine(FOX_HOST_LINES.failedTrick, 3.0, 4);
                hapticImpact('medium');
              }
              sim.flipProgress = 0;
              sim.flipsTarget = 0;
              sim.flipsDoneThisJump = 0;
              sim.camBounceY = -0.35;
              hapticImpact(landingAirTime > 1.05 ? 'heavy' : landingAirTime > 0.55 ? 'medium' : 'light');
            }
          } else {
            sim.y = groundY;
          }

          if (!sim.airborne) {
            const crashCountBeforeObstacleChecks = sim.crashCount;
            for (let i = 0; i < trackWorld.rocks.length; i++) {
              const rock = trackWorld.rocks[i];
              if (rock.hit) continue;
              const dz = Math.abs(sim.z - rock.z);
              const dx = Math.abs(worldX - rock.x);
              if (dz < 1.65 && dx < rock.radius + 0.6) {
                rock.hit = true;
                sim.crashStunTimer = 0.75;
                recordCrash();
                sim.speed *= 0.48;
                sim.nitroTimer = 0;
                sim.comboCount = 1;
                sim.wasFever = false;
                sim.edgeRiskTimer = 0;
                sim.edgeRiskSide = 0;
                sim.camShake = 0.45;
                setBanner('УДАР О ВАЛУН · КОМБО СБРОШЕНО');
                setFoxLine(FOX_HOST_LINES.crash, 3.1, 4);
                soundEngine.playCrash();
                hapticNotify('error');
                break;
              } else if (!rock.nearMissed && sim.z > rock.z + 1.8 && sim.z - rock.z < 5 && dx < rock.radius + 1.6) {
                rock.nearMissed = true;
                recordNearMiss();
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.035);
                bumpCombo();
                const bonus = awardFrost(15 * sim.comboCount);
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 10);
                sim.waveCharge = Math.min(100, sim.waveCharge + 12);
                spawnSprayBurst(worldX, sim.y, sim.z, 12, 5.4, 3.6, sim.speed);
                setBanner(`ВПРИТИРКУ! ×${sim.comboCount}${frostSuffix(bonus, 'paren')}`, 1.0);
                setFoxLine(FOX_HOST_LINES.nearMiss, 2.7, 1);
                soundEngine.playNearMiss();
                soundEngine.playCoin(sim.comboCount);
                hapticImpact('light');
              }
            }

            // Rolling snow boulder collision & near-miss
            for (let i = 0; i < trackWorld.rollingBoulders.length; i++) {
              const b = trackWorld.rollingBoulders[i];
              if (b.hit) continue;
              const dz = Math.abs(sim.z - b.z);
              const dx = Math.abs(worldX - b.x);
              if (dz < 1.8 && dx < b.radius + 0.65) {
                b.hit = true;
                sim.crashStunTimer = 0.72;
                recordCrash();
                sim.speed *= 0.5;
                sim.nitroTimer = 0;
                sim.comboCount = 1;
                sim.wasFever = false;
                sim.edgeRiskTimer = 0;
                sim.edgeRiskSide = 0;
                sim.camShake = 0.45;
                setBanner('НАКРЫЛО ГЛЫБОЙ · КОМБО СБРОШЕНО');
                setFoxLine(FOX_HOST_LINES.crash, 3.1, 4);
                soundEngine.playCrash();
                hapticNotify('error');
                break;
              } else if (!b.nearMissed && sim.z > b.z + 1.8 && sim.z - b.z < 6 && dx < b.radius + 2.0) {
                b.nearMissed = true;
                recordNearMiss();
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.04);
                bumpCombo();
                const bonus = awardFrost(30 * sim.comboCount);
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 16);
                sim.waveCharge = Math.min(100, sim.waveCharge + 22);
                spawnSprayBurst(worldX, sim.y, sim.z, 16, 6.2, 4.2, sim.speed);
                setBanner(`ГЛЫБА ПРОНЕСЛАСЬ МИМО!${frostSuffix(bonus)}`, 1.15);
                setFoxLine(FOX_HOST_LINES.nearMiss, 2.7, 1);
                soundEngine.playNearMiss();
                soundEngine.playCoin(sim.comboCount);
                hapticImpact('medium');
              }
            }

            if (pendingPerfectLanding) {
              if (sim.crashCount === crashCountBeforeObstacleChecks) {
                sim.perfectLandings += 1;
              } else {
                sim.landingBoostTimer = 0;
              }
              pendingPerfectLanding = false;
            }

            const edgeDistance = PLAYABLE_HALF_WIDTH - Math.abs(sim.localX);
            const edgeSide = sim.localX >= 0 ? 1 : -1;
            const inEdgeRisk = edgeDistance < 0.78 && sim.speed > 38;
            if (inEdgeRisk) {
              if (sim.edgeRiskSide !== edgeSide) {
                sim.edgeRiskSide = edgeSide;
                sim.edgeRiskTimer = 0;
              }
              sim.edgeRiskTimer += dt;
            } else if (edgeDistance > 1.35) {
              if (sim.edgeRiskTimer >= 0.24 && sim.edgeRiskCooldown <= 0) {
                sim.edgeRiskCooldown = 4.2;
                recordNearMiss(false);
                sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.03);
                bumpCombo();
                const bonus = awardFrost(12 * sim.comboCount);
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 8);
                setBanner(`ПО САМОМУ КРАЮ! ×${sim.comboCount}${frostSuffix(bonus, 'paren')}`, 1.0);
                soundEngine.playNearMiss();
                hapticImpact('light');
              }
              sim.edgeRiskTimer = 0;
              sim.edgeRiskSide = 0;
            }

            // Turbo Ice Boost Pads
            for (let i = 0; i < trackWorld.boostPads.length; i++) {
              const pad = trackWorld.boostPads[i];
              if (pad.triggeredCooldown > 0) {
                pad.triggeredCooldown -= dt;
                continue;
              }
              if (Math.abs(sim.z - pad.z) < 2.8 && Math.abs(worldX - pad.x) < pad.halfWidth) {
                pad.triggeredCooldown = 3.0;
                sim.padBoostTimer = 1.25;
                sim.speed += 14;
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 28);
                sim.waveCharge = Math.min(100, sim.waveCharge + 20);
                bumpCombo();
                const bonus = awardFrost(25 * sim.comboCount);
                sim.camShake = 0.18;
                setBanner(`ТУРБО-РАЗГОН! ×${sim.comboCount}${frostSuffix(bonus)}`, 1.2);
                soundEngine.playBoostPad();
                hapticImpact('heavy');
              }
            }
          }

          for (let i = 0; i < trackWorld.speedGates.length; i++) {
            const gate = trackWorld.speedGates[i];
            if (gate.passed) continue;
            if (Math.abs(sim.z - gate.z) < 2.2 && Math.abs(worldX - gate.x) < gate.halfWidth) {
              gate.passed = true;
              bumpCombo();
              const bonus = awardFrost(20 * sim.comboCount);
              sim.nitroCharge = Math.min(100, sim.nitroCharge + 22);
              sim.waveCharge = Math.min(100, sim.waveCharge + 18);
              sim.speed += 6.5;
              setBanner(`ВОРОТА СКОРОСТИ ×${sim.comboCount}${frostSuffix(bonus, 'dot')}`, 1.1);
              soundEngine.playGate(sim.comboCount);
              hapticImpact('medium');
            }
          }

          let collectedChanged = false;
          for (let i = 0; i < trackWorld.collectibles.length; i++) {
            const c = trackWorld.collectibles[i];
            if (c.collected) continue;
            if (
              Math.abs(sim.z - c.z) < 2.2 &&
              Math.abs(worldX - c.x) < 1.85 &&
              Math.abs(sim.y + 0.8 - c.y) < 2.4
            ) {
              c.collected = true;
              collectedChanged = true;
              _mat4.compose(_vecA.set(0, -999, 0), _quat.identity(), _scaleZero);
              if (c.kind === 'coin') {
                trackWorld.coinInstanced.setMatrixAt(c.meshIndex, _mat4);
                awardFrost((sim.comboCount >= 5 ? 18 : 12) * sim.comboCount);
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 8);
                soundEngine.playCoin(sim.comboCount);
              } else {
                trackWorld.crystalInstanced.setMatrixAt(c.meshIndex, _mat4);
                if (propsRef.current.isOnlineDuel) {
                  setBanner('КРИСТАЛЛ: ЗАРЯД ВОЛНЫ', 0.95);
                } else {
                  sim.crystalsEarned += 1;
                  setBanner('+1 КРИСТАЛЛ', 0.95);
                }
                sim.nitroCharge = Math.min(100, sim.nitroCharge + 24);
                sim.waveCharge = Math.min(100, sim.waveCharge + 35);
                soundEngine.playCrystal();
              }
              hapticImpact('light');
            }
          }
          if (collectedChanged) {
            trackWorld.coinInstanced.instanceMatrix.needsUpdate = true;
            trackWorld.crystalInstanced.instanceMatrix.needsUpdate = true;
          }

          if (sim.elapsedTime >= sim.nextSampleTime) {
            sim.nextSampleTime += 0.25;
            sim.samples.push({
              t: sim.elapsedTime,
              z: sim.z,
              x: sim.localX,
              roll: sim.roll,
            });
          }

          replayFrames.push({
            t: sim.elapsedTime,
            z: sim.z,
            x: sim.localX,
            y: sim.y,
            roll: sim.roll,
            flip: sim.flipProgress,
            speed: sim.speed,
            nitro: sim.nitroTimer > 0 || sim.landingBoostTimer > 0 || sim.padBoostTimer > 0,
          });

          const slopeAhead = trackElevationY(sim.z + 2, trackWorld.curve);
          const slopeBehind = trackElevationY(sim.z - 2, trackWorld.curve);
          const terrainPitch = Math.atan2(slopeBehind - slopeAhead, 4);
          const airPitch = sim.airborne ? -sim.vy * 0.025 : 0;

          sim.roll = THREE.MathUtils.damp(sim.roll, -sim.vx * 0.03, 10, dt);
          sledRig.root.position.set(worldX, sim.y + 0.02, sim.z);
          sledRig.root.rotation.set(terrainPitch + airPitch, 0, sim.roll);

          sledRig.riderGroup.rotation.z = THREE.MathUtils.damp(
            sledRig.riderGroup.rotation.z,
            -sim.vx * 0.024,
            10,
            dt
          );

          const flipAngle = sim.flipProgress * Math.PI * 2;
          sledRig.bodyGroup.rotation.set(flipAngle, 0, 0);

          const heightAboveGround = Math.max(0, sim.y - groundY);
          sledRig.shadowPlane.visible = heightAboveGround < 3.5;
          (sledRig.shadowPlane.material as THREE.MeshBasicMaterial).opacity = Math.max(
            0,
            0.6 - heightAboveGround * 0.16
          );

          if (!sim.airborne) {
            trailHistory.unshift({
              lx: worldX - 0.48,
              rx: worldX + 0.48,
              y: sim.y,
              z: sim.z - 1.1,
            });
            if (trailHistory.length > trailNodes) trailHistory.pop();
            updateTrailMesh(leftTrail, true);
            updateTrailMesh(rightTrail, false);
          }

          const speedNorm = THREE.MathUtils.clamp(sim.speed / 68, 0, 1);
          sledRig.scarfSegments.forEach((seg, idx) => {
            seg.position.x = Math.sin(elapsedGlobal * (12 + speedNorm * 14) + idx * 0.9) * (0.06 + idx * 0.05);
          });
          const boostHot = sim.nitroTimer > 0 || sim.landingBoostTimer > 0 || sim.padBoostTimer > 0;
          const heroSledActive = heroSledObject?.visible === true;
          const heroBoostScale = heroSledActive ? 0.78 : 1;
          const heroFlameScale = heroSledActive ? 0.82 : 1;
          sledRig.boosterGlows.forEach((g) => {
            const mat = g.material as THREE.MeshStandardMaterial;
            mat.emissiveIntensity = boostHot ? (heroSledActive ? 2.35 : 3.5) : 0.45 + speedNorm * 0.7;
            g.scale.setScalar((boostHot ? (heroSledActive ? 1.35 : 1.7) : 1.0) * heroBoostScale);
          });
          sledRig.boosterFlames.forEach((f, idx) => {
            const fMat = f.material as THREE.MeshBasicMaterial;
            if (boostHot) {
              fMat.opacity = 0.72 + Math.sin(elapsedGlobal * 42 + idx) * 0.18;
              const flamePulse = 0.9 + Math.sin(elapsedGlobal * 50) * 0.25;
              f.scale.set(heroFlameScale, heroFlameScale, heroFlameScale * flamePulse);
            } else {
              fMat.opacity = THREE.MathUtils.damp(fMat.opacity, 0, 14, dt);
            }
          });

          // Ice-rut sparks & fever sparks
          for (let i = 0; i < sparkCount; i++) {
            sparkLife[i] -= dt * 3.5;
            if (sparkLife[i] <= 0 && (onIceRut || sim.comboCount >= 5) && sim.speed > 45) {
              sparkLife[i] = 0.35 + Math.random() * 0.3;
              const side = i % 2 === 0 ? -0.45 : 0.45;
              sparkPos[i * 3] = worldX + side;
              sparkPos[i * 3 + 1] = sim.y + 0.14;
              sparkPos[i * 3 + 2] = sim.z - 0.8;
              sparkVel[i * 3] = (Math.random() - 0.5) * 4.5;
              sparkVel[i * 3 + 1] = 2.2 + Math.random() * 3.2;
              sparkVel[i * 3 + 2] = -sim.speed * 0.3;
            } else if (sparkLife[i] > 0) {
              sparkPos[i * 3] += sparkVel[i * 3] * dt;
              sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt;
              sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt;
              sparkVel[i * 3 + 1] -= 11 * dt;
            } else {
              sparkPos[i * 3 + 1] = -9999;
            }
          }
          sparkGeo.attributes.position.needsUpdate = true;

          // Speed wind streaks scale in before nitro so fast plateau sections still feel fast.
          const speedCue = THREE.MathUtils.clamp((speedKmh - 72) / 110, 0, 1);
          const showStreaks = boostHot || inSlipstream || onIceRut || sim.comboCount >= 5 || speedCue > 0;
          const cruiseStreakOpacity = Math.max(inSlipstream || onIceRut ? 0.24 : 0, 0.06 + speedCue * 0.18);
          streakMat.opacity = THREE.MathUtils.damp(
            streakMat.opacity,
            showStreaks ? (boostHot ? 0.74 : sim.comboCount >= 5 ? 0.58 : cruiseStreakOpacity) : 0,
            8,
            dt
          );
          for (let i = 0; i < activeStreakCount; i++) {
            streakOffsets[i * 3 + 2] -= dt * (sim.speed * 1.45);
            if (streakOffsets[i * 3 + 2] < -4) {
              streakOffsets[i * 3 + 2] = 22 + Math.random() * 10;
            }
            const sx = camera.position.x + streakOffsets[i * 3];
            const sy = camera.position.y - 1.5 + streakOffsets[i * 3 + 1];
            const sz = camera.position.z + streakOffsets[i * 3 + 2];
            const len = 1.6 + speedNorm * 2.5 + (boostHot ? 0.9 : 0);
            const b = i * 6;
            streakPos[b] = sx;
            streakPos[b + 1] = sy;
            streakPos[b + 2] = sz;
            streakPos[b + 3] = sx;
            streakPos[b + 4] = sy;
            streakPos[b + 5] = sz - len;
          }
          streakGeo.attributes.position.needsUpdate = true;

          // Snow spray behind sled
          sprayMat.size = 0.17 + speedNorm * 0.075 + (boostHot ? 0.045 : 0);
          sprayMat.opacity = 0.17 + speedNorm * 0.065 + (boostHot ? 0.045 : 0);
          for (let i = 0; i < sprayCount; i++) {
            sprayLife[i] -= dt * 2.4;
            if (sprayLife[i] <= 0 && !sim.airborne && sim.speed > 8) {
              sprayLife[i] = 0.46 + Math.random() * 0.42;
              const sideSign = i % 2 === 0 ? -1 : 1;
              sprayPos[i * 3] = worldX + sideSign * (0.88 + Math.random() * 0.42);
              sprayPos[i * 3 + 1] = sim.y + 0.11;
              sprayPos[i * 3 + 2] = sim.z - 0.72;
              sprayVel[i * 3] = sideSign * (2.5 + speedNorm * 1.7 + Math.random() * 1.2) - sim.vx * 0.22;
              sprayVel[i * 3 + 1] = 1.35 + speedNorm * 1.05 + Math.random() * (2.1 + speedNorm * 1.0);
              sprayVel[i * 3 + 2] = -sim.speed * (boostHot ? 0.24 : 0.18);
            } else if (sprayLife[i] > 0) {
              sprayPos[i * 3] += sprayVel[i * 3] * dt;
              sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
              sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
              sprayVel[i * 3 + 1] -= 8.5 * dt;
              if (sprayPos[i * 3 + 2] < sim.z - 2.7) sprayLife[i] = 0;
            } else {
              sprayPos[i * 3 + 1] = -9999;
            }
          }
          sprayGeo.attributes.position.needsUpdate = true;

          soundEngine.updateCarve(
            speedNorm,
            Math.abs(input.steerAxis),
            onIceRut,
            sim.airborne,
            true
          );

          if (sim.bannerTimer > 0) {
            sim.bannerTimer -= dt;
            if (sim.bannerTimer <= 0) sim.bannerEvent = null;
          }
          if (sim.foxLineTimer > 0) {
            sim.foxLineTimer -= dt;
            if (sim.foxLineTimer <= 0) {
              sim.foxLine = null;
              sim.foxLinePriority = 0;
            }
          }

          if (propsRef.current.isOnlineDuel) {
            sim.netTelemetryTimer += dt;
            if (sim.netTelemetryTimer >= 0.05) {
              sim.netTelemetryTimer = 0;
              propsRef.current.onSendTelemetry?.({
                z: Number(sim.z.toFixed(2)),
                x: Number(sim.localX.toFixed(2)),
                y: Number(sim.y.toFixed(2)),
                vx: Number(sim.vx.toFixed(2)),
                roll: Number(sim.roll.toFixed(3)),
                flipProgress: Number(sim.flipProgress.toFixed(2)),
                nitroActive: boostHot,
                speedKmh,
              });
            }
          }

          const totalRacers = 1 + (onlineRivalRigs.length > 0 ? onlineRivalRigs.length : ghostRigs.length);
          sim.hudTimer += dt;
          if (sim.hudTimer >= 0.05) {
            sim.hudTimer = 0;
            const positionLabels = getTrackPositionLabels(trackId, sim.z, sim.currentZonePhase);
            propsRef.current.onTelemetry({
              speedKmh,
              distance: Math.min(trackWorld.trackLength, Math.round(sim.z)),
              totalDistance: trackWorld.trackLength,
              elapsedTime: sim.elapsedTime,
              nitroCharge: Math.round(sim.nitroCharge),
              nitroActive: boostHot,
              nitroActivations: sim.nitroActivations,
              iceRutMeters: Math.round(sim.iceRutMeters),
              onIceRut,
              inSlipstream,
              slipstreamTargetName: slipTarget,
              airborne: sim.airborne,
              flipsDoneThisJump: sim.flipsDoneThisJump,
              tricksDone: sim.tricksDone,
              overtakes: sim.overtakes,
              frostEarned: sim.frostEarned,
              crystalsEarned: sim.crystalsEarned,
              comboCount: sim.comboCount,
              feverMode: sim.comboCount >= 5,
              waveCharge: Math.round(sim.waveCharge),
              isOnlineDuel: propsRef.current.isOnlineDuel,
              incomingWaveFlash: Math.max(
                sim.incomingWaveTimer > 0 ? Math.min(1, sim.incomingWaveTimer) : 0,
                sim.incomingWaveWarningTimer > 0 ? sim.incomingWaveWarningTimer * 0.55 : 0
              ),
              countdown: Math.max(0, Math.ceil(sim.countdownTimer)),
              bannerEvent: sim.bannerEvent,
              foxLine: sim.foxLine,
              rankPosition: 1 + aheadCount,
              totalRacers,
              gapMeters: Math.round(
                nearestAheadDz < Infinity
                  ? -nearestAheadDz
                  : nearestBehindDz < Infinity
                    ? nearestBehindDz
                    : 0
              ),
              playerX: sim.localX,
              zonePhase: sim.currentZonePhase,
              zoneLabel: positionLabels.label,
              zoneShortLabel: positionLabels.shortLabel,
            });
          }

          if (sim.z >= trackWorld.trackLength && !sim.finished) {
            sim.finished = true;
            spawnSprayBurst(worldX, sim.y + 0.5, sim.z + 1.5, 42, 9.5, 7.8, sim.speed * 0.4);
            soundEngine.updateCarve(0, 0, false, false, false);
            soundEngine.playFinish();
            hapticNotify('success');
            setFoxLine(FOX_HOST_LINES.finish, 4.0, 5);
            const finishFoxLine = sim.foxLine;

            sim.samples.push({
              t: sim.elapsedTime,
              z: trackWorld.trackLength,
              x: sim.localX,
              roll: sim.roll,
            });

            const finishTime = Number(sim.elapsedTime.toFixed(2));
            const rankPosition = 1 + aheadCount;
            const rankRewards = [120, 75, 45, 25, 15];
            const starsPassBonus = propsRef.current.starsPassActive ? 1.5 : 1;
            const frostBase = propsRef.current.isOnlineDuel
              ? 0
              : Math.round(
                  (sim.frostEarned + (rankRewards[rankPosition - 1] ?? 20)) *
                    cfg.frostMultiplier *
                    starsPassBonus
                );
            const squadMult = Math.min(5, propsRef.current.squadCount) * 0.1;
            const frostSquadBonus = Math.round(frostBase * squadMult);

            const beatChallenged = ghostRigs.find(
              (g) => g.ghost.isChallengedFriend && finishTime < g.ghost.finishTime
            );

            const recordedGhost: GhostRun = {
              id: `run_${Date.now()}`,
              racerName: propsRef.current.playerName,
              handle: propsRef.current.playerHandle,
              skinId: propsRef.current.skinId,
              finishTime,
              seed: propsRef.current.trackSeed,
              trackId,
              samples: [...sim.samples],
            };

            let highlight: RunHighlight | undefined;
            if (replayHighlightCandidate) {
              const endTime = Math.min(replayHighlightCandidate.endTime, sim.elapsedTime);
              const frames = replayFrames.filter(
                (frame) => frame.t >= replayHighlightCandidate!.startTime && frame.t <= endTime
              );
              if (frames.length >= 8 && endTime > replayHighlightCandidate.startTime + 0.8) {
                highlight = {
                  label: replayHighlightCandidate.label,
                  startTime: replayHighlightCandidate.startTime,
                  endTime,
                  frames,
                };
              }
            }

            propsRef.current.onFinish({
              trackId,
              finishTime,
              isNewBest:
                propsRef.current.previousBest === null || finishTime < propsRef.current.previousBest,
              previousBest: propsRef.current.previousBest,
              rankPosition,
              totalRacers,
              frostBase,
              frostSquadBonus,
              frostTotal: frostBase + frostSquadBonus,
              crystalsEarned: sim.crystalsEarned,
              iceRutMeters: Math.round(sim.iceRutMeters),
              tricksDone: sim.tricksDone,
              overtakes: sim.overtakes,
              ghostSlipstreamOvertakes: sim.ghostSlipstreamOvertakes,
              crashCount: sim.crashCount,
              nearMissCount: sim.nearMissCount,
              canyonTouches: sim.canyonTouches,
              bestNearMissStreak: sim.bestNearMissStreak,
              perfectLandings: sim.perfectLandings,
              maxSpeedKmh: sim.maxSpeedKmh,
              peakCombo: sim.peakCombo,
              beatFriendName: beatChallenged ? beatChallenged.ghost.racerName : null,
              isOnlineDuel: propsRef.current.isOnlineDuel,
              recordedGhost,
              highlight,
              foxFinishLine: finishFoxLine,
            });
          }
        } else if (!sim.finished) {
          const cx = trackCenterX(0, trackWorld.curve);
          const cy = trackElevationY(0, trackWorld.curve);
          sledRig.root.position.set(cx, cy + 0.02, 0);
          sledRig.root.rotation.set(cfg.slope, 0, 0);

          ghostRigs.forEach((g, idx) => {
            g.rig.root.position.set(cx + (idx - 1) * 2.4, cy + 0.04, 1.5 + idx * 0.8);
            g.rig.root.rotation.set(cfg.slope, 0, 0);
            g.rig.labelSprite.visible = false;
          });
          onlineRivalRigs.forEach((r, idx) => {
            const sx = (idx % 2 === 0 ? 1 : -1) * 2.2;
            r.rig.rig.root.position.set(cx + sx, cy + 0.04, 1.2);
            r.rig.rig.root.rotation.set(cfg.slope, 0, 0);
          });

          const totalRacers = 1 + (onlineRivalRigs.length > 0 ? onlineRivalRigs.length : ghostRigs.length);
          propsRef.current.onTelemetry({
            speedKmh: 0,
            distance: 0,
            totalDistance: trackWorld.trackLength,
            elapsedTime: 0,
            nitroCharge: 45,
            nitroActive: false,
            nitroActivations: 0,
            iceRutMeters: 0,
            onIceRut: false,
            inSlipstream: false,
            slipstreamTargetName: null,
            airborne: false,
            flipsDoneThisJump: 0,
            tricksDone: 0,
            overtakes: 0,
            frostEarned: 0,
            crystalsEarned: 0,
            comboCount: 1,
            feverMode: false,
            waveCharge: 35,
            isOnlineDuel: propsRef.current.isOnlineDuel,
            incomingWaveFlash: 0,
            countdown: Math.max(0, Math.ceil(sim.countdownTimer)),
            bannerEvent: null,
            foxLine: sim.foxLine,
            rankPosition: 1,
            totalRacers,
            gapMeters: 0,
            playerX: 0,
            zonePhase: 'plateau',
            zoneLabel: getZoneLabel(trackId, 'plateau'),
            zoneShortLabel: getZoneShortLabel(trackId, 'plateau'),
          });
        }
        if (sim.finished) raceStepAccumulator = 0;
      }

      if (curPhase === 'racing' && !gameplayPaused && !sim.finished) {
        const renderDt = Math.min(rawDelta, 0.05);
        const renderAlpha = THREE.MathUtils.clamp(raceStepAccumulator / FIXED_RACE_STEP, 0, 1);
        const renderZ = THREE.MathUtils.lerp(previousRenderPose.z, sim.z, renderAlpha);
        const renderLocalX = THREE.MathUtils.lerp(previousRenderPose.localX, sim.localX, renderAlpha);
        const renderY = THREE.MathUtils.lerp(previousRenderPose.y, sim.y, renderAlpha);
        const renderVx = THREE.MathUtils.lerp(previousRenderPose.vx, sim.vx, renderAlpha);
        const renderVy = THREE.MathUtils.lerp(previousRenderPose.vy, sim.vy, renderAlpha);
        const renderSpeed = THREE.MathUtils.lerp(previousRenderPose.speed, sim.speed, renderAlpha);
        const renderRoll = THREE.MathUtils.lerp(previousRenderPose.roll, sim.roll, renderAlpha);
        const renderFlip = THREE.MathUtils.lerp(previousRenderPose.flipProgress, sim.flipProgress, renderAlpha);
        const renderWorldX = trackCenterX(renderZ, trackWorld.curve) + renderLocalX;
        const renderGroundY =
          trackElevationY(renderZ, trackWorld.curve) +
          Math.pow(Math.abs(renderLocalX) / TRACK_HALF_WIDTH, 2.4) * 1.95;
        const renderAirLift = THREE.MathUtils.clamp(renderY - renderGroundY, 0, 4);
        const renderSpeedNorm = THREE.MathUtils.clamp(renderSpeed / 68, 0, 1);
        const boostHot = sim.nitroTimer > 0 || sim.landingBoostTimer > 0 || sim.padBoostTimer > 0;

        const slopeAhead = trackElevationY(renderZ + 2, trackWorld.curve);
        const slopeBehind = trackElevationY(renderZ - 2, trackWorld.curve);
        const terrainPitch = Math.atan2(slopeBehind - slopeAhead, 4);
        const airPitch = sim.airborne ? -renderVy * 0.025 : 0;
        const velocityYaw = THREE.MathUtils.clamp(
          Math.atan2(renderVx, Math.max(12, renderSpeed)),
          -0.32,
          0.32
        );
        sim.visualYaw = THREE.MathUtils.damp(sim.visualYaw, velocityYaw, 10, renderDt);
        sledRig.root.position.set(renderWorldX, renderY + 0.02, renderZ);
        sledRig.root.rotation.set(terrainPitch + airPitch, sim.visualYaw, renderRoll);
        sledRig.bodyGroup.rotation.set(renderFlip * Math.PI * 2, 0, 0);

        const countdownMix = THREE.MathUtils.clamp(sim.countdownTimer / RACE_COUNTDOWN_SECONDS, 0, 1);
        const targetFov =
          66 +
          renderSpeedNorm * 7 +
          (boostHot ? 12 : 0) +
          (sim.wasInSlipstream ? 3 : 0) +
          (sim.comboCount >= 5 ? 3 : 0) -
          countdownMix * 6;
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 8, renderDt);
        camera.updateProjectionMatrix();

        const camBack = 6.25 - renderSpeedNorm * 1.1 - (boostHot ? 0.32 : 0) + countdownMix * 2.0;
        const camUp = 3.0 - renderSpeedNorm * 0.75 - (boostHot ? 0.16 : 0) + sim.camBounceY + countdownMix * 0.9;
        const speedVibration = sim.airborne ? 0 : renderSpeedNorm * renderSpeedNorm * (boostHot ? 0.075 : 0.055);
        const shakeAmp = sim.camShake + speedVibration;
        const shakeX = shakeAmp > 0.01 ? (Math.random() - 0.5) * shakeAmp : 0;
        const shakeY = shakeAmp > 0.01 ? (Math.random() - 0.5) * shakeAmp : 0;
        const desiredCamPos = _vecA.set(
          renderWorldX + countdownMix * 0.55 + shakeX,
          renderY + camUp + renderAirLift * 0.42 + shakeY,
          renderZ - camBack
        );
        camera.position.lerp(desiredCamPos, 1 - Math.exp(-10 * renderDt));

        const aheadY = trackElevationY(renderZ + 20, trackWorld.curve);
        const lookTarget = _vecB.set(
          trackCenterX(renderZ + 20, trackWorld.curve) * 0.08 + renderWorldX * 0.92,
          aheadY + 1.45 + renderAirLift * 0.78,
          renderZ + 20
        );
        camera.lookAt(lookTarget);
        sim.camBankRoll = THREE.MathUtils.damp(sim.camBankRoll, -renderVx * 0.0055, 8, renderDt);
        camera.rotateZ(sim.camBankRoll);

        sunLight.position.set(renderWorldX + 35, renderY + 48, renderZ + 35);
        sunLight.target.position.set(renderWorldX, renderY, renderZ + 14);
        sunLight.target.updateMatrixWorld();

        headLight.position.set(renderWorldX, renderY + 0.8, renderZ + 1.4);
        headLight.target.position.set(renderWorldX, aheadY - 0.5, renderZ + 24);
        headLight.target.updateMatrixWorld();
      }
      }

      syncMasterLine();
      skyDome.mesh.position.copy(camera.position);

      for (let i = 0; i < activeSnowfallCount; i++) {
        pOffsets[i * 3 + 1] -= dt * 3.8;
        if (pOffsets[i * 3 + 1] < -2) pOffsets[i * 3 + 1] = 15;
        pPositions[i * 3] = camera.position.x + pOffsets[i * 3];
        pPositions[i * 3 + 1] = camera.position.y - 3 + pOffsets[i * 3 + 1];
        pPositions[i * 3 + 2] = camera.position.z + pOffsets[i * 3 + 2];
      }
      pGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      soundEngine.updateCarve(0, 0, false, false, false);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);

      skyDome.dispose();
      heroSledLoadCancelled = true;
      if (heroSledObject) {
        heroSledObject.parent?.remove(heroSledObject);
      }
      disposeHeroSledAsset?.();
      heroRiderLoadCancelled = true;
      if (heroRiderObject) {
        heroRiderObject.parent?.remove(heroRiderObject);
      }
      disposeHeroRiderAsset?.();
      heroRiderMixer = null;
      spectatorsLoadCancelled = true;
      spectatorObjects.forEach((spectator) => scene.remove(spectator));
      disposeSpectatorsAsset?.();
      spectatorMixers.length = 0;
      snowFoxLoadCancelled = true;
      if (snowFoxTimeoutId !== null) {
        window.clearTimeout(snowFoxTimeoutId);
      }
      if (snowFoxObject) {
        scene.remove(snowFoxObject);
      }
      disposeSnowFoxAsset?.();
      snowFoxMixer = null;
      sledRig.dispose();
      ghostRigs.forEach((g) => g.rig.dispose());
      onlineRivalRigs.forEach((r) => r.rig.dispose());
      disposeMasterLine();
      heroPineLoadCancelled = true;
      heroPineInstancedMeshes.forEach((mesh) => scene.remove(mesh));
      disposeHeroPineAsset?.();
      finishArchLoadCancelled = true;
      if (finishArchMesh) scene.remove(finishArchMesh);
      disposeFinishArchAsset?.();
      scene.remove(villageRestoration.group);
      villageRestoration.dispose();
      scenicDecorLoadCancelled = true;
      if (scenicShaderCompileTimeout !== null) window.clearTimeout(scenicShaderCompileTimeout);
      scenicDecorTimeouts.forEach((timeoutId) => window.clearTimeout(timeoutId));
      scenicDecorEntries.forEach((entry) => {
        scene.remove(entry.mesh);
        entry.dispose();
      });
      trackWorld.dispose();
      leftTrail.geo.dispose();
      leftTrail.mat.dispose();
      rightTrail.geo.dispose();
      rightTrail.mat.dispose();
      streakGeo.dispose();
      streakMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      sprayGeo.dispose();
      sprayMat.dispose();
      snowSpriteTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (canvasEl.parentNode === mount) {
        mount.removeChild(canvasEl);
      }
    };
  }, [trackSeed, trackId, restorationKey]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden touch-none cursor-grab active:cursor-grabbing"
      aria-label="3D трасса спуска на санях"
    >
      {webglFailed && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950 p-6 text-center">
          <div className="max-w-xs rounded-2xl border border-sky-300/25 bg-slate-900/95 p-5 shadow-2xl">
            <div className="font-display text-lg font-extrabold text-white">3D недоступен на этом устройстве</div>
            <p className="mt-2 text-sm leading-snug text-slate-300">
              Telegram или система не дали включить WebGL. Обнови приложение, закрой лишние вкладки и попробуй ещё раз.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export const SledViewport = React.memo(SledViewportComponent);
