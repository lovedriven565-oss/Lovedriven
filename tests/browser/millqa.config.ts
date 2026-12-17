import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// QA-only port: 4173 can be occupied by another worktree on the shared box.
const localBrowser=process.env.SANKI_CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
const baseURL='http://127.0.0.1:4174';
export default defineConfig({
  testDir:'.',workers:1,timeout:300_000,expect:{timeout:30_000},
  use:{baseURL,viewport:{width:390,height:800},hasTouch:true,isMobile:true,screenshot:'only-on-failure',
    launchOptions:{executablePath:localBrowser,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']}},
  webServer:{command:'npm run build && npm run preview -- --host 127.0.0.1 --port 4174 --strictPort --bypass-lock',url:baseURL},
});
