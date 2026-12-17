import * as T from 'three';
import type { Models } from './models';
import type { Route } from './profile';
import { pathX, snow } from './surface';
import { ease, mix } from '../course';
import type { Order } from '../order';

// Small living moments: a hare darting across the slope, an owl on its
// stump by the start, ice spires in the grotto, hero spruces and the
// harbour bell shrine. Everything is scenery; only the hare moves.
export function wildlife(scene:T.Scene,p:Route,models:Models){
  // The owl arrives with its own carved stump. Center pivot: half-height
  // inside the model is .952 of unit scale.
  const owlZ=72,owlX=5.4,owlScale=.5;
  const owl=models.place(scene,'owl',pathX(p,owlZ,owlX),snow(p,owlZ,owlX)+.952*owlScale-.05,owlZ,owlScale,Math.PI+1.9);

  // Ice spires in the blue grotto. The model is a hanging icicle; flipped
  // upside down it reads as a floor spike, half buried at the base.
  const grotto=[[.615,13.5,2.0,.4],[.645,-14,1.7,2.2],[.668,15.5,2.3,4.4]] as const;
  const spikes:T.Object3D[]=[];
  for(const [frac,x,scale,yaw] of grotto){
    const z=p.end*frac;
    const spike=models.place(scene,'spire',pathX(p,z,x),snow(p,z,x)+.5*scale*.62,z,scale,yaw);
    spike.rotation.z=Math.PI;
    spike.userData.z=z;
    spikes.push(spike);
  }
  // Hero spruces: the pine meadow, the last meadow and the finish.
  const spruces:[[number,number,number],[number,number,number]]=[
    [p.quay.crest-140,11,5.4],
    [p.end-36,9.5,6.8],
  ];
  const spruceNodes:T.Object3D[]=[];
  for(const [z,x,scale] of spruces){
    const tree=models.place(scene,'spruce',pathX(p,z,x),snow(p,z,x)+.5*scale-.25,z,scale,(z%7)*.9);
    tree.userData.z=z;
    spruceNodes.push(tree);
  }
  // The little wooden bell shrine greets the pier approach.
  const bellZ=p.quay.crest+16,bellX=-8.6,bellScale=2.2;
  models.place(scene,'belltower',pathX(p,bellZ,bellX),snow(p,bellZ,bellX)+.945*bellScale-.3,bellZ,bellScale,Math.PI-.35);

  // Hare crossings: startled out of the trees as the sled bears down.
  const hareScale=.85;
  const crossings=[.3,.585].map(frac=>({z:p.end*frac,fired:false}));
  interface Hare{ group:T.Group|null; run:{z:number;from:number;side:number;start:number}|null }
  const hares:Hare[]=crossings.map(()=>({group:null,run:null}));
  function update(o:Order){
    const r=o.race;
    // The owl is a close-range detail: at 130m it is three pixels in fog.
    owl.visible=Math.abs(r.z-owlZ)<130;
    // Hero spruces melt into the billboard forest beyond ~330m of fog.
    for(const tree of spruceNodes){
      tree.visible=Math.abs(r.z-(tree.userData.z as number))<330;
    }
    for(const spike of spikes){
      const dz=r.z-(spike.userData.z as number);
      spike.visible=Math.abs(dz)<220;
    }
    crossings.forEach((crossing,i)=>{
      const hare=hares[i];
      if(!crossing.fired && r.z>crossing.z-95 && r.z<crossing.z-20 && r.speed>4){
        crossing.fired=true;
        const side=i%2?-1:1;
        hare.run={z:r.z+26+Math.min(r.speed,30)*.4,from:12*side,side,start:r.time};
        const x=pathX(p,hare.run.z,hare.run.from);
        hare.group=models.place(scene,'hare',x,snow(p,hare.run.z,hare.run.from)+.427*hareScale,hare.run.z,hareScale);
      }
      if(!hare.run || !hare.group) return;
      const run=hare.run;
      const t=(r.time-run.start)/3.4;
      if(t>1.15){ hare.group.visible=false; hare.run=null; return; }
      const lateral=mix(run.from,-run.from,ease(0,1,Math.min(t,1)));
      const z=run.z+t*14;
      hare.group.visible=true;
      hare.group.position.set(pathX(p,z,lateral),snow(p,z,lateral)+.427*hareScale+Math.abs(Math.sin(t*26))*.2,z);
      // The hare pose runs along its local X axis; yaw steers the dash
      // across the slope with a slight downhill bias.
      const dx=(-2*run.from)/3.4, dz=14/3.4;
      hare.group.rotation.y=Math.atan2(dx,dz)+Math.PI/2;
    });
  }
  return {update};
}
