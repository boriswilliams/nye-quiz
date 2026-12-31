// Opens the police cold open on this computer after a countdown, full screen and with sound allowed.
// Run with: npm run intro            (waits 5 minutes)
//           npm run intro -- 0.5     (waits 30 seconds; any number of minutes)
// Press P during the countdown to send the police in straight away.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const minutes = Number(process.argv[2] ?? 5);
if (!(minutes >= 0)) { console.error('Give the wait in minutes, for example: npm run intro -- 5'); process.exit(1); }
const port = Number(process.env.PORT ?? 3000);
const url = `http://localhost:${port}/intro`;

/** Chrome or Edge, which can be told to play sound without a click. */
function findBrowser() {
  const env = process.env;
  const candidates = process.platform === 'win32' ? [
    `${env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${env.PROGRAMFILES}\\Microsoft\\Edge\\Application\\msedge.exe`,
  ] : process.platform === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ] : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((c) => fs.existsSync(c));
}

const until = Date.now() + minutes * 60_000;
const show = () => {
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  process.stdout.write(`\r  The police arrive in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}  (P to send them now, Ctrl+C to call it off) `);
};
show();
const timer = setInterval(show, 1000);

let launched = false;
const wait = setTimeout(launch, minutes * 60_000);

// Single key presses, so P works without Enter. Raw mode swallows Ctrl+C, so handle that too.
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on('data', (key) => {
    const k = key.toString();
    if (k === '\u0003') { console.log('\n\n  Called off.'); process.exit(0); }
    if (k.toLowerCase() === 'p') launch();
  });
}

async function launch() {
  if (launched) return;
  launched = true;
  clearTimeout(wait);
  clearInterval(timer);
  if (process.stdin.isTTY) { process.stdin.setRawMode(false); process.stdin.pause(); }
  console.log('\n');
  try { await fetch(url); } catch {
    console.error(`  The quiz isn't running at ${url}. Start it first, then run this again.`);
    process.exit(1);
  }
  const browser = findBrowser();
  if (!browser) {
    console.log(`  Chrome or Edge not found, so opening your normal browser. Click the page to start the sound.`);
    const opener = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    spawn(opener[0], opener[1], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  // Its own profile, so it opens as a new full-screen window even if the browser is already running.
  const profile = path.join(os.tmpdir(), 'pub-quiz-intro-browser');
  spawn(browser, [
    `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required', '--start-fullscreen',
    '--no-first-run', '--no-default-browser-check', '--new-window', url,
  ], { detached: true, stdio: 'ignore' }).unref();
  console.log('  Knock knock. Press F11 to leave full screen. After the intro it carries on as the big screen.');
}
