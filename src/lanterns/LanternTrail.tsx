import { homeSection } from './chapter';
import { frameP95, nextRunTip, raceMode } from './feel';
import { FriendRace, invited, gameLink, cooperative } from './duel';
import { gates, sprintGates } from './slalom';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Flag,
  Pause,
  Play,
  RefreshCw,
  RotateCw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { soundEngine as sound } from '../utils/sound';
import { clamp, laneZName, SPRINT, STEP } from './course';
import { action, canBrace, dragSteer, Effect, hint, newRace, Race, rivalTime, tick, TEAM_GOAL } from './race';
import { playgroundHudLines } from './playground';
import { buildScene } from './scene';
import { TeamTraining } from './training';
import './trail.css';

const query = new URLSearchParams(location.search);
const measureFrames = query.get('stats') === '1';
const practice = !invited && query.get('practice') === 'team';
const settings = raceMode(query, practice || !!invited);
const { home, classic, experiment, slalom, links, feel, recordKey, glide, winter, guided, outing, playground } = settings;
const short = practice || cooperative || query.get('run') === 'bridge';
const challenge = Number(query.get('beat'));
const seconds = (t: number) => t.toFixed(2).replace('.', ',') + ' с';

function best(sprint: boolean) {
  try {
    return Number(localStorage.getItem(recordKey(sprint))) || 0;
  } catch {
    return 0;
  }
}

function effects(id: Effect) {
  switch (id) {
    case 'village':
    case 'canyon':
      sound.playZoneTransition(id);
      break;
    case 'gate':
      sound.playGate();
      break;
    case 'chain':
      sound.playFever();
      navigator.vibrate?.([15, 35, 22]);
      break;
    case 'jump':
      sound.playJump();
      if (experiment) sound.playSlipstream();
      break;
    case 'flip':
      sound.playTrick();
      break;
    case 'land':
      sound.playLandingSnow();
      break;
    case 'miss':
      sound.playCrash();
      break;
    case 'carve':
      if (experiment) sound.playBoost();
      else sound.playBoostPad();
      if (!classic) navigator.vibrate?.(14);
      break;
    case 'boost':
      sound.playBoost();
      break;
    case 'bridge':
      if (experiment) sound.playLandingSnow();
      sound.playLandingBoost();
      break;
    case 'finish':
      sound.playFinish();
      break;
    case 'spark':
      sound.playCoin();
      break;
    case 'pickup':
      sound.playCrystal();
      navigator.vibrate?.(18);
      break;
    case 'drop':
      sound.playLandingSnow();
      navigator.vibrate?.([20, 35, 20]);
      break;
    case 'danger':
      sound.playNearMiss();
      navigator.vibrate?.(22);
      break;
    case 'trap':
      sound.playBoostPad();
      navigator.vibrate?.(18);
      break;
    case 'catch':
      sound.playCrash();
      navigator.vibrate?.([35, 45, 28]);
      break;
    case 'avalanche':
      sound.playFrostWave();
      navigator.vibrate?.([30, 40, 30]);
      break;
    case 'finale':
      sound.playFever();
      navigator.vibrate?.(16);
      break;
  }
  if (id === 'land' || id === 'bridge' || id === 'miss') navigator.vibrate?.(24);
}

function hud(r: Race) {
  return { ...r, count: r.earned.size, tip: hint(r, experiment) };
}

function standLink(stand: 'a' | 'b' | 'c' | 'd') {
  const url = new URL(location.href);
  const mechanics = { a: 'train', b: 'pursuit', c: 'avalanche', d: 'finale' }[stand];
  url.searchParams.set('track', 'lanterns');
  url.searchParams.set('run', 'home');
  url.searchParams.set('feel', '5.7');
  url.searchParams.set('mechanics', mechanics);
  url.searchParams.set('stand', stand);
  return String(url);
}

function allStandsLink() {
  const url = new URL(location.href);
  url.searchParams.set('track', 'lanterns');
  url.searchParams.set('run', 'home');
  url.searchParams.set('feel', '5.7');
  url.searchParams.set('mechanics', 'playground');
  url.searchParams.set('stand', 'a');
  return String(url);
}

function playgroundResults(r: Race) {
  const p = r.playground;
  if (!p) return [];
  const rows: string[] = [];
  if (p.train) rows.push(`A · цепочка до ${p.train.maxChain}, потеряно ${p.train.losses}, пропущено ${p.train.missed}`);
  if (p.pursuit) rows.push(`B · ${p.pursuit.result || 'преследователь не пройден'}${p.pursuit.catches ? ` · касаний ${p.pursuit.catches}` : ''}`);
  if (p.avalanche) rows.push(`C · ${p.avalanche.result || 'лавина не пройдена'}${p.avalanche.whiteouts ? ` · волн ${p.avalanche.whiteouts}` : ''}`);
  if (p.finale) rows.push(`D · ${p.finale.result || `резонаторы ${p.finale.hits}/3`}`);
  return rows;
}

export function LanternTrail() {
  const [, refresh] = useState(0);
  const channel = useRef<FriendRace | null>(null);
  const training = useRef<TeamTraining | null>(null);
  const duel = channel.current;
  const [available,setAvailable] = useState(false);
  const [coopAvailable, setCoopAvailable] = useState(false);
  useEffect(() => {
    const reload = () => location.reload();
    window.addEventListener('hashchange',reload);
    return () => window.removeEventListener('hashchange',reload);
  }, []);
  const canvas = useRef<HTMLCanvasElement>(null);
  const race = useRef(newRace(short, classic, slalom, links, outing, playground));
  const frames = useRef({ last: 0, count: 0, total: 0, slow: 0, intervals: [] as number[] });
  const keys = useRef(new Set<string>());
  const drag = useRef<{ id: number; origin: number; start: number; target: number } | null>(null);
  const label = useRef<HTMLDivElement>(null);
  const [state, setState] = useState(() => hud(race.current));
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [muted, setMuted] = useState(false);
  const [record, setRecord] = useState(() => best(short));
  const [copied, setCopied] = useState('');
  const [link, setLink] = useState('');
  const lit = useRef(!winter && !short && !!record);
  const { phase, sprint, time, charge, air } = state;
  const playgroundLines = playground.enabled ? playgroundHudLines(state) : [];
  const target = rivalTime(state);
  const hasChallenge = sprint && challenge > 0 && challenge < 120;
  const goal = hasChallenge ? challenge : target;
  const difference = Number(time.toFixed(2)) - goal;

  function change(mode: boolean, start: boolean) {
    const address = new URL(location.href);
    if (mode) address.searchParams.set('run', 'bridge');
    else if (!home) address.searchParams.delete('run');
    history.replaceState(null, '', address);
    keys.current.clear();
    drag.current = null;
    const r = newRace(mode, classic, slalom, links, outing, playground);
    frames.current = { last: 0, count: 0, total: 0, slow: 0, intervals: [] as number[] };
    race.current = r;
    if (practice) training.current = start ? new TeamTraining() : null;
    if (!winter && !mode && best(false)) lit.current = true;
    if (start) {
      r.phase = 'run';
      sound.unlock();
      sound.playCountdown(true);
    }
    setRecord(best(mode));
    setState(hud(r));
    setCopied('');
    setLink('');
  }

  useEffect(() => {
    if (!playground.enabled) return;
    (window as unknown as { __playgroundDebug?: () => unknown }).__playgroundDebug = () => {
      const r = race.current;
      return {
        phase: r.phase,
        z: r.z,
        x: r.x,
        speed: r.speed,
        vx: r.vx,
        air: r.air,
        time: r.time,
        gatesHit: r.gatesHit,
        notice: r.time < r.noticeUntil ? r.notice : '',
        playground: r.playground,
      };
    };
    return () => {
      delete (window as unknown as { __playgroundDebug?: () => unknown }).__playgroundDebug;
    };
  }, []);

  useEffect(() => {
    if (practice) return;
    if (!invited) {
      fetch('/duel/health').then(res => res.json()).then(data => {
        setAvailable(data.protocol === 1);
        setCoopAvailable(data.protocol === 1 && data.coop === true);
      }).catch(() => {});
      return;
    }
    const room = new FriendRace(short,invited,()=>refresh(i=>i+1),()=>change(short,true),cooperative);
    channel.current = room;
    refresh(i=>i+1);
    return () => { room.dispose(); channel.current = null; };
  }, []);

  function press() {
    if (channel.current) channel.current.press();
    else action(race.current, effects);
  }

  function pause() {
    if (channel.current) {
      keys.current.clear();
      drag.current = null;
      return;
    }
    const r = race.current;
    if (r.phase !== 'run') return;
    frames.current.last = 0;
    r.phase = 'paused';
    keys.current.clear();
    drag.current = null;
    sound.suspend();
    setState(hud(r));
  }

  function resume() {
    if (race.current.phase !== 'paused') return;
    race.current.phase = 'run';
    sound.resume();
    setState(hud(race.current));
  }

  useEffect(() => {
    let active = true;
    let frame = 0;
    let scene: Awaited<ReturnType<typeof buildScene>> | undefined;
    let previous = 0,
      accumulator = 0,
      lastHud = 0;
    const draw = (now: number) => {
      if (!scene || !active) return;
      const dt = previous ? clamp((now - previous) / 1000, 0, 0.15) : 0;
      previous = now;
      const r = race.current;
      // Sample real frame intervals before the simulation clamps long frames.
      if (measureFrames && r.phase === 'run') {
        const sample = frames.current;
        if (sample.last && now > sample.last) {
          const elapsed = now - sample.last;
          sample.intervals.push(elapsed);
          sample.total += elapsed;
          sample.count++;
          if (elapsed > 50) sample.slow++;
        }
        sample.last = now;
      }
      if (r.phase !== 'paused' && r.phase !== 'result') {
        const online = channel.current;
        if (online && r.phase === 'run') accumulator = online.debt(r);
        else accumulator += dt;
        const previousPhase = r.phase;
        while (accumulator >= STEP) {
          const pressed = keys.current;
          const steer = drag.current
            ? dragSteer(r, drag.current.target)
            : Number(pressed.has('ArrowLeft') || pressed.has('KeyA')) -
              Number(pressed.has('ArrowRight') || pressed.has('KeyD'));
          if (online && r.phase === 'run') online.step(r,steer,effects);
          else {
            const hits = r.gatesHit;
            const running = r.phase === 'run';
            tick(r, steer, effects, !!drag.current);
            if (running && training.current?.step(r, hits)) effects('boost');
          }
          accumulator -= STEP;
        }
        if (!winter && !practice && !cooperative && previousPhase === 'run' && r.phase === 'arrival') {
          try {
            const saved = best(r.sprint);
            if (!saved || saved > r.time) localStorage.setItem(recordKey(r.sprint), String(r.time));
          } catch {
            /* Storage may be disabled in a WebView. */
          }
        }
        sound.updateCarve(
          r.speed / (r.fastGlide ? 58 : glide ? 52 : 86),
          Math.max(Math.abs(r.vx) / 19, r.pressure * 0.8),
          r.z > 2360 && r.z < 2750,
          !!r.air,
          r.phase === 'run',
        );
        online?.update(dt);
        const mark = scene.render(r, dt, lit.current, online?.count === 2 ? online.pose : training.current?.pose);
        if (label.current) {
          label.current.hidden = !mark;
          if (mark) {
            label.current.style.left = mark.left + '%';
            label.current.style.top = mark.top + '%';
          }
        }
        if (!winter && !r.sprint && r.arrival > 1.6) lit.current = true;
        if (r.phase !== 'ready' && (now - lastHud > 42 || r.phase !== previousPhase)) {
          setState(hud(r));
          lastHud = now;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    buildScene(canvas.current!, settings)
      .then((value) => {
        if (!active) return value.dispose();
        scene = value;
        draw(performance.now());
        setLoaded(true);
      })
      .catch((err) => {
        console.error(err);
        if (active) setError(true);
      });
    const resize = () => {
      scene?.resize();
      scene?.render(race.current, 0, lit.current);
    };
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') return race.current.phase === 'paused' ? resume() : pause();
      if (race.current.phase !== 'run') return;
      if (e.code === 'Space') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        press();
      }
      keys.current.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const background = () => {
      if (document.hidden) pause();
    };
    window.addEventListener('resize', resize);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', background);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      scene?.dispose();
      sound.suspend();
      window.removeEventListener('resize', resize);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', background);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  async function share() {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('track', 'lanterns');
    url.searchParams.set('run', 'bridge');
    url.searchParams.set('feel', feel);
    // Only compare standing sprint starts. A full descent carries speed and nitro into the segment.
    if (sprint) url.searchParams.set('beat', time.toFixed(2));
    const text = sprint ? 'Лисий мост за ' + seconds(time) + '. Обгони меня!' : 'Лисий мост · 910 м. Кто быстрее?';
    try {
      if (navigator.share) await navigator.share({ url: String(url), text });
      else {
        await navigator.clipboard.writeText(text + ' ' + url);
        setCopied('Вызов скопирован');
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setLink(String(url));
    }
  }

  function switchCourse() {
    if (home) location.assign(gameLink(true) + '&feel=5.6');
    else if (experiment) location.assign(gameLink(false));
    else change(!sprint, false);
  }

  const switchMode = (
    <button className="lt-other" onClick={switchCourse}>
      <Flag size={16} />
      {sprint ? 'Весь спуск · 3,9 км' : 'Лисий мост · 910 м'}
      <ChevronRight size={16} />
    </button>
  );
  function invite(coop = false) {
    location.assign(gameLink(sprint, crypto.randomUUID().replaceAll('-', ''), coop));
  }
  return (
    <main className={'lt lt-' + phase}>
      <canvas
        ref={canvas}
        onPointerDown={(e) => {
          if (drag.current || race.current.phase !== 'run') return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const x = race.current.x;
          drag.current = { id: e.pointerId, origin: e.clientX, start: x, target: x };
        }}
        onPointerMove={(e) => {
          const finger = drag.current;
          if (finger?.id !== e.pointerId) return;
          const scale = Math.min(innerWidth / (glide ? 34 : 40), 18);
          const target = finger.start + (finger.origin - e.clientX) / scale;
          finger.target = clamp(target, -10.4, 10.4);
          if (glide && target !== finger.target) {
            // Moving back from the edge must respond on the first pixel.
            finger.start = finger.target;
            finger.origin = e.clientX;
          }
        }}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null;
        }}
      />
      <div className="lt-shade" />
      <div ref={label} hidden className="lt-rival">
        {invited ? 'Друг' : 'Кира'}
      </div>
      <div className="lt-tools">
        <button
          aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          onClick={() => {
            sound.setMuted(!muted);
            setMuted(!muted);
          }}
        >
          {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
        </button>
        {!invited && phase === 'run' && (
          <button aria-label="Пауза" onClick={pause}>
            <Pause size={19} fill="currentColor" />
          </button>
        )}
      </div>
      {invited && (phase === 'ready' || phase === 'result' || duel?.error || !!duel?.countdown) && (
        <div className="lt-modal lt-duel">
          <section>
            <div className="lt-eyebrow">{cooperative ? 'Два огня' : 'Дуэль'} · {short ? 'Лисий мост' : 'Путь к маяку'}</div>
            {error || duel?.error ? <>
              <h2>{error ? 'Сцена недоступна' : duel?.error}</h2>
              <button onClick={()=>location.reload()}>Подключиться снова</button>
            </> : duel?.countdown ? <h2>{duel.countdown}</h2> : <>
              {duel?.score ? <>
                {cooperative ? <>
                  <h2>{duel.pairs >= TEAM_GOAL ? 'Оба огня горят!' : 'Цель не достигнута'}</h2>
                  <p>Общие ворота · {duel.pairs} из {sprintGates.length} · Цель {TEAM_GOAL}</p>
                </> : <>
                  <h2>{duel.score.own === duel.score.peer ? 'Ничья' : duel.score.own < duel.score.peer ? 'Ты впереди!' : 'Друг впереди!'}</h2>
                  <p>Ты · {seconds(duel.score.own/100)}　Друг · {seconds(duel.score.peer/100)}</p>
                </>}
              </> : phase === 'result' ? <h2>Ждём финиша друга</h2> : <>
                <h2>{duel?.count === 2 ? 'Оба на старте' : duel?.count ? 'Ждём друга' : 'Подключаемся…'}</h2>
                {cooperative && <p>Выберите одну дорогу. Пройдите вместе {TEAM_GOAL} ворот, чтобы зажечь оба огня. Каждые общие ворота ускоряют обоих.</p>}
                {duel?.count === 1 && <>
                  <p>Отправь ссылку одному другу. Вдвоём вы стартуете после отсчёта.</p>
                  <button className="lt-primary" onClick={async()=>{
                    try {
                      if(navigator.share) await navigator.share({title:'Северные тропы',text:cooperative ? 'Зажжём два огня вместе?' : 'Наперегонки до финиша?',url:location.href});
                      else {await navigator.clipboard.writeText(location.href); setCopied('Скопировано');}
                    } catch {setLink(location.href);}
                  }}><Share2 size={17}/>{copied || 'Позвать друга'}</button>
                  <input aria-label="Приглашение" readOnly value={location.href} onFocus={e=>e.target.select()}/>
                </>}
              </>}
              {duel?.count === 2 && (phase !== 'result' || duel.score) && <>
                <p>{duel.peerReady ? 'Друг готов!' : 'Без паузы · оставайся в игре'}</p>
                <button className="lt-primary" disabled={!loaded || duel.ready}
                  onClick={()=>{sound.unlock();duel.prepare();}}>
                  {!loaded ? 'Готовим трассу…' : duel.ready ? 'Ждём друга…' : duel.score ? cooperative ? 'Ещё заезд' : 'Реванш' : 'Я готов'}
                </button>
              </>}
            </>}
            <button onClick={()=>location.assign(gameLink(short))}>Выйти из комнаты</button>
          </section>
        </div>
      )}
      {!invited && phase === 'ready' && (
        <>
          <header>
            <div className="lt-eyebrow">
              <Sparkles size={16} />
              {winter ? 'Северные тропы · ' + feel : guided ? 'Северные тропы · 5.1' : experiment ? 'Северные тропы · 5.0' : classic ? 'Классика' : links ? 'Северные тропы · 4.1' : slalom ? 'Северные тропы · 3.0' : 'Золотой ледник · 2.0'}
            </div>
            <h1>{home && playground.enabled ? 'Полигон механик' : home ? 'Дорога домой' : winter ? 'Четыре огня' : practice ? 'Два огня · тренировка' : sprint ? 'Лисий мост' : 'Путь к маяку'}</h1>
            <p>{home && playground.enabled
              ? 'Четыре отдельных стенда на одной зимней трассе. Попробуй, ошибись и быстро повтори.'
              : winter ? 'Помоги Искре зажечь ёлку. Лови золотые искры между фонарями.' : practice ? 'Кира поедет по мосту справа. Пройдите вместе трое ворот.' : experiment ? 'Веди пальцем влево и вправо' : sprint ? 'Прыгай справа или объезжай слева' : 'Доставь огонь в долину раньше Киры'}</p>
          </header>
          <footer>
            <div className="lt-times" hidden={practice || winter}>
              {hasChallenge ? 'Вызов друга' : 'Кира Вьюга'} <b>{seconds(goal)}</b>
              {record > 0 && (
                <>
                  {' '}
                  · Рекорд <b>{seconds(record)}</b>
                </>
              )}
            </div>
            {error ? (
              <button className="lt-primary" onClick={() => location.reload()}>
                Перезагрузить сцену
              </button>
            ) : (
              <button className="lt-primary" disabled={!loaded} onClick={() => change(sprint, true)}>
                {loaded ? (
                  <>
                    <Play fill="currentColor" size={21} />
                    {home && playground.enabled ? 'Старт полигона · 3,9 км' : home ? 'Поехать с Искрой · 3,9 км' : winter ? 'Поехать с Искрой' : practice ? 'Старт с ботом · 910 м' : 'Одиночный заезд · ' + (sprint ? '910 м' : '3,9 км')}
                  </>
                ) : (
                  'Готовим трассу…'
                )}
              </button>
            )}
            {playground.enabled && <div className="lt-stand-grid" aria-label="Быстрые старты стендов">
              <a className={playground.quickStand === 'train' ? 'lt-live-stand' : ''} href={standLink('a')}>A · Паровозик</a>
              <a className={playground.quickStand === 'pursuit' ? 'lt-live-stand' : ''} href={standLink('b')}>B · Преследователь</a>
              <a className={playground.quickStand === 'avalanche' ? 'lt-live-stand' : ''} href={standLink('c')}>C · Лавина</a>
              <a className={playground.quickStand === 'finale' ? 'lt-live-stand' : ''} href={standLink('d')}>D · Световая дорога</a>
              <a className="lt-all-stands" href={allStandsLink()}>Все стенды подряд</a>
            </div>}
            {!winter && !practice && available && <div className="lt-online-modes">
              <button className="lt-other" onClick={() => invite()}><Share2 size={16}/> Дуэль с другом</button>
              {coopAvailable && <button className="lt-other" onClick={() => invite(true)}><Sparkles size={16}/> Два огня</button>}
            </div>}
            {winter ? switchMode : practice ? (
              <button className="lt-other" onClick={() => location.assign(gameLink(true))}>В меню</button>
            ) : <>
              <button className="lt-other" onClick={() => location.assign(gameLink(true) + '&practice=team')}>
                <Sparkles size={16}/> Два огня · с ботом
              </button>
              {switchMode}
            </>}
            <small className="lt-desktop">← → или мышь для поворота{!glide && ' · Пробел для ускорения и сальто'}</small>
          </footer>
        </>
      )}
      {phase === 'run' && (
        <>
          <section className="lt-status">
            <b>{home ? homeSection(state.z, state.crossed) : winter ? state.z < 1690 ? 'Лисья тропа' : state.z < 1890 ? 'Развилка' : state.z < 2250 ? state.crossed ? 'Лисий мост' : 'Еловый лес' : 'Деревня' : laneZName(state.z)}</b>
            {(practice || cooperative) && <div className="lt-gap">Общие ворота · {training.current?.pairs ?? duel?.pairs ?? 0} · Цель {TEAM_GOAL}</div>}
            {duel && <div className="lt-gap">{duel.pose.done ? 'Друг на финише' :
              Math.abs(duel.pose.z-state.z)<1 ? 'Ноздря в ноздрю' :
              (duel.pose.z > state.z ? 'Друг впереди · ' : 'Ты впереди · ') + Math.round(Math.abs(duel.pose.z-state.z))+' м'}</div>}
            <div>
              {winter ? 'Огоньки ' + state.gatesHit + '/' + state.gateCount : seconds(time)} · {Math.ceil(state.end - state.z)} м
            </div>
            <div className="lt-meter">
              <i
                style={{
                  width: 100 * (1 - (state.end - state.z) / (state.end - (sprint ? SPRINT.start : 0))) + '%',
                }}
              />
            </div>
          </section>
          {playground.enabled && <>
            <div className="lt-threat" style={{ opacity: (state.playground?.threat ?? 0) * 0.78 }} />
            {!!playgroundLines.length && <aside className="lt-playground">
              {playgroundLines.map((line, index) => <div key={index} className={index === 0 ? 'lt-playground-title' : ''}>{line}</div>)}
            </aside>}
          </>}
          {state.tip && (
            <div className={`lt-tip${state.turnDir || canBrace(state) || state.releaseWindow || state.pulse > 0 || state.surge > 0 ? ' lt-lit' : ''}`}>
              {state.tip}
              {!!state.turnDir && <span className="lt-pressure"><i style={{transform: 'scaleX(' + clamp((state.turnUntil-state.time)/0.95,0,1) + ')'}} /></span>}
              {!classic && state.bankReady && (
                <span className="lt-pressure"><i style={{transform: 'scaleX(' + state.pressure + ')'}} /></span>
              )}
            </div>
          )}
          {!glide && state.boost > 0 && <div className="lt-streaks" />}
          {!winter && <div className="lt-velocity">
            <b>{Math.round(state.speed * 3.6)}</b> км/ч
            {!experiment && <div>
              <Sparkles size={16} />
              {slalom ? 'Серия ' + (state.streak && state.streak % 3 === 0 ? 3 : state.streak % 3) + '/3' : state.count}
            </div>}
          </div>}
          {!glide && <button
            className={'lt-action ' + (canBrace(state) ? 'lt-touchdown' : air || charge >= 0.5 ? 'lt-live' : '')}
            onPointerDown={(e) => {
              e.preventDefault();
              press();
            }}
            onClick={(e) => {
              if (e.detail === 0) press();
            }}
          >
            {air ? <RotateCw size={26} /> : <Zap fill="currentColor" size={26} />}
            {canBrace(state) ? 'Посадка' : air ? state.brace ? 'Готово' : 'Сальто' : state.boost > 0 ? 'Ветер' : winter ? 'Разгон' : 'Фонарь'}
            <div className="lt-meter">
              <i style={{ width: charge * 100 + '%' }} />
            </div>
          </button>}
        </>
      )}
      {phase === 'arrival' && !winter && !sprint && state.arrival > 1.15 && (
        <div className="lt-tip">Мира · Теперь наш огонь видно с горы!</div>
      )}
      {practice && phase === 'result' && (
        <div className="lt-modal">
          <section>
            <h2>{(training.current?.pairs ?? 0) >= TEAM_GOAL ? 'Оба огня горят!' : 'Цель не достигнута'}</h2>
            <p>Общие ворота · {training.current?.pairs ?? 0} из {sprintGates.length} · Цель {TEAM_GOAL}</p>
            <button className="lt-primary" onClick={() => change(true, true)}>Ещё заезд</button>
            <button className="lt-other" onClick={() => location.assign(gameLink(true))}>В меню</button>
          </section>
        </div>
      )}
      {!invited && (phase === 'paused' || (!practice && phase === 'result')) && (
        <div className="lt-modal">
          <section>
            {phase === 'paused' ? (
              <>
                <h2>Пауза</h2>
                <p>
                  {glide ? 'Веди пальцем влево и вправо. Искры ускоряют сани, а посадка происходит сама.' : 'Веди пальцем по снегу. Поднимись на золотую линию и отпусти палец на выходе из виража.'}
                </p>
                <button className="lt-primary" onClick={resume}>
                  <Play size={19} />
                  Продолжить
                </button>
              </>
            ) : winter ? (
              <>
                <div className="lt-eyebrow">{state.crossed ? 'Через мост' : 'Через еловый лес'} · {seconds(time)}</div>
                <h2>{state.gatesHit === state.gateCount ? 'Ёлка сияет!' : 'Огоньки · ' + state.gatesHit + ' из ' + state.gateCount}</h2>
                <p>{state.gatesHit === state.gateCount
                  ? 'Мира и Искра ждут тебя снова. Попробуй другую дорогу!'
                  : 'Лови золотые искры между фонарями. Каждая зажигает на ёлке ещё одну гирлянду.'}</p>
                {measureFrames && <small>p95 {frameP95(frames.current.intervals).toFixed(1)} мс · кадров дольше 50 мс: {frames.current.slow}</small>}
                {playground.enabled && <div className="lt-playground-results">
                  {playgroundResults(state).map((line) => <small key={line}>{line}</small>)}
                </div>}
              </>
            ) : (
              <>
                <div className="lt-eyebrow">{guided ? state.crossed ? 'Лисий мост · по мосту' : 'Лисий мост · объезд' : sprint ? 'Лисий мост' : 'Огонь доставлен'}</div>
                <h2>{seconds(time)}</h2>
                <p>
                  {difference === 0
                    ? 'Ничья'
                    : (difference < 0
                        ? 'Ты впереди на '
                        : 'До победы ' + (hasChallenge ? 'в вызове ' : 'над Кирой ')) +
                      seconds(Math.abs(difference))}
                </p>
                {measureFrames && frames.current.total > 0 && (
                  <small>
                    {Math.round(1000 * frames.current.count / frames.current.total)} FPS в среднем
                    {' · p95 '}{frameP95(frames.current.intervals).toFixed(1)} мс
                    {' · '}кадров дольше 50 мс: {frames.current.slow}
                  </small>
                )}
                {!sprint && <small>{state.foundFox ? 'Лисья тропа пройдена' : 'После первого виража ищи Искру справа'}</small>}
                {slalom && !experiment && <small>Ворота {state.gatesHit}/{(sprint ? sprintGates : gates).length} · Серия {state.longest} · Посадки {state.landings}{links && ' · Перекладки ' + state.turns}</small>}
                {playground.enabled && <div className="lt-playground-results">
                  {playgroundResults(state).map((line) => <small key={line}>{line}</small>)}
                </div>}
                {guided ? <p className="lt-advice">{nextRunTip(state)}</p> : <div className="lt-stats">
                  <span>
                    {state.crossed ? 'Мост' : 'Объезд'}
                    <b>{seconds(state.split)}</b>
                  </span>
                  <span>
                    Сальто<b>{state.tricks}</b>
                  </span>
                  <span>
                    {classic ? 'Виражи' : 'Идеальные дуги'}
                    <b>{classic ? state.banksWon : state.perfects + (sprint ? '/1' : '/5')}</b>
                  </span>
                </div>}
                <p>{!record ? 'Первый финиш' : time.toFixed(2) === record.toFixed(2) ? 'Повтор рекорда' :
                  time < record ? 'Новый рекорд · −' + seconds(record - time) : 'До рекорда · ' + seconds(time - record)}</p>
              </>
            )}
            <button
              className={phase === 'result' ? 'lt-primary' : 'lt-other'}
              onClick={() => change(sprint, true)}
            >
              <RefreshCw size={17} />
              {phase === 'result' ? experiment ? 'Ещё заезд' : 'Реванш' : 'Заново'}
            </button>
            {!winter && phase === 'result' && (
              <button className="lt-other" onClick={share}>
                <Share2 size={16} />
                {copied || (sprint ? 'Вызвать друга на мост' : 'Пригласить на спринт')}
              </button>
            )}
            {link && <input readOnly value={link} onFocus={(e) => e.target.select()} />}
            {switchMode}
          </section>
        </div>
      )}
    </main>
  );
}
