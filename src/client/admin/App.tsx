import { useCallback, useEffect, useState } from 'react';
import type { AdminCommand, AdminView } from '../../shared/types';
import { RunContext, isQuizComputer, send, socket } from './api';
import { Editor } from './Editor';
import { HostLink, JoinPanel } from './JoinPanel';
import { Live } from './Live';
import { Players } from './Players';

const TABS = ['Live', 'Players', 'Questions', 'More'] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const [view, setView] = useState<AdminView | null>(null);
  const [online, setOnline] = useState(false);
  const [locked, setLocked] = useState(false);
  const [tab, setTab] = useState<Tab>('Live');
  const [joinOpen, setJoinOpen] = useState(false);
  const [error, setError] = useState('');
  const [address, setAddress] = useState('');

  useEffect(() => {
    socket.on('view', setView);
    socket.on('connect', () => { setOnline(true); setLocked(false); });
    socket.on('disconnect', () => setOnline(false));
    socket.on('connect_error', (e) => { if (e.message === 'wrong key') { setLocked(true); socket.disconnect(); } });
    return () => { socket.off(); };
  }, []);
  const run = useCallback(async (cmd: AdminCommand) => {
    const r = await send(cmd);
    setError(r.ok ? '' : r.error ?? 'Something went wrong.');
    return r;
  }, []);

  if (locked) return (
    <main className="loading"><h1>Not signed in</h1>
      <p>Scan the host QR code on the quiz computer's big screen with this phone. If it's hidden, press H on the computer's keyboard.</p>
    </main>
  );
  if (!view) return <main className="loading"><h1>Connecting to the quiz…</h1></main>;
  // A phone that got here already knows a working address. The computer picks one, falling back if it goes away.
  const host = !isQuizComputer ? location.hostname
    : view.addresses.find((a) => a.address === address)?.address ?? view.addresses[0]?.address ?? 'localhost';
  const base = `http://${host}:${view.port}`;
  const unassigned = view.players.filter((p) => !p.person).length;

  return (
    <RunContext.Provider value={run}>
      <header className="bar-top">
        <h1>Host</h1>
        <button className="btn brass" onClick={() => setJoinOpen(true)}>Join QR</button>
      </header>
      <nav className="tabs">{TABS.map((t) => (
        <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
          {t}{t === 'Players' && <small>{view.players.length}{unassigned > 0 && view.quiz.people.length > 0 ? ` · ${unassigned} to match` : ''}</small>}
        </button>
      ))}</nav>
      {!online && <p className="banner" role="alert">Can't reach the quiz. Check the computer is on and this phone is on the same Wi-Fi.</p>}
      {error && <p className="banner" role="alert">{error}<button onClick={() => setError('')}>OK</button></p>}
      <main className="page">
        {isQuizComputer && tab === 'Live' && <HostLink base={base} view={view} open />}
        {tab === 'Live' && <Live view={view} base={base} onPlayers={() => setTab('Players')} />}
        {tab === 'Players' && <Players view={view} base={base} />}
        {tab === 'Questions' && <Editor view={view} />}
        {tab === 'More' && <>
          <HostLink base={base} view={view} />
          <section className="card"><h2>What's happened</h2>
            <ul className="log">{view.log.map((l, i) => <li key={i}><time>{new Date(l.at).toLocaleTimeString('en-GB', { timeStyle: 'short' })}</time>{l.text}</li>)}</ul>
            <button className="btn danger" onClick={() => {
              if (confirm('Start a new game? This removes every player and score. A backup of this game is kept in the data folder.')) void run({ type: 'reset' });
            }}>Start a new game</button>
          </section>
        </>}
      </main>
      {joinOpen && <JoinPanel view={view} base={base} host={host} onHost={setAddress} onClose={() => setJoinOpen(false)} />}
    </RunContext.Provider>
  );
}
