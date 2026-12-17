import { shipPose } from './beacon/dynamo';
import { courierScarf } from './beacon/scarf';
import { contact } from './beacon/ride';
import { loopPose } from './beacon/loop';
import { routes } from './beacon/profile';
import { axis, crossing, crossingSurface, grade as elevation, pathX, snow, surface } from './beacon/surface';
import type { decorateOrder } from './orderView';
import type { Pose } from './duel';
import { gateView } from './gateView';
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GLB_ASSET_PATHS, loadNormalizedGlbScene, disposeGlbObject } from '../engine/glbAssets';
import { buildPlayerSled } from '../engine/sledBuilder';
import { createContactShadowTexture, createSnowParticleTexture } from '../engine/proceduralTextures';
import { createRng } from '../data/gameData';
import { alpineSky } from './sky';
import { landscape } from './landscape';
import { grotto, altitude, center, clamp, ease, FINISH, ground, mix, roadX, roadY, windowAt } from './course';
import { Race, riderY, rival } from './race';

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
  return (r: Race, t: number, pos: THREE.Vector3, yaw:number,landing:number,reduced:boolean) => {
    const cover=r.variant ? contact(r,routes[r.variant]) : 'snow';
    const wood=cover==='wood',wet=cover==='water';
    const blast=landing>=0 && landing<.46 && !reduced ? Math.sin(Math.PI*landing/.46) : 0;
    geo.setDrawRange(0,reduced?345:wood && !blast?373:count);
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    seeds.forEach(([a, b, c], i) => {
      if (i < 345) {
        particles[i * 3] = pos.x + 42 * (b - 0.5) + Math.sin(t + c * 100);
        particles[i * 3 + 1] = pos.y + ((a * 24 - (t % 24) + 24) % 24) - 9;
        particles[i * 3 + 2] = pos.z + ((c * 47 - (r.z % 47) + 47) % 47) - 5;
      } else {
        const p = (t * 3 + c) % 1;
        const force = ((wet ? 1.36 : .5) + Math.abs(r.vx) / 12 + r.pressure * 0.75 + r.pulse)
            *(wood?.32:cover==='ice'?.6:1)+blast*1.52;
        particles[i * 3] = pos.x + (a > 0.5 ? 1 : -1) * (0.46 + p * b * force);
        const height=r.variant?4*p*(1-p):Math.sin(p*Math.PI);
        particles[i * 3 + 1] = pos.y + height*b*force + 0.17;
        particles[i * 3 + 2] = pos.z - 1 - p * 3;
        if (yaw) {
          const dx=particles[i*3]-pos.x;
          const dz=particles[i*3+2]-pos.z;
          particles[i*3]=pos.x+cos*dx+sin*dz;
          particles[i*3+2]=pos.z+cos*dz-sin*dx;
        }
        if (r.air || r.phase !== 'run' || (r.variant && !r.speed)) particles[i * 3 + 1] -= 100;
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
      const x = u * .32 + u * 0.19 * Math.sin(u * 5 - time * 8);
      attr.setXYZ(2 * i, x - .105, y, z);
      attr.setXYZ(2 * i + 1, x + .105, y, z);
    }
    attr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  };
}

export async function buildScene(canvas: HTMLCanvasElement,
  decorate?: ReturnType<typeof decorateOrder>) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  function releaseRenderer(){
    renderer.dispose();
    // A route switch replaces its canvas. Do not retain WebGL contexts
    // until the browser's GC limit, nor lose a live canvas on a remount.
    if(decorate && !canvas.isConnected)renderer.forceContextLoss();
  }
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe4effc, 0.0053);
  const camera = new THREE.PerspectiveCamera(63, 1, 0.12, 1050);
  let resolution=1, elapsed=0, samples=0;
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const maxPixels=decorate?1250000:2020000;
    const native=Math.min(devicePixelRatio,2,Math.sqrt(maxPixels/(w*h)));
    renderer.setPixelRatio(decorate?Math.max(Math.min(native,1),native*resolution):native);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const body = new THREE.Group();
  const sky = decorate ? undefined : alpineSky(scene);
  const sun = new THREE.DirectionalLight(0xffe4b9, 2.1);
  sun.position.set(-34, 47, 20);
  const fill = new THREE.DirectionalLight(0xfff7f2, 1.45);
  fill.position.set(5, 5, -18);
  scene.add(fill);
  const ambient = new THREE.HemisphereLight(0xc1e9ff, 0x80587e, 1.53);
  scene.add(ambient, sun);
  const load = (key: keyof typeof GLB_ASSET_PATHS, h: number) =>
    loadNormalizedGlbScene(GLB_ASSET_PATHS[key], h, !decorate);
  const [world, sled, rider, fox, resident, lantern, stage] = await Promise.all([
    decorate ? undefined : landscape(scene),
    load('sledHero', 1),
    load('heroRider', 1.3),
    load('snowFoxMascot', 0.93),
    load('villageSpectator', 1.85),
    decorate ? null : load('villageLantern', 3.25),
    decorate?.(scene,body),
  ]).catch(error=>{
    disposeGlbObject(scene,!!decorate);
    releaseRenderer();
    throw error;
  });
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
  const kira = decorate ? new THREE.Group() : clone(hero);
  if (rider && sled) {
    playFirst(rider.object, rider.animations[0]);
    if (!decorate) playFirst(kira.children[1], rider.animations[0]);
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
  // Keep the original courier and scarf attached at the neck as the
  // rider leans about the seat. The runners stay on the collision plane.
  const seat=new THREE.Group(),upperBody=new THREE.Group();
  if(stage && rider && sled){
    seat.position.set(0,.45,-.23);
    upperBody.position.copy(seat.position).multiplyScalar(-1);
    upperBody.add(rider.object);
    seat.add(upperBody);
    hero.add(seat);
  }
  const heroScarf = decorate ? courierScarf(seat.parent?upperBody:hero) : scarf(hero, 0xec381d);
  const kiraScarf = decorate ? null : scarf(kira, 0x00ffef);
  const pivot = new THREE.Group();
  pivot.position.y = 0.8;
  hero.position.y = -0.8;
  pivot.add(hero);
  body.add(pivot);
  const blob = shadow(scene);
  const trailShadow = shadow(scene);
  const keeperShadow=resident && decorate ? shadow(scene) : null;
  keeperShadow?.scale.set(.54,1,.43);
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
  if (decorate) flame.visible=false;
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
  glowLine.visible = false;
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
  const embers = new THREE.BufferGeometry();
  const sparks = new THREE.BufferAttribute(new Float32Array(96 * 3), 3);
  embers.setAttribute('position', sparks);
  const trail = new THREE.Points(embers, new THREE.PointsMaterial({
    map:decorate ? glow.map : null,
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
  const drawGates = decorate ? undefined : gateView(scene);
  const spray = snowSpray(scene);
  const highFog = new THREE.Color(decorate ? 0xffe2c9 : 0xc9e1ef),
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
  let overlook = 0;
  let lastZ = -1;
  function render(r: Race, dt: number, lit: boolean, friend?: Pose) {
    clock = stage ? r.time+r.arrival : clock+dt;
    // Keep physics at 120 Hz. Only the backing buffer adapts to a busy
    // mobile GPU. Use a slow recovery threshold to avoid resize oscillation.
    if(stage && devicePixelRatio>1 && r.phase==='run' && dt>0 && dt<.15){
      elapsed+=dt;
      samples++;
      if(elapsed>=2){
        const fps=samples/elapsed;
        const next=clamp(resolution+(fps<28 ? -.125 : fps>56 ? .0625 : 0),.5,1);
        if(next!==resolution){ resolution=next; resize(); }
        elapsed=samples=0;
      }
    }
    const { z, x, high } = r;
    const crossingState=stage?.crossing();
    const journey=stage?.journey();
    const profile=r.variant?routes[r.variant]:null;
    const mark=profile?profile.survey(z):z;
    const cx=profile?(at:number)=>axis(profile,at):center;
    const cy=profile?(at:number)=>elevation(profile,at):altitude;
    const trackX=profile?(at:number,dx:number,upper:boolean)=>pathX(profile,at,dx,upper):roadX;
    const trackY=profile?(at:number,dx:number,upper:boolean)=>r.millGround
      ?crossingSurface(profile,at,dx,r.millGround):surface(profile,at,dx,upper,r.upper,r.onIce):roadY;
    const floor=profile?(at:number,dx:number)=>snow(profile,at,dx):ground;
    const ready = r.phase === 'ready';
    const arrived = r.phase === 'arrival' || r.phase === 'result';
    const ending = arrived && !r.sprint ? ease(0.1, 2.5, r.arrival) : 0;
    const runningStart = ready ? 0 : ease(0, 1.2, r.time);
    const daylight = 1 - ease(2380, 3470, mark);
    mist.visible = !decorate && z<530;
    mist.position.x = Math.sin(clock*0.16)*6;
    const cave = grotto(mark);
    const canyon = windowAt(mark, 1230, 2690, 210);
    scene
      .fog!.color.copy(highFog)
      .lerp(coldFog, canyon)
      .lerp(nightFog, 1 - daylight);
    (scene.fog as THREE.FogExp2).density = (decorate ? .0076 : .0043) + 0.0012 * canyon;
    sun.intensity = 0.95 + daylight * 1.28 - 0.75 * canyon - 1.15*cave;
    ambient.intensity = 1.02 + 0.64 * daylight - 0.88*cave;
    sun.color.setRGB(1, 0.56 + 0.32 * daylight, 0.31 + 0.4 * daylight);
    ambient.color.setRGB(0.49, 0.69 + 0.12 * daylight, 1);
    const loop=profile && r.detour ? loopPose(profile,r.detour,x) : null;
    const px = loop?.x ?? trackX(z, x, high),
      py = riderY(r);

    trail.visible = !loop && (!stage || !reducedMotion.matches) && r.phase === 'run' && (r.boost > 0 || r.surge > 0);
    if (trail.visible) {
      trail.material.size = stage ? .07 : r.surge > 0 ? 0.18 : 0.11;
      for (let i=0; i<sparks.count; i++) {
        const a = (clock*2.7 + i*0.618) % 1;
        const dz = 1 + 6*a;
        const dx = (i%2 ? 1 : -1)*(0.43 + a*(0.65+0.45*Math.sin(i)));
        const y = r.air ? py : trackY(z-dz,x,high);
        sparks.setXYZ(i,trackX(z-dz,x,high)+dx-r.vx*a*0.12,y+0.2+a*(0.95+Math.sin(7*i)),z-dz);
      }
      sparks.needsUpdate = true;
    }
    const pitchX = high || r.air ? 0 : x;
    const tangent = loop?.yaw ?? (profile
      ? Math.atan2(trackX(z+3,0,high)-trackX(z-3,0,high),6)
      : Math.atan2(cx(z+3)-cx(z-3),6));
    let slope = Math.atan2(cy(z - 3) - cy(z + 3), 6);
    if (profile && !r.air && (r.onIce || r.millGround==='logs' ||
        (crossingState && z>crossing.rampStart && z<profile.mill.start))) {
      slope = Math.atan2(trackY(z-1,x,high)-py,1);
    } else if (profile && r.air) {
      slope += .22 * (2*(z-r.lip)/r.jumpLength-1);
    } else if (profile && r.upper) {
      slope = Math.atan2(trackY(z-1,x,high)-trackY(z+1,x,high),2);
    }
    if(loop) slope=loop.pitch;
    const bank = r.onIce || loop ? 0 : Math.atan2(floor(z, pitchX + 0.2) - floor(z, pitchX - 0.2), 0.4);
    const bite = r.classic || r.air || arrived ? 0 : r.edge - r.vx / 19;
    const lean = clamp(bank * (stage ? .47 : .6) - r.vx * (stage?.012:.016) - bite * 0.14, -0.62, 0.62);
    const flare = r.phase === 'run' ? r.pressure * 0.6 + r.pulse * 1.6 + r.surge : 0;
    torch.scale.setScalar(0.81 + flare);
    lanternLight.intensity = 1.9 + flare * 4 + 8*cave;
    const kick = reducedMotion.matches || arrived ? 0 : Math.max(r.pulse, Math.min(1, r.surge));
    const motion=stage?.motion();
    const amplitude=reducedMotion.matches?0:1;
    if(motion && sled){
      seat.rotation.set(motion.pitch*amplitude,0,motion.lean*amplitude,'YXZ');
      seat.position.y=.45+motion.heave*.78*amplitude;
      sled.object.scale.y=.75+motion.heave*.37*amplitude;
    }
    body.position.set(px, py + 0.045 + (motion?.heave??0)*.24*amplitude, loop?.z??z);
    body.rotation.set(slope, tangent + r.vx * 0.013 + bite * 0.09, lean, 'YXZ');
    pivot.rotation.x = r.air ? r.spin * Math.PI * 2 : 0;
    blob.position.set(px, (loop?.y??trackY(z,x,high)) + 0.095, loop?.z??z);
    blob.rotation.set(slope, tangent, bank, 'YXZ');
    blob.material.opacity = r.air ? 0.26 : 0.68;
    let gap=0;
    if (!stage) {
      const opponent = friend ?? rival(r);
      kira.position.set(trackX(opponent.z, opponent.x, opponent.high), opponent.y + 0.08, opponent.z);
      kira.rotation.set(
        0.15 + (friend?.spin ?? 0)*Math.PI*2,
        Math.atan2(cx(opponent.z + 2) - cx(opponent.z - 2), 4),
        -opponent.x * 0.025,
        'YXZ',
      );
      gap = opponent.z - z;
      kira.visible = !arrived && (!ready || !!friend) && gap > -2 && gap < 260;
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
          const wx = trackX(point.z, point.x, point.high);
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
    }
    heroScarf(clock, arrived ? 0 : r.speed, r.vx, reducedMotion.matches, dt);
    kiraScarf?.(clock, r.speed);
    mixers.forEach((m) => m.update(dt));

    const atMill=crossingState && profile && z>crossing.approach && z<crossing.leverZ+12;
    const foxVisible = decorate ? z<80 || !!atMill : !r.sprint && (z < 105 || windowAt(z, 472, 990, 50) > 0 || z > FINISH - 185);
    foxBody.visible = foxBlob.visible = foxVisible;
    if (foxVisible) {
      const moving = atMill ? (crossingState.foxTravel>0 && crossingState.foxTravel<1) || (!crossingState.fox && r.speed>1) : !ready && !arrived;
      if (moving !== running) {
        running = moving;
        foxMixer.stopAllAction();
        const clip = moving ? run : idle;
        if (clip) foxMixer.clipAction(clip).play();
      }
      foxMixer.update(dt * (moving ? 1.6 : 1));
      const guiding = z > 450 && z < 1000;
      const fx = guiding
        ? -9.75 + ease(700,780,z)*2.15
        : clamp(x - 1.65 - ease(10, 110, z) * (1 - ease(3760, 3900, z)) * 7, -10.4, 9.4);
      const fz = guiding ? z + 11 : z + 1.45 + 2 * runningStart * (1 - ending);
      foxBody.position.set(cx(fz) + fx, floor(fz, fx), fz);
      foxBody.rotation.y = moving ? tangent : 2.28;
      foxBody.scale.setScalar(guiding ? 1.24*windowAt(z, 472, 990, 50) : 1);
      if (guiding) foxBody.position.y += Math.abs(Math.sin(clock * 7)) * 0.45;
      if(atMill) {
        const u=ease(0,1,crossingState.foxTravel);
        const foxZ=mix(Math.min(profile.mill.start-2,z+2),crossing.leverZ-2.45,u);
        const foxX=mix(clamp(x+2.35,-9,9),crossing.leverX+1.56,ease(0,.66,u))+.92*u**6;
        const leap=reducedMotion.matches?0:Math.sin(Math.PI*u)*1.32;
        const level=foxZ<profile.mill.start?floor(foxZ,foxX):cy(foxZ)+.95;
        foxBody.position.set(cx(foxZ)+foxX,level+leap+u**5*.72,foxZ);
        foxBody.rotation.y=moving?tangent:mix(2.86,1.38,u);
        foxBody.scale.setScalar((1.38+u*.62)*ease(crossing.approach,crossing.approach+19,z));
      }
      foxBlob.position.copy(foxBody.position);
      foxBlob.position.y += 0.05;
      foxBlob.rotation.x = slope;
    }

    if (resident) resident.object.visible = !r.sprint && mark > (stage?3865:3770);
    if (lantern) lantern.object.visible = !r.sprint && mark > 3770;
    if (!r.sprint) {
      const baseZ = r.end + 3.5;

      const mx = cx(baseZ) + 1.45;
      const my = floor(baseZ, 1.45);
      if (resident) {
        resident.object.position.set(mx, my, baseZ);
        resident.object.rotation.y = Math.PI + 0.27;
        if(keeperShadow){
          keeperShadow.visible=resident.object.visible;
          keeperShadow.position.set(mx,my+.067,baseZ);
          keeperShadow.material.opacity=.76;
        }
      }
      lantern?.object.position.set(mx + 1.44, my, baseZ);
      bulb.position.set(mx + 1.44, my + 2.52, baseZ);
      bulb.visible = !stage && (lit || r.arrival > 1.25);
      welcome.intensity = lit ? 28 : 42 * ease(1.15, 1.6, r.arrival);
    } else bulb.visible = false;
    summitFire.visible = !stage && z>3600 && (lit || r.arrival>0.4);
    summitFire.scale.setScalar((lit ? 14 : 19*ease(.4,1.25,r.arrival))+1.4*Math.sin(clock*5));
    beacon.visible = lit && z > 125 && z < 461;
    beacon.scale.setScalar(10 + 2 * Math.sin(clock * 3));
    drawGates?.(r);
    world?.(z, clock, r.earned);
    spray(r,clock,body.position,stage?tangent:0,stage?.landingAge()??-1,!!stage && reducedMotion.matches);

    const farX = trackX(z + 22, x * 0.8, high || !!stage?.aimForBridge());
    const rush = r.slalom && !reducedMotion.matches && !arrived ? runningStart * ease(34, 91, r.speed) : 0;
    const crest = reducedMotion.matches ? 0 : windowAt(z,160,410,85);
    const millView = profile ? windowAt(z,profile.mill.start-104,profile.mill.lip+48,72) : 0;
    const hookView=profile ? windowAt(z,profile.pine-151,profile.pine+30,52) : 0;
    const snowView=journey?windowAt(mark,2802,2967,49):0;
    const highView=profile ? windowAt(z,profile.fork.lip-107,profile.fork.lip+130,79) : 0;
    const fallsView=profile ? windowAt(mark,2145,2305,69) : 0;
    const dockView=profile ? windowAt(mark,3500,3685,54) : 0;
    const height = py + snowView*1.83 + hookView*1.25 + highView*.74 + .84*dockView + (stage ? 3.81 : 3.95) + 1.04 * millView + 2.45*crest - kick * 0.42 - rush * 0.52;
    const grade = (cy(z + 22) - cy(z)) / 22;
    const flight = r.air ? Math.sin(Math.PI * clamp((z-r.lip)/r.jumpLength,0,1)) : 0;
    if (lastZ < 0 || Math.abs(z - lastZ) > 26 || ready) {
      cameraY=height;
      if(stage){
        roll=0;
        currentFov=ready?54:59;
      }
    }
    cameraY = mix(cameraY, height, 1 - Math.exp(-dt * 21));
    lastZ = z;
    const distance = (mix(5.8, stage ? 6.7 : 7.8, runningStart)+snowView*3.1) * Math.max(1, 0.52 / camera.aspect);
    const camZ = z - Math.cos(tangent) * distance;
    const camFloor = trackY(camZ, x, high) + 1.8;
    view.set(px - Math.sin(tangent)*distance - .43 * millView, Math.max(cameraY,camFloor), camZ);
    aim.set(farX + 4.53*snowView + 2.56*millView + 2.62*hookView - 1.3*highView + 2.8*fallsView - 3.85*dockView,
      py+grade*22-.8-flight*2.6-1.6*millView-2.3*hookView-1.4*highView,z+22);

    if(crossingState && profile) {
      const look=windowAt(z,crossing.approach,profile.mill.lip+12,35)*(1-ease(0,28,r.speed));
      overlook=mix(overlook,look,reducedMotion.matches?1:1-Math.exp(-dt*5.6));
      // Rise behind the sled when it parks. Keep its silhouette below
      // the river and the three selectable mechanisms above it.
      const back=22*Math.max(1,.46/camera.aspect);
      view.x=mix(view.x,cx(z-back)+x*.76,overlook);
      view.z=mix(view.z,z-back,overlook);
      view.y=mix(view.y,cy(z)+back*.615,overlook);
      aim.x=mix(aim.x,cx(z+31)+x*.09,overlook);
      aim.y=mix(aim.y,cy(z+31)+.8,overlook);
      aim.z=mix(aim.z,z+31,overlook);
    }

    if(journey && profile && z>profile.yard.split-80 && z<profile.yard.split) {
      const survey=windowAt(z,profile.yard.split-80,profile.yard.split,24)*(1-ease(0,33,r.speed));
      const back=17*Math.max(1,.46/camera.aspect);
      view.x=mix(view.x,px-(px-cx(z))*.21,survey);
      view.z=mix(view.z,z-back,survey);
      view.y=mix(view.y,cy(z)+back*.52,survey);
      aim.x=mix(aim.x,cx(profile.yard.gate)-4.5,survey);
      aim.y=mix(aim.y,cy(profile.yard.gate)+2.6,survey);
      aim.z=mix(aim.z,profile.yard.gate,survey);
    }
    if(journey && profile && journey.mirror.phase!=='idle' && Math.abs(z-profile.fork.merge)<52) {
      const survey=1-ease(0,37,r.speed);
      const back=17*Math.max(1,.46/camera.aspect);
      view.x=mix(view.x,px+1,survey);
      view.z=mix(view.z,z-back,survey);
      view.y=mix(view.y,cy(z)+back*.38,survey);
      aim.x=mix(aim.x,cx(profile.fork.merge+43)+4.2,survey);
      aim.y=mix(aim.y,cy(profile.fork.merge+43)+6.61,survey);
      aim.z=mix(aim.z,profile.fork.merge+43,survey);
    }
    if (loop && profile) {
      const bend=windowAt(r.detour,0,Math.PI*60,15);
      const vertical=py+3.81;
      cameraY=vertical;
      view.set(px-Math.sin(tangent)*distance,vertical,loop.z-Math.cos(tangent)*distance);
      aim.set(px+Math.sin(tangent)*16+Math.cos(tangent)*bend*1.27,
        py-2.85-1.05*loop.pitch,loop.z+Math.cos(tangent)*16-Math.sin(tangent)*bend*1.27);
    }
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
    if(journey && profile && z>r.end-55 && !loop) {
      // Frame the actual socket and the lens together, even on a tall
      // phone. Turn across the bay only after the lamp has come alive.
      const close=ease(r.end-55,r.end-12,z);
      const pier=cx(r.end),level=cy(r.end),head=cx(r.end+53)+2.5;
      const tug=shipPose(r.arrival,reducedMotion.matches);
      const reveal=reducedMotion.matches?Number(r.arrival>=2.55):ease(1.13,3.54,r.arrival);
      const lift=reducedMotion.matches?0:ease(.06,1.42,r.arrival);
      const back=19.5*Math.max(1,.44/camera.aspect);
      view.x=mix(view.x,mix(px-.72,head+19,reveal),close);
      view.z=mix(view.z,mix(z-back,r.end+5-Math.max(0,.48-camera.aspect)*85,reveal),close);
      view.y=mix(view.y,level+mix(4.09+3.22*lift,6.52,reveal),close);
      aim.x=mix(aim.x,mix(pier+1.35,head+tug.x,reveal),close);
      aim.y=mix(aim.y,level+mix(5.15+5.4*lift,2.7,reveal),close);
      aim.z=mix(aim.z,mix(r.end+8,r.end+53+tug.z,reveal),close);
    } else if (ending && crossingState) {
      aim.y+=ending*1.6;
    } else if (ending && decorate) {
      view.lerp(new THREE.Vector3(px-1.68,py+4.2,z-17),ending);
      aim.lerp(new THREE.Vector3(cx(z+6)+.76,py+11.25,z+15),ending);
    } else if (ending) {
      view.lerp(new THREE.Vector3(px - 0.3, py + 2.05, z - 9.65), ending);
      aim.lerp(new THREE.Vector3(cx(z + 2) + 0.6, py + 1.04, z + 2), ending);
    }
    const portraitFov = ready ? 54 : arrived ? 55 : r.boost > 0 ? 70 + kick * 6 : 62 + rush * 4;
    const inspection=overlook*clamp((camera.aspect-.39)*80,0,9);
    const fov = ((stage && !arrived && !ready ? 59 + 3*kick : portraitFov) + 7*snowView + 4*millView + 5*crest + 4*(hookView+highView+fallsView+dockView) - inspection + (reducedMotion.matches ? 0 : flight*3)) * Math.min(1, Math.max(0.76, 1.4 / camera.aspect));
    currentFov = mix(currentFov, fov, 1 - Math.exp(-dt * 6));
    camera.fov = currentFov;
    camera.updateProjectionMatrix();
    camera.position.copy(view);
    camera.up.set(0, 1, 0);
    camera.lookAt(aim);
    roll = mix(roll, r.phase === 'run' && !reducedMotion.matches ? lean * 0.15 : 0, 1 - Math.exp(-dt * 7));
    camera.rotateZ(roll);
    sky?.(camera, z, clock);
    if (stage) {
      kira.visible = wake.visible = trailShadow.visible = false;
      stage.update(camera,reducedMotion.matches);
    }
    renderer.render(scene, camera);
    if(stage) return null;
    projected.copy(kira.position);
    projected.y += 2.45;
    projected.project(camera);
    return kira.visible && gap > 3 && gap < 62
      ? { left: (1 + projected.x) * 50, top: (1 - projected.y) * 50 }
      : null;
  }

  renderer.compile(scene, camera);
  return {
    render,
    resize,
    stats: () => ({ ...renderer.info.render, ...renderer.info.memory }),
    dispose: () => {
      stage?.dispose();
      thread.dispose();
      glowLine.material.dispose();
      glow.map?.dispose();
      glow.dispose();
      vapor.dispose();
      disposeGlbObject(scene,!!decorate);
      scene.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) obj.dispose();
        if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
        if (obj instanceof THREE.Points) {
          obj.geometry.dispose();
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
      releaseRenderer();
    },
  };
}
