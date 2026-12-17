import * as T from 'three';
import { clamp, mix } from '../course';
import type { Order } from '../order';
import type { Route } from './profile';
import { contact } from './ride';
import { crossingSurface, pathX, surface } from './surface';

// The gold course line is advice. These two narrow tracks show where the
// runners actually went. Distance sampling survives variable frame rates.
// Only the part behind the sled that the chase camera can see is retained.
export function runnerTracks(scene:T.Scene,p:Route){
  const count=21,spacing=.39;
  const xHistory=new Float32Array(count);
  const position=new T.BufferAttribute(new Float32Array(count*4*3),3).setUsage(T.DynamicDrawUsage);
  const uv:number[]=[],triangles:number[]=[];
  for(let i=0;i<count;i++){
    for(let side=0;side<2;side++){
      const a=i*4+side*2;
      uv.push(-1,i/(count-1),1,i/(count-1));
      if(i)triangles.push(a-4,a-3,a,a-3,a+1,a);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',position);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(triangles);
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{wet:{value:0},ice:{value:0}},
    vertexShader:`
      varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 st;
      uniform float wet,ice;
      void main(){
        float x=abs(st.x);
        float ridge=smoothstep(.33,.57,x);
        float fade=(1.-smoothstep(.63,1.,x))*(1.-smoothstep(.72,1.,st.y));
        vec3 shadow=mix(vec3(.022,.074,.15),vec3(.11,.38,.73),ice);
        vec3 snow=mix(shadow,vec3(.91,.97,1.),ridge);
        vec3 tint=mix(snow,vec3(.52,.94,1.),wet);
        gl_FragColor=vec4(tint,fade*(.39-.08*ridge+.23*wet));
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled=false;
  scene.add(mesh);
  let length=0,tail=0,lastX=0,lastZ=0,lastSurface='';
  return (o:Order)=>{
    const r=o.race;
    const cover=contact(r,p);
    const {x,z}=r;
    if(cover!==lastSurface || z<lastZ || z-lastZ>count*spacing || r.phase==='ready'){
      length=0;
      tail=z;
      lastSurface=cover;
    }
    const show=cover!=='air' && cover!=='wood' && (r.phase==='run'||r.phase==='paused');
    if(show && !length){
      xHistory[0]=x;
      length=1;
    }
    while(show && tail+spacing<=z){
      tail+=spacing;
      xHistory.copyWithin(1,0,count-1);
      xHistory[0]=mix(lastX,x,clamp((tail-lastZ)/Math.max(z-lastZ,.001),0,1));
      length=Math.min(count,length+1);
    }
    lastX=x;
    lastZ=z;
    mesh.visible=show && length>2;
    if(!mesh.visible)return;
    const wet=cover==='water';
    mesh.material.uniforms.wet.value=Number(wet);
    mesh.material.uniforms.ice.value=Number(cover==='ice');
    for(let i=0;i<length;i++){
      const mark=tail-i*spacing;
      const under=xHistory[i];
      const wake=wet?.082*i:0;
      for(let j=0;j<4;j++){
        const toe=under+(j<2?1:-1)*(.51+wake)+(j%2?1:-1)*(.136+wake*.26);
        const y=(r.millGround?crossingSurface(p,mark,toe,r.millGround):surface(p,mark,toe,r.high,r.upper,r.onIce))+(wet?.062:.073);
        position.setXYZ(i*4+j,pathX(p,mark,toe,r.high),y,mark);
      }
    }
    geo.setDrawRange(0,(length-1)*12);
    position.needsUpdate=true;
  };
}
