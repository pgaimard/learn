import { DebugElement } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { Diagram } from '../schemas/diagram';
import { DiagramEditor } from '../schemas/diagram-editor';
import { DataModel } from './data-model';
import { McdPage } from './mcd-page';
import { viewDiagram } from './model-view';
import { ModelAlert, ProjectModelService, ProjectModelState } from './project-model.service';
import { ProjectService } from './project.service';

// Un client passe des commandes ; la vue « Ventes » ne montre que le client et
// l'association, « Stock » est vide.
const MODEL: DataModel = {
  version: 1,
  data: [
    { id: 'numero', name: 'numéro', type: 'integer' },
    { id: 'libre', name: 'téléphone' },
  ],
  entities: [
    { id: 'client', name: 'Client', attributes: [{ data: 'numero', identifier: true }] },
    { id: 'commande', name: 'Commande', attributes: [] },
  ],
  associations: [{ id: 'passe', name: 'passe', attributes: [] }],
  links: [{ id: 'l1', entity: 'client', association: 'passe', cardinality: '0,n' }],
  views: [
    {
      id: 'ventes',
      name: 'Ventes',
      nodes: [
        { id: 'client', x: 0, y: 0, width: 160, height: 70 },
        { id: 'passe', x: 240, y: 10, width: 80, height: 40 },
      ],
      links: [],
    },
    { id: 'stock', name: 'Stock', nodes: [], links: [] },
  ],
};

const ALERTS: ModelAlert[] = [
  {
    code: 'entity-without-identifier',
    severity: 'error',
    message: 'L’entité « Commande » n’a pas d’identifiant.',
    target: { kind: 'entity', id: 'commande' },
  },
  {
    code: 'link-without-cardinality',
    severity: 'error',
    message: 'Le lien entre « Client » et « passe » n’a pas de cardinalité.',
    target: { kind: 'link', id: 'l1' },
  },
  {
    code: 'unused-data',
    severity: 'warning',
    message: 'La donnée « téléphone » n’est portée par aucune entité ni association.',
    target: { kind: 'data', id: 'libre' },
  },
];

function state(model: DataModel = MODEL, revision = 5): ProjectModelState {
  return { model, revision, alerts: ALERTS };
}

describe('McdPage', () => {
  let fixture: ComponentFixture<McdPage>;
  const service = {
    get: vi.fn<ProjectModelService['get']>(),
    edit: vi.fn<ProjectModelService['edit']>(),
  };
  const dialog = {
    prompt: vi.fn<DialogService['prompt']>(),
    confirmDeletion: vi.fn<DialogService['confirmDeletion']>(),
  };

  // La modale répond de façon asynchrone : on laisse la réponse arriver.
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function setup(model: DataModel = MODEL): void {
    vi.resetAllMocks();
    service.get.mockReturnValue(of(state(model)));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DialogService, useValue: dialog },
        { provide: ProjectModelService, useValue: service },
        {
          provide: ProjectService,
          useValue: { get: () => of({ id: 4, name: 'Stock', description: '', archivedAt: null }) },
        },
      ],
    });
    fixture = TestBed.createComponent(McdPage);
    fixture.componentRef.setInput('projectId', '4');
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function click(label: string): void {
    const button = Array.from(element().querySelectorAll('button')).find(
      (candidate) =>
        (candidate.getAttribute('aria-label') ?? candidate.textContent.trim()) === label,
    );
    if (!button) {
      throw new Error(`Bouton introuvable : ${label}`);
    }
    button.click();
    fixture.detectChanges();
  }

  // L'éditeur est chargé à la demande : le test rend lui-même son bloc différé.
  async function openEditor(): Promise<DebugElement> {
    click('Ouvrir la vue Ventes');
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    return fixture.debugElement.query(By.directive(DiagramEditor));
  }

  function moved(): Diagram {
    const diagram = structuredClone(viewDiagram(MODEL, MODEL.views[0]));
    diagram.nodes[0].x = 40;
    return diagram;
  }

  afterEach(() => vi.useRealTimers());

  it('liste les vues, et les éléments du modèle avec les vues qui les montrent', () => {
    setup();

    const views = [...element().querySelectorAll('.view h2')].map((title) => title.textContent);
    const rows = [...element().querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('th, td')].slice(0, 3).map((cell) => cell.textContent.trim()),
    );

    expect(views).toEqual(['Ventes', 'Stock']);
    expect(rows).toEqual([
      ['Client', 'Entité', 'Ventes'],
      ['Commande', 'Entité', 'Dans aucune vue'],
      ['passe', 'Association', 'Ventes'],
    ]);
  });

  it('crée une vue par son nom', async () => {
    setup();
    dialog.prompt.mockResolvedValue(' Livraisons ');
    service.edit.mockReturnValue(of(state(MODEL, 6)));

    click('Nouvelle vue');
    await settle();

    expect(service.edit).toHaveBeenCalledWith(4, 5, [
      { op: 'add_view', view: { name: 'Livraisons' } },
    ]);
  });

  it('ouvre une vue en MCD, sans choix de mode, avec les identifiants du modèle réservés', async () => {
    setup();

    const editor = (await openEditor()).componentInstance as DiagramEditor;

    expect(editor.diagram()).toEqual(viewDiagram(MODEL, MODEL.views[0]));
    expect(editor.modeChoice()).toBe(false);
    expect(editor.annotations()).toBe(false);
    expect(editor.reservedIds()).toContain('commande');
    // Seule la donnée que personne ne porte est proposée.
    expect(editor.attributeSuggestions()).toEqual([{ id: 'libre', name: 'téléphone' }]);
  });

  it('enregistre l’écart entre le dessin et le modèle une fois les modifications posées', async () => {
    setup();
    const editor = await openEditor();
    vi.useFakeTimers();
    service.edit.mockReturnValue(of(state(MODEL, 6)));

    editor.triggerEventHandler('changed', moved());
    expect(service.edit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);

    expect(service.edit).toHaveBeenCalledTimes(1);
    const [projectId, revision, operations] = service.edit.mock.calls[0];
    expect([projectId, revision]).toEqual([4, 5]);
    expect(operations).toMatchObject([{ op: 'update_view', id: 'ventes' }]);
  });

  it('n’envoie rien quand le dessin refermé est celui du modèle', async () => {
    setup();
    const editor = await openEditor();

    editor.triggerEventHandler('closed', viewDiagram(MODEL, MODEL.views[0]));

    expect(service.edit).not.toHaveBeenCalled();
  });

  it('affiche le refus de l’enregistrement', async () => {
    setup();
    const editor = await openEditor();
    service.edit.mockReturnValue(
      throwError(() => new ApiError(409, ['Le modèle de données a changé depuis sa lecture.'])),
    );

    editor.triggerEventHandler('closed', moved());
    fixture.detectChanges();

    expect(element().textContent).toContain('Le modèle de données a changé depuis sa lecture.');
  });

  it('place dans une vue un élément du modèle, sous ce qu’elle montre déjà', () => {
    setup();
    service.edit.mockReturnValue(of(state(MODEL, 6)));

    click('Placer Commande dans la vue Ventes');

    expect(service.edit).toHaveBeenCalledWith(4, 5, [
      {
        op: 'update_view',
        id: 'ventes',
        changes: {
          nodes: [
            ...MODEL.views[0].nodes,
            { id: 'commande', x: 0, y: 110, width: 140, height: 70 },
          ],
        },
      },
    ]);
  });

  it('supprime du modèle après confirmation, et renomme ou supprime une vue', async () => {
    setup();
    service.edit.mockReturnValue(of(state(MODEL, 6)));
    dialog.confirmDeletion.mockResolvedValue(true);
    dialog.prompt.mockResolvedValue('Commerce');

    click('Supprimer du modèle passe');
    await settle();
    click('Renommer la vue Ventes');
    await settle();
    click('Supprimer la vue Stock');
    await settle();

    expect(service.edit.mock.calls.map((call) => call[2])).toEqual([
      [{ op: 'remove_association', id: 'passe' }],
      [{ op: 'update_view', id: 'ventes', changes: { name: 'Commerce' } }],
      [{ op: 'remove_view', id: 'stock' }],
    ]);
  });

  describe('vérifications', () => {
    function alertButton(text: string): HTMLButtonElement {
      const found = [...element().querySelectorAll<HTMLButtonElement>('.alert')].find((button) =>
        button.textContent.includes(text),
      );
      if (!found) {
        throw new Error(`Alerte introuvable : ${text}`);
      }
      return found;
    }

    it('liste les alertes repliées, erreurs d’abord, et les compte', () => {
      setup();

      expect(
        [...element().querySelectorAll('.alert .severity')].map((cell) => cell.textContent),
      ).toEqual(['Erreur', 'Erreur', 'Avertissement']);
      const folded = element().querySelector('details');
      expect(folded?.open).toBe(false);
      expect([...element().querySelectorAll('.count')].map((count) => count.textContent)).toEqual([
        '2 erreurs',
        '1 avertissement',
      ]);
    });

    it('ouvre la vue qui montre le lien d’une alerte', async () => {
      setup();

      alertButton('n’a pas de cardinalité').click();
      fixture.detectChanges();
      const [block] = await fixture.getDeferBlocks();
      await block.render(DeferBlockState.Complete);

      const editor = fixture.debugElement.query(By.directive(DiagramEditor));
      expect((editor.componentInstance as DiagramEditor).heading()).toBe('Ventes');
    });

    it('dit qu’un élément n’est dans aucune vue', () => {
      setup();

      alertButton('Commande').click();
      fixture.detectChanges();

      expect(element().textContent).toContain('Cet élément n’est dans aucune vue');
    });

    it('mène au dictionnaire pour une donnée', () => {
      setup();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      alertButton('téléphone').click();

      expect(navigate).toHaveBeenCalledWith(['/modelisation', '4', 'dictionnaire']);
    });
  });
});
