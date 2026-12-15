import * as T from 'three';
import { ease, grotto, windowAt } from '../course';
import type { Route } from './profile';

export const root = '/models/beacon/';
export type Light = ReturnType<typeof alpineLight>;
export function alpineLight(scene:T.Scene) {
  const loader = new T.TextureLoader();
  const grain = loader.load(root+'grain.jpg');
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.anisotropy=4;
  const peaks = loader.load(root+'peaks.jpg');
  peaks.colorSpace=T.SRGBColorSpace;
  peaks.wrapS=T.MirroredRepeatWrapping;
  const firs = loader.load(root+'firs.webp');
  firs.colorSpace=T.SRGBColorSpace;
  const uniforms = {
    beam:{value:new T.Vector4()}, grain:{value:grain}, peaks:{value:peaks}, firs:{value:firs},
    mist:{value:scene.fog!.color}, dusk:{value:0}, cave:{value:0}, clock:{value:0},
  };
  const backdrop=new T.Mesh(new T.SphereGeometry(860,20,12),new T.ShaderMaterial({
    depthWrite:false,side:T.BackSide,uniforms,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform sampler2D peaks;
      uniform float dusk,clock;
      void main(){
        vec3 d=normalize(dir);
        float a=atan(d.x,d.z);
        vec2 uv=vec2(.5+a/3.2,(.5233+d.y)/1.3333);
        vec3 c=texture2D(peaks,uv).rgb;
        float high=smoothstep(.04,.31,d.y);
        c=mix(c*vec3(.68,.77,.94),c*vec3(.95,.97,1.08),high);
        float solar=length(vec2(a-.16,d.y-.219));
        c+=vec3(.71,.32,.073)*exp(-25.*solar)+vec3(3.,1.62,.65)*(1.-smoothstep(.007,.016,solar));
        float sky=smoothstep(.03,.44,d.y);
        float star=fract(sin(dot(floor(vec2(a,d.y)*430.),vec2(35.18,7.37)))*917.24);
        vec3 evening=c*vec3(.11,.18,.38)+vec3(.066,.022,.054)*(1.-sky);
        evening+=vec3(.62,.67,.91)*step(.997,star)*sky;
        float ribbon=d.y-.34-.065*sin(a*7.+clock*.1);
        evening+=vec3(.027,.22,.21)*smoothstep(-.04,.02,ribbon)*exp(-max(0.,ribbon)*15.)*(.72+.28*sin(a*68.));
        gl_FragColor=vec4(mix(c,evening,dusk),1.);
        #include <colorspace_fragment>
      }`
  }));
  backdrop.renderOrder=-5;
  scene.add(backdrop);
  function update(p:Route,z:number,t:number,camera:T.Camera) {
    backdrop.position.copy(camera.position);
    const mark=p.survey(z);
    const dusk=uniforms.dusk.value=ease(2570,3770,mark);
    const cave=uniforms.cave.value=grotto(mark);
    uniforms.clock.value=t;
    const shade=windowAt(mark,1590,2700,230);
    uniforms.mist.value.setRGB(.63-.32*shade-.54*dusk, .72-.29*shade-.58*dusk, .85-.28*shade-.57*dusk)
      .multiplyScalar(1-.65*cave);
  }
  return {uniforms,update,dispose:()=>{grain.dispose();peaks.dispose();firs.dispose();}};
}

export const atmosphere = `
  uniform sampler2D grain;
  uniform float clock, dusk, cave;
  uniform vec3 mist;
  uniform vec4 beam;
  vec3 air(vec3 color, vec3 point){
    if(beam.w>0.) {
      vec2 toPoint=point.xz-beam.xy;
      float radius=length(toPoint);
      float facing=dot(toPoint/max(radius,.001),vec2(sin(beam.z),cos(beam.z)));
      float spill=smoothstep(.909,.997,facing)*smoothstep(4.,19.,radius);
      float bounce=exp(-radius*.047);
      color+=beam.w*(spill*.48+bounce*.37)*vec3(.91,.43,.105)*(.39+.91*color);
    }
    float dist=length(point-cameraPosition);
    float haze=1.-exp(-dist*dist*(.000021+.00009*cave));
    // Keep nearby shadow colours saturated. Only the distant layers pick
    // up the blue of the suspended snow.
    return mix(max(vec3(.002),color*(1.045-.043*dusk)-.009),mist,haze*.89);
  }
`;
