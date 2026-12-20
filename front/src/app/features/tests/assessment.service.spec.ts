import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AssessmentService } from './assessment.service';

describe('AssessmentService', () => {
  let service: AssessmentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AssessmentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('liste les tests d’une UE', () => {
    service.list('UTC502').subscribe();

    expect(http.expectOne('/api/ues/UTC502/assessments').request.method).toBe('GET');
  });

  it('lit et supprime un test', () => {
    service.get(3).subscribe();
    expect(http.expectOne('/api/assessments/3').request.method).toBe('GET');

    service.remove(3).subscribe();
    expect(http.expectOne('/api/assessments/3').request.method).toBe('DELETE');
  });
});
