import { useEffect, useRef, useState } from 'react';
import type { TimerView } from '../../shared/types';

/** Counts down from the server's time left, so the phone's own clock setting doesn't matter. */
export function useCountdown(timer: TimerView | null): { seconds: number; fraction: number } {
  const received = useRef({ timer, at: Date.now() });
  if (received.current.timer !== timer) received.current = { timer, at: Date.now() };
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!timer?.running) return;
    const t = setInterval(() => redraw((n) => n + 1), 200);
    return () => clearInterval(t);
  }, [timer]);
  if (!timer) return { seconds: 0, fraction: 0 };
  const left = Math.max(0, timer.remainingMs - (timer.running ? Date.now() - received.current.at : 0));
  return { seconds: Math.ceil(left / 1000), fraction: Math.min(1, left / timer.totalMs) };
}
