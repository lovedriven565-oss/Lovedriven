import { getTelegramUserIdentity } from '../../utils/telegram';
import { loadBeaconBooks, saveBeaconBook } from '../../services/profileClient';
import {
  batchSize, emptyBook, mergeBooks, parseBook, validReceipt,
  type BeaconBook as Logbook, type BeaconReply, type BeaconWrite,
} from '../../services/beaconLedger';
import type { Order } from '../order';
import { COST, routes, type Variant } from './profile';

// Collectible postal marks are independent of classic records, ghosts and
// other orders. Every goal can be earned in a normal solo descent.
export const stamps = [
  { title:'Первый свет', goal:'Довези генератор до маяка', won: (o:Order)=>o.lit },
  { title:'С ходу', goal:'Зажги маяк без петли и повреждений', won: (o:Order)=>!o.loop && !o.repaired && o.attempt===0 && o.integrity===100 },
  { title:'Высота', goal:'Соедини ледяной прыжок, эстакаду и мост', won: (o:Order)=>o.iceJump && o.shortcut && o.race.crossed },
  { title:'Запас', goal:'Сохрани ещё 30 после запуска', won: (o:Order)=>!o.loop && o.energy>=COST },
  { title:'Ловкач', goal:'Обойди все обвалы и сосульки без щита', won:(o:Order)=>o.hazards.dodges===o.hazards.next && o.hazards.next>0 && !o.repaired },
];

const longStamps=[...stamps,{
  title:'Код',goal:'Проедь под нужным числом фонарей трижды',
  won:(o:Order)=>o.variant==='long' && o.signals.correct===routes.long.signals.length,
}];
export const goals=(variant:Variant)=>variant==='long'?longStamps:stamps;

export type { Logbook };
export const recordKey=(variant:Variant,owner='')=>'sanki:beacon:1:'+variant+(owner?':'+owner:'');

function currentOwner() {
  const { id, isTelegram } = getTelegramUserIdentity();
  return isTelegram ? id : '';
}

type Entry = Logbook & { pending: string[] };
const memory = new Map<string, Entry>();

// Never claim an unsigned v1 book for the first Telegram account to visit.
// The unscoped key stays readable by its guest, even after an account switch.
function read(variant:Variant, owner:string):Entry {
  const key=recordKey(variant,owner);
  const fallback=memory.get(key);
  if(fallback)return fallback;
  try {
    const raw=JSON.parse(localStorage.getItem(key) || 'null');
    const book=parseBook(variant,raw);
    if(book){
      const ids:string[]=owner && Array.isArray(raw.pending)?raw.pending.filter(validReceipt):[];
      return {...book,pending:[...new Set(ids)].slice(0,book.runs)};
    }
  } catch { /* Private WebViews or a corrupt old entry. */ }
  return {...emptyBook(variant),pending:[]};
}

// An adventure changes the village, but it has no race time, stamp, or
// network receipt. Only the three explored crossing bits are kept locally.
export const journeyKey=(owner='')=>'sanki:beacon:journey:1'+(owner?':'+owner:'');
const sessionPaths=new Map<string,number>();
function pathsFor(owner:string) {
  const key=journeyKey(owner);
  const local=sessionPaths.get(key);
  if(local!==undefined)return local;
  try {
    const raw=localStorage.getItem(key);
    return raw && /^[1-7]$/.test(raw)?Number(raw):0;
  } catch {return 0;}
}

export function journeyJournal(owner=currentOwner()) {
  const key=journeyKey(owner);
  let paths=pathsFor(owner);
  return {
    get paths(){return paths;},
    finish(o:Order){
      const j=o.journey;
      if(!j?.passage || o.practice || !o.lit || o.race.z!==o.race.end ||
         j.dynamo.phase!=='connected' || !o.integrity)return false;
      const previous=pathsFor(owner);
      paths=(previous | paths | j.discoveries)&7;
      if(!paths || paths===previous)return false;
      try {
        localStorage.setItem(key,String(paths));
        sessionPaths.delete(key);
      } catch { sessionPaths.set(key,paths); }
      bookRevision++;
      return true;
    },
  };
}

// Share the journal's validation, account scope and private WebView fallback.
export function readBeaconRestored(owner=currentOwner()) {
  return read('standard',owner).runs>0 || read('long',owner).runs>0 || pathsFor(owner)>0;
}

export let bookRevision=0;
function store(variant:Variant, owner:string, entry:Entry) {
  bookRevision++;
  const key=recordKey(variant,owner);
  try {
    localStorage.setItem(key,JSON.stringify(entry));
    memory.delete(key);
  } catch { memory.set(key,entry); }
}

export function complete(o:Order,previous:Logbook) {
  const marks=goals(o.variant);
  const best=!previous.best || o.race.time<previous.best;
  const book={
    best:best?o.race.time:previous.best, runs:previous.runs+1,
    stamps:marks.map((s,i)=>previous.stamps[i] || s.won(o)),
  };
  return {book,best,newStamps:marks.filter((_,i)=>book.stamps[i]&&!previous.stamps[i])};
}

function receipt(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}

function sameBook(a:Logbook,b:Logbook){
  return a.best===b.best && a.runs===b.runs && a.stamps.every((stamp,i)=>stamp===b.stamps[i]);
}

// Acknowledge only IDs in this request, never work appended during the fetch.
function reconcile(local:Entry, remote:Logbook, sent:string[]):Entry {
  const pending=local.pending.filter(id=>!sent.includes(id));
  const confirmed=mergeBooks({...local,runs:local.runs-local.pending.length},remote);
  return {...confirmed,runs:confirmed.runs+pending.length,pending};
}

type Api = {
  load:(id:string)=>Promise<BeaconReply|null>;
  save:(id:string,write:BeaconWrite)=>Promise<BeaconReply|null>;
};
const api:Api={load:loadBeaconBooks,save:saveBeaconBook};

export function createJournal(variant:Variant, owner=currentOwner(), transport=api) {
  const key=recordKey(variant,owner);
  let book=read(variant,owner);
  let result:ReturnType<typeof complete>|null=null;
  let changed:(()=>void)|undefined;
  let syncing:Promise<void>|undefined;
  let again=false;
  let supported=false;

  function update(latest:Entry) {
    book=latest;
    if(result){
      result.best=result.best && result.book.best===latest.best;
      result.book=latest;
    }
    changed?.();
  }

  // Serialize short local read/modify/write operations across tabs. Never
  // hold a Web Lock over the network or block the simulation on a response.
  async function mutate(fn:(current:Entry)=>Entry) {
    let applied=false;
    function apply() {
      applied=true;
      const current=read(variant,owner);
      const next=fn(current);
      if(next!==current) store(variant,owner,next);
      update(next);
    }
    try {
      if(typeof navigator!=='undefined' && navigator.locks) {
        await navigator.locks.request(key,apply);
        return;
      }
    } catch (error) {
      // Some private WebViews expose Web Locks but reject the request.
      if(applied)throw error;
    }
    apply();
  }

  async function exchange() {
    if(!owner)return;
    const local=read(variant,owner);
    if(!supported || !local.pending.length){
      const response=await transport.load(owner);
      // Older workers cannot acknowledge receipts. Keep the local outbox
      // until the v2 worker is available instead of uploading twice.
      if(response?.version!==2 || !response.books)return;
      supported=true;
      const remote=parseBook(variant,response.books[variant]) ?? emptyBook(variant);
      await mutate(current=>{
        if(current.pending.length)return current;
        const next=reconcile(current,remote,[]);
        return sameBook(current,next)?current:next;
      });
      if(!book.pending.length && sameBook(remote,book))return;
    }
    do {
      const latest=read(variant,owner);
      if(!latest.runs)return;
      const {pending,...summary}=latest;
      const deliveryIds=pending.slice(0,batchSize);
      summary.runs-=pending.length-deliveryIds.length;
      const response=await transport.save(owner,{variant,book:summary,deliveryIds});
      const remote=parseBook(variant,response?.books?.[variant]);
      if(response?.version!==2 || !remote || remote.runs<summary.runs)return;
      await mutate(current=>reconcile(current,remote,deliveryIds));
    } while(book.pending.length);
  }

  function sync():Promise<void> {
    if(syncing){ again=true; return syncing; }
    syncing=(async()=>{
      do {
        again=false;
        try { await exchange(); }
        catch { /* Retry on reconnect, re-entry or the next finish. */ }
      } while(again);
    })().finally(()=>{syncing=undefined});
    return syncing;
  }

  function finish(order:Order) {
    if(result || !order.lit || order.variant!==variant)return;
    // The receipt is visible immediately. A later cloud reply can improve
    // the total or record without reopening the previous attempt's report.
    const receiptResult=result=complete(order,book);
    const id=owner?receipt():'';
    return mutate(current=>{
      const next=complete(order,current);
      if(result===receiptResult)result=next;
      return {...next.book,pending:id?[...current.pending,id]:current.pending};
    }).then(sync);
  }

  function subscribe(onChange:()=>void) {
    changed=onChange;
    const refresh=()=>{ if(!document.hidden)void sync(); };
    const storage=(event:StorageEvent)=>{ if(event.key===key)update(read(variant,owner)); };
    window.addEventListener('storage',storage);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    void sync();
    return ()=>{
      changed=undefined;
      window.removeEventListener('storage',storage);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  }
  return {
    get book(){ return book; }, get result(){ return result; },
    reset(){ result=null; }, finish, subscribe, sync,
  };
}
