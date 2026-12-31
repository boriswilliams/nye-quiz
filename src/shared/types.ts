export type Stage = 'lobby' | 'roundIntro' | 'preview' | 'open' | 'reveal' | 'scores' | 'standings' | 'final';

/** One thing to pick. Normal questions have one part, Facesmash has two (left and right). correct can be NOBODY. */
export interface Part { label: string; options: string[]; correct: number }

/** Placement of one face photo inside the Facesmash collage. x/y are fractions of the canvas. */
export interface FaceAdjust { src: string; zoom: number; x: number; y: number }

export interface Question {
  id: string;
  kind: 'choice' | 'smash';
  text: string;
  seconds: number;
  image?: string;
  parts: Part[];
  hostNote?: string;
  music?: { title: string; artist: string };
  faces?: { left: FaceAdjust; right: FaceAdjust };
  /** One of the quiz's people. Whoever is assigned to them sits this question out. */
  about?: string;
  /** Shown with the answer. */
  explain?: string;
}
export type Power = 'poo' | 'cold' | 'double' | 'friend';
export interface Round {
  id: string; title: string; emoji: string; blurb: string; questions: Question[];
  /** Every correct answer in this round earns this power-up. */
  power?: Power;
  /** Wrong answers lose points, and players can pass. */
  penalty?: boolean;
}
/** people: the real names the host assigns players to, so they can sit out questions about them. */
export interface Quiz { title: string; people: string[]; rounds: Round[] }

/** option is PASS when a player chose not to answer. speed runs from 1 (instant) to 0 (at or after the question's normal time). */
export interface Pick { option: number; speed: number }
export const PASS = -1;
/** The QI "nobody knows" paddle. It scores when a question's correct answer is NOBODY, and counts as wrong otherwise. */
export const NOBODY = -2;
export const MAX_PADDLES = 2;
export interface Adjustment { at: number; delta: number; reason: string }

export interface HeldPower {
  id: string;
  power: Power;
  /** Where it was earned. It works from the next round on. -1 means the host gave it. */
  roundIndex: number;
  questionId: string | null;
  used: { questionId: string; targetId: string | null } | null;
}

export interface Player {
  id: string;
  token: string;
  joinId: string;
  /** The name they picked. */
  name: string;
  /** Who they really are, set by the host. */
  person: string | null;
  rejoinCode: string | null;
  adjustments: Adjustment[];
  powers: HeldPower[];
}
export interface LogEntry { at: number; text: string }

export interface GameState {
  version: number;
  stage: Stage;
  paused: boolean;
  /** Players an automatic pause is waiting for. Empty when the host paused. */
  waitingFor: string[];
  /** Offline players the host chose to carry on without. */
  without: string[];
  roundIndex: number;
  questionIndex: number;
  /** endsAt is null while frozen; remainingMs is then exact. */
  timer: { totalMs: number; remainingMs: number; endsAt: number | null } | null;
  players: Player[];
  answers: Record<string, Record<string, (Pick | null)[]>>;
  /** Question ids whose answers have been revealed and count towards scores. */
  scored: string[];
  /** Randomly chosen questions where the fastest player can win a cold plunge. */
  coldQuestions: string[];
  joinLocked: boolean;
  log: LogEntry[];
}

export interface TimerView { totalMs: number; remainingMs: number; running: boolean }
export interface PlayerRow { id: string; name: string; score: number; rank: number; gained: number }

export interface PlayerView {
  quizTitle: string;
  stage: Stage;
  paused: boolean;
  /** Names of players the game is waiting for. */
  waitingFor: string[];
  /** A cold plunge is protecting this player on the current question. */
  immune: boolean;
  /** The current question is about this player, so they can't answer it. */
  sitOut: boolean;
  /** How the others are doing, for the player sitting out. right is only known from the reveal. */
  crowd: { answered: number; playing: number; right: number | null } | null;
  /** Nobody knows paddles left this game. */
  paddles: number;
  me: PlayerRow;
  round: { number: number; total: number; title: string; emoji: string; blurb: string; power: Power | null; penalty: boolean } | null;
  question: {
    id: string; number: number; total: number; kind: Question['kind'];
    text: string; image?: string; isMusic: boolean; cold: boolean; explain?: string;
    /** correct is only present from the reveal onwards. */
    parts: { label: string; options: string[]; correct?: number }[];
  } | null;
  preload?: string;
  timer: TimerView | null;
  picks: (number | null)[];
  result: { points: number; right: boolean[]; multiplier: number; immune: boolean } | null;
  /** Who you share a friendship with on this question, either way round. Sent once the question shows. */
  friends: string[];
  /** What your points on this question are multiplied by, from 2x and friendships. */
  multiplier: number;
  /** What another player did to you on this question. */
  hit: { power: Power; by: string } | null;
  /** Power-ups in hand. ready ones work now, waiting ones from the next round. */
  powers: { power: Power; ready: number; waiting: number; armed: string | null }[];
  /** Who you can use a power-up on. Only sent while choosing. blocked says why someone can't be picked for each power-up. */
  targets: { id: string; name: string; blocked: Partial<Record<Power, string>> }[];
  /** Power-ups won on this question. */
  earned: Power[];
  /** Best on the last question (scores) or in the round (standings). */
  top: { names: string[]; points: number; me: boolean } | null;
  players: PlayerRow[];
}

export interface AdminPlayer extends PlayerRow {
  connected: boolean; person: string | null; rejoinCode: string | null;
  adjustments: Adjustment[]; picks: (number | null)[]; lastPoints: number | null;
  powers: HeldPower[]; hit: { power: Power; by: string } | null; multiplier: number; immune: boolean; sitOut: boolean;
}
export interface NetAddress { name: string; address: string }
export interface AdminView {
  stage: Stage; paused: boolean; waitingFor: string[]; roundIndex: number; questionIndex: number;
  timer: TimerView | null; quiz: Quiz; players: AdminPlayer[];
  joinLocked: boolean; log: LogEntry[]; scored: string[]; coldQuestions: string[];
  addresses: NetAddress[]; port: number;
  /** The host link's secret, so this screen can hand hosting to another phone. */
  key: string;
  /** Host screens open on phones, not the quiz computer. The big screen offers the host QR code until there is one. */
  hostPhones: number;
  /** From wifi.json, which is kept out of git. */
  wifi: Wifi | null;
}
export interface Wifi { name: string; password: string }

export type AdminCommand =
  | { type: 'next' } | { type: 'pause' } | { type: 'resume' } | { type: 'addTime'; seconds: number }
  | { type: 'finish' } | { type: 'drop' } | { type: 'replay' }
  | { type: 'goto'; roundIndex: number; questionIndex: number }
  | { type: 'joinLock'; locked: boolean }
  | { type: 'assign'; playerId: string; person: string | null }
  | { type: 'adjust'; playerId: string; delta: number; reason: string }
  | { type: 'setPick'; playerId: string; part: number; option: number | null }
  | { type: 'givePower'; playerId: string; power: Power }
  | { type: 'takePower'; playerId: string; powerId: string }
  | { type: 'rename'; playerId: string; name: string }
  | { type: 'remove'; playerId: string }
  | { type: 'rejoin'; playerId: string }
  | { type: 'saveQuestion'; roundIndex: number; questionIndex: number; question: Question }
  | { type: 'upload'; kind: 'question' | 'face'; dataUrl: string }
  | { type: 'reset' };

export interface CommandResult { ok: boolean; error?: string; name?: string }
export const MAX_NAME = 24;

/** attack: aimed at someone else, to hurt them. target: you pick another player. */
export const POWERS: Record<Power, { name: string; emoji: string; how: string; attack: boolean; target: boolean }> = {
  poo: { name: 'Poo flick', emoji: '💩', attack: true, target: true, how: 'Flick poo at another player. They miss the whole next question.' },
  cold: { name: 'Cold plunge', emoji: '🧊', attack: false, target: false, how: 'Protects you on a question where wrong answers lose points. Get it wrong and you lose nothing.' },
  double: { name: '2x points', emoji: '⚡', attack: false, target: false, how: 'Doubles your points on the next question.' },
  friend: { name: 'Friendship', emoji: '🤝', attack: false, target: true, how: 'Pick a friend. You both get double points on the next question. It stacks, so if two people pick you it is 4x.' },
};
export const COLD_MAX = 4;
export const COLD_SECONDS = 10;
export const WRONG_POINTS = 500;
