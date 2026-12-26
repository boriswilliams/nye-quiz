import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import type { AdminCommand, AdminView, CommandResult, NetAddress } from '../shared/types';
import { GameError, type Engine } from './engine';
import type { Store } from './store';

/** Likely Wi-Fi addresses first, virtual adapters last. */
export function lanAddresses(): NetAddress[] {
  const rank = (a: NetAddress) =>
    (/vethernet|wsl|virtualbox|vmware|hyper-v|docker|tailscale|vpn|zerotier/i.test(a.name) ? 10 : 0) +
    (/wi-?fi|wlan|wireless/i.test(a.name) ? 0 : 1) + (/^(192\.168|10)\./.test(a.address) ? 0 : 2);
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => ({ name, address: i.address })))
    .sort((a, b) => rank(a) - rank(b));
}

export function createAdminServer(engine: Engine, store: Store, dist: string, port: () => number, playerPort: () => number, connected: () => Set<string>) {
  // The server only listens on 127.0.0.1. These checks also stop other websites
  // open in the host's browser from talking to it.
  const allowed = (req: http.IncomingMessage) => {
    const hosts = [`localhost:${port()}`, `127.0.0.1:${port()}`];
    const { host, origin } = req.headers;
    return !!host && hosts.includes(host) && (!origin || hosts.some((h) => origin === `http://${h}`));
  };
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 12_000_000, allowRequest: (req, cb) => cb(null, allowed(req)) });

  app.use((req, res, next) => { if (allowed(req)) next(); else res.status(403).type('text').send('Admin is only available on the host laptop.'); });
  app.use('/media/images', express.static(store.images));
  app.use('/media/uploads', express.static(store.uploads));
  app.use('/media/faces', express.static(store.faces));
  app.use(express.static(dist, { index: false }));
  app.get('/', (_req, res) => { res.set('Cache-Control', 'no-store').sendFile(path.join(dist, 'index.html')); });

  const view = (): AdminView => ({ ...engine.adminView(connected()), addresses: lanAddresses(), playerPort: playerPort() });

  function run(c: AdminCommand): CommandResult {
    switch (c.type) {
      case 'next': engine.next(); break;
      case 'pause': engine.pause(); break;
      case 'resume': engine.resume(); break;
      case 'addTime': engine.addTime(c.seconds); break;
      case 'finish': engine.finish(); break;
      case 'drop': engine.drop(); break;
      case 'replay': engine.replay(); break;
      case 'goto': engine.goto(c.roundIndex, c.questionIndex); break;
      case 'joinLock': engine.setJoinLock(c.locked); break;
      case 'adjust': engine.adjust(c.teamId, c.delta, c.reason); break;
      case 'setPick': engine.setPick(c.teamId, c.part, c.option); break;
      case 'givePower': engine.givePower(c.teamId, c.power); break;
      case 'takePower': engine.takePower(c.teamId, c.powerId); break;
      case 'rename': engine.rename(c.teamId, c.name); break;
      case 'remove': engine.remove(c.teamId); break;
      case 'rejoin': engine.createRejoin(c.teamId); break;
      case 'hideTeamPhoto': engine.hideTeamPhoto(c.teamId, c.hidden); break;
      case 'hideReaction': engine.hideReaction(c.teamId, c.hidden); break;
      case 'saveQuestion': engine.saveQuestion(c.roundIndex, c.questionIndex, c.question); store.saveQuiz(engine.quiz); break;
      case 'upload': return { ok: true, name: store.saveJpeg(c.kind === 'face' ? store.faces : store.images, c.dataUrl) };
      case 'reset': store.archiveGame(); engine.reset(); break;
      default: throw new GameError('Unknown command.');
    }
    return { ok: true };
  }

  io.on('connection', (socket) => {
    socket.emit('view', view());
    socket.on('cmd', (c: AdminCommand, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try { reply(run(c)); } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        reply({ ok: false, error: e instanceof GameError ? e.message : 'Something went wrong. Check the server window.' });
      }
    });
  });
  return { server, io, broadcast: () => io.emit('view', view()) };
}
