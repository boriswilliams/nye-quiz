// Rebuilds every Facesmash picture from its saved photos and positions, using the admin builder.
// Run with: npx tsx scripts/build-smash.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { startApp } from '../src/server/app';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quiz-smash-'));
const app = await startApp({ root, dataDir, playerPort: 0, adminPort: 0 });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${app.ports.admin}`);
  await page.getByRole('button', { name: 'Questions', exact: true }).click();
  const round = app.engine.quiz.rounds.findIndex((r) => r.questions.some((q) => q.kind === 'smash'));
  const count = app.engine.quiz.rounds[round].questions.length;
  for (let i = 0; i < count; i++) {
    const old = app.engine.quiz.rounds[round].questions[i];
    if (!old.faces) continue;
    await page.locator('.qlist > div').nth(round).getByRole('button').nth(i).click();
    await page.getByRole('button', { name: 'Use this picture' }).click();
    await page.getByText('Picture made.').waitFor();
    await page.getByRole('button', { name: 'Save question' }).click();
    await page.getByText('Saved.', { exact: true }).waitFor();
    if (old.image) fs.rmSync(path.join(root, 'content/images', old.image), { force: true });
    console.log(old.id, app.engine.quiz.rounds[round].questions[i].image);
  }
} finally { await browser.close(); await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
