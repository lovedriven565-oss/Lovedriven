import * as T from 'three';
import { center, ground, guide, MILL_RAMP, rampHalfWidth, rampHeight } from './course';
import type { Order } from './order';

// The last 24 m share the physical takeoff profile. The approach curves into it.
export function creek(scene: T.Scene) {
  const geometry = new T.BufferGeometry();
  const positions: number[] = [], profile: number[] = [], indices: number[] = [];
  for (let i = 0; i <= 60; i++) {
    const z = MILL_RAMP - 60 + i;
    const bend = Math.max(0, 36 - i) / 36;
    const lane = guide(MILL_RAMP) - 4 * bend * bend;
    for (let j = 0; j <= 32; j++) {
      const x = j - 12;
      positions.push(center(z) + x, ground(z, Math.min(11, x)) + .12, z);
      profile.push(x - lane, rampHeight(z, x), i);
      const n = i * 33 + j;
      if (i && j) indices.push(n-34, n-1, n, n-34, n, n-33);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('profile', new T.Float32BufferAttribute(profile, 3));
  geometry.setIndex(indices);
  const uniforms = { clock: {value: 0}, freeze: {value: 0}, width: {value: rampHalfWidth} };
  const material = new T.ShaderMaterial({
    uniforms, side: T.DoubleSide,
    vertexShader: `
      attribute vec3 profile;
      uniform float freeze, clock, width;
      varying vec2 st;
      varying float front;
      void main(){
        st=profile.xz;
        front=freeze-st.y-abs(st.x)*.8;
        float solid=smoothstep(0.,8.,front);
        float waves=sin(st.x*2.+clock*4.)*sin(st.y*1.6-clock*3.);
        vec3 p=position;
        p.y+=profile.y*solid+.06*waves*(1.-solid*(1.-smoothstep(width,width+1.,abs(st.x))));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying float front;
      uniform float clock, width;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*.1031);
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float grain=noise(st*1.8);
        float bank=st.y-5.+3.*sin(st.x*.68)+grain;
        if(bank<0.) discard;
        vec2 flow=st*vec2(.65,1.3)+vec2(clock*1.7,-clock*2.);
        float swell=noise(flow+noise(flow*.55)*2.);
        float froth=smoothstep(.64,.9,swell+.17*grain+.2*(1.-smoothstep(0.,2.,bank)));
        vec3 water=mix(vec3(.006,.045,.095),vec3(.02,.38,.42),swell);
        water=mix(water,vec3(.78,.97,1.),froth);
        float d=abs(st.x);
        float rim=smoothstep(width-.8,width,d);
        float vein=1.-smoothstep(.0,.055,abs(noise(st*.85)+grain*.15-.59));
        float lines=pow(abs(sin(st.x*8.+grain*.5)),18.);
        vec3 ice=mix(vec3(.015,.39,.62),vec3(.26,.86,1.),noise(st*vec2(2.,.18)));
        ice+=vec3(.42,.52,.56)*(rim+.5*vein+.26*lines);
        float edge=front+grain*2.;
        ice+=1.-smoothstep(2.,9.,edge);
        float solid=smoothstep(0.,3.,edge)*(1.-smoothstep(width,width+1.,d));
        gl_FragColor=vec4(mix(water,ice,solid),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(geometry, material);
  scene.add(mesh);
  return (o: Order) => {
    mesh.visible = o.race.z > 640 && o.race.z < 920;
    uniforms.clock.value = o.race.time;
    uniforms.freeze.value = o.ice ? Math.min(76, (o.race.time - o.iceTime) * 170) : 0;
  };
}
