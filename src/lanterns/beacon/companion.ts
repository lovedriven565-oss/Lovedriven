import type { Route } from './profile';
import { pathX, snow } from './surface';
import { ease, mix } from '../course';

// Iskra the fox keeps pace with the whole descent. Her position is a pure
// function of the sled's progress, so she can never drift out of sight:
// she escorts the runner a few meters ahead, pulls aside at chapter
// landmarks to let the sled pass, then dashes back into the lead. At the
// lighthouse she is already waiting.
export interface FoxPose {
  x:number; y:number; z:number; yaw:number; moving:boolean; visible:boolean;
}
export function companion(p:Route){
  // Landmarks where she pulls aside and waits, as fractions of the course.
  const waits=[.27,.37,.52,.66,.83].map(frac=>p.end*frac);
  const pose:FoxPose={x:0,y:0,z:0,yaw:0,moving:true,visible:true};
  return function fox(z:number,speed:number,dt:number,time:number):FoxPose{
    void dt;
    const finished=z>p.end-8;
    // Find the next landmark ahead of the sled.
    let station=p.end+4.5;
    for(const w of waits) if(z<w-4){ station=w; break; }
    const gap=station-z;
    let fz:number,fx:number,moving:boolean;
    if(finished){
      // Waiting by the lighthouse path, facing the arriving courier.
      fz=p.end+4.5; fx=-3.1; moving=false;
    } else if(gap<26){
      // Pulling aside at the landmark: leave the racing line and sit.
      const aside=ease(26,10,gap);
      fz=station;
      fx=mix(-1.8,-4.6,aside)*(Math.floor(station)%2?1:-1);
      moving=speed>14 && gap>13;
    } else {
      // Escorting: ahead of the sled, weaving gently across the line.
      const lead=7.5+3.5*Math.sin(time*.31)+2*Math.sin(time*.73);
      fz=z+lead;
      fx=-1.8+2.6*Math.sin(time*.47)+1.2*Math.sin(time*1.3);
      moving=speed>3;
    }
    const x=pathX(p,fz,fx);
    pose.x=x;
    pose.y=snow(p,fz,fx);
    pose.z=fz;
    pose.moving=moving;
    if(moving){
      const ahead=pathX(p,fz+4,fx)-x;
      pose.yaw=Math.atan2(ahead,4);
    } else {
      pose.yaw=Math.PI+.35;
    }
    pose.visible=true;
    return pose;
  };
}
