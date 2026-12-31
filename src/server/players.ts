import type http from 'node:http';
import { Server, type Socket } from 'socket.io';
import { GameError, type Engine } from './engine';

export const DROP_GRACE_MS = 3000;

/** The phones of the people playing. */
export function playerSockets(server: http.Server, engine: Engine, onPresence: () => void) {
  // Short pings, so a phone that vanishes shows as offline within a few seconds.
  // destroyUpgrade is off because the host's sockets share this web server.
  const io = new Server(server, { pingInterval: 4000, pingTimeout: 6000, maxHttpBufferSize: 20_000, destroyUpgrade: false });
  const sockets = new Map<string, Socket>();
  const leftAt = new Map<string, number>();
  const leaving = new Map<string, NodeJS.Timeout>();
  let closing = false;
  // A short Wi-Fi drop still counts as here, so a question isn't cut short on someone who's about to be back.
  engine.isActive = (id) => sockets.has(id) || Date.now() - (leftAt.get(id) ?? 0) < 15_000;

  /** A refresh or quick blip comes back within the grace time and doesn't stop the game. */
  const waitThenPause = (id: string) => {
    clearTimeout(leaving.get(id));
    leaving.set(id, setTimeout(() => { leaving.delete(id); if (!sockets.has(id)) engine.playerLeft(id); }, DROP_GRACE_MS));
  };

  io.on('connection', (socket) => {
    const player = engine.byToken(socket.handshake.auth?.token);
    if (!player) { socket.emit('gone'); socket.disconnect(); return; }
    const old = sockets.get(player.id);
    sockets.set(player.id, socket);
    clearTimeout(leaving.get(player.id));
    engine.playerBack(player.id);
    if (old) { old.emit('replaced'); old.disconnect(); }
    const send = () => { if (engine.byToken(player.token) === player) socket.emit('view', engine.playerView(player)); };
    socket.on('sync', (ack) => { send(); if (typeof ack === 'function') ack(); });
    const handle = (event: string, act: (msg: Record<string, unknown> | null) => void) => socket.on(event, (msg, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        act(msg);
        reply({ ok: true });
      } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        reply({ ok: false, error: e instanceof GameError ? e.message : 'Something went wrong.' });
        send();
      }
    });
    handle('answer', (msg) => engine.answer(player.id, msg?.questionId, msg?.part, msg?.option));
    handle('power', (msg) => engine.usePower(player.id, msg?.power, msg?.targetId));
    socket.on('disconnect', () => {
      if (sockets.get(player.id) === socket) { sockets.delete(player.id); leftAt.set(player.id, Date.now()); if (!closing) waitThenPause(player.id); onPresence(); }
    });
    send();
    onPresence();
  });

  return {
    io,
    /** Phones dropping because the server is stopping is not a reason to pause. */
    stopWatching() { closing = true; for (const t of leaving.values()) clearTimeout(t); },
    connected: () => new Set(sockets.keys()),
    broadcast() {
      for (const [id, socket] of sockets) {
        const player = engine.state.players.find((t) => t.id === id);
        // Removed by the host, or replaced by a phone that used a rejoin code.
        if (!player || player.token !== socket.handshake.auth.token) {
          sockets.delete(id);
          socket.emit('gone');
          socket.disconnect();
        } else socket.emit('view', engine.playerView(player));
      }
    },
  };
}
