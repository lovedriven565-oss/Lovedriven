import { test,expect } from '@playwright/test';

test.use({deviceScaleFactor:.25});
test('crew · controlled ticks, pointer cancellation, blur and stale commands after pause',async({page,context})=>{
  test.setTimeout(420_000);
  const room='/?track=lanterns&run=bridge&order=beacon&localCrew=clock';
  const mate=await context.newPage();
  const errors:string[]=[];
  for(const tab of [page,mate]){
    tab.on('pageerror',err=>errors.push(err.message));
    await tab.setViewportSize({width:320,height:640});
  }
  // Both pages share one browser clock. Advance twice at a boundary so
  // the peer can receive the broadcast and render it on its next RAF.
  // The clock controls simulation speed without changing the order,
  // jumping between checkpoints or skipping any 1/120 s physics steps.
  const at=new Date('2026-01-01T10:00:00Z');
  await page.clock.install({time:at});
  await page.clock.pauseAt(new Date(at.getTime()+10_000));
  await Promise.all([page.goto(room),mate.goto(room+'&seat=nav')]);
  await expect(mate.getByText('Ждём пилота')).toBeDisabled();
  await page.getByRole('button',{name:'Начать спуск'}).click();
  await expect(page.locator('.lt-status')).toBeVisible();
  await page.clock.fastForward(100);
  await page.clock.fastForward(60);
  await expect(mate.locator('.lt-velocity')).toContainText('Первый след');
  await page.evaluate(()=>{
    const log=new BroadcastChannel('delivery:clock:standard');
    log.onmessage=({data})=>{
      if(data.type==='input')sessionStorage.setItem('test-packet',JSON.stringify(data));
    };
  });
  const action=mate.locator('.lt-action');
  for(let i=0;i<195;i++){
    await page.clock.fastForward(145);
    if(i>165 && (await action.allTextContents()).some(s=>s.includes('Трос')))break;
  }
  await expect(action).toContainText('Трос');
  const box=await action.boundingBox();
  const touch=await context.newCDPSession(mate);
  async function press(){
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
      {x:Math.round(box!.x+box!.width/2),y:Math.round(box!.y+box!.height/2)}]});
  }
  async function command(held:boolean){
    await expect.poll(()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-packet')||'null')?.held)).toBe(held);
    await page.clock.fastForward(60);
  }
  const taut=page.getByText('Держи трос до выхода');
  await press();
  await command(true);
  await expect(taut).toBeVisible();
  await touch.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await command(false);
  await expect(taut).toHaveCount(0);
  await mate.keyboard.down('Space');
  await command(true);
  await expect(taut).toBeVisible();
  await mate.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await command(false);
  await mate.keyboard.up('Space');
  await expect(taut).toHaveCount(0);
  await mate.keyboard.down('Space');
  await command(true);
  const old=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('test-packet')!));
  await page.keyboard.press('Escape');
  await page.clock.fastForward(60);
  await expect(mate.getByRole('heading',{name:'Пауза'})).toBeVisible();
  await page.keyboard.press('Escape');
  await mate.keyboard.up('Space');
  await mate.evaluate(packet=>{
    const log=new BroadcastChannel('delivery:clock:standard');
    log.postMessage({...packet,seq:123456,pressed:'pine',held:true});
    log.close();
  },old);
  await page.clock.fastForward(130);
  await expect(page.locator('.lt-status')).toBeVisible();
  await expect(taut).toHaveCount(0);
  expect(errors).toEqual([]);
  await mate.close();
});
