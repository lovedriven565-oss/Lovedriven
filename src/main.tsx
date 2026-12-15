import {createRoot} from 'react-dom/client';
import {telegramLaunch} from './utils/telegramLaunch';
import './index.css';

const root = createRoot(document.getElementById('root')!);
const query = new URLSearchParams(location.search);
const lanterns = query.get('track') === 'lanterns';
const ready = telegramLaunch();
if (lanterns && query.get('order') === 'beacon' && !query.has('practice') &&
    !query.has('beat') && !/^#(duel|coop)=/.test(location.hash)) {
  void Promise.all([ready,import('./lanterns/Delivery')]).then(([, { Delivery }]) => root.render(<Delivery />));
} else if (lanterns) {
  void Promise.all([ready,import('./lanterns/LanternTrail')]).then(([, { LanternTrail }]) => root.render(<LanternTrail />));
} else {
  void ready.then(() => import('./App')).then(({ default: App }) => root.render(<App />));
}
