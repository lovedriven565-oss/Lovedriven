import { useEffect, useRef, useState } from 'react';
import { Anchor, ArrowRight, Package, Pause, Shield, Volume2, VolumeX, Zap } from 'lucide-react';
import { soundEngine as sound } from '../utils/sound';
import { getTelegramWebApp, initTelegramApp } from '../utils/telegram';
import { clamp, STEP } from './course';
import { advance, cue, newOrder, target } from './order';
import { decorateOrder } from './orderView';
import { pilot } from './localCrew';
import { buildScene } from './scene';
import { COST, routes, type Variant } from './beacon/profile';
import { remaining } from './beacon/loop';
import { feedback, mute, readMuted, runners } from './beacon/audio';
import { complete, pushBook, readBook, saveBook, stamps, syncBook } from './beacon/logbook';
import { Breakdown, Report } from './beacon/Report';
import { activeHazard, inPass } from './beacon/hazards';
import { canRepair, repair } from './beacon/checkpoint';
import './trail.css';
import './delivery.css';

const query = new URLSearchParams(location.search);
const room = query.get('localCrew');
const navigatorSeat = !!room && query.get('seat') === 'nav';

export function Delivery() {
  const [variant,setVariant]=useState<Variant>(query.get('route')==='long'?'long':'standard');
  function choose(v:Variant) {
    const url=new URL(location.href);
    if(v==='long') url.searchParams.set('route',v);
    else url.searchParams.delete('route');
    history.replaceState(null,'',url);
    setVariant(v);
  }
  useEffect(()=>{
    document.title='Санки · Генератор для маяка';
    initTelegramApp();
    sound.setMuted(readMuted());
  },[]);
  return <Descent key={variant} variant={variant} choose={choose}/>;
}

function Descent({variant,choose}:{variant:Variant;choose:(v:Variant)=>void}) {
  const route=routes[variant];
  const canvas = useRef<HTMLCanvasElement>(null);
  const link = useRef<BroadcastChannel | null>(null);
  const attempt = useRef(0);
  const sequence = useRef(0);
  const [order] = useState(() => ({current:newOrder(variant)}));
  const [input] = useState(() => ({
    keys:new Set<string>(), drag:null as null | {id:number; origin:number; x:number; aim:number},
    held:false, pointer:null as number|null, pressed:null as ReturnType<typeof target>,
  }));
  const [loaded,setLoaded] = useState(false);
  const [error,setError] = useState(false);
  const [muted,setMuted] = useState(readMuted);
  const [record]=useState(()=>({book:readBook(variant),result:null as ReturnType<typeof complete>|null}));
  const [,refresh] = useState(0);
  const o = order.current;
  const r = o.race;
  const t = target(o);
  const rope = t === 'pine' || t === 'ring';
  const hint=cue(o);
  const hazard=activeHazard(o,route);
  const safe=hazard && (o.hazards.protected || inPass(hazard,r.x));
  const danger=!!hazard && !safe;
  const impact=r.time-o.damageAt;
  const lost=o.integrity===0;
  const next=stamps.find((_,i)=>!record.book.stamps[i]);
  function send(held:boolean) {
    if (navigatorSeat) link.current?.postMessage({
      attempt:attempt.current, seq:++sequence.current, held,
      pressed:held ? target(order.current) : null,
    });
  }
  function release() {
    input.pointer=null;
    if(input.held) send(false);
    input.held = false;
  }
  function clear() {
    input.keys.clear();
    input.drag = input.pressed = null;
    release();
    order.current.rope = false;
  }
  function play(reset:boolean) {
    clear();
    if (reset) {
      order.current = newOrder(variant);
      record.result=null;
      attempt.current = Date.now();
    }
    order.current.race.phase = 'run';
    sound.unlock();
    sound.resume();
    refresh(n=>n+1);
  }
  function pause() {
    if (navigatorSeat) return release();
    if (order.current.race.phase !== 'run' || order.current.integrity===0) return;
    clear();
    order.current.race.phase = 'paused';
    sound.suspend();
    refresh(n=>n+1);
  }
  function press(pointer:number|null=null) {
    if (order.current.race.phase !== 'run' || input.held || (room && !navigatorSeat)) return;
    const goal=target(order.current);
    if(!goal || (goal!=='pine' && goal!=='ring' && order.current.energy<COST)) return;
    input.pointer=pointer;
    input.held = true;
    input.pressed = goal;
    send(true);
  }
  useEffect(()=>{
    if (room) return;
    let active = true;
    void syncBook(variant, (merged) => {
      if (!active) return;
      record.book = merged;
      refresh(n=>n+1);
    });
    return () => { active = false; };
  }, [variant, room, record]);
  useEffect(()=>{
    sequence.current = Date.now();
    let active = true, frame = 0, last = 0, debt = 0, hud = 0;
    let scene: Awaited<ReturnType<typeof buildScene>> | undefined;
    let dirty=true;
    const resize = () => { dirty=true; scene?.resize(); };
    const back=getTelegramWebApp()?.BackButton;
    const goBack=()=>{
      const phase=order.current.race.phase;
      if(phase==='run') pause();
      else if(phase==='paused') play(false);
      else if(phase==='ready' || phase==='result') location.assign(location.pathname);
    };
    const down = (e:KeyboardEvent) => {
      if(e.repeat) return;
      if(e.code==='Escape' && order.current.race.phase==='paused') return play(false);
      if(order.current.race.phase!=='run') return;
      if(e.code==='Escape') return pause();
      if (e.code === 'Space') {
        e.preventDefault();
        press();
      }
      input.keys.add(e.code);
    };
    const up = (e:KeyboardEvent) => {
      input.keys.delete(e.code);
      if (e.code === 'Space' && input.pointer===null) release();
    };
    // A successful tap removes its own button. Listen outside React's button
    // lifecycle so lifting that finger cannot leave the next hook latched.
    function pointerEnd(e:PointerEvent) {
      if(input.drag?.id===e.pointerId) input.drag=null;
      if(input.pointer!==e.pointerId) return;
      if(e.type==='pointercancel') input.pressed=null;
      release();
    }
    function background() {
      if(document.hidden) pause();
      sound.setBackgrounded(document.hidden);
      last=0;
    }
    const channel = link.current = room ? new BroadcastChannel('delivery:'+room+':'+variant) : null;
    let host:ReturnType<typeof pilot> | undefined;
    let previousOrder: typeof o | undefined;
    let lastPhase: typeof r.phase | undefined;
    if (channel && navigatorSeat) channel.onmessage = ({data})=>{
      if (!data.order || data.attempt < attempt.current) return;
      if (attempt.current !== data.attempt) clear();
      attempt.current = data.attempt;
      order.current = data.order;
    };
    function draw(now:number) {
      if (!active || !scene) return;
      const dt = last ? clamp((now-last)/1000,0,.15) : 0;
      last = now;
      const current = order.current;
      const race = current.race;
      if (channel && !navigatorSeat && previousOrder !== current) {
        host = pilot(channel,current,attempt.current);
        previousOrder = current;
      }
      if (!navigatorSeat && (race.phase === 'run' || race.phase === 'arrival')) {
        debt += dt;
        const effect = (id:import('./race').Effect)=>feedback(current,id);
        while (debt >= STEP) {
          const steer = input.drag ? clamp((input.drag.aim-race.x)*.39,-1,1)
            : Number(input.keys.has('ArrowLeft'))-Number(input.keys.has('ArrowRight'));
          const generation=current.attempt;
          if (host) host(steer,effect);
          else advance(current,steer,input.held,input.pressed,effect);
          input.pressed = null;
          if(generation!==current.attempt) clear();
          if (!room && current.lit && !record.result) {
            record.result=complete(current,record.book);
            record.book=record.result.book;
            saveBook(variant,record.book);
            void pushBook(variant,record.book,(merged)=>{
              if(!active) return;
              record.book=merged;
              refresh(n=>n+1);
            });
          }
          debt -= STEP;
        }
        runners(current);
      } else debt = 0;
      if (channel && !navigatorSeat && race.phase !== 'run' && now-hud>42)
        channel.postMessage({attempt:attempt.current+current.attempt,order:current});
      // Stop drawing under a static modal. The next RAF only checks input,
      // so resuming doesn't have to replay any idle time.
      const moving=race.phase==='run'||race.phase==='arrival';
      const idle=race.phase==='ready' && now-hud>=1000/24;
      const changed=lastPhase!==race.phase;
      if(!document.hidden && (moving || idle || changed || dirty)){
        scene.render(race,race.phase==='ready' && !changed ? (now-hud)/1000 : dt,current.lit);
        dirty=false;
        lastPhase=race.phase;
        if (changed || now-hud>42 || idle) {
          if(moving || changed || navigatorSeat) refresh(n=>n+1);
          hud = now;
        }
      }
      frame = requestAnimationFrame(draw);
    }
    buildScene(canvas.current!,decorateOrder(()=>order.current)).then(value=>{
      if (!active) return value.dispose();
      scene = value;
      setLoaded(true);
      draw(performance.now());
    }).catch(err=>{
      console.error('Ошибка загрузки трассы',err);
      if(active) setError(true);
    });
    if(!navigatorSeat) {
      back?.onClick?.(goBack);
      back?.show?.();
    }
    window.visualViewport?.addEventListener('resize',resize);
    window.addEventListener('resize',resize);
    window.addEventListener('blur',pause);
    window.addEventListener('keydown',down);
    window.addEventListener('keyup',up);
    window.addEventListener('pointerup',pointerEnd);
    window.addEventListener('pointercancel',pointerEnd);
    document.addEventListener('visibilitychange',background);
    return ()=>{
      active = false;
      cancelAnimationFrame(frame);
      channel?.close();
      scene?.dispose();
      sound.suspend();
      if(!navigatorSeat) {
        back?.offClick?.(goBack);
        back?.hide?.();
      }
      window.visualViewport?.removeEventListener('resize',resize);
      window.removeEventListener('resize',resize);
      window.removeEventListener('blur',pause);
      window.removeEventListener('keydown',down);
      window.removeEventListener('keyup',up);
      window.removeEventListener('pointerup',pointerEnd);
      window.removeEventListener('pointercancel',pointerEnd);
      document.removeEventListener('visibilitychange',background);
    };
  },[order,input,variant,record]);
  const exit = <button className="lt-other" onClick={()=>location.assign(location.pathname)}>В обычный спуск</button>;
  const audio=<button aria-label={muted?'Включить звук':'Выключить звук'} onClick={()=>{
    mute(!muted);
    setMuted(!muted);
  }}>{muted?<VolumeX/>:<Volume2/>}</button>;
  const phase=route.stages.find(s=>r.z<s.end) ?? route.stages[route.stages.length-1];
  return <main className={'lt delivery lt-'+r.phase}>
    <canvas ref={canvas} onPointerDown={e=>{
      if (navigatorSeat || r.phase !== 'run' || input.drag || o.fall) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      input.drag = {id:e.pointerId,origin:e.clientX,x:r.x,aim:r.x};
    }} onPointerMove={e=>{
      const d = input.drag;
      if (d?.id === e.pointerId) d.aim = clamp(d.x+(d.origin-e.clientX)/Math.min(innerWidth/40,18),-10.4,10.4);
    }} onLostPointerCapture={e=>{if(input.drag?.id===e.pointerId) input.drag=null}}/>
    <div className="lt-shade"/>
    {r.phase==='ready' && <>
      <header><div className="lt-eyebrow">Санки  /  Заказ 01</div><h1>Генератор<br/>для маяка</h1>
        {record.book.best>0 && <p>Лучшее {record.book.best.toFixed(2)} с · Марки {record.book.stamps.filter(Boolean).length}/{stamps.length}</p>}
      </header>
      <footer>
        <p>{record.book.runs && next ? next.goal : <>Заряди генератор на виражах.<br/>Оставь 30 на запуск маяка.</>}</p>
        {!room && <div className="distances" role="group" aria-label="Длина маршрута">
          {(['standard','long'] as const).map(v=><button key={v} aria-pressed={variant===v} onClick={()=>choose(v)}>
            {v==='standard'?'Обычный':'Дальний'} · {(routes[v].end/1000).toFixed(1).replace('.',',')} км
          </button>)}
        </div>}
        <button className="lt-primary" disabled={navigatorSeat || (!loaded && !error)} onClick={()=>error?location.reload():play(true)}>
          {navigatorSeat?'Ждём пилота':error?'Загрузить заново':loaded?'Начать спуск':'Готовим сани…'}{loaded && !navigatorSeat && <ArrowRight size={21}/>}</button>{exit}</footer>
    </>}
    {r.phase==='run' && <>
      {impact<.56 && <div className="bruise" style={{opacity:1-impact/.56}}/>}
      {!!o.fall && <div className="fall-shade" style={{opacity:Math.min(.96,o.fall*1.6)}}/>}
      <section className="lt-status">
        <div className="sparks"><Zap size={18} fill="currentColor"/>{[1,2,3].map(n=><i key={n} className={o.energy>=n*COST?'on':''}/>)}<b>{o.energy}</b></div>
        <div>{Math.ceil(remaining(r))} м · {r.time.toFixed(1)} с</div>
        {r.pressure>0 && route.bank(r.z)?.reward ? <div className="bank-charge" style={{transform:'scaleX('+r.pressure+')'}}/> : null}
      </section>
      {!navigatorSeat && <div className="lt-tools">{audio}<button aria-label="Пауза" onClick={pause}><Pause/></button></div>}
      {hint && <div className={'lt-tip'+(lost||danger?' avoid':safe?' safe':r.releaseWindow ||
          (o.until>r.time && o.message===hint)?' lt-lit':'')}>
        {safe && !o.hazards.protected?'Держи линию':hint}
        {hazard && <i style={{transform:'scaleX('+clamp((hazard.z-r.z)/(hazard.z-hazard.start),0,1)+')'}}/>}
      </div>}
      <div className={'lt-velocity'+(o.integrity<=35?' critical':'')}><Package size={18}/> {o.integrity}% <span>{phase.name}</span></div>
      {t && (!room || navigatorSeat) && <button className={'lt-action '+(rope || o.energy>=COST?'lt-live':'')}
        disabled={!rope && o.energy<COST}
        onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);press(e.pointerId)}}
        onClick={e=>{if(e.detail===0 && !rope){press();release()}}}>
        {rope?<Anchor/>:t==='shield'?<Shield/>:<Zap/>}{rope?'Трос':t==='ice'?'Лёд':t==='arch'?'Арка':t==='shield'?'Щит':'Завал'}<small>{rope?'Держи':'−'+COST}</small>
      </button>}
    </>}
    {(r.phase==='result'||r.phase==='paused') && <div className="lt-modal"><section>
      {navigatorSeat?<h2>{o.lit?'Маяк зажёгся!':lost?'Груз повреждён':'Пауза'}</h2>:r.phase==='paused'?<>
        <h2>Пауза</h2>
        <div className="pause-keys">
          <div><Zap size={17}/><span><b>Виражи → +30/60</b> · отпусти руль по сигналу</span></div>
          <div><Anchor size={17}/><span><b>Кнопка / Пробел</b> · тап = импульс, держи = трос</span></div>
          <div><Shield size={17}/><span><b>Опасность</b> · уходи по голубым стрелкам или жми Щит</span></div>
        </div>
        <button className="lt-primary" onClick={()=>play(false)}>Продолжить</button></>:
        lost?<Breakdown order={o} retry={()=>{if(repair(o))play(false)}}/>:
        <Report order={o} result={record.result}/>}
      {!navigatorSeat && <button className={r.phase==='result' && !canRepair(o)?'lt-primary':'lt-other'} onClick={()=>play(true)}>Ещё раз</button>}
      {r.phase==='result' && !room &&
        <button className="lt-other" onClick={()=>choose(variant==='standard'?'long':'standard')}>
          {variant==='standard'?'Дальний маршрут · 5,5 км':'Обычный маршрут · 3,9 км'}
        </button>}
      {exit}
    </section></div>}
  </main>;
}
