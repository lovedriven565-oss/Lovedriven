import { clamp, STEP } from '../course';
import type { Order } from '../order';
import type { Effect } from '../race';
import { returnToBank, saveBank } from './checkpoint';
import { breakingTime, calmFlow, type Crossing, type MillInput, type MillTarget } from './mechanisms';
import { COST, iceDuration, iceWidth, mill, routes } from './profile';
import { crossing, crossingSurface, frozenLine, grade, rampLane, timberGap, timberLane } from './surface';

type Play = (id:Effect)=>void;
export const passages=['ice','logs','jump'] as const;
export const stopped=(o:Order)=>!!o.crossing?.brake && !o.race.speed && !o.fall
  && o.race.z>=crossing.bank && o.race.z<mill.start;

export function reachableHook(o:Order,hook:unknown):hook is MillTarget {
  if(!o.crossing || o.fall || o.race.phase!=='run')return false;
  if(hook==='lever')return stopped(o) || (o.ice && o.race.z<mill.lip);
  return (hook==='winch'||hook==='water') && stopped(o);
}

function note(o:Order,message:string,seconds=1.6){
  o.message=message;
  o.until=o.race.time+seconds;
}

function crack(o:Order,effect:Play) {
  const c=o.crossing!;
  c.crackedAt=o.race.time;
  c.strength=0;
  c.failures++;
  o.ice=false;
  effect('warning');
  note(o,'Лёд треснул');
}

function pulse(o:Order,at:MillTarget,effect:Play) {
  const c=o.crossing!, now=o.race.time;
  if(now-c.pulseAt<.6 || (at==='winch' && c.powered) ||
     (at==='water' && (o.ice || now-c.crackedAt<breakingTime)))return;
  if(o.energy<COST){
    note(o,'Генератор пуст');
    return;
  }
  c.pulseTarget=at;
  c.pulseAt=now;
  o.energy-=COST;
  if(at==='water'){
    o.transitions.ice=o.frame;
    o.iceTime=now;
    effect('boost');
    if(c.flow>calmFlow)crack(o,effect);
    else o.ice=true;
  } else if(at==='winch') {
    c.powered=true;
    effect('boost');
    note(o,'Загудел привод');
  } else {
    c.failures++;
    effect('miss');
    note(o,'Искры ушли в металл');
  }
}

function hintFor(o:Order) {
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

function current(c:Crossing) {
  c.flow+=STEP*(1-c.gate*.93-c.flow)*2.65;
  c.wheel-=.76*STEP*c.flow;
}

// Called exactly once per fixed step, including while parked. No frame
// timer, mesh transform or HUD selection can open a path by itself.
export function stepMechanisms(o:Order,input:MillInput,effect:Play) {
  const c=o.crossing!, r=o.race;
  const {command,hook}=input;
  if(r.z>=crossing.approach && r.z<mill.start) {
    if(command==='stop')c.brake=true;
    if(command==='go'){
      c.brake=false;
      o.until=0;
    }
  }
  const parked=stopped(o);
  if(parked){
    if(command==='hint' && c.failures>=2) {
      note(o,hintFor(o),4.5);
      c.hints++;
    }
    if(command==='fox'){
      c.fox=!c.fox;
      c.latched=false;
      effect('spark');
      note(o,c.fox?'Искра бежит к рычагу':'Искра возвращается');
    }
    if(command==='water'||command==='winch'||command==='lever')pulse(o,command,effect);
  }
  if(parked && input.winding && o.energy<COST) {
    c.crank=Math.min(1,c.crank+STEP/1.5);
    if(c.crank===1) {
      c.crank=0;
      o.energy+=COST;
      o.chargedAt=r.time;
      effect('carve');
    }
  } else c.crank=0;

  const latched=reachableHook(o,hook)?hook:null;
  if(c.hook!==latched) {
    c.hook=latched;
    c.tension=0;
    if(latched)effect('gate');
    if(latched==='water')note(o,'Крюк скользит по воде');
    if(latched==='winch' && !c.powered)note(o,'Барабан не крутится');
  }
  c.tension=latched && latched!=='water'?Math.min(1,c.tension+STEP*2.7):0;
  c.foxTravel=clamp(c.foxTravel+(c.fox?1:-1)*STEP*1.15,0,1);
  if(!c.latched && c.foxTravel===1 && c.fox && c.gate>=.72) {
    c.latched=true;
    effect('chain');
    note(o,'Искра держит рычаг');
  }
  const pull=c.latched?1:c.hook==='lever'?c.tension:0;
  // A loaded catch slips slowly near the top. One thumb can drop the
  // line and call the fox before the lever springs all the way back.
  c.gate=clamp(c.gate+STEP*(pull>0?pull*.83:c.gate>.72?-.15:-.63),0,1);
  current(c);
  if(o.ice) {
    if(c.flow>.42)crack(o,effect);
    else c.strength=clamp((r.time-o.iceTime)/iceDuration,0,1);
  }
  if(c.powered && !c.supported) {
    const drive=c.hook==='winch'?c.tension:0;
    c.winch=clamp(c.winch+STEP*(drive>0?drive*.49:-.19),0,1);
    if(c.winch===1){
      c.supported=true;
      effect('bridge');
      note(o,'Брёвна легли в пазы');
    }
  }
}
function washOut(o:Order,effect:Play,message:string) {
  const c=o.crossing!, r=o.race;
  c.failures++;
  c.hook=null;
  c.tension=0;
  r.air=0;
  r.onIce=false;
  r.millGround='water';
  r.ford=true;
  o.fall=STEP;
  note(o,message);
  effect('splash');
}

export function driftToBank(o:Order) {
  const c=o.crossing!, r=o.race;
  o.fall+=STEP;
  r.time+=STEP;
  current(c);
  r.fallDepth=Math.min(.46,3.8*o.fall**2);
  r.speed*=1-STEP*3;
  r.x=Math.max(-10.5,r.x-STEP*(3+6*c.flow));
  r.z=Math.min(mill.lip-1,r.z+r.speed*STEP);
  if(o.fall>=1.35)returnToBank(o);
}

function launch(o:Order,effect:Play) {
  const c=o.crossing!, r=o.race;
  const p=routes[o.variant];
  const lipY=crossingSurface(p,mill.start,r.x,'snow');
  const height=lipY-grade(p,mill.start);
  const up=.31*r.speed;
  const duration=(up+Math.sqrt(up*up+40*height))/20;
  r.lip=mill.start;
  r.launchY=lipY;
  r.jumpLength=Math.max(.01,r.speed*duration);
  r.air=STEP;
  r.millGround='flight';
  r.vx=clamp(r.vx,-9,12)+3.6;
  c.passage='jump';
  effect('jump');
}

export function stepPassage(o:Order,before:number,effect:Play) {
  const r=o.race,c=o.crossing!;
  if(before<crossing.bank && r.z>=crossing.bank)saveBank(o);
  if(r.z<mill.start)return;
  if(before<mill.start){
    c.brake=false;
    if(rampLane(r.x))launch(o,effect);
    else if(timberLane(r.x))c.passage='logs';
    else if(o.ice && c.strength>=.98 && Math.abs(r.x-frozenLine(r.z))<=iceWidth)c.passage='ice';
    else return washOut(o,effect,'Течение подхватило сани');
  }
  if(r.millGround==='flight') {
    r.air+=STEP;
    if(r.z>=r.lip+r.jumpLength && r.lip+r.jumpLength<mill.lip)
      return washOut(o,effect,'Не хватило разгона');
    if(before<mill.lip && r.z>=mill.lip && Math.abs(r.x-crossing.landingX)>crossing.landingHalf)
      return washOut(o,effect,'Мимо уступа');
    if(r.z>=r.lip+r.jumpLength) {
      r.air=0;
      r.millGround='snow';
      effect('land');
    }
  } else if(r.z<mill.lip) {
    if(c.passage==='ice' && o.ice && c.strength>=.98 && Math.abs(r.x-frozenLine(r.z))<=iceWidth) {
      r.millGround='ice';
      r.onIce=true;
    } else if(c.passage==='logs' && timberLane(r.x) && (c.supported || !timberGap(r.z))) {
      r.millGround='logs';
    } else return washOut(o,effect,'Полозья ушли под воду');
  } else {
    r.onIce=false;
    r.millGround='snow';
  }
  if(before<mill.lip && r.z>=mill.lip) {
    effect('bell');
    note(o,'Другой берег!');
  }
  if(r.phase==='arrival' && c.passage) {
    c.discoveries|=1<<passages.indexOf(c.passage);
    c.hook=null;
    c.tension=0;
  }
}
