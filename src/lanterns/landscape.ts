import type { RaceMode } from './feel';
import { village } from './chapter';
import * as THREE from 'three';
import { createRng } from '../data/gameData';
import { GLB_ASSET_PATHS, loadNormalizedGlbScene } from '../engine/glbAssets';
import {
  createSnowAlbedoTexture,

  createTimberAlbedoTexture,
  createSnowParticleTexture,
} from '../engine/proceduralTextures';
import {
  altitude, blueIce,
  bankAt,
  banks,
  bypass,
  center,
  FINISH,
  FORK,
  forkWidth,
  ground,
  guide,
  HALF,
  jumps,
  lights,
  mix,
  rampHalfWidth,
  roadX,
  roadY,
  windowAt,
} from './course';

type Asset = keyof typeof GLB_ASSET_PATHS;
type Position = [number, number, number];

function ribbon(
  start: number,
  end: number,
  spacing: number,
  columns: number,
  position: (z: number, t: number) => Position,
  tint: (z: number, t: number) => THREE.Color,
) {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const count = Math.ceil((end - start) / spacing);
  for (let row = 0; row <= count; row++) {
    const z = mix(start, end, row / count);
    for (let col = 0; col <= columns; col++) {
      const t = col / columns;
      const color = tint(z, t);
      positions.push(...position(z, t));
      colors.push(color.r, color.g, color.b);
      uvs.push(2 * t, z / 14);
      if (row && col) {
        const i = row * (columns + 1) + col;
        indices.push(i - columns - 2, i - 1, i, i - columns - 2, i, i - columns - 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const shapes = {
  timber: () => new THREE.BoxGeometry(),
  fir: () => new THREE.ConeGeometry(1, 1, 7),
  rock: () => new THREE.DodecahedronGeometry(1, 0),
  glow: () => new THREE.IcosahedronGeometry(1, 0),
};

type Prop = { matrix: THREE.Matrix4; tint: THREE.Color };
type Shape = keyof typeof shapes;
const chunkLength = 180;

export async function landscape(scene: THREE.Scene, settings: RaceMode) {
  const { home, experiment, guided: guidedSprint, winter, glide } = settings;
  const town = village(home);
  const rng = createRng(485);
  const chunks = new Map<number, THREE.Group>();
  const instances = new Map<Shape | Asset, Map<number, Prop[]>>();
  function chunk(id: number) {
    if (!chunks.has(id)) {
      const group = new THREE.Group();
      chunks.set(id, group);
      scene.add(group);
    }
    return chunks.get(id)!;
  }

  function prop(
    key: Shape | Asset,
    position: Position,
    scale: Position,
    tint = 0xffffff,
    yaw = 0,
    pitch = 0,
    roll = 0,
  ) {
    // The short outing never reaches the distant town or the full descent's start.
    if (glide && !home && (position[2] < 1260 || position[2] > 2880)) return;
    const id = Math.floor(position[2] / chunkLength);
    if (!instances.has(key)) instances.set(key, new Map());
    const byChunk = instances.get(key)!;
    if (!byChunk.has(id)) byChunk.set(id, []);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      rotation,
      new THREE.Vector3(...scale),
    );
    byChunk.get(id)!.push({ matrix, tint: new THREE.Color(tint) });
  }

  const facing = (z: number) => Math.atan2(center(z + 1) - center(z - 1), 2);
  function model(key: Asset, x: number, z: number, height: number, yaw = 0, y = altitude(z) + 1.3) {
    prop(key, [center(z) + x, y, z], [height, height, height], 0xffffff, yaw);
  }

  const lampSpots: Position[] = [];
  const snow = createSnowAlbedoTexture(4, glide);
  snow.repeat.set(1, 1);
  const snowMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: snow, side: THREE.DoubleSide });
  const racingLine = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: glide ? 0.18 : winter ? 0.28 : experiment ? 0.84 : 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ice = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const plain = (hex: number) => () => new THREE.Color(hex);
  function addStrip(geometry: THREE.BufferGeometry, material: THREE.Material, z: number) {
    chunk(Math.floor(z / chunkLength)).add(new THREE.Mesh(geometry, material));
  }

  const woodland = (z: number) => winter && z >= 1400 && z < 2530;
  for (let a = -chunkLength; a < FINISH + 270; a += chunkLength) {
    const b = a + chunkLength;
    const left = (z: number) => -HALF + 10 * forkWidth(z);
    const track = (z: number, t: number) => mix(left(z), HALF, t);
    addStrip(
      ribbon(
        a,
        b,
        2,
        24,
        (z, t) => {
          const x = track(z, t);
          return [roadX(z, x, false), ground(z, x), z];
        },
        (z, t) => {
          const x = track(z, t);
          const shadows = (woodland(z) ? 0.75 : windowAt(z, 360, 1330, 110)) * Math.max(0, Math.sin(z * 0.23 + 0.38 * x)) ** 4;
          const color = new THREE.Color(0xfffaff).lerp(
            new THREE.Color(0x8fb9db),
            0.55 * shadows + 0.42 * (Math.abs(x) / 11) ** 2,
          );
          const seam = Math.pow(Math.abs(Math.cos(x*0.66 + 0.13*Math.sin(z*0.26) + z*0.045)),14);
          color.lerp(new THREE.Color(0x429dc1),blueIce(z)*(0.93-0.18*seam));
          if (woodland(z)) {
            if (glide && z < 2260) {
              // Fade cold branch shadows across the bank, leaving the racing line readable.
              const canopy = Math.sin(z * 0.39 + x * 0.53) + 0.6 * Math.sin(z * 0.86 - x * 0.7);
              color.lerp(new THREE.Color(0x5e88b8), Math.max(0, canopy) * Math.abs(x) * 0.023);
            }
            const dz = z - 1480 - 42 * Math.round((z - 1480) / 42);
            color.lerp(new THREE.Color(0xffae56), 0.86 * Math.exp(-((Math.abs(x)-11)**2 + dz*dz)/26));
          }
          // Warm pools spilling from the village lamps onto the bank.
          if (z > 2660 && z < 3990) {
            const dz = z - 2680 - 37 * Math.round((z - 2680) / 37);
            const distance = (Math.abs(x) - 12) ** 2 + dz * dz;
            color.lerp(new THREE.Color(0xffbf74), 0.9 * Math.exp(-distance / 36));
          }
          return color;
        },
      ),
      snowMat,
      a,
    );

    for (const side of [-1, 1]) {
      // At the split leave a real ravine between the snow shelf and the elevated deck.
      const shelf = ribbon(
        a,
        b,
        2,
        10,
        (z, t) => {
          const canyon = windowAt(z, 1290, 2670, 170);
          const edge = side < 0 ? left(z) : HALF;
          const gap = side < 0 ? forkWidth(z) : 0;
          const width = mix(108, 19, canyon);
          const rise =
            canyon *
              (18 + 9 * Math.sin(z * 0.028 + side)) *
              (side > 0 ? 1 - windowAt(z, 1480, 1660, 40) : 1) +
            (1 - canyon) * (7 + 7 * Math.cos(z * 0.019 + side * 3));
          if (woodland(z)) {
            const distance = 55 * t;
            const drift = (1.3 + Math.sin(z * 0.28 + side)) * Math.sin(t * 11);
            return [roadX(z, edge, false) + side * distance, ground(z,edge) + drift + t*t*9 - 60*gap*Math.sqrt(t), z];
          }
          const profile = rise * (1 - Math.exp(-t * 3)) + Math.sin(z * 1.753 + t * 67) * 4 * t;
          const vista = side < 0 ? windowAt(z, 100, 550, 95) + windowAt(z, 1480, 2490, 130) :
            windowAt(z, 235, 410, 75);
          return [
            roadX(z, edge, false) + side * width * t,
            ground(z, edge) + profile * (1 - gap) - 65 * Math.sqrt(t) * (vista + gap) - t ** 3 * 20,
            z,
          ];
        },
        (z, t) => {
          const cliff = woodland(z) ? 0.1 : windowAt(z, 1290, 2670, 150);
          return new THREE.Color(0xe4f4ff).lerp(
            new THREE.Color(0x355179),
            Math.min(1, cliff * Math.min(t * 5, 1) + 0.09 * (1 + Math.sin(z * 1.4 + t * 26))),
          );
        },
      );
      addStrip(shelf, ice, a);
    }
    for (const side of [-1, 1]) {
      addStrip(
        ribbon(
          a,
          b,
          1.5,
          1,
          (z, t) => {
            const x = mix(left(z), HALF, 0.5) + side * (0.67 + 0.09 * t) + 1.8 * Math.sin(z / 61);
            return [roadX(z, x, false), ground(z, x) + 0.025, z];
          },
          plain(0xbdd7eb),
        ),
        ice,
        a,
      );
    }
  }

  for (const [a, b] of [
    [0, FORK.lip],
    [FORK.merge, FINISH],
  ]) {
    for (let z = a; z < b; z += 90) {
      const end = Math.min(z + 90, b);
      addStrip(
        ribbon(
          z,
          end,
          1,
          6,
          (s, t) => {
            const x = guide(s) + (t - 0.5) * (bankAt(s) ? 2 : 1.25);
            return [roadX(s, x, false), ground(s, x) + 0.058, s];
          },
          (s, t) => {
            if (experiment && s >= 1480 && s < FORK.lip)
              return new THREE.Color(t === 0 || t === 1 ? 0xb44208 : 0xffb019);
            const main = bankAt(s) || (s >= 1720 && s < FORK.lip) ? 0xffad43 : 0x72a7d6;
            return new THREE.Color(main).lerp(new THREE.Color(0xffffff), t === 0 || t === 1 ? 0.01 : 0.32);
          },
        ),
        racingLine,
        z,
      );
    }
  }

  // Cool blue marks continue onto the lower shelf beside the gold takeoff.
  for (let a = 1720; a < FORK.merge; a += 90) {
    addStrip(
      ribbon(
        a,
        Math.min(a + 90, FORK.merge),
        1,
        4,
        (s, t) => {
          const x = 4.7 * windowAt(s, 1720, FORK.merge, 82) + (t - 0.5) * 2;
          return [roadX(s, x, false), ground(s, x) + 0.057, s];
        },
        (_, t) => new THREE.Color(t === 0 || t === 1 ? 0x15a2da : experiment ? 0x0085ce : 0x80dfeb),
      ),
      racingLine,
      a,
    );
  }

  const deckMaterial = new THREE.MeshLambertMaterial({
    map: createTimberAlbedoTexture(4),
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  deckMaterial.color.setRGB(4.1, 4.2, 4.6);
  for (const z of jumps) {
    const x = guide(z);
    addStrip(
      ribbon(
        z - 24,
        z,
        1,
        18,
        (s, t) => {
          const offset = x + (t - 0.5) * 2 * (rampHalfWidth + 1);
          return [center(s) + offset, roadY(s, offset, false) + 0.07, s];
        },
        (s, t) => new THREE.Color(t < 0.12 || t > 0.88 ? 0xb03727 :
          Math.round(s)%2 ? 0xdba16a : 0xffd697),
      ),
      deckMaterial,
      z,
    );
    for (const side of [-1, 1]) {
      for (const offset of [4, 10, 16]) {
        const s = z - offset;
        const y = roadY(s, x, false);
        prop(
          'timber',
          [center(s) + x + side * 1.18, y + 0.12, s],
          [2.9, 0.06, 0.54],
          0xffedab,
          side * 0.52,
          0.09,
        );
      }
    }
  }

  // The lanterns frame the ramp outside its usable edges. Reuse the village GLB.
  const approach: Position[] = [];
  if (guidedSprint) {
    for (const z of [FORK.lip - 24, FORK.lip - 2]) {
      for (const side of [-1, 1]) {
        const x = guide(FORK.lip) + side * (rampHalfWidth + 0.85);
        const y = roadY(z, x, false);
        model('villageLantern', x, z, 3.6, Math.PI, y);
        approach.push([center(z) + x, y + 2.8, z]);
      }
    }
  }

  // The deck geometry and the sled both use the same elevation function.
  for (let start = FORK.deck; start < FORK.merge; ) {
    const end = Math.min((Math.floor(start / chunkLength) + 1) * chunkLength, FORK.merge);
    addStrip(
      ribbon(
        start,
        end,
        1,
        8,
        (s, t) => {
          const x = -10.65 + t * 8.3;
          return [center(s) + x, roadY(s, x, true) + 0.02, s];
        },
        (s, t) =>
          new THREE.Color(t === 0 || t === 1 ? 0x844731 : Math.floor(s / 2) % 2 ? 0xffecde : 0xfff7ec),
      ),
      deckMaterial,
      start,
    );
    start = end;
  }
  const railEnd = FORK.merge - 26;
  for (let z = FORK.deck; z < FORK.merge; z += 4) {
    for (const side of [-1, 1]) {
      const x = center(z) - 6.5 + side * 4.12;
      const y = roadY(z, -6.5, true);
      prop('timber', [x, y - 0.48, z], [0.52, 0.99, 4.9], 0x603943, facing(z), 0.15);
      if (winter && (z-FORK.deck)%24 === 0 && z < 2220) {
        prop('timber', [x, y-25, z], [0.86, 50, 0.86], 0x543a35);
        prop('timber', [x, y-4, z], [0.58, 10, 0.58], 0x875233, facing(z), side*0.61);
      }
      if (z < railEnd) prop('timber', [x, y + 0.92, z], [0.16, 0.18, 4.9], 0x8c4027, facing(z), 0.15);
      if (z < railEnd && z % 12 === 2) {
        prop('timber', [x, y + 0.56, z], [0.32, 2.4, 0.34], 0x794632);
        prop('glow', [x, y + 1.9, z], [0.26, 0.32, 0.26], 0xffc457);
      }
    }
  }

  function bunting(z: number, width: number, height: number) {
    const base = altitude(z);
    for (const side of [-1, 1])
      prop('timber', [center(z) + side * width, base + height * 0.5, z], [0.38, height + 1, 0.38], 0x714338);
    for (let i = -12; i <= 12; i++) {
      const x = (width * i) / 12;
      const y = base + height - 1.4 * (1 - (i / 12) ** 2);
      prop('timber', [center(z) + x, y, z], [width / 11, 0.055, 0.06], 0x423139, 0, 0, i * 0.018);
      if (i % 2)
        prop(
          'fir',
          [center(z) + x, y - 0.41, z],
          [0.4, 0.82, 0.095],
          i % 4 === 1 ? 0x932922 : 0xd04330,
          0,
          Math.PI,
        );
      else prop('glow', [center(z) + x, y - 0.12, z], [0.13, 0.18, 0.13], 0xffdb73);
    }
  }
  for (const z of [30, 469, 1290, 2650, 2960, 3380, 3710, 3880, 3924]) bunting(z, 12.7, z === 30 ? 7.2 : 11);
  // Faceted vault in three galleries. The air corridor stays open above the ramp.
  const glacier = new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide });
  for (const [start,end] of [[2362,2440],[2447,2545],[2552,2632]]) {
    if (winter && !home) continue;
    addStrip(ribbon(start,end,4,22,(z,t)=>{
      const theta = Math.PI*t;
      const folds = 1.25*Math.sin(z*0.12 + 6*theta) + 0.6*Math.cos(z*0.3-16*theta);
      const h = 16 + 4*windowAt(z,2432,2550,25);
      return [center(z) + Math.cos(theta)*(16.6+folds),
        altitude(z)-1 + Math.sin(theta)*(h+folds),z];
    },(z,t)=>{
      const vein = 0.5+0.5*Math.sin(32*t+z*0.06+Math.cos(t*16+z*0.08));
      const rim = Math.exp(-Math.min(end-z,z-start)/7);
      return new THREE.Color(0x09234d).lerp(new THREE.Color(0x198bb0),vein*0.68)
        .lerp(new THREE.Color(0xbdfaff),rim*0.8 + 0.16*vein**12);
    }),glacier,start);
  }
  for(let z=2370;(!winter || home) && z<2624;z+=19){
    for(const side of [-1,1]){
      const x=center(z)+side*12.7,y=altitude(z);
      prop('rock',[x+side*2.7,y+3,z],[2.5,8,7],0x20728f,0.2);
      prop('timber',[x,y+3,z],[0.44,7,0.44],0x4c2832);
      prop('timber',[x-side*0.6,y+6,z],[1.8,0.3,0.3],0x93623a);
      prop('glow',[x-side*1.15,y+5.25,z],[0.32,0.57,0.32],0xffedb5);
      prop('fir',[x-side*0.7,y+11,z],[1.2,5,1.3],0x7edfee,0,Math.PI);
    }
  }
  // The fox trail is marked with paired pawprints and red yarn.
  for(let z=777;z<998;z+=3){
    const x=-7.6+0.62*Math.sin(z*0.08);
    for(const offset of [-0.26,0.26]){
      const s=z+offset*2;
      prop('glow',[center(s)+x+offset,ground(s,x+offset)+0.09,s],[0.16,0.07,0.24],0xffd05c);
    }
    if(z%15===12){
      const y=ground(z,-10.9);
      prop('timber',[center(z)-11,y+1,z],[0.14,2.4,0.14],0x5b3931);
      prop('timber',[center(z)-11,y+2,z],[0.26,0.47,0.26],0xc43525);
    }
  }
  function pine(x: number, y: number, z: number, h: number) {
    prop('timber', [x, y + h * 0.18, z], [h * 0.065, h * 0.48, h * 0.065], 0x59414b);
    for (let j = 0; j < 5; j++) {
      const w = h * (0.197 - j * 0.028);
      prop('fir', [x, y + h * (0.31 + 0.14 * j), z], [w, h * 0.36, w], j === 0 ? 0x13485b : 0x206375);
      prop('fir', [x, y + h * (0.36 + 0.14 * j), z], [w * 0.91, h * 0.33, w * 0.91], 0xe4f1ff);
    }
  }
  for (let z = -36; z < FINISH + 160; z += 4) {
    for (const side of [-1, 1]) {
      const x = center(z),
        y = altitude(z);
      const canyon = z >= 1300 && z < 2630;
      if (woodland(z)) {
        if (side < 0 && forkWidth(z)) continue;
        const edge = side * HALF;
        const base = ground(z, edge);
        const offset = bypass(z);
        if (z % 16 === 0 && z < 2260) {
          if (glide) {
            // Stagger the near trees on each side, following the lower road at the split.
            const treeZ = z + 4 * Math.sin(z * 0.42 + side);
            const treeX = bypass(treeZ) + side * (15.8 + 1.4*Math.cos(z + side));
            model('winterSpruce', treeX, treeZ, 12 + 3*Math.sin(z*0.61 + side),
              z*side, ground(treeZ,edge)-0.85);
          } else {
            model('snowyPineHero', offset + side * (14.5 + 1.6*Math.cos(z)), z,
              11 + 3*Math.sin(z), z, base - 0.6);
          }
          model('snowyPineHero', offset + side*24, z+6, 18+5*Math.sin(z*1.3), z*1.6, base-2);
        }
        if (z % 28 === 0 && z > 2250) {
          model('alpineChalet', side*20, z, 9 + Math.cos(z), -side*Math.PI/2, base-0.8);
        }
        continue;
      }
      if (z % 12 === 0 && !forkWidth(z)) {
        const pole = x + side * 11.45;
        prop('timber', [pole, y + 2, z], [0.12, 2.4, 0.12], 0x633326);
        prop(
          'timber',
          [pole, y + 3.2, z],
          [0.19, 0.62, 0.19],
          bankAt(z)?.side === side ? 0xff812e : 0xb1352c,
        );
      }
      if (canyon) {
        if (z % 12 === 0 && !(side < 0 && z > 1440 && z < 2600) && !(side > 0 && z > 1470 && z < 1650)) {
          const h = 11 + rng() * 30;
          const rockX = x + side * (23 + rng() * 8) + bypass(z);
          prop('rock', [rockX, y + h * 0.25, z], [9, h, 13], 0x4b7693, rng() * 0.4);
          prop('rock', [rockX, y + h * 1.08, z], [9, h * 0.28, 13], 0xbdedff);
        }
        if (z % 32 === 0 && !(side < 0 && z > 1700 && z < 2490))
          model('crystalCluster', side * 12.1 + bypass(z), z, 3 + rng() * 5, 0, y + 1.15 - 8 * forkWidth(z));
        continue;
      }
      if ((side < 0 && z > 110 && z < 510) || (side > 0 && z > 220 && z < 420)) continue;
      const forest = z > 405 && z < 1290;
      if (forest && z%16===0) model('snowyPineHero', side*13.4,z,10+Math.cos(z)*2,z, y+0.7);
      if (forest || rng() < 0.37) {
        const offset = (forest ? 13.8 : 23) + rng() * 19;
        pine(x + side * offset, y + 1, z, 7 + rng() * 15);
        if (forest) pine(x + side * (35 + rng() * 13), y + 5, z, 13 + rng() * 16);
      }
      if (z % 24 === 0 && z < 1290 && !(z > 180 && z < 510 && side < 0)) {
        model('snowyPineHero', side * (14 + rng() * 3), z, 7 + rng() * 6, rng() * 6);
      }
      if (z % 28 === 0 && forest) {
        prop('rock', [x + side * 14, y + 0.6, z], [2.8, 2.4, 3.5], 0x51637c);
        prop('rock', [x + side * 14, y + 2.1, z], [2.85, 1.4, 3.6], 0xebf3ff);
      }
    }
  }
  for (const bank of banks) {
    for (let z = bank.start + 35; z < bank.end - 30; z += 10) {
      const x = bank.side * 11.3;
      const y = ground(z, bank.side * 11);
      prop('timber', [center(z) + x, y + 0.76, z], [0.32, 2, 0.34], 0x693d39);
      prop('timber', [center(z) + x, y + 1.81, z], [0.49, 0.5, 0.52], 0xff8c36);
    }
  }

  model('alpineChalet', -19, 15, 10);
  // A village silhouette on the far side of the first drop.
  model('clockTower', -27, 461, 42, Math.PI, altitude(461) - 12);
  prop('rock', [center(461) - 36, altitude(461) - 55, 461], [24, 46, 37], 0x5b8099);
  prop('rock', [center(461) - 36, altitude(461) - 20, 461], [22, 11, 32], 0xe4f4ff);
  model('alpineChalet', -46, 452, 11, Math.PI, altitude(452) - 14);
  model('alpineChalet', -35, 471, 13, Math.PI, altitude(471) - 14);
  if (winter) {
    for (let z=1480;z<2390;z+=42) {
      for (const side of [-1,1]) {
        if (side < 0 && forkWidth(z)) continue;
        const x = bypass(z) + side*11.85;
        const y = ground(z,side*11);
        model('villageLantern',x,z,4,Math.PI,y);
        approach.push([center(z)+x,y+3.1,z]);
      }
    }
    for (const z of [1510, 1720, 2050, 2295]) {
      model('snowman', bypass(z)+11.6,z,2.7,Math.PI,ground(z,11));
    }
    model('alpineChalet', -19, 1517, 10, 1.5, ground(1517,-11));
    if (!home) model('clockTower', -19, 2404, 25, Math.PI, ground(2404,-11));
    model('villageTree', 0, town.tree, 10, 0, ground(town.tree,0));
    model('cocoaFire', 6, town.fire, 1.65, Math.PI, ground(town.fire,5));
    if (!home) bunting(2372, 11.6, 8.5);
  }
  if (!winter) model('frozenWaterfall', 25, 1568, 40, -1.42, altitude(1568) - 5);
  if (!winter) model('frozenWaterfall', 26, 1610, 48, -1.45, altitude(1610) - 5);
  for (const side of [-1, 1]) {
    model('villageLantern', side * 5, 6, 4.5, Math.PI, ground(6, side * 5));
    model('snowyPineHero', side * 9, 10, 10, 0, ground(10, side * 9) - 0.25);
    prop('timber', [center(7) + side * 6.5, ground(7, side * 6.5) + 3.1, 7], [0.52, 7, 0.54], 0x754529);
  }
  prop('timber', [center(7), altitude(7) + 6.7, 7], [14.4, 0.72, 0.68], 0x764a32);
  bunting(8, 6.6, 6.6);
  for (let z=120; z<418; z+=14) {
    const x=center(z)-11.8, y=altitude(z);
    prop('timber',[x,y+2,z],[0.14,5,0.14],0x583933);
    for(let i=0;i<5;i++)
      prop('timber',[x-0.26-i*0.48,y+4.1+0.13*Math.sin(i+z),z+i*0.17],
        [0.59,0.38,0.05],0xb62323,-0.32,0,0.23*Math.cos(i+z));
  }
  model('iceGuardian', 16, 1336, 14, Math.PI);
  model('frozenWaterfall', -26, 1560, 39, 1.4, altitude(1560) - 10);
  model('frozenWaterfall', -40, 2020, 52, 1.25, altitude(2020) - 40);

  model('clockTower', 19, 2724, 30, Math.PI);
  for (let z = 2680; z < 3990; z += 37) {
    for (const side of [-1, 1]) {
      const x = side * (16 + rng() * 4);
      const y = altitude(z);
      if (z < 3830 && Math.abs(z - 2724) > 19) {
        model('alpineChalet', x, z, 6 + rng() * 4, (-side * Math.PI) / 2);
        model('villageClutter', side * 13, z + 9, 1.8);
      }
      model('villageLantern', side * 12.4, z, 4.4, Math.PI);
      lampSpots.push([center(z) + side * 12.4, y + 4.9, z]);
      prop('glow', [center(z) + side * 12.4, y + 4.9, z], [0.43, 0.57, 0.43], 0xffb542);
    }
  }
  model('marketStall', 15, 3860, 6, Math.PI);
  model('snowman', -13, 3875, 3);
  model('cocoaFire', -14, 3914, 4, Math.PI);
  if (!home) model('villageTree', 13, 3918, 12);
  model('clockTower', -12, 3954, 31, Math.PI);
  for (let i=0;i<7;i++) {
    model('alpineChalet', -38-i*13, 3946+i*5, 14, Math.PI,altitude(3954)+i*2);
  }
  model('alpineChalet', 5, 3956, 10, Math.PI, altitude(3956));
  bunting(3900, 11.6, 8.5);

  const warm = new THREE.MeshBasicMaterial({ color: 0xffd256 });
  const painted = new THREE.MeshLambertMaterial({ flatShading: true });
  await Promise.all(
    [...instances.entries()].map(async ([key, placements]) => {
      const parts: {
        geometry: THREE.BufferGeometry;
        material: THREE.Material | THREE.Material[];
        local: THREE.Matrix4;
      }[] = [];
      if (key in shapes) {
        parts.push({
          geometry: shapes[key as Shape](),
          material: key === 'glow' ? warm : painted,
          local: new THREE.Matrix4(),
        });
      } else {
        const asset = await loadNormalizedGlbScene(GLB_ASSET_PATHS[key as Asset], 1);
        if (!asset) return;
        asset.object.updateMatrixWorld(true);
        asset.object.traverse((node) => {
          if (node instanceof THREE.Mesh)
            parts.push({ geometry: node.geometry, material: node.material, local: node.matrixWorld });
        });
      }
      for (const [id, list] of placements) {
        for (const part of parts) {
          const batch = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          list.forEach((p, i) => {
            batch.setMatrixAt(i, p.matrix.clone().multiply(part.local));
            if (key in shapes) batch.setColorAt(i, p.tint);
          });
          chunk(id).add(batch);
        }
      }
    }),
  );

  // One GPU batch for all lamp halos. Reveal them in pairs on approach.
  const halos = new THREE.BufferGeometry();
  halos.setAttribute('position', new THREE.Float32BufferAttribute([...approach, ...lampSpots].flat(), 3));
  const lampGlow = new THREE.Points(
    halos,
    new THREE.PointsMaterial({
      size: 8,
      map: createSnowParticleTexture(),
      transparent: true,
      depthWrite: false,
      color: guidedSprint ? 0xff6914 : 0xff9241,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(lampGlow);
  const sparks = lights.map((z) => {
    const group = new THREE.Group();
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), warm);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.6, 0.045, 4, 4),
      new THREE.MeshBasicMaterial({ color: 0xfff1a1 }),
    );
    group.add(gem, ring);
    const high = z >= FORK.deck && z < FORK.merge;
    group.position.set(roadX(z, guide(z), high), roadY(z, guide(z), high) + 1.22, z);
    scene.add(group);
    return group;
  });
  return (z: number, time: number, earned: Set<number>, bankWon: boolean) => {
    const count = Math.min(lampSpots.length, Math.max(0, 2 * Math.ceil((z + 93 - 2680) / 37)));
    halos.setDrawRange(0, approach.length + count);
    if (guidedSprint) {
      // A successful release lights the way; the ramp stays visible on a miss.
      lampGlow.material.opacity = bankWon ? 0.49 : 0.32;
      lampGlow.material.size = bankWon ? 4.5 : 3.4;
    }
    for (const [id, group] of chunks) {
      group.visible = id * chunkLength < z + 335 && (id + 1) * chunkLength > z - 60;
    }
    sparks.forEach((group, index) => {
      const dz = lights[index] - z;
      group.visible = !winter && dz < 200 && dz > -0.1 && !earned.has(index);
      if (group.visible) group.children[0].rotation.y = time * 3 + index;
    });
  };
}
