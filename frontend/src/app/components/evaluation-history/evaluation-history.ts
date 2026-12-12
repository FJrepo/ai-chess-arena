import { Component, computed, input, output } from '@angular/core';
import { ReplayHistory } from '../../utils/replay';

@Component({
  selector: 'app-evaluation-history',
  templateUrl: './evaluation-history.html',
  styleUrl: './evaluation-history.scss',
})
export class EvaluationHistory {
  readonly history = input.required<ReplayHistory>();
  readonly selected = input.required<number>();
  readonly hovered = input<number | null>(null);
  readonly preview = output<number | null>();
  readonly selectMove = output<number>();
  readonly swingSelected = output<number>();
  readonly points = computed(() => this.history().points);
  readonly current = computed(() => (this.selected() < 0 ? null : this.points()[this.selected()]));
  readonly marker = computed(() => this.hovered() ?? this.selected());
  readonly previewPoint = computed(() =>
    this.hovered() === null ? null : this.points()[this.marker()],
  );
  readonly chart = computed(() => {
    const points = this.points();
    let line = '',
      area = '',
      start = 0,
      low = 50,
      high = 50;
    points.forEach(({ y }, i) => {
      if (y === null) return;
      low = Math.min(low, y);
      high = Math.max(high, y);
      const x = i + 1;
      if (!i || points[i - 1].y === null) {
        start = x;
        line += 'M' + x + ' ' + y + 'h0';
        area += 'M' + x + ' 50';
      } else line += 'L' + x + ' ' + y + 'h0';
      area += 'L' + x + ' ' + y;
      if (points[i + 1]?.y == null) area += 'L' + x + ' 50H' + start + 'Z';
    });
    // Fit the plotted scores while keeping the equal line visible, including in quiet openings.
    const pad = Math.max(2, (high - low) * 0.1);
    const peak = this.history().largest;
    const peakY =
      peak === null ? null : (100 * (points[peak].y! - low + pad)) / (high - low + 2 * pad);
    return {
      line,
      area,
      peakY,
      box: [0, low - pad, points.length, high - low + 2 * pad].join(' '),
    };
  });

  inspect(event: PointerEvent, plot: Element) {
    const rect = plot.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    this.preview.emit(Math.round(fraction * this.points().length) - 1);
  }
}
