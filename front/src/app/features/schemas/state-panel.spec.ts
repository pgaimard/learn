import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StateActivities } from './diagram';
import { StateSelection } from './state-editing';
import { StatePanel } from './state-panel';

const PREPARING: StateSelection = {
  name: 'En préparation',
  activities: { entry: 'réserver le stock' },
};

describe('StatePanel', () => {
  let fixture: ComponentFixture<StatePanel>;
  let changes: StateActivities[];

  function field(kind: string): HTMLInputElement {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      `#state-${kind}`,
    );
    if (!found) {
      throw new Error(`Champ absent : ${kind}`);
    }
    return found;
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(StatePanel);
    fixture.componentRef.setInput('selection', PREPARING);
    changes = [];
    // Chaque changement émis est appliqué aux activités de départ.
    fixture.componentInstance.activitiesChanged.subscribe((change) =>
      changes.push(change(PREPARING.activities)),
    );
    fixture.detectChanges();
  });

  it('montre le nom de l’état et ses activités, chacune dans son champ', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('h3')?.textContent).toBe(
      'État « En préparation »',
    );
    expect(field('entry').value).toBe('réserver le stock');
    expect(field('do').value).toBe('');
  });

  it('émet l’activité saisie sans toucher aux autres', () => {
    field('exit').value = 'imprimer le bon';
    field('exit').dispatchEvent(new Event('change', { bubbles: true }));

    expect(changes).toEqual([{ entry: 'réserver le stock', exit: 'imprimer le bon' }]);
  });

  it('demande une transition réflexive', () => {
    let asked = 0;
    fixture.componentInstance.selfTransitionAdded.subscribe(() => asked++);

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button')?.click();

    expect(asked).toBe(1);
  });
});
