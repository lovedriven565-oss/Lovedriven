import { checkpoint, recover, type Snapshot } from './beacon/checkpoint';
import { circumference, loopStart } from './beacon/loop';
import { clamp, STEP } from './course';
import { newRace, tick, type Effect } from './race';
import { COST, iceLine, mill, routes, type Variant } from './beacon/profile';
import { activeHazard, hazardHint, newHazards, stepHazards } from './beacon/hazards';
import { newSignals, nextSignal, signalHint, stepSignals } from './beacon/signals';
import { tension } from './beacon/tether';
import { newRide, suspend } from './beacon/ride';
import { driftToBank, stepMechanisms, stepPassage } from './beacon/crossing';
import { newCrossing, type MillInput } from './beacon/mechanisms';
import { crossing } from './beacon/surface';
import { canGrip, approachYard, workCrane } from './beacon/crane';
import { snowCue, snowStart } from './beacon/wave';
import { approachReflector, exit, guideToGallery, nearReflector, turnMirror } from './beacon/reflector';
import { approachSocket, homecoming, wind } from './beacon/dynamo';
import { canyonCue, ringInReach, takeOff, workRing } from './beacon/swing';
import { leaveMill, newJourney, type Adventure, type JourneyInput, type Stops } from './beacon/journey';

export function newOrder(variant:Variant='standard',deliveries=0,adventure:Adventure=false) {
  const race = newRace(false,false,false);
  race.variant = variant;
  const journey=adventure==='journey' ? newJourney() : null;
  const hazards=newHazards();
  // Keep the mill approach identical to the stand-alone crossing.
  if(journey) hazards.next=routes[variant].hazards.findIndex(h=>h.z>crossing.finish);
  race.end = adventure===true ? crossing.finish : routes[variant].end;
  if(adventure)race.millGround='snow';
  return {
    journey, practice:false, stops:journey ? {} as Stops : null,
    crossing:adventure?newCrossing():null,
    race, variant, ride:newRide(), energy: 0, energyDelta:0, energyAt:-10, integrity: 100,
    ice: false, iceTime: 0, mill: false, arch: false, loop: false, lit: false,
    rope: false, swung: false, paid: new Set<number>(), frame: 0,
    message: '', until: 0, chargedAt: -10, landedAt: -10, brokeAt: -10, rangAt: -10,
    attempt:0, fall:0, saved:null as Snapshot|null,
    hazards, signals:newSignals(variant==='long'?deliveries:0), repaired:false, refuge:null as Snapshot|null,
    transitions:{ice:-1,mill:-1,arch:-1,beacon:-1},
    iceJump: false, shortcut: false, damageAt: -10,
  };
}
export type Order = ReturnType<typeof newOrder>;

export function target(o: Order) {
  if (o.crossing || o.fall || o.lit || o.integrity<=0 || o.race.phase!=='run') return null;
  const crane=o.journey?.crane;
  if(o.journey?.dynamo.phase==='parked')return 'contact';
  if(crane?.route==='parked')return canGrip(crane)?'hoist':null;
  const { z, speed, air, lip, x } = o.race;
  const p=routes[o.variant];
  const { pine, yard, fork } = p;
  if(nearReflector(o,p))return 'mirror';
  if (!o.hazards.protected && o.energy>=COST && activeHazard(o,p)) return 'shield';
  const near = (point: number,seconds=2) => z < point && point - z <= speed * seconds;
  const reachable = (goal:number, distance:number) =>
    Math.abs(goal-x) < 3 + 16 * Math.max(0,distance/Math.max(1,speed)-.17);
  if (!o.ice && near(mill.lip,2.55) && z >= mill.start-69 && mill.lip-z > Math.max(46,speed*.87)
    && reachable(iceLine(mill.lip-24),mill.lip-24-z)) return 'ice';
  if (near(pine) && reachable(9,pine-z)) return 'pine';
  if (!o.journey && !o.mill && near(yard.split,2.2) && reachable(-4,yard.split-z) && z < yard.split-6) return 'mill';
  if (o.journey ? ringInReach(o,p) && (o.rope || (near(fork.lip,2.4) && reachable(-6.5,fork.lip-z)))
                : near(fork.lip) && reachable(-6.5,fork.lip-z)) return 'ring';
  if (air && lip === fork.lip && o.swung && !o.arch && z < fork.decision && x <= -2) return 'arch';
  return null;
}

function tell(o: Order, text: string, duration=1.5) {
  o.message = text;
  o.until = o.race.time + duration;
}

export function advance(o: Order, steer: number, held: boolean,
  pressed: ReturnType<typeof target>, effect: (id: Effect) => void, attempt=o.attempt, tools:MillInput & JourneyInput={}) {
  if (attempt!==o.attempt) return;
  const r = o.race;
  const p = routes[o.variant];
  if (r.phase !== 'run') {
    if(r.phase==='arrival'){
      suspend(o.ride,r,p,false,false);
      if(o.journey)return homecoming(o,effect);
    }
    return tick(r,0,effect);
  }
  o.frame++;
  if(o.crossing && o.fall)return driftToBank(o);
  const buried=o.journey?.snow==='buried';
  if (o.integrity===0 && !buried) {
    r.time+=STEP;
    if (r.time-o.damageAt>=.82) r.phase='result';
    return;
  }
  if (o.fall && o.saved) {
    r.time+=STEP;
    o.fall+=STEP;
    r.fallDepth=Math.min(buried?1.4:19,12*o.fall**2);
    if(o.fall>=(buried?1.14:2.15)) {
      recover(o,o.saved);
      tell(o,buried?'Справа есть навес':'Ещё попытка · держи трос');
    }
    return;
  }
  const chargeBefore=o.energy;
  if(o.crossing)stepMechanisms(o,tools,effect);
  const t = target(o);
  const crane=o.journey?.crane;
  if(o.journey?.mirror.phase==='align') {
    r.time+=STEP;
    turnMirror(o,steer,tools.way,effect);
    suspend(o.ride,r,p,false,false);
  } else if(o.journey?.dynamo.phase==='parked'){
    r.time+=STEP;
    wind(o,pressed==='contact',held,!!tools.released,effect);
    suspend(o.ride,r,p,false,false);
  } else if(crane?.route==='parked'){
    r.time+=STEP;
    workCrane(o,tools.yard,pressed==='hoist',held,!!tools.released,effect);
    suspend(o.ride,r,p,false,false);
  } else {
    stepDescent(o,steer,held,pressed,t,effect,!!tools.released);
  }
  if(o.energy!==chargeBefore){
    o.energyDelta=o.energy-chargeBefore;
    o.energyAt=r.time;
  }
}

function stepDescent(o:Order,steer:number,held:boolean,pressed:ReturnType<typeof target>,
                     t:ReturnType<typeof target>,effect:(id:Effect)=>void,released:boolean) {
  const r=o.race,p=routes[o.variant];
  if (pressed && pressed === t && t!=='hoist' && t!=='contact') {
    if (t === 'pine' || t === 'ring') {
      if (held && !o.rope) effect('gate');
      o.rope=held;
    }
    else if(t==='mirror') {
      o.journey!.mirror.phase='reeling';
      effect('gate');
    }
    else if (t==='shield') {
      o.energy-=COST;
      o.hazards.protected=true;
      o.hazards.shieldAt=r.time;
      effect('boost');
    }
    else if (o.energy >= COST) {
      o.energy -= COST;
      o[t] = true;
      o.transitions[t]=o.frame;
      if (t === 'ice') o.iceTime = r.time;
      else o.brokeAt = r.time;
      effect('boost');
      tell(o, t === 'ice' ? 'Ручей замерзает!' : t === 'mill' ? 'Завал разбит' : 'Арка открыта!');
    }
  }
  if(o.journey)workRing(o,p,held,released,effect);
  if (!held || (t !== 'pine' && t !== 'ring')) o.rope = false;
  if (o.rope && (t==='pine' || t==='ring')) steer=tension(r,p,t,steer);
  // A single finger can release the steering gesture to tap. Follow the
  // requested curve only while idle. Countersteering always wins.
  if (!o.crossing && !steer && o.ice && r.z < mill.lip) steer=clamp((iceLine(r.z+10)-r.x)*.43,-1,1);
  if (!steer && r.z < p.yard.split) {
    if(o.mill)steer=clamp((-5-r.x)*.43,-1,1);
    else if(o.journey?.crane.route==='forest')steer=clamp((5-r.x)*.43,-1,1);
  }
  if(o.journey)steer=guideToGallery(o,p,steer);
  const before = r.z;
  const oldX=r.x;
  const loopDistance=r.detour;
  const bank = p.bank(before);
  const won = r.banksWon;
  const wasAir = r.air;
  tick(r, steer, effect, o);
  if(o.journey) {
    approachYard(o,p,effect);
    approachReflector(o,p);
    approachSocket(o);
    if(before<89 && r.z>=89)effect('bell');
  }
  if (bank?.reward && r.banksWon > won && !o.paid.has(bank.start)) {
    o.paid.add(bank.start);
    const gain = Math.min(100-o.energy,bank.reward);
    o.energy += gain;
    o.chargedAt=r.time;
    tell(o, 'Чистая дуга · +' + gain,1);
  }
  if(o.crossing) {
    stepPassage(o,before,effect);
    leaveMill(o);
  } else stepDelivery(o,before,oldX,loopDistance,steer,effect);
  if (wasAir && !r.air && !o.fall) o.landedAt=r.time;
  suspend(o.ride,r,p,!!wasAir && !r.air && !o.fall,o.damageAt===r.time);
}

function stepDelivery(o:Order,before:number,oldX:number,loopDistance:number,steer:number,effect:(id:Effect)=>void) {
  const r=o.race,p=routes[o.variant];
  const crossed = (z: number) => before < z && r.z >= z;
  if (o.stops && crossed(p.bends[1].end)) o.stops.yard=checkpoint(o);
  if (crossed(p.fork.lip-154)) {
    o.saved=checkpoint(o);
    if(o.stops)o.stops.canyon=o.saved;
  }
  if(o.stops && crossed(p.fork.merge-196))o.stops.grotto=checkpoint(o);
  if(crossed(p.fork.merge))o.refuge=checkpoint(o);
  if(o.journey?.mirror.phase==='tunnel' && crossed(exit(p))){
    r.boost=1.1;
    tell(o,'Ледяной ход · чисто!');
    effect('bridge');
  }
  if(o.stops && crossed(snowStart(p)))o.stops.wave=checkpoint(o);
  if(o.journey && r.z>=snowStart(p) && r.z<p.at(2990))o.journey.snowTime+=STEP;
  stepHazards(o,p,before,oldX,effect);
  if(o.journey?.snow==='buried' && o.stops?.wave){
    o.saved=o.stops.wave;
    o.fall=STEP;
    r.speed=0;
    return;
  }
  stepSignals(o,p,before,oldX,effect);
  if (crossed(p.pine)) o.rope = false;
  if (crossed(mill.start) && r.ford) effect('splash');
  if (crossed(p.quay.bell)) {
    o.rangAt=r.time;
    effect('bell');
  }
  if (crossed(mill.lip)) {
    o.iceJump=!!r.air;
    if (r.air) tell(o,'Прыжок со льда!');
    else {
      r.skid = .9;
      tell(o, 'Через брод');
    }
  }
  if (crossed(p.yard.split)) {
    o.shortcut=r.upper;
    if (r.upper) {
      r.boost = 2;
      tell(o, 'По эстакаде');
    } else {
      const hit = !o.journey && !o.mill && oldX<-.45;
      r.skid = hit ? 1.8 : .7;
      if (hit) {
        o.integrity -= 15;
        r.speed=Math.max(22,r.speed-12);
        effect('miss');
        o.damageAt = r.time;
      }
      tell(o,hit ? 'Удар · груз −15%' : 'Лесная дорога');
    }
  }
  if(o.journey)takeOff(o,p);
  else if (crossed(p.fork.lip)) {
    o.swung = o.rope && !!r.air;
    o.rope = false;
  }
  if (crossed(p.fork.decision)) tell(o,r.high?'На мосту!':'Нижняя полка');
  // A missed hook normally lands on the lower shelf. Only a deliberate
  // hard turn out over the open ravine carries the sled beyond its edge.
  if (r.air && r.lip===p.fork.lip && !r.high && r.z>=p.fork.decision &&
      r.x < -8.8 && steer<-.7 && o.saved) {
    o.fall=STEP;
    effect('miss');
  }
  if (!o.loop && o.energy<COST && crossed(loopStart(p))) {
    o.loop=true;
    r.detour=Math.max(STEP*.001,r.z-loopStart(p));
    r.z=loopStart(p);
    tell(o,'Петля подзарядки');
  }
  if (loopDistance<circumference*.5 && r.detour>=circumference*.5) {
    o.energy+=COST;
    o.chargedAt=r.time;
    effect('carve');
  }
  if (crossed(r.end) && !o.lit && o.energy>=COST) {
    o.energy-=COST;
    o.transitions.beacon=o.frame;
    o.lit=true;
  }
}

export function cue(o: Order) {
  const r = o.race;
  if(o.journey && r.time>=3.1 && r.time<6.2)return 'Слышишь гудок? Корабль ждёт света';
  if(o.journey && r.time>=6.5 && r.time<9.3)return 'Оставь 30 на запуск маяка';
  if(o.crossing)return o.until>r.time?o.message:'';
  const p = routes[o.variant];
  if(o.journey?.mirror.phase==='align')return '';
  if(o.journey?.mirror.phase==='reeling')return 'Трос зацепился';
  if(o.journey?.mirror.phase==='tunnel' && r.z<exit(p))return 'Под ледяным сводом';
  if(o.journey?.dynamo.phase==='parked')return '';
  if(o.journey?.dynamo.phase==='connected')return o.lit?'':'Есть контакт!';
  const z = r.z;
  const charged = o.energy>=COST;
  if(o.journey){
    const snow=snowCue(o,p);
    if(snow)return snow;
  }
  if (o.integrity===0) return 'Генератор разбит';
  if (o.fall) return 'Возвращаемся к кольцу…';
  const h=activeHazard(o,p);
  if(h) return o.hazards.protected?'Щит включён':hazardHint(h);
  if(r.time-o.hazards.lastAt<.85){
    if(o.hazards.last==='hit') return 'Удар · груз −'+p.hazards[o.hazards.next-1].damage+'%';
    if(o.hazards.last==='shield') return 'Щит принял удар';
    return o.hazards.chain>1?'Без касаний ×'+o.hazards.chain:'Чистый проход';
  }
  const signal=nextSignal(o,p);
  if(signal)return signalHint(signal);
  if (r.detour) return charged ? 'Есть искра! К маяку' : 'Петля · подбери искру';
  if(o.journey){
    const message=canyonCue(o,p);
    if(message)return message;
  }
  if (!o.rope && r.releaseWindow && p.bank(z)?.reward) return 'Отпусти палец!';
  if (o.rope) return 'Держи трос до выхода';
  if(o.journey && z>=p.bends[1].end && z<p.yard.split)return '';
  const t = target(o);
  if (t==='mirror') return 'Блик у водопада…';
  if (t === 'pine') return 'Зажми трос у сосны';
  if (t === 'ice') return charged ? '← Лёд за 30  ·  Брод →' : 'Нет искры · брод справа →';
  if (t === 'mill') return charged ? '← Объезд  ·  Эстакада за 30 →' : 'Объезд слева ←';
  if(o.journey && t==='ring')return charged?'Кольцо · мост за 30 →':'Кольцо · дальний прыжок';
  if(o.journey && t==='arch')return 'Открой арку или лети на полку';
  if (t === 'ring') return 'Зажми трос · мост справа';
  if (t === 'arch') return charged ? 'Отпусти трос · нажми «Арка»' : 'На нижнюю полку ←';
  if (o.ice && z < mill.lip) {
    if (r.onIce) return 'Держи кромку';
    if (z>mill.lip-24) return 'Через брод';
    if (r.time-o.iceTime<.55) return 'Ручей замерзает!';
    return 'На лёд влево ←';
  }
  if (!o.ice && z>=mill.start-69 && z<mill.lip) return 'Через брод →';
  if (o.mill && z < p.yard.split) return 'В проём вправо →';
  if (o.until > r.time) return o.message;
  if (r.bankReady && p.bank(z)?.reward) return 'Держи дугу…';
  const bank = p.bank(z) ?? p.bank(z+85);
  if (bank?.reward && !o.paid.has(bank.start))
    return bank.side > 0 ? 'На левый борт ←' : 'На правый борт →';
  if (z<170) return 'Веди пальцем влево и вправо';
  if (z<350) return 'Держись золотого следа';
  if (o.lit) return '';
  if (z>p.at(2190) && z<=p.fork.merge) return 'В гроте держись синего света';
  if (z>p.at(2700) && z<p.at(2770)) return 'Впереди снежная волна';
  if (p.signals.length && z>p.quay.crest && z<p.quay.pier)
    return 'Огни гавани · '+o.signals.correct+'/'+p.signals.length;
  if (z>p.bends[4].end) return charged ? 'К маяку!' : 'Подзарядка у маяка';
  return '';
}
