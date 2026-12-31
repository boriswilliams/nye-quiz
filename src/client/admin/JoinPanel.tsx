import { useEffect, useState } from 'react';
import type { AdminView } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { useRun } from './api';
import { Qr } from './Qr';
import { WifiCard } from './Wifi';

const fit = () => Math.round(Math.max(220, Math.min(window.innerWidth - 48, window.innerHeight - 260, 560)));

/** Safe to show the room: no answers on it. */
export function JoinPanel({ view, base, host, onHost, onClose }: { view: AdminView; base: string; host: string; onHost: (a: string) => void; onClose: () => void }) {
  const run = useRun();
  const [size, setSize] = useState(fit);
  useEffect(() => {
    const resize = () => setSize(fit());
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('keydown', key); };
  }, [onClose]);
  return (
    <div className="join-panel" role="dialog" aria-modal="true" aria-label="Join the quiz">
      <h1>Scan to play</h1>
      <Qr url={`${base}/`} size={size} />
      <p className="url">{base}</p>
      {view.wifi ? <WifiCard wifi={view.wifi} size={120} /> : <p>Join the same Wi-Fi first.</p>}
      <div className="faces">{view.players.map((t) => <span key={t.id}><Avatar name={t.name} size={32} />{t.name}</span>)}</div>
      <footer>
        {view.addresses.length > 1 && host !== location.hostname && (
          <label>Network <select value={host} onChange={(e) => onHost(e.target.value)}>
            {view.addresses.map((a) => <option key={a.address} value={a.address}>{a.name} ({a.address})</option>)}
          </select></label>
        )}
        <label><input type="checkbox" checked={view.joinLocked} onChange={(e) => void run({ type: 'joinLock', locked: e.target.checked })} /> Stop new players joining</label>
        <button className="btn brass" onClick={onClose}>Close</button>
      </footer>
    </div>
  );
}

/** The host link carries the key, so it is only shown on request, never on the join screen. */
export function HostLink({ base, view, open }: { base: string; view: AdminView; open?: boolean }) {
  const [shown, setShown] = useState(!!open);
  const url = `${base}/host#${view.key}`;
  return (
    <section className="card">
      <h2>Host from {open ? 'your' : 'another'} phone</h2>
      <p className="muted">Anyone who scans this can see the answers. Keep it to yourself. Your phone stays signed in after a restart.</p>
      {shown ? <>
        <div className="centre"><Qr url={url} size={Math.min(300, window.innerWidth - 80)} /></div>
        <p className="url small">{url}</p>
        {!open && <button className="btn" onClick={() => setShown(false)}>Hide</button>}
      </> : <button className="btn" onClick={() => setShown(true)}>Show host QR code</button>}
    </section>
  );
}
