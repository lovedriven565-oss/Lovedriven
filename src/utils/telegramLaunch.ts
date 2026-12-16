// The SDK reads Telegram's launch parameters during initialization. Load it
// before mounting inside a Mini App and keep standalone play self-contained.
export function telegramLaunch() {
  const launch=/(?:^|[?#&])tgWebApp(?:Data|Version|Platform|StartParam)=/.test(location.hash+location.search);
  let reopening=false;
  try {
    if(launch) sessionStorage.setItem('sanki:tg-launch','1');
    reopening=sessionStorage.getItem('sanki:tg-launch')==='1';
  } catch { /* Restricted WebView storage. The launch parameters still work. */ }
  const embedded='TelegramWebviewProxy' in window || window.self!==window.top;
  if(window.Telegram?.WebApp || !(launch || reopening || embedded)) return Promise.resolve();
  return new Promise<void>(resolve=>{
    const sdk=document.createElement('script');
    sdk.src='https://telegram.org/js/telegram-web-app.js';
    // A blocked CDN must not leave the Mini App on an empty page.
    const timer=window.setTimeout(resolve,3000);
    sdk.onload=sdk.onerror=()=>{
      window.clearTimeout(timer);
      resolve();
    };
    document.head.append(sdk);
  });
}
