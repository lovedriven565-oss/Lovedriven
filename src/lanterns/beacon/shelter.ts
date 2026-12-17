import * as T from 'three';
import { Craft } from '../craft';
import type { Light } from './light';
import type { Route } from './profile';
import { pathX, surface } from './surface';
import { timber, timberMaterial } from './timber';

// Cantilever the gallery from the outside shoulder. The inner edge marks
// the exact safe line, without placing invisible posts across either route.
export function snowShed(scene:T.Scene,p:Route,light:Light) {
  const b=new Craft();
  const h=p.hazards.at(-1)!;
  const outer=-11.8, inner=-h.margin;
  const front=h.z-32,end=h.z+26;
  for(let i=0;i<=7;i++){
    const z=front+(end-front)*i/7;
    const x=pathX(p,z,outer),y=surface(p,z,-6);
    b.box(0x653422,x,y+2,z,1.04,10.6,.95);
    b.box(0x903b28,x+.39,y+4.7,z,.98,2.4,1.06);
    b.box(0xffda73,x+.38,y+5.33,z,1.06,.57,1.1,0,0,true);
    b.box(0x70381f,x+2.42,y+5.29,z,.5,6.42,.64,-.91);
    b.box(0x553320,x+(inner-outer)/2,y+7.13,z,inner-outer+.88,.77,.71);
    b.box(0x2d5157,x+9.4,y+6.46,z,1.75,.78,.85);
    b.box(0x93fceb,x+9.4,y+6.38,z-.39,1.34,.34,.23,0,0,true);
    if(!i) {
      b.box(0x1d3948,x+5.7,y+6.51,z-.24,5.1,2.03,.96);
      for(const side of [-1,1])
        b.box(0x76fff4,x+5.7+side*.88,y+6.51,z-.82,2.32,.37,.31,side*.54,0,true);
    }
    if(i===7)continue;
    const next=front+(end-front)*(i+1)/7;
    const dx=pathX(p,next,outer)-x,dy=surface(p,next,-6)-y;
    const yaw=Math.atan2(dx,next-z),pitch=-Math.atan2(dy,Math.hypot(dx,next-z));
    const length=Math.hypot(next-z,dx,dy)+.48;
    b.add(new T.BoxGeometry(12.09,.52,length),0x6a3721,x+5.3+dx/2,y+7.64+dy/2,(z+next)/2,0,yaw,pitch);
    b.add(new T.BoxGeometry(12.41,.7,length),0xe0f3ff,x+5.3+dx/2,y+8.23+dy/2,(z+next)/2,0,yaw,pitch);
  }
  const cover=timber(b,timberMaterial(light));
  scene.add(cover);
  return (z:number)=>{cover.visible=z>front-175 && z<end+16;};
}
