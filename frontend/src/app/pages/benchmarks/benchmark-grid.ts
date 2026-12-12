import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, TitleCasePipe } from '@angular/common';
import { ProviderLogoComponent } from '../../components/provider-logo/provider-logo';
import { BenchmarkGame, BenchmarkModelResult, BenchmarkRun } from '../../models/benchmark.model';
import { gameStatusLabel } from '../../utils/status-labels';
import { reasoningEffortLabel } from '../../utils/reasoning-effort';

export function outcome(g?: BenchmarkGame) {
  if (!g) return { label: 'No game', mark: '—', points: null };
  if (!g.result || !['COMPLETED', 'FORFEIT'].includes(g.status))
    return {
      label: gameStatusLabel(g.status),
      mark:
        g.status === 'PAUSED'
          ? 'Ⅱ'
          : g.status === 'IN_PROGRESS'
            ? 'Live'
            : g.status === 'CANCELLED'
              ? '×'
              : '–',
      points: null,
    };
  if (g.result === 'DRAW') return { label: 'Draw', mark: '½', points: 0.5 };
  if (g.result === g.color + '_FORFEIT') return { label: 'Forfeit loss', mark: 'F', points: 0 };
  if (g.result.includes('FORFEIT')) return { label: 'Win by forfeit', mark: '1', points: 1 };
  return g.result === g.color + '_WINS'
    ? { label: 'Win', mark: '1', points: 1 }
    : { label: 'Loss', mark: '0', points: 0 };
}
@Component({
  selector: 'app-benchmark-grid',
  imports: [ProviderLogoComponent, RouterLink, CurrencyPipe, TitleCasePipe],
  templateUrl: './benchmark-grid.html',
  styleUrl: './benchmark-grid.scss',
})
export class BenchmarkGrid {
  readonly report = input.required<BenchmarkRun>();
  readonly selectedId = signal('');
  readonly selected = computed(
    () =>
      this.report().models.find((m) => m.modelId === this.selectedId()) ?? this.report().models[0],
  );
  readonly effortLabel = reasoningEffortLabel;
  readonly gamesPerModel = computed(() => {
    const { openings, targetStrengths, modelColors } = this.report().definition;
    return openings.length * targetStrengths.length * modelColors.length;
  });
  readonly planned = computed(
    () => this.report().definition.modelIds.length * this.gamesPerModel(),
  );

  incomplete(model: BenchmarkModelResult): number {
    const { openings, targetStrengths } = this.report().definition;
    const missing = Math.max(0, openings.length * targetStrengths.length - model.pairs.length);
    return missing + model.incompletePairs;
  }
  readonly scored = computed(() =>
    this.report().models.reduce((n, m) => n + m.overall.scoredGames, 0),
  );
  readonly columns = computed(() => {
    const d = this.report().definition;
    return d.targetStrengths.flatMap((target) =>
      d.modelColors.map((color) => ({
        target,
        color,
        score: this.selected()?.splits.find((x) => x.targetStrength === target && x.color === color)
          ?.score,
      })),
    );
  });
  readonly levels = computed(() =>
    this.report().definition.targetStrengths.map((target) => {
      const splits = this.selected()?.splits.filter((s) => s.targetStrength === target) ?? [];
      return {
        target,
        points: splits.reduce((n, s) => n + s.score.points, 0),
        games: splits.reduce((n, s) => n + s.score.scoredGames, 0),
      };
    }),
  );
  readonly matrix = computed(() => {
    const m = this.selected();
    return this.report().definition.openings.map((o) => {
      const cells = this.columns().map(({ target, color }) => {
        const game = m?.pairs
          .find((pair) => pair.targetStrength === target && pair.openingId === o.id)
          ?.games.find((g) => g.color === color);
        const status = outcome(game);
        return {
          game,
          ...status,
          description: [o.name, m?.modelId, color, target, status.label, game?.statusDetail]
            .filter(Boolean)
            .join(' · '),
        };
      });
      return {
        opening: o,
        cells,
        points: cells.reduce((n, c) => n + (c.points ?? 0), 0),
        games: cells.filter((c) => c.points !== null).length,
      };
    });
  });
}
