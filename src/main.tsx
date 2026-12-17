import {createRoot} from 'react-dom/client';
import {telegramLaunch} from './utils/telegramLaunch';
import {launchMode} from './utils/launchMode';
import './index.css';

const root = createRoot(document.getElementById('root')!);
const query = new URLSearchParams(location.search);
const hash = location.hash;

async function start() {
  await telegramLaunch();
  const mode = launchMode(query, hash, window.Telegram?.WebApp?.initDataUnsafe?.start_param,
    import.meta.env.VITE_BEACON_HOME !== '0');
  if (mode === 'delivery' || mode === 'adventure' || mode === 'journey') {
    const { Delivery } = await import('./lanterns/Delivery');
    root.render(<Delivery adventure={mode==='journey'?'journey':mode==='adventure'} />);
  } else if (mode === 'trail') {
    const { LanternTrail } = await import('./lanterns/LanternTrail');
    root.render(<LanternTrail />);
  } else {
    const { default: App } = await import('./App');
    root.render(<App />);
  }
}

void start();
