import { useEffect, useState } from 'react';
import type { AdminView } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { useRun } from './api';
import { Qr } from './Qr';

/** Safe to turn towards the room: shows no answers. */
export function JoinPanel({ view, base, host, onHost, onClose }: { view: AdminView; base: string; host: string; onHost: (a: string) => void; onClose: () => void }) {
  const run = useRun();
  const fit = () => Math.max(260, Math.min(window.innerHeight - 210, window.innerWidth * 0.5, 640));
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
      <div className="join-main">
        <div><Qr url={`${base}/`} size={Math.round(size)} /></div>
        <div className="join-text">
          <h1>Scan to play</h1>
          <p>1. Join the Wi-Fi<br />2. Scan with one phone per team<br />3. Pick a name and picture</p>
          <p className="url">{base}</p>
          <div className="faces">{view.teams.map((t) => <span key={t.id}><Avatar name={t.name} photo={t.photoHidden ? null : t.photo} size={48} />{t.name}</span>)}</div>
        </div>
      </div>
      <footer>
        <label>Network <select value={host} onChange={(e) => onHost(e.target.value)}>
          {view.addresses.length === 0 && <option value="localhost">No network found</option>}
          {view.addresses.map((a) => <option key={a.address} value={a.address}>{a.name} ({a.address})</option>)}
        </select></label>
        <label><input type="checkbox" checked={view.joinLocked} onChange={(e) => void run({ type: 'joinLock', locked: e.target.checked })} /> Stop new teams joining</label>
        <button className="btn brass" onClick={onClose}>Close</button>
      </footer>
    </div>
  );
}
