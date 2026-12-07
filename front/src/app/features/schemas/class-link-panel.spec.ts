import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClassLinkSelection } from './class-link-editing';
import { ClassLinkPanel } from './class-link-panel';

const ASSOCIATION: ClassLinkSelection = {
  relation: null,
  source: 'Client',
  target: 'Commande',
  hasEnds: true,
  navigability: null,
  sourceMultiplicity: '1',
  targetMultiplicity: '',
  sourceRole: '',
  targetRole: 'commandes',
};

describe('ClassLinkPanel', () => {
  let fixture: ComponentFixture<ClassLinkPanel>;
  let changes: unknown[];
  let relations: unknown[];

  function setup(selection: ClassLinkSelection = ASSOCIATION): void {
    fixture = TestBed.createComponent(ClassLinkPanel);
    fixture.componentRef.setInput('selection', selection);
    changes = [];
    relations = [];
    fixture.componentInstance.linkChanged.subscribe((change) => changes.push(change));
    fixture.componentInstance.relationChanged.subscribe((relation) => relations.push(relation));
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttons(group: string): HTMLButtonElement[] {
    return [...host().querySelectorAll<HTMLButtonElement>(`[aria-label="${group}"] button`)];
  }

  function type(label: string, value: string): void {
    const field = host().querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
    if (!field) {
      throw new Error(`Champ absent : ${label}`);
    }
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  it('propose les six natures et émet celle qui est choisie', () => {
    setup();
    const natures = buttons('Nature du lien');

    expect(natures.map((button) => button.textContent.trim())).toEqual([
      'Association',
      'Agrégation',
      'Composition',
      'Héritage',
      'Réalisation',
      'Dépendance',
    ]);
    expect(natures[0].getAttribute('aria-pressed')).toBe('true');

    natures[2].click();
    natures[0].click();
    expect(relations).toEqual(['composition', null]);
  });

  it('émet chaque bout changé, seul', () => {
    setup();

    type('Multiplicité de « Commande »', '0..*');
    type('Rôle de « Client »', 'acheteur');

    expect(changes).toEqual([{ targetMultiplicity: '0..*' }, { sourceRole: 'acheteur' }]);
  });

  it('propose les quatre sens de parcours d’une association', () => {
    setup();
    const ways = buttons('Navigabilité');

    expect(ways.map((button) => button.textContent.trim())).toEqual([
      'Non précisée',
      'Vers « Commande »',
      'Vers « Client »',
      'Les deux sens',
    ]);

    ways[3].click();
    ways[0].click();
    expect(changes).toEqual([{ navigability: 'both' }, { navigability: null }]);
  });

  it('ne propose que le parcours vers l’arrivée pour une composition', () => {
    setup({ ...ASSOCIATION, relation: 'composition' });

    expect(buttons('Navigabilité').map((button) => button.textContent.trim())).toEqual([
      'Non précisée',
      'Vers « Commande »',
    ]);
  });

  it('ne montre ni bouts ni navigabilité pour un héritage', () => {
    setup({ ...ASSOCIATION, relation: 'generalization', hasEnds: false });

    expect(host().querySelector('input')).toBeNull();
    expect(buttons('Navigabilité')).toEqual([]);
  });
});
