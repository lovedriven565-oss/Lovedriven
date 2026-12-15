import { Award, Gem, MountainSnow, Zap, Wind, Wrench } from 'lucide-react';
import type { Order } from '../order';
import { stamps, type complete } from './logbook';

import { canRepair, repairPenalty } from './checkpoint';

const icons=[Award,Zap,MountainSnow,Gem,Wind];

export function Breakdown({order:o,retry}:{order:Order;retry:()=>void}){
  const fix=canRepair(o);
  return <>
    <div className="receipt-head">Заказ 01 · {fix?'Авария':'Сорван'}</div>
    <h2>{fix?'Генератор разбит':'Заказ сорван'}</h2>
    <p>Пройдено {Math.floor(o.race.z)} м · Ударов {o.hazards.hits}</p>
    <p>Уходи по голубым стрелкам. Если путь перекрыт, щит за 30 примет один удар.</p>
    {fix ? <>
      <p className="receipt-route">Один ремонт за рейс. Вернёшься к входу в грот с прежним зарядом.</p>
      <button className="lt-primary" onClick={retry}><Wrench size={19}/>Ремонт · +{repairPenalty} с</button>
    </> : <p className="receipt-route">Запасная катушка израсходована.</p>}
  </>;
}
export function Report({order:o, result}:{order:Order;result:ReturnType<typeof complete>|null}) {
  const book=result?.book;
  const next=stamps.find((_,i)=>!book?.stamps[i]);
  return <>
    <div className="receipt-head">Заказ 01 · Доставлен</div>
    <h2>Маяк зажёгся!</h2>
    <div className="receipt-time">{o.race.time.toFixed(2)} с
      {result && <small>{result.best ? 'Личный рекорд' : 'Лучшее '+result.book.best.toFixed(2)+' с'}</small>}
    </div>
    <p>{o.repaired?'После ремонта':o.loop?'С петлёй':'С ходу'} · Груз {o.integrity}%</p>
    <p>Уклонения {o.hazards.dodges}/{o.hazards.next} · Заряд {o.energy}</p>
    <p className="receipt-route">{o.iceJump?'Лёд':'Брод'} · {o.shortcut?'Эстакада':'Лес'} · {o.race.crossed?'Мост':'Полка'}</p>
    {book && <>
      <div className="postal" aria-label="Марки за все доставки">
        {stamps.map((s,i)=>{
          const Icon=icons[i];
          return <div key={s.title} className={result?.newStamps.includes(s)?'stamped fresh':book.stamps[i]?'stamped':''} title={s.goal}>
            <Icon size={22} strokeWidth={2}/><span>{s.title}</span>
          </div>;
        })}
      </div>
      <p className="next-stamp">{next ? next.goal : 'Все марки собраны · Доставок '+book.runs}</p>
    </>}
  </>;
}
