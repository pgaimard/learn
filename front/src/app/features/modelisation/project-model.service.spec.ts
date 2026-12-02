import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProjectModelService } from './project-model.service';

describe('ProjectModelService', () => {
  let service: ProjectModelService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProjectModelService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lit le modèle d’un projet', () => {
    service.get(4).subscribe();

    expect(http.expectOne('/api/projects/4/model').request.method).toBe('GET');
  });

  it('lit le MLD d’un projet', () => {
    service.getLogical(4).subscribe();

    expect(http.expectOne('/api/projects/4/model/logical').request.method).toBe('GET');
  });

  it('envoie les opérations avec la révision lue', () => {
    service.edit(4, 3, [{ op: 'remove_data', id: 'data-1' }]).subscribe();

    const request = http.expectOne('/api/projects/4/model').request;
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({
      revision: 3,
      operations: [{ op: 'remove_data', id: 'data-1' }],
    });
  });
});
