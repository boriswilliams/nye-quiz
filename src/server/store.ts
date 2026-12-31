import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GameState, Quiz, Wifi } from '../shared/types';
import { GameError } from './engine';

export class Store {
  readonly images: string;
  readonly faces: string;
  private gameFile: string;
  private quizFile: string;
  private keyFile: string;
  private wifiFile: string;
  private savedQuiz = '';

  constructor(dataDir: string, contentDir: string, wifiFile: string) {
    this.wifiFile = wifiFile;
    this.keyFile = path.join(dataDir, 'host-key.txt');
    this.images = path.join(contentDir, 'images');
    this.faces = path.join(contentDir, 'faces');
    this.gameFile = path.join(dataDir, 'game.json');
    this.quizFile = path.join(contentDir, 'questions.json');
    for (const d of [dataDir, this.images, this.faces]) fs.mkdirSync(d, { recursive: true });
  }

  loadQuiz(): Quiz {
    this.savedQuiz = fs.readFileSync(this.quizFile, 'utf8');
    return JSON.parse(this.savedQuiz);
  }
  saveQuiz(quiz: Quiz) {
    const json = JSON.stringify(quiz, null, 2) + '\n';
    if (json === this.savedQuiz) return;
    this.write(this.quizFile, json);
    this.savedQuiz = json;
  }
  loadGame(): GameState | null {
    for (const f of [this.gameFile, this.gameFile + '.bak']) {
      try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* try the backup, then start fresh */ }
    }
    return null;
  }
  saveGame(state: GameState) { this.write(this.gameFile, JSON.stringify(state)); }
  /** Read every time, so editing wifi.json shows up without a restart. Missing or broken means none. */
  wifi(): Wifi | null {
    try {
      const w = JSON.parse(fs.readFileSync(this.wifiFile, 'utf8'));
      return typeof w?.name === 'string' && w.name.trim() ? { name: w.name, password: typeof w.password === 'string' ? w.password : '' } : null;
    } catch { return null; }
  }
  /** The secret in the host link. Kept between runs, so the host's phone stays signed in after a restart. */
  hostKey(): string {
    try {
      const key = fs.readFileSync(this.keyFile, 'utf8').trim();
      if (/^[\w-]{16,}$/.test(key)) return key;
    } catch { /* first run */ }
    const key = randomBytes(12).toString('base64url');
    fs.writeFileSync(this.keyFile, key);
    return key;
  }
  /** Keeps the finished game when a new one starts. */
  archiveGame() {
    if (!fs.existsSync(this.gameFile)) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(this.gameFile, this.gameFile.replace('game.json', `game-${stamp}.json`));
  }

  /** Write to a temp file then swap, so a crash can't leave half a file. */
  private write(file: string, text: string) {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, text);
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
      fs.renameSync(tmp, file);
    } catch {
      // Windows can briefly lock a file (antivirus, indexing). Fall back to a direct write.
      fs.writeFileSync(file, text);
    }
  }

  saveJpeg(dir: string, dataUrl: unknown): string {
    const m = typeof dataUrl === 'string' && /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    const buf = m ? Buffer.from(m[1], 'base64') : null;
    if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new GameError('That picture could not be read. Try another one.');
    if (buf.length > 6_000_000) throw new GameError('That picture is too big.');
    const name = randomBytes(12).toString('hex') + '.jpg';
    fs.writeFileSync(path.join(dir, name), buf);
    return name;
  }
}
