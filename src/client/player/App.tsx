import { useEffect, useState } from 'react';
import { COLD_MAX, COLD_SECONDS, MAX_PADDLES, NOBODY, PASS, POWERS, WRONG_POINTS, type PlayerRow, type PlayerView, type Power } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { MuteButton, play } from '../shared/sfx';
import { useCountdown } from '../shared/useCountdown';
import { Join } from './Join';
import { Hit, PowerBar } from './Powers';
import { post, token, useGame } from './session';
import { Tutorial } from './Tutorial';
import { useSounds } from './useSounds';

type AnswerFn = ReturnType<typeof useGame>['answer'];

export function App() {
  const [auth, setAuth] = useState(token.get);
  const [notice, setNotice] = useState('');
  const [rejoining, setRejoining] = useState(() => /^\/r\/([^/]+)/.exec(location.pathname)?.[1] ?? null);
  const use = (t: string | null) => { token.set(t); setAuth(t); };

  useEffect(() => {
    if (!rejoining) return;
    post<{ token: string }>('/api/rejoin', { code: rejoining })
      .then((r) => { setNotice(''); use(r.token); })
      .catch((e: Error) => setNotice(e.message))
      .then(() => { history.replaceState(null, '', '/'); setRejoining(null); });
  }, [rejoining]);

  const { view, online, replaced, takeOver, answer, usePower } = useGame(rejoining ? null : auth, () => {
    setNotice("You're not in this game any more. Join again, or ask the host for a rejoin code.");
    use(null);
  });

  useSounds(view);

  // Start each new screen at the top, but don't move a question while its answer is shown.
  const inPlay = view?.stage === 'open' || view?.stage === 'reveal';
  const screen = view ? `${inPlay ? 'question' : view.stage}-${view.round?.number}-${view.question?.id}` : '';
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);

  if (rejoining) return <Message title="Rejoining…" />;
  if (!auth) return <Join notice={notice} onJoined={(t) => { setNotice(''); use(t); }} />;
  if (replaced) return (
    <Message title="Open somewhere else" text="You are now playing on another phone or tab.">
      <button className="btn big" onClick={takeOver}>Use this one instead</button>
    </Message>
  );
  if (!view) return <Message title="Connecting…" text={online ? '' : "Can't reach the quiz. Check you're on the right Wi-Fi."} />;
  return (
    <div className={view.powers.length ? 'has-powers' : ''}>
      {!online && <div className="offline" role="status">Reconnecting… your score is safe</div>}
      <header className="top">
        <Avatar name={view.me.name} size={36} />
        <span className="who">{view.me.name}</span>
        <span className="score">{points(view.me.score)}</span>
        <MuteButton />
      </header>
      <Stage view={view} answer={answer} />
      <PowerBar view={view} onUse={usePower} />
      {view.paused && (
        <div className="paused" role="alertdialog" aria-label="Paused">
          <h1>Paused</h1><p>{view.waitingFor.length ? `Waiting for ${view.waitingFor.join(' and ')} to reconnect.` : 'Hang tight. The host will carry on shortly.'}</p>
        </div>
      )}
      {view.preload && <img src={`/media/images/${view.preload}`} alt="" style={{ display: 'none' }} />}
    </div>
  );
}

function Message({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return <main className="screen centre"><h1>{title}</h1>{text && <p>{text}</p>}{children}</main>;
}

function Stage({ view, answer }: { view: PlayerView; answer: AnswerFn }) {
  const { round, question } = view;
  switch (view.stage) {
    case 'lobby': return (
      <main className="screen">
        <h1>You're in!</h1>
        <p className="lead">Flick through this while you wait, and turn your sound on.</p>
        <Tutorial />
        <h2>Players so far</h2>
        <ul className="lobby">
          {view.players.map((t) => <li key={t.id}><Avatar name={t.name} size={72} /><span>{t.name}</span></li>)}
        </ul>
      </main>
    );
    case 'roundIntro': return (
      <main className="screen centre">
        <p className="eyebrow">Round {round!.number} of {round!.total}</p>
        <div className="emoji" aria-hidden="true">{round!.emoji}</div>
        <h1>{round!.title}</h1><p className="lead">{round!.blurb}</p>
        {round!.power && <PowerCard power={round!.power} lead="Every right answer this round wins you a" />}
        {round!.penalty && (
          <div className="powercard"><i aria-hidden="true">⚠️</i><div>
            <h2>Wrong answers cost {WRONG_POINTS} points</h2>
            <p>Not sure? Tap Pass and lose nothing. A cold plunge protects you. 2x doubles losses too.</p>
          </div></div>
        )}
      </main>
    );
    case 'preview': return <Preview view={view} />;
    case 'open': case 'reveal':
      if (view.stage === 'open' && view.hit) return <Hit by={view.hit.by} />;
      return <QuestionScreen key={question!.id} view={view} answer={answer} />;
    case 'scores': return <Board view={view} title="Scores" />;
    case 'standings': return <Board view={view} title={`After round ${round!.number}`} />;
    case 'final': return <Board view={view} title={view.me.rank === 1 ? 'You won!' : 'Final scores'} podium />;
  }
}

function Preview({ view }: { view: PlayerView }) {
  const q = view.question!;
  const time = useCountdown(view.timer);
  const canUse = view.powers.some((p) => p.ready > 0 && !p.armed);
  return (
    <main className="screen centre">
      <p className="eyebrow">{view.round!.title}</p>
      <h1>Question {q.number}</h1>
      {view.timer && <span className="ready" role="timer">{time.seconds}</span>}
      <p className="lead">{view.sitOut ? "This one's about you, so sit it out." : q.isMusic ? 'Listen up! The song is about to play.' : 'Get ready…'}</p>
      {canUse && <p className="lead"><strong>Use a power-up now, or save it.</strong></p>}
      {q.cold && <p className="tag">{POWERS.cold.emoji} Cold plunge up for grabs! Be first with the right answer in under {COLD_SECONDS} seconds.</p>}
    </main>
  );
}

/** Explains a power-up where it can be won, and again when it is. */
function PowerCard({ power, lead }: { power: Power; lead: string }) {
  const p = POWERS[power];
  return (
    <div className="powercard"><i aria-hidden="true">{p.emoji}</i><div>
      <p>{lead}</p><h2>{p.name}</h2>
      <p>{p.how} {power === 'cold' ? `Save it for a round that takes points away. You can win up to ${COLD_MAX}.` : 'Use it from the next round on.'}</p>
    </div></div>
  );
}

function QuestionScreen({ view, answer }: { view: PlayerView; answer: AnswerFn }) {
  const q = view.question!;
  const open = view.stage === 'open';
  const revealed = view.stage === 'reveal';
  const time = useCountdown(view.timer);
  const [pending, setPending] = useState<Record<number, number>>({});
  const [error, setError] = useState('');
  const picks = q.parts.map((_, i) => (open ? pending[i] : undefined) ?? view.picks[i]);

  // Drop the instant local highlight once the server confirms it.
  useEffect(() => {
    setPending((p) => Object.fromEntries(Object.entries(p).filter(([part, option]) => view.picks[+part] !== option)));
  }, [view.picks]);

  // Counts down out loud, but not over a song.
  const hurry = open && !view.paused && !q.isMusic && time.seconds > 0 && time.seconds <= 5 ? time.seconds : 0;
  useEffect(() => { if (hurry) play('tick'); }, [hurry]);

  const choose = (part: number, option: number) => {
    play('tap');
    setError('');
    setPending((p) => ({ ...p, [part]: option }));
    answer(q.id, part, option, (e) => {
      if (!e) return;
      setError(e);
      setPending((p) => { const n = { ...p }; delete n[part]; return n; });
    });
  };

  const done = picks.every((p) => p !== null);
  let status = '';
  const passed = picks.some((p) => p === PASS);
  const paddled = picks.some((p) => p === NOBODY);
  const nobodyRight = q.parts.some((p) => p.correct === NOBODY);
  const out = view.sitOut;
  if (out) status = '';
  else if (open) status = done ? (passed ? 'Passed. Tap an answer to change your mind.' : paddled ? 'Nobody knows! Tap an answer to change your mind.' : 'Answer in. Tap to change it.') : q.parts.length > 1 ? 'Pick one name for each half.' : 'Tap your answer.';
  else {
    const right = view.result!.right.filter(Boolean).length, n = view.result!.points;
    const gain = `${n > 0 ? '+' : ''}${points(n)}${view.result!.multiplier > 1 && n ? ` with ${view.result!.multiplier}x` : ''}`;
    status = view.hit ? "Covered in poo, so no answer this time"
      : right === q.parts.length ? `Correct! ${gain}` : right ? `Half right! ${gain}`
      : passed ? 'You passed' : nobodyRight ? 'Nobody knows! You needed the paddle' : picks.some((p) => p !== null) ? (n < 0 ? `Wrong! ${gain}` : view.result!.immune ? 'Wrong, but your cold plunge saved you' : 'Not this time') : 'No answer';
  }

  return (
    <main className={`screen question ${q.image ? 'has-image' : ''}`}>
      <div className="qhead">
        <p className="eyebrow">{view.round!.title} · {q.number}/{q.total}</p>
        {open && <span className={`clock ${time.seconds <= 5 ? 'hurry' : ''}`} role="timer">{time.seconds}</span>}
      </div>
      {open && <div className="bar"><i style={{ transform: `scaleX(${time.fraction})` }} /></div>}
      <div className="qbody">
        <div className="ask">
          <h2>{q.text}</h2>
          {q.image && <img className="qimage" src={`/media/images/${q.image}`} alt="Question picture" />}
        </div>
        <div className="answers">
          {out && <SitOutCard view={view} />}
          {q.explain && <p className="tag explain">{q.explain}</p>}
          {status && <p className={`status ${revealed ? (view.result!.points > 0 ? 'good' : 'bad') : ''}`} role="status">{status}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {view.earned.map((p) => <PowerCard key={p} power={p} lead="You've won a" />)}
          <div className={q.parts.length > 1 ? 'halves' : ''}>
            {q.parts.map((part, p) => (
              <div className="options" role="group" aria-label={part.label || 'Answers'} key={p}>
                {part.label && <h3>{part.label}</h3>}
                {part.options.map((o, i) => {
                  const mine = picks[p] === i;
                  const mark = revealed ? (part.correct === i ? 'right' : mine ? 'wrong' : 'faded') : mine ? 'mine' : out ? 'faded' : '';
                  return (
                    <button key={i} className={`option ${mark}`} aria-pressed={mine} disabled={!open || view.paused || out} onClick={() => choose(p, i)}>
                      <b aria-hidden="true">{mark === 'right' ? '✓' : mark === 'wrong' ? '✗' : 'ABCDEF'[i]}</b><span>{o}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          {view.friends.length > 0 && !view.hit && <p className="tag mine">{POWERS.friend.emoji} Friends with {view.friends.join(' and ')}, so this one counts {view.multiplier}x</p>}
          {open && view.immune && <p className="tag">{POWERS.cold.emoji} You're protected, so have a guess. A wrong answer costs nothing.</p>}
          {open && view.round!.penalty && !view.immune && (
            <button className={`option pass ${passed ? 'mine' : ''}`} aria-pressed={passed} disabled={view.paused || out} onClick={() => q.parts.forEach((_, p) => choose(p, PASS))}>Pass, no points lost</button>
          )}
          {/* The paddle, shown while it can be played, and at the reveal when it was the answer or was played. */}
          {!out && ((open && (view.paddles > 0 || paddled)) || (revealed && (nobodyRight || paddled))) && (
            <button className={`option paddle ${revealed ? (nobodyRight ? 'right' : 'wrong') : paddled ? 'mine' : ''}`} aria-pressed={paddled}
              disabled={!open || view.paused} onClick={() => q.parts.forEach((_, p) => choose(p, NOBODY))}>
              <b aria-hidden="true">🏓</b><span>Nobody knows<small>{open ? `${view.paddles} of ${MAX_PADDLES} left this game` : nobodyRight ? 'That was the answer!' : 'Not this time'}</small></span>
            </button>
          )}
          {revealed && out && nobodyRight && <p className="tag">🏓 The answer was Nobody knows!</p>}
        </div>
      </div>
    </main>
  );
}

/** Shown to the player a question is about, instead of the buttons doing anything. */
function SitOutCard({ view }: { view: PlayerView }) {
  const c = view.crowd;
  return (
    <div className="sitout">
      <i aria-hidden="true">🙈</i>
      <div>
        <h3>This one's about you</h3>
        <p>{!c ? 'Sit back and watch.' : c.right === null ? `Sit back and watch. ${c.answered} of ${c.playing} have answered.` : `${c.right} of ${c.playing} got it right.`}</p>
      </div>
    </div>
  );
}

function Board({ view, title, podium }: { view: PlayerView; title: string; podium?: boolean }) {
  const top = podium ? view.players.slice(0, 3) : [];
  return (
    <main className="screen">
      <h1>{title}</h1>
      <p className="lead">You're {ordinal(view.me.rank)} with {points(view.me.score)} points.</p>
      {view.top && (
        <p className={`tag ${view.top.me ? 'mine' : ''}`}>{view.top.me ? '🏆 You' : `🏆 ${view.top.names.join(' and ')}`} got the most points {view.stage === 'scores' ? 'on that question' : 'this round'}: {points(view.top.points)}</p>
      )}
      {podium && (
        <ol className="podium">
          {[top[1], top[0], top[2]].map((t, i) => t && (
            <li key={t.id} className={`p${[2, 1, 3][i]}`}>
              <Avatar name={t.name} size={i === 1 ? 88 : 64} /><span>{t.name}</span><b>{t.rank}</b>
            </li>
          ))}
        </ol>
      )}
      <Rows players={view.players} me={view.me.id} />
    </main>
  );
}

function Rows({ players, me }: { players: PlayerRow[]; me: string }) {
  return (
    <ol className="rows">
      {players.map((t) => (
        <li key={t.id} className={t.id === me ? 'me' : ''}>
          <b>{t.rank}</b><Avatar name={t.name} size={40} /><span>{t.name}</span><em>{points(t.score)}{t.gained !== 0 && <small>{t.gained > 0 ? '+' : ''}{points(t.gained)}</small>}</em>
        </li>
      ))}
    </ol>
  );
}

const points = (n: number) => n.toLocaleString('en-GB');

function ordinal(n: number) {
  const s = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}
