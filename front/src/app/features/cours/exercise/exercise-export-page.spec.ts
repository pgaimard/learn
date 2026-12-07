import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../../core/http/api-error';
import { ContentNode } from '../content/content-node';
import { Course, CourseService } from '../course.service';
import { ExerciseAnswer, ExerciseAttemptsService } from './exercise-attempts.service';
import { ExerciseExportPage } from './exercise-export-page';

function documentOf(text: string): ContentNode {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

const EXERCISES: ContentNode = {
  type: 'doc',
  content: [
    {
      type: 'exercise',
      attrs: { key: 'exercice-a', title: 'Ordonnancement' },
      content: [
        { type: 'exerciseStatement', content: [paragraph('Énoncé à ne pas exporter.')] },
        { type: 'exerciseSolution', content: [paragraph('Corrigé à ne pas exporter.')] },
      ],
    },
    {
      type: 'exercise',
      attrs: { key: 'exercice-b', title: 'Mémoire' },
      content: [
        { type: 'exerciseStatement', content: [paragraph('Autre énoncé.')] },
        { type: 'exerciseSolution', content: [paragraph('Autre corrigé.')] },
      ],
    },
  ],
};

const COURSE = {
  id: 7,
  title: 'Les processus',
  ue: { code: 'UTC502', title: 'Systèmes' },
  exercisesContent: EXERCISES,
} as Course;

function answer(exerciseKey: string, text: string, submittedAt: string | null): ExerciseAnswer {
  return {
    id: 1,
    exerciseKey,
    kind: 'exercise',
    answer: documentOf(text),
    correction: null,
    score: 14,
    maxScore: 20,
    submittedAt,
  };
}

describe('ExerciseExportPage', () => {
  let fixture: ComponentFixture<ExerciseExportPage>;
  const attempts = { answers: vi.fn<ExerciseAttemptsService['answers']>() };
  const courses = { get: vi.fn<CourseService['get']>() };

  async function setup(answers: ExerciseAnswer[]): Promise<void> {
    vi.resetAllMocks();
    courses.get.mockReturnValue(of(COURSE));
    attempts.answers.mockReturnValue(of(answers));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CourseService, useValue: courses },
        { provide: ExerciseAttemptsService, useValue: attempts },
      ],
    });
    fixture = TestBed.createComponent(ExerciseExportPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', '7');
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function sheet(): string {
    return element().querySelector('.sheet')?.textContent ?? '';
  }

  const BOTH = [
    answer('exercice-a', 'Ma réponse validée.', '2026-12-01T10:00:00.000Z'),
    answer('exercice-b', 'Mon brouillon.', null),
  ];

  it('met en page mes réponses, sans énoncé, corrigé ni note', async () => {
    await setup(BOTH);

    expect(attempts.answers).toHaveBeenCalledWith(7);
    expect(sheet()).toContain('UTC502 – Systèmes');
    expect(sheet()).toContain('Les processus');
    expect([...element().querySelectorAll('.answer h2')].map((h) => h.textContent.trim())).toEqual([
      'Ordonnancement',
      'Mémoire brouillon',
    ]);
    expect(sheet()).toContain('Ma réponse validée.');
    expect(sheet()).toContain('Mon brouillon.');
    expect(sheet()).not.toContain('Énoncé à ne pas exporter.');
    expect(sheet()).not.toContain('Corrigé à ne pas exporter.');
    expect(sheet()).not.toContain('14');
  });

  it('écarte de la feuille une réponse décochée', async () => {
    await setup(BOTH);

    element().querySelectorAll<HTMLInputElement>('.choice input')[1].click();
    fixture.detectChanges();

    expect(sheet()).toContain('Ma réponse validée.');
    expect(sheet()).not.toContain('Mon brouillon.');
  });

  it('lance l’impression du navigateur', async () => {
    await setup(BOTH);
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);

    element().querySelector<HTMLButtonElement>('.button-primary')?.click();

    expect(print).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('dit qu’il n’y a rien à exporter, et n’offre pas d’imprimer', async () => {
    await setup([]);

    expect(element().textContent).toContain('Aucune réponse à exporter');
    expect(element().querySelector('.sheet')).toBeNull();
    expect(element().querySelector<HTMLButtonElement>('.button-primary')?.disabled).toBe(true);
  });

  it('affiche l’erreur de lecture', async () => {
    await setup([]);
    attempts.answers.mockReturnValue(
      throwError(() => new ApiError(404, ['Ce cours n’existe pas.'])),
    );
    fixture.componentRef.setInput('id', '8');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'Ce cours n’existe pas.',
    );
  });
});
