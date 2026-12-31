import { createRoot } from 'react-dom/client';
import '../shared/base.css';
import './admin.css';
import { App } from './App';
import { Screen } from './Screen';

// The same page runs the host's phone (/host) and the big screen on the computer (/screen).
createRoot(document.getElementById('root')!).render(location.pathname.startsWith('/screen') ? <Screen /> : <App />);
