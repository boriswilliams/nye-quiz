import { exec, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lanAddresses } from './adminServer';
import { startApp } from './app';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Newest change under a folder, so the pages are rebuilt after an update. */
const newest = (dir: string): number => Math.max(0, ...fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile()).map((f) => fs.statSync(path.join(f.parentPath, f.name)).mtimeMs));
const built = ['player', 'admin'].map((p) => path.join(root, 'dist', p, 'index.html'));

try {
  if (built.some((f) => !fs.existsSync(f) || fs.statSync(f).mtimeMs < Math.max(newest(path.join(root, 'src/client')), newest(path.join(root, 'src/shared'))))) {
    console.log('\n  Updating the quiz pages...');
    execSync('npm run build', { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  }
  const app = await startApp({ root, playerPort: Number(process.env.PORT ?? 3000), adminPort: Number(process.env.ADMIN_PORT ?? 3001) });
  const adminUrl = `http://localhost:${app.ports.admin}`;
  console.log(`\n  PUB QUIZ IS RUNNING\n\n  Host screen (this laptop only): ${adminUrl}`);
  for (const a of lanAddresses()) console.log(`  Phones (${a.name}): http://${a.address}:${app.ports.player}`);
  if (app.restored) console.log('\n  Your last game was restored and is paused. Press Resume when teams are back.');
  console.log('\n  Keep this window open. Press Ctrl+C to stop.\n');
  if (process.argv.includes('--open')) exec(process.platform === 'win32' ? `start "" "${adminUrl}"` : `open "${adminUrl}"`);
  const stop = () => { void app.close().finally(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} catch (e) {
  if ((e as NodeJS.ErrnoException).code === 'EADDRINUSE') console.error('\n  The quiz is already running in another window, or another program is using its port.\n');
  else console.error(e);
  process.exit(1);
}
