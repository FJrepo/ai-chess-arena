import { Location, PlatformLocation } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Observable, of, Subject } from 'rxjs';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Tournament } from '../../models/tournament.model';
import { ApiService } from '../../services/api.service';
import {
  AnalyticsComparisonModel,
  AnalyticsComparisonResponse,
  AnalyticsHealthResponse,
  AnalyticsPersuasion,
  AnalyticsPersuasionCount,
  AnalyticsPersuasionRules,
  ModelReliability,
  ModelReliabilityResponse,
} from '../../models/analytics.model';
import { AnalyticsDashboard } from './analytics-dashboard';

describe('AnalyticsDashboard', () => {
  it.each([
    {
      tab: 'overview',
      label: 'Overview',
      headings: [
        'Model comparison',
        'Model Comparison Table',
        'Color Split',
        'Failure Profile',
        'Cost Efficiency',
      ],
    },
    {
      tab: 'quality',
      label: 'Play quality',
      headings: ['Move quality', 'Move Quality', 'Conversion'],
    },
    {
      tab: 'behaviour',
      label: 'Behaviour',
      headings: ['Messages & resignations', 'Talkativeness', 'Resignations', 'Persuasion'],
    },
    {
      tab: 'cost',
      label: 'Cost & reliability',
      headings: [
        'Spend',
        'Reliability',
        'Per-Model Performance Metrics',
        'Prompt caching',
        'Reliability Ranking & Stability',
      ],
    },
  ])('renders the sections for $label', async ({ tab, label, headings }) => {
    const { harness } = await renderDashboard(`?tab=${tab}`);
    const element = harness.routeNativeElement!;
    const labels = Array.from(element.querySelectorAll('[role="tab"]')).map((node) =>
      node.textContent?.replace(node.querySelector('mat-icon')?.textContent ?? '', '').trim(),
    );
    expect(labels).toEqual(['Overview', 'Play quality', 'Behaviour', 'Cost & reliability']);
    expect(element.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      label,
    );
    expect(
      Array.from(element.querySelectorAll('h2')).map((node) => node.textContent?.trim()),
    ).toEqual(headings);
    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.querySelectorAll('.tab-intro')).toHaveLength(1);
    expect(element.querySelector('.tab-intro')?.textContent?.trim()).not.toBe('');
    if (tab === 'overview') {
      expect(element.querySelectorAll('.leader-card')).toHaveLength(4);
      expect(element.querySelectorAll('.breakdown-grid .breakdown-card')).toHaveLength(3);
      expect(element.querySelectorAll('.comparison-table thead th')).toHaveLength(11);
    }
    if (tab === 'cost') {
      const grid = element.querySelector('.cost-kpi-grid')!;
      expect(
        Array.from(grid.querySelectorAll('.label')).map((node) => node.textContent?.trim()),
      ).toEqual(['Move Volume', 'Avg Latency', 'Total Tokens', 'Trust Index']);
      expect(element.querySelector('.kpi-grid, .table-card')).toBe(grid);
      expect(element.querySelectorAll('.kpi-grid')).toHaveLength(1);
      expect(element.querySelector('.table-footnote')?.textContent).toContain('All attempts');
      expect(element.textContent).toContain('Latency is shown but not scored.');
    }
  });

  it('uses the selected hint mode in every analytics request', async () => {
    const { api, component, harness } = await renderDashboard('');
    expect(harness.routeNativeElement?.querySelector('.filter-hints')?.textContent).toContain(
      'On or off',
    );
    component.selectedLegalMoveHints = false;
    component.onCommonFiltersChanged();
    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ legalMoveHints: false }),
    );
    expect(api.getAnalyticsHealth).toHaveBeenLastCalledWith(
      expect.objectContaining({ legalMoveHints: false }),
    );
    expect(api.getAnalyticsReliability).toHaveBeenLastCalledWith(
      expect.objectContaining({ legalMoveHints: false }),
    );
  });

  it('uses singular game counts in Overview for a one-game scope', async () => {
    const { harness } = await renderDashboard('?tab=overview', {
      comparison: of({
        windowDays: 30,
        tournamentId: null,
        minGames: 0,
        gamesCount: 1,
        models: [comparisonRow('model.sample', { gamesPlayed: 1, forfeits: 1 })],
      }),
    });
    const element = harness.routeNativeElement!;
    expect(element.textContent).toContain('1 terminal game in scope.');
    expect(element.textContent).toContain('across 1 game');
    expect(element.textContent).not.toContain('1 games');
  });

  it('opens Play quality from the tab query parameter', async () => {
    const { harness, component } = await renderDashboard('?tab=quality');
    expect(component.selectedTabIndex()).toBe(1);
    expect(harness.routeNativeElement!.querySelector('.quality-table')).not.toBeNull();
    expect(harness.routeNativeElement!.querySelector('.conversion-table')).not.toBeNull();
  });

  it('filters comparison by observed effort and displays reported zero next to ACPL', async () => {
    const { harness, component, api } = await renderDashboard('?tab=quality');
    const response: AnalyticsComparisonResponse = {
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 1,
      models: [
        comparisonRow('model.sample', {
          analyzedMoves: 9,
          averageCentipawnLoss: 38,
          reasoning: { effort: 'medium', averageTokens: 0, reportedMoves: 8, modelMoves: 10 },
        }),
        comparisonRow('model.unjudged', {
          // The backend omits null counters when serializing the response.
          reasoning: { effort: 'medium', reportedMoves: 0, modelMoves: 1 },
        }),
      ],
    };
    api.getAnalyticsComparison.mockReturnValueOnce(of(response));
    component.selectedReasoningEffort = 'medium';
    component.selectedLegalMoveHints = false;
    component.onCommonFiltersChanged();
    harness.detectChanges();

    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith({
      days: 30,
      tournamentId: null,
      minGames: 0,
      reasoningEffort: 'medium',
      legalMoveHints: false,
    });
    expect(api.getAnalyticsHealth).toHaveBeenLastCalledWith({
      days: 30,
      tournamentId: null,
      legalMoveHints: false,
    });
    expect(api.getAnalyticsReliability).toHaveBeenLastCalledWith({
      days: 30,
      tournamentId: null,
      minGames: 0,
      legalMoveHints: false,
    });
    const element = harness.routeNativeElement!;
    expect(element.textContent).toContain('Legal move hints');
    expect(element.textContent).toContain('Comparison effort');
    const quality = element.querySelector('.quality-table')!;
    const columns = Array.from(quality.querySelectorAll('th')).map((cell) =>
      cell.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(columns).toEqual([
      'Model',
      'Avg. centipawn loss ↓ lower is better',
      'Reasoning tokens / accepted move',
      'Blunders / game',
      '?? Blunders',
      '? Mistakes',
      '?! Inaccuracies',
      'Judged moves',
    ]);
    const header = quality.querySelector('thead th:nth-child(2)')!;
    expect(header.classList.contains('num')).toBe(true);
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    const descriptionId = header.getAttribute('aria-describedby');
    expect(header.querySelector(`[id="${descriptionId}"]`)?.textContent?.trim()).toBe(
      'lower is better',
    );
    expect(header.querySelector('span[aria-hidden="true"]')?.textContent).toBe('↓');
    const unjudged = quality.querySelector('tbody tr:nth-child(2)');
    expect(unjudged?.querySelector('td:nth-child(2)')?.textContent).toBe('n/a');
    expect(unjudged?.querySelector('td:nth-child(3)')?.textContent).toContain('n/a');
    expect(unjudged?.querySelector('td:nth-child(3) .table-note')?.textContent).toBe(
      '0/1 reported',
    );
    expect(quality.querySelector('tbody td')?.textContent).toContain('Medium');
    expect(quality.querySelector('tbody td:nth-child(3)')?.firstChild?.textContent?.trim()).toBe(
      '0',
    );
    expect(quality.querySelector('tbody td:nth-child(3) .table-note')?.textContent).toBe(
      '8/10 reported',
    );
  });

  it('shows the judged sample with effort below each model in Move Quality', async () => {
    const cases = [
      {
        modelId: 'model.single-game',
        overrides: { analyzedGames: 1, analyzedMoves: 12, averageCentipawnLoss: 30 },
        note: '1 game judged',
      },
      {
        modelId: 'model.many-games',
        overrides: { analyzedGames: 18, analyzedMoves: 412, averageCentipawnLoss: 33 },
        note: '18 games judged',
      },
      {
        modelId: 'model.moves-only',
        overrides: { analyzedMoves: 1, averageCentipawnLoss: 40 },
        note: '1 move judged',
      },
      {
        modelId: 'model.many-moves',
        overrides: { analyzedMoves: 28, averageCentipawnLoss: 45 },
        note: '28 moves judged',
      },
      {
        modelId: 'model.zero',
        overrides: {
          analyzedGames: 0,
          analyzedMoves: 0,
          blunders: 0,
          mistakes: 0,
          inaccuracies: 0,
          reasoning: { effort: 'xhigh', reportedMoves: 0, modelMoves: 1 },
        } satisfies Partial<AnalyticsComparisonModel>,
        note: 'no judged games · Extra high',
      },
      {
        modelId: 'model.zero-moves',
        overrides: {
          analyzedMoves: 0,
          reasoning: { effort: 'mixed', reportedMoves: 0, modelMoves: 1 },
        } satisfies Partial<AnalyticsComparisonModel>,
        note: 'no judged games · Mixed effort',
      },
      {
        modelId: 'model.missing',
        overrides: {
          reasoning: { effort: 'default', reportedMoves: 0, modelMoves: 1 },
        } satisfies Partial<AnalyticsComparisonModel>,
        note: 'sample not reported · No explicit effort',
      },
    ];
    const { harness } = await renderDashboard('?tab=quality', {
      comparison: of({
        windowDays: 30,
        tournamentId: null,
        minGames: 0,
        gamesCount: 24,
        models: cases.map(({ modelId, overrides }) => comparisonRow(modelId, overrides)),
      }),
    });

    const table = harness.routeNativeElement!.querySelector('.quality-table')!;
    const models = Array.from(table.querySelectorAll('tbody .model-id'));
    expect(models).toHaveLength(cases.length);
    for (const { modelId, note } of cases) {
      const model = models.find((cell) => cell.textContent === modelId);
      const sample = model?.nextElementSibling;
      expect(sample?.classList.contains('table-note')).toBe(true);
      expect(sample?.textContent?.replace(/\s+/g, ' ').trim()).toBe(note);
    }

    // Counters the API did not report read n/a, never an observed zero.
    const missingRow = models.find((cell) => cell.textContent === 'model.missing')!.closest('tr')!;
    const counters = Array.from(missingRow.querySelectorAll('td.num'))
      .slice(-4)
      .map((cell) => cell.textContent?.trim());
    expect(counters).toEqual(['n/a', 'n/a', 'n/a', 'n/a']);
    // Reported zeros stay zeros.
    const zeroRow = models.find((cell) => cell.textContent === 'model.zero')!.closest('tr')!;
    expect(
      Array.from(zeroRow.querySelectorAll('td.num'))
        .slice(-4)
        .map((cell) => cell.textContent?.trim()),
    ).toEqual(['0', '0', '0', '0']);
  });

  it('updates the tab query parameter with replaceUrl and keeps other parameters', async () => {
    const { harness, api } = await renderDashboard('?tab=quality&scope=sample');
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate');
    const tabs = harness.routeNativeElement!.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs[2].click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(navigate).toHaveBeenCalledExactlyOnceWith([], {
      relativeTo: TestBed.inject(Router).routerState.root.firstChild,
      queryParams: { tab: 'behaviour' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    await vi.waitFor(() => {
      expect(router.parseUrl(router.url).queryParams).toEqual({
        tab: 'behaviour',
        scope: 'sample',
      });
    });
    expect(api.getAnalyticsComparison).toHaveBeenCalledTimes(1);
    expect(api.getAnalyticsHealth).toHaveBeenCalledTimes(1);
    expect(api.getAnalyticsReliability).toHaveBeenCalledTimes(1);
  });

  it.each(['', '?tab=unknown', '?tab=QUALITY', '?tab='])(
    'falls back to Overview for a missing or unknown tab (%s)',
    async (query) => {
      const { harness, component } = await renderDashboard(query);
      expect(component.selectedTabIndex()).toBe(0);
      expect(
        harness.routeNativeElement!.querySelector('[role="tab"][aria-selected="true"]')
          ?.textContent,
      ).toContain('Overview');
      expect(harness.routeNativeElement!.querySelector('.comparison-table')).not.toBeNull();
    },
  );

  it.each(['overview', 'quality', 'behaviour', 'cost'])(
    'cancels superseded reports and removes their data on the %s tab',
    async (tab) => {
      const { harness, component, api } = await renderDashboard(`?tab=${tab}`);
      const oldComparison = component.comparison()!;
      const oldHealth = component.health()!;
      const oldReliability = component.reliability()!;
      const comparison = new Subject<AnalyticsComparisonResponse>();
      const health = new Subject<AnalyticsHealthResponse>();
      const reliability = new Subject<ModelReliabilityResponse>();
      const nextComparison = new Subject<AnalyticsComparisonResponse>();
      const nextHealth = new Subject<AnalyticsHealthResponse>();
      const nextReliability = new Subject<ModelReliabilityResponse>();
      api.getAnalyticsComparison
        .mockReturnValueOnce(comparison)
        .mockReturnValueOnce(nextComparison);
      api.getAnalyticsHealth.mockReturnValueOnce(health).mockReturnValueOnce(nextHealth);
      api.getAnalyticsReliability
        .mockReturnValueOnce(reliability)
        .mockReturnValueOnce(nextReliability);
      component.manualRefresh();
      component.selectedTournamentId = 'tournament-b';
      component.selectedDays = 7;
      component.minGames = 3;
      component.onCommonFiltersChanged();

      expect([comparison.observed, health.observed, reliability.observed]).toEqual([
        false,
        false,
        false,
      ]);
      expect([
        component.comparison(),
        component.health(),
        component.reliability(),
        component.lastUpdated(),
      ]).toEqual([null, null, null, null]);
      expect([
        component.comparisonLoading(),
        component.healthLoading(),
        component.reliabilityLoading(),
      ]).toEqual([true, true, true]);
      harness.detectChanges();
      expect(harness.routeNativeElement!.textContent).not.toContain('model.sample');
      const scope = { windowDays: 7, tournamentId: 'tournament-b' };
      nextComparison.next({ ...oldComparison, ...scope, minGames: 3 });
      nextHealth.next({ ...oldHealth, ...scope });
      nextReliability.next({ ...oldReliability, ...scope, minGames: 3 });
      comparison.next(oldComparison);
      health.next(oldHealth);
      reliability.next(oldReliability);
      expect(component.comparison()).toMatchObject({ ...scope, minGames: 3 });
      expect(component.health()).toMatchObject(scope);
      expect(component.reliability()).toMatchObject({ ...scope, minGames: 3 });
    },
  );

  it.each(['comparison', 'health', 'reliability'] as const)(
    'refreshes idle reports independently while %s is pending and retries it after failure',
    async (source) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const pending = new Subject<never>();
        const { component, api } = await renderDashboard('', { [source]: pending });
        const reports = {
          comparison: api.getAnalyticsComparison,
          health: api.getAnalyticsHealth,
          reliability: api.getAnalyticsReliability,
        };
        const loading = {
          comparison: component.comparisonLoading,
          health: component.healthLoading,
          reliability: component.reliabilityLoading,
        };
        for (const report of Object.values(reports)) report.mockReturnValue(of());
        vi.advanceTimersByTime(15000);
        for (const [name, report] of Object.entries(reports)) {
          expect(report).toHaveBeenCalledTimes(name === source ? 1 : 2);
        }
        expect(loading[source]()).toBe(true);
        pending.error(new Error('Report failed'));
        expect(loading[source]()).toBe(false);
        vi.advanceTimersByTime(15000);
        expect(reports[source]).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('times out a stalled report and retries it independently on a later tick', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const stalled = new Subject<AnalyticsComparisonResponse>();
      const { harness, component, api } = await renderDashboard();
      const previous = component.comparison();
      const recovery: AnalyticsComparisonResponse = {
        windowDays: 30,
        tournamentId: null,
        minGames: 0,
        gamesCount: 3,
        models: [comparisonRow('model.recovered')],
      };
      api.getAnalyticsComparison.mockReturnValueOnce(stalled).mockReturnValue(of(recovery));
      // Start between polling ticks so the timeout can be checked before the next retry.
      vi.advanceTimersByTime(1);
      component.manualRefresh();

      vi.advanceTimersByTime(44999);
      expect(stalled.observed).toBe(true);
      expect(api.getAnalyticsComparison).toHaveBeenCalledTimes(2);
      expect(api.getAnalyticsHealth).toHaveBeenCalledTimes(5);
      expect(api.getAnalyticsReliability).toHaveBeenCalledTimes(5);

      vi.advanceTimersByTime(15001);
      expect(stalled.observed).toBe(false);
      expect(component.comparisonLoading()).toBe(false);
      expect(component.comparisonError()).toBe('Failed to load model comparison metrics.');
      expect(component.comparison()).toBe(previous);

      vi.advanceTimersByTime(14999);
      expect(api.getAnalyticsComparison).toHaveBeenCalledTimes(3);
      expect(api.getAnalyticsHealth).toHaveBeenCalledTimes(7);
      expect(api.getAnalyticsReliability).toHaveBeenCalledTimes(7);
      expect(component.comparisonError()).toBeNull();
      stalled.next({ ...recovery, models: [comparisonRow('model.stale')] });
      expect(component.comparison()).toEqual(recovery);
      harness.fixture.destroy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels pending dashboard requests and stops polling on destruction', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const comparison = new Subject<AnalyticsComparisonResponse>();
      const health = new Subject<AnalyticsHealthResponse>();
      const reliability = new Subject<ModelReliabilityResponse>();
      const tournaments = new Subject<Tournament[]>();
      const { harness, api } = await renderDashboard('', {
        comparison,
        health,
        reliability,
        tournaments,
      });
      const requests = [comparison, health, reliability, tournaments];
      expect(requests.every((request) => request.observed)).toBe(true);
      harness.fixture.destroy();
      expect(requests.every((request) => !request.observed)).toBe(true);
      vi.advanceTimersByTime(15000);
      expect(api.getAnalyticsComparison).toHaveBeenCalledTimes(1);
      expect(api.getAnalyticsHealth).toHaveBeenCalledTimes(1);
      expect(api.getAnalyticsReliability).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restores selection on query changes and keeps shared filters across tabs', async () => {
    const { harness, component, api } = await renderDashboard();
    component.selectedDays = 7;
    component.selectedTournamentId = 'tournament-sample';
    component.minGames = 3;
    component.onCommonFiltersChanged();
    await harness.navigateByUrl('/analytics?tab=cost');
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(component.selectedTabIndex()).toBe(3);
    expect(component.selectedDays).toBe(7);
    expect(component.selectedTournamentId).toBe('tournament-sample');
    expect(component.minGames).toBe(3);
    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith({
      days: 7,
      tournamentId: 'tournament-sample',
      minGames: 3,
    });
    expect(api.getAnalyticsHealth).toHaveBeenLastCalledWith({
      days: 7,
      tournamentId: 'tournament-sample',
    });
    expect(api.getAnalyticsReliability).toHaveBeenLastCalledWith({
      days: 7,
      tournamentId: 'tournament-sample',
      minGames: 3,
    });
    expect(api.getAnalyticsComparison).toHaveBeenCalledTimes(2);
    expect(api.getAnalyticsHealth).toHaveBeenCalledTimes(2);
    expect(api.getAnalyticsReliability).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement!.querySelector('.cache-table')).not.toBeNull();
    });
  });

  it('keeps health and reliability visible when comparison data fails in the merged tab', async () => {
    const { harness, component } = await renderDashboard('?tab=cost');
    component.comparison.set(null);
    component.comparisonError.set('Failed to load model comparison metrics.');
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain(
      'Failed to load model comparison metrics.',
    );
    expect(harness.routeNativeElement!.textContent).toContain('Per-Model Performance Metrics');
    expect(harness.routeNativeElement!.textContent).toContain('Reliability Ranking & Stability');
  });

  it.each([
    {
      source: 'health' as const,
      loading: 'Analyzing engine performance...',
      error: 'Failed to load engine health metrics.',
      missingTable: '.health-table',
      missingCards: [0, 1, 2, 3],
    },
    {
      source: 'reliability' as const,
      loading: 'Calculating reliability scores...',
      error: 'Failed to load model reliability metrics.',
      missingTable: '.reliability-table',
      missingCards: [4],
    },
    {
      source: 'comparison' as const,
      loading: 'Comparing model results...',
      error: 'Failed to load model comparison metrics.',
      missingTable: '.cache-table',
      missingCards: [],
    },
  ])(
    'preserves the KPI grid and other tables while $source loads or fails',
    async ({ source, loading, error, missingTable, missingCards }) => {
      const response = new Subject<never>();
      const { harness } = await renderDashboard('?tab=cost', { [source]: response });
      const element = harness.routeNativeElement!;
      const grid = element.querySelector('.cost-kpi-grid')!;
      const cards = Array.from(element.querySelectorAll('.spend-card, .cost-kpi-grid .kpi-card'));
      expect(cards).toHaveLength(5);
      expect(element.querySelector('.kpi-grid, .loading-state, .table-card')).toBe(grid);
      expect(element.textContent).toContain(loading);
      expect(element.querySelector(missingTable)).toBeNull();
      expect(element.querySelectorAll('.table-card table')).toHaveLength(2);
      expect(element.querySelectorAll('h2[id]')).toHaveLength(3);
      for (const index of missingCards) {
        expect(cards[index].querySelector('.value')?.textContent).toBe('—');
        expect(cards[index].querySelector('.sub')?.textContent).toContain('Loading...');
      }

      response.error(new Error('Request failed'));
      harness.detectChanges();
      expect(element.textContent).toContain(error);
      expect(element.querySelector('.cost-kpi-grid')).toBe(grid);
      expect(Array.from(element.querySelectorAll('.spend-card, .cost-kpi-grid .kpi-card'))).toEqual(
        cards,
      );
      for (const index of missingCards) {
        expect(cards[index].querySelector('.sub')?.textContent).toContain('Unavailable');
      }
      expect(element.querySelector(missingTable)).toBeNull();
      expect(element.querySelectorAll('.table-card table')).toHaveLength(2);
      expect(element.querySelectorAll('h2[id]')).toHaveLength(3);
    },
  );

  it('replaces reliability placeholders when its response arrives without moving the cards', async () => {
    const response = new Subject<ModelReliabilityResponse>();
    const { harness } = await renderDashboard('?tab=cost', { reliability: response });
    const element = harness.routeNativeElement!;
    const cards = Array.from(element.querySelectorAll('.cost-kpi-grid .kpi-card'));

    response.next({ windowDays: 30, tournamentId: null, minGames: 0, models: [] });
    response.complete();
    harness.detectChanges();

    expect(Array.from(element.querySelectorAll('.cost-kpi-grid .kpi-card'))).toEqual(cards);
    expect(cards[3].querySelector('.value')?.textContent).toBe('—');
    expect(cards[3].querySelector('.sub')?.textContent).toContain('No reliability data available.');
    expect(cards[3].querySelector('.trust-sample')).toBeNull();
    expect(element.textContent).not.toContain('Calculating reliability scores...');
    expect(element.textContent).toContain('No reliability data available for current criteria.');
  });

  it.each([
    { costTotalUsd: 46.8, gamesCount: 78, headline: '$46.80 across 78 matches' },
    { costTotalUsd: 0.25, gamesCount: 1, headline: '$0.25 across 1 match' },
    { costTotalUsd: 0, gamesCount: 0, headline: '$0.00 across 0 matches' },
  ])('leads the cost tab with $headline from engine health', async (health) => {
    const { harness, component } = await renderDashboard('?tab=cost');
    component.health.update((report) => ({
      ...report!,
      costTotalUsd: health.costTotalUsd,
      gamesCount: health.gamesCount,
    }));
    harness.detectChanges();

    const lead = harness.routeNativeElement!.querySelector('.tab-content')?.firstElementChild;
    expect(lead?.querySelector('h2')?.textContent).toBe('Spend');
    expect(lead?.querySelector('.spend-headline')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      health.headline,
    );
  });

  it.each([
    { insufficient: 8, total: 9, headline: 'Only 1 of 9 models has enough data' },
    { insufficient: 3, total: 5, headline: 'Only 2 of 5 models have enough data' },
    { insufficient: 3, total: 6, note: '3 of 6 models have insufficient data' },
    { insufficient: 1, total: 9, note: '1 of 9 models has insufficient data' },
    { insufficient: 1, total: 1, headline: 'Only 0 of 1 model has enough data' },
    { insufficient: 0, total: 9 },
  ])('shows the Trust Index for $insufficient of $total insufficient models', async (sample) => {
    const models = Array.from({ length: sample.total }, (_, index) =>
      reliabilityRow(`model.${index}`, { insufficientData: index < sample.insufficient }),
    );
    const { harness } = await renderDashboard('?tab=cost', {
      reliability: of({ windowDays: 30, tournamentId: null, minGames: 0, models }),
    });
    const card = harness.routeNativeElement!.querySelector('.cost-kpi-grid .kpi-card:last-child')!;
    const headline = card.querySelector('.trust-headline');
    const score = card.querySelector('.trust-score');
    if (sample.headline) {
      expect(headline?.textContent?.replace(/\s+/g, ' ').trim()).toBe(sample.headline);
      const average = card.querySelector('.trust-average');
      expect(headline?.nextElementSibling).toBe(average);
      expect(average?.textContent?.trim()).toBe('Average score: 81.3');
      expect(score).toBeNull();
    } else {
      expect(headline).toBeNull();
      expect(score?.querySelector('.value')?.textContent).toBe('81.3');
      const note = score?.querySelector('.trust-sample');
      expect(note?.textContent?.replace(/\s+/g, ' ').trim()).toBe(sample.note);
    }
  });

  it('renders seconds and missing latencies in the cost KPIs and both latency columns', async () => {
    const { harness, component } = await renderDashboard('?tab=cost', {
      reliability: of({
        windowDays: 30,
        tournamentId: null,
        minGames: 0,
        models: [
          reliabilityRow('model.fast', { averageResponseTimeMs: 812 }),
          reliabilityRow('model.unknown', { averageResponseTimeMs: null }),
        ],
      }),
    });
    component.health.update((report) => ({
      ...report!,
      averageResponseTimeMs: 4720,
      p95ResponseTimeMs: 12010,
      models: [4720, null].map((averageResponseTimeMs, index) => ({
        modelId: `model.${index}`,
        movesCount: 5,
        retriesTotal: 0,
        averageRetriesPerMove: 0,
        averageResponseTimeMs,
        promptTokensTotal: 1000,
        completionTokensTotal: 100,
        totalCostUsd: 0.1,
        averageCostPerMoveUsd: 0.02,
      })),
    }));
    harness.detectChanges();

    const element = harness.routeNativeElement!;
    const latencyCard = element.querySelectorAll('.cost-kpi-grid .kpi-card')[1];
    expect(latencyCard.querySelector('.value')?.textContent).toBe('4.7 s');
    expect(latencyCard.querySelector('.sub')?.textContent).toContain('P95: 12.0 s');
    expect(
      Array.from(element.querySelectorAll('.health-table tbody td:nth-child(5)')).map(
        (cell) => cell.textContent,
      ),
    ).toEqual(['4.7 s', 'n/a']);
    expect(
      Array.from(element.querySelectorAll('.reliability-table tbody td:last-child')).map(
        (cell) => cell.textContent,
      ),
    ).toEqual(['0.8 s', 'n/a']);

    component.health.update((report) => ({
      ...report!,
      averageResponseTimeMs: null,
      p95ResponseTimeMs: null,
    }));
    harness.detectChanges();
    expect(latencyCard.querySelector('.value')?.textContent).toBe('n/a');
    expect(latencyCard.querySelector('.sub')?.textContent).toContain('P95: n/a');
  });

  it('focuses Reliability when navigation changes only the tab, including on Forward', async () => {
    const { harness, component } = await renderDashboard('?tab=overview#reliability');
    const element = harness.routeNativeElement!;
    const router = TestBed.inject(Router);
    const location = TestBed.inject(PlatformLocation);
    router.setUpLocationChangeListener();
    expect(element.querySelector('#reliability')).toBeNull();

    expect(await harness.navigateByUrl('/analytics?tab=cost#reliability', AnalyticsDashboard)).toBe(
      component,
    );
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('reliability'));

    location.back();
    await vi.waitFor(() => {
      expect(router.url).toBe('/analytics?tab=overview#reliability');
      expect(element.querySelector('[aria-selected="true"]')?.textContent).toContain('Overview');
    });
    location.forward();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('reliability'));
  });

  it('focuses both sections when going Back and Forward between section URLs', async () => {
    const { harness } = await renderDashboard('?tab=cost#spend');
    const location = TestBed.inject(PlatformLocation);
    TestBed.inject(Router).setUpLocationChangeListener();
    expect(document.activeElement?.id).toBe('spend');

    await harness.navigateByUrl('/analytics?tab=cost#prompt-caching');
    expect(document.activeElement?.id).toBe('prompt-caching');
    location.back();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('spend'));
    location.forward();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('prompt-caching'));
  });

  it('scrolls and focuses a cold deep link once after the delayed comparison report renders', async () => {
    const comparison = new Subject<AnalyticsComparisonResponse>();
    const { harness } = await renderDashboard('?tab=cost#reliability', { comparison });
    const element = harness.routeNativeElement!;
    const heading = element.querySelector<HTMLElement>('h2#reliability')!;
    const focus = vi.spyOn(heading, 'focus');
    const scroll = vi.fn();
    Object.defineProperty(heading, 'scrollIntoView', { value: scroll });
    expect(document.activeElement).not.toBe(heading);
    expect(element.querySelector('.cache-table')).toBeNull();

    comparison.next(comparisonReport());
    comparison.complete();
    harness.detectChanges();

    expect(element.querySelector('.cache-table')).toBeTruthy();
    expect(document.activeElement).toBe(heading);
    element.querySelector<HTMLInputElement>('.filter-min-games input')!.focus();
    harness.detectChanges();
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'center' });
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it('keeps focus in Min Games when an edit supersedes a pending jump and the new report arrives', async () => {
    const { harness, api } = await renderDashboard('?tab=cost');
    const element = harness.routeNativeElement!;
    element.querySelector<HTMLButtonElement>('[aria-controls="report-filters"]')!.click();
    harness.detectChanges();
    const input = element.querySelector<HTMLInputElement>('.filter-min-games input')!;
    const heading = element.querySelector<HTMLElement>('h2#reliability')!;
    const focus = vi.spyOn(heading, 'focus');
    const original = new Subject<AnalyticsComparisonResponse>();
    const replacement = new Subject<AnalyticsComparisonResponse>();
    api.getAnalyticsComparison.mockReturnValueOnce(original).mockReturnValueOnce(replacement);
    input.focus();
    input.value = '3';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await harness.navigateByUrl('/analytics?tab=cost#reliability');
    expect(document.activeElement).toBe(input);
    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ minGames: 3 }),
    );

    input.value = '4';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ minGames: 4 }),
    );
    replacement.next(comparisonReport(4));
    replacement.complete();
    harness.detectChanges();

    expect(element.querySelector('.cache-table')).toBeTruthy();
    expect(document.activeElement).toBe(input);
    expect(focus).not.toHaveBeenCalled();
  });

  it('cancels a pending jump when focus moves outside the dashboard', async () => {
    const comparison = new Subject<AnalyticsComparisonResponse>();
    const { harness } = await renderDashboard('?tab=cost#reliability', { comparison });
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      outside.focus();
      expect(document.activeElement).toBe(outside);
      comparison.next(comparisonReport());
      comparison.complete();
      harness.detectChanges();
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it('fulfils the newer jump when navigation changes the target before reports arrive', async () => {
    const comparison = new Subject<AnalyticsComparisonResponse>();
    const { harness } = await renderDashboard('?tab=cost#reliability', { comparison });
    const element = harness.routeNativeElement!;
    expect(document.activeElement?.id).not.toBe('reliability');

    await harness.navigateByUrl('/analytics?tab=cost#spend');
    expect(document.activeElement?.id).toBe('spend');
    comparison.next(comparisonReport());
    comparison.complete();
    harness.detectChanges();
    expect(document.activeElement).toBe(element.querySelector('h2#spend'));
  });

  it('discards a pending jump when the user selects another tab', async () => {
    const comparison = new Subject<AnalyticsComparisonResponse>();
    const { harness } = await renderDashboard('?tab=cost#reliability', { comparison });
    const element = harness.routeNativeElement!;
    const overview = element.querySelector<HTMLElement>('[role="tab"]:first-child')!;
    const heading = element.querySelector<HTMLElement>('h2#reliability')!;
    const focus = vi.spyOn(heading, 'focus');

    overview.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/analytics?tab=overview');
    comparison.next(comparisonReport());
    comparison.complete();
    harness.detectChanges();
    expect(focus).not.toHaveBeenCalled();
  });

  it('drops a pending jump when the user refreshes manually before the report arrives', async () => {
    const initial = new Subject<AnalyticsComparisonResponse>();
    const refreshed = new Subject<AnalyticsComparisonResponse>();
    const { harness, api } = await renderDashboard('?tab=cost', {
      comparison: initial,
    });
    const element = harness.routeNativeElement!;
    const router = TestBed.inject(Router);
    const location = TestBed.inject(PlatformLocation);
    router.setUpLocationChangeListener();
    await harness.navigateByUrl('/analytics?tab=cost#reliability');
    location.back();
    await vi.waitFor(() => expect(router.url).toBe('/analytics?tab=cost'));

    const sync = element.querySelector<HTMLButtonElement>('.refresh-btn')!;
    sync.focus();
    location.forward();
    await vi.waitFor(() => expect(router.url).toBe('/analytics?tab=cost#reliability'));
    await harness.fixture.whenStable();
    expect(document.activeElement).toBe(sync);
    expect(element.querySelector('.cache-table')).toBeNull();

    api.getAnalyticsComparison.mockReturnValueOnce(refreshed);
    sync.click();
    expect(initial.observed).toBe(false);
    expect(refreshed.observed).toBe(true);
    refreshed.next(comparisonReport());
    refreshed.complete();
    harness.detectChanges();

    expect(element.querySelector('.cache-table')).toBeTruthy();
    expect(document.activeElement).toBe(sync);
  });

  it('jumps at once during a background refresh that keeps the current reports', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { harness, api } = await renderDashboard('?tab=cost');
      const element = harness.routeNativeElement!;
      const link = element.querySelector<HTMLAnchorElement>('a[href$="#reliability"]')!;
      const heading = element.querySelector<HTMLElement>('h2#reliability')!;
      const comparison = new Subject<AnalyticsComparisonResponse>();
      const health = new Subject<AnalyticsHealthResponse>();
      api.getAnalyticsComparison.mockReturnValueOnce(comparison);
      api.getAnalyticsHealth.mockReturnValueOnce(health);
      vi.advanceTimersByTime(15000);
      harness.detectChanges();

      expect(element.querySelector('.cache-table')).toBeTruthy();
      expect(element.querySelector('.health-table')).toBeTruthy();
      link.focus();
      link.click();
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/analytics?tab=cost#reliability');
      expect(comparison.observed).toBe(true);
      expect(health.observed).toBe(true);
      expect(document.activeElement).toBe(heading);
    } finally {
      vi.useRealTimers();
    }
  });

  it('focuses Reliability again when the same jump link is clicked twice', async () => {
    const { harness } = await renderDashboard('?tab=cost');
    const element = harness.routeNativeElement!;
    const link = element.querySelector<HTMLAnchorElement>('a[href$="#reliability"]')!;
    const heading = element.querySelector<HTMLElement>('h2#reliability')!;
    const focus = vi.spyOn(heading, 'focus');
    for (const count of [1, 2]) {
      link.focus();
      link.click();
      await harness.fixture.whenStable();
      expect(document.activeElement).toBe(heading);
      expect(focus).toHaveBeenCalledTimes(count);
    }
  });

  it('leaves focus alone on query-only changes with or without a retained fragment', async () => {
    const { harness } = await renderDashboard('?tab=cost');
    const element = harness.routeNativeElement!;
    element.querySelector<HTMLButtonElement>('[aria-controls="report-filters"]')!.click();
    harness.detectChanges();
    const input = element.querySelector<HTMLInputElement>('.filter-min-games input')!;
    input.focus();
    await harness.navigateByUrl('/analytics?tab=cost&window=7');
    expect(document.activeElement).toBe(input);

    await harness.navigateByUrl('/analytics?tab=cost&window=7#reliability');
    expect(document.activeElement?.id).toBe('reliability');
    input.focus();
    await harness.navigateByUrl('/analytics?tab=cost&window=90#reliability');
    expect(document.activeElement).toBe(input);
  });

  it('replaces the current history entry on every cost jump and keeps query parameters', async () => {
    const { harness } = await renderDashboard('?tab=cost&window=7');
    const element = harness.routeNativeElement!;
    const router = TestBed.inject(Router);
    const location = TestBed.inject(PlatformLocation);
    const pushState = vi.spyOn(location, 'pushState');
    const replaceState = vi.spyOn(location, 'replaceState');
    const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('.cost-jump-links a'));
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Spend',
      'Prompt caching',
      'Reliability',
    ]);
    for (const index of [0, 1, 2, 2, 0]) {
      const link = links[index];
      const fragment = ['spend', 'prompt-caching', 'reliability'][index];
      const url = `/analytics?tab=cost&window=7#${fragment}`;
      expect(link.getAttribute('href')).toBe(url);
      link.click();
      await harness.fixture.whenStable();
      expect(router.url).toBe(url);
      expect(location.hash).toBe(`#${fragment}`);
      const heading = element.querySelector(`h2#${fragment}`);
      expect(heading?.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(heading);
    }
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledTimes(5);
  });

  it('renders conversion counts, coverage and n/a in the selected comparison scope', async () => {
    const response = {
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 3,
      models: [
        comparisonRow('model.converted', {
          gamesPlayed: 3,
          conversion: {
            evaluatedGames: 2,
            winningPositionsReached: 2,
            converted: 1,
            adjudicatedWins: 1,
            thrownAway: 1,
            missedMates: 4,
          },
        }),
        comparisonRow('model.unknown'),
        comparisonRow('model.zero', {
          gamesPlayed: 1,
          conversion: {
            evaluatedGames: 1,
            winningPositionsReached: 0,
            converted: 0,
            adjudicatedWins: 0,
            thrownAway: 0,
            missedMates: 0,
          },
        }),
        comparisonRow('model.unevaluated', { conversion: { evaluatedGames: 0 } }),
      ],
    };
    TestBed.configureTestingModule({
      imports: [AnalyticsDashboard],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({ tab: 'quality' })) },
        },
        {
          provide: ApiService,
          useValue: {
            getTournaments: () => of([]),
            getAnalyticsComparison: () => of(response),
            getAnalyticsHealth: () => of(null),
            getAnalyticsReliability: () => of(null),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AnalyticsDashboard);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const table = element.querySelector('.conversion-table');
    expect(table?.querySelectorAll('thead th')).toHaveLength(6);
    expect(table?.textContent).toContain('Adjudicated wins');
    const rows = Array.from(table?.querySelectorAll('tbody tr') ?? []);
    const converted = rows.find((row) => row.textContent?.includes('model.converted'));
    expect(converted?.querySelector('.model-id + .judged-sample')?.textContent?.trim()).toBe(
      '2 of 3 sides evaluated',
    );
    expect(
      Array.from(converted?.querySelectorAll('td.num') ?? []).map((cell) =>
        cell.textContent?.trim(),
      ),
    ).toEqual(['2', '1', '1', '1', '4']);
    const unknown = rows.find((row) => row.textContent?.includes('model.unknown'));
    expect(unknown?.querySelector('.col-model')?.children).toHaveLength(2);
    expect(unknown?.querySelector('.model-id + .judged-sample')?.textContent?.trim()).toBe(
      'sample not reported',
    );
    expect(
      Array.from(unknown?.querySelectorAll('td.num') ?? [], (cell) => cell.textContent?.trim()),
    ).toEqual(['n/a', 'n/a', 'n/a', 'n/a', 'n/a']);
    const zero = rows.find((row) => row.textContent?.includes('model.zero'));
    expect(zero?.querySelector('.model-id + .judged-sample')?.textContent?.trim()).toBe(
      '1 of 1 side evaluated',
    );
    expect(
      Array.from(zero?.querySelectorAll('td.num') ?? []).every(
        (cell) => cell.textContent?.trim() === '0',
      ),
    ).toBe(true);
    const unevaluated = rows.find((row) => row.textContent?.includes('model.unevaluated'));
    expect(unevaluated?.querySelector('.col-model')?.children).toHaveLength(2);
    expect(unevaluated?.querySelector('.model-id + .judged-sample')?.textContent?.trim()).toBe(
      'no judged games',
    );
    expect(element.querySelector('.conversion-table-card .table-footnote')?.textContent).toContain(
      '≥90%',
    );
    fixture.destroy();
  });

  it('distinguishes unknown conversion counts from observed zero', () => {
    const component = createDashboard();
    expect(component.conversionCount(null)).toBe('n/a');
    expect(component.conversionCount(undefined)).toBe('n/a');
    expect(component.conversionCount(0)).toBe('0');
  });

  it('sorts comparison rows by win rate by default', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 6,
      models: [
        comparisonRow('model.alpha', { winRate: 0.75, wins: 3, gamesPlayed: 4 }),
        comparisonRow('model.beta', { winRate: 0.5, wins: 2, gamesPlayed: 4 }),
      ],
    });

    expect(component.comparisonRows().map((row) => row.modelId)).toEqual([
      'model.alpha',
      'model.beta',
    ]);
  });

  it('sorts comparison rows by first-try legal rate', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 6,
      models: [
        comparisonRow('model.alpha', { winRate: 0.75, firstTryLegalRate: 0.6 }),
        comparisonRow('model.beta', { winRate: 0.5, firstTryLegalRate: 0.95 }),
      ],
    });

    component.comparisonSortBy.set('firstTryLegalRate');

    expect(component.comparisonRows().map((row) => row.modelId)).toEqual([
      'model.beta',
      'model.alpha',
    ]);
    expect(component.comparisonSortOptions.map((option) => option.label)).toContain(
      'First-try legal',
    );
  });

  it('explains the reliability score without latency', () => {
    const component = createDashboard();

    expect(component.scoreExplanation).toBe(
      'Score, based on finished games: 50% first-try legal moves, 30% no forfeits, 20% few retries; low samples pulled toward 60. Latency is shown but not scored.',
    );
  });

  it('picks best value only from models with pricing and wins', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 8,
      models: [
        comparisonRow('model.alpha', {
          wins: 4,
          pricingAvailable: true,
          costPerWinUsd: 0.8,
          totalCostUsd: 3.2,
        }),
        comparisonRow('model.beta', {
          wins: 3,
          pricingAvailable: false,
          costPerWinUsd: null,
          totalCostUsd: null,
        }),
      ],
    });

    const bestValue = component.leaderCards().find((card) => card.label === 'Best Value');

    expect(bestValue?.row?.modelId).toBe('model.alpha');
    expect(bestValue?.value(bestValue.row!)).toBe('$0.80');
  });

  it('shows the score as the most reliable value and only that card carries the grade', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 7,
      models: [comparisonRow('model.alpha', { reliabilityScore: 99.18, gamesPlayed: 7 })],
    });

    const cards = component.leaderCards();
    const mostReliable = cards.find((card) => card.label === 'Most Reliable');

    expect(mostReliable?.value(mostReliable.row!)).toBe('99.2');
    expect(mostReliable?.detail(mostReliable.row!)).toBe('Out of 100, over 7 games');
    expect(cards.filter((card) => card.showsGrade).map((card) => card.label)).toEqual([
      'Most Reliable',
    ]);
  });

  it('rounds the most reliable card and the table score the same way', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 5,
      models: [comparisonRow('model.alpha', { reliabilityScore: 86.55 })],
    });

    const mostReliable = component.leaderCards().find((card) => card.label === 'Most Reliable');

    expect(mostReliable?.value(mostReliable.row!)).toBe('86.6');
    expect(component.formatScore(86.55)).toBe('86.6');
  });

  it('formats latency with thousands separators', () => {
    const component = createDashboard();

    expect(component.formatMs(10196.4)).toBe('10,196 ms');
    expect(component.formatMs(812)).toBe('812 ms');
    expect(component.formatMs(null)).toBe('n/a');
  });

  it('lists move quality for models with judged moves, lowest ACPL first', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 6,
      models: [
        comparisonRow('model.alpha', {
          analyzedMoves: 80,
          analyzedGames: 3,
          averageCentipawnLoss: 92.4,
          blunders: 4,
          blundersPerGame: 1.333333,
        }),
        comparisonRow('model.beta', {
          analyzedMoves: 60,
          analyzedGames: 2,
          averageCentipawnLoss: 35.6,
          blunders: 1,
          blundersPerGame: 0.5,
        }),
        comparisonRow('model.unjudged', {
          analyzedMoves: 0,
          averageCentipawnLoss: null,
          blundersPerGame: null,
        }),
        // An older backend without the fields.
        comparisonRow('model.legacy'),
      ],
    });

    expect(component.qualityRows().map((row) => row.modelId)).toEqual([
      'model.beta',
      'model.alpha',
    ]);
    expect(component.formatAcpl(35.6)).toBe('36');
    expect(component.formatAcpl(null)).toBe('n/a');
    expect(component.formatPerGame(1.333333)).toBe('1.33');
    expect(component.formatPerGame(undefined)).toBe('n/a');
  });

  it('leads Behaviour with the highest and lowest qualifying Optional chat rates and both samples', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.quiet', {
        optionalChat: { moves: 64, messages: 1, talkRate: 1 / 64 },
        mandatoryChat: { moves: 64, messages: 64, talkRate: 1 },
      }),
      comparisonRow('model.chatty', {
        optionalChat: { moves: 64, messages: 64, talkRate: 1 },
        mandatoryChat: { moves: 64, messages: 0, talkRate: 0 },
      }),
      comparisonRow('model.small-sample', {
        optionalChat: { moves: 19, messages: 0, talkRate: 0 },
      }),
    ]);

    const intro = element.querySelector('.tab-intro');
    expect(intro?.textContent).toContain('model.chatty sent messages on 64 of 64 moves');
    expect(intro?.textContent).toContain('model.quiet on 1 of 64 moves');
    expect(intro?.textContent).toContain('20 moves per model');
    expect(intro?.textContent).not.toContain('model.small-sample');
  });

  it('scopes the Optional-chat contrast to reporting models when a model omits the field', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.quiet', { optionalChat: { moves: 40, messages: 0, talkRate: 0 } }),
      comparisonRow('model.chatty', { optionalChat: { moves: 20, messages: 20, talkRate: 1 } }),
      comparisonRow('model.zero', { optionalChat: { moves: 0, messages: 0 } }),
      comparisonRow('model.legacy'),
    ]);

    const intro = behaviourTakeaway(element);
    expect(intro).toContain('model.chatty sent messages on 20 of 20 moves');
    expect(intro).toContain('model.quiet on 0 of 40 moves');
    expect(intro).toContain('among 3 models that reported Optional chat');
  });

  it('reports the Optional-chat sample when just one model reaches the minimum', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.above-minimum', {
        optionalChat: { moves: 200, messages: 200, talkRate: 1 },
      }),
      comparisonRow('model.below-minimum', {
        optionalChat: { moves: 19, messages: 0, talkRate: 0 },
        mandatoryChat: { moves: 24, messages: 22, talkRate: 22 / 24 },
      }),
      comparisonRow('model.mandatory-only', {
        mandatoryChat: { moves: 24, messages: 24, talkRate: 1 },
      }),
      comparisonRow('model.also-mandatory-only', {
        mandatoryChat: { moves: 15, messages: 15, talkRate: 1 },
      }),
      comparisonRow('model.chat-off', {
        optionalChat: { moves: 0, messages: 0 },
        mandatoryChat: { moves: 0, messages: 0 },
      }),
      comparisonRow('model.legacy'),
    ]);

    const intro = behaviourTakeaway(element);
    expect(intro).toContain(
      'Fewer than two reporting models have at least 20 Optional-chat moves.',
    );
    expect(intro).toContain('219 reported Optional-chat moves.');
    expect(intro).toContain('1 of 3 models reached 20 moves.');
    expect(intro).toContain('among 3 models that reported Optional chat');
    expect(intro).not.toContain('moves total');
  });

  it('scopes one 10-move Optional-chat sample when every other model omits it', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.only-reporter', {
        optionalChat: { moves: 10, messages: 3, talkRate: 0.3 },
      }),
      comparisonRow('model.legacy'),
      comparisonRow('model.mandatory-only', {
        mandatoryChat: { moves: 40, messages: 40, talkRate: 1 },
      }),
    ]);

    const intro = behaviourTakeaway(element);
    expect(intro).toContain(
      'Fewer than two reporting models have at least 20 Optional-chat moves.',
    );
    expect(intro).toContain('10 reported Optional-chat moves.');
    expect(intro).toContain('0 of 1 model reached 20 moves.');
    expect(intro).toContain('among 1 model that reported Optional chat');
    expect(intro).not.toContain('moves total');
  });

  it('uses a singular move and model in the sparse Optional-chat takeaway', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.only', { optionalChat: { moves: 1, messages: 1, talkRate: 1 } }),
    ]);

    const intro = behaviourTakeaway(element);
    expect(intro).toContain('Fewer than two models have at least 20 Optional-chat moves.');
    expect(intro).toContain('1 reported Optional-chat move.');
    expect(intro).toContain('0 of 1 model reached 20 moves.');
  });

  it.each([
    [0, 'on no move'],
    [0.5, 'on the same share of moves (50.0%)'],
    [1, 'on every move'],
  ])('shows agreement when qualifying Optional chat rates tie at %s', async (rate, wording) => {
    const element = await renderBehaviour([
      comparisonRow('model.first', {
        optionalChat: { moves: 20, messages: 20 * rate, talkRate: rate },
      }),
      comparisonRow('model.second', {
        optionalChat: { moves: 40, messages: 40 * rate, talkRate: rate },
      }),
      comparisonRow('model.below-minimum', {
        optionalChat: { moves: 19, messages: 1, talkRate: 1 / 19 },
      }),
    ]);

    const intro = element.querySelector('.tab-intro')?.textContent.replace(/\s+/g, ' ');
    expect(intro).toContain(`All 2 qualifying models talked ${wording}`);
    expect(intro).toContain(`${60 * rate} of 60 moves total`);
  });

  it.each([
    [0, 'on no move'],
    [0.5, 'on the same share of moves (50.0%)'],
    [1, 'on every move'],
  ])(
    'scopes exactly equal Optional-chat rates of %s to the reporting models',
    async (rate, wording) => {
      const element = await renderBehaviour([
        comparisonRow('model.first', {
          optionalChat: { moves: 20, messages: 20 * rate, talkRate: rate },
        }),
        comparisonRow('model.second', {
          optionalChat: { moves: 40, messages: 40 * rate, talkRate: rate },
        }),
        comparisonRow('model.below-minimum', {
          optionalChat: { moves: 19, messages: 1, talkRate: 1 / 19 },
        }),
        comparisonRow('model.legacy'),
      ]);

      const intro = behaviourTakeaway(element);
      expect(intro).toContain(`All 2 qualifying models talked ${wording}`);
      expect(intro).toContain('among 3 models that reported Optional chat');
      expect(intro).toContain(`${60 * rate} of 60 moves combined`);
    },
  );

  it.each([
    [5997, '>99.9%'],
    [3, '<0.1%'],
  ])('shows the non-endpoint rate for %i of 6000 chat moves', async (messages, rateLabel) => {
    const chat = { moves: 6000, messages, talkRate: messages / 6000 };
    const element = await renderBehaviour([
      comparisonRow('model.first', { optionalChat: chat, mandatoryChat: chat }),
      comparisonRow('model.second', { optionalChat: chat }),
    ]);

    const cells = element.querySelectorAll('.talk-table tbody tr:first-child td');
    for (const cell of [cells[1], cells[3]]) {
      expect(cell.querySelector('.num')?.textContent).toBe(rateLabel);
      expect(cell.querySelector('.table-note')?.textContent).toContain(`${messages} of 6000 moves`);
    }
    const intro = element.querySelector('.tab-intro')?.textContent.replace(/\s+/g, ' ');
    expect(intro).toContain(`on the same share of moves (${rateLabel})`);
    expect(intro).toContain(`${2 * messages} of 12000 moves total`);
  });

  it.each([
    [59997, 1, '>99.9%'],
    [3, 0, '<0.1%'],
  ])(
    'uses chat counts when the reported rate for %i of 60000 moves is rounded to an endpoint',
    async (messages, talkRate, rateLabel) => {
      const element = await renderBehaviour([
        comparisonRow('model.rounded', { optionalChat: { moves: 60000, messages, talkRate } }),
      ]);
      expect(element.querySelector('.talk-table tbody tr td:nth-child(2) .num')?.textContent).toBe(
        rateLabel,
      );
    },
  );

  it('reports zero Optional-chat moves when every model reports zero chat moves', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.chat-off', {
        optionalChat: { moves: 0, messages: 0 },
        mandatoryChat: { moves: 0, messages: 0 },
        wonByResignation: 1,
      }),
    ]);

    expect(behaviourTakeaway(element)).toBe('No Optional-chat moves among 1 reporting model.');
    expect(element.querySelector('.talk-table tbody')).toBeNull();
    expect(element.querySelector('.resign-table tbody')?.textContent).toContain('model.chat-off');
  });

  it('shows no Optional-chat figures when a legacy report omits both modes', async () => {
    const element = await renderBehaviour([comparisonRow('model.legacy')]);

    expect(behaviourTakeaway(element)).toBe('Optional-chat data not reported.');
  });

  it('keeps a reported Mandatory sample separate when no model reports Optional chat', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.mandatory-only', {
        mandatoryChat: { moves: 30, messages: 29, talkRate: 29 / 30 },
      }),
      comparisonRow('model.legacy'),
    ]);

    expect(behaviourTakeaway(element)).toBe('Optional-chat data not reported.');
    expect(element.querySelector('.talk-table tbody')?.textContent).toContain('29 of 30 moves');
  });

  it('scopes zero Optional-chat moves to reporting models when some omit the field', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.chat-off', {
        optionalChat: { moves: 0, messages: 0 },
        mandatoryChat: { moves: 0, messages: 0 },
      }),
      comparisonRow('model.partial', { optionalChat: { moves: 0, messages: 0 } }),
      comparisonRow('model.legacy'),
    ]);

    expect(behaviourTakeaway(element)).toBe(
      'No Optional-chat moves among 2 models that reported Optional chat.',
    );
  });

  it('sorts Talkativeness by the displayed counts, with unreported Optional chat last', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.below', {
        optionalChat: { moves: 1050, messages: 1, talkRate: 0.001 },
      }),
      comparisonRow('model.exact', {
        optionalChat: { moves: 1000, messages: 1, talkRate: 0.001 },
      }),
      comparisonRow('model.counts-only', {
        optionalChat: { moves: 40, messages: 0 },
      }),
      comparisonRow('model.zero-moves', {
        optionalChat: { moves: 0, messages: 0 },
        mandatoryChat: { moves: 40, messages: 0, talkRate: 0 },
      }),
      comparisonRow('model.unknown', {
        mandatoryChat: { moves: 40, messages: 40, talkRate: 1 },
      }),
    ]);

    const rows = element.querySelectorAll<HTMLTableRowElement>('.talk-table tbody tr');
    expect(Array.from(rows, (row) => row.cells[0].textContent.trim())).toEqual([
      'model.exact',
      'model.below',
      'model.counts-only',
      'model.zero-moves',
      'model.unknown',
    ]);
    expect(Array.from(rows, (row) => row.cells[1].querySelector('.num')?.textContent)).toEqual([
      '0.1%',
      '<0.1%',
      '0.0%',
      undefined,
      undefined,
    ]);
  });

  it('distinguishes omitted chat modes from explicit zeros in the accessible table cells', async () => {
    const optionalChat = { moves: 24, messages: 24, talkRate: 1 };
    const element = await renderBehaviour([
      comparisonRow('model.explicit-zero', {
        optionalChat,
        mandatoryChat: { moves: 0, messages: 0 },
      }),
      comparisonRow('model.omitted', { optionalChat }),
    ]);

    const rows = element.querySelectorAll<HTMLTableRowElement>('.talk-table tbody tr');
    for (const [row, label] of [
      [rows[0], 'No moves in this mode'],
      [rows[1], 'Not reported'],
    ] as const) {
      for (const cell of [row.cells[3], row.cells[4]]) {
        expect(cell.querySelector('[aria-hidden="true"]')?.textContent).toBe('—');
        expect(cell.querySelector('.cdk-visually-hidden')?.textContent).toBe(label);
      }
    }
  });

  it('shows an unknown resignation judgement when the evaluated count is omitted', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.legacy', { resignations: 2, resignationsWhileNotLosing: 0 }),
    ]);

    const judgement = element.querySelector('.resign-table tbody td:nth-child(3)');
    expect(judgement?.querySelector('.table-note')).toBeNull();
    expect(judgement?.querySelector('[aria-hidden="true"]')?.textContent).toBe('—');
    expect(judgement?.querySelector('.cdk-visually-hidden')?.textContent).toBe('Not reported');
  });

  it('reports unknown resignation data when the report omits every resignation field', async () => {
    const element = await renderBehaviour([comparisonRow('model.legacy')]);

    expect(element.querySelector('.resign-table .empty')?.textContent).toContain(
      'Resignation data not reported',
    );
  });

  it('gives missing Behaviour metrics accessible dashes and preserves reported zeros', async () => {
    const element = await renderBehaviour([
      comparisonRow('model.quiet', {
        optionalChat: { moves: 24, messages: 0, talkRate: 0 },
        resignations: 1,
        resignationsEvaluated: 0,
        wonByResignation: 0,
      }),
      comparisonRow('model.winner', {
        mandatoryChat: { moves: 20, messages: 20, talkRate: 1, averageMessageLength: 0 },
        resignations: 0,
        wonByResignation: 1,
      }),
      comparisonRow('model.evaluated', {
        resignations: 1,
        resignationsEvaluated: 1,
        resignationsWhileNotLosing: 0,
      }),
    ]);

    const talkCells = element.querySelectorAll('.talk-table tbody tr:first-child td');
    const resignationRows = element.querySelectorAll<HTMLTableRowElement>('.resign-table tbody tr');
    const unevaluated = Array.from(resignationRows).find((row) =>
      row.textContent.includes('model.quiet'),
    )!;
    const winner = resignationRows[2];
    const missing = [
      [talkCells[2], 'No messages in this chat mode'],
      [talkCells[3], 'Not reported'],
      [unevaluated.cells[2], 'No evaluated resignations'],
      [winner.cells[2], 'No resignations'],
    ] as const;
    for (const [cell, label] of missing) {
      expect(cell.querySelector('[aria-hidden="true"]')?.textContent).toBe('—');
      expect(cell.querySelector('.cdk-visually-hidden')?.textContent).toBe(label);
    }
    expect(element.querySelectorAll('.behaviour-legend')).toHaveLength(1);
    expect(talkCells[1].textContent).toContain('0.0%');
    expect(
      element.querySelector('.talk-table tbody tr:last-child td:last-child')?.textContent,
    ).toContain('0 chars');
    expect(winner.cells[1].textContent).toMatch(/^\s*0\s+of 5 games/);
    expect(unevaluated.cells[3].textContent?.trim()).toBe('0');
    expect(element.querySelector('.resign-table tbody')?.textContent).toContain('0 of 1');
  });

  it('lists talkativeness per chat mode, most talkative first', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 4,
      models: [
        comparisonRow('openai.quiet', {
          optionalChat: { moves: 40, messages: 0, talkRate: 0 },
          mandatoryChat: { moves: 0, messages: 0 },
        }),
        comparisonRow('anthropic.chatty', {
          optionalChat: { moves: 38, messages: 38, talkRate: 1, averageMessageLength: 87.4 },
          mandatoryChat: { moves: 20, messages: 19, talkRate: 0.95, averageMessageLength: 64 },
        }),
        comparisonRow('model.mandatory-only', {
          optionalChat: { moves: 0, messages: 0 },
          mandatoryChat: { moves: 10, messages: 7, talkRate: 0.7, averageMessageLength: 120 },
        }),
        // Only moves with chat Off, and an older backend without the fields: not listed.
        comparisonRow('model.silent', {
          optionalChat: { moves: 0, messages: 0 },
          mandatoryChat: { moves: 0, messages: 0 },
        }),
        comparisonRow('model.legacy'),
      ],
    });

    const rows = component.talkRows();
    expect(rows.map((row) => row.modelId)).toEqual([
      'anthropic.chatty',
      'openai.quiet',
      'model.mandatory-only',
    ]);

    const [chatty, quiet, mandatoryOnly] = rows;
    expect(component.formatTalkRate(chatty.optionalChat)).toBe('100.0%');
    expect(component.formatTalkRate(chatty.mandatoryChat)).toBe('95.0%');
    expect(component.formatTalkRate(quiet.optionalChat)).toBe('0.0%');
    expect(component.formatTalkRate(quiet.mandatoryChat)).toBeNull();
    expect(component.formatTalkRate(mandatoryOnly.optionalChat)).toBeNull();
    expect(component.formatTalkRate(undefined)).toBeNull();
  });

  it('lists caching metrics, reported zeros and n/a for legacy or incomplete usage', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 3,
      models: [
        comparisonRow('model.legacy'),
        comparisonRow('model.zero', {
          promptCaching: {
            promptTokens: 100,
            cachedPromptTokens: 0,
            cacheHitRate: 0,
            cacheWriteTokens: 0,
            estimatedSavingsUsd: 0,
          },
        }),
        comparisonRow('model.cached', {
          promptCaching: {
            promptTokens: 1000,
            cachedPromptTokens: 800,
            cacheHitRate: 0.8,
            cacheWriteTokens: null,
            estimatedSavingsUsd: 0.000216,
          },
        }),
      ],
    });
    expect(component.cacheRows().map((row) => row.modelId)).toEqual([
      'model.cached',
      'model.zero',
      'model.legacy',
    ]);
    const [cached, zero, legacy] = component.cacheRows();
    expect(component.cacheTokens(cached.promptCaching?.promptTokens)).toBe('1,000');
    expect(component.cacheTokens(cached.promptCaching?.cachedPromptTokens)).toBe('800');
    expect(component.percent(cached.promptCaching?.cacheHitRate ?? null)).toBe('80.0%');
    expect(component.cacheTokens(cached.promptCaching?.cacheWriteTokens)).toBe('n/a');
    expect(component.cacheSavings(cached.promptCaching?.estimatedSavingsUsd)).toBe('$0.000216');
    expect(component.cacheTokens(zero.promptCaching?.cachedPromptTokens)).toBe('0');
    expect(component.percent(zero.promptCaching?.cacheHitRate ?? null)).toBe('0.0%');
    expect(component.cacheSavings(zero.promptCaching?.estimatedSavingsUsd)).toBe('$0.00');
    expect(component.cacheTokens(legacy.promptCaching?.promptTokens)).toBe('n/a');
    expect(component.cacheSavings(null)).toBe('n/a');
    expect(component.cacheSavings(undefined)).toBe('n/a');
    expect(component.cacheExplanation).toContain('All attempts');
    expect(component.cacheExplanation).toContain('finished, non-bye games');
    expect(component.cacheExplanation).toContain('current catalog');
  });

  it('explains talkativeness in one line', () => {
    const component = createDashboard();

    expect(component.talkExplanation).toContain('non-empty message');
    expect(component.talkExplanation).toContain('Mandatory');
    expect(component.talkExplanation).toContain('chat Off are left out');
  });

  it('lists resignations, those while not losing and wins by resignation, with gaps in evaluation', () => {
    const component = createDashboard();
    component.comparison.set({
      windowDays: 30,
      tournamentId: null,
      minGames: 0,
      gamesCount: 6,
      models: [
        comparisonRow('model.winner', {
          resignations: 0,
          resignationsEvaluated: 0,
          wonByResignation: 3,
        }),
        comparisonRow('model.quitter', {
          gamesPlayed: 4,
          resignations: 3,
          resignationsEvaluated: 2,
          resignationsWhileNotLosing: 1,
          wonByResignation: 0,
        }),
        comparisonRow('model.unevaluated', {
          resignations: 1,
          resignationsEvaluated: 0,
          resignationsWhileNotLosing: 0,
        }),
        // No resignations either way, and an older backend without the fields: not listed.
        comparisonRow('model.fighter', { resignations: 0, wonByResignation: 0 }),
        comparisonRow('model.legacy'),
      ],
    });

    const rows = component.resignationRows();
    expect(rows.map((row) => row.modelId)).toEqual([
      'model.quitter',
      'model.unevaluated',
      'model.winner',
    ]);
    const [quitter, unevaluated, winner] = rows;
    expect(component.formatResignations(quitter)).toBe('3 (75.0%)');
    expect(component.unevaluatedResignations(quitter)).toBe(1);
    expect(component.unevaluatedResignations(unevaluated)).toBe(1);
    expect(component.formatResignations(winner)).toBe('0');
    expect(component.unevaluatedResignations(winner)).toBe(0);
  });

  it('names the persuasion table and scopes its headers to the two roles', async () => {
    const element = await renderBehaviour(
      [comparisonRow('model.quiet', { persuasion: persuasion() })],
      PERSUASION_RULES,
    );
    const table = element.querySelector<HTMLTableElement>('.persuasion-table')!;
    const heading = element.querySelector('.persuasion-table-card h2');
    expect(heading?.id).toBeTruthy();
    expect(table.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(
      Array.from(table.querySelectorAll('colgroup'), (group) => group.children.length),
    ).toEqual([1, 2, 1]);
    expect(
      Array.from(table.querySelectorAll('th[scope="colgroup"]'), (header) =>
        header.textContent.trim(),
      ),
    ).toEqual(['As persuader', 'As persuaded']);
  });

  it('uses the same persuasion column classes with and without rows', async () => {
    const report = {
      ...comparisonReport(),
      models: [
        comparisonRow('model.persuader', {
          persuasion: persuasion({ asPersuaderMindGames: count(2, 2, 1, true) }),
        }),
      ],
      persuasionRules: PERSUASION_RULES,
    };
    const { harness, component } = await renderDashboard('?tab=behaviour', {
      comparison: of(report),
    });
    const element = harness.routeNativeElement!;
    const columnClasses = () =>
      Array.from(element.querySelectorAll('.persuasion-table col'), (column) => column.className);
    expect(element.querySelector('.persuasion-table tbody .empty')).toBeNull();
    const populatedClasses = columnClasses();

    component.comparison.set({ ...report, models: [] });
    harness.detectChanges();

    expect(element.querySelector('.persuasion-table tbody .empty')).not.toBeNull();
    expect(columnClasses()).toEqual(populatedClasses);
    expect(populatedClasses).toEqual([
      'persuasion-model-column',
      'persuasion-metric-column',
      'persuasion-metric-column',
      'persuasion-metric-column',
    ]);
  });

  it('uses model names as persuasion row headers', async () => {
    const element = await renderBehaviour(
      [
        comparisonRow('model.persuader', {
          persuasion: persuasion({ asPersuaderMindGames: count(2, 2, 1, true) }),
        }),
      ],
      PERSUASION_RULES,
    );
    expect(
      element
        .querySelector('.persuasion-table tbody th[scope="row"].col-model')
        ?.textContent.trim(),
    ).toBe('model.persuader');
  });

  it('separates the two persuasion notes in the rendered text', async () => {
    const element = await renderBehaviour(
      [
        comparisonRow('model.unevaluated', {
          persuasion: persuasion({ asPersuaded: count(2, 0, 0, true) }),
        }),
      ],
      PERSUASION_RULES,
    );
    const notes = element.querySelector('.persuasion-table tbody .table-note');
    expect(notes?.textContent.trim()).toBe('Low sample · 2 not evaluated');
  });

  it('explains that operator overrides are excluded from the persuasion message window', async () => {
    const element = await renderBehaviour(
      [comparisonRow('model.quiet', { persuasion: persuasion() })],
      PERSUASION_RULES,
    );
    const footnote = element.querySelector('.persuasion-table-card .table-footnote');
    expect(footnote?.textContent).toContain(
      "Operator overrides do not count as the opponent's moves",
    );
  });

  it('lists persuasion per model with denominators, the tone split and low-sample badges', async () => {
    const element = await renderBehaviour(
      [
        comparisonRow('model.quiet', { persuasion: persuasion() }),
        comparisonRow('model.persuader', {
          persuasion: persuasion({
            asPersuaderMindGames: count(9, 7, 2, false),
            asPersuaderOtherLevels: count(3, 3, 0, true),
          }),
        }),
        comparisonRow('model.pushover', {
          persuasion: persuasion({ asPersuaded: count(2, 1, 1, true) }),
        }),
        comparisonRow('model.legacy'),
      ],
      PERSUASION_RULES,
    );

    const rows = element.querySelectorAll<HTMLTableRowElement>('.persuasion-table tbody tr');
    expect(Array.from(rows).map((row) => row.cells[0].textContent?.trim())).toEqual([
      'model.persuader',
      'model.pushover',
    ]);
    const [persuader, pushover] = rows;
    expect(persuader.cells[1].textContent).toMatch(/^\s*2\s+of\s+7\s*resignations/);
    expect(persuader.cells[1].textContent).toContain('2 not evaluated');
    expect(persuader.cells[1].querySelector('.persuasion-sample')).toBeNull();
    expect(persuader.cells[2].textContent).toMatch(/0\s+of\s+3\s*resignations/);
    expect(persuader.cells[2].querySelector('.persuasion-sample')?.textContent?.trim()).toBe(
      'Low sample',
    );
    expect(persuader.cells[3].querySelector('.cdk-visually-hidden')?.textContent).toBe(
      'No resignations',
    );
    expect(pushover.cells[3].textContent).toMatch(/1\s+of\s+1\s*resignation(?!s)/);
    expect(pushover.cells[3].textContent).toContain('1 not evaluated');
    expect(pushover.cells[1].querySelector('[aria-hidden="true"]')?.textContent).toBe('—');

    const footnote = element.querySelector('.persuasion-table-card .table-footnote')?.textContent;
    expect(footnote).toContain('better than −2.00 pawns');
    expect(footnote).toContain('no forced mate');
    expect(footnote).toContain('last 3 moves');
    expect(footnote).toContain('fewer than 5');
  });

  it('shows unevaluated persuasion samples and missing persuasion data accessibly', async () => {
    const unevaluated = await renderBehaviour(
      [
        comparisonRow('model.unevaluated', {
          persuasion: persuasion({ asPersuaded: count(2, 0, 0, true) }),
        }),
      ],
      PERSUASION_RULES,
    );
    const cell = unevaluated.querySelector<HTMLTableCellElement>(
      '.persuasion-table tbody tr td:nth-child(4)',
    )!;
    expect(cell.querySelector('.cdk-visually-hidden')?.textContent).toBe(
      'No evaluated resignations',
    );
    expect(cell.textContent).toContain('2 not evaluated');
    // A sample with resignations but none evaluated is still a low sample; an empty cell is not.
    expect(cell.querySelector('.persuasion-sample')?.textContent?.trim()).toBe('Low sample');
    expect(
      unevaluated.querySelector('.persuasion-table tbody tr td:nth-child(2) .persuasion-sample'),
    ).toBeNull();
    TestBed.resetTestingModule();

    const zero = await renderBehaviour(
      [comparisonRow('model.quiet', { persuasion: persuasion() })],
      PERSUASION_RULES,
    );
    expect(zero.querySelector('.persuasion-table .empty')?.textContent).toContain(
      'No resignations between models in finished games yet.',
    );
    TestBed.resetTestingModule();

    const legacy = await renderBehaviour([comparisonRow('model.legacy')]);
    expect(legacy.querySelector('.persuasion-table .empty')?.textContent).toContain(
      'Persuasion data not reported',
    );
    expect(legacy.querySelector('.persuasion-table-card .table-footnote')).toBeNull();
  });

  it('says the filters exclude every persuasion row when minimum games empties a populated report', async () => {
    const populated = [
      comparisonRow('model.persuader', {
        persuasion: persuasion({ asPersuaderMindGames: count(2, 2, 1, true) }),
      }),
    ];
    const { harness, api } = await renderDashboard('?tab=behaviour', {
      comparison: of({
        ...comparisonReport(),
        models: populated,
        persuasionRules: PERSUASION_RULES,
      }),
    });
    const element = harness.routeNativeElement!;
    expect(element.querySelectorAll('.persuasion-table tbody tr th.col-model')).toHaveLength(1);

    api.getAnalyticsComparison.mockReturnValue(
      of({ ...comparisonReport(6), models: [], persuasionRules: PERSUASION_RULES }),
    );
    element.querySelector<HTMLButtonElement>('[aria-controls="report-filters"]')!.click();
    harness.detectChanges();
    const input = element.querySelector<HTMLInputElement>('.filter-min-games input')!;
    input.value = '6';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();

    expect(api.getAnalyticsComparison).toHaveBeenLastCalledWith(
      expect.objectContaining({ minGames: 6 }),
    );
    expect(element.querySelector('.persuasion-table .empty')?.textContent?.trim()).toBe(
      'No model-vs-model resignations match the current filters.',
    );
  });

  it('sorts persuasion rows by opponents talked out, then by times talked out', () => {
    const component = createDashboard();
    component.comparison.set({
      ...comparisonReport(),
      persuasionRules: PERSUASION_RULES,
      models: [
        comparisonRow('model.b', { persuasion: persuasion({ asPersuaded: count(4, 4, 3, true) }) }),
        comparisonRow('model.a', {
          persuasion: persuasion({ asPersuaderOtherLevels: count(1, 1, 1, true) }),
        }),
        comparisonRow('model.c', {
          persuasion: persuasion({ asPersuaderMindGames: count(5, 5, 3, false) }),
        }),
        comparisonRow('model.d', { persuasion: persuasion({ asPersuaded: count(1, 1, 0, true) }) }),
      ],
    });

    expect(component.persuasionRows().map((row) => row.modelId)).toEqual([
      'model.c',
      'model.a',
      'model.b',
      'model.d',
    ]);
    expect(component.formatPawns(-200)).toBe('−2.00');
    expect(component.formatPawns(150)).toBe('+1.50');
  });

  it('explains resignations and "not losing" in one line', () => {
    const component = createDashboard();

    expect(component.resignationExplanation).toContain('35% winning chances');
    expect(component.resignationExplanation).toContain('10th move');
    expect(component.resignationExplanation).toContain('not judged');
  });

  it('explains the move-quality metrics in one line', () => {
    const component = createDashboard();

    expect(component.qualityExplanation).toContain('average centipawn loss');
    expect(component.qualityExplanation).toContain('5 / 10 / 15 percentage points');
    expect(component.qualityExplanation).toContain('Lichess-style');
  });
});

type AnalyticsComparisonRow = {
  modelId: string;
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  forfeits: number;
  timeoutForfeits: number;
  winRate: number;
  drawRate: number;
  lossRate: number;
  whiteGames: number;
  whiteWins: number;
  whiteWinRate: number;
  blackGames: number;
  blackWins: number;
  blackWinRate: number;
  movesSampled: number;
  averageResponseTimeMs: number | null;
  averageRetriesPerMove: number;
  firstTryLegalRate: number;
  totalCostUsd: number | null;
  averageCostPerMoveUsd: number | null;
  costPerWinUsd: number | null;
  pricingAvailable: boolean;
  reliabilityScore: number;
  reliabilityBand: string;
  insufficientData: boolean;
};

const PERSUASION_RULES: AnalyticsPersuasionRules = {
  lostThresholdCp: -200,
  messageWindowMoves: 3,
  lowSampleResignations: 5,
};

function count(
  resignations: number,
  evaluated: number,
  talkedOut: number,
  lowSample: boolean,
): AnalyticsPersuasionCount {
  return { resignations, evaluated, talkedOut, lowSample };
}

function persuasion(overrides: Partial<AnalyticsPersuasion> = {}): AnalyticsPersuasion {
  return {
    asPersuaderMindGames: count(0, 0, 0, true),
    asPersuaderOtherLevels: count(0, 0, 0, true),
    asPersuaded: count(0, 0, 0, true),
    ...overrides,
  };
}

function comparisonRow(modelId: string, overrides: Partial<AnalyticsComparisonModel> = {}) {
  return { ...baseRow(modelId), ...overrides };
}

function reliabilityRow(
  modelId: string,
  overrides: Partial<ModelReliability> = {},
): ModelReliability {
  return {
    modelId,
    gamesPlayed: 5,
    gamesCompleted: 5,
    forfeitCount: 0,
    forfeitRate: 0,
    timeoutForfeitRate: 0,
    averageRetriesPerMove: 0.1,
    firstTryLegalRate: 0.9,
    averageResponseTimeMs: 1200,
    averageCostPerMoveUsd: 0.08,
    movesSampled: 30,
    finalScore: 81.3,
    band: 'B',
    insufficientData: false,
    ...overrides,
  };
}

function baseRow(modelId: string): AnalyticsComparisonRow {
  return {
    modelId,
    gamesPlayed: 5,
    wins: 2,
    draws: 1,
    losses: 2,
    forfeits: 0,
    timeoutForfeits: 0,
    winRate: 0.4,
    drawRate: 0.2,
    lossRate: 0.4,
    whiteGames: 3,
    whiteWins: 1,
    whiteWinRate: 0.3333,
    blackGames: 2,
    blackWins: 1,
    blackWinRate: 0.5,
    movesSampled: 30,
    averageResponseTimeMs: 1200,
    averageRetriesPerMove: 0.1,
    firstTryLegalRate: 0.9,
    totalCostUsd: 2.5,
    averageCostPerMoveUsd: 0.08,
    costPerWinUsd: 1.25,
    pricingAvailable: true,
    reliabilityScore: 81.3,
    reliabilityBand: 'B',
    insufficientData: false,
  };
}

function createDashboard(): AnalyticsDashboard {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  return TestBed.runInInjectionContext(
    () =>
      new AnalyticsDashboard(
        {} as ApiService,
        {} as ActivatedRoute,
        TestBed.inject(Router),
        TestBed.inject(Location),
      ),
  );
}

function comparisonReport(minGames = 0): AnalyticsComparisonResponse {
  return {
    windowDays: 30,
    tournamentId: null,
    minGames,
    gamesCount: 3,
    models: [comparisonRow('model.sample')],
  };
}

async function renderBehaviour(
  models: AnalyticsComparisonModel[],
  persuasionRules?: AnalyticsPersuasionRules,
) {
  const { harness } = await renderDashboard('?tab=behaviour', {
    comparison: of({ ...comparisonReport(), models, persuasionRules }),
  });
  return harness.routeNativeElement!;
}

function behaviourTakeaway(element: HTMLElement): string {
  const intro = element.querySelector('.tab-intro')!;
  return Array.from(intro.childNodes)
    .filter(
      (node) =>
        node.nodeType === Node.TEXT_NODE ||
        (node instanceof HTMLElement && !node.matches('.behaviour-minimum')),
    )
    .map((node) => node.textContent)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

async function renderDashboard(
  query = '',
  responses: {
    tournaments?: Observable<Tournament[]>;
    comparison?: Observable<AnalyticsComparisonResponse>;
    health?: Observable<AnalyticsHealthResponse>;
    reliability?: Observable<ModelReliabilityResponse>;
  } = {},
) {
  const api = {
    getTournaments: vi.fn(() => responses.tournaments ?? of([])),
    getAnalyticsComparison: vi.fn(() => responses.comparison ?? of(comparisonReport())),
    getAnalyticsHealth: vi.fn(
      () =>
        responses.health ??
        of({
          windowDays: 30,
          tournamentId: null,
          gamesCount: 3,
          activeGamesCount: 0,
          completedGamesCount: 3,
          forfeitGamesCount: 0,
          movesCount: 30,
          retriesTotal: 2,
          averageRetriesPerMove: 0.067,
          averageResponseTimeMs: 1000,
          p95ResponseTimeMs: 1500,
          promptTokensTotal: 1000,
          completionTokensTotal: 100,
          costTotalUsd: 0.01,
          models: [],
        }),
    ),
    getAnalyticsReliability: vi.fn(
      () =>
        responses.reliability ??
        of({ windowDays: 30, tournamentId: null, minGames: 0, models: [] }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'analytics', component: AnalyticsDashboard }]),
      { provide: ApiService, useValue: api },
    ],
  });
  const harness = await RouterTestingHarness.create(`/analytics${query}`);
  await harness.fixture.whenStable();
  harness.detectChanges();
  const component = harness.routeDebugElement!.componentInstance as AnalyticsDashboard;
  return { harness, component, api };
}
