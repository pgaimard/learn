import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { DialogService } from '../../core/dialog/dialog.service';
import { ApiError } from '../../core/http/api-error';
import { ContentNode } from '../cours/content/content-node';
import { AssessmentService, Paper } from './assessment.service';
import { PaperPage } from './paper-page';

function paragraph(text: string): ContentNode {
  return { type: 'paragraph', content: [{ type: 'text', text }] };
}

// Le sujet, avec ou sans ce qui donne les réponses.
function contentOf(hasSolutions: boolean): ContentNode {
  const choice = (text: string, correct: boolean): ContentNode => ({
    type: 'quizChoice',
    attrs: { correct: hasSolutions && correct },
    content: [{ type: 'text', text }],
  });
  const secret = hasSolutions ? paragraph('Réponse') : { type: 'paragraph' };
  return {
    type: 'doc',
    content: [
      {
        type: 'quiz',
        attrs: { title: 'Processus' },
        content: [
          {
            type: 'quizQuestion',
            content: [
              { type: 'quizPrompt', content: [paragraph('Que garde le contexte ?')] },
              choice('Les registres', true),
              choice('Le code', false),
              { type: 'quizExplanation', content: [secret] },
            ],
          },
        ],
      },
      {
        type: 'exercise',
        attrs: { title: 'Tourniquet', key: 'tourniquet' },
        content: [
          { type: 'exerciseStatement', content: [paragraph('Déroulez.')] },
          { type: 'exerciseSolution', content: [secret] },
        ],
      },
    ],
  };
}

const OPEN: Paper = {
  id: 8,
  startedAt: '2026-12-20T12:00:00.000Z',
  submittedAt: null,
  grade: null,
  assessment: { id: 3, title: 'Test 1', ue: { code: 'UTC502' } },
  clock: null,
  content: contentOf(false),
  comment: null,
  parts: [
    {
      key: 'qcm-1',
      kind: 'quiz',
      title: 'Processus',
      points: 4,
      answer: null,
      correction: null,
      score: null,
    },
    {
      key: 'tourniquet',
      kind: 'exercise',
      title: 'Tourniquet',
      points: 6,
      answer: null,
      correction: null,
      score: null,
    },
  ],
};

const SUBMITTED: Paper = {
  ...OPEN,
  submittedAt: '2026-12-20T13:00:00.000Z',
  content: contentOf(true),
  parts: [{ ...OPEN.parts[0], answer: { checked: [[true, false]] }, score: 4 }, OPEN.parts[1]],
};

describe('PaperPage', () => {
  let fixture: ComponentFixture<PaperPage>;
  let element: HTMLElement;
  const service = {
    paper: vi.fn<AssessmentService['paper']>(),
    saveAnswer: vi.fn<AssessmentService['saveAnswer']>(),
    submit: vi.fn<AssessmentService['submit']>(),
    pause: vi.fn<AssessmentService['pause']>(),
    resume: vi.fn<AssessmentService['resume']>(),
  };
  const dialog = { confirm: vi.fn<DialogService['confirm']>() };

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  async function setup(paper: Paper): Promise<void> {
    service.paper.mockReturnValue(of(paper));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AssessmentService, useValue: service },
        { provide: DialogService, useValue: dialog },
      ],
    });
    fixture = TestBed.createComponent(PaperPage);
    fixture.componentRef.setInput('code', 'UTC502');
    fixture.componentRef.setInput('id', '3');
    fixture.componentRef.setInput('paperId', '8');
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  function boxes(): HTMLInputElement[] {
    return Array.from(element.querySelectorAll<HTMLInputElement>('.quiz-choice-box'));
  }

  function submitButton(): HTMLButtonElement | null {
    return element.querySelector<HTMLButtonElement>('.bar .button-primary');
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    service.saveAnswer.mockReturnValue(of(undefined));
  });

  it('enregistre chaque case cochée et compte les parties répondues', async () => {
    await setup(OPEN);
    expect(element.querySelector('.progress')?.textContent).toContain('0 / 2');

    boxes()[0].click();
    await settle();

    expect(service.saveAnswer).toHaveBeenCalledWith(8, 'qcm-1', { checked: [[true, false]] });
    expect(element.querySelector('.progress')?.textContent).toContain('1 / 2');
    expect(element.querySelector('.bar')?.textContent).toContain('Réponses enregistrées');
    expect(boxes()[0].checked).toBe(true);
  });

  it('enregistre les cases l’une après l’autre, la dernière en dernier', async () => {
    const first = new Subject<void>();
    service.saveAnswer.mockReturnValueOnce(first);
    await setup(OPEN);

    boxes()[0].click();
    boxes()[1].click();
    await settle();
    expect(service.saveAnswer).toHaveBeenCalledTimes(1);

    first.next();
    first.complete();
    await settle();
    expect(service.saveAnswer).toHaveBeenLastCalledWith(8, 'qcm-1', { checked: [[true, true]] });
    expect(service.saveAnswer).toHaveBeenCalledTimes(2);
  });

  it('remet en place les réponses d’une copie reprise', async () => {
    await setup({ ...OPEN, parts: [SUBMITTED.parts[0], OPEN.parts[1]] });

    expect(boxes().map((box) => box.checked)).toEqual([true, false]);
    expect(element.querySelector('.exercise-open')?.textContent).toBe('Répondre');
  });

  it('rend la copie après confirmation seulement, et montre le résultat', async () => {
    service.submit.mockReturnValue(of(SUBMITTED));
    await setup(OPEN);

    dialog.confirm.mockResolvedValue(false);
    submitButton()?.click();
    await settle();
    expect(service.submit).not.toHaveBeenCalled();
    expect(dialog.confirm.mock.calls[0][0].message).toContain('2 parties sont sans réponse');

    dialog.confirm.mockResolvedValue(true);
    submitButton()?.click();
    await settle();
    await settle();

    expect(service.submit).toHaveBeenCalledWith(8);
    expect(element.querySelector('.grade')?.textContent).toBe('À corriger');
    expect(element.querySelector('.scale')?.textContent).toContain('4 / 4 points');
    expect(element.querySelector('.quiz')?.classList).toContain('is-checked');
    expect(element.querySelector('.quiz-score')?.textContent).toBe('1 bonne réponse sur 1');
    expect(boxes().every((box) => box.disabled)).toBe(true);
    expect(submitButton()).toBeNull();
  });

  it('ne rend pas la copie tant qu’une réponse n’est pas enregistrée', async () => {
    service.saveAnswer.mockReturnValue(throwError(() => new ApiError(0, ['Hors ligne.'])));
    dialog.confirm.mockResolvedValue(true);
    await setup(OPEN);

    boxes()[0].click();
    await settle();
    expect(element.querySelector('.bar')?.textContent).toContain('Réponses non enregistrées');
    submitButton()?.click();
    await settle();

    expect(service.submit).not.toHaveBeenCalled();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'la copie n’est pas rendue',
    );
  });

  it('montre la note d’une copie entièrement notée', async () => {
    await setup({ ...SUBMITTED, grade: 14.5 });

    expect(element.querySelector('.grade')?.textContent).toBe('14,5 / 20');
    expect(element.querySelector('.exercise-open')?.textContent).toBe(
      'Voir ma réponse et le corrigé',
    );
  });

  it('montre la note et le commentaire de Claude une fois la copie corrigée', async () => {
    await setup({
      ...SUBMITTED,
      grade: 11.5,
      parts: [SUBMITTED.parts[0], { ...SUBMITTED.parts[1], score: 1.75 }],
      comment: { type: 'doc', content: [paragraph('La pagination est à revoir.')] },
    });

    expect(element.querySelector('.grade')?.textContent).toContain('11,5 / 20');
    expect(element.querySelector('.scale')?.textContent).toContain('1,75 / 6 points');
    expect(element.querySelector('app-claude-note')?.textContent).toContain(
      'La pagination est à revoir.',
    );
  });

  it('dit comment faire corriger une copie rendue', async () => {
    await setup(SUBMITTED);

    expect(element.querySelector('.result')?.textContent).toContain('demandez à Claude');
    expect(element.querySelector('app-claude-note')).toBeNull();
  });

  describe('d’un examen', () => {
    const clock = { durationMinutes: 120, elapsedSeconds: 1800, isPaused: false };
    const EXAM: Paper = { ...OPEN, clock };
    const PAUSED: Paper = { ...EXAM, content: null, clock: { ...clock, isPaused: true } };

    function click(label: string): void {
      Array.from(element.querySelectorAll('button'))
        .find((button) => button.textContent.trim() === label)
        ?.click();
    }

    it('montre le temps qui reste', async () => {
      await setup(EXAM);

      expect(element.querySelector('.countdown')?.textContent.trim()).toBe('1:30:00');
    });

    it('enregistre les réponses avant la pause, masque le sujet, puis reprend', async () => {
      const saved = new Subject<void>();
      service.saveAnswer.mockReturnValue(saved);
      service.pause.mockReturnValue(of(PAUSED));
      service.resume.mockReturnValue(of(EXAM));
      await setup(EXAM);
      boxes()[0].click();
      click('Pause');
      await settle();
      expect(service.pause).not.toHaveBeenCalled();

      saved.next();
      saved.complete();
      await settle();
      await settle();
      expect(service.pause).toHaveBeenCalledWith(8);
      expect(element.querySelector('.subject')).toBeNull();
      expect(element.querySelector('.countdown')).toBeNull();
      expect(element.querySelector('.paused')?.textContent).toContain('1:30:00');

      click('Reprendre l’examen');
      await settle();
      expect(service.resume).toHaveBeenCalledWith(8);
      expect(element.querySelector('.subject')).not.toBeNull();
    });

    it('laisse courir le temps si une réponse ne s’enregistre pas', async () => {
      service.saveAnswer.mockReturnValue(throwError(() => new ApiError(0, ['Hors ligne.'])));
      await setup(EXAM);
      boxes()[0].click();
      click('Pause');
      await settle();

      expect(service.pause).not.toHaveBeenCalled();
      expect(element.querySelector('[role="alert"]')?.textContent).toContain('le temps continue');
    });

    it('rend la copie à la fin du temps, sans rien demander', async () => {
      const finished = { ...clock, elapsedSeconds: 7198 };
      service.submit.mockReturnValue(of({ ...SUBMITTED, clock: finished }));
      await setup({ ...EXAM, clock: finished });
      await settle();

      expect(dialog.confirm).not.toHaveBeenCalled();
      expect(service.submit).toHaveBeenCalledTimes(1);
      expect(element.textContent).toContain('Le temps est écoulé');
      expect(element.querySelector('.result')?.textContent).toContain(', en 2 h.');
    });

    it('relit la copie que le serveur a déjà rendue', async () => {
      service.submit.mockReturnValue(throwError(() => new ApiError(409, ['Copie rendue.'])));
      service.paper.mockReturnValueOnce(of({ ...EXAM, clock: { ...clock, elapsedSeconds: 7200 } }));
      await setup({ ...SUBMITTED, clock: { ...clock, elapsedSeconds: 7200 } });
      await settle();

      expect(service.paper).toHaveBeenCalledTimes(2);
      expect(element.querySelector('.grade')?.textContent).toBe('À corriger');
      expect(element.querySelector('[role="alert"]')?.textContent.trim()).toBe('');
    });

    it('ne dit rien du temps écoulé quand la copie est rendue avant', async () => {
      await setup({ ...SUBMITTED, clock: { ...clock, elapsedSeconds: 6180 } });

      expect(element.querySelector('.result')?.textContent).toContain(', en 1 h 43.');
      expect(element.textContent).not.toContain('Le temps est écoulé');
    });
  });
});
