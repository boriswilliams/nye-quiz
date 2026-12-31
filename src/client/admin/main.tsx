import { createRoot } from 'react-dom/client';
import '../shared/base.css';
import './admin.css';
import { App } from './App';
import { Intro } from './Intro';
import { Screen } from './Screen';

// The same page runs the host's phone (/host), the big screen on the computer (/screen) and its cold open (/intro).
const page = location.pathname;
createRoot(document.getElementById('root')!).render(page.startsWith('/screen') ? <Screen /> : page.startsWith('/intro') ? <Intro /> : <App />);
