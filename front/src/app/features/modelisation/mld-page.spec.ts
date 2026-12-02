import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { LogicalModel } from './logical-model';
import { MldPage } from './mld-page';
import { ProjectModelService } from './project-model.service';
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

describe('MldPage', () => {
  let fixture: ComponentFixture<MldPage>;
  const service = { getLogical: vi.fn<ProjectModelService['getLogical']>() };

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
});
