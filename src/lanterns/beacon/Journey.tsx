import { Anchor, ArrowUp, ArrowUpRight, Gem, Magnet, Trees, Zap } from 'lucide-react';
import type { Order } from '../order';
import type { controls } from './controls';
import { canGrip, fits, landingX, type Crane } from './crane';
import { alignedPair, caught, receiver, sideBit } from './reflector';
import { aligned, contactBand, needle } from './dynamo';
import type { Stop } from './journey';
import { COST } from './profile';
import { replayGoal } from './replay';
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

export function ReflectorHud({o,pad}:{o:Order;pad:Pad}){
  const m=o.journey!.mirror,open=alignedPair(m);
  const beam=caught(m) && !(m.lit&sideBit(m.aim));
  const pilot=pad.role!=='navigator';
  const hint=open?'За водопадом открылся ход':!pilot?'Пилот поворачивает зеркало':
    beam?'Замри…':m.lit?'Остался один кристалл':'Веди луч пальцем по кристаллам';
  return <section className="mill-pad inspecting crane-pad reflector-pad" aria-label="Зеркало">
    <div className="mill-readout" role="status">{hint}</div>
    <div className="mill-tools">
      {pilot && <button aria-label="Дальше" onClick={()=>pad.way('road')}>
        <ArrowUp/><b>Дальше</b><small>По дороге</small>
      </button>}
      {pilot && open && <button className="mill-go" aria-label="В проход" onClick={()=>pad.way('tunnel')}>
        <Gem/><b>В проход</b><small>Подо льдом</small>
      </button>}
      {!open && <div className="reflector-lamps" aria-label="Кристаллы">
        {[1,2].map(bit=><Gem key={bit} size={24} className={m.lit&bit?'lit':''}/>)}
        <i style={{transform:'scaleX('+m.focus/receiver.dwell+')'}}/>
      </div>}
    </div>
  </section>;
}

export function ReflectorPause(){
  return <>
    <div className="receipt-head">Водопад</div>
    <h2>Пауза</h2>
    <div className="pause-keys">
      <div><Anchor/><span>Трос натянут. Чтобы повернуть зеркало, веди пальцем по склону или нажимай ← и →.</span></div>
      <div><Gem/><span>Задержи луч на каждом кристалле. Продолжить по дороге можно в любой момент.</span></div>
    </div>
  </>;
}

export function SocketHud({o,pad}:{o:Order;pad:Pad}){
  const d=o.journey!.dynamo,ready=aligned(d),pilot=pad.role==='pilot';
  const status=ready?'Отпусти!':d.engaged?'Сведи контакты':d.misses?'Мимо · заряд цел':'Питание маяка · 30';
  return <section className={'socket-panel'+(ready?' aligned':'')} aria-label="Контакт маяка">
    <div role="status">{status}</div>
    <div className="socket-track" aria-hidden="true">
      <span style={{left:contactBand.from*100+'%',width:(contactBand.to-contactBand.from)*100+'%'}}/>
      <i style={{left:needle(d)*100+'%'}}/>
    </div>
    {pilot?<small>Пуск у штурмана</small>:<button aria-label="Пуск"
      onContextMenu={e=>e.preventDefault()}
      onPointerDown={e=>{
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        pad.press(e.pointerId);
      }}
      onLostPointerCapture={e=>{if(pad.input.pointer===e.pointerId)pad.release(true)}}>
      <Zap size={20}/>{d.engaged?ready?'Отпусти':'Держи':'Пуск · удерживай'}
    </button>}
  </section>;
}

export function SocketPause({crew}:{crew:boolean}){
  return <>
    <div className="receipt-head">Последний свет</div>
    <h2>Пауза</h2>
    <div className="pause-keys">
      <div><Zap/><span>{crew?'Штурман управляет генератором. ':''}Держи «Пуск» или пробел. Отпусти, когда стрелка попадёт в светлую зону.</span></div>
      <div><Anchor/><span>Если промахнёшься, заряд останется у тебя. Попробуй ещё раз.</span></div>
    </div>
  </>;
}

const stops:Record<Stop,string>={
  bank:'Берег',pine:'Сосна',yard:'Лесопилка',canyon:'Каньон',grotto:'Грот',wave:'Лавина',
};

export function JourneyStops({o,retry}:{o:Order;retry:(stop:Stop)=>void}){
  if(!o.stops || !o.stops.bank || o.crossing)return null;
  const goal=replayGoal(o);
  const featured=goal && o.stops[goal.stop]?goal:null;
  const available=!o.lit && o.practice?featured:null;
  return <div className="journey-stops" role="group" aria-label="Повторить участок">
    <div>{o.lit || o.practice?'Тренировка с места':'Повторить с места'}</div>
    {available && <button className="lt-primary journey-goal" onClick={()=>retry(available.stop)}>{available.action}</button>}
    {(Object.keys(stops) as Stop[]).map(key=>key!==featured?.stop && o.stops?.[key] &&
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
export function JourneyReport({o,retry}:{o:Order;retry:(stop:Stop)=>void}){
  const story=o.journey!;
  const goal=replayGoal(o);
  return <div className="receipt-summary">
    <Film shot="homecoming"/>
    <div className="receipt-head">{o.practice?'Тренировка':'Последний свет'}</div>
    <h2>Маяк зажёгся!</h2>
    <p>Корабль ответил гудком и вошёл в бухту.</p>
    <p className="receipt-route">{crossings[story.passage!]} · {o.shortcut?'Эстакада':'Лес'} · {o.race.crossed?'Мост':'Полка'}</p>
    {story.mirror.phase==='tunnel' && <p>Ты открыл ледяной ход у водопада.</p>}
    <p>Груз {o.integrity}% · Осталось <span className="energy-inline"><Zap size={14}/>{o.energy}</span></p>
    <p>{story.snow==='sprint'?'Ты обогнал лавину':story.snow==='shield'?'Щит выдержал сход снега':'Ты укрылся под навесом'}</p>
    <p>{story.crane.powered?'Магнит удержал связку':o.shortcut?'Ты уложил брёвна вручную':'Ты выбрал лесную дорогу'}</p>
    {goal && <button type="button" className="next-experiment" onClick={()=>retry(goal.stop)}>
      <small>Следующий эксперимент</small>
      <b>{goal.title}</b>
      <p>{goal.detail}</p>
      <span className="next-action">{goal.action} →</span>
    </button>}
  </div>;
}
