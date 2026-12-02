import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Diagram } from './diagram';
import { DiagramEditor } from './diagram-editor';

const DIAGRAM: Diagram = {
  version: 1,
  mode: 'free',
  nodes: [
    { id: 'a', shape: 'rectangle', x: 0, y: 0, width: 100, height: 50, text: 'Client' },
    { id: 'b', shape: 'ellipse', x: 200, y: 0, width: 100, height: 50, color: 'blue' },
  ],
  edges: [{ id: 'lien', source: 'a', target: 'b', label: 'appelle' }],
};

describe('DiagramEditor', () => {
  let fixture: ComponentFixture<DiagramEditor>;
  let closed: Diagram[];

  function button(label: string): HTMLButtonElement {
    const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    );
    if (!found) {
      throw new Error(`Bouton introuvable : ${label}`);
    }
    return found;
  }

  function finish(): Diagram {
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    [...buttons].find((entry) => entry.textContent.trim() === 'Terminer')?.click();
    return closed[closed.length - 1];
  }

  beforeEach(async () => {
    closed = [];
    fixture = TestBed.createComponent(DiagramEditor);
    fixture.componentRef.setInput('diagram', DIAGRAM);
    fixture.componentInstance.closed.subscribe((diagram) => closed.push(diagram));
    await fixture.whenStable();
  });

  it('rend le schéma reçu tel quel quand rien n’a été touché', () => {
    expect(finish()).toEqual(DIAGRAM);
  });

  it('signale chaque modification du dessin, annulation comprise', async () => {
    const changes: Diagram[] = [];
    fixture.componentInstance.changed.subscribe((diagram) => changes.push(diagram));

    button('Ajouter : Losange').click();
    expect(changes.at(-1)?.nodes).toHaveLength(3);
    // Le bouton « Annuler » s'active au rendu suivant.
    await fixture.whenStable();

    button('Annuler').click();
    expect(changes.at(-1)?.nodes).toHaveLength(2);
  });

  it('propose les formes du schéma libre, dans l’ordre de la palette', () => {
    const labels = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'button[aria-label^="Ajouter : "]',
      ),
    ].map((entry) => entry.getAttribute('aria-label'));

    expect(labels).toEqual([
      'Ajouter : Rectangle',
      'Ajouter : Rectangle arrondi',
      'Ajouter : Ellipse',
      'Ajouter : Losange',
      'Ajouter : Cylindre',
      'Ajouter : Note',
      'Ajouter : Texte libre',
      'Ajouter : Conteneur',
    ]);
    expect((fixture.nativeElement as HTMLElement).querySelector('.kind')?.textContent).toBe(
      'Schéma',
    );
  });

  it('pose chaque forme de la palette à sa taille, avec son texte de départ', () => {
    for (const label of ['Cylindre', 'Texte libre', 'Conteneur']) {
      button(`Ajouter : ${label}`).click();
    }

    const added = finish().nodes.slice(2);

    expect(added.map(({ shape, width, height, text }) => ({ shape, width, height, text }))).toEqual(
      [
        { shape: 'cylinder', width: 80, height: 90, text: undefined },
        { shape: 'text', width: 120, height: 30, text: 'Texte' },
        { shape: 'container', width: 260, height: 180, text: 'Zone' },
      ],
    );
  });

  describe('schéma vide', () => {
    const EMPTY: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };

    function pressed(): string[] {
      return [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll(
          '.modes button[aria-pressed="true"]',
        ),
      ].map((entry) => entry.textContent.trim());
    }

    function choose(label: string): void {
      const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '.modes button',
      );
      [...buttons].find((entry) => entry.textContent.trim() === label)?.click();
    }

    beforeEach(async () => {
      fixture = TestBed.createComponent(DiagramEditor);
      fixture.componentRef.setInput('diagram', EMPTY);
      closed = [];
      fixture.componentInstance.closed.subscribe((diagram) => closed.push(diagram));
      await fixture.whenStable();
    });

    it('propose de choisir entre schéma libre et MCD, puis prend la palette du mode', async () => {
      expect(pressed()).toEqual(['Schéma libre']);

      choose('MCD (Merise)');
      await fixture.whenStable();

      expect(pressed()).toEqual(['MCD (Merise)']);
      button('Ajouter : Entité').click();
      const diagram = finish();
      expect(diagram.mode).toBe('merise');
      expect(diagram.nodes[0]).toMatchObject({ shape: 'entity', text: 'Entité' });
    });

    it('ne propose plus le choix dès qu’une forme est posée', async () => {
      button('Ajouter : Rectangle').click();
      await fixture.whenStable();

      expect((fixture.nativeElement as HTMLElement).querySelector('.modes')).toBeNull();
    });

    it('ne propose pas le choix à un schéma qui ne peut être que libre', async () => {
      fixture.componentRef.setInput('modeChoice', false);
      await fixture.whenStable();

      expect((fixture.nativeElement as HTMLElement).querySelector('.modes')).toBeNull();
    });
  });

  it('ne propose pas de changer le mode d’un schéma qui a des formes', () => {
    expect((fixture.nativeElement as HTMLElement).querySelector('.modes')).toBeNull();
  });

  it('ajoute la forme choisie dans la palette', () => {
    button('Ajouter : Losange').click();

    const diagram = finish();

    expect(diagram.nodes).toHaveLength(3);
    expect(diagram.nodes[2]).toMatchObject({ shape: 'diamond', width: 120, height: 80 });
    expect(diagram.nodes[2].id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
  });

  it('annule puis rétablit un ajout', async () => {
    button('Ajouter : Note').click();
    await fixture.whenStable();
    expect(button('Annuler').disabled).toBe(false);

    button('Annuler').click();
    await fixture.whenStable();
    expect(finish().nodes).toHaveLength(2);

    button('Rétablir').click();
    expect(finish().nodes).toHaveLength(3);
  });

  it('supprime la sélection avec Suppr, et ses liens avec elle', () => {
    button('Ajouter : Rectangle').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));

    expect(finish()).toEqual(DIAGRAM);
  });

  it('duplique la sélection avec Ctrl+D', () => {
    button('Ajouter : Rectangle').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true }));

    expect(finish().nodes).toHaveLength(4);
  });

  it('déplace la sélection aux flèches, d’un pas de grille', () => {
    button('Ajouter : Rectangle').click();
    const before = finish().nodes[2];

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));

    expect(finish().nodes[2]).toMatchObject({ x: before.x + 10, y: before.y });
  });

  it('ouvre le menu des actions, grisé selon la sélection, et le referme après une action', async () => {
    button('Ajouter : Rectangle').click();
    button('Actions sur la sélection').click();
    await fixture.whenStable();
    const menu = (fixture.nativeElement as HTMLElement).querySelector('app-diagram-menu');
    const items = [...(menu?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const item = (label: string): HTMLButtonElement | undefined =>
      items.find((entry) => entry.textContent.includes(label));

    expect(item('Dupliquer')?.disabled).toBe(false);
    expect(item('Grouper')?.disabled).toBe(true);

    item('Supprimer')?.click();
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('app-diagram-menu')).toBeNull();
    expect(finish()).toEqual(DIAGRAM);
  });

  it('passe en déplacement de la zone tant que la barre d’espace est tenue', async () => {
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('.canvas');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    await fixture.whenStable();
    expect(canvas?.classList.contains('is-panning')).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    await fixture.whenStable();
    expect(canvas?.classList.contains('is-panning')).toBe(false);
  });

  it('déplace la zone, et aucune forme, par un glisser fait barre d’espace tenue', () => {
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('.canvas');
    const target = canvas?.querySelector('svg') ?? canvas;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));

    target?.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }),
    );
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 160, clientY: 130 }));
    document.dispatchEvent(new MouseEvent('mouseup', { clientX: 160, clientY: 130 }));
    document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));

    expect(finish()).toEqual(DIAGRAM);
  });

  it('laisse la barre de styles inactive sans sélection, puis colore la forme sélectionnée', async () => {
    expect(button('Couleur : Bleu').disabled).toBe(true);

    button('Ajouter : Rectangle').click();
    await fixture.whenStable();
    expect(button('Couleur : Bleu').disabled).toBe(false);

    button('Couleur : Bleu').click();
    await fixture.whenStable();

    expect(button('Couleur : Bleu').getAttribute('aria-pressed')).toBe('true');
    expect(finish().nodes[2]).toMatchObject({ shape: 'rectangle', color: 'blue' });
  });

  it('s’ouvre sur l’outil Sélection, passe à l’outil Lien et en revient', async () => {
    expect(button('Outil Sélection').getAttribute('aria-pressed')).toBe('true');

    button('Outil Lien').click();
    await fixture.whenStable();
    expect(button('Outil Lien').getAttribute('aria-pressed')).toBe('true');
    expect(button('Outil Sélection').getAttribute('aria-pressed')).toBe('false');

    button('Outil Sélection').click();
    await fixture.whenStable();
    expect(button('Outil Lien').getAttribute('aria-pressed')).toBe('false');
    expect(button('Outil Sélection').getAttribute('aria-pressed')).toBe('true');
  });

  describe('dessin verrouillé', () => {
    beforeEach(async () => {
      fixture = TestBed.createComponent(DiagramEditor);
      fixture.componentRef.setInput('diagram', DIAGRAM);
      fixture.componentRef.setInput('locked', true);
      fixture.componentInstance.closed.subscribe((diagram) => closed.push(diagram));
      await fixture.whenStable();
    });

    it('ne propose ni forme, ni lien, ni style, ni action', () => {
      const element = fixture.nativeElement as HTMLElement;

      expect(element.querySelector('.palette')).toBeNull();
      expect(element.querySelector('app-diagram-style-bar')).toBeNull();
      expect(element.querySelector('button[aria-label="Actions sur la sélection"]')).toBeNull();
      expect(element.querySelector('.kind')).toBeNull();
    });

    it('ne supprime ni ne duplique rien au clavier, mais déplace aux flèches', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true }));
      expect(finish()).toEqual(DIAGRAM);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      expect(finish().nodes.map((node) => node.x)).toEqual([10, 210]);
    });
  });
});
