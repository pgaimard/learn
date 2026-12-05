import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { DataModel } from './data-model';
import { LogicalModel } from './logical-model';
import { ModelExportPage } from './model-export-page';
import { ProjectModelService } from './project-model.service';
import { ProjectService } from './project.service';

const MODEL: DataModel = {
  version: 1,
  data: [
    { id: 'd2', name: 'nom', type: 'text', length: 80, required: true, rule: 'En majuscules' },
    { id: 'd1', name: 'Numéro', type: 'integer', description: 'Numéro du client' },
    {
      id: 'd3',
      name: 'total',
      type: 'decimal',
      length: 10,
      scale: 2,
      computed: true,
      formula: 'Somme des lignes',
    },
    { id: 'd4', name: 'remise' },
  ],
  entities: [{ id: 'client', name: 'Client', attributes: [{ data: 'd1', identifier: true }] }],
  associations: [],
  links: [],
  views: [],
};

const LOGICAL: LogicalModel = {
  tables: [
    {
      id: 'client',
      name: 'Client',
      origin: 'entity',
      columns: [{ id: 'd1', name: 'Numéro', data: 'd1', primary: true, required: true }],
      foreignKeys: [],
    },
  ],
};

const EMPTY: DataModel = { ...MODEL, data: [], entities: [] };

describe('ModelExportPage', () => {
  let fixture: ComponentFixture<ModelExportPage>;
  const service = {
    get: vi.fn<ProjectModelService['get']>(),
    getLogical: vi.fn<ProjectModelService['getLogical']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    service.get.mockReturnValue(of({ model: MODEL, revision: 3, alerts: [] }));
    service.getLogical.mockReturnValue(of(LOGICAL));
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
    fixture = TestBed.createComponent(ModelExportPage);
    fixture.componentRef.setInput('projectId', '4');
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map((node) =>
      node.textContent.replace(/\s+/g, ' ').trim(),
    );
  }

  function printButton(): HTMLButtonElement {
    const button = element().querySelector<HTMLButtonElement>('.page-header button');
    if (button === null) {
      throw new Error('Bouton d’impression introuvable.');
    }
    return button;
  }

  it('range le dictionnaire par nom, avec type, porteur, règle et calcul', () => {
    setup();

    const rows = [...element().querySelectorAll('.sheet tbody tr')].map((row) =>
      [...row.children].map((cell) => cell.textContent.replace(/\s+/g, ' ').trim()),
    );
    expect(rows).toEqual([
      ['nom', 'Texte (80)', 'Oui', '', 'Règle : En majuscules'],
      ['Numéro', 'Entier', '', 'Client (entité)', 'Numéro du client'],
      ['total', 'Décimal (10,2)', '', '', 'Calculée : Somme des lignes'],
    ]);
  });

  it('liste à part les données à qualifier', () => {
    setup();

    expect(texts('.pending')).toEqual(['À qualifier : remise']);
  });

  it('écrit le MLD en notation textuelle', () => {
    setup();

    expect(texts('.relation')).toEqual(['Client(Numéro)']);
  });

  it('ouvre l’impression du navigateur', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    setup();

    printButton().click();

    expect(print).toHaveBeenCalled();
  });

  it('n’offre rien à imprimer quand le projet n’a ni donnée ni table', () => {
    service.get.mockReturnValue(of({ model: EMPTY, revision: 0, alerts: [] }));
    service.getLogical.mockReturnValue(of({ tables: [] }));
    setup();

    expect(element().querySelector('.sheet')).toBeNull();
    expect(printButton().disabled).toBe(true);
    expect(element().textContent).toContain('Rien à exporter');
  });

  it('affiche l’erreur de lecture', () => {
    service.get.mockReturnValue(throwError(() => new ApiError(404, ['Ce projet n’existe pas.'])));
    setup();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'Ce projet n’existe pas.',
    );
    expect(printButton().disabled).toBe(true);
  });
});
