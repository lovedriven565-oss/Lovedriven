import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const root = createRoot(document.getElementById('root')!);
const query = new URLSearchParams(location.search);
const lanterns = query.get('track') === 'lanterns';
if (lanterns && query.get('order') === 'beacon' && !query.has('practice') &&
    !query.has('beat') && !/^#(duel|coop)=/.test(location.hash)) {
  void import('./lanterns/Delivery').then(({ Delivery }) => root.render(<Delivery />));
} else if (lanterns) {
  void import('./lanterns/LanternTrail').then(({ LanternTrail }) => root.render(<LanternTrail />));
} else {
  root.render(<App />);
}
