import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Engine, GameError, STATE_VERSION } from './engine';
import { hostSockets } from './host';
import { playerSockets } from './players';
import { Store } from './store';

export interface AppOptions { root: string; distDir?: string; dataDir?: string; contentDir?: string; port: number }

/** One web server: phones play at /, the host runs the quiz at /host, and the computer shows /screen to the room. */
export async function startApp(o: AppOptions) {
  const store = new Store(o.dataDir ?? path.join(o.root, 'data'), o.contentDir ?? path.join(o.root, 'content'), path.join(o.root, 'wifi.json'));
  const quiz = store.loadQuiz();
  const saved = store.loadGame();
  if (saved && saved.version !== STATE_VERSION) store.archiveGame();
  const dist = o.distDir ?? path.join(o.root, 'dist');
  let queued = false;
  const onChange = () => {
    store.saveGame(engine.snapshot());
    // Several changes in one go send one update.
    if (queued) return;
    queued = true;
    setImmediate(() => { queued = false; players.broadcast(); host.broadcast(); });
  };
  const engine: Engine = saved ? Engine.restore(quiz, saved, Date.now, onChange) : new Engine(quiz, undefined, Date.now, onChange);

  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  let port = o.port;
  const players = playerSockets(server, engine, () => host.broadcast());
  const host = hostSockets(server, engine, store, () => port, players.connected);

  const page = (which: string) => (_req: Request, res: Response) => { res.set('Cache-Control', 'no-store').sendFile(path.join(dist, which, 'index.html')); };
  app.use(express.json({ limit: '10kb' }));
  app.use('/media/images', express.static(store.images, { maxAge: '1h', index: false }));
  app.use('/media/faces', express.static(store.faces, { index: false }));
  app.use('/host', express.static(path.join(dist, 'admin'), { index: false }));
  app.use(express.static(path.join(dist, 'player'), { index: false }));
  app.get(['/host', '/screen', '/intro'], page('admin'));
  app.get(['/', '/r/:code'], page('player'));
  app.post('/api/join', (req, res) => { res.json({ token: engine.join({ name: req.body?.name, joinId: req.body?.joinId }).token }); });
  app.post('/api/rejoin', (req, res) => { res.json({ token: engine.useRejoin(req.body?.code).token }); });
  app.use((_req, res) => { res.status(404).type('text').send('Not found'); });
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const known = err instanceof GameError;
    if (!known && !err.status) console.error(err);
    res.status(known ? 400 : err.status ?? 500).json({ error: known ? err.message : 'Something went wrong. Try again.' });
  });

  port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '0.0.0.0', () => resolve((server.address() as AddressInfo).port));
  });

  const tick = setInterval(() => engine.tick(), 100);
  // Keeps the saved time left fresh, and picks up a Wi-Fi change in the join panel.
  const save = setInterval(() => { if (engine.state.timer?.endsAt) store.saveGame(engine.snapshot()); }, 1000);
  const refresh = setInterval(() => host.broadcast(), 10_000);

  return {
    engine, port, key: host.key, restored: engine.state.stage !== 'lobby',
    async close() {
      players.stopWatching();
      for (const t of [tick, save, refresh]) clearInterval(t);
      store.saveGame(engine.snapshot());
      await Promise.all([players.io.close(), host.io.close()]);
    },
  };
}
