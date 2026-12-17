import { STEP } from '../../src/lanterns/course';
import { newOrder } from '../../src/lanterns/order';
import { decorateOrder } from '../../src/lanterns/orderView';
import { buildScene } from '../../src/lanterns/scene';
import { routes } from '../../src/lanterns/beacon/profile';
import { journeyDriver } from '../journeyDriver';

type Line='journey'|'bypass'|'hidden';
export type PerformanceSurvey=typeof performanceSurvey;

function percentile(values:number[],p:number) {
  if(!values.length)return 0;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p/100)-1)];
}

async function performanceSurvey(line:Line,maxSeconds=150,timeScale=1) {
  const upper=line==='journey',hidden=line==='hidden';
  const order=newOrder('standard',0,'journey');
  const drive=journeyDriver(upper,hidden);
  const canvas=document.querySelector('canvas')!;
  const scene=await buildScene(canvas,decorateOrder(()=>order));
  const gl=canvas.getContext('webgl2') as WebGL2RenderingContext|null;
  let rendererName='unavailable';
  if(gl){
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    rendererName=debug?String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
  }
  const r=order.race,p=routes.standard;
  r.phase='run';
  type Bucket={name:string,start:number,end:number,frames:number[],renders:number[],worst:number,worstAt:number,calls:number,callsAt:number,triangles:number,trianglesAt:number};
  const buckets:Bucket[]=p.stages.map((stage,i)=>({
    name:stage.name,start:stage.start,end:i+1===p.stages.length?p.end:p.stages[i+1].start,
    frames:[],renders:[],worst:0,worstAt:0,calls:0,callsAt:0,triangles:0,trianglesAt:0,
  }));
  let previous=performance.now(),carry=0,frames=0;
  const started=previous;
  function bucketFor(z:number){
    return buckets.find(b=>z>=b.start && z<b.end)??buckets[buckets.length-1];
  }
  while((r.phase as string)!=='result' && performance.now()-started<maxSeconds*1000 && frames<12000){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const now=performance.now(),frameSeconds=Math.max(0,(now-previous)/1000);
    previous=now;
    const elapsed=Math.min(.1,frameSeconds)*timeScale;
    carry+=elapsed;
    // Fixed simulation steps are the same ones used by the game. Rendering
    // happens at the browser's real cadence. timeScale>1 is an explicit
    // software-renderer fallback probe, not a live gameplay claim.
    let ticks=0;
    while(carry>=STEP && ticks<14*timeScale){
      drive(order);
      carry-=STEP;
      ticks++;
    }
    const renderStarted=performance.now();
    scene.render(r,elapsed,order.lit);
    const renderCpu=performance.now()-renderStarted;
    const stats=scene.stats();
    (window as any).performanceProbe={z:r.z,time:r.time,phase:r.phase,lit:order.lit,calls:stats.calls,triangles:stats.triangles};
    const bucket=bucketFor(r.z);
    bucket.frames.push(frameSeconds*1000);
    bucket.renders.push(renderCpu);
    if(frameSeconds*1000>bucket.worst){bucket.worst=frameSeconds*1000;bucket.worstAt=r.z;}
    if(stats.calls>bucket.calls){bucket.calls=stats.calls;bucket.callsAt=r.z;}
    if(stats.triangles>bucket.triangles){bucket.triangles=stats.triangles;bucket.trianglesAt=r.z;}
    frames++;
  }
  const memory=scene.stats();
  scene.dispose();
  return {
    line,timeScale,rendererName,complete:(r.phase as string)==='result',seconds:(performance.now()-started)/1000,
    frames,z:r.z,lit:order.lit,integrity:order.integrity,energy:order.energy,
    viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},
    sections:buckets.map(b=>({
      name:b.name,start:Math.round(b.start),end:Math.round(b.end),samples:b.frames.length,
      avgFps:b.frames.length?Math.round(1000/(b.frames.reduce((a,x)=>a+x,0)/b.frames.length)*10)/10:0,
      p95Ms:Math.round(percentile(b.frames,95)*10)/10,
      renderP95Ms:Math.round(percentile(b.renders,95)*10)/10,
      worstMs:Math.round(b.worst*10)/10,worstAt:Math.round(b.worstAt),
      calls:b.calls,callsAt:Math.round(b.callsAt),triangles:b.triangles,trianglesAt:Math.round(b.trianglesAt),
    })),
    geometry:memory.geometries,textures:memory.textures,
  };
}

declare global {
  interface Window { performanceSurvey:PerformanceSurvey }
}

window.performanceSurvey=performanceSurvey;
