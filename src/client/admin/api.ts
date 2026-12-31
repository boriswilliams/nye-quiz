import { createContext, useContext } from 'react';
import { io } from 'socket.io-client';
import type { AdminCommand, CommandResult } from '../../shared/types';

/** The host link ends in #key. Remember it, then tidy it out of the address bar. */
const STORE = 'pubquiz.hostkey';
const fromLink = location.hash.slice(1);
if (fromLink) history.replaceState(null, '', location.pathname);
let key = fromLink;
try {
  if (fromLink) localStorage.setItem(STORE, fromLink); else key = localStorage.getItem(STORE) ?? '';
} catch { /* private browsing: the link still works until the page is closed */ }

export const socket = io({ path: '/host-io', auth: { key } });
export const isQuizComputer = ['localhost', '127.0.0.1'].includes(location.hostname);
export const send = (cmd: AdminCommand): Promise<CommandResult> => new Promise((resolve) => {
  if (!socket.connected) return resolve({ ok: false, error: "Can't reach the quiz. Is it still running on the computer?" });
  socket.timeout(8000).emit('cmd', cmd, (err: Error | null, r: CommandResult) => resolve(err ? { ok: false, error: 'The quiz did not answer. Try again.' } : r));
});
/** Runs a command and shows any error at the top of the page. */
export const RunContext = createContext<(cmd: AdminCommand) => Promise<CommandResult>>(send);
export const useRun = () => useContext(RunContext);
