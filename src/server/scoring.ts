import { PASS, WRONG_POINTS, type GameState, type Pick, type Power, type Question, type Quiz, type Round, type Team, type TeamRow } from '../shared/types';

export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;

export function speedFraction(elapsedMs: number, seconds: number): number {
  return Math.min(1, Math.max(0, 1 - elapsedMs / (seconds * 1000)));
}

export function scoreAnswer(
  q: Question, picks: (Pick | null)[] | undefined, rules: { double?: boolean; penalty?: boolean } = {},
): { points: number; right: boolean[] } {
  let total = 0;
  const right = q.parts.map((part, i) => {
    const pick = picks?.[i];
    const ok = !!pick && pick.option === part.correct;
    if (ok) total += (BASE_POINTS + SPEED_POINTS * pick.speed) / q.parts.length;
    else if (rules.penalty && pick && pick.option !== PASS) total -= WRONG_POINTS / q.parts.length;
    return ok;
  });
  return { points: Math.round(total * (rules.double ? 2 : 1)) || 0, right };
}

/** The power-up another team has used on this team for this question. */
export function hitOn(state: GameState, questionId: string, teamId: string) {
  for (const by of state.teams)
    for (const p of by.powers)
      if (p.used?.questionId === questionId && p.used.targetId === teamId) return { power: p.power, by };
  return null;
}
export const isUsing = (team: Team, power: Power, questionId: string) => team.powers.some((p) => p.power === power && p.used?.questionId === questionId);

export function teamResult(state: GameState, round: Round, q: Question, team: Team) {
  const doubled = isUsing(team, 'double', q.id), immune = isUsing(team, 'cold', q.id);
  return { ...scoreAnswer(q, state.answers[q.id]?.[team.id], { double: doubled, penalty: round.penalty && !immune }), doubled, immune };
}

export function roundPoints(state: GameState, round: Round, team: Team): number {
  return round.questions.reduce((sum, q) => sum + (state.scored.includes(q.id) ? teamResult(state, round, q, team).points : 0), 0);
}
export function teamScore(state: GameState, quiz: Quiz, team: Team): number {
  return team.adjustments.reduce((sum, a) => sum + a.delta, 0) + quiz.rounds.reduce((sum, r) => sum + roundPoints(state, r, team), 0);
}

/** Highest first. Equal scores share a rank. gained is worked out by the caller's rule. */
export function leaderboard(state: GameState, quiz: Quiz, gained: (t: Team) => number = () => 0): TeamRow[] {
  const rows = state.teams.map((t) => ({
    id: t.id, name: t.name, photo: t.photoHidden ? null : t.photo, score: teamScore(state, quiz, t), rank: 0, gained: gained(t),
  }));
  rows.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].score === r.score ? rows[i - 1].rank : i + 1; });
  return rows;
}
