import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const root = createRoot(document.getElementById('root')!);
if (new URLSearchParams(location.search).get('track') === 'lanterns') {
  void import('./lanterns/LanternTrail').then(({ LanternTrail }) => root.render(<LanternTrail />));
} else {
  root.render(<App />);
}
