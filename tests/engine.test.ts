import fs from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from '../src/server/engine';
import { hitOn, scoreAnswer } from '../src/server/scoring';
import { NOBODY, type Quiz } from '../src/shared/types';

const source = fs.readFileSync(new URL('../content/questions.json', import.meta.url), 'utf8');
let quiz: Quiz, now: number, e: Engine, a: string, b: string;
const join = (name: string) => e.join({ name, joinId: `join-${name}` }).id;
const correct = () => e.question.parts[0].correct;
const wrong = () => (correct() + 1) % 4;
const score = (id: string) => e.playerView(e.player(id)).me.score;
const openFirst = () => { e.next(); e.next(); e.next(); };

beforeEach(() => {
  quiz = JSON.parse(source); now = 1_000_000;
  e = new Engine(quiz, undefined, () => now);
  a = join('Alpha'); b = join('Beta');
});

describe('scoring', () => {
  it('gives 500 plus up to 500 for speed', () => {
    const q = quiz.rounds[0].questions[0], ok = q.parts[0].correct;
    expect(scoreAnswer(q, [{ option: ok, speed: 1 }]).points).toBe(1000);
    expect(scoreAnswer(q, [{ option: ok, speed: 0 }]).points).toBe(500);
    expect(scoreAnswer(q, [{ option: (ok + 1) % 4, speed: 1 }]).points).toBe(0);
    expect(scoreAnswer(q, undefined).points).toBe(0);
  });
  it('gives half the points for one Facesmash name', () => {
    const q = quiz.rounds.find((x) => x.id === 'facesmash')!.questions[0];
    expect(scoreAnswer(q, [{ option: q.parts[0].correct, speed: 1 }, null])).toEqual({ points: 500, right: [true, false] });
  });
  it('times the answer on the server and shares ranks on a tie', () => {
    openFirst(); now += 15_000;
    e.answer(a, e.question.id, 0, correct()); e.answer(b, e.question.id, 0, correct());
    e.next();
    expect(score(a)).toBe(750);
    expect(e.playerView(e.player(b)).me.rank).toBe(1);
  });
});

describe('answers', () => {
  it('uses the time of the last change, but not of a repeat tap', () => {
    openFirst();
    e.answer(a, e.question.id, 0, correct());
    e.answer(b, e.question.id, 0, wrong());
    now += 15_000;
    e.answer(a, e.question.id, 0, correct()); e.answer(b, e.question.id, 0, correct());
    e.next();
    expect([score(a), score(b)]).toEqual([1000, 750]);
  });
  it('rejects late, paused, wrong-question and nonsense answers', () => {
    expect(() => e.answer(a, 'gk1', 0, 0)).toThrow();
    openFirst();
    expect(() => e.answer(a, 'gk2', 0, 0)).toThrow();
    expect(() => e.answer(a, 'gk1', 0, 9)).toThrow();
    expect(() => e.answer(a, 'gk1', 1, 0)).toThrow();
    e.pause(); expect(() => e.answer(a, 'gk1', 0, 0)).toThrow(/paused/); e.resume();
    now += 30_000;
    expect(() => e.answer(a, 'gk1', 0, 0)).toThrow(/Time/);
    e.tick(); expect(e.state.stage).toBe('reveal');
  });
  it('never sends the correct answer before the reveal', () => {
    for (let i = 0; i < 3; i++) { expect(JSON.stringify(e.playerView(e.player(a)))).not.toContain('correct'); e.next(); }
    expect(e.state.stage).toBe('open');
    expect(JSON.stringify(e.playerView(e.player(a)))).not.toMatch(/correct|hostNote/);
    e.next(); expect(e.playerView(e.player(a)).question!.parts[0].correct).toBe(correct());
  });
  it('never sends song names or notes to phones', () => {
    quiz.rounds[1].questions[0].music = { title: "Don't Look Back in Anger", artist: 'Oasis' };
    e.goto(1, 0); now += 600_000; e.tick();
    expect(e.state.stage).toBe('preview'); // Music waits for the host.
    e.next();
    const sent = JSON.stringify(e.playerView(e.player(a)));
    expect(sent).not.toContain("Don't Look Back"); expect(sent).toContain('"isMusic":true');
  });
});

describe('pause and time', () => {
  it('keeps the exact time left, and paused time does not cost points', () => {
    openFirst(); now += 6_000; e.pause(); now += 500_000; e.tick();
    expect(e.state.stage).toBe('open'); expect(e.remaining()).toBe(24_000);
    expect(() => e.next()).toThrow(/paused/);
    e.resume(); now += 9_000; expect(e.remaining()).toBe(15_000);
    e.answer(a, e.question.id, 0, correct()); e.next();
    expect(score(a)).toBe(750);
  });
  it('adds time while running or paused', () => {
    openFirst(); e.addTime(10); expect(e.remaining()).toBe(40_000);
    e.pause(); e.addTime(10); expect(e.remaining()).toBe(50_000);
  });
  it('restores a saved game paused with its time left', () => {
    openFirst(); now += 10_000; e.answer(a, e.question.id, 0, correct());
    const saved = JSON.parse(JSON.stringify(e.snapshot()));
    now += 3_600_000;
    e = Engine.restore(quiz, saved, () => now);
    expect(e.state.paused).toBe(true); expect(e.remaining()).toBe(20_000);
    e.resume(); e.next(); expect(score(a)).toBe(833);
  });
});

describe('host tools', () => {
  it('replay and drop clear points for that question only', () => {
    openFirst(); e.answer(a, e.question.id, 0, correct()); e.next();
    e.adjust(a, 50, 'bonus'); expect(score(a)).toBe(1050);
    e.replay(); expect(score(a)).toBe(50); expect(e.state.stage).toBe('preview');
    e.drop(); expect(e.state.questionIndex).toBe(1);
  });
  it('sets an answer for a team without a speed bonus', () => {
    openFirst(); e.next(); e.setPick(b, 0, correct()); expect(score(b)).toBe(500);
  });
  it('checks names and the join lock, and is safe to retry', () => {
    expect(() => join(' alpha ')).toThrow(/already/);
    expect(() => join('x'.repeat(25))).toThrow(/24/);
    e.setJoinLock(true); expect(() => join('Gamma')).toThrow(/closed/);
    expect(join('Alpha')).toBe(a);
  });
  it('rejoin codes work once and retire the old phone', () => {
    const old = e.player(a).token;
    e.createRejoin(a); const c = e.player(a).rejoinCode!;
    expect(e.useRejoin(c.toLowerCase()).id).toBe(a);
    expect(e.byToken(old)).toBeUndefined(); expect(() => e.useRejoin(c)).toThrow(); expect(() => e.useRejoin('')).toThrow();
  });
  it('rejects a broken question edit', () => {
    const q = structuredClone(quiz.rounds[0].questions[0]);
    q.parts[0].options[1] = ' ';
    expect(() => e.saveQuestion(0, 0, q)).toThrow(/every option/);
  });
});

describe('a player disconnecting', () => {
  it('pauses with the time frozen, and carries on when they are back', () => {
    openFirst(); now += 10_000; e.playerLeft(b); now += 60_000; e.tick();
    expect(e.state.paused).toBe(true); expect(e.playerView(e.player(a)).waitingFor).toEqual(['Beta']);
    e.playerBack(b); expect(e.state.paused).toBe(false); expect(e.remaining()).toBe(20_000);
  });
  it('waits for every missing player', () => {
    openFirst(); e.playerLeft(a); e.playerLeft(b); e.playerBack(a); expect(e.state.paused).toBe(true);
    e.playerBack(b); expect(e.state.paused).toBe(false);
  });
  it('lets the host carry on without them, and stops waiting for their answer', () => {
    openFirst(); e.playerLeft(b); e.resume(); expect(e.state.paused).toBe(false);
    e.answer(a, e.question.id, 0, 0); e.tick(); expect(e.state.stage).toBe('reveal');
    e.playerBack(b); expect(e.state.without).toEqual([]);
    e.playerLeft(b); expect(e.state.paused).toBe(true); // Dropping again pauses again.
  });
  it("never undoes the host's own pause, and ignores the lobby", () => {
    e.playerLeft(b); expect(e.state.paused).toBe(false);
    openFirst(); e.pause(); e.playerLeft(b); e.playerBack(b); expect(e.state.paused).toBe(true);
  });
  it('carries on if the missing player is removed', () => {
    openFirst(); e.playerLeft(b); e.remove(b); expect(e.state.paused).toBe(false);
  });
});

describe('moving on by itself', () => {
  const tickAfter = (ms: number) => { now += ms; e.tick(); return e.state.stage; };
  it('goes from question to scores to the next question on timers', () => {
    e.next(); e.next(); expect(tickAfter(5_000)).toBe('open');
    expect(tickAfter(30_000)).toBe('reveal');
    expect(tickAfter(6_000)).toBe('scores');
    expect(tickAfter(4_900)).toBe('scores'); expect(tickAfter(100)).toBe('preview');
    expect(e.state.questionIndex).toBe(1);
  });
  it('reveals as soon as everyone has answered', () => {
    openFirst(); e.answer(a, e.question.id, 0, 0); expect(tickAfter(100)).toBe('open');
    e.answer(b, e.question.id, 0, 1); expect(tickAfter(100)).toBe('reveal');
  });
  it('does not wait for a dead phone, but does wait if nobody has answered', () => {
    openFirst(); e.isActive = (id) => id === a;
    expect(tickAfter(100)).toBe('open');
    e.answer(a, e.question.id, 0, 0); expect(tickAfter(100)).toBe('reveal');
  });
  it('needs both Facesmash halves', () => {
    e.goto(quiz.rounds.findIndex((r) => r.id === 'facesmash'), 0); e.next();
    for (const t of [a, b]) e.answer(t, e.question.id, 0, 0);
    expect(tickAfter(100)).toBe('open');
    for (const t of [a, b]) e.answer(t, e.question.id, 1, 0);
    expect(tickAfter(100)).toBe('reveal');
  });
  it('names the top player for the question and the round', () => {
    e.goto(0, 4); e.next(); e.answer(a, e.question.id, 0, correct()); e.next(); e.next();
    expect(e.playerView(e.player(a)).top).toEqual({ names: ['Alpha'], points: 1000, me: true });
    expect(e.playerView(e.player(b)).top!.me).toBe(false);
    e.next(); e.next(); e.next(); e.next(); expect(e.state.stage).toBe('standings');
    expect(e.playerView(e.player(b)).top).toEqual({ names: ['Alpha'], points: 1000, me: false });
    expect(e.playerView(e.player(a)).players[0].gained).toBe(1000);
  });
});

describe('power-ups', () => {
  const view = (id: string) => e.playerView(e.player(id));
  const held = (id: string) => view(id).powers.map((p) => [p.power, p.ready, p.waiting]);
  const danger = () => quiz.rounds.findIndex((r) => r.penalty);

  it('gives poo for right answers in a poo round, usable from the next round', () => {
    quiz.rounds[1].power = 'poo';
    e.goto(1, 0); e.next(); e.answer(a, e.question.id, 0, correct()); e.answer(b, e.question.id, 0, wrong()); e.next();
    expect(view(a).earned).toEqual(['poo']); expect(held(a)).toEqual([['poo', 0, 1]]); expect(held(b)).toEqual([]);
    e.next(); e.next(); expect(() => e.usePower(a, 'poo', b)).toThrow(/ready/);
    e.goto(2, 0); expect(held(a)).toEqual([['poo', 1, 0]]);
  });
  it('gives 2x for right answers in a 2x round', () => {
    quiz.rounds[2].power = 'double';
    e.goto(2, 0); e.next(); e.answer(a, e.question.id, 0, correct()); e.next(); expect(view(a).earned).toEqual(['double']);
  });
  it('poo hides the question, blocks answers, and returns the victim\'s 2x', () => {
    e.goto(2, 0); e.state.coldQuestions = []; e.givePower(a, 'poo'); e.givePower(a, 'poo'); e.givePower(b, 'double');
    e.usePower(b, 'double', null); e.usePower(a, 'poo', b);
    expect(view(b).hit).toBeNull(); // A surprise until the question shows.
    expect(() => e.usePower(a, 'poo', b)).toThrow(/already/);
    e.next();
    expect(view(b).hit).toEqual({ power: 'poo', by: 'Alpha' });
    expect(view(b).question).toMatchObject({ text: '', parts: [] }); expect(view(b).question!.image).toBeUndefined();
    expect(view(a).question!.text).not.toBe('');
    expect(() => e.answer(b, e.question.id, 0, correct())).toThrow(/poo/);
    e.answer(a, e.question.id, 0, correct()); e.tick(); expect(e.state.stage).toBe('reveal');
    expect(held(b)).toEqual([['double', 1, 0]]); expect(held(a)).toEqual([['poo', 1, 0]]);
  });
  it('allows only one hit per player, never yourself, and only before the question', () => {
    const c = join('Gamma');
    e.goto(2, 0); for (const t of [a, c]) e.givePower(t, 'poo');
    expect(() => e.usePower(a, 'poo', a)).toThrow(/yourself/); expect(() => e.usePower(a, 'poo', 'nope')).toThrow();
    expect(() => e.usePower(a, 'constructor', b)).toThrow(/Unknown/);
    e.usePower(a, 'poo', b); expect(() => e.usePower(c, 'poo', b)).toThrow(/already hit/);
    e.next(); expect(() => e.usePower(c, 'poo', a)).toThrow(/Too late/);
  });
  it('2x doubles points for that question only', () => {
    e.goto(2, 3); e.givePower(a, 'double'); e.usePower(a, 'double', null); e.next();
    e.answer(a, e.question.id, 0, correct()); e.next(); expect(score(a)).toBe(2000);
    e.next(); e.next(); e.next(); e.answer(a, e.question.id, 0, correct()); e.next(); expect(score(a)).toBe(3000);
  });
  it('loses points in the Danger Zone, but not for passing or no answer', () => {
    e.goto(danger(), 0); e.givePower(a, 'double'); e.usePower(a, 'double', null); e.next();
    e.answer(a, e.question.id, 0, wrong()); e.answer(b, e.question.id, 0, -1); e.tick();
    expect(e.state.stage).toBe('reveal'); expect([score(a), score(b)]).toEqual([-1000, 0]);
    e.goto(0, 0); e.next(); expect(() => e.answer(b, e.question.id, 0, -1)).toThrow(); // No passing elsewhere.
  });
  it('cold plunge only works where points can be lost, and stops the loss', () => {
    e.goto(2, 0); e.givePower(a, 'cold'); expect(() => e.usePower(a, 'cold', null)).toThrow(/ready/);
    e.goto(danger(), 0); e.givePower(a, 'double');
    e.usePower(a, 'cold', null); e.usePower(a, 'double', null); e.next();
    expect(view(a).immune).toBe(true); expect(view(b).immune).toBe(false);
    expect(() => e.answer(a, e.question.id, 0, -1)).toThrow();
    e.answer(a, e.question.id, 0, wrong()); e.answer(b, e.question.id, 0, wrong()); e.next();
    expect([score(a), score(b)]).toEqual([0, -500]); expect(view(a).result!.immune).toBe(true);
    e.next(); e.next(); e.givePower(a, 'cold'); e.usePower(a, 'cold', null); e.next();
    e.answer(a, e.question.id, 0, correct()); e.next(); expect(score(a)).toBe(1000);
  });
  it('cold plunge goes to the first right answer under 10 seconds, up to 4 each', () => {
    e.goto(0, 0); e.state.coldQuestions = quiz.rounds.flatMap((r) => (r.power ? [] : r.questions.map((q) => q.id)));
    e.next(); e.answer(b, e.question.id, 0, wrong()); now += 3_000; e.answer(a, e.question.id, 0, correct());
    now += 1_000; e.answer(b, e.question.id, 0, correct()); e.next();
    expect([view(a).earned, view(b).earned]).toEqual([['cold'], []]);
    e.goto(0, 1); e.next(); now += 10_000; e.answer(a, e.question.id, 0, correct()); e.next(); expect(view(a).earned).toEqual([]);
    for (let i = 1; i < 6; i++) { e.goto(0, i); e.next(); e.answer(a, e.question.id, 0, correct()); e.next(); }
    expect(held(a)).toEqual([['cold', 0, 4]]);
  });
  it('picks random cold questions only before the Danger Zone', () => {
    e.next(); const ids = e.state.coldQuestions;
    expect(ids.length).toBe(9);
    const allowed = quiz.rounds.slice(0, danger()).filter((r) => !r.power).flatMap((r) => r.questions.map((q) => q.id));
    expect(ids.every((x) => allowed.includes(x))).toBe(true);
  });
  it('dropping a question gives spent power-ups back and removes ones won', () => {
    quiz.rounds[2].power = 'double';
    e.goto(2, 0); e.givePower(a, 'poo'); e.usePower(a, 'poo', b); e.next(); e.answer(a, e.question.id, 0, correct()); e.next();
    expect(held(a)).toEqual([['double', 0, 1]]);
    e.drop(); expect(held(a)).toEqual([['poo', 1, 0]]);
  });
  it('lets the host fix an answer after the reveal, including the power-up', () => {
    quiz.rounds[1].power = 'poo';
    e.goto(1, 0); e.next(); e.next(); e.setPick(b, 0, correct()); expect(view(b).earned).toEqual(['poo']);
    e.setPick(b, 0, wrong()); expect(view(b).earned).toEqual([]);
  });
  it("starts again from an old version's save", () => {
    e = Engine.restore(quiz, { version: 2, stage: 'reaction', teams: [] } as never, () => now);
    expect(e.state.stage).toBe('lobby'); expect(e.state.players).toEqual([]);
  });
});

describe('questions about a player', () => {
  const bhg = () => quiz.rounds.findIndex((r) => r.id === 'bhg');
  const view = (id: string) => e.playerView(e.player(id));
  const about = (id: string) => e.state.players.find((t) => t.id === id)!.person!;

  it('gives each person to one player at a time', () => {
    e.assign(a, 'Dylan'); e.assign(b, 'Dylan');
    expect([e.player(a).person, e.player(b).person]).toEqual([null, 'Dylan']);
    expect(() => e.assign(a, 'Nobody')).toThrow(/not in the quiz/);
    e.assign(b, null); expect(e.player(b).person).toBeNull();
  });
  it('sits out the question about them, and does not wait for them', () => {
    e.assign(a, 'Kojo'); e.goto(bhg(), 0); expect(e.question.about).toBe(about(a));
    expect(view(a).sitOut).toBe(true); expect(view(b).sitOut).toBe(false);
    e.next();
    expect(view(a).question!.text).toBe(e.question.text); // They watch it.
    expect(view(a).crowd).toEqual({ answered: 0, playing: 1, right: null }); expect(view(b).crowd).toBeNull();
    expect(() => e.answer(a, e.question.id, 0, correct())).toThrow(/about you/);
    e.answer(b, e.question.id, 0, correct()); e.tick(); expect(e.state.stage).toBe('reveal');
    expect(view(a).crowd).toEqual({ answered: 1, playing: 1, right: 1 });
    expect(view(a).question!.parts[0].correct).toBe(correct()); expect(score(a)).toBe(0);
    e.goto(bhg(), 1); expect(view(a).sitOut).toBe(false); // That one is about Yash.
  });
  it('blocks power-ups on and by the player it is about', () => {
    e.assign(a, 'Kojo'); e.goto(bhg(), 0); e.givePower(a, 'double'); e.givePower(b, 'poo');
    expect(view(a).powers[0].ready).toBe(0);
    expect(() => e.usePower(a, 'double', null)).toThrow(/about you/);
    expect(view(b).targets).toEqual([{ id: a, name: 'Alpha', blocked: { poo: 'Sitting this one out', friend: 'Sitting this one out' } }]);
    expect(() => e.usePower(b, 'poo', a)).toThrow(/sitting/);
  });
  it('lets everyone play when nobody is that person, and saves who a question is about', () => {
    e.goto(bhg(), 0); expect([view(a).sitOut, view(b).sitOut]).toEqual([false, false]);
    const q = structuredClone(quiz.rounds[0].questions[1]);
    e.saveQuestion(0, 1, { ...q, about: 'Kojo' }); expect(quiz.rounds[0].questions[1].about).toBe('Kojo');
    expect(() => e.saveQuestion(0, 1, { ...q, about: 'Bob' })).toThrow(/not in the quiz/);
    e.saveQuestion(0, 1, { ...q, about: '' }); expect(quiz.rounds[0].questions[1].about).toBeUndefined();
  });
});

describe('friendship', () => {
  const view = (id: string) => e.playerView(e.player(id));
  it('is won in Big Hand Gang', () => {
    e.goto(quiz.rounds.findIndex((r) => r.id === 'bhg'), 0); e.next();
    e.answer(a, e.question.id, 0, correct()); e.next(); expect(view(a).earned).toEqual(['friend']);
  });
  it('doubles you and your friend, and stacks when two people pick you', () => {
    const c = join('Gamma');
    e.goto(0, 0); for (const t of [a, c]) e.givePower(t, 'friend');
    e.usePower(a, 'friend', b);
    expect(view(b).friends).toEqual([]); // A surprise until the question shows.
    e.usePower(c, 'friend', b); expect(() => e.usePower(c, 'friend', a)).toThrow(/already used/);
    e.next();
    expect(view(b).friends.sort()).toEqual(['Alpha', 'Gamma']); expect(view(b).multiplier).toBe(4); expect(view(a).multiplier).toBe(2);
    for (const t of [a, b, c]) e.answer(t, e.question.id, 0, correct()); e.next();
    expect([score(a), score(b), score(c)]).toEqual([2000, 4000, 2000]);
    expect(e.state.players.every((t) => !hitOn(e.state, e.question.id, t.id))).toBe(true); // A friend is not an attack.
  });
  it('stacks with 2x, cannot pick yourself or someone sitting out', () => {
    e.assign(b, 'Kojo'); e.goto(quiz.rounds.findIndex((r) => r.id === 'bhg'), 0);
    e.givePower(a, 'friend'); expect(() => e.usePower(a, 'friend', a)).toThrow(/yourself/);
    expect(() => e.usePower(a, 'friend', b)).toThrow(/sitting/);
    e.goto(0, 0); e.givePower(a, 'double'); e.usePower(a, 'double', null); e.usePower(a, 'friend', b); e.next();
    expect([view(a).multiplier, view(b).multiplier]).toEqual([4, 2]);
  });
});

describe('the nobody knows paddle', () => {
  const view = (id: string) => e.playerView(e.player(id));
  const yash = () => { const r = quiz.rounds.findIndex((x) => x.id === 'bhg'); e.goto(r, 1); e.next(); };

  it('scores only when nobody knows is the answer', () => {
    yash(); expect(e.question.parts[0].correct).toBe(NOBODY);
    e.answer(a, e.question.id, 0, NOBODY); e.answer(b, e.question.id, 0, 0); e.next();
    expect([score(a), score(b)]).toEqual([1000, 0]); expect(view(a).result!.right).toEqual([true]);
    e.goto(0, 0); e.next(); e.answer(a, e.question.id, 0, NOBODY); e.next(); expect(score(a)).toBe(1000);
  });
  it('allows two a game, gives one back if changed or replayed, and loses points in the Danger Zone', () => {
    e.goto(0, 0); e.next(); e.answer(a, e.question.id, 0, NOBODY); expect(view(a).paddles).toBe(1);
    e.answer(a, e.question.id, 0, 0); expect(view(a).paddles).toBe(2); // Changed their mind.
    e.answer(a, e.question.id, 0, NOBODY); e.next();
    e.goto(0, 1); e.next(); e.answer(a, e.question.id, 0, NOBODY); e.next(); expect(view(a).paddles).toBe(0);
    e.goto(0, 2); e.next(); expect(() => e.answer(a, e.question.id, 0, NOBODY)).toThrow(/used your 2/);
    e.goto(0, 1); expect(view(a).paddles).toBe(1); // Jumping back clears that question.
    e.goto(quiz.rounds.findIndex((r) => r.penalty), 0); e.next(); e.answer(a, e.question.id, 0, NOBODY); e.next();
    expect(score(a)).toBe(-500);
  });
  it('shows the explanation only with the answer', () => {
    e.goto(quiz.rounds.findIndex((x) => x.id === 'bhg'), 3); e.next();
    expect(view(a).question!.explain).toBeUndefined(); e.next(); expect(view(a).question!.explain).toMatch(/decent feller/);
  });
});

describe('full game', () => {
  it('plays every round through to the final scores', () => {
    const seen: Record<string, number> = {};
    for (let i = 0; i < 500 && e.state.stage !== 'final'; i++) { e.next(); seen[e.state.stage] = (seen[e.state.stage] ?? 0) + 1; }
    expect(seen).toEqual({ roundIntro: 6, preview: 36, open: 36, reveal: 36, scores: 30, standings: 6, final: 1 });
  });
});

describe('questions file', () => {
  it('is complete', () => {
    expect(quiz.rounds.map((r) => r.questions.length)).toEqual([6, 6, 6, 6, 6, 6]);
    expect(quiz.people).toEqual(['Dylan', 'Mikhail', 'Kojo', 'Haris', 'Yash', 'David']);
    const all = quiz.rounds.flatMap((r) => r.questions);
    expect(new Set(all.map((q) => q.id)).size).toBe(36);
    for (const q of all) {
      if (q.about) expect(quiz.people).toContain(q.about);
      expect(q.parts.length).toBe(q.kind === 'smash' ? 2 : 1);
      for (const p of q.parts) { expect(new Set(p.options).size).toBe(p.options.length); expect(p.correct === NOBODY || !!p.options[p.correct]).toBe(true); }
      if (q.image) expect(fs.existsSync(new URL(`../content/images/${q.image}`, import.meta.url)), q.image).toBe(true);
    }
  });
});
