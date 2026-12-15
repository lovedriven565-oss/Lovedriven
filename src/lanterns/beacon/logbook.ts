import type { Order } from '../order';
import { COST, type Variant } from './profile';
import { loadBeaconBooks, saveBeaconBook } from '../../services/profileClient';
import { getTelegramUserIdentity } from '../../utils/telegram';

// Collectible postal marks are independent of classic records, ghosts and
// other orders. Every goal can be earned in a normal solo descent.
export const stamps = [
  { title:'Первый свет', goal:'Довези генератор до маяка', won: (o:Order)=>o.lit },
  { title:'С ходу', goal:'Зажги маяк без петли и повреждений', won: (o:Order)=>!o.loop && !o.repaired && o.attempt===0 && o.integrity===100 },
  { title:'Высота', goal:'Соедини ледяной прыжок, эстакаду и мост', won: (o:Order)=>o.iceJump && o.shortcut && o.race.crossed },
  { title:'Запас', goal:'Сохрани ещё 30 после запуска', won: (o:Order)=>!o.loop && o.energy>=COST },
  { title:'Ловкач', goal:'Обойди все обвалы и сосульки без щита', won:(o:Order)=>o.hazards.dodges===o.hazards.next && o.hazards.next>0 && !o.repaired },
];

export interface Logbook { best:number; runs:number; stamps:boolean[] }
export const recordKey=(variant:Variant,owner='')=>'sanki:beacon:1:'+variant+(owner?':'+owner:'');

function currentOwner() {
  if (typeof window === 'undefined') return '';
  const { id, isTelegram } = getTelegramUserIdentity();
  return isTelegram ? id : '';
}

function parseBook(rawText:string|null):Logbook|null {
  if (!rawText) return null;
  const raw=JSON.parse(rawText);
  if(raw && Number.isFinite(raw.best) && raw.best>0 && Number.isSafeInteger(raw.runs) && raw.runs>0)
    return {best:raw.best,runs:raw.runs,stamps:stamps.map((_,i)=>raw.stamps?.[i]===true)};
  return null;
}

export function readBook(variant:Variant,owner=currentOwner()):Logbook {
  try {
    const owned=parseBook(localStorage.getItem(recordKey(variant,owner)));
    if(owned) return owned;
    if(owner) {
      const legacyKey=recordKey(variant);
      const legacy=parseBook(localStorage.getItem(legacyKey));
      if(legacy) {
        localStorage.setItem(recordKey(variant,owner),JSON.stringify(legacy));
        localStorage.removeItem(legacyKey);
        return legacy;
      }
    }
  } catch { /* Private WebViews can deny storage. Keep the current session playable. */ }
  return {best:0,runs:0,stamps:stamps.map(()=>false)};
}

export function complete(o:Order,previous:Logbook) {
  const best=!previous.best || o.race.time<previous.best;
  const book={
    best:best?o.race.time:previous.best, runs:previous.runs+1,
    stamps:stamps.map((s,i)=>previous.stamps[i] || s.won(o)),
  };
  return {book,best,newStamps:stamps.filter((_,i)=>book.stamps[i]&&!previous.stamps[i])};
}

export function saveBook(variant:Variant,book:Logbook,owner=currentOwner()) {
  try { localStorage.setItem(recordKey(variant,owner),JSON.stringify(book)); }
  catch { /* In-memory records remain available until the page closes. */ }
}

export function mergeBook(local:Logbook, remote?:Partial<Logbook>|null):Logbook {
  if(!remote || !Number.isFinite(remote.best) || (remote.best ?? 0)<=0) return local;
  const rBest=remote.best!;
  const best=local.best>0 ? Math.min(local.best,rBest) : rBest;
  const runs=Math.max(local.runs, Number.isSafeInteger(remote.runs) ? remote.runs! : 0);
  return { best, runs, stamps: stamps.map((_,i)=>local.stamps[i] || remote.stamps?.[i]===true) };
}

function sameBook(a:Logbook,b:Logbook) {
  return a.best===b.best && a.runs===b.runs && a.stamps.every((s,i)=>s===b.stamps[i]);
}

function remoteEnabled(isTelegram:boolean) {
  return Boolean(
    isTelegram ||
    (import.meta.env.VITE_API_URL as string | undefined)?.trim() ||
    (import.meta.env.VITE_WS_URL as string | undefined)?.trim()
  );
}

export async function syncBook(variant:Variant, onUpdate:(book:Logbook)=>void) {
  const { id, isTelegram } = getTelegramUserIdentity();
  if (!id || !remoteEnabled(isTelegram)) return;
  const owner = isTelegram ? id : '';
  const books = await loadBeaconBooks(id);
  const local = readBook(variant, owner);
  const remoteRaw = books?.[variant];
  const merged = mergeBook(local, remoteRaw);
  if (!sameBook(local, merged)) {
    saveBook(variant, merged, owner);
    onUpdate(merged);
  }
  const empty:Logbook = { best: 0, runs: 0, stamps: stamps.map(() => false) };
  const remoteNorm = remoteRaw ? mergeBook(empty, remoteRaw) : null;
  if (merged.best > 0 && (!remoteNorm || !sameBook(merged, remoteNorm))) {
    void saveBeaconBook(id, variant, merged);
  }
}

export async function pushBook(variant:Variant, book:Logbook, onUpdate?:(book:Logbook)=>void) {
  if (book.best <= 0) return;
  const { id, isTelegram } = getTelegramUserIdentity();
  if (!id || !remoteEnabled(isTelegram)) return;
  const owner = isTelegram ? id : '';
  const books = await saveBeaconBook(id, variant, book);
  const merged = mergeBook(book, books?.[variant]);
  if (!sameBook(book, merged)) {
    saveBook(variant, merged, owner);
    onUpdate?.(merged);
  }
}
