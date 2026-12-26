// Browser tests. Run everything, or name parts: tsx tests/e2e.ts game powers reconnect security
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import jsQR from 'jsqr';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { io } from 'socket.io-client';
import { lanAddresses } from '../src/server/adminServer';
import { startApp } from '../src/server/app';

const root = path.resolve(import.meta.dirname, '..');
const shots = process.env.SHOTS;
const distDir = path.resolve(root, process.env.QUIZ_DIST ?? 'dist');
const wanted = process.argv.slice(2);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'quiz-e2e-'));
type App = Awaited<ReturnType<typeof startApp>>;

const jpeg = path.join(root, 'content/images', fs.readdirSync(path.join(root, 'content/images'))[0]);
const setup = async (name: string, ports = { playerPort: 0, adminPort: 0 }) => {
  const contentDir = path.join(work, name, 'content');
  if (!fs.existsSync(contentDir)) fs.cpSync(path.join(root, 'content'), contentDir, { recursive: true });
  return startApp({ root, distDir, contentDir, dataDir: path.join(work, name, 'data'), ...ports });
};
const phoneUrl = (app: App) => `http://127.0.0.1:${app.ports.player}/`;
const shot = async (p: Page, name: string) => { if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) }); };
const waitStage = async (app: App, stage: string) => {
  for (let i = 0; i < 100 && app.engine.state.stage !== stage; i++) await new Promise((r) => setTimeout(r, 30));
  assert.equal(app.engine.state.stage, stage);
};
async function openAdmin(b: Browser, app: App) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  p.on('dialog', (d) => void d.accept());
  await p.goto(`http://localhost:${app.ports.admin}`);
  await p.getByRole('heading', { name: 'Waiting for teams' }).or(p.getByRole('heading', { name: 'Paused' })).waitFor();
  return p;
}
async function join(ctx: BrowserContext, app: App, name: string, photo = true) {
  const p = await ctx.newPage();
  await p.goto(phoneUrl(app));
  await p.getByLabel('Team name').fill(name);
  await p.getByRole('button', { name: '6', exact: true }).click();
  if (photo) { await p.locator('input[type=file]').first().setInputFiles(jpeg); await p.locator('img.preview').waitFor(); }
  else await p.getByLabel('Join without a picture').check();
  await p.getByRole('button', { name: 'Join the quiz' }).click();
  await p.getByRole('heading', { name: "You're in!" }).waitFor();
  return p;
}
/** Presses the big button, unless the game has already moved past that stage by itself. */
async function step(app: App, admin: Page, from: string, to: string) {
  if (app.engine.state.stage === from) await admin.locator('.controls .main').click();
  await waitStage(app, to);
}
const sounds = (p: Page) => p.evaluate(() => (window as unknown as { __sounds: string[] }).__sounds);
async function noOverflow(p: Page, what: string) {
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 0, `${what}: page is ${over}px too wide`);
}

async function game() {
  const app = await setup('game');
  const [cr, wk] = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    const admin = await openAdmin(cr, app);
    const sizes = [
      { b: wk, w: 320, h: 568 }, { b: wk, w: 390, h: 844 }, { b: cr, w: 360, h: 740 }, { b: cr, w: 430, h: 932 }, { b: wk, w: 740, h: 360 },
    ];
    const names = ['Quizzy Rascals and Friends', 'Les Ânes', 'Agatha Quiztie', 'The Winning Team', 'Sarnia'].map((n) => n.slice(0, 24));
    const phones: Page[] = [];
    const messages: string[] = [];
    for (const [i, s] of sizes.entries()) {
      const ctx = await s.b.newContext({ viewport: { width: s.w, height: s.h }, hasTouch: true, deviceScaleFactor: 2 });
      const p = await join(ctx, app, names[i], i !== 3);
      p.on('websocket', (ws) => ws.on('framereceived', (f) => messages.push(String(f.payload))));
      await p.reload(); // Refresh in the lobby keeps the team, and starts message capture.
      await p.getByRole('heading', { name: "You're in!" }).waitFor();
      phones.push(p);
    }
    assert.equal(app.engine.state.teams.length, 5);
    await shot(phones[0], 'lobby-320');
    // The tutorial flicks through, explains the cold plunge, and keeps the others secret.
    const lobby = await phones[0].locator('.tutorial').innerText();
    assert.match(lobby, /Cold plunge/i); assert.doesNotMatch(lobby, /poo|2x/i);
    for (let i = 2; i <= 6; i++) { await phones[0].getByRole('button', { name: 'Next' }).click(); await phones[0].getByText(`${i} of 6`).waitFor(); if (i === 5) { await phones[0].waitForTimeout(400); await shot(phones[0], 'tutorial-320'); } }
    await noOverflow(phones[0], 'tutorial');

    // QR code decodes to a phone address.
    await admin.getByRole('button', { name: 'Show join QR code' }).click();
    await admin.waitForTimeout(400);
    const png = PNG.sync.read(await admin.locator('.join-panel .qr').screenshot());
    assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data, `http://${lanAddresses()[0]?.address ?? 'localhost'}:${app.ports.player}/`);
    await shot(admin, 'admin-join');
    await admin.getByRole('button', { name: 'Close', exact: true }).click();

    const main = admin.locator('.controls .main');
    await main.click();
    let played = 0;
    for (const [ri, round] of app.engine.quiz.rounds.entries()) {
      await waitStage(app, 'roundIntro');
      await phones[0].getByRole('heading', { name: round.title }).waitFor();
      if (ri === 0) assert.equal(await phones[0].locator('.tutorial').count(), 0);
      if (round.power || round.penalty) { await phones[0].locator('.powercard').waitFor(); await shot(phones[0], `intro-${round.id}`); }
      await main.click();
      for (const [qi, q] of round.questions.entries()) {
        await waitStage(app, 'preview');
        if (round.id === 'music' && qi === 0) await shot(admin, 'admin-music');
        messages.length = 0;
        await step(app, admin, 'preview', 'open');
        await Promise.all(phones.map(async (p, pi) => {
          for (const [x, part] of q.parts.entries()) {
            const o = pi < 3 ? part.correct : (part.correct + 1) % 4; // Phones 1-3 right, 4-5 wrong.
            const option = p.locator('.options').nth(x).locator('.option').nth(o);
            await option.evaluate((el) => el.scrollIntoView({ block: 'center' }));
            await option.click();
            if (pi === 0 && x === 0 && qi === 0) {
              await noOverflow(p, q.id);
              if (['lo1', 'fs1', 'dz1'].includes(q.id)) await shot(p, `${q.id}-320`);
            }
          }
          if (q.image) await p.waitForFunction(() => { const i = document.querySelector<HTMLImageElement>('.qimage'); return !!i?.complete && i.naturalWidth > 0; });
        }));
        // No button press: results show because every team is in.
        await waitStage(app, 'reveal');
        assert.ok(messages.length > 0);
        const early = messages.filter((m) => !m.includes('"stage":"reveal"') && !m.includes('"stage":"scores"'));
        assert.ok(!early.some((m) => m.includes('"correct"') || m.includes('hostNote')), `${q.id} leaked its answer`);
        await phones[0].getByText('Correct!').waitFor();
        await phones[4].getByText(round.penalty ? 'Wrong!' : 'Not this time').waitFor();
        for (const [i, p] of phones.entries()) await noOverflow(p, `${q.id} result on phone ${i + 1}`);
        if (round.power && qi === 0) { await phones[0].getByText("You've won a").waitFor(); await shot(phones[0], `won-${round.id}`); }
        if (q.id === 'fs1') await shot(phones[1], 'reveal-smash');
        await step(app, admin, 'reveal', qi === 5 ? 'standings' : 'scores');
        if (qi < 5) {
          await phones[4].getByText('most points on that question').waitFor();
          if (ri === 0 && qi === 1) await shot(phones[0], 'scores-320');
          if (ri + qi > 0) await step(app, admin, 'scores', 'preview'); // The first one is left to move on by itself.
          else { const t = Date.now(); for (let i = 0; i < 400 && app.engine.state.stage === 'scores'; i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(Date.now() - t < 5600, 'scores stayed too long'); }
        }
        played++;
      }
      await waitStage(app, 'standings');
      await phones[1].getByText(`After round ${ri + 1}`).waitFor();
      await phones[4].getByText('most points this round').waitFor();
      if (ri === 0) await shot(phones[0], 'standings-320');
      await main.click(); await waitStage(app, 'reaction');
      await Promise.all(phones.slice(0, 4).map(async (p) => {
        await p.locator('input[type=file]').first().setInputFiles(jpeg);
        await p.getByText('Sent!').waitFor();
      }));
      if (ri === 0) await shot(phones[1], 'reaction');
      await main.click(); await waitStage(app, 'gallery');
      for (const p of phones) assert.equal(await p.locator('.gallery li').count(), 5);
      await phones[4].waitForFunction(() => document.querySelectorAll('.gallery img').length === 4);
      if (ri === 0) await shot(phones[2], 'gallery');
      await main.click();
    }
    assert.equal(played, 48);
    assert.ok((await sounds(phones[0])).includes('fanfare'));
    await waitStage(app, 'final');
    await phones[0].locator('.podium').waitFor();
    for (const [i, p] of phones.entries()) await noOverflow(p, `final on phone ${i + 1}`);
    await shot(phones[0], 'final-320');
    const board = app.engine.playerView(app.engine.state.teams[0]).teams;
    assert.ok(board[2].score > 30_000 && board[3].score === -3000);
  } finally { await Promise.all([cr.close(), wk.close()]); await app.close(); }
}

async function powers() {
  const app = await setup('powers');
  const [cr, wk] = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    const admin = await openAdmin(cr, app);
    const a = await join(await wk.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2 }), app, 'Alpha', false);
    const b = await join(await cr.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), app, 'Beta', false);
    const c = await join(await cr.newContext({ viewport: { width: 740, height: 360 } }), app, 'Gamma', false);
    const [ta, tb] = app.engine.state.teams.map((t) => t.id);
    const jump = async (r: number, q: number) => { await admin.getByLabel('Jump to a question').selectOption(`${r}:${q}`); await waitStage(app, 'preview'); };
    const right = () => app.engine.question.parts[0].correct;

    // The host can hand out a power-up.
    await admin.locator('.team', { hasText: 'Alpha' }).click();
    await admin.getByLabel('Give a power-up').selectOption('poo');
    await admin.getByLabel('Take Poo flick away').waitFor();
    app.engine.givePower(ta, 'double'); app.engine.givePower(ta, 'cold'); app.engine.givePower(tb, 'double');

    // Alpha uses poo on Beta and 2x on itself, from the bar at the bottom.
    await jump(4, 0);
    await a.locator('.power', { hasText: 'Poo flick' }).click();
    await shot(a, 'picker-320');
    await a.locator('.victims button', { hasText: 'Beta' }).click();
    await a.getByText('On Beta').waitFor();
    await a.locator('.power', { hasText: '2x points' }).click();
    await a.getByRole('button', { name: 'Use it on this question' }).click();
    await a.getByText('Active now').waitFor();
    await noOverflow(a, 'power bar');
    assert.equal(await a.locator('.power', { hasText: 'Cold plunge' }).isDisabled(), true); // Nothing to lose here.
    await b.locator('.power', { hasText: '2x points' }).click();
    await b.getByRole('button', { name: 'Use it on this question' }).click();
    await b.getByText('Active now').waitFor();
    await shot(admin, 'admin-powers');
    await step(app, admin, 'preview', 'open');
    await b.getByText("Oo smelly boy, you've got poo all over you!").waitFor();
    await b.waitForTimeout(900);
    await shot(b, 'poo');
    assert.equal(await b.locator('.option').count(), 0);
    assert.ok((await sounds(b)).includes('splat'));
    // The bar must not cover the last answer once scrolled to the end.
    await a.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const [last, bar] = await Promise.all([a.locator('.option').last().boundingBox(), a.locator('.powerbar').boundingBox()]);
    assert.ok(last!.y + last!.height <= bar!.y, 'power bar covers an answer');
    await shot(a, 'question-with-bar-320');
    await a.locator('.option').nth(right()).click();
    await c.locator('.option').nth(right()).click();
    await waitStage(app, 'reveal'); // Beta can't answer, so nobody waits for it.
    await a.getByText('with 2x').waitFor();
    await b.getByText('Covered in poo').waitFor();
    assert.equal(app.engine.playerView(app.engine.team(tb)).powers[0].ready, 1);

    // Skip to results with the button. Music waits for the host.
    await jump(2, 0);
    await a.getByText('Listen up!').waitFor();
    await step(app, admin, 'preview', 'open');
    await admin.getByRole('button', { name: 'Skip to results' }).click();
    await waitStage(app, 'reveal');

    // Danger Zone: Alpha is protected by a cold plunge, Beta loses points, Gamma passes.
    await jump(6, 0);
    const before = [a, b, c].map((_, i) => app.engine.playerView(app.engine.state.teams[i]).me.score);
    await a.locator('.power', { hasText: 'Cold plunge' }).click();
    await a.getByRole('button', { name: 'Use it on this question' }).click();
    await a.getByText('Active now').waitFor();
    await step(app, admin, 'preview', 'open');
    await a.getByText("You're protected").waitFor();
    assert.equal(await a.getByRole('button', { name: 'Pass' }).count(), 0); // No need to pass when protected.
    await a.locator('.option').nth((right() + 1) % 4).click();
    await b.locator('.option').nth((right() + 1) % 4).click();
    await c.getByRole('button', { name: 'Pass' }).click();
    await waitStage(app, 'reveal');
    await a.getByText('your cold plunge saved you').waitFor();
    await b.getByText('Wrong! -500').waitFor();
    await c.getByText('You passed').waitFor();
    await shot(b, 'danger-wrong');
    const after = [a, b, c].map((_, i) => app.engine.playerView(app.engine.state.teams[i]).me.score);
    assert.deepEqual(after.map((n, i) => n - before[i]), [0, -500, 0]);

    // Mute sticks after a refresh.
    await b.getByRole('button', { name: 'Turn sound off' }).click();
    await b.reload();
    await b.getByRole('button', { name: 'Turn sound on' }).waitFor();
  } finally { await Promise.all([cr.close(), wk.close()]); await app.close(); }
}

async function reconnect() {
  let app = await setup('reconnect');
  const ports = { playerPort: app.ports.player, adminPort: app.ports.admin };
  const [cr, wk] = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    const admin = await openAdmin(cr, app);
    const main = admin.locator('.controls .main');
    const ctx = await wk.newContext({ viewport: { width: 390, height: 844 } });
    const a = await join(ctx, app, 'Alpha');
    const ctxB = await cr.newContext({ viewport: { width: 360, height: 740 } });
    let b = await join(ctxB, app, 'Beta', false);
    await main.click(); await waitStage(app, 'roundIntro'); await main.click(); await waitStage(app, 'preview'); await step(app, admin, 'preview', 'open');
    app.engine.addTime(60);
    const right = app.engine.question.parts[0].correct;

    // Refresh mid-question keeps the answer.
    await a.locator('.option').nth(right).click();
    await a.getByText('Answer in.').waitFor();
    await a.reload();
    await a.locator('.option.mine').waitFor();

    // A refresh is too quick to pause the game.
    await b.waitForTimeout(3300);
    assert.equal(app.engine.state.paused, false);

    // Wi-Fi drop mid-question pauses everyone, then carries on when the phone is back.
    await ctxB.setOffline(true);
    await admin.getByRole('heading', { name: 'Paused: waiting for Beta' }).waitFor({ timeout: 25_000 });
    await a.getByText('Waiting for Beta to reconnect.').waitFor();
    await shot(admin, 'admin-waiting');
    await ctxB.setOffline(false);
    await a.getByText('Waiting for Beta').waitFor({ state: 'detached', timeout: 15_000 });
    assert.equal(app.engine.state.paused, false);
    await b.getByText('Reconnecting').waitFor({ state: 'detached', timeout: 15_000 });
    assert.equal(app.engine.state.stage, 'open', 'a short drop cut the question off');

    // Pause covers phones and freezes time.
    await admin.getByRole('button', { name: 'Pause' }).click();
    await a.getByRole('heading', { name: 'Paused' }).waitFor();
    const left = app.engine.remaining();
    await a.waitForTimeout(700);
    assert.equal(app.engine.remaining(), left);

    // Server restart mid-question.
    await app.close();
    app = await setup('reconnect', ports);
    assert.equal(app.engine.state.paused, true);
    assert.equal(app.engine.remaining(), left);
    // The host page says when it has lost the server, and recovers by itself.
    await admin.getByText('The quiz server has stopped').waitFor({ state: 'detached', timeout: 15_000 });
    await admin.getByRole('button', { name: 'Resume' }).click();
    await a.locator('.option.mine').waitFor({ timeout: 15_000 });
    await a.getByRole('heading', { name: 'Paused' }).waitFor({ state: 'detached', timeout: 15_000 });
    app.engine.state.timer!.totalMs += 60_000; app.engine.state.timer!.endsAt! += 60_000;
    await b.locator('.option').nth(right).click(); await waitStage(app, 'reveal');
    await a.getByText('Correct!').waitFor();

    // Closing the phone pauses too, and the host can carry on without them.
    await b.close();
    await admin.getByRole('button', { name: 'Continue without Beta' }).click({ timeout: 15_000 });
    await a.getByText('Waiting for Beta').waitFor({ state: 'detached' });
    assert.equal(app.engine.state.paused, false);
    b = await ctxB.newPage();
    await b.goto(phoneUrl(app));
    await b.locator('.top .who', { hasText: 'Beta' }).waitFor();

    // Same team in a second tab: newest wins, and the first can take it back.
    const a2 = await ctx.newPage();
    await a2.goto(phoneUrl(app));
    await a.getByRole('heading', { name: 'Open somewhere else' }).waitFor();
    await a.getByRole('button', { name: 'Use this one instead' }).click();
    await a2.getByRole('heading', { name: 'Open somewhere else' }).waitFor();
    await a2.close();

    // Rejoin code on a new phone. The old phone is signed out and the score carries over.
    const score = app.engine.playerView(app.engine.state.teams[0]).me.score;
    await admin.locator('.team', { hasText: 'Alpha' }).click();
    await admin.getByRole('button', { name: 'Move to another phone' }).click();
    await admin.locator('.rejoin .qr canvas').waitFor();
    await admin.waitForTimeout(400);
    await admin.locator('.rejoin .qr').scrollIntoViewIfNeeded();
    const png = PNG.sync.read(await admin.locator('.rejoin .qr').screenshot());
    const link = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
    const code = app.engine.state.teams[0].rejoinCode;
    assert.ok(link?.endsWith(`/r/${code}`), `rejoin QR read as ${link}`);
    const fresh = await (await cr.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    await fresh.goto(`${phoneUrl(app)}r/${code}`);
    await fresh.locator('.top .who', { hasText: 'Alpha' }).waitFor();
    assert.equal(await fresh.locator('.top .score').innerText(), score.toLocaleString('en-GB'));
    await a.getByText("isn't in this game any more").waitFor();

    // Manual score, then removal.
    await admin.getByLabel('Points', { exact: true }).fill('250');
    await admin.getByRole('button', { name: 'Add', exact: true }).click();
    await fresh.locator('.top .score', { hasText: (score + 250).toLocaleString('en-GB') }).waitFor();
    await shot(admin, 'admin-manage');
    await admin.getByRole('button', { name: 'Remove team' }).click();
    await fresh.getByText("isn't in this game any more").waitFor();
  } finally { await Promise.all([cr.close(), wk.close()]); await app.close(); }
}

async function security() {
  const app = await setup('security');
  try {
    const status = (port: number, p: string, headers = {}, host = '127.0.0.1') => new Promise<number | string>((resolve) => {
      const req = http.get({ host, port, path: p, headers, timeout: 3000 }, (r) => { r.resume(); resolve(r.statusCode!); });
      req.on('error', (e: NodeJS.ErrnoException) => resolve(e.code ?? 'error'));
      req.on('timeout', () => { req.destroy(); resolve('timeout'); });
    });
    const { player, admin } = app.ports;
    const lan = lanAddresses();
    assert.ok(lan.length > 0, 'needs a network to test admin lock-down');
    for (const a of lan) {
      assert.equal(await status(player, '/', {}, a.address), 200, `phones blocked on ${a.name}`);
      assert.notEqual(await status(admin, '/', {}, a.address), 200, `admin reachable on ${a.address}`);
      assert.equal(typeof await status(admin, '/', {}, a.address), 'string');
    }
    assert.equal(await status(admin, '/', { host: `localhost:${admin}` }), 200);
    assert.equal(await status(admin, '/', { host: 'evil.example' }), 403);
    assert.equal(await status(admin, '/', { host: `localhost:${admin}`, origin: 'http://evil.example' }), 403);
    assert.notEqual(await status(admin, '/socket.io/?EIO=4&transport=polling', { host: `localhost:${admin}`, origin: 'http://evil.example' }), 200);
    for (const p of ['/admin', '/admin/index.html', '/content/questions.json', '/questions.json', '/data/game.json', '/media/faces/pitt.jpg', '/media/uploads/..%2fgame.json', '/media/images/..%2fquestions.json'])
      assert.notEqual(await status(player, p), 200, `${p} is visible to phones`);
    const js = fs.readdirSync(path.join(distDir, 'player/assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(distDir, 'player/assets', f), 'utf8')).join('');
    assert.ok(!js.includes('hideReaction') && !js.includes('Victor Hugo'), 'phone site contains admin code or answers');

    const url = `http://127.0.0.1:${player}`;
    const post = (p: string, body: unknown) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const ok = await post('/api/join', { name: 'Sneaky', size: 2, joinId: 'abcdefgh1234' });
    const { token } = await ok.json() as { token: string };
    assert.equal((await post('/api/join', { name: 'Big', size: 7, joinId: 'zzzzzzzz1' })).status, 400);
    assert.equal((await post('/api/join', { name: 'Html', size: 1, joinId: 'zzzzzzzz2', photo: 'data:image/jpeg;base64,PGh0bWw+' })).status, 400);
    assert.equal((await post('/api/reaction', { token: 'nope', photo: '' })).status, 400);
    const s = io(url, { auth: { token }, transports: ['websocket'] });
    await new Promise<void>((r) => s.on('view', () => r()));
    s.emit('cmd', { type: 'next' });
    s.emit('answer', null);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(app.engine.state.stage, 'lobby', 'a phone ran an admin command');
    s.disconnect();
  } finally { await app.close(); }
}

const parts = { game, powers, reconnect, security };
let failed = false;
for (const [name, fn] of Object.entries(parts)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const t = Date.now();
  try { await fn(); console.log(`PASS ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`); }
  catch (e) { failed = true; console.error(`FAIL ${name}`, e); }
}
fs.rmSync(work, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
