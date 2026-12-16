import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const localBrowser=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const baseURL='http://127.0.0.1:4173';

export default defineConfig({
  testDir:'./tests/browser',
  workers:1,
  timeout:180_000,
  expect:{timeout:30_000},
  use:{
    baseURL,viewport:{width:390,height:800},hasTouch:true,isMobile:true,
    screenshot:'only-on-failure',
    launchOptions:{executablePath:localBrowser,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage',
      ...(process.env.SANKI_ANGLE==='gl-egl'?['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist']:[])]},
  },
  webServer:{
    command:'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url:baseURL,
  },
});
