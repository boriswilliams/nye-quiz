export type Stage =
  | 'lobby' | 'roundIntro' | 'preview' | 'open' | 'reveal' | 'scores'
  | 'standings' | 'reaction' | 'gallery' | 'final';

/** One thing to pick. Normal questions have one part, Facesmash has two (left and right). */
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
}
export type Power = 'poo' | 'cold' | 'double';
export interface Round {
  id: string; title: string; emoji: string; blurb: string; questions: Question[];
  /** Every correct answer in this round earns this power-up. */
  power?: Power;
  /** Wrong answers lose points, and teams can pass. */
  penalty?: boolean;
}
export interface Quiz { title: string; rounds: Round[] }

/** option is PASS when a team chose not to answer. speed runs from 1 (instant) to 0 (at or after the question's normal time). */
export interface Pick { option: number; speed: number }
export const PASS = -1;
export interface Adjustment { at: number; delta: number; reason: string }

export interface HeldPower {
  id: string;
  power: Power;
  /** Where it was earned. It works from the next round on. -1 means the host gave it. */
  roundIndex: number;
  questionId: string | null;
  used: { questionId: string; targetId: string | null } | null;
}

export interface Team {
  id: string;
  token: string;
  joinId: string;
  name: string;
  size: number;
  photo: string | null;
  photoHidden: boolean;
  rejoinCode: string | null;
  adjustments: Adjustment[];
  powers: HeldPower[];
}
export interface Reaction { photo: string; hidden: boolean }
export interface LogEntry { at: number; text: string }

export interface GameState {
  version: number;
  stage: Stage;
  paused: boolean;
  /** Teams an automatic pause is waiting for. Empty when the host paused. */
  waitingFor: string[];
  /** Offline teams the host chose to carry on without. */
  without: string[];
  roundIndex: number;
  questionIndex: number;
  /** endsAt is null while frozen; remainingMs is then exact. */
  timer: { totalMs: number; remainingMs: number; endsAt: number | null } | null;
  teams: Team[];
  answers: Record<string, Record<string, (Pick | null)[]>>;
  /** Question ids whose answers have been revealed and count towards scores. */
  scored: string[];
  /** Randomly chosen questions where the fastest team can win a cold plunge. */
  coldQuestions: string[];
  reactions: Record<string, Record<string, Reaction>>;
  joinLocked: boolean;
  log: LogEntry[];
}

export interface TimerView { totalMs: number; remainingMs: number; running: boolean }
export interface TeamRow { id: string; name: string; photo: string | null; score: number; rank: number; gained: number }

export interface PlayerView {
  quizTitle: string;
  stage: Stage;
  paused: boolean;
  /** Names of teams the game is waiting for. */
  waitingFor: string[];
  /** A cold plunge is protecting this team on the current question. */
  immune: boolean;
  me: TeamRow & { size: number };
  round: { number: number; total: number; title: string; emoji: string; blurb: string; power: Power | null; penalty: boolean } | null;
  question: {
    id: string; number: number; total: number; kind: Question['kind'];
    text: string; image?: string; isMusic: boolean; cold: boolean;
    /** correct is only present from the reveal onwards. */
    parts: { label: string; options: string[]; correct?: number }[];
  } | null;
  preload?: string;
  timer: TimerView | null;
  picks: (number | null)[];
  result: { points: number; right: boolean[]; doubled: boolean; immune: boolean } | null;
  /** What another team did to you on this question. */
  hit: { power: Power; by: string } | null;
  /** Power-ups in hand. ready ones work now, waiting ones from the next round. */
  powers: { power: Power; ready: number; waiting: number; armed: string | null }[];
  /** Who you can use a power-up on. Only sent while choosing. */
  targets: { id: string; name: string; photo: string | null; taken: boolean }[];
  /** Power-ups won on this question. */
  earned: Power[];
  /** Best on the last question (scores) or in the round (standings). */
  top: { names: string[]; points: number; me: boolean } | null;
  teams: TeamRow[];
  myReaction: string | null;
  reactions: { teamId: string; name: string; photo: string | null }[];
}

export interface AdminTeam extends TeamRow {
  size: number; connected: boolean; photoHidden: boolean; rejoinCode: string | null;
  adjustments: Adjustment[]; picks: (number | null)[]; lastPoints: number | null;
  powers: HeldPower[]; hit: { power: Power; by: string } | null; doubled: boolean; immune: boolean;
}
export interface NetAddress { name: string; address: string }
export interface AdminView {
  stage: Stage; paused: boolean; waitingFor: string[]; roundIndex: number; questionIndex: number;
  timer: TimerView | null; quiz: Quiz; teams: AdminTeam[];
  reactions: { teamId: string; name: string; photo: string; hidden: boolean }[];
  joinLocked: boolean; log: LogEntry[]; scored: string[]; coldQuestions: string[];
  addresses: NetAddress[]; playerPort: number;
}

export type AdminCommand =
  | { type: 'next' } | { type: 'pause' } | { type: 'resume' } | { type: 'addTime'; seconds: number }
  | { type: 'finish' } | { type: 'drop' } | { type: 'replay' }
  | { type: 'goto'; roundIndex: number; questionIndex: number }
  | { type: 'joinLock'; locked: boolean }
  | { type: 'adjust'; teamId: string; delta: number; reason: string }
  | { type: 'setPick'; teamId: string; part: number; option: number | null }
  | { type: 'givePower'; teamId: string; power: Power }
  | { type: 'takePower'; teamId: string; powerId: string }
  | { type: 'rename'; teamId: string; name: string }
  | { type: 'remove'; teamId: string }
  | { type: 'rejoin'; teamId: string }
  | { type: 'hideTeamPhoto'; teamId: string; hidden: boolean }
  | { type: 'hideReaction'; teamId: string; hidden: boolean }
  | { type: 'saveQuestion'; roundIndex: number; questionIndex: number; question: Question }
  | { type: 'upload'; kind: 'question' | 'face'; dataUrl: string }
  | { type: 'reset' };

export interface CommandResult { ok: boolean; error?: string; name?: string }
export const MAX_TEAM_SIZE = 6;
export const MAX_NAME = 24;

export const POWERS: Record<Power, { name: string; emoji: string; how: string; attack: boolean }> = {
  poo: { name: 'Poo flick', emoji: '💩', attack: true, how: 'Flick poo at another team. They miss the whole next question.' },
  cold: { name: 'Cold plunge', emoji: '🧊', attack: false, how: 'Protects you on a question where wrong answers lose points. Get it wrong and you lose nothing.' },
  double: { name: '2x points', emoji: '⚡', attack: false, how: 'Doubles your points on the next question.' },
};
export const COLD_MAX = 4;
export const COLD_SECONDS = 10;
export const WRONG_POINTS = 500;
