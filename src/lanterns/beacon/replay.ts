import type { Order } from '../order';
import { passages } from './crossing';
import type { Stop } from './journey';

export type ReplayGoal={
  stop:Stop;
  action:string;
  title:string;
  detail:string;
};

// The receipt should sell one concrete experiment, not list every possible
// mastery checkbox. Earlier decisions win because they reshape the whole run.
export function replayGoal(o:Order):ReplayGoal|null {
  const story=o.journey;
  if(!story?.passage)return null;
  const missing=passages.filter((_,i)=>!(story.discoveries&(1<<i)));
  if(missing.length){
    return {
      stop:'bank', action:'Повторить берег',
      title:'На первом берегу осталась развилка',
      detail:(missing.length===1?'Ещё есть один ненайденный способ переправы.':'Ещё есть два ненайденных способа переправы.')+' Потренируй другое решение с берега, затем сохрани его полным заходом.',
    };
  }
  if(story.mirror.phase!=='tunnel'){
    return {
      stop:'grotto', action:'Повторить грот',
      title:'У водопада остался скрытый ход',
      detail:'Блик у водопада не был случайным. На повторе можно понять, куда он ведёт.',
    };
  }
  if(story.snow!=='sprint'){
    return {
      stop:'wave', action:'Повторить лавину',
      title:'Лавину можно не только пережить',
      detail:'Укрытие и щит надёжны, но чистый разгон к гребню позволяет обогнать снег.',
    };
  }
  if(o.shortcut){
    return {
      stop:'yard', action:'Повторить лесопилку',
      title:'Лесопилка помнит другую дорогу',
      detail:story.crane.powered
        ?'Магнит стоил 30 заряда. Можно попробовать поставить связку вручную и сберечь искры.'
        :'Мост уже построен. Лесная дорога длиннее, но спокойнее и не требует точного сброса.',
    };
  }
  return {
    stop:'yard', action:'Повторить лесопилку',
    title:'Лесная дорога — не единственный выход',
    detail:'Кран может поднять настил на эстакаду. Это рискованнее, зато открывает верхнюю линию.',
  };
}
