import { test, expect } from '@playwright/test';

const order='/?track=lanterns&run=bridge&order=beacon';

test.beforeEach(async({context})=>{
  // Do not require a bot token or connect to a real Telegram account.
  await context.route('https://telegram.org/js/telegram-web-app.js*',route=>
    route.fulfill({contentType:'text/javascript',body:`
      window.calls=[];
      window.Telegram={WebApp:{
        version:'8.0',ready:()=>calls.push('ready'), expand:()=>calls.push('expand'),
        disableVerticalSwipes:()=>calls.push('disableVerticalSwipes'),
        requestFullscreen:()=>calls.push('fullscreen'),lockOrientation:mode=>calls.push(mode),
        BackButton:{
          show:()=>calls.push('show'),hide:()=>calls.push('hide'),
          onClick:fn=>window.simulateBack=fn,
          offClick:fn=>{if(window.simulateBack===fn)window.simulateBack=null}
        }
      }};
    `}));
});

test('solo · touch, sound, pause, clean restart and route change',async({page})=>{
  const faults:string[]=[];
  page.on('pageerror',error=>faults.push(error.message));
  page.on('console',message=>{if(message.type()==='error')faults.push(message.text())});
  await page.goto(order+'#tgWebAppVersion=8.0&tgWebAppPlatform=android');
  await expect(page.getByRole('button',{name:'Начать спуск'})).toBeEnabled();
  expect(await page.evaluate('window.calls')).toEqual(expect.arrayContaining(
    ['ready','expand','disableVerticalSwipes','fullscreen','portrait','show']));
  const longRoute=page.getByRole('button',{name:'Дальний · 5,5 км',exact:true});
  await longRoute.tap();
  await expect(longRoute).toHaveAttribute('aria-pressed','true');
  await expect(page).toHaveURL(/route=long/);
  await page.getByRole('button',{name:'Начать спуск'}).tap();
  await expect(page.locator('.lt-status')).toContainText(/5[0-5]\d\d м/);
  await page.getByLabel('Выключить звук').tap();
  await expect(page.getByLabel('Включить звук')).toBeVisible();
  await page.evaluate('window.simulateBack()');
  await expect(page.getByRole('heading',{name:'Пауза'})).toBeVisible();
  await page.evaluate('window.simulateBack()');
  await expect(page.getByLabel('Пауза')).toBeVisible();
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await expect(page.getByText('Продолжить')).toBeVisible();
  await page.getByRole('button',{name:'Ещё раз'}).tap();
  await expect(page.locator('.lt-velocity')).toContainText('100%');
  await expect(page.locator('.sparks b')).toHaveText('0');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Продолжить')).toBeVisible();
  await page.reload();
  await expect(longRoute).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Начать спуск'}).tap();
  await expect(page.getByLabel('Включить звук')).toBeVisible();
  expect(faults).toEqual([]);
});

test.describe('crew',()=>{
// Keep the full CSS viewport and all input events. Two software WebGL
// contexts on a CI worker need a smaller framebuffer for the live run.
test.use({deviceScaleFactor:.35});
test('two windows share one pilot, one navigator and a pause',async({page,context})=>{
  test.setTimeout(420_000);
  const room=order+'&localCrew=browser-test';
  const navigator=await context.newPage();
  const faults:string[]=[];
  for(const tab of [page,navigator]) tab.on('pageerror',error=>faults.push(error.message));
  await Promise.all([page.goto(room),navigator.goto(room+'&seat=nav')]);
  await expect(navigator.getByText('Ждём пилота')).toBeDisabled();
  await page.getByRole('button',{name:'Начать спуск'}).click();
  await expect(navigator.locator('.lt-velocity')).toContainText('Первый след');
  await expect(navigator.locator('.lt-status')).toContainText(/\d+ м/);
  await expect(navigator.getByLabel('Пауза')).toHaveCount(0);
  await page.getByLabel('Пауза').click();
  await expect(navigator.getByRole('heading',{name:'Пауза'})).toBeVisible();
  await page.getByText('Продолжить').click();
  await expect(navigator.locator('.lt-velocity')).toContainText('100%');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Ещё раз'}).click();
  await expect(navigator.locator('.sparks b')).toHaveText('0');
  // Let both clients play through to the first free hook. The navigator
  // holds it, and only the pilot's authoritative simulation can accept it.
  await Promise.all([page,navigator].map(tab=>tab.setViewportSize({width:240,height:480})));
  await expect(navigator.locator('.lt-action')).toContainText('Трос',{timeout:320_000});
  await expect(page.locator('.lt-action')).toHaveCount(0);
  await navigator.keyboard.down('Space');
  await expect(page.getByText('Держи трос до выхода')).toBeVisible({timeout:10_000});
  await navigator.keyboard.up('Space');
  await expect(page.getByText('Держи трос до выхода')).toHaveCount(0);
  await expect(page.locator('.lt-status')).toContainText(/м/);
  expect(faults).toEqual([]);
  await navigator.close();
});
});
