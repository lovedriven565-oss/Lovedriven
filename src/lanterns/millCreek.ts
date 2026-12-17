import * as T from 'three';
import { createRng } from '../data/gameData';
import type { Order } from './order';
import { atmosphere, type Light } from './beacon/light';
import { iceLine, iceRise, iceWidth, mill, type Route } from './beacon/profile';
import { breakingTime, millState } from './beacon/mechanisms';
import { frostLines } from './beacon/frost';
import { crossingSurface, frozenLine, grade, pathX, snow } from './beacon/surface';

const waterShader=`
  ${atmosphere}
  varying vec2 st;
  varying vec3 world;
  uniform float wheel,front,current,flowClock,rapids;
  uniform vec2 banks;
  varying float lane;
  void main(){
    if(rapids>0. && (st.y<banks.x || st.y>banks.y)) discard;
    vec2 p=st-vec2(18.,wheel);
    float t=flowClock;
    float ford=(1.-rapids)*(1.-smoothstep(2.4,4.,abs(st.x+6.45)));
    float nearWheel=1.-smoothstep(1.,16.,length(p*vec2(.88,.56)));
    vec2 drift=vec2(t*.067,-t*.038);
    vec3 broad=texture2D(grain,p*.025+drift*.5).rgb;
    float spin=nearWheel*(1.15+.37*sin(t*2.7+.66*length(p)));
    vec2 flow=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*p;
    flow+=2.2*(broad.rg-.5);
    vec3 n=texture2D(grain,flow*vec2(.04,.052)+drift+broad.rg*.11).rgb;
    vec3 m=texture2D(grain,flow*vec2(.08,.084)+n.rb*.073+drift*1.35).rgb;
    vec3 ripples=texture2D(grain,flow*vec2(.12,.17)+.039*m.br-drift*.6).rgb;
    vec3 normal=normalize(vec3(n.b-.46+m.g*.16,1.64,m.r-.52+ripples.g*.24));
    vec3 eye=normalize(cameraPosition-world);
    float fresnel=pow(max(0.,1.-abs(dot(eye,normal))),3.);
    float contact=(1.-smoothstep(.13,2.8,abs(abs(st.x-lane)-3.65)))
      *smoothstep(-1.,1.8,st.y-wheel+48.)*(1.-smoothstep(-.16,1.6,st.y-front));
    float sun=pow(max(0.,dot(eye,reflect(normalize(vec3(-.25,-.61,.86)),normal))),32.);
    float eddy=1.-smoothstep(.2,6.,length(p*vec2(.84,.71)));
    vec3 c=mix(vec3(.004,.023,.052),vec3(.009,.17,.18),.64*n.b+.32*ripples.r);
    vec3 pebbles=texture2D(grain,p*.066+ripples.rg*.015).rgb;
    vec3 gravel=mix(vec3(.12,.19,.23),vec3(.57,.45,.28),pebbles.b*pebbles.g);
    c=mix(c,gravel,ford*.84);
    c=mix(c,vec3(.27,.44,.63),fresnel*.66);
    c*=.39+.65*n.r;
    c+=vec3(.005,.48,.66)*contact*.76;
    float light=exp(-abs(p.x+.15*p.y+2.)*.38-abs(p.y)*.038);
    c+=vec3(1.36,.63,.14)*light*(.25+1.37*fresnel)*m.r;
    c+=vec3(1.,.86,.66)*sun*.5;
    float foam=smoothstep(.61,.83,.39*m.r+.32*ripples.b+.29*n.b+eddy*.5+.09*nearWheel);
    float crest=pow(max(0.,dot(eye,reflect(normalize(vec3(-.27,-.53,.81)),normal*vec3(1.,1.,-1.)))),12.);
    c+=vec3(.77,.56,.27)*crest*.58;
    c+=vec3(.65,.78,.88)*smoothstep(.71,.95,ripples.g)*n.b;
    float threads=1.-smoothstep(.0,.032,abs(.73*m.b+.27*n.b-.65));
    float spume=smoothstep(.49,.76,ripples.b*.45+n.g*.3+m.b*.25+.16*contact+.14*eddy);
    float curl=smoothstep(.52,.67,broad.b*.67+m.g*.33)*smoothstep(.44,.65,ripples.b);
    float turbulent=clamp(nearWheel+.58*contact+.4*broad.g,.19,1.);
    float breakers=rapids*smoothstep(.15,.83,current)*
      smoothstep(.49,.74,.57*n.r+.25*ripples.g+.18*sin(st.x*1.1+t*5.+st.y*.47+m.b*6.));
    c=mix(c,vec3(.75,.93,1.),clamp((foam+(threads*.83*m.g+spume*.64+curl*.48)*turbulent)*current+breakers,0.,1.));
    gl_FragColor=vec4(air(c,world),1.);
    #include <colorspace_fragment>
  }`;

function runningWater(p:Route,light:Light,front:T.IUniform<number>,adventure:boolean) {
  const pos:number[]=[],uv:number[]=[],idx:number[]=[],lanes:number[]=[];
  const cols=20;
  for(let i=0;i<=43;i++) {
    for(let j=0;j<=cols;j++) {
      const x=-13+40*j/cols;
      const z=mill.start-5+2*i;
      // The shallow ford and the submerged runner line slope together.
      const fade=Math.min(1,i/4,(43-i)/5);
      const y=snow(p,z,x)-.41*(1-fade)+.018;
      pos.push(pathX(p,z,x),y,z);
      uv.push(x,z);
      lanes.push(adventure?frozenLine(z):iceLine(z));
      const k=i*(cols+1)+j;
      if(i && j) idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.setAttribute('riverLine',new T.Float32BufferAttribute(lanes,1));
  return new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{...light.uniforms,front,wheel:{value:mill.wheel},banks:{value:new T.Vector2(mill.start,mill.lip)},
      current:{value:1},flowClock:{value:0},rapids:{value:+adventure}},
    side:T.DoubleSide,
    vertexShader:`
      uniform float flowClock,wheel,current;
      attribute float riverLine;
      varying float lane;
      varying vec3 world;
      varying vec2 st;
      void main(){
        st=uv;
        lane=riverLine;
        float clock=flowClock;
        float wave=sin(st.x*1.17+clock*3.)*sin(st.y*.73+st.x*.81-clock*2.7);
        float trough=1.-smoothstep(.0,14.,length(st-vec2(18.,wheel)));
        wave+=sin(st.x*.68-clock*2.7+st.y*.42)*.62;
        world=position+vec3(0.,wave*(.073+.74*trough)*current-.084,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:waterShader,
  }));
}

// Separate solid slab. Rows intersect the exact centre and both collision
// edges. Vertical faces expose the thickness above the flowing stream.
export function iceGeometry(p:Route,adventure=false) {
  const pos:number[]=[],uv:number[]=[],idx:number[]=[];
  const section=[-1,-1,-.95,-.86,-.56,0,.56,.86,.95,1,1];
  const stride=section.length;
  for(let z=mill.start;z<=mill.lip;z++) {
    section.forEach((v,j)=>{
      const x=(adventure?frozenLine(z):iceLine(z))+iceWidth*v;
      const bottom=j===0||j===stride-1;
      const y=bottom?snow(p,z,x)-.36:adventure?crossingSurface(p,z,x,'ice'):grade(p,z)+iceRise(z);
      const k=pos.length/3;
      pos.push(pathX(p,z,x),y,z);
      uv.push(v,bottom?-1:0);
      if(z>mill.start && j) idx.push(k-stride-1,k-1,k,k-stride-1,k,k-stride);
    });
  }
  const end=pos.length/3;
  const last=end-stride;
  for(let j=1;j<stride-2;j++) {
    idx.push(last,last+j,last+j+1);
  }
  idx.push(last,end-2,end-1);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  return g;
}

function ramp(p:Route,light:Light,adventure:boolean) {
  return new T.Mesh(iceGeometry(p,adventure),new T.ShaderMaterial({
    uniforms:{...light.uniforms,fracture:{value:0},front:{value:0},lip:{value:mill.lip},lengthZ:{value:mill.lip-mill.start},faults:{value:frostLines()}},
    side:T.DoubleSide,
    vertexShader:`
      varying vec3 world;
      varying vec2 st;
      void main(){
        world=position;
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      uniform float front,lip,lengthZ,fracture;
      uniform sampler2D faults;
      varying vec3 world;
      varying vec2 st;
      void main(){
        float z=world.z;
        float d=abs(st.x);
        vec2 uv=vec2(st.x,z);
        vec3 n=texture2D(grain,uv*vec2(.32,.048)+st.y*.24).rgb;
        // Identical cut plane to the collision test. Broken crystals live
        // inside that plane, including while the wave passes the runners.
        if(z>front) discard;
        float edge=front-z;
        vec3 splinter=texture2D(grain,vec2(st.x*1.3+.09*n.b,z*.12+st.y*.54)).rgb;
        float wall=smoothstep(.0,.036,-st.y);
        float frost=1.-smoothstep(.005,.042,abs(n.r*.74+splinter.g*.26-.55));
        float vein=1.-smoothstep(.0,.023,abs(n.b+.21*n.g-.59));
        float rim=smoothstep(.79,.99,d);
        float flake=pow(frost,3.)*pow(n.g,2.);
        vec3 eye=normalize(cameraPosition-world);
        vec2 sheet=vec2(.5+st.x*.5,(lip-z)/lengthZ);
        vec2 parallax=eye.xz*vec2(.046,.0063)+.0007*n.rb;
        vec3 fissure=texture2D(faults,sheet).rgb;
        vec3 deep=texture2D(faults,sheet+parallax).rgb;
        vec3 c=mix(vec3(.002,.059,.18),vec3(.033,.51,.69),n.r*.7+splinter.g*.3);
        float shine=pow(max(0.,1.-abs(dot(eye,normalize(vec3(.04*(n.b-.5),1.,.165))))),4.);
        c+=shine*vec3(.04,.32,.47);
        c+=vec3(.13,.75,.86)*flake*.38;
        c+=vec3(.17,.21,.23)*pow(max(0.,1.-d),3.)*n.g;
        c+=vec3(.31,.44,.51)*pow(splinter.b,3.);
        vec3 depth=mix(vec3(.003,.051,.14),vec3(.015,.66,.72),splinter.r*n.b+.24);
        depth*=1.+st.y*.72;
        c=mix(c*.8,depth,wall);
        float scratch=pow(splinter.g,5.);
        float facets=pow(n.g,3.);
        c+=vec3(.32,.68,.78)*(frost*.26+vein*.14)*n.g;
        c+=vec3(.23,.41,.42)*scratch+vec3(.21,.32,.28)*facets;
        float tint=deep.g*.48+deep.b*.54+fissure.r*.98+fissure.g*.14;
        c*=1.-.41*deep.r;
        c+=vec3(.51,.83,.94)*tint*(1.-wall*.83);
        c+=vec3(.26,1.02,1.3)*rim*(.47+n.b)*(1.-wall);
        float twin=1.-smoothstep(.009,.042+fwidth(d),abs(d-.145));
        c+=vec3(.16,.36,.38)*twin*splinter.g;
        c+=vec3(.38,.84,.9)*smoothstep(.92,.983,d)*(1.-wall)*(.13+.74*scratch);
        float lipMark=1.-smoothstep(.22,.96,lip-z);
        float wave=(1.-step(lip,front))*(1.-smoothstep(.08,5.6,edge*(1.+d*d)-n.b*1.7));
        c+=vec3(.78,1.,1.)*(lipMark+wave*1.82)*(1.-wall*.75);
        if(fracture>0.){
          float gaps=abs(sin(st.x*5.4+.98*z+1.6*n.b)*sin(st.x*4.2-.55*z+.8*n.g));
          if(gaps<fracture*.51)discard;
          c=mix(c,vec3(.9,.95,1.),smoothstep(.0,.17,fracture)*.5);
          c+=vec3(1.,.34,.08)*(1.-smoothstep(0.,.16,gaps-fracture*.51));
        }
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  }));
}

function spray(p:Route,light:Light) {
  const g=new T.BufferGeometry();
  const rng=createRng(9834);
  const offsets=new T.BufferAttribute(new Float32Array(304*3),3);
  for(let i=0;i<offsets.count;i++) offsets.setXYZ(i,rng(),rng(),rng());
  g.setAttribute('position',offsets);
  const points=new T.Points(g,new T.ShaderMaterial({
    uniforms:{...light.uniforms,source:{value:new T.Vector3(pathX(p,mill.wheel,17.4),grade(p,mill.wheel),mill.wheel)},
      burst:{value:new T.Vector3()},growing:{value:0},flow:{value:1},splash:{value:0}},
    transparent:true,depthWrite:false,
    vertexShader:`
      uniform vec3 source,burst;
      uniform float clock,growing,flow,splash;
      varying float alpha;
      void main(){
        float u=fract(position.x+clock*1.32);
        float size=position.y;
        vec3 pos=source+vec3(2.-u*position.z*8.,(4.*u*(1.-u))*(.36+3.06*size),(position.x-.5)*8.+u*2.);
        alpha=(1.-u)*.88*flow;
        if(position.z<.36){
          pos=burst+vec3((position.x-.5)*7.4,2.7*size*(1.-u),-4.1*u);
          alpha=(1.-u)*.88*growing;
        }
        if(splash>0.){
          float age=clamp(splash*1.6-.74*position.z,.0,1.);
          float radius=.28+age*(2.45+1.94*size);
          float angle=position.x*6.283;
          pos=burst+vec3(cos(angle)*radius,age*(1.-age)*(4.+7.*size),sin(angle)*radius);
          alpha=smoothstep(.0,.09,age)*(1.-age);
        }
        vec4 mv=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((111.+size*183.)/-mv.z,1.,19.);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        float a=1.-smoothstep(.08,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.86,.99,1.,alpha*a);
      }`
  }));
  points.frustumCulled=false;
  return points;
}

export function creek(scene:T.Scene,p:Route,light:Light,adventure=false) {
  const group=new T.Group();
  const slab=ramp(p,light,adventure), droplets=spray(p,light);
  const water=runningWater(p,light,slab.material.uniforms.front,adventure);
  group.add(water,slab,droplets);
  scene.add(group);
  function update(o:Order,reduced:boolean){
    group.visible=o.race.z>mill.start-230 && o.race.z<mill.lip+38;
    if(!group.visible) return;
    const {front}=millState(o);
    const z=front || mill.start;
    const c=o.crossing;
    water.material.uniforms.current.value=droplets.material.uniforms.flow.value=c?.flow??1;
    water.material.uniforms.flowClock.value=c?(reduced?0:-c.wheel/.76):light.uniforms.clock.value;
    slab.visible=!!front;
    slab.material.uniforms.fracture.value=c && !o.ice?(o.race.time-c.crackedAt)/breakingTime:0;
    slab.material.uniforms.front.value=front;
    const x=c?frozenLine(z):iceLine(z);
    const r=o.race;
    droplets.material.uniforms.splash.value=c?o.fall:0;
    if(c && o.fall)droplets.material.uniforms.burst.value.set(pathX(p,r.z,r.x),snow(p,r.z,r.x),r.z);
    else droplets.material.uniforms.burst.value.set(pathX(p,z,x),c?crossingSurface(p,z,x,'ice'):grade(p,z)+iceRise(z),z);
    droplets.material.uniforms.growing.value=o.ice && z<mill.lip?1:0;
    droplets.visible=!reduced;
  }
  return {update,dispose:()=>slab.material.uniforms.faults.value.dispose()};
}
