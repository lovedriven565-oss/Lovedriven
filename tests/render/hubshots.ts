import { clamp, STEP } from '../../src/lanterns/course';
import { advance, newOrder } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';
import { routes, type Variant } from '../../src/lanterns/beacon/profile';
import { activeHazard } from '../../src/lanterns/beacon/hazards';

// Evidence capture for the village hub: drive the standard descent with the
// same fixed-step logic as the budget survey and photograph the canvas at
// the given sled positions. Runs entirely in-page so lighting and culling
// match production.
async function hubshots(variant:Variant,targets:number[],hz:number) {
  const p=routes[variant];
  const order=newOrder(variant,0,false);
  const scene=await buildScene(document.querySelector('canvas')!,decorateOrder(()=>order));
  const r=order.race;
  const canvas=document.querySelector('canvas')!;
  const shots:Record<number,string>={};
  const pending=[...targets].sort((a,b)=>a-b);
  let frames=0;
  r.phase='run';
  while(order.race.phase!=='result' && frames<hz*165 && pending.length) {
    const hazard=activeHazard(order,p);
    let aim:number|null=p.line(r.z+9);
    if(hazard && r.z>=hazard.start+17)aim=hazard.safe*5;
    const ticks=Math.round(1/STEP/hz);
    for(let i=0;i<ticks;i++){
      const steer=aim===null?0:clamp((aim-r.x)*.39,-1,1);
      advance(order,steer,false,null,()=>{});
    }
    scene.render(r,ticks*STEP,order.lit);
    frames++;
    while(pending.length && r.z>=pending[0]){
      shots[pending.shift()!]=canvas.toDataURL('image/png');
    }
    if(frames%12===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  scene.dispose();
  return {shots,frames,complete:order.race.phase==='result',z:Math.floor(r.z)};
}

declare global {
  interface Window { hubshots:typeof hubshots }
}

window.hubshots=hubshots;
