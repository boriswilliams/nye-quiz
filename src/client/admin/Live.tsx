import { COLD_SECONDS, NOBODY, PASS, POWERS, type AdminView, type Stage } from '../../shared/types';
import { useCountdown } from '../shared/useCountdown';
import { useRun } from './api';

const NAMES: Record<Stage, string> = {
  lobby: 'Waiting for players', roundIntro: 'Round intro', preview: 'Question ready (phones say "get ready")', open: 'Question open',
  reveal: 'Results', scores: 'Scores so far', standings: 'Round scores', final: 'Final scores',
};

function nextLabel(v: AdminView): string {
  const round = v.quiz.rounds[v.roundIndex];
  switch (v.stage) {
    case 'lobby': return 'Start the quiz';
    case 'roundIntro': return 'First question';
    case 'preview': return round.questions[v.questionIndex].music ? 'Song is playing: start the timer' : 'Show the question now';
    case 'open': return 'Skip to results';
    case 'reveal': return v.questionIndex + 1 < round.questions.length ? 'Show scores now' : 'Show round scores now';
    case 'scores': return 'Next question now';
    case 'standings': return v.roundIndex + 1 < v.quiz.rounds.length ? 'Next round' : 'Show final scores';
    case 'final': return 'Quiz finished';
  }
}

export function Live({ view, base, onPlayers }: { view: AdminView; base: string; onPlayers: () => void }) {
  const run = useRun();
  const time = useCountdown(view.timer);
  const round = view.quiz.rounds[view.roundIndex];
  const q = round.questions[view.questionIndex];
  const inQuestion = ['preview', 'open', 'reveal', 'scores'].includes(view.stage);
  const playing = view.players.filter((t) => !t.hit && !t.sitOut);
  const sitting = view.players.filter((t) => t.sitOut);
  const unassigned = view.quiz.people.filter((p) => !view.players.some((t) => t.person === p));
  const answered = playing.filter((t) => t.picks.every((p) => p !== null)).length;
  const revealed = view.stage === 'reveal' || view.stage === 'scores';
  const auto: Partial<Record<Stage, string>> = {
    preview: q.music ? '' : 'The question shows by itself.', open: 'Results show when everyone is in or time runs out.',
    reveal: 'Moves on by itself.', scores: 'Moves on by itself.',
  };
  const search = q.music ? encodeURIComponent(`${q.music.title} ${q.music.artist}`) : '';

  return (
    <>
      <section className="card">
        <div className="stage-line">
          <div>
            <p className="muted">{view.stage === 'lobby' || view.stage === 'final' ? view.quiz.title : `Round ${view.roundIndex + 1}: ${round.title}`}</p>
            <h2>{view.waitingFor.length ? `Paused: waiting for ${view.waitingFor.join(' and ')}` : view.paused ? 'Paused' : NAMES[view.stage]}</h2>
          </div>
          {view.timer && <span className={`timer ${time.seconds <= 5 ? 'hurry' : ''}`} role="timer">{time.seconds}s</span>}
        </div>
        <div className="controls">
          <button className="btn brass main" disabled={view.paused || view.stage === 'final' || (view.stage === 'lobby' && !view.players.length)} onClick={() => void run({ type: 'next' })}>{nextLabel(view)}</button>
          <button className={`btn ${view.paused ? 'brass' : ''}`} onClick={() => void run({ type: view.paused ? 'resume' : 'pause' })}>{view.waitingFor.length ? `Continue without ${view.waitingFor.length > 1 ? 'them' : view.waitingFor[0]}` : view.paused ? 'Resume' : 'Pause'}</button>
          {view.timer && <button className="btn" onClick={() => void run({ type: 'addTime', seconds: 10 })}>Add 10 seconds</button>}
          {inQuestion && <button className="btn" disabled={view.paused} onClick={() => {
            if (confirm('Drop this question? Nobody scores for it, and power-ups used on it are given back.')) void run({ type: 'drop' });
          }}>Drop question</button>}
          {inQuestion && view.stage !== 'preview' && <button className="btn" disabled={view.paused} onClick={() => {
            if (confirm("Replay this question? Everyone's answers and points for it are cleared, and power-ups used on it are given back.")) void run({ type: 'replay' });
          }}>Replay</button>}
        </div>
        {view.stage === 'lobby' && !view.players.length && <p className="muted">Players join at {base}. The big screen shows the QR code. You can start once someone has joined.</p>}
        {unassigned.length > 0 && view.players.length > 0 && view.stage !== 'final' && (
          <p className="note">Not matched to a player yet: {unassigned.join(', ')}. <button className="link" onClick={onPlayers}>Match them up</button></p>
        )}
        {view.stage === 'open' && <p><strong>{answered} of {playing.length}</strong> have answered.</p>}
        {view.waitingFor.length > 0 && <p>The quiz carries on by itself when they reconnect. If their phone has died, open them in Players and choose <strong>Move to another phone</strong>.</p>}
        {!view.paused && auto[view.stage] && <p className="muted">{auto[view.stage]}</p>}
      </section>

      {inQuestion && (
        <section className="card">
          <p className="muted">Question {view.questionIndex + 1} of {round.questions.length}.{revealed ? '' : ' Only you can see this answer until you reveal it.'}</p>
          <h3 className="qtext">{q.text}</h3>
          {round.power && <p className="note">{POWERS[round.power].emoji} Right answers win {POWERS[round.power].name}.</p>}
          {view.coldQuestions.includes(q.id) && <p className="note">{POWERS.cold.emoji} First right answer in under {COLD_SECONDS} seconds wins a cold plunge.</p>}
          {q.about && <p className="note">🙈 About {q.about}. {sitting.length ? `${sitting.map((t) => t.name).join(', ')} sits it out.` : `Nobody is matched to ${q.about}, so everyone plays.`}</p>}
          {round.penalty && <p className="note">💣 Wrong answers lose 500 points. {view.players.filter((t) => t.picks.includes(PASS)).length} passed.</p>}
          {q.music && (
            <div className="music">
              <p>Play <strong>{q.music.title}</strong> by <strong>{q.music.artist}</strong></p>
              <a className="btn" target="_blank" rel="noreferrer" href={`https://www.youtube.com/results?search_query=${search}`}>Find on YouTube</a>
              <a className="btn" target="_blank" rel="noreferrer" href={`https://open.spotify.com/search/${search}`}>Find on Spotify</a>
            </div>
          )}
          {q.hostNote && <p className="note">{q.hostNote}</p>}
          {q.explain && <p className="note">Shown with the answer: {q.explain}</p>}
          <div className="qrow">
            {q.image && <img src={`/media/images/${q.image}`} alt="Question picture" />}
            {q.parts.map((p, pi) => (
              <ul className="opts" key={pi}>
                {p.label && <li className="muted">{p.label}</li>}
                {p.options.map((o, i) => (
                  <li key={i} className={i === p.correct ? 'correct' : ''}>
                    <span>{i === p.correct ? '✓ ' : ''}{o}</span><em>{view.players.filter((t) => t.picks[pi] === i).length}</em>
                  </li>
                ))}
                <li className={p.correct === NOBODY ? 'correct' : ''}>
                  <span>{p.correct === NOBODY ? '✓ ' : ''}🏓 Nobody knows paddle</span><em>{view.players.filter((t) => t.picks[pi] === NOBODY).length}</em>
                </li>
              </ul>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <label className="stack">Jump to a question <select value="" disabled={view.paused} onChange={(e) => {
          const [r, i] = e.target.value.split(':').map(Number);
          if (confirm('Jump to this question? Any answers and points already given for it are cleared.')) void run({ type: 'goto', roundIndex: r, questionIndex: i });
        }}>
          <option value="">Choose…</option>
          {view.quiz.rounds.map((r, ri) => <optgroup key={r.id} label={r.title}>
            {r.questions.map((x, i) => <option key={x.id} value={`${ri}:${i}`}>{i + 1}. {x.text}{view.scored.includes(x.id) ? ' (played)' : ''}</option>)}
          </optgroup>)}
        </select></label>
      </section>
    </>
  );
}
