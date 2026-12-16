import assert from 'node:assert/strict';
import { spawn,execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp,readdir,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

// Start the production entry point on an ephemeral loopback port. No real
// account, bot key, client bypass or existing progress file is involved.
const index=await readFile('dist/index.html','utf8');
const sandbox=await mkdtemp(join(tmpdir(),'sanki-server-'));
const token='fixture-'+randomBytes(24).toString('hex');
const env={...process.env,NODE_ENV:'production',PORT:'0',SANKI_BIND_ADDRESS:'127.0.0.1',
  TELEGRAM_BOT_TOKEN:token,ALLOW_UNVERIFIED_CLIENTS:'false',
  DOTENV_CONFIG_PATH:join(sandbox,'.env'),
  PROFILE_STORE_PATH:join(sandbox,'profiles.json'),REFERRAL_STORE_PATH:join(sandbox,'referrals.json'),
  BEACON_STORE_DIR:join(sandbox,'beacon')};
const child=spawn(process.execPath,['server.ts'],{env,stdio:['ignore','pipe','inherit']});
try {
  const base=await new Promise<string>((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Server startup timed out')),30_000);
    child.once('error',reject);
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited '+code))});
    child.stdout.on('data',data=>{
      const match=String(data).match(/http:\/\/127\.0\.0\.1:\d+/);
      if(match){clearTimeout(timer);resolve(match[0]);}
    });
  });
  const get=(route:string,options:RequestInit={})=>fetch(base+route,{...options,signal:AbortSignal.timeout(10_000)});
  for(const path of ['/','/?route=long','/?mode=classic','/?track=lanterns&run=bridge&order=beacon']){
    const res=await get(path);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control')??'',/no-store/);
    assert.equal(await res.text(),index);
  }
  const modules=Array.from(index.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),match=>match[1]);
  assert.ok(modules.length>=2);
  for(const asset of modules){
    const res=await get(asset,{method:'HEAD'});
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control')??'',/immutable/);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  }
  const models=(await readdir('dist/models/beacon')).filter(file=>file.endsWith('.glb'));
  assert.equal(models.length,19);
  for(const name of models){
    const res=await get('/models/beacon/'+name,{method:'HEAD'});
    assert.equal(res.status,200);
    assert.match(res.headers.get('content-type')??'',/^model\/gltf-binary/);
    assert.ok(Number(res.headers.get('content-length'))>1000);
  }
  for(const shot of ['bridge','mill','homecoming']){
    const url='/films/beacon/'+shot;
    const film=await get(url+'.mp4',{headers:{Range:'bytes=0-63'}});
    assert.equal(film.status,206);
    assert.equal(film.headers.get('content-type'),'video/mp4');
    assert.match(film.headers.get('content-range')??'',/^bytes 0-63\/\d+$/);
    assert.equal((await film.arrayBuffer()).byteLength,64);
    const poster=await get(url+'.webp',{method:'HEAD'});
    assert.equal(poster.status,200);
    assert.equal(poster.headers.get('content-type'),'image/webp');
  }
  for(const path of ['/assets/stale.js','/models/beacon/missing.glb','/api/beacon/missing'])
    assert.equal((await get(path)).status,404);
  const result=await promisify(execFile)(process.execPath,['--import','tsx','scripts/beacon-books.mts'],{
    env:{...env,SANKI_BOOKS_URL:base,SANKI_TEST_TOKEN:token},timeout:60_000,
  });
  console.log(result.stdout.trim());
  console.log('Production Node OK · entry, no-store, immutable, missing assets, GLB, video ranges, signed books');
} finally {
  if(child.exitCode===null && child.signalCode===null){
    const stopped=once(child,'exit');
    child.kill('SIGTERM');
    await stopped;
  }
  await rm(sandbox,{recursive:true,force:true});
}
