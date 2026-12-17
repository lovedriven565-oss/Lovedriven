import { newOrder } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';

async function restorationScene(z:number) {
  const order=newOrder('standard');
  const scene=await buildScene(document.querySelector('canvas')!,decorateOrder(()=>order));
  const r=order.race;
  r.phase='run';
  r.z=z;
  r.x=0;
  r.time=z/42;
  r.speed=28;
  for(let i=0;i<10;i++) scene.render(r,.1,order.lit);
  return scene.stats();
}

declare global {
  interface Window { restorationScene:typeof restorationScene }
}
window.restorationScene=restorationScene;
