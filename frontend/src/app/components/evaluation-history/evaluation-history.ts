import { Component, computed, input, output } from '@angular/core';
import { Game, Move } from '../../models/tournament.model';
import { moveNotation } from '../../utils/move-order';
import {
  evaluationAt,
  evaluationLabel,
  hasEvaluation,
  whiteBarShare,
} from '../../utils/position-evaluation';

@Component({
  selector: 'app-evaluation-history',
  templateUrl: './evaluation-history.html',
  styleUrl: './evaluation-history.scss',
})
export class EvaluationHistory {
  readonly moves = input.required<Move[]>();
  readonly game = input.required<Game>();
  readonly selected = input.required<number>();
  readonly selectMove = output<number>();

  // One stop per stored row, just like Previous/Next. A missing score breaks the line.
  readonly points = computed(() => {
    const moves = this.moves();
    return moves.map((move, i) => {
      const evaluation = evaluationAt(moves, i, this.game());
      return {
        label: moveNotation(move),
        score: evaluationLabel(evaluation),
        y: hasEvaluation(evaluation) ? 100 - whiteBarShare(evaluation) : null,
      };
    });
  });
  readonly hasScores = computed(() => this.points().some((point) => point.y !== null));
  readonly current = computed(() => (this.selected() < 0 ? null : this.points()[this.selected()]));
  readonly path = computed(() => {
    let penDown = false;
    return this.points()
      .map(({ y }, index) => {
        const command = penDown ? 'L' : 'M';
        penDown = y !== null;
        // A zero length line with a round cap also shows isolated readings.
        return y === null ? '' : command + (index + 1) + ' ' + y + 'h0';
      })
      .join('');
  });
}
