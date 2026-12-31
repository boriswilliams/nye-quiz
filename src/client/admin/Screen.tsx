import { useEffect, useRef, useState } from 'react';
import { NOBODY, PASS, POWERS, type AdminView } from '../../shared/types';
import { Avatar } from '../shared/Avatar';
import { MuteButton, play } from '../shared/sfx';
import { useCountdown } from '../shared/useCountdown';
import { socket } from './api';
import { Qr } from './Qr';
import { WifiCard } from './Wifi';

/**
 * The quiz computer's big screen, for the whole room. It gets the host's data,
 * so it must never draw an answer before the reveal.
 */
export function Screen() {
  const [view, setView] = useState<AdminView | null>(null);
  const [online, setOnline] = useState(false);
  const [showHost, setShowHost] = useState(false);
  useEffect(() => {
    socket.on('view', setView);
    socket.on('connect', () => setOnline(true));
    socket.on('disconnect', () => setOnline(false));
    // H shows or hides the host QR code, for signing in another phone.
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'h') setShowHost((x) => !x); };
    window.addEventListener('keydown', key);
    return () => { socket.off(); window.removeEventListener('keydown', key); };
  }, []);
  useRoomSounds(view);

  if (!view) return <main className="screen-msg"><h1>{online ? 'Loading…' : 'Connecting to the quiz…'}</h1></main>;
  const base = `http://${view.addresses[0]?.address ?? 'localhost'}:${view.port}`;
  const hostQr = showHost || view.hostPhones === 0;
  return (
    <div className="big">
      <Stage view={view} base={base} />
      {view.paused && <div className="big-paused"><h1>Paused</h1>{view.waitingFor.length > 0 && <p>Waiting for {view.waitingFor.join(' and ')}</p>}</div>}
      {hostQr && (
        <aside className="host-qr">
          <Qr url={`${base}/host#${view.key}`} size={150} />
          <p><strong>Host only:</strong> scan to run the quiz from your phone.{view.hostPhones > 0 ? ' Press H to hide.' : ' Hides once a phone is in.'}</p>
        </aside>
      )}
      <div className="big-mute"><MuteButton /></div>
    </div>
  );
}

function Stage({ view, base }: { view: AdminView; base: string }) {
  const round = view.quiz.rounds[view.roundIndex];
  const q = round.questions[view.questionIndex];
  const expected = Math.max(view.quiz.people.length, view.players.length);
  switch (view.stage) {
    case 'lobby': return (
      <main className="big-lobby">
        <div className="big-join">
          <Qr url={`${base}/`} size={Math.round(Math.min(window.innerHeight * 0.62, window.innerWidth * 0.4))} />
          <p className="big-url">{base}</p>
        </div>
        <div className="big-side">
          <h1>{view.quiz.title}</h1>
          <p className="big-lead">Join the Wi-Fi, scan the code and pick a name.</p>
          {view.wifi && <WifiCard wifi={view.wifi} size={Math.round(Math.min(window.innerHeight * 0.18, 180))} />}
          <p className="big-count"><b>{view.players.length}</b>/{expected} players joined</p>
          <ul className="big-names">{view.players.map((t) => <li key={t.id}><Avatar name={t.name} size={44} />{t.name}</li>)}</ul>
        </div>
      </main>
    );
    case 'roundIntro': return (
      <main className="big-centre">
        <p className="big-eyebrow">Round {view.roundIndex + 1} of {view.quiz.rounds.length}</p>
        <div className="big-emoji">{round.emoji}</div>
        <h1>{round.title}</h1>
        <p className="big-lead">{round.blurb}</p>
        {round.power && <p className="big-tag">{POWERS[round.power].emoji} Every right answer wins {POWERS[round.power].name}</p>}
      </main>
    );
    case 'preview': {
      const out = view.players.filter((t) => t.sitOut);
      return (
        <main className="big-centre">
          <p className="big-eyebrow">{round.title}</p>
          <h1>Question {view.questionIndex + 1}</h1>
          {q.about ? <>
            <p className="big-about">🙈 This one's about <b>{q.about}</b></p>
            <p className="big-lead">{out.length ? `${out.map((t) => t.name).join(' and ')} sits it out. Let's see how well you know them.` : 'Everyone plays this one.'}</p>
          </> : <p className="big-lead">{q.music ? 'Listen up! The song is about to play.' : 'Get ready…'}</p>}
          <Clock view={view} />
        </main>
      );
    }
    case 'open': case 'reveal': return <QuestionBig view={view} />;
    case 'scores': return <Board view={view} title="Scores" />;
    case 'standings': return <Board view={view} title={`After round ${view.roundIndex + 1}`} />;
    case 'final': return <Board view={view} title={view.players[0] ? `${view.players.filter((t) => t.rank === 1).map((t) => t.name).join(' and ')} wins!` : 'Final scores'} />;
  }
}

function Clock({ view }: { view: AdminView }) {
  const time = useCountdown(view.timer);
  return view.timer ? <span className={`big-clock ${time.seconds <= 5 && view.stage === 'open' ? 'hurry' : ''}`}>{time.seconds}</span> : null;
}

function QuestionBig({ view }: { view: AdminView }) {
  const round = view.quiz.rounds[view.roundIndex];
  const q = round.questions[view.questionIndex];
  const time = useCountdown(view.timer);
  const revealed = view.stage === 'reveal';
  const playing = view.players.filter((t) => !t.hit && !t.sitOut);
  const answered = playing.filter((t) => t.picks.every((p) => p !== null)).length;
  const out = view.players.filter((t) => t.sitOut);
  return (
    <main className="big-q">
      <header>
        <p className="big-eyebrow">{round.title} · {view.questionIndex + 1}/{round.questions.length}</p>
        {!revealed && <span className="big-answered">{answered}/{playing.length} answered</span>}
        {!revealed && <Clock view={view} />}
      </header>
      {!revealed && <div className="big-bar"><i style={{ transform: `scaleX(${time.fraction})` }} /></div>}
      <h1>{q.text}</h1>
      {q.about && <p className="big-about small">🙈 About <b>{q.about}</b>{out.length > 0 && ` · ${out.map((t) => t.name).join(' and ')} can't answer`}</p>}
      <div className={`big-body ${q.image ? 'has-image' : ''}`}>
        {q.image && <img src={`/media/images/${q.image}`} alt="" />}
        <div className={q.parts.length > 1 ? 'big-halves' : 'big-opts'}>
          {q.parts.map((p, pi) => {
            const paddles = view.players.filter((t) => t.picks[pi] === NOBODY).length;
            return (
            <ol key={pi}>
              {p.label && <li className="big-label">{p.label}</li>}
              {p.options.map((o, i) => {
                const right = revealed && i === p.correct;
                const picked = view.players.filter((t) => t.picks[pi] === i).length;
                return (
                  <li key={i} className={revealed ? (right ? 'right' : 'faded') : ''}>
                    <b>{right ? '✓' : 'ABCDEF'[i]}</b><span>{o}</span>{revealed && <em>{picked}</em>}
                  </li>
                );
              })}
              {revealed && (p.correct === NOBODY || paddles > 0) && (
                <li className={`paddle ${p.correct === NOBODY ? 'right' : 'faded'}`}><b>🏓</b><span>Nobody knows!</span><em>{paddles}</em></li>
              )}
            </ol>
            );
          })}
        </div>
      </div>
      {revealed && q.explain && <p className="big-explain">{q.explain}</p>}
      {revealed && round.penalty && <p className="big-tag">{view.players.filter((t) => t.picks.includes(PASS)).length} passed</p>}
    </main>
  );
}

function Board({ view, title }: { view: AdminView; title: string }) {
  const gained = view.stage === 'scores';
  return (
    <main className="big-board">
      <h1>{title}</h1>
      <ol>
        {view.players.map((t) => (
          <li key={t.id}>
            <b>{t.rank}</b><Avatar name={t.name} size={52} /><span>{t.name}</span>
            {gained && t.lastPoints !== null && t.lastPoints !== 0 && <small>{t.lastPoints > 0 ? '+' : ''}{t.lastPoints.toLocaleString('en-GB')}</small>}
            <em>{t.score.toLocaleString('en-GB')}</em>
          </li>
        ))}
      </ol>
    </main>
  );
}

/** Sounds for the room, from the computer's speakers. Silent while a song is playing. */
function useRoomSounds(view: AdminView | null) {
  const q = view?.quiz.rounds[view.roundIndex].questions[view.questionIndex];
  const last = useRef<string | null>(null);
  const now = view && q ? `${view.stage}:${q.id}` : null;
  useEffect(() => {
    const was = last.current;
    last.current = now;
    if (!view || !q || was === null || was === now) return;
    if (view.stage === 'roundIntro') play('round');
    else if (view.stage === 'open' && !q.music) play(view.players.some((t) => t.hit) ? 'splat' : 'go');
    else if (view.stage === 'reveal') play('reveal');
    else if (view.stage === 'scores') play('scores');
    else if (view.stage === 'standings' || view.stage === 'final') play('fanfare');
  }, [now]);
  const time = useCountdown(view?.timer ?? null);
  const hurry = view?.stage === 'open' && !view.paused && !q?.music && time.seconds > 0 && time.seconds <= 5 ? time.seconds : 0;
  useEffect(() => { if (hurry) play('tick'); }, [hurry]);
}
