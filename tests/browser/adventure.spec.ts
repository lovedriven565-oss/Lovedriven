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
async function descent(page:Page,mate?:Page,record=false,journey=false) {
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
  if(journey) {
    await page.goto('/');
    await page.getByRole('link',{name:'Приключение'}).tap({timeout:30_000});
    await expect(page.getByRole('heading',{name:/Последний/})).toBeVisible();
  } else await Promise.all([page.goto(url+room),mate?.goto(url+room+'&seat=nav')]);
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
      const z=(journey?routes.standard.end:crossing.finish)-parseInt(await position.textContent({timeout:1000})||'');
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
  return {frame,tap,until,hold,drag,finish,position,ledger,before,errors};
}

async function checkBankLayout(page:Page,frame:(seconds:number)=>Promise<void>){
  // Rotate with a two-line hint still up and simulate Telegram's insets.
  for(const [width,height,top] of [[320,568,70],[568,320,44],[390,844,88],[320,568,0]]){
    await page.setViewportSize({width,height});
    await page.evaluate(t=>{
      const style=document.documentElement.style;
      style.setProperty('--tg-content-safe-area-inset-top',t?t+'px':'');
      style.setProperty('--tg-safe-area-inset-bottom',t?'30px':'');
    },top);
    await frame(.25);
    await expect(page.locator('.lt-tip')).toBeVisible();
    const problems=await page.evaluate(()=>{
      const faults:string[]=[];
      const boxes=[...document.querySelectorAll('button:not(.mill-spot),.lt-status,.lt-tip,.mill-readout')];
      for(const [index,el] of boxes.entries()){
        const r=el.getBoundingClientRect(),name=el.getAttribute('aria-label')||el.textContent;
        if(el.matches('button') && !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
          faults.push(name+' covered');
        for(const other of boxes.slice(index+1)){
          const b=other.getBoundingClientRect();
          if(r.right>b.left && b.right>r.left && r.bottom>b.top && b.bottom>r.top)
            faults.push(name+' overlaps '+(other.getAttribute('aria-label')||other.textContent));
        }
      }
      for(const pin of document.querySelectorAll('.mill-pin')){
        const spot=pin.querySelector('.mill-spot')!.getBoundingClientRect();
        const dot=pin.querySelector('circle')!.getBoundingClientRect();
        if(Math.abs(spot.y+spot.height/2-dot.y-dot.height/2)>1)faults.push(pin.textContent+' marker moved');
      }
      return faults;
    });
    expect(problems,width+' × '+height).toEqual([]);
  }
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
  await expect(page.locator('.mill-readout')).toContainText('Осмотрись');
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
  await tap('Подсказка');
  await expect(page.locator('.lt-tip')).toContainText('лисьих лап');
  await tap('Рычаг');
  await checkBankLayout(page,frame);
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

test('adventure · charged bend, timber deck, jump and all three discoveries in one session',async({page})=>{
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
  // Chromium can queue a touchMove until the compositor's next frame.
  // Don't advance the simulated clock past takeoff while it is queued.
  const turn=await page.evaluateHandle(()=>{
    const point={x:-1};
    window.addEventListener('pointermove',e=>{point.x=e.clientX},{once:true});
    return point;
  });
  await jump.move(0);
  await expect.poll(()=>turn.evaluate(p=>p.x),{timeout:3000}).toBeCloseTo(page.viewportSize()!.width/2,0);
  await turn.dispose();
  await until(mill.lip);
  await jump.end();
  await finish('Прыжок');
  await expect(page.locator('.lt-modal')).toContainText('Заряд 60');
  await expect(page.locator('.mill-paths')).toContainText('По брёвнам');
  await tap('Снова с берега');
  await expect(position).toContainText('№ 3');
  await page.keyboard.press('Digit1');
  await page.keyboard.down('Space');
  await frame(1.9);
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyF');
  await frame(1.35);
  await expect(page.locator('.mill-readout')).toHaveText('Искра держит');
  await page.keyboard.press('Digit2');
  await page.keyboard.press('KeyE');
  await frame(1);
  await expect(page.locator('.mill-readout')).toHaveText('Крепкий лёд');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.down('ArrowLeft');
  await frame(.6);
  await page.keyboard.up('ArrowLeft');
  await until(mill.lip);
  await finish('По льду');
  await expect(page.locator('.mill-paths')).not.toContainText('Не открыт');
  await expect(page.locator('.lt-modal')).toContainText('Ты нашёл все три пути.');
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

test.describe('Последний свет',()=>{
  const shots=process.env.SANKI_JOURNEY_SHOTS;
  test.use({deviceScaleFactor:shots?1:.25});
  test('journey · river, crane, both canyon landings, loop and lighthouse',async({page})=>{
    if(shots)test.setTimeout(1_200_000);
    if(shots)await mkdir(shots,{recursive:true});
    const still=async(name:string)=>{
      if(shots)await page.screenshot({path:join(shots,name+'.png'),timeout:45_000});
    };
    const {frame,tap,until,hold,drag,ledger,before,errors}=await descent(page,undefined,false,true);
    const sled=await drag(0);
    await until(748,z=>sled.move(z<722?routes.standard.line(z+11):0));
    await sled.end();
    await tap('Тормоз');
    await frame(3.2);
    await still('bank');
    await tap('Лебёдка');
    await tap('Импульс');
    const lower=await hold('Трос');
    await frame(2.7);
    await lower();
    await tap('Ехать');
    const bridge=await drag(crossing.timberX);
    await until(mill.lip);
    await bridge.end();
    await until(955);
    await still('pine');
    await until(1325);
    await frame(.72);
    await expect(button(page,'Магнит')).toBeEnabled();
    await expect(page.locator('.sparks b')).toHaveText('30');
    await still('yard');
    const cancel=await hold('Трос');
    await frame(.7);
    await cancel(true);
    await expect(button(page,'Трос')).toContainText('Удерживай');
    await tap('Магнит');
    await expect(page.locator('.sparks b')).toHaveText('0');
    await frame(3.25);
    const drop=await hold('Трос');
    await frame(.45);
    await still('grip');
    await drop();
    await frame(1);
    await expect(button(page,'На мост')).toBeEnabled();
    await still('placed');
    await tap('На мост');
    await until(1371);
    await still('logs');
    await until(1430);
    await expect(page.locator('.sparks b')).toHaveText('0');
    await tap('Пауза');
    await still('replay');
    await tap('Лесопилка');
    await until(1325);
    await expect(page.locator('.sparks b')).toHaveText('30');
    await tap('Лесом');
    await until(1720);
    await expect(page.locator('.lt-velocity')).toContainText('100%');
    await expect(page.locator('.sparks b')).toHaveText('30');
    await still('canyon');
    await until(1745);
    const swing=await hold('Трос');
    await until(1799);
    await expect(button(page,'Трос')).toContainText('Отпусти');
    await still('swing');
    await swing();
    await until(1828);
    await expect(button(page,'Арка')).toBeEnabled();
    await still('arch');
    await tap('Арка');
    await until(1902);
    await expect(page.locator('.lt-tip')).toHaveText('На мосту!');
    await expect(page.locator('.sparks b')).toHaveText('0');
    await still('upper');
    await tap('Пауза');
    await tap('Каньон');
    await until(1745);
    const early=await hold('Трос');
    await until(1772);
    await early();
    await until(1828);
    await expect(button(page,'Арка')).toHaveCount(0);
    await until(1902);
    await expect(page.locator('.lt-tip')).toHaveText('Нижняя полка');
    await expect(page.locator('.sparks b')).toHaveText('30');
    await until(1980);
    await still('shelf');
    await until(2135);
    await tap('Зеркало');
    await until(2247);
    await expect(button(page,'Дальше')).toBeEnabled();
    await expect(button(page,'В проход')).toHaveCount(0);
    await still('mirror');
    const ray=await drag(10.43);
    await frame(1.7);
    await expect(page.locator('.reflector-lamps .lit')).toHaveCount(1);
    await still('crystal');
    await ray.move(-10.43);
    await frame(2.6);
    await ray.end();
    await expect(button(page,'В проход')).toBeEnabled();
    await still('open');
    await tap('В проход');
    await until(2350);
    await expect(page.locator('.sparks b')).toHaveText('30');
    await expect(button(page,'Щит')).toHaveCount(0);
    await still('tunnel');
    await tap('Пауза');
    await tap('Грот');
    await until(2290);
    await tap('Щит');
    await expect(page.locator('.sparks b')).toHaveText('0');
    await until(2396);
    await page.keyboard.down('ArrowRight');
    await until(2519);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft');
    await until(2645);
    await page.keyboard.up('ArrowLeft');
    await until(2790);
    await page.keyboard.down('ArrowRight');
    await until(2932);
    await still('shelter');
    await until(2966);
    await expect(page.locator('.lt-tip')).toHaveText('Под навесом!');
    await page.keyboard.up('ArrowRight');
    await until(3150);
    await expect(page.locator('.lt-velocity')).toContainText('100%');
    await until(3832);
    await frame(.6);
    await expect(page.locator('.lt-tip')).toContainText('Петля');
    await still('loop');
    await until(3888);
    await frame(.38);
    await expect(page.locator('.sparks b')).toHaveText('30');
    await expect(button(page,'Пуск')).toBeEnabled();
    await still('socket');
    const miss=await hold('Пуск');
    await frame(.5);
    await miss();
    await expect(page.locator('.socket-panel')).toContainText('заряд цел');
    await expect(page.locator('.sparks b')).toHaveText('30');
    expect(await ledger()).toEqual(before);
    const start=await hold('Пуск');
    await frame(1.38);
    await expect(button(page,'Пуск')).toContainText('Отпусти');
    await still('contact');
    await start();
    await frame(1.8);
    await expect(page.locator('.lt-arrival')).toBeAttached();
    await still('light');
    await frame(3);
    await still('ship');
    await frame(2.2);
    await expect(page.getByRole('heading',{name:'Маяк зажёгся!'})).toBeVisible();
    await expect(page.locator('.next-experiment')).toContainText('На первом берегу');
    await expect(page.locator('.next-experiment')).toContainText('ненайден');
    await expect(page.locator('.next-experiment')).not.toContainText('«Лёд»');
    await expect(page.locator('.next-experiment')).toContainText('полным заходом');
    await expect(button(page,'Повторить берег')).toBeVisible();
    await expect(button(page,'Полный заход')).toHaveClass(/lt-other/);
    await still('report');
    const delivered={...before,'sanki:beacon:journey:1':'2'};
    expect(await ledger()).toEqual(delivered);
    await tap('Каньон');
    await expect(page.locator('.lt-status')).toContainText('Повтор');
    await expect(page.locator('.sparks b')).toHaveText('30');
    await tap('Пауза');
    await tap('Повторить берег');
    await expect(button(page,'Лебёдка')).toBeVisible();
    expect(await ledger()).toEqual(delivered);
    await page.reload();
    await expect(page.locator('.dispatch-note')).toContainText('На причале горят твои огни');
    expect(errors).toEqual([]);
  });
});
