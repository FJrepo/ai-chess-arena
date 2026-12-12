import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ProviderLogoComponent } from '../../components/provider-logo/provider-logo';
import {
  LeaderboardModel,
  LeaderboardResponse,
  RatingHistoryPoint,
} from '../../models/leaderboard.model';
import { ApiService } from '../../services/api.service';
import { observedReasoningEffortLabel } from '../../utils/reasoning-effort';

@Component({
  selector: 'app-leaderboard',
  imports: [
    FormsModule,
    DatePipe,
    MatButtonModule,

    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    MatTooltipModule,
    ProviderLogoComponent,
    RouterLink,
  ],
  templateUrl: './leaderboard.html',
  styleUrl: './leaderboard.scss',
})
export class Leaderboard implements OnInit, OnDestroy {
  readonly effortLabel = observedReasoningEffortLabel;
  // EloRatingService uses this cutoff to set the API's provisional flags.
  readonly provisionalGames = 10;
  readonly includeForfeits = signal(true);
  readonly legalMoveHints = signal<boolean | 'all'>('all');
  readonly response = signal<LeaderboardResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal(false);
  private request?: Subscription;

  readonly selection = signal('');
  readonly opponentId = signal('');
  readonly sort = signal<{ key: 'rating' | 'winRate' | 'forfeits' | 'change'; ascending: boolean }>(
    { key: 'rating', ascending: false },
  );
  readonly ranked = computed(() =>
    (this.response()?.models ?? []).map((m, index) => {
      const history = m.ratingHistory;
      const before = history.at(-6)?.rating ?? (m.games === 5 ? 1500 : null);
      return {
        ...m,
        rank: index + 1,
        change: before === null ? null : m.rating - before,
        winRate: m.games ? m.wins / m.games : null,
      };
    }),
  );
  readonly rows = computed(() => {
    const { key, ascending } = this.sort();
    return [...this.ranked()].sort((a, b) => {
      const x = a[key],
        y = b[key];
      if (x === null || y === null) return x === y ? a.rank - b.rank : x === null ? 1 : -1;
      return (ascending ? x - y : y - x) || a.rank - b.rank;
    });
  });
  readonly primary = computed(
    () => this.ranked().find((m) => m.modelId === this.selection()) ?? this.ranked()[0],
  );
  readonly alternatives = computed(() => this.ranked().filter((m) => m !== this.primary()));
  readonly secondary = computed(
    () =>
      this.alternatives().find((m) => m.modelId === this.opponentId()) ?? this.alternatives()[0],
  );
  readonly chart = computed(() => ratingChart([this.primary(), this.secondary()].filter(Boolean)));
  readonly sortFields = [
    { key: 'rating', label: 'Elo' },
    { key: 'change', label: 'Last 5' },
    { key: 'winRate', label: 'Win rate' },
    { key: 'forfeits', label: 'Forfeits' },
  ] as const;

  select(id: string) {
    if (id === this.secondary()?.modelId) this.opponentId.set(this.primary().modelId);
    this.selection.set(id);
  }

  order(key: (typeof this.sortFields)[number]['key']) {
    this.sort.update((current) => ({
      key,
      ascending: current.key === key ? !current.ascending : false,
    }));
  }

  constructor(private readonly api: ApiService) {}

  ngOnInit(): void {
    this.refresh();
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  setIncludeForfeits(include: boolean): void {
    this.includeForfeits.set(include);
    this.refresh();
  }

  setLegalMoveHints(value: boolean | 'all'): void {
    this.legalMoveHints.set(value);
    this.refresh();
  }

  refresh(): void {
    this.request?.unsubscribe();
    this.response.set(null);
    this.error.set(false);
    this.loading.set(true);
    const hints = this.legalMoveHints();
    const request =
      hints === 'all'
        ? this.api.getLeaderboard(this.includeForfeits())
        : this.api.getLeaderboard(this.includeForfeits(), hints);
    this.request = request.subscribe({
      next: (response) => {
        this.response.set(response);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  sparklinePoints(history: RatingHistoryPoint[]): string {
    const ratings = history.map((point) => point.rating);
    const min = Math.min(...ratings);
    const range = Math.max(...ratings) - min;
    return ratings
      .map((rating, index) => {
        const x = 2 + (index / (ratings.length - 1)) * 96;
        const y = range === 0 ? 14 : 25 - ((rating - min) / range) * 22;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }
}

// Align each series by recency. A truncated history has no known initial rating.
export function ratingChart(models: LeaderboardModel[]) {
  const histories = models.map((m) => {
    const tail = m.ratingHistory.slice(-21).map((p) => p.rating);
    if (tail.length && tail.length === m.games && tail.length < 21) tail.unshift(1500);
    return tail;
  });
  const ratings = histories.flat();
  const intervals = Math.max(1, ...histories.map((h) => h.length - 1));
  const step = Math.max(
    25,
    Math.ceil((Math.max(1500, ...ratings) - Math.min(1500, ...ratings)) / 100) * 25,
  );
  const bottom = Math.floor(Math.min(1500, ...ratings) / step) * step;
  const top = Math.max(bottom + step, Math.ceil(Math.max(1500, ...ratings) / step) * step);
  const y = (value: number) => 12 + (184 * (top - value)) / (top - bottom);
  const ticks = Array.from({ length: 1 + (top - bottom) / step }, (_, i) => ({
    label: bottom + i * step,
    y: y(bottom + i * step),
  }));
  const series = histories.map((h, index) => {
    const dots = h.map((rating, i) => ({
      x: 48 + 330 * (1 - (h.length - 1 - i) / intervals),
      y: y(rating),
      rating,
      ago: h.length - 1 - i,
    }));
    return { model: models[index], dots, points: dots.map((p) => p.x + ',' + p.y).join(' ') };
  });
  return { ticks, series, intervals };
}
