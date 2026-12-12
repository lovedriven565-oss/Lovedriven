import * as THREE from 'three';
import { createRng } from '../data/gameData';
import { ease } from './course';

export function alpineSky(scene: THREE.Scene) {
  const sky = new THREE.Group();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { dusk: { value: 0 } },
    vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform float dusk;
      void main(){
        vec3 d = normalize(dir);
        vec3 sun = normalize(vec3(.27, .165, 1.));
        float dist = length(d - sun);
        vec3 horizon = mix(vec3(1., .81, .57), vec3(1., .37, .19), dusk);
        vec3 blue = mix(vec3(.065, .37, .79), vec3(.028, .038, .16), dusk);
        vec3 c = mix(horizon, blue, smoothstep(-.08, .44, d.y));
        c += vec3(1., .60, .21) * (.025 / (.022 + dist)) * (1. - dusk);
        c = mix(c, vec3(2., 1.85, 1.35), 1. - smoothstep(.036, .038, dist));
        float cloud = sin(d.x*19. + sin(d.y*51.)) + sin(55.*d.y + d.x*8.);
        c += .105 * smoothstep(.68, 1.96, cloud) * smoothstep(.43,.06+0.38, .6-d.y);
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
    const step = 0.033;
    const ring: THREE.Vector3[][] = [];
    for (let i = 0; i < 120; i++) {
      const angle = -1.96 + i * step;
      const radius = 580 - 140 * layer;
      const ridge =
        (0.09 +
          Math.abs(Math.sin(angle * 6 + layer)) * 0.235 +
          0.068 * Math.cos(angle * 23 + 2 * layer) +
          rng() * 0.06) *
          (0.38 + 0.62 * Math.min(1, Math.abs(angle - 0.23) * 2)) -
        layer * 0.11;
      const column: THREE.Vector3[] = [];
      for (let j = 0; j <= 4; j++) {
        const r = radius - (16 + rng() * 22) * j;
        column.push(
          new THREE.Vector3(
            Math.sin(angle) * r,
            radius * (ridge - j * 0.137 - rng() * 0.046),
            Math.cos(angle) * r,
          ),
        );
      }
      ring.push(column);
    }
    const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, snowy: boolean) => {
      const tint = snowy ? [0xffedcf, 0xbed4eb] : [0x9db4cb, 0x6685a4];
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const shade = new THREE.Color(tint[normal.x > 0 ? 0 : 1]);
      shade.lerp(new THREE.Color(0xfcd5bc), layer ? 0.05 : 0.35);
      for (const p of [a, b, c]) {
        positions.push(p.x, p.y, p.z);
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
  return (camera: THREE.Camera, z: number) => {
    sky.position.copy(camera.position);
    const dusk = ease(2240, 3400, z);
    skyMat.uniforms.dusk.value = dusk;
    for (let i = 1; i < sky.children.length; i++) {
      const mountain = sky.children[i] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      mountain.material.color.setRGB(1 - 0.68 * dusk, 1 - 0.73 * dusk, 1 - 0.52 * dusk);
    }
  };
}
