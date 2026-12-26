import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server, type Socket } from 'socket.io';
import { GameError, type Engine } from './engine';
import type { Store } from './store';

export const DROP_GRACE_MS = 3000;

export function createPlayerServer(engine: Engine, store: Store, dist: string, onPresence: () => void) {
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  // Short pings, so a phone that vanishes shows as offline within a few seconds.
  const io = new Server(server, { pingInterval: 4000, pingTimeout: 6000, maxHttpBufferSize: 20_000 });
  const sockets = new Map<string, Socket>();
  const leftAt = new Map<string, number>();
  const leaving = new Map<string, NodeJS.Timeout>();
  let closing = false;
  // A short Wi-Fi drop still counts as here, so a question isn't cut short on a team that's about to be back.
  engine.isActive = (teamId) => sockets.has(teamId) || Date.now() - (leftAt.get(teamId) ?? 0) < 15_000;

  /** A refresh or quick blip comes back within the grace time and doesn't stop the game. */
  const waitThenPause = (teamId: string) => {
    clearTimeout(leaving.get(teamId));
    leaving.set(teamId, setTimeout(() => { leaving.delete(teamId); if (!sockets.has(teamId)) engine.teamLeft(teamId); }, DROP_GRACE_MS));
  };

  app.use(express.json({ limit: '4mb' }));
  app.use('/media/images', express.static(store.images, { maxAge: '1h', index: false }));
  app.use('/media/uploads', express.static(store.uploads, { maxAge: '1h', index: false }));
  app.use(express.static(dist, { index: false }));

  app.post('/api/join', (req, res) => {
    const { name, size, joinId, photo } = req.body ?? {};
    let team = engine.findJoin(joinId);
    if (!team) {
      engine.checkJoin({ name, size }); // Before saving the photo, so rejected joins leave no files.
      team = engine.join({ name, size, joinId, photo: photo ? store.saveJpeg(store.uploads, photo) : null });
    }
    res.json({ token: team.token });
  });
  app.post('/api/rejoin', (req, res) => { res.json({ token: engine.useRejoin(req.body?.code).token }); });
  app.post('/api/reaction', (req, res) => {
    const team = engine.byToken(req.body?.token);
    if (!team) throw new GameError('Your team was not found. Refresh the page.');
    if (!engine.canReact()) throw new GameError('The reaction round has closed.');
    engine.react(team.id, store.saveJpeg(store.uploads, req.body.photo));
    res.json({ ok: true });
  });
  app.get(['/', '/r/:code'], (_req, res) => {
    res.set('Cache-Control', 'no-store').sendFile(path.join(dist, 'index.html'));
  });
  app.use((_req, res) => { res.status(404).type('text').send('Not found'); });
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const known = err instanceof GameError;
    if (!known && !err.status) console.error(err);
    res.status(known ? 400 : err.status ?? 500).json({
      error: known ? err.message : err.status === 413 ? 'That picture is too big.' : 'Something went wrong. Try again.',
    });
  });

  io.on('connection', (socket) => {
    const team = engine.byToken(socket.handshake.auth?.token);
    if (!team) { socket.emit('gone'); socket.disconnect(); return; }
    const old = sockets.get(team.id);
    sockets.set(team.id, socket);
    clearTimeout(leaving.get(team.id));
    engine.teamBack(team.id);
    if (old) { old.emit('replaced'); old.disconnect(); }
    const send = () => { if (engine.byToken(team.token) === team) socket.emit('view', engine.playerView(team)); };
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
    handle('answer', (msg) => engine.answer(team.id, msg?.questionId, msg?.part, msg?.option));
    handle('power', (msg) => engine.usePower(team.id, msg?.power, msg?.targetId));
    socket.on('disconnect', () => {
      if (sockets.get(team.id) === socket) { sockets.delete(team.id); leftAt.set(team.id, Date.now()); if (!closing) waitThenPause(team.id); onPresence(); }
    });
    send();
    onPresence();
  });

  return {
    server, io,
    /** Phones dropping because the server is stopping is not a reason to pause. */
    stopWatching() { closing = true; for (const t of leaving.values()) clearTimeout(t); },
    connected: () => new Set(sockets.keys()),
    broadcast() {
      for (const [teamId, socket] of sockets) {
        const team = engine.state.teams.find((t) => t.id === teamId);
        // Removed by the host, or replaced by a phone that used a rejoin code.
        if (!team || team.token !== socket.handshake.auth.token) {
          sockets.delete(teamId);
          socket.emit('gone');
          socket.disconnect();
        } else socket.emit('view', engine.playerView(team));
      }
    },
  };
}
