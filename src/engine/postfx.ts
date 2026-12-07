import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SpeedFxShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSpeed: { value: 0 },
    uBoost: { value: 0 },
    uVignette: { value: 0.42 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uSpeed;
    uniform float uBoost;
    uniform float uVignette;
    uniform float uAspect;

    void main() {
      vec2 uv = vUv;
      vec2 center = vec2(0.5, 0.44);
      vec2 toCenter = center - uv;
      vec2 aspectFix = vec2(uAspect, 1.0);
      float dist = length(toCenter * aspectFix);

      float blurAmt = clamp(uSpeed * 0.55 + uBoost * 0.5, 0.0, 1.0) * smoothstep(0.12, 0.62, dist);
      vec3 col = vec3(0.0);
      float total = 0.0;
      const int TAP_COUNT = 6;
      for (int i = 0; i < TAP_COUNT; i++) {
        float t = float(i) / float(TAP_COUNT - 1);
        float w = 1.0 - t * 0.5;
        vec2 offset = toCenter * t * blurAmt * 0.075;
        col += texture2D(tDiffuse, uv + offset).rgb * w;
        total += w;
      }
      col /= total;

      float caAmt = (uSpeed * 0.5 + uBoost * 0.9) * 0.0035 * smoothstep(0.1, 0.5, dist);
      if (caAmt > 0.0001) {
        vec2 caOffset = normalize(toCenter + vec2(0.0001)) * caAmt;
        col.r = texture2D(tDiffuse, uv + toCenter * blurAmt * 0.02 + caOffset).r;
        col.b = texture2D(tDiffuse, uv + toCenter * blurAmt * 0.02 - caOffset).b;
      }

      float vig = 1.0 - smoothstep(0.34, 0.92, dist * (1.0 + uVignette * 0.5));
      col *= mix(1.0, vig, uVignette);

      col += vec3(0.45, 0.75, 1.0) * uBoost * 0.06 * smoothstep(0.25, 0.75, dist);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export interface PostFx {
  composer: EffectComposer;
  setSpeedFx: (speedNorm: number, boost: number) => void;
  setSize: (w: number, h: number) => void;
  dispose: () => void;
}

export function createPostFx(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): PostFx {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const q = new URLSearchParams(window.location.search);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    Number(q.get('bstr') ?? 0.18),
    0.5,
    Number(q.get('bthr') ?? 1.0)
  );

  // Chroma-gated high pass: белый снег не должен светиться — он ахроматичен,
  // а эмиссивные кристаллы/аврора/огни насыщены цветом. Без этого bloom
  // выжигает всю сцену, т.к. luminance снега в linear HDR достигает 2–3.
  const hp = bloom.materialHighPassFilter;
  hp.fragmentShader = /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 defaultColor;
    uniform float defaultOpacity;
    uniform float luminosityThreshold;
    uniform float smoothWidth;

    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D( tDiffuse, vUv );

      float v = luminance( texel.xyz );
      float mx = max( texel.r, max( texel.g, texel.b ) );
      float mn = min( texel.r, min( texel.g, texel.b ) );
      float chroma = mx - mn;

      vec4 outputColor = vec4( defaultColor.rgb, defaultOpacity );

      float lumAlpha = smoothstep( luminosityThreshold, luminosityThreshold + 0.35, v );
      float chromaAlpha = smoothstep( 0.12, 0.4, chroma );

      gl_FragColor = mix( outputColor, texel, lumAlpha * chromaAlpha );
    }
  `;
  hp.needsUpdate = true;

  if (q.get('bare') !== '1') composer.addPass(bloom);

  const speedPass = new ShaderPass(SpeedFxShader);
  speedPass.uniforms.uAspect.value = width / height;
  if (q.get('bare') !== '1') composer.addPass(speedPass);

  composer.addPass(new OutputPass());

  return {
    composer,
    setSpeedFx: (speedNorm, boost) => {
      speedPass.uniforms.uSpeed.value = speedNorm;
      speedPass.uniforms.uBoost.value = boost;
    },
    setSize: (w, h) => {
      composer.setSize(w, h);
      bloom.setSize(w, h);
      speedPass.uniforms.uAspect.value = w / h;
    },
    dispose: () => {
      composer.dispose();
      bloom.dispose();
    },
  };
}
