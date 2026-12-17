// Capture before/after frames of the valley restoration for the village hub.
// The in-page driver follows the same fixed-step logic as the budget survey,
// so shots are deterministic. Usage: node --import tsx scripts/beacon-hubshots.mts <outdir>
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const outdir=process.argv[2]||'results/hubshots';
mkdirSync(outdir,{recursive:true});
const targets=[1200,1240,2900,2940,3560,3630,3700,3760];
const executablePath=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const server=await createServer({
  cacheDir:'node_modules/.vite-beacon-test',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error',
});
try {
  await server.listen();
  const url=server.resolvedUrls!.local[0]+'tests/render/hubshots.html';
  const browser=await chromium.launch({executablePath,
    args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist']});
  try {
    for(const restored of [false,true]) {
      const context=await browser.newContext({viewport:{width:390,height:800}});
      if(restored)await context.addInitScript(()=>{
        localStorage.setItem('sanki:beacon:1:standard',
          JSON.stringify({best:81.2,runs:3,stamps:[true,true,false,false,false]}));
      });
      const page=await context.newPage();
      const faults:string[]=[];
      page.on('pageerror',e=>faults.push(e.message));
      await page.goto(url);
      await page.waitForFunction(()=>typeof window.hubshots==='function');
      const result=await page.evaluate(args=>window.hubshots(...args),
        ['standard',targets,12] as Parameters<typeof window.hubshots>);
      assert.deepEqual(faults,[]);
      const tag=restored?'after':'before';
      for(const [z,png] of Object.entries(result.shots)) {
        writeFileSync(join(outdir,`${tag}-z${z}.png`),Buffer.from(png.split(',')[1],'base64'));
      }
      console.log(tag,'complete:',result.complete,'shots:',Object.keys(result.shots).join(','),'ended z',result.z);
      await context.close();
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
