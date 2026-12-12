import { RouterLink } from '@angular/router';
import { OpenRouterSettings } from '../../components/openrouter-settings/openrouter-settings';
import { DatePipe } from '@angular/common';
import { Component, OnInit, ViewChild, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { finalize } from 'rxjs';
import { ApiService, SystemStatusResponse } from '../../services/api.service';
import { OpenRouterClient } from '../../services/openrouter-client';
import { openRouterConnected, openRouterValidation } from '../../utils/openrouter-status';

/** Health of a dependency given the latest check, if available. */
export type StatusTone = 'healthy' | 'degraded' | 'unknown';

@Component({
  selector: 'app-system-status',
  standalone: true,
  imports: [
    RouterLink,
    OpenRouterSettings,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    DatePipe,
  ],
  templateUrl: './system-status.html',
  styleUrl: './system-status.scss',
})
export class SystemStatus implements OnInit {
  status = signal<SystemStatusResponse | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  backendReachable = computed(() => this.status() !== null && !this.error());
  backendVersion = computed(() => this.status()?.backendVersion ?? 'unknown');

  @ViewChild(OpenRouterSettings, { static: true }) private settings?: OpenRouterSettings;

  private openRouterKey = computed(() => {
    // A read on this visit establishes availability. Follow newer shared results, including a test
    // that completes after the operator leaves and reopens the page.
    const key = this.settings?.status()?.key ?? this.status()?.key;
    return key ? (this.connection.keyStatus() ?? key) : null;
  });
  openRouterTone = computed<StatusTone>(() => {
    const key = this.openRouterKey();
    if (!key) return 'unknown';
    if (!openRouterConnected(key)) return 'degraded';
    const validation = openRouterValidation(key);
    if (validation === 'unknown') return 'unknown';
    return validation === 'valid' ? 'healthy' : 'degraded';
  });
  private openRouterValidationUnknown = computed(
    () => this.openRouterTone() === 'unknown' && openRouterConnected(this.openRouterKey()),
  );
  openRouterLabel = computed(() =>
    this.openRouterValidationUnknown()
      ? 'Key configured'
      : this.dependencyLabel(this.openRouterTone(), 'Connected', 'Needs attention'),
  );
  openRouterBadge = computed(() =>
    this.openRouterValidationUnknown() ? 'validation unknown' : this.openRouterTone(),
  );
  stockfishTone = computed(() => this.dependencyTone(this.status()?.stockfishAvailable));

  readonly selected = signal<'backend' | 'provider' | 'engine'>('provider');
  readonly services = computed(
    () =>
      [
        {
          id: 'backend',
          label: 'Backend API',
          icon: 'dns',
          note: 'Version ' + this.backendVersion(),
          tone: this.loading() ? 'unknown' : this.statusTone(this.backendReachable()),
          state: this.loading() ? 'Checking' : this.statusLabel(this.backendReachable()),
        },
        {
          id: 'provider',
          label: 'OpenRouter',
          icon: 'key',
          note: this.openRouterSummary(),
          tone: this.openRouterTone(),
          state: this.openRouterLabel(),
        },
        {
          id: 'engine',
          label: 'Stockfish',
          icon: 'memory',
          note: 'Evaluation and local play',
          tone: this.stockfishTone(),
          state: this.dependencyLabel(this.stockfishTone(), 'Ready', 'Unavailable'),
        },
      ] as const,
  );
  readonly healthyCount = computed(
    () => this.services().filter((item) => item.tone === 'healthy').length,
  );

  constructor(
    private api: ApiService,
    private connection: OpenRouterClient,
  ) {}

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.loading.set(true);
    this.error.set(null);

    this.api
      .getSystemStatus()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (status) => this.status.set(status),
        error: () => {
          this.status.set(null);
          this.error.set('Backend system status is unavailable.');
        },
      });
  }

  statusTone(ok: boolean): StatusTone {
    return ok ? 'healthy' : 'degraded';
  }

  statusLabel(ok: boolean, positiveLabel = 'Online', negativeLabel = 'Offline'): string {
    return ok ? positiveLabel : negativeLabel;
  }

  /** Card heading for a backend-checked dependency: "Unknown" while the backend is unreachable. */
  dependencyLabel(tone: StatusTone, positiveLabel: string, negativeLabel: string): string {
    if (tone === 'unknown') return 'Unknown';
    return tone === 'healthy' ? positiveLabel : negativeLabel;
  }

  stockfishSummary(): string {
    const status = this.status();
    if (!status) return 'Evaluation status unknown: the backend is unreachable.';
    if (status.stockfishAvailable) return 'Stockfish is ready for live evaluations.';
    return status.stockfishReason || 'Stockfish evaluation is unavailable.';
  }

  openRouterSummary(): string {
    const key = this.openRouterKey();
    if (!key) return 'Provider validation status is unknown.';
    if (!openRouterConnected(key)) return 'Connect OpenRouter to use a provider key.';
    switch (key.validation) {
      case 'valid':
        return 'OpenRouter API key validated successfully at the last check.';
      case 'invalid':
        return 'OpenRouter key failed its last validation. Test or replace it in settings.';
      case 'unavailable':
        return 'OpenRouter is connected. The last key check was unavailable; validation is unknown.';
      default:
        return 'This key has not been tested yet.';
    }
  }

  private dependencyTone(ok: boolean | undefined): StatusTone {
    if (this.status() === null || ok === undefined) return 'unknown';
    return ok ? 'healthy' : 'degraded';
  }
}
