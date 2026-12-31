import { useState } from 'react';
import { MAX_NAME, NOBODY, PASS, POWERS, type AdminPlayer, type AdminView, type Power } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { useRun } from './api';
import { Qr } from './Qr';

export function Players({ view, base }: { view: AdminView; base: string }) {
  const run = useRun();
  const [openId, setOpenId] = useState<string | null>(null);
  const inQuestion = ['open', 'reveal', 'scores'].includes(view.stage);
  const offline = view.players.filter((t) => !t.connected).length;
  const { people } = view.quiz;
  return (
    <section className="card players">
      <h2>Players ({view.players.length})</h2>
      <p className="muted">{view.players.length === 0 ? 'Nobody has joined yet.' : offline ? `${offline} offline. They reconnect on their own when their phone wakes up.` : 'Everyone is connected.'}</p>
      {people.length > 0 && view.players.length > 0 && <p className="muted">Pick who each player really is, so they sit out the questions about them.</p>}
      <ul>
        {view.players.map((t) => (
          <li key={t.id}>
            <button className="player" aria-expanded={openId === t.id} onClick={() => setOpenId(openId === t.id ? null : t.id)}>
              <b>{t.rank}</b><Avatar name={t.name} size={36} />
              <span className="pname">{t.name}<small className={t.connected ? '' : 'off'}>{t.connected ? 'Online' : 'Offline'}{inQuestion ? ` · ${t.sitOut ? 'sitting out' : t.picks.every((p) => p !== null) ? 'answered' : 'no answer yet'}` : ''}</small>
                {(t.hit || t.multiplier > 1 || t.immune) && <small>{t.hit && `${POWERS[t.hit.power].emoji} from ${t.hit.by} `}{t.multiplier > 1 && `${t.multiplier}x points `}{t.immune && '🧊 protected'}</small>}
                {t.powers.some((p) => !p.used) && <small>{(Object.keys(POWERS) as Power[]).map((k) => [k, t.powers.filter((p) => p.power === k && !p.used).length] as const).filter(([, n]) => n).map(([k, n]) => `${POWERS[k].emoji}×${n}`).join('  ')}</small>}
              </span>
              <em>{t.score.toLocaleString('en-GB')}{t.lastPoints !== null && (view.stage === 'reveal' || view.stage === 'scores') && <small>{t.lastPoints >= 0 ? '+' : ''}{t.lastPoints}</small>}</em>
            </button>
            {people.length > 0 && (
              <label className="line who">Really
                <select value={t.person ?? ''} onChange={(e) => void run({ type: 'assign', playerId: t.id, person: e.target.value || null })}>
                  <option value="">Not picked</option>
                  {people.map((p) => {
                    const taken = view.players.find((x) => x.person === p && x.id !== t.id);
                    return <option key={p} value={p}>{p}{taken ? ` (now ${taken.name})` : ''}</option>;
                  })}
                </select>
              </label>
            )}
            {openId === t.id && <Manage player={t} view={view} base={base} canSet={inQuestion} onDone={() => setOpenId(null)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Manage({ player, view, base, canSet, onDone }: { player: AdminPlayer; view: AdminView; base: string; canSet: boolean; onDone: () => void }) {
  const run = useRun();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [name, setName] = useState(player.name);
  const q = view.quiz.rounds[view.roundIndex].questions[view.questionIndex];
  const adjust = async (sign: 1 | -1) => {
    const r = await run({ type: 'adjust', playerId: player.id, delta: sign * Math.abs(Number(points)), reason });
    if (r.ok) { setPoints(''); setReason(''); }
  };
  return (
    <div className="manage">
      <div className="line">
        <input type="number" inputMode="numeric" min="1" step="1" placeholder="Points" aria-label="Points" value={points} onChange={(e) => setPoints(e.target.value)} />
        <input placeholder="Reason" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="line">
        <button className="btn small" disabled={!points} onClick={() => void adjust(1)}>Add points</button>
        <button className="btn small" disabled={!points} onClick={() => void adjust(-1)}>Take off</button>
      </div>
      {player.adjustments.length > 0 && <ul className="adjustments">{player.adjustments.map((a, i) => <li key={i}>{a.delta > 0 ? '+' : ''}{a.delta} {a.reason}</li>)}</ul>}
      {canSet && !player.sitOut && q.parts.map((p, i) => (
        <label className="line" key={i}>{p.label || 'Answer'}
          <select value={player.picks[i] ?? ''} onChange={(e) => void run({ type: 'setPick', playerId: player.id, part: i, option: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">No answer</option>{player.picks[i] === PASS && <option value={PASS}>Passed</option>}{p.options.map((o, oi) => <option key={oi} value={oi}>{o}</option>)}<option value={NOBODY}>Nobody knows paddle</option>
          </select>
        </label>
      ))}
      <div className="line wrap">Power-ups
        {player.powers.filter((p) => !p.used).map((p) => (
          <button key={p.id} className="btn small" aria-label={`Take ${POWERS[p.power].name} away`} onClick={() => void run({ type: 'takePower', playerId: player.id, powerId: p.id })}>{POWERS[p.power].emoji} ✕</button>))}
        <select aria-label="Give a power-up" value="" onChange={(e) => void run({ type: 'givePower', playerId: player.id, power: e.target.value as Power })}>
          <option value="">Give one…</option>{(Object.keys(POWERS) as Power[]).map((k) => <option key={k} value={k}>{POWERS[k].name}</option>)}
        </select>
      </div>
      <div className="line">
        <input aria-label="Name" maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn small" disabled={!name.trim() || name === player.name} onClick={() => void run({ type: 'rename', playerId: player.id, name })}>Rename</button>
      </div>
      <div className="line wrap">
        <button className="btn small" onClick={() => void run({ type: 'rejoin', playerId: player.id })}>{player.rejoinCode ? 'New rejoin code' : 'Move to another phone'}</button>
        <button className="btn small danger" onClick={() => {
          if (confirm(`Remove ${player.name}? Their score is lost.`)) void run({ type: 'remove', playerId: player.id }).then((r) => { if (r.ok) onDone(); });
        }}>Remove</button>
      </div>
      {player.rejoinCode && (
        <div className="rejoin"><Qr url={`${base}/r/${player.rejoinCode}`} size={230} />
          <p>Scan with the new phone. Works once.<br /><strong>{base}/r/{player.rejoinCode}</strong></p></div>
      )}
    </div>
  );
}
