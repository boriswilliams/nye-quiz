import { randomBytes } from 'node:crypto';
import {
  COLD_MAX, COLD_SECONDS, MAX_NAME, MAX_TEAM_SIZE, PASS, POWERS,
  type AdminTeam, type AdminView, type GameState, type PlayerView, type Power, type Question, type Quiz, type Round,
  type Stage, type Team, type TimerView,
} from '../shared/types';
import { hitOn, isUsing, leaderboard, roundPoints, speedFraction, teamResult } from './scoring';

export const REACTION_SECONDS = 60;
export const REVEAL_SECONDS = 6;
/** Extra reading time when someone wins a power-up. */
export const EARNED_SECONDS = 4;
export const SCORES_SECONDS = 5;
export const READY_SECONDS = 5;
/** Used instead of READY_SECONDS when any team has a power-up to choose. */
export const CHOOSE_SECONDS = 12;
const COLD_PER_ROUND = 3;
/** Raise this when saved games from older versions can no longer be continued. */
export const STATE_VERSION = 2;
export class GameError extends Error {}

const id = (bytes = 9) => randomBytes(bytes).toString('base64url');
// No 0/O/1/I/L, so a rejoin code can be read out loud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = () => Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join('');

export function newState(): GameState {
  return {
    version: STATE_VERSION, coldQuestions: [],
    stage: 'lobby', paused: false, waitingFor: [], without: [], roundIndex: 0, questionIndex: 0, timer: null, teams: [],
    answers: {}, scored: [], reactions: {}, joinLocked: false, log: [],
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

  /** Says whether a team's phone is around. Set by the player server, so a dead phone can't hold up a question. */
  isActive: (teamId: string) => boolean = () => true;

  /** A saved game comes back frozen, so the host can check phones are back before carrying on. */
  static restore(quiz: Quiz, saved: GameState, now?: () => number, onChange?: () => void): Engine {
    if (saved.version !== STATE_VERSION) {
      // Rules have changed since this was saved: keep the teams, start from the lobby.
      const teams = (saved.teams ?? []).map((t) => ({ ...t, adjustments: [], powers: [] }));
      return new Engine(quiz, { ...newState(), teams }, now, onChange);
    }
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
    const able = this.state.teams.filter((t) => !hitOn(this.state, q.id, t.id));
    // Everyone is covered in poo: leave the message up long enough to enjoy.
    if (!able.length) return this.elapsed() >= 5000;
    const done = (t: Team) => !!this.state.answers[q.id]?.[t.id]?.every((p) => p !== null);
    return able.some(done) && able.every((t) => done(t) || this.state.without.includes(t.id) || !this.isActive(t.id));
  }

  // ---- host flow ----
  private setStage(stage: Stage) {
    const s = this.state;
    s.stage = stage;
    s.timer = null;
    if (stage === 'preview') {
      // Music waits for the host, who has to start the song.
      if (!this.question.music) this.startTimer(s.teams.some((t) => this.usable(t).length) ? CHOOSE_SECONDS : READY_SECONDS);
    } else if (stage === 'open') this.startTimer(this.question.seconds);
    else if (stage === 'reveal') this.startTimer(REVEAL_SECONDS + (s.teams.some((t) => this.earnedOn(t, this.question.id).length) ? EARNED_SECONDS : 0));
    else if (stage === 'scores') this.startTimer(SCORES_SECONDS);
    else if (stage === 'reaction') this.startTimer(REACTION_SECONDS);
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
      case 'standings': return this.setStage('reaction');
      case 'reaction': return this.setStage('gallery');
      case 'gallery':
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
    for (const t of this.state.teams)
      if (hitOn(this.state, q.id, t.id))
        // A team that couldn't answer gets its own boosts back.
        for (const p of t.powers) if (!POWERS[p.power].attack && p.used?.questionId === q.id) p.used = null;
    this.awardPowers();
    this.setStage('reveal');
  }
  /** A phone has been gone long enough to matter. */
  teamLeft(teamId: string) {
    const s = this.state;
    const team = s.teams.find((t) => t.id === teamId);
    if (!team || s.stage === 'lobby' || s.stage === 'final' || s.waitingFor.includes(teamId)) return;
    if (s.paused && !s.waitingFor.length) return; // The host paused, so the host resumes.
    if (!s.paused) this.pause(`Paused: ${team.name} disconnected`);
    s.waitingFor.push(teamId);
    this.changed();
  }
  teamBack(teamId: string) {
    const s = this.state;
    s.without = s.without.filter((x) => x !== teamId);
    if (!s.waitingFor.includes(teamId)) return;
    s.waitingFor = s.waitingFor.filter((x) => x !== teamId);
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
    for (const t of this.state.teams) {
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
  private usable(t: Team) {
    return t.powers.filter((p) => !p.used && p.roundIndex < this.state.roundIndex && (p.power !== 'cold' || this.round.penalty));
  }
  private earnedOn(t: Team, questionId: string) { return t.powers.filter((p) => p.questionId === questionId); }
  private give(t: Team, power: Power, questionId: string | null) {
    t.powers.push({ id: id(6), power, questionId, roundIndex: questionId ? this.state.roundIndex : -1, used: null });
  }
  /** Safe to run again after the host corrects an answer. */
  private awardPowers() {
    const s = this.state, q = this.question;
    for (const t of s.teams) t.powers = t.powers.filter((p) => p.questionId !== q.id || p.used);
    const results = s.teams.map((t) => ({ t, picks: s.answers[q.id]?.[t.id], right: teamResult(s, this.round, q, t).right.every(Boolean) }));
    if (this.round.power) for (const r of results) if (r.right) this.give(r.t, this.round.power, q.id);
    if (s.coldQuestions.includes(q.id)) {
      const seconds = (r: (typeof results)[number]) => Math.round((1 - Math.min(...r.picks!.map((p) => p!.speed))) * q.seconds * 1000) / 1000;
      const first = results.filter((r) => r.right).sort((a, b) => seconds(a) - seconds(b))[0];
      if (first && seconds(first) < COLD_SECONDS && first.t.powers.filter((p) => p.power === 'cold' && p.questionId).length < COLD_MAX)
        this.give(first.t, 'cold', q.id);
    }
  }
  usePower(teamId: string, power: unknown, targetId: unknown) {
    const s = this.state, t = this.team(teamId);
    if (s.paused) throw new GameError('The game is paused.');
    if (s.stage !== 'preview') throw new GameError('Too late. Use power-ups before the question shows.');
    const q = this.question;
    if (!(typeof power === 'string' && Object.hasOwn(POWERS, power))) throw new GameError('Unknown power-up.');
    const info = POWERS[power as Power];
    if (t.powers.some((p) => p.power === power && p.used?.questionId === q.id)) throw new GameError(`You've already used ${info.name} on this question.`);
    const held = this.usable(t).find((p) => p.power === power);
    if (!held) throw new GameError("You don't have that power-up ready.");
    let target: Team | null = null;
    if (info.attack) {
      target = this.team(String(targetId));
      if (target === t) throw new GameError("You can't pick your own team.");
      if (hitOn(s, q.id, target.id)) throw new GameError(`Someone already got ${target.name}. Pick another team.`);
    }
    held.used = { questionId: q.id, targetId: target?.id ?? null };
    this.changed(`${t.name} used ${info.name}${target ? ` on ${target.name}` : ''}`);
  }
  givePower(teamId: string, power: Power) {
    if (!Object.hasOwn(POWERS, power)) throw new GameError('Unknown power-up.');
    this.give(this.team(teamId), power, null);
    this.changed(`Host gave ${this.team(teamId).name} ${POWERS[power].name}`);
  }
  takePower(teamId: string, powerId: string) {
    const t = this.team(teamId);
    t.powers = t.powers.filter((p) => p.id !== powerId || p.used);
    this.changed(`Host took a power-up from ${t.name}`);
  }

  // ---- teams ----
  team(teamId: string): Team {
    const t = this.state.teams.find((x) => x.id === teamId);
    if (!t) throw new GameError('Team not found.');
    return t;
  }
  byToken(token: unknown): Team | undefined {
    return typeof token === 'string' && token ? this.state.teams.find((t) => t.token === token) : undefined;
  }
  private cleanName(raw: unknown, exceptId?: string): string {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim();
    if (!name) throw new GameError('Enter a team name.');
    if (name.length > MAX_NAME) throw new GameError(`Team names can be up to ${MAX_NAME} characters.`);
    if (this.state.teams.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase()))
      throw new GameError('Another team already has that name. Try a different one.');
    return name;
  }
  /** joinId makes a retried request safe: the same phone gets its existing team back. */
  findJoin(joinId: unknown): Team | undefined {
    return typeof joinId === 'string' && joinId.length >= 8 ? this.state.teams.find((t) => t.joinId === joinId) : undefined;
  }
  checkJoin(input: { name: unknown; size: unknown }) {
    if (this.state.joinLocked) throw new GameError('Joining is closed. Ask the host to open it.');
    const size = Number(input.size);
    if (!Number.isInteger(size) || size < 1 || size > MAX_TEAM_SIZE) throw new GameError(`Teams can have 1 to ${MAX_TEAM_SIZE} people.`);
    return { name: this.cleanName(input.name), size };
  }
  join(input: { name: unknown; size: unknown; joinId: unknown; photo: string | null }): Team {
    const existing = this.findJoin(input.joinId);
    if (existing) return existing;
    const team: Team = {
      ...this.checkJoin(input), id: id(6), token: id(24), joinId: String(input.joinId ?? ''), photo: input.photo,
      photoHidden: false, rejoinCode: null, adjustments: [], powers: [],
    };
    this.state.teams.push(team);
    this.changed(`${team.name} joined`);
    return team;
  }
  createRejoin(teamId: string) { this.team(teamId).rejoinCode = code(); this.changed(); }
  /** One use only. The old phone's token stops working. */
  useRejoin(raw: unknown): Team {
    const wanted = String(raw ?? '').trim().toUpperCase();
    const team = wanted ? this.state.teams.find((t) => t.rejoinCode === wanted) : undefined;
    if (!team) throw new GameError('That rejoin code has been used or is wrong. Ask the host for a new one.');
    team.rejoinCode = null;
    team.token = id(24);
    this.changed(`${team.name} rejoined on a new phone`);
    return team;
  }
  rename(teamId: string, raw: unknown) {
    const t = this.team(teamId);
    const old = t.name;
    t.name = this.cleanName(raw, teamId);
    this.changed(`${old} renamed to ${t.name}`);
  }
  remove(teamId: string) {
    const t = this.team(teamId);
    this.state.teams = this.state.teams.filter((x) => x !== t);
    for (const a of Object.values(this.state.answers)) delete a[teamId];
    for (const r of Object.values(this.state.reactions)) delete r[teamId];
    this.changed(`${t.name} removed`);
    this.teamBack(teamId); // Nothing left to wait for.
  }
  adjust(teamId: string, delta: number, reason: string) {
    const t = this.team(teamId);
    if (!Number.isInteger(delta) || delta === 0) throw new GameError('Enter a whole number of points.');
    t.adjustments.push({ at: this.now(), delta, reason: String(reason ?? '').slice(0, 100) });
    this.changed(`${t.name} ${delta > 0 ? '+' : ''}${delta}${reason ? ` (${reason})` : ''}`);
  }
  hideTeamPhoto(teamId: string, hidden: boolean) { this.team(teamId).photoHidden = !!hidden; this.changed(); }
  hideReaction(teamId: string, hidden: boolean) {
    const r = this.state.reactions[this.round.id]?.[teamId];
    if (!r) throw new GameError('That team has no reaction picture.');
    r.hidden = !!hidden;
    this.changed();
  }
  setJoinLock(locked: boolean) { this.state.joinLocked = !!locked; this.changed(); }

  // ---- answers and photos ----
  answer(teamId: string, questionId: unknown, part: unknown, option: unknown) {
    const s = this.state;
    if (s.paused) throw new GameError('The game is paused.');
    const q = this.question;
    if (s.stage !== 'open' || q.id !== questionId || this.remaining() <= 0) throw new GameError('Time is up for that question.');
    this.team(teamId);
    if (hitOn(s, q.id, teamId)) throw new GameError("You're covered in poo. Sit this one out.");
    const p = Number(part), o = Number(option);
    const pass = o === PASS && !!this.round.penalty && !isUsing(this.team(teamId), 'cold', q.id);
    if (!Number.isInteger(p) || !Number.isInteger(o) || !q.parts[p] || (!pass && q.parts[p].options[o] === undefined)) throw new GameError('Unknown answer.');
    const picks = this.picksFor(q, teamId);
    if (picks[p]?.option === o) return; // Tapping the same answer again keeps the original time.
    picks[p] = { option: o, speed: speedFraction(this.elapsed(), q.seconds) };
    this.changed();
  }
  private picksFor(q: Question, teamId: string) {
    const all = (this.state.answers[q.id] ??= {});
    return (all[teamId] ??= q.parts.map(() => null));
  }
  /** Host fix. Keeps the team's original speed if it had answered, otherwise no speed bonus. */
  setPick(teamId: string, part: number, option: number | null) {
    this.team(teamId);
    if (!this.inQuestion || this.state.stage === 'preview') throw new GameError('Open the question first.');
    const q = this.question;
    if (!q.parts[part] || (option !== null && q.parts[part].options[option] === undefined)) throw new GameError('Unknown answer.');
    const picks = this.picksFor(q, teamId);
    picks[part] = option === null ? null : { option, speed: picks[part]?.speed ?? 0 };
    if (this.state.scored.includes(q.id)) this.awardPowers();
    this.changed(`Host set an answer for ${this.team(teamId).name}`);
  }
  canReact() { return this.state.stage === 'reaction' || this.state.stage === 'gallery'; }
  react(teamId: string, photo: string) {
    // The gallery stage still accepts photos, so a slow upload isn't lost.
    if (!this.canReact()) throw new GameError('The reaction round has closed.');
    this.team(teamId);
    (this.state.reactions[this.round.id] ??= {})[teamId] = { photo, hidden: false };
    this.changed();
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
      : q.parts.some((p) => !p.options[p.correct]) ? 'Choose the correct answer.'
      : q.image && !media.test(q.image) ? 'Bad picture name.' : null;
    if (problem) throw new GameError(problem);
    this.quiz.rounds[roundIndex].questions[questionIndex] = { ...q, id: current.id, kind: current.kind };
    this.changed();
  }
  reset() {
    this.state = newState();
    this.changed('New game');
  }

  // ---- views ----
  private best(points: (t: Team) => number, me: Team): PlayerView['top'] {
    const all = this.state.teams.map((t) => ({ t, n: points(t) }));
    const max = Math.max(...all.map((x) => x.n));
    const top = all.filter((x) => x.n === max);
    return max > 0 ? { names: top.map((x) => x.t.name), points: max, me: top.some((x) => x.t === me) } : null;
  }
  playerView(team: Team): PlayerView {
    const s = this.state, q = this.question, round = this.round;
    const questionPoints = (t: Team) => (s.scored.includes(q.id) ? teamResult(s, round, q, t).points : 0);
    const thisRound = (t: Team) => roundPoints(s, round, t);
    const board = leaderboard(s, this.quiz, s.stage === 'standings' ? thisRound : questionPoints);
    const revealed = s.stage === 'reveal';
    const found = s.stage === 'open' || revealed ? hitOn(s, q.id, team.id) : null;
    // A team that has been hit isn't sent the question.
    const showQ = (s.stage === 'open' && !found) || revealed;
    const picks = s.answers[q.id]?.[team.id];
    const reactions = s.reactions[round.id] ?? {};
    const inRound = s.stage !== 'lobby' && s.stage !== 'final';
    const usable = this.usable(team);
    const armed = (power: Power) => {
      const p = s.stage === 'preview' ? team.powers.find((x) => x.power === power && x.used?.questionId === q.id) : undefined;
      return p ? s.teams.find((t) => t.id === p.used!.targetId)?.name ?? 'on' : null;
    };
    return {
      quizTitle: this.quiz.title,
      stage: s.stage,
      paused: s.paused,
      waitingFor: s.teams.filter((t) => s.waitingFor.includes(t.id)).map((t) => t.name),
      immune: this.inQuestion && isUsing(team, 'cold', q.id),
      me: { ...board.find((r) => r.id === team.id)!, size: team.size },
      round: inRound ? {
        number: s.roundIndex + 1, total: this.quiz.rounds.length, title: round.title, emoji: round.emoji, blurb: round.blurb,
        power: round.power ?? null, penalty: !!round.penalty,
      } : null,
      question: this.inQuestion ? {
        id: q.id, number: s.questionIndex + 1, total: round.questions.length, kind: q.kind, isMusic: !!q.music,
        cold: s.coldQuestions.includes(q.id),
        text: showQ ? q.text : '', image: showQ ? q.image : undefined,
        parts: showQ ? q.parts.map((p) => ({ label: p.label, options: p.options, ...(revealed ? { correct: p.correct } : {}) })) : [],
      } : null,
      preload: s.stage === 'preview' ? q.image : undefined,
      timer: this.timerView(),
      picks: q.parts.map((_, i) => picks?.[i]?.option ?? null),
      result: revealed ? teamResult(s, round, q, team) : null,
      hit: found && { power: found.power, by: found.by.name },
      powers: (Object.keys(POWERS) as Power[]).map((power) => ({
        power, ready: usable.filter((p) => p.power === power).length,
        waiting: team.powers.filter((p) => p.power === power && !p.used).length - usable.filter((p) => p.power === power).length,
        armed: armed(power),
      })).filter((p) => p.ready || p.waiting || p.armed),
      targets: s.stage === 'preview' && usable.length ? board.filter((r) => r.id !== team.id)
        .map((r) => ({ id: r.id, name: r.name, photo: r.photo, taken: !!hitOn(s, q.id, r.id) })) : [],
      earned: revealed ? this.earnedOn(team, q.id).map((p) => p.power) : [],
      top: s.stage === 'scores' ? this.best(questionPoints, team) : s.stage === 'standings' ? this.best(thisRound, team) : null,
      teams: board,
      myReaction: reactions[team.id]?.photo ?? null,
      reactions: s.stage === 'gallery' ? board.map((r) => {
        const x = reactions[r.id];
        return { teamId: r.id, name: r.name, photo: x && !x.hidden ? x.photo : null };
      }) : [],
    };
  }

  adminView(connected: Set<string>): Omit<AdminView, 'addresses' | 'playerPort'> {
    const s = this.state;
    const q = this.question;
    const teams: AdminTeam[] = leaderboard(s, this.quiz).map((r) => {
      const t = this.team(r.id);
      const picks = s.answers[q.id]?.[t.id];
      const hit = this.inQuestion ? hitOn(s, q.id, t.id) : null;
      return {
        ...r, powers: t.powers, hit: hit && { power: hit.power, by: hit.by.name }, doubled: isUsing(t, 'double', q.id), immune: isUsing(t, 'cold', q.id), photo: t.photo, size: t.size, connected: connected.has(t.id), photoHidden: t.photoHidden,
        rejoinCode: t.rejoinCode, adjustments: t.adjustments,
        picks: q.parts.map((_, i) => picks?.[i]?.option ?? null),
        lastPoints: s.scored.includes(q.id) ? teamResult(s, this.round, q, t).points : null,
      };
    });
    return {
      stage: s.stage, paused: s.paused, waitingFor: s.teams.filter((t) => s.waitingFor.includes(t.id)).map((t) => t.name), roundIndex: s.roundIndex, questionIndex: s.questionIndex,
      timer: this.timerView(), quiz: this.quiz, teams,
      reactions: Object.entries(s.reactions[this.round.id] ?? {}).map(([teamId, r]) => ({ teamId, name: this.team(teamId).name, ...r })),
      joinLocked: s.joinLocked, log: s.log, scored: s.scored, coldQuestions: s.coldQuestions,
    };
  }
}
