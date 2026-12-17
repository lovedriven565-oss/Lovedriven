import { useRef, type PointerEvent } from 'react';
import { Anchor, ArrowUp, CircleHelp, CirclePause, Cog, Disc3, FlagTriangleRight, Gauge, LockKeyhole, PawPrint,
  RotateCcw, Snowflake, Trees, Waves, Zap } from 'lucide-react';
import type { Order } from '../order';
import type { controls } from './controls';
import { calmFlow, type MillTarget } from './mechanisms';
import { passages, stopped } from './crossing';
import type { Pins } from './crossingView';
import { COST, mill } from './profile';
import { crossing } from './surface';

const targets=[
  ['lever','Рычаг',Anchor],['water','Вода',Waves],['winch','Лебёдка',Cog],
] as const;
type Pad=ReturnType<typeof controls>;
type HudProps={o:Order;pad:Pad;pins:Pins;retry:()=>void};

function holdButton(pad:Pad,tool:'rope'|'crank') {
  return {
    onPointerDown(e:PointerEvent<HTMLButtonElement>){
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      pad.hold(tool,e.pointerId);
    },
    onLostPointerCapture(e:PointerEvent<HTMLButtonElement>){
      if(pad.input.pointer===e.pointerId)pad.release(true);
    },
    onContextMenu:(e:PointerEvent<HTMLButtonElement>)=>e.preventDefault(),
  };
}

function status(o:Order,focus:MillTarget|null) {
  const c=o.crossing!;
  if(!focus)return c.failures?'Осмотрись: что на берегу может изменить реку?':'Выбери цель';
  if(focus==='water'){
    if(o.ice)return c.strength<1?'Лёд нарастает':'Крепкий лёд';
    return c.flow<=calmFlow?'Тихая вода':c.flow<.75?'Рябь на воде':'Бурный поток';
  }
  if(focus==='lever')return c.latched?'Искра держит':c.gate>.98?'Шлюз закрыт':c.gate>.03?'Шлюз · '+Math.round(c.gate*100)+'%':'Шлюз открыт';
  return c.supported?'Брёвна на опорах':c.powered?'Привод · '+Math.round(c.winch*100)+'%':'Привод молчит';
}

export function MillHud({o,pad,pins,retry}:HudProps){
  const c=o.crossing!,r=o.race;
  const {input,role}=pad;
  const pilot=role!=='navigator';
  const parked=stopped(o);
  const remoteHold=!pilot && !parked && !!o.ice && r.z<mill.lip;
  const tools=parked || remoteHold;
  const focus=input.focus;
  // A mobile browser can synthesise a click at the position of a button
  // that changed under the finger. Only a fresh press may spend charge.
  const armed=useRef<MillTarget|null>(null);
  const canPulse=!!focus && (focus!=='water'||!o.ice) && (focus!=='winch'||!c.powered);
  return <>
    {pilot && o.saved && !o.fall && r.z<mill.lip && <div className="mill-retry">
      <button onClick={retry} aria-label="К берегу"><RotateCcw/></button>
      {parked && c.failures>=2 && <button aria-label="Подсказка" onClick={()=>pad.command('hint')}><CircleHelp/></button>}
    </div>}
    {!tools && !o.fall && <div className="mill-speed">
      <Gauge size={17}/>{Math.round(r.speed)} м/с
    </div>}
    {pilot && r.time<3 && !input.drag && !input.keys.size && <div className="lt-tip">Веди сани пальцем или стрелками</div>}
    {!pilot && !tools && !o.fall && <div className="mill-wait">Штурман · трос</div>}
    {parked && <div className="mill-targets" role="group" aria-label="Цели">
      {targets.map(([key,label,Icon],index)=>{
        const {x,y}=pins[key];
        const slot=17+index*33;
        const selected=focus===key;
        return <div key={key} className={'mill-pin'+(selected?' selected':'')}>
          {/* The SVG ends at the label row. The other end stays on the
              projected world point even if a safe area moves the row. */}
          <svg width="100%" aria-hidden="true">
            <line x1={slot+'%'} y1="100%" x2={x+'%'} y2={y+'dvh'}/>
            <circle cx={x+'%'} cy={y+'dvh'} r={selected?6:4}/>
          </svg>
          <button style={{left:slot+'%'}} aria-pressed={selected} onClick={()=>pad.focus(key)}>
            <Icon size={15}/>{label}
          </button>
          <button className="mill-spot" tabIndex={-1} aria-hidden="true" style={{left:x+'%',top:y+'%'}}
            onClick={()=>pad.focus(key)}/>
        </div>;
      })}
    </div>}
    {!o.fall && r.z>=crossing.approach && (r.z<mill.start || remoteHold) &&
      <div className={'mill-pad'+(tools?' inspecting':'')}>
        {tools && <div className="mill-readout" role="status">{status(o,focus)}</div>}
        <div className="mill-tools">
          {remoteHold && focus!=='lever' &&
            <button onClick={()=>pad.focus('lever')}><Anchor/><b>Рычаг</b></button>}
          {tools && role!=='pilot' && <button {...holdButton(pad,'rope')}
            className={c.hook?'pulling':''} aria-label="Трос" disabled={!focus || input.braced || (remoteHold && focus!=='lever')}>
            <Anchor/><b>Трос</b><small>{c.hook==='water'?'Скользит':c.hook?'Натянут':'Удерживай'}</small>
            <i style={{transform:'scaleX('+c.tension+')'}}/>
          </button>}
          {tools && !pilot && focus==='lever' && (c.gate>=.72 || input.braced) &&
            <button onClick={pad.brace} aria-pressed={input.braced} disabled={input.held && !input.braced}>
              <Anchor/><b>{input.braced?'Отпустить':'Удержать'}</b><small>Рычаг</small>
            </button>}
          {tools && role==='solo' && focus==='lever' &&
            <button onClick={()=>pad.command('fox')} aria-label="Искра" aria-pressed={c.fox}>
              <PawPrint/><b>Искра</b><small>{c.fox?'Ко мне':'Позвать'}</small>
            </button>}
          {parked && pilot && (o.energy<COST || input.winding?
            <button key="wind" className="hand-crank" aria-label="Зарядить" {...holdButton(pad,'crank')}>
              <Disc3/><b>Зарядить</b><small>{o.energy>=COST?'Готово':'Удерживай'}</small>
              <i style={{transform:'scaleX('+(o.energy>=COST?1:c.crank)+')'}}/>
            </button>:
            <button key="pulse" disabled={!canPulse} aria-label="Импульс"
              onPointerDown={()=>{armed.current=focus}}
              onPointerCancel={()=>{armed.current=null}}
              onClick={e=>{
                if(focus && (e.detail===0 || armed.current===focus))pad.command(focus);
                armed.current=null;
              }}>
              <Zap/><b>Импульс</b><small>−{COST}</small>
            </button>)}
          {pilot && (c.brake?
            <button className="mill-go" onClick={()=>pad.command('go')} aria-label="Ехать">
              <ArrowUp/><b>Ехать</b>
            </button>:
            <button className="mill-brake" onClick={()=>pad.command('stop')} aria-label="Тормоз">
              <CirclePause/><b>Тормоз</b>
            </button>)}
        </div>
      </div>}
  </>;
}

export function MillPause({crew}:{crew:boolean}) {
  return <>
    <div className="receipt-head">Переправа у мельницы</div>
    <h2>Пауза</h2>
    <div className="pause-keys">
      <div><Gauge size={17}/><span>Веди сани пальцем или стрелками. ↓ тормозит, ↑ отпускает тормоз.</span></div>
      <div><Anchor size={17}/><span>На стоянке коснись цели или выбери её клавишами 1–3. {crew?'Трос у штурмана.':'Пробел удерживает трос.'}</span></div>
      <div><Zap size={17}/><span>E — импульс, C — ручная зарядка.{!crew && ' F — позвать Искру.'}</span></div>
    </div>
  </>;
}

const paths={ice:['По льду',Snowflake],logs:['По брёвнам',Trees],jump:['Прыжок',FlagTriangleRight]} as const;

export function MillReport({o}:{o:Order}) {
  const c=o.crossing!;
  return <>
    <div className="receipt-head">Переправа у мельницы</div>
    <h2>Генератор на берегу!</h2>
    <p>{paths[c.passage!][0]} · Заряд {o.energy} · Попытка {o.attempt+1}</p>
    <div className="mill-paths">
      {passages.map((path,i)=>{
        const [name,Icon]=paths[path];
        const found=c.discoveries & (1<<i);
        return <span key={path} className={c.passage===path?'new-path':''}>
          {found?<Icon/>:<LockKeyhole/>}{found?name:'Не открыт'}
        </span>;
      })}
    </div>
    <p>{c.discoveries===7?'Ты нашёл все три пути.':'Какие ещё пути здесь есть?'}</p>
  </>;
}
