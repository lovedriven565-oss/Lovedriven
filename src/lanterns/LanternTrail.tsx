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
import { action, Effect, hint, kiraTime, newRace, Race, sprintTime, tick } from './race';
import { buildScene } from './scene';
import './trail.css';

const query = new URLSearchParams(location.search);
const short = query.get('run') === 'bridge';
const challenge = Number(query.get('beat'));
const recordKey = (sprint: boolean) => 'lanterns-best-' + (sprint ? 'bridge' : 'full');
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
    case 'jump':
      sound.playJump();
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
      sound.playBoostPad();
      break;
    case 'boost':
      sound.playBoost();
      break;
    case 'bridge':
      sound.playLandingBoost();
      break;
    case 'finish':
      sound.playFinish();
      break;
    case 'spark':
      sound.playCoin();
      break;
  }
  if (id === 'land' || id === 'bridge' || id === 'miss') navigator.vibrate?.(24);
}

function hud(r: Race) {
  return { ...r, count: r.earned.size, tip: hint(r) };
}

export function LanternTrail() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const race = useRef(newRace(short));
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
  const lit = useRef(!short && !!record);
  const { phase, sprint, time, charge, air } = state;
  const target = sprint ? sprintTime : kiraTime;
  const hasChallenge = sprint && challenge > 0 && challenge < 120;
  const goal = hasChallenge ? challenge : target;
  const difference = Number(time.toFixed(2)) - goal;

  function change(mode: boolean, start: boolean) {
    const address = new URL(location.href);
    if (mode) address.searchParams.set('run', 'bridge');
    else address.searchParams.delete('run');
    history.replaceState(null, '', address);
    keys.current.clear();
    drag.current = null;
    const r = newRace(mode);
    race.current = r;
    if (!mode && best(false)) lit.current = true;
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

  function pause() {
    const r = race.current;
    if (r.phase !== 'run') return;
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
      if (r.phase !== 'paused' && r.phase !== 'result') {
        accumulator += dt;
        const previousPhase = r.phase;
        while (accumulator >= STEP) {
          const pressed = keys.current;
          const steer = drag.current
            ? clamp((drag.current.target - r.x) * 0.39, -1, 1)
            : Number(pressed.has('ArrowLeft') || pressed.has('KeyA')) -
              Number(pressed.has('ArrowRight') || pressed.has('KeyD'));
          tick(r, steer, effects);
          accumulator -= STEP;
        }
        if (previousPhase === 'run' && r.phase === 'arrival') {
          try {
            const saved = best(r.sprint);
            if (!saved || saved > r.time) localStorage.setItem(recordKey(r.sprint), String(r.time));
          } catch {
            /* Storage may be disabled in a WebView. */
          }
        }
        sound.updateCarve(
          r.speed / 86,
          Math.abs(r.vx) / 19,
          r.z > 1300 && r.z < 2650,
          !!r.air,
          r.phase === 'run',
        );
        const mark = scene.render(r, dt, lit.current);
        if (label.current) {
          label.current.hidden = !mark;
          if (mark) {
            label.current.style.left = mark.left + '%';
            label.current.style.top = mark.top + '%';
          }
        }
        if (!r.sprint && r.arrival > 1.6) lit.current = true;
        if (r.phase !== 'ready' && (now - lastHud > 42 || r.phase !== previousPhase)) {
          setState(hud(r));
          lastHud = now;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    buildScene(canvas.current!)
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
        action(race.current, effects);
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
    url.searchParams.set('beat', state.split.toFixed(2));
    const text = 'Лисий мост за ' + seconds(state.split) + '. Обгони меня!';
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

  const switchMode = (
    <button className="lt-other" onClick={() => change(!sprint, false)}>
      <Flag size={16} />
      {sprint ? 'Весь спуск · 3,9 км' : 'Лисий мост · 910 м'}
      <ChevronRight size={16} />
    </button>
  );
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
          if (finger?.id === e.pointerId)
            finger.target = clamp(
              finger.start + (finger.origin - e.clientX) / Math.min(innerWidth / 40, 18),
              -10.4,
              10.4,
            );
        }}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null;
        }}
      />
      <div className="lt-shade" />
      <div ref={label} hidden className="lt-rival">
        Кира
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
        {phase === 'run' && (
          <button aria-label="Пауза" onClick={pause}>
            <Pause size={19} fill="currentColor" />
          </button>
        )}
      </div>
      {phase === 'ready' && (
        <>
          <header>
            <div className="lt-eyebrow">
              <Sparkles size={16} />
              Золотой ледник
            </div>
            <h1>{sprint ? 'Лисий мост' : 'Тропа фонарей'}</h1>
            <p>{sprint ? 'Прыгай справа или объезжай слева' : 'Доставь огонь в деревню и обгони Киру'}</p>
          </header>
          <footer>
            <div className="lt-times">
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
                    Старт · {sprint ? '910 м' : '3,9 км'}
                  </>
                ) : (
                  'Готовим трассу…'
                )}
              </button>
            )}
            {switchMode}
            <small className="lt-desktop">← → или мышь для поворота · Пробел для ускорения и сальто</small>
          </footer>
        </>
      )}
      {phase === 'run' && (
        <>
          <section className="lt-status">
            <b>{laneZName(state.z)}</b>
            <div>
              {seconds(time)} · {Math.ceil(state.end - state.z)} м
            </div>
            <div className="lt-meter">
              <i
                style={{
                  width: 100 * (1 - (state.end - state.z) / (state.end - (sprint ? SPRINT.start : 0))) + '%',
                }}
              />
            </div>
          </section>
          {state.tip && <div className="lt-tip">{state.tip}</div>}
          {state.boost > 0 && <div className="lt-streaks" />}
          <div className="lt-velocity">
            <b>{Math.round(state.speed * 3.6)}</b> км/ч
            <div>
              <Sparkles size={16} />
              {state.count}
            </div>
          </div>
          <button
            className={'lt-action ' + (air || charge >= 0.5 ? 'lt-live' : '')}
            onPointerDown={(e) => {
              e.preventDefault();
              action(race.current, effects);
            }}
            onClick={(e) => {
              if (e.detail === 0) action(race.current, effects);
            }}
          >
            {air ? <RotateCw size={26} /> : <Zap fill="currentColor" size={26} />}
            {air ? 'Сальто' : state.boost > 0 ? 'Разгон' : 'Нитро'}
            <div className="lt-meter">
              <i style={{ width: charge * 100 + '%' }} />
            </div>
          </button>
        </>
      )}
      {phase === 'arrival' && !sprint && state.arrival > 1.15 && (
        <div className="lt-tip">Мира · Теперь наш огонь видно с горы!</div>
      )}
      {(phase === 'paused' || phase === 'result') && (
        <div className="lt-modal">
          <section>
            {phase === 'paused' ? (
              <>
                <h2>Пауза</h2>
                <p>
                  Веди пальцем по снегу. Поднимись на оранжевую линию и отпусти палец на выходе из виража.
                </p>
                <button className="lt-primary" onClick={resume}>
                  <Play size={19} />
                  Продолжить
                </button>
              </>
            ) : (
              <>
                <div className="lt-eyebrow">{sprint ? 'Лисий мост' : 'Огонь доставлен'}</div>
                <h2>{seconds(time)}</h2>
                <p>
                  {difference === 0
                    ? 'Ничья'
                    : (difference < 0
                        ? 'Ты впереди на '
                        : 'До победы ' + (hasChallenge ? 'в вызове ' : 'над Кирой ')) +
                      seconds(Math.abs(difference))}
                </p>
                <div className="lt-stats">
                  <span>
                    {state.crossed ? 'Мост' : 'Объезд'}
                    <b>{seconds(state.split)}</b>
                  </span>
                  <span>
                    Сальто<b>{state.tricks}</b>
                  </span>
                  <span>
                    Виражи<b>{state.banksWon}</b>
                  </span>
                </div>
                <p>{!record || time < record ? 'Личный рекорд' : 'Твой рекорд · ' + seconds(record)}</p>
              </>
            )}
            <button
              className={phase === 'result' ? 'lt-primary' : 'lt-other'}
              onClick={() => change(sprint, true)}
            >
              <RefreshCw size={17} />
              {phase === 'result' ? 'Реванш' : 'Заново'}
            </button>
            {phase === 'result' && (
              <button className="lt-other" onClick={share}>
                <Share2 size={16} />
                {copied || 'Вызвать друга на мост'}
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
