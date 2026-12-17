import { expect,test,type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { crossing } from '../../src/lanterns/beacon/surface';
import { mill, routes } from '../../src/lanterns/beacon/profile';

const url='/?order=beacon&mode=adventure';
const capture=process.env.SANKI_CAPTURE;
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
test.use({deviceScaleFactor:capture?1:.25});
test.setTimeout(capture?3_600_000:420_000);
test.use({actionTimeout:8000});

// Observe the built HUD. Advance the browser clock, never the order or
// checkpoint. Even a low resolution CI run goes through real pointer capture.
async function descent(page:Page,mate?:Page,record=false) {
  const room=mate?'&localCrew=mill':'';
  const output=capture && record && join(capture,'adventure');
  if(output)await mkdir(output,{recursive:true});
  const errors:string[]=[];
  for(const tab of mate?[page,mate]:[page]){
    tab.on('pageerror',err=>errors.push(err.message));
    tab.on('request',req=>{if(req.url().includes('/api/beacon'))errors.push(req.url())});
  }
  const clock=new Date('2026-12-16T15:00:00Z');
  await page.clock.install({time:clock});
  await page.clock.pauseAt(new Date(clock.getTime()+10_000));
  await Promise.all([page.goto(url+room),mate?.goto(url+room+'&seat=nav')]);
  if(mate)await expect(button(mate,'Ждём пилота')).toBeDisabled();
  const ledger=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)
    .filter(([key])=>key.startsWith('sanki:beacon:'))));
  const before=await ledger();
  const fps=output?15:8;
  let number=0;
  async function frame(seconds=1/fps){
    for(let i=0;i<Math.round(seconds*fps);i++){
      await page.clock.fastForward(Math.round(1000/fps));
      if(output)await page.screenshot({path:join(output,String(number++).padStart(5,'0')+'.jpg'),quality:92});
    }
  }
  const tap=async(name:string,tab=page)=>{
    await button(tab,name).tap({timeout:5000});
    await frame();
  };
  await expect(button(page,'Начать спуск')).toBeEnabled();
  if(output)await frame(.8);
  await button(page,'Начать спуск').tap();
  await expect(page.locator('.lt-status')).toBeVisible({timeout:150_000});
  await page.clock.fastForward(18);
  const position=page.locator('.lt-status > div:nth-child(2)');
  async function until(metres:number,steer?:(z:number)=>Promise<unknown>){
    for(let i=0;i<fps*30;i++){
      const z=crossing.finish-parseInt(await position.textContent({timeout:1000})||'');
      if(z>=metres)return;
      if(steer)await steer(z);
      await frame();
    }
    throw new Error('Did not reach '+metres+' m. '+await page.locator('main').innerText());
  }
  async function hold(name:string,tab=page){
    const touch=await tab.context().newCDPSession(tab);
    const box=await button(tab,name).boundingBox({timeout:4000});
    if(!box)throw new Error('No target for '+name);
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
      {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}]});
    return async(cancel=false)=>{
      await touch.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
      await touch.detach();
      await frame();
    };
  }
  async function drag(aim:number) {
    const {width,height}=page.viewportSize()!;
    const touch=await page.context().newCDPSession(page);
    const send=(type:'touchStart'|'touchMove'|'touchEnd',x=0)=>touch.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd'?[]:[{x:width/2-x*width/40,y:height*.61}],
    });
    await send('touchStart');
    const move=(x:number)=>send('touchMove',x);
    await move(aim);
    return {move,end:async()=>{await send('touchEnd');await touch.detach()}};
  }
  async function finish(name:string) {
    for(let i=0;i<fps*11 && !await page.locator('.lt-result').count();i++)await frame();
    await expect(page.getByRole('heading',{name:'Генератор на берегу!'})).toBeVisible({timeout:3000});
    await expect(page.locator('.new-path')).toHaveText(name);
    if(output)await frame(1.7);
    expect(await ledger()).toEqual(before);
    expect(errors).toEqual([]);
  }
  return {frame,tap,until,hold,drag,finish,position};
}

test('adventure · straight into water, zero charge, touch cancellation, fox and ice',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.addInitScript(()=>localStorage.setItem('sanki:beacon:1:standard',JSON.stringify({runs:7,best:92})));
  const {frame,tap,hold,drag,finish,position,until}=await descent(page);
  await until(mill.start);
  await expect(page.locator('.fall-shade')).toBeAttached();
  await frame(1.5);
  await expect(position).toContainText('№ 2');
  await expect(button(page,'Подсказка')).toHaveCount(0);
  const charge=page.locator('.sparks b');
  await expect(charge).toHaveText('0');
  await tap('Вода');
  const cancel=await hold('Зарядить');
  await frame(.6);
  await cancel(true);
  await frame(1.6);
  await expect(charge).toHaveText('0');
  const crank=async()=>{
    const end=await hold('Зарядить');
    await frame(1.75);
    await end();
    await expect(charge).toHaveText('30');
  };
  await crank();
  await tap('Импульс');
  await expect(page.locator('.lt-tip')).toHaveText('Лёд треснул');
  await expect(charge).toHaveText('0');
  await tap('Подсказка');
  await expect(page.locator('.lt-tip')).toContainText('Колесо');
  await tap('Рычаг');
  const line=await hold('Трос');
  await frame(.55);
  await line(true);
  await frame(1.4);
  await expect(page.locator('.mill-readout')).toHaveText('Шлюз открыт');
  await crank();
  const pull=await hold('Трос');
  await frame(1.9);
  await expect(page.locator('.mill-readout')).toHaveText('Шлюз закрыт');
  await pull();
  await tap('Искра');
  await frame(1.2);
  await expect(page.locator('.mill-readout')).toHaveText('Искра держит');
  await tap('Вода');
  await tap('Импульс');
  await frame(.75);
  await expect(page.locator('.mill-readout')).toHaveText('Крепкий лёд');
  await tap('Ехать');
  const d=await drag(3);
  await until(mill.lip);
  await d.end();
  await finish('По льду');
  await tap('Снова с берега');
  await expect(position).toContainText('№ 3');
  await expect(charge).toHaveText('0');
  await expect(button(page,'Рычаг')).toBeVisible();
  await tap('Пауза');
  await tap('Со старта');
  await expect(position).toContainText('№ 1');
});

test('adventure · charged bend, timber deck, instant replay and jump',async({page})=>{
  const {frame,tap,hold,drag,finish,position,until}=await descent(page,undefined,true);
  const sled=await drag(0);
  await until(748,z=>sled.move(z<722?routes.standard.line(z+11):0));
  await sled.end();
  await tap('Тормоз');
  await frame(3.2);
  await expect(page.locator('.sparks b')).toHaveText('60');
  await tap('Лебёдка');
  await frame(.55);
  await tap('Импульс');
  await frame(.8);
  const lower=await hold('Трос');
  await frame(2.6);
  await lower();
  await expect(page.locator('.mill-readout')).toHaveText('Брёвна на опорах');
  await frame(.5);
  await tap('Ехать');
  const bridge=await drag(crossing.timberX);
  await until(mill.lip);
  await bridge.end();
  await finish('По брёвнам');
  await expect(page.locator('.lt-modal')).toContainText('Заряд 30');
  await tap('Снова с берега');
  await expect(position).toContainText('№ 2');
  await expect(page.locator('.sparks b')).toHaveText('60');
  await tap('Ехать');
  const jump=await drag(-8);
  await until(mill.start);
  await jump.move(0);
  await until(mill.lip);
  await jump.end();
  await finish('Прыжок');
  await expect(page.locator('.lt-modal')).toContainText('Заряд 60');
  await expect(page.locator('.mill-paths')).toContainText('По брёвнам');
});
test('adventure crew · live tether, pause, replayed packet and both seats across',async({page,context})=>{
  const mate=await context.newPage();
  const {frame,tap,hold,drag,until,finish}=await descent(page,mate);
  await page.evaluate(()=>{
    const channel=new BroadcastChannel('adventure:mill:standard');
    channel.onmessage=({data})=>{
      if(data.type==='input' && data.hook)sessionStorage.setItem('tug',JSON.stringify(data));
    };
  });
  await until(748);
  await tap('Тормоз');
  await frame(3);
  await expect(button(page,'Трос')).toHaveCount(0);
  await expect(button(mate,'Зарядить')).toHaveCount(0);
  await tap('Рычаг');
  await tap('Рычаг',mate);
  await expect(button(mate,'Искра')).toHaveCount(0);
  await expect(button(page,'Искра')).toHaveCount(0);
  const reading=page.locator('.mill-readout');
  const cancel=await hold('Трос',mate);
  await frame(.85);
  await expect(reading).toContainText('%');
  await cancel(true);
  await frame(1.45);
  await expect(reading).toHaveText('Шлюз открыт');
  await mate.keyboard.down('Space');
  await frame(.9);
  await expect(reading).toContainText('%');
  const old=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('tug')!));
  expect(old.hook).toBe('lever');
  await tap('Пауза');
  await frame(.3);
  await expect(mate.getByRole('heading',{name:'Пауза'})).toBeVisible();
  await mate.keyboard.up('Space');
  await tap('Продолжить');
  await tap('К берегу');
  await frame(.4);
  await mate.evaluate(packet=>{
    const channel=new BroadcastChannel('adventure:mill:standard');
    channel.postMessage({...packet,seq:123456});
    channel.close();
  },old);
  await tap('Рычаг');
  await frame(.5);
  await expect(reading).toHaveText('Шлюз открыт');
  await tap('Вода');
  await tap('Рычаг',mate);
  await page.keyboard.down('KeyC');
  await mate.keyboard.down('Space');
  await frame(2.4);
  await page.keyboard.up('KeyC');
  await mate.keyboard.up('Space');
  await frame(.25);
  await mate.getByRole('button',{name:/Удержать/}).tap();
  await frame(.25);
  await mate.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await frame(.5);
  await expect(reading).toHaveText('Тихая вода');
  await tap('Импульс');
  await frame(.8);
  await tap('Ехать');
  const d=await drag(3);
  await until(mill.lip);
  await d.end();
  await finish('По льду');
  await frame(.5);
  await expect(mate.locator('.new-path')).toHaveText('По льду');
  await expect(button(mate,'Снова с берега')).toHaveCount(0);
  await mate.close();
});
