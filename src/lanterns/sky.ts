import * as THREE from 'three';
import { createRng } from '../data/gameData';
import { ease } from './course';

export function alpineSky(scene: THREE.Scene, winter = false) {
  const sky = new THREE.Group();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { clock: { value: 0 }, dusk: { value: 0 } },
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform float dusk, clock;
      void main(){
        vec3 d = normalize(dir);
        vec3 sun = normalize(vec3(.27, .165, 1.));
        float dist = length(d - sun);
        vec3 horizon = mix(vec3(1., .81, .57), vec3(.16, .075, .19), dusk);
        vec3 blue = mix(vec3(.065, .37, .79), vec3(.006, .014, .072), dusk);
        vec3 c = mix(horizon, blue, smoothstep(-.08, .44, d.y));
        c += vec3(1., .60, .21) * (.025 / (.022 + dist)) * (1. - dusk);
        c = mix(c, mix(vec3(2., 1.85, 1.35),vec3(.83,.94,1.),dusk), 1. - smoothstep(.036, .038, dist));
        float u = atan(d.x,d.z);
        float waves = sin(6.*u + clock*.15) + 0.42*sin(16.*u-clock*.22);
        float veil = d.y - .24 - waves*.068;
        float folds = .66 + .21*sin(63.*u+waves*6.) + .13*cos(122.*u-waves);
        float curtain = smoothstep(-.018,.024,veil)*exp(-max(0.,veil)*8.);
        c += dusk * folds * curtain * mix(vec3(.055,.81,.58),vec3(.25,.07,.61),smoothstep(.0,.17,veil));
        vec2 cell = floor(vec2(u,d.y)*360.);
        float star = fract(sin(dot(cell,vec2(35.18,7.37)))*917.24);
        c += vec3(step(.997,star)*dusk*smoothstep(.04,.23,d.y)*.65);
        float cloud = sin(u*11.+sin(d.y*42.)) + sin(62.*d.y+u*5.);
        c += vec3(.32,.23,.21) * smoothstep(.3,1.96,cloud) * (1.-dusk);
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(970, 42, 24), skyMat);
  dome.renderOrder = -5;
  sky.add(dome);

  // Angular ridge profiles with separate sunlit, shaded and snow faces.
  const rng = createRng(7489);
  for (let layer = 0; layer < 2; layer++) {
    const positions: number[] = [];
    const colors: number[] = [];
    const step = winter ? 0.006 : 0.033;
    const ring: THREE.Vector3[][] = [];
    for (let i = 0; i < (winter ? 660 : 120); i++) {
      const angle = -1.96 + i * step;
      const radius = 580 - 140 * layer;
      const ridge = winter
        ? 0.067 - layer * 0.083 + 0.055*Math.cos(8*angle+layer*2)
          + 0.017*Math.cos(31*angle) + 0.007*Math.sin(81*angle) + 0.004*rng()
        :
        (0.09 +
          (1 - Math.abs(Math.sin(angle * 4 + layer))) * 0.29 +
          0.028 * Math.cos(angle * 16 + 2 * layer) +
          rng() * 0.028) *
          (0.38 + 0.62 * Math.min(1, Math.abs(angle - 0.23) * 2)) -
        layer * 0.11;
      const column: THREE.Vector3[] = [];
      for (let j = 0; j <= 4; j++) {
        if (winter) {
          // Continuous contours fading into the snowy valley haze.
          column.push(new THREE.Vector3(Math.sin(angle)*radius,
            radius * (ridge - j*0.17), Math.cos(angle)*radius));
          continue;
        }
        const r = radius - (28 + rng() * 15) * j;
        column.push(
          new THREE.Vector3(
            Math.sin(angle + 0.043 * j * Math.sin(6*angle+layer)) * r,
            radius * (ridge - j * 0.137 - rng() * 0.046),
            Math.cos(angle + 0.043 * j * Math.sin(6*angle+layer)) * r,
          ),
        );
      }
      ring.push(column);
    }
    const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, snowy: boolean) => {
      const tint = snowy ? [0xffedcf, 0xbed4eb] : [0x6a87ab, 0x364f77];
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const shade = new THREE.Color(tint[normal.x > 0 ? 0 : 1]);

      shade.lerp(new THREE.Color(0xfcd5bc), layer ? 0.04 : 0.21);
      for (const p of [a, b, c]) {
        positions.push(p.x, p.y, p.z);
        if (winter) {
          const altitude = p.y/(580-140*layer);
          shade.setHex(layer ? 0x526388 : 0x9b9abe).lerp(new THREE.Color(0xc3cae2),
            1-ease(-0.25,0.12,altitude));
        }
        colors.push(shade.r, shade.g, shade.b);
      }
    };
    for (let i = 1; i < ring.length; i++) {
      for (let j = 0; j < 4; j++) {
        const a = ring[i - 1],
          b = ring[i];
        face(a[j], b[j], a[j + 1], !layer && j === 0);
        face(b[j], b[j + 1], a[j + 1], !layer && j === 0 && rng() > 0.4);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const peaks = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        fog: false,
        depthWrite: false,
      }),
    );
    peaks.renderOrder = -4 + layer;
    sky.add(peaks);
  }
  scene.add(sky);
  return (camera: THREE.Camera, z: number, clock: number) => {
    skyMat.uniforms.clock.value = clock;
    sky.position.copy(camera.position);
    const dusk = ease(2240, 3400, z);
    skyMat.uniforms.dusk.value = dusk;
    for (let i = 1; i < sky.children.length; i++) {
      const mountain = sky.children[i] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      mountain.material.color.setRGB(1 - 0.68 * dusk, 1 - 0.73 * dusk, 1 - 0.52 * dusk);
    }
  };
}
