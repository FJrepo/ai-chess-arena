import { Game, Move } from '../models/tournament.model';
import { plyKey } from './move-attempts';
import { moveNotation } from './move-order';
import { evaluationAt, evaluationLabel, hasEvaluation, whiteBarShare } from './position-evaluation';

export interface ReplayPoint {
  label: string;
  score: string;
  precise: string;
  y: number | null;
  previous: number | null;
  delta: number | null;
}

export interface ReplayHistory {
  points: ReplayPoint[];
  largest: number | null;
  hasScores: boolean;
}

export function previousPly(move: Move, positions: ReadonlyMap<string, number>): number | null {
  return (
    positions.get(
      move.color === 'BLACK'
        ? plyKey(move.moveNumber, 'WHITE')
        : plyKey(move.moveNumber - 1, 'BLACK'),
    ) ?? null
  );
}

/** Keep all display indices. Compare only the canonical rows of consecutive plies. */
export function replayHistory(
  moves: Move[],
  game: Game | null,
  positions: ReadonlyMap<string, number>,
): ReplayHistory {
  let largest: number | null = null;
  let magnitude = 0;
  const evaluations = moves.map((_, i) => evaluationAt(moves, i, game));
  const points = moves.map((move, i) => {
    const evaluation = evaluations[i];
    const previous = previousPly(move, positions);
    const canonical = positions.get(plyKey(move.moveNumber, move.color)) === i;
    const before = previous === null ? null : evaluations[previous].cp;
    const cp = evaluation.cp;
    const delta = canonical && cp !== null && before !== null ? cp - before : null;
    if (delta !== null && Math.abs(delta) > magnitude) {
      largest = i;
      magnitude = Math.abs(delta);
    }
    const score = evaluationLabel(evaluation);
    return {
      label: moveNotation(move),
      score,
      previous,
      delta,
      precise: cp === null ? score : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2),
      y: hasEvaluation(evaluation) ? 100 - whiteBarShare(evaluation) : null,
    };
  });
  return { points, largest, hasScores: points.some((point) => point.y !== null) };
}
