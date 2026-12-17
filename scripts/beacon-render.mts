import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import type { Survey } from '../tests/render/survey.ts';
import { passages } from '../src/lanterns/beacon/crossing.ts';

const executablePath=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const hz=Number(process.env.SANKI_HZ??12);
const viewport=process.argv.includes('--wide')?{width:32,height:18}:{width:18,height:32};
assert.ok(Number.isInteger(hz) && hz>=8 && 120%hz===0,'Choose a divisor of 120 from 8 to 120');
const server=await createServer({
  cacheDir:'node_modules/.vite-beacon-test',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error',
});
const results:Awaited<ReturnType<Survey>>[]=[];
const faults:string[]=[];
try {
  await server.listen();
  const url=server.resolvedUrls!.local[0]+'tests/render/';
  const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage',
    ...(process.env.SANKI_ANGLE==='gl-egl'?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist']:[])]});
  try {
    for(const variant of ['standard','long'] as const) {
      for(const line of ['fast','ford',...passages,'journey','bypass','hidden'] as const) {
        const journey=line==='journey'||line==='bypass'||line==='hidden';
        const adventure=!journey && line!=='fast' && line!=='ford';
        if((journey || adventure) && variant==='long')continue;
        if(process.argv.includes('--journey') && !journey)continue;
        if(process.argv.includes('--adventure') && !adventure)continue;
        if(process.env.SANKI_ROUTE && process.env.SANKI_ROUTE!==variant)continue;
        if(process.env.SANKI_LINE && process.env.SANKI_LINE!==line)continue;
        // A small framebuffer of the same aspect ratio has the same frustum and draw calls.
        // This is a geometry budget test. Timing needs actual hardware.
        const page=await browser.newPage({viewport,
          reducedMotion:line==='ford'||line==='logs'||line==='bypass'?'reduce':'no-preference'});
        // Survey the return trip on both distances, including the charging loop.
        if(line==='ford'||line==='journey')await page.addInitScript(()=>{
          localStorage.setItem('sanki:beacon:1:standard',JSON.stringify({best:91,runs:1,stamps:[true]}));
        });
        page.on('pageerror',e=>faults.push(e.message));
        page.on('console',m=>{if(m.type()==='error')faults.push(m.text())});
        const models=new Set<string>();
        page.on('response',response=>{
          if(response.ok() && response.url().endsWith('.glb'))models.add(response.url());
        });
        await page.goto(url);
        await page.waitForFunction(()=>typeof window.survey==='function');
        const result=await page.evaluate(args=>window.survey(...args),[variant,line,hz] as Parameters<Survey>);
        results.push(result);
        console.log(JSON.stringify({...result,viewport}));
        assert.equal(models.size,adventure?12:journey?22:23,'Only load the models for the selected route');
        await page.close();
      }
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
assert.ok(results.length>0,'Expected at least one route and line');
assert.deepEqual(faults,[]);
for(const r of results) {
  assert.ok(r.complete && r.integrity===100);
  assert.equal(r.lit,!r.passage);
  if(r.passage){
    assert.equal(r.passage,r.line);
    assert.equal(r.attempt,0);
  }
  if(r.yard) {
    assert.equal(r.yard,r.line==='journey'?'deck':'forest');
    assert.equal(r.avalanche,r.line==='journey'?'sprint':'shelter');
    assert.equal(r.gallery,r.line==='hidden'?'tunnel':'idle');
    assert.equal(r.contact,'connected');
    assert.equal(r.cast,r.line==='journey'?'clean':'free');
  }
  assert.equal(r.loop,r.line==='ford'||r.line==='bypass'||r.line==='hidden');
  assert.equal(r.ice,r.line==='fast'||r.line==='journey');
  assert.equal(r.bridge,r.line==='fast'||r.line==='journey');
  assert.deepEqual(r.after,[0,0],'Scene resources retained after leaving the order');
  assert.deepEqual(r.violations,[],r.variant+' '+r.line+' exceeds budget near '+r.violations.join(', '));
}
