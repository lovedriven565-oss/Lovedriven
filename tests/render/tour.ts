// Visual inspection harness: teleport along the order course and render
// single frames for screenshot capture. Not part of the budget suite.
import { STEP } from '../../src/lanterns/course';
import { advance, newOrder } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';
import { routes, type Variant } from '../../src/lanterns/beacon/profile';

let context:null|{
  order:ReturnType<typeof newOrder>;
  scene:Awaited<ReturnType<typeof buildScene>>;
}=null;

async function boot(variant:Variant){
  context?.scene.dispose();
  const order=newOrder(variant);
  const scene=await buildScene(document.querySelector('canvas')!,decorateOrder(()=>order));
  context={order,scene};
  order.race.phase='run';
  (window as unknown as {__stage:unknown}).__stage=scene;
  return true;
}

async function seek(z:number,x=0){
  if(!context) return false;
  const {order,scene}=context;
  const r=order.race;
  r.z=z; r.x=x; r.speed=14; r.vx=0;
  // Let streamed models arrive before the capture.
  for(let pass=0;pass<40;pass++){
    for(let i=0;i<4;i++) advance(order,0,false,null,()=>{});
    scene.render(r,4*STEP,order.lit);
    await new Promise(resolve=>setTimeout(resolve,30));
    if((order as {race:{z:number}}).race.z>z+6) break;
  }
  return true;
}

async function frame(){
  if(!context) return false;
  const {order,scene}=context;
  scene.render(order.race,0,order.lit);
  return true;
}

function spots(variant:Variant){
  const p=routes[variant];
  return {
    owl:72, tre1:p.mill.landing+34, tre2:p.pine+26, tre3:p.fork.merge+58,
    tre4:p.quay.crest-88, hare1:p.end*.3, hare2:p.end*.585,
    spire:p.end*.645, spruce1:p.pine+64, spruce3:p.end-36,
    bell:p.quay.crest+16, end:p.end,
  };
}

// Continuous honest ride from whatever the current position is: advances
// the fixed-step simulation in small wall-clock batches so companions,
// wildlife and streamed models all evolve naturally.
async function play(seconds:number,steerX:boolean=true){
  if(!context) return false;
  const {order,scene}=context;
  const r=order.race;
  const ticks=Math.round(seconds/STEP);
  for(let i=0;i<ticks;i++){
    const steer=steerX?Math.max(-1,Math.min(1,(0-r.x)*.2)):0;
    advance(order,steer,false,null,()=>{});
    if(i%12===0){
      scene.render(r,12*STEP,order.lit);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
  }
  scene.render(r,0,order.lit);
  return true;
}

declare global {
  interface Window { tourBoot:typeof boot; tourSeek:typeof seek; tourFrame:typeof frame; tourSpots:typeof spots }
}
window.tourBoot=boot;
window.tourSeek=seek;
window.tourFrame=frame;
window.tourSpots=spots;
(window as unknown as {tourPlay:typeof play}).tourPlay=play;
