import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AssessmentList } from './assessment-list';
import { AssessmentSummary } from './assessment.service';

const TEST: AssessmentSummary = {
  id: 3,
  title: 'Test 1',
  createdAt: '2026-12-20T10:00:00.000Z',
  quizCount: 2,
  exerciseCount: 1,
  totalPoints: 12.5,
  durationMinutes: null,
  isStarted: false,
  lastPaper: null,
};

describe('AssessmentList', () => {
  let fixture: ComponentFixture<AssessmentList>;

  function setup(assessments: AssessmentSummary[]): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(AssessmentList);
    fixture.componentRef.setInput('ueCode', 'UTC502');
    fixture.componentRef.setInput('assessments', assessments);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre chaque test avec ce qu’il contient et ses points', () => {
    const element = setup([TEST]);

    expect(element.querySelector('a')?.getAttribute('href')).toBe('/ue/UTC502/tests/3');
    expect(element.querySelector('.counts')?.textContent).toBe('2 QCM · 1 exercice');
    expect(element.querySelector('.points')?.textContent).toBe('12,5 points');
  });

  it('signale un test dont le contenu n’est pas encore posé', () => {
    const element = setup([{ ...TEST, quizCount: 0, exerciseCount: 0, totalPoints: 0 }]);

    expect(element.querySelector('.pill')?.textContent).toBe('En préparation');
    expect(element.querySelector('.points')).toBeNull();
  });

  it('dit où en est chaque test', () => {
    const submittedAt = '2026-12-20T12:00:00.000Z';
    const element = setup([
      TEST,
      { ...TEST, id: 4, isStarted: true },
      { ...TEST, id: 5, lastPaper: { submittedAt, grade: null } },
      { ...TEST, id: 6, lastPaper: { submittedAt, grade: 14.5 } },
      { ...TEST, id: 7, isStarted: true, lastPaper: { submittedAt, grade: 14.5 } },
    ]);

    const status = Array.from(element.querySelectorAll('li')).map((row) =>
      row.querySelector('.status')?.textContent.trim(),
    );
    expect(status).toEqual([
      undefined,
      'En cours',
      'À corriger',
      '14,5 / 20',
      'En cours · 14,5 / 20',
    ]);
  });

  it('distingue un examen, avec sa durée', () => {
    const element = setup([TEST, { ...TEST, id: 4, durationMinutes: 120 }]);

    const pills = Array.from(element.querySelectorAll('li')).map(
      (row) => row.querySelector('.exam')?.textContent,
    );
    expect(pills).toEqual([undefined, 'Examen · 2 h']);
  });

  it('dit comment obtenir un test quand il n’y en a pas', () => {
    expect(setup([]).textContent).toContain('Demandez-en un à Claude');
  });
});
