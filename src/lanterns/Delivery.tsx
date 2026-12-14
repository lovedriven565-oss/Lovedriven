import { useEffect, useRef, useState } from 'react';
import { Pause, Zap, Anchor, Package, ArrowRight } from 'lucide-react';
import { soundEngine as sound } from '../utils/sound';
import { clamp, STEP } from './course';
import { advance, cue, newOrder, target } from './order';
import { decorateOrder } from './orderView';
import { pilot } from './localCrew';
import { buildScene } from './scene';
import './trail.css';
import './delivery.css';

const query = new URLSearchParams(location.search);
const room = query.get('localCrew');
const navigatorSeat = !!room && query.get('seat') === 'nav';

export function Delivery() {
  const link = useRef<BroadcastChannel | null>(null);
  const attempt = useRef(0);
  const sequence = useRef(0);
  function send(held:boolean) {
    if (navigatorSeat) link.current?.postMessage({
      attempt:attempt.current, seq:++sequence.current, held,
      pressed:held ? target(order.current) : null,
    });
  }
  function release() {
    input.held = false;
    send(false);
  }
  const canvas = useRef<HTMLCanvasElement>(null);
  const [order] = useState(() => ({current:newOrder()}));
  const [input] = useState(() => ({
    keys:new Set<string>(), drag:null as null | {id:number; origin:number; x:number; aim:number},
    held:false, pressed:null as ReturnType<typeof target>,
  }));
  const [loaded,setLoaded] = useState(false);
  const [error,setError] = useState(false);
  const [,refresh] = useState(0);
  const o = order.current;
  const r = o.race;
  const t = target(o);
  const rope = t === 'pine' || t === 'ring';
  function clear() {
    input.keys.clear();
    input.drag = input.pressed = null;
    input.held = false;
    order.current.rope = false;
  }
  function play(reset:boolean) {
    clear();
    if (reset) {
      order.current = newOrder();
      attempt.current = Date.now();
    }
    order.current.race.phase = 'run';
    sound.unlock();
    sound.resume();
    refresh(n=>n+1);
  }
  function pause() {
    if (navigatorSeat) return release();
    if (order.current.race.phase !== 'run') return;
    clear();
    order.current.race.phase = 'paused';
    sound.suspend();
    refresh(n=>n+1);
  }
  function press() {
    if (order.current.race.phase !== 'run' || input.held) return;
    if (room && !navigatorSeat) return;
    input.held = true;
    send(true);
    input.pressed = target(order.current);
  }
  useEffect(()=>{
    sequence.current = Date.now();
    let active = true, frame = 0, last = 0, debt = 0, hud = 0;
    let scene: Awaited<ReturnType<typeof buildScene>> | undefined;
    const resize = () => scene?.resize();
    const down = (e:KeyboardEvent) => {
      if (e.repeat || order.current.race.phase !== 'run') return;
      if (e.code === 'Escape') return pause();
      if (e.code === 'Space') {
        e.preventDefault();
        press();
      }
      input.keys.add(e.code);
    };
    const up = (e:KeyboardEvent) => {
      input.keys.delete(e.code);
      if (e.code === 'Space') release();
    };
    const channel = link.current = room ? new BroadcastChannel('delivery:'+room) : null;
    let host:ReturnType<typeof pilot> | undefined;
    let previousOrder: typeof o | undefined;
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
        while (debt >= STEP) {
          const steer = input.drag ? clamp((input.drag.aim-race.x)*.39,-1,1)
            : Number(input.keys.has('ArrowLeft'))-Number(input.keys.has('ArrowRight'));
          const effect = (id:import('./race').Effect)=>{

            if (id === 'carve') sound.playCoin();
            if (id === 'boost') sound.playBoost();
            if (id === 'land' || id === 'bridge') sound.playLandingSnow();
          };
          if (host) host(steer,effect);
          else advance(current,steer,input.held,input.pressed,effect);
          input.pressed = null;
          if (current.lit && !race.arrival) sound.playFinish();
          debt -= STEP;
        }
      } else debt = 0;
      if (channel && !navigatorSeat && race.phase !== 'run' && now-hud>42)
        channel.postMessage({attempt:attempt.current,order:current});
      scene.render(race,dt,current.lit);
      if (now-hud > 42) {
        refresh(n=>n+1);
        hud = now;
      }
      frame = requestAnimationFrame(draw);
    }
    buildScene(canvas.current!,decorateOrder(()=>order.current)).then(value=>{
      if (!active) return value.dispose();
      scene = value;
      setLoaded(true);
      draw(performance.now());
    }).catch(()=>{if(active) setError(true)});
    window.addEventListener('resize',resize);
    if (!room || navigatorSeat) window.addEventListener('blur',pause);
    window.addEventListener('keydown',down);
    window.addEventListener('keyup',up);
    document.addEventListener('visibilitychange',pause);
    return ()=>{
      active = false;
      cancelAnimationFrame(frame);
      channel?.close();
      scene?.dispose();
      sound.suspend();
      window.removeEventListener('resize',resize);
      window.removeEventListener('blur',pause);
      window.removeEventListener('keydown',down);
      window.removeEventListener('keyup',up);
      document.removeEventListener('visibilitychange',pause);
    };
  },[order,input]);
  const exit = <button className="lt-other" onClick={()=>location.assign(location.pathname)}>В обычный спуск</button>;
  return <main className={'lt delivery lt-'+r.phase}>
    <canvas ref={canvas} onPointerDown={e=>{
      if (navigatorSeat || r.phase !== 'run' || input.drag) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      input.drag = {id:e.pointerId,origin:e.clientX,x:r.x,aim:r.x};
    }} onPointerMove={e=>{
      const d = input.drag;
      if (d?.id === e.pointerId) d.aim = clamp(d.x+(d.origin-e.clientX)/Math.min(innerWidth/40,18),-10.4,10.4);
    }} onLostPointerCapture={e=>{if(input.drag?.id===e.pointerId) input.drag=null}}/>
    <div className="lt-shade"/>
    {r.phase==='ready' && <>
      <header><div className="lt-eyebrow">Санки  /  Заказ 01</div><h1>Генератор<br/>для маяка</h1>
        </header>
      <footer><p>Заряди генератор в поворотах.<br/>Сохрани одну искру для маяка.</p>
        <button className="lt-primary" disabled={navigatorSeat || (!loaded && !error)} onClick={()=>error?location.reload():play(true)}>
          {navigatorSeat?'Ждём пилота':error?'Загрузить заново':loaded?'Начать спуск':'Готовим сани…'}{loaded && !navigatorSeat && <ArrowRight size={21}/>}</button>{exit}</footer>
    </>}
    {r.phase==='run' && <>
      <section className="lt-status">
        <div className="sparks"><Zap size={18} fill="currentColor"/>{[30,60,90].map(n=><i key={n} className={o.energy>=n?'on':''}/>)}<b>{o.energy}</b></div>
        <div>{Math.ceil(r.end-r.z)} м · {r.time.toFixed(1)} с</div>
      </section>
      {!navigatorSeat && <div className="lt-tools"><button aria-label="Пауза" onClick={pause}><Pause/></button></div>}
      <div className={'lt-tip'+(r.releaseWindow || o.until>r.time?' lt-lit':'')}>{cue(o)}</div>
      <div className="lt-velocity"><Package size={18}/> Груз {o.integrity}%</div>
      {t && (!room || navigatorSeat) && <button className={'lt-action '+(t && (rope || o.energy>=30)?'lt-live':'')}
        onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);press()}}
        onLostPointerCapture={release}
        onPointerCancel={()=>{input.held=false;input.pressed=null}}>
        {rope?<Anchor/>:<Zap/>}{rope?'Трос':t==='ice'?'Лёд':t==='arch'?'Арка':'Завал'}<small>{rope?'Держи':'−30'}</small>
      </button>}
    </>}
    {(r.phase==='result'||r.phase==='paused') && <div className="lt-modal"><section>
      {navigatorSeat?<h2>{o.lit?'Маяк зажёгся!':'Пауза'}</h2>:r.phase==='paused'?<><h2>Пауза</h2><button className="lt-primary" onClick={()=>play(false)}>Продолжить</button></>:
        <><h2>Маяк зажёгся!</h2><p>{o.loop?'После петли':'С ходу'} · {r.time.toFixed(2)} с · Груз {o.integrity}%</p></>}
      {!navigatorSeat && <button className={r.phase==='result'?'lt-primary':'lt-other'} onClick={()=>play(true)}>Ещё раз</button>}{exit}
    </section></div>}
  </main>;
}
