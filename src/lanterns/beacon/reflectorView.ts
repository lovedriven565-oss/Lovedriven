import * as T from 'three';
import { ease } from '../course';
import { Craft } from '../craft';
import type { Order } from '../order';
import { halo } from './glow';
import { atmosphere, type Light } from './light';
import type { Route } from './profile';
import { alignedPair, caught, exit, mouth, receiver, sideBit } from './reflector';
import { axis, grade, pathX, surface } from './surface';
import { timber, timberMaterial } from './timber';

function iceGallery(scene:T.Scene,p:Route,light:Light) {
  const pos:number[]=[],st:number[]=[],index:number[]=[];
  const front=mouth(p),back=exit(p),path=-6.35;
  const ribs=new Craft();
  const segments=24;
  for(let i=0;i<=segments;i++){
    const z=front+(back-front)*i/segments;
    const floor=surface(p,z,path);
    for(let j=0;j<=10;j++){
      const a=Math.PI*(j-1)/8;
      const dx=j===0?4.7:j===10?-4.7:Math.cos(a)*4.7;
      const k=pos.length/3;
      pos.push(pathX(p,z,path+dx),floor+(j===0||j===10?-.5:4.7+Math.sin(a)*3.68),z);
      st.push(j,z-front);
      if(i && j)index.push(k-12,k-1,k,k,k-11,k-12);
    }
    if(i%4!==0)continue;
    for(const s of [-1,1]){
      const x=pathX(p,z,path+s*4.65);
      ribs.box(0x488ea4,x,floor+2.4,z,.39,5.8,.61);
      ribs.box(0x99ffff,x,floor+2.45,z-.38,.22,4.8,.23,0,0,true);
      ribs.box(0xb9f9ff,x-s*1.1,floor+6.01,z,.44,3.8,.58,s*.69,0,true);
    }
    ribs.box(0x8ddedf,pathX(p,z,path),floor+7.6,z,5.1,.42,.53,0,0,true);
    ribs.add(new T.OctahedronGeometry(.83),0xffd47a,pathX(p,z,path),floor+7.12,z-.54,0,0,0,true);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(st,2));
  geo.setIndex(index);
  const canopy=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:light.uniforms,side:T.DoubleSide,
    vertexShader:`
      varying vec3 world;
      varying vec2 st;
      void main(){
        st=uv;world=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world;
      varying vec2 st;
      void main(){
        vec3 a=texture2D(grain,st*vec2(.17,.032)).rgb;
        float crack=texture2D(grain,st*vec2(.31,.14)+.13*a.gb).g;
        float seam=1.-smoothstep(.0,.053,abs(crack-.61));
        vec3 c=mix(vec3(.002,.085,.13),vec3(.039,.53,.74),a.b);
        c+=vec3(.16,.53,.62)*seam*a.g;
        c+=vec3(.18,.33,.31)*smoothstep(.61,.84,a.r*.68+.32*crack);
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  }));
  canopy.add(ribs.mesh());
  scene.add(canopy);
  return canopy;
}

function ray() {
  const mesh=new T.Mesh(new T.CylinderGeometry(.063,.063,1,6,1,true).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:0xffe786}));
  function aim(from:T.Vector3,to:T.Vector3){
    mesh.position.lerpVectors(from,to,.5);
    mesh.scale.z=from.distanceTo(to);
    mesh.lookAt(to);
  }
  return {mesh,aim};
}

export function reflectorView(scene:T.Scene,p:Route,light:Light){
  const passage=iceGallery(scene,p,light);
  const group=new T.Group();
  scene.add(group);
  const mount=p.fork.merge+21,plane=p.fork.merge+receiver.offset;
  const pivot=new T.Vector3(pathX(p,mount,8.35),grade(p,mount)+7.03,mount);
  const hit=new T.Vector3(axis(p,plane),grade(p,plane)+6.24,plane);
  const stand=new Craft();
  stand.box(0x5c2e1d,pivot.x+4.18,pivot.y-2.42,mount,.66,11.44,.72);
  stand.box(0x723a21,pivot.x+1.97,pivot.y+2.63,mount,5.86,.52,.78);
  stand.box(0xfdecd5,pivot.x+1.97,pivot.y+3,mount,6.1,.24,.92);
  stand.box(0x593426,pivot.x,pivot.y+1.94,mount,.27,1.22,.34);
  stand.box(0x394251,hit.x,hit.y,plane+.72,24.5,.51,.42);
  stand.box(0xf3db9f,hit.x,hit.y+.29,plane+.72,24.5,.16,.44);
  const gems=[1,-1].map(side=>{
    const x=hit.x+side*receiver.x;
    stand.box(0x69412a,hit.x+side*12,hit.y-2.4,plane+.72,.72,8.6,.68);
    stand.box(0xffde9d,hit.x+side*12,hit.y+1.94,plane+.72,.84,.97,.74);
    stand.add(new T.TorusGeometry(1.94,.18,5,16),0xc47e2d,x,hit.y,plane,0,0,0,true);
    const gem=new T.Mesh(new T.OctahedronGeometry(receiver.radius),
      new T.MeshStandardMaterial({color:0x84f2ff,roughness:.27,metalness:.26,flatShading:true}));
    gem.position.set(x,hit.y,plane);
    const glow=halo(group,x,hit.y,plane-1,8.5);
    group.add(gem);
    return {gem,glow,side};
  });
  group.add(timber(stand,timberMaterial(light)));
  const wheel=new Craft();
  wheel.add(new T.TorusGeometry(1.65,.23,6,18),0xffbd3d,0,0,0,0,0,0,true);
  wheel.add(new T.CylinderGeometry(1.5,1.5,.44,12).rotateX(Math.PI/2),0x92e6fb,0,0,0,0,0,0,true);
  wheel.add(new T.OctahedronGeometry(.94),0xf3fff9,0,0,.03,0,0,0,true);
  const glass=wheel.mesh();
  glass.position.copy(pivot);
  const aura=halo(group,pivot.x,pivot.y,mount-1.42,8.4);
  const input=ray(),output=ray();
  const spot=halo(group,0,0,0,5.2);
  const dot=new T.Mesh(new T.SphereGeometry(.41,8,6),new T.MeshBasicMaterial({color:0xffed91}));
  group.add(glass,input.mesh,output.mesh,dot);
  const source=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),forward=new T.Vector3(0,0,1);
  return (o:Order,reduced:boolean)=>{
    const m=o.journey!.mirror,r=o.race;
    passage.visible=m.phase==='tunnel' && r.z<=exit(p)+19 || m.phase==='align' && alignedPair(m);
    group.visible=r.z>p.fork.merge-(r.crossed?98:180) && r.z<plane+15;
    if(!group.visible)return;
    const active=m.phase==='align' || m.phase==='reeling';
    input.mesh.visible=output.mesh.visible=dot.visible=spot.visible=active;
    aura.material.opacity=(active?.44:.64)*ease(3,25,mount-r.z);
    for(const {gem,glow,side} of gems) {
      const lit=!!(m.lit&sideBit(side));
      const on=caught(m) && m.aim*side>0;
      gem.material.emissive.setHex(lit?0x48ffef:on?0xffab2e:0x064875);
      glow.material.color.setHex(lit?0x66fffc:on?0xffcb43:0x70deff);
      glow.material.opacity=(lit?.61:on?.51:.21)*ease(4,26,plane-r.z);
      if(!reduced)gem.rotation.y=r.time*.57;
    }
    if(!active)return;
    hit.x=axis(p,plane)+m.aim;
    source.set(pathX(p,r.z,r.x),surface(p,r.z,r.x)+.89,r.z+.52);
    input.aim(source,pivot);
    output.aim(pivot,hit);
    // The mirror normal bisects the incident and outgoing directions.
    a.subVectors(source,pivot).normalize();
    b.subVectors(hit,pivot).normalize();
    glass.quaternion.setFromUnitVectors(forward,a.add(b).normalize());
    dot.position.copy(hit);
    spot.position.copy(hit);
    spot.position.z-=1;
    output.mesh.material.color.setHex(caught(m)?0x72ffff:0xffdc5d);
  };
}
