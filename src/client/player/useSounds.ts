import { useEffect, useRef } from 'react';
import { PASS, type PlayerView } from '../../shared/types';
import { play } from '../shared/sfx';

/** Plays a sound when the game moves on, but not when the page first loads or reconnects. */
export function useSounds(view: PlayerView | null) {
  const last = useRef<PlayerView | null>(null);
  useEffect(() => {
    const was = last.current;
    last.current = view;
    if (!view || !was) return;
    if (view.stage === was.stage && view.question?.id === was.question?.id) return;
    switch (view.stage) {
      case 'roundIntro': return play('round');
      case 'open':
        if (view.hit) return play('splat');
        return view.question!.isMusic ? undefined : play('go'); // Nothing over the song.
      case 'reveal':
        if (view.earned.length) return play('power');
        if (view.hit) return;
        return play(view.result!.points > 0 ? 'correct' : view.picks.some((p) => p !== null && p !== PASS) ? 'wrong' : 'reveal');
      case 'scores': return play(view.top?.me ? 'fanfare' : 'scores');
      case 'standings': return play(view.top?.me ? 'fanfare' : 'scores');
      case 'final': return play('fanfare');
    }
  }, [view]);
}
