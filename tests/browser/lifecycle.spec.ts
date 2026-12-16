import { expect,test,type Page } from '@playwright/test';

test.use({viewport:{width:320,height:568},deviceScaleFactor:.35,reducedMotion:'reduce'});

async function manualClock(page:Page){
  const at=new Date('2026-12-16T13:00:00Z');
  await page.clock.install({time:at});
  await page.clock.pauseAt(new Date(at.getTime()+10_000));
}

async function start(page:Page){
  await page.getByRole('button',{name:'Начать спуск'}).tap();
  await expect(page.locator('.lt-status')).toBeVisible({timeout:180_000});
  await page.clock.fastForward(18);
}

// Use actual WebGL contexts, keeping references to the retired ones so that
// the browser cannot pass the test just by collecting the detached canvases.
test('lifecycle · five entries, restore lost GPU, pause on hide and preserve classic records',async({page})=>{
  test.setTimeout(800_000);
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  const cdp=await page.context().newCDPSession(page);
  await manualClock(page);
  await page.addInitScript(()=>{
    localStorage.setItem('lanterns-best-bridge','31.31');
    localStorage.setItem('lanterns-v41-best-full','94.04');
    localStorage.setItem('sanki:beacon:muted','1');
  });
  await page.goto('/');
  const heaps:number[]=[];
  for(let i=0;i<5;i++){
    await start(page);
    const gl=await page.locator('.delivery canvas').evaluateHandle(
      (canvas:HTMLCanvasElement)=>canvas.getContext('webgl2')!);
    await expect(page.getByLabel('Включить звук')).toBeVisible();
    await expect(page.locator('.sparks b')).toHaveText('0');
    await expect(page.locator('.lt-velocity')).toContainText('100%');
    await expect(page.locator('.lt-status')).toContainText(i%2?/55\d\d м/:/3[89]\d\d м/);
    await page.clock.fastForward(135);
    await page.clock.fastForward(135);
    if(i===1){
      const extension=await gl.evaluateHandle(context=>context.getExtension('WEBGL_lose_context')!);
      await extension.evaluate(ext=>ext.loseContext());
      await expect(page.getByRole('status')).toContainText('Восстанавливаем графику');
      await extension.evaluate(ext=>ext.restoreContext());
      await extension.dispose();
      await expect(page.getByRole('status')).toHaveCount(0);
      await page.clock.fastForward(35);
      await expect(page.getByText('Продолжить')).toBeVisible();
      await page.getByText('Продолжить').tap();
      await page.clock.fastForward(35);
      expect(await gl.evaluate(context=>context.isContextLost())).toBe(false);
      await expect(page.locator('.lt-status')).toBeVisible();
    }
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByText('Продолжить')).toBeVisible();
    const remaining=await page.locator('.receipt-head').textContent();
    await page.clock.fastForward(30_000);
    await page.evaluate(()=>{
      Reflect.deleteProperty(document,'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('.receipt-head')).toHaveText(remaining!);
    await page.getByText('К выбору маршрута').tap();
    await expect(page.locator('.dispatch')).toBeVisible();
    await expect(page.locator('.dispatch-best')).toHaveCount(0);
    await page.getByRole('button',{name:i%2?/Обычный ·/:/Дальний ·/}).tap();
    await expect.poll(()=>gl.evaluate(context=>context.isContextLost())).toBe(true);
    await gl.dispose();
    await cdp.send('HeapProfiler.collectGarbage');
    const usage=await cdp.send('Runtime.getHeapUsage');
    heaps.push(Math.round(usage.usedSize/1024/1024));
  }
  console.log('After route switches, JS heap MiB',heaps);
  expect(await page.evaluate(()=>[localStorage.getItem('lanterns-best-bridge'),
    localStorage.getItem('lanterns-v41-best-full')])).toEqual(['31.31','94.04']);
  expect(errors).toEqual([]);
});

test('delivery · recover from missing assets and keep playing without persistent storage',async({page})=>{
  test.setTimeout(480_000);
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  await manualClock(page);
  await page.addInitScript(()=>{
    for(const method of ['getItem','setItem','removeItem']){
      Object.defineProperty(Storage.prototype,method,{value(){
        throw new DOMException('Storage disabled','SecurityError');
      }});
    }
  });
  await page.route('**/models/beacon/02-generator.glb',route=>route.abort(),{times:1});
  await page.goto('/');
  await expect(page.getByText(/Не удалось загрузить трассу/)).toBeVisible({timeout:90_000});
  let optionalFailed=false;
  await page.route('**/models/beacon/19-sluice.glb',route=>{
    optionalFailed=true;
    return route.abort();
  });
  await page.getByText('Загрузить заново').tap();
  await expect(page.getByText('Начать спуск')).toBeVisible();
  await start(page);
  await page.getByLabel('Выключить звук').tap();
  await expect(page.getByLabel('Включить звук')).toBeVisible();
  for(let frame=0;frame<28;frame++)await page.clock.fastForward(125);
  await expect.poll(()=>optionalFailed).toBe(true);
  await expect(page.locator('.lt-status')).toContainText(/3[78]\d\d м/);
  await page.getByLabel('Пауза').tap();
  await expect(page.getByText('Продолжить')).toBeVisible();
  expect(errors).toEqual([]);
});
