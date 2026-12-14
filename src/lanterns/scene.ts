import { winterWildlife } from './wildlife';
import type { RaceMode } from './feel';
import type { Pose } from './duel';
import { gateView } from './gateView';
import { village } from './chapter';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GLB_ASSET_PATHS, loadNormalizedGlbScene, disposeGlbObject } from '../engine/glbAssets';
import { buildPlayerSled } from '../engine/sledBuilder';
import { createContactShadowTexture, createSnowParticleTexture } from '../engine/proceduralTextures';
import { createRng } from '../data/gameData';
import { alpineSky } from './sky';
import { landscape } from './landscape';
import { guide, grotto, altitude, center, clamp, ease, FINISH, ground, mix, roadX, roadY, windowAt } from './course';
import { Race, riderY, rival } from './race';
import { buildPlaygroundScene } from './playgroundScene';

function shadow(scene: THREE.Scene) {
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 4.3),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      color: 0x17354e,
    }),
  );
  blob.geometry.rotateX(-Math.PI / 2);
  scene.add(blob);
  return blob;
}

function snowSpray(scene: THREE.Scene) {
  const rng = createRng(9494);
  const count = 440;
  const particles = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xffffff,
      map: createSnowParticleTexture(),
      transparent: true,
      size: 0.16,
      opacity: 0.86,
      depthWrite: false,
    }),
  );
  const attribute = new THREE.BufferAttribute(particles, 3);
  geo.setAttribute('position', attribute);
  points.frustumCulled = false;
  scene.add(points);
  const seeds = Array.from({ length: count }, () => [rng(), rng(), rng()]);
  return (r: Race, t: number, pos: THREE.Vector3) => {
    seeds.forEach(([a, b, c], i) => {
      if (i < 345) {
        particles[i * 3] = pos.x + 42 * (b - 0.5) + Math.sin(t + c * 100);
        particles[i * 3 + 1] = pos.y + ((a * 24 - (t % 24) + 24) % 24) - 9;
        particles[i * 3 + 2] = pos.z + ((c * 47 - (r.z % 47) + 47) % 47) - 5;
      } else {
        const p = (t * 3 + c) % 1;
        const force = 0.5 + Math.abs(r.vx) / 12 + r.pressure * 0.75 + r.pulse;
        particles[i * 3] = pos.x + (a > 0.5 ? 1 : -1) * (0.46 + p * b * force);
        particles[i * 3 + 1] = pos.y + Math.sin(p * Math.PI) * b * force + 0.17;
        particles[i * 3 + 2] = pos.z - 1 - p * 3;
        if (r.air || r.phase !== 'run') particles[i * 3 + 1] -= 100;
      }
    });
    attribute.needsUpdate = true;
  };
}

function scarf(parent: THREE.Object3D, color: number) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 1.6, 1, 12),
    new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }),
  );
  mesh.position.set(0.2, 1.15, -0.5);
  mesh.frustumCulled = false;
  parent.add(mesh);
  const attr = mesh.geometry.getAttribute('position');
  return (time: number, speed: number) => {
    const wind = Math.min(1, speed / 48);
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const y = u * (-0.73 + wind * 0.85) + 0.078 * Math.sin(u * 8 - time * 12) * u;
      const z = -u * (0.42 + wind * 1.22);
      const x = u * 0.32 + u * 0.19 * Math.sin(u * 5 - time * 8);
      attr.setXYZ(2 * i, x - 0.105, y, z);
      attr.setXYZ(2 * i + 1, x + 0.105, y, z);
    }
    attr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  };
}

export async function buildScene(canvas: HTMLCanvasElement, settings: RaceMode) {
  const { home, experiment, guided: guidedSprint, winter, glide } = settings;
  const town = village(home);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe4effc, 0.0053);
  const camera = new THREE.PerspectiveCamera(63, 1, 0.12, 1050);
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(2020000 / (w * h))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const sky = alpineSky(scene, winter);
  const sun = new THREE.DirectionalLight(0xffe4b9, 2.1);
  sun.position.set(-34, 47, 20);
  const fill = new THREE.DirectionalLight(0xfff7f2, 1.45);
  fill.position.set(5, 5, -18);
  scene.add(fill);
  const ambient = new THREE.HemisphereLight(0xc1e9ff, 0x80587e, 1.53);
  scene.add(ambient, sun);
  const load = (key: keyof typeof GLB_ASSET_PATHS, h: number) =>
    loadNormalizedGlbScene(GLB_ASSET_PATHS[key], h);
  const withWildlife = home || settings.feel === '5.5' || settings.feel === '5.6';
  const [world, sled, rider, fox, resident, lantern, hare, playgroundView] = await Promise.all([
    landscape(scene, settings),
    load('sledHero', 1),
    load('heroRider', 1.3),
    load('snowFoxMascot', 0.93),
    load('villageSpectator', 1.85),
    load('villageLantern', 3.25),
    withWildlife ? loadNormalizedGlbScene('/models/winter_hare.glb', 0.94) : null,
    settings.playground.enabled ? buildPlaygroundScene(scene, settings.playground) : null,
  ]);
  const hero = new THREE.Group();
  const mixers: THREE.AnimationMixer[] = [];
  if (sled && rider) {
    sled.object.rotation.y = Math.PI / 2;
    sled.object.scale.y = 0.75;
    rider.object.position.set(0, 0.4, -0.23);
    hero.add(sled.object, rider.object);
  } else {
    sled?.dispose();
    rider?.dispose();
    hero.add(buildPlayerSled('classic_wood', 2).bodyGroup);
  }
  function playFirst(object: THREE.Object3D, clip?: THREE.AnimationClip) {
    if (!clip) return;
    const mixer = new THREE.AnimationMixer(object);
    mixer.clipAction(clip).play();
    mixers.push(mixer);
  }
  const kira = clone(hero);
  if (rider && sled) {
    playFirst(rider.object, rider.animations[0]);
    playFirst(kira.children[1], rider.animations[0]);
  }
  const kiraMaterials: THREE.Material[] = [];
  kira.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material.clone();
      mat.color?.set(0x74eeff);
      mat.emissive?.set(0x006e87);
      mat.transparent = true;
      mat.depthWrite = false;
      obj.material = mat;
      kiraMaterials.push(mat);
    }
  });
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 15, 1, 12),
    new THREE.MeshBasicMaterial({
      color: 0x22edff,
      transparent: true,
      depthWrite: false,
      opacity: 0.54,
      side: THREE.DoubleSide,
    }),
  );
  wake.frustumCulled = false;
  scene.add(wake);
  const wakeVertices = wake.geometry.getAttribute('position');
  const heroScarf = scarf(hero, 0xec381d);
  const kiraScarf = scarf(kira, 0x00ffef);
  const body = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = 0.8;
  hero.position.y = -0.8;
  pivot.add(hero);
  body.add(pivot);
  const blob = shadow(scene);
  const trailShadow = shadow(scene);
  scene.add(body, kira);

  const flame = new THREE.Mesh(
    new THREE.CylinderGeometry(0.093, 0.109, 0.216, 8),
    new THREE.MeshBasicMaterial({ color: 0xffdc6e }),
  );
  const brass = new THREE.MeshLambertMaterial({ color: 0xaf5021 });
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.13, 0.05, 8), brass);
    rim.position.y = side * 0.124;
    flame.add(rim);
  }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.067, 0.013, 6, 12), brass);
  hook.position.y = 0.19;
  flame.add(hook);
  flame.position.set(-0.51, 0.53, -0.96);
  hero.add(flame);
  // A pair of lanterns, linked only when friends are riding together.
  const twin = flame.clone();
  twin.material = new THREE.MeshBasicMaterial({ color: 0x7dfffc });
  kira.add(twin);
  const thread = new THREE.BufferGeometry();
  const arc = new THREE.BufferAttribute(new Float32Array(17 * 3), 3);
  const hues = new THREE.BufferAttribute(new Float32Array(17 * 3), 3);
  for (let i=0; i<17; i++) {
    const color = flame.material.color.clone().lerp(twin.material.color, i/16);
    hues.setXYZ(i, color.r, color.g, color.b);
  }
  thread.setAttribute('position', arc);
  thread.setAttribute('color', hues);
  const glowLine = new THREE.Line(thread, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glowLine.frustumCulled = false;
  scene.add(glowLine);
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const lanternLight = new THREE.PointLight(0xff8420, 1.9, 3);
  flame.add(lanternLight);
  const glow = new THREE.SpriteMaterial({
    map: createSnowParticleTexture(),
    color: 0xffa73f,
    transparent: true,
    depthWrite: false,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
  });
  const torch = new THREE.Sprite(glow);
  torch.scale.setScalar(0.81);
  flame.add(torch);
  const welcome = new THREE.PointLight(0xff8f32, 0, 12);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffdd89 }),
  );
  const halo = new THREE.Sprite(glow);
  halo.scale.setScalar(2.8);
  bulb.add(welcome, halo);
  scene.add(bulb);
  // Reveal the same garland progressively on either course.
  const bulbs: number[] = [];
  if (winter) {
    for (let i=0; i<48; i++) {
      const h = 2 + i * 0.14;
      const radius = (10-h)*0.37;
      bulbs.push(center(town.tree)+Math.cos(i*0.52)*radius, ground(town.tree,0)+h,town.tree+Math.sin(i*0.52)*radius);
    }
  }
  const treeLights = winter ? new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bulbs,3)),
    new THREE.PointsMaterial({color:0xffcb58, size:0.62, map:glow.map, transparent:true, depthWrite:false})
  ) : null;
  if (treeLights) scene.add(treeLights);
  const embers = new THREE.BufferGeometry();
  const sparks = new THREE.BufferAttribute(new Float32Array((glide ? 48 : 96) * 3), 3);
  embers.setAttribute('position', sparks);
  const trail = new THREE.Points(embers, new THREE.PointsMaterial({
    map: experiment ? glow.map : null,
    opacity: glide ? 0.3 : experiment ? 0.62 : 1,
    blending: experiment ? THREE.AdditiveBlending : THREE.NormalBlending,
    color: 0xff951d, size: 0.13, transparent: true, depthWrite: false,
  }));
  trail.frustumCulled = false;
  scene.add(trail);
  const summitFire = new THREE.Sprite(glow);
  summitFire.position.set(center(3954)-12,altitude(3954)+31,3954);
  scene.add(summitFire);
  // A low cloud bank off the edge of the first ledge, below the player.
  const mist = new THREE.Group();
  const vapor = new THREE.SpriteMaterial({map: glow.map, color:0xfff0eb, opacity:0.43, depthWrite:false});
  const random = createRng(903);
  for (let i=0;i<32;i++) {
    const cloud = new THREE.Sprite(vapor);
    const z=165+random()*320;
    cloud.position.set(center(z)-68-random()*130,altitude(z)-37-random()*16,z);
    cloud.scale.set(145+random()*62,48+random()*33,1);
    mist.add(cloud);
  }
  scene.add(mist);
  const beacon = new THREE.Sprite(glow);
  beacon.position.set(center(461) - 27, altitude(461) + 31, 461);
  scene.add(beacon);
  if (resident) {
    scene.add(resident.object);
    playFirst(
      resident.object,
      resident.animations.find((a) => /wave/i.test(a.name)) ?? resident.animations[0],
    );
  }
  if (lantern) scene.add(lantern.object);
  const foxBody = fox?.object ?? new THREE.Group();
  const foxMixer = new THREE.AnimationMixer(foxBody);
  const idle = fox?.animations.find((a) => /idle/i.test(a.name));
  const run = fox?.animations.find((a) => /run/i.test(a.name));
  let running: boolean | undefined;
  scene.add(foxBody);
  const foxBlob = shadow(scene);
  foxBlob.scale.setScalar(0.56);
  const drawGates = gateView(scene);
  const wildlife = withWildlife ? winterWildlife(scene, hare?.object) : null;
  const spray = snowSpray(scene);
  const highFog = new THREE.Color(0xc9e1ef),
    coldFog = new THREE.Color(0x537da1),
    nightFog = new THREE.Color(0x604d72);
  const aim = new THREE.Vector3();
  const view = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let currentFov = 60;
  let roll = 0;
  let clock = 0;
  let cameraY = 0;
  let lastZ = -1;
  function render(r: Race, dt: number, lit: boolean, friend?: Pose) {
    clock += dt;
    const { z, x, high } = r;
    const ready = r.phase === 'ready';
    const arrived = r.phase === 'arrival' || r.phase === 'result';
    const ending = arrived && !r.sprint ? ease(0.1, 2.5, r.arrival) : 0;
    const runningStart = ready ? 0 : ease(0, 1.2, r.time);
    const daylight = winter ? 0.58 - 0.38 * ease(1500,2350,z) : 1 - ease(2380, 3470, z);
    mist.visible = z<530;
    mist.position.x = Math.sin(clock*0.16)*6;
    const cave = winter && !home ? 0 : grotto(z);
    const canyon = winter && !home ? 0.38 : windowAt(z, 1230, 2690, 210);
    scene
      .fog!.color.copy(highFog)
      .lerp(coldFog, canyon)
      .lerp(nightFog, 1 - daylight);
    (scene.fog as THREE.FogExp2).density = 0.0043 + 0.0012 * canyon;
    sun.intensity = 0.95 + daylight * 1.28 - 0.75 * canyon - 1.15*cave;
    ambient.intensity = 1.02 + 0.64 * daylight - 0.88*cave;
    sun.color.setRGB(1, 0.56 + 0.32 * daylight, 0.31 + 0.4 * daylight);
    ambient.color.setRGB(0.49, 0.69 + 0.12 * daylight, 1);
    const px = roadX(z, x, high),
      py = riderY(r);

    trail.visible = r.phase === 'run' && (r.boost > 0 || r.surge > 0);
    if (trail.visible) {
      trail.material.size = glide ? 0.15 : experiment ? 0.31 : r.surge > 0 ? 0.18 : 0.11;
      for (let i=0; i<sparks.count; i++) {
        const a = (clock*2.7 + i*0.618) % 1;
        const dz = 1 + 6*a;
        const dx = (i%2 ? 1 : -1)*(0.43 + a*(0.65+0.45*Math.sin(i)));
        const y = r.air ? py : roadY(z-dz,x,high);
        sparks.setXYZ(i,roadX(z-dz,x,high)+dx-r.vx*a*0.12,y+0.2+a*(0.95+Math.sin(7*i)),z-dz);
      }
      sparks.needsUpdate = true;
    }
    const pitchX = high || r.air ? 0 : x;
    const tangent = Math.atan2(center(z + 3) - center(z - 3), 6);
    const slope = Math.atan2(altitude(z - 3) - altitude(z + 3), 6);
    const bank = Math.atan2(ground(z, pitchX + 0.2) - ground(z, pitchX - 0.2), 0.4);
    const bite = r.classic || r.air || arrived ? 0 : r.edge - r.vx / 19;
    const lean = clamp(bank * 0.6 - r.vx * 0.016 - bite * 0.14, -0.62, 0.62);
    const flare = r.phase === 'run' ? r.pressure * 0.6 + r.pulse * 1.6 + r.surge : 0;
    torch.scale.setScalar(0.81 + flare);
    lanternLight.intensity = 1.9 + flare * 4 + 8*cave;
    const accent = experiment && !reducedMotion.matches && r.phase === 'run';
    const release = accent && r.banksWon ? ease(1.45, 2, r.boost) : 0;
    const landing = accent && r.lip && !r.air ? windowAt(z - r.lip - r.jumpLength, 0, 25, 6) : 0;
    const kick = reducedMotion.matches || arrived ? 0 : Math.max(release, r.pulse, Math.min(1, r.surge));
    body.position.set(px, py + 0.045, z);
    body.rotation.set(slope, tangent + r.vx * 0.013 + bite * 0.09, lean, 'YXZ');
    pivot.rotation.x = r.air ? r.spin * Math.PI * 2 : 0;
    blob.position.set(px, roadY(z, x, high) + 0.095, z);
    blob.rotation.set(slope, tangent, bank, 'YXZ');
    blob.material.opacity = r.air ? 0.26 : 0.68;
    const opponent = friend ?? rival(r);
    kira.position.set(roadX(opponent.z, opponent.x, opponent.high), opponent.y + 0.08, opponent.z);
    kira.rotation.set(
      0.15 + (friend?.spin ?? 0)*Math.PI*2,
      Math.atan2(center(opponent.z + 2) - center(opponent.z - 2), 4),
      -opponent.x * 0.025,
      'YXZ',
    );
    const gap = opponent.z - z;
    kira.visible = !winter && !arrived && (!ready || !!friend) && gap > -2 && gap < 260;
    twin.visible = !!friend;
    glowLine.visible = !!friend && kira.visible && r.phase === 'run' && gap < 16;
    if (glowLine.visible) {
      flame.getWorldPosition(from);
      twin.getWorldPosition(to);
      const distance = from.distanceTo(to);
      glowLine.material.opacity = 0.85 * ease(0.7, 2, distance) * (1 - ease(8, 16, distance)) * ease(-2, 0, gap);
      for (let i=0; i<17; i++) {
        const t = i/16;
        const lift = Math.sin(Math.PI*t) * Math.min(1.3, distance*0.14);
        arc.setXYZ(i, mix(from.x,to.x,t), mix(from.y,to.y,t)+lift, mix(from.z,to.z,t));
      }
      arc.needsUpdate = true;
    }
    wake.visible = !friend && kira.visible && gap > 1;
    if (wake.visible) {
      for (let row = 0; row <= 12; row++) {
        const point = rival({ ...r, time: Math.max(0, r.time - row * 0.022) });
        const wx = roadX(point.z, point.x, point.high);
        const width = 0.23 * (1 - row / 12);
        wakeVertices.setXYZ(row * 2, wx - width, point.y + 0.14, point.z);
        wakeVertices.setXYZ(row * 2 + 1, wx + width, point.y + 0.14, point.z);
      }
      wakeVertices.needsUpdate = true;
    }
    for (const mat of kiraMaterials) mat.opacity = friend ? 0.82 * ease(-2,0,gap) * clamp(Math.abs(gap)/4 + Math.abs(x-opponent.x)/2,0.2,1) : 0.68 * ease(-1, 4, gap);
    trailShadow.visible = kira.visible;
    trailShadow.position.copy(kira.position);
    trailShadow.rotation.copy(kira.rotation);
    trailShadow.material.opacity = 0.36;
    heroScarf(clock, arrived ? 0 : r.speed);
    kiraScarf(clock, r.speed);
    mixers.forEach((m) => m.update(dt));

    // Show the line just ahead of the sled, then leave both routes open.
    const leading = guidedSprint && z >= 1480 && z < 1650;
    const reunion = winter && z > town.end - 140;
    const foxVisible = reunion || leading || !r.sprint && (z < 105 || windowAt(z, 472, 990, 50) > 0 || z > FINISH - 185);
    foxBody.visible = foxBlob.visible = foxVisible;
    if (foxVisible) {
      const moving = !ready && !arrived && !reunion;
      if (moving !== running) {
        running = moving;
        foxMixer.stopAllAction();
        const clip = moving ? run : idle;
        if (clip) foxMixer.clipAction(clip).play();
      }
      foxMixer.update(dt * (moving ? 1.6 : 1));
      const guiding = z > 450 && z < 1000;
      const leadZ = z + 3 + 10 * runningStart;
      const fx = reunion ? -2.35 : leading ? mix(-1.85, guide(leadZ) - 0.9, ease(1480, 1550, z)) : guiding
        ? -9.75 + ease(700,780,z)*2.15
        : clamp(x - 1.65 - ease(10, 110, z) * (1 - ease(3760, 3900, z)) * 7, -10.4, 9.4);
      const fz = reunion ? town.fox : leading ? leadZ : guiding ? z + 11 : z + 1.45 + 2 * runningStart * (1 - ending);
      foxBody.position.set(center(fz) + fx, ground(fz, fx), fz);
      foxBody.rotation.y = moving ? tangent : 2.28;
      foxBody.scale.setScalar(leading ? 1.25 * (1 - ease(1620, 1650, z)) : guiding ? 1.24*windowAt(z, 472, 990, 50) : 1);
      if (guiding) foxBody.position.y += Math.abs(Math.sin(clock * 7)) * 0.45;
      if (guidedSprint) foxBlob.scale.setScalar(0.56 * foxBody.scale.x);
      foxBlob.position.copy(foxBody.position);
      foxBlob.position.y += 0.05;
      foxBlob.rotation.x = slope;
    }

    if (resident) resident.object.visible = !r.sprint && z > 3770;
    if (lantern) lantern.object.visible = !winter && !r.sprint && z > 3770;
    if (treeLights) {
      const finish = z > town.end - 150;
      if (resident) {
        resident.object.visible = finish;
        resident.object.position.set(center(town.resident)+2.4, ground(town.resident,2.4),town.resident);
        resident.object.rotation.y = Math.PI;
      }
      bulb.visible = finish && r.gatesHit > 0;
      bulb.position.set(center(town.tree), ground(town.tree,0)+10,town.tree);
      const fraction = r.gatesHit / r.gateCount;
      welcome.intensity = fraction * 32;
      halo.scale.setScalar(1 + fraction * 4);
      treeLights.visible = finish;
      treeLights.geometry.setDrawRange(0, Math.round(fraction * bulbs.length / 3));
    } else if (!r.sprint) {
      const baseZ = FINISH + 3.5;

      const mx = center(baseZ) + 1.45;
      const my = ground(baseZ, 1.45);
      if (resident) {
        resident.object.position.set(mx, my, baseZ);
        resident.object.rotation.y = Math.PI + 0.27;
      }
      lantern?.object.position.set(mx + 1.44, my, baseZ);
      bulb.position.set(mx + 1.44, my + 2.52, baseZ);
      bulb.visible = lit || r.arrival > 1.25;
      welcome.intensity = lit ? 28 : 42 * ease(1.15, 1.6, r.arrival);
    } else bulb.visible = false;
    summitFire.visible = z>3600 && (lit || r.arrival>0.4);
    summitFire.scale.setScalar((lit ? 14 : 19*ease(.4,1.25,r.arrival))+1.4*Math.sin(clock*5));
    beacon.visible = lit && z > 125 && z < 461;
    beacon.scale.setScalar(10 + 2 * Math.sin(clock * 3));
    drawGates(r);
    wildlife?.(r);
    world(z, clock, r.earned, r.banksWon > 0);
    spray(r, clock, body.position);
    playgroundView?.update(r, clock, dt);

    const farX = roadX(z + 22, x * 0.8, high);
    const glideRush = r.fastGlide ? ease(29, 54, r.speed) : ease(19, 42, r.speed);
    const rush = r.slalom && !reducedMotion.matches && !arrived
      ? runningStart * (glide ? glideRush : ease(34, 91, r.speed))
      : 0;
    const crest = reducedMotion.matches ? 0 : windowAt(z,160,410,85);
    const overview = accent ? windowAt(z, 1640, 1830, 55) : 0;
    const height = py + 3.95 + (r.is54 ? 0.8 : 1.65) * overview - (r.is54 ? 0.35 : 0.8) * landing + 2.45*crest - kick * 0.42 - rush * (r.fastGlide ? 0.8 : 0.52);
    const grade = (altitude(z + 22) - altitude(z)) / 22;
    const flight = r.air ? Math.sin(Math.PI * clamp((z-r.lip)/r.jumpLength,0,1)) : 0;
    if (lastZ < 0 || Math.abs(z - lastZ) > 26 || ready) cameraY = height;
    cameraY = mix(cameraY, height, 1 - Math.exp(-dt * 21));
    lastZ = z;
    const distance = mix(5.8, 7.8, runningStart) * Math.max(1, 0.52 / camera.aspect);
    const camZ = z - Math.cos(tangent) * distance;
    const camFloor = roadY(camZ, x, high) + 1.8;
    view.set(px - Math.sin(tangent)*distance, Math.max(cameraY,camFloor), camZ);
    aim.set(farX, py + grade * 22 - 0.8 - flight * (r.is54 ? 1.8 : accent ? 4 : 2.6), z + 22);
    if (runningStart < 1) {
      const angle = r.sprint ? tangent : 0.423;
      view.lerp(
        new THREE.Vector3(
          px - 7.3 * Math.sin(angle + 0.086) + 0.13 * Math.sin(clock * 0.54),
          py + 2.52,
          z - 7.3 * Math.cos(angle + 0.086),
        ),
        1 - runningStart,
      );
      aim.lerp(new THREE.Vector3(px + Math.sin(angle) * 1.02, py + 1.15, z + 2.1), 1 - runningStart);
    }
    if (ending) {
      view.lerp(new THREE.Vector3(px - 0.3, py + 2.05, z - 9.65), ending);
      aim.lerp(new THREE.Vector3(center(z + 2) + 0.6, py + 1.04, z + 2), ending);
    }
    const portraitFov = ready ? 54 : arrived ? 55 : glide ? 63 + rush * 7 + kick * 2 : r.boost > 0 ? 70 + kick * 6 : 62 + rush * 4;
    const fov = (portraitFov + 5*crest + (reducedMotion.matches ? 0 : flight * (r.is54 ? 1.5 : experiment ? 6 : 3))) * Math.min(1, Math.max(0.76, 1.4 / camera.aspect));
    currentFov = mix(currentFov, fov, 1 - Math.exp(-dt * 6));
    if (winter && arrived) {
      const t = ease(0, 1.8, r.arrival);
      view.lerp(new THREE.Vector3(center(z), ground(z,0)+3.6,z-7),t);
      aim.lerp(new THREE.Vector3(center(town.fire),ground(town.fire,0)+3.6,town.fire),t);
    }
    camera.fov = currentFov;
    camera.updateProjectionMatrix();
    camera.position.copy(view);
    camera.up.set(0, 1, 0);
    camera.lookAt(aim);
    roll = mix(roll, r.phase === 'run' && !reducedMotion.matches ? lean * 0.15 : 0, 1 - Math.exp(-dt * 7));
    camera.rotateZ(roll);
    sky(camera, winter ? 2760 + (z-1480)*0.72 : z, clock);
    renderer.render(scene, camera);
    projected.copy(kira.position);
    projected.y += 2.45;
    projected.project(camera);
    return kira.visible && gap > 3 && gap < 62
      ? { left: (1 + projected.x) * 50, top: (1 - projected.y) * 50 }
      : null;
  }

  return {
    render,
    resize,
    dispose: () => {
      playgroundView?.dispose();
      thread.dispose();
      glowLine.material.dispose();
      glow.map?.dispose();
      glow.dispose();
      vapor.dispose();
      disposeGlbObject(scene);
      scene.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        if (obj instanceof THREE.Points) {
          obj.geometry.dispose();
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      renderer.dispose();
    },
  };
}
