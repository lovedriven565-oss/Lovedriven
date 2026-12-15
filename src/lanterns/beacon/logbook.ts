import type { Order } from '../order';
import { COST, type Variant } from './profile';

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
export const recordKey=(variant:Variant)=>'sanki:beacon:1:'+variant;

export function readBook(variant:Variant):Logbook {
  try {
    const raw=JSON.parse(localStorage.getItem(recordKey(variant)) || 'null');
    if(raw && Number.isFinite(raw.best) && raw.best>0 && Number.isSafeInteger(raw.runs) && raw.runs>0)
      return {best:raw.best,runs:raw.runs,stamps:stamps.map((_,i)=>raw.stamps?.[i]===true)};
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

export function saveBook(variant:Variant,book:Logbook) {
  try { localStorage.setItem(recordKey(variant),JSON.stringify(book)); }
  catch { /* In-memory records remain available until the page closes. */ }
}
