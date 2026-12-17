import { bay } from './bay';
import { shipAnswer, shipPose } from './dynamo';
import { villageState } from './restoration';
import { restorationView } from './restorationView';
import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { ease } from '../course';
import { halo } from './glow';
import { atmosphere, type Light } from './light';
import { timber, timberMaterial } from './timber';
import { socketState } from './mechanisms';
import { harbour } from './harbour';
import { circumference, loopPose } from './loop';
import type { Models } from './models';
import { COST, type Route } from './profile';
import { axis, grade } from './surface';

function chargingTurn(scene:T.Scene,p:Route,light:Light) {
  const turn=new T.Group();
  scene.add(turn);
  const wood=new Craft(), pos:number[]=[], uv:number[]=[], index:number[]=[];
  for(let i=0;i<=96;i++){
    const d=i*circumference/96;
    const k=pos.length/3;
    for(const x of [-7.6,-5,0,5,7.6]){
      const a=loopPose(p,d,x);
      pos.push(a.x,a.y+.025,a.z);
      uv.push(x,d);
    }
    if(i>0) for(let j=k;j<k+4;j++) index.push(j-5,j,j+1,j-5,j+1,j-4);
    if(i<14 || i>82 || i%3!==0) continue;
    for(const side of [-1,1]){
      const point=loopPose(p,d,7.7*side);
      wood.box(0x5e3a23,point.x,point.y-5,point.z,.52,14,.52);
      wood.box(0xffbf4b,point.x,point.y+1.53,point.z,.64,.64,.64,0,0,true);
      wood.box(0xfffaff,point.x,point.y+2,point.z,.82,.39,.82);
      const next=loopPose(p,d+3*circumference/96,7.7*side);
      const dx=next.x-point.x,dy=next.y-point.y,dz=next.z-point.z;
      wood.add(new T.BoxGeometry(.37,.52,Math.hypot(dx,dy,dz)+.22),0x6a351f,
        point.x+dx*.5,point.y+dy*.5+.76,point.z+dz*.5,0,Math.atan2(dx,dz),Math.atan2(-dy,Math.hypot(dx,dz)));
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  const floor=new T.Mesh(geo,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:light.uniforms,
    vertexShader:`
      varying vec2 st;
      void main(){st=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 st;
      uniform sampler2D grain;
      void main(){
        float gap=smoothstep(.0,.11,fract(st.y*.94));
        vec3 n=texture2D(grain,st*vec2(.045,.093)).rgb;
        float track=1.-smoothstep(.04,.31,abs(abs(st.x)-.58));
        vec3 c=mix(vec3(.082,.14,.29),vec3(.17,.28,.54),gap);
        c*=.64+.42*n.b+.36*n.g;
        float dz=mod(st.y+2.945,5.89)-2.945;
        c+=vec3(.64,.26,.055)*exp(-.138*(pow(7.7-abs(st.x),2.)+dz*dz));
        c+=vec3(.76,.38,.04)*track;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }));
  turn.add(floor,wood.mesh());
  const coil=new T.Mesh(new T.TorusGeometry(3,.19,7,30),new T.MeshBasicMaterial({color:0xffcb47}));
  const mid=loopPose(p,circumference*.5,0);
  coil.position.set(mid.x,mid.y+2,mid.z);
  coil.rotation.y=mid.yaw;
  halo(coil,0,0,0,13);
  turn.add(coil);
  return (o:Order)=>{
    const r=o.race;
    turn.visible=r.z>p.end-174 && (o.energy<COST || o.loop) && r.z<p.end-31;
    coil.visible=o.energy<COST;
  };
}

export function startHeadland(scene:T.Scene,models:Models,light:Light) {
  // The headland is framed through the first bend. Keep its silhouette
  // clear of the spruce canopy on a phone, including during the push-in.
  const distantZ=281, distantX=109, distantY=27;
  const distant=models.place(scene,'tower',distantX,distantY,distantZ,43);
  const peakGeo=new T.CylinderGeometry(21,62,92,12,3);
  const peakPos=peakGeo.getAttribute('position');
  for(let i=0;i<peakPos.count;i++){
    const vx=peakPos.getX(i), vy=peakPos.getY(i), vz=peakPos.getZ(i);
    const angle=Math.atan2(vz,vx);
    const jag=1+.14*Math.sin(angle*3.7+vy*.13)+.09*Math.cos(angle*6.1-vy*.19);
    peakPos.setXYZ(i,vx*jag,vy,vz*jag);
  }
  peakGeo.computeVertexNormals();
  const peak=new T.Mesh(peakGeo,new T.ShaderMaterial({
    uniforms:light.uniforms,
    vertexShader:`
      varying vec3 world,n;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        n=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world,n;
      void main(){
        vec3 normal=normalize(n);
        vec3 coarse=texture2D(grain,world.xz*.035+world.y*.018).rgb;
        float nl=max(0.,dot(normal,normalize(vec3(.52,.78,.42))));
        vec3 rock=mix(vec3(.07,.11,.19),vec3(.24,.29,.37),coarse.r*.7+.3*nl);
        vec3 snowCap=mix(vec3(.34,.49,.71),vec3(1.,.93,.85),nl);
        float cap=smoothstep(.28,.64,normal.y+coarse.g*.35-.08);
        vec3 c=mix(rock*(.65+.55*nl),snowCap,cap);
        gl_FragColor=vec4(mix(air(c,world),c,.36),1.);
        #include <colorspace_fragment>
      }`
  }));
  peak.position.set(distantX,distantY-63,distantZ);
  scene.add(peak);
  return (z:number)=>{distant.visible=peak.visible=z<175;};
}

export function coastline(scene:T.Scene,p:Route,models:Models,light:Light,journey=false) {
  const boat=journey?bay(scene,p,light):null;
  const turn=chargingTurn(scene,p,light);
  const village=restorationView(scene,p,light);
  const restored=villageState();
  const dock=harbour(scene,p,models,light);
  const z=p.end+53, x=axis(p,z)+2.5, y=grade(p,z), h=44;
  const tower=models.place(scene,'tower',x,y+h*.47,z,h);
  const headland=startHeadland(scene,models,light);
  const contact=new Craft();
  const arms:T.Mesh[]=[];
  const hardwood=timberMaterial(light);
  const base=grade(p,p.end), cx=axis(p,p.end);
  for(const s of [-1,1]){
    contact.box(0x553021,cx+s*4,base+2,p.end,.63,8,.64);
    for(let i=0;i<5;i++) contact.box(0xe19a39,cx+s*4,base+1.1+i*.36,p.end,.86,.16,.86);
    contact.box(0x7dffff,cx+s*4,base+3.1,p.end,.76,.62,.75,0,0,true);
    const shoulder=new Craft();
    shoulder.box(0x623425,-s*1.81,0,0,4.32,.57,.72);
    shoulder.box(0xc4e7ff,-s*1.81,.38,0,4.39,.24,.84);
    shoulder.box(0x994b26,-s*3.64,0,0,.53,.74,.92);
    shoulder.box(0xffcc66,-s*3.64,0,-.52,.34,.49,.21,0,0,true);
    const arm=timber(shoulder,hardwood);
    arm.position.set(cx+s*4,base+5.68,p.end);
    arms.push(arm);
  }
  const frame=timber(contact,hardwood);
  frame.add(...arms);
  const socket=models.place(frame,'socket',cx+4,base+3.03,p.end-1.11,4.24);
  let lid:T.Object3D|undefined;
  scene.add(frame);
  const lamp=halo(scene,x,y+h*.745,z-5,25,0xffb546);
  const beam=new T.Mesh(new T.ConeGeometry(20,144,24,1,true).rotateX(-Math.PI/2).translate(0,0,72),
    new T.ShaderMaterial({
      uniforms:{power:{value:0}},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
      vertexShader:`
        varying float intensity;
        void main(){
          float t=position.z/144.;
          intensity=(1.-t)*(1.-t);
          ${journey?`
          vec3 ray=normalize((modelViewMatrix*vec4(position,1.)).xyz);
          float chord=abs(dot(ray,normalize(normalMatrix*normal)));
          intensity*=smoothstep(.0,.68,chord);`:''}
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying float intensity;
        uniform float power;
        void main(){
          gl_FragColor=vec4(1.,.71,.31,intensity*power*.28);
        }`
    }));
  beam.position.set(x,y+h*.742,z);
  scene.add(beam);
  return (o:Order,reduced:boolean)=>{
    const r=o.race;
    turn(o);
    boat?.(o,reduced);
    const active=restored(r.z>p.quay.crest-147);
    village.visible=active && r.z>p.at(3690)-185;
    dock(o,reduced,active);
    tower.visible=r.z>p.end-232;
    headland(r.z);
    frame.visible=r.z>p.end-177;
    const move=o.lit ? (reduced?1:ease(.035,.76,r.arrival)) : 0;
    arms[0].rotation.z=move*2.85;
    arms[1].rotation.z=-move*2.85;
    const {beam:live,open,powered}=socketState(o);
    if(frame.visible){
      lid??=socket.getObjectByName('lid');
      if(lid)lid.rotation.x=1.53*(1-open);
      const outlet=models.materials.get('socket');
      if(outlet)outlet.uniforms.live.value=powered;
    }
    // The lens keeps a small ember. Only the socket can power the beam.
    const ember=active && !o.lit ? .16 : 0;
    beam.visible=lamp.visible=live>0;
    models.materials.get('tower')!.uniforms.live.value=live || ember;
    lamp.material.opacity=.49*live;
    beam.material.uniforms.power.value=live;
    const sweep=journey?(reduced?1:ease(.6,shipAnswer,r.arrival)):0;
    const tug=journey?shipPose(r.arrival,reduced):null;
    const yaw=tug?3.53+(Math.atan2(tug.x,tug.z)-3.53)*sweep:reduced?2.68:1.69+Math.min(r.arrival,3.25)*.623;
    beam.rotation.set(.395+.30*sweep,yaw,0,'YXZ');
    light.uniforms.beam.value.set(x,z,yaw,live);
  };
}
