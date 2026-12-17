import type { Order } from '../order';
import { calmFlow } from './mechanisms';

export function hintFor(o:Order) {
  const c=o.crossing!;
  const tryingLogs=c.powered || c.pulseTarget==='winch' || c.hook==='winch';
  if(tryingLogs && !c.supported) {
    if(!c.powered)return 'На лебёдке такой же разъём, как на генераторе.';
    return c.hook==='winch'
      ? 'Привод гудит. Держи натяжение, пока брёвна не лягут в пазы.'
      : 'Привод гудит, но барабан ждёт натянутого троса.';
  }
  if(o.ice)return c.strength<1
    ? 'Лёд ещё молодой. Дай ему набрать прочность до выезда.'
    : 'Лёд крепкий. Светлая кромка ведёт через реку.';
  if(c.flow>calmFlow) {
    if(c.hints===0)return 'Колесо шумит сильнее, когда вода пенится.';
    if(!c.fox && !c.latched)return 'На рычаге остались следы лисьих лап.';
    if(!c.latched)return 'Рычаг пружинит вверх. Натяни его и дай Искре добежать.';
    return 'Дождись, пока пена уляжется, прежде чем тратить искру на воду.';
  }
  if(!c.supported)return 'Поток притих. Теперь искра в воде может держаться.';
  return 'Брёвна ждут. На боковой тропе снег укатан до блеска.';
}

