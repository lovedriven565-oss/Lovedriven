import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const out=process.env.SANKI_RESTORATION_SHOTS || '/tmp/sanki-restoration';
const executablePath=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const positions=(process.env.SANKI_RESTORATION_Z || '3668,3825').split(',').map(Number);
await mkdir(out,{recursive:true});
const server=await createServer({
  cacheDir:'node_modules/.vite-beacon-test',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error',
});
try {
  await server.listen();
  const url=server.resolvedUrls!.local[0]+'tests/render/restoration.html';
  const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try {
    for(const z of positions){
      const stats:Record<string,unknown>={};
      for(const restored of [false,true]){
        const page=await browser.newPage({viewport:{width:390,height:700},reducedMotion:'reduce'});
        if(restored)await page.addInitScript(()=>{
          localStorage.setItem('sanki:beacon:1:standard',JSON.stringify({best:91.2,runs:1,stamps:[true,false,false,false,false],pending:[]}));
        });
        const faults:string[]=[];
        page.on('pageerror',e=>faults.push(e.message));
        page.on('console',m=>{if(m.type()==='error')faults.push(m.text())});
        await page.goto(url);
        await page.waitForFunction(()=>typeof window.restorationScene==='function');
        stats[restored?'after':'before']=await page.evaluate(at=>window.restorationScene(at),z);
        await page.screenshot({path:`${out}/${restored?'after':'before'}-${z}.png`,fullPage:true});
        assert.deepEqual(faults,[]);
        await page.close();
      }
      const before=stats.before as {triangles:number;calls:number};
      const after=stats.after as {triangles:number;calls:number};
      assert.ok(after.triangles>before.triangles,'restored village should add visible geometry');
      assert.ok(after.calls<=45 && after.triangles<=45000,'restored village exceeds the rendering budget');
      console.log(JSON.stringify({z,before,after,delta:after.triangles-before.triangles}));
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
