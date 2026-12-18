import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TransitionChange, TransitionSelection } from './state-editing';
import { TransitionPanel } from './transition-panel';

const PAID: TransitionSelection = {
  source: '« En attente »',
  target: '« En préparation »',
  event: 'paiement reçu',
  guard: '',
  action: '',
};

describe('TransitionPanel', () => {
  let fixture: ComponentFixture<TransitionPanel>;
  let changes: TransitionChange[];

  function field(part: string): HTMLInputElement {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      `#transition-${part}`,
    );
    if (!found) {
      throw new Error(`Champ absent : ${part}`);
    }
    return found;
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(TransitionPanel);
    fixture.componentRef.setInput('selection', PAID);
    changes = [];
    fixture.componentInstance.transitionChanged.subscribe((change) => changes.push(change));
    fixture.detectChanges();
  });

  it('montre les bouts de la transition et chaque partie dans son champ', () => {
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'De « En attente » vers « En préparation »',
    );
    expect(field('event').value).toBe('paiement reçu');
    expect(field('guard').value).toBe('');
  });

  it('émet la seule partie saisie', () => {
    field('guard').value = 'stock suffisant';
    field('guard').dispatchEvent(new Event('change', { bubbles: true }));

    expect(changes).toEqual([{ guard: 'stock suffisant' }]);
  });
});
