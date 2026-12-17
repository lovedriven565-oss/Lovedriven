import { useEffect, useRef, useState } from 'react';
import { Anchor, Lamp, Package, Pause, Shield, Volume2, VolumeX, Zap } from 'lucide-react';
import { soundEngine as sound } from '../utils/sound';
import { getTelegramWebApp, initTelegramApp } from '../utils/telegram';
import { clamp, STEP } from './course';
import { cue, target } from './order';
import { Dispatch } from './beacon/Dispatch';
import { connectCrew, localCrew, type CrewPort } from './localCrew';
import { OrderSession } from './beacon/session';
import type { buildScene } from './scene';
import { COST, routes, type Variant } from './beacon/profile';
import { controls } from './beacon/controls';
import { RideMeter } from './beacon/metrics';
import { remaining } from './beacon/loop';
import { feedback, mute, readMuted, runners } from './beacon/audio';
import { createJournal, journeyJournal } from './beacon/logbook';
import { Breakdown, Report } from './beacon/Report';
import { activeHazard, inPass } from './beacon/hazards';
import { canRepair } from './beacon/checkpoint';
import { emptyBook } from '../services/beaconLedger';
import { forecast } from './beacon/wave';
import { canCast } from './beacon/swing';
import { CraneHud, JourneyReport, JourneyStops, ReflectorHud, ReflectorPause, SocketHud, SocketPause, YardPause } from './beacon/Journey';
import type { Adventure, Stop } from './beacon/journey';
import { MillHud, MillPause, MillReport } from './beacon/MillAdventure';
import './trail.css';
import './delivery.css';
import './beacon/millAdventure.css';

function classic(){
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('mode','classic');
  location.assign(url);
}

const query = new URLSearchParams(location.search);
const room = query.get('localCrew');
const navigatorSeat = !!room && query.get('seat') === 'nav';
const campaign=()=>location.assign(location.pathname);

export function Delivery({adventure=false}:{adventure?:Adventure}) {
  const [variant,setVariant]=useState<Variant>(!adventure && query.get('route')==='long'?'long':'standard');
  function choose(v:Variant) {
    const url=new URL(location.href);
    if(v==='long') url.searchParams.set('route',v);
    else url.searchParams.delete('route');
    history.replaceState(null,'',url);
    setVariant(v);
  }
  useEffect(()=>{
    document.title=adventure==='journey'?'Санки · Последний свет':adventure?'Санки · Переправа у мельницы':'Санки · Генератор для маяка';
    initTelegramApp();
    sound.setMuted(readMuted());
  },[]);
  return <Descent key={variant} variant={variant} choose={choose} adventure={adventure}/>;
}

function Descent({variant,choose,adventure}:{variant:Variant;choose:(v:Variant)=>void;adventure:Adventure}) {
  const route=routes[variant];
  const canvas = useRef<HTMLCanvasElement>(null);
  const link = useRef<CrewPort | null>(null);
  const [order] = useState(() => new OrderSession(variant,adventure,!!room));
  const [pad]=useState(()=>controls(
    ()=>order.current,navigatorSeat?'navigator':room?'pilot':'solo',
    (held,pressed,cancel,hook)=>link.current?.postMessage(order.command(held,pressed,cancel,hook))
  ));
  const {input,clear,press,release,pointerEnd,move,steer}=pad;
  const [meter]=useState(()=>query.get('stats')==='1'?new RideMeter():null);
  const [loaded,setLoaded] = useState(false);
  const [queued,setQueued] = useState(false);
  const [error,setError] = useState(false);
  const [contextLost,setContextLost] = useState(false);
  const [muted,setMuted] = useState(readMuted);
  const [story]=useState(()=>adventure==='journey' && !room?journeyJournal():null);
  const [record]=useState(()=>adventure?null:createJournal(variant));
  const [pins]=useState(()=>({lever:{x:0,y:0},water:{x:0,y:0},winch:{x:0,y:0}}));
  const [,refresh] = useState(0);
  const o = order.current;
  const r = o.race;
  const t = target(o);
  const atYard=o.journey?.crane.route==='parked';
  const atMirror=o.journey?.mirror.phase==='align';
  const atSocket=o.journey?.dynamo.phase==='parked';
  const rope = t === 'pine' || t === 'ring';
  const launch=canCast(o);
  const free=rope || t==='mirror';
  const hint=cue(o);
  const hazard=activeHazard(o,route);
  const safe=hazard && (o.hazards.protected || inPass(hazard,r.x) ||
    (o.journey && hazard.kind==='powder' && r.x<=forecast(o,hazard)-hazard.margin));
  const danger=!!hazard && !safe;
  const impact=r.time-o.damageAt;
  const lost=o.integrity===0;
  function begin(){
    if(contextLost)return;
    if(error)return location.reload();
    if(loaded)return play(true);
    sound.unlock();
    setQueued(true);
  }
  useEffect(()=>{
    if(loaded && queued){
      setQueued(false);
      if(!document.hidden)play(true);
    }
  },[queued,loaded]);
  function play(reset:boolean) {
    clear();
    if (reset) {
      order.start(record?.book.runs??0,Date.now());
      if(story && order.current.crossing)order.current.crossing.discoveries|=story.paths;
      record?.reset();
      meter?.reset();
    } else if(!order.resume())return;
    sound.unlock();
    sound.resume();
    refresh(n=>n+1);
  }
  function retryBank(){retry('bank');}
  function retry(stop:Stop){
    if(navigatorSeat)return;
    const ok=stop==='bank' && order.current.crossing
      ? order.retryBank(Date.now()):order.retryStop(stop,Date.now());
    if(!ok)return;
    clear();
    sound.resume();
    link.current?.postMessage(order.snapshot());
    refresh(n=>n+1);
  }
  function pause() {
    if (navigatorSeat) return clear();
    if (!order.pause(Date.now()))return;
    clear();
    link.current?.postMessage(order.snapshot());
    sound.suspend();
    refresh(n=>n+1);
  }
  function toMenu() {
    if(adventure)return campaign();
    if(room)return classic();
    clear();
    setQueued(false);
    order.reset(record!.book.runs,Date.now());
    record!.reset();
    meter?.reset();
    sound.suspend();
    refresh(n=>n+1);
  }
  useEffect(()=>{
    if (room || !record) return;
    return record.subscribe(()=>refresh(n=>n+1));
  }, [record]);
  useEffect(()=>{
    let active = true, frame = 0, last = 0, debt = 0, hud = 0;
    let scene: Awaited<ReturnType<typeof buildScene>> | undefined;
    let dirty=true, suspended=false;
    const surface=canvas.current!;
    const resize = () => { dirty=true; scene?.resize(); };
    const lostContext=(event:Event)=>{
      // Mobile WebViews can reclaim the drawing buffer on backgrounding.
      // Keep the order and journal intact, but never drive a blind frame.
      event.preventDefault();
      suspended=true;
      setContextLost(true);
      setQueued(false);
      pause();
      sound.suspend();
    };
    const restoredContext=()=>{
      // Three rebuilds its GL state in its own event listener.
      suspended=false;
      setContextLost(false);
      last=debt=0;
      requestAnimationFrame(()=>{if(active)resize()});
    };
    const back=getTelegramWebApp()?.BackButton;
    const goBack=()=>{
      if(suspended)return;
      const phase=order.current.race.phase;
      if(phase==='run') pause();
      else if(phase==='paused') play(false);
      else if(phase==='result') toMenu();
      else if(phase==='ready') adventure?campaign():classic();
    };
    const down = (e:KeyboardEvent) => {
      if(suspended || e.repeat || (navigatorSeat && !adventure && e.code!=='Space')) return;
      if(navigatorSeat && e.code==='Escape')return clear();
      if(e.code==='Escape' && order.current.race.phase==='paused') return play(false);
      if(order.current.race.phase!=='run') return;
      if(e.code==='Escape') return pause();
      if(order.current.journey?.mirror.phase==='align' && (e.code==='ArrowUp' || e.code==='KeyE')){
        pad.way(e.code==='KeyE'?'tunnel':'road');
        e.preventDefault();
        return;
      }
      if(order.current.journey?.crane.route==='parked' && e.code!=='Space'){
        if(e.code==='KeyE')pad.yard('magnet');
        else if(e.code==='ArrowLeft')pad.yard('forest');
        else if(e.code==='ArrowUp')pad.yard('deck');
        else return;
        e.preventDefault();
        return;
      }
      if(order.current.crossing && pad.millKey(e.code)){
        e.preventDefault();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        press();
      }
      input.keys.add(e.code);
    };
    const up = (e:KeyboardEvent) => {
      input.keys.delete(e.code);
      if (input.pointer===null && !input.braced && (e.code==='Space' && !input.winding || e.code==='KeyC' && input.winding)) release();
    };
    const loseFocus=()=>{
      // Two visible local windows can share one keyboard. Release steering
      // on focus change. A hidden pilot still pauses through visibilitychange.
      if(input.braced && !document.hidden)return;
      if(room && !navigatorSeat && !document.hidden) clear();
      else pause();
    };
    function background() {
      if(document.hidden) {
        setQueued(false);
        pause();
      }
      sound.setBackgrounded(document.hidden);
      last=0;
    }
    const channel = link.current = room ? localCrew(room,variant,adventure) : null;
    const disconnect=channel?connectCrew(channel,order,navigatorSeat,pad):null;
    let lastSync=0, lastFrame=-1;
    let lastPhase: typeof r.phase | undefined;
    function draw(now:number) {
      if (!active || !scene) return;
      if(suspended){
        frame=requestAnimationFrame(draw);
        return;
      }
      const frameMs=last?now-last:0;
      const dt=clamp(frameMs/1000,0,.15);
      last = now;
      const current = order.current;
      const race = current.race;
      if (!navigatorSeat && (race.phase === 'run' || race.phase === 'arrival')) {
        debt += dt;
        const effect = (id:import('./race').Effect)=>feedback(current,id);
        while (debt >= STEP) {
          const direction=steer();
          const generation=current.attempt;
          const delivered=current.lit;
          const movingCrane=current.journey?.crane.route;
          const dock=current.journey?.dynamo.phase,mirror=current.journey?.mirror.phase;
          const crossing=current.crossing;
          order.step(direction,channel && !adventure?null:input,effect);
          if(generation!==current.attempt || movingCrane!==current.journey?.crane.route ||
            dock!==current.journey?.dynamo.phase || mirror!==current.journey?.mirror.phase)clear();
          else if(crossing && !current.crossing){
            // The skier may still be turning on the landing. Retire only the mill tools.
            input.focus=null;
            release(true);
          }
          if(story && !delivered && current.lit)story.finish(current);
          if (record && !room && current.lit && !record.result) record.finish(current);
          debt -= STEP;
        }
        runners(current);
      } else debt = 0;
      if (channel && !navigatorSeat && (lastPhase!==race.phase || current.frame<lastFrame ||
          current.frame-lastFrame>=6 || (race.phase==='arrival' && now-lastSync>48) || now-lastSync>300)) {
        channel.postMessage(order.snapshot());
        lastFrame=current.frame;
        lastSync=now;
      }
      // Stop drawing under a static modal. The next RAF only checks input,
      // so resuming doesn't have to replay any idle time.
      const moving=race.phase==='run'||race.phase==='arrival';
      const changed=lastPhase!==race.phase;
      if(!document.hidden && (moving || changed || dirty)){
        scene.render(race,dt,current.lit);
        if(meter && race.phase==='run' && !changed)meter.sample(frameMs,race.z,scene.stats());
        dirty=false;
        lastPhase=race.phase;
        if (changed || now-hud>42) {
          if(moving || changed || navigatorSeat) refresh(n=>n+1);
          hud = now;
        }
      }
      frame = requestAnimationFrame(draw);
    }
    // The illustrated route selector and its start button can paint before
    // Three.js arrives. Warm the first frame just once behind the poster.
    Promise.all([import('./scene'),import('./orderView')]).then(async ([{buildScene},{decorateOrder}])=>{
      if(!active)return;
      const value=await buildScene(surface,decorateOrder(()=>order.current,pins));
      if (!active) return value.dispose();
      scene = value;
      draw(performance.now());
      setLoaded(true);
    }).catch(err=>{
      console.error('Ошибка загрузки трассы',err);
      if(active) setError(true);
    });
    if(!navigatorSeat) {
      back?.onClick?.(goBack);
      back?.show?.();
    }
    surface.addEventListener('webglcontextlost',lostContext);
    surface.addEventListener('webglcontextrestored',restoredContext);
    window.visualViewport?.addEventListener('resize',resize);
    window.addEventListener('resize',resize);
    window.addEventListener('blur',loseFocus);
    window.addEventListener('keydown',down);
    window.addEventListener('keyup',up);
    window.addEventListener('pointerup',pointerEnd);
    window.addEventListener('pointercancel',pointerEnd);
    window.addEventListener('pagehide',pause);
    document.addEventListener('visibilitychange',background);
    return ()=>{
      active = false;
      cancelAnimationFrame(frame);
      disconnect?.();
      link.current=null;
      surface.removeEventListener('webglcontextlost',lostContext);
      surface.removeEventListener('webglcontextrestored',restoredContext);
      scene?.dispose();
      sound.suspend();
      if(!navigatorSeat) {
        back?.offClick?.(goBack);
        back?.hide?.();
      }
      window.visualViewport?.removeEventListener('resize',resize);
      window.removeEventListener('resize',resize);
      window.removeEventListener('blur',loseFocus);
      window.removeEventListener('keydown',down);
      window.removeEventListener('keyup',up);
      window.removeEventListener('pointerup',pointerEnd);
      window.removeEventListener('pointercancel',pointerEnd);
      window.removeEventListener('pagehide',pause);
      document.removeEventListener('visibilitychange',background);
    };
  },[order,input,variant,record,meter,steer,pointerEnd,pad,adventure,pins]);
  const exit = <button className="lt-other" onClick={toMenu}>{adventure?'К заказу на маяк':room?'Выйти из экипажа':'К выбору маршрута'}</button>;
  const audio=<button aria-label={muted?'Включить звук':'Выключить звук'} onClick={()=>{
    mute(!muted);
    setMuted(!muted);
  }}>{muted?<VolumeX/>:<Volume2/>}</button>;
  const phase=route.stages.find(s=>r.z<s.end) ?? route.stages[route.stages.length-1];
  return <main className={'lt delivery lt-'+r.phase+(o.crossing || atYard || atMirror?' mill-adventure':'')+(o.journey?' journey':'')}>
    <canvas ref={canvas} onPointerDown={e=>{
      if (navigatorSeat || r.phase !== 'run' || input.drag || o.fall || atYard || atSocket) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const x=pad.cursor();
      input.drag = {id:e.pointerId,origin:e.clientX,x,aim:x};
    }} onPointerMove={e=>move(e.pointerId,e.clientX,innerWidth)} onLostPointerCapture={e=>{if(input.drag?.id===e.pointerId) input.drag=null}}/>
    <div className="lt-shade"/>
    {contextLost && <div className="lt-modal"><section role="status">
      <h2>Пауза</h2>
      <p>Восстанавливаем графику. Если экран не вернётся, перезагрузи игру.</p>
      <button className="lt-other" onClick={()=>location.reload()}>Перезагрузить игру</button>
    </section></div>}
    {!contextLost && r.phase==='ready' && <Dispatch variant={variant} adventure={adventure} paths={story?.paths} choose={choose} book={record?.book??emptyBook(variant)}
      crew={!!room} navigatorSeat={navigatorSeat} queued={queued}
      error={error} start={begin} audio={audio} exit={adventure?campaign:classic}/>}
    {!contextLost && r.phase==='run' && <>
      {impact<.56 && <div className="bruise" style={{opacity:1-impact/.56}}/>}
      {!!o.fall && <div className="fall-shade" style={{opacity:Math.min(.96,o.crossing?Math.max(0,o.fall-.45):o.fall*1.6)}}/>}
      <section className="lt-status">
        <div className="sparks"><Zap size={18} fill="currentColor"/>{[1,2,3].map(n=><i key={n} className={o.energy>=n*COST?'on':''}/>)}<b>{o.energy}</b></div>
        <div>{Math.ceil(remaining(r))} м · {o.practice?'Повтор':adventure?'№ '+(o.attempt+1):r.time.toFixed(1)+' с'}</div>
        {o.energyDelta!==0 && r.time-o.energyAt<1.12 &&
          <span key={o.energyAt} className={o.energyDelta>0?'spark-change':'spark-change spent'}>
            {o.energyDelta>0?'+'+o.energyDelta:'−'+Math.abs(o.energyDelta)}
          </span>}
        {r.pressure>0 && route.bank(r.z)?.reward ? <div className="bank-charge" style={{transform:'scaleX('+r.pressure+')'}}/> : null}
      </section>
      {meter && <div className="frame-meter">{meter.fps} FPS · p95 {meter.p95} мс</div>}
      {!navigatorSeat && <div className="lt-tools">{audio}<button aria-label="Пауза" onClick={pause}><Pause/></button></div>}
      {hint && <div className={'lt-tip'+(o.journey && t==='ring' && o.rope?' ring-tip':'')+(lost||danger?' avoid':safe || launch?' safe':r.releaseWindow ||
          (o.until>r.time && o.message===hint)?' lt-lit':'')}>
        {safe && !o.hazards.protected?'Держи линию':hint}
        {hazard && <i style={{transform:'scaleX('+clamp((hazard.z-r.z)/(hazard.z-hazard.start),0,1)+')'}}/>}
      </div>}
      {atMirror?<ReflectorHud o={o} pad={pad}/>:atSocket?<SocketHud o={o} pad={pad}/>:atYard?<CraneHud o={o} pad={pad}/>:o.crossing?<MillHud o={o} pad={pad} pins={pins} retry={retryBank}/>:
        <div className={'lt-velocity'+(o.integrity<=35?' critical':'')}><Package size={18}/> {o.integrity}% <span>{phase.name}</span></div>}
      {t && t!=='hoist' && t!=='contact' && (!room || navigatorSeat) && <button className={'lt-action '+(free || o.energy>=COST?'lt-live':'')+(launch?' lt-touchdown':'')}
        aria-label={o.journey ? rope?'Трос':t==='mirror'?'Зеркало':t==='arch'?'Арка':t==='shield'?'Щит':undefined : undefined}
        disabled={!free && o.energy<COST}
        onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);press(e.pointerId)}}
        onClick={e=>{if(e.detail===0 && !rope){press();release()}}}>
        {free?<Anchor/>:t==='shield'?<Shield/>:<Zap/>}{rope?'Трос':t==='mirror'?'Зеркало':t==='ice'?'Лёд':t==='arch'?'Арка':t==='shield'?'Щит':'Завал'}<small>{launch?'Отпусти':rope?'Держи':t==='mirror'?'Зацепить':'−'+COST}</small>
      </button>}
    </>}
    {!contextLost && (r.phase==='result'||r.phase==='paused') && <div className={'lt-modal'+(r.phase==='result' && o.lit?' delivered':'')}><section>
      {o.crossing && r.phase==='result'?<MillReport o={o}/>:
        o.journey && r.phase==='result' && o.lit?<JourneyReport o={o} retry={retry}/>:
        r.phase==='result' && o.lit && record?<Report order={o} result={record.result} pending={!room && record.book.pending.length>0}/>:
        (o.crossing || atYard || atSocket || atMirror) && !navigatorSeat?<>
          {atMirror?<ReflectorPause/>:atSocket?<SocketPause crew={!!room}/>:atYard?<YardPause crew={!!room}/>:<MillPause crew={!!room}/>}
          <button className="lt-primary" onClick={()=>play(false)}>Продолжить</button></>:
        navigatorSeat?<h2>{lost?'Груз повреждён':'Пауза'}</h2>:r.phase==='paused'?<>
        <div className="receipt-head">{phase.name} · {Math.ceil(remaining(r))} м до цели</div>
        <h2>Пауза</h2>
        <div className="pause-keys">
          <div><Zap size={17}/><span><b>Веди сани пальцем или стрелками.</b> На золотом вираже отпусти руль по сигналу.</span></div>
          <div><Anchor size={17}/><span><b>Кнопка или пробел.</b> Нажми для импульса, удерживай для троса.</span></div>
          <div><Shield size={17}/><span><b>Опасность.</b> Уйди по голубым стрелкам или включи щит за 30.</span></div>
          {variant==='long' && <div><Lamp size={17}/><span><b>Код смотрителя.</b> Проезжай под нужным числом фонарей, чтобы зажечь огни гавани.</span></div>}
        </div>
        <button className="lt-primary" onClick={()=>play(false)}>Продолжить</button></>:
        <Breakdown order={o} retry={()=>play(false)}/>}
      <div className="receipt-actions">
      {meter && meter.frames>0 && <p className="measurements">
        {meter.fps} FPS · p95 {meter.p95} мс · {meter.slow} из {meter.frames} дольше 50 мс<br/>
        Пик {meter.worst.toFixed()} мс на {meter.peakAt.toFixed()} м<br/>
        До {meter.triangles} треугольников · {meter.calls} вызовов
      </p>}
      {o.journey && !navigatorSeat && <JourneyStops o={o} retry={retry}/>}
      {o.crossing && o.saved && !navigatorSeat && <button className={r.phase==='result'?'lt-primary':'lt-other'} onClick={retryBank}>Снова с берега</button>}
      {!navigatorSeat && <button className={!o.crossing && r.phase==='result' && !canRepair(o) && !(o.journey && o.lit)?'lt-primary':'lt-other'} onClick={()=>play(true)}>{adventure==='journey'?'Полный заход':adventure?'Со старта':'Ещё раз'}</button>}
      {exit}
      </div>
    </section></div>}
  </main>;
}
