import { expect,test,type Page } from '@playwright/test';

async function connection(page:Page, saveData=false){
  await page.addInitScript(saver=>{
    Object.defineProperty(navigator,'connection',{configurable:true,value:
      Object.assign(new EventTarget(),{effectiveType:'4g',downlink:8,saveData:saver})});
  },saveData);
}

test('home · a new guest can choose a route immediately, both films loop, slow devices use a poster',async({page})=>{
  const faults:string[]=[];
  page.on('pageerror',e=>faults.push(e.message));
  await connection(page);
  // A deliberately stalled scene chunk must not block route selection.
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve});
  await page.route('**/assets/scene-*.js',async route=>{
    await gate;
    await route.continue();
  });
  await page.goto('/');
  const start=page.getByRole('button',{name:'Начать спуск'});
  await expect(start).toBeEnabled();
  await expect(page.getByRole('heading',{name:/Генератор/})).toBeVisible();
  for(const [name,shot] of [['Обычный','mill'],['Дальний','bridge']]){
    const pick=page.getByRole('button',{name:new RegExp('^'+name+' ·')});
    await pick.tap();
    await expect(pick).toHaveAttribute('aria-pressed','true');
    const movie=page.locator('video');
    await expect(movie).toHaveAttribute('src','/films/beacon/'+shot+'.mp4');
    await expect(movie).toBeVisible();
    await expect(start).toBeEnabled();
    const flags=await movie.evaluate((v:HTMLVideoElement)=>[v.muted,v.playsInline,v.loop,v.duration,v.videoHeight]);
    expect(flags.slice(0,3)).toEqual([true,true,true]);
    expect(flags[3]).toBeGreaterThan(4.9);
    expect(flags[4]).toBeGreaterThan(720);
    await movie.evaluate(v=>{
      let loops=0;
      v.addEventListener('seeked',()=>v.dataset.loops=String(++loops));
    });
    await expect(movie).toHaveAttribute('data-loops','2',{timeout:17_000});
    await expect(movie).toBeVisible();
  }
  await expect(page).toHaveURL(/route=long/);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator('video')).not.toHaveAttribute('src',/.+/);
  await expect(page.locator('.dispatch img')).toBeVisible();
  for(const [width,height] of [[320,568],[390,800],[844,390],[1366,768]]){
    await page.setViewportSize({width,height});
    await expect(start).toBeInViewport({ratio:1});
    await expect(page.getByText('В обычный спуск')).toBeInViewport({ratio:1});
    await expect(page.locator('.dispatch .routes')).toBeInViewport({ratio:1});
  }
  await start.tap();
  await expect(page.getByText('Готовим сани…')).toBeVisible();
  release();
  expect(faults).toEqual([]);
});

test('data saver · no movie requests, explicit return to classic works',async({page})=>{
  await connection(page,true);
  const films:string[]=[];
  page.on('request',req=>{if(req.url().endsWith('.mp4')) films.push(req.url());});
  await page.goto('/');
  await expect(page.locator('.dispatch .film-mill img')).toBeVisible();
  await page.getByRole('button',{name:/Дальний ·/}).tap();
  await expect(page.locator('.dispatch .film-bridge img')).toBeVisible();
  expect(films).toEqual([]);
  await page.getByRole('button',{name:'В обычный спуск'}).tap();
  await expect(page).toHaveURL(/mode=classic/);
  await expect(page.locator('#root canvas').first()).toBeVisible();
  await expect(page.locator('.delivery')).toHaveCount(0);
});

test('older links · both versions and team practice still open their original screens',async({page})=>{
  for(const [query,title] of [['feel=4.1','Лисий мост'],['feel=5','Лисий мост'],['practice=team','Два огня · тренировка']]){
    await page.goto('/?track=lanterns&run=bridge&'+query);
    await expect(page.getByRole('heading',{name:title})).toBeVisible();
    await expect(page.locator('.delivery')).toHaveCount(0);
  }
});
