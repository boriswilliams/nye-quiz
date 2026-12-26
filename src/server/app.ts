import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createAdminServer } from './adminServer';
import { Engine, STATE_VERSION } from './engine';
import { createPlayerServer } from './playerServer';
import { Store } from './store';

export interface AppOptions { root: string; distDir?: string; dataDir?: string; contentDir?: string; playerPort: number; adminPort: number }

export async function startApp(o: AppOptions) {
  const store = new Store(o.dataDir ?? path.join(o.root, 'data'), o.contentDir ?? path.join(o.root, 'content'));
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
    setImmediate(() => { queued = false; player.broadcast(); admin.broadcast(); });
  };
  const engine: Engine = saved ? Engine.restore(quiz, saved, Date.now, onChange) : new Engine(quiz, undefined, Date.now, onChange);
  const ports = { player: o.playerPort, admin: o.adminPort };
  const player = createPlayerServer(engine, store, path.join(dist, 'player'), () => admin.broadcast());
  const admin = createAdminServer(engine, store, path.join(dist, 'admin'), () => ports.admin, () => ports.player, player.connected);

  const listen = (s: typeof player.server, port: number, host: string) => new Promise<number>((resolve, reject) => {
    s.once('error', reject);
    s.listen(port, host, () => resolve((s.address() as AddressInfo).port));
  });
  ports.player = await listen(player.server, o.playerPort, '0.0.0.0');
  ports.admin = await listen(admin.server, o.adminPort, '127.0.0.1');

  const tick = setInterval(() => engine.tick(), 100);
  // Keeps the saved time left fresh, and picks up a Wi-Fi change in the join panel.
  const save = setInterval(() => { if (engine.state.timer?.endsAt) store.saveGame(engine.snapshot()); }, 1000);
  const refresh = setInterval(() => admin.broadcast(), 10_000);

  return {
    engine, ports, restored: engine.state.stage !== 'lobby',
    async close() {
      player.stopWatching();
      for (const t of [tick, save, refresh]) clearInterval(t);
      store.saveGame(engine.snapshot());
      await Promise.all([player.io.close(), admin.io.close()]);
    },
  };
}
