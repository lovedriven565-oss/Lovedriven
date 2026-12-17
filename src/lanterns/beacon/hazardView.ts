import * as T from 'three';
import { createRng } from '../../data/gameData';
import { clamp, ease } from '../course';
import type { Order } from '../order';
import { forecast, slide, slideWidth } from './wave';
import type { Obstacle } from './hazards';
import { atmosphere, type Light } from './light';
import type { Route } from './profile';
import { pathX, surface } from './surface';

// The arrows and the shadow are draped over the collision surface. The two
// halves meet at exactly the X that inPass() tests on the crossing step.
function warning(p:Route,h:Obstacle) {
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let i=0;i<=26;i++){
    const z=h.z-48+i*2;
    for(let j=0;j<=16;j++){
      const side=j<8?-1:1;
      const x=h.safe*(h.margin+(j-8)/8*(10.97-side*h.margin));
      const k=pos.length/3;
      pos.push(pathX(p,z,x),surface(p,z,x)+.09,z);
      uv.push(h.safe*x-h.margin,z-h.z);
      if(i && j) idx.push(k-18,k-1,k,k-18,k,k-17);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  return new T.Mesh(geo,new T.ShaderMaterial({
    depthWrite:false,transparent:true,side:T.DoubleSide,
    uniforms:{progress:{value:0},safe:{value:0},offset:{value:0}},
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float progress,safe,offset;
      void main(){
        float x=st.x+offset,z=st.y;
        float fade=smoothstep(-48.,-37.,z)*(1.-smoothstep(1.,4.,z));
        float w=fwidth(z)*.57;
        float chevron=abs(mod(z+abs(x-4.1)*.92+5.,11.)-5.5);
        float mark=(1.-smoothstep(.69,.88+w,chevron))*(1.-smoothstep(2.45,2.87,abs(x-4.1)));
        float outline=(1.-smoothstep(1.16,1.58+w,chevron))*(1.-smoothstep(2.94,3.28,abs(x-4.1)));
        float boundary=1.-smoothstep(.072,.24+fwidth(x),abs(x-.25));
        float danger=(1.-smoothstep(-.04,.12,x))*(1.-safe);
        float shadow=1.-smoothstep(.2,19.-progress*6.,abs(z));
        float bars=1.-smoothstep(.37,.84+w,abs(mod(z-x*.8,4.)-2.));
        float band=1.-smoothstep(.04,.34,abs(x+.16));
        vec3 blue=mix(vec3(.003,.084,.173),vec3(.002,.021,.068),outline);
        blue=mix(blue,vec3(.23,1.,.94),max(mark,boundary));
        vec3 orange=mix(vec3(.22,.009,.031),vec3(1.,.165,.029),bars*.72+band);
        vec3 c=mix(blue,orange,danger);
        float a=mix(.48+.42*outline+.24*mark+.52*boundary,.16+band*.78+shadow*(.55+.28*bars)+bars*.19,danger);
        gl_FragColor=vec4(c,clamp(a*fade,0.,.97));
        #include <colorspace_fragment>
      }`
  }));
}

// One draw per fall. Ice tips accelerate down from the roof. Powder rolls
// across the shoulder, so the two hazards have different silhouettes.
function falling(p:Route,h:Obstacle,light:Light) {
  const ice=h.kind==='ice';
  const random=createRng(h.z*11+79);
  const pos:number[]=[],seeds:number[]=[],idx:number[]=[];
  if(ice) {
    for(let j=0;j<16;j++){
      const center=h.safe*(h.margin-.77-(j%8)*1.48);
      const z=h.z+(j<8?-1.35:1.55)+random()*1.9;
      const bottom=surface(p,z,center)-.72;
      const height=11.2+random()*8.5, width=.86+random()*.65;
      const pre=pos.length/3;
      const randomPeak=random()*3.6;
      const tilt=(random()-.5)*1.8;
      const spin=random()*Math.PI;
      for(const [k,u] of [0,.16,.63,.94,1].entries()){
        for(let i=0;i<7;i++){
          const a=spin+2*Math.PI*i/7;
          const radius=width*(.03+Math.pow(u,.57))*(.8+random()*.43);
          const x=center+tilt*u+radius*Math.cos(a);
          pos.push(pathX(p,z,x),bottom+height*u,z+Math.sin(a)*radius);
          seeds.push(height,10+randomPeak,u);
          if(!k) continue;
          const a0=pre+7*(k-1)+i,a1=pre+7*(k-1)+(i+1)%7;
          idx.push(a0,a0+7,a1,a1,a0+7,a1+7);
          if(k===4&&i>0&&i<6) idx.push(pre+28,a0+7,a1+7);
        }
      }
    }
  } else {
    // A continuous tongue of wind slab moves down the bank. The taper
    // stays buried in the snow along both flanks, even on a steep slope.
    const rows=24,columns=20;
    for(let i=0;i<=rows;i++){
      const d=i/rows;
      const front=(1-d)**2;
      for(let j=0;j<=columns;j++){
        const w=j/columns*2-1;
        const radius=Math.sqrt(1-w*w);
        const x=h.safe*(h.margin-22*d-1.6*w*w);
        const z=h.z+w*(2.94+6*d)+1.85*w*d+Math.sin(d*9)*.58;
        const surge=Math.sin(6*w+3*d)*.66+Math.cos(11*w-17*d)*.47;
        const crest=Math.sin(Math.pow(d,.6)*Math.PI);
        const depth=radius*(crest*6.9+surge+random()*.72+front*.85);
        const y=surface(p,z,x)-.91+depth;
        const k=pos.length/3;
        pos.push(pathX(p,z,x),y,z);
        seeds.push(-h.safe*(16-9*d),1.6+d*3,depth);
        if(i&&j)idx.push(k-columns-2,k-1,k,k-columns-2,k,k-columns-1);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('flight',new T.Float32BufferAttribute(seeds,3));
  geo.setIndex(idx);
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    side:T.DoubleSide,defines:ice?{FROZEN:1}:{},
    uniforms:{...light.uniforms,progress:{value:0},burst:{value:0}},
    vertexShader:`
      attribute vec3 flight;
      uniform float progress,burst;
      varying vec3 world;
      varying float local;
      void main(){
        world=position;
        local=flight.z;
        #ifdef FROZEN
          // Keep the root inside the gallery when the tip is raised.
          world.y+=(flight.y+local*(18.-flight.x-flight.y))*(1.-progress*progress);
          world.y+=burst*(local*3.-8.);
        #else
          world.xy+=flight.xy*(1.-progress);
          world.y-=burst*6.;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world;
      varying float local;
      uniform float burst;
      void main(){
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        vec3 eye=normalize(cameraPosition-world);
        vec3 g=texture2D(grain,vec2(world.x+world.z,world.y)*vec2(.48,.088)).rgb;
        if(g.g<burst) discard;
        float shine=pow(max(0.,1.-abs(dot(n,eye))),2.);
        #ifdef FROZEN
          vec3 c=mix(vec3(.018,.083,.237),vec3(.062,.66,.85),g.r*.73+.22-.26*n.x);
          float seam=1.-smoothstep(.006,.068,abs(.58-g.b-.12*g.g));
          c+=vec3(.66,.93,1.)*(shine*.67+.38*seam+.72*pow(g.g,5.));
          c+=vec3(.72,.93,1.)*(1.-smoothstep(0.,.29,local));
          c+=vec3(.92,.094,.02)*exp(-9.*max(local,0.));
        #else
          vec3 grit=texture2D(grain,world.zy*.21+vec2(.34,-.16)*clock).rgb;
          float cloud=smoothstep(.15,.83,grit.r*.41+g.g*.41+.14+n.y*.32);
          vec3 c=mix(vec3(.096,.19,.38),vec3(1.05,1.,.96),cloud);
          c+=shine*.26;
          c+=vec3(.37,.067,.012)*(1.-smoothstep(.52,1.71,local));
        #endif
        gl_FragColor=vec4(air(c+burst*.97,world),1.);
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled=false;
  return mesh;
}

function debris(scene:T.Scene) {
  const geo=new T.BufferGeometry(), rng=createRng(5603);
  const a=new T.BufferAttribute(new Float32Array(228*3),3);
  for(let i=0;i<a.count;i++) a.setXYZ(i,rng(),rng(),rng());
  geo.setAttribute('position',a);
  const points=new T.Points(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{age:{value:0},gust:{value:0},clock:{value:0}},
    vertexShader:`
      uniform float age,gust,clock;
      varying float misty;
      void main(){
        float t=fract(position.x+clock*1.35);
        vec3 cloud=vec3((position.z-.5)*12.,16.-t*t*15.3,(position.y-.5)*4.);
        misty=.77*t;
        if(gust>.5){
          float level=fract(position.x*1.72+clock*.83);
          cloud=vec3((position.z-.5)*13.,level*6.6-1.,(position.y-.5)*7.);
          misty=.54*(1.-level)*smoothstep(.03,.24,level);
        }
        if(gust>1.5){
          float level=fract(position.x*1.72+clock*.79);
          cloud.x-=level*2.7;
          cloud.y=level*11.-.5;
          cloud.z*=2.6;
          misty=.78*(1.-level)*smoothstep(.0,.24,level);
        }
        if(age>=0.){
          cloud.y=2.+(3.+position.y*11.)*age-16.*age*age;
          cloud.z+=age*8.*(position.z-.5);
          cloud.x+=age*(position.x-.5)*13.;
          misty=.81*(1.-age);
        }
        vec4 mv=modelViewMatrix*vec4(cloud,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((119.+position.y*184.)*(1.+11.*min(gust,1.))/-mv.z,1.,163.);
      }`,
    fragmentShader:`
      varying float misty;
      void main(){
        float d=distance(gl_PointCoord,vec2(.5));
        gl_FragColor=vec4(.8,.96,1.,misty*(1.-smoothstep(.05,.5,d)));
      }`
  }));
  points.frustumCulled=false;
  scene.add(points);
  return points;
}

export function hazardView(scene:T.Scene,sled:T.Group,p:Route,light:Light) {
  const groups=p.hazards.map(h=>{
    const sign=warning(p,h),mass=falling(p,h,light);
    const group=new T.Group();
    group.add(sign,mass);
    scene.add(group);
    return {h,group,sign,mass};
  });
  const spray=debris(scene);
  const shield=new T.Mesh(new T.SphereGeometry(1.7,18,11),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.FrontSide,
    vertexShader:`
      varying vec3 v,n;
      void main(){
        n=normalMatrix*normal;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        v=-pos.xyz;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      varying vec3 v,n;
      void main(){
        float edge=pow(clamp(1.-dot(normalize(v),normalize(n)),0.,1.),2.);
        gl_FragColor=vec4(.24,.94,1.,.04+.88*edge);
      }`
  }));
  shield.scale.set(.93,.8,1.34);
  shield.position.set(0,.69,-.12);
  sled.add(shield);
  return (o:Order,reduced:boolean)=>{
    const state=o.hazards, {z,time}=o.race;
    shield.visible=state.protected;
    const age=time-state.lastAt;
    spray.visible=false;
    groups.forEach(({h,group,sign,mass},i)=>{
      const done=i<state.next,remaining=h.z-z;
      group.visible=done?i===state.next-1 && age<.76 && remaining>-12
        :i===state.next && z>h.start-14;
      if(!group.visible) return;
      const armed=state.protected && !done;
      const wave=o.journey && h.kind==='powder';
      const progress=wave?slide(o.journey!.snowTime):ease(h.start,h.z-13,z);
      sign.material.uniforms.offset.value=forecast(o,h);
      const shatter=armed?clamp((time-state.shieldAt)*2.8,0,1):done?clamp(age*2,0,1):0;
      sign.visible=!done && z>=h.start;
      sign.material.uniforms.progress.value=progress;
      sign.material.uniforms.safe.value=armed?1:0;
      mass.visible=shatter<1 && !(done && state.last==='shield');
      mass.material.uniforms.progress.value=reduced&&!wave?1:progress;
      mass.material.uniforms.burst.value=shatter;
      if(reduced) return;
      const drift=h.kind==='powder'?(wave?slideWidth:15)*(1-progress):0;
      const x=-h.safe*(4.8+drift);
      spray.visible=true;
      spray.position.set(pathX(p,h.z,x),surface(p,h.z,x)+drift*.125,h.z-2.6);
      spray.material.uniforms.age.value=done?age:armed?time-state.shieldAt:h.kind==='ice' && remaining<16?progress*.46:-1;
      spray.material.uniforms.gust.value=wave?2:h.kind==='powder'?1:0;
      spray.material.uniforms.clock.value=time;
    });
  };
}
