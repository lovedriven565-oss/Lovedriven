import { expect,test,type Page } from '@playwright/test';
import { crossing, frozenLine } from '../../src/lanterns/beacon/surface';
import { mill, routes } from '../../src/lanterns/beacon/profile';

const url='/?order=beacon&mode=adventure';
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
test.use({deviceScaleFactor:process.env.SANKI_CAPTURE?1:.25,actionTimeout:8000});
test.setTimeout(300_000);

// Independent input-style matrix. Like adventure.spec.ts this advances the
// browser clock, but every action is a real pointer/touch/keyboard event in
// Chromium; the test never calls into the order simulation.
async function descent(page:Page){
  const clock=new Date('2026-12-16T15:00:00Z');
  await page.clock.install({time:clock});
  await page.clock.pauseAt(new Date(clock.getTime()+10_000));
  await page.goto(url);
  const fps=8;
  async function frame(seconds=1/fps){
    for(let i=0;i<Math.round(seconds*fps);i++)await page.clock.fastForward(Math.round(1000/fps));
  }
  const tap=async(name:string)=>{
    await button(page,name).tap({timeout:5000});
    await frame();
  };
  async function hold(name:string){
    const touch=await page.context().newCDPSession(page);
    const box=await button(page,name).boundingBox({timeout:4000}).catch(()=>null);
    if(!box)throw new Error('No target for '+name);
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
      {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}]});
    return async(cancel=false)=>{
      await touch.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
      await touch.detach();
      await frame();
    };
  }
  async function drag(aim:number){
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
  await button(page,'Начать спуск').tap();
  await expect(page.locator('.lt-status')).toBeVisible({timeout:150_000});
  await page.clock.fastForward(18);
  const position=page.locator('.lt-status > div:nth-child(2)');
  const zpos=async()=>crossing.finish-parseInt(await position.textContent({timeout:1000})||'');
  const sled=await drag(0);
  for(let i=0;i<fps*35;i++){
    const z=await zpos();
    if(z>=735)break;
    await sled.move(routes.standard.line(z+11));
    await frame();
  }
  await sled.end();
  expect(await zpos()).toBeGreaterThanOrEqual(735);
  await tap('Тормоз');
  for(let i=0;i<20&&!await button(page,'Рычаг').count();i++)await frame(.5);
  await expect(button(page,'Рычаг')).toBeVisible();
  await frame(.4);
  return {frame,tap,hold,drag,zpos,position};
}
async function cross(page:Page,frame:(s?:number)=>Promise<void>,aim:(z:number,n:number)=>number){
  const fps=8,d=await (async()=>{
    const {width,height}=page.viewportSize()!;
    const touch=await page.context().newCDPSession(page);
    const send=(type:'touchStart'|'touchMove'|'touchEnd',x=0)=>touch.send('Input.dispatchTouchEvent',{
      type,touchPoints:type==='touchEnd'?[]:[{x:width/2-x*width/40,y:height*.61}],
    });
    await send('touchStart');
    return {move:(x:number)=>send('touchMove',x),end:async()=>{await send('touchEnd');await touch.detach()}};
  })();
  let z=0;
  try{
    for(let n=0;n<fps*16;n++){
      if(await page.locator('.fall-shade').count() || await page.locator('.new-path').count())break;
      z=crossing.finish-parseInt(await page.locator('.lt-status > div:nth-child(2)').textContent({timeout:1000}).catch(()=>null)||'');
      if(z>0)await d.move(aim(z,n));
      await frame();
    }
  }finally{await d.end()}
  await frame(.25);
  return {
    z,
    falling:!!await page.locator('.fall-shade').count(),
    result:(await page.locator('.new-path').textContent().catch(()=>null)||'').trim(),
    tip:(await page.locator('.lt-tip').last().textContent().catch(()=>null)||'').trim(),
    energy:parseInt(await page.locator('.sparks b').textContent().catch(()=>null)||'0'),
  };
}
async function reset(page:Page,frame:(s?:number)=>Promise<void>,tap:(name:string)=>Promise<void>){
  if(await button(page,'Снова с берега').count())await tap('Снова с берега');
  else if(await page.locator('.fall-shade').count()){
    await frame(1.8);
  }else if(await button(page,'К берегу').count())await tap('К берегу');
  for(let i=0;i<12&&!await button(page,'Рычаг').count();i++)await frame(.5);
  await expect(button(page,'Рычаг')).toBeVisible();
  await frame(.25);
}

async function differentPixels(page:Page,a:Buffer,b:Buffer){
  return page.evaluate(async([aa,bb])=>{
    const load=(data:string)=>new Promise<HTMLImageElement>((ok,fail)=>{
      const img=new Image();img.onload=()=>ok(img);img.onerror=fail;img.src='data:image/png;base64,'+data;
    });
    const [ia,ib]=await Promise.all([load(aa),load(bb)]);
    if(ia.width!==ib.width||ia.height!==ib.height)return Infinity;
    const canvas=document.createElement('canvas');canvas.width=ia.width;canvas.height=ia.height;
    const ctx=canvas.getContext('2d')!;
    const pixels=(img:HTMLImageElement)=>{ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);return ctx.getImageData(0,0,canvas.width,canvas.height).data};
    const A=pixels(ia),B=pixels(ib);let different=0;
    for(let i=0;i<A.length;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])+Math.abs(A[i+2]-B[i+2])>12)different++;
    return different;
  },[a.toString('base64'),b.toString('base64')]);
}

const panic=[10,10,-9,-9,10,10,-9,9,10,-9];

test('mill input matrix · careful, hurried and panic inputs on ice, logs and jump',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const {frame,tap,hold,zpos}=await descent(page);
  await expect(page.locator('.sparks b')).toHaveText('60');
  const rows:Record<string,unknown>[]=[];

  // Ice, careful: close the sluice, latch it with the fox, freeze calm water,
  // then keep the frozen line.
  await tap('Рычаг');
  const rope=await hold('Трос');await frame(2.1);await rope();
  await tap('Искра');await frame(1.35);
  await tap('Вода');await tap('Импульс');await frame(.85);
  await expect(page.locator('.mill-readout')).toHaveText('Крепкий лёд');
  await tap('Ехать');
  const iceCareful=await cross(page,frame,z=>frozenLine(z+3));
  rows.push({path:'ice',style:'careful',...iceCareful});
  expect(iceCareful.result).toBe('По льду');
  await reset(page,frame,tap);

  // Ice, hurried: a short tug leaves the flow violent; the impulse cracks.
  await tap('Рычаг');
  const short=await hold('Трос');await frame(.55);await short();
  await tap('Вода');await tap('Импульс');await frame(.7);
  await expect(page.locator('.lt-tip')).toHaveText('Лёд треснул');
  await expect(page.locator('.sparks b')).toHaveText('30');
  rows.push({path:'ice',style:'hurried',result:'mechanism failed',tip:'Лёд треснул'});
  await reset(page,frame,tap);

  // Ice, panic: correct preparation, then alternating full-lock random input.
  await tap('Рычаг');
  const rope2=await hold('Трос');await frame(2.1);await rope2();
  await tap('Искра');await frame(1.35);
  await tap('Вода');await tap('Импульс');await frame(.85);
  await tap('Ехать');
  const icePanic=await cross(page,frame,(z,n)=>z<mill.start?frozenLine(z+3):panic[Math.floor(n/2)%panic.length]);
  rows.push({path:'ice',style:'panic',...icePanic});
  expect(icePanic.falling).toBe(true);
  expect(icePanic.tip).toBe('Полозья ушли под воду');
  await reset(page,frame,tap);

  // Logs, careful: power the winch and keep tension until the supports lock.
  await tap('Лебёдка');await tap('Импульс');
  const pull=await hold('Трос');await frame(2.7);await pull();await frame(.25);
  await expect(page.locator('.mill-readout')).toHaveText('Брёвна на опорах');
  await tap('Ехать');
  const logsCareful=await cross(page,frame,()=>crossing.timberX);
  rows.push({path:'logs',style:'careful',...logsCareful});
  expect(logsCareful.result).toBe('По брёвнам');
  await reset(page,frame,tap);

  // Logs, hurried: release well before the deck is supported.
  await tap('Лебёдка');await tap('Импульс');
  const brief=await hold('Трос');await frame(.8);await brief();await frame(.2);
  await tap('Ехать');
  const logsHurried=await cross(page,frame,()=>crossing.timberX);
  rows.push({path:'logs',style:'hurried',...logsHurried});
  expect(logsHurried.falling).toBe(true);
  expect(logsHurried.tip).toBe('Полозья ушли под воду');
  await reset(page,frame,tap);

  // Logs, panic: a finished deck still does not protect random full-lock steering.
  await tap('Лебёдка');await tap('Импульс');
  const pull2=await hold('Трос');await frame(2.7);await pull2();await frame(.25);
  await tap('Ехать');
  const logsPanic=await cross(page,frame,(z,n)=>z<mill.start?crossing.timberX:panic[Math.floor(n/2)%panic.length]);
  rows.push({path:'logs',style:'panic',...logsPanic});
  expect(logsPanic.falling).toBe(true);
  expect(logsPanic.tip).toBe('Полозья ушли под воду');
  await reset(page,frame,tap);

  // Jump, careful: take the ramp lane and straighten toward the landing shelf.
  await tap('Ехать');
  const jumpCareful=await cross(page,frame,z=>z<mill.start?crossing.rampX:0);
  rows.push({path:'jump',style:'careful',...jumpCareful});
  expect(jumpCareful.result).toBe('Прыжок');
  await reset(page,frame,tap);

  // Jump, hurried: stay centred until very late, then wrench across and never
  // correct the takeoff. Speed is scrubbed and the jump is short.
  await tap('Ехать');
  const jumpHurried=await cross(page,frame,z=>z<810?0:crossing.rampX);
  rows.push({path:'jump',style:'hurried',...jumpHurried});
  expect(jumpHurried.falling).toBe(true);
  expect(jumpHurried.tip).toBe('Не хватило разгона');
  await reset(page,frame,tap);

  // Jump, panic: random full-lock input before the lip misses the ramp entirely.
  await tap('Ехать');
  const jumpPanic=await cross(page,frame,(z,n)=>z<800?0:panic[Math.floor(n/2)%panic.length]);
  rows.push({path:'jump',style:'panic',...jumpPanic});
  expect(jumpPanic.falling).toBe(true);
  expect(jumpPanic.tip).toBe('Течение подхватило сани');
  console.log('mill-input-matrix',JSON.stringify(rows,null,2));
});

test('mill edge cases · rotation, repeat reset and pause during the jump',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  const {frame,tap,drag,zpos,position}=await descent(page);
  await expect(page.locator('.sparks b')).toHaveText('60');

  // Rotate the parked inspection UI into Telegram-sized landscape. Controls
  // must remain visible and must not overlap one another.
  await page.setViewportSize({width:568,height:320});
  await frame(.4);
  await expect(button(page,'Рычаг')).toBeVisible();
  await expect(button(page,'Зарядить')).toHaveCount(0);
  const overlap=await page.evaluate(()=>{
    const bad:string[]=[];
    const boxes=[...document.querySelectorAll('button:not(.mill-spot),.lt-status,.mill-readout')];
    for(const [i,a] of boxes.entries()){
      const ar=a.getBoundingClientRect();
      for(const b of boxes.slice(i+1)){
        const br=b.getBoundingClientRect();
        if(ar.right>br.left&&br.right>ar.left&&ar.bottom>br.top&&br.bottom>ar.top)
          bad.push((a.textContent||a.getAttribute('aria-label')||'?')+' / '+(b.textContent||b.getAttribute('aria-label')||'?'));
      }
    }
    return bad;
  });
  expect(overlap).toEqual([]);
  await page.setViewportSize({width:320,height:568});
  await frame(.3);

  // A bank retry is a clean mechanical reset, not a continuation of a half-used
  // lever/winch/ice state.
  const before=(await position.textContent())||'';
  await tap('К берегу');
  await expect(position).not.toHaveText(before);
  await expect(page.locator('.sparks b')).toHaveText('60');
  expect(await zpos()).toBeCloseTo(crossing.bank,0);

  // Pause exactly after the jump lip. The simulation position must freeze;
  // resuming accepts a fresh deliberate steering gesture and still lands.
  await tap('Ехать');
  const approach=await drag(crossing.rampX);
  // Chromium can queue a touchMove until the compositor's next frame. Before
  // pausing, prove that the centreing gesture at takeoff really reached the
  // page; otherwise the test would measure a test-harness input lag, not pause.
  const moveCount=await page.evaluateHandle(()=>{
    const state={count:0};
    window.addEventListener('pointermove',()=>state.count++);
    return state;
  });
  let pausedAt='',centeringSynced=false;
  for(let n=0;n<8*8;n++){
    const z=await zpos();
    const beforeMoves=await moveCount.evaluate(s=>s.count);
    await approach.move(z<mill.start?crossing.rampX:0);
    if(z>=mill.start&&!centeringSynced){
      await expect.poll(()=>moveCount.evaluate(s=>s.count),{timeout:3000}).toBeGreaterThan(beforeMoves);
      centeringSynced=true;
    }
    if(z>=mill.start+12&&z<mill.start+44){
      pausedAt=(await position.textContent())||'';
      await page.keyboard.press('Escape');
      break;
    }
    await frame();
  }
  await moveCount.dispose();
  await approach.end();
  await expect(page.getByRole('heading',{name:'Пауза',exact:true})).toBeVisible();
  expect(pausedAt).not.toBe('');
  await frame(.25);
  const frozen=await page.screenshot({path:'test-results/pause-a.png'});
  await frame(.8);
  const stillFrozen=await page.screenshot({path:'test-results/pause-b.png'});
  expect(await differentPixels(page,frozen,stillFrozen)).toBeLessThanOrEqual(20);
  await tap('Продолжить');
  // Start a fresh deliberate steering gesture after resume. Positive world x
  // is screen-left here; a full leftward drag from the left ramp aims back at
  // the landing shelf rather than freezing the pre-pause ramp line.
  const moved=await page.evaluateHandle(()=>{
    const point={x:-1};
    window.addEventListener('pointermove',e=>{point.x=e.clientX},{once:true});
    return point;
  });
  const correction=await drag(10);
  await expect.poll(()=>moved.evaluate(p=>p.x),{timeout:3000}).toBeGreaterThan(0);
  await moved.dispose();
  await frame(.65);
  await correction.end();
  let resumed={result:'',tip:'',falling:false};
  for(let n=0;n<8*9;n++){
    await frame();
    resumed={
      result:(await page.locator('.new-path').textContent().catch(()=>null)||'').trim(),
      tip:(await page.locator('.lt-tip').last().textContent().catch(()=>null)||'').trim(),
      falling:!!await page.locator('.fall-shade').count(),
    };
    if(resumed.result||resumed.falling)break;
  }
  expect(resumed.result).toBe('Прыжок');
  await page.screenshot({path:'test-results/pause-resume-success.png'});
});
