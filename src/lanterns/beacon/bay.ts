import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { shipAnswer, shipPose } from './dynamo';
import { windowLights } from './glow';
import { atmosphere, type Light } from './light';
import type { Route } from './profile';
import { axis, grade, snow } from './surface';
import { timber, timberMaterial } from './timber';

// Beam, water, camera and the moving tug all use the same headland.
export function bayFrame(p:Route) {
  const x=axis(p,p.end+53)+2.5;
  return {x,z:p.end+53,level:grade(p,p.end)-2.5};
}

// Longitudinal stations of a flared workboat, stern to stem.
const stations=[[-8.9,1.42,.16],[-7.7,2.32,0],[-4.9,2.85,0],[2.65,2.87,.08],[5.6,2.26,.34],[7.95,1.18,.75],[9.36,.07,1.06]];
function hull(b:Craft) {
  const rings=[
    [-1.25,.67,0x652817],[.32,.89,0xac301d],[.55,.91,0xf2bc74],
    [1.73,1,0x15344a],[1.94,1.03,0xe68b3c],[2.41,1.02,0xae3023],[2.55,1.04,0xfffcf4],
  ];
  for(let k=1;k<rings.length;k++){
    const points:number[]=[],indices:number[]=[];
    for(const [z,width,rise] of stations){
      const a=points.length/3;
      for(const row of [k-1,k]){
        const [h,scale]=rings[row];
        for(const s of [-1,1])points.push(s*width*scale,h+rise,z);
      }
      if(a)for(const j of [0,1]){
        const q=a+j;
        indices.push(q-4,q-2,q,q,q-2,q+2);
      }
      if(a===0 || a===(stations.length-1)*4)indices.push(a,a+1,a+2,a+2,a+1,a+3);
      if(a && k===rings.length-1)indices.push(a-2,a+2,a-1,a-1,a+2,a+3);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    b.add(g,rings[k][2],0,0,0);
  }
}

function tug(light:Light) {
  const boat=new T.Group();
  const b=new Craft(),lit=new Craft();
  hull(b);
  b.box(0xc84329,0,3.54,-.58,4.21,2.1,7.88);
  b.box(0xfff0c3,0,4.57,-.61,4.36,.29,8.03);
  b.box(0x923623,0,5.61,1.07,4.02,2.05,4.6);
  b.box(0x234253,0,6.65,1.07,4.75,.39,5.33);
  b.box(0xfaf5e3,0,6.91,1.07,4.9,.26,5.5);
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const z=2.65-i*1.065;
      b.box(0x183045,s*2.02,5.71,z,.14,1.36,.96);
      lit.box(0xffc054,s*2.1,5.71,z,.1,1.16,.77,0,0,true);
    }
    for(let i=0;i<3;i++){
      const x=-1.24+i*1.24;
      b.box(0x132d40,x,5.71,1.07+s*2.32,1.16,1.36,.14);
      lit.box(0xffc054,x,5.71,1.07+s*2.41,.94,1.17,.08,0,0,true);
      const z=-3.6+3.46*i;
      b.add(new T.TorusGeometry(.61,.19,6,12),0x111f2a,s*2.88,1.69,z,0,Math.PI/2);
      b.box(0x66442a,s*2.84,2.51,z,.13,.98,.14);
    }
    for(let i=0;i<4;i++){
      const z=2.14-i*1.67;
      b.add(new T.CylinderGeometry(.31,.31,.16,9),0x163245,s*2.13,3.61,z,0,0,Math.PI/2);
      lit.add(new T.CylinderGeometry(.21,.21,.17,9),0xffcf76,s*2.16,3.61,z,0,0,Math.PI/2,true);
    }
    for(const z of [-6.5,-4,-1.5,1,3.5])
      b.box(0xb8c3ce,s*2.49,3.04,z,.09,1.16,.09);
    b.box(0xefd899,s*2.49,3.54,-1.5,.1,.11,10.15);
    b.add(new T.TorusGeometry(.47,.12,6,14),0xff6327,s*2.18,4.32,-2.36,0,Math.PI/2);
    b.box(s>0?0xc73820:0x5af1b4,s*2.12,7.12,2.78,.32,.38,.37,0,0,true);
  }
  for(const [y,h,r,c] of [[5.96,2.94,.83,0x273440],[7.55,.85,.85,0xffaa24],[8.32,.72,.93,0x142436]])
    b.add(new T.CylinderGeometry(r,r,h,12),c,0,y,-3.18);
  b.box(0x67452b,0,9.33,.68,.18,4.8,.18);
  b.box(0xc89658,0,9.34,.68,4.61,.14,.16);
  b.box(0xdda241,0,10.93,-.36,.12,1.02,2.13,0,0,true);
  b.box(0xffeba1,0,11.8,.68,.36,.48,.36,0,0,true);
  lit.add(new T.SphereGeometry(.48,8,6),0xfff5bb,0,7.55,3.25,0,0,0,true);
  const lights=lit.mesh();
  windowLights(lights,[[0,7.55,3.4,6.5,.91],[-2.2,5.72,1.05,7,.54],[2.2,5.72,1.05,7,.54]]);
  windowLights(boat,[[0,11.8,.68,2.77,.6]]);
  for(const s of [-1,1]){
    const far=new T.Vector3(s*2.15,7.06,2.52);
    const arc=far.clone().sub(new T.Vector3(0,10.03,.68));
    b.add(new T.CylinderGeometry(.036,.036,arc.length(),4,1,true).rotateX(Math.PI/2),
      0x30414d,s*1.075,8.545,1.6,0,Math.atan2(arc.x,arc.z),-Math.atan2(arc.y,Math.hypot(arc.x,arc.z)));
    b.box(0xfff0cc,s*.075,10.93,-.7,.04,.26,1.44);
  }
  boat.add(timber(b,timberMaterial(light)),lights);
  return {boat,lights};
}

export function bay(scene:T.Scene,p:Route,light:Light) {
  const {x,z,level}=bayFrame(p);
  const {boat,lights}=tug(light);
  const source=new T.Vector3();
  const sea=new T.Mesh(new T.PlaneGeometry(127,136).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{...light.uniforms,ship:{value:source}},
    vertexShader:`
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world;
      uniform vec3 ship;
      void main(){
        vec2 st=world.xz;
        vec3 ripple=texture2D(grain,st*vec2(.048,.22)+clock*.021).rgb;
        vec3 chop=texture2D(grain,st*vec2(.13,.41)-clock*.047).rgb;
        vec2 d=st-ship.xy;
        float flicker=ripple.g*.53+chop.r*.47;
        vec3 c=mix(vec3(.004,.023,.06),vec3(.11,.29,.45),flicker);
        vec2 eye=normalize(cameraPosition.xz-ship.xy);
        float dist=dot(d,eye);
        float dx=abs(dot(d,vec2(-eye.y,eye.x))+(chop.g-.5)*3.);
        float reflection=exp(-dx*.32)*smoothstep(1.,4.,dist)*exp(-max(0.,dist-5.)*.062);
        c+=vec3(2.,.84,.13)*ship.z*reflection*smoothstep(.35,.76,flicker);
        float along=dot(d,vec2(.718,-.696)),side=abs(dot(d,vec2(.696,.718)));
        float wave=1.-smoothstep(.26,1.52,abs(side-2.7+.3*along+(chop.g-.5)));
        wave*=smoothstep(-24.,-5.,along)*(1.-smoothstep(7.,10.,along));
        c+=vec3(.43,.88,.94)*ship.z*wave*smoothstep(.29,.83,flicker);
        c+=vec3(.61,.78,1.)*smoothstep(.76,.91,flicker);
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  }));
  sea.position.set(x+69,level,z-6);
  scene.add(sea,boat);
  // A black cable runs from the real socket to the foot of the tower.
  const cablePath=[new T.Vector3(axis(p,p.end)+4,level+5.42,p.end-.92)];
  for(let n=0;n<12;n++){
    const at=p.end+1+3.9*n, dx=5.35-.18*n;
    cablePath.push(new T.Vector3(axis(p,at)+dx,snow(p,at,dx)+.19,at));
  }
  cablePath.push(new T.Vector3(x+2,level+3.52,z-7));
  const path=new T.CatmullRomCurve3(cablePath);
  const wire=new Craft();
  wire.add(new T.TubeGeometry(path,30,.16,5,false),0x182030,0,0,0);
  const cable=timber(wire,timberMaterial(light));
  const contact=new T.Mesh(new T.CylinderGeometry(.068,.068,1,6).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:0xffae38}));
  const from=new T.Vector3(),to=new T.Vector3(axis(p,p.end)+4,level+5.5,p.end-1.11);
  scene.add(cable,contact);
  return (o:Order,reduced:boolean)=>{
    const r=o.race,d=o.journey!.dynamo;
    boat.visible=sea.visible=r.z>=p.end-145;
    cable.visible=r.z>=p.end-115;
    contact.visible=d.phase==='parked' || (d.phase==='connected' && !o.lit);
    if(contact.visible){
      from.set(axis(p,r.z)+r.x,grade(p,r.z)+.75,r.z);
      contact.position.lerpVectors(from,to,.5);
      contact.scale.z=from.distanceTo(to);
      contact.lookAt(to);
      contact.material.color.setHex(d.phase==='connected'?0x92ffff:0xffb13b);
    }
    if(!boat.visible)return;
    const age=r.arrival;
    const live=age>=shipAnswer;
    const pose=shipPose(age,reduced);
    const t=r.time+age;
    boat.position.set(x+pose.x,level+(reduced?0:.14*Math.sin(t*2.43)),z+pose.z);
    boat.rotation.set(reduced?0:.018*Math.sin(t*1.73),pose.heading,reduced?0:.033*Math.sin(t*2.13),'YXZ');
    lights.visible=live;
    source.set(boat.position.x,boat.position.z,live?1:0);
  };
}
