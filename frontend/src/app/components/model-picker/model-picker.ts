import {
  Component,
  ElementRef,
  computed,
  input,
  linkedSignal,
  model,
  output,
  signal,
  viewChild,
  viewChildren,
  afterNextRender,
  inject,
  Injector,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { OpenRouterModelOption } from '../../models/openrouter.model';
import {
  ModelSort,
  filterModels,
  formatPrice,
  formatTokenCount,
  groupByProvider,
  isFreeModel,
  isLatestAlias,
  LATEST_ALIAS_LABEL,
  LATEST_ALIAS_NOTE,
  modelMetaParts,
  NOT_AVAILABLE,
  providerOptions,
  sortModels,
} from '../../utils/model-catalog';
import { ProviderLogoComponent } from '../provider-logo/provider-logo';

/**
 * One search field for the whole OpenRouter catalog: suggestions while typing (every word must match name, id
 * or provider), grouped by provider, with provider, reasoning and free filters and a sort order. Arrow keys
 * and Enter select; editing or clearing the text clears the selection.
 */
@Component({
  selector: 'app-model-picker',
  imports: [
    FormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ProviderLogoComponent,
  ],
  templateUrl: './model-picker.html',
  styleUrl: './model-picker.scss',
})
export class ModelPicker {
  /** The whole catalog; filtering happens here. */
  readonly models = input<OpenRouterModelOption[]>([]);
  /** Configured featured providers in their order; listed first. */
  readonly featuredProviders = input<string[]>([]);
  readonly disabled = input(false);
  /** Tournament setup can show a browsable catalog instead of the autocomplete. */
  readonly catalog = input(false);
  readonly addedIds = input<ReadonlySet<string>>(new Set());
  readonly addDisabled = input(false);
  readonly quickAdd = output<OpenRouterModelOption>();
  readonly configure = output<OpenRouterModelOption>();
  private readonly injector = inject(Injector);
  private readonly catalogButtons = viewChildren<ElementRef<HTMLButtonElement>>('catalogButton');
  readonly pageSize = 40;
  /** Id of the selected model, '' when none. */
  readonly selectedId = model('');
  readonly optionChosen = output<string>();
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('search');

  readonly formatTokenCount = formatTokenCount;
  readonly unavailable = NOT_AVAILABLE;

  readonly providerFilter = signal('');
  readonly reasoningOnly = signal(false);
  readonly freeOnly = signal(false);
  readonly sort = signal<ModelSort>('newest');
  readonly sortOptions: Array<{ value: ModelSort; label: string }> = [
    { value: 'newest', label: 'Newest' },
    { value: 'cheapest', label: 'Cheapest' },
    { value: 'intelligence', label: 'Intelligence Index' },
  ];

  readonly selectedModel = computed(
    () => this.models().find((option) => option.id === this.selectedId()) ?? null,
  );

  /**
   * What the field holds: the selected model, or the typed text. Typed text survives the selection being
   * cleared by an edit; a selection cleared from outside (after adding a participant) empties the field.
   */
  readonly inputValue = linkedSignal<OpenRouterModelOption | null, OpenRouterModelOption | string>({
    source: this.selectedModel,
    computation: (selected, previous) =>
      selected ?? (typeof previous?.value === 'string' ? previous.value : ''),
  });

  /** The search text; empty while a model is selected so reopening the list shows every option. */
  readonly query = computed(() => {
    const value = this.inputValue();
    return typeof value === 'string' ? value : '';
  });

  readonly matches = computed(() =>
    sortModels(
      filterModels(this.models(), {
        query: this.query(),
        provider: this.providerFilter(),
        reasoningOnly: this.reasoningOnly(),
        freeOnly: this.freeOnly(),
      }),
      this.sort(),
    ),
  );

  readonly groups = computed(() => groupByProvider(this.matches(), this.featuredProviders()));
  readonly visibleCount = linkedSignal({ source: this.matches, computation: () => this.pageSize });
  // The flat table ranks all matches together. Only the autocomplete has provider sections.
  readonly visibleModels = computed(() => this.matches().slice(0, this.visibleCount()));
  readonly providers = computed(() => providerOptions(this.models(), this.featuredProviders()));

  readonly displayModel = (value: OpenRouterModelOption | string | null): string =>
    typeof value === 'string' ? value : (value?.name ?? '');

  metaLine(option: OpenRouterModelOption): string {
    return modelMetaParts(option).join(' · ');
  }

  priceCell(price: number | null): string {
    return price === 0 ? '0' : formatPrice(price).replace('$', '');
  }

  markers(option: OpenRouterModelOption): string {
    return [
      isLatestAlias(option) && LATEST_ALIAS_LABEL,
      isFreeModel(option) && 'Free',
      option.reasoningSupported && 'Reasoning',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  focusModel(index: number, event?: Event): void {
    const button = this.catalogButtons()[index]?.nativeElement;
    if (!button) return;
    event?.preventDefault();
    button.focus();
  }

  showMore(): void {
    const next = this.visibleCount();
    this.visibleCount.set(next + this.pageSize);
    afterNextRender(() => this.focusModel(next), { injector: this.injector });
  }

  get searchInput(): HTMLInputElement {
    return this.search().nativeElement;
  }

  /** Tooltip explaining a moving "latest" alias; null for concrete models. */
  aliasNote(option: OpenRouterModelOption): string | null {
    return isLatestAlias(option) ? LATEST_ALIAS_NOTE : null;
  }

  /** Typed text; option selections arrive through {@link onSelected}. */
  onInput(value: OpenRouterModelOption | string | null): void {
    if (typeof value !== 'string') {
      return;
    }
    this.inputValue.set(value);
    if (this.selectedId()) {
      this.selectedId.set('');
    }
  }

  onSelected(option: OpenRouterModelOption): void {
    this.inputValue.set(option);
    this.selectedId.set(option.id);
    this.optionChosen.emit(option.id);
  }

  clear(): void {
    this.inputValue.set('');
    if (this.selectedId()) {
      this.selectedId.set('');
    }
  }
}
