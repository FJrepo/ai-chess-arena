import { Component, computed, input, linkedSignal, model, signal } from '@angular/core';
import { formatNumber } from '@angular/common';
import { ProviderLogoComponent } from '../../components/provider-logo/provider-logo';
import {
  AnalyticsComparisonModel as Row,
  AnalyticsHealthResponse,
  AnalyticsTalkativeness,
} from '../../models/analytics.model';
import { observedReasoningEffortLabel } from '../../utils/reasoning-effort';

type Tab = 'overview' | 'quality' | 'behaviour' | 'cost';
type Metric = number | null | undefined;
interface Column {
  label: string;
  value: (r: Row) => Metric;
  text?: (r: Row) => string;
  lower?: boolean;
  meter?: boolean;
  highlight?: boolean;
}
function fraction(n: Metric, d: Metric) {
  return n == null || !d ? null : n / d;
}
function rate(chat?: AnalyticsTalkativeness) {
  return fraction(chat?.messages, chat?.moves);
}

@Component({
  selector: 'app-model-explorer',
  imports: [ProviderLogoComponent],
  templateUrl: './model-explorer.html',
  styleUrl: './model-explorer.scss',
})
export class ModelExplorer {
  readonly rows = input.required<Row[]>();
  readonly tab = input.required<Tab>();
  readonly health = input<AnalyticsHealthResponse | null>(null);
  readonly selectedId = model('');
  readonly mandatory = signal(false);
  readonly cache = signal(false);
  readonly sort = linkedSignal<Tab, { column: number; asc: boolean } | null>({
    source: this.tab,
    computation: () => null,
  });
  readonly effort = observedReasoningEffortLabel;
  readonly title = computed(
    () =>
      ({
        overview: 'Model comparison',
        quality: 'Move quality',
        behaviour: 'Messages & resignations',
        cost: this.cache() ? 'Prompt caching' : 'Reliability',
      })[this.tab()],
  );
  readonly columns = computed<Column[]>(() => {
    const chat = this.mandatory() ? 'mandatoryChat' : 'optionalChat';
    switch (this.tab()) {
      case 'overview':
        return [
          {
            label: 'Win rate',
            value: (r) => r.winRate,
            text: (r) => this.percent(r.winRate),
            meter: true,
            highlight: true,
          },
          {
            label: 'W / D / L',
            value: (r) => r.wins,
            text: (r) => [r.wins, r.draws, r.losses].join(' / '),
          },
          {
            label: 'Latency',
            value: (r) => r.averageResponseTimeMs,
            text: (r) => this.time(r.averageResponseTimeMs),
            lower: true,
            highlight: true,
          },
          {
            label: 'Cost / win',
            value: (r) => (r.pricingAvailable ? r.costPerWinUsd : null),
            text: (r) => this.money(r.costPerWinUsd),
            lower: true,
            highlight: true,
          },
          {
            label: 'Reliability',
            value: (r) => r.reliabilityScore,
            text: (r) => this.number(r.reliabilityScore, 1) + ' / 100',
            highlight: true,
          },
        ];
      case 'quality':
        return [
          {
            label: 'ACPL',
            value: (r) => r.averageCentipawnLoss,
            lower: true,
            meter: true,
            text: (r) => this.number(r.averageCentipawnLoss) + ' cp',
          },
          { label: 'Mistakes', value: (r) => r.mistakes, lower: true },
          { label: 'Blunders', value: (r) => r.blunders, lower: true },
          {
            label: 'Per game',
            value: (r) => r.blundersPerGame,
            lower: true,
            text: (r) => this.number(r.blundersPerGame, 2),
          },
          {
            label: 'Converted',
            value: (r) => fraction(r.conversion?.converted, r.conversion?.winningPositionsReached),
            text: (r) => this.ratio(r.conversion?.converted, r.conversion?.winningPositionsReached),
          },
        ];
      case 'behaviour':
        return [
          {
            label: 'Talk rate',
            value: (r) => rate(r[chat]),
            meter: true,
            text: (r) => this.percent(rate(r[chat])),
          },
          { label: 'Messages', value: (r) => r[chat]?.messages },
          {
            label: 'Avg. length',
            value: (r) => r[chat]?.averageMessageLength,
            text: (r) => this.number(r[chat]?.averageMessageLength) + ' chars',
          },
          { label: 'Resignations', value: (r) => r.resignations },
          {
            label: 'Playable',
            value: (r) => fraction(r.resignationsWhileNotLosing, r.resignationsEvaluated),
            text: (r) => this.ratio(r.resignationsWhileNotLosing, r.resignationsEvaluated),
          },
        ];
      case 'cost':
        return this.cache()
          ? [
              {
                label: 'Hit rate',
                value: (r) => r.promptCaching?.cacheHitRate,
                meter: true,
                text: (r) => this.percent(r.promptCaching?.cacheHitRate),
              },
              { label: 'Prompt tokens', value: (r) => r.promptCaching?.promptTokens },
              { label: 'Cached', value: (r) => r.promptCaching?.cachedPromptTokens },
              { label: 'Writes', value: (r) => r.promptCaching?.cacheWriteTokens },
              {
                label: 'Est. savings',
                value: (r) => r.promptCaching?.estimatedSavingsUsd,
                text: (r) => this.money(r.promptCaching?.estimatedSavingsUsd),
              },
            ]
          : [
              {
                label: 'Score',
                value: (r) => r.reliabilityScore,
                text: (r) => this.number(r.reliabilityScore, 1),
                meter: true,
              },
              {
                label: 'First try',
                value: (r) => r.firstTryLegalRate,
                text: (r) => this.percent(r.firstTryLegalRate),
              },
              { label: 'Forfeits', value: (r) => r.forfeits, lower: true },
              {
                label: 'Retries / move',
                value: (r) => r.averageRetriesPerMove,
                text: (r) => this.number(r.averageRetriesPerMove, 3),
                lower: true,
              },
              {
                label: 'Spend',
                value: (r) => (r.pricingAvailable ? r.totalCostUsd : null),
                text: (r) => this.money(r.totalCostUsd),
              },
            ];
    }
  });
  readonly ordering = computed(() => this.sort() ?? { column: 0, asc: !!this.columns()[0].lower });
  readonly leaders = computed(() =>
    this.columns().map((c) => {
      if (!c.highlight) return null;
      const vals = this.rows()
        .filter((r) => !r.insufficientData)
        .map(c.value)
        .filter((n): n is number => n != null);
      return vals.length ? (c.lower ? Math.min(...vals) : Math.max(...vals)) : null;
    }),
  );
  readonly sorted = computed(() => {
    const { column, asc } = this.ordering(),
      col = this.columns()[column],
      rows = [...this.rows()];
    return rows.sort((a, b) => {
      const x = col.value(a),
        y = col.value(b);
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (asc ? x - y : y - x) || b.gamesPlayed - a.gamesPlayed;
    });
  });
  readonly selected = computed(
    () => this.rows().find((r) => r.modelId === this.selectedId()) ?? this.sorted()[0],
  );
  readonly maxBar = computed(() => {
    if (this.tab() === 'quality')
      return Math.max(1, ...this.rows().map((r) => r.averageCentipawnLoss ?? 0));
    return this.tab() === 'cost' && !this.cache() ? 100 : 1;
  });
  readonly errors = computed(() => {
    const r = this.selected();
    if (!r) return [];
    const max = Math.max(1, r.inaccuracies ?? 0, r.mistakes ?? 0, r.blunders ?? 0);
    return [
      { label: 'Inaccuracies', n: r.inaccuracies },
      { label: 'Mistakes', n: r.mistakes },
      { label: 'Blunders', n: r.blunders },
    ].map((x) => ({ ...x, width: (100 * (x.n ?? 0)) / max }));
  });
  order(column: number) {
    const prev = this.ordering();
    this.sort.set({
      column,
      asc: prev.column === column ? !prev.asc : !!this.columns()[column].lower,
    });
  }
  setCache(value: boolean) {
    this.cache.set(value);
    this.sort.set(null);
  }
  number(n: Metric, places = 0) {
    return n == null ? 'n/a' : formatNumber(n, 'en-US', '1.0-' + places);
  }
  money(n: Metric) {
    if (n == null) return 'n/a';
    const amount = Math.abs(n);
    if (amount > 0 && amount < 0.000001) return n < 0 ? '>-$0.000001' : '<$0.000001';
    return (n < 0 ? '-$' : '$') + formatNumber(amount, 'en-US', '1.2-6');
  }
  time(n: Metric) {
    return n == null ? 'n/a' : this.number(n / 1000, 2) + ' s';
  }
  percent(n: Metric) {
    return n == null
      ? 'n/a'
      : n > 0 && n < 0.001
        ? '<0.1%'
        : n < 1 && n > 0.999
          ? '>99.9%'
          : this.number(n * 100, 1) + '%';
  }
  ratio(n: Metric, d: Metric) {
    return n == null || d == null ? 'n/a' : n + ' / ' + d;
  }
  talk = rate;
}
