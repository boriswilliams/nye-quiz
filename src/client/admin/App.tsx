import { useCallback, useEffect, useState } from 'react';
import type { AdminCommand, AdminView } from '../../shared/types';
import { MuteButton } from '../shared/sfx';
import { RunContext, send, socket } from './api';
import { Editor } from './Editor';
import { JoinPanel } from './JoinPanel';
import { Live } from './Live';
import { Teams } from './Teams';

const TABS = ['Live', 'Questions', 'Log'] as const;

export function App() {
  const [view, setView] = useState<AdminView | null>(null);
  const [online, setOnline] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Live');
  const [joinOpen, setJoinOpen] = useState(false);
  const [error, setError] = useState('');
  const [address, setAddress] = useState('');

  useEffect(() => {
    socket.on('view', setView);
    socket.on('connect', () => setOnline(true));
    socket.on('disconnect', () => setOnline(false));
    return () => { socket.off(); };
  }, []);
  const run = useCallback(async (cmd: AdminCommand) => {
    const r = await send(cmd);
    setError(r.ok ? '' : r.error ?? 'Something went wrong.');
    return r;
  }, []);

  if (!view) return <main className="loading"><h1>Connecting to the quiz…</h1></main>;
  // Falls back if the chosen network goes away.
  const host = view.addresses.find((a) => a.address === address)?.address ?? view.addresses[0]?.address ?? 'localhost';
  const base = `http://${host}:${view.playerPort}`;

  return (
    <RunContext.Provider value={run}>
      <header className="bar-top">
        <h1>Pub Quiz</h1>
        <nav>{TABS.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}</nav>
        <MuteButton />
        <button className="btn brass" onClick={() => setJoinOpen(true)}>Show join QR code</button>
      </header>
      {!online && <p className="banner" role="alert">The quiz server has stopped. Restart it and this page will reconnect.</p>}
      {error && <p className="banner" role="alert">{error}<button onClick={() => setError('')}>Dismiss</button></p>}
      <div className="layout">
        <main>
          {/* Stays mounted so sounds still play on the other tabs. */}
          <div className="tab" hidden={tab !== 'Live'}><Live view={view} base={base} /></div>
          {tab === 'Questions' && <Editor view={view} />}
          {tab === 'Log' && (
            <section className="card"><h2>What's happened</h2>
              <ul className="log">{view.log.map((l, i) => <li key={i}><time>{new Date(l.at).toLocaleTimeString('en-GB')}</time>{l.text}</li>)}</ul>
              <button className="btn danger" onClick={() => {
                if (confirm('Start a new game? This removes every team and score. A backup of this game is kept in the data folder.')) void run({ type: 'reset' });
              }}>Start a new game</button>
            </section>
          )}
        </main>
        <Teams view={view} base={base} />
      </div>
      {joinOpen && <JoinPanel view={view} base={base} host={host} onHost={setAddress} onClose={() => setJoinOpen(false)} />}
    </RunContext.Provider>
  );
}
