import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const out=process.env.SANKI_RESTORATION_SHOTS || '/tmp/sanki-restoration';
const executablePath=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const positions=(process.env.SANKI_RESTORATION_Z || '3560,3668,3790,3800,3810,3820,3825').split(',').map(Number);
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
    const baseline=new Map<number,{triangles:number;calls:number}>();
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
      const frames=await page.evaluate(z=>window.restorationScene(z),positions);
      assert.deepEqual(faults,[]);
      for(const {z,stats,png} of frames){
        const tag=restored?'after':'before';
        await writeFile(`${out}/${tag}-${z}.png`,Buffer.from(png.split(',')[1],'base64'));
        assert.ok(stats.calls<=45 && stats.triangles<=45000,`${tag} at ${z} exceeds budget`);
        if(!restored)baseline.set(z,stats);
        else {
          const before=baseline.get(z)!;
          assert.ok(stats.triangles>before.triangles,'restored village should add visible geometry');
          console.log(JSON.stringify({z,before,after:stats,delta:stats.triangles-before.triangles}));
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
