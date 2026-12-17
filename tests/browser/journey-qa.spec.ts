import { expect,test,type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { mill,routes } from '../../src/lanterns/beacon/profile';
import { crossing } from '../../src/lanterns/beacon/surface';

const output='docs/checks/journey-qa';
const width=320,height=640,fps=8;
test.use({viewport:{width,height},deviceScaleFactor:process.env.SANKI_CAPTURE?1:.25,hasTouch:true,isMobile:true});
test.setTimeout(900_000);

type Hud={
  z:number; action:string; crane:boolean; craneStatus:string; socket:boolean; socketText:string;
  result:boolean; energy:number; phase:string; mirror:boolean; go:boolean;
};

async function readHud(page:Page):Promise<Hud> {
  return page.evaluate(()=>{
    const text=(selector:string)=>document.querySelector(selector)?.textContent?.trim()??'';
    const distance=parseInt(text('.lt-status > div:nth-child(2)'),10);
    const end=3900;
    return {
      z:Number.isFinite(distance)?end-distance:0,
      action:text('.lt-action'),
      crane:!!document.querySelector('.crane-pad'),
      craneStatus:text('.crane-pad .mill-readout'),
      socket:!!document.querySelector('.socket-panel'),
      socketText:text('.socket-panel'),
      mirror:!!document.querySelector('.reflector-pad'),
      go:!!document.querySelector('.mill-go'),
      result:!!document.querySelector('.lt-result'),
      energy:parseInt(text('.sparks b')||'0',10),
      phase:[...document.querySelector('main')?.classList??[]].join(' '),
    };
  });
}

async function installClock(page:Page) {
  const clock=new Date('2026-12-17T15:00:00Z');
  await page.clock.install({time:clock});
  await page.clock.pauseAt(new Date(clock.getTime()+10_000));
}

async function frame(page:Page,seconds=1/fps) {
  const steps=Math.max(1,Math.round(seconds*fps));
  for(let i=0;i<steps;i++)await page.clock.fastForward(Math.round(1000/fps));
}

async function steering(page:Page) {
  const touch=await page.context().newCDPSession(page);
  const point={id:1,x:width/2,y:height*.63};
  const send=(type:'touchStart'|'touchMove'|'touchEnd',x=point.x)=>
    touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{...point,x}]});
  await send('touchStart');
  let aim=0;
  return {
    async move(worldX:number,critical=false,force=false){
      if(!force && Math.abs(worldX-aim)<.16)return;
      aim=worldX;
      // Positive world X is screen left. This is the same relative drag the
      // game teaches on the first screen, not a state write. Chromium can
      // queue the compositor touchMove, so the ramp correction waits for a
      // real pointermove witness before the fake clock advances again.
      const x=width/2-worldX*width/40;
      if(!critical)return send('touchMove',x);
      const witness=await page.evaluateHandle(()=>{
        const point={x:-1};
        window.addEventListener('pointermove',e=>{point.x=e.clientX});
        return point;
      });
      await send('touchMove',x);
      await expect.poll(()=>witness.evaluate(point=>point.x),{timeout:3000}).toBeCloseTo(x,0);
      await witness.dispose();
    },
    async restart(){
      await send('touchEnd');
      await send('touchStart');
      aim=0;
    },
    async end(){
      await send('touchEnd');
      await touch.detach();
    },
  };
}

test('journey ui · player input crossing, crane, avalanche and manual beacon',async({page})=>{
  const faults:string[]=[];
  page.on('pageerror',e=>faults.push(e.message));
  page.on('console',m=>{if(m.type()==='error')faults.push(m.text())});
  await mkdir(output,{recursive:true});
  await installClock(page);
  await page.goto('/?order=beacon&mode=journey');
  await page.getByRole('button',{name:'Начать спуск'}).tap();
  await expect(page.locator('.lt-status')).toBeVisible({timeout:150_000});
  await page.clock.fastForward(18);
  const sled=await steering(page);
  const shots=new Set<string>();
  async function evidence(name:string) {
    if(shots.has(name))return;
    shots.add(name);
    await page.screenshot({path:`${output}/ui-${name}.png`});
  }
  async function driveUntil(done:(hud:Hud)=>boolean,label:string,limit=fps*170) {
    let spaceHeld=false,rampWitnessed=false;
    for(let i=0;i<limit;i++){
      const hud=await readHud(page);
      if(done(hud))return hud;
      const p=routes.standard,z=hud.z;
      let aim=p.line(z+9);
      if(z<crossing.finish){
        if(z<740)aim=p.line(z+11);
        else if(z<mill.start)aim=crossing.rampX;
        else aim=0;
      } else {
        const hazard=p.hazards.find(h=>z>=h.start+17 && z<h.z);
        if(hazard)aim=hazard.kind==='powder'?1.5:hazard.safe*5;
      }
      const rampLane=z>=740 && z<mill.start;
      const firstRampWitness=!rampWitnessed && rampLane;
      await sled.move(aim,firstRampWitness,rampLane);
      if(firstRampWitness)rampWitnessed=true;
      if(z>500)await evidence('mill-approach');
      if(z>905)await evidence('crossing-complete');
      if(z>1280)await evidence('sawmill-approach');
      if(z>1760)await evidence('canyon');
      if(z>2860)await evidence('avalanche');
      if(z>3540)await evidence('harbour');
      if(hud.go){
        await page.keyboard.press('ArrowUp');
        await sled.restart();
        rampWitnessed=false;
      }

      const rope=hud.action.includes('Трос');
      if(rope && !spaceHeld){
        await page.keyboard.down('Space');
        spaceHeld=true;
      }
      if(spaceHeld && (z>routes.standard.pine && z<1700 || z>=routes.standard.fork.lip-8)){
        await page.keyboard.up('Space');
        spaceHeld=false;
      }
      if(!rope && spaceHeld){
        await page.keyboard.up('Space');
        spaceHeld=false;
      }
      if(hud.action.includes('Арка')){
        await page.keyboard.press('Space');
      }
      await frame(page);
    }
    throw new Error(label+' did not complete; last HUD '+JSON.stringify(await readHud(page)));
  }
  // The first leg is the jump crossing: follow the opening line, move to the
  // compact ramp lane before the river and level the sled for the landing.
  await driveUntil(h=>h.z>crossing.finish+8,'jump crossing');
  let hud=await readHud(page);
  expect(hud.energy).toBeGreaterThanOrEqual(30);
  await evidence('after-river');

  // At the sawmill use the visible magnet once, hold the rope with Space,
  // release deliberately while the magnet holds the load, then leave by deck.
  await driveUntil(h=>h.crane,'crane parking',fps*30);
  hud=await readHud(page);
  const beforeMagnet=hud.energy;
  await evidence('crane-parked');
  await page.keyboard.press('KeyE');
  await frame(page,.3);
  hud=await readHud(page);
  expect(hud.energy).toBe(beforeMagnet-30);
  await page.keyboard.down('Space');
  for(let i=0;i<fps*6;i++){
    await frame(page);
    hud=await readHud(page);
    if(hud.craneStatus.includes('Магнит держит')||hud.craneStatus.includes('Попадёшь'))break;
  }
  await frame(page,.45);
  await page.keyboard.up('Space');
  await frame(page,1.2);
  hud=await readHud(page);
  expect(hud.craneStatus).toContain('Настил лёг');
  await evidence('crane-placed');
  await page.keyboard.press('ArrowUp');
  await frame(page,.4);

  // Continue as a player: line, hazards, pine/ring rope gestures and the
  // avalanche sprint line. Do not use checkpoints or writes to the order.
  await driveUntil(h=>h.socket,'socket parking');
  hud=await readHud(page);
  await evidence('socket');
  expect(hud.energy).toBeGreaterThanOrEqual(30);

  // Manual beacon start. The visible state text is the release cue; cancelling
  // is not involved in this successful attempt, so a single correct release
  // must connect and produce exactly one final receipt.
  await page.keyboard.down('Space');
  for(let i=0;i<fps*10;i++){
    await frame(page);
    hud=await readHud(page);
    if(hud.socketText.includes('Отпусти!'))break;
  }
  expect(hud.socketText).toContain('Отпусти!');
  await page.keyboard.up('Space');
  await frame(page,.5);
  await driveUntil(h=>h.result,'homecoming',fps*12);
  await evidence('finish');
  await expect(page.getByRole('heading',{name:'Маяк зажёгся!'})).toBeVisible();
  await expect(page.locator('.lt-modal')).toContainText('Прыжок · Эстакада · Мост');
  await expect(page.locator('.lt-modal')).toContainText(/Ты обогнал лавину|Ты укрылся под навесом/);
  await writeFile(output+'/ui-final-report.txt',await page.locator('.lt-modal').innerText());
  expect(faults).toEqual([]);
  await sled.end();
});
