import { TestBed } from '@angular/core/testing';
import { ModelExplorer } from './model-explorer';

describe('ModelExplorer', () => {
  it('distinguishes unpriced results from zero and preserves negative cache savings', () => {
    const fixture = TestBed.createComponent(ModelExplorer);
    const explorer = fixture.componentInstance;
    fixture.componentRef.setInput('tab', 'cost');
    fixture.componentRef.setInput('rows', [
      {
        modelId: 'fixture/a',
        gamesPlayed: 5,
        pricingAvailable: false,
        costPerWinUsd: 0,
        totalCostUsd: 0,
        averageCostPerMoveUsd: 0,
      },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('aside').textContent).not.toContain('$0.00');
    expect(explorer.money(0)).toBe('$0.00');
    expect(explorer.money(-0.02)).toBe('-$0.02');
    expect(explorer.money(-0.0000002)).toBe('>-$0.000001');
  });

  it('keeps a picked model across sorting and tabs, with missing measurements last', () => {
    const fixture = TestBed.createComponent(ModelExplorer);
    const explorer = fixture.componentInstance;
    const rows = [
      { modelId: 'fixture/a', gamesPlayed: 6, winRate: 0.6, averageCentipawnLoss: null },
      {
        modelId: 'fixture/b',
        gamesPlayed: 1,
        winRate: 0.8,
        insufficientData: true,
        averageCentipawnLoss: 0,
      },
    ];
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('tab', 'overview');
    fixture.detectChanges();
    expect(explorer.leaders()[0]).toBe(0.6);
    fixture.nativeElement.querySelectorAll('.arena-pick')[1].click();
    fixture.nativeElement.querySelector('.arena-sort').click();
    fixture.detectChanges();
    expect(explorer.sorted()[0].modelId).toBe('fixture/a');
    expect(explorer.selectedId()).toBe('fixture/a');
    explorer.order(3);
    fixture.componentRef.setInput('tab', 'quality');
    fixture.detectChanges();
    expect(explorer.ordering()).toEqual({ column: 0, asc: true });
    expect(explorer.sorted()[0].modelId).toBe('fixture/b');
    expect(explorer.selected().modelId).toBe('fixture/a');
    expect(fixture.nativeElement.querySelector('aside').textContent).toContain('n/a');
    fixture.componentRef.setInput('rows', [rows[1]]);
    fixture.detectChanges();
    expect(explorer.selected().modelId).toBe('fixture/b');
    expect(fixture.nativeElement.querySelector('aside').textContent).toContain('0 cp');
  });
});
