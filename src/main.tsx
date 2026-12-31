import {createRoot} from 'react-dom/client';
import {initTauriBridge} from './services/tauriBridge';
import App from './App.tsx';
import './index.css';

initTauriBridge();
createRoot(document.getElementById('root')!).render(<App />);
