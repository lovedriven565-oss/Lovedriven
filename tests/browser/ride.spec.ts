import { expect,test,type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { routes } from '../../src/lanterns/beacon/profile';
import { signalSide } from '../../src/lanterns/beacon/signals';

// Drive a built game from the same pixels and controls available to players.
// No writes to game state, checkpoints or storage. The clock keeps the
// input cadence independent of CI's software WebGL throughput.
const capture=process.env.SANKI_CAPTURE;
const fps=capture?15:8;
const width=capture?390:320;
const height=capture?800:640;
test.use({viewport:{width,height},deviceScaleFactor:capture?1:.25});

// One thumb stays down on the canvas through both hooks. The other taps or
// holds the visible action button, even if it disappears before pointerup.
async function driver(page:Page,touch:boolean){
  const y=height*.65;
  if(!touch){
    await page.mouse.move(width/2,y);
    await page.mouse.down();
    return {
      move:(x:number)=>page.mouse.move(x,y),
      press:()=>page.keyboard.down('Space'),
      release:()=>page.keyboard.up('Space'),
      end:()=>page.mouse.up(),
    };
  }
  const cdp=await page.context().newCDPSession(page);
  const steering={id:1,x:width/2,y},action={id:2,x:0,y:0};
  const send=(type:'touchStart'|'touchMove'|'touchEnd',...touchPoints:typeof steering[])=>
    cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  await send('touchStart',steering);
  return {
    move:(x:number)=>send('touchMove',{...steering,x}),
    press:async()=>{
      const box=await page.locator('.lt-action.lt-live').boundingBox({timeout:3000});
      if(!box)throw new Error('Missing touch target');
      action.x=box.x+box.width/2;
      action.y=box.y+box.height/2;
      await send('touchStart',action);
    },
    release:()=>send('touchEnd',action),
    end:async()=>{
      await send('touchEnd');
      await cdp.detach();
    },
  };
}

for(const [variant,line] of [['standard','fast'],['standard','ford'],['long','fast'],['standard','touch']] as const){
  test('ride · '+variant+' '+line+' · delivery, journal and replay',async({page})=>{
    test.setTimeout(capture?7_200_000:1_200_000);
    const faults:string[]=[];
    const fast=line!=='ford',p=routes[variant];
    page.on('pageerror',e=>faults.push(e.message));
    page.on('console',m=>{if(m.type()==='error')faults.push(m.text())});
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'connection',{configurable:true,value:
        Object.assign(new EventTarget(),{effectiveType:'4g',downlink:8,saveData:false})});
    });
    const output=capture && join(capture,variant+'-'+line);
    if(output)await mkdir(output,{recursive:true});
    const clock=new Date('2026-12-16T15:00:00Z');
    await page.clock.install({time:clock});
    await page.clock.pauseAt(new Date(clock.getTime()+10_000));
    await page.goto('/?'+(capture?'':'stats=1&')+'route='+variant);
    const start=page.getByRole('button',{name:'Начать спуск'});
    await expect(start).toBeEnabled();
    await start.tap();
    await expect(page.locator('.lt-status')).toBeVisible({timeout:150_000});
    await page.clock.fastForward(18);
    const player=await driver(page,line==='touch');
    let button='',held=false,appeared=0,aim=0;
    const actions:string[]=[];
    const headings=new Set<string>();
    const requests=new Set<string>();
    const changes=new Set<string>();
    const photo=async(n:number)=>{
      if(output)await page.screenshot({path:join(output,String(n).padStart(5,'0')+'.jpg'),quality:90});
    };
    let frame=0;
    for(;frame<fps*164;frame++){
      const hud=await page.evaluate(()=>{
        const read=(selector:string)=>document.querySelector(selector)?.textContent||'';
        return {distance:read('.lt-status > div:nth-child(2)'),health:read('.lt-velocity'),
          action:read('.lt-action'),tip:read('.lt-tip'),stage:read('.lt-velocity span'),gain:read('.spark-change'),
          done:!!document.querySelector('.lt-result')};
      });
      if(hud.done)break;
      await photo(frame);
      if(hud.stage && !headings.has(hud.stage)){
        headings.add(hud.stage);
        console.log(frame,hud.distance,hud.health);
      }
      if(hud.distance){
        const z=p.end-parseInt(hud.distance,10);
        expect(Number.isFinite(z)).toBe(true);
        const hazard=p.hazards.find(h=>z>=h.start+12 && z<=h.z);
        const gate=p.signals.find(h=>z>=h.start && z<=h.z);
        if(hud.tip.startsWith('Под '))requests.add(hud.tip);
        if(hud.gain)changes.add(hud.gain);
        const goal=hazard?hazard.safe*5:!fast?0:gate?signalSide(gate)*5:p.line(z+11);
        if(Math.abs(goal-aim)>.035){
          await player.move(width/2-goal*width/40);
          aim=goal;
        }
        if(hud.action!==button){
          if(held)await player.release();
          held=false;
          button=hud.action;
          appeared=frame;
        }
        if(fast && button && !button.includes('Щит') && frame-appeared===Math.ceil(fps*.36)){
          actions.push(button);
          await player.press();
          held=button.includes('Трос');
          if(!held)await player.release();
        }
      }
      const dt=Math.round((frame+1)*1000/fps)-Math.round(frame*1000/fps);
      await page.clock.fastForward(dt);
    }
    await player.end();
    const modal=page.locator('.lt-modal');
    console.log(variant,line,'actions',actions,'receipt',await modal.textContent({timeout:3000}));
    await expect(modal.getByRole('heading')).toHaveText('Маяк зажёгся!');
    await expect(modal).toContainText('Груз 100%');
    await expect(modal).toContainText('Уклонения '+p.hazards.length+'/'+p.hazards.length);
    await expect(modal).toContainText(fast?'Лёд · Эстакада · Мост':'Брод · Лес · Полка');
    await expect(modal).toContainText(fast?'С ходу ·':'С петлёй ·');
    await expect(modal).toContainText('Личный рекорд');
    if(!capture)await expect(modal).toContainText('треугольников');
    const end=modal.locator('video');
    await expect(end).toHaveAttribute('src','/films/beacon/homecoming.mp4');
    await expect(end).toBeVisible();
    expect(await end.evaluate((v:HTMLVideoElement)=>v.muted && v.playsInline && !v.loop)).toBe(true);
    await photo(frame);
    expect(headings.size).toBe(10);
    if(fast){
      expect([...changes]).toEqual(expect.arrayContaining(['+60','−30']));
      expect(actions).toEqual(['Лёд−30','ТросДержи','Завал−30','ТросДержи','Арка−30']);
    }
    else expect([...changes]).toEqual(['+30']);
    if(variant==='long'){
      expect(requests.size).toBe(3);
      await expect(modal).toContainText('Огни гавани · 3/3');
    }
    const marks=(fast?4:2)+(variant==='long'?1:0);
    await expect(modal.locator('.stamped')).toHaveCount(marks);
    const stamp=modal.getByRole('button',{name:'Первый свет · получена'});
    await stamp.tap();
    await expect(stamp).toHaveAttribute('aria-pressed','true');
    await expect(modal.locator('.next-stamp')).toHaveText('Довези генератор до маяка');
    await stamp.tap();
    await expect(stamp).toHaveAttribute('aria-pressed','false');
    await modal.getByRole('button',{name:'Ещё раз'}).tap();
    await expect(page.locator('.sparks b')).toHaveText('0');
    await expect(page.locator('video')).toHaveCount(0);
    await expect(page.locator('.lt-velocity')).toContainText('100%');
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(page.locator('.dispatch-best')).toContainText('Марки '+marks+'/'+(variant==='long'?6:5));
    expect(faults).toEqual([]);
  });
}
