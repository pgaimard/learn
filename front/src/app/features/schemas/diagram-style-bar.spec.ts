import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiagramStyleBar } from './diagram-style-bar';
import { SelectionStyle, StyleChange } from './diagram-styling';

const LINK: SelectionStyle = {
  color: 'neutral',
  strokeWidth: 1,
  textSize: 'medium',
  link: { routing: 'straight', startArrow: 'none', endArrow: 'arrow', dashed: false },
};

describe('DiagramStyleBar', () => {
  let fixture: ComponentFixture<DiagramStyleBar>;
  let changes: StyleChange[];

  function button(label: string): HTMLButtonElement {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    );
    if (!found) {
      throw new Error(`Bouton introuvable : ${label}`);
    }
    return found;
  }

  async function show(selection: SelectionStyle | null): Promise<void> {
    fixture.componentRef.setInput('selection', selection);
    await fixture.whenStable();
  }

  beforeEach(() => {
    changes = [];
    fixture = TestBed.createComponent(DiagramStyleBar);
    fixture.componentInstance.changed.subscribe((change) => changes.push(change));
  });

  it('ne montre les réglages d’un lien que si la sélection en contient un', async () => {
    await show({ color: 'blue', strokeWidth: 2, textSize: 'large' });
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('button[aria-label="Lien coudé"]')).toBeNull();
    expect(button('Couleur : Bleu').getAttribute('aria-pressed')).toBe('true');

    await show(LINK);

    expect(button('Lien droit').getAttribute('aria-pressed')).toBe('true');
  });

  it('nomme chaque bouton de pointe par le bout du lien et la pointe en place', async () => {
    await show(LINK);

    expect(button('Pointe au départ : Sans pointe')).toBeTruthy();
    expect(button('Pointe à l’arrivée : Flèche pleine')).toBeTruthy();
  });

  it('ouvre la liste des pointes, émet la pointe choisie et referme la liste', async () => {
    await show(LINK);
    button('Pointe à l’arrivée : Flèche pleine').click();
    await fixture.whenStable();
    const list = (fixture.nativeElement as HTMLElement).querySelector('.tips');

    expect(list?.querySelectorAll('button')).toHaveLength(6);

    list?.querySelector<HTMLButtonElement>('button[aria-label="Losange vide"]')?.click();
    await fixture.whenStable();

    expect(changes).toEqual([{ endArrow: 'diamond' }]);
    expect((fixture.nativeElement as HTMLElement).querySelector('.tips')).toBeNull();
  });

  it('règle la pointe du départ sans toucher à celle de l’arrivée', async () => {
    await show(LINK);
    button('Pointe au départ : Sans pointe').click();
    await fixture.whenStable();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.tips button[aria-label="Flèche ouverte"]')
      ?.click();

    expect(changes).toEqual([{ startArrow: 'open' }]);
  });
});
