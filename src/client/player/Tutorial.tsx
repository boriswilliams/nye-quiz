import { useRef, useState } from 'react';
import { COLD_MAX, COLD_SECONDS, POWERS } from '../../shared/types';

/** Shown only in the lobby. Mentions other power-ups without naming them. */
const CARDS = [
  { icon: '📱', title: 'Answer on this phone', text: "Tap your answer. You can change it until time's up or every team has answered. Then the result shows straight away." },
  { icon: '⏱️', title: 'Be quick', text: 'A right answer earns 500 points, plus up to 500 more for speed. You see the scores after every question.' },
  { icon: '📸', title: 'Show your reaction', text: 'After each round, take a photo of how it went. Every team gets to see it.' },
  { icon: '🎒', title: 'Using power-ups', text: 'Power-ups you win show at the bottom of your screen. Most work from the next round on. Choose while the screen says "Get ready", because once the question shows it is too late.' },
  { icon: POWERS.cold.emoji, title: POWERS.cold.name, text: `Some random questions have one up for grabs. Be the first team with the right answer, in under ${COLD_SECONDS} seconds, to win it. ${POWERS.cold.how} You can win up to ${COLD_MAX}.` },
  { icon: '🤫', title: 'There are others…', text: "You'll find out what they do when you get the chance to win one." },
];

export function Tutorial() {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (i: number) => {
    const el = strip.current!;
    el.scrollTo({ left: i * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  return (
    <section className="tutorial" aria-label="How to play">
      <div className="cards" ref={strip} tabIndex={0} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {CARDS.map((c) => <article key={c.title}><div className="icon" aria-hidden="true">{c.icon}</div><h2>{c.title}</h2><p>{c.text}</p></article>)}
      </div>
      <div className="flick">
        <button className="btn plain" disabled={at === 0} onClick={() => go(at - 1)}>Back</button>
        <span>{at + 1} of {CARDS.length}</span>
        <button className="btn" disabled={at === CARDS.length - 1} onClick={() => go(at + 1)}>Next</button>
      </div>
    </section>
  );
}
