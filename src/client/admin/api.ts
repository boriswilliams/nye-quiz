import { createContext, useContext } from 'react';
import { io } from 'socket.io-client';
import type { AdminCommand, CommandResult } from '../../shared/types';

export const socket = io();
export const send = (cmd: AdminCommand): Promise<CommandResult> => new Promise((resolve) => {
  if (!socket.connected) return resolve({ ok: false, error: 'The quiz server is not running.' });
  socket.timeout(8000).emit('cmd', cmd, (err: Error | null, r: CommandResult) => resolve(err ? { ok: false, error: 'The quiz server did not answer.' } : r));
});
/** Runs a command and shows any error at the top of the page. */
export const RunContext = createContext<(cmd: AdminCommand) => Promise<CommandResult>>(send);
export const useRun = () => useContext(RunContext);
