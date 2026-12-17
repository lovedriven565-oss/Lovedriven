import { Anchor, ArrowUpRight, Magnet, Trees, Zap } from 'lucide-react';
import type { Order } from '../order';
import type { controls } from './controls';
import { canGrip, fits, landingX, type Crane } from './crane';
import type { Stop } from './journey';
import { COST } from './profile';
import { Film } from './Film';
import './journey.css';

type Pad=ReturnType<typeof controls>;

function loadStatus(c:Crane) {
  if(c.load==='placed')return 'Настил лёг на опоры';
  if(c.load==='drop')return 'Связка падает';
  if(c.load==='miss')return c.x>0?'Мимо · левее опор':'Мимо · правее опор';
  if(c.load==='braking')return 'Магнит ловит каретку…';
  if(c.gripping && c.tension<1)return 'Трос натягивается…';
  if(c.load==='locked')return 'Магнит держит · '+Math.ceil(4-c.elapsed)+' с';
  if(c.gripping)return fits(landingX(c))?'Попадёшь на опоры':'Связка качается';
  if(c.misses>0)return 'Брёвна летят по инерции';
  return 'Разрыв в эстакаде';
}

export function CraneHud({o,pad}:{o:Order;pad:Pad}){
  const c=o.journey!.crane;
  const pilot=pad.role!=='navigator';
  const canDrop=pad.role!=='pilot';
  const placed=c.load==='placed';
  return <section className="mill-pad inspecting crane-pad" aria-label="Лесопилка">
    <div className="mill-readout" role="status">{loadStatus(c)}</div>
    <div className="mill-tools">
      {pilot && <button aria-label="Лесом" onClick={()=>pad.yard('forest')}>
        <Trees/><b>Лесом</b><small>В обход</small>
      </button>}
      {pilot && !placed && <button aria-label="Магнит" disabled={o.energy<COST || c.powered || !canGrip(c)}
        onClick={()=>pad.yard('magnet')}>
        <Magnet/><b>Магнит</b><small>{c.powered?'Разряжен':'−'+COST}</small>
      </button>}
      {canDrop && !placed && <button aria-label="Трос" disabled={!canGrip(c)}
        className={c.gripping?'pulling':''}
        onPointerDown={e=>{
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          pad.press(e.pointerId);
        }}
        onLostPointerCapture={e=>{if(pad.input.pointer===e.pointerId)pad.release(true)}}
        onContextMenu={e=>e.preventDefault()}>
        <Anchor/><b>Трос</b><small>{c.gripping && c.tension===1?fits(landingX(c))?'Отпусти':'Держи':'Удерживай'}</small>
        <i style={{transform:'scaleX('+c.tension+')'}}/>
      </button>}
      {pilot && placed && <button className="mill-go" aria-label="На мост" onClick={()=>pad.yard('deck')}>
        <ArrowUpRight/><b>На мост</b>
      </button>}
    </div>
  </section>;
}

const stops:Record<Stop,string>={
  bank:'Берег',pine:'Сосна',yard:'Лесопилка',canyon:'Каньон',grotto:'Грот',wave:'Лавина',
};

export function JourneyStops({o,retry}:{o:Order;retry:(stop:Stop)=>void}){
  if(!o.stops || !o.stops.bank || o.crossing || o.lit)return null;
  return <div className="journey-stops" role="group" aria-label="Повторить участок">
    <div>Повторить с места</div>
    {(Object.keys(stops) as Stop[]).map(key=>o.stops?.[key] &&
      <button key={key} className="lt-other" onClick={()=>retry(key)}>{stops[key]}</button>)}
  </div>;
}

export function YardPause({crew}:{crew:boolean}){
  return <>
    <div className="receipt-head">Лесопилка</div>
    <h2>Пауза</h2>
    <div className="pause-keys">
      <div><Anchor/><span>Удерживай трос или пробел. Когда отпустишь, брёвна упадут с той же боковой скоростью.</span></div>
      <div><Magnet/><span>Магнит (E) на четыре секунды остановит связку над опорами.</span></div>
      <div><Trees/><span>{crew?'Трос у штурмана. Пилот выбирает дорогу. ':''}← в лес, ↑ на готовый мост.</span></div>
    </div>
  </>;
}

const crossings={ice:'Лёд',logs:'Брёвна',jump:'Прыжок'};
export function JourneyReport({o}:{o:Order}){
  const story=o.journey!;
  return <div className="receipt-summary">
    <Film shot="homecoming"/>
    <div className="receipt-head">Последний свет</div>
    <h2>Маяк зажёгся!</h2>
    <p className="receipt-route">{crossings[story.passage!]} · {o.shortcut?'Эстакада':'Лес'} · {o.race.crossed?'Мост':'Полка'}</p>
    <p>Груз {o.integrity}% · Осталось <Zap size={14}/>{o.energy}</p>
    <p>{story.crane.powered?'Магнит удержал связку':o.shortcut?'Ты уложил брёвна вручную':'Ты выбрал лесную дорогу'}</p>
  </div>;
}
