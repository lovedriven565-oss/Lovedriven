import type { ReactNode } from 'react';
import { ArrowRight, Award, Check, ChevronRight, Clock3, LoaderCircle, MountainSnow, Trees, Zap } from 'lucide-react';
import type { Adventure } from './journey';
import { Film } from './Film';
import { goals, type Logbook } from './logbook';
import { routes, type Variant } from './profile';
import './dispatch.css';

type Props = {
  adventure?:Adventure;
  paths?:number;
  variant:Variant;
  choose:(variant:Variant)=>void;
  book:Logbook;
  crew:boolean;
  navigatorSeat:boolean;
  queued:boolean;
  error:boolean;
  start:()=>void;
  audio:ReactNode;
  exit:()=>void;
};

function Sled(){
  return <svg viewBox="0 0 42 32" width="38" height="29" fill="none" aria-hidden="true">
    <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 25h27c10 0 11-10 5-10-4 0-5 5-2 6M6 17h19l4-9M9 17l-3 8m16-8-3 8M3 20h3"/>
      <path d="M11 13V6h10v7m-5-7V3m-3 0h6M8 29h15" strokeWidth="2.1"/>
    </g>
  </svg>;
}

export function Dispatch({variant,choose,book,crew,navigatorSeat,queued,error,start,audio,exit,adventure,paths}:Props){
  const marks=goals(variant);
  const next=marks.find((_,i)=>!book.stamps[i]);
  const long=variant==='long';
  const journey=adventure==='journey';
  return <section className={'dispatch'+(long?' dispatch-long':'')} aria-label={adventure?'Приключение':'Заказ 01'}>
    <Film key={variant} shot={long?'bridge':'mill'}/>
    <div className="dispatch-mist"/>
    <div className="dispatch-brand"><span><Sled/>Санки</span>{audio}</div>
    <div className="dispatch-content">
      <div className="dispatch-title">
        <div className="dispatch-number"><i/>{adventure?'Приключение':'Заказ 01'}<i/></div>
        <h1>{journey?<>Последний<br/><em>свет</em></>:adventure?<>Переправа<br/><em>у мельницы</em></>:<>Генератор<br/><em>для маяка</em></>}</h1>
        {book.best>0 && !crew && !adventure && <div className="dispatch-best">
          <Clock3 size={15}/> Лучшее {book.best.toFixed(2)} с
          <Award size={16}/> Марки {book.stamps.filter(Boolean).length}/{marks.length}
        </div>}
      </div>
      <div className="dispatch-actions">
        <p className="dispatch-note">
          {error ? 'Не удалось загрузить трассу. Проверь соединение и поддержку WebGL 2.'
            :journey ? <>{paths?'На причале горят твои огни.':'Корабль ждёт в тумане.'}<br/>{crew?navigatorSeat?'Управляй тросом и помоги пилоту.':'Веди сани. Трос у штурмана.':'Доставь генератор и зажги маяк.'}</>
            :adventure ? <>Мост смыло.<br/>{crew ? navigatorSeat?'Твой трос. Пилот ведёт сани и даёт импульс.':'Веди сани и управляй генератором. Трос у напарника.':'Перевези генератор на другой берег.'}</>
            :crew ? navigatorSeat?'Ты отвечаешь за трос, импульс и щит.':'Веди сани. Напарник управляет тросом и зарядом.'
            :book.runs>0 && next ? next.goal
            :long ? <>Считай фонари по коду смотрителя.<br/>Зажги три огня в гавани.</>
            :<>Заряди генератор на виражах.<br/>Оставь <strong><Zap size={14} fill="currentColor"/>30</strong> на запуск маяка.</>}
        </p>
        {!crew && !adventure && <div className="routes" role="group" aria-label="Длина маршрута">
          {(['standard','long'] as const).map(v=>{
            const name=v==='standard'?'Обычный':'Дальний';
            const distance=(routes[v].end/1000).toFixed(1).replace('.',',')+' км';
            const Icon=v==='standard'?Trees:MountainSnow;
            return <button key={v} aria-pressed={variant===v} onClick={()=>choose(v)}
              aria-label={name+' · '+distance}>
              <Icon size={22} strokeWidth={1.7}/><span>{name}<small>{distance}</small></span>
              {variant===v && <Check size={16} strokeWidth={2.8}/>}
            </button>;
          })}
        </div>}
        <button className="depart lt-primary" disabled={navigatorSeat && !error} onClick={start}
          aria-busy={queued && !error}>
          {error?'Загрузить заново':navigatorSeat?'Ждём пилота':queued?'Готовим сани…':'Начать спуск'}
          {queued && !error?<LoaderCircle className="spinner" size={21}/>:!navigatorSeat && <ArrowRight size={22}/>}
        </button>
        <div className="dispatch-links">
          {!adventure && !crew && <a className="journey-link" href="?order=beacon&mode=journey">
            <MountainSnow size={17}/>Приключение
          </a>}
          <button className="ordinary" onClick={exit}>{adventure?'К заказу на маяк':'В обычный спуск'} <ChevronRight size={16}/></button>
        </div>
      </div>
    </div>
  </section>;
}
