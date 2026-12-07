import { pickOption } from '../../core/ui/dropdown.testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClassSelection } from './class-editing';
import { ClassPanel } from './class-panel';
import { ClassMember } from './diagram';

const DATE: ClassMember = { id: 'date', kind: 'attribute', name: 'date', visibility: 'private' };
const STATE: ClassMember = { id: 'etat', kind: 'attribute', name: 'etat' };
const ADD: ClassMember = {
  id: 'ajouter',
  kind: 'operation',
  name: 'ajouter',
  visibility: 'public',
  parameters: [{ name: 'article', type: 'Article' }],
};
const ORDER: ClassSelection = { name: 'Commande', kind: null, members: [DATE, ADD, STATE] };

describe('ClassPanel', () => {
  let fixture: ComponentFixture<ClassPanel>;
  let changes: ClassMember[][];

  function setup(selection: ClassSelection = ORDER): void {
    fixture = TestBed.createComponent(ClassPanel);
    fixture.componentRef.setInput('selection', selection);
    changes = [];
    // Chaque changement émis est appliqué à la liste de départ.
    fixture.componentInstance.membersChanged.subscribe((change) =>
      changes.push(change(selection.members)),
    );
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field(label: string): HTMLInputElement | HTMLSelectElement {
    const found = host().querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
    if (!found) {
      throw new Error(`Champ absent : ${label}`);
    }
    return found;
  }

  function type(label: string, value: string): void {
    const target = field(label);
    target.value = value;
    target.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function click(label: string): void {
    const buttons = [...host().querySelectorAll('button')];
    const button = buttons.find(
      (entry) => entry.getAttribute('aria-label') === label || entry.textContent.trim() === label,
    );
    if (!button) {
      throw new Error(`Bouton absent : ${label}`);
    }
    button.click();
  }

  it('range les membres en deux compartiments', () => {
    setup();

    const titles = [...host().querySelectorAll('h4')].map((title) => title.textContent);
    const names = [...host().querySelectorAll<HTMLInputElement>('.member-name')];

    expect(titles).toEqual(['Attributs', 'Opérations']);
    expect(names.map((name) => name.value)).toEqual(['date', 'etat', 'ajouter']);
  });

  it('change le nom, le type et la visibilité d’un membre, chacun dans son champ', () => {
    setup();

    type('Nom de l’attribut 1', 'jour');
    type('Type de l’attribut date', 'Date');
    pickOption(fixture, '[aria-label="Visibilité de l’attribut etat"]', 'protected');
    pickOption(fixture, '[aria-label="Visibilité de l’attribut date"]', '');

    expect(changes.map((members) => members[0])).toEqual([
      { ...DATE, name: 'jour' },
      { ...DATE, type: 'Date' },
      DATE,
      { ...DATE, visibility: undefined },
    ]);
    expect(changes[2][2]).toEqual({ ...STATE, visibility: 'protected' });
  });

  it('garde deux saisies faites coup sur coup, avant que le panneau ne soit rafraîchi', () => {
    setup();
    const pending: ((members: ClassMember[]) => ClassMember[])[] = [];
    fixture.componentInstance.membersChanged.subscribe((change) => pending.push(change));

    type('Nom de l’attribut 1', 'jour');
    type('Type de l’attribut etat', 'Etat');
    click('Supprimer ajouter');

    expect(pending.reduce((members, change) => change(members), ORDER.members)).toEqual([
      { ...DATE, name: 'jour' },
      { ...STATE, type: 'Etat' },
    ]);
  });

  it('change, ajoute et retire les paramètres d’une opération', () => {
    setup();

    type('Type du paramètre 1 de ajouter', 'Produit');
    click('Ajouter un paramètre à ajouter');
    click('Supprimer le paramètre 1 de ajouter');

    expect(changes.map((members) => members[1].parameters)).toEqual([
      [{ name: 'article', type: 'Produit' }],
      [{ name: 'article', type: 'Article' }, { name: '' }],
      [],
    ]);
  });

  it('déplace un membre dans son compartiment, sans toucher à l’autre', () => {
    setup();

    click('Descendre date');
    click('Supprimer ajouter');

    expect(changes).toEqual([
      [STATE, ADD, DATE],
      [DATE, STATE],
    ]);
  });

  it('propose les types reçus aux champs de type, qui restent libres', () => {
    setup();
    fixture.componentRef.setInput('types', ['String', 'Etat']);
    fixture.detectChanges();

    field('Type de l’attribut date').dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const options = [...host().querySelectorAll<HTMLElement>('[role="option"]')];

    expect(options.map((option) => option.textContent.trim())).toEqual(['String', 'Etat']);
    expect(field('Type du paramètre 1 de ajouter').getAttribute('role')).toBe('combobox');
    expect(field('Nom de l’attribut 1').getAttribute('role')).toBeNull();
  });

  it('ne demande que le nom des valeurs d’une énumération', () => {
    setup({ name: 'Etat', kind: 'enumeration', members: [STATE] });

    expect(host().querySelector('h4')?.textContent).toBe('Valeurs');
    expect(host().querySelector('[data-kind="attribute"] select')).toBeNull();
    expect(host().querySelector('[aria-label="Type de la valeur etat"]')).toBeNull();
  });

  it('émet la nature choisie et le compartiment du membre à ajouter', () => {
    setup();
    const kinds: unknown[] = [];
    const added: unknown[] = [];
    fixture.componentInstance.kindChanged.subscribe((kind) => kinds.push(kind));
    fixture.componentInstance.memberAdded.subscribe((kind) => added.push(kind));

    click('Interface');
    click('Classe');
    click('Ajouter une opération');

    expect(kinds).toEqual(['interface', null]);
    expect(added).toEqual(['operation']);
  });
});
