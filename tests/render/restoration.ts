import { DefaultLoadingManager } from 'three';
import { newOrder } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';

async function restorationScene(positions:number[]) {
  const order=newOrder('standard');
  const canvas=document.querySelector('canvas')!;
  const scene=await buildScene(canvas,decorateOrder(()=>order));
  const r=order.race;
  r.phase='run';
  r.speed=28;
  // Trigger streaming before capturing the pier and the generator socket.
  const loaded=new Promise<void>((resolve,reject)=>{
    DefaultLoadingManager.onLoad=resolve;
    DefaultLoadingManager.onError=url=>reject(new Error(url));
  });
  r.z=3500;
  scene.render(r,.1,false);
  await loaded;
  const shots=positions.map(z=>{
    r.z=z;
    r.time=z/42;
    for(let i=0;i<4;i++)scene.render(r,.1,false);
    return {z,stats:scene.stats(),png:canvas.toDataURL()};
  });
  scene.dispose();
  return shots;
}

declare global {
  interface Window { restorationScene:typeof restorationScene }
}
window.restorationScene=restorationScene;
