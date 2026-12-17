import * as T from 'three';
import { Craft } from '../craft';
import type { Order } from '../order';
import { bellSwing } from './mechanisms';
import { halo } from './glow';
import { atmosphere, type Light } from './light';
import type { Models } from './models';
import type { Route } from './profile';
import { grade, pathX } from './surface';
import { timber, timberMaterial } from './timber';

// A still basin, sheltered from the river above. The landing, hull and
// reflections have one waterline on both versions of the descent.
export function harbour(scene:T.Scene,p:Route,models:Models,light:Light,restored=false) {
  const {crest,foot,pier,last}=p.quay;
  const level=grade(p,foot)-1.2;
  const group=new T.Group();
  scene.add(group);
  const dock=models.place(group,'dock',pathX(p,pier,-21.5),level+7.82,pier,28,-.2);
  const lamp=halo(dock,-.042,.17,.22,.33,0xffac41);
  const bell=new T.Vector3();
  const pierLight=new T.Mesh(new T.SphereGeometry(.465,7,5),new T.MeshBasicMaterial({color:0xffe786}));
  group.add(pierLight);
  const quay=new Craft();
  let prev:T.Vector3|undefined;
  for(let at=crest+1;at<last-15;at+=12){
    const x=pathX(p,at,-11.27),y=grade(p,at);
    const point=new T.Vector3(x,y+1.33,at);
    quay.add(new T.CylinderGeometry(.31,.43,6,6),0x6d4023,x,y-1.42,at);
    quay.add(new T.CylinderGeometry(.43,.39,.39,6),0xeff8ff,x,y+1.68,at);
    quay.add(new T.CylinderGeometry(.335,.34,.23,6),0xffb03d,x,y+1.15,at,0,0,0,true);
    if(prev) {
      let a=prev;
      for(let j=1;j<=4;j++){
        const b=prev.clone().lerp(point,j/4);
        b.y-=.53*Math.sin(Math.PI*j/4);
        const mid=a.clone().lerp(b,.5),d=b.clone().sub(a);
        quay.add(new T.BoxGeometry(.115,.115,d.length()+.07),0x865430,
          mid.x,mid.y,mid.z,0,Math.atan2(d.x,d.z),Math.atan2(-d.y,Math.hypot(d.x,d.z)));
        a=b;
      }
    }
    prev=point;
  }
  // Once any delivery is done the harbour keeps its lamps burning:
  // warm halos crown every second post of the rebuilt quay.
  if(restored){
    for(let at=crest+13;at<last-15;at+=24){
      const x=pathX(p,at,-11.27),y=grade(p,at);
      const glow=halo(group,x,y+1.75,at,4.6,0xffb546);
      glow.material.opacity=.52;
    }
  }
  group.add(timber(quay,timberMaterial(light)));
  const pos:number[]=[],idx:number[]=[];
  for(let s=crest-44;s<=last+3;s+=4){
    const i=pos.length/3;
    for(const x of [-132,-10.65]) pos.push(pathX(p,s,x),level,s);
    if(i) idx.push(i-2,i,i+1,i-2,i+1,i-1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setIndex(idx);
  const water=new T.Mesh(geometry,new T.ShaderMaterial({
    side:T.DoubleSide, uniforms:{...light.uniforms,bell:{value:bell}},
    vertexShader:`
      varying vec3 world;
      void main(){world=position; gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader:`
      ${atmosphere}
      varying vec3 world;
      uniform vec3 bell;
      void main(){
        vec3 n=texture2D(grain,world.xz*vec2(.043,.124)+clock*.021).rgb;
        vec3 fine=texture2D(grain,world.xz*vec2(.145,.26)+.06*n.gb-clock*.026).rgb;
        vec3 eye=normalize(cameraPosition-world);
        vec3 normal=normalize(vec3(n.g-.5,3.8,n.r-.5+(fine.b-.5)*.51));
        vec3 ray=reflect(-eye,normal);
        float spec=pow(max(0.,dot(ray,normalize(bell-world))),54.);
        vec3 c=mix(vec3(.002,.026,.043),vec3(.09,.26,.4),n.g*n.r);
        c+=vec3(.11,.2,.29)*smoothstep(.0,.35,ray.y);
        float glimmer=smoothstep(.71,.91,fine.g)*smoothstep(.51,.69,n.b);
        c+=vec3(.87,.64,.36)*glimmer;
        c+=vec3(1.,.51,.13)*(spec*1.94+exp(-.009*dot(world.xz-bell.xz,world.xz-bell.xz))*.42);
        gl_FragColor=vec4(air(c,world),1.);
        #include <colorspace_fragment>
      }`
  }));
  group.add(water);
  return (o:Order,reduced:boolean)=>{
    const z=o.race.z;
    group.visible=z>crest-147 && z<last+15;
    if(!group.visible)return;
    dock.visible=pierLight.visible=z>pier-182 && z<pier+23;
    const angle=reduced?0:bellSwing(o);
    const paint=models.materials.get('dock');
    if(paint)paint.uniforms.live.value=angle;
    lamp.position.set(-.042+.049*Math.sin(angle),.219-.049*Math.cos(angle),.22);
    lamp.material.opacity=.51+Math.abs(angle)*.44;
    dock.localToWorld(bell.copy(lamp.position));
    pierLight.position.copy(bell);
  };
}
