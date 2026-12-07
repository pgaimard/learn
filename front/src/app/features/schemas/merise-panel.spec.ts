import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiagramAttribute } from './diagram';
import { MeriseSelection } from './merise-editing';
import { MerisePanel } from './merise-panel';

const CLIENT: MeriseSelection = {
  kind: 'entity',
  name: 'Client',
  attributes: [
    { id: 'numero', name: 'numéro', identifier: true },
    { id: 'nom', name: 'nom' },
  ],
};

describe('MerisePanel', () => {
  let fixture: ComponentFixture<MerisePanel>;
  let changes: DiagramAttribute[][];

  function setup(inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(MerisePanel);
    fixture.componentRef.setInput('selection', CLIENT);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    changes = [];
    fixture.componentInstance.attributesChanged.subscribe((attributes) => changes.push(attributes));
    fixture.detectChanges();
  }

  function rename(index: number, name: string): HTMLInputElement {
    const field = (fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLInputElement>('.attribute-name input')
      .item(index);
    field.value = name;
    field.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    return field;
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent;
  }

  it('renomme un attribut', () => {
    setup();

    rename(1, ' raison sociale ');

    expect(changes).toEqual([
      [
        CLIENT.kind === 'entity' ? CLIENT.attributes[0] : null,
        { id: 'nom', name: 'raison sociale' },
      ],
    ]);
  });

  it('reprend une donnée existante dont on tape le nom', () => {
    setup({ suggestions: [{ id: 'data-5', name: 'Téléphone' }] });

    rename(1, 'téléphone');

    expect(changes[0][1]).toEqual({ id: 'data-5', name: 'Téléphone' });
  });

  it('refuse le nom d’un attribut porté ailleurs, et remet l’ancien nom', () => {
    setup({ taken: [{ name: 'Désignation', owner: 'Article' }] });

    const field = rename(1, 'désignation');

    expect(changes).toEqual([]);
    expect(field.value).toBe('nom');
    expect(text()).toContain('« désignation » est déjà un attribut de « Article ».');
  });

  it('dans un modèle, refuse deux attributs du même nom dans la forme', () => {
    setup({ uniqueNames: true });

    rename(1, 'Numéro');

    expect(changes).toEqual([]);
    expect(text()).toContain('« Numéro » est déjà un attribut de « Client ».');
  });

  it('dans un simple dessin, laisse deux attributs porter le même nom', () => {
    setup();

    rename(1, 'numéro');

    expect(changes).toHaveLength(1);
  });

  it('propose les sigles d’une contrainte et émet celui qu’on choisit', () => {
    setup();
    const picked: string[] = [];
    fixture.componentInstance.constraintChanged.subscribe((sigle) => picked.push(sigle));
    fixture.componentRef.setInput('selection', { kind: 'constraint', sigle: 'X' });
    fixture.detectChanges();
    const buttons = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '[aria-label="Type de contrainte"] button',
      ),
    ];

    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'X',
      'T',
      'XT',
      'I',
      'S',
      '=',
    ]);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');

    buttons[2].click();
    expect(picked).toEqual(['XT']);
  });
});
