import { Component, computed, input, output } from '@angular/core';
import { Move } from '../../models/tournament.model';
import { LastMove } from '../../utils/last-move';
import { PieceType, pieceImage, pieceName } from '../../utils/piece-assets';
import { ReplayHistory, ReplayPoint } from '../../utils/replay';

@Component({
  selector: 'app-move-impact',
  templateUrl: './move-impact.html',
  styleUrl: './move-impact.scss',
})
export class MoveImpact {
  readonly dismissible = input(false);
  readonly dismiss = output<void>();
  readonly point = input.required<ReplayPoint | null>();
  readonly history = input.required<ReplayHistory>();
  readonly move = input.required<Move | undefined>();
  readonly squares = input.required<LastMove | null>();
  readonly piece = computed(() => {
    const move = this.move();
    if (!move || !this.squares()) return null;
    const color = move.color === 'WHITE' ? 'white' : 'black';
    const san = move.san;
    const kind: PieceType = /^(O|0)-/.test(san)
      ? 'K'
      : /^[KQRBN]/.test(san)
        ? (san[0] as PieceType)
        : 'P';
    return { src: pieceImage(color, kind), name: pieceName(color, kind) };
  });
  readonly change = computed(() => {
    const point = this.point();
    if (point == null || point.delta === null) return null;
    if (!point.delta) return 'No change';
    const n = Math.abs(point.delta);
    return (
      n + ' centipawn' + (n === 1 ? '' : 's') + ' toward ' + (point.delta > 0 ? 'White' : 'Black')
    );
  });
}
