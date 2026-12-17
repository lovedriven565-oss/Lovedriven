import * as T from 'three';
import type { Models } from './models';
import type { Route } from './profile';
import { pathX, snow } from './surface';
import { ease } from '../course';
import { tell, type Order } from '../order';

// Hidden reliquary chests reward leaving the racing line. Found chests are
// remembered on this device only; the campaign book stays untouched.
const KEY='beacon-treasures-v1';

function recall():Set<number>{
  try{
    const raw=localStorage.getItem(KEY);
    return new Set(raw?JSON.parse(raw):[]);
  }catch{ return new Set(); }
}
function keep(found:Set<number>){
  try{ localStorage.setItem(KEY,JSON.stringify([...found])); }catch{ /* private mode */ }
}

function flame(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const pen=canvas.getContext('2d')!;
  const glow=pen.createRadialGradient(32,32,2,32,32,30);
  glow.addColorStop(0,'rgba(255,214,120,1)');
  glow.addColorStop(.4,'rgba(255,166,60,.55)');
  glow.addColorStop(1,'rgba(255,140,40,0)');
  pen.fillStyle=glow;
  pen.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(canvas);
  return map;
}

export function treasures(scene:T.Scene,p:Route,models:Models){
  // Race-frame spots just off the guidance line: the ford reward, the pine
  // meadow, the repair shelter and the last meadow before the quay.
  const spots=[
    {z:p.mill.landing+34,x:7.4},
    {z:p.pine+26,x:-8.2},
    {z:p.fork.merge+58,x:6.9},
    {z:p.quay.crest-88,x:-7.6},
  ];
  const found=recall();
  const shimmer=flame();
  interface Chest{
    group:T.Group; light:T.Sprite; z:number; x:number; y:number;
    taken:boolean; pop:number; index:number;
  }
  const scale=1.3;
  const chests:Chest[]=spots.map((spot,index)=>{
    const y=snow(p,spot.z,spot.x)+.363*scale-.09;
    const group=models.place(scene,'reliquary',pathX(p,spot.z,spot.x),y,spot.z,scale,Math.PI+.5+index*.8);
    const light=new T.Sprite(new T.SpriteMaterial({
      map:shimmer,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.85,
    }));
    light.scale.setScalar(1.5);
    light.position.copy(group.position).y+=1.5;
    scene.add(light);
    return {group,light,z:spot.z,x:spot.x,y,taken:found.has(index),pop:0,index};
  });
  let dirty=false;
  for(const chest of chests) if(chest.taken) chest.light.visible=false;
  function update(o:Order){
    const r=o.race;
    for(const chest of chests){
      chest.group.visible=Math.abs(r.z-chest.z)<300;
      if(!chest.taken){
        chest.light.material.opacity=.55+.4*Math.sin(r.time*3.1+chest.index*2.2);
        chest.light.visible=r.z>chest.z-160 && r.z<chest.z+30;
        const near=Math.abs(r.z-chest.z)<3.2 && Math.abs(r.x-chest.x)<2.9;
        if(near && r.speed>0){
          chest.taken=true;
          chest.pop=0;
          found.add(chest.index);
          dirty=true;
          tell(o,`Тайник найден · ${found.size} из ${chests.length}`,2.4);
        }
      } else if(chest.pop<1){
        chest.pop=Math.min(1,chest.pop+.045);
        const open=ease(0,.55,chest.pop);
        chest.group.scale.setScalar(scale*(1+open*.28*(1-chest.pop)));
        chest.group.position.y=chest.y+open*.9;
        chest.light.material.opacity=(1-chest.pop)*1.4;
        chest.light.scale.setScalar(1.5+chest.pop*4.5);
        chest.light.position.y=chest.y+1.5+chest.pop*2.4;
        chest.light.visible=chest.pop<1;
      } else {
        chest.light.visible=false;
      }
    }
    if(dirty){ keep(found); dirty=false; }
  }
  function count(){ return chests.filter(c=>c.taken).length; }
  return {update,count,total:chests.length};
}
