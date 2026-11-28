import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { isNewer, UpdateService } from './update.service';

describe('UpdateService', () => {
  let service: UpdateService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UpdateService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lit l’état de la mise à jour', () => {
    service.overview().subscribe();

    http.expectOne({ method: 'GET', url: '/api/updates' });
  });

  it('demande une vérification', () => {
    service.check().subscribe();

    http.expectOne({ method: 'POST', url: '/api/updates/check' });
  });

  it('demande une mise à jour avec le mot de passe et la version', () => {
    service.update('secret', 'v0.29.0').subscribe();

    const request = http.expectOne({ method: 'POST', url: '/api/updates' });
    expect(request.request.body).toEqual({ password: 'secret', version: 'v0.29.0' });
  });
});

describe('isNewer', () => {
  it.each([
    ['v0.10.0', 'v0.9.0', true],
    ['v1.0.0', 'v0.99.99', true],
    ['v0.28.0', 'v0.28.0', false],
    ['v0.9.0', 'v0.10.0', false],
  ])('%s plus récente que %s : %s', (version, other, expected) => {
    expect(isNewer(version, other)).toBe(expected);
  });
});
