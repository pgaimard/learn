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

  it('lit le bilan d’une UE', () => {
    service.review('UTC502').subscribe();

    expect(http.expectOne('/api/ues/UTC502/assessment-review').request.method).toBe('GET');
  });

  it('lit et supprime un test', () => {
    service.get(3).subscribe();
    expect(http.expectOne('/api/assessments/3').request.method).toBe('GET');

    service.remove(3).subscribe();
    expect(http.expectOne('/api/assessments/3').request.method).toBe('DELETE');
  });

  it('commence, enregistre et rend une copie', () => {
    service.start(3).subscribe();
    expect(http.expectOne('/api/assessments/3/papers').request.method).toBe('POST');

    service.paper(8).subscribe();
    expect(http.expectOne('/api/assessment-papers/8').request.method).toBe('GET');

    service.saveAnswer(8, 'qcm-1', { checked: [[true]] }).subscribe();
    const saved = http.expectOne('/api/assessment-papers/8/answers/qcm-1').request;
    expect(saved.method).toBe('PUT');
    expect(saved.body).toEqual({ checked: [[true]] });

    service.pause(8).subscribe();
    expect(http.expectOne('/api/assessment-papers/8/pause').request.method).toBe('POST');

    service.resume(8).subscribe();
    expect(http.expectOne('/api/assessment-papers/8/resume').request.method).toBe('POST');

    service.submit(8).subscribe();
    expect(http.expectOne('/api/assessment-papers/8/submit').request.method).toBe('POST');
  });
});
