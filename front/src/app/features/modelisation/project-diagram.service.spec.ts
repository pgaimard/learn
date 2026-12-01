import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Diagram } from '../schemas/diagram';
import { ProjectDiagramService } from './project-diagram.service';

const EMPTY: Diagram = { version: 1, mode: 'free', nodes: [], edges: [] };

describe('ProjectDiagramService', () => {
  let service: ProjectDiagramService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProjectDiagramService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste et crée les schémas d’un projet', () => {
    service.list(4).subscribe();
    expect(http.expectOne('/api/projects/4/diagrams').request.method).toBe('GET');

    service.create(4, 'Déploiement').subscribe();
    const request = http.expectOne('/api/projects/4/diagrams').request;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ name: 'Déploiement' });
  });

  it('enregistre le dessin avec la révision lue', () => {
    service.save(7, EMPTY, 3).subscribe();

    const request = http.expectOne('/api/project-diagrams/7').request;
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({ diagram: EMPTY, revision: 3 });
  });

  it('renomme et supprime un schéma', () => {
    service.rename(7, 'Architecture').subscribe();
    const rename = http.expectOne('/api/project-diagrams/7').request;
    expect(rename.method).toBe('PATCH');
    expect(rename.body).toEqual({ name: 'Architecture' });

    service.remove(7).subscribe();
    expect(http.expectOne('/api/project-diagrams/7').request.method).toBe('DELETE');
  });
});
