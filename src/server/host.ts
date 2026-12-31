import type http from 'node:http';
import os from 'node:os';
import { Server } from 'socket.io';
import type { AdminCommand, AdminView, CommandResult, NetAddress } from '../shared/types';
import { GameError, type Engine } from './engine';
import type { Store } from './store';

export const HOST_SOCKET_PATH = '/host-io';

/** Likely Wi-Fi addresses first, virtual adapters last. */
export function lanAddresses(): NetAddress[] {
  const rank = (a: NetAddress) =>
    (/vethernet|wsl|virtualbox|vmware|hyper-v|docker|podman|virbr|br-|tailscale|vpn|zerotier/i.test(a.name) ? 10 : 0) +
    (/wi-?fi|wlan|wlp|wireless/i.test(a.name) ? 0 : 1) + (/^(192\.168|10)\./.test(a.address) ? 0 : 2);
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => ({ name, address: i.address })))
    .sort((a, b) => rank(a) - rank(b));
}

/**
 * The host's screen, normally on their phone. It needs the secret key from the host link.
 * The quiz computer itself gets in without it, so it can show the link as a QR code.
 */
export function hostSockets(server: http.Server, engine: Engine, store: Store, port: () => number, connected: () => Set<string>) {
  const key = store.hostKey();
  // Same-machine requests must also name localhost, so other websites open in that browser can't get in.
  const isLocal = (req: http.IncomingMessage) => {
    const hosts = [`localhost:${port()}`, `127.0.0.1:${port()}`];
    const { host, origin } = req.headers;
    return /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? '') &&
      !!host && hosts.includes(host) && (!origin || hosts.some((h) => origin === `http://${h}`));
  };
  const io = new Server(server, { path: HOST_SOCKET_PATH, maxHttpBufferSize: 12_000_000, destroyUpgrade: false });
  io.use((socket, next) => next(socket.handshake.auth?.key === key || isLocal(socket.request) ? undefined : new Error('wrong key')));

  let phones = 0;
  const view = (): AdminView => ({ ...engine.adminView(connected()), addresses: lanAddresses(), port: port(), key, hostPhones: phones, wifi: store.wifi() });
  const broadcast = () => io.emit('view', view());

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
      case 'assign': engine.assign(c.playerId, c.person); break;
      case 'adjust': engine.adjust(c.playerId, c.delta, c.reason); break;
      case 'setPick': engine.setPick(c.playerId, c.part, c.option); break;
      case 'givePower': engine.givePower(c.playerId, c.power); break;
      case 'takePower': engine.takePower(c.playerId, c.powerId); break;
      case 'rename': engine.rename(c.playerId, c.name); break;
      case 'remove': engine.remove(c.playerId); break;
      case 'rejoin': engine.createRejoin(c.playerId); break;
      case 'saveQuestion': engine.saveQuestion(c.roundIndex, c.questionIndex, c.question); store.saveQuiz(engine.quiz); break;
      case 'upload': return { ok: true, name: store.saveJpeg(c.kind === 'face' ? store.faces : store.images, c.dataUrl) };
      case 'reset': store.archiveGame(); engine.reset(); break;
      default: throw new GameError('Unknown command.');
    }
    return { ok: true };
  }

  io.on('connection', (socket) => {
    if (!isLocal(socket.request)) {
      phones++;
      broadcast();
      socket.on('disconnect', () => { phones--; broadcast(); });
    } else socket.emit('view', view());
    socket.on('cmd', (c: AdminCommand, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try { reply(run(c)); } catch (e) {
        if (!(e instanceof GameError)) console.error(e);
        reply({ ok: false, error: e instanceof GameError ? e.message : 'Something went wrong. Check the quiz window on the computer.' });
      }
    });
  });
  return { io, key, broadcast };
}
