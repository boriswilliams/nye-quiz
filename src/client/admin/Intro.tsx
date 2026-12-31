import { useEffect, useRef, useState } from 'react';

/**
 * The cold open before the quiz: police at the door. About 25 seconds, then it moves on to the big screen.
 * Every sound is made in code. Browsers block sound until someone clicks, unless the intro script
 * opened the browser with autoplay allowed, so a click-to-start button covers the other case.
 */
const MESSAGE = 'Answer these questions correctly to prove you are Mancunian and should not be deported to Rwanda.';
type Phase = 'dark' | 'knock' | 'lights' | 'shout' | 'open' | 'message' | 'flight';

export function Intro() {
  const [needsClick, setNeedsClick] = useState(false);
  const [phase, setPhase] = useState<Phase>('dark');
  const [bang, setBang] = useState(0);
  const [typed, setTyped] = useState(0);
  const started = useRef(false);
  const audio = useRef<AudioContext | null>(null);

  const start = () => {
    if (started.current) return;
    started.current = true;
    setNeedsClick(false);
    run(audio.current!, { setPhase, setBang, setTyped });
  };

  useEffect(() => {
    const ctx = new AudioContext();
    audio.current = ctx;
    // Give an autoplay-allowed browser a moment to say the audio is running.
    const t = setTimeout(() => (ctx.state === 'running' ? start() : setNeedsClick(true)), 300);
    const skip = (e: KeyboardEvent) => { if (started.current && e.key !== ' ') location.href = '/screen'; };
    window.addEventListener('keydown', skip);
    return () => { clearTimeout(t); window.removeEventListener('keydown', skip); };
  }, []);

  return (
    <div className={`intro phase-${phase}`}>
      {/* A new key restarts the shake on every bang. */}
      <div className={bang ? 'intro-shake' : ''} key={bang}><Scene /></div>
      {(phase === 'knock' || phase === 'lights') && <p className="intro-bang" key={`b${bang}`}>BANG BANG BANG</p>}
      {(phase === 'shout' || phase === 'open') && <p className="intro-shout">OPEN UP! POLICE!</p>}
      {(phase === 'message' || phase === 'flight') && (
        <div className="intro-chyron">
          <span>Greater Manchester Police · Immigration check</span>
          <p>{MESSAGE.slice(0, typed)}<i className="intro-caret" /></p>
        </div>
      )}
      {phase === 'flight' && <div className="intro-flight"><b>✈️</b><span>Next flight to Rwanda: tonight</span></div>}
      {needsClick && (
        <button className="intro-start" onClick={() => { void audio.current!.resume().then(start); }}>
          Someone's at the door…<small>Click to answer</small>
        </button>
      )}
    </div>
  );
}

function run(ctx: AudioContext, ui: { setPhase: (p: Phase) => void; setBang: (f: (n: number) => number) => void; setTyped: (n: number) => void }) {
  const sfx = sounds(ctx);
  const at = (ms: number, fn: () => void) => setTimeout(fn, ms);
  const knocks = (ms: number, loud: number) => {
    for (let i = 0; i < 3; i++) at(ms + i * 380, () => { sfx.knock(loud); ui.setBang((n) => n + 1); });
  };
  at(0, () => sfx.rumble());
  at(900, () => ui.setPhase('knock'));
  knocks(900, 0.8);
  knocks(2800, 1);
  at(4300, () => { ui.setPhase('lights'); sfx.siren(14); });
  knocks(5000, 1);
  at(6400, () => { ui.setPhase('shout'); say('Open up! Police!', 1.05); });
  at(8200, () => { ui.setPhase('open'); sfx.creak(); });
  at(10000, () => {
    ui.setPhase('message');
    say(MESSAGE, 0.92);
    for (let i = 1; i <= MESSAGE.length; i++) at(i * 55, () => ui.setTyped(i));
  });
  at(17500, () => { ui.setPhase('flight'); sfx.stinger(); sfx.whoosh(); });
  at(25000, () => { location.href = '/screen'; });
}

/** A British voice if the computer has one. Quietly does nothing where speech isn't available. */
function say(text: string, rate: number) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    u.voice = voices.find((v) => v.lang === 'en-GB' && /male|george|ryan|daniel/i.test(v.name)) ?? voices.find((v) => v.lang === 'en-GB') ?? null;
    u.rate = rate; u.pitch = 0.75; u.volume = 1;
    speechSynthesis.speak(u);
  } catch { /* no speech on this computer */ }
}

function sounds(ctx: AudioContext) {
  // Loud, but squashed so the knocks don't crackle.
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -10; squash.ratio.value = 8;
  const master = ctx.createGain();
  master.gain.value = 1;
  master.connect(squash); squash.connect(ctx.destination);

  const noise = (seconds: number) => {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = buf; return s;
  };
  const env = (g: GainNode, t: number, peak: number, length: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  };
  const tone = (type: OscillatorType, from: number, to: number, start: number, length: number, peak: number, cutoff = 4000) => {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + start;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    f.type = 'lowpass'; f.frequency.value = cutoff;
    env(g, t, peak, length);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t); o.stop(t + length + 0.05);
  };

  return {
    /** A fist on a wooden door: a low thud with a crack on top. */
    knock(loud: number) {
      const t = ctx.currentTime, n = noise(0.2), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 260;
      env(g, t, 1.4 * loud, 0.16);
      n.connect(f); f.connect(g); g.connect(master); n.start(t);
      tone('sine', 110, 42, 0, 0.22, 1.2 * loud);
      tone('triangle', 900, 300, 0, 0.04, 0.25 * loud);
    },
    /** UK two-tone siren, getting closer. */
    siren(seconds: number) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 2200;
      for (let i = 0; i * 0.6 < seconds; i++) o.frequency.setValueAtTime(i % 2 ? 750 : 960, t + i * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 3);
      g.gain.setValueAtTime(0.32, t + seconds - 2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      o.connect(f); f.connect(g); g.connect(master);
      o.start(t); o.stop(t + seconds + 0.1);
    },
    rumble() { tone('sine', 55, 40, 0, 4, 0.35, 200); },
    creak() { tone('sawtooth', 180, 120, 0, 1.1, 0.12, 900); tone('square', 240, 150, 0.15, 0.8, 0.05, 700); },
    /** Dun dun DUNNN. */
    stinger() {
      for (const [freq, start, length] of [[196, 0, 0.3], [196, 0.42, 0.3], [185, 0.84, 2.2]]) {
        tone('sawtooth', freq, freq * 0.995, start, length, 0.45, 1400);
        tone('square', freq / 2, freq / 2, start, length, 0.3, 600);
      }
      tone('sine', 80, 35, 0.84, 1, 1.2, 300);
    },
    whoosh() {
      const t = ctx.currentTime + 1, n = noise(3), f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.Q.value = 1.5; f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(2500, t + 2.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
      n.connect(f); f.connect(g); g.connect(master); n.start(t);
    },
  };
}

/** Inside the house, looking at the front door. Outside: a police officer under blue lights. */
function Scene() {
  return (
    <svg className="intro-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="paper" width="80" height="80" patternUnits="userSpaceOnUse">
          <rect width="80" height="80" fill="#3b2f2a" />
          <path d="M40 8l8 16-8 16-8-16z M0 48l8 16-8 16 M80 48l-8 16 8 16" fill="#4a3b33" />
        </pattern>
        <radialGradient id="blue" cx="50%" cy="40%" r="70%">
          <stop offset="0" stopColor="#3d7bff" stopOpacity=".95" /><stop offset="1" stopColor="#0a1640" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060a1c" /><stop offset="1" stopColor="#141a33" /></linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#paper)" />
      <rect y="800" width="1600" height="100" fill="#2a211c" />
      <rect y="790" width="1600" height="14" fill="#5a4636" />

      {/* Outside, seen through the doorway. */}
      <g className="intro-outside">
        <rect x="620" y="170" width="360" height="630" fill="url(#night)" />
        <rect className="intro-glow" x="620" y="170" width="360" height="630" fill="url(#blue)" />
        <Officer />
      </g>

      {/* Fanlight above the door, where the blue light shows first. */}
      <rect x="620" y="120" width="360" height="44" fill="#0b1230" />
      <rect className="intro-glow" x="620" y="120" width="360" height="44" fill="#3d7bff" />
      <path d="M680 120v44M740 120v44M800 120v44M860 120v44M920 120v44" stroke="#e8e0cc" strokeWidth="5" />

      <rect x="596" y="104" width="408" height="16" fill="#e8e0cc" />
      <rect x="596" y="104" width="24" height="700" fill="#e8e0cc" />
      <rect x="980" y="104" width="24" height="700" fill="#e8e0cc" />
      <rect x="590" y="160" width="420" height="10" fill="#e8e0cc" />

      {/* The door swings open from its left hinge. */}
      <g className="intro-door">
        <rect x="620" y="170" width="360" height="630" fill="#7d1d22" />
        <rect x="660" y="210" width="125" height="230" rx="6" fill="#6a171c" stroke="#55121a" strokeWidth="6" />
        <rect x="815" y="210" width="125" height="230" rx="6" fill="#6a171c" stroke="#55121a" strokeWidth="6" />
        <rect x="660" y="480" width="125" height="280" rx="6" fill="#6a171c" stroke="#55121a" strokeWidth="6" />
        <rect x="815" y="480" width="125" height="280" rx="6" fill="#6a171c" stroke="#55121a" strokeWidth="6" />
        <rect x="740" y="455" width="120" height="16" rx="4" fill="#c9a23a" />
        <circle cx="930" cy="480" r="11" fill="#c9a23a" />
        <text x="800" y="200" textAnchor="middle" fill="#c9a23a" fontFamily="Georgia, serif" fontSize="26" fontWeight="700">16</text>
      </g>
      <rect className="intro-glow" x="620" y="796" width="360" height="6" fill="#3d7bff" />
    </svg>
  );
}

function Officer() {
  return (
    <g className="intro-officer">
      <rect x="745" y="640" width="44" height="160" fill="#10172e" />
      <rect x="811" y="640" width="44" height="160" fill="#10172e" />
      <rect x="725" y="430" width="150" height="230" rx="30" fill="#2a3a78" />
      <path d="M735 450h130v170a20 20 0 0 1-20 20h-90a20 20 0 0 1-20-20z" fill="#d7f03c" />
      <rect x="735" y="560" width="130" height="12" fill="#c9d0d6" />
      <rect x="735" y="590" width="130" height="12" fill="#c9d0d6" />
      <rect x="752" y="490" width="96" height="34" fill="#1b3c8f" />
      <text x="800" y="515" textAnchor="middle" fill="#fff" fontFamily="Arial, sans-serif" fontWeight="900" fontSize="21">POLICE</text>
      {/* Knocking arm, raised. */}
      <path className="intro-arm" d="M865 455c40 10 60-30 70-80" stroke="#2a3a78" strokeWidth="38" strokeLinecap="round" fill="none" />
      <circle className="intro-arm" cx="938" cy="368" r="24" fill="#e0ac7e" />
      <path d="M735 455c-30 30-35 90-30 150" stroke="#2a3a78" strokeWidth="38" strokeLinecap="round" fill="none" />
      <rect x="785" y="400" width="30" height="36" fill="#d39b6c" />
      <circle cx="800" cy="360" r="52" fill="#e0ac7e" />
      <path d="M770 345l20 6M830 345l-20 6" stroke="#2a1a10" strokeWidth="6" strokeLinecap="round" />
      <circle cx="782" cy="360" r="5" fill="#1c1a14" /><circle cx="818" cy="360" r="5" fill="#1c1a14" />
      <path d="M776 385c12 10 36 10 48 0l-6 8c-12 6-24 6-36 0z" fill="#3a2414" />
      <path d="M784 398h32" stroke="#7a3b2a" strokeWidth="4" strokeLinecap="round" />
      {/* Custodian helmet. */}
      <path d="M744 330c0-70 26-118 56-118s56 48 56 118z" fill="#10172e" />
      <rect x="736" y="322" width="128" height="14" rx="7" fill="#10172e" />
      <circle cx="800" cy="210" r="9" fill="#c9d0d6" />
      <path d="M800 262l9 18 20 3-14 14 3 20-18-9-18 9 3-20-14-14 20-3z" fill="#c9d0d6" />
    </g>
  );
}
