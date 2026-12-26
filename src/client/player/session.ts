import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { PlayerView, Power } from '../../shared/types';

const KEY = 'pubquiz.token';
let memory: string | null = null; // Used if private browsing blocks localStorage.
export const token = {
  get(): string | null { try { return localStorage.getItem(KEY) ?? memory; } catch { return memory; } },
  set(v: string | null) {
    memory = v;
    try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* memory copy still works */ }
  },
};

export async function post<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error("Couldn't reach the quiz. Check you're on the right Wi-Fi and try again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
  return data as T;
}

export function useGame(auth: string | null, onGone: () => void) {
  const [view, setView] = useState<PlayerView | null>(null);
  const [online, setOnline] = useState(true);
  const [replaced, setReplaced] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const gone = useRef(onGone);
  gone.current = onGone;

  useEffect(() => {
    setView(null);
    setReplaced(false);
    if (!auth) return;
    const socket = io({ auth: { token: auth }, reconnectionDelay: 400, reconnectionDelayMax: 2000, timeout: 6000 });
    socketRef.current = socket;
    let stopped = false;
    socket.on('connect', () => setOnline(true));
    socket.on('disconnect', () => setOnline(false));
    socket.on('connect_error', () => setOnline(false));
    socket.on('view', (v: PlayerView) => { setOnline(true); setView(v); });
    socket.on('replaced', () => { stopped = true; socket.disconnect(); setReplaced(true); });
    socket.on('gone', () => { stopped = true; socket.disconnect(); gone.current(); });

    // Phones freeze pages when locked. On wake, prove the connection is alive or replace it.
    const wake = () => {
      if (stopped || document.visibilityState !== 'visible') return;
      if (!socket.connected) { socket.connect(); return; }
      socket.timeout(2500).emit('sync', (err: Error | null) => { if (err && !stopped) socket.disconnect().connect(); });
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('online', wake);
      socket.disconnect();
    };
  }, [auth]);

  const answer = useCallback((questionId: string, part: number, option: number, done: (error?: string) => void) => {
    socketRef.current?.emit('answer', { questionId, part, option }, (r: { ok: boolean; error?: string }) => done(r.ok ? undefined : r.error));
  }, []);
  const usePower = useCallback((power: Power, targetId: string | null, done: (error?: string) => void) => {
    socketRef.current?.emit('power', { power, targetId }, (r: { ok: boolean; error?: string }) => done(r.ok ? undefined : r.error));
  }, []);
  const takeOver = useCallback(() => { setReplaced(false); socketRef.current?.connect(); }, []);
  return { view, online, replaced, takeOver, answer, usePower };
}
