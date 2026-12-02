import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProjectNoteService } from './project-note.service';

describe('ProjectNoteService', () => {
  let service: ProjectNoteService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProjectNoteService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste les notes d’un projet', () => {
    service.list(4).subscribe();

    expect(http.expectOne('/api/projects/4/notes').request.method).toBe('GET');
  });

  it('crée une note dans un projet', () => {
    service.create(4, 'Entretien').subscribe();

    const request = http.expectOne('/api/projects/4/notes').request;
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ title: 'Entretien' });
  });

  it('enregistre l’ordre des notes', () => {
    service.reorder(4, [2, 1]).subscribe();

    const request = http.expectOne('/api/projects/4/notes/order').request;
    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({ ids: [2, 1] });
  });

  it('envoie une image pour un document', () => {
    const file = new File(['x'], 'plan.png', { type: 'image/png' });

    service.uploadImage(7, file).subscribe();

    const request = http.expectOne('/api/project-notes/7/images').request;
    expect(request.method).toBe('POST');
    expect((request.body as FormData).get('file')).toBe(file);
  });

  it('lit, modifie et supprime une note', () => {
    service.get(7).subscribe();
    expect(http.expectOne('/api/project-notes/7').request.method).toBe('GET');

    service.update(7, { title: 'Entretien du 12' }).subscribe();
    const update = http.expectOne('/api/project-notes/7').request;
    expect(update.method).toBe('PATCH');
    expect(update.body).toEqual({ title: 'Entretien du 12' });

    service.remove(7).subscribe();
    expect(http.expectOne('/api/project-notes/7').request.method).toBe('DELETE');
  });
});
