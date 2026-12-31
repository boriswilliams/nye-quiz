import { useEffect, useState } from 'react';
import { POWERS, type PlayerView, type Power } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { play } from '../shared/sfx';
import { useCountdown } from '../shared/useCountdown';

export type UsePower = (power: Power, targetId: string | null, done: (error?: string) => void) => void;

/** Bar along the bottom with everything the player has won. */
export function PowerBar({ view, onUse }: { view: PlayerView; onUse: UsePower }) {
  const [picking, setPicking] = useState<Power | null>(null);
  const [error, setError] = useState('');
  const time = useCountdown(view.timer);
  const choosing = view.stage === 'preview' && !view.paused;
  const question = view.question?.id;
  useEffect(() => { setPicking(null); setError(''); }, [choosing, question]);
  if (!view.powers.length || view.stage === 'lobby' || view.stage === 'final') return null;

  const use = (power: Power, target: string | null) => onUse(power, target, (e) => {
    setError(e ?? '');
    if (e) return;
    play('throw');
    setPicking(null);
  });
  const current = picking && view.powers.find((p) => p.power === picking);
  // Slim while it can't be used, so it stays out of the way of the answers.
  if (view.stage !== 'preview') return (
    <div className="powerbar slim" role="region" aria-label="Your power-ups">
      {view.powers.map((p) => <span key={p.power} aria-label={`${POWERS[p.power].name}, ${p.ready + p.waiting}`}>{POWERS[p.power].emoji} ×{p.ready + p.waiting}</span>)}
    </div>
  );
  return (
    <div className="powerbar" role="region" aria-label="Your power-ups">
      {error && <p className="error" role="alert">{error}</p>}
      {choosing && current && current.ready > 0 && !current.armed && (
        <div className="picker">
          <p><strong>{POWERS[current.power].name}.</strong> {POWERS[current.power].how}{view.timer && <strong className="left"> {time.seconds}s left</strong>}</p>
          {POWERS[current.power].attack
            ? <div className="victims">{view.targets.map((t) => (
              <button key={t.id} disabled={!!t.blocked} onClick={() => use(current.power, t.id)}><Avatar name={t.name} size={34} /><span>{t.name}{t.blocked && <small>{t.blocked}</small>}</span></button>))}</div>
            : <button className="btn" onClick={() => use(current.power, null)}>Use it on this question</button>}
          <button className="btn plain" onClick={() => setPicking(null)}>Save it for later</button>
        </div>
      )}
      <div className="held">
        {view.powers.map((p) => {
          const info = POWERS[p.power];
          const count = p.ready + p.waiting;
          return (
            <button key={p.power} className={`power ${p.armed ? 'armed' : ''}`} aria-expanded={picking === p.power}
              disabled={!choosing || !p.ready || !!p.armed} onClick={() => setPicking(picking === p.power ? null : p.power)}>
              <i aria-hidden="true">{info.emoji}</i>
              <span>{info.name}{count > 0 && ` ×${count}`}
                <small>{p.armed ? (p.armed === 'on' ? 'Active now' : `On ${p.armed}`) : !p.ready ? (p.power === 'cold' ? 'For risky questions' : 'From next round') : choosing ? 'Tap to use' : 'Ready'}</small></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Replaces the question for a player who has been hit. */
export function Hit({ by }: { by: string }) {
  return (
    <main className="screen centre hit poo">
      <div className="splats" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i}>💩</i>)}</div>
      <h1>Oo smelly boy, you've got poo all over you!</h1>
      <p className="lead">{by} flicked it at you. You miss this question.</p>
    </main>
  );
}

/** Replaces the question for the player it's about. */
export function SitOut() {
  return (
    <main className="screen centre">
      <div className="emoji" aria-hidden="true">🙈</div>
      <h1>This one's about you</h1>
      <p className="lead">Sit tight while everyone else answers. You'll see how well they know you.</p>
    </main>
  );
}
