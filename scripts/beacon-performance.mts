import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, type Page } from '@playwright/test';
import { createServer } from 'vite';
import type { PerformanceSurvey } from '../tests/render/performance.ts';

const executablePath=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const lines=(process.env.SANKI_LINES?.split(',')??['journey','hidden']) as ('journey'|'bypass'|'hidden')[];
const timeScale=Number(process.env.SANKI_TIME_SCALE??1);
const angle=process.env.SANKI_PERF_ANGLE??'gl-egl';
const pixelScale=Number(process.env.SANKI_PERF_SCALE??1);
assert.ok(timeScale>=1 && timeScale<=20,'SANKI_TIME_SCALE must be 1..20');
assert.ok(pixelScale>=.2 && pixelScale<=1,'SANKI_PERF_SCALE must be .2..1');
const marks=[
  [120,'village'],[740,'mill-approach'],[910,'crossing-exit'],[1325,'sawmill'],[1810,'canyon-lip'],
  [2248,'reflector'],[2390,'ice-gallery'],[2870,'avalanche'],[3560,'harbour'],[3888,'beacon'],
] as const;

async function captureEvidence(page:Page,line:string,seconds:number) {
  const remaining=new Map(marks.map(([z,name])=>[z,name]));
  const deadline=Date.now()+(seconds+30)*1000;
  while(remaining.size && Date.now()<deadline){
    const probe=await page.evaluate(()=>(window as any).performanceProbe).catch(()=>null);
    if(probe){
      for(const [z,name] of [...remaining]){
        if(probe.z>=z){
          await page.screenshot({path:`docs/checks/journey-qa/perf-${line}-${name}-${z}.png`}).catch(()=>{});
          remaining.delete(z);
        }
      }
      if(probe.phase==='result')break;
    }
    await page.waitForTimeout(500);
  }
  for(const [z,name] of remaining)console.warn('screenshot missed',line,name,z);
}

await mkdir('docs/checks/journey-qa',{recursive:true});
const server=await createServer({
  cacheDir:'node_modules/.vite-beacon-test',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error',
});
const results:Awaited<ReturnType<PerformanceSurvey>>[]=[];
const faults:string[]=[];
try {
  await server.listen();
  const url=server.resolvedUrls!.local[0]+'tests/render/performance.html';
  const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage',
    '--use-gl=angle',`--use-angle=${angle}`,'--ignore-gpu-blocklist']});
  try {
    for(const line of lines){
      const page=await browser.newPage({viewport:{width:390,height:800},deviceScaleFactor:pixelScale,hasTouch:true,isMobile:true});
      page.on('pageerror',e=>faults.push(line+': '+e.message));
      page.on('console',m=>{if(m.type()==='error')faults.push(line+': '+m.text())});
      await page.goto(url);
      await page.waitForFunction(()=>typeof window.performanceSurvey==='function');
      const seconds=Number(process.env.SANKI_PERF_SECONDS??150);
      const resultPromise=page.evaluate(args=>window.performanceSurvey(...args),[line,seconds,timeScale] as Parameters<PerformanceSurvey>);
      const shots=captureEvidence(page,line,seconds);
      const result=await resultPromise;
      await shots;
      results.push(result);
      console.log(JSON.stringify(result));
      await page.close();
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
await mkdir('docs/checks/journey-qa',{recursive:true});
await writeFile('docs/journey-performance-results.json',JSON.stringify({generatedAt:new Date().toISOString(),results,faults},null,2)+'\n');
assert.deepEqual(faults,[]);
for(const result of results){
  assert.ok(result.complete,result.line+' did not complete');
  assert.equal(result.integrity,100);
  assert.ok(result.frames>100,'too few real frames measured');
}
