import { clamp, STEP } from '../../src/lanterns/course';
import { advance, newOrder, target } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';
import { routes, type Variant } from '../../src/lanterns/beacon/profile';
import { activeHazard } from '../../src/lanterns/beacon/hazards';
import type { Passage } from '../../src/lanterns/beacon/mechanisms';
import { millDriver } from '../millDriver';
import { journeyDriver } from '../journeyDriver';

type Line='fast'|'ford'|'journey'|'bypass'|'hidden'|Passage;
export type Survey=typeof survey;

async function survey(variant:Variant,line:Line,hz:number) {
  const p=routes[variant];
  const journey=line==='journey'||line==='bypass'||line==='hidden'?journeyDriver(line==='journey',line==='hidden'):null;
  const drive=line==='ice'||line==='logs'||line==='jump'?millDriver(line):null;
  const order=newOrder(variant,0,journey?'journey':!!drive);
  const scene=await buildScene(document.querySelector('canvas')!,decorateOrder(()=>order));
  const r=order.race;
  let frames=0,worstCalls=0,atCalls=0,worstTriangles=0,atTriangles=0;
  let before:ReturnType<typeof target>=null,since=0;
  const violations:number[]=[];
  const fast=line==='fast';
  function measure(dt:number) {
    scene.render(r,dt,order.lit);
    const {calls,triangles}=scene.stats();
    if(calls>worstCalls){worstCalls=calls;atCalls=r.z;}
    if(triangles>worstTriangles){worstTriangles=triangles;atTriangles=r.z;}
    if((calls>45 || triangles>45000) && violations.length<10) violations.push(Math.floor(r.z));
    frames++;
  }
  measure(0);
  r.phase='run';
  // Same fixed step as the game. Allow time to read each warning before
  // steering. A different line changes both the camera and visible objects.
  while(order.race.phase!=='result' && frames<hz*165) {
    const t=target(order);
    if(before!==t) {before=t;since=r.time;}
    const action=fast && t!=='shield' && r.time-since>.45?t:null;
    const hazard=activeHazard(order,p);
    let aim=fast?p.line(r.z+9):null;
    if(hazard && r.z>=hazard.start+17) aim=hazard.safe*5;
    const ticks=Math.round(1/STEP/hz);
    for(let i=0;i<ticks;i++){
      if(journey){journey(order);continue;}
      if(drive) {
        const {steer,action}=drive(order);
        advance(order,steer,false,null,()=>{},order.attempt,action);
        continue;
      }
      const steer=aim===null?0:clamp((aim-r.x)*.39,-1,1);
      advance(order,steer,action==='pine'||action==='ring',i===0?action:null,()=>{});
    }
    measure(ticks*STEP);
    // Yield to the loader so later chapters include their streamed meshes.
    if(frames%12===0) await new Promise(resolve=>setTimeout(resolve,0));
  }
  const memory=scene.stats();
  scene.dispose();
  const after=scene.stats();
  return {variant,line,hz,frames,worstCalls,atCalls:Math.floor(atCalls),
    worstTriangles,atTriangles:Math.floor(atTriangles),violations,lit:order.lit,
    avalanche:order.journey?.snow,gallery:order.journey?.mirror.phase,contact:order.journey?.dynamo.phase,cast:order.journey?.cast,
    yard:order.journey?.crane.route,passage:order.crossing?.passage,complete:order.race.phase==='result',attempt:order.attempt,
    ice:order.iceJump,bridge:r.crossed,loop:order.loop,integrity:order.integrity,
    geometry:memory.geometries,textures:memory.textures,
    after:[after.geometries,after.textures]};
}

declare global {
  interface Window { survey:Survey }
}

window.survey=survey;
