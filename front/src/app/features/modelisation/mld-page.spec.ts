import { DebugElement } from '@angular/core';
import { ComponentFixture, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { Diagram } from '../schemas/diagram';
import { DiagramEditor } from '../schemas/diagram-editor';
import { DataModel } from './data-model';
import { logicalDiagram } from './logical-diagram';
import { LogicalModel } from './logical-model';
import { MldPage } from './mld-page';
import { ProjectModelService, ProjectModelState } from './project-model.service';
import { ProjectService } from './project.service';

const MODEL: LogicalModel = {
  tables: [
    {
      id: 'client',
      name: 'Client',
      origin: 'entity',
      columns: [{ id: 'd1', name: 'numéro', data: 'd1', primary: true, required: true }],
      foreignKeys: [],
    },
    {
      id: 'commande',
      name: 'Commande',
      origin: 'entity',
      columns: [
        { id: 'd3', name: 'numéro', data: 'd3', primary: true, required: true },
        { id: 'l1:d1', name: 'numéro_client', data: 'd1', primary: false, required: true },
      ],
      foreignKeys: [
        { id: 'l1', columns: ['l1:d1'], table: 'client', references: ['d1'], unique: false },
      ],
    },
  ],
};

const DATA_MODEL: DataModel = {
  version: 1,
  data: [{ id: 'd1', name: 'numéro', type: 'integer' }],
  entities: [],
  associations: [],
  links: [],
  views: [],
};

function state(model: DataModel, revision: number): ProjectModelState {
  return { model, revision, alerts: [] };
}

describe('MldPage', () => {
  let fixture: ComponentFixture<MldPage>;
  const service = {
    get: vi.fn<ProjectModelService['get']>(),
    getLogical: vi.fn<ProjectModelService['getLogical']>(),
    edit: vi.fn<ProjectModelService['edit']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockReturnValue(of(state(DATA_MODEL, 5)));
  });

  function setup(): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ProjectModelService, useValue: service },
        {
          provide: ProjectService,
          useValue: { get: () => of({ id: 4, name: 'Stock', description: '', archivedAt: null }) },
        },
      ],
    });
    fixture = TestBed.createComponent(MldPage);
    fixture.componentRef.setInput('projectId', '4');
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function lines(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map((line) => line.textContent.trim());
  }

  it('écrit chaque table en notation textuelle, avec ce que désignent ses clés', () => {
    service.getLogical.mockReturnValue(of(MODEL));
    setup();

    expect(service.getLogical).toHaveBeenCalledWith(4);
    expect(lines('.relation')).toEqual(['Client(numéro)', 'Commande(numéro, #numéro_client)']);
    expect(lines('.reference')).toEqual(['#numéro_client désigne Client(numéro)']);
    expect(lines('.relation .primary')).toEqual(['numéro', 'numéro']);
  });

  it('dit qu’il n’y a pas encore de table', () => {
    service.getLogical.mockReturnValue(of({ tables: [] }));
    setup();

    expect(element().textContent).toContain('Le MCD ne donne encore aucune table.');
  });

  it('affiche l’erreur de lecture', () => {
    service.getLogical.mockReturnValue(
      throwError(() => new ApiError(404, ['Ce projet n’existe pas.'])),
    );
    setup();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'Ce projet n’existe pas.',
    );
    expect(element().textContent).not.toContain('aucune table');
  });

  describe('diagramme relationnel', () => {
    // L'éditeur est chargé à la demande : le test rend lui-même son bloc différé.
    async function openEditor(): Promise<DebugElement> {
      service.getLogical.mockReturnValue(of(MODEL));
      setup();
      element()
        .querySelector<HTMLButtonElement>('[aria-label="Ouvrir le diagramme relationnel"]')
        ?.click();
      fixture.detectChanges();
      const [block] = await fixture.getDeferBlocks();
      await block.render(DeferBlockState.Complete);
      return fixture.debugElement.query(By.directive(DiagramEditor));
    }

    function moved(): Diagram {
      const diagram = structuredClone(logicalDiagram(MODEL, undefined, DATA_MODEL.data));
      diagram.nodes[0].x = 400;
      return diagram;
    }

    it('ouvre le diagramme des tables dans l’éditeur verrouillé', async () => {
      const editor = (await openEditor()).componentInstance as DiagramEditor;

      expect(editor.locked()).toBe(true);
      expect(editor.diagram().nodes.map((node) => node.text)).toEqual(['Client', 'Commande']);
      expect(editor.diagram().nodes[0].attributes?.[0].name).toBe('numéro : Entier');
    });

    it('enregistre la disposition à la fermeture, sur la révision lue', async () => {
      const diagram = moved();
      service.edit.mockReturnValue(of(state(DATA_MODEL, 6)));

      (await openEditor()).triggerEventHandler('closed', diagram);

      expect(service.edit).toHaveBeenCalledWith(4, 5, [
        {
          op: 'set_logical_layout',
          layout: {
            nodes: diagram.nodes.map(({ id, x, y, width, height }) => ({
              id,
              x,
              y,
              width,
              height,
            })),
            links: [],
          },
        },
      ]);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.directive(DiagramEditor))).toBeNull();
    });

    it('n’enregistre rien quand rien n’a bougé', async () => {
      const editor = await openEditor();

      editor.triggerEventHandler('closed', logicalDiagram(MODEL, undefined, DATA_MODEL.data));

      expect(service.edit).not.toHaveBeenCalled();
    });

    it('montre dans l’éditeur le refus d’un enregistrement', async () => {
      service.edit.mockReturnValue(throwError(() => new ApiError(409, ['Le modèle a changé.'])));
      const editor = await openEditor();

      vi.useFakeTimers();
      editor.triggerEventHandler('changed', moved());
      vi.advanceTimersByTime(800);
      vi.useRealTimers();
      fixture.detectChanges();

      expect((editor.componentInstance as DiagramEditor).status()).toBe(
        'Enregistrement impossible : Le modèle a changé.',
      );
    });
  });
});
