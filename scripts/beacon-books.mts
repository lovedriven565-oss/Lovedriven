import assert from 'node:assert/strict';
import { createHmac,randomBytes,randomInt } from 'node:crypto';
import { newOrder } from '../src/lanterns/order.ts';
import { createJournal, goals, recordKey } from '../src/lanterns/beacon/logbook.ts';
import { reply, type BeaconReply, type BeaconWrite } from '../src/services/beaconLedger.ts';

// Use the actual worker handlers in the ordinary offline suite. The optional
// loopback target exercises the same cases against workerd or the Node server.
const endpoint=process.env.SANKI_BOOKS_URL;
if(endpoint)assert.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+$/);
const {ProfileDO,default:worker}=await import(new URL('../cloudflare/worker.ts',import.meta.url).href);
const profiles=new Map<string,InstanceType<typeof ProfileDO>>();
function profile(id:string){
  if(!profiles.has(id)){
    const map=new Map<string,unknown>();
    let chain=Promise.resolve();
    const storage={
      async get(key:string|string[]){
        if(Array.isArray(key))return new Map(key.filter(k=>map.has(k)).map(k=>[k,map.get(k)]));
        return structuredClone(map.get(key));
      },
      async put(key:string|Record<string,unknown>,value?:unknown){
        if(typeof key==='string')map.set(key,structuredClone(value));
        else for(const [k,v] of Object.entries(key))map.set(k,v);
      },
      transaction(callback:(tx:unknown)=>Promise<void>){
        chain=chain.then(()=>callback(storage));
        return chain;
      },
    };
    profiles.set(id,new ProfileDO({storage}));
  }
  return profiles.get(id)!;
}
// Synthetic users and an ephemeral test key only. Exercise the same Telegram
// signature and expiry checks as production, including in the in-memory DO.
const testKey=endpoint?process.env.SANKI_TEST_TOKEN:'fixture-'+randomBytes(24).toString('hex');
assert.ok(testKey?.startsWith('fixture-'),'Use a local fixture key for SANKI_TEST_TOKEN');
const env={TELEGRAM_BOT_TOKEN:testKey,PROFILES:{idFromName:(id:string)=>id,get:profile}};
const player='tg_'+randomInt(100_000_000,1_000_000_000);
function signed(id:string,seconds=0) {
  const fields=new URLSearchParams({
    auth_date:String(Math.floor(Date.now()/1000)+seconds),
    query_id:randomBytes(12).toString('hex'),
    user:JSON.stringify({id:Number(id.slice(3)),first_name:'Тест'}),
  });
  const check=Array.from(fields,([key,value])=>key+'='+value).join('\n');
  const secret=createHmac('sha256','WebAppData').update(testKey!).digest();
  fields.set('hash',createHmac('sha256',secret).update(check).digest('hex'));
  return fields.toString();
}
function request(path:string,playerId:string,body:unknown={},auth=signed(playerId)){
  return new Request((endpoint || 'http://worker.test')+'/api/beacon/'+path,{
    method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Init-Data':auth},
    body:JSON.stringify({playerId,...body as object}),
  });
}
async function post(path:string,id:string,body:unknown={},status=200):Promise<BeaconReply>{
  const req=request(path,id,body);
  const response:Response=await (endpoint?fetch(req):worker.fetch(req,env));
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result));
  return result as BeaconReply;
}
const load=(id:string)=>post('get',id);
const save=(id:string,write:BeaconWrite)=>post('save',id,write);
const receipt=()=>randomBytes(16).toString('hex');

assert.equal((await worker.fetch(request('get',player),{})).status,401);
for(const auth of ['',signed(player+'1'),signed(player,-90000),signed(player,420)]){
  for(const path of ['get','save']){
    const req=request(path,player,{},auth);
    assert.equal((await (endpoint?fetch(req):worker.fetch(req,env))).status,401);
  }
}
assert.equal((await worker.fetch(new Request('https://worker.test/api/beacon/get',{method:'POST',body:'null'}),env)).status,400);
const legacy={best:128,runs:7,stamps:[true,true,false,false,false]};
const original=await post('save',player,{variant:'long',book:legacy});
assert.deepEqual(original.books.long,{...legacy,stamps:[...legacy.stamps,false]});
assert.equal(original.version,2);
assert.deepEqual((await load(player+'1')).books,{});
const first:BeaconWrite={variant:'long',book:{best:120,runs:8,stamps:[true,true,true,false,false,true]},deliveryIds:[receipt()]};
const second:BeaconWrite={variant:'long',book:{best:118,runs:8,stamps:[true,false,false,true,false,false]},deliveryIds:[receipt()]};
await Promise.all([save(player,first),save(player,second),save(player,first)]);
await post('save',player,{variant:'long',book:legacy});
const standard=await save(player,{...first,variant:'standard'});
assert.deepEqual(standard.books.long,{best:118,runs:9,stamps:[true,true,true,true,false,true]});
assert.equal(standard.books.standard?.stamps.length,5);
const concurrent=Array.from({length:12},()=>({...first,deliveryIds:[receipt()]}));
await Promise.all([...concurrent,...concurrent.reverse()].map(write=>save(player,write)));
assert.equal((await load(player)).books.long?.runs,21);
for(const invalid of [
  {...first,variant:'unknown'}, {...first,deliveryIds:['short']},
  {...first,deliveryIds:[...first.deliveryIds,...first.deliveryIds]},
  {...first,book:{...legacy,runs:-1}}, {...first,book:{...legacy,stamps:['on']}},
  {...first,book:{...legacy,best:0}}, {...first,book:{...legacy,runs:1},deliveryIds:[receipt(),receipt()]},
])await post('save',player,invalid,400);

// Two independent local profiles plus an unscoped v1 book in the same WebView.
const values=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:(key:string)=>values.get(key)??null,
  setItem:(key:string,value:string)=>values.set(key,value),
}});
values.set(recordKey('long'),JSON.stringify(legacy));
const guest=createJournal('long','');
assert.equal(guest.book.runs,7);
assert.equal(guest.book.stamps.length,6);
assert.equal(createJournal('long',player).book.runs,0);
assert.ok(values.has(recordKey('long')));
values.set(recordKey('long',player),JSON.stringify(legacy));
const old=createJournal('long',player,{load,save});
assert.equal(old.book.runs,7);
await old.sync();
assert.equal(old.book.runs,21);
assert.ok(old.book.stamps[5]);
assert.equal(createJournal('long',player+'1').book.runs,0);

function delivered(time:number){
  const o=newOrder('long');
  o.lit=true; o.race.time=time; o.signals.correct=3;
  return o;
}
const other=player+'1';
let online=false;
let loseReply=true;
const unreliable={
  load:(id:string)=>online?load(id):Promise.resolve(null),
  async save(id:string,write:BeaconWrite){
    const value=await save(id,write);
    if(loseReply){loseReply=false;return null;}
    return value;
  },
};
let log=createJournal('long',other,unreliable);
await log.finish(delivered(130));
assert.equal(log.book.pending.length,1);
assert.ok(log.result?.newStamps.includes(goals('long')[5]));
assert.equal(log.finish(delivered(100)),undefined);
assert.equal(log.book.runs,1);
online=true;
await log.sync();
assert.equal((await load(other)).books.long?.runs,1);
assert.equal(log.book.pending.length,1);
log=createJournal('long',other,unreliable);
await log.sync();
assert.equal(log.book.pending.length,0);
assert.equal(log.book.runs,1);
await save(other,{...first,book:{...first.book,best:108,runs:2},deliveryIds:[receipt()]});
await log.finish(delivered(115));
assert.equal(log.book.runs,3);
assert.equal(log.result?.book.best,108);
assert.equal(log.result?.best,false);
assert.equal(log.result?.book.runs,3);
assert.equal(guest.book.runs,7);

// A late acknowledgement must not erase a newer offline run or reopen the
// previous report. Cross the batch boundary and restart while offline.
let release:()=>void;
const gate=new Promise<void>(resolve=>{release=resolve});
const queued=player+'2';
let start:()=>void;
const started=new Promise<void>(resolve=>{start=resolve});
const delayed=createJournal('long',queued,{
  load,
  async save(id,write){start();await gate;return save(id,write);},
});
const underway=delayed.finish(delivered(112));
await started;
delayed.reset();
const next=delayed.finish(delivered(109));
release!();
await Promise.all([underway,next]);
assert.equal(delayed.result?.book.best,109);
assert.equal(delayed.book.runs,2);
assert.equal(delayed.book.pending.length,0);
const offline=createJournal('long',queued,{load:async()=>null,save:async()=>null});
for(let i=0;i<35;i++){
  offline.reset();
  await offline.finish(delivered(120));
}
const reloaded=createJournal('long',queued,{load,save});
await reloaded.sync();
assert.equal(reloaded.book.runs,37);
assert.equal(reloaded.book.pending.length,0);
assert.equal((await load(queued)).books.long?.runs,37);

// Independent deliveries on the two routes commit into one profile record.
const crossed=player+'4';
await Promise.all([
  save(crossed,{variant:'standard',book:{best:91,runs:1,stamps:[true,false,false,false,false]},deliveryIds:[receipt()]}),
  save(crossed,{variant:'long',book:{best:131,runs:1,stamps:[true,false,false,false,false,true]},deliveryIds:[receipt()]}),
]);
const both=await load(crossed);
assert.equal(both.books.standard?.runs,1);
assert.equal(both.books.standard?.stamps.length,5);
assert.equal(both.books.long?.runs,1);
assert.equal(both.books.long?.stamps.length,6);

// Two open journals in the same account can finish in parallel. Their uploads
// overlap, but each receipt is counted once and both views converge.
const shared=player+'5';
const left=createJournal('long',shared,{load,save});
const right=createJournal('long',shared,{load,save});
await Promise.all([left.finish(delivered(121)),right.finish(delivered(119))]);
await Promise.all([left.sync(),right.sync()]);
assert.equal((await load(shared)).books.long?.runs,2);
for(const view of [left,right]){
  assert.equal(view.book.runs,2);
  assert.equal(view.book.pending.length,0);
  assert.equal(view.book.best,119);
}

// A well-formed receipt write carries its confirmed floor. A late migration
// upload therefore cannot erase a delivery that overtook it on the network.
const overtaken=player+'6';
await save(overtaken,{variant:'long',book:{best:118,runs:6,stamps:[true,false,false,false,false,false]},deliveryIds:[receipt()]});
await save(overtaken,{variant:'long',book:{best:120,runs:5,stamps:[false,false,false,false,false,false]},deliveryIds:[]});
assert.equal((await load(overtaken)).books.long?.runs,6);

const failed=player+'3';
Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('denied')}});
const privateLog=createJournal('long',failed,{load:async()=>reply(),save:async()=>null});
await privateLog.finish(delivered(125));
assert.equal(createJournal('long',failed).book.runs,1);
assert.equal(createJournal('long',failed+'B').book.runs,0);
assert.equal(createJournal('standard',failed).book.runs,0);
console.log('Beacon books OK ·',endpoint || 'ProfileDO','· signed fixtures, expiry, legacy 5/6, isolation, races, retries, delayed replies, offline batches, crossed routes, shared journals, overtaken migrations, storage denied');
