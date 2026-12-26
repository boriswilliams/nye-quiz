import { useState } from 'react';
import { MAX_NAME, PASS, POWERS, type AdminTeam, type AdminView, type Power } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { useRun } from './api';
import { Qr } from './Qr';

export function Teams({ view, base }: { view: AdminView; base: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const inQuestion = ['open', 'reveal', 'scores'].includes(view.stage);
  const offline = view.teams.filter((t) => !t.connected).length;
  return (
    <aside className="card teams">
      <h2>Teams ({view.teams.length})</h2>
      <p className="muted">{view.teams.length === 0 ? 'Nobody has joined yet.' : offline ? `${offline} offline. They reconnect on their own when their phone wakes up.` : 'Everyone is connected.'}</p>
      <ul>
        {view.teams.map((t) => (
          <li key={t.id}>
            <button className="team" aria-expanded={openId === t.id} onClick={() => setOpenId(openId === t.id ? null : t.id)}>
              <b>{t.rank}</b><Avatar name={t.name} photo={t.photoHidden ? null : t.photo} size={38} />
              <span className="tname">{t.name}<small className={t.connected ? '' : 'off'}>{t.connected ? 'Online' : 'Offline'} · {t.size} {t.size === 1 ? 'person' : 'people'}{inQuestion ? ` · ${t.picks.every((p) => p !== null) ? 'answered' : 'no answer yet'}` : ''}</small>
                {(t.hit || t.doubled || t.immune) && <small>{t.hit && `${POWERS[t.hit.power].emoji} from ${t.hit.by} `}{t.doubled && '⚡ 2x active '}{t.immune && '🧊 protected'}</small>}
                {t.powers.some((p) => !p.used) && <small>{(Object.keys(POWERS) as Power[]).map((k) => [k, t.powers.filter((p) => p.power === k && !p.used).length] as const).filter(([, n]) => n).map(([k, n]) => `${POWERS[k].emoji}×${n}`).join('  ')}</small>}
              </span>
              <em>{t.score.toLocaleString('en-GB')}{t.lastPoints !== null && (view.stage === 'reveal' || view.stage === 'scores') && <small>{t.lastPoints >= 0 ? '+' : ''}{t.lastPoints}</small>}</em>
            </button>
            {openId === t.id && <Manage team={t} view={view} base={base} canSet={inQuestion} onDone={() => setOpenId(null)} />}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function Manage({ team, view, base, canSet, onDone }: { team: AdminTeam; view: AdminView; base: string; canSet: boolean; onDone: () => void }) {
  const run = useRun();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [name, setName] = useState(team.name);
  const q = view.quiz.rounds[view.roundIndex].questions[view.questionIndex];
  const adjust = async (sign: 1 | -1) => {
    const r = await run({ type: 'adjust', teamId: team.id, delta: sign * Math.abs(Number(points)), reason });
    if (r.ok) { setPoints(''); setReason(''); }
  };
  return (
    <div className="manage">
      <div className="line">
        <input type="number" min="1" step="1" placeholder="Points" aria-label="Points" value={points} onChange={(e) => setPoints(e.target.value)} />
        <input placeholder="Reason (optional)" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn small" disabled={!points} onClick={() => void adjust(1)}>Add</button>
        <button className="btn small" disabled={!points} onClick={() => void adjust(-1)}>Take off</button>
      </div>
      {team.adjustments.length > 0 && <ul className="adjustments">{team.adjustments.map((a, i) => <li key={i}>{a.delta > 0 ? '+' : ''}{a.delta} {a.reason}</li>)}</ul>}
      {canSet && q.parts.map((p, i) => (
        <label className="line" key={i}>{p.label || 'Answer'}
          <select value={team.picks[i] ?? ''} onChange={(e) => void run({ type: 'setPick', teamId: team.id, part: i, option: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">No answer</option>{team.picks[i] === PASS && <option value={PASS}>Passed</option>}{p.options.map((o, oi) => <option key={oi} value={oi}>{o}</option>)}
          </select>
        </label>
      ))}
      <div className="line wrap">Power-ups
        {team.powers.filter((p) => !p.used).map((p) => (
          <button key={p.id} className="btn small" title="Take it away" aria-label={`Take ${POWERS[p.power].name} away`} onClick={() => void run({ type: 'takePower', teamId: team.id, powerId: p.id })}>{POWERS[p.power].emoji} ✕</button>))}
        <select aria-label="Give a power-up" value="" onChange={(e) => void run({ type: 'givePower', teamId: team.id, power: e.target.value as Power })}>
          <option value="">Give one…</option>{(Object.keys(POWERS) as Power[]).map((k) => <option key={k} value={k}>{POWERS[k].name}</option>)}
        </select>
      </div>
      <div className="line">
        <input aria-label="Team name" maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn small" disabled={!name.trim() || name === team.name} onClick={() => void run({ type: 'rename', teamId: team.id, name })}>Rename</button>
      </div>
      <div className="line wrap">
        <button className="btn small" onClick={() => void run({ type: 'rejoin', teamId: team.id })}>{team.rejoinCode ? 'New rejoin code' : 'Move to another phone'}</button>
        {team.photo && <button className="btn small" onClick={() => void run({ type: 'hideTeamPhoto', teamId: team.id, hidden: !team.photoHidden })}>{team.photoHidden ? 'Show picture' : 'Hide picture'}</button>}
        <button className="btn small danger" onClick={() => {
          if (confirm(`Remove ${team.name}? Their score is lost.`)) void run({ type: 'remove', teamId: team.id }).then((r) => { if (r.ok) onDone(); });
        }}>Remove team</button>
      </div>
      {team.rejoinCode && (
        <div className="rejoin"><Qr url={`${base}/r/${team.rejoinCode}`} size={230} />
          <p>Scan with the new phone. Works once.<br /><strong>{base}/r/{team.rejoinCode}</strong></p></div>
      )}
    </div>
  );
}
