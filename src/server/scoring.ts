import { PASS, POWERS, WRONG_POINTS, type GameState, type Pick, type Player, type PlayerRow, type Power, type Question, type Quiz, type Round } from '../shared/types';

export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;

export function speedFraction(elapsedMs: number, seconds: number): number {
  return Math.min(1, Math.max(0, 1 - elapsedMs / (seconds * 1000)));
}

export function scoreAnswer(
  q: Question, picks: (Pick | null)[] | undefined, rules: { multiplier?: number; penalty?: boolean } = {},
): { points: number; right: boolean[] } {
  let total = 0;
  const right = q.parts.map((part, i) => {
    const pick = picks?.[i];
    const ok = !!pick && pick.option === part.correct;
    if (ok) total += (BASE_POINTS + SPEED_POINTS * pick.speed) / q.parts.length;
    else if (rules.penalty && pick && pick.option !== PASS) total -= WRONG_POINTS / q.parts.length;
    return ok;
  });
  return { points: Math.round(total * (rules.multiplier ?? 1)) || 0, right };
}

/** The power-up another player has used on this player for this question. */
export function hitOn(state: GameState, questionId: string, playerId: string) {
  for (const by of state.players)
    for (const p of by.powers)
      if (POWERS[p.power].attack && p.used?.questionId === questionId && p.used.targetId === playerId) return { power: p.power, by };
  return null;
}
export const isUsing = (player: Player, power: Power, questionId: string) => player.powers.some((p) => p.power === power && p.used?.questionId === questionId);
/** The question is about this player, so they don't answer it. */
export const sitsOut = (player: Player, q: Question) => !!q.about && player.person === q.about;

/** Everyone in a friendship with this player on this question: whoever they picked, and whoever picked them. */
export function friendsOf(state: GameState, questionId: string, player: Player): Player[] {
  const mine = player.powers.find((p) => p.power === 'friend' && p.used?.questionId === questionId)?.used?.targetId;
  return state.players.filter((t) => t.id === mine ||
    t.powers.some((p) => p.power === 'friend' && p.used?.questionId === questionId && p.used.targetId === player.id));
}
/** 2x doubles, and every friendship doubles again, so they stack. */
export function multiplierFor(state: GameState, questionId: string, player: Player): number {
  const links = player.powers.filter((p) => p.power === 'friend' && p.used?.questionId === questionId).length
    + state.players.reduce((n, t) => n + t.powers.filter((p) => p.power === 'friend' && p.used?.questionId === questionId && p.used.targetId === player.id).length, 0);
  return 2 ** ((isUsing(player, 'double', questionId) ? 1 : 0) + links);
}

export function playerResult(state: GameState, round: Round, q: Question, player: Player) {
  const multiplier = multiplierFor(state, q.id, player), immune = isUsing(player, 'cold', q.id);
  return { ...scoreAnswer(q, state.answers[q.id]?.[player.id], { multiplier, penalty: round.penalty && !immune }), multiplier, immune };
}

export function roundPoints(state: GameState, round: Round, player: Player): number {
  return round.questions.reduce((sum, q) => sum + (state.scored.includes(q.id) ? playerResult(state, round, q, player).points : 0), 0);
}
export function playerScore(state: GameState, quiz: Quiz, player: Player): number {
  return player.adjustments.reduce((sum, a) => sum + a.delta, 0) + quiz.rounds.reduce((sum, r) => sum + roundPoints(state, r, player), 0);
}

/** Highest first. Equal scores share a rank. gained is worked out by the caller's rule. */
export function leaderboard(state: GameState, quiz: Quiz, gained: (p: Player) => number = () => 0): PlayerRow[] {
  const rows = state.players.map((p) => ({ id: p.id, name: p.name, score: playerScore(state, quiz, p), rank: 0, gained: gained(p) }));
  rows.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1; });
  return rows;
}
