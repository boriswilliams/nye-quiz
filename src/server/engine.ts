import { randomBytes } from 'node:crypto';
import {
  COLD_MAX, COLD_SECONDS, MAX_NAME, MAX_PADDLES, NOBODY, PASS, POWERS,
  type AdminPlayer, type AdminView, type GameState, type Player, type PlayerView, type Power, type Question, type Quiz, type Round,
  type Stage, type TimerView,
} from '../shared/types';
import { friendsOf, hitOn, isUsing, leaderboard, multiplierFor, playerResult, roundPoints, sitsOut, speedFraction } from './scoring';

export const REVEAL_SECONDS = 6;
/** Extra reading time when someone wins a power-up. */
export const EARNED_SECONDS = 4;
export const SCORES_SECONDS = 5;
export const READY_SECONDS = 5;
/** Used instead of READY_SECONDS when any player has a power-up to choose. */
export const CHOOSE_SECONDS = 12;
const COLD_PER_ROUND = 3;
/** Raise this when saved games from older versions can no longer be continued. */
export const STATE_VERSION = 3;
export class GameError extends Error {}

const id = (bytes = 9) => randomBytes(bytes).toString('base64url');
// No 0/O/1/I/L, so a rejoin code can be read out loud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join('');

export function newState(): GameState {
  return {
    version: STATE_VERSION, coldQuestions: [],
    stage: 'lobby', paused: false, waitingFor: [], without: [], roundIndex: 0, questionIndex: 0, timer: null, players: [],
    answers: {}, scored: [], joinLocked: false, log: [],
  };
}

const QUESTION_STAGES: Stage[] = ['preview', 'open', 'reveal', 'scores'];

export class Engine {
  constructor(
    public quiz: Quiz,
    public state: GameState = newState(),
    private now: () => number = Date.now,
    private onChange: () => void = () => {},
  ) {}

  /** Says whether a player's phone is around. Set by the player server, so a dead phone can't hold up a question. */
  isActive: (playerId: string) => boolean = () => true;

  /** A saved game comes back frozen, so the host can check phones are back before carrying on. */
  static restore(quiz: Quiz, saved: GameState, now?: () => number, onChange?: () => void): Engine {
    // Rules have changed since this was saved: start again.
    if (saved.version !== STATE_VERSION) return new Engine(quiz, newState(), now, onChange);
    const state = { ...newState(), ...saved };
    if (state.timer) state.timer.endsAt = null;
    // Every phone drops when the server stops, so the host decides when to carry on.
    state.waitingFor = [];
    state.without = [];
    if (state.stage !== 'lobby' && state.stage !== 'final') state.paused = true;
    return new Engine(quiz, state, now, onChange);
  }

  get round(): Round { return this.quiz.rounds[this.state.roundIndex]; }
  get question(): Question { return this.round.questions[this.state.questionIndex]; }
  private get inQuestion() { return QUESTION_STAGES.includes(this.state.stage); }

  private changed(log?: string) {
    if (log) {
      this.state.log.unshift({ at: this.now(), text: log });
      this.state.log.length = Math.min(this.state.log.length, 200);
    }
    this.onChange();
  }

  // ---- timer ----
  remaining(): number {
    const t = this.state.timer;
    if (!t) return 0;
    return t.endsAt === null ? t.remainingMs : Math.max(0, t.endsAt - this.now());
  }
  private startTimer(seconds: number) {
    const ms = seconds * 1000;
    this.state.timer = { totalMs: ms, remainingMs: ms, endsAt: this.now() + ms };
  }
  private timerView(): TimerView | null {
    const t = this.state.timer;
    return t && { totalMs: t.totalMs, remainingMs: this.remaining(), running: t.endsAt !== null };
  }
  /** Snapshot for saving, with the time left frozen at this instant. */
  snapshot(): GameState {
    const t = this.state.timer;
    return { ...this.state, timer: t && { ...t, remainingMs: this.remaining() } };
  }
  private elapsed() { return this.state.timer ? this.state.timer.totalMs - this.remaining() : 0; }
  tick() {
    const s = this.state;
    if (!s.timer || s.timer.endsAt === null) return;
    if (this.remaining() <= 0 || (s.stage === 'open' && this.everyoneIn())) this.next();
  }
  private everyoneIn(): boolean {
    const q = this.question;
    const able = this.state.players.filter((t) => !hitOn(this.state, q.id, t.id) && !sitsOut(t, q));
    // Nobody can answer: leave the message up long enough to enjoy.
    if (!able.length) return this.elapsed() >= 5000;
    const done = (t: Player) => !!this.state.answers[q.id]?.[t.id]?.every((p) => p !== null);
    return able.some(done) && able.every((t) => done(t) || this.state.without.includes(t.id) || !this.isActive(t.id));
  }

  // ---- host flow ----
  private setStage(stage: Stage) {
    const s = this.state;
    s.stage = stage;
    s.timer = null;
    if (stage === 'preview') {
      // Music waits for the host, who has to start the song.
      if (!this.question.music) this.startTimer(s.players.some((t) => this.usable(t).length) ? CHOOSE_SECONDS : READY_SECONDS);
    } else if (stage === 'open') this.startTimer(this.question.seconds);
    else if (stage === 'reveal') this.startTimer(REVEAL_SECONDS + (s.players.some((t) => this.earnedOn(t, this.question.id).length) ? EARNED_SECONDS : 0));
    else if (stage === 'scores') this.startTimer(SCORES_SECONDS);
    this.changed();
  }
  private requireRunning() {
    if (this.state.paused) throw new GameError('The game is paused. Resume it first.');
  }
  /** The one step forward. Timers use it too. */
  next() {
    this.requireRunning();
    const s = this.state;
    switch (s.stage) {
      case 'lobby':
        s.roundIndex = 0; s.questionIndex = 0;
        this.chooseColdQuestions();
        return this.setStage('roundIntro');
      case 'roundIntro': s.questionIndex = 0; return this.setStage('preview');
      case 'preview': return this.setStage('open');
      case 'open': return this.finish();
      case 'reveal':
        // The last question goes straight to the round scores.
        return this.isLastQuestion ? this.setStage('standings') : this.setStage('scores');
      case 'scores': return this.advanceQuestion();
      case 'standings':
        if (s.roundIndex + 1 < this.quiz.rounds.length) {
          s.roundIndex++; s.questionIndex = 0;
          return this.setStage('roundIntro');
        }
        return this.setStage('final');
      case 'final': throw new GameError('The quiz has finished.');
    }
  }
  private get isLastQuestion() { return this.state.questionIndex + 1 >= this.round.questions.length; }
  private advanceQuestion() {
    if (!this.isLastQuestion) {
      this.state.questionIndex++;
      this.setStage('preview');
    } else this.setStage('standings');
  }
  /** Ends the open question and shows the results. */
  finish() {
    this.requireRunning();
    if (this.state.stage !== 'open') throw new GameError('No question is open.');
    const q = this.question;
    if (!this.state.scored.includes(q.id)) this.state.scored.push(q.id);
    for (const t of this.state.players)
      if (hitOn(this.state, q.id, t.id))
        // A player that couldn't answer gets its own boosts back.
        for (const p of t.powers) if (!POWERS[p.power].attack && p.used?.questionId === q.id) p.used = null;
    this.awardPowers();
    this.setStage('reveal');
  }
  /** A phone has been gone long enough to matter. */
  playerLeft(playerId: string) {
    const s = this.state;
    const player = s.players.find((t) => t.id === playerId);
    if (!player || s.stage === 'lobby' || s.stage === 'final' || s.waitingFor.includes(playerId)) return;
    if (s.paused && !s.waitingFor.length) return; // The host paused, so the host resumes.
    if (!s.paused) this.pause(`Paused: ${player.name} disconnected`);
    s.waitingFor.push(playerId);
    this.changed();
  }
  playerBack(playerId: string) {
    const s = this.state;
    s.without = s.without.filter((x) => x !== playerId);
    if (!s.waitingFor.includes(playerId)) return;
    s.waitingFor = s.waitingFor.filter((x) => x !== playerId);
    if (s.waitingFor.length) this.changed(); else this.resume();
  }
  pause(why = 'Game paused') {
    if (this.state.paused) return;
    const t = this.state.timer;
    if (t) { t.remainingMs = this.remaining(); t.endsAt = null; }
    this.state.paused = true;
    this.changed(why);
  }
  resume() {
    if (!this.state.paused) return;
    const t = this.state.timer;
    if (t) t.endsAt = this.now() + t.remainingMs;
    this.state.paused = false;
    this.state.without.push(...this.state.waitingFor);
    this.state.waitingFor = [];
    this.changed('Game resumed');
  }
  addTime(seconds: number) {
    const t = this.state.timer;
    if (!t) throw new GameError('No timer is running.');
    const ms = seconds * 1000;
    t.totalMs += ms;
    if (t.endsAt === null) t.remainingMs += ms; else t.endsAt += ms;
    this.changed();
  }
  /** Clears a question completely: points, power-ups won on it, and power-ups spent on it are returned. */
  private wipeQuestion(q: Question) {
    delete this.state.answers[q.id];
    this.state.scored = this.state.scored.filter((x) => x !== q.id);
    for (const t of this.state.players) {
      t.powers = t.powers.filter((p) => p.questionId !== q.id || p.used);
      for (const p of t.powers) if (p.used?.questionId === q.id) p.used = null;
    }
  }
  drop() {
    this.requireRunning();
    if (!this.inQuestion) throw new GameError('There is no question to drop.');
    this.wipeQuestion(this.question);
    this.state.log.unshift({ at: this.now(), text: `Dropped: ${this.question.text}` });
    this.advanceQuestion();
  }
  replay() {
    this.requireRunning();
    if (!this.inQuestion) throw new GameError('There is no question to replay.');
    this.wipeQuestion(this.question);
    this.state.log.unshift({ at: this.now(), text: `Replayed: ${this.question.text}` });
    this.setStage('preview');
  }
  goto(roundIndex: number, questionIndex: number) {
    this.requireRunning();
    if (!this.quiz.rounds[roundIndex]?.questions[questionIndex]) throw new GameError('That question does not exist.');
    if (this.state.stage === 'lobby') this.chooseColdQuestions();
    // Leaving a question part way gives back any power-ups spent on it.
    if (this.state.stage === 'preview' || this.state.stage === 'open') this.wipeQuestion(this.question);
    this.state.roundIndex = roundIndex;
    this.state.questionIndex = questionIndex;
    this.wipeQuestion(this.question);
    this.state.log.unshift({ at: this.now(), text: `Jumped to round ${roundIndex + 1}, question ${questionIndex + 1}` });
    this.setStage('preview');
  }

  // ---- power-ups ----
  /** Random questions before the last round that loses points, since a cold plunge is no use after it. */
  private chooseColdQuestions() {
    this.state.coldQuestions = this.quiz.rounds.slice(0, this.lastPenaltyRound).filter((r) => !r.power).flatMap((r) => {
      const ids = r.questions.map((q) => q.id);
      for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      return ids.slice(0, COLD_PER_ROUND);
    });
  }
  private get lastPenaltyRound() { return Math.max(0, this.quiz.rounds.map((r) => !!r.penalty).lastIndexOf(true)); }
  /** Nothing is usable on a question about you. */
  private usable(t: Player) {
    if (sitsOut(t, this.question)) return [];
    return t.powers.filter((p) => !p.used && p.roundIndex < this.state.roundIndex && (p.power !== 'cold' || this.round.penalty));
  }
  private earnedOn(t: Player, questionId: string) { return t.powers.filter((p) => p.questionId === questionId); }
  private give(t: Player, power: Power, questionId: string | null) {
    t.powers.push({ id: id(6), power, questionId, roundIndex: questionId ? this.state.roundIndex : -1, used: null });
  }
  /** Safe to run again after the host corrects an answer. */
  private awardPowers() {
    const s = this.state, q = this.question;
    for (const t of s.players) t.powers = t.powers.filter((p) => p.questionId !== q.id || p.used);
    const results = s.players.map((t) => ({ t, picks: s.answers[q.id]?.[t.id], right: playerResult(s, this.round, q, t).right.every(Boolean) }));
    if (this.round.power) for (const r of results) if (r.right) this.give(r.t, this.round.power, q.id);
    if (s.coldQuestions.includes(q.id)) {
      const seconds = (r: (typeof results)[number]) => Math.round((1 - Math.min(...r.picks!.map((p) => p!.speed))) * q.seconds * 1000) / 1000;
      const first = results.filter((r) => r.right).sort((a, b) => seconds(a) - seconds(b))[0];
      if (first && seconds(first) < COLD_SECONDS && first.t.powers.filter((p) => p.power === 'cold' && p.questionId).length < COLD_MAX)
        this.give(first.t, 'cold', q.id);
    }
  }
  /** Why a power-up can't be aimed at this player right now, if it can't. */
  private blocked(target: Player, power: Power): string | null {
    const q = this.question;
    if (sitsOut(target, q)) return 'Sitting this one out';
    return POWERS[power].attack && hitOn(this.state, q.id, target.id) ? 'Already hit' : null;
  }
  usePower(playerId: string, power: unknown, targetId: unknown) {
    const s = this.state, t = this.player(playerId);
    if (s.paused) throw new GameError('The game is paused.');
    if (s.stage !== 'preview') throw new GameError('Too late. Use power-ups before the question shows.');
    const q = this.question;
    if (!(typeof power === 'string' && Object.hasOwn(POWERS, power))) throw new GameError('Unknown power-up.');
    const info = POWERS[power as Power];
    if (sitsOut(t, q)) throw new GameError("This question is about you, so you can't use power-ups on it.");
    if (t.powers.some((p) => p.power === power && p.used?.questionId === q.id)) throw new GameError(`You've already used ${info.name} on this question.`);
    const held = this.usable(t).find((p) => p.power === power);
    if (!held) throw new GameError("You don't have that power-up ready.");
    let target: Player | null = null;
    if (info.target) {
      target = this.player(String(targetId));
      if (target === t) throw new GameError("You can't pick yourself.");
      const why = this.blocked(target, power as Power);
      if (why) throw new GameError(`${target.name}: ${why.toLowerCase()}. Pick someone else.`);
    }
    held.used = { questionId: q.id, targetId: target?.id ?? null };
    this.changed(`${t.name} used ${info.name}${target ? ` on ${target.name}` : ''}`);
  }
  givePower(playerId: string, power: Power) {
    if (!Object.hasOwn(POWERS, power)) throw new GameError('Unknown power-up.');
    this.give(this.player(playerId), power, null);
    this.changed(`Host gave ${this.player(playerId).name} ${POWERS[power].name}`);
  }
  takePower(playerId: string, powerId: string) {
    const t = this.player(playerId);
    t.powers = t.powers.filter((p) => p.id !== powerId || p.used);
    this.changed(`Host took a power-up from ${t.name}`);
  }

  // ---- players ----
  player(playerId: string): Player {
    const t = this.state.players.find((x) => x.id === playerId);
    if (!t) throw new GameError('Player not found.');
    return t;
  }
  byToken(token: unknown): Player | undefined {
    return typeof token === 'string' && token ? this.state.players.find((t) => t.token === token) : undefined;
  }
  private cleanName(raw: unknown, exceptId?: string): string {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
    if (!name) throw new GameError('Enter a name.');
    if (name.length > MAX_NAME) throw new GameError(`Names can be up to ${MAX_NAME} characters.`);
    if (this.state.players.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase()))
      throw new GameError('Someone already has that name. Try a different one.');
    return name;
  }
  /** joinId makes a retried request safe: the same phone gets its existing player back. */
  join(input: { name: unknown; joinId: unknown }): Player {
    const joinId = typeof input.joinId === 'string' && input.joinId.length >= 8 ? input.joinId : '';
    const existing = joinId && this.state.players.find((t) => t.joinId === joinId);
    if (existing) return existing;
    if (this.state.joinLocked) throw new GameError('Joining is closed. Ask the host to open it.');
    const player: Player = {
      name: this.cleanName(input.name), id: id(6), token: id(24), joinId, person: null, rejoinCode: null, adjustments: [], powers: [],
    };
    this.state.players.push(player);
    this.changed(`${player.name} joined`);
    return player;
  }
  /** Who a player really is. A person belongs to one player at a time. */
  assign(playerId: string, person: string | null) {
    const t = this.player(playerId);
    if (person !== null && !this.quiz.people.includes(person)) throw new GameError('That person is not in the quiz.');
    for (const other of this.state.players) if (person !== null && other.person === person) other.person = null;
    t.person = person;
    this.changed(person ? `${t.name} is ${person}` : `${t.name} is not assigned`);
  }
  createRejoin(playerId: string) { this.player(playerId).rejoinCode = code(); this.changed(); }
  /** One use only. The old phone's token stops working. */
  useRejoin(raw: unknown): Player {
    const wanted = String(raw ?? '').trim().toUpperCase();
    const player = wanted ? this.state.players.find((t) => t.rejoinCode === wanted) : undefined;
    if (!player) throw new GameError('That rejoin code has been used or is wrong. Ask the host for a new one.');
    player.rejoinCode = null;
    player.token = id(24);
    this.changed(`${player.name} rejoined on a new phone`);
    return player;
  }
  rename(playerId: string, raw: unknown) {
    const t = this.player(playerId);
    const old = t.name;
    t.name = this.cleanName(raw, playerId);
    this.changed(`${old} renamed to ${t.name}`);
  }
  remove(playerId: string) {
    const t = this.player(playerId);
    this.state.players = this.state.players.filter((x) => x !== t);
    for (const a of Object.values(this.state.answers)) delete a[playerId];
    this.changed(`${t.name} removed`);
    this.playerBack(playerId); // Nothing left to wait for.
  }
  adjust(playerId: string, delta: number, reason: string) {
    const t = this.player(playerId);
    if (!Number.isInteger(delta) || delta === 0) throw new GameError('Enter a whole number of points.');
    t.adjustments.push({ at: this.now(), delta, reason: String(reason ?? '').slice(0, 100) });
    this.changed(`${t.name} ${delta > 0 ? '+' : ''}${delta}${reason ? ` (${reason})` : ''}`);
  }
  setJoinLock(locked: boolean) { this.state.joinLocked = !!locked; this.changed(); }

  // ---- answers ----
  answer(playerId: string, questionId: unknown, part: unknown, option: unknown) {
    const s = this.state;
    if (s.paused) throw new GameError('The game is paused.');
    const q = this.question;
    if (s.stage !== 'open' || q.id !== questionId || this.remaining() <= 0) throw new GameError('Time is up for that question.');
    const t = this.player(playerId);
    if (hitOn(s, q.id, playerId)) throw new GameError("You're covered in poo. Sit this one out.");
    if (sitsOut(t, q)) throw new GameError("This one's about you. Sit it out.");
    const p = Number(part), o = Number(option);
    const pass = o === PASS && !!this.round.penalty && !isUsing(t, 'cold', q.id);
    if (o === NOBODY && this.paddlesLeft(t, q.id) <= 0) throw new GameError(`You've used your ${MAX_PADDLES} Nobody knows paddles.`);
    if (!Number.isInteger(p) || !Number.isInteger(o) || !q.parts[p] || (!pass && o !== NOBODY && q.parts[p].options[o] === undefined)) throw new GameError('Unknown answer.');
    const picks = this.picksFor(q, playerId);
    if (picks[p]?.option === o) return; // Tapping the same answer again keeps the original time.
    picks[p] = { option: o, speed: speedFraction(this.elapsed(), q.seconds) };
    this.changed();
  }
  /** Paddles not yet played, not counting one played on the question given. */
  private paddlesLeft(t: Player, exceptQuestion?: string) {
    const used = Object.entries(this.state.answers).filter(([qid, a]) => qid !== exceptQuestion && a[t.id]?.some((x) => x?.option === NOBODY)).length;
    return Math.max(0, MAX_PADDLES - used);
  }
  private picksFor(q: Question, playerId: string) {
    const all = (this.state.answers[q.id] ??= {});
    return (all[playerId] ??= q.parts.map(() => null));
  }
  /** Host fix. Keeps the player's original speed if they had answered, otherwise no speed bonus. */
  setPick(playerId: string, part: number, option: number | null) {
    this.player(playerId);
    if (!this.inQuestion || this.state.stage === 'preview') throw new GameError('Open the question first.');
    const q = this.question;
    if (!q.parts[part] || (option !== null && option !== NOBODY && q.parts[part].options[option] === undefined)) throw new GameError('Unknown answer.');
    const picks = this.picksFor(q, playerId);
    picks[part] = option === null ? null : { option, speed: picks[part]?.speed ?? 0 };
    if (this.state.scored.includes(q.id)) this.awardPowers();
    this.changed(`Host set an answer for ${this.player(playerId).name}`);
  }

  // ---- content ----
  saveQuestion(roundIndex: number, questionIndex: number, q: Question) {
    const current = this.quiz.rounds[roundIndex]?.questions[questionIndex];
    if (!current) throw new GameError('That question does not exist.');
    if (roundIndex === this.state.roundIndex && questionIndex === this.state.questionIndex && this.state.stage === 'open')
      throw new GameError('This question is live. Close it before editing.');
    const media = /^[\w-]+\.jpg$/;
    const problem =
      !q.text?.trim() ? 'Enter the question text.'
      : !(q.seconds >= 5 && q.seconds <= 300) ? 'The timer must be 5 to 300 seconds.'
      : q.parts?.length !== (current.kind === 'smash' ? 2 : 1) ? 'Wrong number of answers.'
      : q.parts.some((p) => p.options.length < 2 || p.options.some((o) => !o.trim())) ? 'Fill in every option.'
      : q.parts.some((p) => new Set(p.options.map((o) => o.trim().toLowerCase())).size !== p.options.length) ? 'Two options are the same.'
      : q.parts.some((p) => p.correct !== NOBODY && !p.options[p.correct]) ? 'Choose the correct answer.'
      : q.image && !media.test(q.image) ? 'Bad picture name.'
      : q.about && !this.quiz.people.includes(q.about) ? 'That person is not in the quiz.' : null;
    if (problem) throw new GameError(problem);
    this.quiz.rounds[roundIndex].questions[questionIndex] = { ...q, id: current.id, kind: current.kind, about: q.about || undefined, explain: q.explain?.trim() || undefined };
    this.changed();
  }
  reset() {
    this.state = newState();
    this.changed('New game');
  }

  // ---- views ----
  private best(points: (t: Player) => number, me: Player): PlayerView['top'] {
    const all = this.state.players.map((t) => ({ t, n: points(t) }));
    const max = Math.max(...all.map((x) => x.n));
    const top = all.filter((x) => x.n === max);
    return max > 0 ? { names: top.map((x) => x.t.name), points: max, me: top.some((x) => x.t === me) } : null;
  }
  playerView(player: Player): PlayerView {
    const s = this.state, q = this.question, round = this.round;
    const questionPoints = (t: Player) => (s.scored.includes(q.id) ? playerResult(s, round, q, t).points : 0);
    const thisRound = (t: Player) => roundPoints(s, round, t);
    const board = leaderboard(s, this.quiz, s.stage === 'standings' ? thisRound : questionPoints);
    const revealed = s.stage === 'reveal';
    const found = s.stage === 'open' || revealed ? hitOn(s, q.id, player.id) : null;
    const sitOut = this.inQuestion && sitsOut(player, q);
    // Someone covered in poo isn't sent the question until the reveal. Someone sitting out watches it.
    const showQ = (s.stage === 'open' && !found) || revealed;
    const others = s.players.filter((t) => !sitsOut(t, q) && !hitOn(s, q.id, t.id));
    const picks = s.answers[q.id]?.[player.id];
    const inRound = s.stage !== 'lobby' && s.stage !== 'final';
    const usable = this.usable(player);
    const armed = (power: Power) => {
      const p = s.stage === 'preview' ? player.powers.find((x) => x.power === power && x.used?.questionId === q.id) : undefined;
      return p ? s.players.find((t) => t.id === p.used!.targetId)?.name ?? 'on' : null;
    };
    return {
      quizTitle: this.quiz.title,
      stage: s.stage,
      paused: s.paused,
      waitingFor: s.players.filter((t) => s.waitingFor.includes(t.id)).map((t) => t.name),
      immune: this.inQuestion && isUsing(player, 'cold', q.id),
      sitOut,
      crowd: sitOut && (s.stage === 'open' || revealed) ? {
        answered: others.filter((t) => s.answers[q.id]?.[t.id]?.every((x) => x !== null)).length, playing: others.length,
        right: revealed ? others.filter((t) => playerResult(s, round, q, t).right.every(Boolean)).length : null,
      } : null,
      paddles: this.paddlesLeft(player),
      me: board.find((r) => r.id === player.id)!,
      round: inRound ? {
        number: s.roundIndex + 1, total: this.quiz.rounds.length, title: round.title, emoji: round.emoji, blurb: round.blurb,
        power: round.power ?? null, penalty: !!round.penalty,
      } : null,
      question: this.inQuestion ? {
        id: q.id, number: s.questionIndex + 1, total: round.questions.length, kind: q.kind, isMusic: !!q.music,
        cold: s.coldQuestions.includes(q.id),
        text: showQ ? q.text : '', image: showQ ? q.image : undefined, explain: revealed ? q.explain : undefined,
        parts: showQ ? q.parts.map((p) => ({ label: p.label, options: p.options, ...(revealed ? { correct: p.correct } : {}) })) : [],
      } : null,
      preload: s.stage === 'preview' && !sitOut ? q.image : undefined,
      timer: this.timerView(),
      picks: q.parts.map((_, i) => picks?.[i]?.option ?? null),
      result: revealed ? playerResult(s, round, q, player) : null,
      friends: s.stage === 'open' || revealed ? friendsOf(s, q.id, player).map((t) => t.name) : [],
      multiplier: s.stage === 'open' || revealed ? multiplierFor(s, q.id, player) : 1,
      hit: found && { power: found.power, by: found.by.name },
      powers: (Object.keys(POWERS) as Power[]).map((power) => ({
        power, ready: usable.filter((p) => p.power === power).length,
        waiting: player.powers.filter((p) => p.power === power && !p.used).length - usable.filter((p) => p.power === power).length,
        armed: armed(power),
      })).filter((p) => p.ready || p.waiting || p.armed),
      targets: s.stage === 'preview' && usable.length ? board.filter((r) => r.id !== player.id)
        .map((r) => {
          const blocked: Partial<Record<Power, string>> = {};
          for (const k of Object.keys(POWERS) as Power[]) { const why = POWERS[k].target && this.blocked(this.player(r.id), k); if (why) blocked[k] = why; }
          return { id: r.id, name: r.name, blocked };
        }) : [],
      earned: revealed ? this.earnedOn(player, q.id).map((p) => p.power) : [],
      top: s.stage === 'scores' ? this.best(questionPoints, player) : s.stage === 'standings' ? this.best(thisRound, player) : null,
      players: board,
    };
  }

  adminView(connected: Set<string>): Omit<AdminView, 'addresses' | 'port' | 'key' | 'hostPhones' | 'wifi'> {
    const s = this.state;
    const q = this.question;
    const players: AdminPlayer[] = leaderboard(s, this.quiz).map((r) => {
      const t = this.player(r.id);
      const picks = s.answers[q.id]?.[t.id];
      const hit = this.inQuestion ? hitOn(s, q.id, t.id) : null;
      return {
        ...r, powers: t.powers, hit: hit && { power: hit.power, by: hit.by.name }, multiplier: multiplierFor(s, q.id, t), immune: isUsing(t, 'cold', q.id),
        sitOut: sitsOut(t, q), connected: connected.has(t.id), person: t.person, rejoinCode: t.rejoinCode, adjustments: t.adjustments,
        picks: q.parts.map((_, i) => picks?.[i]?.option ?? null),
        lastPoints: s.scored.includes(q.id) ? playerResult(s, this.round, q, t).points : null,
      };
    });
    return {
      stage: s.stage, paused: s.paused, waitingFor: s.players.filter((t) => s.waitingFor.includes(t.id)).map((t) => t.name), roundIndex: s.roundIndex, questionIndex: s.questionIndex,
      timer: this.timerView(), quiz: this.quiz, players, joinLocked: s.joinLocked, log: s.log, scored: s.scored, coldQuestions: s.coldQuestions,
    };
  }
}
