import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProjectService } from './project.service';

describe('ProjectService', () => {
  let service: ProjectService;
  let http: HttpTestingController;
  const input = { name: 'Gestion de stock', description: '' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProjectService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste les projets', () => {
    service.list().subscribe();

    expect(http.expectOne('/api/projects').request.method).toBe('GET');
  });

  it('lit un projet', () => {
    service.get(3).subscribe();

    expect(http.expectOne('/api/projects/3').request.method).toBe('GET');
  });

  it('crée un projet', () => {
    service.create(input).subscribe();

    const request = http.expectOne('/api/projects').request;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual(input);
  });

  it('modifie un projet', () => {
    service.update(3, input).subscribe();

    const request = http.expectOne('/api/projects/3').request;
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual(input);
  });

  it('archive un projet', () => {
    service.setArchived(3, true).subscribe();

    const request = http.expectOne('/api/projects/3').request;
    expect(request.method).toBe('PATCH');
    expect(request.body).toEqual({ archived: true });
  });

  it('supprime un projet', () => {
    service.remove(3).subscribe();

    expect(http.expectOne('/api/projects/3').request.method).toBe('DELETE');
  });
});
