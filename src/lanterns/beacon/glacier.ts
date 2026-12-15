import * as T from 'three';
import { createRng } from '../../data/gameData';
import { Craft } from '../craft';
import type { Order } from '../order';
import { windowAt } from '../course';
import { atmosphere, type Light } from './light';
import type { Models } from './models';
import type { Route } from './profile';
import { axis, grade, pathX, snow, surface } from './surface';

// The mouth grows out of the same cross-section as the tunnel. A continuous
// bank fills the space behind the loose, snow-capped Meshy outcrops.
function portal(p:Route,z:number,light:Light) {
  const pos:number[]=[],idx:number[]=[],random=createRng(4096);
  const cuts=38;
  for(let row=0; row<=7;row++){
    const u=row/7;
    for(let i=0;i<=cuts;i++){
      const a=i*Math.PI/cuts;
      const x=Math.cos(a)*(14.8+51*u+(row?random()*4:random()*1.1));
      const lip=20.1+3.7*Math.cos(a*2.7)+.9*Math.sin(a*9);
      const top=25.3+6.6*Math.cos(a*4.4)+9*random();
      const y=grade(p,z)-4.5+Math.sin(a)*(lip+top*u+random()*1.5);
      const bow=(row===0?2:row===7?4:-6-6*Math.sin(u*3.1))+3.9*(random()-.5);
      const k=pos.length/3;
      pos.push(axis(p,z)+x,y,z+bow);
      if(row&&i)idx.push(k-cuts-2,k-1,k,k-cuts-2,k,k-cuts-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:light.uniforms,side:T.DoubleSide,
    vertexShader:`
      varying vec3 world,n;
      void main(){
        world=position;n=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world,n;
      void main(){
        vec2 st=world.xy+world.z*.37;
        vec3 coarse=texture2D(grain,st*vec2(.036,.062)).rgb;
        vec3 vein=texture2D(grain,vec2(st.x*.037+coarse.g*.045,st.y*.26+coarse.b*.16)).rgb;
        vec3 chips=texture2D(grain,st*.35).rgb;
        vec3 normal=normalize(gl_FrontFacing?n:-n);
        vec3 rock=mix(vec3(.019,.028,.052),vec3(.21,.17,.13),vein.r*.72+.35*chips.g-.13);
        float light=max(0.,dot(normal,normalize(vec3(.46,.79,-.56))));
        vec3 snow=mix(vec3(.25,.39,.61),vec3(.99,.88,.79),light);
        float cap=smoothstep(.35,.68,normal.y+coarse.b*.42+.16*chips.g-.14);
        vec3 c=mix(rock*(.65+light*.64),snow,cap);
        c+=vec3(.01,.17,.29)*max(0.,-normal.y)*(.24+.78*vein.b);
        gl_FragColor=vec4(air(c*(.6+.64*chips.r),world),1.);
        #include <colorspace_fragment>
      }`
  }));
}

function gallery(scene:T.Scene,p:Route,light:Light) {
  const pos:number[]=[],idx:number[]=[],rng=createRng(71);
  const a=p.at(2340),b=p.at(2650);
  const count=16;
  const crystals=new Craft();
  for(let z=a;;z=Math.min(b,z+7)){
    for(let i=0;i<=count;i++) {
      const t=i*Math.PI/count;
      const radius=15.2+rng()*4.1;
      const h=21+rng()*7;
      const x=Math.cos(t)*radius;
      const y=grade(p,z)-3+Math.sin(t)*h;
      const k=pos.length/3;
      pos.push(axis(p,z)+x,y,z);
      if(z>a && i) idx.push(k-count-2,k-1,k,k-count-2,k,k-count-1);
      if((i===4 || i===12 || i===7) && rng()<.78) {
        const height=2.1+rng()*4;
        crystals.add(new T.ConeGeometry(.38+rng()*.52,height,5),0x6bbdcc,axis(p,z)+x,
          Math.max(y-height*.27,grade(p,z)+15),z,Math.PI,rng());
      }
    }
    if(z===b) break;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const material=new T.ShaderMaterial({
    uniforms:light.uniforms,side:T.DoubleSide,
    vertexShader:`
      varying vec3 world,n;
      void main(){
        n=normal; world=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world,n;
      ${atmosphere}
      void main(){
        vec2 st=vec2(world.x*.61+world.z,world.y+world.x*.35);
        vec3 g=texture2D(grain,st*vec2(.025,.013)).rgb;
        vec3 fine=texture2D(grain,st*.079+.086*g.bg).rgb;
        float crack=1.-smoothstep(.0,.051,abs(g.b-.53+.21*fine.r));
        vec3 c=mix(vec3(.002,.016,.076),vec3(.006,.069,.17),g.r);
        float vein=1.-smoothstep(.0,.051,abs(fine.g*.72+g.g*.28-.6));
        c+=vec3(.023,.16,.29)*vein*fine.b;
        vec3 eye=normalize(cameraPosition-world);
        float fresnel=pow(1.-abs(dot(normalize(n),eye)),3.);
        c+=vec3(.17,.55,.72)*(fresnel*.87+.34*crack)*fine.g;
        c+=vec3(.06,.45,.46)*smoothstep(.66,.93,g.b)*fine.b;
        c+=vec3(.07,.63,.94)*max(0.,1.-length(cameraPosition-world)*.057);
        float caustic=texture2D(grain,st*.028+.026*fine.br+clock*.011).g;
        c+=vec3(.06,.27,.39)*smoothstep(.56,.88,caustic*g.g+.32*fine.b);
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  });
  const shell=new T.Mesh(geo,material);
  shell.add(crystals.mesh());
  scene.add(shell);
  return (z:number)=>shell.visible=z>a-196 && z<b+25;
}

function powderWave(scene:T.Scene,p:Route,light:Light){
  const rng=createRng(805);
  const g=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(560*3),3);
  g.setAttribute('position',positions);
  for(let i=0;i<positions.count;i++) positions.setXYZ(i,rng(),rng(),rng());
  const points=new T.Points(g,new T.ShaderMaterial({
    uniforms:{...light.uniforms,strength:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float strength,clock;
      varying float misty;
      void main(){
        float t=fract(position.z+clock*.82);
        float side=position.x>.5?1.:-1.;
        vec3 local=vec3(side*(18.+position.y*6.-t*12.),12.-t*t*10.,(fract(position.x*23.)-.5)*36.);
        vec4 mv=modelViewMatrix*vec4(local,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((132.+980.*position.y)/-mv.z,1.,140.);
        misty=strength*sin(t*3.14)*.72;
      }`,
    fragmentShader:`
      varying float misty;
      void main(){
        float a=1.-smoothstep(.02,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.8,.9,1.,a*misty);
      }`
  }));
  points.frustumCulled=false;
  scene.add(points);
  return (z:number,reduced:boolean)=>{
    const strength=windowAt(p.survey(z),2760,3010,70);
    points.visible=!reduced && strength>0;
    if(!points.visible) return;
    points.position.set(axis(p,z+6),grade(p,z+6)-1,z+6);
    points.material.uniforms.strength.value=strength;
  };
}

export function glacier(scene:T.Scene,p:Route,models:Models,light:Light) {
  const drawIce=gallery(scene,p,light);
  const snowWave=powderWave(scene,p,light);
  const falls=p.at(2300);
  const cascade=models.place(scene,'falls',axis(p,falls)+29.5,grade(p,falls)+12,falls,39,4.29);
  // Keep both shoulders clear underneath the outcrops.
  const entrance=new T.Group();
  scene.add(entrance);
  const a=p.at(2340), y=grade(p,a),x=axis(p,a);
  models.place(entrance,'rocks',x+33,y+7,a+4,41,Math.PI+.41).scale.y=64;
  models.place(entrance,'rocks',x-33,y+5,a-1,39,Math.PI-.46).scale.y=68;
  entrance.add(portal(p,a,light));
  const rocks=[430,1680,1750,1830,1930,2010,2110,2170,2290,2352,2656,2790,2950].map((mark,i)=>{
    const side=i%2===0?-1:1,z=p.at(mark);
    const height=mark>=1900 && mark<2240?46:32;
    const x=side*(15+height*.48);
    const group=models.place(scene,'rocks',pathX(p,z,x),grade(p,z)+height*.16,z,height,Math.PI+side*1.04);
    group.scale.y*=1.83;
    return {z,group};
  });
  const flags=new Craft();
  for(let z=p.fork.decision+22;z<p.fork.merge-25;z+=17){
    const lateral=-11+10*windowAt(z,p.fork.decision,p.fork.merge,78);
    const x=pathX(p,z,lateral),y=surface(p,z,lateral);
    flags.box(0x653329,x,y+.51,z,.24,2.1,.24);
    flags.box(0xc43119,x,y+1.31,z,.29,.88,.29);
    flags.box(0xffe6ac,x,y+1.58,z,.31,.25,.31);
    flags.box(0xf1f6ff,x,y+1.81,z,.36,.19,.36);
  }
  for(const z of p.ramps) {
    if(z===p.mill.lip || z===p.yard.gate) continue;
    for(const side of [-1,1]){
      const x=p.line(z)+side*3.94,y=snow(p,z,x);
      flags.box(0x653329,pathX(p,z,x),y+1.68,z,.144,4.68,.144);
      flags.box(0xe73c24,pathX(p,z,x+side*.66),y+3.45,z,1.39,1,.12);
      flags.box(0xffedb5,pathX(p,z,x+side*.61),y+3.45,z-.09,.52,.52,.05,Math.PI/4);
    }
  }
  scene.add(flags.mesh());
  return (o:Order,reduced:boolean)=>{
    const {z}=o.race;
    entrance.visible=z>a-176 && z<a+38;
    drawIce(z);
    snowWave(z,reduced);
    cascade.visible=z>falls-199 && z<falls+32;
    for(const rock of rocks) rock.group.visible=z>rock.z-156 && z<rock.z+38;
  };
}
