import { useState } from 'react';

/** Every sound is made in code, so there are no files to load or licence. */
export type Sound = 'tap' | 'go' | 'tick' | 'correct' | 'wrong' | 'power' | 'throw' | 'splat' | 'reveal' | 'scores' | 'fanfare' | 'round';

const KEY = 'pubquiz.muted';
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* private browsing */ }

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}
/** Browsers only allow sound after a tap, and phones suspend it when locked. */
const unlock = () => { const c = audio(); if (c && c.state !== 'running') void c.resume().catch(() => {}); };
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(e, unlock, { passive: true });

function note(c: AudioContext, freq: number, at: number, length: number, type: OscillatorType = 'triangle', volume = 0.25, slideTo?: number) {
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + length + 0.02);
}
function noise(c: AudioContext, at: number, length: number, from: number, to: number, volume: number, type: BiquadFilterType = 'lowpass') {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
  s.buffer = buf; f.type = type; f.Q.value = 2;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  s.connect(f); f.connect(g); g.connect(c.destination);
  s.start(t);
}

const SOUNDS: Record<Sound, (c: AudioContext) => void> = {
  tap: (c) => note(c, 620, 0, 0.07, 'sine', 0.2),
  go: (c) => { note(c, 440, 0, 0.12); note(c, 660, 0.12, 0.22); },
  tick: (c) => note(c, 1050, 0, 0.05, 'square', 0.07),
  correct: (c) => [523, 659, 784, 1047].forEach((f, i) => note(c, f, i * 0.09, 0.25)),
  wrong: (c) => { note(c, 220, 0, 0.25, 'sawtooth', 0.14, 160); note(c, 165, 0.25, 0.45, 'sawtooth', 0.14, 90); },
  power: (c) => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => note(c, f, i * 0.07, 0.3, 'square', 0.1)),
  throw: (c) => noise(c, 0, 0.35, 400, 3500, 0.3, 'bandpass'),
  splat: (c) => { noise(c, 0, 0.28, 2400, 120, 0.7); note(c, 190, 0.02, 0.3, 'sine', 0.4, 45); noise(c, 0.32, 0.2, 900, 90, 0.35); },
  reveal: (c) => { note(c, 330, 0, 0.12); note(c, 494, 0.1, 0.12); note(c, 659, 0.2, 0.35); },
  scores: (c) => [523, 587, 659].forEach((f, i) => note(c, f, i * 0.08, 0.14, 'triangle', 0.18)),
  fanfare: (c) => ([[523, 0], [523, 0.14], [523, 0.28], [698, 0.42], [659, 0.66], [698, 0.8], [880, 0.94]] as const)
    .forEach(([f, t], i) => { note(c, f, t, i === 6 ? 0.7 : 0.2, 'square', 0.1); note(c, f / 2, t, i === 6 ? 0.7 : 0.2, 'triangle', 0.18); }),
  round: (c) => [392, 494, 587, 784].forEach((f, i) => note(c, f, i * 0.12, 0.28)),
};

/** For tests: the names of sounds asked for. */
const played = ((window as unknown as { __sounds: Sound[] }).__sounds = [] as Sound[]);
export function play(sound: Sound) {
  if (muted) return;
  played.push(sound);
  if (played.length > 100) played.shift();
  const c = audio();
  // A sound asked for before the first tap is skipped, not saved up for later.
  if (c?.state === 'running') SOUNDS[sound](c);
}

export function MuteButton() {
  const [off, setOff] = useState(muted);
  return (
    <button type="button" className="mute" aria-pressed={off} aria-label={off ? 'Turn sound on' : 'Turn sound off'} onClick={() => {
      muted = !off;
      try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* private browsing */ }
      setOff(muted);
      if (!muted) { unlock(); play('tap'); }
    }}>{off ? '🔇' : '🔊'}</button>
  );
}
