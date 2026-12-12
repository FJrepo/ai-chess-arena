import { OpenRouterAccess } from '../../services/openrouter-access';
import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
  afterNextRender,
  computed,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { Observable } from 'rxjs';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CurrencyPipe } from '@angular/common';
import { ApiService } from '../../services/api.service';
import { BracketDrawMode, Tournament, Game } from '../../models/tournament.model';
import { TournamentCostSummary } from '../../models/analytics.model';
import { isByeGame } from '../../utils/series-score';
import { BracketDisplay } from '../../components/bracket-display/bracket-display';
import { gameStatusLabel, tournamentStatusLabel } from '../../utils/status-labels';
import { downloadBlob } from '../../utils/download';
import { canonicalBudget, isBudgetDecimal } from '../../utils/tournament-budget';

@Component({
  selector: 'app-tournament-bracket',
  imports: [
    FormsModule,
    RouterLink,
    MatInputModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    CurrencyPipe,
    BracketDisplay,
  ],
  templateUrl: './tournament-bracket.html',
  styleUrl: './tournament-bracket.scss',
})
export class TournamentBracket implements OnInit, OnDestroy {
  tournament = signal<Tournament | null>(null);
  costSummary = signal<TournamentCostSummary | null>(null);
  costSummaryLoading = signal(false);
  costSummaryError = signal<string | null>(null);
  readonly views = ['Bracket', 'Games', 'Participants', 'Spending', 'Settings'] as const;
  readonly view = signal<(typeof this.views)[number]>('Bracket');
  readonly gameLabel = gameStatusLabel;
  readonly isByeGame = isByeGame;
  readonly budgetPercent = computed(() => {
    const cap = this.tournament()?.budgetUsd;
    return cap && cap > 0 ? Math.min(100, (this.runSpend() / cap) * 100) : null;
  });
  tournamentId = '';
  generating = signal(false);
  cancelling = signal(false);
  runBusy = signal(false);
  exporting = signal(false);
  readonly exportFormats = ['pgn', 'csv', 'json'] as const;
  runConcurrency = 2;
  runBudget = '';
  readonly concurrencyOptions = [1, 2, 3, 4, 5, 6, 7, 8];
  readonly runningGames = computed(
    () => this.tournament()?.games.filter((g) => g.status === 'IN_PROGRESS') ?? [],
  );
  readonly attentionGames = computed(
    () =>
      this.tournament()?.games.filter((g) => g.status === 'PAUSED' && !g.resumeRequestedAt)
        .length ?? 0,
  );
  readonly runSpend = computed(
    () => this.tournament()?.games.reduce((sum, g) => sum + (g.totalCostUsd ?? 0), 0) ?? 0,
  );
  readonly canRun = computed(
    () => this.tournament()?.status === 'IN_PROGRESS' && !this.cancelling() && !this.runBusy(),
  );
  readonly hasActiveRun = computed(() => {
    const status = this.tournament()?.autoRunStatus;
    return status === 'RUNNING' || status === 'PAUSED';
  });

  get runSettingsChanged(): boolean {
    return this.runConcurrencyChanged || this.runBudgetChanged;
  }

  private get runConcurrencyChanged(): boolean {
    return this.runConcurrency !== (this.tournament()?.maxConcurrentGames ?? 2);
  }

  get validRunSettings(): boolean {
    return (
      Number.isInteger(this.runConcurrency) &&
      this.runConcurrency >= 1 &&
      this.runConcurrency <= 8 &&
      this.validRunBudget
    );
  }

  get validRunBudget(): boolean {
    const budget = this.runBudget;
    if (budget === '') return true;
    if (!isBudgetDecimal(budget)) return false;
    const amount = Number(budget);
    return (
      amount > 0 &&
      (!this.runBudgetChanged || canonicalBudget(String(amount)) === canonicalBudget(budget))
    );
  }

  get runBudgetChanged(): boolean {
    return (
      canonicalBudget(this.runBudget) !== canonicalBudget(this.savedRunBudget(this.tournament()))
    );
  }

  private savedRunBudget(t: Tournament | null): string {
    return t?.budgetUsdExact ?? (t?.budgetUsd == null ? '' : String(t.budgetUsd));
  }

  get runBudgetUsd(): number | null {
    return this.runBudget === '' ? null : Number(this.runBudget);
  }

  readonly canCancel = computed(() => {
    const status = this.tournament()?.status;
    return (
      (status === 'CREATED' || status === 'IN_PROGRESS') && !this.cancelling() && !this.runBusy()
    );
  });
  drawMode: BracketDrawMode = 'RANDOM';
  readonly drawnParticipants = computed(() =>
    [...(this.tournament()?.participants ?? [])].sort((a, b) => a.seed - b.seed),
  );
  readonly statusLabel = tournamentStatusLabel;
  @ViewChild('watchLive', { read: ElementRef }) private watchLive?: ElementRef<HTMLElement>;
  @ViewChild('liveMenu') private liveMenu?: MatMenu;
  @ViewChild('runStatus') private runStatus?: ElementRef<HTMLElement>;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private loadGeneration = 0;
  private refreshAfterRun = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private snackBar: MatSnackBar,
    private connection: OpenRouterAccess = null!,
    private injector?: Injector,
  ) {}

  ngOnInit() {
    this.tournamentId = this.route.snapshot.paramMap.get('id')!;
    this.loadTournament();
    this.loadCostSummary();
    this.startAutoRefresh();
  }

  ngOnDestroy(): void {
    ++this.loadGeneration;
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  exportTournament(format: 'pgn' | 'csv' | 'json'): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.api.getTournamentExport(this.tournamentId, format).subscribe({
      next: (blob) => {
        downloadBlob(blob, `tournament-${this.tournamentId}.${format}`);
        this.exporting.set(false);
      },
      error: () => {
        this.exporting.set(false);
        this.snackBar.open('Could not export tournament. Please try again.', 'OK', {
          duration: 5000,
        });
      },
    });
  }

  loadTournament() {
    if (this.cancelling() || this.runBusy()) return;
    const generation = ++this.loadGeneration;
    this.api.getTournament(this.tournamentId).subscribe({
      next: (t) => {
        if (generation === this.loadGeneration) {
          const previous = this.tournament();
          if (!previous || !this.runConcurrencyChanged) {
            this.runConcurrency = t.maxConcurrentGames ?? 2;
          }
          if (!previous || !this.runBudgetChanged) this.runBudget = this.savedRunBudget(t);
          this.applyTournamentSnapshot(t);
        }
      },
      error: () => {
        if (generation !== this.loadGeneration) return;
        this.snackBar.open('Failed to load tournament.', 'Dismiss', { duration: 4000 });
        this.router.navigate(['/tournaments']);
      },
    });
  }

  loadCostSummary() {
    this.costSummaryLoading.set(true);
    this.costSummaryError.set(null);
    this.api.getTournamentCostSummary(this.tournamentId).subscribe({
      next: (summary) => this.costSummary.set(summary),
      error: () => {
        this.costSummaryLoading.set(false);
        this.costSummaryError.set('Failed to load spend summary.');
      },
      complete: () => this.costSummaryLoading.set(false),
    });
  }

  generateBracket() {
    if (this.generating()) {
      return;
    }
    this.generating.set(true);
    this.api.generateBracket(this.tournamentId, this.drawMode).subscribe({
      next: () => {
        this.generating.set(false);
        this.loadTournament();
        this.loadCostSummary();
      },
      error: (err) => {
        this.generating.set(false);
        this.showError(err, 'Failed to generate the bracket.');
        this.loadTournament();
      },
    });
  }

  startGame(game: Game) {
    if (this.connection) this.connection.withKey(() => this.startGameWithKey(game));
    else this.startGameWithKey(game);
  }

  private startGameWithKey(game: Game) {
    this.api.startGame(game.id).subscribe({
      next: (updated) => {
        if (updated.resumeRequestedAt) {
          this.applyResumeResponse(updated);
        } else {
          void this.router.navigate(['/games', game.id]);
        }
      },
      error: (err) => {
        this.showError(err, 'Failed to start the game.');
        this.loadTournament();
      },
    });
  }

  cancelResumeRequest(game: Game): void {
    if (game.statusRevision == null) {
      this.refreshAfterResumeChange();
      return;
    }
    this.api.cancelResumeRequest(game.id, game.statusRevision).subscribe({
      next: (updated) => this.applyResumeResponse(updated),
      error: (err) => {
        this.showError(err, 'Failed to cancel the queued resume.');
        this.refreshAfterResumeChange();
      },
    });
  }

  private applyResumeResponse(updated: Game): void {
    const t = this.tournament();
    if (t) {
      this.setTournament({
        ...t,
        games: t.games.map((g) =>
          g.id === updated.id && (updated.statusRevision ?? 0) >= (g.statusRevision ?? 0)
            ? updated
            : g,
        ),
      });
    }
    this.refreshAfterResumeChange();
  }

  private refreshAfterResumeChange(): void {
    if (this.runBusy()) this.refreshAfterRun = true;
    else this.loadTournament();
  }

  private applyTournamentSnapshot(t: Tournament): void {
    const currentGames = new Map(this.tournament()?.games.map((game) => [game.id, game]));
    this.setTournament({
      ...t,
      games: t.games.map((game) => {
        const current = currentGames.get(game.id);
        return current && (current.statusRevision ?? 0) > (game.statusRevision ?? 0)
          ? current
          : game;
      }),
    });
  }

  private setTournament(t: Tournament): void {
    const control = this.watchLive?.nativeElement;
    if (control) {
      const document = control.ownerDocument;
      const focused = document.activeElement;
      // The menu panel lives in an overlay and disappears with its trigger.
      const panel = this.liveMenu && document.getElementById(this.liveMenu.panelId);
      if (control.contains(focused) || panel?.contains(focused)) {
        afterNextRender(
          () => {
            if (!control.isConnected && document.activeElement === document.body) {
              (this.watchLive ?? this.runStatus)?.nativeElement.focus();
            }
          },
          { injector: this.injector },
        );
      }
    }
    this.tournament.set(t);
  }

  runTournament(): void {
    if (this.connection) this.connection.withKey(() => this.runTournamentWithKey());
    else this.runTournamentWithKey();
  }

  private runTournamentWithKey(): void {
    if (!this.canRun() || !this.validRunSettings) return;
    this.changeRun(() => this.api.runTournament(this.tournamentId, this.runSettingsPatch()));
  }

  saveRunSettings(): void {
    if (
      !this.canRun() ||
      !this.hasActiveRun() ||
      !this.validRunSettings ||
      !this.runSettingsChanged
    )
      return;
    this.changeRun(() => this.api.updateTournamentRun(this.tournamentId, this.runSettingsPatch()));
  }

  private runSettingsPatch() {
    return {
      ...(this.runConcurrencyChanged ? { maxConcurrentGames: this.runConcurrency } : {}),
      ...(this.runBudgetChanged ? { budgetUsd: this.runBudgetUsd } : {}),
    };
  }

  pauseRun(): void {
    if (!this.canRun()) return;
    this.changeRun(() => this.api.pauseTournamentRun(this.tournamentId));
  }

  private syncRunSettings(t: Tournament): void {
    this.runConcurrency = t.maxConcurrentGames ?? 2;
    this.runBudget = this.savedRunBudget(t);
  }

  private changeRun(request: () => Observable<Tournament>): void {
    this.runBusy.set(true);
    ++this.loadGeneration;
    request().subscribe({
      next: (t) => {
        ++this.loadGeneration;
        this.applyTournamentSnapshot(t);
        this.syncRunSettings(t);
        this.runBusy.set(false);
        this.loadCostSummary();
        if (this.refreshAfterRun) {
          this.refreshAfterRun = false;
          this.loadTournament();
        }
      },
      error: (err) => {
        this.runBusy.set(false);
        this.refreshAfterRun = false;
        this.showError(err, 'Failed to update the tournament run.');
        this.loadTournament();
      },
    });
  }

  cancelTournament(): void {
    if (!this.canCancel()) return;
    if (
      !window.confirm(
        'Cancel this tournament? Unfinished games end without a result. Finished games, moves, chat and costs stay. This cannot be undone.',
      )
    )
      return;
    this.cancelling.set(true);
    ++this.loadGeneration;
    this.api.cancelTournament(this.tournamentId).subscribe({
      next: (tournament) => {
        ++this.loadGeneration;
        this.setTournament(tournament);
        this.cancelling.set(false);
        this.loadCostSummary();
      },
      error: (err) => {
        this.cancelling.set(false);
        this.showError(err, 'Failed to cancel the tournament.');
        this.loadTournament();
      },
    });
  }

  private showError(err: unknown, fallback: string): void {
    const serverError = (err as { error?: unknown } | null)?.error;
    const message =
      typeof serverError === 'string'
        ? serverError
        : ((serverError as { error?: string } | undefined)?.error ?? fallback);
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }

  viewGame(game: Game) {
    this.router.navigate(['/games', game.id]);
  }

  viewGameById(gameId: string): void {
    this.router.navigate(['/games', gameId]);
  }

  private startAutoRefresh(): void {
    this.refreshTimer = setInterval(() => {
      this.loadTournament();
      this.loadCostSummary();
    }, 15000);
  }
}
