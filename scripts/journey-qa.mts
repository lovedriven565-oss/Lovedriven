import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { OrderSession } from '../src/lanterns/beacon/session';
import { passages, stopped as atBank } from '../src/lanterns/beacon/crossing';
import { crossing } from '../src/lanterns/beacon/surface';
import { COST, routes } from '../src/lanterns/beacon/profile';
import { target, type Order } from '../src/lanterns/order';
import { fits, landingX, stopLine } from '../src/lanterns/beacon/crane';
import { aligned as contactAligned, cableLength, shipAnswer } from '../src/lanterns/beacon/dynamo';
import { alignedPair, exit as galleryExit, receiver, sideBit } from '../src/lanterns/beacon/reflector';
import { snowStart } from '../src/lanterns/beacon/wave';
import { clamp } from '../src/lanterns/course';
import { millDriver } from '../tests/millDriver';
import { journeyQaDriver, stepQa } from '../tests/journeyQaDriver';

const quiet=(...args:any[])=>{};
const idle=()=>({held:false,pressed:null as ReturnType<typeof target>});
const course=routes.standard;
const rows:any[]=[];
let clock=10_000;

type Input=Parameters<OrderSession['step']>[1];
function record(area:string,input:string,expected:string,actual:string,pass=true,details:Record<string,unknown>={}) {
  rows.push({area,input,expected,actual,result:pass?'pass':'fail',...details});
  assert.ok(pass,area+' · '+input+' · expected '+expected+', got '+actual+' '+JSON.stringify(details));
}
function step(session:OrderSession,steer=0,input:Input=idle(),effect=quiet) {
  session.step(steer,input??idle(),effect);
}
function until(session:OrderSession,condition:()=>boolean,produce:(o:Order,frame:number)=>{steer?:number;input?:Input}=()=>({}),limit=5000,label='condition') {
  const o=session.current;
  for(let frame=0;frame<limit && !condition();frame++) {
    const next=produce(o,frame);
    step(session,next.steer??0,next.input??idle());
  }
  assert.ok(condition(),label+' timed out '+JSON.stringify({z:o.race.z,time:o.race.time,energy:o.energy,target:target(o),journey:o.journey}));
}
function fresh() {
  const session=new OrderSession('standard','journey');
  session.start(0,clock+=100);
  return session;
}
function driveInput(upper:boolean,secret=false) {
  const drive=journeyQaDriver(upper,secret);
  return (o:Order)=>{
    const qa=drive(o);
    return {steer:qa.steer,input:{held:qa.held,pressed:qa.pressed,...qa.tools} as Input};
  };
}

function zeroLogsInput() {
  let parkedAt=-1;
  return (o:Order)=>{
    const r=o.race,tools:any={};
    let aim=0;
    if(r.z>=crossing.bank){
      if(parkedAt<0)tools.command='stop';
      if(atBank(o)){
        if(parkedAt<0)parkedAt=o.frame;
        const frame=o.frame-parkedAt;
        if(frame<182)tools.winding=true;
        if(frame===195)tools.command='winch';
        if(frame>=245 && frame<555)tools.hook='winch';
        if(frame===575)tools.command='go';
      } else if(parkedAt>=0)aim=crossing.timberX;
    }
    return {steer:clamp((aim-r.x)*.39,-1,1),action:{held:false,pressed:null,...tools}};
  };
}

function crossRiver(session:OrderSession,line:(typeof passages)[number]) {
  const o=session.current,drive=millDriver(line),attempt=o.attempt;
  for(let n=0;o.crossing && n<7000;n++) {
    const crossingInput=drive(o);
    step(session,crossingInput.steer,crossingInput.action);
  }
  assert.equal(o.crossing,null);
  return {attempt,z:o.race.z,energy:o.energy,passage:o.journey!.passage};
}
function reachYard(line:(typeof passages)[number]='jump') {
  const session=fresh();
  crossRiver(session,line);
  // Deliberately do not carve the optional paid bend: this isolates the yard
  // test from bonus routing and keeps the starting charge deterministic.
  until(session,()=>session.current.journey!.crane.route==='parked',()=>({}),5000,'yard parking');
  return session;
}
function holdHoist(session:OrderSession,frames=1) {
  for(let i=0;i<frames;i++)step(session,0,{held:true,pressed:i===0?'hoist':null});
}
function releaseHoist(session:OrderSession,cancel=false) {
  step(session,0,{held:false,pressed:null,released:!cancel});
}
function waitPlaced(session:OrderSession,label:string) {
  until(session,()=>session.current.journey!.crane.load==='placed',()=>({}),240,label+' placement');
}
function reachMirror() {
  const session=fresh(),produce=driveInput(false);
  until(session,()=>target(session.current)==='mirror',produce,18000,'mirror target');
  step(session,0,{held:false,pressed:'mirror'});
  until(session,()=>session.current.journey!.mirror.phase==='align',()=>({}),2400,'mirror stop');
  return session;
}
function steerMirror(session:OrderSession,x:number) {
  const mirror=session.current.journey!.mirror,bit=sideBit(x);
  for(let n=0;n<900 && !(mirror.lit&bit);n++) {
    const error=x-mirror.aim;
    const steer=clamp(error*.16,-.24,.24);
    step(session,steer,idle());
  }
  assert.ok(mirror.lit&bit,'mirror crystal not lit '+JSON.stringify(mirror));
}
function reachWave() {
  const session=fresh(),produce=driveInput(true);
  until(session,()=>!!session.current.stops!.wave,produce,18000,'avalanche checkpoint');
  assert.ok(session.retryStop('wave',clock+=100));
  return session;
}
function rideAvalanche(session:OrderSession,direction:number,shield=false) {
  const o=session.current,r=o.race,startAttempt=o.attempt;
  let pressed=false;
  until(session,()=>o.journey!.snow!=='approach' || !!o.fall,(order)=>{
    const useShield=shield && !pressed && target(order)==='shield';
    if(useShield)pressed=true;
    let steer=direction;
    if(direction>0)steer=order.race.z>2870?clamp((1.5-order.race.x)*.39,-1,1):clamp((course.line(order.race.z+9)-order.race.x)*.39,-1,1);
    if(direction<0)steer=order.race.z>2870?clamp((-5-order.race.x)*.39,-1,1):clamp((course.line(order.race.z+9)-order.race.x)*.39,-1,1);
    return {steer,input:{held:useShield,pressed:useShield?'shield':null}};
  },1800,'avalanche outcome');
  return {snow:o.journey!.snow,z:r.z,energy:o.energy,integrity:o.integrity,attempt:o.attempt,startAttempt,fall:o.fall};
}
function reachContact(upper=true) {
  const session=fresh(),produce=driveInput(upper);
  until(session,()=>target(session.current)==='contact',produce,22000,'beacon contact');
  return session;
}

// 1. Each mill solution must become a continuous journey, not a report or reset.
for(const line of passages) {
  const session=fresh(),o=session.current;
  const before=o.attempt;
  const result=crossRiver(session,line);
  const continuous=o.race.phase==='run' && !o.fall && !o.race.air && o.race.millGround===null &&
    o.race.z>=crossing.finish && o.race.z<1000 && !!o.stops!.pine;
  record('переправа → путешествие',line,'продолжение без отчёта/сброса; passage и заряд сохранены',
    `z=${result.z.toFixed(2)}, passage=${result.passage}, заряд=${result.energy}, crossingEnergy=${o.journey!.crossingEnergy}`,
    continuous && result.passage===line && result.energy===(line==='jump'?60:30) &&
      o.journey!.crossingEnergy===result.energy && o.attempt===before,
    {z:Number(result.z.toFixed(2)),energy:result.energy});
}

// 2. Crane input edges: cancellation and pause cannot drop the load.
{
  const session=reachYard('jump'),o=session.current,crane=o.journey!.crane;
  holdHoist(session,24);
  assert.ok(crane.tension>0 && crane.tension<1);
  releaseHoist(session,true);
  record('лесопилка','отмена касания троса до полного натяжения','связка остаётся на крюке, падения нет',
    `load=${crane.load}, tension=${crane.tension}`,crane.load==='swing' && crane.tension===0,{z:o.race.z});
  holdHoist(session,24);
  assert.ok(session.pause(clock+=100));
  const beforePause=structuredClone(crane);
  for(let i=0;i<80;i++)step(session);
  const frozen=JSON.stringify(crane)===JSON.stringify(beforePause);
  assert.ok(session.resume());
  record('лесопилка','пауза во время удержания','состояние заморожено; после resume старый жест не продолжается',
    `frozen=${frozen}, после resume tension=${crane.tension}`,frozen && crane.tension===0 && crane.load==='swing',{z:o.race.z});

  holdHoist(session,10);
  until(session,()=>crane.tension===1 && fits(landingX(crane)),()=>({input:{held:true,pressed:null}}),220,'manual fitting');
  releaseHoist(session);
  waitPlaced(session,'manual');
  record('лесопилка','ручной сброс в окно опор','брёвна ложатся без магнита и без дополнительной платы',
    `load=${crane.load}, заряд=${o.energy}`,crane.load==='placed' && o.energy===60,{z:o.race.z,energy:o.energy});
  step(session,0,{...idle(),yard:'deck'});
  until(session,()=>o.race.z>course.yard.gate,()=>({}),700,'deck exit');
  record('лесопилка','выезд на эстакаду после настила','верхний путь открыт, повторной платы нет',
    `shortcut=${o.shortcut}, заряд=${o.energy}`,o.shortcut===true && o.energy===60,{z:o.race.z,energy:o.energy});
}

// 3. Magnet costs exactly 30 once; a free lower bypass remains available at zero.
{
  const session=reachYard('logs'),o=session.current,crane=o.journey!.crane;
  assert.ok(o.energy===30);
  step(session,0,{...idle(),yard:'magnet'});
  const afterOne=o.energy;
  step(session,0,{...idle(),yard:'magnet'});
  record('лесопилка','два подряд нажатия «Магнит»','списывается ровно 30 один раз',
    `заряд после первого=${afterOne}, после второго=${o.energy}`,(afterOne as number)===0 && (o.energy as number)===0,{z:o.race.z,energy:o.energy});
  until(session,()=>crane.load==='locked',()=>({}),300,'magnet lock');
  holdHoist(session,45);
  until(session,()=>crane.tension===1,()=>({input:{held:true,pressed:null}}),80,'magnet tension');
  releaseHoist(session);
  waitPlaced(session,'magnet');
  record('лесопилка','магнит за 30 → отпускание связки','связка зафиксирована и уложена на опоры',
    `powered=${crane.powered}, load=${crane.load}, заряд=${o.energy}`,crane.powered && crane.load==='placed' && (o.energy as number)===0,{z:o.race.z,energy:o.energy});

  // A genuinely empty run is possible without test-state writes: skip the
  // paid first bend, wind the manual crank once, spend those 30 on the winch
  // and arrive at the far bank with zero.
  const zero=fresh(),zeroOrder=zero.current,zeroInput=zeroLogsInput();
  for(let n=0;zeroOrder.crossing && n<8000;n++) {
    const next=zeroInput(zeroOrder);
    step(zero,next.steer,next.action);
  }
  assert.equal(zeroOrder.crossing,null);
  assert.equal(zeroOrder.journey!.passage,'logs');
  assert.ok(zeroOrder.energy===0);
  until(zero,()=>zeroOrder.journey!.crane.route==='parked',()=>({}),5000,'zero yard parking');
  step(zero,0,{...idle(),yard:'forest'});
  until(zero,()=>zeroOrder.race.z>1720,()=>({}),1400,'forest bypass');
  record('лесопилка','нулевой заряд → бесплатный объезд лесом','маршрут проходим без платы и без повреждения',
    `z=${zeroOrder.race.z.toFixed(1)}, shortcut=${zeroOrder.shortcut}, заряд=${zeroOrder.energy}, груз=${zeroOrder.integrity}`,
    zeroOrder.shortcut===false && zeroOrder.energy===0 && zeroOrder.integrity===100,{z:Number(zeroOrder.race.z.toFixed(1)),energy:zeroOrder.energy});

  // Continue that same zero-charge run through the remaining free route.
  const produce=driveInput(false);
  until(zero,()=>zeroOrder.race.phase==='result',produce,18000,'zero-charge full route');
  record('весь маршрут','ноль заряда после лесопилки','доступны полка/дорога/навес; петля даёт последние 30; маяк запускается',
    `lit=${zeroOrder.lit}, loop=${zeroOrder.loop}, заряд=${zeroOrder.energy}, груз=${zeroOrder.integrity}, z=${zeroOrder.race.z.toFixed(1)}`,
    zeroOrder.lit && zeroOrder.loop && zeroOrder.integrity===100 && zeroOrder.race.phase==='result',
    {z:Number(zeroOrder.race.z.toFixed(1)),energy:zeroOrder.energy,loop:zeroOrder.loop});
}

// 4. Reflector is optional on the road; the ice gallery requires both lenses.
{
  const road=reachMirror(),ro=road.current;
  step(road,0,{...idle(),way:'road'});
  const produce=driveInput(false);
  until(road,()=>ro.race.z>=course.fork.merge+4,produce,1200,'reflector road exit');
  record('зеркало/отражатель','выбрать «Дальше» без заряда и без подсветки','обычная дорога остаётся открытой, туннель не активируется',
    `phase=${ro.journey!.mirror.phase}, lit=${ro.journey!.mirror.lit}, заряд=${ro.energy}`,
    ro.journey!.mirror.phase==='road' && ro.integrity===100,{z:Number(ro.race.z.toFixed(1)),energy:ro.energy});

  const session=reachMirror(),o=session.current,mirror=o.journey!.mirror;
  steerMirror(session,receiver.x);
  const beforePause=structuredClone(mirror);
  assert.ok(session.pause(clock+=100));
  for(let i=0;i<100;i++)step(session);
  const frozen=JSON.stringify(mirror)===JSON.stringify(beforePause);
  assert.ok(session.resume());
  record('зеркало/отражатель','пауза во время наведения луча','зеркало заморожено; старый ввод после resume не продолжается',
    `frozen=${frozen}, lit=${mirror.lit}, focus=${mirror.focus.toFixed(2)}`,frozen,{z:o.race.z});
  steerMirror(session,-receiver.x);
  assert.ok(alignedPair(mirror));
  step(session,0,{...idle(),way:'tunnel'});
  const follow=driveInput(false);
  until(session,()=>o.race.z>galleryExit(course),follow,1000,'ice gallery');
  record('зеркало/отражатель','подсветить оба кристалла и выбрать проход','ледяной ход проходим без повреждения и выдаёт чистый выход',
    `phase=${mirror.phase}, lit=${mirror.lit}, z=${o.race.z.toFixed(1)}, груз=${o.integrity}`,
    mirror.phase==='tunnel' && mirror.lit===3 && o.integrity===100,{z:Number(o.race.z.toFixed(1)),energy:o.energy});
}

// 5. Avalanche: four distinct outcomes and honest state restoration after burial.
{
  const session=reachWave(),o=session.current;
  assert.equal(o.journey!.snowTime,0);

  const sprint=rideAvalanche(session,+1);
  record('лавина','ускориться по открытой дуге','исход «обгон» без урона',
    `${sprint.snow}, z=${sprint.z.toFixed(1)}, груз=${sprint.integrity}`,sprint.snow==='sprint' && sprint.integrity===100,
    {z:Number(sprint.z.toFixed(1)),energy:sprint.energy});

  assert.ok(session.retryStop('wave',clock+=100));
  const shelter=rideAvalanche(session,-1);
  record('лавина','уйти под навес','исход «укрытие» без урона и без траты заряда',
    `${shelter.snow}, z=${shelter.z.toFixed(1)}, груз=${shelter.integrity}`,shelter.snow==='shelter' && shelter.integrity===100,
    {z:Number(shelter.z.toFixed(1)),energy:shelter.energy});

  assert.ok(session.retryStop('wave',clock+=100));
  const energyBefore=o.energy;
  const shield=rideAvalanche(session,0,true);
  record('лавина','включить щит перед сходом снега','исход «щит», ровно −30 и без урона',
    `${shield.snow}, заряд ${energyBefore}→${shield.energy}, груз=${shield.integrity}`,
    shield.snow==='shield' && shield.energy===energyBefore-COST && shield.integrity===100,
    {z:Number(shield.z.toFixed(1)),energy:shield.energy});

  assert.ok(session.retryStop('wave',clock+=100));
  const ridgeEnergy=o.energy,startZ=o.race.z,startTime=o.race.time;
  assert.ok(session.pause(clock+=100));
  for(let i=0;i<160;i++)step(session);
  const pausedAge=o.journey!.snowTime;
  assert.ok(session.resume());
  record('лавина','пауза на гребне перед сходом','snowTime не растёт во время паузы',
    `snowTime=${pausedAge}`,pausedAge===0,{z:o.race.z});
  const buried=rideAvalanche(session,0);
  const coveredAt=o.race.time;
  record('лавина','ехать прямо под волну','исход «попадание под снег» и начало короткого возврата',
    `${buried.snow}, z=${buried.z.toFixed(1)}`,buried.snow==='buried' && buried.fall>0,
    {z:Number(buried.z.toFixed(1)),energy:buried.energy});
  until(session,()=>o.attempt>buried.startAttempt,()=>({}),240,'buried recovery');
  const recoverySeconds=o.race.time-coveredAt;
  const reset=o.journey!.snowTime<.03 && recoverySeconds<1.25 && Math.abs(o.race.z-startZ)<1 &&
    o.energy===ridgeEnergy && o.integrity===100;
  record('лавина','автоматический повтор после погребения','честный сброс к гребню: заряд/груз восстановлены, таймер лавины обнулён',
    `за ${recoverySeconds.toFixed(2)}с, z ${startZ.toFixed(1)}→${o.race.z.toFixed(1)}, заряд=${o.energy}, snowTime=${o.journey!.snowTime}`,
    reset,{z:Number(o.race.z.toFixed(1)),energy:o.energy,recoverySeconds:Number(recoverySeconds.toFixed(2))});
  const afterReset=rideAvalanche(session,-1);
  record('лавина','сразу повторить после сброса и выбрать навес','повтор не сохраняет погребение и снова проходим',
    `${afterReset.snow}, груз=${afterReset.integrity}`,afterReset.snow==='shelter' && afterReset.integrity===100,
    {z:Number(afterReset.z.toFixed(1)),energy:afterReset.energy});
}

// 6. Manual beacon launch: misses are free, cancellation/pause do not connect,
// the correct release starts the light once and the ship answers once.
{
  const session=reachContact(true),o=session.current,dynamo=o.journey!.dynamo;
  const before=o.energy;
  assert.equal(o.race.z,course.end-cableLength);
  step(session,0,{held:true,pressed:'contact'});
  for(let i=0;i<45;i++)step(session,0,{held:true,pressed:null});
  releaseHoist(session);
  record('маяк','слишком рано отпустить «Пуск»','промах без списания заряда, можно повторить',
    `misses=${dynamo.misses}, phase=${dynamo.phase}, заряд=${o.energy}`,
    dynamo.misses===1 && dynamo.phase==='parked' && o.energy===before,{z:o.race.z,energy:o.energy});

  step(session,0,{held:true,pressed:'contact'});
  for(let i=0;i<90;i++)step(session,0,{held:true,pressed:null});
  const beforeCancel={wind:dynamo.wind,misses:dynamo.misses};
  step(session,0,{held:false,pressed:null,released:false});
  record('маяк','отмена касания во время заводки','контакт не подключается и промах не добавляется',
    `wind ${beforeCancel.wind.toFixed(2)}→${dynamo.wind}, misses=${dynamo.misses}, phase=${dynamo.phase}`,
    dynamo.wind===0 && dynamo.misses===beforeCancel.misses && dynamo.phase==='parked',{z:o.race.z,energy:o.energy});

  step(session,0,{held:true,pressed:'contact'});
  for(let i=0;i<60;i++)step(session,0,{held:true,pressed:null});
  assert.ok(session.pause(clock+=100));
  const pausedWind=dynamo.wind;
  for(let i=0;i<100;i++)step(session);
  const windFrozen=dynamo.wind===pausedWind;
  assert.ok(session.resume());
  record('маяк','пауза во время заводки','стрелка не движется в паузе; старый захват после resume снят',
    `frozen=${windFrozen}, wind=${dynamo.wind}`,windFrozen && dynamo.wind===0 && dynamo.phase==='parked',{z:o.race.z,energy:o.energy});

  let finish=0,bell=0,bellBeforeLight=false;
  const effect=(id:any)=>{
    if(id==='finish')finish++;
    if(id==='bell'){
      bell++;
      if(!o.lit || o.race.arrival<shipAnswer)bellBeforeLight=true;
    }
  };
  step(session,0,{held:true,pressed:'contact'},effect);
  for(let i=0;i<149;i++)step(session,0,{held:true,pressed:null},effect);
  assert.ok(contactAligned(dynamo),'test setup missed contact window '+JSON.stringify(dynamo));
  step(session,0,{held:false,pressed:null,released:true},effect);
  assert.equal(dynamo.phase,'connected');
  for(let n=0;o.race.phase!=='result' && n<1200;n++)step(session,0,idle(),effect);
  assert.equal(o.race.phase,'result','homecoming timed out');
  record('маяк','отпустить «Пуск» в светлой зоне','одно списание 30, маяк зажигается на финише, корабль отвечает гудком один раз',
    `lit=${o.lit}, заряд ${before}→${o.energy}, finish=${finish}, bell=${bell}, phase=${o.race.phase}`,
    o.lit && o.energy===before-COST && finish===1 && bell===1 && !bellBeforeLight,
    {z:Number(o.race.z.toFixed(1)),energy:o.energy,finish,bell});
}

const report={generatedAt:new Date().toISOString(),rows};
await writeFile('docs/journey-qa-results.json',JSON.stringify(report,null,2)+'\n');
for(const row of rows)console.log(`${row.result.toUpperCase()} · ${row.area} · ${row.input} → ${row.actual}`);
console.log(`journey QA matrix: ${rows.length} rows passed`);
