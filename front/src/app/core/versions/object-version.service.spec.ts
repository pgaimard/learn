import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ObjectVersionService } from './object-version.service';

describe('ObjectVersionService', () => {
  let service: ObjectVersionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ObjectVersionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste les versions à l’adresse de l’objet', () => {
    service.list('/api/terms/4/snapshots').subscribe();

    http.expectOne({ method: 'GET', url: '/api/terms/4/snapshots' });
  });

  it('restaure une version de l’objet', () => {
    service.restore('/api/tools/2/commands/9/snapshots', 3).subscribe();

    http.expectOne({ method: 'POST', url: '/api/tools/2/commands/9/snapshots/3/restore' });
  });
});
